-- =====================================================================
-- 17-identitas-unit.sql — Nama sekolah & logo dari database
--
-- Aplikasi dipakai banyak klien (instalasi sendiri-sendiri), jadi nama
-- dan logo sekolah tidak lagi ditulis di kode. Keduanya diisi Master
-- Admin di Pengaturan -> Profil sekolah (tabel public.unit).
--
-- Isi:
--   1. unit.nama boleh kosong ('') -> tampilan memakai nama bawaan
--      "Arsip Digital". Hanya batas panjang yang tetap.
--   2. Bucket 'logo': PUBLIK untuk dibaca (logo tampil di halaman Masuk
--      sebelum login), maks. 1 MB, hanya PNG/JPG/WebP (SVG ditolak).
--   3. Policy storage: hanya Master Admin ('operator') unit itu yang
--      bisa unggah / hapus, hanya di folder <unit_id>/. Tidak ada policy
--      UPDATE (file tidak bisa ditimpa) dan tidak ada policy untuk anon
--      (isi bucket tidak bisa didaftar; file hanya bisa dibuka bila
--      path-nya diketahui).
--   4. Trigger jaga_logo_unit: unit.logo hanya boleh berisi path file
--      yang benar-benar ada di bucket 'logo', di folder unitnya, dengan
--      tipe & ukuran yang diizinkan. Isi file (magic bytes) dicek di
--      browser sebelum unggah; bucket menolak tipe lain.
--   5. Fungsi identitas_login(): untuk halaman Masuk (anon). Hanya
--      mengembalikan nama & path logo. Tabel unit TIDAK dibuka untuk
--      anon. Bila ada lebih dari satu unit, hasilnya kosong (tampilan
--      bawaan), supaya tidak memilih sekolah yang salah.
--
-- Data yang sudah ada TIDAK diubah (nama unit tetap seperti sekarang).
-- Aman dijalankan ulang. Jalankan setelah 16-cabut-rls-auto-enable.sql.
-- =====================================================================

begin;

-- =====================================================================
-- 1. unit.nama boleh kosong
-- =====================================================================
do $$
declare
  v_nama text;
begin
  -- Hapus batas lama "panjang 1 s.d. 150" (nama constraint bawaan)
  for v_nama in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.unit'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%char_length(nama)%'
  loop
    execute format('alter table public.unit drop constraint %I', v_nama);
  end loop;
end $$;

alter table public.unit
  add constraint unit_nama_panjang check (char_length(nama) <= 150);

-- =====================================================================
-- 2. Bucket logo (publik dibaca, 1 MB, PNG/JPG/WebP)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logo', 'logo', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public             = true,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- =====================================================================
-- 3. Policy storage logo — hanya Master Admin unit itu
--    Path wajib: <unit_id>/logo-<uuid>.png|jpg|webp
--    SELECT dibutuhkan Storage API untuk menghapus file; anon tidak
--    punya policy apa pun (file publik dibuka lewat URL publik).
-- =====================================================================
drop policy if exists logo_file_select on storage.objects;
create policy logo_file_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'logo'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists logo_file_insert on storage.objects;
create policy logo_file_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'logo'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (select privat.peran_saya()) = 'operator'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
  );

drop policy if exists logo_file_delete on storage.objects;
create policy logo_file_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'logo'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (select privat.peran_saya()) = 'operator'
  );

-- Tidak ada policy UPDATE: logo tidak bisa ditimpa (ganti = file baru).

-- =====================================================================
-- 4. Trigger: unit.logo harus file logo yang sah
-- =====================================================================
create or replace function public.jaga_logo_unit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.nama := btrim(new.nama);

  if new.logo is not null and new.logo is distinct from old.logo then
    if new.logo !~ ('^' || new.id::text
          || '/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$') then
      raise exception 'Logo tidak valid' using errcode = '22023';
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'logo'
        and o.name = new.logo
        and o.metadata ->> 'mimetype' in ('image/png', 'image/jpeg', 'image/webp')
        and coalesce((o.metadata ->> 'size')::bigint, 0) between 1 and 1048576
    ) then
      raise exception 'File logo tidak ditemukan' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.jaga_logo_unit() from public, anon, authenticated;

drop trigger if exists jaga_logo_unit on public.unit;
create trigger jaga_logo_unit
  before update on public.unit
  for each row execute function public.jaga_logo_unit();

-- =====================================================================
-- 5. Identitas untuk halaman Masuk (boleh dipanggil anon)
--    Hanya nama & path logo. Lebih dari satu unit -> kosong.
-- =====================================================================
create or replace function public.identitas_login()
returns table (nama text, logo text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.nama, u.logo
  from public.unit u
  where (select count(*) from public.unit) = 1
$$;

revoke execute on function public.identitas_login() from public;
grant  execute on function public.identitas_login() to anon, authenticated;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select id, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id = 'logo';
--   -> public = true, 1048576, {image/png,image/jpeg,image/webp}
--
-- select policyname, cmd from pg_policies where policyname like 'logo_file_%';
--   -> 3 policy (select, insert, delete)
--
-- select * from public.identitas_login();
--   -> 1 baris (nama & logo unit) bila hanya ada satu unit
-- =====================================================================
