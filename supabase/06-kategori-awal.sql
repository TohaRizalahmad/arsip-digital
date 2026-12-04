-- =====================================================================
-- 06-kategori-awal.sql — Kategori awal & lokasi fisik contoh
--                         untuk unit SMK Al Falah Rumbia
--
-- * 9 kategori utama + sub-kategori sesuai docs/rancangan.md.
-- * 3 lokasi fisik contoh (boleh diubah/dihapus Operator di Pengaturan).
-- * Aman dijalankan ulang: data yang sudah ada dilewati, tidak dobel.
--   - Kategori memakai constraint kategori_nama_unik
--     (unit_id, induk_id, nama) -> on conflict do nothing.
--   - Lokasi dicek dengan not exists (lemari, rak, box sama).
--   Kategori yang sudah diubah Operator (urutan/aktif) TIDAK ditimpa.
--   Catatan: bila Operator mengganti NAMA kategori, menjalankan ulang
--   file ini akan menambahkan lagi kategori dengan nama lama.
--
-- Jalankan di SQL Editor setelah 05-data-awal.sql.
-- Tidak berisi data pribadi (repo public).
-- =====================================================================

begin;

-- Pastikan unitnya ada tepat satu
do $$
declare
  v_jumlah integer;
begin
  select count(*) into v_jumlah from public.unit where nama = 'SMK Al Falah Rumbia';
  if v_jumlah = 0 then
    raise exception 'Unit "SMK Al Falah Rumbia" belum ada. Jalankan 05-data-awal.sql dulu.';
  elsif v_jumlah > 1 then
    raise exception 'Ada % unit bernama "SMK Al Falah Rumbia". Rapikan dulu tabel unit.', v_jumlah;
  end if;
end
$$;

-- =====================================================================
-- 1. Kategori utama
-- =====================================================================
with u as (
  select id from public.unit where nama = 'SMK Al Falah Rumbia'
),
data (nama, urutan) as (
  values
    ('Persuratan',          1),
    ('Kelembagaan',         2),
    ('Kepegawaian (GTK)',   3),
    ('Kesiswaan',           4),
    ('Kurikulum',           5),
    ('Hubin',               6),
    ('Sarana & Prasarana',  7),
    ('Keuangan',            8),
    ('Rapat & Kegiatan',    9)
)
insert into public.kategori (unit_id, nama, induk_id, urutan)
select u.id, d.nama, null, d.urutan
from u cross join data d
on conflict on constraint kategori_nama_unik do nothing;

-- =====================================================================
-- 2. Sub-kategori (induk dicari dari nama kategori utama di unit ini)
-- =====================================================================
with u as (
  select id from public.unit where nama = 'SMK Al Falah Rumbia'
),
data (induk, nama, urutan) as (
  values
    ('Persuratan', 'Surat masuk',   1),
    ('Persuratan', 'Surat keluar',  2),
    ('Persuratan', 'Undangan',      3),
    ('Persuratan', 'Surat edaran',  4),
    ('Persuratan', 'Nota dinas',    5),

    ('Kelembagaan', 'SK pendirian/izin operasional', 1),
    ('Kelembagaan', 'Akreditasi',                    2),
    ('Kelembagaan', 'Profil sekolah',                3),
    ('Kelembagaan', 'Renstra/RKS',                   4),
    ('Kelembagaan', 'MoU',                           5),
    ('Kelembagaan', 'Akta yayasan',                  6),

    ('Kepegawaian (GTK)', 'SK pengangkatan/mutasi', 1),
    ('Kepegawaian (GTK)', 'Data guru & tendik',     2),
    ('Kepegawaian (GTK)', 'Sertifikat pendidik',    3),
    ('Kepegawaian (GTK)', 'SKP',                    4),
    ('Kepegawaian (GTK)', 'Surat tugas',            5),

    ('Kesiswaan', 'Data PPDB',                  1),
    ('Kesiswaan', 'Buku induk',                 2),
    ('Kesiswaan', 'Mutasi siswa',               3),
    ('Kesiswaan', 'Prestasi',                   4),
    ('Kesiswaan', 'Beasiswa/PIP',               5),
    ('Kesiswaan', 'Tata tertib & pelanggaran',  6),

    ('Kurikulum', 'KOSP',              1),
    ('Kurikulum', 'Jadwal pelajaran',  2),
    ('Kurikulum', 'Perangkat ajar',    3),
    ('Kurikulum', 'Nilai & rapor',     4),
    ('Kurikulum', 'Asesmen',           5),
    ('Kurikulum', 'Ijazah/SKL',        6),

    ('Hubin', 'PKL/Prakerin',          1),
    ('Hubin', 'MoU DU/DI',             2),
    ('Hubin', 'Uji kompetensi (UKK)',  3),
    ('Hubin', 'Sertifikasi/LSP',       4),
    ('Hubin', 'Alumni & BKK',          5),

    ('Sarana & Prasarana', 'Inventaris',                 1),
    ('Sarana & Prasarana', 'Berita acara serah terima',  2),
    ('Sarana & Prasarana', 'Pemeliharaan',               3),
    ('Sarana & Prasarana', 'Bukti pengadaan',            4),

    ('Keuangan', 'RKAS',                        1),
    ('Keuangan', 'BOS (laporan & SPJ)',         2),
    ('Keuangan', 'Bukti kas',                   3),
    ('Keuangan', 'Laporan pertanggungjawaban',  4),
    ('Keuangan', 'SPP',                         5),

    ('Rapat & Kegiatan', 'Notulen rapat',       1),
    ('Rapat & Kegiatan', 'Laporan kegiatan',    2),
    ('Rapat & Kegiatan', 'Dokumentasi foto',    3),
    ('Rapat & Kegiatan', 'Proposal kegiatan',   4)
)
insert into public.kategori (unit_id, nama, induk_id, urutan)
select u.id, d.nama, k.id, d.urutan
from u
cross join data d
join public.kategori k
  on k.unit_id = u.id
 and k.induk_id is null
 and k.nama = d.induk
on conflict on constraint kategori_nama_unik do nothing;

-- =====================================================================
-- 3. Lokasi fisik contoh
-- =====================================================================
with u as (
  select id from public.unit where nama = 'SMK Al Falah Rumbia'
),
data (lemari, rak, box, keterangan) as (
  values
    ('Lemari A', 'Rak 1', 'Box 1', 'Ruang TU'),
    ('Lemari A', 'Rak 2', 'Box 2', 'Ruang TU'),
    ('Lemari B', 'Rak 1', 'Box 1', 'Ruang Kepala Sekolah')
)
insert into public.lokasi_fisik (unit_id, lemari, rak, box, keterangan)
select u.id, d.lemari, d.rak, d.box, d.keterangan
from u cross join data d
where not exists (
  select 1
  from public.lokasi_fisik l
  where l.unit_id = u.id
    and l.lemari = d.lemari
    and l.rak is not distinct from d.rak
    and l.box is not distinct from d.box
);

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah bila perlu):
--
-- select k.nama as kategori, count(s.id) as jumlah_sub
-- from public.kategori k
-- left join public.kategori s on s.induk_id = k.id
-- where k.induk_id is null
-- group by k.nama, k.urutan
-- order by k.urutan;
--   -> 9 baris; jumlah sub: 5, 6, 5, 6, 6, 5, 4, 5, 4 (total 46)
--
-- select lemari, rak, box, keterangan from public.lokasi_fisik order by 1, 2, 3;
--   -> 3 baris
-- =====================================================================
