# UAT dan Go/No-Go

Tanggal: 4 Desember 2026  
Environment: local (PostgreSQL 14/16-compatible) + browser + iOS Simulator/Android build  
Status: **siap UAT staging**; sign-off bisnis tetap diperlukan sebelum production.

## Acceptance criteria

| AC    | Skenario                                          | Bukti                               | Status |
| ----- | ------------------------------------------------- | ----------------------------------- | ------ |
| AC-01 | Registrasi user menghasilkan status pending       | Integration test auth               | Lulus  |
| AC-02 | Admin approve/reject/suspend                      | Integration test + browser moderasi | Lulus  |
| AC-03 | Akun pending/rejected tidak dapat mengelola event | Middleware + integration            | Lulus  |
| AC-04 | User approved membuat organisasi                  | Integration + browser               | Lulus  |
| AC-05 | RBAC sesuai role                                  | Permission test + negative test     | Lulus  |
| AC-06 | Event dikelola user berwenang                     | Integration + browser               | Lulus  |
| AC-07 | Public/unlisted/private                           | Public tests + browser              | Lulus  |
| AC-08 | Event multi-sesi                                  | Event tests                         | Lulus  |
| AC-09 | Peserta manual                                    | Registration tests + browser        | Lulus  |
| AC-10 | Import preview/error                              | Import tests                        | Lulus  |
| AC-11 | Open registration                                 | Public registration tests + browser | Lulus  |
| AC-12 | Kuota tidak terlampaui                            | Concurrency test 6 request          | Lulus  |
| AC-13 | QR unik per registrasi                            | QR integration tests                | Lulus  |
| AC-14 | QR aman dan dapat dicabut                         | Revoke/reissue tests                | Lulus  |
| AC-15 | QR diverifikasi backend                           | Attendance tests                    | Lulus  |
| AC-16 | Attendance per sesi                               | Attendance tests                    | Lulus  |
| AC-17 | Duplikat check-in ditolak                         | Concurrent check-in test            | Lulus  |
| AC-18 | Manual verification                               | Attendance manual test + browser    | Lulus  |
| AC-19 | Operator scope                                    | Negative scope test                 | Lulus  |
| AC-20 | User dashboard akurat                             | Report fixture tests                | Lulus  |
| AC-21 | Admin dashboard                                   | Admin fixture tests                 | Lulus  |
| AC-22 | Report export CSV/XLSX                            | Export tests + browser download     | Lulus  |
| AC-23 | Audit aktivitas kritis                            | Audit tests + browser               | Lulus  |
| AC-24 | Tenant isolation                                  | Negative cross-tenant test          | Lulus  |

## Skenario UAT manual

1. Daftar penyelenggara baru → cek status pending.
2. Login Super Admin → approve akun → login penyelenggara.
3. Buat organisasi, event, dua sesi, publish.
4. Registrasi publik auto-confirm → terima tiket QR.
5. Registrasi publik manual approval → approve dari web.
6. Check-in QR session 1 → ulangi (harus ditolak) → check-in session 2.
7. Revoke attendance → check-in ulang.
8. Filter laporan tanggal/sesi/status → reload → filter tetap.
9. Export peserta dan kehadiran CSV/XLSX → buka file.
10. Cek audit log memuat aksi event, registrasi, attendance, dan moderasi.
11. Suspend organisasi → pastikan perubahan diblokir → reactivate.
12. Reset password → login dengan password baru → sesi lama tidak valid.

## Go/No-Go checklist

- [ ] Semua AC di atas ditandatangani Product/QA.
- [ ] Staging memakai HTTPS dan integrasi Notif System nyata.
- [ ] Backup + restore drill berhasil.
- [ ] Load test staging memenuhi target.
- [ ] Tidak ada bug critical/high terbuka.
- [ ] Monitoring dan alert aktif.
- [ ] Runbook dan user guide dibagikan.
- [ ] Jadwal training admin/operator selesai.

## Catatan

Pengujian beban `scripts/load-test.js` mencakup katalog publik dan readiness. Skenario registrasi/check-in perlu data fixture dan penyesuaian rate limit staging sebelum dijalankan.
