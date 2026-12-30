# Event 123 (Flutter Scanner)

Aplikasi mobile untuk operator check-in EventPlatform.

## Fitur

- Login operator memakai cookie session API yang sama dengan web.
- Pengaturan base URL API (emulator, simulator, atau IP LAN).
- Beranda dengan bottom navigation: Beranda, tombol scan bulat di tengah, dan Riwayat.
- Scanner berada di halaman terpisah agar kamera tidak menutupi beranda.
- Scan QR menampilkan pratinjau data peserta lebih dulu; check-in baru dicatat setelah operator menekan tombol konfirmasi.
- Status peserta yang sudah check-in ditampilkan tanpa membuat attendance baru.
- Fallback input token atau URL tiket secara manual.
- Mode offline: check-in disimpan di perangkat lalu disinkronkan otomatis saat koneksi kembali.
- Riwayat check-in pada sesi terpilih.
- Logout meminta konfirmasi dan mengingatkan bila masih ada antrean offline.
- Tombol back di tab Beranda meminta konfirmasi keluar aplikasi; back di tab Riwayat kembali ke Beranda.
- Cek update aplikasi otomatis saat dijalankan dan lewat menu titik tiga → **Cek Update**; mendukung update opsional (bisa ditunda) atau wajib.
- Native splash screen bermerek Event123 di Android dan iOS.
- PassKey lokal perangkat (biometrik/Face ID/PIN) untuk login cepat; kredensial disimpan di secure storage perangkat, tidak di server.
- Halaman **Akun & Keamanan** (menu titik tiga → Akun): detail profil, aktif/nonaktifkan PassKey, dan ubah password.
- Versi aplikasi tampil di halaman login serta tab Beranda/Riwayat.
- Back di Beranda meminta konfirmasi keluar aplikasi; back di Riwayat kembali ke Beranda.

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

## Update aplikasi

Versi dan URL update diatur Super Admin dari **Admin → Update Mobile**:

- Versi terbaru format `x.y.z` (wajib diisi dan ditampilkan di dialog).
- Build number terbaru ( bilangan bulat) — pengecekan update memakai build number: update tersedia jika build server lebih besar dari build terpasang (`PackageInfo.buildNumber`).
- URL file APK / toko aplikasi. Tombol **Update Sekarang** membuka link download umum `/get-app` yang mengarah ke URL tersebut.
- Opsi **Update wajib**: dialog tidak dapat ditutup dengan tombol **Nanti**/back sampai aplikasi diperbarui.
- Catatan rilis opsional ditampilkan di dialog update.

Aplikasi memeriksa endpoint publik `GET /api/v1/public/mobile-app/version` saat startup dan saat menu
titik tiga → **Cek Update** dipilih. Jika versi server lebih baru dari versi terpasang, dialog update
ditampilkan (opsional atau wajib sesuai pengaturan admin). Link download yang diterima aplikasi
berupa `/get-app` (mis. `https://event.tes123.id/get-app`) yang akan redirect ke URL file APK /
toko aplikasi.

## PassKey (biometric lokal)

PassKey di aplikasi mobile **tidak disimpan di server**. Saat mengaktifkan PassKey dari
menu titik tiga → **Akun** → **Setting PassKey**, aplikasi:

1. Memverifikasi password akun ke API (`/auth/verify-password`).
2. Menyimpan kredensial terenkripsi di secure storage perangkat (Keychain iOS / Keystore Android).
3. Meminta verifikasi biometrik/PIN perangkat (`local_auth`) saat mengaktifkan dan saat login
   dengan PassKey.

Tidak perlu konfigurasi `assetlinks.json` atau `apple-app-site-association` untuk mobile.
Jika password diubah dari perangkat lain, PassKey lokal akan gagal dan pengguna perlu login
dengan password lalu mengaktifkan ulang PassKey.

## Native splash & ikon

Konfigurasi splash berada di bagian `flutter_native_splash` pada
`pubspec.yaml` (mode terang, gelap, dan Android 12). Setelah mengubah artwork
atau warna, regenerasi file native:

```bash
dart run flutter_native_splash:create
```

Ikon launcher Android (adaptive + legacy) dan iOS diatur lewat
`flutter_launcher_icons`:

```bash
dart run flutter_launcher_icons
```

Aset sumber ada di `assets/branding/`:
- `logo.png` / `logo_dark.png` — logo horizontal untuk UI aplikasi
- `splash_logo.png` / `splash_logo_dark.png` — logo splash bertumpuk (terang/gelap)
- `splash_mark.png` — ikon Android 12 splash
- `launcher_icon.png`, `launcher_background.png`, `launcher_foreground.png` — ikon launcher (full-bleed iOS & adaptive Android)
- File `.svg` disimpan sebagai sumber vektor untuk regenerasi aset.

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
  operator_controller.dart  # State bersama beranda, scanner, dan riwayat
  screens/login_screen.dart
  screens/home_shell.dart   # Bottom navigation + tab beranda/riwayat
  screens/scanner_page.dart # Halaman kamera + pratinjau sebelum check-in
assets/
  branding/                 # Logo, splash, dan ikon launcher Event123
scripts/
  bump_version.sh           # Naikkan versi pubspec.yaml
  build_apk.sh              # Build APK release + salin ke dist/
```
