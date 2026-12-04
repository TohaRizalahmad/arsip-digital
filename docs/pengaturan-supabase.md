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

Authentication → Rate Limits:

- [ ] Biarkan nilai bawaan (jangan dinaikkan)

## Edge Function `kelola-user` (Tahap 4)

- [ ] Deploy dengan **Verify JWT aktif** (jangan pakai `--no-verify-jwt`)
- [ ] Secret `ALLOWED_ORIGINS`:
  - arsip-dev: `http://127.0.0.1:5500,http://localhost:5500`
  - arsip-prod: URL GitHub Pages saja (misalnya `https://toharizalahmad.github.io`, tanpa garis miring dan path di belakang)
- [ ] `SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` sudah disediakan otomatis oleh Supabase. **Jangan** ditulis di file mana pun.

## API (Tahap 5)

Project Settings → Data API:

- [ ] **Exposed schemas** hanya `public` (dan `graphql_public` bila ada). Schema **`privat` JANGAN ditambahkan**: helper RLS di sana tidak boleh bisa dipanggil sebagai RPC.

## Storage (Tahap 5)

- [ ] Bucket `arsip` dibuat lewat `03-storage.sql`, **jangan** diubah dari dashboard. Pastikan tetap **Private**, batas 5 MB, 4 tipe MIME.
- [ ] Front-end membuat signed URL dengan umur pendek (60 detik). Catatan: umur ini ditentukan sisi klien dan belum bisa dipaksa dari database.

## Urutan menjalankan SQL

Untuk database baru (misalnya arsip-prod), jalankan berurutan:

1. `01-tabel.sql`
2. `01b-tambah-kolom.sql`
3. `02-rls.sql`
4. `03-storage.sql`
5. `04-trigger.sql` (bagian B butuh helper dari 02 dan 03)
6. `05-data-awal.sql`
7. `06-kategori-awal.sql` (9 kategori + sub-kategori, 3 lokasi fisik contoh; aman dijalankan ulang)
8. Buat **Operator pertama** secara manual (lihat catatan di akhir `04-trigger.sql`). Email dan nama asli **tidak** disimpan di repo.

File yang sudah pernah dijalankan tidak perlu dijalankan ulang. Perubahan tabel berikutnya dibuat sebagai file migrasi baru (`01c-...sql`, dst.), bukan dengan mengedit file lama.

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
