# arsip-digital

Web arsip digital SMK Al Falah Rumbia: HTML/CSS/JavaScript biasa + Supabase, tanpa framework dan tanpa build step.

Acuan lengkap: [docs/rancangan.md](docs/rancangan.md). Pengaturan database: [docs/pengaturan-supabase.md](docs/pengaturan-supabase.md).

## Menjalankan di komputer

Buka folder ini di VS Code, lalu jalankan **Live Server** (alamat `http://localhost:5500`). Jangan membuka file dengan klik dua kali (`file://`), karena login dan modul JavaScript tidak akan berjalan.

## Mengganti logo sekolah

Logo dipakai di sidebar, halaman login, halaman Pengaturan, dan ikon tab browser. Semuanya membaca **satu file**:

```
assets/img/logo-smk.png
```

Cara mengganti:

1. Siapkan logo dalam format **PNG**, bentuk **persegi** (lebar = tinggi), minimal **256 × 256 piksel**. Latar transparan dianjurkan supaya rapi di tampilan terang maupun gelap.
2. Beri nama persis `logo-smk.png`, lalu timpa file lama di `assets/img/`.
3. Commit dan push. Setelah GitHub Pages selesai memperbarui, muat ulang halaman (Ctrl+F5) supaya logo baru tampil.

Jangan memakai logo dari alamat web lain (CDN/tautan gambar): aturan keamanan halaman (CSP) hanya mengizinkan gambar dari repo ini.

## Tampilan

- **Tema terang/gelap**: bawaan selalu terang; pengguna bisa mengganti lewat tombol bulan/matahari di bagian atas. Pilihan disimpan di perangkat (localStorage `arsip-tema`).
- **Font**: Plus Jakarta Sans (variable, subset latin & latin-ext), disimpan di `assets/fonts/`. Sumber: paket npm `@fontsource-variable/plus-jakarta-sans` 5.3.0. Lisensi: SIL Open Font License 1.1, salinan di [assets/fonts/OFL-plus-jakarta-sans.txt](assets/fonts/OFL-plus-jakarta-sans.txt).
- **Nama role di layar** (kode di database tidak berubah): `operator` = Master Admin, `kepsek` = Admin, `staf` = User. Sifat arsip: kolom `rahasia = true` tampil sebagai **Privat**, selain itu **Umum**. Pemetaannya ada di `assets/js/utils.js` (`labelRole`, `labelSifat`).
- **Teks bantuan** setiap halaman dan halaman Bantuan ada di `assets/js/bantuan-isi.js`.
