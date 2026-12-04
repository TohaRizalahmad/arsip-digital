-- =====================================================================
-- 04-trigger.sql — Fungsi & trigger database
--
-- Bagian A (Tahap 4): profil user & penjaga akun Operator
-- Bagian B (Tahap 5): penjaga kolom arsip, aturan kategori,
--                     relasi wajib satu unit
-- Bagian berikutnya (log) ditambahkan di tahap lanjut.
--
-- Semua fungsi:
--   * set search_path = '' (cegah pembajakan search_path)
--   * security definer, KECUALI fungsi yang perlu tahu role pemanggil
--     asli (current_user) — ditandai "security invoker"
--   * hak execute dicabut dari public, anon, authenticated
--
-- Jalankan di SQL Editor Supabase (sebagai pemilik / postgres)
-- setelah 01, 01b, 02-rls.sql, dan 03-storage.sql
-- (bagian B memakai helper di schema privat). Aman dijalankan ulang.
-- =====================================================================

begin;

-- =====================================================================
-- A1. Buat profil otomatis saat user baru dibuat di Supabase Auth
--
-- Data diambil HANYA dari raw_app_meta_data (app_metadata), yang hanya
-- bisa diisi service_role (Edge Function kelola-user). JANGAN pernah
-- memakai raw_user_meta_data: isinya bisa diubah user sendiri lewat
-- auth.updateUser(). User biasa tidak punya hak apa pun ke tabel
-- auth.users, dan updateUser() hanya mengubah user_metadata.
--
-- Dua trigger memakai fungsi yang sama:
--   * AFTER INSERT  — bila app_metadata sudah berisi unit_id saat insert
--   * AFTER UPDATE OF raw_app_meta_data — admin createUser() di Supabase
--     Auth meng-INSERT user dulu, lalu mengisi app_metadata (unit_id,
--     peran) lewat UPDATE. Trigger ini HANYA berjalan saat unit_id
--     berubah dari kosong menjadi terisi (klausa WHEN), jadi perubahan
--     app_metadata lain (mis. data provider saat login) tidak memicu apa
--     pun, dan profil yang sengaja dihapus tidak "hidup lagi".
--
-- Fungsi ini TIDAK PERNAH mengubah profil yang sudah ada:
-- insert ... on conflict (id) do nothing.
--
-- Bila app_metadata tidak berisi unit_id (misalnya akun dibuat dari
-- dashboard atau lewat sign up yang tidak sengaja aktif), profil TIDAK
-- dibuat. User tanpa profil tidak punya akses apa pun di RLS (Tahap 5).
-- =====================================================================
create or replace function public.buat_profil_user_baru()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta  jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_nama  text;
begin
  if coalesce(new.is_anonymous, false) or nullif(trim(v_meta ->> 'unit_id'), '') is null then
    return new;
  end if;

  v_nama := left(coalesce(nullif(trim(v_meta ->> 'nama_lengkap'), ''), new.email), 150);

  -- unit_id tidak valid / peran tidak dikenal -> error -> pembuatan user batal
  insert into public.profiles (id, unit_id, nama_lengkap, jabatan, peran, aktif, wajib_ganti_password)
  values (
    new.id,
    (v_meta ->> 'unit_id')::uuid,
    v_nama,
    nullif(trim(v_meta ->> 'jabatan'), ''),
    coalesce(v_meta ->> 'peran', 'staf'),
    true,
    true
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function public.buat_profil_user_baru() from public, anon, authenticated;

drop trigger if exists buat_profil_setelah_user_dibuat on auth.users;
create trigger buat_profil_setelah_user_dibuat
  after insert on auth.users
  for each row execute function public.buat_profil_user_baru();

drop trigger if exists buat_profil_setelah_app_metadata_diisi on auth.users;
create trigger buat_profil_setelah_app_metadata_diisi
  after update of raw_app_meta_data on auth.users
  for each row
  when (
    nullif(trim(old.raw_app_meta_data ->> 'unit_id'), '') is null
    and nullif(trim(new.raw_app_meta_data ->> 'unit_id'), '') is not null
  )
  execute function public.buat_profil_user_baru();

-- =====================================================================
-- A2. Setiap unit wajib punya minimal satu Operator aktif
--
-- Mencegah unit terkunci karena Operator terakhir diturunkan perannya,
-- dinonaktifkan, atau dihapus. Baris unit dikunci (for update) supaya
-- dua aksi bersamaan tidak bisa sama-sama lolos pengecekan.
-- (Aturan "minimal 2 Operator" di rancangan dijaga secara prosedur.)
-- =====================================================================
create or replace function public.jaga_operator_aktif()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tetap_operator boolean;
begin
  if old.peran <> 'operator' or not old.aktif then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_tetap_operator := tg_op = 'UPDATE'
                      and new.peran = 'operator'
                      and new.aktif
                      and new.unit_id = old.unit_id;

  if not v_tetap_operator then
    perform 1 from public.unit where id = old.unit_id for update;

    if not exists (
      select 1 from public.profiles p
      where p.unit_id = old.unit_id
        and p.peran = 'operator'
        and p.aktif
        and p.id <> old.id
    ) then
      raise exception 'Unit harus punya minimal satu Operator aktif'
        using errcode = 'P0001';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke execute on function public.jaga_operator_aktif() from public, anon, authenticated;

drop trigger if exists jaga_operator_aktif on public.profiles;
create trigger jaga_operator_aktif
  before update of peran, aktif, unit_id or delete on public.profiles
  for each row execute function public.jaga_operator_aktif();

-- =====================================================================
-- A3. Hak service_role untuk Edge Function kelola-user
--
-- Karena "Grant API access to new tables automatically" = OFF,
-- service_role juga tidak otomatis punya hak ke tabel. Edge Function
-- butuh membaca profiles (cek peran pemanggil, daftar user) dan
-- mengubah kolom tertentu. unit_id dan id TIDAK bisa diubah.
-- Insert profil dilakukan trigger A1, bukan oleh service_role.
-- =====================================================================
grant select on public.profiles to service_role;
grant update (nama_lengkap, jabatan, peran, aktif, wajib_ganti_password)
  on public.profiles to service_role;

-- =====================================================================
-- A4. User biasa TIDAK boleh mengubah profil (terutama peran, unit_id,
--     aktif, wajib_ganti_password) — dua lapis pengaman:
--
--   Lapis 1 (hak akses): anon & authenticated tidak punya insert/update/
--   delete di profiles. Ditegaskan ulang di sini.
--
--   Lapis 2 (trigger): tetap menolak perubahan kolom sensitif dari role
--   anon/authenticated, walaupun suatu saat ada GRANT update yang
--   tidak sengaja ditambahkan. Perubahan hanya lewat service_role
--   (Edge Function) atau pemilik database (SQL Editor).
-- =====================================================================
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
revoke update (peran, unit_id, aktif, wajib_ganti_password)
  on public.profiles from anon, authenticated;

-- security invoker (bawaan): current_user = role pemanggil asli
create or replace function public.lindungi_kolom_profil()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      raise exception 'Profil hanya dibuat oleh sistem' using errcode = '42501';
    end if;

    if new.id                   is distinct from old.id
       or new.peran                is distinct from old.peran
       or new.unit_id              is distinct from old.unit_id
       or new.aktif                is distinct from old.aktif
       or new.wajib_ganti_password is distinct from old.wajib_ganti_password
       or new.dibuat_pada          is distinct from old.dibuat_pada
    then
      raise exception 'Kolom ini tidak boleh diubah dari aplikasi' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.lindungi_kolom_profil() from public, anon, authenticated;

drop trigger if exists lindungi_kolom_profil on public.profiles;
create trigger lindungi_kolom_profil
  before insert or update on public.profiles
  for each row execute function public.lindungi_kolom_profil();

-- =====================================================================
-- B1. Penjaga kolom arsip (security invoker)
--
-- RLS tidak bisa membatasi KOLOM per peran, jadi trigger ini:
--   * mengisi dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada,
--     dihapus_pada, dihapus_oleh dari sisi database (tidak bisa dipalsu)
--   * id, unit_id, dibuat_* tidak bisa berubah setelah dibuat
--   * hanya Operator yang boleh mengisi/mengosongkan dihapus_pada
--   * file_path baru wajib file yang diunggah user itu sendiri
--     (mencegah arsip "menunjuk" file milik arsip lain, mis. Rahasia)
--
-- Aturan pengisian otomatis hanya berlaku untuk role authenticated.
-- Perubahan dari SQL Editor (postgres) / service_role tidak dipaksa.
-- =====================================================================
create or replace function public.jaga_kolom_arsip()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_dari_web boolean := current_user = 'authenticated';
begin
  if tg_op = 'INSERT' then
    if v_dari_web then
      new.dibuat_oleh := auth.uid();
      new.dibuat_pada := now();
      new.diubah_oleh := null;
      new.diubah_pada := null;
      new.dihapus_pada := null;
      new.dihapus_oleh := null;

      if new.file_path is not null and not privat.file_milik_saya(new.file_path) then
        raise exception 'File tidak ditemukan atau bukan unggahan Anda'
          using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  -- UPDATE: kolom identitas & pembuat tidak pernah berubah
  new.id          := old.id;
  new.unit_id     := old.unit_id;
  new.dibuat_oleh := old.dibuat_oleh;
  new.dibuat_pada := old.dibuat_pada;

  if v_dari_web then
    new.diubah_oleh := auth.uid();
    new.diubah_pada := now();

    -- Hapus ke Tempat Sampah / pulihkan: khusus Operator
    if new.dihapus_pada is distinct from old.dihapus_pada then
      if (select privat.peran_saya()) is distinct from 'operator' then
        raise exception 'Hanya Operator yang boleh menghapus atau memulihkan arsip'
          using errcode = '42501';
      end if;
      if new.dihapus_pada is null then
        new.dihapus_oleh := null;          -- pulihkan
      else
        new.dihapus_pada := now();         -- waktu dari server, tidak bisa dipalsu
        new.dihapus_oleh := auth.uid();
      end if;
    else
      new.dihapus_oleh := old.dihapus_oleh;
    end if;

    -- Ganti file: file baru wajib unggahan sendiri
    if new.file_path is distinct from old.file_path
       and new.file_path is not null
       and not privat.file_milik_saya(new.file_path) then
      raise exception 'File tidak ditemukan atau bukan unggahan Anda'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_kolom_arsip() from public, anon, authenticated;

drop trigger if exists jaga_kolom_arsip on public.arsip;
create trigger jaga_kolom_arsip
  before insert or update on public.arsip
  for each row execute function public.jaga_kolom_arsip();

-- =====================================================================
-- B2. Kategori maksimal dua tingkat (kategori -> sub-kategori)
-- security definer: pengecekan melihat semua kategori, tidak terhalang RLS
-- =====================================================================
create or replace function public.jaga_tingkat_kategori()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.induk_id is not null then
    if exists (
      select 1 from public.kategori k
      where k.id = new.induk_id and k.induk_id is not null
    ) then
      raise exception 'Sub-kategori tidak boleh punya sub-kategori';
    end if;

    if tg_op = 'UPDATE' and exists (
      select 1 from public.kategori k where k.induk_id = new.id
    ) then
      raise exception 'Kategori yang punya sub-kategori tidak bisa dijadikan sub-kategori';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_tingkat_kategori() from public, anon, authenticated;

drop trigger if exists jaga_tingkat_kategori on public.kategori;
create trigger jaga_tingkat_kategori
  before insert or update of induk_id on public.kategori
  for each row execute function public.jaga_tingkat_kategori();

-- =====================================================================
-- B3. Relasi wajib satu unit (security definer: tidak terhalang RLS)
--
--   * arsip.kategori_id dan arsip.lokasi_id (bila diisi) harus menunjuk
--     baris dengan unit_id yang sama dengan arsip
--   * kategori.induk_id (bila diisi) harus menunjuk kategori dengan
--     unit_id yang sama
--
-- Lapis kedua di samping foreign key komposit (id, unit_id) di
-- 01-tabel.sql, dengan pesan error yang jelas. Pesan sengaja tidak
-- membedakan "tidak ada" dan "milik unit lain" supaya tidak bisa dipakai
-- menebak data unit lain.
--
-- Trigger arsip bernama jaga_unit_relasi_arsip supaya berjalan SETELAH
-- jaga_kolom_arsip (urutan abjad), jadi yang dicek adalah unit_id akhir.
-- =====================================================================
create or replace function public.jaga_unit_relasi_arsip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kategori_id is not null and not exists (
    select 1 from public.kategori k
    where k.id = new.kategori_id and k.unit_id = new.unit_id
  ) then
    raise exception 'Kategori tidak valid untuk unit ini' using errcode = '23503';
  end if;

  if new.lokasi_id is not null and not exists (
    select 1 from public.lokasi_fisik l
    where l.id = new.lokasi_id and l.unit_id = new.unit_id
  ) then
    raise exception 'Lokasi fisik tidak valid untuk unit ini' using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_unit_relasi_arsip() from public, anon, authenticated;

drop trigger if exists jaga_unit_relasi_arsip on public.arsip;
create trigger jaga_unit_relasi_arsip
  before insert or update on public.arsip
  for each row execute function public.jaga_unit_relasi_arsip();

create or replace function public.jaga_unit_relasi_kategori()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.induk_id is not null and not exists (
    select 1 from public.kategori k
    where k.id = new.induk_id and k.unit_id = new.unit_id
  ) then
    raise exception 'Kategori induk tidak valid untuk unit ini' using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_unit_relasi_kategori() from public, anon, authenticated;

drop trigger if exists jaga_unit_relasi_kategori on public.kategori;
create trigger jaga_unit_relasi_kategori
  before insert or update on public.kategori
  for each row execute function public.jaga_unit_relasi_kategori();

commit;

-- =====================================================================
-- CATATAN: membuat Operator PERTAMA (sekali saja per unit)
--
-- Edge Function kelola-user hanya bisa dipanggil Operator, jadi Operator
-- pertama dibuat manual:
--   1. Jalankan 05-data-awal.sql (baris unit harus sudah ada).
--   2. Dashboard > Authentication > Users > Add user > Create new user,
--      centang "Auto Confirm User", isi password kuat.
--      (Akun ini belum punya profil = belum punya akses.)
--   3. Jalankan SQL berikut di SQL Editor, ganti email & nama.
--      JANGAN simpan email/nama asli di file repo.
--
-- insert into public.profiles (id, unit_id, nama_lengkap, jabatan, peran, wajib_ganti_password)
-- select u.id,
--        (select id from public.unit where nama = 'SMK Al Falah Rumbia'),
--        'Nama Operator', 'Operator', 'operator', false
-- from auth.users u
-- where u.email = 'email-operator@contoh.sch.id';
--
-- Operator kedua dan user lain dibuat lewat menu Kelola User.
-- =====================================================================
