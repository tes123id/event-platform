# Product Requirements Document (PRD)

## Event Management Platform

**Versi:** 1.0\
**Tanggal:** 3 Desember 2026\
**Status:** Draft -- baseline MVP\
**Platform:** Web application, mobile-ready API\
**Stack:** React.js, Vite, TailwindCSS, Node.js, Express.js, PostgreSQL

------------------------------------------------------------------------

## 1. Ringkasan Produk

Event Management Platform adalah aplikasi berbasis web untuk membantu
organisasi dan penyelenggara mengelola event dari awal hingga selesai:
pembuatan event, pengelolaan sesi, registrasi peserta, penerbitan QR
Code, verifikasi kehadiran per sesi, serta laporan dan statistik.

Platform menggunakan pendekatan **multi-tenant SaaS**. Banyak organisasi
dapat menggunakan satu instalasi aplikasi, tetapi data dan hak akses
setiap organisasi harus terisolasi.

Pada tahap awal, pendaftaran akun penyelenggara gratis dan memerlukan
persetujuan administrator platform. Peserta event tidak diwajibkan
memiliki akun platform.

### 1.1 Visi

Menyediakan platform event management yang sederhana, fleksibel, dan
dapat digunakan oleh berbagai jenis organisasi untuk mengelola peserta
serta kehadiran berbasis QR Code.

### 1.2 Positioning

Platform pengelolaan event untuk organisasi dan penyelenggara yang
membutuhkan manajemen peserta, registrasi terbuka maupun tertutup,
undangan digital, dan absensi multi-sesi dalam satu sistem.

### 1.3 Tujuan Produk

-   Memudahkan organisasi mengelola event secara mandiri.
-   Menyediakan alur registrasi peserta terbuka dan tertutup.
-   Menghasilkan QR Code unik untuk setiap registrasi peserta.
-   Memungkinkan check-in peserta pada beberapa sesi dalam satu event.
-   Menyediakan dashboard dan laporan yang akurat.
-   Menyediakan API yang dapat digunakan oleh aplikasi mobile pada fase
    berikutnya.

### 1.4 Bukan Tujuan MVP

-   Ticketing berbayar dan payment gateway.
-   Marketplace event dan promosi berbayar.
-   Aplikasi mobile native.
-   Offline check-in dengan sinkronisasi.
-   Sertifikat otomatis kompleks.
-   Integrasi sistem eksternal khusus per organisasi.

------------------------------------------------------------------------

## 2. Target Pengguna dan Aktor

### 2.1 Target Pengguna

-   Organisasi dan komunitas.
-   Event Organizer (EO).
-   Perusahaan dan instansi.
-   Institusi pendidikan.
-   Penyelenggara seminar, workshop, konferensi, dan pelatihan.

### 2.2 Aktor dan Role

  -----------------------------------------------------------------------
  Aktor                   Cakupan                 Hak akses utama
  ----------------------- ----------------------- -----------------------
  Super Admin             Platform                Mengelola pengguna,
                                                  organisasi, event,
                                                  moderasi, konfigurasi
                                                  dan laporan platform

  Organization Owner      Organisasi              Kontrol penuh
                                                  organisasi, anggota,
                                                  event dan pengaturan

  Organization Manager    Organisasi/event        Mengelola event, sesi,
                                                  peserta, registrasi dan
                                                  laporan sesuai izin

  Event Staff             Event tertentu          Membantu pengelolaan
                                                  peserta dan registrasi

  Check-in Operator       Event/sesi tertentu     Melakukan verifikasi
                                                  kehadiran

  Participant             Registrasi event        Mengisi form, menerima
                                                  tiket/QR, melihat
                                                  informasi registrasi
  -----------------------------------------------------------------------

Role organisasi harus dapat dikombinasikan dengan permission. Jangan
mengandalkan pemeriksaan role di frontend saja; semua otorisasi wajib
dilakukan di backend.

### 2.3 Akun Pengguna vs Peserta

Akun platform dan data peserta adalah dua entitas berbeda.

-   Pengguna platform adalah penyelenggara atau anggota organisasi.
-   Peserta adalah orang yang terdaftar pada event.
-   Peserta tidak harus memiliki akun platform.
-   Satu orang dapat memiliki registrasi pada beberapa event.
-   Jangan mewajibkan peserta membuat akun hanya untuk menerima QR Code.

------------------------------------------------------------------------

## 3. Model Produk dan Kebijakan Akses

  Komponen                   Kebijakan awal
  -------------------------- ---------------------------
  Registrasi penyelenggara   Gratis
  Aktivasi akun              Persetujuan Super Admin
  Pembuatan organisasi       Setelah akun disetujui
  Pembuatan event            Gratis
  Manajemen peserta          Gratis
  QR Code dan check-in       Gratis
  Laporan dasar              Gratis
  Peserta event              Tidak wajib memiliki akun
  Aplikasi mobile            Fase lanjutan

### 3.1 Status Akun

-   `pending`: menunggu moderasi.
-   `approved`: disetujui dan dapat menggunakan fitur penyelenggara.
-   `rejected`: pendaftaran ditolak.
-   `suspended`: akun dinonaktifkan sementara atau permanen.

### 3.2 Status Organisasi

-   `active`
-   `suspended`
-   `archived`

### 3.3 Visibilitas Event

-   **Public:** tampil di katalog publik dan dapat diakses siapa saja.
-   **Unlisted:** tidak tampil di katalog, tetapi dapat diakses melalui
    tautan.
-   **Private:** tidak memiliki halaman publik yang dapat ditemukan;
    akses registrasi dibatasi sesuai kebijakan event.

Event private dapat menggunakan undangan atau penambahan peserta oleh
penyelenggara.

------------------------------------------------------------------------

## 4. Ruang Lingkup Produk

### 4.1 Modul MVP

1.  Authentication dan moderasi akun.
2.  Organization management.
3.  Role dan permission dasar.
4.  Event management.
5.  Session management.
6.  Participant management.
7.  Open dan closed registration.
8.  QR Code generation.
9.  Web QR verification.
10. Manual attendance verification.
11. Dashboard user dan admin.
12. Laporan dan export dasar.
13. Public event page.
14. Audit log untuk aktivitas penting.

### 4.2 Fitur Lanjutan

-   Mobile application untuk scanner dan manual verification.
-   Offline attendance dengan mekanisme sinkronisasi dan mitigasi
    duplikasi.
-   Email/WhatsApp notification.
-   Certificate generator.
-   Advanced attendance rules.
-   Custom branding dan domain organisasi.
-   Integrasi kalender.
-   Payment gateway dan ticketing berbayar.
-   API key dan webhook untuk integrasi eksternal.

------------------------------------------------------------------------

## 5. Sitemap dan Navigasi

### 5.1 Public Website

  Halaman                    Deskripsi
  -------------------------- ----------------------------------------
  `/`                        Homepage platform
  `/events`                  Katalog event publik
  `/events/:slug`            Detail event publik
  `/events/:slug/register`   Form registrasi
  `/registration/success`    Konfirmasi registrasi
  `/registration/status`     Pencarian/verifikasi status registrasi
  `/login`                   Login pengguna
  `/register`                Registrasi penyelenggara
  `/terms`                   Ketentuan penggunaan
  `/privacy`                 Kebijakan privasi

### 5.2 User Dashboard

  Menu            Fitur
  --------------- ---------------------------------------------
  Dashboard       Ringkasan statistik organisasi
  Organizations   Profil dan pengaturan organisasi
  Events          Daftar, buat, edit, publish dan arsip event
  Sessions        Pengelolaan sesi event
  Participants    Daftar dan detail peserta
  Registrations   Registrasi masuk dan statusnya
  Check-in        Scanner QR dan verifikasi manual
  Reports         Statistik dan export
  Team Members    Anggota organisasi dan permission
  Settings        Pengaturan organisasi
  Profile         Profil dan keamanan akun

### 5.3 Admin Dashboard

  Menu              Fitur
  ----------------- -----------------------------------
  Dashboard         Statistik platform
  Users             Manajemen dan moderasi pengguna
  Organizations     Monitoring organisasi
  Events            Monitoring event seluruh platform
  Reports           Statistik platform
  Audit Logs        Aktivitas penting
  System Settings   Konfigurasi global

------------------------------------------------------------------------

## 6. Functional Requirements

### 6.1 Authentication dan User Moderation

**Deskripsi:** Pengguna dapat mendaftar sebagai penyelenggara. Akun baru
harus disetujui admin sebelum memperoleh akses pengelolaan organisasi
dan event.

**Kebutuhan fungsional:**

-   Form registrasi minimal berisi nama, email, password dan persetujuan
    ketentuan.
-   Email harus unik.
-   Password disimpan menggunakan password hashing yang aman.
-   Akun baru berstatus `pending`.
-   Pengguna dapat login dengan akses terbatas untuk melihat status
    pengajuan.
-   Admin dapat melihat detail pengajuan, menyetujui, menolak atau
    menangguhkan akun.
-   Alasan penolakan/suspensi dapat dicatat.
-   Sistem mencatat waktu dan admin yang melakukan keputusan.
-   Pengguna yang disetujui dapat membuat organisasi atau menerima
    undangan organisasi.

**Acceptance criteria:**

-   Email yang sudah terdaftar tidak dapat digunakan kembali.
-   Akun pending tidak dapat membuat atau mengelola event.
-   Perubahan status akun hanya dapat dilakukan role yang berwenang.
-   Semua keputusan moderasi tercatat di audit log.

### 6.2 Organization Management

**Deskripsi:** Organisasi menjadi batas kepemilikan data event dan
anggota.

**Kebutuhan fungsional:**

-   Pengguna approved dapat membuat organisasi.
-   Data organisasi minimal: nama, slug, deskripsi, logo, email kontak
    dan informasi opsional.
-   Satu pengguna dapat menjadi anggota beberapa organisasi.
-   Organisasi memiliki Owner.
-   Owner dapat mengundang anggota.
-   Owner dapat mengubah role/permission anggota.
-   Owner dapat menonaktifkan atau menghapus keanggotaan sesuai aturan.
-   Organisasi suspended tidak dapat membuat event baru atau melakukan
    operasi yang dibatasi admin.

**Acceptance criteria:**

-   Pengguna hanya dapat melihat organisasi tempat ia menjadi anggota.
-   Pengguna tidak dapat mengubah Owner tanpa proses transfer yang sah.
-   Semua operasi organisasi diverifikasi pada backend.

### 6.3 Event Management

**Data event minimal:**

-   Nama event.
-   Slug unik dalam cakupan organisasi atau sistem.
-   Deskripsi.
-   Poster/banner.
-   Kategori.
-   Lokasi atau tautan online.
-   Zona waktu.
-   Waktu mulai dan selesai.
-   Kuota peserta (opsional).
-   Jenis registrasi.
-   Visibilitas.
-   Status event.
-   Pengaturan halaman publik.

**Status event:**

-   `draft`
-   `published`
-   `ongoing`
-   `completed`
-   `cancelled`
-   `archived`

Status dapat berubah melalui aksi pengguna atau proses sistem
berdasarkan jadwal. Sistem tidak boleh mengubah status secara tidak
konsisten hanya berdasarkan tampilan frontend.

**Kebutuhan fungsional:**

-   Membuat, melihat, mengubah dan mengarsipkan event.
-   Publish/unpublish event.
-   Menetapkan public, unlisted atau private.
-   Menentukan kuota global.
-   Mengatur periode registrasi.
-   Menetapkan closed atau open registration.
-   Mengelola poster dan informasi event.
-   Menetapkan staff dan operator event.
-   Menampilkan ringkasan peserta dan kehadiran.

**Acceptance criteria:**

-   Event selalu terhubung ke satu organisasi.
-   Pengguna organisasi lain tidak dapat mengakses event tersebut.
-   Event published dengan visibility public dapat diakses melalui
    halaman publik.
-   Event draft tidak muncul pada katalog publik.
-   Event yang dibatalkan tidak menerima registrasi baru.

### 6.4 Session Management

**Deskripsi:** Satu event dapat memiliki banyak sesi. Kehadiran dicatat
secara terpisah untuk setiap sesi.

**Data sesi:**

-   Event ID.
-   Nama sesi.
-   Deskripsi.
-   Tanggal.
-   Waktu mulai dan selesai.
-   Zona waktu (mengikuti event secara default).
-   Lokasi/ruangan.
-   Kuota sesi (opsional).
-   Status sesi.
-   Pengaturan check-in.

**Kebutuhan fungsional:**

-   Membuat, mengubah, mengurutkan dan mengarsipkan sesi.
-   Event dapat memiliki satu atau banyak sesi.
-   Sesi dapat memiliki jadwal yang berbeda.
-   Pengaturan waktu check-in dapat ditentukan per sesi.
-   Operator dapat diberi akses ke sesi tertentu.
-   Sesi dapat ditandai wajib atau opsional untuk kebutuhan laporan
    lanjutan.

**Acceptance criteria:**

-   Sesi harus terhubung ke event yang valid.
-   Waktu selesai harus lebih besar dari waktu mulai.
-   Check-in hanya dapat dilakukan pada sesi yang aktif dan diizinkan.
-   Penghapusan sesi yang sudah memiliki attendance harus dibatasi;
    gunakan archive/soft delete atau proses koreksi yang tercatat.

### 6.5 Participant Management

**Deskripsi:** Pengelolaan data orang yang terdaftar pada event.

**Data peserta:**

-   Nama lengkap.
-   Email.
-   Nomor telepon.
-   Instansi.
-   Data tambahan sesuai custom fields.
-   Informasi registrasi.
-   Status registrasi.

**Sumber peserta:**

-   Manual input satu per satu.
-   Bulk import CSV/XLSX.
-   Open registration melalui halaman event.

**Kebutuhan fungsional:**

-   Menambahkan peserta manual.
-   Mengubah data peserta.
-   Melihat detail peserta dan riwayat attendance.
-   Mencari, memfilter dan mengurutkan peserta.
-   Menghapus/membatalkan registrasi dengan pencatatan aktivitas.
-   Mengimpor peserta dari CSV/XLSX.
-   Menampilkan preview import sebelum commit.
-   Mengunduh template import.
-   Menampilkan hasil import: berhasil, gagal dan alasan per baris.
-   Mendeteksi duplikasi berdasarkan aturan event.

**Aturan duplikasi:**

-   Email dapat menjadi identitas deduplikasi utama jika tersedia.
-   Aturan deduplikasi harus memperhitungkan event.
-   Email kosong tidak boleh menyebabkan semua peserta dianggap
    duplikat.
-   Penyelenggara harus dapat meninjau konflik sebelum data diubah.

**Acceptance criteria:**

-   Import yang gagal tidak boleh meninggalkan data parsial tanpa
    laporan.
-   Kesalahan per baris ditampilkan dengan nomor baris dan alasan.
-   Import ulang tidak membuat registrasi ganda secara tidak sengaja.
-   Perubahan data penting tercatat di audit log.

### 6.6 Open Registration

**Deskripsi:** Peserta dapat mendaftarkan diri melalui halaman publik
event.

**Kebutuhan fungsional:**

-   Form registrasi menampilkan field yang dikonfigurasi penyelenggara.
-   Mendukung field dasar: text, email, phone, textarea, select, radio
    dan checkbox.
-   Validasi field wajib dilakukan di frontend dan backend.
-   Sistem memeriksa periode registrasi dan kuota.
-   Sistem mencegah registrasi duplikat sesuai aturan event.
-   Sistem membuat registration number.
-   Sistem membuat QR token setelah registrasi diterima.
-   Sistem menampilkan halaman sukses.
-   Pengiriman email konfirmasi dapat menjadi fitur tahap enhancement.

**Status registrasi:**

-   `pending`
-   `confirmed`
-   `rejected`
-   `cancelled`
-   `waitlisted` (opsional untuk enhancement)

Untuk MVP, event dapat mengatur apakah registrasi langsung `confirmed`
atau memerlukan persetujuan penyelenggara (`pending`).

**Acceptance criteria:**

-   Registrasi ditolak jika event tidak menerima pendaftaran.
-   Kuota tidak boleh terlampaui akibat request bersamaan.
-   Registrasi yang diterima memperoleh nomor registrasi unik.
-   QR hanya diterbitkan untuk status yang diizinkan.

### 6.7 Closed Registration

**Deskripsi:** Penyelenggara menambahkan peserta secara manual atau
bulk.

**Kebutuhan fungsional:**

-   Penyelenggara dapat menambahkan peserta langsung.
-   Penyelenggara dapat mengimpor daftar peserta.
-   Penyelenggara dapat menentukan status registrasi.
-   Sistem membuat registration number dan QR token untuk registrasi
    yang valid.
-   Peserta dapat memperoleh tiket digital melalui tautan atau file yang
    dapat dibagikan.

### 6.8 QR Code Generation

**Prinsip desain:**

-   Setiap registration yang valid memiliki QR token unik.
-   QR peserta yang sama dapat digunakan untuk semua sesi dalam event
    tersebut.
-   QR tidak berisi data pribadi atau ID database yang mudah ditebak.
-   Token dibuat menggunakan cryptographically secure random generator.
-   Token disimpan dalam bentuk hash jika arsitektur memungkinkan.
-   Token dapat dicabut dan diterbitkan ulang.
-   QR dapat ditampilkan dan diunduh sebagai gambar atau tiket digital.

**Payload konseptual:**

`https://app.example.com/q/{opaque-token}`

URL dan token aktual harus menggunakan domain produksi serta token acak
dengan entropi memadai.

**Acceptance criteria:**

-   Token tidak dapat ditebak melalui enumerasi ID.
-   Token yang dicabut tidak dapat digunakan untuk check-in.
-   QR tidak memberikan akses untuk mengubah data peserta.
-   QR peserta hanya valid untuk registration/event terkait.

### 6.9 Attendance dan QR Verification

**Deskripsi:** Petugas memverifikasi QR peserta untuk mencatat kehadiran
pada sesi tertentu.

**Metode verifikasi MVP:**

1.  Scan QR menggunakan kamera browser.
2.  Pencarian peserta secara manual berdasarkan registration number,
    nama atau email.
3.  Petugas memilih sesi yang sedang ditangani.
4.  Backend memvalidasi registrasi, token, event, sesi, status dan izin
    operator.

**Hasil verifikasi:**

-   `checked_in`: berhasil dicatat.
-   `already_checked_in`: sudah hadir pada sesi tersebut.
-   `invalid_token`: token tidak valid.
-   `revoked_token`: token dicabut.
-   `registration_not_eligible`: status registrasi tidak memenuhi
    syarat.
-   `wrong_event`: token bukan untuk event tersebut.
-   `session_not_active`: sesi tidak menerima check-in.
-   `not_authorized`: operator tidak memiliki izin.

**Data attendance:**

-   Registration ID.
-   Session ID.
-   Waktu check-in.
-   User/operator ID.
-   Metode verifikasi (`qr` atau `manual`).
-   Catatan opsional.
-   Metadata perangkat secara terbatas bila dibutuhkan.

**Aturan integritas:**

-   Satu registration hanya memiliki satu attendance per session.
-   Unique constraint pada pasangan `(session_id, registration_id)`.
-   Pencatatan attendance harus transaksional.
-   Request berulang tidak boleh membuat data ganda.
-   Koreksi atau pembatalan attendance harus membutuhkan izin khusus dan
    meninggalkan audit trail.
-   Waktu disimpan dalam UTC dan ditampilkan menggunakan zona waktu
    event.

**Manual verification:**

-   Operator mencari peserta.
-   Sistem menampilkan identitas minimum yang diperlukan.
-   Operator memilih sesi.
-   Operator mengonfirmasi kehadiran.
-   Backend menjalankan validasi yang sama seperti QR check-in.
-   Metode dicatat sebagai `manual`.

**Acceptance criteria:**

-   QR valid hanya dapat digunakan pada event dan registration yang
    sesuai.
-   Check-in kedua pada sesi yang sama ditolak.
-   QR yang sama dapat digunakan pada sesi lain dalam event yang sama.
-   Operator tidak dapat melakukan check-in pada event/sesi di luar
    kewenangannya.
-   Dua request bersamaan tidak menghasilkan attendance ganda.

### 6.10 Public Event Page

**Deskripsi:** Halaman informasi event yang dapat diakses publik jika
penyelenggara mengaktifkannya.

Konten minimal:

-   Nama dan poster event.
-   Deskripsi.
-   Penyelenggara.
-   Jadwal event.
-   Lokasi.
-   Daftar sesi (jika diizinkan).
-   Status registrasi.
-   Tombol registrasi.
-   Informasi kontak.

**Acceptance criteria:**

-   Hanya event dengan visibility public yang tampil pada katalog.
-   Event unlisted tidak tampil pada katalog, tetapi dapat diakses
    dengan URL.
-   Event private tidak menampilkan informasi sensitif kepada pengunjung
    umum.
-   Event yang tidak menerima registrasi tidak menampilkan tombol
    pendaftaran aktif.

### 6.11 Dashboard User

**KPI utama:**

-   Total event.
-   Event aktif.
-   Total registrasi.
-   Total peserta terkonfirmasi.
-   Peserta unik yang hadir.
-   Attendance rate.
-   Event mendatang.
-   Grafik registrasi berdasarkan waktu.
-   Grafik attendance per sesi.

Filter dashboard harus mendukung organisasi dan rentang tanggal jika
relevan.

### 6.12 Dashboard Admin

**KPI utama:**

-   Total pengguna.
-   Pengguna pending.
-   Pengguna approved.
-   Total organisasi.
-   Organisasi aktif.
-   Total event.
-   Event aktif.
-   Total registrasi/peserta.
-   Pertumbuhan pengguna dan event.
-   Aktivitas platform terbaru.

Admin dapat memfilter data berdasarkan periode dan status.

### 6.13 Reports dan Export

**Laporan event:**

-   Daftar peserta.
-   Status registrasi.
-   Attendance per sesi.
-   Peserta unik yang hadir.
-   Peserta yang tidak hadir.
-   Riwayat check-in.
-   Attendance rate per sesi.
-   Ringkasan event.

**Laporan platform:**

-   Pertumbuhan pengguna.
-   Organisasi.
-   Event.
-   Registrasi.
-   Aktivitas moderasi.

**Format MVP:**

-   CSV.
-   XLSX.

PDF dapat ditambahkan setelah kebutuhan format laporan stabil.

**Definisi metrik:**

-   Total registrasi: jumlah registration yang tidak dibatalkan sesuai
    definisi laporan.
-   Peserta unik hadir: jumlah registration unik yang memiliki minimal
    satu attendance.
-   Attendance per sesi: jumlah attendance valid pada sesi tersebut.
-   Attendance rate per sesi: attendance valid dibagi jumlah
    registration eligible untuk sesi tersebut.
-   Jangan menjumlahkan attendance lintas sesi untuk menyebutnya jumlah
    peserta unik.

------------------------------------------------------------------------

## 7. User Flows

### 7.1 Registrasi Penyelenggara

1.  Pengguna membuka halaman registrasi.
2.  Pengguna mengisi data akun.
3.  Sistem memvalidasi data dan membuat akun `pending`.
4.  Admin memeriksa pengajuan.
5.  Admin menyetujui atau menolak.
6.  Sistem memperbarui status.
7.  Pengguna yang approved dapat login dan membuat organisasi.

### 7.2 Membuat Event dan Sesi

1.  Owner/Manager memilih organisasi.
2.  Membuat event berstatus draft.
3.  Mengisi detail event dan konfigurasi registrasi.
4.  Membuat satu atau lebih sesi.
5.  Menambahkan anggota/staff jika diperlukan.
6.  Memeriksa preview halaman event.
7.  Publish event.

### 7.3 Closed Registration

1.  Operator membuka event.
2.  Memilih tambah peserta atau import.
3.  Mengisi data atau mengunggah file.
4.  Sistem memvalidasi dan menampilkan preview.
5.  Operator mengonfirmasi import.
6.  Sistem membuat registration dan QR token.
7.  Tiket/QR dibagikan kepada peserta.

### 7.4 Open Registration

1.  Peserta membuka halaman event.
2.  Mengisi form.
3.  Sistem memvalidasi periode, kuota dan duplikasi.
4.  Sistem membuat registration.
5.  Jika auto-confirm, status menjadi confirmed; jika perlu approval,
    status menjadi pending.
6.  Setelah status memenuhi syarat, QR diterbitkan.
7.  Peserta menyimpan atau menerima tiket digital.

### 7.5 Check-in QR

1.  Operator login.
2.  Memilih organisasi, event dan sesi.
3.  Membuka scanner.
4.  Peserta menunjukkan QR.
5.  Browser membaca token.
6.  Frontend mengirim token dan session ID ke API.
7.  Backend memvalidasi seluruh aturan.
8.  Attendance dicatat secara atomik.
9.  UI menampilkan hasil verifikasi.

### 7.6 Check-in Manual

1.  Operator membuka halaman verifikasi manual.
2.  Mencari peserta.
3.  Memastikan identitas dan event.
4.  Memilih sesi.
5.  Mengonfirmasi kehadiran.
6.  Sistem menyimpan attendance dengan metode manual.

------------------------------------------------------------------------

## 8. Arsitektur Teknis

### 8.1 Prinsip Arsitektur

Gunakan **Modular Monolith** untuk MVP. Pisahkan modul berdasarkan
domain bisnis, tetapi jalankan dalam satu aplikasi backend.

Keuntungan:

-   Lebih sederhana untuk dikembangkan dan di-deploy.
-   Transaksi database lebih mudah dijaga.
-   Tidak menambah kompleksitas distributed system.
-   Modul dapat dipisahkan di kemudian hari jika skala membutuhkannya.

### 8.2 Frontend Stack

-   React.js.
-   Vite.
-   TailwindCSS.
-   TailAdmin sebagai referensi desain dan pola dashboard.
-   `@fontsource-variable/outfit`.
-   React Router.
-   TanStack Query untuk server state.
-   React Hook Form.
-   Zod.
-   Zustand jika diperlukan untuk state global.
-   Recharts untuk grafik.
-   `html5-qrcode` atau `@zxing/browser` untuk QR scanner.

TailAdmin digunakan sebagai referensi UI/UX; pastikan lisensi
template/komponen dipatuhi sebelum menggunakan aset atau source
code-nya.

### 8.3 Backend Stack

-   Node.js.
-   Express.js.
-   PostgreSQL.
-   `pg`, Prisma atau Drizzle sebagai akses database.
-   Zod untuk validasi request.
-   Argon2id atau bcrypt untuk password hashing.
-   Pino untuk logging.
-   Multer untuk upload.
-   ExcelJS untuk import/export XLSX.
-   Library QR Code untuk menghasilkan gambar QR.
-   Library cryptographic bawaan Node.js untuk token.

Pilih satu pendekatan database access dan konsisten. Untuk kontrol SQL
dan constraint yang eksplisit, `pg` atau Drizzle dapat dipertimbangkan.

### 8.4 Struktur Frontend

``` text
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

### 8.5 Struktur Backend

``` text
src/
├── config/
├── modules/
│   ├── auth/
│   ├── users/
│   ├── organizations/
│   ├── events/
│   ├── sessions/
│   ├── participants/
│   ├── registrations/
│   ├── qr/
│   ├── attendance/
│   ├── reports/
│   └── admin/
├── middlewares/
├── database/
├── services/
├── utils/
├── jobs/
└── app.js
```

Setiap modul sebaiknya memiliki pemisahan route/controller, service,
repository (jika digunakan), schema validation dan test.

------------------------------------------------------------------------

## 9. Database Design

Gunakan PostgreSQL dengan UUID sebagai primary key. Simpan waktu dalam
UTC (`timestamptz`) dan simpan zona waktu event, misalnya
`Asia/Jakarta`, untuk kebutuhan tampilan dan perhitungan jadwal.

### 9.1 Tabel Utama

#### Identity dan organisasi

  -----------------------------------------------------------------------
  Tabel                               Kolom penting
  ----------------------------------- -----------------------------------
  `users`                             id, name, email, password_hash,
                                      status, approved_at, approved_by,
                                      created_at

  `user_profiles`                     user_id, phone, avatar_url,
                                      metadata

  `organizations`                     id, name, slug, description,
                                      logo_url, status, created_at

  `organization_members`              id, organization_id, user_id,
                                      role_id, status, joined_at

  `roles`                             id, scope, name, key

  `permissions`                       id, key, description

  `role_permissions`                  role_id, permission_id

  `organization_invitations`          id, organization_id, email,
                                      role_id, token_hash, expires_at,
                                      accepted_at
  -----------------------------------------------------------------------

#### Event dan sesi

  -----------------------------------------------------------------------
  Tabel                               Kolom penting
  ----------------------------------- -----------------------------------
  `event_categories`                  id, name, slug

  `events`                            id, organization_id, category_id,
                                      name, slug, description,
                                      poster_url, location, timezone,
                                      starts_at, ends_at, capacity,
                                      registration_type, visibility,
                                      status, published_at

  `event_sessions`                    id, event_id, name, description,
                                      location, starts_at, ends_at,
                                      capacity, status, checkin_opens_at,
                                      checkin_closes_at

  `event_staff`                       id, event_id, user_id,
                                      role/permission data

  `event_custom_fields`               id, event_id, label, field_key,
                                      field_type, options, is_required,
                                      sort_order

  `event_settings`                    event_id, settings JSONB
  -----------------------------------------------------------------------

#### Peserta dan registrasi

  -----------------------------------------------------------------------
  Tabel                               Kolom penting
  ----------------------------------- -----------------------------------
  `participants`                      id, name, email, phone,
                                      organization/institution,
                                      created_at

  `registrations`                     id, event_id, participant_id,
                                      registration_number, source,
                                      status, registered_at, confirmed_at

  `registration_answers`              id, registration_id,
                                      custom_field_id, value JSONB

  `participant_qr_tokens`             id, registration_id, token_hash,
                                      issued_at, revoked_at

  `participant_imports`               id, event_id, uploaded_by,
                                      filename, status, total_rows,
                                      success_rows, failed_rows
  -----------------------------------------------------------------------

#### Attendance dan audit

  -----------------------------------------------------------------------
  Tabel                               Kolom penting
  ----------------------------------- -----------------------------------
  `attendances`                       id, session_id, registration_id,
                                      checked_in_at, checked_in_by,
                                      method, notes

  `attendance_logs`                   id, attendance_id, action,
                                      actor_id, metadata, created_at

  `audit_logs`                        id, actor_id, organization_id,
                                      entity_type, entity_id, action,
                                      before_data, after_data, created_at

  `notifications`                     id, user_id, type, payload JSONB,
                                      read_at, created_at
  -----------------------------------------------------------------------

### 9.2 Relasi Penting

-   Satu organization memiliki banyak event.
-   Satu event memiliki banyak session.
-   Satu event memiliki banyak registration.
-   Satu participant dapat memiliki banyak registration pada event
    berbeda.
-   Satu registration memiliki satu QR token aktif (token lama dapat
    dicabut dan disimpan riwayatnya).
-   Satu session memiliki banyak attendance.
-   Satu registration memiliki banyak attendance, maksimal satu per
    session.

### 9.3 Constraint dan Index

Wajib dipertimbangkan:

-   Unique `users.email` (case-insensitive, misalnya menggunakan
    `citext` atau unique index pada `lower(email)`).
-   Unique `organizations.slug`.
-   Unique slug event sesuai aturan routing.
-   Unique `(event_id, registration_number)`.
-   Unique `(session_id, registration_id)` pada attendance.
-   Index pada foreign key dan kolom filter umum.
-   Index pada `events.organization_id`, `events.status`,
    `events.visibility`.
-   Index pada `registrations.event_id`, `registrations.status`.
-   Index pada `attendances.session_id`, `attendances.checked_in_at`.
-   Token QR hanya disimpan sebagai hash.
-   Pertimbangkan partial unique index untuk token yang belum dicabut
    jika kebijakan mengizinkan satu token aktif.

### 9.4 Tenant Isolation

-   Setiap query organisasi harus dibatasi dengan organization scope
    yang berasal dari session/token pengguna dan diverifikasi di
    backend.
-   Jangan menerima `organization_id` dari client sebagai bukti
    otorisasi.
-   Event dan resource turunannya harus diperiksa kepemilikannya.
-   Tambahkan test negatif untuk memastikan anggota organisasi A tidak
    dapat membaca atau mengubah data organisasi B.
-   PostgreSQL Row-Level Security dapat dipertimbangkan sebagai lapisan
    tambahan, bukan pengganti authorization aplikasi.

### 9.5 Catatan Normalisasi Peserta

Jika peserta yang sama mendaftar pada beberapa event, sistem dapat
menghubungkan beberapa registration ke satu participant. Namun,
pencocokan peserta lintas event harus mempertimbangkan privasi dan
kualitas data. Untuk MVP, hindari menggabungkan data orang secara
otomatis hanya berdasarkan nama.

------------------------------------------------------------------------

## 10. REST API

Base path: `/api/v1`

### 10.1 Authentication

  Method   Endpoint                  Fungsi
  -------- ------------------------- ----------------------------
  POST     `/auth/register`          Registrasi akun
  POST     `/auth/login`             Login
  POST     `/auth/logout`            Logout
  GET      `/auth/me`                Profil dan status pengguna
  POST     `/auth/forgot-password`   Memulai reset password
  POST     `/auth/reset-password`    Reset password

### 10.2 Organizations

  ----------------------------------------------------------------------------------------
  Method                  Endpoint                                 Fungsi
  ----------------------- ---------------------------------------- -----------------------
  GET                     `/organizations`                         Organisasi pengguna

  POST                    `/organizations`                         Membuat organisasi

  GET                     `/organizations/:id`                     Detail organisasi

  PATCH                   `/organizations/:id`                     Mengubah organisasi

  GET                     `/organizations/:id/members`             Daftar anggota

  POST                    `/organizations/:id/invitations`         Mengundang anggota

  PATCH                   `/organizations/:id/members/:memberId`   Mengubah role/status
  ----------------------------------------------------------------------------------------

### 10.3 Events dan Sessions

  Method   Endpoint                 Fungsi
  -------- ------------------------ --------------------------------------
  GET      `/events`                Daftar event organisasi
  POST     `/events`                Membuat event
  GET      `/events/:id`            Detail event
  PATCH    `/events/:id`            Mengubah event
  POST     `/events/:id/publish`    Publish event
  POST     `/events/:id/cancel`     Membatalkan event
  GET      `/events/:id/sessions`   Daftar sesi
  POST     `/events/:id/sessions`   Membuat sesi
  PATCH    `/sessions/:id`          Mengubah sesi
  DELETE   `/sessions/:id`          Mengarsipkan/menghapus sesuai aturan

### 10.4 Participants dan Registrations

  -------------------------------------------------------------------------------------------------
  Method                  Endpoint                                          Fungsi
  ----------------------- ------------------------------------------------- -----------------------
  GET                     `/events/:id/participants`                        Daftar peserta

  POST                    `/events/:id/participants`                        Tambah peserta manual

  PATCH                   `/participants/:id`                               Ubah peserta

  POST                    `/events/:id/participants/import`                 Upload import

  POST                    `/events/:id/participants/import/:jobId/commit`   Konfirmasi import

  GET                     `/events/:id/participants/import/:jobId`          Hasil import

  POST                    `/public/events/:slug/register`                   Registrasi publik

  GET                     `/registrations/:id`                              Detail registrasi
                                                                            terotorisasi

  POST                    `/registrations/:id/cancel`                       Membatalkan registrasi
  -------------------------------------------------------------------------------------------------

### 10.5 QR dan Attendance

  -----------------------------------------------------------------------------------------
  Method                  Endpoint                                  Fungsi
  ----------------------- ----------------------------------------- -----------------------
  GET                     `/registrations/:id/qr`                   Mendapatkan QR untuk
                                                                    pemilik/penyelenggara
                                                                    yang berhak

  POST                    `/attendance/verify`                      Verifikasi token QR

  POST                    `/attendance/manual`                      Check-in manual

  GET                     `/sessions/:id/attendances`               Daftar attendance sesi

  GET                     `/registrations/:id/attendance-history`   Riwayat peserta

  POST                    `/attendances/:id/correction`             Koreksi dengan izin
                                                                    khusus
  -----------------------------------------------------------------------------------------

### 10.6 Reports dan Admin

  Method   Endpoint                                    Fungsi
  -------- ------------------------------------------- -----------------------
  GET      `/events/:id/reports/overview`              Ringkasan event
  GET      `/events/:id/reports/attendance`            Laporan attendance
  GET      `/events/:id/reports/participants/export`   Export peserta
  GET      `/admin/dashboard`                          Statistik platform
  GET      `/admin/users`                              Daftar pengguna
  POST     `/admin/users/:id/approve`                  Approve akun
  POST     `/admin/users/:id/reject`                   Reject akun
  POST     `/admin/users/:id/suspend`                  Suspend akun
  GET      `/admin/organizations`                      Monitoring organisasi
  GET      `/admin/audit-logs`                         Audit log

Semua endpoint harus memiliki schema validation,
authentication/authorization yang sesuai, pagination untuk daftar besar,
dan format error yang konsisten.

------------------------------------------------------------------------

## 11. Contoh Kontrak Verifikasi Attendance

### Request

``` json
{
  "session_id": "uuid-session",
  "qr_token": "opaque-random-token"
}
```

### Response berhasil

``` json
{
  "success": true,
  "data": {
    "status": "checked_in",
    "participant": {
      "name": "Andi",
      "registration_number": "EVT-00001"
    },
    "session": {
      "name": "Opening Session"
    },
    "checked_in_at": "2027-02-12T02:15:00.000Z"
  }
}
```

### Response duplikat

``` json
{
  "success": false,
  "error": {
    "code": "ALREADY_CHECKED_IN",
    "message": "Peserta sudah melakukan check-in pada sesi ini."
  }
}
```

Backend harus memvalidasi token hash, status token, registration, event,
session, waktu check-in dan permission operator. Insert attendance harus
menggunakan transaksi dan unique constraint untuk menangani request
bersamaan.

------------------------------------------------------------------------

## 12. UI/UX Requirements

### 12.1 Design Direction

-   Dashboard modern, bersih dan profesional.
-   TailAdmin menjadi referensi pola layout dan komponen.
-   Font utama: Outfit Variable dari `@fontsource-variable/outfit`.
-   Responsive untuk desktop, tablet dan mobile browser.
-   Sidebar dashboard dengan navigasi sesuai role.
-   Tabel mendukung pencarian, filter, sorting dan pagination.
-   Form memiliki validasi dan pesan error yang jelas.
-   Gunakan status badge konsisten.
-   Halaman scanner harus sederhana, kontras tinggi dan mudah digunakan
    saat event berlangsung.

### 12.2 Halaman Prioritas Desain

1.  Login dan registrasi.
2.  Admin moderation queue.
3.  User dashboard.
4.  Event list dan event form.
5.  Session management.
6.  Participant table dan import wizard.
7.  Registration form publik.
8.  QR ticket peserta.
9.  QR scanner/check-in.
10. Manual verification.
11. Attendance report.

### 12.3 Scanner UX

-   Meminta izin kamera dengan penjelasan.
-   Menampilkan kamera aktif dan panduan posisi QR.
-   Menyediakan pilihan kamera jika browser mendukung.
-   Menampilkan hasil sukses/gagal secara jelas.
-   Memberi indikator loading selama verifikasi.
-   Mencegah pengiriman request berulang selama satu scan sedang
    diproses.
-   Menyediakan input manual sebagai fallback.
-   Tidak menganggap QR valid hanya karena berhasil dibaca kamera.

------------------------------------------------------------------------

## 13. Security, Privacy dan Reliability

### 13.1 Security

-   HTTPS wajib pada deployment produksi.
-   Password hashing menggunakan Argon2id atau bcrypt dengan konfigurasi
    aman.
-   Cookie session harus `HttpOnly`, `Secure` dan `SameSite` sesuai
    arsitektur; jika memakai token, kelola penyimpanan dan refresh
    dengan aman.
-   Rate limiting untuk login, registrasi publik dan endpoint
    verifikasi.
-   Validasi seluruh input di backend.
-   Proteksi SQL injection melalui parameterized query/ORM.
-   Proteksi XSS dan CSRF sesuai mekanisme autentikasi.
-   Upload dibatasi ukuran, MIME type dan ekstensi; jangan mempercayai
    nama file.
-   CORS dibatasi ke origin yang diizinkan.
-   Secret disimpan melalui environment/secret manager, bukan
    repository.
-   Error produksi tidak membocorkan stack trace atau data sensitif.

### 13.2 Privacy

-   Kumpulkan data peserta seminimal mungkin.
-   Tampilkan data peserta hanya kepada role yang memerlukan.
-   Jangan menaruh nama, email atau nomor telepon di QR payload.
-   Sediakan kebijakan privasi dan ketentuan penggunaan.
-   Tentukan retensi data dan proses penghapusan sesuai kewajiban hukum.
-   Batasi data pribadi di log.
-   Export data harus memerlukan permission.

### 13.3 Reliability

-   Gunakan database transaction untuk registrasi dan attendance.
-   Gunakan unique constraint sebagai perlindungan integritas.
-   Terapkan backup PostgreSQL berkala.
-   Uji prosedur restore backup.
-   Gunakan health check endpoint.
-   Log error aplikasi dan proses penting.
-   Monitor penggunaan CPU, memory, disk dan koneksi database.

------------------------------------------------------------------------

## 14. Non-Functional Requirements

  -----------------------------------------------------------------------
  Area                                Persyaratan
  ----------------------------------- -----------------------------------
  Performance                         Halaman dashboard dan daftar umum
                                      ditargetkan responsif pada data
                                      normal; gunakan pagination dan
                                      index

  Scalability                         Modul dapat ditingkatkan tanpa
                                      migrasi ke microservices pada awal

  Availability                        Sediakan monitoring dan backup
                                      untuk produksi

  Compatibility                       Browser modern desktop dan mobile

  Accessibility                       Form, tombol, kontras dan navigasi
                                      keyboard diperhatikan

  Maintainability                     Modular, konsisten, memiliki
                                      automated tests

  Data Integrity                      Constraint database dan transaksi
                                      untuk operasi kritis

  Localization                        Bahasa Indonesia sebagai bahasa
                                      awal; struktur mendukung bahasa
                                      tambahan

  Timezone                            Simpan UTC, tampilkan berdasarkan
                                      timezone event

  Export                              Mendukung dataset besar dengan
                                      proses streaming atau background
                                      job bila diperlukan
  -----------------------------------------------------------------------

Target angka performa dan availability perlu ditetapkan setelah estimasi
kapasitas pengguna serta infrastruktur diketahui.

------------------------------------------------------------------------

## 15. Reporting Definitions

Untuk mencegah perbedaan angka antarhalaman, gunakan definisi metrik
yang konsisten.

  -----------------------------------------------------------------------
  Metrik                              Definisi
  ----------------------------------- -----------------------------------
  Total registrations                 Jumlah registrasi yang memenuhi
                                      filter status

  Confirmed participants              Jumlah registrasi berstatus
                                      confirmed

  Unique attendees                    Jumlah registration unik dengan
                                      minimal satu attendance valid

  Session attendance                  Jumlah attendance valid pada satu
                                      sesi

  Session attendance rate             Attendance sesi dibagi jumlah
                                      registrasi eligible untuk sesi

  Event attendance rate               Peserta unik hadir dibagi
                                      registrasi eligible event

  No-show                             Registrasi eligible yang tidak
                                      memiliki attendance sesuai definisi
                                      laporan
  -----------------------------------------------------------------------

Dashboard harus menjelaskan filter tanggal, status, dan cakupan
organisasi/event yang sedang digunakan.

------------------------------------------------------------------------

## 16. Testing Strategy

### 16.1 Unit Test

-   Validasi status akun.
-   Permission dan tenant scope.
-   Aturan kuota.
-   Pembuatan registration number.
-   Pembuatan dan pencabutan QR token.
-   Attendance eligibility.
-   Perhitungan statistik.

### 16.2 Integration Test

-   Registrasi pengguna dan approval admin.
-   Pembuatan organisasi dan event.
-   Import peserta.
-   Open registration.
-   QR verification.
-   Manual verification.
-   Duplicate check-in.
-   Export laporan.
-   Akses lintas organisasi.

### 16.3 End-to-End Test

Skenario utama:

1.  User mendaftar dan menunggu approval.
2.  Admin menyetujui user.
3.  User membuat organisasi.
4.  User membuat event dengan beberapa sesi.
5.  User menambahkan peserta manual dan bulk.
6.  Peserta lain mendaftar melalui halaman publik.
7.  Sistem menerbitkan QR.
8.  Operator check-in peserta pada sesi pertama.
9.  Operator check-in peserta yang sama pada sesi kedua.
10. Sistem menolak check-in duplikat pada sesi yang sama.
11. Dashboard dan laporan menampilkan data yang benar.
12. User organisasi lain tidak dapat mengakses event tersebut.

------------------------------------------------------------------------

## 17. Acceptance Criteria MVP

  -------------------------------------------------------------------------
  ID                      Kriteria                Hasil yang diharapkan
  ----------------------- ----------------------- -------------------------
  AC-01                   Registrasi user         Akun dibuat dengan status
                                                  pending

  AC-02                   Moderasi admin          Admin dapat
                                                  approve/reject/suspend

  AC-03                   Pembatasan akses        Pending/rejected tidak
                                                  dapat mengelola event

  AC-04                   Organization            User approved dapat
                                                  membuat organisasi

  AC-05                   RBAC                    Akses mengikuti role dan
                                                  permission

  AC-06                   Event                   User berwenang dapat
                                                  membuat dan mengelola
                                                  event

  AC-07                   Visibility              Public/unlisted/private
                                                  berperilaku sesuai aturan

  AC-08                   Sessions                Event dapat memiliki
                                                  banyak sesi

  AC-09                   Manual participant      Peserta dapat ditambahkan
                                                  satu per satu

  AC-10                   Bulk import             Import memiliki preview
                                                  dan laporan error

  AC-11                   Open registration       Pengunjung dapat
                                                  mendaftar melalui halaman
                                                  event

  AC-12                   Capacity                Kuota tidak terlampaui
                                                  akibat request bersamaan

  AC-13                   QR generation           Registrasi eligible
                                                  memiliki QR token unik

  AC-14                   QR security             Token tidak mengekspos
                                                  data pribadi dan dapat
                                                  dicabut

  AC-15                   QR verification         Sistem memverifikasi QR
                                                  melalui backend

  AC-16                   Session attendance      Attendance dicatat per
                                                  sesi

  AC-17                   Duplicate prevention    Check-in kedua pada sesi
                                                  sama ditolak

  AC-18                   Manual verification     Operator dapat mencari
                                                  dan check-in peserta

  AC-19                   Operator permission     Operator hanya dapat
                                                  memverifikasi scope yang
                                                  diizinkan

  AC-20                   User dashboard          Statistik sesuai data
                                                  aktual

  AC-21                   Admin dashboard         Statistik platform
                                                  tersedia

  AC-22                   Reports                 Laporan peserta dan
                                                  attendance dapat diekspor

  AC-23                   Audit                   Aktivitas kritis tercatat

  AC-24                   Tenant isolation        Organisasi tidak dapat
                                                  mengakses data organisasi
                                                  lain
  -------------------------------------------------------------------------

MVP dinyatakan siap rilis setelah seluruh acceptance criteria prioritas
MVP lulus pengujian, tidak ada kerentanan kritis yang diketahui, dan
backup/restore dasar telah diuji.

------------------------------------------------------------------------

## 18. Roadmap Pengembangan

Estimasi berikut bersifat indikatif untuk tim kecil dan perlu
disesuaikan dengan kapasitas tim serta kedalaman desain.

  Fase   Lingkup                                            Estimasi
  ------ -------------------------------------------------- -------------
  0      Finalisasi requirement, UX flow, database design   1 minggu
  1      Project setup, authentication, moderation          1 minggu
  2      Organization, RBAC dan audit dasar                 1 minggu
  3      Event dan session management                       1--2 minggu
  4      Participant management dan bulk import             1--2 minggu
  5      Open/closed registration dan QR generation         1--2 minggu
  6      QR scanner, manual verification dan attendance     1--2 minggu
  7      Dashboard, reports, export dan hardening           1--2 minggu
  8      UAT, bug fixing dan deployment                     1 minggu

Estimasi total sekitar 8--12 minggu, bergantung pada jumlah developer,
kompleksitas import, desain UI dan kebutuhan pengujian.

### Fase Pasca-MVP

1.  Mobile application untuk scanner.
2.  Offline check-in dengan sinkronisasi yang aman.
3.  Notifikasi email dan WhatsApp.
4.  Certificate generator.
5.  Advanced attendance rules.
6.  Integrasi eksternal, webhook dan API key.
7.  Ticketing berbayar jika model bisnis membutuhkannya.

------------------------------------------------------------------------

## 19. Deployment dan Environment

### 19.1 Environment

-   Development.
-   Staging.
-   Production.

Setiap environment harus memiliki konfigurasi dan database terpisah.

### 19.2 Komponen Deployment

-   Frontend build React/Vite disajikan melalui Nginx atau static
    hosting.
-   Express API dijalankan sebagai service Node.js.
-   PostgreSQL sebagai database utama.
-   Object storage untuk poster dan file import jika diperlukan.
-   Reverse proxy HTTPS.
-   Process manager atau systemd untuk menjaga service.
-   Backup database otomatis dan monitoring.

### 19.3 Environment Variables

Contoh variabel (nilai rahasia tidak boleh di-commit):

``` env
NODE_ENV=production
PORT=3000
DATABASE_URL=
APP_URL=
API_URL=
SESSION_SECRET=
QR_TOKEN_SECRET=
STORAGE_DRIVER=
STORAGE_BUCKET=
```

Gunakan secret yang berbeda untuk setiap environment.

------------------------------------------------------------------------

## 20. Risiko dan Mitigasi

  -----------------------------------------------------------------------
  Risiko                  Dampak                  Mitigasi
  ----------------------- ----------------------- -----------------------
  QR dibagikan ke orang   Check-in oleh pihak     Verifikasi identitas
  lain                    yang tidak berhak       tambahan sesuai
                                                  kebutuhan event; QR
                                                  bukan bukti identitas
                                                  absolut

  Double check-in         Data attendance ganda   Unique constraint dan
  bersamaan                                       transaksi

  Kebocoran lintas        Risiko privasi tinggi   Tenant scope backend
  organisasi                                      dan automated negative
                                                  tests

  Import file tidak       Data salah/duplikat     Preview, validasi dan
  konsisten                                       laporan per baris

  Kuota terlampaui        Registrasi melebihi     Transaction/locking
                          kapasitas               atau strategi atomic
                                                  capacity

  Kamera tidak tersedia   Check-in terhambat      Manual verification

  Koneksi internet buruk  Operasional terhambat   Prosedur manual;
                                                  offline mode ditunda
                                                  sampai desain
                                                  sinkronisasi matang

  Statistik berbeda       Keputusan penyelenggara Definisi metrik tunggal
                          salah                   dan query teruji
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 21. Keputusan Produk yang Menjadi Baseline

  Aspek                      Keputusan
  -------------------------- ------------------------------------------------
  Product type               Multi-tenant SaaS
  Registrasi penyelenggara   Gratis dengan admin approval
  Organization               Mendukung banyak organisasi
  Event ownership            Dimiliki organisasi
  Peserta                    Tidak wajib memiliki akun
  Registration               Open dan closed
  Input peserta              Manual dan bulk
  QR                         QR unik per registration
  QR per sesi                Tidak; QR yang sama dipakai untuk seluruh sesi
  Attendance                 Dicatat per sesi
  Verification MVP           Web scanner dan manual
  Mobile                     Future-ready melalui REST API
  Event visibility           Public, unlisted, private
  Dashboard                  User dan admin terpisah
  Reports                    Event dan platform
  Architecture               Modular monolith
  Frontend                   React + Vite + TailwindCSS
  UI reference               TailAdmin
  Font                       `@fontsource-variable/outfit`
  Backend                    Node.js + Express.js
  Database                   PostgreSQL

------------------------------------------------------------------------

## 22. Pertanyaan yang Perlu Diputuskan Sebelum Implementasi

Keputusan berikut tidak menghalangi desain baseline, tetapi perlu
dikonfirmasi sebelum modul terkait selesai dibangun.

1.  **Persetujuan registrasi peserta:** Apakah semua open registration
    otomatis confirmed, atau penyelenggara dapat mengaktifkan approval
    manual per event?
2.  **Identitas peserta:** Apakah email wajib untuk seluruh peserta,
    termasuk peserta yang ditambahkan manual?
3.  **Kapasitas sesi:** Apakah kuota hanya berlaku untuk event, atau
    juga dapat dibatasi per sesi?
4.  **Aturan check-in:** Apakah check-in hanya boleh pada rentang waktu
    sesi, atau operator dapat melakukan override?
5.  **Koreksi attendance:** Role apa yang boleh membatalkan atau
    memperbaiki check-in?
6.  **Notifikasi:** Apakah email konfirmasi dan pengiriman QR perlu
    masuk MVP atau enhancement?
7.  **Sertifikat:** Apakah kehadiran pada sesi tertentu akan menjadi
    syarat sertifikat pada fase berikutnya?

Rekomendasi awal: buat approval peserta, kuota sesi, override check-in
dan notifikasi sebagai konfigurasi yang dapat dikembangkan; jangan
membuatnya menjadi ketergantungan yang memperlambat MVP.

------------------------------------------------------------------------

## 23. Definisi Selesai (Definition of Done)

Sebuah fitur dianggap selesai apabila:

-   Requirement dan acceptance criteria terpenuhi.
-   Validasi frontend dan backend tersedia.
-   Permission dan tenant scope telah diuji.
-   Error dan empty state ditangani.
-   Automated test untuk alur kritis tersedia.
-   Audit log diterapkan untuk aksi sensitif.
-   Dokumentasi API diperbarui.
-   UI responsif dan dapat digunakan pada browser target.
-   Tidak ada bug blocker atau critical yang diketahui.
-   Perubahan database memiliki migration.
-   Fitur telah melewati review dan pengujian staging.

------------------------------------------------------------------------

**Akhir dokumen --- PRD Event Management Platform v1.0**
