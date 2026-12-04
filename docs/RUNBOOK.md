# Runbook Operasional

Dokumen ini untuk operator/deployer platform. Semua perintah dijalankan dari root repo.

## 1. Prasyarat production

- Docker Engine + Docker Compose.
- Domain dan TLS termination (reverse proxy/load balancer di depan Nginx container).
- PostgreSQL 16 (disarankan managed database) dan backup storage.
- SMTP transaksional untuk reset password.
- Secret acak minimal 32 byte untuk `COOKIE_SECRET` dan `QR_TOKEN_SECRET`.

## 2. Konfigurasi

```bash
cp .env.production.example .env.production
```

Wajib diubah:

- `POSTGRES_PASSWORD`
- `COOKIE_SECRET`
- `QR_TOKEN_SECRET`
- `SUPER_ADMIN_PASSWORD`
- `APP_URL`, `API_URL`, `CORS_ORIGINS`
- konfigurasi SMTP

Jangan commit `.env.production`.

## 3. Deploy pertama

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
```

API container menjalankan migration sebelum server start. Seed awal:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml exec api node dist/db/seed.js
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
3. `docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build`
4. Cek `docker compose --env-file .env.production -f docker-compose.prod.yml logs -f api`.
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

### Email transaksional tidak terkirim

1. Cek konfigurasi SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, kredensial).
2. Cek log `smtp_not_configured_email_not_sent`, `email_send_failed`, atau `email_sent`.
3. Tanpa SMTP, tautan reset/undangan dan tiket tidak dikirim lewat email; tautan undangan tetap tampil di aplikasi dan tiket tetap tampil di halaman registrasi.
4. Minta pengguna mencoba lagi setelah SMTP diperbaiki. Untuk undangan, cabut lalu buat ulang undangan jika tautan sudah tidak tersedia.
5. Untuk reset password, tautan juga dicatat di log (hanya development).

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
