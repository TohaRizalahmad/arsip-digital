-- =====================================================================
-- 07-unduh.sql — Pendukung Edge Function `unduh` (Tahap 7c)
--
-- 1. service_role boleh MENAMBAH baris log_aktivitas (hanya insert,
--    tanpa update/delete), supaya Edge Function bisa mencatat aksi
--    "unduh" dengan pelaku yang benar.
--
-- 2. Policy baca storage diperketat. Sebelumnya browser bisa membuat
--    signed URL sendiri untuk file arsip yang terbaca, sehingga unduhan
--    bisa lolos tanpa tercatat di Log. Sekarang file arsip AKTIF hanya
--    bisa dibuka lewat Edge Function `unduh` (service_role).
--    Browser masih boleh "melihat" (select) file yang memang boleh ia
--    hapus, karena storage butuh hak select untuk menghapus:
--      * Operator : file yang tidak dipakai arsip aktif
--                   (hapus permanen dari Tempat Sampah, file sisa)
--      * Pengunggah: file sendiri yang belum dipakai arsip mana pun
--                   (batal simpan, ganti file saat edit)
--    Sisa celah kecil: Operator masih bisa membuat signed URL sendiri
--    untuk file arsip di Tempat Sampah.
--
-- Tidak mengubah 02/03; file ini menggantikan policy arsip_file_select.
-- Jalankan setelah 06-kategori-awal.sql. Aman dijalankan ulang.
-- =====================================================================

begin;

-- =====================================================================
-- 1. Hak service_role di log_aktivitas: insert kolom tertentu saja
--    (id & waktu diisi database)
-- =====================================================================
grant insert (unit_id, user_id, aksi, tabel, data_id, detail)
  on public.log_aktivitas to service_role;

-- Sequence kolom identity (aman bila tidak diperlukan)
do $$
declare
  v_seq text := pg_get_serial_sequence('public.log_aktivitas', 'id');
begin
  if v_seq is not null then
    execute format('grant usage on sequence %s to service_role', v_seq);
  end if;
end
$$;

-- Ditegaskan: tidak ada yang boleh mengubah/menghapus log dari API
revoke update, delete, truncate on public.log_aktivitas from anon, authenticated, service_role;

-- =====================================================================
-- 2. Policy baca storage yang lebih ketat
-- =====================================================================
drop policy if exists arsip_file_select on storage.objects;
create policy arsip_file_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'arsip'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (
      ((select privat.peran_saya()) = 'operator' and privat.status_file(name) <> 'aktif')
      or (owner_id = (select auth.uid())::text and privat.status_file(name) = 'kosong')
    )
  );

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select grantee, privilege_type, column_name
-- from information_schema.column_privileges
-- where table_schema = 'public' and table_name = 'log_aktivitas'
--   and grantee = 'service_role'
-- order by column_name;
--   -> 6 baris INSERT (aksi, data_id, detail, tabel, unit_id, user_id)
--
-- select policyname, qual from pg_policies
-- where schemaname = 'storage' and policyname = 'arsip_file_select';
--   -> qual tidak lagi berisi "exists (select 1 from arsip ...)"
-- =====================================================================
