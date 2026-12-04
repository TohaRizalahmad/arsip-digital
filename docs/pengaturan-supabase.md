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

## Urutan menjalankan SQL

Untuk database baru (misalnya arsip-prod), jalankan berurutan:

1. `01-tabel.sql`
2. `01b-tambah-kolom.sql`
3. `02-rls.sql` (Tahap 5)
4. `03-storage.sql` (Tahap 5)
5. `04-trigger.sql`
6. `05-data-awal.sql`
7. Buat **Operator pertama** secara manual (lihat catatan di akhir `04-trigger.sql`). Email dan nama asli **tidak** disimpan di repo.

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
