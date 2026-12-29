# Instalasi Production — Nginx (HTTP) + PM2

Panduan ini memasang platform langsung di server Linux tanpa Docker:

- **Nginx** menerima traffic HTTP pada port `80` untuk `event.tes123.id`.
- **PM2** menjalankan dua proses Node:
  - `event-platform-api` pada `127.0.0.1:3000`
  - `event-platform-web` pada `127.0.0.1:3001`
- **PostgreSQL** berjalan lokal di server yang sama.

Konfigurasi contoh:

- Domain: `http://event.tes123.id`
- User Linux: `eventplatform`
- Direktori aplikasi: `/var/www/event.tes123.id`

> **Peringatan HTTP-only:** konfigurasi ini belum memakai TLS. Jangan dipakai untuk
> produksi publik yang menangani password atau data pribadi sebelum HTTPS aktif.
> Karena `NODE_ENV=production`, cookie sesi memakai atribut `Secure` secara default.
> Untuk pengujian HTTP-only ini, set `COOKIE_SECURE=false` agar login tetap bekerja.
> Setelah TLS aktif, hapus nilai tersebut atau set `COOKIE_SECURE=true`.

File konfigurasi yang dipakai:

- Nginx: [`infra/nginx/event.tes123.id.http.conf`](../infra/nginx/event.tes123.id.http.conf)
- PM2: [`infra/pm2/ecosystem.config.cjs`](../infra/pm2/ecosystem.config.cjs)

## 1. Arsitektur

```text
Browser
  │  http://event.tes123.id
  ▼
Nginx :80
  ├── /api/      → 127.0.0.1:3000  (API)
  ├── /uploads/  → 127.0.0.1:3000  (file upload)
  ├── /health    → 127.0.0.1:3000  (health check)
  └── /          → 127.0.0.1:3001  (web SSR)
```

Port `3000` dan `3001` tidak boleh dibuka ke internet. Hanya Nginx port `80`
(yang nanti menjadi `443`) yang perlu diizinkan dari luar.

## 2. Prasyarat server

Contoh untuk Ubuntu 22.04/24.04:

```bash
sudo apt update
sudo apt install -y git curl nginx postgresql postgresql-contrib build-essential openssl

# Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# pnpm dan PM2
sudo corepack enable
sudo corepack prepare pnpm@12.9.1 --activate
sudo npm install -g pm2
```

Pastikan versi:

```bash
node -v    # minimal v20.19
pnpm -v    # 12.x
pm2 -v
nginx -v
psql --version
```

## 3. User dan direktori aplikasi

```bash
sudo adduser --disabled-password --gecos "" eventplatform
sudo mkdir -p /var/www/event.tes123.id
sudo chown -R eventplatform:eventplatform /var/www/event.tes123.id
sudo -u eventplatform -H bash
```

Di dalam shell user `eventplatform`:

```bash
cd /var/www/event.tes123.id
git clone git@github.com:tes123id/event-platform.git .
```

Jika memakai HTTPS clone, ganti URL di atas dengan URL repository Anda.

## 4. Database PostgreSQL

Masuk sebagai user `postgres`:

```bash
sudo -u postgres psql
```

Jalankan:

```sql
CREATE USER event_platform WITH PASSWORD 'GantiDenganPasswordKuat';
CREATE DATABASE event_platform OWNER event_platform;
\q
```

Opsional, pastikan extension tersedia:

```bash
sudo -u postgres psql -d event_platform \
  -c "CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS pg_trgm;"
```

Contoh `DATABASE_URL`:

```env
DATABASE_URL=postgresql://event_platform:GantiDenganPasswordKuat@127.0.0.1:5432/event_platform
```

Jika password mengandung karakter khusus, URL-encode terlebih dahulu.

## 5. File environment production

Dari root repo:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
```

Sesuaikan nilai berikut untuk domain `event.tes123.id`:

```env
NODE_ENV=production
PORT=3000
WEB_LISTEN_PORT=3001

DATABASE_URL=postgresql://event_platform:GantiDenganPasswordKuat@127.0.0.1:5432/event_platform

APP_URL=http://event.tes123.id
API_URL=http://event.tes123.id/api/v1
CORS_ORIGINS=http://event.tes123.id
APP_ORIGIN=http://event.tes123.id
API_INTERNAL_URL=http://127.0.0.1:3000

LOG_LEVEL=info
COOKIE_SECRET=hasil-openssl-rand-base64-48
QR_TOKEN_SECRET=hasil-openssl-rand-base64-48

# HTTP-only: cookie Secure dimatikan agar login bekerja pada port 80.
# Hapus/ubah menjadi true setelah HTTPS aktif.
COOKIE_SECURE=false

SUPER_ADMIN_EMAIL=admin@tes123.id
SUPER_ADMIN_PASSWORD=GantiDenganPasswordSuperAdminKuat
SUPER_ADMIN_NAME=Super Admin

STORAGE_DRIVER=local
UPLOAD_DIR=uploads

NOTIF_API_URL=https://notif.tes123.id
NOTIF_API_KEY=ns_xxxxxxxx
WHATSAPP_DEFAULT_COUNTRY_CODE=62
```

Buat secret acak:

```bash
openssl rand -base64 48
openssl rand -base64 48
```

Gunakan hasil pertama untuk `COOKIE_SECRET`, hasil kedua untuk `QR_TOKEN_SECRET`.

Catatan:

- File ini khusus **native/PM2**. Untuk Docker Compose production gunakan
  `.env.docker.production.example`; Docker membentuk `DATABASE_URL` dari
  `POSTGRES_*`.
- File ini berbeda dari `apps/api/.env.example` (development API) dan
  `.env.docker.example` (Docker Compose lokal). Jangan mencampurnya.
- PM2 hanya menetapkan `NODE_ENV`. Variabel lain dibaca dari `.env.production`
  melalui flag Node `--env-file`.
- Jangan membuat `apps/api/.env` di production agar tidak ada dua sumber konfigurasi.
- Native tidak memakai `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, atau
  `WEB_PORT`; semuanya digantikan `DATABASE_URL` dan `WEB_LISTEN_PORT`.
- Jika memakai Cloudflare Turnstile, variabel frontend dibaca saat **build**:
  ```bash
  cp apps/web/.env.example apps/web/.env.local
  # isi VITE_TURNSTILE_SITE_KEY di apps/web/.env.local
  pnpm build
  ```
  `TURNSTILE_SECRET_KEY` diletakkan di `.env.production`.

## 6. Install dependency dan build

Dari root repo sebagai user `eventplatform`:

```bash
cd /var/www/event.tes123.id
pnpm install --frozen-lockfile
pnpm build
```

Build menghasilkan:

- `apps/api/dist/server.js`
- `apps/api/dist/db/migrate.js`
- `apps/api/dist/db/seed.js`
- `apps/web/dist/`
- `apps/web/server.mjs` (sudah ada di repo, dijalankan langsung)

## 7. Migration dan seed

Jalankan dari root repo:

```bash
cd /var/www/event.tes123.id
pnpm db:migrate:prod
pnpm db:seed:prod
```

Script `:prod` memakai artefak hasil build (`dist/db/*.js`) dan membaca
`.env.production` melalui `--env-file`. Ini berbeda dari `pnpm db:migrate` /
`pnpm db:seed` yang khusus development dan memakai `apps/api/.env`.

Jika ingin menjalankan langsung tanpa script:

```bash
cd /var/www/event.tes123.id/apps/api
node --env-file=../../.env.production dist/db/migrate.js
node --env-file=../../.env.production dist/db/seed.js
cd /var/www/event.tes123.id
```

`seed` bersifat idempotent dan wajib dijalankan minimal sekali agar permission,
role sistem, kategori event, dan Super Admin tersedia. Jalankan ulang setelah
update yang menambah permission baru.

### Passkey untuk web

Login passkey web membutuhkan variabel berikut di `.env.production` (nilai default bila
kosong mengikuti host `APP_URL`):

```env
WEBAUTHN_RP_ID=event.tes123.id
WEBAUTHN_RP_NAME=Event 123
WEBAUTHN_ORIGINS=https://event.tes123.id
```

WebAuthn web tidak memerlukan `assetlinks.json` atau `apple-app-site-association`.
Jalankan migrasi (termasuk `0016_passkeys.sql`) dengan `pnpm db:migrate:prod` atau
`npm run db:migrate`.

PassKey di aplikasi mobile bersifat lokal perangkat (biometrik/PIN via `local_auth`,
disimpan di Keychain/Keystore) dan tidak memerlukan konfigurasi asosiasi domain di server.

## 8. Jalankan dengan PM2

Dari root repo:

```bash
cd /var/www/event.tes123.id
pm2 start infra/pm2/ecosystem.config.cjs
pm2 status
```

Cek proses langsung:

```bash
curl -fsS http://127.0.0.1:3000/health
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/
```

Simpan proses dan aktifkan autostart saat server reboot:

```bash
pm2 save
pm2 startup
```

Perintah `pm2 startup` akan menampilkan satu perintah `sudo` yang harus dijalankan.
Jalankan perintah tersebut, lalu cek:

```bash
sudo systemctl status pm2-eventplatform
```

Log:

```bash
pm2 logs event-platform-api
pm2 logs event-platform-web
```

## 9. Konfigurasi Nginx

Salin konfigurasi contoh:

```bash
sudo cp /var/www/event.tes123.id/infra/nginx/event.tes123.id.http.conf \
  /etc/nginx/sites-available/event.tes123.id

sudo ln -sf /etc/nginx/sites-available/event.tes123.id \
  /etc/nginx/sites-enabled/event.tes123.id

# Hindari konflik dengan server default
sudo rm -f /etc/nginx/sites-enabled/default

sudo nginx -t
sudo systemctl reload nginx
```

Konfigurasi contoh sudah menyajikan `/assets/` dan `/branding/` langsung dari
`apps/web/dist` agar aset statis tidak melewati proses Node, sementara `/` tetap
di-proxy ke `event-platform-web` untuk SSR/metadata SEO. Direktif `root` pada
kedua location tersebut mengikuti path deployment production
(`/data/apps/event-platform`); jika repo berada di path lain seperti
`/var/www/event.tes123.id`, sesuaikan nilai `root`-nya. Pastikan user Nginx
dapat membaca direktori tersebut.

Pastikan domain `event.tes123.id` sudah diarahkan ke IP publik server melalui DNS.

## 10. Firewall

Contoh dengan UFW:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw enable
sudo ufw status
```

Jangan buka port `3000` atau `3001` ke publik.

## 11. Smoke test

Dari root repo:

```bash
cd /var/www/event.tes123.id
BASE_URL=http://event.tes123.id \
WEB_URL=http://event.tes123.id \
./scripts/smoke-test.sh
```

Lalu buka:

- `http://event.tes123.id` — halaman publik
- `http://event.tes123.id/login` — login
- `http://event.tes123.id/api/v1/public/branding` — branding API

Login sebagai Super Admin, lalu buka **Admin → Pengaturan → Channel notifikasi**
dan pilih session email/WhatsApp yang berstatus `CONNECTED`.

## 12. Update aplikasi

1. Backup database:
   ```bash
   DATABASE_URL=postgresql://event_platform:...@127.0.0.1:5432/event_platform \
     ./scripts/backup-db.sh
   ```
2. Ambil versi terbaru:
   ```bash
   cd /var/www/event.tes123.id
   git pull --ff-only
   ```
3. Install dan build:
   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   ```
4. Jalankan migration dan seed:
   ```bash
   pnpm db:migrate:prod
   pnpm db:seed:prod
   ```
5. Reload PM2 dan Nginx:
   ```bash
   pm2 reload infra/pm2/ecosystem.config.cjs --update-env
   sudo nginx -t && sudo systemctl reload nginx
   ```
6. Jalankan smoke test.

Rollback:

```bash
git checkout <commit-sebelumnya>
pnpm install --frozen-lockfile
pnpm build
pm2 reload infra/pm2/ecosystem.config.cjs --update-env
BASE_URL=http://event.tes123.id WEB_URL=http://event.tes123.id ./scripts/smoke-test.sh
```

Restore database hanya jika migration terbaru tidak kompatibel dengan versi lama.

## 13. Checklist setelah instalasi

- [ ] `pm2 status` menunjukkan API dan web `online`.
- [ ] `http://event.tes123.id/health/ready` mengembalikan `200`.
- [ ] Login Super Admin berhasil.
- [ ] Migration dan seed selesai tanpa error.
- [ ] Domain mengarah ke server yang benar.
- [ ] Port `3000`/`3001` tidak terbuka dari internet.
- [ ] Backup database terjadwal.
- [ ] Notif System dan session email/WhatsApp sudah diuji.
- [ ] HTTPS dipasang sebelum dipakai publik.

## 14. Catatan keamanan

- HTTP-only hanya untuk tahap awal, UAT internal, atau server di belakang TLS
  termination lain. Untuk publik, gunakan HTTPS.
- Setelah HTTPS aktif:
  1. Tambahkan server block `listen 443 ssl`.
  2. Redirect port `80` ke `443`.
  3. Set `APP_URL`, `API_URL`, `CORS_ORIGINS`, dan `APP_ORIGIN` ke `https://event.tes123.id`.
  4. Hapus `COOKIE_SECURE=false` atau set `COOKIE_SECURE=true`.
  5. `pm2 reload infra/pm2/ecosystem.config.cjs --update-env`
  6. `sudo nginx -t && sudo systemctl reload nginx`
- Jangan menaruh `.env.production` di repository atau folder yang dapat diakses web.
- Batasi permission file environment:
  ```bash
  chmod 600 /var/www/event.tes123.id/.env.production
  ```

## 15. Troubleshooting

### `Failed to fetch dynamically imported module: .../assets/HomePage-xxxx.js`

Gejala ini muncul saat browser memuat `index.html` lama yang masih menunjuk ke
chunk JavaScript dari build sebelumnya, sedangkan build terbaru sudah mengganti
nama file ber-hash di `apps/web/dist/assets`.

Biasanya terjadi jika `pnpm build` sudah dijalankan tetapi proses web PM2 belum
di-reload, atau browser masih memakai `index.html` lama dari cache. Perbaiki:

```bash
cd /var/www/event.tes123.id
pm2 reload event-platform-web --update-env
curl -fsS -D - -o /dev/null http://127.0.0.1:3001/ | grep -i cache-control
```

Server web sekarang membaca ulang `apps/web/dist/index.html` saat file berubah,
mengirim HTML dengan `Cache-Control: no-store`, mengembalikan `404` untuk aset
yang hilang, dan aplikasi akan reload otomatis sekali saat chunk gagal dimuat.
Tetap jalankan `pm2 reload infra/pm2/ecosystem.config.cjs --update-env` setelah
`pnpm build` agar proses API dan web memakai build terbaru.

### `SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string`

Penyebab paling umum: menjalankan `pnpm db:migrate` di production tanpa file
env yang berisi `DATABASE_URL` lengkap dengan password. Script membaca
`apps/api/.env`; bila file itu tidak ada, script otomatis mencoba
`.env.production` di root repo, lalu `.env` di root repo. Jika semuanya tidak
ada, API memakai `DATABASE_URL` default tanpa password.

Perbaiki:

1. Pastikan `.env.production` di root berisi password:
   ```env
   DATABASE_URL=postgresql://event_platform:PASSWORD@127.0.0.1:5432/event_platform
   ```
2. Build lalu jalankan script production:
   ```bash
   pnpm build
   pnpm db:migrate:prod
   pnpm db:seed:prod
   ```

Jika belum ingin build, jalankan source dengan env production:

```bash
DOTENV_CONFIG_PATH=../../.env.production \
  pnpm --filter @event-platform/api db:migrate
```

Uji koneksi database secara langsung:

```bash
psql "postgresql://event_platform:PASSWORD@127.0.0.1:5432/event_platform" \
  -c "select current_database(), current_user;"
```

Jika password mengandung karakter khusus seperti `@`, `:`, `/`, atau `#`,
URL-encode password tersebut di `DATABASE_URL`.
