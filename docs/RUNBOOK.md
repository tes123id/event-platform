# Runbook Operasional

Dokumen ini untuk operator/deployer platform. Semua perintah dijalankan dari root repo.

## 1. Prasyarat production

- Docker Engine + Docker Compose, **atau** Nginx + PM2 untuk instalasi native.
- Domain dan TLS termination (reverse proxy/load balancer di depan Nginx).
- PostgreSQL 16 (disarankan managed database) dan backup storage.
- Notif System (email dan WhatsApp) untuk reset password, undangan, tiket, dan pengumuman.
- Secret acak minimal 32 byte untuk `COOKIE_SECRET` dan `QR_TOKEN_SECRET`.

Untuk instalasi native Nginx + PM2 dengan contoh domain `event.tes123.id`, lihat
[Instalasi production](PRODUCTION-INSTALL.md). Runbook ini fokus pada jalur Docker
Compose.

## 2. Konfigurasi

```bash
cp .env.docker.production.example .env.docker.production
```

Wajib diubah:

- `POSTGRES_PASSWORD`
- `COOKIE_SECRET`
- `QR_TOKEN_SECRET`
- `SUPER_ADMIN_PASSWORD`
- `APP_URL`, `API_URL`, `CORS_ORIGINS`
- konfigurasi Notif System (`NOTIF_API_URL`, `NOTIF_API_KEY`) dan session email/WhatsApp di Admin → System settings

Jangan commit `.env.docker.production`. Runbook ini memakai Docker Compose;
instalasi native memakai `.env.production` (lihat
[Instalasi production](PRODUCTION-INSTALL.md)). Jangan memakai `apps/api/.env`
(file development API) atau `.env` root (Docker Compose lokal).

## 3. Deploy pertama

```bash
docker compose --env-file .env.docker.production -f docker-compose.prod.yml up -d --build
```

API container menjalankan migration sebelum server start. Seed awal:

```bash
docker compose --env-file .env.docker.production -f docker-compose.prod.yml exec api node dist/db/seed.js
```

Atau jalankan seed dari host:

```bash
pnpm db:seed
```

Cek kesehatan:

```bash
BASE_URL=http://localhost:8080 ./scripts/smoke-test.sh
```

## 4. Update aplikasi

1. Backup database.
2. Pull image/commit terbaru.
3. `docker compose --env-file .env.docker.production -f docker-compose.prod.yml up -d --build`
4. Cek `docker compose --env-file .env.docker.production -f docker-compose.prod.yml logs -f api`.
5. Jalankan smoke test.
6. Uji login, dashboard, registrasi publik, dan check-in.

Rollback: deploy tag/commit sebelumnya, lalu restore backup hanya jika migrasi tidak kompatibel.

## 5. Backup dan restore

Backup:

```bash
DATABASE_URL=postgresql://... ./scripts/backup-db.sh
```

Restore (destruktif):

```bash
DATABASE_URL=postgresql://... ./scripts/restore-db.sh backups/event-platform-YYYYMMDDTHHMMSSZ.dump
```

Simpan backup di storage terpisah dari database. Uji restore minimal satu kali sebelum go-live.

## 6. Monitoring

- Liveness: `GET /health`
- Readiness: `GET /health/ready`
- Log API: JSON Pino; kirim ke log aggregator.
- Alert yang disarankan:
  - readiness gagal > 2 menit,
  - error rate 5xx > 1% selama 5 menit,
  - disk database > 80%,
  - job status event tidak berjalan > 15 menit,
  - backup harian tidak ada.

## 7. Insiden umum

### API tidak siap

1. Cek `GET /health/ready`.
2. Cek koneksi PostgreSQL dan disk.
3. Cek log container API.
4. Jika migrasi gagal, hentikan deploy dan restore backup.

### Email/WhatsApp transaksional tidak terkirim

1. Cek `NOTIF_API_URL` dan `NOTIF_API_KEY` di environment API.
2. Buka **Admin → System settings → Channel notifikasi** dan pastikan session email/WhatsApp yang dipilih berstatus `CONNECTED`.
3. Cek log `notif_not_configured_email_not_sent`, `email_send_failed`, `notif_list_sessions_failed`, atau `whatsapp_send_failed`.
4. Tanpa integrasi Notif System, tautan reset/undangan dan tiket tidak dikirim; tautan undangan tetap tampil di aplikasi dan tiket tetap tampil di halaman registrasi.
5. Untuk undangan, cabut lalu buat ulang undangan jika tautan sudah tidak tersedia.

### Scanner/check-in gagal

1. Pastikan event berstatus published/ongoing.
2. Pastikan sesi dalam window check-in.
3. Pastikan operator ditugaskan pada sesi.
4. Cek QR belum dicabut dan registrasi confirmed.
5. Gunakan verifikasi manual dari web sebagai fallback.

## 8. Keamanan operasional

- Rotasi secret secara berkala; rotasi `QR_TOKEN_SECRET` membuat QR lama tidak valid.
- Batasi akses database dan backup.
- Jangan mengirim token QR atau password ke log.
- Gunakan HTTPS di production; cookie `Secure` aktif otomatis.
- Audit log tidak boleh dihapus manual; retensi diatur lewat kebijakan organisasi.
