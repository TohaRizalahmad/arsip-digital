# Peluncuran (Tahap 10) — Checklist langkah demi langkah

Panduan ini untuk memindahkan aplikasi dari **arsip-dev** (uji coba) ke **arsip-prod** (dipakai sekolah), lalu menerbitkannya di **GitHub Pages** dengan alamat:

```
https://toharizalahmad.github.io/arsip-digital/
```

> ## ⚠️ Fase uji coba: HANYA data contoh
>
> Alamat `toharizalahmad.github.io` dipakai **sementara** untuk uji coba. Selama masih di alamat ini:
>
> - **JANGAN mengunggah arsip asli** (surat, SK, data siswa, data keuangan, dokumen pribadi apa pun). Pakai dokumen contoh saja, judul diawali `CONTOH-`.
> - Akun yang dibuat hanya untuk penguji.
>
> Arsip asli **baru boleh** diunggah setelah aplikasi pindah ke domain sendiri dan uji ulang lulus (bagian [13. Pindah ke domain sendiri](#13-pindah-ke-domain-sendiri)).
>
> Alasannya: semua situs GitHub Pages milik akun `toharizalahmad` berbagi satu alamat (`https://toharizalahmad.github.io`). Browser menganggapnya satu situs, sehingga situs lain di akun itu bisa membaca sesi login aplikasi arsip dan ikut diizinkan memanggil Edge Function.

Kerjakan **berurutan**. Centang `[x]` setiap langkah yang selesai. Bila ada yang gagal, berhenti di langkah itu dan jangan lanjut.

> ### Aturan selama peluncuran
>
> - **Jangan pernah** menyalin *secret key* / *service_role key* ke file, chat, atau secret buatan sendiri. Yang boleh ditulis di kode hanya **publishable key**.
> - **Jangan** menjalankan apa pun dari folder `supabase/dev-only/` di arsip-prod (isinya data uji fiktif).
> - **Jangan** menulis email, nama, atau password asli di file repo (repo ini publik).
> - Password diketik sendiri oleh pemilik akun, tidak dikirim lewat chat.

---

## Ringkasan urutan

| No | Langkah | Tempat |
| --- | --- | --- |
| 1 | Buat proyek arsip-prod | supabase.com |
| 2 | Pengaturan proyek & Data API | Dashboard arsip-prod |
| 3 | Pengaturan Auth | Dashboard arsip-prod |
| 4 | Jalankan SQL gabungan + verifikasi | SQL Editor arsip-prod |
| 5 | Secret `ALLOWED_ORIGINS` | Dashboard arsip-prod |
| 6 | Deploy Edge Function `kelola-user` & `unduh` | Dashboard arsip-prod |
| 7 | Buat 2 Master Admin pertama | Dashboard + aplikasi |
| 8 | Isi URL & publishable key prod di kode | VS Code |
| 9 | Aktifkan GitHub Pages | github.com |
| 10 | Uji akhir di produksi | Browser |
| 11 | Jadwal backup | — |
| 12 | Isi nama sekolah & logo | Aplikasi (Pengaturan) |
| 13 | Pindah ke domain sendiri (sebelum arsip asli diunggah) | Registrar domain, github.com, Dashboard arsip-prod, VS Code |

---

## 1. Buat proyek arsip-prod

1. Buka [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Isi:
   - **Name**: `arsip-prod`
   - **Database Password**: klik **Generate a password**, lalu simpan di pengelola password (bukan di repo, bukan di chat). Password ini jarang dipakai, tapi dibutuhkan untuk backup lewat CLI.
   - **Region**: sama dengan arsip-dev (pilih yang terdekat, misalnya Singapore).
   - **Plan**: lihat catatan paket di langkah 11.
3. Di bagian **Security options** saat membuat proyek (bila muncul):
   - [ ] **Enable Data API** = ON
   - [ ] **Automatically expose new tables** / "Grant API access to new tables automatically" = **OFF**
   - [ ] **Enable automatic RLS** / "Enable RLS on new tables automatically" = **ON**
4. Klik **Create new project**, tunggu sampai statusnya siap (beberapa menit).
5. [ ] Catat **Project URL** (`https://<ref>.supabase.co`) dan **publishable key** (`sb_publishable_...`) dari **Project Settings → API Keys**. Keduanya memang publik; dipakai di langkah 8. **Jangan** buka atau salin *secret key*.

> Bila pilihan di langkah 3 tidak muncul saat membuat proyek, cari di **Project Settings → Data API** / **Database → Settings** dan atur sama seperti arsip-dev.

## 2. Pengaturan proyek & Data API

**Project Settings → Data API**:

- [ ] **Exposed schemas** hanya `public` (dan `graphql_public` bila ada). Schema `privat` **jangan** ditambahkan.

Bandingkan dengan arsip-dev: semua pengaturan di [pengaturan-supabase.md](pengaturan-supabase.md) harus sama, kecuali `ALLOWED_ORIGINS`.

## 3. Pengaturan Auth

**Authentication → Sign In / Providers**:

- [ ] **Allow new users to sign up** = **OFF**
- [ ] **Allow anonymous sign-ins** = **OFF**
- [ ] Hanya provider **Email** yang aktif (Google, GitHub, dll. mati)
- [ ] Email → **Confirm email**: boleh ON (akun dibuat Master Admin dan langsung terkonfirmasi)
- [ ] Email → **Minimum password length** = **10**
- [ ] Email → **Password requirements** = **Letters and digits** (minimal)
- [ ] Email → **Secure password change** = **ON**
- [ ] Email → **Prevent use of leaked passwords** = ON bila tersedia (hanya paket berbayar; di paket Free catat sebagai belum aktif)

**Authentication → URL Configuration**:

- [ ] **Site URL** = `https://toharizalahmad.github.io/arsip-digital/`
- [ ] **Redirect URLs**: kosongkan / jangan tambahkan alamat lain (aplikasi tidak memakai magic link atau login Google)

**Authentication → Rate Limits**:

- [ ] Biarkan nilai bawaan (jangan dinaikkan)

## 4. Jalankan SQL gabungan, lalu verifikasi

### 4a. Buat semua tabel, aturan keamanan, dan data awal

1. Pastikan nama proyek di pojok kiri atas dashboard adalah **arsip-prod**.
2. Menu kiri: **SQL Editor** → **New query**.
3. Buka `supabase/prod-gabungan.sql` di VS Code → **Ctrl+A**, **Ctrl+C** → tempel di SQL Editor.
4. Klik **Run**.
5. [ ] Harus muncul *Success. No rows returned*.

Catatan:

- File ini berjalan sebagai **satu transaksi**: bila ada error, **semuanya dibatalkan** dan database tetap kosong. Salin pesan errornya, perbaiki penyebabnya, lalu jalankan ulang seluruh file.
- Bila muncul *"Database ini sudah berisi tabel arsip"*, berarti Anda membuka proyek yang salah (misalnya arsip-dev) atau file ini sudah pernah berhasil dijalankan. Tidak ada yang diubah. Cek nama proyek.
- Bila dashboard menampilkan peringatan *"destructive operation"*, baca dulu; file ini hanya membuat objek baru (`drop ... if exists` di dalamnya hanya untuk objek yang belum ada di proyek kosong).

### 4b. Verifikasi

1. **New query** baru → tempel isi `supabase/prod-verifikasi.sql` → **Run**.
2. Hasilnya tabel 31 baris dengan kolom **status**.
3. [ ] Semua baris **OK**, kecuali baris 26, 27, dan 31 yang berstatus **INFO**.
   - Baris 26 (Master Admin aktif) = `0` untuk sekarang. Setelah langkah 7 harus `2`.
   - Baris 27 (akun tanpa profil) harus `0`.
   - Baris 31 (nama sekolah) = `(kosong)` untuk klien baru. Setelah langkah 12 menjadi `terisi`.
4. Bila ada **GAGAL**: jangan lanjut. Simpan tangkapan layar hasilnya (tanpa data pribadi) dan periksa bersama pengembang.

Baris 16 (RLS otomatis) GAGAL berarti pengaturan "Enable RLS on new tables automatically" belum ON (langkah 1.3). Aktifkan, lalu jalankan verifikasi lagi.

### 4c. Advisor

- [ ] **Advisors → Security Advisor**: tidak ada error merah. Peringatan yang sudah diketahui dan memang disengaja sama dengan di arsip-dev (misalnya fungsi `pengumuman_login` dan `identitas_login` yang boleh dipanggil tanpa login, bucket `logo` yang publik, dan *leaked password protection* di paket Free).

## 5. Secret `ALLOWED_ORIGINS`

**Edge Functions → Secrets** (di beberapa versi: **Project Settings → Edge Functions**):

- [ ] **Name**: `ALLOWED_ORIGINS`
- [ ] **Value**: `https://toharizalahmad.github.io`

Persis seperti itu: `https`, huruf kecil semua, **tanpa** `/` di akhir, **tanpa** `/arsip-digital`. Jangan tambahkan `localhost` di arsip-prod.

Secret bawaan (`SUPABASE_URL`, `SUPABASE_SECRET_KEYS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_JWKS`, dan kunci lama berlabel DEPRECATED): **biarkan, jangan diubah, jangan disalin**.

## 6. Deploy Edge Function `kelola-user` & `unduh`

Ikuti [deploy-edge-function.md](deploy-edge-function.md) **Langkah 2, 3, dan 4**, dengan perbedaan:

- Lakukan di proyek **arsip-prod** (cek nama proyek di pojok kiri atas).
- **Lewati Langkah 0 dan 1** di panduan itu: SQL-nya sudah termasuk di `prod-gabungan.sql`, dan secret sudah diisi di langkah 5 di atas.
- Nama fungsi harus persis: `kelola-user` dan `unduh`.
- **Verify JWT**: proyek baru memakai **JWT Signing Keys**, jadi atur **OFF** untuk kedua fungsi (lihat tabel di Langkah 4 panduan itu; cek **Project Settings → JWT Keys** untuk memastikan).

- [ ] `kelola-user` ter-deploy
- [ ] `unduh` ter-deploy
- [ ] Verify JWT sesuai jenis kunci

## 7. Buat 2 Master Admin pertama

Sekolah wajib punya **minimal dua** Master Admin supaya tidak terkunci bila satu orang berhalangan.

### 7a. Master Admin pertama (manual)

1. **Authentication → Users → Add user → Create new user**.
   - Email: email sekolah calon Master Admin.
   - Password: diketik sendiri oleh calon Master Admin (minimal 10 karakter, huruf + angka, tidak dipakai di tempat lain).
   - Centang **Auto Confirm User**.
2. **SQL Editor → New query**, tempel SQL di bawah. **Ganti** nama dan email langsung di SQL Editor saja; **jangan** menyimpannya di file repo.

   ```sql
   insert into public.profiles (id, unit_id, nama_lengkap, jabatan, peran, wajib_ganti_password)
   select u.id,
          (select id from public.unit),
          'Nama Lengkap', 'Jabatan', 'operator', false
   from auth.users u
   where u.email = 'email-master-admin@contoh.sch.id';
   ```

3. [ ] Harus muncul *Success. 1 rows affected*. Bila `0 rows`, email tidak sama persis dengan yang dibuat di langkah 1.

(`operator` adalah nama teknis untuk Master Admin.)

### 7b. Master Admin kedua (lewat aplikasi)

Lakukan **setelah langkah 9** (aplikasi sudah online):

1. Master Admin pertama masuk ke aplikasi → menu **Kelola User** → tambah pengguna dengan role **Master Admin**.
2. Berikan password sementara kepada orangnya secara langsung (bukan lewat grup chat).
3. Orang itu masuk dan **wajib mengganti password** di layar pertama.
4. [ ] Jalankan lagi `prod-verifikasi.sql`: baris 26 = `2`, baris 27 = `0`.

## 8. Isi URL & publishable key prod di kode

Di VS Code:

1. `assets/js/supabase.js`, bagian `LINGKUNGAN.prod`:
   - `url`: ganti `https://ganti-ref-prod.supabase.co` dengan **Project URL** arsip-prod.
   - `kunci`: ganti `GANTI_PUBLISHABLE_KEY_PROD` dengan **publishable key** arsip-prod (diawali `sb_publishable_`).
2. CSP di **semua** file `.html` (root dan `dev/`): ganti `https://ganti-ref-prod.supabase.co` dengan Project URL arsip-prod.
   - Cara cepat: VS Code → **Ctrl+Shift+H** (Replace in Files) → cari `https://ganti-ref-prod.supabase.co` → ganti → **Replace All**.
   - Di `arsip-detail.html` alamat itu muncul 3 kali (`img-src`, `frame-src`, `connect-src`); di halaman lain 1 kali.
3. `assets/js/tema.js`, bagian **Preconnect**: alamat arsip-prod (setelah `: ` pada baris `var asal = ...`) harus **sama persis** dengan `url` di `LINGKUNGAN.prod`.
   - Bila berbeda, aplikasi tetap jalan, tetapi koneksi awal dibuka ke server yang salah sehingga halaman lebih lambat.
   - Bila nanti URL Supabase prod diganti (misalnya pindah ke proyek baru), ubah **tiga tempat sekaligus**: `supabase.js`, CSP semua `.html`, dan `tema.js`.
4. [ ] Pastikan pencarian `ganti-ref-prod` dan `GANTI_PUBLISHABLE_KEY_PROD` di file `.html` dan `assets/js/` sudah **0 hasil** (di `docs/` boleh ada, sebagai contoh).
5. [ ] Pastikan tidak ada `sb_secret_` di file `.html` dan folder `assets/js/` (pencarian harus 0 hasil). Kata `sb_secret_` di `supabase/functions/` hanyalah nama awalan yang dicari kode, bukan kunci; biarkan.
6. Uji sebentar di Live Server (`http://localhost:5500`): aplikasi tetap tersambung ke **arsip-dev**.
7. Commit dan push ke `main`.

Cara kerja pemilihan lingkungan di `supabase.js`:

| Dibuka dari | Tersambung ke |
| --- | --- |
| `http://localhost:...` atau `http://127.0.0.1:...` | arsip-dev |
| `https://toharizalahmad.github.io` | arsip-prod |
| Alamat lain (salinan situs, file yang diklik dua kali, domain asing) | **tidak ke mana pun**: halaman berhenti dengan pesan |

Selama nilai prod masih placeholder, halaman di GitHub Pages hanya menampilkan "Aplikasi belum selesai disiapkan" dan tidak menghubungi server mana pun.

## 9. Aktifkan GitHub Pages

1. Buka repo `arsip-digital` di github.com → **Settings → Pages**.
2. **Source**: *Deploy from a branch*.
3. **Branch**: `main`, folder `/ (root)` → **Save**.
4. Tunggu 1–3 menit, lalu buka `https://toharizalahmad.github.io/arsip-digital/`.
5. [ ] **Enforce HTTPS** dicentang (biasanya otomatis).
6. [ ] Pastikan file berikut **tidak** bisa dibuka (harus 404):
   - `https://toharizalahmad.github.io/arsip-digital/supabase/prod-gabungan.sql`
   - `https://toharizalahmad.github.io/arsip-digital/docs/peluncuran.html`
   - `https://toharizalahmad.github.io/arsip-digital/dev/uji-keamanan.html`
   - `https://toharizalahmad.github.io/arsip-digital/CLAUDE.md`

   Daftar file yang tidak diterbitkan diatur di `_config.yml`. Ingat: repo ini **publik**, jadi isi file tetap bisa dibaca di github.com. Karena itu repo tidak boleh berisi data asli atau rahasia apa pun.

> **Penting — satu alamat untuk semua situs akun ini.** Semua situs GitHub Pages milik akun `toharizalahmad` memakai alamat yang sama (`https://toharizalahmad.github.io`), sehingga situs lain di akun ini bisa membaca sesi login aplikasi arsip. Karena itu alamat ini **hanya untuk uji coba dengan data contoh**. Selama fase ini, jangan menerbitkan proyek lain (terutama yang memakai skrip dari luar) di GitHub Pages akun ini, dan pindahkan ke domain sendiri ([langkah 13](#13-pindah-ke-domain-sendiri)) sebelum arsip asli diunggah.

## 10. Uji akhir di produksi

Buka `https://toharizalahmad.github.io/arsip-digital/` di Chrome (jendela biasa) dan di HP.

- [ ] Halaman Masuk tampil tanpa pesan "belum selesai disiapkan". Nama & logo sekolah sesuai langkah 12 (sebelum diisi: "Arsip Digital" dengan ikon bawaan).
- [ ] **F12 → Console**: tidak ada error merah (terutama *Content Security Policy* atau *CORS*).
- [ ] Master Admin pertama bisa masuk; Dashboard tampil.
- [ ] Tambah 1 arsip contoh dengan file PDF kecil (judul diawali `CONTOH-`, bukan dokumen asli).
- [ ] Buka detail arsip itu → **Tampilkan pratinjau** dan **Unduh** berhasil (Edge Function `unduh` + CORS benar).
- [ ] Ganti password Master Admin pertama lewat menu **Ganti password** berhasil (Edge Function `kelola-user`).
- [ ] Buat Master Admin kedua (langkah 7b) dan satu akun **User** uji.
- [ ] Masuk sebagai User uji: arsip **Privat** tidak muncul; menu Kelola User tidak ada.
- [ ] Pengumuman "Tampilkan juga di halaman Masuk" muncul di halaman Masuk saat belum login.
- [ ] Laporkan Bug dengan foto kecil berhasil; Master Admin bisa melihat fotonya.
- [ ] Menu **Log** mencatat semua kegiatan di atas.
- [ ] Hapus arsip contoh → Sampah → **Hapus permanen**; nonaktifkan atau hapus akun User uji.
- [ ] Uji alamat tidak resmi: jalankan Live Server di komputer, lalu dari HP di Wi-Fi yang sama buka `http://<alamat-IP-komputer>:5500` (misalnya `http://192.168.1.5:5500`). Harus muncul pesan "bukan alamat resmi" dan tidak tersambung ke server mana pun.

## 11. Jadwal backup

Catatan paket Supabase:

- **Paket Free**: proyek **dijeda otomatis** bila tidak dipakai sekitar 7 hari, dan **tidak ada backup harian yang bisa diunduh**. Untuk data sekolah yang dipakai sungguhan, pertimbangkan **paket Pro** (backup harian otomatis, tidak dijeda).
- Backup **tidak pernah** disimpan di repo ini (folder `backup/` dan `*.sql.backup` sudah diabaikan git). Simpan di penyimpanan sekolah yang aman (misalnya Google Drive akun sekolah dengan akses terbatas atau harddisk eksternal).

Jadwal yang disarankan (penanggung jawab: Master Admin):

| Kapan | Apa | Cara |
| --- | --- | --- |
| Setiap minggu | Daftar arsip | Menu **Laporan → Ekspor Excel**, simpan dengan nama `arsip-YYYY-MM-DD.xlsx` |
| Setiap bulan | Database lengkap | Paket Pro: **Database → Backups** (otomatis). Paket Free: `supabase db dump` lewat Supabase CLI (butuh password database dari langkah 1), dibantu pengembang |
| Setiap bulan | File arsip (PDF/gambar) | Unduh isi bucket `arsip` lewat skrip/CLI, dibantu pengembang. Dokumen asli kertas tetap disimpan di lokasi fisik yang tercatat |
| Setiap semester | Uji pemulihan | Pulihkan backup ke proyek uji (bukan arsip-prod), pastikan bisa dibuka |

- [ ] Penanggung jawab backup sudah ditentukan.
- [ ] Pengingat jadwal sudah dibuat (kalender sekolah/HP).

## 12. Isi nama sekolah & logo

Nama dan logo sekolah **tidak** ditulis di kode, supaya satu kode bisa dipakai banyak sekolah (masing-masing dengan proyek Supabase dan alamat web sendiri). Keduanya diisi Master Admin lewat aplikasi dan disimpan di tabel `unit`.

Untuk klien baru, unit awal sengaja dibuat **tanpa nama**. Sampai diisi, semua tempat hanya menampilkan **"Arsip Digital"** dengan ikon bawaan aplikasi.

1. Masuk sebagai Master Admin → **Pengaturan → Profil sekolah**.
2. Isi **Nama sekolah** (misalnya nama resmi sesuai NPSN) dan **Alamat** → **Simpan**.
3. Di kartu **Logo sekolah** → **Pilih logo**:
   - **PNG, JPG, atau WebP**, maksimal **1 MB**. SVG tidak diterima.
   - Sebaiknya **persegi**, minimal **256 × 256 piksel**, latar transparan.
4. Muat ulang halaman. Cek:
   - [ ] Sidebar, judul tab, footer, dan ikon tab memakai nama & logo baru.
   - [ ] Keluar, lalu halaman **Masuk** menampilkan nama & logo yang sama.
   - [ ] **Laporan**: judul cetak dan ekspor Excel memakai nama sekolah.
5. [ ] Jalankan lagi `prod-verifikasi.sql`: baris 31 = `terisi`.

Catatan:

- Logo lama otomatis dihapus saat diganti. Tombol **Hapus logo** mengembalikan ikon bawaan.
- Logo disimpan di bucket `logo` yang **publik** (perlu, karena tampil di halaman Masuk sebelum login). Jangan mengunggah apa pun selain logo ke sana. Hanya Master Admin yang bisa mengunggah, mengganti, dan menghapusnya.
- Bila ada lebih dari satu unit di database, halaman Masuk sengaja menampilkan tampilan bawaan (tidak memilih salah satu sekolah).
- Jenjang unit awal adalah `SMK`. Untuk klien SMP / Yayasan, ubah lewat SQL Editor: `update public.unit set jenjang = 'SMP';`

### 12a. Proyek yang sudah berjalan sebelum fitur ini (misalnya arsip-prod saat ini)

`prod-gabungan.sql` hanya untuk proyek kosong. Untuk proyek yang sudah berisi:

1. Pastikan nama proyek benar di pojok kiri atas dashboard.
2. **SQL Editor** → tempel isi `supabase/17-identitas-unit.sql` → **Run** → harus *Success*. Nama unit yang sudah ada **tidak** berubah.
3. Jalankan `prod-verifikasi.sql`: semua OK (baris 31 = `terisi`).
4. Setelah kode baru terbit di GitHub Pages, unggah logo lewat **Pengaturan → Profil sekolah** (logo lama di kode sudah dihapus; sebelum diunggah tampil ikon bawaan).

---

## 13. Pindah ke domain sendiri

Lakukan setelah domain dibeli, **sebelum** arsip asli diunggah. Contoh di bawah memakai `arsip.contoh-sekolah.sch.id`; ganti dengan domain yang sebenarnya.

> Setelah pindah, alamat aplikasi menjadi `https://arsip.contoh-sekolah.sch.id/` (tanpa `/arsip-digital`). Alamat lama `toharizalahmad.github.io/arsip-digital/` otomatis dialihkan oleh GitHub ke alamat baru, dan kode **tidak lagi** tersambung ke Supabase dari alamat lama.

### 13a. Pilih bentuk alamat

- [ ] Disarankan **subdomain**, misalnya `arsip.contoh-sekolah.sch.id`. Domain utama (`contoh-sekolah.sch.id`) tetap bebas untuk situs sekolah.
- Domain `.sch.id` dibeli lewat registrar resmi PANDI dan butuh dokumen sekolah (misalnya NPSN dan surat keterangan kepala sekolah). Siapkan lebih dulu.
- Akun registrar memakai email sekolah, password kuat, dan **verifikasi 2 langkah (2FA)** bila tersedia. Siapa pun yang menguasai DNS bisa mengarahkan alamat aplikasi ke situs lain.

### 13b. Verifikasi domain di GitHub (cegah domain dibajak)

1. github.com → foto profil → **Settings → Pages** (pengaturan akun, bukan repo) → **Add a domain**.
2. Masukkan domain utama (`contoh-sekolah.sch.id`). GitHub memberi satu record **TXT**.
3. Tambahkan record TXT itu di DNS (langkah 13c), lalu klik **Verify**.
- [ ] Domain berstatus **Verified**. Dengan ini, akun GitHub lain tidak bisa memakai domain/subdomain sekolah untuk situs mereka.

### 13c. Atur DNS di registrar

Di panel DNS registrar, tambahkan:

| Type | Name / Host | Value / Target | Keterangan |
| --- | --- | --- | --- |
| `TXT` | (dari GitHub, diawali `_github-pages-challenge-toharizalahmad`) | (kode dari GitHub) | verifikasi 13b |
| `CNAME` | `arsip` | `toharizalahmad.github.io` | alamat aplikasi |

- Tulis `toharizalahmad.github.io` **tanpa** `/arsip-digital` dan tanpa `https://`.
- Jangan membuat record wildcard (`*`).
- Bila memakai domain utama (bukan subdomain), yang dipakai adalah record `A` ke `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (dan `AAAA` ke `2606:50c0:8000::153` s.d. `2606:50c0:8003::153`). Cek dulu daftar terbaru di dokumentasi GitHub Pages.
- Perubahan DNS bisa butuh beberapa menit sampai 24 jam.

### 13d. Pasang domain di GitHub Pages

1. Repo `arsip-digital` → **Settings → Pages → Custom domain** → isi `arsip.contoh-sekolah.sch.id` → **Save**.
   GitHub membuat file `CNAME` di repo. Tarik perubahannya ke komputer (**git pull**) supaya tidak tertimpa saat push berikutnya.
2. Tunggu sampai pemeriksaan DNS berhasil (centang hijau) dan sertifikat HTTPS selesai dibuat.
3. [ ] Centang **Enforce HTTPS**.

### 13e. Ganti alamat di `supabase.js` dan periksa `tema.js`

Di `assets/js/supabase.js`, **ganti** (bukan menambah) nilai `ORIGIN_PROD`:

```js
const ORIGIN_PROD = "https://arsip.contoh-sekolah.sch.id";
```

- `https://`, huruf kecil, **tanpa** `/` di akhir dan tanpa path.
- Jangan biarkan `toharizalahmad.github.io` tetap diizinkan.
- CSP di file `.html` **tidak** perlu diubah (alamat Supabase tetap sama).
- [ ] `assets/js/tema.js` (bagian **Preconnect**): periksa. Biasanya **tidak** perlu diubah, karena file ini tidak menyimpan alamat situs: semua alamat selain localhost otomatis memakai arsip-prod. Ubah hanya bila URL Supabase prod ikut berganti, dan samakan dengan `url` di `LINGKUNGAN.prod` (lihat langkah 8 butir 3).
- Uji sebentar di Live Server (harus tetap tersambung ke arsip-dev), lalu commit dan push.

### 13f. Ganti `ALLOWED_ORIGINS` di arsip-prod

**Edge Functions → Secrets** → `ALLOWED_ORIGINS` → ubah nilainya menjadi:

```
https://arsip.contoh-sekolah.sch.id
```

Hanya alamat baru: **hapus** `https://toharizalahmad.github.io`. Edge Function tidak perlu di-deploy ulang.

### 13g. Ganti Site URL Auth

**Authentication → URL Configuration**:

- [ ] **Site URL** = `https://arsip.contoh-sekolah.sch.id/`
- [ ] **Redirect URLs**: hapus alamat `toharizalahmad.github.io` bila pernah ditambahkan; jangan tambah alamat lain.

### 13h. Uji ulang di alamat baru

Semua pengguna harus **masuk ulang** (sesi login lama tersimpan di alamat lama).

- [ ] Ulangi semua butir **langkah 10** di `https://arsip.contoh-sekolah.sch.id/`.
- [ ] Gembok HTTPS di address bar valid, tanpa peringatan.
- [ ] Console (F12) tanpa error *Content Security Policy* atau *CORS*.
- [ ] Buka `https://toharizalahmad.github.io/arsip-digital/`: dialihkan ke alamat baru. Bila sempat tampil di alamat lama, harus muncul "bukan alamat resmi" dan tidak bisa masuk.
- [ ] `https://arsip.contoh-sekolah.sch.id/supabase/prod-gabungan.sql` dan `/docs/peluncuran.html` tetap 404.

### 13i. Bersihkan data uji coba sebelum dipakai sungguhan

- [ ] Semua arsip `CONTOH-` → Sampah → **Hapus permanen**.
- [ ] Laporan bug dan pengumuman uji coba dihapus.
- [ ] Akun penguji dinonaktifkan atau dihapus; tersisa minimal 2 Master Admin yang sebenarnya.
- [ ] Master Admin yang password-nya pernah dipakai selama uji coba **mengganti password**.
- [ ] Jalankan lagi `prod-verifikasi.sql`: semua OK.
- Catatan: baris Log aktivitas dari masa uji coba tetap ada (Log memang tidak bisa dihapus). Itu wajar.

### 13j. Baru sesudah itu: arsip asli

- [ ] Semua butir 13a sampai 13i sudah dicentang.
- [ ] Jadwal backup (langkah 11) sudah berjalan.
- [ ] Sekarang arsip asli boleh mulai diunggah.

---

## Bila ada masalah

| Gejala | Penyebab & solusi |
| --- | --- |
| "Aplikasi belum selesai disiapkan" di GitHub Pages | URL/publishable key prod di `supabase.js` masih placeholder (langkah 8). |
| "Alamat ini bukan alamat resmi" | Situs dibuka dari alamat selain `toharizalahmad.github.io` atau localhost. Buka dari alamat resmi. |
| Console: *Refused to connect ... Content Security Policy* | URL prod di CSP file `.html` belum diganti atau salah ketik (langkah 8.2). |
| Console: *blocked by CORS policy* / "Origin tidak diizinkan" saat pratinjau, unduh, atau Kelola User | `ALLOWED_ORIGINS` di arsip-prod tidak persis `https://toharizalahmad.github.io` (langkah 5). |
| Error 401 *Invalid JWT* | Verify JWT masih ON padahal proyek memakai JWT Signing Keys (langkah 6). |
| Bisa masuk tapi semua halaman kosong / "akun tidak aktif" | Profil Master Admin belum dibuat atau email salah (langkah 7a). |
| Proyek tidak bisa diakses setelah libur panjang | Proyek Free dijeda. Buka dashboard → **Restore project**. |
| Domain sendiri: "DNS check unsuccessful" di GitHub Pages | Record `CNAME` belum benar atau belum menyebar. Cek nilainya `toharizalahmad.github.io` (tanpa path), tunggu hingga 24 jam. |
| Domain sendiri: "bukan alamat resmi" | `ORIGIN_PROD` di `supabase.js` belum diganti ke alamat baru, atau ada salah ketik / `/` di akhir (langkah 13e). |
| Domain sendiri: CORS / "Origin tidak diizinkan" | `ALLOWED_ORIGINS` belum diganti ke alamat baru (langkah 13f). |
