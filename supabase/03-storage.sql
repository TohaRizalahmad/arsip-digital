-- =====================================================================
-- 03-storage.sql — Bucket `arsip` & aturan akses file (Tahap 5)
--
-- Pola path file:  <unit_id>/<tahun>/<uuid-acak>.<ext>
--   contoh: 3f1c...e9/2026/8a2b...41.pdf
--   (uuid dibuat front-end dengan crypto.randomUUID() sebelum upload)
--
-- Alur: upload file -> simpan baris arsip dengan file_path tsb.
--   * Upload hanya ke folder unit sendiri, nama sesuai pola, tanpa timpa.
--   * File hanya bisa dibaca/diunduh bila baris arsipnya terbaca oleh
--     user itu (menumpang RLS tabel arsip -> Rahasia & unit ikut terjaga).
--   * Tidak ada policy UPDATE: file tidak bisa ditimpa atau dipindah.
--
-- Jalankan setelah 02-rls.sql. Aman dijalankan ulang.
-- =====================================================================

begin;

-- =====================================================================
-- Bucket: WAJIB private, maks 5 MB, hanya PDF/JPG/PNG/DOCX
-- (dipaksa ulang bila sudah ada)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'arsip', 'arsip', false, 5242880,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set public             = false,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- =====================================================================
-- Helper file (security definer: TIDAK terhalang RLS, supaya status
-- file dinilai dari seluruh data, termasuk arsip Rahasia yang tidak
-- terlihat oleh Staf)
-- =====================================================================

-- Apakah objek di bucket arsip ini diunggah oleh user yang login?
create or replace function privat.file_milik_saya(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from storage.objects o
    where o.bucket_id = 'arsip'
      and o.name = p_path
      and o.owner_id = (auth.uid())::text
  )
$$;

-- Status pemakaian file oleh tabel arsip:
--   'kosong' = belum/tidak dipakai arsip mana pun
--   'aktif'  = dipakai arsip yang belum dihapus
--   'sampah' = dipakai arsip yang ada di Tempat Sampah
create or replace function privat.status_file(p_path text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.arsip a where a.file_path = p_path) then 'kosong'
    when exists (select 1 from public.arsip a where a.file_path = p_path and a.dihapus_pada is null) then 'aktif'
    else 'sampah'
  end
$$;

revoke execute on function privat.file_milik_saya(text), privat.status_file(text) from public, anon;
grant  execute on function privat.file_milik_saya(text), privat.status_file(text) to authenticated;

-- =====================================================================
-- Policy storage.objects (bucket arsip saja)
-- =====================================================================

-- Baca / unduh / buat signed URL:
--   * file milik arsip yang terbaca oleh user (RLS arsip berlaku), atau
--   * file unggahan sendiri yang belum dipakai arsip (perlu untuk
--     membersihkan upload yang gagal disimpan)
drop policy if exists arsip_file_select on storage.objects;
create policy arsip_file_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'arsip'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (
      exists (select 1 from public.arsip a where a.file_path = storage.objects.name)
      or (owner_id = (select auth.uid())::text and privat.status_file(name) = 'kosong')
    )
  );

-- Upload: folder unit sendiri, nama sesuai pola, ekstensi diizinkan
drop policy if exists arsip_file_insert on storage.objects;
create policy arsip_file_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'arsip'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|docx)$'
  );

-- Hapus file:
--   * Operator: file yang tidak dipakai arsip aktif (hapus permanen
--     dari Tempat Sampah, atau sisa upload)
--   * Pengunggah: file sendiri yang belum dipakai arsip mana pun
drop policy if exists arsip_file_delete on storage.objects;
create policy arsip_file_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'arsip'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (
      ((select privat.peran_saya()) = 'operator' and privat.status_file(name) <> 'aktif')
      or (owner_id = (select auth.uid())::text and privat.status_file(name) = 'kosong')
    )
  );

-- Sengaja TIDAK ada policy UPDATE (tanpa upsert, tanpa pindah file).

commit;
