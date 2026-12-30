import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  EventCategory,
  EventDetail,
  EventSummary,
  OrganizationSummary,
} from '@event-platform/shared';
import {
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardList,
  ImagePlus,
  Info,
  LoaderCircle,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { StickyFormActions } from '../../../components/ui/StickyFormActions';
import { useToast } from '../../../components/ui/ToastProvider';
import { Textarea } from '../../../components/ui/Textarea';
import { apiFetch, apiUpload, ApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';
import { defaultDateTimeLocal, fromDateTimeLocal, toDateTimeLocal } from '../event-utils';
import { ImageCropDialog, type ImageCropRatioOption, type ImageCropSpec } from './ImageCropDialog';

interface EventFormProps {
  mode: 'create' | 'edit';
  organizations: OrganizationSummary[];
  categories: EventCategory[];
  initialEvent?: EventDetail;
  initialOrganizationId?: string;
}

type EventFormTab = 'informasi' | 'jadwal' | 'registrasi';

const MAX_POSTER_SIZE = 5 * 1024 * 1024;
const POSTER_RATIO_OPTIONS: ImageCropRatioOption[] = [
  { id: '3:4', label: 'Potret', width: 1200, height: 1600 },
  { id: '4:5', label: 'Feed', width: 1200, height: 1500 },
  { id: '1:1', label: 'Persegi', width: 1200, height: 1200 },
  { id: '16:9', label: 'Lanskap', width: 1600, height: 900 },
  { id: '9:16', label: 'Story', width: 900, height: 1600 },
];
const POSTER_CROP_SPEC: ImageCropSpec = {
  width: 1200,
  height: 1600,
  title: 'Sesuaikan poster event',
  maxPreviewWidth: '16rem',
  filePrefix: 'poster-event',
};

const formTabs: Array<{
  id: EventFormTab;
  label: string;
  wizardLabel?: string;
  description: string;
  icon: typeof Info;
}> = [
  {
    id: 'informasi',
    label: 'Informasi',
    description: 'Nama, kategori, dan deskripsi',
    icon: Info,
  },
  {
    id: 'jadwal',
    label: 'Jadwal & Lokasi',
    wizardLabel: 'Jadwal dan Lokasi',
    description: 'Waktu dan tempat event',
    icon: CalendarClock,
  },
  {
    id: 'registrasi',
    label: 'Registrasi',
    description: 'Kuota, approval, dan visibilitas',
    icon: ClipboardList,
  },
];

interface EventFormValues {
  organizationId: string;
  name: string;
  categoryId: string;
  description: string;
  locationType: 'physical' | 'online' | 'hybrid';
  locationName: string;
  address: string;
  onlineUrl: string;
  timezone: string;
  startsAt: string;
  endsAt: string;
  capacity: string;
  registrationType: 'open' | 'closed';
  registrationApprovalMode: 'auto_confirm' | 'manual_approval';
  sessionRsvpEnabled: boolean;
  visibility: 'public' | 'unlisted' | 'private';
  registrationOpensAt: string;
  registrationClosesAt: string;
}

const tabFieldKeys: Record<EventFormTab, Array<keyof EventFormValues>> = {
  informasi: ['name', 'categoryId', 'description'],
  jadwal: [
    'locationType',
    'locationName',
    'address',
    'onlineUrl',
    'timezone',
    'startsAt',
    'endsAt',
  ],
  registrasi: [
    'registrationType',
    'registrationApprovalMode',
    'capacity',
    'sessionRsvpEnabled',
    'visibility',
    'registrationOpensAt',
    'registrationClosesAt',
  ],
};

function buildInitialValues(
  initialEvent: EventDetail | undefined,
  initialOrganizationId: string | undefined,
  organizations: OrganizationSummary[],
): EventFormValues {
  const initialTimezone = initialEvent?.timezone ?? 'Asia/Jakarta';

  return {
    organizationId:
      initialEvent?.organizationId ?? initialOrganizationId ?? organizations[0]?.id ?? '',
    name: initialEvent?.name ?? '',
    categoryId: initialEvent?.categoryId ?? '',
    description: initialEvent?.description ?? '',
    locationType: initialEvent?.locationType ?? 'physical',
    locationName: initialEvent?.locationName ?? '',
    address: initialEvent?.address ?? '',
    onlineUrl: initialEvent?.onlineUrl ?? '',
    timezone: initialTimezone,
    startsAt: initialEvent
      ? toDateTimeLocal(initialEvent.startsAt, initialEvent.timezone)
      : defaultDateTimeLocal(7, '09:00', initialTimezone),
    endsAt: initialEvent
      ? toDateTimeLocal(initialEvent.endsAt, initialEvent.timezone)
      : defaultDateTimeLocal(7, '12:00', initialTimezone),
    capacity: initialEvent?.capacity ? String(initialEvent.capacity) : '',
    registrationType: initialEvent?.registrationType ?? 'closed',
    registrationApprovalMode: initialEvent?.registrationApprovalMode ?? 'auto_confirm',
    sessionRsvpEnabled: initialEvent?.sessionRsvpEnabled ?? false,
    visibility: initialEvent?.visibility ?? 'unlisted',
    registrationOpensAt: initialEvent?.registrationOpensAt
      ? toDateTimeLocal(initialEvent.registrationOpensAt, initialEvent.timezone)
      : '',
    registrationClosesAt: initialEvent?.registrationClosesAt
      ? toDateTimeLocal(initialEvent.registrationClosesAt, initialEvent.timezone)
      : '',
  };
}

export function EventForm({
  mode,
  organizations,
  categories,
  initialEvent,
  initialOrganizationId,
}: EventFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const posterInputRef = useRef<HTMLInputElement>(null);
  const initialValues = buildInitialValues(initialEvent, initialOrganizationId, organizations);
  const [organizationId, setOrganizationId] = useState(initialValues.organizationId);
  const [name, setName] = useState(initialValues.name);
  const [categoryId, setCategoryId] = useState(initialValues.categoryId);
  const [description, setDescription] = useState(initialValues.description);
  const [posterUrl, setPosterUrl] = useState(initialEvent?.posterUrl ?? '');
  const [locationType, setLocationType] = useState<'physical' | 'online' | 'hybrid'>(
    initialValues.locationType,
  );
  const [locationName, setLocationName] = useState(initialValues.locationName);
  const [address, setAddress] = useState(initialValues.address);
  const [onlineUrl, setOnlineUrl] = useState(initialValues.onlineUrl);
  const [timezone, setTimezone] = useState(initialValues.timezone);
  const [startsAt, setStartsAt] = useState(initialValues.startsAt);
  const [endsAt, setEndsAt] = useState(initialValues.endsAt);
  const [capacity, setCapacity] = useState(initialValues.capacity);
  const [registrationType, setRegistrationType] = useState<'open' | 'closed'>(
    initialValues.registrationType,
  );
  const [registrationApprovalMode, setRegistrationApprovalMode] = useState<
    'auto_confirm' | 'manual_approval'
  >(initialValues.registrationApprovalMode);
  const [sessionRsvpEnabled, setSessionRsvpEnabled] = useState(initialValues.sessionRsvpEnabled);
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>(
    initialValues.visibility,
  );
  const [registrationOpensAt, setRegistrationOpensAt] = useState(initialValues.registrationOpensAt);
  const [registrationClosesAt, setRegistrationClosesAt] = useState(
    initialValues.registrationClosesAt,
  );
  const [error, setError] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [deletePosterOpen, setDeletePosterOpen] = useState(false);
  const [pendingPosterFile, setPendingPosterFile] = useState<File | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [wizardStep, setWizardStep] = useState(1);
  const tabParam = searchParams.get('tab');
  const activeTab: EventFormTab = formTabs.some((item) => item.id === tabParam)
    ? (tabParam as EventFormTab)
    : 'informasi';
  const currentValues: EventFormValues = {
    organizationId,
    name,
    categoryId,
    description,
    locationType,
    locationName,
    address,
    onlineUrl,
    timezone,
    startsAt,
    endsAt,
    capacity,
    registrationType,
    registrationApprovalMode,
    sessionRsvpEnabled,
    visibility,
    registrationOpensAt,
    registrationClosesAt,
  };
  const activeTabLabel = formTabs.find((item) => item.id === activeTab)?.label ?? 'ini';
  const isActiveTabDirty = tabFieldKeys[activeTab].some(
    (key) => currentValues[key] !== initialValues[key],
  );

  function resetActiveTab() {
    switch (activeTab) {
      case 'informasi':
        setName(initialValues.name);
        setCategoryId(initialValues.categoryId);
        setDescription(initialValues.description);
        break;
      case 'jadwal':
        setLocationType(initialValues.locationType);
        setLocationName(initialValues.locationName);
        setAddress(initialValues.address);
        setOnlineUrl(initialValues.onlineUrl);
        setTimezone(initialValues.timezone);
        setStartsAt(initialValues.startsAt);
        setEndsAt(initialValues.endsAt);
        break;
      case 'registrasi':
        setCapacity(initialValues.capacity);
        setRegistrationType(initialValues.registrationType);
        setRegistrationApprovalMode(initialValues.registrationApprovalMode);
        setSessionRsvpEnabled(initialValues.sessionRsvpEnabled);
        setVisibility(initialValues.visibility);
        setRegistrationOpensAt(initialValues.registrationOpensAt);
        setRegistrationClosesAt(initialValues.registrationClosesAt);
        break;
    }

    setError(null);
  }

  function confirmReset() {
    resetActiveTab();
    setResetDialogOpen(false);
    toast.info(`Perubahan pada tab ${activeTabLabel} telah dibatalkan.`, 'Perubahan dibatalkan');
  }

  function selectTab(tab: EventFormTab) {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', tab);
    setSearchParams(nextParams, { replace: true });
  }

  function validateStep(step: number): string | null {
    if (step === 1) {
      if (!organizationId) {
        return 'Pilih organisasi terlebih dahulu.';
      }
      if (!name.trim()) {
        return 'Nama event wajib diisi.';
      }
    }

    if (step === 2) {
      if (!startsAt || !endsAt) {
        return 'Waktu mulai dan selesai event wajib diisi.';
      }

      const startIso = fromDateTimeLocal(startsAt, timezone);
      const endIso = fromDateTimeLocal(endsAt, timezone);

      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        return 'Waktu selesai harus setelah waktu mulai.';
      }
    }

    if (step === 3 && registrationOpensAt && registrationClosesAt) {
      const opensIso = fromDateTimeLocal(registrationOpensAt, timezone);
      const closesIso = fromDateTimeLocal(registrationClosesAt, timezone);

      if (new Date(closesIso).getTime() <= new Date(opensIso).getTime()) {
        return 'Penutupan registrasi harus setelah pembukaan registrasi.';
      }
    }

    return null;
  }

  function getStepError(step: number): string | null {
    try {
      return validateStep(step);
    } catch {
      return 'Zona waktu tidak valid.';
    }
  }

  function isStepValid(step: number) {
    return getStepError(step) === null;
  }

  function goToStep(step: number) {
    setError(null);

    if (mode === 'create' && step > wizardStep) {
      for (let candidate = wizardStep; candidate < step; candidate += 1) {
        const message = getStepError(candidate);
        if (message) {
          setError(message);
          toast.error(message, 'Validasi gagal');
          setWizardStep(candidate);
          return;
        }
      }
    }

    setWizardStep(step);
  }

  function buildEventSchedulePayload() {
    if (!startsAt || !endsAt) {
      throw new Error('Waktu mulai dan selesai event wajib diisi.');
    }

    const startIso = fromDateTimeLocal(startsAt, timezone);
    const endIso = fromDateTimeLocal(endsAt, timezone);

    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      throw new Error('Waktu selesai harus setelah waktu mulai.');
    }

    return { startsAt: startIso, endsAt: endIso };
  }

  function buildRegistrationSchedulePayload() {
    const registrationOpensIso = registrationOpensAt
      ? fromDateTimeLocal(registrationOpensAt, timezone)
      : null;
    const registrationClosesIso = registrationClosesAt
      ? fromDateTimeLocal(registrationClosesAt, timezone)
      : null;

    if (
      registrationOpensIso &&
      registrationClosesIso &&
      new Date(registrationClosesIso).getTime() <= new Date(registrationOpensIso).getTime()
    ) {
      throw new Error('Penutupan registrasi harus setelah pembukaan registrasi.');
    }

    return {
      registrationOpensAt: registrationOpensIso,
      registrationClosesAt: registrationClosesIso,
    };
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (mode === 'create') {
        if (!organizationId) {
          throw new Error('Pilih organisasi terlebih dahulu.');
        }
        if (!name.trim()) {
          throw new Error('Nama event wajib diisi.');
        }

        const eventSchedule = buildEventSchedulePayload();
        const registrationSchedule = buildRegistrationSchedulePayload();

        const response = await apiFetch<{ event: EventSummary }>(
          `/organizations/${organizationId}/events`,
          {
            method: 'POST',
            body: JSON.stringify({
              name: name.trim(),
              categoryId: categoryId || null,
              description: description.trim() || null,
              locationType,
              locationName: locationName.trim() || null,
              address: address.trim() || null,
              onlineUrl: onlineUrl.trim() || null,
              timezone,
              ...eventSchedule,
              capacity: capacity ? Number(capacity) : null,
              registrationType,
              registrationApprovalMode,
              sessionRsvpEnabled,
              visibility,
              ...registrationSchedule,
            }),
          },
        );
        return response.data.event;
      }

      let payload: Record<string, unknown>;

      if (activeTab === 'informasi') {
        if (!name.trim()) {
          throw new Error('Nama event wajib diisi.');
        }

        payload = {
          name: name.trim(),
          categoryId: categoryId || null,
          description: description.trim() || null,
        };
      } else if (activeTab === 'jadwal') {
        payload = {
          locationType,
          locationName: locationName.trim() || null,
          address: address.trim() || null,
          onlineUrl: onlineUrl.trim() || null,
          timezone,
          ...buildEventSchedulePayload(),
        };
      } else {
        payload = {
          capacity: capacity ? Number(capacity) : null,
          registrationType,
          registrationApprovalMode,
          sessionRsvpEnabled,
          visibility,
          ...buildRegistrationSchedulePayload(),
        };
      }

      const response = await apiFetch<{ event: EventSummary }>(`/events/${initialEvent!.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      return response.data.event;
    },
    onSuccess: (event) => {
      toast.success(
        mode === 'create'
          ? 'Event berhasil dibuat.'
          : `Perubahan pada tab ${activeTabLabel} berhasil disimpan.`,
      );

      if (mode === 'edit') {
        void queryClient.invalidateQueries({ queryKey: ['event', event.id] });
        void queryClient.invalidateQueries({ queryKey: ['events'] });
        return;
      }

      navigate(`/app/events/${event.id}`);
    },
    onError: (mutationError) => {
      const message =
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal menyimpan event.';

      setError(message);
      toast.error(message, mode === 'create' ? 'Gagal membuat event' : 'Gagal menyimpan event');
    },
  });

  function invalidateEventQueries(event: EventDetail) {
    void queryClient.invalidateQueries({ queryKey: ['event', event.id] });
    void queryClient.invalidateQueries({ queryKey: ['events'] });
    void queryClient.invalidateQueries({ queryKey: ['public-events'] });
    void queryClient.invalidateQueries({ queryKey: ['public-event', event.slug] });
  }

  const posterUploadMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!initialEvent) {
        throw new Error('Simpan event terlebih dahulu sebelum mengunggah poster.');
      }

      const formData = new FormData();
      formData.append('file', file);
      const response = await apiUpload<{ event: EventDetail }>(
        `/events/${initialEvent.id}/poster`,
        formData,
      );
      return response.data.event;
    },
    onSuccess: (event) => {
      setPendingPosterFile(null);
      setPosterUrl(event.posterUrl ?? '');
      setError(null);
      toast.success('Poster event berhasil diunggah.');
      invalidateEventQueries(event);
    },
    onError: (mutationError) => {
      const message =
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal mengunggah poster event.';
      setError(message);
      toast.error(message, 'Gagal mengunggah poster');
    },
  });

  const posterDeleteMutation = useMutation({
    mutationFn: async () => {
      if (!initialEvent) {
        throw new Error('Event belum tersedia.');
      }

      const response = await apiFetch<{ event: EventDetail }>(`/events/${initialEvent.id}/poster`, {
        method: 'DELETE',
      });
      return response.data.event;
    },
    onSuccess: (event) => {
      setPosterUrl(event.posterUrl ?? '');
      setDeletePosterOpen(false);
      setError(null);
      toast.success('Poster event dihapus.');
      invalidateEventQueries(event);
    },
    onError: (mutationError) => {
      const message =
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal menghapus poster event.';
      setError(message);
      toast.error(message, 'Gagal menghapus poster');
    },
  });

  const posterBusy = posterUploadMutation.isPending || posterDeleteMutation.isPending;

  function handlePosterFileChange(input: ChangeEvent<HTMLInputElement>) {
    const file = input.target.files?.[0];
    input.target.value = '';

    if (!file) {
      return;
    }

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Poster harus berupa gambar PNG, JPG, atau WebP.');
      return;
    }

    if (file.size > MAX_POSTER_SIZE) {
      setError('Ukuran poster maksimal 5 MB.');
      return;
    }

    setError(null);
    setPendingPosterFile(file);
  }

  function closePosterDialog() {
    if (posterUploadMutation.isPending) {
      return;
    }

    setPendingPosterFile(null);
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (mode === 'create' && wizardStep < 3) {
      goToStep(wizardStep + 1);
      return;
    }

    if (mode === 'create') {
      const message = getStepError(3);
      if (message) {
        setError(message);
        toast.error(message, 'Validasi gagal');
        return;
      }
    }

    mutation.mutate();
  }

  const informasiFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      {mode === 'create' ? (
        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-slate-700">Organisasi</p>
          <SearchableSelect
            value={organizationId}
            onChange={setOrganizationId}
            options={[
              { value: '', label: 'Pilih organisasi' },
              ...organizations.map((organization) => ({
                value: organization.id,
                label: organization.name,
              })),
            ]}
            placeholder="Pilih organisasi"
            searchPlaceholder="Cari organisasi..."
            ariaLabel="Pilih organisasi"
            className="mt-1.5"
          />
        </div>
      ) : null}

      <div className="sm:col-span-2">
        <Input
          label="Nama event"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Contoh: Seminar Teknologi 2027"
          maxLength={160}
          required
        />
      </div>

      <div>
        <p className="text-sm font-medium text-slate-700">Kategori</p>
        <SearchableSelect
          value={categoryId}
          onChange={setCategoryId}
          options={[
            { value: '', label: 'Tanpa kategori' },
            ...categories.map((category) => ({
              value: category.id,
              label: category.name,
            })),
          ]}
          placeholder="Tanpa kategori"
          searchPlaceholder="Cari kategori..."
          ariaLabel="Kategori event"
          className="mt-1.5"
        />
      </div>

      <div className="sm:col-span-2">
        <p className="text-sm font-medium text-slate-700">Poster event</p>
        {mode === 'edit' ? (
          <div className="mt-1.5 flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-start">
            <div className="flex h-40 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 sm:w-64">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt="Pratinjau poster event"
                  className="size-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-slate-400">
                  <ImagePlus className="size-7" aria-hidden="true" />
                  <span className="text-xs">Belum ada poster</span>
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs leading-5 text-slate-500">
                Opsional. Poster tampil di halaman publik event dan katalog event. Pilih file untuk
                melihat pratinjau, menentukan rasio, dan menyesuaikan posisi sebelum disimpan.
                Format PNG, JPG, atau WebP, maksimal 5 MB.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  ref={posterInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Pilih file poster event"
                  onChange={handlePosterFileChange}
                  disabled={posterBusy}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => posterInputRef.current?.click()}
                  disabled={posterBusy}
                >
                  {posterUploadMutation.isPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="size-4" aria-hidden="true" />
                  )}
                  {posterUrl ? 'Ganti poster' : 'Unggah poster'}
                </Button>
                {posterUrl ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => {
                      posterDeleteMutation.reset();
                      setDeletePosterOpen(true);
                    }}
                    disabled={posterBusy}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Hapus
                  </Button>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Rasio yang tersedia: 3:4, 4:5, 1:1, 16:9, atau 9:16. Rasio dipilih sebelum poster
                disimpan.
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-1.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-500">
            Poster dapat diunggah setelah event dibuat melalui menu <strong>Atur Event</strong>.
          </p>
        )}
      </div>

      <div className="sm:col-span-2">
        <Textarea
          label="Deskripsi"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
          maxLength={5000}
          placeholder="Deskripsi event untuk halaman publik..."
          hint="Maksimal 5.000 karakter."
        />
      </div>
    </div>
  );

  const jadwalFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="text-sm font-medium text-slate-700">Tipe lokasi</p>
        <SearchableSelect
          value={locationType}
          onChange={(value) => setLocationType(value as 'physical' | 'online' | 'hybrid')}
          options={[
            { value: 'physical', label: 'Lokasi fisik' },
            { value: 'online', label: 'Online' },
            { value: 'hybrid', label: 'Hybrid' },
          ]}
          searchPlaceholder="Cari tipe lokasi..."
          ariaLabel="Tipe lokasi"
          className="mt-1.5"
        />
      </div>

      <Input
        label="Zona waktu"
        value={timezone}
        onChange={(event) => setTimezone(event.target.value)}
        list="event-timezone-options"
        hint="Contoh: Asia/Jakarta"
        required
      />
      <datalist id="event-timezone-options">
        <option value="Asia/Jakarta" />
        <option value="Asia/Makassar" />
        <option value="Asia/Jayapura" />
        <option value="UTC" />
      </datalist>

      {locationType !== 'online' ? (
        <>
          <Input
            label="Nama lokasi"
            value={locationName}
            onChange={(event) => setLocationName(event.target.value)}
            placeholder="Nama gedung atau ruangan"
          />
          <Input
            label="Alamat"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Alamat lengkap"
          />
        </>
      ) : null}

      {locationType !== 'physical' ? (
        <div className="sm:col-span-2">
          <Input
            label="URL online"
            value={onlineUrl}
            onChange={(event) => setOnlineUrl(event.target.value)}
            placeholder="https://meet.example.com/..."
          />
        </div>
      ) : null}

      <Input
        label="Mulai"
        type="datetime-local"
        value={startsAt}
        onChange={(event) => setStartsAt(event.target.value)}
        required
      />
      <Input
        label="Selesai"
        type="datetime-local"
        value={endsAt}
        onChange={(event) => setEndsAt(event.target.value)}
        required
      />
    </div>
  );

  const registrasiFields = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="text-sm font-medium text-slate-700">Jenis registrasi</p>
        <SearchableSelect
          value={registrationType}
          onChange={(value) => setRegistrationType(value as 'open' | 'closed')}
          options={[
            { value: 'open', label: 'Open registration' },
            { value: 'closed', label: 'Closed / manual' },
          ]}
          searchPlaceholder="Cari jenis registrasi..."
          ariaLabel="Jenis registrasi"
          className="mt-1.5"
        />
      </div>

      <div>
        <p className="text-sm font-medium text-slate-700">Approval peserta</p>
        <SearchableSelect
          value={registrationApprovalMode}
          onChange={(value) =>
            setRegistrationApprovalMode(value as 'auto_confirm' | 'manual_approval')
          }
          options={[
            { value: 'auto_confirm', label: 'Otomatis confirmed' },
            { value: 'manual_approval', label: 'Perlu approval organizer' },
          ]}
          searchPlaceholder="Cari mode approval..."
          ariaLabel="Approval peserta"
          className="mt-1.5"
        />
      </div>

      <Input
        label="Kuota event"
        type="number"
        min={1}
        value={capacity}
        onChange={(event) => setCapacity(event.target.value)}
        placeholder="Tidak dibatasi"
        hint="Opsional"
      />

      <label className="flex items-start gap-2.5 text-sm leading-6 text-slate-600 sm:col-span-2">
        <input
          type="checkbox"
          checked={sessionRsvpEnabled}
          onChange={(event) => setSessionRsvpEnabled(event.target.checked)}
          className="mt-1 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
        />
        <span>
          Aktifkan RSVP sesi
          <span className="block text-xs text-slate-500">
            Peserta dapat memilih sesi saat registrasi publik. Kapasitas tiap sesi menjadi batas
            RSVP.
          </span>
        </span>
      </label>

      <div>
        <p className="text-sm font-medium text-slate-700">Visibilitas</p>
        <SearchableSelect
          value={visibility}
          onChange={(value) => setVisibility(value as 'public' | 'unlisted' | 'private')}
          options={[
            { value: 'public', label: 'Public — tampil di katalog' },
            { value: 'unlisted', label: 'Unlisted — akses via tautan' },
            { value: 'private', label: 'Private — hanya peserta manual' },
          ]}
          searchPlaceholder="Cari visibilitas..."
          ariaLabel="Visibilitas event"
          className="mt-1.5"
        />
      </div>

      <Input
        label="Registrasi dibuka"
        type="datetime-local"
        value={registrationOpensAt}
        onChange={(event) => setRegistrationOpensAt(event.target.value)}
        hint="Opsional"
      />
      <Input
        label="Registrasi ditutup"
        type="datetime-local"
        value={registrationClosesAt}
        onChange={(event) => setRegistrationClosesAt(event.target.value)}
        hint="Opsional"
      />
    </div>
  );

  if (mode === 'create') {
    const currentStep = formTabs[wizardStep - 1]!;
    const stepValidity = formTabs.map((_, index) => isStepValid(index + 1));
    const canOpenStep = (stepNumber: number) =>
      stepNumber <= wizardStep || stepValidity.slice(0, stepNumber - 1).every(Boolean);

    return (
      <form onSubmit={handleSubmit} className="space-y-5">
        <Card className="p-5">
          <ol className="grid gap-3 sm:grid-cols-3">
            {formTabs.map((item, index) => {
              const Icon = item.icon;
              const stepNumber = index + 1;
              const isActive = wizardStep === stepNumber;
              const isComplete = stepNumber < wizardStep;
              const isLocked = !isActive && !canOpenStep(stepNumber);

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => goToStep(stepNumber)}
                    disabled={isLocked}
                    aria-current={isActive ? 'step' : undefined}
                    title={isLocked ? 'Lengkapi langkah sebelumnya terlebih dahulu.' : undefined}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors',
                      isActive
                        ? 'border-brand-200 bg-brand-50 text-brand-700'
                        : isComplete
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                      isLocked
                        ? 'cursor-not-allowed opacity-50 hover:border-slate-200 hover:bg-white'
                        : '',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                        isActive
                          ? 'bg-brand-600 text-white'
                          : isComplete
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-500',
                      )}
                    >
                      {isComplete ? <Check className="size-4" aria-hidden="true" /> : stepNumber}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-medium uppercase tracking-[0.14em] opacity-70">
                        Langkah {stepNumber}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        {item.wizardLabel ?? item.label}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Card>

        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800"
          >
            {error}
          </p>
        ) : null}

        <Card className="p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-600">
            Langkah {wizardStep} dari {formTabs.length}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">
            {currentStep.wizardLabel ?? currentStep.label}
          </h2>
          <p className="mt-1 text-sm text-slate-500">{currentStep.description}</p>
          <div className="mt-5">
            {wizardStep === 1
              ? informasiFields
              : wizardStep === 2
                ? jadwalFields
                : registrasiFields}
          </div>
        </Card>

        <StickyFormActions>
          <Link to="/app/events" className={buttonClasses({ variant: 'secondary' })}>
            Batal
          </Link>
          {wizardStep > 1 ? (
            <Button
              key="previous"
              type="button"
              variant="secondary"
              onClick={(event) => {
                event.preventDefault();
                goToStep(wizardStep - 1);
              }}
            >
              Kembali
            </Button>
          ) : null}
          {wizardStep < formTabs.length ? (
            <Button
              key="next"
              type="button"
              onClick={(event) => {
                event.preventDefault();
                goToStep(wizardStep + 1);
              }}
            >
              Lanjut
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button key="submit" type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              Buat Event
            </Button>
          )}
        </StickyFormActions>
      </form>
    );
  }

  const activeTabTitle =
    activeTab === 'informasi'
      ? 'Informasi event'
      : activeTab === 'jadwal'
        ? 'Jadwal dan lokasi'
        : 'Registrasi';
  const activeTabFields =
    activeTab === 'informasi'
      ? informasiFields
      : activeTab === 'jadwal'
        ? jadwalFields
        : registrasiFields;

  const formActions = (
    <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
      {isActiveTabDirty ? (
        <Button
          key="cancel"
          type="button"
          variant="secondary"
          onClick={() => setResetDialogOpen(true)}
          disabled={mutation.isPending}
        >
          Batal
        </Button>
      ) : null}
      <Button key="submit" type="submit" disabled={mutation.isPending || posterBusy}>
        {mutation.isPending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Save className="size-4" aria-hidden="true" />
        )}
        Simpan Perubahan
      </Button>
    </div>
  );

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
          <Card className="min-w-0 p-2 lg:sticky lg:top-24">
            <nav
              className="flex gap-1 overflow-x-auto lg:flex-col"
              aria-label="Bagian formulir event"
            >
              {formTabs.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex min-w-44 items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors',
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                    )}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span
                        className={cn(
                          'mt-0.5 block text-xs leading-5',
                          isActive ? 'text-brand-600' : 'text-slate-500',
                        )}
                      >
                        {item.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>
          </Card>

          <div className="min-w-0">
            <Card className="p-6">
              <h2 className="text-base font-semibold text-slate-900">{activeTabTitle}</h2>
              <div className="mt-5">{activeTabFields}</div>

              {error ? (
                <p
                  role="alert"
                  className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800"
                >
                  {error}
                </p>
              ) : null}

              {formActions}
            </Card>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={resetDialogOpen}
        title="Batalkan perubahan?"
        description="Semua perubahan yang belum disimpan pada tab ini akan dihilangkan dan dikembalikan ke data terakhir yang tersimpan."
        confirmLabel="Ya, batalkan"
        cancelLabel="Lanjut mengedit"
        onClose={() => setResetDialogOpen(false)}
        onConfirm={confirmReset}
      />

      <ConfirmDialog
        open={deletePosterOpen}
        title="Hapus poster event?"
        description="Poster akan dihapus dari halaman publik event dan katalog event. Anda dapat mengunggah poster baru kapan saja."
        confirmLabel="Hapus poster"
        variant="danger"
        busy={posterDeleteMutation.isPending}
        error={
          posterDeleteMutation.error instanceof ApiError
            ? posterDeleteMutation.error.message
            : posterDeleteMutation.error instanceof Error
              ? posterDeleteMutation.error.message
              : null
        }
        onClose={() => {
          if (!posterDeleteMutation.isPending) {
            setDeletePosterOpen(false);
          }
        }}
        onConfirm={() => posterDeleteMutation.mutate()}
      />

      {pendingPosterFile ? (
        <ImageCropDialog
          key={`${pendingPosterFile.name}-${pendingPosterFile.size}-${pendingPosterFile.lastModified}`}
          spec={POSTER_CROP_SPEC}
          ratioOptions={POSTER_RATIO_OPTIONS}
          confirmLabel="Simpan poster"
          file={pendingPosterFile}
          busy={posterUploadMutation.isPending}
          error={error}
          onCancel={closePosterDialog}
          onConfirm={(croppedFile) => {
            setError(null);
            posterUploadMutation.mutate(croppedFile);
          }}
        />
      ) : null}
    </>
  );
}
