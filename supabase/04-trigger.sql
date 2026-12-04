-- =====================================================================
-- 04-trigger.sql — Fungsi & trigger database
--
-- Bagian A (Tahap 4): profil user & penjaga akun Operator
-- Bagian berikutnya (arsip, kategori, log) ditambahkan di tahap lanjut.
--
-- Semua fungsi:
--   * security definer + set search_path = '' (cegah pembajakan search_path)
--   * hak execute dicabut dari public, anon, authenticated
--
-- Jalankan di SQL Editor Supabase (sebagai pemilik / postgres)
-- setelah 01-tabel.sql dan 01b-tambah-kolom.sql
-- (trigger A4 memakai kolom wajib_ganti_password).
-- =====================================================================

begin;

-- =====================================================================
-- A1. Buat profil otomatis saat user baru dibuat di Supabase Auth
--
-- Data diambil HANYA dari raw_app_meta_data (app_metadata), yang hanya
-- bisa diisi service_role (Edge Function kelola-user). JANGAN pernah
-- memakai raw_user_meta_data: isinya bisa diubah user sendiri.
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
  if coalesce(new.is_anonymous, false) or (v_meta ->> 'unit_id') is null then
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
  );

  return new;
end;
$$;

revoke execute on function public.buat_profil_user_baru() from public, anon, authenticated;

drop trigger if exists buat_profil_setelah_user_dibuat on auth.users;
create trigger buat_profil_setelah_user_dibuat
  after insert on auth.users
  for each row execute function public.buat_profil_user_baru();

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
