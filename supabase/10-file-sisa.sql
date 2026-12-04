-- =====================================================================
-- 10-file-sisa.sql — Pembersihan file sisa upload (Tahap 8)
--
-- "File sisa" = objek di bucket arsip yang TIDAK dipakai arsip mana pun
-- (termasuk arsip di Tempat Sampah), misalnya upload yang gagal
-- disimpan atau tab yang ditutup sebelum form dikirim.
--
-- Alur di halaman Pengaturan (khusus Operator):
--   1. daftar_file_sisa()       -> daftar nama file sisa unit sendiri
--   2. storage.remove([...])    -> dijaga policy arsip_file_delete
--                                  (Operator, unit sendiri, status <> 'aktif')
--   3. catat_bersihkan_file()   -> satu baris log 'bersihkan'
--
-- Keamanan:
--   * Kedua fungsi security definer + search_path kosong; hak eksekusi
--     dicabut dari public & anon, hanya authenticated.
--   * Hanya Operator aktif (privat.peran_saya / unit_saya NULL bila akun
--     nonaktif atau wajib ganti password) dan hanya folder unit sendiri.
--   * File yang berumur < 24 jam TIDAK dianggap sisa, supaya upload yang
--     sedang berlangsung (form belum disimpan) tidak ikut terhapus.
--   * File arsip di Tempat Sampah tidak pernah masuk daftar: hanya hilang
--     lewat Hapus permanen.
--   * Penghapusan tetap lewat Storage API sehingga policy storage yang
--     memutuskan; nama karangan dari browser tidak bisa menghapus file
--     unit lain atau file yang masih dipakai.
--   * Pencatat log hanya menerima nama berpola unit sendiri yang memang
--     SUDAH tidak ada di storage dan tidak dipakai arsip; pelaku =
--     auth.uid(). Isinya hanya nama file (UUID), tanpa judul/isi arsip.
--
-- Jalankan setelah 09-log-otomatis.sql (butuh aksi 'bersihkan').
-- Aman dijalankan ulang.
-- =====================================================================

begin;

-- =====================================================================
-- 1. Daftar file sisa (umur > 24 jam)
-- =====================================================================
create or replace function public.daftar_file_sisa()
returns table (nama text, ukuran bigint, dibuat_pada timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.name,
    coalesce((o.metadata ->> 'size')::bigint, 0),
    o.created_at
  from storage.objects o
  where (select privat.peran_saya()) = 'operator'
    and o.bucket_id = 'arsip'
    and (storage.foldername(o.name))[1] = (select privat.unit_saya())::text
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.arsip a where a.file_path = o.name)
  order by o.created_at, o.name
  limit 1000
$$;

revoke all on function public.daftar_file_sisa() from public, anon;
grant execute on function public.daftar_file_sisa() to authenticated;

-- =====================================================================
-- 2. Catat pembersihan ke log_aktivitas
-- =====================================================================
create or replace function public.catat_bersihkan_file(p_nama text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit uuid := privat.unit_saya();
  v_nama text[];
begin
  if v_unit is null or privat.peran_saya() is distinct from 'operator' then
    raise exception 'Hanya Operator yang boleh mencatat pembersihan file.'
      using errcode = '42501';
  end if;

  if p_nama is null or cardinality(p_nama) = 0 then
    return 0;
  end if;
  if cardinality(p_nama) > 1000 then
    raise exception 'Terlalu banyak file dalam satu kali pencatatan.'
      using errcode = '22023';
  end if;

  select array_agg(distinct n order by n)
    into v_nama
  from unnest(p_nama) as n
  where n ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|docx)$'
    and split_part(n, '/', 1) = v_unit::text
    -- benar-benar sudah terhapus & tidak dipakai arsip
    and not exists (select 1 from storage.objects o where o.bucket_id = 'arsip' and o.name = n)
    and not exists (select 1 from public.arsip a where a.file_path = n);

  if v_nama is null then
    return 0;
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (
    v_unit, auth.uid(), 'bersihkan', 'storage', null,
    jsonb_build_object('jumlah', cardinality(v_nama), 'file', to_jsonb(v_nama))
  );

  return cardinality(v_nama);
end;
$$;

revoke all on function public.catat_bersihkan_file(text[]) from public, anon;
grant execute on function public.catat_bersihkan_file(text[]) to authenticated;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select p.proname,
--        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_boleh,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_boleh
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname in ('daftar_file_sisa', 'catat_bersihkan_file');
--   -> anon_boleh = false, auth_boleh = true
--
-- Di SQL Editor (tanpa login) daftar_file_sisa() mengembalikan 0 baris,
-- karena peran_saya() kosong. Uji sebenarnya lewat Pengaturan (Operator).
-- =====================================================================
