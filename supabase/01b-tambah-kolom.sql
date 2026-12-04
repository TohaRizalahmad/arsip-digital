-- =====================================================================
-- 01b-tambah-kolom.sql — Migrasi: kolom profiles.wajib_ganti_password
--
-- Dijalankan SETELAH 01-tabel.sql. 01 tidak perlu dijalankan ulang.
-- Aman dijalankan lebih dari sekali (if not exists).
--
-- true  = user masih memakai password sementara. RLS (Tahap 5) menolak
--         akses data sampai password diganti.
-- false = password sudah diganti lewat Edge Function kelola-user
--         (aksi ganti-password, wajib menyertakan password lama).
--
-- Hak akses: authenticated hanya punya SELECT di tabel profiles
-- (dari 01-tabel.sql), jadi kolom ini otomatis bisa dibaca tetapi TIDAK
-- bisa diubah user. Tidak ada GRANT baru di sini.
-- =====================================================================

begin;

alter table public.profiles
  add column if not exists wajib_ganti_password boolean not null default true;

commit;
