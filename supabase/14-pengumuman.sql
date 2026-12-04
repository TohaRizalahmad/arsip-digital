-- =====================================================================
-- 14-pengumuman.sql — Pengumuman (Batch 3A)
--
-- Tabel public.pengumuman: ditulis Master Admin (peran 'operator'),
-- dibaca semua pengguna aktif unit yang sama (Dashboard). Pengumuman
-- yang ditandai tampil_di_login dibaca halaman login lewat fungsi
-- public.pengumuman_login() — tabelnya sendiri TIDAK dibuka untuk anon.
--
-- Keamanan:
--   * RLS: select = unit sendiri; insert/update/delete = Master Admin
--     unit sendiri. Tidak ada policy untuk anon.
--   * unit_id, dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada diisi
--     trigger (BEFORE), bukan dari browser; unit_id tidak bisa diubah.
--   * Hak kolom: authenticated hanya boleh mengisi/mengubah kolom isi
--     pengumuman.
--   * pengumuman_login(): security definer, search_path kosong, hanya
--     mengembalikan judul/isi/tipe yang aktif, tampil_di_login, dan
--     dalam rentang tanggal (maks. 5). Isi ini PUBLIK: form di web
--     memperingatkan agar tidak menulis informasi rahasia.
--   * Tambah/ubah/hapus dicatat trigger ke log_aktivitas
--     (tabel = 'pengumuman').
--
-- Aman dijalankan ulang. Jalankan setelah 13-catat-login.sql.
-- =====================================================================

begin;

-- =====================================================================
-- 1. Tabel
-- =====================================================================
create table if not exists public.pengumuman (
  id              uuid primary key default gen_random_uuid(),
  unit_id         uuid not null references public.unit (id) on delete restrict,
  judul           text check (judul is null or char_length(judul) between 1 and 100),
  isi             text not null check (char_length(btrim(isi)) between 1 and 500),
  tipe            text not null default 'info' check (tipe in ('info', 'peringatan', 'update')),
  tampil_di_login boolean not null default false,
  aktif           boolean not null default true,
  mulai           timestamptz,
  selesai         timestamptz,
  dibuat_oleh     uuid references public.profiles (id) on delete restrict,
  dibuat_pada     timestamptz not null default now(),
  diubah_oleh     uuid references public.profiles (id) on delete restrict,
  diubah_pada     timestamptz,
  constraint pengumuman_rentang_check check (selesai is null or mulai is null or selesai > mulai)
);

create index if not exists pengumuman_unit_idx        on public.pengumuman (unit_id, dibuat_pada desc);
create index if not exists pengumuman_dibuat_oleh_idx on public.pengumuman (dibuat_oleh);
create index if not exists pengumuman_diubah_oleh_idx on public.pengumuman (diubah_oleh);
create index if not exists pengumuman_login_idx       on public.pengumuman (dibuat_pada desc)
  where aktif and tampil_di_login;

alter table public.pengumuman enable row level security;

-- =====================================================================
-- 2. Hak akses (tabel baru tidak otomatis dibuka untuk API)
-- =====================================================================
revoke all on public.pengumuman from public, anon, authenticated;
grant select, delete on public.pengumuman to authenticated;
grant insert (judul, isi, tipe, tampil_di_login, aktif, mulai, selesai)
  on public.pengumuman to authenticated;
grant update (judul, isi, tipe, tampil_di_login, aktif, mulai, selesai)
  on public.pengumuman to authenticated;

-- =====================================================================
-- 3. RLS
-- =====================================================================
drop policy if exists pengumuman_select on public.pengumuman;
create policy pengumuman_select on public.pengumuman
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists pengumuman_insert on public.pengumuman;
create policy pengumuman_insert on public.pengumuman
  for insert to authenticated
  with check (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists pengumuman_update on public.pengumuman;
create policy pengumuman_update on public.pengumuman
  for update to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  )
  with check (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists pengumuman_delete on public.pengumuman;
create policy pengumuman_delete on public.pengumuman
  for delete to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

-- =====================================================================
-- 4. Trigger: isi kolom sistem
-- =====================================================================
create or replace function public.jaga_kolom_pengumuman()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.isi   := btrim(new.isi);
  new.judul := nullif(btrim(new.judul), '');

  if tg_op = 'INSERT' then
    -- Unit & pembuat dari akun yang login. Bila NULL (bukan user aktif),
    -- RLS / NOT NULL menolak baris ini.
    new.unit_id     := privat.unit_saya();
    new.dibuat_oleh := auth.uid();
    new.dibuat_pada := now();
    new.diubah_oleh := null;
    new.diubah_pada := null;
  else
    new.id          := old.id;
    new.unit_id     := old.unit_id;
    new.dibuat_oleh := old.dibuat_oleh;
    new.dibuat_pada := old.dibuat_pada;
    new.diubah_oleh := auth.uid();
    new.diubah_pada := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.jaga_kolom_pengumuman() from public, anon, authenticated;

drop trigger if exists jaga_kolom_pengumuman on public.pengumuman;
create trigger jaga_kolom_pengumuman
  before insert or update on public.pengumuman
  for each row execute function public.jaga_kolom_pengumuman();

-- =====================================================================
-- 5. Trigger: log aktivitas
-- =====================================================================
create or replace function public.catat_log_pengumuman()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris public.pengumuman;
  v_aksi  text;
begin
  if tg_op = 'INSERT' then
    v_baris := new; v_aksi := 'tambah';
  elsif tg_op = 'UPDATE' then
    v_baris := new; v_aksi := 'ubah';
  else
    v_baris := old; v_aksi := 'hapus';
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (
    v_baris.unit_id, auth.uid(), v_aksi, 'pengumuman', v_baris.id::text,
    jsonb_build_object(
      'judul', coalesce(v_baris.judul, left(v_baris.isi, 60)),
      'tipe', v_baris.tipe,
      'tampil_di_login', v_baris.tampil_di_login,
      'aktif', v_baris.aktif
    )
  );
  return null;
end;
$$;

revoke execute on function public.catat_log_pengumuman() from public, anon, authenticated;

drop trigger if exists catat_log_pengumuman on public.pengumuman;
create trigger catat_log_pengumuman
  after insert or update or delete on public.pengumuman
  for each row execute function public.catat_log_pengumuman();

-- =====================================================================
-- 6. Pengumuman untuk halaman login (boleh dipanggil anon)
-- =====================================================================
create or replace function public.pengumuman_login()
returns table (judul text, isi text, tipe text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.judul, p.isi, p.tipe
  from public.pengumuman p
  where p.aktif
    and p.tampil_di_login
    and (p.mulai is null or p.mulai <= now())
    and (p.selesai is null or p.selesai > now())
  order by p.dibuat_pada desc
  limit 5
$$;

revoke execute on function public.pengumuman_login() from public;
grant  execute on function public.pengumuman_login() to anon, authenticated;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select grantee, privilege_type from information_schema.role_table_grants
-- where table_schema = 'public' and table_name = 'pengumuman'
--   and grantee in ('anon', 'authenticated');
--   -> anon: tidak ada; authenticated: SELECT, DELETE (+ INSERT/UPDATE
--      per kolom di information_schema.column_privileges)
--
-- select policyname, cmd, roles from pg_policies where tablename = 'pengumuman';
--   -> 4 policy, semua {authenticated}
-- =====================================================================
