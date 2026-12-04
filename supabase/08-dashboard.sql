-- =====================================================================
-- 08-dashboard.sql — Ringkasan pemakaian penyimpanan (Tahap 7d)
--
-- Dashboard dan Pengaturan menampilkan kuota penyimpanan. Staf tidak
-- boleh membaca baris arsip Rahasia (RLS), jadi ia tidak bisa
-- menjumlah ukuran file sendiri. Fungsi ini menghitung di database dan
-- HANYA mengembalikan dua angka total untuk unit pemanggil:
--   jumlah_file : banyaknya arsip yang punya file
--   total_byte  : jumlah ukuran file (termasuk Rahasia & Tempat Sampah,
--                 karena semuanya memakai ruang Storage)
-- Tidak ada judul, id, atau rincian per arsip yang keluar.
--
-- Keamanan:
--   * security definer + search_path kosong (nama tabel ditulis lengkap)
--   * unit diambil dari privat.unit_saya(): NULL bila akun nonaktif atau
--     masih wajib ganti password -> hasil 0, bukan data unit lain
--   * EXECUTE dicabut dari public & anon (Supabase memberi hak eksekusi
--     fungsi baru di schema public ke anon secara bawaan)
--
-- Jalankan setelah 07-unduh.sql. Aman dijalankan ulang.
-- =====================================================================

begin;

create or replace function public.ringkasan_penyimpanan()
returns table (jumlah_file bigint, total_byte bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(a.file_path)::bigint,
    coalesce(sum(a.file_ukuran), 0)::bigint
  from public.arsip a
  where a.unit_id = (select privat.unit_saya())
$$;

revoke all on function public.ringkasan_penyimpanan() from public, anon;
grant execute on function public.ringkasan_penyimpanan() to authenticated;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select grantee, privilege_type
-- from information_schema.routine_privileges
-- where routine_schema = 'public' and routine_name = 'ringkasan_penyimpanan';
--   -> authenticated (dan pemilik/service_role), TIDAK ada anon
--
-- Di SQL Editor (tanpa login) hasilnya 0 baris file / 0 byte, karena
-- auth.uid() kosong. Uji yang sebenarnya lewat Dashboard web.
-- =====================================================================
