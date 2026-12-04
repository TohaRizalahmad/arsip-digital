-- =====================================================================
-- 11-cabut-hak-sisa.sql — Cabut hak tabel yang tidak dipakai aplikasi
--
-- 01-tabel.sql mencabut semua hak dari anon & public, tetapi role
-- authenticated masih membawa hak bawaan Supabase:
--   * TRUNCATE   : mengosongkan tabel sekaligus dan MELEWATI RLS
--                  (ada di arsip, kategori, lokasi_fisik, pengaturan, unit)
--   * TRIGGER    : membuat trigger di tabel
--   * REFERENCES : membuat foreign key yang menunjuk ke tabel
-- Tidak satu pun dipakai aplikasi, dan PostgREST tidak membukanya,
-- tetapi hak yang tidak perlu tetap dicabut (prinsip hak minimum).
--
-- Hak yang dipakai TIDAK disentuh: SELECT, grant insert/update per
-- kolom, dan DELETE di arsip & lokasi_fisik (dibatasi RLS).
--
-- Aman dijalankan ulang. Jalankan setelah 10-file-sisa.sql.
-- =====================================================================

begin;

revoke truncate, trigger, references on table
  public.unit, public.profiles, public.kategori, public.lokasi_fisik,
  public.arsip, public.log_aktivitas, public.pengaturan
from anon, authenticated, public;

commit;

-- =====================================================================
-- Cek hasil (jalankan terpisah). Hasil yang benar: tidak ada baris.
--
-- select table_name, grantee, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and grantee in ('anon', 'authenticated', 'PUBLIC')
--   and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES');
-- =====================================================================
