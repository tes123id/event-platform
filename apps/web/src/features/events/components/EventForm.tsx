import { useMutation } from '@tanstack/react-query';
import type {
  EventCategory,
  EventDetail,
  EventSummary,
  OrganizationSummary,
} from '@event-platform/shared';
import { LoaderCircle, Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { StickyFormActions } from '../../../components/ui/StickyFormActions';
import { useToast } from '../../../components/ui/ToastProvider';
import { Textarea } from '../../../components/ui/Textarea';
import { apiFetch, ApiError } from '../../../lib/api';
import { defaultDateTimeLocal, fromDateTimeLocal, toDateTimeLocal } from '../event-utils';

interface EventFormProps {
  mode: 'create' | 'edit';
  organizations: OrganizationSummary[];
  categories: EventCategory[];
  initialEvent?: EventDetail;
  initialOrganizationId?: string;
}

export function EventForm({
  mode,
  organizations,
  categories,
  initialEvent,
  initialOrganizationId,
}: EventFormProps) {
  const navigate = useNavigate();
  const toast = useToast();
  const initialTimezone = initialEvent?.timezone ?? 'Asia/Jakarta';
  const [organizationId, setOrganizationId] = useState(
    initialEvent?.organizationId ?? initialOrganizationId ?? organizations[0]?.id ?? '',
  );
  const [name, setName] = useState(initialEvent?.name ?? '');
  const [categoryId, setCategoryId] = useState(initialEvent?.categoryId ?? '');
  const [description, setDescription] = useState(initialEvent?.description ?? '');
  const [posterUrl, setPosterUrl] = useState(initialEvent?.posterUrl ?? '');
  const [locationType, setLocationType] = useState<'physical' | 'online' | 'hybrid'>(
    initialEvent?.locationType ?? 'physical',
  );
  const [locationName, setLocationName] = useState(initialEvent?.locationName ?? '');
  const [address, setAddress] = useState(initialEvent?.address ?? '');
  const [onlineUrl, setOnlineUrl] = useState(initialEvent?.onlineUrl ?? '');
  const [timezone, setTimezone] = useState(initialTimezone);
  const [startsAt, setStartsAt] = useState(
    initialEvent
      ? toDateTimeLocal(initialEvent.startsAt, initialEvent.timezone)
      : defaultDateTimeLocal(7, '09:00', initialTimezone),
  );
  const [endsAt, setEndsAt] = useState(
    initialEvent
      ? toDateTimeLocal(initialEvent.endsAt, initialEvent.timezone)
      : defaultDateTimeLocal(7, '12:00', initialTimezone),
  );
  const [capacity, setCapacity] = useState(
    initialEvent?.capacity ? String(initialEvent.capacity) : '',
  );
  const [registrationType, setRegistrationType] = useState<'open' | 'closed'>(
    initialEvent?.registrationType ?? 'closed',
  );
  const [registrationApprovalMode, setRegistrationApprovalMode] = useState<
    'auto_confirm' | 'manual_approval'
  >(initialEvent?.registrationApprovalMode ?? 'auto_confirm');
  const [sessionRsvpEnabled, setSessionRsvpEnabled] = useState(
    initialEvent?.sessionRsvpEnabled ?? false,
  );
  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>(
    initialEvent?.visibility ?? 'unlisted',
  );
  const [registrationOpensAt, setRegistrationOpensAt] = useState(
    initialEvent?.registrationOpensAt
      ? toDateTimeLocal(initialEvent.registrationOpensAt, initialEvent.timezone)
      : '',
  );
  const [registrationClosesAt, setRegistrationClosesAt] = useState(
    initialEvent?.registrationClosesAt
      ? toDateTimeLocal(initialEvent.registrationClosesAt, initialEvent.timezone)
      : '',
  );
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) {
        throw new Error('Nama event wajib diisi.');
      }
      if (!startsAt || !endsAt) {
        throw new Error('Waktu mulai dan selesai event wajib diisi.');
      }

      const startIso = fromDateTimeLocal(startsAt, timezone);
      const endIso = fromDateTimeLocal(endsAt, timezone);

      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        throw new Error('Waktu selesai harus setelah waktu mulai.');
      }

      const opensIso = registrationOpensAt
        ? fromDateTimeLocal(registrationOpensAt, timezone)
        : null;
      const closesIso = registrationClosesAt
        ? fromDateTimeLocal(registrationClosesAt, timezone)
        : null;

      if (opensIso && closesIso && new Date(closesIso).getTime() <= new Date(opensIso).getTime()) {
        throw new Error('Penutupan registrasi harus setelah pembukaan registrasi.');
      }

      const payload = {
        name: name.trim(),
        categoryId: categoryId || null,
        description: description.trim() || null,
        posterUrl: posterUrl.trim() || null,
        locationType,
        locationName: locationName.trim() || null,
        address: address.trim() || null,
        onlineUrl: onlineUrl.trim() || null,
        timezone,
        startsAt: startIso,
        endsAt: endIso,
        capacity: capacity ? Number(capacity) : null,
        registrationType,
        registrationApprovalMode,
        sessionRsvpEnabled,
        visibility,
        registrationOpensAt: opensIso,
        registrationClosesAt: closesIso,
      };

      if (mode === 'create') {
        if (!organizationId) {
          throw new Error('Pilih organisasi terlebih dahulu.');
        }
        const response = await apiFetch<{ event: EventSummary }>(
          `/organizations/${organizationId}/events`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        );
        return response.data.event;
      }

      const response = await apiFetch<{ event: EventSummary }>(`/events/${initialEvent!.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      return response.data.event;
    },
    onSuccess: (event) => {
      toast.success(mode === 'create' ? 'Event berhasil dibuat.' : 'Event berhasil diperbarui.');
      navigate(`/app/events/${event.id}`);
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal menyimpan event.',
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <Card className="p-6">
        <h2 className="text-base font-semibold text-slate-900">Informasi event</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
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

          <Input
            label="Poster URL"
            value={posterUrl}
            onChange={(event) => setPosterUrl(event.target.value)}
            placeholder="https://..."
            hint="Opsional"
          />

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
      </Card>

      <Card className="p-6">
        <h2 className="text-base font-semibold text-slate-900">Jadwal dan lokasi</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
      </Card>

      <Card className="p-6">
        <h2 className="text-base font-semibold text-slate-900">Registrasi</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
      </Card>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800">
          {error}
        </p>
      ) : null}

      <StickyFormActions>
        <Link
          to={initialEvent ? `/app/events/${initialEvent.id}` : '/app/events'}
          className={buttonClasses({ variant: 'secondary' })}
        >
          Batal
        </Link>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="size-4" aria-hidden="true" />
          )}
          {mode === 'create' ? 'Buat Event' : 'Simpan Perubahan'}
        </Button>
      </StickyFormActions>
    </form>
  );
}
