# CLAUDE.md — Arsip Digital SMK Al Falah

Baca `docs/rancangan.md` sebelum mengerjakan apa pun. Dokumen itu adalah acuan utama (peran, menu, database, keamanan, tahapan).

## Tentang proyek
- Web arsip digital untuk SMK Al Falah Rumbia; nanti juga SMP dan Yayasan (database multi-unit, kolom `unit_id`).
- Front-end: HTML + CSS + JavaScript biasa, TANPA framework dan TANPA build step. Supabase JS 2.120.0 disimpan di repo (`assets/vendor/`, file UMD dari registry npm, hash dicek) dan dimuat dengan `<script>` biasa sebelum modul halaman; tidak memakai CDN supaya CSP `script-src` cukup `'self'`. CSP `connect-src` hanya `'self'` + domain proyek Supabase.
- Backend: Supabase (Auth, PostgreSQL, Storage). Hosting: GitHub Pages (repo public).
- Pemilik proyek: Toha (front-end developer). Gunakan Bahasa Indonesia dalam penjelasan dan komentar kode.

## Cara bekerja
- Ikuti urutan tahapan di `docs/rancangan.md`. Keamanan database (RLS, storage) dikerjakan SEBELUM tampilan.
- Sebelum memulai tahap besar, sebutkan dulu potensi celah keamanannya, baru kerjakan.
- Kerjakan satu tahap dalam satu waktu, jelaskan singkat apa yang dibuat, lalu tunggu konfirmasi sebelum lanjut tahap berikutnya.
- Semua perintah SQL disimpan berurutan di folder `supabase/` (01-tabel.sql, 02-rls.sql, dst.) supaya database bisa dibangun ulang.
- Tes lokal memakai VS Code Live Server (bukan membuka file dengan klik dua kali / `file://`).

## Aturan keamanan (WAJIB, jangan dilanggar)
- JANGAN pernah menulis Supabase `service_role` key di file mana pun, di kode front-end, atau di commit. Hanya anon key yang boleh ada di `assets/js/supabase.js`.
- Fitur yang butuh hak admin (membuat/menghapus user) hanya lewat Supabase Edge Function, dengan service_role key sebagai secret di Supabase.
- RLS WAJIB aktif di setiap tabel. Jangan pernah mematikan RLS atau membuat aturan `using (true)` supaya data "muncul".
- Bucket storage `arsip` WAJIB private. Jangan diubah jadi public. File dibuka dengan signed URL berumur pendek.
- Batasi upload: maks 5 MB, hanya PDF/JPG/PNG/DOCX (di bucket dan di form).
- Sign up umum dimatikan; user hanya dibuat Operator.
- Staf tidak boleh membaca arsip `rahasia = true` — ditegakkan oleh RLS, bukan hanya disembunyikan di tampilan.
- Hapus arsip = soft delete (`dihapus_pada`), hapus permanen hanya Operator.
- Log aktivitas diisi trigger database, bukan dari front-end.
- Jangan pernah commit data asli, password, file `.env`, atau backup database. Gunakan data contoh.

## Konektor Supabase (MCP)
- Konektor Supabase hanya boleh dipakai untuk proyek **arsip-dev** (ref `gcwvdifeulpnsblxpbcs`). Jangan pernah menjalankan perintah ke proyek lain, termasuk **arsip-prod** (ref `nhjsoiblsgijwdwmftsy`), kecuali Toha memberi izin baru secara tertulis di chat untuk langkah tertentu.
- Riwayat: izin Tahap 10 untuk arsip-prod (prod-gabungan.sql, deploy `kelola-user` & `unduh`, prod-verifikasi.sql + cek md5, membaca URL & publishable key) **SELESAI dan sudah tidak berlaku** (5 Desember 2026). Secret `ALLOWED_ORIGINS` diisi Toha lewat Dashboard. Izin itu tidak boleh dipakai lagi.
- Riwayat: izin migrasi 17 untuk arsip-prod (`17-identitas-unit.sql` + `prod-verifikasi.sql`, semua cek OK, nama unit tidak diubah) **SELESAI dan sudah tidak berlaku** (5 Desember 2026). Izin itu tidak boleh dipakai lagi.
- Bila nanti ada izin baru untuk arsip-prod: sebutkan project ref sebelum setiap langkah dan tunggu persetujuan Toha; jangan membuat user dan jangan menjalankan apa pun dari `supabase/dev-only/` di sana.
- Sebelum menjalankan SQL atau deploy Edge Function, tunjukkan dulu ringkasan isinya dan potensi risikonya, lalu tunggu persetujuan Toha.
- Jangan pernah menampilkan, menyalin, atau menulis secret key / service_role key ke file atau chat.

## Konvensi kode
- Nama file huruf kecil dengan tanda hubung (`arsip-form.html`).
- Kode bersama di `assets/js/` (supabase.js, auth.js, layout.js, utils.js, data.js, password.js); logika per halaman di `assets/js/pages/`.
- Setiap halaman memanggil pengecekan login dari `auth.js` di awal.
- Tampilan mengacu E-ARSIP: sidebar gelap, tema biru-ungu, responsif untuk HP.
