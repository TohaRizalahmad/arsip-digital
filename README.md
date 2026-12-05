# Arsip Digital

Aplikasi web untuk menyimpan, mencari, dan menjaga dokumen sekolah di satu tempat: surat masuk dan keluar, SK, data kepegawaian dan kesiswaan, dokumen kurikulum, keuangan, dan lainnya. Setiap dokumen dicatat lengkap (nomor, kategori, tanggal, lokasi dokumen kertas aslinya) dan file digitalnya bisa dilihat atau diunduh sesuai hak pengguna.

Satu kode dipakai oleh banyak sekolah. Setiap sekolah memakai **instalasinya sendiri** (database dan alamat web terpisah), sehingga data antarsekolah tidak pernah tercampur. Nama dan logo sekolah diatur dari dalam aplikasi, bukan ditulis di kode.

- Berbasis web, bisa dibuka di komputer dan HP.
- Tampilan terang/gelap, bahasa Indonesia.
- Tanpa instalasi di komputer pengguna; cukup browser.

---

## Tangkapan layar

Tangkapan layar disimpan di folder [`docs/screenshot/`](docs/screenshot/) dan **hanya memakai data contoh**. Aturan membuatnya ada di [`docs/screenshot/README.md`](docs/screenshot/README.md).

<!--
Aktifkan setelah file gambarnya ada:

| Halaman Masuk | Dashboard |
| --- | --- |
| ![Halaman Masuk](docs/screenshot/masuk.png) | ![Dashboard](docs/screenshot/dashboard.png) |
| **Data Arsip** | **Detail Arsip** |
| ![Data Arsip](docs/screenshot/data-arsip.png) | ![Detail Arsip](docs/screenshot/detail-arsip.png) |
| **Laporan** | **Tampilan HP** |
| ![Laporan](docs/screenshot/laporan.png) | ![Tampilan HP](docs/screenshot/hp.png) |
-->

---

## Peran pengguna

| Peran | Untuk siapa | Ringkasnya |
| --- | --- | --- |
| **Master Admin** | Operator / Tata Usaha | Hak penuh: semua arsip, pengguna, pengaturan, Tempat Sampah |
| **Admin** | Kepala Sekolah / pimpinan | Melihat semua arsip termasuk Privat, menambah arsip, membaca Laporan dan Log |
| **User** | Guru dan staf | Melihat dan menambah arsip Umum, mengubah arsip buatannya sendiri |

Setiap arsip bersifat **Umum** atau **Privat**. Arsip Privat (misalnya data pribadi siswa/guru atau keuangan) hanya bisa dibuka Master Admin dan Admin.

### Hak per peran

| Hak | Master Admin | Admin | User |
| --- | :---: | :---: | :---: |
| Lihat arsip Umum | ✓ | ✓ | ✓ |
| Lihat arsip Privat | ✓ | ✓ | — |
| Tambah arsip + unggah file | ✓ | ✓ | ✓ |
| Ubah arsip | Semua | Buatan sendiri | Buatan sendiri |
| Pratinjau & unduh file | ✓ | ✓ | Kecuali Privat |
| Hapus arsip (ke Tempat Sampah) | ✓ | — | — |
| Pulihkan / hapus permanen | ✓ | — | — |
| Laporan | ✓ | ✓ | — |
| Log Aktivitas | ✓ | Baca saja | — |
| Kelola User | ✓ | — | — |
| Pengumuman | ✓ | — | — |
| Pengaturan sekolah (kategori, lokasi, profil, logo) | ✓ | — | — |
| Laporkan Bug | ✓ | ✓ | ✓ |
| Ganti password sendiri | ✓ | ✓ | ✓ |

## Fitur per menu

| Menu | Isi | Dibuka oleh |
| --- | --- | --- |
| **Masuk** | Login dengan email dan password; tanpa pendaftaran mandiri. Menampilkan nama/logo sekolah dan pengumuman yang dipilih Master Admin. | Semua |
| **Dashboard** | Jumlah arsip, arsip tahun ini, arsip per kategori, arsip terbaru, pemakaian kuota penyimpanan, pengumuman. Angka hanya menghitung arsip yang boleh dilihat peran tersebut. | Semua |
| **Data Arsip** | Daftar arsip dengan pencarian, filter kategori/tahun/sifat, dan halaman bertingkat. Di HP tampil sebagai kartu. | Semua |
| **Tambah / Ubah Arsip** | Form data arsip, unggah file (PDF, JPG, PNG, DOCX, maks. 5 MB), tanda Privat, lokasi dokumen fisik (lemari/rak/box). | Semua (ubah sesuai hak) |
| **Detail Arsip** | Data lengkap, pratinjau file, unduh, dan riwayat perubahan arsip. | Semua (riwayat: Master Admin & Admin) |
| **Laporan** | Rekap per kategori dan per bulan, bisa dicetak/PDF atau diekspor ke Excel. | Master Admin, Admin |
| **Log Aktivitas** | Catatan siapa melakukan apa dan kapan (tambah, ubah, hapus, pulihkan, unduh, login), bisa difilter. | Master Admin, Admin |
| **Kelola User** | Tambah pengguna, ubah peran, nonaktifkan/aktifkan, reset password, lihat login terakhir dan jenis perangkat. | Master Admin |
| **Tempat Sampah** | Arsip yang dihapus; bisa dipulihkan atau dihapus permanen. | Master Admin |
| **Pengumuman** | Buat pengumuman untuk Dashboard dan, bila dipilih, halaman Masuk, dengan jadwal tampil. | Master Admin |
| **Pengaturan** | Kategori & sub-kategori, lokasi fisik, profil sekolah (nama, alamat, logo), pembersihan file sisa unggahan, ganti password. | Master Admin (pengguna lain: ganti password) |
| **Laporkan Bug** | Laporkan masalah aplikasi, boleh dengan foto; Master Admin menandai status perbaikannya. | Semua |
| **Bantuan** | Panduan per halaman sesuai peran dan tanya-jawab. | Semua |

---

## Teknologi

| Bagian | Yang dipakai |
| --- | --- |
| Tampilan | HTML, CSS, dan JavaScript biasa (ES module), tanpa framework dan tanpa build step |
| Database, login, file | [Supabase](https://supabase.com): PostgreSQL, Supabase Auth, Supabase Storage, Edge Functions |
| Library | supabase-js (disimpan di repo, versi dikunci), font Plus Jakarta Sans (OFL) |
| Hosting | GitHub Pages (atau hosting statis lain) dengan domain milik sekolah |
| Pengembangan | VS Code + Live Server |

## Prinsip keamanan

Keamanan dipasang di **database dan server**, bukan hanya di tampilan. Menyembunyikan menu di layar hanya untuk kenyamanan; yang memutuskan boleh atau tidak tetap server.

- **Row Level Security (RLS)** aktif di setiap tabel. Setiap permintaan data diperiksa database menurut sekolah, peran, dan status aktif pengguna, termasuk aturan arsip Privat.
- **Pembatasan per peran** ditegakkan di database dan di fungsi server, sama persis dengan tabel hak di atas.
- **Penyimpanan file privat.** File arsip tidak bisa dibuka lewat alamat publik. Tipe dan ukuran file dibatasi di server dan di form.
- **Link unduhan sementara.** Pratinjau dan unduhan memakai link yang berlaku sangat singkat, dibuat oleh fungsi server setelah hak pengguna diperiksa, dan setiap pembukaan file tercatat.
- **Edge Function** untuk tindakan yang butuh hak admin (mengelola pengguna, membuat link unduhan). Kunci rahasia hanya tersimpan di server, tidak pernah ada di kode atau repo.
- **Log yang tidak bisa diubah.** Log aktivitas diisi otomatis oleh database dan tidak bisa diedit atau dihapus dari aplikasi.
- **Password sementara.** Pengguna baru dan password yang di-reset wajib diganti saat pertama masuk; sebelum diganti, data belum bisa dibuka.
- **Tanpa pendaftaran mandiri.** Akun hanya dibuat Master Admin; satu orang satu akun; pengguna yang keluar dinonaktifkan, bukan dihapus.
- **Hapus bertahap.** Arsip yang dihapus masuk Tempat Sampah dulu; hapus permanen hanya oleh Master Admin.
- **Content Security Policy (CSP)** di setiap halaman: skrip hanya dari situs sendiri, koneksi hanya ke server aplikasi. Teks dari pengguna selalu ditampilkan sebagai teks biasa.
- **Repo publik tanpa rahasia.** Repo ini tidak berisi password, kunci rahasia, maupun data asli sekolah.

**Pengujian.** Sebelum dipakai, setiap peran diuji secara manual dan dengan pemeriksaan otomatis terhadap aturan akses, lalu struktur keamanan database setiap instalasi dicek dengan skrip verifikasi.

---

## Struktur folder

```
arsip-digital/
├── index.html              Halaman Masuk
├── dashboard.html          … satu file HTML per halaman
├── assets/
│   ├── css/                style.css, components.css
│   ├── fonts/              Plus Jakarta Sans + lisensi OFL
│   ├── img/                ikon-aplikasi.svg (ikon bawaan)
│   ├── js/                 kode bersama: koneksi, login, tata letak, data, identitas sekolah
│   │   └── pages/          satu file JS per halaman
│   └── vendor/             supabase-js (versi dikunci) + lisensinya
├── supabase/
│   ├── 01-…17-*.sql        migrasi database berurutan (tabel, RLS, storage, trigger, fungsi)
│   ├── prod-gabungan.sql   semua migrasi dalam satu file, untuk instalasi baru
│   ├── prod-verifikasi.sql pemeriksaan hasil instalasi (hanya membaca)
│   ├── dev-only/           data contoh untuk pengujian (tidak untuk instalasi sekolah)
│   └── functions/          Edge Function: kelola-user, unduh
├── docs/                   rancangan, panduan deploy Edge Function, screenshot
├── tools/                  skrip bantu pengembang (mis. perbarui-preload.py)
├── _config.yml             daftar file yang tidak diterbitkan ke web
└── README.md
```

## Instalasi untuk sekolah baru (ringkas)

Panduan lengkap langkah demi langkah tersedia sebagai **panduan internal pengembang** (tidak dipublikasikan); hubungi pengembang untuk pemasangan. Garis besarnya:

1. Buat proyek Supabase baru untuk sekolah itu dan atur Auth (pendaftaran mandiri dimatikan).
2. Jalankan `supabase/prod-gabungan.sql`, lalu periksa dengan `supabase/prod-verifikasi.sql`.
3. Deploy Edge Function `kelola-user` dan `unduh`, lalu isi daftar alamat web yang diizinkan.
4. Buat dua akun Master Admin pertama.
5. Isi alamat proyek dan *publishable key* di `assets/js/supabase.js`, lalu terbitkan situsnya di domain sekolah.
6. Uji akhir, atur jadwal backup, dan isi nama serta logo sekolah.

Untuk mencoba di komputer: buka folder ini di VS Code dan jalankan **Live Server** (`http://localhost:5500`). Jangan membuka file dengan klik dua kali (`file://`).

## Mengganti nama & logo sekolah

Tidak perlu mengubah kode. Master Admin membuka **Pengaturan → Profil sekolah**:

- **Nama sekolah** tampil di halaman Masuk, sidebar, judul tab, footer, judul Laporan, dan ekspor Excel. Bila dikosongkan, yang tampil hanya "Arsip Digital".
- **Logo**: PNG, JPG, atau WebP, maksimal 1 MB (sebaiknya persegi, minimal 256 × 256 piksel). Tampil di halaman Masuk, sidebar, dan ikon tab. Tombol **Hapus logo** mengembalikan ikon bawaan.

## Batasan paket gratis Supabase

Aplikasi bisa berjalan di paket Free Supabase, dengan batasan layanan berikut (cek angka terbaru di situs Supabase):

- Ruang database sekitar **500 MB** dan penyimpanan file sekitar **1 GB** per proyek.
- Proyek **dijeda otomatis** bila tidak dipakai sekitar satu minggu; perlu diaktifkan lagi dari dashboard.
- **Tidak ada backup harian yang bisa diunduh**, jadi sekolah wajib membuat backup sendiri secara rutin (jadwal backup disertakan saat pemasangan).
- Kuota lalu lintas data dan pemanggilan fungsi bulanan terbatas.

Untuk arsip yang dipakai sungguhan setiap hari, paket berbayar (Pro) dianjurkan karena backup otomatis dan proyek tidak dijeda.

## Tampilan

- **Tema terang/gelap**: bawaan terang; pengguna bisa mengganti lewat tombol di bagian atas. Pilihan disimpan di perangkat.
- **Nama peran di layar**: kode di database `operator` = Master Admin, `kepsek` = Admin, `staf` = User. Kolom `rahasia = true` tampil sebagai **Privat**.
- **Teks bantuan** setiap halaman ada di `assets/js/bantuan-isi.js`.

---

## Hak cipta & kontak

© 2026 **Toha Rizal Ahmad**. Hak cipta dilindungi.

Kode ini dapat dibaca secara publik, tetapi pemakaian, penyalinan, atau pemasangan untuk sekolah/lembaga lain memerlukan izin dari pengembang. Library pihak ketiga tetap mengikuti lisensinya masing-masing (lihat `assets/vendor/supabase-js-LICENSE` dan `assets/fonts/OFL-plus-jakarta-sans.txt`).

**Pengembang:** Toha Rizal Ahmad, GitHub [@TohaRizalahmad](https://github.com/TohaRizalahmad).

Menemukan masalah keamanan? Mohon **jangan** membukanya sebagai issue publik; hubungi pengembang secara langsung.
