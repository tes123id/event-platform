# EventPlatform Scanner (Flutter)

Aplikasi mobile untuk operator check-in EventPlatform.

## Fitur

- Login operator memakai cookie session API yang sama dengan web.
- Pengaturan base URL API (emulator, simulator, atau IP LAN).
- Pilih event dan sesi sesuai penugasan.
- Scan QR tiket dengan kamera (`mobile_scanner`).
- Fallback input token atau URL tiket secara manual.
- Hasil check-in sukses, duplikat, QR tidak valid, dan error window.
- Daftar check-in terbaru pada sesi terpilih.

## Menjalankan

```bash
flutter pub get
flutter run
```

Default API: `http://localhost:3000/api/v1`.

- Android emulator: ubah ke `http://10.0.2.2:3000/api/v1`.
- iOS simulator: `http://localhost:3000/api/v1`.
- Perangkat fisik: `http://<IP-LAN-komputer>:3000/api/v1`.

Gunakan akun yang sudah disetujui dan ditugaskan sebagai `checkin_operator` atau `event_staff`.

HTTP lokal hanya diizinkan pada build debug/profile Android melalui `usesCleartextTraffic`. Build produksi harus memakai HTTPS.

## Verifikasi

```bash
flutter analyze
flutter test
```

## Bump versi

Versi aplikasi disimpan pada baris `version:` di `pubspec.yaml` dengan format
`x.y.z+build` (`1.0.0+1`). Build number Android (`versionCode`) diambil dari
angka setelah `+`.

```bash
cd apps/mobile

./scripts/bump_version.sh                 # patch: 1.0.0+1 -> 1.0.1+2
./scripts/bump_version.sh minor           # 1.0.1+2 -> 1.1.0+3
./scripts/bump_version.sh major           # 1.1.0+3 -> 2.0.0+4
./scripts/bump_version.sh 1.2.0           # versi eksplisit, build +1
./scripts/bump_version.sh 1.2.0+10        # versi dan build eksplisit
./scripts/bump_version.sh --build 42      # ganti build number saja
./scripts/bump_version.sh --build-only    # build number +1
./scripts/bump_version.sh patch --dry-run # preview tanpa mengubah file
```

## Build APK release

### 1. Siapkan signing release (sekali saja)

```bash
cd apps/mobile/android
cp key.properties.example key.properties

keytool -genkeypair -v \
  -keystore upload-keystore.jks \
  -storetype JKS \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -alias upload
```

Isi `key.properties` dengan password dan alias yang dipakai saat membuat
keystore. Nilai `storeFile` boleh path absolut atau relatif terhadap
`apps/mobile/android/app/`. File `key.properties`, `*.jks`, dan `*.keystore`
sudah di-ignore oleh Git.

Jika `key.properties` belum ada, build tetap berjalan memakai debug key dan
script akan menampilkan peringatan. Mode itu hanya untuk distribusi internal.

### 2. Build

```bash
cd apps/mobile

# Build dengan API default https://event.tes123.id/api/v1
./scripts/build_apk.sh

# Tentukan API server sendiri
./scripts/build_apk.sh --api-base-url https://event.tes123.id/api/v1
API_BASE_URL=http://10.0.2.2:3000/api/v1 ./scripts/build_apk.sh

# Bump versi sekaligus build
./scripts/build_apk.sh --bump patch --api-base-url https://event.tes123.id/api/v1

# Opsi lain
./scripts/build_apk.sh --split-per-abi
./scripts/build_apk.sh --obfuscate
./scripts/build_apk.sh --analyze --require-signing
```

Hasil build disalin ke `apps/mobile/dist/` dengan nama
`event-platform-scanner-<versi>.apk` (atau per-ABI jika memakai
`--split-per-abi`), beserta ukuran dan checksum SHA-256.

Dari root repository, perintah yang sama tersedia sebagai:

```bash
pnpm mobile:bump minor
pnpm mobile:build --bump patch
```

Build release Android memblokir HTTP cleartext. Gunakan HTTPS untuk API
produksi, atau tambahkan konfigurasi Android khusus bila build internal memang
harus memakai HTTP.

## Struktur

```text
lib/
  main.dart                 # App, theme, auth gate
  api_client.dart           # HTTP client + cookie session
  models.dart               # Model response API
  offline_store.dart        # Cache konteks & antrean check-in offline
  screens/login_screen.dart
  screens/scanner_screen.dart
scripts/
  bump_version.sh           # Naikkan versi pubspec.yaml
  build_apk.sh              # Build APK release + salin ke dist/
```
