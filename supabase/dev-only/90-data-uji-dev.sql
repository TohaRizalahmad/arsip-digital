-- =====================================================================
-- 90-data-uji-dev.sql — Data contoh untuk uji Tahap 9 (HANYA arsip-dev)
--
-- JANGAN dijalankan di arsip-prod. Bukan bagian dari urutan 01–12.
-- Lokasi: supabase/dev-only/ — seluruh isi folder ini khusus arsip-dev.
--
-- Isi: 80 arsip fiktif di unit SMK untuk uji kecepatan tabel, filter,
-- laporan, dan log.
--   * judul diawali "UJI-", keterangan berisi penanda [DATA-UJI-TAHAP-9]
--   * tanpa file (file_path kosong), tanpa data pribadi
--   * tahun berjalan dan 3 tahun sebelumnya; ±1 dari 7 Rahasia,
--     ±1 dari 9 tanpa tanggal dokumen, 5 di Tempat Sampah
--   * pembuat = Operator aktif pertama di unit SMK
--
-- Dijalankan sebagai postgres (melewati RLS). Trigger log TIDAK
-- dimatikan: setiap baris tercatat di Log Aktivitas sebagai "Tambah"
-- dengan pelaku "Sistem", dan penghapusan nanti tercatat sebagai
-- "Hapus permanen". Log memang tidak bisa dihapus.
--
-- Aman dijalankan ulang: bila data uji sudah ada, tidak menambah lagi.
-- =====================================================================

-- =====================================================================
-- BAGIAN 1 — TAMBAH DATA CONTOH
-- =====================================================================
begin;

do $$
declare
  v_jumlah_unit int;
  v_unit        uuid;
  v_operator    uuid;
  v_jumlah_kat  int;
  v_ditambah    int;
begin
  select count(*) into v_jumlah_unit from public.unit where jenjang = 'SMK';
  if v_jumlah_unit <> 1 then
    raise exception 'Harus tepat satu unit SMK (ditemukan %).', v_jumlah_unit;
  end if;
  select id into v_unit from public.unit where jenjang = 'SMK';

  select id into v_operator
  from public.profiles
  where unit_id = v_unit and peran = 'operator' and aktif
  order by dibuat_pada
  limit 1;
  if v_operator is null then
    raise exception 'Belum ada Operator aktif di unit SMK.';
  end if;

  select count(*) into v_jumlah_kat from public.kategori where unit_id = v_unit and aktif;
  if v_jumlah_kat = 0 then
    raise exception 'Unit SMK belum punya kategori aktif (jalankan 06-kategori-awal.sql).';
  end if;

  if exists (
    select 1 from public.arsip
    where unit_id = v_unit and keterangan like '%[DATA-UJI-TAHAP-9]%'
  ) then
    raise notice 'Data uji sudah ada, tidak ditambah lagi.';
    return;
  end if;

  with
  kat as (
    select id, (row_number() over (order by urutan, nama) - 1)::int as n, count(*) over ()::int as total
    from public.kategori where unit_id = v_unit and aktif
  ),
  lok as (
    select id, (row_number() over (order by lemari, rak, box) - 1)::int as n, count(*) over ()::int as total
    from public.lokasi_fisik where unit_id = v_unit
  ),
  g as (
    select i, (extract(year from now())::int - (i % 4)) as th
    from generate_series(1, 80) as i
  )
  insert into public.arsip (
    unit_id, nomor_arsip, judul, kategori_id, tanggal_dokumen, tahun,
    asal_tujuan, keterangan, rahasia, lokasi_id,
    dibuat_oleh, dibuat_pada, dihapus_pada, dihapus_oleh
  )
  select
    v_unit,
    format('UJI/%s/%s', lpad(g.i::text, 3, '0'), g.th),
    format('UJI-%s %s', lpad(g.i::text, 3, '0'), (array[
      'Surat undangan rapat komite',
      'Laporan kegiatan praktik kerja lapangan',
      'SK pembagian tugas mengajar',
      'Surat edaran libur semester',
      'Daftar hadir ujian sekolah',
      'Proposal kegiatan OSIS',
      'Berita acara serah terima barang',
      'Surat keterangan aktif siswa (contoh)',
      'Notulen rapat dewan guru',
      'Laporan penggunaan dana BOS (contoh)'
    ])[1 + g.i % 10]),
    k.id,
    case when g.i % 9 = 0 then null
         else make_date(g.th, 1 + g.i % 12, 1 + g.i % 28) end,
    g.th,
    (array['Dinas Pendidikan Provinsi', 'Komite Sekolah', 'Yayasan Al Falah', 'Internal sekolah', null])[1 + g.i % 5],
    'Data contoh untuk uji kecepatan. [DATA-UJI-TAHAP-9]',
    g.i % 7 = 0,
    case when g.i % 3 = 0 then null else l.id end,
    v_operator,
    now() - make_interval(hours => g.i * 7),
    case when g.i % 16 = 0 then now() else null end,
    case when g.i % 16 = 0 then v_operator else null end
  from g
  join kat k on k.n = g.i % k.total
  left join lok l on l.n = g.i % l.total;

  get diagnostics v_ditambah = row_count;
  raise notice '% arsip uji ditambahkan.', v_ditambah;
end
$$;

commit;

-- Cek hasil (jalankan terpisah):
-- select tahun, count(*) as jumlah,
--        count(*) filter (where rahasia) as rahasia,
--        count(*) filter (where dihapus_pada is not null) as di_sampah,
--        count(*) filter (where tanggal_dokumen is null) as tanpa_tanggal
-- from public.arsip
-- where keterangan like '%[DATA-UJI-TAHAP-9]%'
-- group by tahun order by tahun;


-- =====================================================================
-- BAGIAN 2 — HAPUS DATA CONTOH (jalankan terpisah setelah uji selesai)
--
-- Hanya baris yang memenuhi SEMUA syarat: unit SMK, judul diawali
-- "UJI-", berpenanda [DATA-UJI-TAHAP-9], dan tanpa file. Arsip asli
-- yang kebetulan berjudul "UJI-..." tidak ikut terhapus.
-- Dibiarkan sebagai komentar supaya tidak ikut terjalankan.
-- =====================================================================
-- begin;
-- delete from public.arsip a
-- using public.unit u
-- where a.unit_id = u.id
--   and u.jenjang = 'SMK'
--   and a.judul like 'UJI-%'
--   and a.keterangan like '%[DATA-UJI-TAHAP-9]%'
--   and a.file_path is null;
-- commit;
--
-- Sisa baris dari halaman dev/uji-keamanan.html (hanya ada bila sebuah
-- serangan ternyata lolos):
-- delete from public.arsip where judul like 'UJI-SERANGAN-%' and file_path is null;
