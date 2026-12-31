# Panduan Pengguna

## 1. Peran

| Peran             | Akses utama                                                                          |
| ----------------- | ------------------------------------------------------------------------------------ |
| Super Admin       | Moderasi pengguna, monitoring organisasi/event, audit log, system settings           |
| Org Owner         | Semua fitur organisasi, event, laporan, koreksi attendance                           |
| Org Manager       | Event, peserta, staff, laporan, koreksi attendance                                   |
| Event Staff       | Event yang ditugaskan, peserta, laporan, check-in                                    |
| Check-in Operator | Scan QR dan verifikasi manual pada sesi yang ditugaskan                              |
| Role kustom       | Subset izin organisasi yang dipilih owner (event, peserta, kehadiran, laporan, dll.) |

## 2. Alur penyelenggara

Sidebar berubah mengikuti konteks:

- **Workspace** (belum ada event dipilih): Dashboard, Organisasi, Event.
- Topbar hanya menampilkan **selector organisasi** dan hanya jika akun memiliki minimal satu organisasi. Selector event di topbar tidak digunakan lagi.
- **Event** (dibuka dari daftar event): sidebar menampilkan nama dan tanggal event, lalu **Semua Event**, Overview Event, Peserta, Kehadiran, Laporan, serta menu **Pengaturan** dengan submenu Edit event, Sesi, Staff, Custom field.
- **Event staff/checkin operator**: Dashboard dan Event; setelah event dipilih hanya Overview Event dan Kehadiran.
- **Role kustom**: menu dan aksi mengikuti izin yang diberikan owner.

1. Daftar akun penyelenggara.
2. Tunggu persetujuan Super Admin.
3. Minta Super Admin memberikan izin platform **Buat organisasi** jika belum aktif.
4. Buat organisasi, lalu unggah logo organisasi (opsional) di tab **Profil**.
5. Buat event dan sesi.
6. Unggah poster event (opsional) melalui menu **Atur Event** → tab **Informasi**.
7. Atur registrasi: open/closed, auto-confirm/manual approval, kuota, visibilitas.
8. Tambah peserta manual, import CSV/XLSX, atau bagikan halaman registrasi publik.
9. Publish event.
10. Bagikan tiket QR kepada peserta.
11. Lakukan check-in melalui aplikasi Flutter atau verifikasi manual di web.
12. Pantau dashboard dan unduh laporan.

- Gunakan checkbox pada daftar peserta untuk approve/reject beberapa registrasi pending sekaligus.
- **Approve terpilih** menerbitkan tiket dan mengirim email; **Reject terpilih** meminta satu alasan untuk semua registrasi yang dipilih.
- Gunakan tombol **Duplikasi** pada detail event untuk membuat draft baru berisi sesi, custom field, dan pengaturan. Peserta, staff, dan attendance tidak disalin.
- Gunakan **Arsipkan** untuk menyembunyikan data tanpa menghapus, atau **Hapus** untuk menghapus permanen event/sesi beserta data terkait. Penghapusan memerlukan konfirmasi dan alasan.
- Ringkasan dashboard otomatis mengikuti organisasi yang dipilih di topbar; dropdown organisasi tidak lagi ditampilkan di halaman dashboard.
- Daftar event otomatis mengikuti organisasi yang dipilih di topbar. Default filter status adalah **Semua aktif**, yaitu semua status kecuali Archived, Cancelled, dan Completed.
- Tombol aksi event seperti Duplikasi, Edit, Publish, Arsipkan, dan Hapus hanya tampil pada tab **Overview Event**.
- Event yang diarsipkan dapat dipulihkan melalui **Pengaturan → Edit event**; event akan kembali berstatus draft.
- Sesi aktif dan sesi diarsipkan dipisahkan. Bagian **Sesi diarsipkan** berada di bawah daftar sesi aktif, default tertutup, dan dapat dibuka untuk melihat sesi lama.
- Sesi yang sudah diarsipkan tidak dapat diedit dan tidak menampilkan tombol arsip; gunakan tombol **Keluarkan dari arsip** untuk mengaktifkannya kembali.

### Profil organisasi dan logo

- Buka **Organisasi**, pilih organisasi, lalu buka tab **Profil**.
- Owner dapat mengunggah logo organisasi (opsional) dengan format PNG, JPG, atau WebP maksimal 5 MB. Sesuaikan posisi dan zoom logo; hasil akhir selalu berasio 1:1.
- Logo yang diunggah tampil pada kartu daftar **Organisasi** dan halaman publik event. Logo dapat diganti atau dihapus kapan saja.
- Nama, email kontak, dan deskripsi organisasi disimpan dengan tombol **Simpan Perubahan**.

### Poster event

- Buka menu **Atur Event** (Edit event) → tab **Informasi**, lalu klik **Unggah poster** pada bagian **Poster event**.
- Sebelum disimpan, dialog pratinjau menampilkan poster. Pilih rasio yang diinginkan (3:4, 4:5, 1:1, 16:9, atau 9:16), seret gambar untuk mengatur posisi, dan gunakan zoom bila perlu, lalu klik **Simpan poster**.
- Format PNG, JPG, atau WebP maksimal 5 MB. Poster bersifat opsional dan dapat diganti atau dihapus kapan saja.
- Poster yang diunggah tampil di halaman publik event dan katalog event publik.

### Role kustom

- Buka **Organisasi → Role kustom**. Hanya owner yang dapat mengelola role.
- Klik **Buat role**, isi nama, lalu pilih izin yang dibutuhkan. Izin **Melihat organisasi dan event** wajib dipilih.
- Role kustom tidak dapat mengelola anggota, role lain, atau pengaturan organisasi.
- Setelah dibuat, role tersedia di pilihan role saat mengundang anggota dan mengubah role anggota.
- Perubahan izin berlaku langsung pada anggota yang memakai role tersebut.
- Role yang masih dipakai anggota aktif atau undangan pending tidak dapat dihapus. Ubah role anggota atau cabut undangan terlebih dahulu.
- Menghapus role tidak menghapus anggota; riwayat anggota dan undangan dilepas ke role Event Staff.

### Tiket peserta

- Buka **Pengaturan → Tiket Peserta** pada event.
- Unggah gambar latar dengan rasio portrait 1080 × 1600 dan/atau gambar header dengan rasio lebar, misalnya 1080 × 480. Format PNG, JPG, atau WebP maksimal 5 MB per gambar.
- Atur warna aksen tiket, lalu klik **Simpan warna**.
- Preview tiket menampilkan personalisasi secara langsung. Jika gambar latar atau header tidak diunggah, tiket memakai desain default.
- Klik **Unduh semua tiket** untuk membuat ZIP tiket peserta confirmed dengan QR aktif. Proses berjalan di server; progres tampil di dialog dan file diunduh otomatis setelah selesai. Personalisasi yang sama juga dipakai pada unduhan tiket satuan dan halaman tiket publik peserta.

### Kartu undangan peserta

- Buka **Pengaturan → Kartu Undangan** pada event.
- Pilih orientasi **Portrait** atau **Landscape**.
- Unggah template PNG, JPG, atau WebP maksimal 5 MB. Panel data peserta dapat ditempatkan di atas, tengah, bawah, atau posisi kustom. Jika teks panel disembunyikan, kartu hanya menampilkan QR Code dengan posisi atas, tengah, bawah, atau kustom.
- Orientasi tersimpan otomatis saat dipilih.
- Pada bagian **Kustomisasi tampilan kartu**, aktifkan atau nonaktifkan **Tampilkan teks di panel**. Saat teks ditampilkan, atur judul kartu, warna aksen, warna panel, warna teks, posisi panel data (atas/tengah/bawah/custom), dan posisi QR di panel (kiri/kanan). Saat teks disembunyikan, atur posisi QR Code (atas/tengah/bawah/custom). Opsi custom memakai slider 0%–100%, dengan 0% paling atas dan 100% paling bawah. Klik **Simpan kustomisasi** agar perubahan berlaku untuk preview, unduhan satuan, dan unduhan massal.
- Pada daftar **Kartu peserta**, klik **Buat kartu** untuk peserta confirmed yang QR-nya aktif.
- Preview kartu menampilkan QR, nama peserta, nama event, tanggal event, lokasi, dan nomor registrasi secara otomatis.
- Klik **Unduh PNG** untuk menyimpan kartu.
- Klik **Unduh semua** untuk membuat ZIP kartu peserta confirmed dengan QR aktif. Proses berjalan di server; progres tampil di dialog dan file diunduh otomatis setelah selesai.
- Peserta dengan QR belum terbit harus menerbitkan ulang QR terlebih dahulu dari halaman peserta.

### Pengumuman peserta

- Buka **Pengaturan → Pengumuman** pada event.
- Pilih audiens: peserta confirmed, pending, atau yang sudah check-in.
- Untuk audiens check-in, pilih sesi tertentu atau semua sesi.
- Pilih channel **Email** dan/atau **WhatsApp**. WhatsApp hanya tersedia jika integrasi Notif System aktif.
- Isi subjek dan pesan, lalu konfirmasi pengiriman.
- Pengumuman dikirim melalui channel yang dipilih; maksimal 200 penerima per pengiriman.
- Riwayat pengumuman beserta channel dan jumlah pengiriman berhasil/gagal tersedia di halaman yang sama.

### Sertifikat event

- Buka **Pengaturan → Sertifikat** pada event.
- Isi judul, nama dan jabatan penanda tangan, serta syarat kehadiran.
- Aktifkan sertifikat, lalu terbitkan untuk peserta eligible satu per satu atau melalui **Terbitkan semua eligible**.
- Sertifikat yang terbit memiliki tautan publik yang dapat dicetak atau disimpan sebagai PDF.
- Sertifikat dapat dicabut dengan alasan; halaman publik akan menampilkan status dicabut.
- Peserta menerima tautan sertifikat melalui email jika alamat email tersedia.

### Notifikasi WhatsApp

- Peserta menerima WhatsApp otomatis untuk perubahan status registrasi (pending, confirmed, waitlisted, rejected, cancelled), tiket digital, dan sertifikat yang diterbitkan jika nomor telepon tersedia.
- Nomor lokal seperti `0812...` otomatis dinormalisasi memakai kode negara default `62`; nomor internasional dapat ditulis dengan awalan `+`.
- WhatsApp hanya aktif jika `NOTIF_API_URL` dan `NOTIF_API_KEY` diatur di server serta Super Admin mengaktifkan **System settings → Channel notifikasi → Notifikasi WhatsApp aktif**.
- Jika integrasi tidak aktif, pengiriman WhatsApp dilewati tanpa menggagalkan registrasi atau perubahan status.
- Pengumuman event dapat dikirim ke WhatsApp melalui pilihan channel saat membuat pengumuman.

### Email transaksional

- Undangan anggota dan email transaksional dikirim melalui session email Notif System.
- Super Admin memilih session email di **System settings → Channel notifikasi**.
- Tautan undangan ditampilkan di aplikasi untuk dibagikan manual. Selama undangan masih pending, owner dapat menyalin ulang tautan dari tab **Undangan** di detail organisasi.
- Peserta menerima email dan/atau WhatsApp saat registrasi publik dibuat, saat registrasi disetujui/ditolak/dibatalkan, dan saat tiket diterbitkan ulang.
- Jika integrasi Notif System belum aktif, email tidak dikirim; tautan undangan dan tiket tetap tersedia di aplikasi.

### Notifikasi in-app

- Ikon lonceng di topbar menampilkan jumlah notifikasi yang belum dibaca.
- Notifikasi muncul saat:
  - Anda diundang ke organisasi,
  - undangan yang Anda kirim diterima,
  - Anda ditugaskan ke sebuah event.
- Klik notifikasi untuk membuka halaman terkait dan menandainya sudah dibaca.
- Gunakan **Tandai semua** untuk membersihkan seluruh unread count.

## 3. Registrasi publik

- Peserta membuka halaman event lalu memilih **Daftar Sekarang**.
- Jika captcha diaktifkan operator platform, peserta menyelesaikan verifikasi keamanan sebelum mengirim registrasi.
- Jika mode auto-confirm, QR langsung diterbitkan dan tautan tiket dikirim ke email.
- Jika manual approval, peserta menunggu persetujuan organizer dan menerima email saat status berubah.
- Jika kuota penuh, peserta masuk daftar tunggu. Saat slot tersedia, registrasi waitlist paling awal dipromosikan otomatis dan peserta menerima email.
- Jika event mengaktifkan **RSVP sesi**, peserta dapat memilih sesi saat registrasi. Kapasitas sesi menjadi batas RSVP dan otomatis dilepas jika registrasi dibatalkan.
- Peserta dapat mengecek status dengan nomor registrasi + email/telepon.

## 4. Check-in

### Aplikasi Flutter

1. Login dengan akun operator.
2. Di beranda, pilih event dan sesi. Gunakan tab **Riwayat** untuk melihat check-in pada sesi tersebut.
3. Buka halaman scanner dari tombol scan bulat di tengah bottom navigation.
4. Scan QR tiket. Aplikasi menampilkan pratinjau data peserta lebih dulu.
5. Periksa nama, nomor registrasi, dan sesi, lalu tekan **Check-in peserta**. Peserta yang sudah check-in akan ditandai.
6. Jika kamera bermasalah, gunakan input token manual. Saat offline, check-in dapat disimpan dan disinkronkan otomatis.

### Web

1. Buka menu **Kehadiran** di sidebar. Event mengikuti pilihan pada switcher **Event** di topbar.
2. Pilih sesi pada halaman check-in manual.
3. Cari peserta atau gunakan daftar peserta confirmed.
4. Klik **Check-in** lalu konfirmasi.
5. Untuk koreksi, buka detail event → **Kelola event dan sesi**, lalu cabut attendance dengan alasan.

## 5. Laporan

- Pilih event dari switcher **Event** di topbar.
- Buka **Laporan** di sidebar; laporan event aktif langsung ditampilkan.
- Jika belum ada event aktif, halaman laporan akan meminta Anda memilih event.
- Memilih event di halaman laporan juga mengubah konteks event di topbar.
- Filter tanggal, sesi, status, atau cari peserta.
- Unduh CSV/XLSX untuk peserta dan kehadiran.
- Gunakan **Cetak / PDF** untuk mencetak laporan atau menyimpannya sebagai PDF melalui browser.
- Super Admin dapat menjalankan export laporan besar melalui **Admin → Export**; job berjalan di background dan file dapat diunduh setelah selesai.
- Filter dan tab tersimpan di URL sehingga aman untuk reload/bookmark.

## 6. Akun dan keamanan

- Buka **Profil dan keamanan** dari menu akun. Halaman memakai tab dan pilihan tab tersimpan di URL (`?tab=password` atau `?tab=two-factor`).
- Membuka profil dari Admin Platform tetap berada di Admin Platform; membukanya dari Workspace Organisasi tetap berada di workspace organisasi.
- **Profil Akun** memungkinkan Anda mengubah nama, email, dan nomor WhatsApp.
  - Perubahan email dan verifikasi memerlukan password saat ini dan kode 6 digit yang dikirim ke email tujuan.
  - Nomor WhatsApp disimpan dalam format internasional dan diverifikasi dengan kode 6 digit melalui WhatsApp.
- Lupa password: gunakan tautan **Lupa password?** di halaman login.
- Tautan reset berlaku 60 menit dan mencabut semua sesi lama.
- Ubah password: buka **Profil dan keamanan → Ubah Password**, masukkan password saat ini dan password baru. Sesi di perangkat lain akan dicabut otomatis.
- Super Admin dapat membuka **Moderasi Pengguna** (antrean akun pending) dan **List Pengguna** (seluruh akun) dari menu Admin Platform.
- Super Admin dapat memberi atau mencabut izin **Buat organisasi** melalui halaman **List Pengguna**.
- Super Admin dapat memberikan akses admin platform kepada pengguna berstatus approved melalui menu titik tiga (**Beri akses admin**) di halaman **List Pengguna**.
- Hanya Super Admin yang email-nya terdaftar pada `SUPER_ADMIN_EMAIL` di `.env` yang dapat menurunkan Super Admin lain menjadi user biasa melalui menu titik tiga (**Cabut akses admin**). Super Admin tidak dapat mencabut akses admin akun sendiri.
- Owner/manager dapat membuka **Organisasi → Peserta** untuk mencari dan menggabungkan peserta duplikat. Registrasi peserta sumber dipindahkan ke peserta tujuan; merge ditolak jika ada registrasi pada event yang sama.
- Logout tersedia di menu akun dan tab **Ubah Password**; keduanya meminta konfirmasi sebelum sesi dicabut. Sidebar tidak memiliki tombol logout.
- Gunakan ikon matahari/bulan di topbar untuk beralih mode terang/gelap. Preferensi disimpan di browser.
- Super Admin dapat mengaktifkan **2FA authenticator** di **Profil dan keamanan → Autentikasi 2FA**: scan QR, verifikasi kode 6 digit, dan simpan recovery codes.
- Semua pengguna dengan email terverifikasi dapat mengaktifkan **kode email 2FA** sebagai lapisan keamanan tambahan. Jika authenticator juga aktif, saat login kode email dapat diminta sebagai alternatif melalui tautan pada halaman verifikasi.

## 7. Branding platform

- Buka **Admin → Pengaturan** sebagai Super Admin.
- Ubah **Nama platform**. Nama ini dipakai di logo teks, footer, judul tab browser, email, dan metadata halaman publik.
- **Logo latar terang** tampil pada tema terang; **Logo latar gelap** tampil pada tema gelap dan panel gelap.
- **Favicon** tampil sebagai ikon tab browser.
- Aset bawaan Event123 (logo terang/gelap, favicon, ikon launcher, dan splash) tersedia di `apps/web/public/branding/` dan `apps/mobile/assets/branding/`.
- Setiap gambar dapat diisi dengan URL `https://...` atau diunggah dari perangkat. Pratinjau tampil langsung sebelum disimpan.
- Format gambar yang didukung: PNG, JPG, WebP, GIF, SVG, atau ICO; ukuran file maksimal 200 KB.
- Klik **Simpan pengaturan**. Branding langsung diperbarui tanpa perlu deploy ulang.

### Passkey / PassKey (login biometrik)

- **Web**: pengguna dapat menambahkan passkey dari **Profil → Passkey**. Passkey memakai WebAuthn
  dan diverifikasi oleh server.
- **Mobile**: PassKey diaktifkan dari menu titik tiga → **Akun → Setting PassKey**. PassKey mobile
  disimpan hanya di perangkat (Keychain/Keystore) dan tidak dikirim ke server; verifikasi memakai
  sidik jari, Face ID, atau PIN perangkat.
- Setelah aktif, login dapat dilakukan melalui tombol **Masuk dengan Passkey** tanpa mengetik
  password. Passkey/PassKey dapat dinonaktifkan kapan saja dari halaman pengaturan akun.

## 8. Update aplikasi mobile

- Super Admin membuka **Admin → Update Mobile**.
- Isi **Versi terbaru aplikasi** (format `x.y.z`, mis. `1.0.3`), **Build number terbaru** (mis. `4`), dan **URL file APK / toko aplikasi**. Ketiganya harus diisi bersamaan; kosongkan semuanya untuk menonaktifkan pengecekan update.
- Link download publik yang dibagikan ke pengguna adalah `/get-app` (mis. `https://event.tes123.id/get-app`). Link tersebut mengarahkan (redirect) ke URL file APK / toko aplikasi yang diatur Super Admin.
- Pengecekan update memakai **build number** (aplikasi update jika build server lebih besar dari build terpasang). Versi tetap diperlukan dan ditampilkan di dialog/summary.
- Aktifkan **Update wajib** bila pengguna tidak boleh menunda update. Jika nonaktif, pengguna dapat memilih **Nanti**.
- **Catatan rilis** opsional, akan tampil di dialog update aplikasi.
- Pengguna dapat membuka menu **Download App** di dashboard workspace untuk melihat versi terbaru dan mengunduh aplikasi lewat tombol **Download Aplikasi**.
- Aplikasi mobile memeriksa update otomatis saat dijalankan dan menyediakan menu titik tiga → **Cek Update**.
- Jika versi server lebih baru, aplikasi menampilkan dialog update. Pada update wajib, tombol **Nanti** tidak ada dan tombol back tidak menutup dialog; pengguna harus menekan **Update Sekarang** untuk membuka link download umum `/get-app`.

## 9. Troubleshooting

| Masalah                          | Tindakan                                                       |
| -------------------------------- | -------------------------------------------------------------- |
| Tidak bisa login                 | Pastikan akun approved; cek email/password                     |
| Registrasi publik tertutup       | Cek periode, kuota, status event, dan flag registrasi platform |
| Peserta tidak muncul di check-in | Pastikan status registrasi confirmed                           |
| QR invalid                       | Pastikan QR terbaru; minta reissue jika perlu                  |
| Check-in ditolak                 | Cek window sesi dan penugasan operator                         |
| Export gagal                     | Pastikan memiliki izin report.export                           |
