-- =====================================================================
-- 13-catat-login.sql — Catatan login & perangkat (Batch 2)
--
-- 1. public.catat_login(p_perangkat)
--      Dipanggil halaman login setelah berhasil masuk. Menambah satu
--      baris log_aktivitas aksi 'login' dengan detail
--      {"perangkat": "mobile" | "tablet" | "desktop"}.
-- 2. public.login_perangkat_terakhir()
--      Perangkat & waktu login terakhir per user, untuk kolom Perangkat
--      di Kelola User.
--
-- Keamanan:
--   * Pelaku SELALU auth.uid() dan unit diambil dari profiles; fungsi
--     tidak menerima id user/unit dari browser.
--   * Perangkat hanya dari daftar tetap (mobile/tablet/desktop); nilai
--     lain ditolak. Tidak menyimpan user-agent mentah maupun IP.
--   * Batas: 1 catatan per user per 5 menit (advisory lock per user
--     supaya permintaan serentak tidak lolos berdua). Kelebihan
--     diabaikan diam-diam (return false), bukan error.
--   * Akun nonaktif / tanpa profil tidak dicatat. Akun dengan password
--     sementara tetap dicatat (itu login sungguhan).
--   * catat_login security definer + search_path kosong, hanya bisa
--     INSERT; hak eksekusi dicabut dari public & anon.
--   * login_perangkat_terakhir security INVOKER: tetap tunduk RLS
--     log_select (hanya Master Admin & Admin unit sendiri).
--
-- Batasan (didokumentasikan, bukan celah yang bisa ditutup dari web):
--   * Jenis perangkat ditentukan browser, jadi bisa dipalsukan. Hanya
--     informasi, jangan dipakai untuk keputusan keamanan.
--   * Pencatatan dilakukan halaman login; orang yang login lewat API
--     langsung bisa melewatinya. Waktu login resmi tetap dari
--     Supabase Auth (kolom "Login terakhir" di Kelola User).
--
-- Tidak mengubah tabel, RLS, atau grant tabel. Aman dijalankan ulang.
-- Jalankan setelah 12-indeks.sql.
-- =====================================================================

begin;

-- Indeks untuk cek batas 5 menit & daftar perangkat terakhir
create index if not exists log_aktivitas_login_idx
  on public.log_aktivitas (user_id, waktu desc)
  where aksi = 'login';

-- =====================================================================
-- 1. Catat login
-- =====================================================================
create or replace function public.catat_login(p_perangkat text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_unit uuid;
begin
  if v_uid is null then
    raise exception 'Belum login' using errcode = '42501';
  end if;

  if p_perangkat is null or p_perangkat not in ('mobile', 'tablet', 'desktop') then
    raise exception 'Perangkat tidak valid' using errcode = '22023';
  end if;

  select p.unit_id into v_unit
  from public.profiles p
  where p.id = v_uid and p.aktif;

  if v_unit is null then
    return false; -- akun nonaktif / tanpa profil: tidak dicatat
  end if;

  -- Satu pencatatan per user dalam satu waktu (kunci lepas di akhir transaksi)
  perform pg_advisory_xact_lock(hashtextextended('catat_login:' || v_uid::text, 0));

  if exists (
    select 1 from public.log_aktivitas l
    where l.user_id = v_uid
      and l.aksi = 'login'
      and l.waktu > now() - interval '5 minutes'
  ) then
    return false;
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (v_unit, v_uid, 'login', null, null, jsonb_build_object('perangkat', p_perangkat));

  return true;
end;
$$;

revoke execute on function public.catat_login(text) from public, anon;
grant  execute on function public.catat_login(text) to authenticated;

-- =====================================================================
-- 2. Perangkat login terakhir per user (tunduk RLS log_select)
-- =====================================================================
create or replace function public.login_perangkat_terakhir()
returns table (user_id uuid, waktu timestamptz, perangkat text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (l.user_id)
    l.user_id,
    l.waktu,
    l.detail ->> 'perangkat'
  from public.log_aktivitas l
  where l.aksi = 'login'
    and l.user_id is not null
  order by l.user_id, l.waktu desc
$$;

revoke execute on function public.login_perangkat_terakhir() from public, anon;
grant  execute on function public.login_perangkat_terakhir() to authenticated;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select p.proname, p.prosecdef,
--        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_boleh,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_boleh
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname in ('catat_login', 'login_perangkat_terakhir');
--   -> catat_login: prosecdef true; login_perangkat_terakhir: false;
--      anon_boleh false, auth_boleh true untuk keduanya
-- =====================================================================
