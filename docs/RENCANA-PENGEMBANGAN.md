# Rencana Pengembangan & Implementasi

## Event Management Platform

**Versi:** 1.0  
**Tanggal:** 3 Desember 2026  
**Status:** Draft untuk persetujuan  
**Basis:** PRD Event Management Platform v1.0  
**Target:** MVP siap UAT dalam 10 minggu kerja + 2 minggu buffer

> **Status implementasi (4 Desember 2026):** Fase 0–14 selesai. Fase 9–11 mencakup email transaksional, notifikasi in-app, dan bulk registration actions; Fase 12–13 mencakup duplikasi event dan sertifikat; Fase 14 mencakup perubahan password dan keamanan akun. UAT staging, external security test, dan deployment production memerlukan infrastruktur serta sign-off bisnis.

---

## 1. Ringkasan Eksekutif

### 1.1 Apa yang akan dibangun

Platform multi-tenant untuk mengelola event, sesi, peserta, registrasi, QR Code, dan kehadiran per sesi. MVP mencakup 14 modul:

1. Authentication dan moderasi akun.
2. Organization management.
3. Role dan permission.
4. Event management.
5. Session management.
6. Participant management.
7. Open dan closed registration.
8. QR Code generation.
9. Web QR verification.
10. Manual attendance verification.
11. Dashboard user dan admin.
12. Laporan dan export.
13. Public event page.
14. Audit log.

Arsitektur yang direkomendasikan adalah **modular monolith**: satu API Express, satu SPA React, satu PostgreSQL, dengan pemisahan modul berdasarkan domain. Ini sesuai PRD dan menghindari kompleksitas distributed system yang belum dibutuhkan.

### 1.2 Rekomendasi utama

1. **Gunakan TypeScript end-to-end** dan monorepo `pnpm` agar schema validasi, tipe, dan kontrak API konsisten antara frontend dan backend.
2. **Pilih Drizzle ORM + `pg`** untuk kontrol SQL, partial unique index, locking, dan query laporan yang eksplisit.
3. **Gunakan opaque session cookie** (`HttpOnly`, `Secure`, `SameSite=Lax`) yang disimpan sebagai hash di database, bukan JWT di localStorage.
4. **Jadikan tenant isolation sebagai invariant backend**, bukan filter opsional di frontend. Setiap resource organisasi harus di-resolve dan diperiksa di service layer.
5. **Selesaikan alur kritis secara vertical slice**: auth → organisasi → event/sesi → peserta/registrasi → QR → attendance → laporan. Setiap slice harus bisa didemokan dan diuji.
6. **Kunci integritas di database**: unique constraint, partial unique index, transaksi, dan row lock untuk kuota. Jangan mengandalkan pengecekan aplikasi saja.
7. **Batasi scope MVP secara disiplin**. Session quota/RSVP, notifikasi email, sertifikat, pembayaran, dan mobile app adalah pasca-MVP.

### 1.3 Angka kunci

| Item | Nilai |
|---|---|
| Modul MVP | 14 |
| Acceptance criteria | 24 (AC-01 s.d. AC-24) |
| Fase pengembangan | 15 fase (F0–F14), termasuk hardening, notifikasi, bulk actions, duplikasi event, sertifikat, dan keamanan akun |
| Estimasi | 10 minggu kerja, 2 minggu buffer |
| Asumsi tim | 1 backend, 1 frontend, 1 fullstack/QA, desain & PM part-time |
| Estimasi effort | ±115–130 person-days |
| Arsitektur | Modular monolith |
| Deployment | Docker + Nginx + PostgreSQL + S3-compatible storage |

Jika dikerjakan solo, estimasi realistis adalah **18–24 minggu**, bukan 10 minggu.

### 1.4 Keputusan paling mendesak

Sebelum coding dimulai, lima keputusan berikut harus dikonfirmasi karena memengaruhi schema dan API:

1. **Scope peserta**: peserta adalah direktori per organisasi, bukan global lintas tenant.
2. **Email peserta**: wajib untuk open registration, opsional untuk peserta manual/import.
3. **Kuota sesi**: tidak ditegakkan di MVP; hanya kuota event. Kuota sesi membutuhkan konsep enrollment/RSVP yang belum ada di PRD.
4. **Koreksi attendance**: menggunakan revoke (soft) + audit, bukan hard delete.
5. **QR eligibility**: hanya registrasi berstatus `confirmed` yang memiliki QR aktif.

Detail lengkap ada di Bagian 2.5 dan Bagian 14.

---

## 2. Analisis PRD

### 2.1 Prioritas modul

| Modul | Prioritas | Kompleksitas | Ketergantungan | Catatan |
|---|---|---|---|---|
| Auth & moderasi akun | P0 | Sedang | — | Fondasi semua akses |
| Organization & RBAC | P0 | Sedang–tinggi | Auth | Tenant isolation |
| Event & session | P0 | Tinggi | Organisasi | Banyak state dan aturan |
| Participant & import | P0 | Tinggi | Event | Import dua fase |
| Registrasi & QR | P0 | Tinggi | Event, participant | Concurrency & keamanan token |
| Public site & open registration | P0 | Sedang | Event, registrasi | Abuse/rate limit |
| Attendance/check-in | P0 | Tinggi | Sesi, QR | Alur operasional kritis |
| Dashboard & laporan | P0 | Sedang | Semua data | Definisi metrik harus konsisten |
| Audit log | P0 | Rendah–sedang | Auth, organisasi | Aksi sensitif |
| Notifikasi in-app | P2 | Rendah | — | Tidak menghambat MVP |
| Email transaksional | P1 | Sedang | SMTP/provider | Diperlukan untuk reset password/undangan |
| Sertifikat | P3 | Sedang | Attendance | Pasca-MVP |
| Pembayaran/ticketing | P3 | Tinggi | — | Di luar MVP |

### 2.2 Kekuatan PRD

PRD ini sudah di atas rata-rata untuk baseline MVP:

- Pemisahan jelas antara **akun pengguna** dan **peserta event**.
- QR unik per registrasi, bukan per sesi, sehingga satu tiket dapat dipakai di banyak sesi.
- Attendance dicatat per sesi dengan unique constraint yang eksplisit.
- Definisi metrik laporan sudah diarahkan agar tidak terjadi perbedaan angka.
- Tenant isolation dan negative test disebutkan secara eksplisit.
- Ada acceptance criteria, testing strategy, dan risk register.
- State dan status utama sudah didefinisikan.
- Timezone, audit, dan keamanan QR sudah menjadi perhatian.

### 2.3 Gap dan ambiguitas yang perlu diselesaikan

| ID | Temuan | Dampak | Rekomendasi |
|---|---|---|---|
| G1 | Tabel `participants` tidak memiliki `organization_id` | Risiko PII lintas organisasi; rekomendasi peserta tidak jelas | Tambahkan `organization_id NOT NULL`; peserta tidak di-merge otomatis lintas organisasi |
| G2 | Slug event "unik dalam cakupan organisasi atau sistem" ambigu | Route publik `/events/:slug` bisa bentrok | Gunakan slug global unik (`citext`), lock setelah publish |
| G3 | Kuota sesi opsional, tetapi registrasi hanya di level event | Tidak ada mekanisme enrollment sesi; kuota tidak bisa ditegakkan adil | Jangan tegakkan kuota sesi di MVP; simpan field untuk masa depan |
| G4 | Model koreksi attendance tidak jelas (hapus vs revoke) | Kehilangan audit trail atau check-in ganda | Gunakan `revoked_at` + partial unique index; re-check-in membuat row baru |
| G5 | Status registrasi yang berhak mendapat QR tidak eksplisit | QR bisa terbit untuk peserta yang belum layak | Hanya `confirmed`; cabut token saat status berubah |
| G6 | Status yang dihitung terhadap kuota tidak jelas | Overbooking atau kapasitas terbuang | Hitung `pending` + `confirmed`; lepas saat rejected/cancelled |
| G7 | `event_staff` dan `organization_members` tumpang tindih | Permission conflict dan scope operator kabur | Role sistem tetap + `event_staff` + `event_staff_sessions` |
| G8 | Email opsional tetapi menjadi dedupe utama | Duplikasi atau penggabungan orang yang salah | Normalisasi email; dedupe hanya jika email ada; fallback phone bila dikonfigurasi |
| G9 | Approval registrasi peserta belum diputuskan | Alur QR dan status tidak konsisten | Konfigurasi per event: `auto_confirm` (default) atau `manual_approval` |
| G10 | Perilaku halaman `/q/{token}` publik tidak dijelaskan | Kebocoran data atau enumerasi | Tampilkan tiket minimal tanpa email/telepon; rate limit; token di-redact dari log |
| G11 | Status event `ongoing`/`completed` berbasis jadwal belum ada mekanismenya | Status tidak konsisten dengan waktu | Job idempotent tiap 5 menit; audit actor `system` |
| G12 | Aturan soft delete/archive belum konsisten | Data historis hilang atau foreign key rusak | Archive/cancel; hard delete hanya draft tanpa relasi |
| G13 | Tabel `notifications` ada, email disebut enhancement, tetapi reset password butuh email | Flow auth tidak lengkap | Mailer abstraction untuk auth/undangan; konfirmasi registrasi P1 |
| G14 | `roles`/`permissions` mengarah ke RBAC dinamis, tetapi UI/scope belum jelas | Over-engineering atau permission tidak konsisten | Role sistem tetap + permission seed; custom role pasca-MVP |
| G15 | Kebijakan import (skip/update) dan limit file belum ada | Import ulang membuat duplikat atau data tertimpa | Skip duplicate default; tidak update existing; limit 2.000 baris/5 MB |
| G16 | Contoh error response tidak konsisten dengan HTTP status | Klien sulit menangani error | Envelope konsisten + HTTP status yang tepat |
| G17 | Rate limit dan anti-abuse public form belum konkret | Spam registrasi dan enumerasi | Limit per endpoint, honeypot, optional Turnstile |
| G18 | Retensi data dan permintaan penghapusan belum ada | Risiko kepatuhan UU PDP | Kebijakan retensi, consent, redaksi log, proses data subject request |
| G19 | Transfer owner organisasi belum punya proses | Owner tidak bisa diganti secara sah | Endpoint transfer eksplisit, hanya owner, konfirmasi + audit |
| G20 | Scope "System Settings" admin belum jelas | Scope creep | Minimal: nama platform, support email, toggle registrasi penyelenggara, maintenance message |

### 2.4 Scope guard: apa yang tidak dikerjakan di MVP

**Ditunda ke pasca-MVP:**

- Ticketing berbayar dan payment gateway.
- Marketplace event, promosi, dan iklan.
- Aplikasi mobile native.
- Offline check-in dan sinkronisasi.
- Sertifikat otomatis.
- Custom domain dan branding penuh per organisasi.
- API key, webhook, dan integrasi eksternal.
- Email/WhatsApp notification massal.
- Waitlist dan auto-promotion.
- Session RSVP/kuota sesi yang ditegakkan.
- Custom role builder.
- PDF report.
- Multi-bahasa UI (struktur disiapkan, konten awal Bahasa Indonesia).
- Dark mode (opsional, P2).
- SSO/2FA admin (disarankan pasca-MVP, tetapi bisa dimajukan jika risiko tinggi).

**Nice-to-have jika ada waktu (P1):**

- Bulk approve/reject registrasi.
- Event duplication.
- In-app notification bell.
- Background export untuk dataset besar.
- Captcha/Turnstile.
- Audit log export.
- Organizer announcement ke peserta.

### 2.5 Rekomendasi keputusan produk

Ini menjawab pertanyaan Bagian 22 PRD dan beberapa pertanyaan tambahan.

| # | Topik | Rekomendasi default | Alasan |
|---|---|---|---|
| 1 | Approval registrasi peserta | Konfigurasi per event; default open registration `auto_confirm`, organizer dapat memilih `manual_approval` | Fleksibel tanpa memblokir MVP; QR hanya untuk `confirmed` |
| 2 | Identitas peserta | Open registration wajib email; manual/import email opsional, minimal salah satu email/phone untuk pengiriman tiket | Dedupe dan pemulihan tiket; peserta manual tetap fleksibel |
| 3 | Kuota sesi | Tidak ditegakkan di MVP; hanya kuota event | PRD tidak memiliki enrollment sesi; menegakkan kuota sesi akan mengubah model registrasi |
| 4 | Aturan check-in | Ikuti `checkin_opens_at`/`checkin_closes_at` per sesi; default buka 60 menit sebelum mulai, tutup saat sesi berakhir; override hanya owner/manager dengan alasan | Konsisten dan auditable; operator tidak bisa bypass |
| 5 | Koreksi attendance | Owner/manager dengan permission `attendance.correct`; revoke + alasan; re-check-in diperbolehkan setelah revoke | Audit trail terjaga; tidak ada hard delete |
| 6 | Notifikasi | Email transaksional untuk reset password dan undangan; konfirmasi registrasi P1; notifikasi in-app P2 | Menjaga flow auth tetap lengkap tanpa menambah scope besar |
| 7 | Sertifikat | Di luar MVP; pastikan data attendance per sesi dan `is_required` tersedia | Tidak menghambat MVP; data siap untuk fase berikutnya |
| 8 | Scope peserta | Peserta adalah direktori per organisasi; tidak ada auto-merge lintas event/organisasi | Menghindari penggabungan PII yang salah dan kebocoran tenant |
| 9 | Slug event | Global unik; dapat diubah saat draft; setelah publish dikunci (atau perubahan dengan konfirmasi) | Route publik sederhana dan stabil |
| 10 | Role | Role sistem tetap; permission seed; custom role pasca-MVP | Cukup untuk MVP, lebih mudah diuji |
| 11 | Halaman QR publik | Tampilkan tiket minimal: nama event, nomor registrasi, status, QR; tanpa email/telepon | Peserta bisa membuka tiket tanpa akun; data sensitif tidak diekspos |
| 12 | Retensi data | Event 24 bulan setelah event berakhir; audit 12 bulan; auth session 30 hari; import file 30 hari; dapat dikonfigurasi | Baseline kepatuhan dan operasional |
| 13 | Import | Default skip duplicate; tidak update existing; preview wajib; commit transaksional | Mencegah data ganda dan perubahan tak sengaja |
| 14 | Anti-abuse | Rate limit + honeypot; Turnstile opsional via config | Melindungi form publik tanpa menambah friksi awal |
| 15 | Transfer owner | Endpoint khusus, hanya owner, konfirmasi password, audit | Memenuhi aturan PRD bahwa owner tidak diubah via PATCH biasa |
| 16 | SEO public page | SPA + meta tags dinamis di MVP; SSR/prerender dievaluasi pasca-MVP | Menjaga stack tetap sederhana; SEO bukan kriteria MVP |

---

## 3. Arsitektur Target

### 3.1 Prinsip

1. **Modular monolith**, bukan microservices.
2. **API-first**: kontrak OpenAPI/Zod disepakati sebelum UI detail.
3. **Tenant-safe by default**: tidak ada query organisasi tanpa scope.
4. **Database-enforced integrity**: constraint untuk invariant kritis.
5. **Vertical slice**: setiap fase menghasilkan alur yang bisa didemokan.
6. **Boring technology**: stack yang mudah dirawat, bukan yang paling baru.
7. **Observable**: request ID, structured log, health check, audit.

### 3.2 Diagram arsitektur

```mermaid
flowchart LR
    U[Browser Desktop/Mobile] --> N[Nginx / Reverse Proxy]
    N -->|static assets| SPA[React SPA]
    N -->|/api/v1| API[Express API]
    API --> DB[(PostgreSQL)]
    API --> OBJ[(S3-compatible Object Storage)]
    API --> MAIL[SMTP / Email Provider]
    API --> JOB[Job Runner]
    JOB --> DB
    ADMIN[Super Admin] --> U
    OPERATOR[Check-in Operator] --> U
    OPERATOR --> M[Flutter Scanner]
    M -->|/api/v1| N
```

### 3.3 Struktur monorepo

```text
event-platform/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── db/
│   │   │   │   ├── schema/
│   │   │   │   ├── migrations/
│   │   │   │   └── seed/
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   ├── users/
│   │   │   │   ├── organizations/
│   │   │   │   ├── events/
│   │   │   │   ├── sessions/
│   │   │   │   ├── participants/
│   │   │   │   ├── registrations/
│   │   │   │   ├── qr/
│   │   │   │   ├── attendance/
│   │   │   │   ├── reports/
│   │   │   │   └── admin/
│   │   │   ├── middlewares/
│   │   │   ├── jobs/
│   │   │   ├── lib/
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   └── tests/
│   └── web/
│       ├── src/
│       │   ├── app/
│       │   ├── components/
│       │   ├── features/
│       │   ├── hooks/
│       │   ├── lib/
│       │   ├── routes/
│       │   └── styles/
│       └── e2e/
│   └── mobile/        # Flutter scanner QR untuk operator
│       ├── lib/
│       │   ├── screens/
│       │   ├── api_client.dart
│       │   ├── models.dart
│       │   └── main.dart
│       └── test/
├── packages/
│   ├── shared/        # Zod schema, tipe DTO, konstanta, permission keys
│   └── config/        # tsconfig, eslint, prettier
├── infra/
│   ├── docker/
│   ├── nginx/
│   └── scripts/
├── docs/
│   ├── RENCANA-PENGEMBANGAN.md
│   ├── ERD.md
│   ├── openapi.yaml
│   └── runbook.md
├── docker-compose.yml
├── pnpm-workspace.yaml
└── README.md
```

Setiap modul backend berisi:

```text
modules/<domain>/
├── <domain>.routes.ts
├── <domain>.controller.ts
├── <domain>.service.ts
├── <domain>.repository.ts
├── <domain>.schemas.ts
└── <domain>.test.ts
```

Controller tetap tipis. Business rule, transaksi, dan authorization berada di service. Repository menangani SQL kompleks. Jangan membuat abstraction layer yang tidak menambah nilai.

### 3.4 Pilihan stack

| Layer | Pilihan | Alasan |
|---|---|---|
| Bahasa | TypeScript strict | Tipe kontrak API dan domain |
| Runtime | Node.js 22 LTS | Dukungan jangka panjang |
| API | Express 5 | Sesuai PRD, ekosistem matang |
| Database | PostgreSQL 16+ | Constraint, JSONB, partial index, locking |
| Akses DB | Drizzle ORM + `pg` | SQL eksplisit, migration, partial index, raw query untuk laporan |
| Validasi | Zod | Shared schema frontend/backend |
| Auth | Opaque session cookie | Aman untuk SPA, mudah di-revoke |
| Password | Argon2id | Rekomendasi password hashing modern |
| Logging | Pino | Structured log, redaction |
| Upload | Multer + Sharp + S3 SDK | Validasi, re-encode gambar, object storage |
| Import/export | ExcelJS + `csv-parse` | CSV/XLSX, streaming |
| QR generation | `qrcode` | PNG/SVG server-side |
| QR scanner | Flutter + `mobile_scanner` | Scanner kamera mobile; web hanya verifikasi manual |
| Frontend | React 19 + Vite 7 | Sesuai PRD |
| Styling | TailwindCSS 4 | Utility-first, design token |
| Routing | React Router 7 | Data router, code splitting |
| Server state | TanStack Query 5 | Cache, retry, invalidasi |
| Form | React Hook Form + Zod | Validasi konsisten |
| Tabel | TanStack Table | Sorting/filtering/pagination |
| Grafik | Recharts | Sesuai PRD |
| Font | `@fontsource-variable/outfit` | Sesuai PRD |
| Test | Vitest, Supertest, Testcontainers, Playwright | Unit, integration, E2E |
| Monorepo | pnpm workspaces | Cepat, hemat disk, workspace jelas |
| Deploy | Docker + Nginx + managed PostgreSQL | Sederhana dan portabel |

Catatan TailAdmin: gunakan sebagai **referensi pola layout, komponen, dan warna**. Jangan menyalin source/asset berlisensi tanpa memeriksa lisensinya. Bangun komponen sendiri agar konsisten dan bebas masalah lisensi.

### 3.5 Struktur frontend

```text
src/
├── app/
│   ├── router/
│   ├── providers/
│   └── layouts/
├── components/
│   ├── ui/
│   ├── forms/
│   └── data-display/
├── features/
│   ├── auth/
│   ├── organizations/
│   ├── events/
│   ├── sessions/
│   ├── participants/
│   ├── registrations/
│   ├── qr/
│   ├── attendance/
│   ├── reports/
│   └── admin/
├── hooks/
├── lib/
├── services/
├── stores/
└── types/
```

Aturan frontend:

- Semua request API melalui satu client (`services/api.ts`) yang menangani credentials, error mapping, dan request ID.
- Jangan menyimpan token auth di localStorage. Gunakan cookie.
- Permission dari server hanya untuk menyembunyikan UI; backend tetap otoritatif.
- Filter/pagination disimpan di URL search params agar bisa di-refresh/share.
- Semua halaman memiliki loading, empty, error, dan unauthorized state.
- Gunakan `React.lazy` untuk halaman berat (reports, admin).

### 3.6 Authentication dan session

**Alur login:**

1. `POST /api/v1/auth/login` dengan email + password.
2. Verifikasi Argon2id.
3. Buat token acak 32 byte (base64url).
4. Simpan hash SHA-256 token di tabel `auth_sessions`.
5. Set cookie `emp_session` dengan `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.
6. Rotasi session saat login; cabut session lama jika ada.
7. Logout menghapus session dan cookie.

**Aturan:**

- Session TTL 7 hari, sliding refresh maksimal 30 hari.
- Cookie tidak dapat dibaca JavaScript.
- CSRF: `SameSite=Lax` + validasi `Origin`/`Referer` untuk request mutasi. Jika API dan web berbeda site, gunakan double-submit CSRF token.
- CORS hanya origin `APP_URL`; `credentials: true`.
- Rate limit login per IP + email.
- Akun `pending`, `rejected`, `suspended` dapat login terbatas hanya untuk melihat status; middleware menolak akses ke route organisasi/event.
- Suspensi akun mencabut semua session.
- Perubahan password mencabut semua session lain.
- Reset password menggunakan token acak 32 byte, disimpan hash, berlaku 1 jam, sekali pakai.
- Bootstrap super admin melalui seed script/env, dengan flag `must_change_password`.

**Tabel auth:**

- `auth_sessions`: id, user_id, token_hash, expires_at, last_used_at, ip, user_agent, revoked_at.
- `password_reset_tokens`: id, user_id, token_hash, expires_at, used_at.

### 3.7 RBAC dan multi-tenancy

**Role sistem:**

| Role | Scope | Ringkasan |
|---|---|---|
| `super_admin` | Platform | Moderasi user, monitoring org/event, audit, settings |
| `org_owner` | Organisasi | Kontrol penuh organisasi |
| `org_manager` | Organisasi | Event, sesi, peserta, registrasi, laporan |
| `event_staff` | Event | Peserta/registrasi pada event yang ditugaskan |
| `checkin_operator` | Event/sesi | Scan dan verifikasi manual pada sesi yang ditugaskan |

**Prinsip resolusi izin:**

1. Authenticate user.
2. Resolve organisasi dari resource (bukan dari body).
3. Cek membership aktif dan status organisasi.
4. Cek permission dari role.
5. Jika role event-scoped, cek `event_staff` dan `event_staff_sessions`.
6. Cek status resource (event/session/registration).
7. Eksekusi dalam transaksi bila mutasi.

**Aturan akses:**

- Non-member organisasi mendapat **404**, bukan 403, untuk mengurangi kebocoran keberadaan resource.
- Member tanpa permission mendapat **403**.
- Super admin hanya memakai route `/admin/*`; akses langsung ke data organisasi melalui route normal tidak diberikan kecuali diimplementasikan sebagai fitur support dengan audit.
- `organization_id` dari client hanya berfungsi sebagai identifier route/filter, tidak pernah menjadi bukti otorisasi.
- Event staff dengan daftar sesi kosong = semua sesi event. Jika daftar sesi diisi = hanya sesi tersebut.
- Owner tidak dapat diubah melalui PATCH member biasa; harus endpoint transfer owner.
- Transfer owner dilakukan dalam satu transaksi: demote owner lama, lalu promote owner baru. Partial unique index mencegah dua owner aktif.
- `checkin_operator` dapat membaca event/sesi yang ditugaskan untuk kebutuhan scanner, tetapi tidak mendapat akses penuh ke data peserta.

**Tabel permission (ringkas):**

| Permission | super_admin | org_owner | org_manager | event_staff | checkin_operator |
|---|---|---|---|---|---|
| `platform.admin` | ✓ | — | — | — | — |
| `organization.manage` | — | ✓ | — | — | — |
| `member.manage` | — | ✓ | — | — | — |
| `event.create` | — | ✓ | ✓ | — | — |
| `event.update` | — | ✓ | ✓ | — | — |
| `event.publish` | — | ✓ | ✓ | — | — |
| `session.manage` | — | ✓ | ✓ | — | — |
| `staff.manage` | — | ✓ | ✓ | — | — |
| `participant.manage` | — | ✓ | ✓ | ✓ | — |
| `registration.manage` | — | ✓ | ✓ | ✓ | — |
| `registration.approve` | — | ✓ | ✓ | — | — |
| `qr.reissue` | — | ✓ | ✓ | — | — |
| `attendance.scan` | — | ✓ | ✓ | ✓ | ✓ |
| `attendance.manual` | — | ✓ | ✓ | ✓ | ✓ |
| `attendance.correct` | — | ✓ | ✓ | — | — |
| `report.view` | — | ✓ | ✓ | ✓ | — |
| `report.export` | — | ✓ | ✓ | — | — |
| `audit.view` | — | ✓ | — | — | — |
| `settings.manage` | — | ✓ | — | — | — |

Matriks lengkap ada di Lampiran A.

### 3.8 Background job

MVP membutuhkan job minimal:

1. **Event status transition** setiap 5 menit:
   - `published` → `ongoing` saat `starts_at <= now() < ends_at`.
   - `ongoing` → `completed` saat `now() >= ends_at`.
   - Jangan sentuh `draft`, `cancelled`, `archived`.
2. **Cleanup** harian:
   - Hapus auth session kedaluwarsa.
   - Hapus password reset token kedaluwarsa.
   - Hapus file import sementara.
   - Hapus notifikasi lama (jika ada).
3. **Retention** mingguan (opsional, dapat dimatikan):
   - Anonimisasi/archivage data sesuai kebijakan.

Implementasi awal: satu job runner di proses API dengan PostgreSQL advisory lock agar tidak dobel saat ada lebih dari satu instance. Jika nanti volume meningkat, pindahkan ke worker/pg-boss.

Job harus **idempotent** dan mencatat audit actor `system`.

### 3.9 Storage dan upload

- Gunakan S3-compatible storage (MinIO lokal, S3/R2 di produksi).
- Bucket privat; akses melalui signed URL atau proxy API.
- Poster: JPEG/PNG/WebP saja, maksimal 5 MB, re-encode dengan Sharp, strip EXIF, simpan dengan nama acak.
- Jangan izinkan SVG upload (risiko XSS).
- File import CSV/XLSX: maksimal 5 MB dan 2.000 baris. Simpan sementara maksimal 30 hari untuk audit.
- Jangan pernah memakai nama file asli sebagai path. Simpan metadata nama asli secara terpisah.
- Set header `Content-Disposition: attachment` untuk file export.

### 3.10 Observability

- Request ID (`X-Request-Id`) di setiap request dan log.
- Pino dengan redaction: `authorization`, `cookie`, `password`, `token`, `qr_token`, `secret`.
- Health check:
  - `GET /health` → liveness.
  - `GET /health/ready` → cek database dan storage.
- Error tracking (Sentry atau equivalent) untuk produksi.
- Metrics minimum: request rate, error rate, latency p95, DB connections, job failures.
- Audit log tidak boleh berisi password/token; data PII diminimalkan.

---

## 4. Model Data

### 4.1 ERD ringkas

```mermaid
erDiagram
    USERS ||--o{ AUTH_SESSIONS : has
    USERS ||--o{ ORGANIZATION_MEMBERS : joins
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
    ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : sends
    ORGANIZATIONS ||--o{ EVENTS : owns
    EVENTS ||--o{ EVENT_SESSIONS : has
    EVENTS ||--o{ EVENT_STAFF : assigns
    EVENTS ||--o{ EVENT_CUSTOM_FIELDS : defines
    EVENTS ||--o{ REGISTRATIONS : receives
    ORGANIZATIONS ||--o{ PARTICIPANTS : directory
    PARTICIPANTS ||--o{ REGISTRATIONS : registers
    REGISTRATIONS ||--o{ PARTICIPANT_QR_TOKENS : owns
    REGISTRATIONS ||--o{ REGISTRATION_ANSWERS : answers
    REGISTRATIONS ||--o{ ATTENDANCES : attends
    EVENT_SESSIONS ||--o{ ATTENDANCES : records
    ATTENDANCES ||--o{ ATTENDANCE_LOGS : logs
```

### 4.2 Tabel dan keputusan schema

Semua primary key menggunakan UUID. Semua waktu menggunakan `timestamptz` (UTC). Semua tabel bisnis memiliki `created_at` dan `updated_at`.

#### Identity dan organisasi

| Tabel | Keputusan penting |
|---|---|
| `users` | `email citext UNIQUE`; `status` enum; `approved_at/by`; `rejection_reason`; `suspension_reason`; `must_change_password`; `is_super_admin` (bootstrap seed) |
| `user_profiles` | `user_id PK/FK`; phone, avatar_url, metadata |
| `auth_sessions` | `token_hash` unik; expires_at; revoked_at; index user_id |
| `password_reset_tokens` | token hash, expires_at, used_at |
| `organizations` | `slug citext UNIQUE`; status; `archived_at`; contact_email |
| `organization_members` | unique `(organization_id, user_id)`; `role_key`; status; partial unique owner aktif |
| `roles` | scope: `platform`, `organization`, `event`; `key` unik global (prefix per scope); `is_system` |
| `permissions` | `key` unik |
| `role_permissions` | composite PK |
| `organization_invitations` | token hash, email, `role_key`, expires_at, accepted_at; partial unique pending per org+email |

#### Event dan sesi

| Tabel | Keputusan penting |
|---|---|
| `event_categories` | slug unik; seed awal |
| `events` | `organization_id`; `slug citext UNIQUE` global; `category_id`; name, description, poster_url; `location_type`, `location_name`, `address`, `online_url`; `timezone`; `starts_at`, `ends_at`; `capacity`; `registration_type`; `registration_approval_mode`; `visibility`; `status`; `registration_opens_at`, `registration_closes_at`; `registration_seq`; `event_code`; `published_at`; `archived_at` |
| `event_sessions` | `event_id`; name, description; `location`; `starts_at`, `ends_at`; `capacity` (reserved, tidak ditegakkan); `checkin_opens_at`, `checkin_closes_at`; `sort_order`; `is_required`; `status`; `archived_at`; timezone mengikuti event |
| `event_staff` | `event_id`, `user_id`, `role_key`; unique `(event_id, user_id)`; `all_sessions` boolean |
| `event_staff_sessions` | `event_staff_id`, `session_id`; unique; hanya dipakai jika `all_sessions = false` |
| `event_custom_fields` | `field_key` unik per event; tipe: text, email, phone, textarea, select, radio, checkbox; `options JSONB`; `is_required`; `sort_order` |
| `event_settings` | `event_id PK`; JSONB untuk pengaturan tampilan/check-in yang tidak perlu kolom sendiri |

#### Peserta dan registrasi

| Tabel | Keputusan penting |
|---|---|
| `participants` | **`organization_id NOT NULL`**; name, email, phone, institution; index `(organization_id, lower(email))`; tidak ada unique email global |
| `registrations` | `event_id`, `participant_id`; `registration_number`; `source`; `status`; `registered_at`; `confirmed_at/by`; `cancelled_at/reason`; `consent_at`, `consent_version`; unique `(event_id, registration_number)` |
| `registration_answers` | `registration_id`, `custom_field_id`, `value JSONB`; unique pair |
| `participant_qr_tokens` | `registration_id`; `token_hash` unik; `issued_at`; `revoked_at/by`; partial unique satu token aktif per registrasi |
| `participant_imports` | event, uploaded_by, filename, status, total/valid/invalid/duplicate rows, error_summary, committed_at |
| `participant_import_rows` | import_id, row_number, raw_data JSONB, normalized_data JSONB, errors JSONB, status |

#### Attendance dan audit

| Tabel | Keputusan penting |
|---|---|
| `attendances` | session_id, registration_id; checked_in_at; checked_in_by; method (`qr`/`manual`); notes; `revoked_at/by`, `revoke_reason`; partial unique `(session_id, registration_id) WHERE revoked_at IS NULL` |
| `attendance_logs` | attendance_id, action (`created`, `revoked`, `corrected`), actor_id, metadata, created_at |
| `audit_logs` | actor_id nullable, organization_id nullable, entity_type, entity_id, action, before_data, after_data, ip, user_agent, created_at; append-only |
| `notifications` | user_id, type, payload, read_at (P2) |
| `platform_settings` | key PK, value JSONB, updated_by, updated_at |

### 4.3 State machine

#### User

| Dari | Aksi | Ke | Guard |
|---|---|---|---|
| — | register | `pending` | Email unik |
| `pending` | admin approve | `approved` | Super admin, audit |
| `pending` | admin reject | `rejected` | Alasan wajib, audit |
| `approved` | admin suspend | `suspended` | Alasan wajib, cabut session |
| `suspended` | admin reactivate | `approved` | Audit |
| `rejected` | admin reopen | `pending` | Opsional, audit |

#### Organization

| Dari | Aksi | Ke | Guard |
|---|---|---|---|
| — | create | `active` | User approved |
| `active` | admin suspend | `suspended` | Alasan, audit |
| `suspended` | admin reactivate | `active` | Audit |
| `active`/`suspended` | archive | `archived` | Tidak ada operasi tulis baru |
| `archived` | — | terminal | Read-only |

#### Event

| Dari | Aksi | Ke | Guard |
|---|---|---|---|
| — | create | `draft` | Permission event.create |
| `draft` | publish | `published` | Field wajib lengkap, minimal 1 sesi |
| `published` | unpublish | `draft` | Hanya jika belum ada registrasi confirmed |
| `published` | job | `ongoing` | `starts_at <= now() < ends_at` |
| `ongoing` | job | `completed` | `now() >= ends_at` |
| `published`/`ongoing` | cancel | `cancelled` | Alasan, tidak menerima registrasi baru |
| `completed`/`cancelled` | archive | `archived` | Read-only |
| `draft` | archive | `archived` | Tidak ada registrasi |

#### Session

| Dari | Aksi | Ke | Guard |
|---|---|---|---|
| — | create | `scheduled` | Dalam rentang event |
| `scheduled` | cancel | `cancelled` | Tidak menerima check-in |
| `scheduled` | archive | `archived` | Jika ada attendance, wajib archive bukan delete |
| `scheduled` | job/manual | `completed` | Setelah `ends_at` |

Check-in valid jika: session `scheduled`, event tidak `cancelled`/`archived`, dan waktu berada dalam window check-in.

#### Registration

| Dari | Aksi | Ke | Guard |
|---|---|---|---|
| — | open/manual/import | `pending` atau `confirmed` | Kuota, periode, duplikasi |
| `pending` | approve | `confirmed` | Permission, issue QR |
| `pending` | reject | `rejected` | Alasan, tidak ada QR |
| `pending`/`confirmed` | cancel | `cancelled` | Cabut QR aktif, audit |
| `confirmed` | re-confirm | `confirmed` | Tidak ada perubahan |
| `cancelled`/`rejected` | registrasi baru | — | Buat registration baru; jangan reuse |

#### Attendance

| Dari | Aksi | Ke | Guard |
|---|---|---|---|
| — | check-in QR/manual | `valid` | Token/status/session/permission |
| `valid` | revoke | `revoked` | Permission correction, alasan, audit |
| `revoked` | check-in ulang | `valid` (row baru) | Partial unique mengizinkan |

### 4.4 Constraint dan index wajib

Pseudo-SQL berikut diterjemahkan menjadi migration Drizzle:

```sql
-- Identity
CREATE UNIQUE INDEX users_email_unique ON users (email);              -- citext
CREATE UNIQUE INDEX organizations_slug_unique ON organizations (slug); -- citext
CREATE UNIQUE INDEX events_slug_unique ON events (slug);               -- citext

-- Membership
CREATE UNIQUE INDEX organization_members_unique
  ON organization_members (organization_id, user_id);
CREATE UNIQUE INDEX one_active_owner_per_org
  ON organization_members (organization_id)
  WHERE role_key = 'org_owner' AND status = 'active';

-- Event/session
ALTER TABLE events
  ADD CONSTRAINT events_time_valid CHECK (ends_at > starts_at),
  ADD CONSTRAINT events_capacity_valid CHECK (capacity IS NULL OR capacity > 0);
ALTER TABLE event_sessions
  ADD CONSTRAINT sessions_time_valid CHECK (ends_at > starts_at),
  ADD CONSTRAINT sessions_checkin_window_valid CHECK (checkin_closes_at > checkin_opens_at);

-- Registration
CREATE UNIQUE INDEX registrations_number_unique
  ON registrations (event_id, registration_number);
CREATE UNIQUE INDEX registration_answers_unique
  ON registration_answers (registration_id, custom_field_id);

-- QR
CREATE UNIQUE INDEX participant_qr_token_hash_unique
  ON participant_qr_tokens (token_hash);
CREATE UNIQUE INDEX one_active_qr_per_registration
  ON participant_qr_tokens (registration_id)
  WHERE revoked_at IS NULL;

-- Attendance
CREATE UNIQUE INDEX one_valid_attendance_per_session
  ON attendances (session_id, registration_id)
  WHERE revoked_at IS NULL;

-- Import
CREATE UNIQUE INDEX import_rows_unique
  ON participant_import_rows (import_id, row_number);
```

Index tambahan:

- `events (organization_id, status, starts_at)`.
- `events (visibility, status, starts_at)` untuk katalog publik.
- `event_sessions (event_id, starts_at)`.
- `registrations (event_id, status, registered_at)`.
- `registrations (event_id, participant_id)`.
- `participants (organization_id, lower(email))`.
- `participants` trigram index untuk nama/email.
- `attendances (session_id, checked_in_at)`.
- `attendances (registration_id)`.
- `audit_logs (organization_id, created_at DESC)`.
- `audit_logs (entity_type, entity_id)`.
- `participant_import_rows (import_id, status)`.

Aktifkan extension `pg_trgm` dan `citext`.

### 4.5 Alur concurrency kritis

#### A. Kuota registrasi

Lock baris event, hitung status yang menempati kuota, lalu insert dalam satu transaksi:

```sql
BEGIN;

SELECT id, capacity
FROM events
WHERE id = $1
FOR UPDATE;

SELECT count(*)
FROM registrations
WHERE event_id = $1
  AND status IN ('pending', 'confirmed');

-- Jika count >= capacity: ROLLBACK, error CAPACITY_REACHED
-- Jika masih tersedia: INSERT registration, COMMIT
```

Ini menyerialkan registrasi per event. Untuk MVP, throughput ini cukup. Jika nanti sangat tinggi, pertimbangkan counter atomik atau admission queue.

**Status yang dihitung:** `pending` + `confirmed`. Saat `rejected`/`cancelled`, kuota otomatis terlepas.

#### B. Registration number

Gunakan sequence per event di kolom `events.registration_seq`:

```sql
UPDATE events
SET registration_seq = registration_seq + 1
WHERE id = $1
RETURNING registration_seq;
```

Format: `{EVENT_CODE}-{seq:05d}`, misalnya `SEMNAS-00042`. Lakukan dalam transaksi yang sama dengan insert registrasi.

#### C. QR issuance

- Token: 32 byte dari `crypto.randomBytes`, encode base64url.
- Hash: HMAC-SHA256 dengan `QR_TOKEN_SECRET`; simpan hash saja.
- Satu token aktif per registrasi (partial unique index).
- Saat reissue: revoke token lama, issue token baru dalam satu transaksi.
- Saat registrasi `cancelled`/`rejected`: revoke token aktif.
- Jangan pernah menulis token mentah ke log/audit.

#### D. Attendance check-in

```sql
BEGIN;

-- 1. Validasi token hash, registration, event, session, status, window, permission.
-- 2. Insert dengan partial unique index:
INSERT INTO attendances (session_id, registration_id, checked_in_at, checked_in_by, method)
VALUES ($1, $2, now(), $3, $4)
ON CONFLICT (session_id, registration_id)
  WHERE revoked_at IS NULL
DO NOTHING
RETURNING id, checked_in_at;

-- Jika tidak ada row: ambil attendance existing, return ALREADY_CHECKED_IN.
COMMIT;
```

Unique constraint adalah pengaman terakhir. Dua request bersamaan tidak boleh menghasilkan dua baris valid.

#### E. Import commit

- Upload → parse → validasi → simpan staging `participant_import_rows`.
- Preview menampilkan ringkasan dan error per baris.
- Commit hanya jika status `validated`.
- Commit dalam satu transaksi: insert participants, registrations, QR, update counts.
- Jika gagal, tidak ada data parsial.
- Commit kedua pada import yang sama mengembalikan hasil yang sama (idempotent), bukan membuat data baru.

### 4.6 Tenant isolation

Aturan implementasi:

1. Semua tabel milik organisasi memiliki `organization_id` langsung (`events`, `participants`) atau melalui parent (`registrations` → event, `attendances` → session → event).
2. Service wajib menerima `actor` dan `organizationId`; jangan menerima `organization_id` sebagai bukti izin.
3. Resource lookup selalu `WHERE id = $1 AND organization_id = $2` untuk tabel langsung, atau join ke event/organisasi untuk tabel turunan.
4. Event staff dicek terhadap `event_staff` dan `event_staff_sessions`.
5. Endpoint admin memakai jalur terpisah dan audit.
6. Negative test wajib untuk setiap modul: user org A tidak dapat membaca/mengubah data org B.
7. RLS PostgreSQL dapat ditambahkan sebagai lapisan kedua sebelum produksi jika waktu memungkinkan, tetapi bukan pengganti authorization aplikasi.

### 4.7 Privasi dan retensi

- Kumpulkan data seminimal mungkin. Custom field hanya jika diperlukan event.
- Simpan consent peserta: `consent_at` dan `consent_version` pada registrasi.
- Jangan menaruh nama/email/telepon di payload QR.
- Log tidak boleh memuat PII lengkap atau token.
- Export memerlukan permission dan dicatat di audit.
- Kebijakan retensi awal:
  - Data event/peserta: 24 bulan setelah event berakhir.
  - Audit log: 12 bulan.
  - Auth session: 30 hari setelah expired.
  - File import: 30 hari.
  - Backup: 30 hari.
- Sediakan proses permintaan penghapusan/anonymisasi data peserta sesuai UU PDP.
- Privacy policy dan terms harus ditinjau legal sebelum rilis.

---

## 5. Desain API

### 5.1 Konvensi

- Base path: `/api/v1`.
- JSON saja; error dalam bentuk konsisten.
- ID menggunakan UUID.
- Waktu dikirim dalam ISO 8601 UTC (`2027-02-12T02:15:00.000Z`); frontend menampilkan sesuai timezone event.
- Pagination: `?page=1&limit=20` (max 100), meta `{ page, limit, total, totalPages }`.
- Sorting: `?sort=registered_at&order=desc`; whitelist kolom.
- Filter: query params eksplisit; jangan menerima SQL fragment.
- Mutasi penting mendukung `Idempotency-Key` (opsional untuk MVP, wajib untuk publik jika ada retry).
- Response sukses:

```json
{
  "success": true,
  "data": {},
  "meta": {}
}
```

- Response error:

```json
{
  "success": false,
  "error": {
    "code": "CAPACITY_REACHED",
    "message": "Kuota peserta event sudah penuh.",
    "details": []
  }
}
```

### 5.2 Peta endpoint

#### Auth

| Method | Endpoint | Permission | Catatan |
|---|---|---|---|
| POST | `/auth/register` | publik | Buat akun `pending` |
| POST | `/auth/login` | publik | Rate limit |
| POST | `/auth/logout` | auth | Cabut session |
| GET | `/auth/me` | auth | Profil + status + memberships |
| POST | `/auth/forgot-password` | publik | Selalu respons generik |
| POST | `/auth/reset-password` | publik | Token sekali pakai |
| PATCH | `/auth/password` | auth | Cabut session lain |

#### Public

| Method | Endpoint | Permission | Catatan |
|---|---|---|---|
| GET | `/public/events` | publik | Hanya public + published/ongoing |
| GET | `/public/events/:slug` | publik | Unlisted dapat diakses via slug; private 404 |
| GET | `/public/events/:slug/registration-form` | publik | Field yang tampil |
| POST | `/public/events/:slug/register` | publik | Rate limit, kuota, dedupe |
| POST | `/public/registrations/lookup` | publik | Nomor + email/phone; rate limit; POST agar PII tidak di query log |
| GET | `/public/tickets/:token` | publik | Tiket minimal; token di-redact dari log |
| GET | `/public/categories` | publik | Katalog |

#### Organizations

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/organizations` | auth |
| POST | `/organizations` | user approved |
| GET | `/organizations/:orgId` | member |
| PATCH | `/organizations/:orgId` | `organization.manage` |
| GET | `/organizations/:orgId/members` | member |
| POST | `/organizations/:orgId/invitations` | `member.manage` |
| GET | `/organizations/:orgId/invitations` | `member.manage` |
| DELETE | `/organizations/:orgId/invitations/:id` | `member.manage` |
| PATCH | `/organizations/:orgId/members/:memberId` | `member.manage` |
| DELETE | `/organizations/:orgId/members/:memberId` | `member.manage` |
| POST | `/organizations/:orgId/transfer-owner` | owner |
| POST | `/invitations/:token/accept` | auth |

#### Events dan sessions

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/organizations/:orgId/events` | member |
| POST | `/organizations/:orgId/events` | `event.create` |
| GET | `/events/:eventId` | member/event staff |
| PATCH | `/events/:eventId` | `event.update` |
| POST | `/events/:eventId/publish` | `event.publish` |
| POST | `/events/:eventId/unpublish` | `event.publish` |
| POST | `/events/:eventId/cancel` | `event.publish` |
| POST | `/events/:eventId/archive` | `event.update` |
| GET | `/events/:eventId/sessions` | member/event staff |
| POST | `/events/:eventId/sessions` | `session.manage` |
| PATCH | `/sessions/:sessionId` | `session.manage` |
| POST | `/events/:eventId/sessions/reorder` | `session.manage` |
| POST | `/sessions/:sessionId/archive` | `session.manage` |
| GET | `/events/:eventId/staff` | `staff.manage` |
| POST | `/events/:eventId/staff` | `staff.manage` |
| PATCH | `/events/:eventId/staff/:staffId` | `staff.manage` |
| DELETE | `/events/:eventId/staff/:staffId` | `staff.manage` |
| GET | `/events/:eventId/custom-fields` | member/event staff |
| POST | `/events/:eventId/custom-fields` | `event.update` |
| PATCH | `/custom-fields/:fieldId` | `event.update` |
| DELETE | `/custom-fields/:fieldId` | `event.update` |

#### Participants dan registrations

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/events/:eventId/participants` | `participant.manage` |
| POST | `/events/:eventId/participants` | `participant.manage` |
| GET | `/participants/:participantId` | `participant.manage` |
| PATCH | `/participants/:participantId` | `participant.manage` |
| POST | `/events/:eventId/participants/import` | `participant.manage` |
| GET | `/events/:eventId/participants/import/:importId` | `participant.manage` |
| POST | `/events/:eventId/participants/import/:importId/commit` | `participant.manage` |
| GET | `/events/:eventId/participants/import/template` | `participant.manage` |
| GET | `/events/:eventId/registrations` | `registration.manage` |
| POST | `/events/:eventId/registrations` | `registration.manage` |
| GET | `/registrations/:id` | `registration.manage` |
| POST | `/registrations/:id/approve` | `registration.approve` |
| POST | `/registrations/:id/reject` | `registration.approve` |
| POST | `/registrations/:id/cancel` | `registration.manage` |
| GET | `/registrations/:id/qr` | owner/member berhak |
| POST | `/registrations/:id/qr/reissue` | `qr.reissue` |
| GET | `/registrations/:id/attendance-history` | `registration.manage` |

Catatan: `POST /events/:eventId/participants` adalah alur utama closed registration (membuat participant + registration). `POST /events/:eventId/registrations` dipakai untuk menautkan participant yang sudah ada atau koreksi administratif; UI utama memakai alur participant.

#### Attendance

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/attendance/context` | Event/sesi sesuai scope `checkin_operator` atau event staff |
| POST | `/attendance/verify` | `attendance.scan` |
| POST | `/attendance/manual` | `attendance.manual` |
| GET | `/events/:eventId/attendance/search?q=` | `attendance.manual` — hasil minimal untuk operator |
| GET | `/events/:eventId/sessions/:sessionId/attendances` | `attendance.scan` |
| POST | `/events/:eventId/attendances/:attendanceId/revoke` | `attendance.correct` |

Catatan: endpoint pencarian manual mengembalikan identitas minimal (nama, nomor registrasi, status) dan tidak membuka seluruh data peserta. Ini menjaga least privilege untuk `checkin_operator`.

Scanner kamera dijalankan sebagai aplikasi Flutter (`apps/mobile`) dengan `mobile_scanner`. Web hanya menyediakan verifikasi manual, pencarian peserta, daftar kehadiran, dan revoke.

PRD menyebut endpoint `/attendances/:id/correction`. Pada rencana ini dipetakan menjadi `POST /attendances/:id/revoke` (soft revoke + alasan). Koreksi waktu dilakukan dengan revoke lalu check-in ulang, sehingga history tetap utuh.

#### Reports dan admin

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/organizations/:orgId/reports/dashboard` | `report.view` — event staff hanya event yang ditugaskan |
| GET | `/events/:eventId/reports/overview` | `report.view` |
| GET | `/events/:eventId/reports/attendance` | `report.view` |
| GET | `/events/:eventId/reports/participants` | `report.view` |
| GET | `/events/:eventId/reports/participants/export?format=csv|xlsx` | `report.export` |
| GET | `/events/:eventId/reports/attendance/export?format=csv|xlsx` | `report.export` |
| GET | `/admin/dashboard` | `platform.admin` |
| GET | `/admin/users` | `platform.admin` |
| GET | `/admin/users/:id` | `platform.admin` |
| POST | `/admin/users/:id/approve` | `platform.admin` |
| POST | `/admin/users/:id/reject` | `platform.admin` |
| POST | `/admin/users/:id/suspend` | `platform.admin` |
| POST | `/admin/users/:id/reactivate` | `platform.admin` |
| GET | `/admin/organizations` | `platform.admin` |
| POST | `/admin/organizations/:id/suspend` | `platform.admin` |
| POST | `/admin/organizations/:id/reactivate` | `platform.admin` |
| GET | `/admin/events` | `platform.admin` |
| GET | `/admin/events/:id` | `platform.admin` |
| GET | `/admin/reports/overview` | `platform.admin` |
| GET | `/admin/reports/export?format=csv|xlsx` | `platform.admin` |
| GET | `/admin/audit-logs` | `platform.admin` |
| GET | `/admin/settings` | `platform.admin` |
| PATCH | `/admin/settings` | `platform.admin` |

#### Health

| Method | Endpoint | Catatan |
|---|---|---|
| GET | `/health` | Liveness |
| GET | `/health/ready` | Database + storage |

### 5.3 Error code

| Code | HTTP | Kapan |
|---|---|---|
| `VALIDATION_ERROR` | 422 | Input tidak valid |
| `UNAUTHENTICATED` | 401 | Belum login/session invalid |
| `FORBIDDEN` | 403 | Tidak punya permission |
| `NOT_FOUND` | 404 | Resource tidak ada / bukan milik tenant |
| `CONFLICT` | 409 | Konflik umum |
| `RATE_LIMITED` | 429 | Terlalu banyak request |
| `ACCOUNT_PENDING` | 403 | Akun belum disetujui |
| `ACCOUNT_REJECTED` | 403 | Akun ditolak |
| `ACCOUNT_SUSPENDED` | 403 | Akun disuspend |
| `ORGANIZATION_SUSPENDED` | 403 | Organisasi dibatasi |
| `EVENT_NOT_REGISTRABLE` | 409 | Event tidak menerima registrasi |
| `REGISTRATION_CLOSED` | 409 | Di luar periode registrasi |
| `CAPACITY_REACHED` | 409 | Kuota penuh |
| `DUPLICATE_REGISTRATION` | 409 | Duplikat sesuai aturan event |
| `REGISTRATION_NOT_ELIGIBLE` | 409 | Status tidak memenuhi syarat |
| `QR_INVALID` | 400 | Token tidak dikenal |
| `QR_REVOKED` | 410 | Token dicabut |
| `WRONG_EVENT` | 409 | Token untuk event lain |
| `SESSION_NOT_ACTIVE` | 409 | Sesi tidak aktif/cancelled |
| `CHECKIN_WINDOW_CLOSED` | 409 | Di luar window check-in |
| `ALREADY_CHECKED_IN` | 409 | Sudah check-in di sesi tersebut |
| `IMPORT_INVALID` | 422 | File/isi import tidak valid |
| `IMPORT_NOT_READY` | 409 | Commit sebelum validasi |
| `INTERNAL_ERROR` | 500 | Error tak terduga |

Pesan error untuk pengguna dalam Bahasa Indonesia; kode error stabil untuk frontend dan API client.

### 5.4 Kontrak verifikasi attendance

**Request:**

```json
{
  "sessionId": "uuid-session",
  "qrToken": "opaque-random-token"
}
```

**Sukses:**

```json
{
  "success": true,
  "data": {
    "status": "checked_in",
    "participant": {
      "name": "Andi",
      "registrationNumber": "SEMNAS-00042"
    },
    "session": {
      "id": "uuid-session",
      "name": "Opening Session"
    },
    "checkedInAt": "2027-02-12T02:15:00.000Z"
  }
}
```

**Duplikat:**

```json
{
  "success": false,
  "error": {
    "code": "ALREADY_CHECKED_IN",
    "message": "Peserta sudah melakukan check-in pada sesi ini.",
    "details": {
      "checkedInAt": "2027-02-12T02:10:00.000Z"
    }
  }
}
```

Backend wajib memvalidasi: hash token, status token, registration, event, session, window, status event, permission operator, dan duplikasi. Insert attendance harus transaksional dan mengandalkan partial unique index.

### 5.5 Rate limit awal

| Endpoint | Limit |
|---|---|
| Login | 5/menit per IP+email; 20/jam per IP |
| Register akun | 3/jam per IP |
| Forgot password | 3/jam per IP+email |
| Public register | 10/jam per IP; 3/menit per IP |
| Status lookup | 5/menit per IP |
| Attendance verify | 120/menit per user |
| Manual check-in | 60/menit per user |
| Import upload | 5/jam per organisasi |
| Export | 10/jam per organisasi |
| Global API | 300/menit per IP |

Saat produksi multi-instance, rate limit in-memory tidak konsisten; gunakan Redis atau sticky session. Untuk MVP single instance, in-memory cukup.

### 5.6 Dokumentasi API

- OpenAPI 3.1 dibuat dari Zod schema (`zod-to-openapi`) atau file kontrak.
- Sertakan contoh request/response, cookie auth, error schema, dan pagination.
- Swagger UI di `/api/docs` hanya untuk non-produksi atau di balik admin auth.
- Setiap perubahan kontrak harus memperbarui OpenAPI dan changelog.

---

## 6. Frontend

### 6.1 Route map

#### Public

| Route | Halaman |
|---|---|
| `/` | Homepage platform |
| `/events` | Katalog event publik |
| `/events/:slug` | Detail event |
| `/events/:slug/register` | Form registrasi |
| `/registration/success` | Konfirmasi registrasi |
| `/registration/status` | Pencarian status registrasi |
| `/q/:token` | Tiket digital minimal |
| `/login` | Login |
| `/register` | Registrasi penyelenggara |
| `/forgot-password` | Lupa password |
| `/reset-password` | Reset password |
| `/invitations/:token` | Accept invitation (login jika belum) |
| `/terms` | Ketentuan penggunaan |
| `/privacy` | Kebijakan privasi |

#### Dashboard user

| Route | Halaman |
|---|---|
| `/app` | Dashboard organisasi |
| `/app/organizations` | Daftar organisasi |
| `/app/organizations/:orgId/settings` | Pengaturan organisasi |
| `/app/organizations/:orgId/members` | Anggota dan undangan |
| `/app/organizations/:orgId/events` | Daftar event |
| `/app/organizations/:orgId/events/new` | Buat event |
| `/app/events/:eventId/overview` | Ringkasan event |
| `/app/events/:eventId/settings` | Pengaturan event |
| `/app/events/:eventId/preview` | Preview halaman publik |
| `/app/events/:eventId/sessions` | Sesi |
| `/app/events/:eventId/participants` | Peserta |
| `/app/events/:eventId/registrations` | Registrasi |
| `/app/events/:eventId/check-in` | Scanner/manual check-in |
| `/app/events/:eventId/reports` | Laporan |
| `/app/events/:eventId/staff` | Staff dan operator |
| `/app/profile` | Profil dan keamanan |

#### Admin

| Route | Halaman |
|---|---|
| `/admin` | Dashboard platform |
| `/admin/users` | Moderasi pengguna |
| `/admin/users/:id` | Detail pengguna |
| `/admin/organizations` | Monitoring organisasi |
| `/admin/events` | Monitoring event |
| `/admin/events/:id` | Detail event (read-only) |
| `/admin/reports` | Laporan platform |
| `/admin/audit-logs` | Audit log |
| `/admin/settings` | System settings |

### 6.2 Prioritas halaman desain

Sesuai PRD, urutan prioritas:

1. Login dan registrasi.
2. Admin moderation queue.
3. User dashboard.
4. Event list dan event form.
5. Session management.
6. Participant table dan import wizard.
7. Registration form publik.
8. QR ticket peserta.
9. QR scanner/check-in.
10. Manual verification.
11. Attendance report.

**KPI dashboard user:** total event, event aktif, total registrasi, peserta confirmed, peserta unik hadir, attendance rate, event mendatang, grafik registrasi berdasarkan waktu, dan attendance per sesi. Filter organisasi dan rentang tanggal harus terlihat jelas.

**KPI dashboard admin:** total pengguna, pengguna pending, pengguna approved, total organisasi, organisasi aktif, total event, event aktif, total registrasi, pertumbuhan pengguna/event, dan aktivitas platform terbaru. Filter periode dan status harus tersedia.

### 6.3 Design system

- Font: `@fontsource-variable/outfit`.
- Warna: primary indigo/blue, success green, warning amber, danger red, neutral slate. Gunakan CSS variable agar mudah di-rebrand.
- Radius: 8px untuk input/button, 12–16px untuk card.
- Spacing: kelipatan 4px.
- Shadow: halus, tidak berlebihan.
- Layout dashboard: sidebar tetap di desktop, drawer di mobile, topbar dengan org switcher dan user menu.
- Komponen wajib:
  - Button, Input, Textarea, Select, Checkbox, Radio, DatePicker, TimePicker.
  - Badge status, Card, StatCard, Table, Pagination, Tabs, Modal, Drawer, Toast.
  - EmptyState, ErrorState, LoadingSkeleton, ConfirmDialog.
  - FileDropzone, QRScanner, TicketPreview, PermissionGuard.
- Tabel:
  - Search, filter, sorting, pagination.
  - Sticky header.
  - Loading skeleton dan empty state.
  - Mobile: horizontal scroll atau card list.
- Form:
  - Label di atas, help text, inline error, required indicator.
  - Disable submit saat pending.
  - Unsaved changes guard.
  - Server error dipetakan ke field terkait.
- Badge status konsisten:
  - User: pending (amber), approved (green), rejected (red), suspended (gray).
  - Event: draft (gray), published (blue), ongoing (green), completed (slate), cancelled (red), archived (neutral).
  - Registration: pending (amber), confirmed (green), rejected (red), cancelled (gray).
  - Attendance: checked_in (green), already (amber), invalid (red), revoked (gray).
- Dark mode ditunda; jika ditambahkan, gunakan token yang sama.

### 6.4 State dan data fetching

- TanStack Query untuk semua server state.
- Query key contoh:
  - `['auth', 'me']`
  - `['organizations']`
  - `['organization', orgId]`
  - `['events', orgId, filters]`
  - `['event', eventId]`
  - `['sessions', eventId]`
  - `['participants', eventId, filters]`
  - `['registrations', eventId, filters]`
  - `['attendance', sessionId]`
- `staleTime` default 30 detik; dashboard 60 detik; scanner result tidak di-cache.
- Mutasi menginvalidasi query terkait, bukan reload halaman.
- Jangan menyimpan data sensitif di Zustand/localStorage. Auth berasal dari cookie dan `/auth/me`.
- Org context berasal dari route param; simpan org terakhir di localStorage hanya untuk kenyamanan.
- Error 401 → redirect login dengan `returnTo`; 403 → halaman akses ditolak; 404 → empty state yang sesuai.

### 6.5 Scanner UX

Scanner adalah halaman operasional paling kritis. Detail:

1. Pilih event dan sesi. Jika hanya satu sesi aktif, auto-select dengan konfirmasi.
2. Tampilkan status window check-in dan timezone event.
3. Minta izin kamera setelah user menekan tombol, bukan otomatis saat page load.
4. Tampilkan preview kamera, frame QR, dan pilihan kamera jika tersedia.
5. Decode QR di browser, ambil token, kirim ke backend. **Jangan pernah menganggap QR valid hanya karena berhasil dibaca.**
6. Lock request saat verifikasi berlangsung; debounce token yang sama 3 detik.
7. Hasil besar dan jelas:
   - Sukses: hijau, nama, nomor registrasi, sesi, waktu; optional sound/vibration.
   - Duplikat: amber, waktu check-in pertama.
   - Invalid/revoked/wrong event: merah, alasan.
   - Window closed/session inactive: merah, instruksi.
   - Network error: tombol retry, jangan menandai sukses.
8. Sediakan input manual token dan tab pencarian peserta sebagai fallback.
9. Tampilkan daftar check-in terbaru (polling 10 detik atau invalidate setelah sukses).
10. Tangani izin kamera ditolak: instruksi browser, tombol coba lagi, fallback manual.
11. Kontras tinggi, font besar, tombol besar; bisa digunakan di tablet.
12. Kamera memerlukan HTTPS (kecuali localhost).
13. Operator hanya melihat event/sesi yang ditugaskan; backend tetap memvalidasi.

### 6.6 Accessibility dan responsive

- Target WCAG 2.1 AA untuk halaman utama.
- Label form eksplisit; error diumumkan (`aria-live`).
- Fokus keyboard terlihat; modal focus trap.
- Jangan mengandalkan warna saja untuk status.
- Touch target minimal 44px.
- Kontras teks minimal 4.5:1.
- `prefers-reduced-motion` dihormati.
- Tabel memiliki caption/heading dan scope.
- Halaman scanner dapat digunakan dengan keyboard dan pembaca layar (hasil diumumkan).
- Responsive: desktop 1280+, tablet 768–1279, mobile 360–767.
- Scanner diutamakan landscape/tablet, tetapi tetap berfungsi portrait.

### 6.7 Internasionalisasi

- Default Bahasa Indonesia.
- Gunakan `i18next` + `react-i18next` sejak awal; semua string di resource file.
- Format tanggal/waktu dengan `Intl.DateTimeFormat('id-ID', { timeZone })`.
- Nama bulan, relative time, dan pesan validasi dalam Bahasa Indonesia.
- API mengembalikan kode error stabil; frontend memetakan ke pesan.
- Struktur siap untuk `en` tanpa refactor besar.

---

## 7. Keamanan, Privasi, dan Reliability

### 7.1 Checklist keamanan

| Area | Kontrol |
|---|---|
| Transport | HTTPS wajib, HSTS di produksi |
| Auth | Argon2id, session cookie HttpOnly/Secure/SameSite, rotasi session |
| CSRF | SameSite + Origin check; double-submit jika cross-site |
| Rate limit | Login, register, public form, verify, export |
| Input | Zod validation di semua endpoint; whitelist enum |
| SQL | Parameterized query/Drizzle; tidak ada string concat |
| XSS | React escaping; deskripsi event plain text; jika Markdown, sanitize server-side |
| Upload | MIME + extension + magic bytes; re-encode gambar; limit size; no SVG |
| CORS | Allowlist origin; credentials hanya untuk origin tepercaya |
| Headers | Helmet: CSP, X-Frame-Options, nosniff, referrer policy |
| Secrets | Env/secret manager; tidak di repo; rotasi |
| Error | Tidak membocorkan stack trace di produksi |
| Enumeration | Pesan login/forgot generik; lookup status rate-limited |
| QR | 32-byte random, HMAC hash, revocable, tidak berisi PII |
| Export | Permission + audit; CSV injection protection |
| Dependency | `pnpm audit`, Dependabot/Renovate, lockfile |
| Admin | Least privilege; 2FA disarankan pasca-MVP |
| Log | Redaction PII/token/cookie |
| DB | User aplikasi least privilege; backup terenkripsi |
| Download | `Content-Disposition`, content type benar, filename disanitasi |
| SSRF | Jangan fetch URL event dari server di MVP |
| Open redirect | Allowlist return URL setelah login |

### 7.2 Privasi

- Data minimization: hanya field yang dibutuhkan event.
- Consent peserta dicatat saat registrasi.
- QR tidak memuat PII.
- Halaman tiket publik hanya menampilkan data minimal.
- Export dan akses peserta memerlukan permission.
- Log aplikasi tidak memuat email/phone lengkap; gunakan masking jika perlu.
- Retention policy dan proses penghapusan tersedia.
- Review UU PDP No. 27/2022 bersama legal.
- Privacy policy, terms, dan cookie notice (jika ada analytics) dipublikasikan sebelum rilis.
- Data processor (hosting, email, storage) harus memiliki DPA yang sesuai.

### 7.3 Reliability

- Transaksi untuk registrasi, attendance, QR issue, import commit.
- Unique constraint sebagai pengaman terakhir.
- Job idempotent dan memakai advisory lock.
- Health check liveness/readiness.
- Graceful shutdown (tutup koneksi DB, selesaikan request).
- Connection pool dibatasi; timeout query.
- Backup otomatis + uji restore.
- Monitoring error rate, latency, DB connections, disk, job failure.
- Migration backup sebelum deploy.
- Jangan menjalankan migration destruktif bersamaan dengan deploy aplikasi.

### 7.4 Target performa (usulan, perlu konfirmasi)

| Area | Target |
|---|---|
| Public event page | LCP < 2.5s, TTFB < 500ms |
| API list | p95 < 500ms pada 100k registrasi |
| Registration submit | p95 < 800ms |
| Attendance verify | p95 < 300ms |
| Dashboard | p95 < 1s |
| Export 10k rows | < 10s |
| Uptime MVP | 99.5% |

Optimasi:

- Index sesuai query filter.
- Hindari N+1; gunakan join/aggregate.
- Cache katalog publik dan dashboard 30–60 detik.
- Pagination wajib; export streaming.
- `EXPLAIN ANALYZE` untuk query laporan.
- Compression dan CDN untuk asset.

### 7.5 Backup dan disaster recovery

- PostgreSQL: daily full backup + WAL/PITR jika provider mendukung.
- Retensi backup 30 hari.
- Object storage: versioning atau backup bucket.
- Uji restore minimal sekali sebelum rilis dan setiap kuartal.
- Target awal: RPO 24 jam, RTO 4 jam. Sesuaikan dengan kebutuhan bisnis.
- Dokumentasikan langkah restore di runbook.

---

## 8. Strategi Testing

### 8.1 Test pyramid

| Layer | Tools | Fokus |
|---|---|---|
| Unit | Vitest | State transition, permission, token, validasi, metrik |
| Integration | Vitest + Supertest + PostgreSQL | API + DB + transaksi + tenant |
| E2E | Playwright | Alur pengguna utama |
| Security | Manual + automated | Auth, tenant, upload, rate limit |
| Performance | k6/Artillery | Registrasi dan check-in concurrent |

Gunakan PostgreSQL nyata untuk integration test (Testcontainers atau service container CI), bukan mock DB. Constraint dan locking adalah bagian dari perilaku yang diuji.

### 8.2 Matriks test kritis

| Alur | Jenis | Ekspektasi |
|---|---|---|
| Register → pending | Integration | Akun `pending`, tidak bisa buat event |
| Admin approve/reject/suspend | Integration | Status berubah, audit tercatat, session dicabut saat suspend |
| User org A akses event org B | Integration | 404 |
| Capacity 10, 20 request paralel | Concurrency | Tepat 10 sukses, 10 `CAPACITY_REACHED` |
| Registrasi email sama di event sama | Integration | `DUPLICATE_REGISTRATION` |
| Registrasi email kosong | Integration | Tidak dianggap duplikat massal |
| QR hanya untuk confirmed | Integration | Pending/rejected/cancelled tidak punya token aktif |
| Revoke QR | Integration | Check-in dengan token lama gagal |
| Check-in QR valid | Integration | Attendance tercatat, method `qr` |
| Check-in duplikat | Integration | `ALREADY_CHECKED_IN`, tidak ada row kedua |
| Check-in paralel | Concurrency | Satu sukses, sisanya duplikat |
| QR event A di sesi event B | Integration | `WRONG_EVENT` |
| QR revoked | Integration | `QR_REVOKED` |
| Check-in di luar window | Integration | `CHECKIN_WINDOW_CLOSED` |
| Operator event lain | Integration | 403/404 |
| Re-check-in setelah revoke | Integration | Row baru valid, log tercatat |
| Import 100 baris dengan 10 error | Integration | Preview error per baris; commit hanya 90 valid; tidak ada partial |
| Import ulang file sama | Integration | Duplikat di-skip, tidak membuat registrasi baru |
| Hapus sesi yang punya attendance | Integration | Ditolak/archive, data attendance tetap |
| Event private diakses anonim | Integration | 404 |
| Event unlisted | Integration | Tidak di katalog, dapat diakses via slug |
| Metrik dashboard/laporan | Integration | Angka sesuai fixture dan definisi |
| Export tanpa permission | Integration | 403 |
| Audit aksi sensitif | Integration | Entry lengkap, tanpa token/password |
| Reset password token | Integration | Sekali pakai, expired ditolak |
| Invitation email mismatch | Integration | Ditolak |
| Upload MIME spoof | Security | Ditolak |
| XSS di deskripsi | Security | Tidak dieksekusi |
| Rate limit | Security | 429 setelah batas |

### 8.3 E2E utama

Skenario sesuai PRD 16.3:

1. User mendaftar dan menunggu approval.
2. Admin menyetujui user.
3. User membuat organisasi.
4. User membuat event dengan beberapa sesi.
5. User menambahkan peserta manual dan bulk.
6. Peserta lain mendaftar melalui halaman publik.
7. Sistem menerbitkan QR.
8. Operator check-in peserta pada sesi pertama.
9. Operator check-in peserta yang sama pada sesi kedua.
10. Sistem menolak check-in duplikat pada sesi yang sama.
11. Dashboard dan laporan menampilkan data yang benar.
12. User organisasi lain tidak dapat mengakses event tersebut.

Tambahan E2E:

- Admin reject/suspend dan efeknya.
- Import preview/commit.
- QR revoke/reissue.
- Manual check-in.
- Event visibility public/unlisted/private.
- Export CSV/XLSX.
- Scanner fallback manual (kamera tidak tersedia).

### 8.4 Concurrency test

Gunakan `Promise.all` minimal:

- 20 registrasi bersamaan untuk capacity 10.
- 20 check-in bersamaan untuk session/registration yang sama.
- 5 request reissue QR bersamaan.
- 2 commit import bersamaan.
- 10 registrasi dengan email sama bersamaan.

Semua harus menghasilkan state akhir yang konsisten dan tidak ada duplikasi.

### 8.5 CI gate

Setiap PR:

- Lint.
- Typecheck.
- Unit test.
- Integration test dengan PostgreSQL.
- Build frontend dan backend.
- Migration check (tidak ada drift).
- Security audit dependency.
- E2E smoke (opsional, minimal 1 alur).

Sebelum rilis:

- Full E2E.
- Load test.
- Accessibility check (axe).
- Manual security review.
- UAT sign-off.

Coverage: minimal 80% untuk service inti (auth, tenant, registrasi, attendance, QR), 70% overall. Jangan mengejar coverage tanpa assertion yang bermakna.

---

## 9. Roadmap dan Sprint Plan

### 9.1 Asumsi

- Tim: 1 backend, 1 frontend, 1 fullstack/QA; desain dan PM part-time.
- Sprint 1 minggu, demo setiap Jumat.
- Kode di monorepo, trunk-based dengan PR review.
- Staging tersedia sejak Fase 0.
- Keputusan produk dikonfirmasi sebelum Fase 2 selesai.
- Desain UI mengikuti design system, bukan menunggu desain pixel-perfect semua halaman.
- Buffer 2 minggu untuk bug, UAT, dan deployment.

Jika tim hanya 2 orang, tambahkan 2–4 minggu. Jika solo, 18–24 minggu.

### 9.2 Ringkasan fase

| Fase | Minggu | Fokus | Exit criteria | AC |
|---|---|---|---|---|
| F0 | 1 | Fondasi & kontrak | Repo, CI, DB, design system, ERD/OpenAPI v0 | — |
| F1 | 2 | Auth & moderasi | Register/login/approve/reject/suspend, audit dasar | AC-01–03, AC-23 sebagian |
| F2 | 3 | Organisasi & RBAC | Org, member, invitation, permission, tenant guard | AC-04, AC-05, AC-24 sebagian |
| F3 | 4–5 | Event & sesi | Event CRUD/publish/visibility, sesi, public page | AC-06–08, AC-07 |
| F4 | 5–6 | Peserta, registrasi, import, QR | Manual/import, nomor registrasi, QR, tiket | AC-09–14 sebagian |
| F5 | 6–7 | Open registration | Form publik, kuota, approval, status lookup | AC-11–14 |
| F6 | 8 | Attendance | Scanner, manual, duplikat, koreksi, operator scope | AC-15–19 |
| F7 | 9 | Dashboard, laporan, audit | Dashboard user/admin, report, export, audit UI | AC-20–23 |
| F8 | 10 | Hardening & launch | Security, load test, E2E, backup/restore, deploy | Semua AC |
| F9 | Pasca-MVP | Notifikasi email transaksional | Undangan, registrasi, tiket, dan keputusan registrasi via SMTP | Enhancement |
| F10 | Pasca-MVP | Notifikasi in-app | Bell, unread count, daftar notifikasi, tandai dibaca | Enhancement |
| F11 | Pasca-MVP | Bulk registration actions | Approve/reject beberapa registrasi pending sekaligus | Enhancement |
| F12 | Pasca-MVP | Duplikasi event | Salin event, sesi, custom field, dan pengaturan sebagai draft | Enhancement |
| F13 | Pasca-MVP | Sertifikat event | Penerbitan berbasis kehadiran, verifikasi publik, cetak PDF, revoke | Enhancement |
| F14 | Pasca-MVP | Keamanan akun | Ubah password dengan verifikasi password lama dan pencabutan sesi lain | Enhancement |
| Buffer | 11–12 | UAT & bug fixing | Sign-off dan production launch | — |

### 9.3 Detail per fase

#### F0 — Fondasi dan kontrak (Minggu 1)

**Backend**

- Scaffold monorepo, TypeScript strict, ESLint/Prettier.
- Setup Express, config Zod, Pino, error handler, request ID, health check.
- Setup PostgreSQL, Drizzle, migration, seed.
- Buat schema awal: users, auth_sessions, organizations, roles, permissions.
- Setup test harness (Vitest + Supertest + database test).
- Docker Compose: PostgreSQL, MinIO, Mailpit.

**Frontend**

- Scaffold Vite + React + Tailwind + Router + Query.
- Design token, font Outfit, layout public/dashboard/admin.
- Komponen UI dasar: button, input, badge, card, table, modal, toast.
- Halaman placeholder dan error/empty state.
- API client + auth provider skeleton.

**QA/DevOps**

- CI: lint, typecheck, test, build.
- Staging environment skeleton.
- Dokumentasi ERD dan OpenAPI v0.
- Test data seed.

**Exit:** aplikasi berjalan lokal dengan satu perintah, CI hijau, migration/seed berhasil, desain shell disetujui.

#### F1 — Auth dan moderasi (Minggu 2)

**Backend**

- Register, login, logout, me, forgot/reset password.
- Argon2id, session cookie, rate limit.
- Middleware status akun dan permission dasar.
- Admin: list/detail user, approve, reject, suspend, reactivate.
- Audit log untuk keputusan moderasi.
- Seed super admin.

**Frontend**

- Halaman register, login, lupa/reset password.
- Halaman status akun pending/rejected/suspended.
- Admin moderation queue, detail, aksi dengan alasan.
- Audit log sederhana.

**Test**

- Email unik, password hash, session revoke.
- Pending tidak bisa akses dashboard.
- Approve/reject/suspend + audit.
- Rate limit login.

**Exit:** AC-01, AC-02, AC-03; demo register → approve → login.

#### F2 — Organisasi dan RBAC (Minggu 3)

**Backend**

- CRUD organisasi, settings, logo.
- Members, invitations, accept invitation, role change, remove member.
- Permission seed dan guard `requireOrgPermission`.
- Transfer owner.
- Org status (active/suspended/archived).
- Audit untuk aksi organisasi.

**Frontend**

- Org list, create, settings.
- Org switcher.
- Member table, invite modal, role change, remove.
- Halaman accept invitation.
- Permission-aware navigation.

**Test**

- Tenant isolation negatif.
- Owner unik, tidak bisa diubah via PATCH biasa.
- Invitation expiry/email mismatch.
- Suspended org tidak bisa membuat event.

**Exit:** AC-04, AC-05, AC-24 sebagian.

#### F3 — Event dan sesi (Minggu 4–5)

**Backend**

- Categories seed.
- Event CRUD, slug, poster upload, visibility, registration settings.
- Publish/unpublish/cancel/archive.
- Sessions CRUD, reorder, archive, check-in window.
- Event staff dan session scope.
- Custom fields event.
- Public catalog/detail endpoints.
- Event status job.
- Audit event/session.

**Frontend**

- Event list dengan filter dan search.
- Event create/edit wizard:
  - Info dasar.
  - Jadwal dan lokasi.
  - Registrasi dan kuota.
  - Visibilitas.
  - Custom fields.
  - Review/publish.
- Session manager.
- Staff assignment.
- Public catalog dan detail event.
- Preview public page.
- Event settings.

**Test**

- Visibility public/unlisted/private.
- Draft tidak muncul di katalog.
- Session end > start.
- Event status job.
- Event staff scope.
- Slug unik.

**Exit:** AC-06–08, AC-07; public page dapat diakses.

#### F4 — Peserta, registrasi, import, QR (Minggu 5–6)

**Backend**

- Participant list/search/detail (org-scoped).
- Manual participant add.
- Custom field answers.
- Registration manual, status, registration number.
- QR issue/revoke/reissue, QR image.
- Import upload, parse, validate, preview, commit, template.
- Dedupe rules.
- Export peserta (CSV/XLSX) — bisa digeser ke F7.
- Audit participant/registration/QR.

**Frontend**

- Participant table dengan search/filter/sort/pagination.
- Participant detail + attendance history.
- Add participant form.
- Custom field builder (sudah mulai di F3, finalisasi di sini).
- Import wizard: upload → mapping → preview → commit → result.
- Registration list/detail/action.
- Ticket page + QR preview.
- QR reissue dialog.

**Test**

- Registration number unik.
- QR hash, revoke, active token.
- Import error per baris, no partial.
- Import ulang skip duplicate.
- Tenant isolation participant.
- Custom field required validation.

**Exit:** AC-09–14 sebagian; demo import 100 peserta + QR.

#### F5 — Open registration (Minggu 6–7)

**Backend**

- Public registration form config.
- Register endpoint dengan transaksi kuota.
- Approval mode auto/manual.
- Duplicate check.
- Success token/ticket.
- Status lookup.
- Public ticket endpoint.
- Rate limit, honeypot, optional Turnstile.
- Revoke QR saat cancel.

**Frontend**

- Dynamic public form berdasarkan custom fields.
- Validasi client + server error mapping.
- Success page.
- Ticket page `/q/:token`.
- Status lookup page.
- State event closed/full/cancelled.
- SEO meta tags.

**Test**

- 20 paralel untuk capacity 10.
- Duplicate email.
- Event closed/cancelled.
- Pending tidak dapat QR.
- Status lookup rate limit.
- Private/unlisted behavior.

**Exit:** AC-11–14, AC-12 concurrency.

#### F6 — Attendance (Minggu 8)

**Status: selesai.** Scanner kamera diimplementasikan sebagai aplikasi Flutter; web menyediakan verifikasi manual dan monitoring.

**Backend**

- Verify QR endpoint (`POST /attendance/verify`).
- Manual check-in (`POST /attendance/manual`).
- Session attendance list.
- Pencarian peserta untuk verifikasi manual.
- Revoke/correction + log.
- Operator permission dan session scope.
- Validasi window, token, event, session, status, dan duplikasi.
- Partial unique index `(session_id, registration_id) WHERE revoked_at IS NULL`.

**Frontend web**

- Tab Kehadiran pada detail event:
  - Pilih sesi.
  - Cari peserta confirmed.
  - Check-in manual.
  - Daftar kehadiran sesi + refresh.
  - Revoke dengan alasan (owner).
- Permission UI mengikuti `attendance.manual` dan `attendance.correct`.

**Mobile Flutter (`apps/mobile`)**

- Login operator dengan cookie session.
- Pengaturan base URL API.
- Pilih event dan sesi sesuai scope.
- Scanner kamera QR (`mobile_scanner`).
- Fallback input token/URL manual.
- Hasil sukses, duplikat, dan error.
- Daftar check-in terbaru.

**Test**

- QR valid/invalid/revoked/wrong event.
- Duplicate check-in.
- Window closed.
- Operator session scope dan permission koreksi.
- Re-check-in after revoke.
- Manual method recorded.
- Audit attendance.
- Flutter analyzer dan widget test.

**Exit:** AC-15–19; demo multi-session check-in.

#### F7 — Dashboard, laporan, audit (Minggu 9)

**Status: selesai.** Dashboard user dan admin, laporan event, audit log, dan export CSV/XLSX sudah aktif. Notifikasi in-app ditunda karena bukan blocker MVP.

**Backend**

- Dashboard organisasi: event, registrasi, confirmed, peserta unik hadir, attendance rate, timeline, performa event, dan attendance per sesi.
- Dashboard admin: pengguna, organisasi, event, registrasi, attendance, growth 30 hari, dan audit terbaru.
- Event reports: overview, participants, attendance matrix, no-show, dan session attendance rate.
- Export peserta dan kehadiran CSV/XLSX dengan permission `report.export`.
- Audit log query dengan filter aktor/aksi/entity/organisasi/tanggal dan pagination.
- Export ringkasan platform CSV/XLSX.
- Tenant scope: event staff hanya melihat event yang ditugaskan; non-member mendapat 404.

**Frontend**

- Dashboard user: organisasi switcher, filter tanggal event, KPI, grafik registrasi, performa event, dan kehadiran per sesi.
- Dashboard admin: KPI platform, tren registrasi, antrean moderasi, kesehatan layanan, dan audit terbaru.
- Halaman `/app/reports`: hub laporan per event.
- Tab **Laporan** pada detail event: Ringkasan, Kehadiran, dan Peserta dengan filter tanggal, sesi, status, dan pencarian.
- Tombol export CSV untuk peserta dan kehadiran.
- Halaman `/admin/reports` dan `/admin/audit-logs` dengan filter, pagination, dan detail JSON.

**Test**

- Definisi metrik sesuai fixture.
- Filter tanggal event timezone.
- Export permission dan isi CSV/XLSX.
- Dashboard tenant scope.
- Audit filter/pagination.
- Admin report export.

**Exit:** AC-20–23; angka dashboard = laporan.

#### F8 — Hardening, UAT, deploy (Minggu 10)

**Status: development selesai; siap UAT staging.** Artefak deployment, runbook, security checklist, UAT checklist, backup/restore script, smoke test, dan load test tersedia. Deployment production dan sign-off eksternal belum dijalankan pada environment nyata.

- Security review checklist: `docs/SECURITY-CHECKLIST.md`.
- Runbook, backup/restore, monitoring: `docs/RUNBOOK.md`.
- Panduan pengguna: `docs/USER-GUIDE.md`.
- UAT dan go/no-go: `docs/UAT.md`.
- Dockerfile API/web, Nginx config, `docker-compose.prod.yml`.
- Script backup, restore, smoke test, dan k6 load test.
- Admin monitoring organisasi/event, system settings, reset password via SMTP.
- Residual risk dan enhancement pasca-MVP didokumentasikan.

**Exit:** semua AC lulus otomatis; UAT staging dan production go/no-go memerlukan sign-off manusia.

#### F9 — Notifikasi email transaksional (pasca-MVP)

**Status: selesai pada level development.** Email dikirim melalui SMTP jika dikonfigurasi. Tanpa SMTP, pengiriman dilewati dan tautan tetap tersedia di aplikasi/log development.

**Backend**

- Mailer abstraction dengan template teks dan HTML.
- Email undangan organisasi berisi organisasi, pengundang, role, tautan undangan, dan masa berlaku.
- Email registrasi publik: konfirmasi tiket atau status menunggu persetujuan.
- Email keputusan registrasi: approved (dengan tiket), rejected, cancelled, dan reissue tiket.
- Email peserta manual yang memiliki alamat email.
- Escape HTML, validasi konfigurasi SMTP, logging hasil pengiriman, dan fallback tanpa SMTP.

**Frontend**

- Notifikasi hasil pembuatan undangan membedakan email terkirim vs tautan perlu dibagikan manual.
- Tautan undangan tetap ditampilkan sekali sebagai fallback.

**Operasional**

- Mailpit tersedia di Docker Compose untuk development.
- Runbook mencakup troubleshooting email transaksional.

#### F10 — Notifikasi in-app (pasca-MVP)

**Status: selesai pada level development.** Notification bell menampilkan unread count dan daftar aktivitas terbaru. Notifikasi dibuat secara best-effort sehingga kegagalan pencatatan tidak menggagalkan aksi utama.

**Backend**

- Endpoint `GET /notifications`, `POST /notifications/:id/read`, dan `POST /notifications/read-all`.
- Notifikasi untuk undangan organisasi yang ditujukan ke pengguna yang sudah memiliki akun.
- Notifikasi untuk pengundang saat undangan diterima.
- Notifikasi untuk staff saat ditugaskan ke event.
- Payload notifikasi berisi judul, pesan, dan URL tujuan.
- Isolasi per pengguna dan unread count.

**Frontend**

- Bell di topbar dengan badge jumlah belum dibaca.
- Dropdown notifikasi dengan status baca, waktu relatif, dan navigasi ke halaman terkait.
- Aksi tandai satu atau semua notifikasi sebagai dibaca.
- Polling ringan setiap 30 detik.

**Test**

- Notifikasi undangan diterima sebelum dan sesudah accept.
- Notifikasi penugasan event staff.
- Mark read dan mark all read menurunkan unread count.

#### F11 — Bulk registration actions (pasca-MVP)

**Status: selesai pada level development.** Registrasi pending dapat disetujui atau ditolak beberapa sekaligus dari halaman Peserta.

**Backend**

- Endpoint `POST /events/:eventId/registrations/bulk-approve` dan `bulk-reject`.
- Validasi maksimal 50 registrasi per permintaan.
- Hanya registrasi pending yang diproses; item lain dihitung sebagai skipped.
- Approval membuat QR dan mengirim email tiket; rejection mengirim email alasan.
- Audit log dan notifikasi tetap mengikuti alur aksi tunggal.
- Hasil berisi `requested`, `updated`, `skipped`, dan `failed`.

**Frontend**

- Checkbox per registrasi pending dan pilih semua pada halaman aktif.
- Toolbar aksi **Approve terpilih** dan **Reject terpilih**.
- Dialog konfirmasi dengan alasan wajib untuk reject.
- Ringkasan hasil setelah aksi selesai.

**Test**

- Bulk approve dengan item pending dan item yang sudah confirmed.
- Bulk reject dengan alasan.
- Status dan rejection reason diverifikasi lewat detail registrasi.

#### F12 — Duplikasi event (pasca-MVP)

**Status: selesai.** Event dapat diduplikasi sebagai draft baru.

**Backend**

- Endpoint `POST /events/:eventId/duplicate` dengan permission `event.create`.
- Menyalin informasi event, sesi aktif, custom field, dan event settings.
- Tidak menyalin peserta, registrasi, attendance, dan staff.
- Status event baru selalu draft; slug dan event code baru dibuat.
- Audit log `event.duplicate` dengan referensi event sumber.

**Frontend**

- Tombol **Duplikasi** pada detail event.
- Dialog konfirmasi dan navigasi otomatis ke event hasil duplikasi.

**Test**

- Event baru berstatus draft.
- Sesi ikut tersalin.
- Staff tidak ikut tersalin.

#### F13 — Sertifikat event (pasca-MVP)

**Status: selesai.** Sertifikat diterbitkan berdasarkan kehadiran, dapat diverifikasi publik, dicetak, dan dicabut.

**Backend**

- Permission baru `certificate.manage` untuk owner/manager.
- Pengaturan sertifikat per event: aktif, judul, penanda tangan, jabatan, dan syarat kehadiran.
- Eligibility: minimal satu sesi atau semua sesi wajib.
- Snapshot peserta, event, organisasi, dan penanda tangan saat penerbitan.
- Endpoint issue dan revoke dengan audit.
- Halaman publik `/certificates/:code` untuk verifikasi.
- Email tautan sertifikat ke peserta jika email tersedia.

**Frontend**

- Submenu **Sertifikat** pada pengaturan event.
- Form pengaturan, ringkasan eligible/issued/revoked, dan daftar peserta.
- Terbitkan per peserta atau semua eligible.
- Salin tautan, lihat, dan cabut sertifikat.
- Halaman publik cetak-ready dengan tombol **Cetak / Simpan PDF**.

**Test**

- Issuance hanya untuk peserta eligible.
- Verifikasi publik dan status revoked.
- Revoke dengan alasan tercatat.

#### F14 — Perubahan password dan keamanan akun (pasca-MVP)

**Status: selesai.** Pengguna dapat mengganti password dari halaman Profil dan keamanan.

**Backend**

- Endpoint `POST /auth/change-password` dengan verifikasi password saat ini.
- Validasi password baru minimal 10 karakter dan berbeda dari password lama.
- Rate limit percobaan perubahan password.
- Sesi lain dicabut otomatis; sesi perangkat saat ini dipertahankan.
- Token reset password yang belum terpakai dihapus.
- Audit log `user.password_change`.

**Frontend**

- Form ubah password pada halaman **Profil dan keamanan**.
- Validasi konfirmasi password dan panjang minimum.
- Pesan sukses dan error.
- Menu **Pengaturan** dihapus dari dropdown akun.
- Tombol logout di sidebar dihapus; logout dari menu akun dan halaman profil memakai dialog konfirmasi.

**Test**

- Password lama salah ditolak.
- Password berhasil diubah.
- Sesi lain tidak berlaku.
- Login dengan password lama gagal dan password baru berhasil.

### 9.4 Contoh kalender

Asumsi kickoff Senin, 7 Desember 2026:

| Minggu | Tanggal | Fase |
|---|---|---|
| 1 | 7–11 Des 2026 | F0 |
| 2 | 14–18 Des 2026 | F1 |
| 3 | 21–25 Des 2026 | F2 (minggu pendek, libur akhir tahun) |
| 4 | 28 Des 2026–1 Jan 2027 | F3 |
| 5 | 4–8 Jan 2027 | F3/F4 |
| 6 | 11–15 Jan 2027 | F4/F5 |
| 7 | 18–22 Jan 2027 | F5 |
| 8 | 25–29 Jan 2027 | F6 |
| 9 | 1–5 Feb 2027 | F7 |
| 10 | 8–12 Feb 2027 | F8 |
| 11–12 | 15–26 Feb 2027 | Buffer/UAT/launch |

Kalender ini indikatif; geser jika kickoff atau komposisi tim berbeda. Libur nasional dan cuti tim harus masuk ke buffer.

### 9.5 Critical path

```text
Keputusan produk & ERD
  → Auth & session
  → Organisasi & RBAC
  → Event & session
  → Participant & registration
  → QR
  → Attendance
  → Reports
  → Hardening & launch
```

Public page bergantung pada event. Import bergantung pada participant. Scanner bergantung pada QR dan session. Dashboard bergantung pada data dari semua modul. Jangan memulai report sebelum definisi metrik dan data registrasi/attendance stabil.

### 9.6 Pasca-MVP

Urutan yang disarankan:

1. Email/WhatsApp notification dan template konfirmasi.
2. Session RSVP/kuota sesi jika dibutuhkan.
3. In-app notification dan announcement.
4. Certificate generator.
5. Advanced attendance rules (required sessions, grace period, geofencing).
6. Mobile scanner app.
7. Offline check-in dengan sinkronisasi.
8. API key/webhook.
9. Custom branding/domain.
10. Payment/ticketing.

---

## 10. Backlog

### 10.1 Epics

| Epic | Outcome | Prioritas | Fase |
|---|---|---|---|
| E0 Foundation | Repo, CI, design system, API convention | P0 | F0 |
| E1 Auth & moderation | Akun, session, approval | P0 | F1 |
| E2 Organization & RBAC | Tenant, member, permission | P0 | F2 |
| E3 Event & session | Event lifecycle, sesi, public page | P0 | F3 |
| E4 Participant & import | Data peserta, custom field, import | P0 | F4 |
| E5 Registration & QR | Registrasi, nomor, tiket, QR | P0 | F4 |
| E6 Public & open registration | Form publik, kuota, status | P0 | F5 |
| E7 Attendance | Scanner, manual, correction | P0 | F6 |
| E8 Dashboard & reports | KPI, chart, export | P0 | F7 |
| E9 Audit & settings | Audit log, platform settings | P0 | F1/F7 |
| E10 Hardening & launch | Security, UAT, deploy | P0 | F8 |

### 10.2 User stories P0

| ID | Story | Epic | Estimasi |
|---|---|---|---|
| S-01 | Sebagai pengunjung, saya bisa mendaftar akun penyelenggara dan melihat status pending | E1 | M |
| S-02 | Sebagai admin, saya bisa melihat antrean pengajuan dan approve/reject dengan alasan | E1 | M |
| S-03 | Sebagai admin, saya bisa suspend/reactivate akun dan mencabut session | E1 | S |
| S-04 | Sebagai pengguna, saya bisa login/logout dan reset password | E1 | M |
| S-05 | Sebagai user approved, saya bisa membuat organisasi | E2 | S |
| S-06 | Sebagai owner, saya bisa mengundang anggota dan mengatur role | E2 | M |
| S-07 | Sebagai owner, saya bisa mentransfer ownership dengan aman | E2 | S |
| S-08 | Sebagai anggota, saya hanya bisa melihat organisasi saya | E2 | S |
| S-09 | Sebagai organizer, saya bisa membuat event draft dengan informasi lengkap | E3 | L |
| S-10 | Sebagai organizer, saya bisa mengatur visibilitas dan periode registrasi | E3 | M |
| S-11 | Sebagai organizer, saya bisa publish/cancel/archive event | E3 | M |
| S-12 | Sebagai organizer, saya bisa membuat dan mengurutkan sesi | E3 | M |
| S-13 | Sebagai organizer, saya bisa mengatur window check-in per sesi | E3 | S |
| S-14 | Sebagai organizer, saya bisa menugaskan staff/operator ke event/sesi | E3 | M |
| S-15 | Sebagai organizer, saya bisa menambahkan custom fields | E3/E4 | M |
| S-16 | Sebagai pengunjung, saya bisa melihat katalog dan detail event public | E3 | M |
| S-17 | Sebagai organizer, saya bisa menambah peserta manual | E4 | M |
| S-18 | Sebagai organizer, saya bisa mencari/filter/sort peserta | E4 | M |
| S-19 | Sebagai organizer, saya bisa import CSV/XLSX dengan preview dan error per baris | E4 | L |
| S-20 | Sebagai organizer, saya bisa mengunduh template import | E4 | S |
| S-21 | Sebagai organizer, saya bisa melihat detail peserta dan riwayat attendance | E4 | S |
| S-22 | Sebagai organizer, saya bisa membuat registrasi manual dan memilih status | E5 | M |
| S-23 | Sebagai sistem, saya bisa membuat nomor registrasi unik per event | E5 | S |
| S-24 | Sebagai sistem, saya bisa menerbitkan QR unik untuk registrasi confirmed | E5 | M |
| S-25 | Sebagai organizer, saya bisa revoke/reissue QR | E5 | S |
| S-26 | Sebagai peserta, saya bisa membuka tiket digital dari tautan | E5 | M |
| S-27 | Sebagai pengunjung, saya bisa mendaftar event public secara online | E6 | L |
| S-28 | Sebagai sistem, saya bisa menegakkan kuota secara atomik | E6 | M |
| S-29 | Sebagai organizer, saya bisa memilih auto-confirm atau manual approval | E6 | S |
| S-30 | Sebagai peserta, saya bisa cek status registrasi dengan nomor + kontak | E6 | S |
| S-31 | Sebagai operator, saya bisa scan QR dan melihat hasil verifikasi | E7 | L |
| S-32 | Sebagai operator, saya bisa mencari peserta dan check-in manual | E7 | M |
| S-33 | Sebagai sistem, saya bisa mencegah check-in ganda per sesi | E7 | M |
| S-34 | Sebagai manager, saya bisa revoke attendance dengan alasan | E7 | S |
| S-35 | Sebagai operator, saya hanya bisa check-in di event/sesi yang ditugaskan | E7 | M |
| S-36 | Sebagai organizer, saya bisa melihat dashboard KPI dan grafik | E8 | M |
| S-37 | Sebagai organizer, saya bisa melihat laporan peserta/attendance | E8 | L |
| S-38 | Sebagai organizer, saya bisa export CSV/XLSX | E8 | M |
| S-39 | Sebagai admin, saya bisa melihat dashboard platform | E8 | M |
| S-40 | Sebagai owner/admin, saya bisa melihat audit log | E9 | M |
| S-41 | Sebagai admin, saya bisa mengatur platform settings minimal | E9 | S |
| S-42 | Sebagai tim, kami bisa deploy staging/production dengan aman | E10 | L |

### 10.3 P1/P2

**P1:**

- Bulk approve/reject registrasi.
- Event duplication.
- In-app notification bell.
- Background export.
- Turnstile/captcha.
- Audit log export.
- Announcement ke peserta.
- Participant merge manual (dengan audit).

**P2:**

- Waitlist.
- Session RSVP/kuota sesi.
- Dark mode.
- Email konfirmasi registrasi.
- PDF report.
- Custom role builder.
- 2FA admin.
- SSR/prerender public page.

### 10.4 Peta acceptance criteria

| AC | Kriteria | Fase | Bukti |
|---|---|---|---|
| AC-01 | Registrasi user → pending | F1 | Integration test |
| AC-02 | Admin approve/reject/suspend | F1 | Integration + E2E |
| AC-03 | Pending/rejected tidak bisa kelola event | F1 | Integration |
| AC-04 | User approved membuat organisasi | F2 | Integration + E2E |
| AC-05 | RBAC sesuai role/permission | F2 | Permission matrix test |
| AC-06 | Event dikelola user berwenang | F3 | Integration + E2E |
| AC-07 | Public/unlisted/private | F3 | Integration + E2E |
| AC-08 | Event banyak sesi | F3 | Integration + E2E |
| AC-09 | Peserta manual | F4 | Integration + E2E |
| AC-10 | Import preview + error | F4 | Integration + E2E |
| AC-11 | Open registration | F5 | E2E |
| AC-12 | Kuota tidak terlampaui | F5 | Concurrency test |
| AC-13 | QR unik per registrasi eligible | F4/F5 | Integration |
| AC-14 | QR aman dan dapat dicabut | F4/F5 | Security test |
| AC-15 | QR diverifikasi backend | F6 | Integration + E2E |
| AC-16 | Attendance per sesi | F6 | Integration + E2E |
| AC-17 | Duplikat check-in ditolak | F6 | Concurrency test |
| AC-18 | Manual verification | F6 | Integration + E2E |
| AC-19 | Operator scope | F6 | Negative test |
| AC-20 | User dashboard akurat | F7 | Fixture test |
| AC-21 | Admin dashboard | F7 | Fixture test |
| AC-22 | Reports export | F7 | Integration |
| AC-23 | Audit aktivitas kritis | F1/F7 | Integration |
| AC-24 | Tenant isolation | F2/F8 | Negative test suite |

---

## 11. DevOps dan Deployment

### 11.1 Environment

| Environment | Tujuan | Data |
|---|---|---|
| Development | Lokal | Seed/dummy |
| Staging | UAT, demo, QA | Anonim/dummy, mirip produksi |
| Production | Live | Real |

Setiap environment memiliki database, bucket, secret, dan domain terpisah. Jangan menggunakan database produksi untuk testing.

### 11.2 Local development

Rencana perintah:

```bash
docker compose up -d          # postgres, minio, mailpit
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev                      # api + web
```

URL lokal:

- Web: `http://localhost:5173`
- API: `http://localhost:3000`
- Mailpit: `http://localhost:8025`
- MinIO: `http://localhost:9001`

Scanner kamera berfungsi di `localhost` tanpa HTTPS.

### 11.3 CI/CD

Pipeline:

1. Install dependencies (cache).
2. Lint.
3. Typecheck.
4. Unit test.
5. Integration test dengan PostgreSQL service.
6. Build API dan web.
7. Migration check.
8. Security audit.
9. Build Docker image.
10. Deploy staging (otomatis dari main).
11. Smoke test staging.
12. Deploy production (manual approval).

Tambahkan branch protection: PR review, CI hijau, tidak ada conflict.

### 11.4 Topologi produksi

```text
Internet
  → CDN/Cloudflare (opsional)
  → Nginx (TLS, static, reverse proxy)
      → React build (static)
      → Express API (Docker/Node service)
          → PostgreSQL managed
          → S3-compatible storage
          → SMTP/email provider
          → Job runner (advisory lock)
```

Rekomendasi:

- API stateless; session di database.
- Static asset di CDN.
- PostgreSQL managed dengan backup otomatis.
- Object storage privat.
- Nginx sebagai reverse proxy dan TLS termination.
- Process manager: Docker restart policy atau systemd.
- Satu region awal; multi-region pasca-MVP.

### 11.5 Environment variables

```env
NODE_ENV=production
PORT=3000
APP_URL=https://app.example.com
API_URL=https://app.example.com/api/v1
DATABASE_URL=postgres://...
SESSION_SECRET=...
QR_TOKEN_SECRET=...
CORS_ORIGINS=https://app.example.com
STORAGE_DRIVER=s3
STORAGE_ENDPOINT=
STORAGE_REGION=
STORAGE_BUCKET=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=
SUPER_ADMIN_EMAIL=
SUPER_ADMIN_PASSWORD=
RATE_LIMIT_ENABLED=true
SENTRY_DSN=
LOG_LEVEL=info
```

Catatan:

- `SUPER_ADMIN_PASSWORD` hanya untuk bootstrap; wajib diganti setelah login pertama.
- Jangan commit `.env`.
- Gunakan secret berbeda per environment.
- Rotasi `QR_TOKEN_SECRET` akan membatalkan semua QR; rencanakan reissue massal jika dilakukan.

### 11.6 Migration dan rollback

- Migration dibuat dengan Drizzle Kit, disimpan di repo.
- Sebelum deploy produksi: backup database.
- Migration harus backward-compatible:
  - Tambah kolom nullable dulu.
  - Backfill.
  - Baru jadikan NOT NULL di rilis berikutnya.
- Jangan drop kolom/tabel dalam rilis yang sama dengan perubahan kode yang masih memakainya.
- Rollback aplikasi: deploy image sebelumnya.
- Rollback database: restore backup/PITR; dokumentasikan di runbook.
- Uji migration di staging dengan salinan data.

### 11.7 Monitoring dan alerting

Minimum:

- Uptime check `/health`.
- Error rate API.
- Latency p95 endpoint kritis.
- DB connections dan slow query.
- Disk usage.
- Job failure.
- Backup success.
- SSL expiry.

Alert ke channel tim (Slack/email/WhatsApp). Tentukan on-call dan eskalasi.

### 11.8 Runbook

Dokumen wajib berisi:

- Cara start/stop/restart service.
- Cara cek health dan log.
- Cara restore backup.
- Cara rotate secret.
- Cara menangani DB down/storage down/email down.
- Cara menangani check-in bermasalah saat event.
- Kontak eskalasi.
- Prosedur insiden dan komunikasi.

---

## 12. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Scope creep (session quota, notifikasi, sertifikat) | Timeline melewati target | Scope guard, change control, backlog terpisah |
| Kebocoran data lintas organisasi | Risiko privasi tinggi | Tenant guard, negative test, review, optional RLS |
| Double check-in bersamaan | Data attendance ganda | Transaksi + partial unique index + concurrency test |
| Kuota terlampaui | Overbooking | Row lock + count dalam transaksi + test paralel |
| QR dibagikan | Check-in oleh pihak lain | Verifikasi identitas spot-check, revoke, audit; QR bukan identitas absolut |
| Import tidak konsisten | Data salah/duplikat | Preview, validasi per baris, commit transaksional, limit |
| Kamera tidak tersedia | Check-in terhambat | Manual search + input token, prosedur cetak |
| Browser/iOS tidak mendukung | Scanner gagal | Test perangkat, fallback manual, HTTPS |
| Timezone/DST salah | Window check-in dan laporan keliru | Simpan UTC, tampilkan event TZ, test tanggal |
| Performa laporan | Dashboard lambat | Index, aggregate query, cache, pagination, load test |
| Email deliverability | Reset password/undangan gagal | Provider terpercaya, SPF/DKIM, monitoring bounce |
| Kehilangan data | Operasional berhenti | Backup, PITR, restore drill |
| Admin abuse | Data disalahgunakan | Least privilege, audit, review akses |
| Lisensi TailAdmin | Masalah hukum | Gunakan referensi, buat komponen sendiri, cek lisensi |
| SEO SPA kurang optimal | Event sulit ditemukan | Meta tags, sitemap; evaluasi SSR/prerender pasca-MVP |
| Kepatuhan UU PDP | Sanksi/kepercayaan | Privacy policy, consent, retensi, DPA, review legal |
| Tim kurang | Delay | Buffer, prioritaskan P0, kurangi P1 |

---

## 13. Definition of Done dan Release Checklist

### 13.1 Definition of Done per fitur

- Requirement dan acceptance criteria terpenuhi.
- Validasi frontend dan backend tersedia.
- Permission dan tenant scope diuji, termasuk negative test.
- Error, loading, dan empty state ditangani.
- Automated test untuk alur kritis tersedia.
- Audit log diterapkan untuk aksi sensitif.
- Dokumentasi API diperbarui.
- UI responsif dan dapat diakses.
- Tidak ada bug blocker/critical.
- Migration tersedia dan diuji.
- Review code dan staging selesai.
- Tidak ada PII/token di log.
- Rate limit dan validasi input relevan diterapkan.

### 13.2 Release checklist

- [ ] Semua AC P0 lulus.
- [ ] E2E suite hijau.
- [ ] Security review tidak menemukan critical/high.
- [ ] Load test registrasi dan check-in lulus target.
- [ ] Backup dan restore sudah diuji.
- [ ] Staging UAT sign-off.
- [ ] Environment produksi dan secret siap.
- [ ] Migration dijalankan dengan backup.
- [ ] Super admin bootstrap dan password diganti.
- [ ] Monitoring/alerting aktif.
- [ ] Terms, privacy policy, dan consent tersedia.
- [ ] Runbook dan user guide tersedia.
- [ ] Rollback plan disepakati.
- [ ] Go/no-go meeting selesai.

---

## 14. Keputusan yang Perlu Dikonfirmasi

| # | Keputusan | Rekomendasi | Dampak jika ditunda |
|---|---|---|---|
| D1 | Approval registrasi peserta | Per-event, default auto-confirm | Form publik dan QR tidak bisa final |
| D2 | Email wajib? | Open wajib; manual/import opsional dengan minimal email/phone | Dedupe dan tiket tidak konsisten |
| D3 | Kuota sesi | Tidak ditegakkan di MVP | Scope bisa meledak menjadi RSVP |
| D4 | Check-in window | Ikuti window sesi; override owner/manager | Operator bisa check-in di luar aturan |
| D5 | Koreksi attendance | Revoke + audit, bukan delete | Data historis tidak dapat dipertanggungjawabkan |
| D6 | Notifikasi email | Auth/undangan P0; konfirmasi registrasi P1 | Reset password tidak berfungsi |
| D7 | Sertifikat | Pasca-MVP | Jangan bangun generator sekarang |
| D8 | Scope peserta | Per organisasi, tanpa auto-merge | Risiko tenant/PII |
| D9 | Slug event | Global unik, lock setelah publish | Route publik tidak stabil |
| D10 | Role | Role sistem tetap | Custom role menambah kompleksitas |
| D11 | Halaman QR publik | Tiket minimal tanpa PII sensitif | Risiko privasi |
| D12 | Retensi data | 24 bulan event, 12 bulan audit | Kepatuhan dan biaya storage |
| D13 | Import policy | Skip duplicate, no update | Data bisa tertimpa |
| D14 | Anti-abuse | Rate limit + honeypot; Turnstile opsional | Spam registrasi |
| D15 | Transfer owner | Endpoint khusus + audit | Owner tidak bisa diganti |
| D16 | SEO public page | SPA + meta tags; SSR pasca-MVP | Event kurang ditemukan mesin pencari |
| D17 | Bahasa | Indonesia; struktur i18n | Konten campur bahasa |
| D18 | Dark mode | P2 | Menambah pekerjaan UI |

Keputusan D1–D5 harus selesai sebelum F2. D6 dan D10 sebelum F4. D11–D14 sebelum F5.

---

## 15. Langkah Berikutnya

1. **Review dan setujui dokumen ini**, khususnya keputusan di Bagian 14.
2. **Tetapkan tim dan kapasitas** (backend, frontend, QA, desain).
3. **Kickoff F0**:
   - Scaffold monorepo.
   - Setup CI, Docker, PostgreSQL, MinIO, Mailpit.
   - Finalisasi ERD dan OpenAPI v0.
   - Design token dan app shell.
4. **Demo F0** di akhir minggu pertama.
5. **Mulai F1** setelah keputusan auth dan moderasi disetujui.

Deliverable F0 yang konkret:

- Repo berjalan dengan `pnpm dev`.
- CI hijau.
- Migration dan seed berhasil.
- ERD final.
- OpenAPI v0 untuk auth, organization, event.
- Design system dasar.
- Halaman placeholder public/dashboard/admin.

---

## Lampiran A — Matriks Permission

| Permission | super_admin | org_owner | org_manager | event_staff | checkin_operator |
|---|---|---|---|---|---|
| `platform.admin` | ✓ | — | — | — | — |
| `organization.view` | — | ✓ | ✓ | ✓ | ✓ |
| `organization.manage` | — | ✓ | — | — | — |
| `member.manage` | — | ✓ | — | — | — |
| `invitation.manage` | — | ✓ | — | — | — |
| `event.create` | — | ✓ | ✓ | — | — |
| `event.update` | — | ✓ | ✓ | — | — |
| `event.publish` | — | ✓ | ✓ | — | — |
| `event.archive` | — | ✓ | ✓ | — | — |
| `session.manage` | — | ✓ | ✓ | — | — |
| `staff.manage` | — | ✓ | ✓ | — | — |
| `custom_field.manage` | — | ✓ | ✓ | — | — |
| `participant.manage` | — | ✓ | ✓ | ✓ | — |
| `registration.manage` | — | ✓ | ✓ | ✓ | — |
| `registration.approve` | — | ✓ | ✓ | — | — |
| `qr.reissue` | — | ✓ | ✓ | — | — |
| `attendance.scan` | — | ✓ | ✓ | ✓ | ✓ |
| `attendance.manual` | — | ✓ | ✓ | ✓ | ✓ |
| `attendance.correct` | — | ✓ | ✓ | — | — |
| `report.view` | — | ✓ | ✓ | ✓ | — |
| `report.export` | — | ✓ | ✓ | — | — |
| `audit.view` | — | ✓ | — | — | — |
| `settings.manage` | — | ✓ | — | — | — |

Catatan:

- `event_staff` dan `checkin_operator` hanya berlaku pada event/sesi yang ditugaskan.
- `org_manager` dapat melihat laporan event yang dikelola; akses lintas event dalam organisasi mengikuti scope.
- Super admin memakai route `/admin/*`; tidak otomatis mendapat akses ke route organisasi.

## Lampiran B — Definisi Metrik

| Metrik | Definisi | Implementasi |
|---|---|---|
| Total registrations | Jumlah registrasi sesuai filter status; default mengecualikan `cancelled` | `count(registrations)` dengan filter terlihat di UI |
| Confirmed participants | Registrasi `confirmed` | `count(*) WHERE status='confirmed'` |
| Eligible for attendance | Registrasi `confirmed` pada event | Semua confirmed eligible untuk setiap sesi di MVP |
| Unique attendees | Jumlah `registration_id` unik dengan minimal satu attendance valid | `count(distinct registration_id) WHERE revoked_at IS NULL` |
| Session attendance | Jumlah attendance valid pada sesi | `count(*) WHERE session_id=$1 AND revoked_at IS NULL` |
| Session attendance rate | Session attendance / confirmed registrations × 100 | Bulatkan 1 desimal; tampilkan denominator |
| Event attendance rate | Unique attendees / confirmed registrations × 100 | Jangan menjumlahkan attendance lintas sesi |
| No-show | Confirmed registrations tanpa attendance valid sesuai filter | `confirmed - unique attendees` |
| Pending | Registrasi `pending` | Ditampilkan terpisah; tidak dicampur confirmed |

Aturan:

- Attendance `revoked` tidak dihitung.
- Jangan menyebut jumlah attendance lintas sesi sebagai peserta unik.
- Grouping tanggal menggunakan timezone event, bukan timezone server.
- Export menyertakan metadata filter dan definisi metrik di sheet terpisah.

## Lampiran C — Template Import Peserta

Kolom inti:

| Kolom | Wajib | Validasi |
|---|---|---|
| `name` | Ya | 2–150 karakter |
| `email` | Tidak* | Format email; lowercase; unik per event jika ada |
| `phone` | Tidak* | Normalisasi; unik per event jika dikonfigurasi |
| `institution` | Tidak | Max 150 karakter |
| `custom:<field_key>` | Sesuai field | Tipe dan opsi field |

\* Minimal salah satu email/phone untuk pengiriman tiket; untuk open registration email wajib.

Aturan import:

- Maksimal 2.000 baris dan 5 MB.
- Format CSV atau XLSX; tolak XLSM dan file macro.
- Baris header wajib; mapping kolom divalidasi.
- Duplikat dalam file dan duplikat di event dilaporkan.
- Preview menampilkan jumlah valid/invalid/duplikat dan contoh error.
- Commit hanya baris valid; tidak ada partial commit.
- Import ulang file yang sama tidak membuat registrasi baru.
- Status registrasi hasil import dapat dipilih organizer (default confirmed).
- QR hanya dibuat untuk baris confirmed.

## Lampiran D — Checklist Keamanan Rilis

- [ ] HTTPS dan HSTS aktif.
- [ ] Cookie `HttpOnly`, `Secure`, `SameSite`.
- [ ] Session rotation dan revoke berfungsi.
- [ ] Argon2id parameter memadai.
- [ ] Rate limit login/register/public/verify.
- [ ] CSRF origin check.
- [ ] CORS allowlist.
- [ ] Helmet/CSP.
- [ ] Validasi semua input.
- [ ] Tidak ada raw SQL yang tidak terparameterisasi.
- [ ] Upload divalidasi dan di-re-encode.
- [ ] QR token acak dan di-hash.
- [ ] Tidak ada token/PII di log.
- [ ] Tenant isolation test lulus.
- [ ] Export memerlukan permission dan diaudit.
- [ ] Backup terenkripsi dan restore diuji.
- [ ] Dependency audit bersih dari critical/high.
- [ ] Error produksi tidak membocorkan stack trace.
- [ ] Admin default password diganti.
- [ ] Privacy policy dan terms tersedia.

---

**Akhir dokumen — Rencana Pengembangan & Implementasi v1.0**
