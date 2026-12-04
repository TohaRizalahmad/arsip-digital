# Rancangan Web Arsip Digital SMK Al Falah

4 Desember 2026 · Toha Rizal Ahmad

## Ringkasan proyek

Web Arsip Digital menyimpan, mencari, dan mengamankan dokumen SMK Al Falah Rumbia di satu tempat, dan dirancang agar SMP serta Yayasan bisa bergabung nanti tanpa membongkar database.

| Aspek | Keputusan |
| --- | --- |
| Lembaga | SMK Al Falah Rumbia dulu; SMP dan Yayasan menyusul (database multi-unit sejak awal) |
| Pengguna | Maksimal sekitar 10 orang, satu orang satu akun |
| Peran | Operator, Kepala Sekolah, Staf |
| Tampilan | HTML + CSS + JavaScript biasa (tanpa framework), acuan tampilan E-ARSIP: sidebar gelap, tema biru-ungu |
| Database, login, file | Supabase paket Free: PostgreSQL, Supabase Auth, Supabase Storage (bucket private) |
| Hosting | GitHub Pages, repo `TohaRizalahmad/arsip-digital` (public) |
| Editor | VS Code + Live Server untuk tes lokal |

Batas paket Free yang memengaruhi rancangan: database 500 MB, file 1 GB, tanpa backup otomatis, dan proyek dijeda bila tidak dipakai sekitar seminggu.

## Peran & hak akses

Operator memegang hak penuh; Kepala Sekolah bisa melihat semua dan menambah arsip; Staf bekerja terbatas dan tidak bisa membuka arsip Rahasia. Hanya Operator yang boleh menghapus.

| Hak akses | Operator | Kepala Sekolah | Staf |
| --- | --- | --- | --- |
| Lihat arsip biasa | Ya | Ya | Ya |
| Lihat arsip Rahasia | Ya | Ya | Tidak |
| Tambah arsip + upload | Ya | Ya | Ya |
| Edit arsip | Semua | Buatannya sendiri | Buatannya sendiri |
| Hapus arsip (ke tempat sampah) | Ya | Tidak | Tidak |
| Pulihkan / hapus permanen | Ya | Tidak | Tidak |
| Unduh file | Ya | Ya | Ya, kecuali Rahasia |
| Laporan | Ya | Ya | Tidak |
| Kelola User | Ya | Tidak | Tidak |
| Log Aktivitas | Ya | Lihat saja | Tidak |
| Pengaturan (kategori, lokasi fisik, unit) | Ya | Tidak | Tidak |

Aturan akun: minimal 2 akun Operator (misalnya operator dan kepala TU), tidak ada akun bersama, dan user yang keluar dinonaktifkan, bukan dihapus.

## Menu & halaman

Web terdiri dari 10 halaman; menu di sidebar tampil sesuai peran, tetapi pengaman sebenarnya tetap aturan RLS di database.

| Halaman | Isi utama | Dibuka oleh |
| --- | --- | --- |
| Login | Email + password, pesan salah login, tanpa tombol daftar | Semua |
| Dashboard | Jumlah arsip total, per kategori, arsip terbaru, sisa kuota penyimpanan | Semua |
| Data Arsip | Tabel arsip, pencarian, filter kategori/tahun/Rahasia, paginasi | Semua |
| Tambah / Edit Arsip | Form data arsip, upload file (PDF/JPG/PNG/DOCX, maks 5 MB), tanda Rahasia, lokasi fisik | Semua (edit sesuai hak) |
| Detail Arsip | Data lengkap, pratinjau file, tombol unduh, riwayat perubahan | Semua |
| Laporan | Rekap per kategori dan per bulan/tahun, ekspor Excel/PDF | Operator, Kepala Sekolah |
| Kelola User | Tambah user, ubah peran, nonaktifkan, reset password | Operator |
| Log Aktivitas | Siapa melakukan apa dan kapan, bisa difilter | Operator, Kepala Sekolah |
| Tempat Sampah | Arsip yang dihapus, pulihkan atau hapus permanen | Operator |
| Pengaturan | Kategori & sub-kategori, lokasi lemari/rak/box, profil unit, ganti password sendiri | Operator (ganti password: semua) |

## Kategori arsip

Awalnya ada 9 kategori dengan sub-kategori; Operator bisa menambah, mengubah, atau menonaktifkannya di Pengaturan, dan kategori tambahan akan dibahas lagi nanti.

| Kategori | Sub-kategori | Sering Rahasia? |
| --- | --- | --- |
| Persuratan | Surat masuk, surat keluar, undangan, surat edaran, nota dinas | Jarang |
| Kelembagaan | SK pendirian/izin operasional, akreditasi, profil sekolah, Renstra/RKS, MoU, akta yayasan | Jarang |
| Kepegawaian (GTK) | SK pengangkatan/mutasi, data guru & tendik, sertifikat pendidik, SKP, surat tugas | Ya |
| Kesiswaan | Data PPDB, buku induk, mutasi siswa, prestasi, beasiswa/PIP, tata tertib & pelanggaran | Ya |
| Kurikulum | KOSP, jadwal pelajaran, perangkat ajar, nilai & rapor, asesmen, ijazah/SKL | Sebagian |
| Hubin | PKL/Prakerin, MoU DU/DI, uji kompetensi (UKK), sertifikasi/LSP, alumni & BKK | Jarang |
| Sarana & Prasarana | Inventaris, berita acara serah terima, pemeliharaan, bukti pengadaan | Jarang |
| Keuangan | RKAS, BOS (laporan & SPJ), bukti kas, laporan pertanggungjawaban, SPP | Ya |
| Rapat & Kegiatan | Notulen rapat, laporan kegiatan, dokumentasi foto, proposal kegiatan | Jarang |

Tanda **Rahasia** dipilih per arsip saat upload, bukan per kategori, sehingga misalnya surat keluar biasa tetap terbuka untuk Staf.

## Struktur database

Database memakai 7 tabel; setiap arsip, user, kategori, dan lokasi menyimpan `unit_id`, sehingga SMP dan Yayasan cukup ditambahkan sebagai baris baru di tabel `unit`.

| Tabel | Kolom utama | Keterangan |
| --- | --- | --- |
| `unit` | id, nama, jenjang (SMK/SMP/Yayasan), alamat, logo | Isi awal: SMK Al Falah Rumbia |
| `profiles` | id (= id login Supabase), unit_id, nama_lengkap, jabatan, peran (operator/kepsek/staf), aktif, dibuat_pada | Dibuat otomatis saat user baru dibuat |
| `kategori` | id, unit_id, nama, induk_id (kosong = kategori utama), aktif, urutan | Dua tingkat: kategori → sub-kategori |
| `lokasi_fisik` | id, unit_id, lemari, rak, box, keterangan | Tempat dokumen kertas aslinya disimpan |
| `arsip` | id, unit_id, nomor_arsip, judul, kategori_id, tanggal_dokumen, tahun, asal/tujuan, keterangan, rahasia, lokasi_id, file_path, file_nama, file_ukuran, file_tipe, dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada, dihapus_pada, dihapus_oleh | `dihapus_pada` terisi = ada di Tempat Sampah |
| `log_aktivitas` | id, unit_id, user_id, aksi (tambah/ubah/hapus/pulihkan/unduh/login), tabel, data_id, detail, waktu | Diisi trigger database, tidak bisa diubah dari web |
| `pengaturan` | unit_id, maks_ukuran_file, tipe_file_diizinkan, format_nomor_arsip | Satu baris per unit |

File disimpan di bucket private `arsip` dengan pola alamat `unit_id/tahun/uuid-acak.ext`, sehingga aturan akses file bisa dibatasi per unit. (Diubah di Tahap 5: semula `id-arsip`, tetapi file diunggah sebelum baris arsip dibuat, jadi nama file memakai uuid acak dari front-end.)

## Alur kerja

**Menyimpan:** Login sesuai peran → isi form + pilih file → cek file valid (PDF/JPG/PNG/DOCX, maks 5 MB)? Tidak: perbaiki file. Ya → upload ke bucket private → simpan data + catat Log.

**Menemukan:** Cari dan filter Data Arsip → buka detail arsip → boleh lihat? Tidak: ditolak (arsip Rahasia tidak untuk Staf). Ya → unduh lewat signed URL → unduhan masuk Log.

**Menghapus (khusus Operator):** Operator hapus arsip → masuk Tempat Sampah → pulihkan? Ya: kembali ke Data Arsip. Tidak: hapus permanen file + data.

Setiap tambah, ubah, hapus, pulihkan, dan unduh tercatat di Log Aktivitas. User baru dibuat Operator lewat menu Kelola User, lalu user login dengan password sementara dan wajib menggantinya.

## Keamanan

Semua pengaman dipasang di database dan storage sebelum tampilan dibuat; menyembunyikan menu di layar hanya untuk kenyamanan, bukan pengaman.

| Area | Aturan | Risiko bila terlewat |
| --- | --- | --- |
| Kunci Supabase | Hanya anon key di front-end; service_role key hanya sebagai secret di Edge Function, tidak pernah di kode, GitHub, atau chat AI | Siapa pun bisa membaca dan menghapus seluruh data |
| RLS tabel | Aktif di semua tabel; setiap aturan memeriksa unit_id, peran, dan status aktif user | Data bisa diambil langsung lewat anon key tanpa login |
| Arsip Rahasia | RLS menolak Staf membaca baris dan file yang bertanda Rahasia | Data pribadi siswa/guru dan keuangan bocor ke Staf |
| Pendaftaran | Sign up umum dimatikan; user hanya dibuat Operator | Orang luar bisa membuat akun sendiri |
| Kelola User | Lewat Edge Function yang memeriksa peran Operator | Staf bisa menaikkan perannya sendiri |
| Storage | Bucket private, maks 5 MB, hanya PDF/JPG/PNG/DOCX, dibuka lewat signed URL berumur beberapa menit | File bisa disebar atau file berbahaya diunggah |
| Akun | Password kuat, minimal 2 Operator, tanpa akun bersama, user keluar dinonaktifkan | Terkunci dari sistem atau log tidak bisa dipercaya |
| Log | Diisi trigger database, tidak bisa diedit atau dihapus dari web | Jejak perubahan bisa dimanipulasi |
| Hapus | Hapus = pindah ke Tempat Sampah; hapus permanen hanya Operator | Arsip hilang karena salah klik |
| Backup | Ekspor database dan file secara rutin (misalnya tiap bulan), karena paket Free tanpa backup otomatis | Data hilang bila proyek bermasalah |
| Repo GitHub | Repo public: tanpa password, kunci rahasia, atau data asli; `.gitignore` dipasang sejak awal | Rahasia terbaca publik |
| Masa uji | Hanya data contoh sampai uji coba keamanan lulus; akun tes dihapus sebelum dipakai sungguhan | Data asli terekspos saat masih ada celah |

## Struktur file proyek

Satu halaman = satu file HTML; kode bersama (koneksi, cek login, sidebar) ditulis sekali di `assets/js`, dan semua perintah SQL disimpan berurutan di folder `supabase/`.

```
arsip-digital/
├── index.html            Login
├── dashboard.html
├── arsip.html            Data Arsip
├── arsip-form.html       Tambah / Edit
├── arsip-detail.html
├── laporan.html
├── users.html            Kelola User
├── log.html
├── sampah.html           Tempat Sampah
├── pengaturan.html
├── assets/
│   ├── css/  style.css, components.css
│   ├── js/   supabase.js, auth.js, layout.js, utils.js
│   │   └── pages/  satu file JS per halaman
│   └── img/  logo.png
├── supabase/
│   ├── 01-tabel.sql
│   ├── 02-rls.sql
│   ├── 03-storage.sql
│   ├── 04-trigger.sql
│   ├── 05-data-awal.sql
│   └── functions/kelola-user/
├── docs/rancangan.md
├── .gitignore
├── CLAUDE.md
└── README.md
```

## Tahapan pengerjaan

Rancangan ini menyelesaikan Tahap 1; keamanan database (Tahap 4–5) dikerjakan sebelum tampilan dibuat.

- [x] Tahap 1 — Rancangan (dokumen ini) dan repo GitHub `arsip-digital`
- [ ] Tahap 2 — Akun Supabase, proyek region Singapore (arsip-dev untuk uji, arsip-prod untuk dipakai), `.gitignore`
- [ ] Tahap 3 — Tabel database sesuai bagian Struktur database
- [ ] Tahap 4 — Login: matikan sign up, trigger `profiles`, Edge Function Kelola User
- [ ] Tahap 5 — RLS semua tabel, bucket private, batas ukuran & tipe file
- [ ] Tahap 6 — Tampilan 10 halaman (HTML/CSS/JS)
- [ ] Tahap 7 — Sambungkan ke Supabase: CRUD, upload, cari, filter, paginasi
- [ ] Tahap 8 — Log otomatis, Tempat Sampah, Laporan + ekspor
- [ ] Tahap 9 — Uji tiap peran, uji "coba bobol", tampilan HP
- [ ] Tahap 10 — GitHub Pages, URL di Supabase Auth, akun asli, pelatihan staf, jadwal backup

**Catatan untuk Tahap 7–8** (dicatat saat Tahap 6)

- ✅ **Edge Function khusus unduh** (dibuat di Tahap 7c dengan nama `unduh`, policy baca storage diperketat di `07-unduh.sql`): front-end tidak membuat signed URL sendiri. Function memeriksa hak user lewat RLS (query arsip memakai JWT user), membuat signed URL berumur pendek (±60 detik) dengan service_role, lalu mencatat aksi `unduh` di Log dengan pelaku yang benar. Setelah itu, hak `select` file di storage untuk `authenticated` bisa diperketat agar link tidak bisa dibuat langsung dari browser.
- **Pembersihan file sisa upload (Operator)**: daftar file di bucket `arsip` unit sendiri yang tidak dipakai arsip mana pun (status `kosong`), lebih tua dari 24 jam, dengan tombol hapus. Policy hapus untuk Operator sudah ada di `03-storage.sql`.
- ✅ **Log aksi Kelola User** (Tahap 7d: `kelola-user` mencatat tambah/ubah/nonaktifkan/aktifkan/reset-password ke `log_aktivitas`, tabel `profiles`, tanpa password): perubahan lewat Edge Function berjalan sebagai service_role, jadi pelakunya dicatat oleh Edge Function itu sendiri (bukan trigger biasa).
- ✅ **Kuota penyimpanan di Dashboard** (Tahap 7d: fungsi `ringkasan_penyimpanan()` di `08-dashboard.sql`): Staf tidak bisa menjumlah ukuran file Rahasia lewat RLS, jadi angka kuota diambil dari fungsi/view khusus yang hanya mengembalikan total.
- ✅ **Mode demo dihapus** (Tahap 7a): bar pengganti peran, login demo, dan `data-contoh.js` dibuang; peran dibaca dari tabel `profiles` setiap halaman dimuat.
- ✅ **CSP** (Tahap 7a): `connect-src` = `'self'` + domain proyek Supabase. Supabase JS disimpan di `assets/vendor/` (versi dikunci, hash dicek), jadi `script-src` tetap `'self'` tanpa CDN.

**Catatan ke depan**

- Kategori tambahan dibahas lagi setelah web mulai dipakai.
- SMP dan Yayasan bergabung dengan menambah baris `unit` dan Operator masing-masing; peran Admin Yayasan yang melihat semua unit bisa ditambahkan saat itu.
- Kuota file 1 GB cukup untuk SMK; saat 3 unit bergabung, perketat kompres PDF atau pertimbangkan paket Pro.
