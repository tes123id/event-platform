# Security Checklist dan Hasil Review

Tanggal review: 4 Desember 2026  
Cakupan: aplikasi web, API, autentikasi, tenant isolation, QR, upload/import, export.

## Status kontrol

| Area             | Kontrol                                                       | Status  |
| ---------------- | ------------------------------------------------------------- | ------- |
| Autentikasi      | Argon2id, cookie HttpOnly/SameSite, session revocable         | OK      |
| Otorisasi        | Permission dicek di middleware + service, tenant guard        | OK      |
| Tenant isolation | Test negatif lintas organisasi/event                          | OK      |
| Password reset   | Token acak, hash di DB, expiry 60 menit, sesi dicabut         | OK      |
| Rate limit       | Login, register, forgot/reset, registrasi publik, lookup      | OK      |
| Header keamanan  | Helmet di API, header keamanan di Nginx                       | OK      |
| CSRF             | Same-origin guard pada mutasi API                             | OK      |
| QR               | Token acak, hash HMAC, ciphertext, revoke/reissue             | OK      |
| SQL injection    | Query parameterized Drizzle                                   | OK      |
| XSS              | React escaping; tidak ada `dangerouslySetInnerHTML`           | OK      |
| File import      | Batas ukuran/tipe, validasi baris                             | OK      |
| Export           | Permission `report.export`, formula CSV perlu review lanjutan | Partial |
| Logging          | Pino redaction token/password/cookie                          | OK      |
| Error            | Pesan internal tidak bocor ke client                          | OK      |
| Dependency       | Lockfile + CI install frozen                                  | OK      |
| Backup           | Script + prosedur restore                                     | OK      |

## Residual risks

1. Belum ada external penetration test.
2. CSV export belum memiliki proteksi formula injection eksplisit; tambahkan jika user-generated value bisa diawali `=`, `+`, `-`, atau `@`.
3. Pengiriman email/WhatsApp bergantung pada Notif System; tanpa integrasi aktif, notifikasi tidak terkirim dan tautan undangan/tiket hanya tersedia di aplikasi.
4. Rate limit berbasis memori proses; untuk multi-instance gunakan Redis store.
5. Belum ada WAF/anti-bot di depan endpoint publik.
6. Notifikasi email dan WhatsApp memakai Notif System (API key hanya di backend); session pengirim dipilih Super Admin.

## Checklist sebelum go-live

- [ ] Ganti semua secret default.
- [ ] HTTPS aktif dan `Secure` cookie terverifikasi.
- [ ] Session email dan WhatsApp Notif System diuji.
- [ ] `COOKIE_SECURE=false` hanya dipakai pada deployment HTTP-only pra-TLS; HTTPS production memakai cookie Secure.
- [ ] Backup + restore drill berhasil.
- [ ] UAT AC-01–AC-24 ditandatangani.
- [ ] Load test registrasi/check-in pada staging.
- [ ] Monitoring dan alert aktif.
- [ ] Akses database dibatasi.
- [ ] Audit log retensi disepakati.
