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

## Struktur

```text
lib/
  main.dart                 # App, theme, auth gate
  api_client.dart           # HTTP client + cookie session
  models.dart               # Model response API
  screens/login_screen.dart
  screens/scanner_screen.dart
```
