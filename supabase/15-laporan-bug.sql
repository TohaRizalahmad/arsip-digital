-- =====================================================================
-- 15-laporan-bug.sql — Laporkan Bug (Batch 3B)
--
-- Tabel public.laporan_bug + bucket storage privat 'bug' untuk foto.
--
-- Keamanan:
--   * RLS: semua pengguna aktif unit membaca teks laporan unit sendiri
--     dan membuat laporan atas nama sendiri. Hanya Master Admin
--     ('operator') yang mengubah status dan menghapus.
--   * unit_id, pelapor, status awal, dan waktu diisi trigger, bukan dari
--     browser. Pengubah hanya boleh menyentuh kolom status (hak kolom);
--     ditandai_oleh & diperbaiki_pada diisi trigger.
--   * Batas 10 laporan per pelapor per 24 jam (advisory lock per user
--     supaya kiriman serentak tidak lolos bersamaan).
--   * Foto: bucket 'bug' PRIVAT, maks. 2 MB, hanya JPG/PNG. Path wajib
--     <unit>/<pelapor>/<uuid>.jpg|png. Hanya pelapor & Master Admin
--     yang bisa membaca filenya (link sementara dari Storage API).
--     Admin (kepsek) & User lain hanya membaca teks laporan.
--   * foto_path di laporan harus file milik pelapor yang benar-benar
--     ada, dan satu file hanya untuk satu laporan (unique).
--   * Hapus laporan oleh Master Admin; foto lalu dihapus web lewat
--     Storage API. Foto yang tidak dipakai laporan mana pun boleh
--     dihapus Master Admin (bersih-bersih) dan pemiliknya (upload gagal).
--   * Semua aksi dicatat trigger ke log_aktivitas (tabel = 'laporan_bug').
--
-- Aman dijalankan ulang. Jalankan setelah 14-pengumuman.sql.
-- =====================================================================

begin;

-- =====================================================================
-- 1. Tabel
-- =====================================================================
create table if not exists public.laporan_bug (
  id              uuid primary key default gen_random_uuid(),
  unit_id         uuid not null references public.unit (id) on delete restrict,
  pelapor         uuid not null references public.profiles (id) on delete restrict,
  judul           text not null check (char_length(btrim(judul)) between 3 and 150),
  deskripsi       text not null check (char_length(btrim(deskripsi)) between 1 and 2000),
  halaman         text check (halaman is null or char_length(halaman) <= 100),
  foto_path       text unique check (foto_path is null or char_length(foto_path) <= 200),
  status          text not null default 'baru' check (status in ('baru', 'diperbaiki')),
  ditandai_oleh   uuid references public.profiles (id) on delete restrict,
  dibuat_pada     timestamptz not null default now(),
  diperbaiki_pada timestamptz
);

create index if not exists laporan_bug_unit_idx          on public.laporan_bug (unit_id, dibuat_pada desc);
create index if not exists laporan_bug_pelapor_idx       on public.laporan_bug (pelapor, dibuat_pada desc);
create index if not exists laporan_bug_ditandai_oleh_idx on public.laporan_bug (ditandai_oleh);

alter table public.laporan_bug enable row level security;

-- =====================================================================
-- 2. Hak akses
-- =====================================================================
revoke all on public.laporan_bug from public, anon, authenticated;
grant select, delete on public.laporan_bug to authenticated;
grant insert (judul, deskripsi, halaman, foto_path) on public.laporan_bug to authenticated;
grant update (status) on public.laporan_bug to authenticated;

-- =====================================================================
-- 3. RLS
-- =====================================================================
drop policy if exists laporan_bug_select on public.laporan_bug;
create policy laporan_bug_select on public.laporan_bug
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists laporan_bug_insert on public.laporan_bug;
create policy laporan_bug_insert on public.laporan_bug
  for insert to authenticated
  with check (
    unit_id = (select privat.unit_saya())
    and pelapor = (select auth.uid())
    and status = 'baru'
  );

drop policy if exists laporan_bug_update on public.laporan_bug;
create policy laporan_bug_update on public.laporan_bug
  for update to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  )
  with check (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists laporan_bug_delete on public.laporan_bug;
create policy laporan_bug_delete on public.laporan_bug
  for delete to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

-- =====================================================================
-- 4. Trigger: kolom sistem, batas harian, validasi foto
-- =====================================================================
create or replace function public.jaga_laporan_bug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_unit  uuid := privat.unit_saya();
  v_jumlah integer;
begin
  if tg_op = 'INSERT' then
    if v_uid is null or v_unit is null then
      raise exception 'Akun tidak aktif' using errcode = '42501';
    end if;

    new.unit_id         := v_unit;
    new.pelapor         := v_uid;
    new.status          := 'baru';
    new.ditandai_oleh   := null;
    new.diperbaiki_pada := null;
    new.dibuat_pada     := now();
    new.judul           := btrim(new.judul);
    new.deskripsi       := btrim(new.deskripsi);
    new.halaman         := nullif(btrim(new.halaman), '');

    -- Batas 10 laporan per 24 jam per pelapor
    perform pg_advisory_xact_lock(hashtextextended('laporan_bug:' || v_uid::text, 0));
    select count(*) into v_jumlah
    from public.laporan_bug b
    where b.pelapor = v_uid and b.dibuat_pada > now() - interval '24 hours';
    if v_jumlah >= 10 then
      raise exception 'Batas laporan harian tercapai' using errcode = 'P0001',
        hint = 'Maksimal 10 laporan per hari.';
    end if;

    -- Foto: path milik pelapor di unitnya, file benar-benar ada di bucket
    if new.foto_path is not null then
      if new.foto_path !~ ('^' || v_unit::text || '/' || v_uid::text
            || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$') then
        raise exception 'Foto tidak valid' using errcode = '22023';
      end if;
      if not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'bug'
          and o.name = new.foto_path
          and o.owner_id = v_uid::text
      ) then
        raise exception 'Foto tidak ditemukan' using errcode = '22023';
      end if;
    end if;
  else
    -- UPDATE: hanya status yang boleh berubah (hak kolom), sisanya tetap
    new.id          := old.id;
    new.unit_id     := old.unit_id;
    new.pelapor     := old.pelapor;
    new.judul       := old.judul;
    new.deskripsi   := old.deskripsi;
    new.halaman     := old.halaman;
    new.foto_path   := old.foto_path;
    new.dibuat_pada := old.dibuat_pada;
    if new.status is distinct from old.status then
      if new.status = 'diperbaiki' then
        new.ditandai_oleh   := v_uid;
        new.diperbaiki_pada := now();
      else
        new.ditandai_oleh   := null;
        new.diperbaiki_pada := null;
      end if;
    else
      new.ditandai_oleh   := old.ditandai_oleh;
      new.diperbaiki_pada := old.diperbaiki_pada;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.jaga_laporan_bug() from public, anon, authenticated;

drop trigger if exists jaga_laporan_bug on public.laporan_bug;
create trigger jaga_laporan_bug
  before insert or update on public.laporan_bug
  for each row execute function public.jaga_laporan_bug();

-- =====================================================================
-- 5. Trigger: log aktivitas
-- =====================================================================
create or replace function public.catat_log_laporan_bug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris public.laporan_bug;
  v_aksi  text;
begin
  if tg_op = 'INSERT' then
    v_baris := new; v_aksi := 'tambah';
  elsif tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return null;
    end if;
    v_baris := new; v_aksi := 'ubah';
  else
    v_baris := old; v_aksi := 'hapus';
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (
    v_baris.unit_id, auth.uid(), v_aksi, 'laporan_bug', v_baris.id::text,
    jsonb_build_object(
      'judul', v_baris.judul,
      'status', v_baris.status,
      'punya_foto', v_baris.foto_path is not null
    )
  );
  return null;
end;
$$;

revoke execute on function public.catat_log_laporan_bug() from public, anon, authenticated;

drop trigger if exists catat_log_laporan_bug on public.laporan_bug;
create trigger catat_log_laporan_bug
  after insert or update or delete on public.laporan_bug
  for each row execute function public.catat_log_laporan_bug();

-- =====================================================================
-- 6. Bucket foto (privat, 2 MB, JPG/PNG)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bug', 'bug', false, 2097152, array['image/jpeg', 'image/png'])
on conflict (id) do update
set public             = false,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- true bila file bug dipakai laporan mana pun
create or replace function privat.foto_bug_dipakai(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.laporan_bug b where b.foto_path = p_path)
$$;

revoke execute on function privat.foto_bug_dipakai(text) from public, anon;
grant  execute on function privat.foto_bug_dipakai(text) to authenticated;

-- Baca: pemilik foto, atau Master Admin unit yang sama
drop policy if exists bug_file_select on storage.objects;
create policy bug_file_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bug'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (
      owner_id = (select auth.uid())::text
      or (select privat.peran_saya()) = 'operator'
    )
  );

-- Unggah: hanya ke folder <unit>/<diri sendiri>/<uuid>.jpg|png
drop policy if exists bug_file_insert on storage.objects;
create policy bug_file_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bug'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
  );

-- Hapus: foto yang sudah tidak dipakai laporan mana pun —
-- oleh Master Admin unit itu, atau pemiliknya (upload yang batal)
drop policy if exists bug_file_delete on storage.objects;
create policy bug_file_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bug'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and not privat.foto_bug_dipakai(name)
    and (
      (select privat.peran_saya()) = 'operator'
      or owner_id = (select auth.uid())::text
    )
  );

-- Tidak ada policy UPDATE: foto tidak bisa ditimpa.

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select id, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id = 'bug';
--   -> public = false, 2097152, {image/jpeg,image/png}
--
-- select policyname, cmd from pg_policies
-- where tablename = 'laporan_bug' or policyname like 'bug_file_%';
--   -> 4 policy laporan_bug + 3 policy bug_file_*
-- =====================================================================
