# Pengaturan Supabase (dashboard)

Pengaturan yang tidak bisa ditulis sebagai SQL. Lakukan di **arsip-dev** dulu, lalu ulangi persis di **arsip-prod** (Tahap 10).

## Proyek (Tahap 2–3)

- [ ] "Grant API access to new tables automatically" = **OFF**
- [ ] "Enable RLS on new tables automatically" = **ON**

## Authentication (Tahap 4)

Authentication → Sign In / Providers:

- [ ] **Allow new users to sign up = OFF** (user hanya dibuat Operator)
- [ ] **Allow anonymous sign-ins = OFF** (user anonim tetap mendapat role `authenticated`)
- [ ] Hanya provider **Email** yang aktif; Google, GitHub, dan provider lain mati
- [ ] Email provider → **Minimum password length: 10**, Password requirements: **letters and digits** (minimal)
- [ ] Email provider → **Secure password change = ON**
- [ ] Email provider → **Prevent use of leaked passwords = ON** bila tersedia (fitur ini hanya ada di paket berbayar; di paket Free biarkan dan catat sebagai belum aktif)

Alasan tiga pengaturan password di atas: password bisa diganti lewat dua jalan.

1. **Edge Function `kelola-user`** (aksi `ganti-password`, dipakai halaman web): memeriksa password lama dan aturan password sendiri.
2. **`supabase.auth.updateUser({ password })` bawaan Supabase**: siapa pun yang memegang sesi login (misalnya sesi yang tercuri) bisa memanggilnya langsung dengan publishable key, tanpa lewat `kelola-user`, sehingga pengecekan password lama di fungsi itu terlewati.

Jalan kedua tidak bisa ditutup dari kode web, jadi Auth sendiri harus menegakkan aturannya: panjang minimal dan huruf+angka berlaku juga untuk `updateUser`, *Secure password change* meminta login ulang/verifikasi bila sesi sudah lama, dan *leaked password protection* menolak password yang pernah bocor. Catatan: `updateUser` bawaan tidak mengubah `profiles.wajib_ganti_password`, jadi user dengan password sementara tetap terkunci RLS sampai ganti lewat `kelola-user`.

Authentication → Rate Limits:

- [ ] Biarkan nilai bawaan (jangan dinaikkan)

## Edge Function `kelola-user` & `unduh` (Tahap 4 & 7c)

Langkah lengkap lewat Dashboard: [deploy-edge-function.md](deploy-edge-function.md).

- [ ] **Verify JWT** sesuai jenis kunci JWT proyek (Langkah 4 panduan): proyek dengan **JWT Signing Keys** baru → OFF; proyek yang masih memakai legacy JWT secret → ON. Kedua fungsi selalu memeriksa token sendiri (SUPABASE_JWKS + Supabase Auth), jadi OFF tetap aman.
- [ ] Secret `ALLOWED_ORIGINS`:
  - arsip-dev: `http://localhost:5500,http://127.0.0.1:5500`
  - arsip-prod: URL GitHub Pages saja (misalnya `https://toharizalahmad.github.io`, tanpa garis miring dan path di belakang)
- [ ] `SUPABASE_URL`, `SUPABASE_SECRET_KEYS`, `SUPABASE_PUBLISHABLE_KEYS`, dan `SUPABASE_JWKS` sudah disediakan otomatis oleh Supabase (kunci lama `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY` hanya cadangan). **Jangan** ditulis, disalin, atau dibuat ulang di file/secret mana pun.

## API (Tahap 5)

Project Settings → Data API:

- [ ] **Exposed schemas** hanya `public` (dan `graphql_public` bila ada). Schema **`privat` JANGAN ditambahkan**: helper RLS di sana tidak boleh bisa dipanggil sebagai RPC.

## Storage (Tahap 5)

- [ ] Bucket `arsip` dibuat lewat `03-storage.sql`, **jangan** diubah dari dashboard. Pastikan tetap **Private**, batas 5 MB, 4 tipe MIME.
- [ ] Signed URL dibuat Edge Function `unduh` (60 detik, tercatat di Log). Setelah `07-unduh.sql`, browser tidak bisa lagi membuat signed URL sendiri untuk file arsip aktif.

- [ ] Bucket `bug` (foto Laporkan Bug) dibuat lewat `15-laporan-bug.sql`, **jangan** diubah dari dashboard. Pastikan **Private**, batas 2 MB, hanya `image/jpeg` & `image/png`. Foto dibuka dengan link sementara 60 detik, hanya oleh pelapor dan Master Admin.

## Pengumuman & Laporkan Bug (Batch 3)

- Pengumuman yang dicentang **Tampilkan juga di halaman Masuk** bisa dibaca siapa saja tanpa login (lewat fungsi `pengumuman_login()`, hanya judul/isi/tipe). Tabel `pengumuman` sendiri tidak dibuka untuk `anon`.
- Teks laporan bug dibaca semua pengguna aktif unit; foto hanya pelapor dan Master Admin. Status & hapus hanya Master Admin.
- Bila menghapus laporan berhasil tetapi fotonya gagal terhapus, foto itu tidak lagi dipakai laporan mana pun dan masih boleh dihapus Master Admin lewat Storage API.

## Urutan menjalankan SQL

Untuk database baru, jalankan berurutan. Untuk **arsip-prod** tidak perlu satu per satu: semua file di bawah (1–17) sudah digabung dalam `prod-gabungan.sql` (satu transaksi), lalu dicek dengan `prod-verifikasi.sql`. Langkah lengkapnya di [peluncuran.md](peluncuran.md).

1. `01-tabel.sql`
2. `01b-tambah-kolom.sql`
3. `02-rls.sql`
4. `03-storage.sql`
5. `04-trigger.sql` (bagian B butuh helper dari 02 dan 03)
6. `05-data-awal.sql`
7. `06-kategori-awal.sql` (9 kategori + sub-kategori, 3 lokasi fisik contoh; aman dijalankan ulang)
8. `07-unduh.sql` (hak insert log untuk Edge Function `unduh` dan `kelola-user`, policy baca storage diperketat)
9. `08-dashboard.sql` (fungsi `ringkasan_penyimpanan()` untuk kuota di Dashboard & Pengaturan; hanya angka total, tidak bisa dipanggil `anon`)
10. `09-log-otomatis.sql` (trigger log tambah/ubah/hapus/pulihkan/hapus permanen arsip; nilai aksi baru `hapus_permanen` & `bersihkan`)
11. `10-file-sisa.sql` (fungsi `daftar_file_sisa()` & `catat_bersihkan_file()` untuk panel File sisa di Pengaturan, khusus Operator)
12. `11-cabut-hak-sisa.sql` (cabut hak bawaan TRUNCATE, TRIGGER, REFERENCES dari `authenticated`; TRUNCATE melewati RLS)
13. `12-indeks.sql` (indeks foreign key gabungan & indeks daftar arsip; tidak mengubah data)
14. `13-catat-login.sql` (fungsi `catat_login()` untuk log login + perangkat, maks. 1 per user per 5 menit; `login_perangkat_terakhir()` untuk kolom Perangkat di Kelola User)
15. `14-pengumuman.sql` (tabel `pengumuman` + RLS, trigger log, fungsi publik `pengumuman_login()` untuk halaman Masuk)
16. `15-laporan-bug.sql` (tabel `laporan_bug` + RLS, batas 10 laporan/hari, bucket privat `bug` untuk foto 2 MB JPG/PNG, trigger log)
17. `16-cabut-rls-auto-enable.sql` (cabut hak panggil `rls_auto_enable()` dari publik; fungsi bawaan Supabase untuk "Enable RLS on new tables automatically". Sesudahnya uji: buat tabel di `public` dalam transaksi, cek `relrowsecurity = true`, lalu rollback)
18. Buat **Operator pertama** secara manual (lihat catatan di akhir `04-trigger.sql`). Email dan nama asli **tidak** disimpan di repo.

> ⚠️ **Folder `supabase/dev-only/` TIDAK BOLEH dijalankan di arsip-prod.** Isinya data contoh untuk uji (mis. `90-data-uji-dev.sql`: 80 arsip `UJI-` fiktif) yang dijalankan sebagai `postgres` sehingga melewati RLS, dan baris log-nya tidak bisa dihapus. File di folder itu bukan bagian dari urutan di atas; jangan disalin ke SQL Editor proyek produksi.

File yang sudah pernah dijalankan tidak perlu dijalankan ulang. Perubahan tabel berikutnya dibuat sebagai file migrasi baru (`01c-...sql`, dst.), bukan dengan mengedit file lama.

## Catatan login & perangkat (Batch 2)

- Jenis perangkat (HP / Tablet / Komputer) **hanya informasi**. Nilainya ditebak browser, jadi bisa dipalsukan; jangan dipakai untuk keputusan keamanan.
- Yang disimpan hanya `mobile` / `tablet` / `desktop`. User-agent mentah dan alamat IP **tidak** disimpan.
- Login dicatat oleh halaman login setelah berhasil masuk. Orang yang masuk lewat API langsung bisa melewati pencatatan ini, jadi Log bukan bukti login yang lengkap. Waktu login resmi tetap dari Supabase Auth (kolom "Login terakhir" di Kelola User).

## Cek keamanan tabel `profiles`

Jalankan di SQL Editor setelah `04-trigger.sql`:

```sql
-- 1) Hak tingkat tabel. Hasil yang benar:
--    anon: semua false; authenticated: hanya SELECT yang true
select r.role, p.priv, has_table_privilege(r.role, 'public.profiles', p.priv) as boleh
from unnest(array['anon', 'authenticated']) as r(role)
cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) as p(priv)
order by 1, 2;

-- 2) Hak ubah per kolom. Hasil yang benar: semua false
select r.role, c.kolom, has_column_privilege(r.role, 'public.profiles', c.kolom, 'UPDATE') as boleh_ubah
from unnest(array['anon', 'authenticated']) as r(role)
cross join unnest(array['peran','unit_id','aktif','wajib_ganti_password']) as c(kolom)
order by 1, 2;

-- 3) Trigger pelindung terpasang. Hasil yang benar: 1 baris
select tgname from pg_trigger
where tgrelid = 'public.profiles'::regclass and tgname = 'lindungi_kolom_profil';
```

## Cek RLS & storage (Tahap 5)

Jalankan di SQL Editor setelah `02`, `03`, dan `04`:

```sql
-- 1) Role postgres harus bisa melewati RLS (dipakai helper security definer
--    untuk membaca storage.objects). Hasil yang benar: rolbypassrls = true
select rolname, rolbypassrls from pg_roles where rolname = 'postgres';

-- 2) Daftar policy. Hasil yang benar: semua roles = {authenticated},
--    tidak ada qual/with_check yang berisi sekadar 'true'
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
   or (schemaname = 'storage' and policyname like 'arsip_file_%')
order by 1, 2, 4;

-- 3) Bucket. Hasil yang benar: public = false, file_size_limit = 5242880
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'arsip';

-- 4) Helper tidak bisa dipanggil anon. Hasil yang benar: semua false
select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_boleh
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'privat';

-- 5) Trigger arsip & kategori terpasang. Hasil yang benar: 4 baris
select tgrelid::regclass, tgname from pg_trigger
where tgname in ('jaga_kolom_arsip', 'jaga_tingkat_kategori',
                 'jaga_unit_relasi_arsip', 'jaga_unit_relasi_kategori')
order by 1, 2;
```

Uji per peran (login sungguhan sebagai Operator, Kepala Sekolah, Staf, user nonaktif, dan user wajib ganti password) dilakukan di Tahap 9.
