-- =====================================================================
-- 12-indeks.sql — Indeks untuk foreign key & daftar arsip (Tahap 9)
--
-- Tindak lanjut Performance Advisor (INFO "unindexed foreign keys"):
--   FK gabungan perlu indeks yang kolomnya SAMA urutannya dengan FK,
--   supaya pengecekan saat kategori/lokasi/profil dihapus tidak perlu
--   memindai seluruh tabel arsip.
--
--   FK                                   Indeks baru                 Menggantikan
--   arsip (kategori_id, unit_id)         arsip_kategori_unit_idx     arsip_kategori_id_idx
--   arsip (lokasi_id, unit_id)           arsip_lokasi_unit_idx       arsip_lokasi_id_idx
--   arsip.diubah_oleh                    arsip_diubah_oleh_idx       —
--   arsip.dihapus_oleh                   arsip_dihapus_oleh_idx      —
--   kategori (induk_id, unit_id)         kategori_induk_unit_idx     kategori_induk_id_idx
--
--   Indeks satu kolom lama dihapus karena kolom pertamanya sama dengan
--   indeks gabungan baru (filter kategori_id / lokasi_id / induk_id
--   tetap bisa memakai indeks gabungan).
--
-- Daftar arsip (halaman Data Arsip & Dashboard):
--   arsip_daftar_idx (unit_id, tanggal_dokumen desc nulls last,
--   dibuat_pada desc) WHERE dihapus_pada IS NULL — sama dengan urutan
--   tampilan, jadi halaman pertama bisa dibaca langsung tanpa
--   mengurutkan semua arsip unit.
--
-- Tidak mengubah data, RLS, atau grant. Indeks "belum terpakai" dari
-- advisor sengaja dibiarkan (data masih sedikit).
--
-- CREATE INDEX biasa (bukan CONCURRENTLY) supaya bisa dalam satu
-- transaksi; tabel kecil sehingga kunci tulis hanya sesaat.
-- Aman dijalankan ulang. Jalankan setelah 11-cabut-hak-sisa.sql.
-- =====================================================================

begin;

-- arsip -> kategori
create index if not exists arsip_kategori_unit_idx on public.arsip (kategori_id, unit_id);
drop index if exists public.arsip_kategori_id_idx;

-- arsip -> lokasi_fisik
create index if not exists arsip_lokasi_unit_idx on public.arsip (lokasi_id, unit_id);
drop index if exists public.arsip_lokasi_id_idx;

-- arsip -> profiles (pengubah & penghapus)
create index if not exists arsip_diubah_oleh_idx  on public.arsip (diubah_oleh);
create index if not exists arsip_dihapus_oleh_idx on public.arsip (dihapus_oleh);

-- kategori -> kategori induk
create index if not exists kategori_induk_unit_idx on public.kategori (induk_id, unit_id);
drop index if exists public.kategori_induk_id_idx;

-- Daftar arsip aktif, urut seperti tampilan
create index if not exists arsip_daftar_idx
  on public.arsip (unit_id, tanggal_dokumen desc nulls last, dibuat_pada desc)
  where dihapus_pada is null;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select indexname, indexdef from pg_indexes
-- where schemaname = 'public' and tablename in ('arsip', 'kategori')
-- order by 1;
--   -> ada 6 indeks baru di atas; arsip_kategori_id_idx,
--      arsip_lokasi_id_idx, kategori_induk_id_idx sudah tidak ada
--
-- Lalu buka lagi Performance Advisor: peringatan "unindexed foreign
-- keys" untuk kelima FK di atas hilang.
-- =====================================================================
