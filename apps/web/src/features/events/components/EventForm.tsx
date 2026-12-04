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

const selectClass =
  'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

export function EventForm({
  mode,
  organizations,
  categories,
  initialEvent,
  initialOrganizationId,
}: EventFormProps) {
  const navigate = useNavigate();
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
              <label className="block text-sm font-medium text-slate-700">
                Organisasi
                <select
                  value={organizationId}
                  onChange={(event) => setOrganizationId(event.target.value)}
                  className={`${selectClass} mt-1.5`}
                  required
                >
                  <option value="">Pilih organisasi</option>
                  {organizations.map((organization) => (
                    <option key={organization.id} value={organization.id}>
                      {organization.name}
                    </option>
                  ))}
                </select>
              </label>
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

          <label className="block text-sm font-medium text-slate-700">
            Kategori
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className={`${selectClass} mt-1.5`}
            >
              <option value="">Tanpa kategori</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>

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
          <label className="block text-sm font-medium text-slate-700">
            Tipe lokasi
            <select
              value={locationType}
              onChange={(event) =>
                setLocationType(event.target.value as 'physical' | 'online' | 'hybrid')
              }
              className={`${selectClass} mt-1.5`}
            >
              <option value="physical">Lokasi fisik</option>
              <option value="online">Online</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </label>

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
          <label className="block text-sm font-medium text-slate-700">
            Jenis registrasi
            <select
              value={registrationType}
              onChange={(event) => setRegistrationType(event.target.value as 'open' | 'closed')}
              className={`${selectClass} mt-1.5`}
            >
              <option value="open">Open registration</option>
              <option value="closed">Closed / manual</option>
            </select>
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Approval peserta
            <select
              value={registrationApprovalMode}
              onChange={(event) =>
                setRegistrationApprovalMode(
                  event.target.value as 'auto_confirm' | 'manual_approval',
                )
              }
              className={`${selectClass} mt-1.5`}
            >
              <option value="auto_confirm">Otomatis confirmed</option>
              <option value="manual_approval">Perlu approval organizer</option>
            </select>
          </label>

          <Input
            label="Kuota event"
            type="number"
            min={1}
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
            placeholder="Tidak dibatasi"
            hint="Opsional"
          />

          <label className="block text-sm font-medium text-slate-700">
            Visibilitas
            <select
              value={visibility}
              onChange={(event) =>
                setVisibility(event.target.value as 'public' | 'unlisted' | 'private')
              }
              className={`${selectClass} mt-1.5`}
            >
              <option value="public">Public — tampil di katalog</option>
              <option value="unlisted">Unlisted — akses via tautan</option>
              <option value="private">Private — hanya peserta manual</option>
            </select>
          </label>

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

      <div className="flex flex-wrap justify-end gap-2">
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
      </div>
    </form>
  );
}
