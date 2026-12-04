-- =====================================================================
-- 16-cabut-rls-auto-enable.sql — Cabut hak panggil rls_auto_enable()
--
-- public.rls_auto_enable() dibuat Supabase untuk pengaturan proyek
-- "Enable RLS on new tables automatically" (dijalankan event trigger
-- ensure_rls). Fungsi ini security definer dan secara bawaan bisa
-- dipanggil anon/authenticated lewat /rest/v1/rpc/rls_auto_enable
-- (Security Advisor: anon_security_definer_function_executable).
--
-- Karena bertipe event_trigger, memanggilnya lewat API hanya
-- menghasilkan error; tetapi hak panggilnya memang tidak diperlukan.
-- Event trigger tetap berjalan tanpa hak EXECUTE pengguna API, karena
-- dipicu oleh database sendiri saat CREATE TABLE.
--
-- Uji sesudahnya: buat tabel di schema public dalam transaksi, pastikan
-- relrowsecurity = true, lalu rollback (lihat bagian bawah).
--
-- Aman dijalankan ulang. Bila fungsi belum ada (proyek baru tanpa
-- pengaturan itu), bagian ini dilewati. Jalankan setelah
-- 15-laporan-bug.sql.
-- =====================================================================

do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE') as anon,
--        has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') as auth;
--   -> keduanya false
--
-- begin;
-- create table public.uji_rls_otomatis (id int);
-- select relrowsecurity from pg_class where oid = 'public.uji_rls_otomatis'::regclass;
--   -> true (RLS otomatis tetap bekerja)
-- rollback;
--
-- Bila ternyata false (fitur rusak), kembalikan:
-- grant execute on function public.rls_auto_enable() to public, anon, authenticated;
-- =====================================================================
