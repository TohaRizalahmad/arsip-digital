-- =====================================================================
-- 02-rls.sql — Aturan Row Level Security semua tabel (Tahap 5)
--
-- Prinsip:
--   * Peran, unit, status aktif, dan wajib_ganti_password dibaca dari
--     tabel profiles lewat helper di schema `privat`, BUKAN dari
--     auth.jwt() / app_metadata (bisa basi setelah peran diubah).
--   * Helper mengembalikan NULL bila user tidak punya profil, nonaktif,
--     atau masih wajib ganti password -> semua policy gagal (ditolak).
--   * Semua policy hanya untuk role `authenticated`. Tidak ada policy
--     untuk anon, dan tidak ada aturan using (true).
--   * Kolom audit arsip (diubah_*, dihapus_*) dijaga trigger di
--     04-trigger.sql bagian B.
--
-- JANGAN tambahkan schema `privat` ke "Exposed schemas" di pengaturan
-- API Supabase: helper di sini tidak boleh bisa dipanggil sebagai RPC.
--
-- Jalankan setelah 01-tabel.sql dan 01b-tambah-kolom.sql.
-- Aman dijalankan ulang.
-- =====================================================================

begin;

-- =====================================================================
-- Helper
-- =====================================================================
create schema if not exists privat;
revoke all on schema privat from public, anon;
grant usage on schema privat to authenticated;

-- Unit user yang sedang login, atau NULL bila tidak berhak akses
create or replace function privat.unit_saya()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.unit_id
  from public.profiles p
  where p.id = auth.uid()
    and p.aktif
    and not p.wajib_ganti_password
$$;

-- Peran user yang sedang login, atau NULL bila tidak berhak akses
create or replace function privat.peran_saya()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.peran
  from public.profiles p
  where p.id = auth.uid()
    and p.aktif
    and not p.wajib_ganti_password
$$;

revoke execute on function privat.unit_saya(), privat.peran_saya() from public, anon;
grant  execute on function privat.unit_saya(), privat.peran_saya() to authenticated;

-- Catatan: helper selalu dipanggil dalam bentuk (select privat.xxx())
-- supaya Postgres menghitungnya sekali per query, bukan per baris.

-- =====================================================================
-- unit
-- =====================================================================
drop policy if exists unit_select on public.unit;
create policy unit_select on public.unit
  for select to authenticated
  using (id = (select privat.unit_saya()));

drop policy if exists unit_update on public.unit;
create policy unit_update on public.unit
  for update to authenticated
  using      (id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- =====================================================================
-- profiles
-- Baris sendiri selalu terbaca (meski nonaktif / wajib ganti password)
-- supaya tampilan bisa memberi tahu statusnya. Profil rekan satu unit
-- hanya terbaca oleh user yang berhak akses.
-- Tidak ada policy insert/update/delete: perubahan lewat Edge Function.
-- =====================================================================
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or unit_id = (select privat.unit_saya())
  );

-- =====================================================================
-- kategori — dibaca semua user unit; dikelola Operator
-- (tidak ada delete: kategori dinonaktifkan)
-- =====================================================================
drop policy if exists kategori_select on public.kategori;
create policy kategori_select on public.kategori
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists kategori_insert on public.kategori;
create policy kategori_insert on public.kategori
  for insert to authenticated
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

drop policy if exists kategori_update on public.kategori;
create policy kategori_update on public.kategori
  for update to authenticated
  using      (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- =====================================================================
-- lokasi_fisik — dibaca semua user unit; dikelola Operator
-- =====================================================================
drop policy if exists lokasi_select on public.lokasi_fisik;
create policy lokasi_select on public.lokasi_fisik
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists lokasi_insert on public.lokasi_fisik;
create policy lokasi_insert on public.lokasi_fisik
  for insert to authenticated
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

drop policy if exists lokasi_update on public.lokasi_fisik;
create policy lokasi_update on public.lokasi_fisik
  for update to authenticated
  using      (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

drop policy if exists lokasi_delete on public.lokasi_fisik;
create policy lokasi_delete on public.lokasi_fisik
  for delete to authenticated
  using (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- =====================================================================
-- arsip
-- =====================================================================

-- Lihat: unit sendiri; Rahasia hanya Operator & Kepala Sekolah;
-- Tempat Sampah (dihapus_pada terisi) hanya Operator.
drop policy if exists arsip_select on public.arsip;
create policy arsip_select on public.arsip
  for select to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (not rahasia or (select privat.peran_saya()) in ('operator', 'kepsek'))
    and (dihapus_pada is null or (select privat.peran_saya()) = 'operator')
  );

-- Tambah: semua peran, di unit sendiri, atas nama sendiri.
-- (Staf boleh menandai arsip barunya Rahasia, tetapi setelah itu tidak
--  bisa melihatnya lagi. Front-end jangan memakai .select() setelah
--  insert untuk arsip Rahasia oleh Staf.)
drop policy if exists arsip_insert on public.arsip;
create policy arsip_insert on public.arsip
  for insert to authenticated
  with check (
    unit_id = (select privat.unit_saya())
    and dibuat_oleh = (select auth.uid())
    and dihapus_pada is null
  );

-- Ubah: Operator semua arsip di unitnya (termasuk hapus ke Tempat
-- Sampah & pulihkan). Kepsek/Staf hanya arsip buatannya sendiri yang
-- belum dihapus; Staf tidak bisa mengubah arsip Rahasia.
drop policy if exists arsip_update on public.arsip;
create policy arsip_update on public.arsip
  for update to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (
      (select privat.peran_saya()) = 'operator'
      or (
        dibuat_oleh = (select auth.uid())
        and dihapus_pada is null
        and (not rahasia or (select privat.peran_saya()) = 'kepsek')
      )
    )
  )
  with check (
    unit_id = (select privat.unit_saya())
    and (
      (select privat.peran_saya()) = 'operator'
      or (dibuat_oleh = (select auth.uid()) and dihapus_pada is null)
    )
  );

-- Hapus permanen: hanya Operator, hanya yang sudah di Tempat Sampah
drop policy if exists arsip_delete on public.arsip;
create policy arsip_delete on public.arsip
  for delete to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
    and dihapus_pada is not null
  );

-- =====================================================================
-- log_aktivitas — hanya dibaca Operator & Kepala Sekolah.
-- Tidak ada policy insert/update/delete (diisi trigger).
-- =====================================================================
drop policy if exists log_select on public.log_aktivitas;
create policy log_select on public.log_aktivitas
  for select to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) in ('operator', 'kepsek')
  );

-- =====================================================================
-- pengaturan — dibaca semua user unit (form butuh batas file);
-- diubah Operator
-- =====================================================================
drop policy if exists pengaturan_select on public.pengaturan;
create policy pengaturan_select on public.pengaturan
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists pengaturan_update on public.pengaturan;
create policy pengaturan_update on public.pengaturan
  for update to authenticated
  using      (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

commit;
