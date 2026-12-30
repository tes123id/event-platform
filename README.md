# EventPlatform

Platform multi-tenant untuk mengelola event, sesi, peserta, registrasi, QR Code, check-in, dan laporan.

**Status saat ini:** seluruh modul MVP dan enhancement yang direncanakan sudah tersedia, termasuk keamanan akun dan pembersihan navigasi. Platform siap untuk UAT staging dan go-live; sign-off bisnis serta deployment production tetap memerlukan konfigurasi infrastruktur nyata.

Peningkatan UX terbaru: pencarian global (`/`), menu akun, switcher organisasi/event di topbar, sidebar kontekstual workspace/event, check-in manual langsung dari sidebar, laporan mengikuti event aktif, dialog konfirmasi non-native, combobox searchable, serta filter dan tab yang tersimpan di URL.

- [Rencana pengembangan](docs/RENCANA-PENGEMBANGAN.md)
- [ERD](docs/ERD.md)
- [OpenAPI](docs/openapi.yaml)
- [Runbook](docs/RUNBOOK.md)
- [Instalasi production Nginx + PM2](docs/PRODUCTION-INSTALL.md)
- [Panduan pengguna](docs/USER-GUIDE.md)
- [Security checklist](docs/SECURITY-CHECKLIST.md)
- [UAT](docs/UAT.md)
- [PRD](PRD-Event-Management-Platform.md)

## Stack

| Layer    | Teknologi                                                                               |
| -------- | --------------------------------------------------------------------------------------- |
| Monorepo | pnpm workspaces, TypeScript                                                             |
| Frontend | React 19, Vite 7, TailwindCSS 4, React Router 7, TanStack Query                         |
| Mobile   | Flutter 3.50, `mobile_scanner`, `http`, `flutter_secure_storage`                        |
| Backend  | Node.js, Express 5                                                                      |
| Database | PostgreSQL, Drizzle ORM                                                                 |
| Validasi | Zod                                                                                     |
| Auth     | Opaque session cookie, Argon2id                                                         |
| Logging  | Pino                                                                                    |
| Testing  | Vitest, Supertest, Flutter test                                                         |
| Deploy   | Docker Compose atau Nginx + PM2, Node SSR web server, PostgreSQL, S3-compatible storage |

## Struktur

```text
apps/
  api/       Express API, Drizzle schema, migration, seed
  web/       React SPA, design system, halaman fondasi
  mobile/    Flutter scanner QR untuk operator check-in
packages/
  shared/    Zod schema, konstanta, permission dan role definitions
docs/        Rencana, ERD, OpenAPI
infra/       Tempat konfigurasi deployment
```

## Prasyarat

- Node.js **>= 20.19**
- pnpm **12+**
- PostgreSQL **14+** (disarankan 16)
- Docker (opsional, untuk PostgreSQL/MinIO)
- Flutter **3.50+** dan Android Studio/Xcode (opsional, untuk aplikasi scanner)

## File environment

Ada beberapa file contoh environment dengan fungsi berbeda:

| File contoh                      | Salin menjadi            | Dibaca oleh                           | Isi                                               |
| -------------------------------- | ------------------------ | ------------------------------------- | ------------------------------------------------- |
| `.env.docker.example`            | `.env` (root repo)       | Docker Compose lokal                  | `POSTGRES_*`, `MINIO_*`                           |
| `apps/api/.env.example`          | `apps/api/.env`          | API saat development lokal (`dotenv`) | Konfigurasi API                                   |
| `.env.production.example`        | `.env.production` (root) | PM2 native production                 | Konfigurasi API dan web native                    |
| `.env.docker.production.example` | `.env.docker.production` | Docker Compose production             | `POSTGRES_*`, `WEB_PORT`, dan konfigurasi API/web |
| `apps/web/.env.example`          | `apps/web/.env.local`    | Vite saat development/build frontend  | Hanya `VITE_*` (contoh: Turnstile site key)       |

Aturan singkat:

- **API tidak membaca `.env` di root repo.** API development membaca `apps/api/.env`.
- Root `.env` hanya untuk substitusi variabel Docker Compose lokal (PostgreSQL/MinIO).
- Production native/PM2 memakai `.env.production`.
- Production Docker memakai `.env.docker.production`; Docker membentuk `DATABASE_URL` dari `POSTGRES_*`.
- Jangan membuat `apps/api/.env` di production agar tidak ada dua sumber konfigurasi.
- Jangan menaruh secret di `apps/web/.env.local`; semua `VITE_*` ikut ter-bake ke bundle browser.

## Setup lokal

### 1. Install

```bash
pnpm install
```

### 2. Environment API

```bash
cp apps/api/.env.example apps/api/.env
```

Sesuaikan `DATABASE_URL` dengan PostgreSQL lokal. Contoh:

```env
DATABASE_URL=postgresql://elangmerahapi@localhost:5432/event_platform
```

Jika memakai Docker Compose, gunakan:

```env
DATABASE_URL=postgresql://event_platform:event_platform@localhost:5432/event_platform
```

Captcha Cloudflare Turnstile bersifat opsional.

`apps/api/.env`:

```env
TURNSTILE_SECRET_KEY=
```

`apps/web/.env.local` (salin dari `apps/web/.env.example`):

```env
VITE_TURNSTILE_SITE_KEY=
```

Jika kedua nilai kosong, captcha tidak ditampilkan dan registrasi tetap berjalan normal.

Email dan WhatsApp memakai `@tes123.id/notification-sdk` dan Notif System:

```env
NOTIF_API_URL=https://notif.example.com
NOTIF_API_KEY=ns_xxxxxxxx
WHATSAPP_DEFAULT_COUNTRY_CODE=62
```

Jika `NOTIF_API_URL` atau `NOTIF_API_KEY` kosong, notifikasi email dan WhatsApp dilewati tanpa mengganggu alur registrasi. Koneksi pengirim email dan WhatsApp dipilih oleh Super Admin di **System settings → Channel notifikasi**. Kosongkan pilihan koneksi untuk memakai koneksi aktif default pada channel terkait.

SDK dipasang langsung sebagai dependency Git yang dikunci ke tag rilis:

```json
"@tes123.id/notification-sdk": "git+ssh://git@gitlab.com/tes123.id/sso-apps/notification.git#sdk-v0.4.0"
```

Pastikan akses SSH ke GitLab tersedia saat instalasi dependency/build. Untuk upgrade, ubah tag versi di `apps/api/package.json`, lalu jalankan `pnpm install`.

Jangan pernah menaruh `NOTIF_API_KEY` di frontend.

### 3. Database

Dengan PostgreSQL lokal:

```bash
createdb event_platform
```

Atau dengan Docker:

```bash
cp .env.docker.example .env
docker compose up -d
```

Jika PostgreSQL lokal sudah memakai port `5432`, hentikan service lokal tersebut atau ubah port Compose dan `DATABASE_URL` agar tidak bentrok.

Lalu jalankan migration dan seed:

```bash
pnpm db:migrate
pnpm db:seed
```

Seed membuat:

- 28 permission.
- 5 role sistem: `super_admin`, `org_owner`, `org_manager`, `event_staff`, `checkin_operator`, plus role kustom per organisasi.
- 59 role-permission mapping.
- 6 kategori event.
- Super admin dari `SUPER_ADMIN_EMAIL` dan `SUPER_ADMIN_PASSWORD`.

### 4. Jalankan

```bash
pnpm dev
```

- Web: http://localhost:5173
- API: http://localhost:3000
- Health: http://localhost:3000/health
- Readiness: http://localhost:3000/health/ready
- MinIO Console: http://localhost:9001 (jika Docker aktif)

### 5. Aplikasi scanner Flutter

```bash
cd apps/mobile
flutter pub get
flutter run
```

Login memakai akun `checkin_operator` atau `event_staff` yang sudah disetujui dan ditugaskan ke event. Base URL API dapat diubah dari bagian **Pengaturan server** pada layar login:

- Android emulator: `http://10.0.2.2:3000/api/v1`
- iOS simulator: `http://localhost:3000/api/v1`
- Perangkat fisik: `http://<IP-LAN-komputer>:3000/api/v1`

Build produksi sebaiknya memakai HTTPS. Izin kamera Android/iOS sudah dikonfigurasi; HTTP lokal hanya diizinkan pada manifest debug/profile Android dan local networking iOS.

Fitur scanner:

- Beranda dengan bottom navigation **Beranda**, tombol scan bulat di tengah, dan **Riwayat**; kamera tidak lagi menutupi beranda.
- Pilih event dan sesi yang ditugaskan, lalu buka halaman scanner dari tombol scan.
- Scan QR menampilkan pratinjau nama peserta, nomor registrasi, dan sesi terlebih dahulu. Check-in baru dicatat setelah operator menekan tombol konfirmasi.
- Peserta yang sudah check-in ditandai tanpa membuat attendance baru.
- Input token manual tersedia sebagai fallback jika kamera tidak dapat digunakan.
- Mode offline: konteks event/sesi di-cache dan scan disimpan di antrean perangkat, lalu disinkronkan otomatis ketika koneksi kembali. Sesi login dan data operator juga di-cache agar aplikasi tetap dapat dibuka saat jaringan terputus.
- Ada indikator status check-in, feedback getar/suara, senter, dan ganti kamera.
- Logout meminta konfirmasi dan native splash screen bermerek tersedia di Android/iOS.

Perintah verifikasi mobile:

```bash
cd apps/mobile
flutter analyze
flutter test
```

Bump versi dan build APK release dari root repository:

```bash
pnpm mobile:bump patch
pnpm mobile:build --bump patch --api-base-url https://event.tes123.id/api/v1
```

Detail signing, opsi build, dan lokasi output ada di [`apps/mobile/README.md`](apps/mobile/README.md).

## Perintah

| Perintah                                  | Fungsi                                         |
| ----------------------------------------- | ---------------------------------------------- |
| `pnpm dev`                                | Jalankan API dan web                           |
| `pnpm build`                              | Build shared, API, dan web                     |
| `pnpm --filter @event-platform/web start` | Jalankan web SSR hasil build                   |
| `pnpm typecheck`                          | Typecheck semua workspace                      |
| `pnpm test`                               | Jalankan test                                  |
| `pnpm lint`                               | ESLint seluruh repo                            |
| `pnpm format`                             | Prettier                                       |
| `pnpm db:generate`                        | Generate migration dari schema                 |
| `pnpm db:migrate`                         | Apply migration (development)                  |
| `pnpm db:migrate:prod`                    | Apply migration build production               |
| `pnpm mobile:bump`                        | Naikkan versi aplikasi scanner                 |
| `pnpm mobile:build`                       | Build APK release aplikasi scanner             |
| `pnpm db:seed`                            | Seed data development                          |
| `pnpm db:seed:prod`                       | Seed production dari build + `.env.production` |
| `pnpm db:studio`                          | Drizzle Studio                                 |

## Deployment production

Tersedia dua jalur deployment:

- **Docker Compose** untuk server berbasis container.
- **Nginx + PM2** untuk instalasi native di server Linux. Panduan lengkap:
  [Instalasi production](docs/PRODUCTION-INSTALL.md).

### Docker Compose

```bash
cp .env.docker.production.example .env.docker.production
# isi secret, domain, dan konfigurasi Notif System
docker compose --env-file .env.docker.production -f docker-compose.prod.yml up -d --build
```

Web dijalankan oleh Node SSR server yang menyajikan aset, proxy API, dan menginjeksi meta/JSON-LD event publik. API menjalankan migration saat start. Jalankan seed setelah deploy (idempotent) agar permission, role sistem, dan kategori terbaru tersedia:

```bash
docker compose --env-file .env.docker.production -f docker-compose.prod.yml exec api node dist/db/seed.js
```

Smoke test dan backup:

```bash
BASE_URL=https://domain-anda ./scripts/smoke-test.sh
DATABASE_URL=postgresql://... ./scripts/backup-db.sh
```

Detail operasional ada di [RUNBOOK](docs/RUNBOOK.md). Load test katalog menggunakan [scripts/load-test.js](scripts/load-test.js) dengan k6.

## Database

Schema awal mencakup 28 tabel:

- Identity: `users`, `user_profiles`, `auth_sessions`, `password_reset_tokens`.
- Organization/RBAC: `organizations`, `organization_members`, `organization_invitations`, `roles`, `permissions`, `role_permissions`.
- Event: `event_categories`, `events`, `event_sessions`, `event_staff`, `event_staff_sessions`, `event_custom_fields`, `event_settings`.
- Participant/registration: `participants`, `registrations`, `registration_answers`, `participant_qr_tokens`, `participant_imports`, `participant_import_rows`.
- Attendance/audit: `attendances`, `attendance_logs`, `audit_logs`, `notifications`, `platform_settings`.

Invariant penting sudah ditegakkan di database:

- `users.email`, `organizations.slug`, `events.slug` unik.
- Satu owner aktif per organisasi.
- `(event_id, registration_number)` unik.
- Satu QR aktif per registrasi.
- Satu attendance valid per `(session_id, registration_id)`.
- Foreign key, check constraint waktu, dan index filter utama.

Lihat [ERD](docs/ERD.md) untuk detail relasi.

## API

### Health

| Method | Endpoint        | Status   |
| ------ | --------------- | -------- |
| GET    | `/health`       | Tersedia |
| GET    | `/health/ready` | Tersedia |
| GET    | `/api/v1`       | Tersedia |

### Auth

| Method | Endpoint                               | Status   |
| ------ | -------------------------------------- | -------- |
| POST   | `/api/v1/auth/register`                | Tersedia |
| POST   | `/api/v1/auth/login`                   | Tersedia |
| POST   | `/api/v1/auth/change-password`         | Tersedia |
| PATCH  | `/api/v1/auth/profile`                 | Tersedia |
| POST   | `/api/v1/auth/profile/email/send-code` | Tersedia |
| POST   | `/api/v1/auth/profile/email/verify`    | Tersedia |
| PATCH  | `/api/v1/auth/profile/phone`           | Tersedia |
| POST   | `/api/v1/auth/profile/phone/send-code` | Tersedia |
| POST   | `/api/v1/auth/profile/phone/verify`    | Tersedia |
| POST   | `/api/v1/auth/2fa/setup`               | Tersedia |
| POST   | `/api/v1/auth/2fa/enable`              | Tersedia |
| POST   | `/api/v1/auth/2fa/disable`             | Tersedia |
| POST   | `/api/v1/auth/2fa/email/setup`         | Tersedia |
| POST   | `/api/v1/auth/2fa/email/enable`        | Tersedia |
| POST   | `/api/v1/auth/2fa/email/disable`       | Tersedia |
| POST   | `/api/v1/auth/2fa/email/send`          | Tersedia |
| POST   | `/api/v1/auth/2fa/verify`              | Tersedia |
| POST   | `/api/v1/auth/logout`                  | Tersedia |
| GET    | `/api/v1/auth/me`                      | Tersedia |
| POST   | `/api/v1/auth/forgot-password`         | Tersedia |
| POST   | `/api/v1/auth/reset-password`          | Tersedia |

Cookie session: `emp_session` (`HttpOnly`, `SameSite=Lax`, `Secure` di produksi). Akun baru berstatus `pending` dan hanya bisa melihat status sampai disetujui admin.

### Search

| Method | Endpoint               | Status   |
| ------ | ---------------------- | -------- |
| GET    | `/api/v1/search?q=...` | Tersedia |

Pencarian global mengembalikan organisasi, event, peserta, dan pengguna (super admin) yang dapat diakses pengguna. Topbar memakai shortcut `/`.

### Organizations

| Method | Endpoint                                                 | Status                   |
| ------ | -------------------------------------------------------- | ------------------------ |
| GET    | `/api/v1/organizations`                                  | Tersedia                 |
| POST   | `/api/v1/organizations`                                  | Tersedia (izin platform) |
| GET    | `/api/v1/organizations/:orgId`                           | Tersedia                 |
| PATCH  | `/api/v1/organizations/:orgId`                           | Tersedia                 |
| POST   | `/api/v1/organizations/:orgId/logo`                      | Tersedia (owner)         |
| DELETE | `/api/v1/organizations/:orgId/logo`                      | Tersedia (owner)         |
| GET    | `/api/v1/organizations/:orgId/members`                   | Tersedia (owner)         |
| PATCH  | `/api/v1/organizations/:orgId/members/:memberId`         | Tersedia (owner)         |
| DELETE | `/api/v1/organizations/:orgId/members/:memberId`         | Tersedia (owner)         |
| POST   | `/api/v1/organizations/:orgId/transfer-owner`            | Tersedia (owner)         |
| GET    | `/api/v1/organizations/:orgId/invitations`               | Tersedia (owner)         |
| POST   | `/api/v1/organizations/:orgId/invitations`               | Tersedia (owner)         |
| DELETE | `/api/v1/organizations/:orgId/invitations/:invitationId` | Tersedia (owner)         |
| GET    | `/api/v1/organizations/:orgId/roles`                     | Tersedia (owner)         |
| POST   | `/api/v1/organizations/:orgId/roles`                     | Tersedia (owner)         |
| PATCH  | `/api/v1/organizations/:orgId/roles/:roleId`             | Tersedia (owner)         |
| DELETE | `/api/v1/organizations/:orgId/roles/:roleId`             | Tersedia (owner)         |
| POST   | `/api/v1/invitations/:token/accept`                      | Tersedia                 |

Tenant guard memastikan non-member mendapat 404, dan permission organisasi diperiksa di backend. Role kustom dapat dibuat owner dengan subset permission organisasi; role yang masih dipakai anggota atau undangan tidak dapat dihapus.

Logo organisasi bersifat opsional, menerima PNG/JPG/WebP maksimal 5 MB dengan tampilan rasio 1:1, dan disimpan di `UPLOAD_DIR/organization-logos`. Logo ditampilkan pada daftar organisasi.

### Notifikasi

| Method | Endpoint                                     | Status   |
| ------ | -------------------------------------------- | -------- |
| GET    | `/api/v1/notifications`                      | Tersedia |
| POST   | `/api/v1/notifications/:notificationId/read` | Tersedia |
| POST   | `/api/v1/notifications/read-all`             | Tersedia |

Notifikasi bersifat per pengguna. Unread count dihitung di backend dan dipakai oleh notification bell.

### Events, sessions, staff, dan custom fields

| Method | Endpoint                                                | Status   |
| ------ | ------------------------------------------------------- | -------- |
| GET    | `/api/v1/organizations/:orgId/events`                   | Tersedia |
| POST   | `/api/v1/organizations/:orgId/events`                   | Tersedia |
| GET    | `/api/v1/events/:eventId`                               | Tersedia |
| PATCH  | `/api/v1/events/:eventId`                               | Tersedia |
| DELETE | `/api/v1/events/:eventId`                               | Tersedia |
| POST   | `/api/v1/events/:eventId/poster`                        | Tersedia |
| DELETE | `/api/v1/events/:eventId/poster`                        | Tersedia |
| POST   | `/api/v1/events/:eventId/publish`                       | Tersedia |
| POST   | `/api/v1/events/:eventId/unpublish`                     | Tersedia |
| POST   | `/api/v1/events/:eventId/cancel`                        | Tersedia |
| POST   | `/api/v1/events/:eventId/archive`                       | Tersedia |
| POST   | `/api/v1/events/:eventId/duplicate`                     | Tersedia |
| GET    | `/api/v1/events/:eventId/sessions`                      | Tersedia |
| POST   | `/api/v1/events/:eventId/sessions`                      | Tersedia |
| PATCH  | `/api/v1/events/:eventId/sessions/:sessionId`           | Tersedia |
| DELETE | `/api/v1/events/:eventId/sessions/:sessionId`           | Tersedia |
| POST   | `/api/v1/events/:eventId/sessions/reorder`              | Tersedia |
| POST   | `/api/v1/events/:eventId/sessions/:sessionId/archive`   | Tersedia |
| POST   | `/api/v1/events/:eventId/sessions/:sessionId/unarchive` | Tersedia |
| GET    | `/api/v1/events/:eventId/staff`                         | Tersedia |
| GET    | `/api/v1/events/:eventId/staff/candidates`              | Tersedia |
| POST   | `/api/v1/events/:eventId/staff`                         | Tersedia |
| PATCH  | `/api/v1/events/:eventId/staff/:staffId`                | Tersedia |
| DELETE | `/api/v1/events/:eventId/staff/:staffId`                | Tersedia |
| GET    | `/api/v1/events/:eventId/custom-fields`                 | Tersedia |
| POST   | `/api/v1/events/:eventId/custom-fields`                 | Tersedia |
| PATCH  | `/api/v1/events/:eventId/custom-fields/:fieldId`        | Tersedia |
| DELETE | `/api/v1/events/:eventId/custom-fields/:fieldId`        | Tersedia |

### Sertifikat event

| Method | Endpoint                                                     | Status   |
| ------ | ------------------------------------------------------------ | -------- |
| GET    | `/api/v1/events/:eventId/certificates`                       | Tersedia |
| PATCH  | `/api/v1/events/:eventId/certificates/settings`              | Tersedia |
| POST   | `/api/v1/events/:eventId/certificates/issue`                 | Tersedia |
| POST   | `/api/v1/events/:eventId/certificates/:certificateId/revoke` | Tersedia |
| GET    | `/api/v1/public/certificates/:code`                          | Tersedia |

Sertifikat menyimpan snapshot nama peserta, event, organisasi, dan penanda tangan saat diterbitkan. Kode verifikasi dapat dibuka publik dan sertifikat dapat dicetak atau disimpan sebagai PDF melalui browser.

### Pengumuman event

| Method | Endpoint                                                   | Status   |
| ------ | ---------------------------------------------------------- | -------- |
| GET    | `/api/v1/events/:eventId/announcements`                    | Tersedia |
| POST   | `/api/v1/events/:eventId/announcements`                    | Tersedia |
| GET    | `/api/v1/events/:eventId/invitation-cards`                 | Tersedia |
| GET    | `/api/v1/events/:eventId/invitation-cards/settings`        | Tersedia |
| PATCH  | `/api/v1/events/:eventId/invitation-cards/settings`        | Tersedia |
| POST   | `/api/v1/events/:eventId/invitation-cards/template`        | Tersedia |
| DELETE | `/api/v1/events/:eventId/invitation-cards/template`        | Tersedia |
| GET    | `/api/v1/events/:eventId/invitation-cards/:registrationId` | Tersedia |

Pengumuman dapat dikirim melalui email dan/atau WhatsApp kepada peserta confirmed, pending, atau yang sudah check-in. Maksimal 200 penerima per pengiriman. Channel WhatsApp memerlukan integrasi Notif System yang aktif.

Kartu undangan memakai template gambar portrait/landscape yang diunggah ke `UPLOAD_DIR/invitation-templates`. QR peserta, nama peserta, nama event, tanggal, dan lokasi ditempatkan otomatis, dengan opsi menyembunyikan teks panel agar hanya QR Code yang tampil. Posisi panel/QR dapat diatur atas, tengah, bawah, atau custom, lalu kartu dapat diunduh sebagai PNG.

Poster event bersifat opsional, menerima PNG/JPG/WebP maksimal 5 MB, disimpan di `UPLOAD_DIR/event-posters`, dan ditampilkan pada halaman publik event serta katalog event publik. Sebelum disimpan, poster melewati dialog pratinjau untuk memilih rasio (3:4, 4:5, 1:1, 16:9, atau 9:16) serta mengatur posisi dan zoom hasil potongan.

### Participants, registrations, import, dan QR

| Method | Endpoint                                                           | Status   |
| ------ | ------------------------------------------------------------------ | -------- |
| GET    | `/api/v1/events/:eventId/participants`                             | Tersedia |
| POST   | `/api/v1/events/:eventId/participants`                             | Tersedia |
| PATCH  | `/api/v1/events/:eventId/participants/:registrationId`             | Tersedia |
| POST   | `/api/v1/events/:eventId/participants/import`                      | Tersedia |
| GET    | `/api/v1/events/:eventId/participants/import/template`             | Tersedia |
| GET    | `/api/v1/events/:eventId/participants/import/:importId`            | Tersedia |
| POST   | `/api/v1/events/:eventId/participants/import/:importId/commit`     | Tersedia |
| GET    | `/api/v1/events/:eventId/registrations`                            | Tersedia |
| GET    | `/api/v1/events/:eventId/registrations/:registrationId`            | Tersedia |
| POST   | `/api/v1/events/:eventId/registrations/bulk-approve`               | Tersedia |
| POST   | `/api/v1/events/:eventId/registrations/bulk-reject`                | Tersedia |
| POST   | `/api/v1/events/:eventId/registrations/:registrationId/approve`    | Tersedia |
| POST   | `/api/v1/events/:eventId/registrations/:registrationId/reject`     | Tersedia |
| POST   | `/api/v1/events/:eventId/registrations/:registrationId/cancel`     | Tersedia |
| GET    | `/api/v1/events/:eventId/registrations/:registrationId/qr`         | Tersedia |
| POST   | `/api/v1/events/:eventId/registrations/:registrationId/qr/reissue` | Tersedia |

QR token dibuat acak, disimpan sebagai hash + ciphertext, dan dapat dicabut. Setiap registrasi confirmed memiliki satu QR aktif.

Bulk approve/reject memproses maksimal 50 registrasi per permintaan. Hanya registrasi pending yang diubah; item lain dihitung sebagai skipped.

### Attendance

| Method | Endpoint                                                   | Status   |
| ------ | ---------------------------------------------------------- | -------- |
| GET    | `/api/v1/attendance/context`                               | Tersedia |
| POST   | `/api/v1/attendance/preview`                               | Tersedia |
| POST   | `/api/v1/attendance/verify`                                | Tersedia |
| POST   | `/api/v1/attendance/manual`                                | Tersedia |
| GET    | `/api/v1/events/:eventId/sessions/:sessionId/attendances`  | Tersedia |
| GET    | `/api/v1/events/:eventId/attendance/search`                | Tersedia |
| POST   | `/api/v1/events/:eventId/attendances/:attendanceId/revoke` | Tersedia |

- Scan QR divalidasi terhadap hash token, status QR, event, sesi, window check-in, status registrasi, dan duplikasi. Endpoint `preview` melakukan validasi yang sama tanpa mencatat attendance, sehingga aplikasi mobile dapat menampilkan data peserta lebih dulu.
- Satu attendance valid per `(session_id, registration_id)`; partial unique index mencegah check-in ganda saat request paralel.
- `checkin_operator` hanya dapat mengakses sesi yang ditugaskan. Revoke membutuhkan permission `attendance.correct` (owner/manager) dan menyimpan alasan + audit log.
- Verifikasi manual di web tersedia pada tab **Kehadiran** di detail event. Scanner kamera tersedia di aplikasi Flutter.

### Reports dan audit

| Method | Endpoint                                                               | Status   |
| ------ | ---------------------------------------------------------------------- | -------- |
| GET    | `/api/v1/organizations/:orgId/reports/dashboard`                       | Tersedia |
| GET    | `/api/v1/events/:eventId/reports/overview`                             | Tersedia |
| GET    | `/api/v1/events/:eventId/reports/attendance`                           | Tersedia |
| GET    | `/api/v1/events/:eventId/reports/attendance/export?format=csv\|xlsx`   | Tersedia |
| GET    | `/api/v1/events/:eventId/reports/participants`                         | Tersedia |
| GET    | `/api/v1/events/:eventId/reports/participants/export?format=csv\|xlsx` | Tersedia |
| GET    | `/api/v1/admin/audit-logs`                                             | Tersedia |
| GET    | `/api/v1/admin/audit-logs/export?format=csv\|xlsx`                     | Tersedia |
| POST   | `/api/v1/admin/exports`                                                | Tersedia |
| GET    | `/api/v1/admin/exports`                                                | Tersedia |
| GET    | `/api/v1/admin/exports/:exportId`                                      | Tersedia |
| GET    | `/api/v1/admin/exports/:exportId/download`                             | Tersedia |
| GET    | `/api/v1/admin/reports/overview`                                       | Tersedia |
| GET    | `/api/v1/admin/reports/export?format=csv\|xlsx`                        | Tersedia |

- Dashboard organisasi memakai filter tanggal mulai event dan otomatis membatasi event staff ke event yang ditugaskan.
- Laporan event memakai event timezone untuk batas tanggal registrasi.
- Export membutuhkan permission `report.export`; audit log dan laporan platform hanya untuk super admin.
- Halaman laporan tersedia di `/app/reports` dan tab **Laporan** pada detail event.

### Public

| Method | Endpoint                                        | Status   |
| ------ | ----------------------------------------------- | -------- |
| GET    | `/api/v1/public/branding`                       | Tersedia |
| GET    | `/api/v1/public/categories`                     | Tersedia |
| GET    | `/api/v1/public/events`                         | Tersedia |
| GET    | `/api/v1/public/events/:slug`                   | Tersedia |
| GET    | `/api/v1/public/events/:slug/registration-form` | Tersedia |
| POST   | `/api/v1/public/events/:slug/register`          | Tersedia |
| POST   | `/api/v1/public/registrations/lookup`           | Tersedia |
| GET    | `/api/v1/public/tickets/:token`                 | Tersedia |

Branding publik (nama platform, logo, favicon) tersedia tanpa autentikasi agar dapat dipakai halaman login dan publik. Event public dan unlisted dapat diakses lewat slug; private tidak memiliki halaman publik. Open registration memakai row lock event, validasi kuota, deduplikasi email/telepon, dan rate limit. Job status event berjalan setiap 5 menit untuk transisi `published → ongoing → completed`.

### Admin

| Method | Endpoint                                          | Status   |
| ------ | ------------------------------------------------- | -------- |
| GET    | `/api/v1/admin/dashboard`                         | Tersedia |
| GET    | `/api/v1/admin/users`                             | Tersedia |
| GET    | `/api/v1/admin/users/:id`                         | Tersedia |
| POST   | `/api/v1/admin/users/:id/approve`                 | Tersedia |
| POST   | `/api/v1/admin/users/:id/reject`                  | Tersedia |
| POST   | `/api/v1/admin/users/:id/suspend`                 | Tersedia |
| POST   | `/api/v1/admin/users/:id/reactivate`              | Tersedia |
| POST   | `/api/v1/admin/users/:id/organization-permission` | Tersedia |
| GET    | `/api/v1/admin/organizations`                     | Tersedia |
| POST   | `/api/v1/admin/organizations/:id/suspend`         | Tersedia |
| POST   | `/api/v1/admin/organizations/:id/reactivate`      | Tersedia |
| GET    | `/api/v1/admin/events`                            | Tersedia |
| GET    | `/api/v1/admin/settings`                          | Tersedia |
| GET    | `/api/v1/admin/notification-sessions`             | Tersedia |
| PATCH  | `/api/v1/admin/settings`                          | Tersedia |

Pengaturan platform mencakup nama aplikasi, logo untuk latar terang/gelap, favicon, email support, timezone default, flag registrasi publik, session email/WhatsApp Notif System, dan notifikasi WhatsApp. Logo/favicon menerima URL atau file gambar yang disimpan sebagai data URL; perubahan langsung dipakai aplikasi, email, dan metadata halaman publik.

Semua respons memakai envelope:

```json
{
  "success": true,
  "data": {}
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Resource tidak ditemukan."
  }
}
```

## CI

`.github/workflows/ci.yml` menjalankan:

1. Install dengan lockfile.
2. Build.
3. Migration.
4. Seed.
5. Format check.
6. Lint.
7. Typecheck.
8. Test.

Service PostgreSQL 16 disediakan oleh GitHub Actions.

Job `mobile` menjalankan `flutter analyze` dan `flutter test` untuk aplikasi scanner.

## Status Fitur

| Fitur                                          | Status              |
| ---------------------------------------------- | ------------------- |
| Fondasi, schema, RBAC, UI shell                | Selesai             |
| Auth, sesi, moderasi akun, audit dasar         | Selesai             |
| Organisasi, member, invitation, tenant guard   | Selesai             |
| Role kustom dengan permission granular         | Selesai             |
| Event, sesi, public page                       | Selesai             |
| Peserta, registrasi, import, QR                | Selesai             |
| Open registration                              | Selesai             |
| Attendance, scanner Flutter, verifikasi manual | Selesai             |
| Dashboard, laporan, audit, export              | Selesai             |
| Hardening, UAT, deployment                     | Development selesai |
| Notifikasi email transaksional                 | Selesai             |
| Notifikasi in-app dan notification bell        | Selesai             |
| Bulk approve/reject registrasi                 | Selesai             |
| Duplikasi event                                | Selesai             |
| Sertifikat event dan verifikasi publik         | Selesai             |
| Pengumuman peserta via email                   | Selesai             |
| Export audit log CSV/XLSX                      | Selesai             |
| Waitlist otomatis saat kuota penuh             | Selesai             |
| Cetak / simpan laporan sebagai PDF             | Selesai             |
| Background export center                       | Selesai             |
| Captcha Turnstile opsional                     | Selesai             |
| Gabungkan peserta duplikat                     | Selesai             |
| Dark mode dengan preferensi tersimpan          | Selesai             |
| RSVP sesi dengan kuota                         | Selesai             |
| 2FA Super Admin dengan recovery codes          | Selesai             |
| SSR meta dan konten publik + sitemap           | Selesai             |
| Perubahan password dan keamanan akun           | Selesai             |
| Notifikasi WhatsApp transaksional + pengumuman | Selesai             |
| Branding platform: nama, logo, dan favicon     | Selesai             |
| Kartu undangan peserta dengan QR otomatis      | Selesai             |
| Hapus permanen event dan sesi                  | Selesai             |
| Mode offline scanner: cache & antrean sinkron  | Selesai             |

## Belum termasuk MVP

- Pembayaran dan ticketing berbayar (di luar scope PRD MVP).
- External penetration test dan WAF/anti-bot.
- Multi-instance rate limit store (Redis) dan object storage S3 untuk upload production.

## Catatan keamanan

- Jangan commit `.env`.
- Ganti `COOKIE_SECRET`, `QR_TOKEN_SECRET`, dan password super admin sebelum produksi.
- Token QR tidak boleh masuk log.
- Semua otorisasi tetap harus dilakukan di backend.
