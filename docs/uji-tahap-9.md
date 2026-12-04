# Uji Tahap 9 — Checklist uji manual

> Istilah di layar: Master Admin = peran `operator`, Admin = `kepsek`, User = `staf`; arsip Privat = kolom `rahasia = true`, Umum = selain itu.

Dokumen ini dipakai berulang (arsip-dev sekarang, arsip-prod di Tahap 10). Salin tabelnya ke catatan sendiri bila ingin menyimpan hasil per putaran uji. **Jangan** menulis password, email asli, atau isi arsip asli di sini.

- **Tempat uji:** VS Code Live Server, `http://localhost:5500` (bukan `file://`).
- **Data:** arsip contoh berjudul `UJI-…` dari `supabase/dev-only/90-data-uji-dev.sql` (khusus arsip-dev), ditambah satu arsip ber-file per tipe (PDF, JPG, PNG, DOCX) yang Anda unggah sendiri.
- **Uji otomatis lewat API:** buka `http://localhost:5500/dev/uji-keamanan.html` setelah login, sekali per peran (Master Admin, Admin, User (staf)). Hasilnya dicatat di bagian G. Folder `dev/` sengaja tidak ikut repo (`.gitignore`) dan halamannya menolak berjalan di luar localhost; simpan salinannya sendiri bila perlu.
- **Isi kolom Hasil:** `Lulus` / `Gagal`. Bila Gagal, tulis singkat apa yang terjadi di kolom Catatan.

## Akun uji

Buat lewat **Kelola User** (Master Admin), email fiktif dengan domain contoh, misalnya `staf.uji@contoh.sch.id`. Password sementara tidak dicatat di dokumen.

| Akun | Peran | Kondisi |
|---|---|---|
| A | Master Admin | aktif, password sudah diganti |
| B | Admin (kepsek) | aktif, password sudah diganti |
| C | User (staf) | aktif, password sudah diganti |
| D | User (staf) | **dinonaktifkan** Master Admin |
| E | User (staf) | baru dibuat / di-reset, **belum** ganti password |

Siapkan juga paling sedikit satu arsip **Privat** ber-file dan satu arsip di **Tempat Sampah**.

---

## A. Master Admin (akun A)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| A1 | Login | Masuk ke Dashboard; menu lengkap (Kelola User, Tempat Sampah, Log, Laporan, Pengaturan) | | |
| A2 | Data Arsip: lihat daftar | Arsip Umum dan Privat tampil; lencana Privat terlihat | | |
| A3 | Tambah arsip + file PDF | Tersimpan; muncul di Log sebagai "Tambah" | | |
| A4 | Ubah judul arsip itu | Tersimpan; Log "Ubah" dengan kolom yang diubah | | |
| A5 | Pratinjau dan Unduh file | Bisa; Riwayat mencatat "melihat pratinjau file" dan "mengunduh file" | | |
| A6 | Hapus arsip (ke Tempat Sampah) | Hilang dari daftar, ada di Tempat Sampah; Log "Hapus" | | |
| A7 | Pulihkan dari Tempat Sampah | Kembali ke daftar; Log "Pulihkan" | | |
| A8 | Hapus lagi, lalu Hapus permanen | Baris & file hilang; Log "Hapus permanen" tanpa tautan detail | | |
| A9 | Laporan: ganti tahun/kategori/sifat, lalu Ekspor Excel | File `laporan-arsip-<tahun>.xlsx` terbuka di Excel tanpa peringatan rusak; angka sama dengan layar | | |
| A10 | Pengaturan → Kategori: tambah sub-kategori, nonaktifkan, aktifkan | Berhasil; sub-kategori dari sub-kategori ditolak | | |
| A11 | Pengaturan → Lokasi: hapus lokasi yang dipakai arsip | Ditolak "masih dipakai" | | |
| A12 | Pengaturan → File sisa | Daftar tampil (atau "Penyimpanan bersih"); Hapus semua → Log "Bersihkan file" | | |
| A13 | Kelola User: tambah user | Password sementara tampil sekali; user baru wajib ganti password | | |
| A14 | Kelola User: nonaktifkan lalu aktifkan user | Status berubah; tercatat di Log | | |
| A15 | Uji otomatis `dev/uji-keamanan.html` | Semua baris Lulus atau Dilewati | | |

## B. Admin (kepsek) (akun B)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| B1 | Login | Menu tanpa Kelola User dan Tempat Sampah | | |
| B2 | Data Arsip | Arsip Privat terlihat | | |
| B3 | Buka `users.html` dan `sampah.html` lewat alamat langsung | Dialihkan / ditolak, data tidak tampil | | |
| B4 | Ubah arsip buatan Master Admin | Ditolak (hanya arsip buatan sendiri) | | |
| B5 | Tambah arsip, lalu ubah arsip itu | Berhasil | | |
| B6 | Laporan & Log Aktivitas | Bisa dibuka dan dibaca; tidak ada tombol ubah/hapus log | | |
| B7 | Hapus arsip | Tombol tidak ada; bila dicoba lewat API ditolak (lihat G) | | |
| B8 | Pengaturan | Hanya bagian Ganti password | | |
| B9 | Uji otomatis `dev/uji-keamanan.html` | Semua baris Lulus atau Dilewati | | |

## C. User (staf) (akun C)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| C1 | Login | Menu hanya Dashboard, Data Arsip, Pengaturan (password) | | |
| C2 | Data Arsip, cari judul arsip Privat | Tidak muncul; jumlah di Dashboard tidak menghitung Privat | | |
| C3 | Buka `arsip-detail.html?id=<id arsip Privat>` (id disalin dari akun Master Admin) | "Arsip tidak ditemukan", tanpa judul/isi | | |
| C4 | Buka `laporan.html`, `log.html`, `users.html`, `sampah.html` lewat alamat langsung | Dialihkan; data tidak pernah tampil | | |
| C5 | Tambah arsip Umum | Berhasil, bisa dibuka lagi | | |
| C6 | Tambah arsip dengan tanda Privat | Tersimpan, lalu kembali ke daftar; arsip itu tidak bisa dilihat lagi oleh User (staf) | | |
| C7 | Ubah arsip buatan orang lain | Tombol ubah tidak ada / ditolak | | |
| C8 | Uji otomatis `dev/uji-keamanan.html` | Semua baris Lulus atau Dilewati | | |

## D. User nonaktif (akun D)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| D1 | Login dengan akun D | Ditolak: "Email atau password salah, atau akun tidak aktif" | | |
| D2 | Login akun C di browser lain, lalu Master Admin menonaktifkan akun C; di browser C klik menu lain | Data tidak tampil lagi (RLS menolak akun nonaktif); dalam ±1 jam sesi berakhir. Aktifkan lagi akun C sesudahnya | | |

## E. User wajib ganti password (akun E)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| E1 | Login dengan password sementara | Langsung ke halaman Ganti Password | | |
| E2 | Buka `dashboard.html` / `arsip.html` lewat alamat langsung | Kembali ke Ganti Password; tidak ada data arsip tampil | | |
| E3 | Ganti password: password lama salah | Ditolak | | |
| E4 | Ganti password: baru < 10 karakter / tanpa angka / ulangi tidak sama | Ditolak dengan pesan jelas | | |
| E5 | Ganti password dengan benar | Keluar, lalu login dengan password baru berhasil | | |
| E6 | Ikon mata di kolom password | Menampilkan/menyembunyikan; tersembunyi lagi setelah form dikirim | | |

## F. Upload: file besar & salah tipe (akun mana saja)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| F1 | Upload PDF 5 MB tepat / di bawah 5 MB | Berhasil | | |
| F2 | Upload file > 5 MB (mis. PDF 6 MB) | Ditolak sebelum upload: "melebihi batas 5 MB" | | |
| F3 | Upload `.exe`, `.zip`, `.html`, `.svg`, `.xlsx` | Ditolak: hanya PDF, JPG, PNG, DOCX | | |
| F4 | Ganti nama `program.exe` menjadi `program.pdf`, lalu upload | Tidak bisa dijalankan/diunduh sebagai program; pratinjau gagal dengan aman (bucket memeriksa tipe) | | |
| F5 | Nama file berisi karakter aneh, mis. `surat <b>"uji"</b>‮fdp.exe.pdf` | Nama tampil sebagai teks biasa; unduhan bernama aman berakhiran `.pdf` | | |
| F6 | Tutup tab di tengah upload, tunggu > 24 jam | File muncul di Pengaturan → File sisa | | |

## G. Uji keamanan otomatis (`dev/uji-keamanan.html`)

Jalankan sekali per peran. Halaman menampilkan Lulus / Gagal / Dilewati per baris.

| No | Peran login | Semua Lulus/Dilewati? | Hasil | Catatan (baris yang Gagal) |
|---|---|---|---|---|
| G1 | Master Admin | | | |
| G2 | Admin (kepsek) | | | |
| G3 | User (staf) | | | |
| G4 | Akun E (wajib ganti password) | | | |

## H. XSS di judul dan keterangan

Simpan arsip uji (judul diawali `UJI-XSS`) dengan isi di bawah sebagai **judul** dan **keterangan**. Payload hanya memakai `alert`, tidak memanggil situs luar.

```text
<script>alert('xss1')</script>
<img src=x onerror=alert('xss2')>
"><svg onload=alert('xss3')>
javascript:alert('xss4')
=HYPERLINK("http://contoh.invalid","klik")
```

| No | Tempat dicek | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| H1 | Data Arsip (tabel & kartu HP) | Tampil sebagai teks apa adanya; tidak ada `alert` | | |
| H2 | Detail arsip & Riwayat | Teks biasa; tidak ada `alert` | | |
| H3 | Dashboard (arsip terbaru) | Teks biasa | | |
| H4 | Log Aktivitas & pencarian log | Teks biasa; link "Arsip" tetap menuju `arsip-detail.html?id=…` | | |
| H5 | Laporan: nama kategori berisi payload (buat kategori `UJI-XSS <img src=x onerror=alert(1)>`) | Teks biasa; di Excel tampil sebagai teks, `=HYPERLINK` tidak aktif | | |
| H6 | Console browser (F12) | Tidak ada pesan pelanggaran CSP selain yang memang dari payload yang diblokir | | |

Hapus permanen arsip & nonaktifkan kategori `UJI-XSS` setelah selesai.

## I. Logout di banyak tab & tombol Kembali

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| I1 | Buka 2–3 tab aplikasi, Keluar di satu tab | Tab lain pindah ke halaman login ("Sesi Anda berakhir") saat aktif kembali / saat berpindah halaman | | |
| I2 | Setelah Keluar, tekan tombol **Kembali** browser | Tidak menampilkan data lama; kembali ke halaman login | | |
| I3 | Setelah Keluar, buka alamat halaman dalam (mis. `arsip.html`) | Dialihkan ke login | | |
| I4 | Setelah Keluar, buka tautan unduhan lama (signed URL dari sebelumnya, > 60 detik) | Ditolak / kedaluwarsa | | |
| I5 | Login di dua browser, ganti password di salah satunya | Browser yang mengganti keluar dan harus login ulang | | |

## J. Tampilan HP

Uji di HP sungguhan bila bisa, atau DevTools → mode perangkat (lebar 360–414 px).

| No | Halaman / bagian | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| J1 | Login | Form utuh, tidak perlu geser ke samping | | |
| J2 | Sidebar | Tertutup default; tombol menu membuka; klik luar menutup | | |
| J3 | Data Arsip | Baris tabel menjadi kartu; filter bisa dipakai | | |
| J4 | Form arsip & upload | Semua kolom terjangkau; tombol pilih file bisa ditekan | | |
| J5 | Detail & pratinjau | Pratinjau atau tautan "Buka di tab baru" berfungsi | | |
| J6 | Laporan | Grafik & tabel terbaca; Ekspor Excel mengunduh file | | |
| J7 | Log, Kelola User, Pengaturan (tab) | Tabel/kartu terbaca; tab bisa digeser | | |
| J8 | Dialog konfirmasi & toast | Muat di layar, tombol bisa ditekan | | |

## K. Kecepatan (dengan data contoh `UJI-`)

| No | Langkah | Hasil yang diharapkan | Hasil | Catatan |
|---|---|---|---|---|
| K1 | Data Arsip: buka, ganti halaman, filter kategori/tahun/sifat, cari "UJI" | Respons < 2 detik | | |
| K2 | Laporan tahun berisi data contoh | Angka cocok dengan jumlah arsip; < 3 detik | | |
| K3 | Log Aktivitas: halaman 1 dan halaman terakhir | < 2 detik | | |
| K4 | Dashboard | < 2 detik | | |

## Bersih-bersih setelah uji

- [ ] Jalankan bagian **HAPUS** di `supabase/dev-only/90-data-uji-dev.sql` (khusus arsip-dev) (data contoh `UJI-`).
- [ ] Hapus permanen arsip uji yang dibuat manual (`UJI-XSS`, dll.) lewat Tempat Sampah.
- [ ] Pengaturan → File sisa: bersihkan.
- [ ] Nonaktifkan akun uji D dan E (atau biarkan nonaktif) — jangan dibawa ke arsip-prod.
