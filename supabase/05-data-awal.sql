-- =====================================================================
-- 05-data-awal.sql — Data awal (aman dijalankan ulang)
--
-- Hanya data umum lembaga. JANGAN menulis data pribadi, email, atau
-- password di file ini (repo public).
-- Data kategori awal & lokasi fisik contoh: 06-kategori-awal.sql.
-- =====================================================================

begin;

-- Unit pertama — hanya bila belum ada unit sama sekali.
-- Nama sengaja KOSONG: diisi Master Admin di Pengaturan -> Profil
-- sekolah (sampai diisi, aplikasi menampilkan "Arsip Digital").
-- Jenjang bawaan SMK; ganti di SQL Editor bila klien SMP / Yayasan:
--   update public.unit set jenjang = 'SMP';
insert into public.unit (nama, jenjang)
select '', 'SMK'
where not exists (select 1 from public.unit);

-- Pengaturan bawaan untuk setiap unit yang belum punya
insert into public.pengaturan (unit_id)
select u.id
from public.unit u
where not exists (
  select 1 from public.pengaturan p where p.unit_id = u.id
);

commit;
