# arsip-digital

Web arsip digital untuk sekolah: HTML/CSS/JavaScript biasa + Supabase, tanpa framework dan tanpa build step. Satu kode dipakai banyak sekolah; setiap sekolah punya proyek Supabase dan alamat web sendiri.

Acuan lengkap: [docs/rancangan.md](docs/rancangan.md). Pengaturan database: [docs/pengaturan-supabase.md](docs/pengaturan-supabase.md).

## Menjalankan di komputer

Buka folder ini di VS Code, lalu jalankan **Live Server** (alamat `http://localhost:5500`). Jangan membuka file dengan klik dua kali (`file://`), karena login dan modul JavaScript tidak akan berjalan.

## Nama & logo sekolah

Nama dan logo sekolah **tidak** ditulis di kode. Master Admin mengisinya di aplikasi: **Pengaturan → Profil sekolah** (logo: PNG/JPG/WebP, maks. 1 MB). Bila belum diisi, aplikasi hanya menampilkan "Arsip Digital" dengan ikon bawaan `assets/img/ikon-aplikasi.svg`. Lihat [docs/peluncuran.md](docs/peluncuran.md) langkah 12.

## Tampilan

- **Tema terang/gelap**: bawaan selalu terang; pengguna bisa mengganti lewat tombol bulan/matahari di bagian atas. Pilihan disimpan di perangkat (localStorage `arsip-tema`).
- **Font**: Plus Jakarta Sans (variable, subset latin & latin-ext), disimpan di `assets/fonts/`. Sumber: paket npm `@fontsource-variable/plus-jakarta-sans` 5.3.0. Lisensi: SIL Open Font License 1.1, salinan di [assets/fonts/OFL-plus-jakarta-sans.txt](assets/fonts/OFL-plus-jakarta-sans.txt).
- **Nama role di layar** (kode di database tidak berubah): `operator` = Master Admin, `kepsek` = Admin, `staf` = User. Sifat arsip: kolom `rahasia = true` tampil sebagai **Privat**, selain itu **Umum**. Pemetaannya ada di `assets/js/utils.js` (`labelRole`, `labelSifat`).
- **Teks bantuan** setiap halaman dan halaman Bantuan ada di `assets/js/bantuan-isi.js`.
