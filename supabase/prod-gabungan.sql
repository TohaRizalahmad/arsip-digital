-- =====================================================================
-- prod-gabungan.sql — Seluruh migrasi 01 s.d. 17 dalam SATU transaksi
--
-- KHUSUS proyek arsip-prod yang MASIH KOSONG. Tempel seluruh isi file
-- ini sekali di Supabase Dashboard -> SQL Editor -> Run.
--
-- * Isinya salinan apa adanya dari file berikut, sesuai urutan
--   migrasi (panduan internal pengembang):
--   01-tabel.sql, 01b-tambah-kolom.sql, 02-rls.sql, 03-storage.sql, 04-trigger.sql, 05-data-awal.sql, 06-kategori-awal.sql, 07-unduh.sql, 08-dashboard.sql, 09-log-otomatis.sql, 10-file-sisa.sql, 11-cabut-hak-sisa.sql, 12-indeks.sql, 13-catat-login.sql, 14-pengumuman.sql, 15-laporan-bug.sql, 16-cabut-rls-auto-enable.sql, 17-identitas-unit.sql
-- * TIDAK berisi folder supabase/dev-only/ (data uji fiktif).
-- * TIDAK membuat akun apa pun. Master Admin pertama dibuat sesudahnya
--   (panduan peluncuran internal). Tidak ada email, nama orang, atau password.
-- * Semua-atau-tidak-sama-sekali: bila satu perintah gagal, seluruhnya
--   dibatalkan (ROLLBACK) dan database tetap kosong. Perbaiki
--   penyebabnya, lalu jalankan ulang seluruh file.
-- * Pengaman di awal: berhenti bila tabel public.arsip sudah ada, supaya
--   file ini tidak tertempel ke database yang sudah berisi (misalnya
--   arsip-dev).
--
-- Sesudahnya jalankan supabase/prod-verifikasi.sql.
--
-- File ini dibuat dari file 01-17. Bila salah satu file itu berubah
-- atau ada migrasi baru, buat ulang file ini (jangan diedit tangan).
-- =====================================================================

begin;

-- Pengaman: hanya untuk database kosong
do $$
begin
  if to_regclass('public.arsip') is not null then
    raise exception 'Database ini sudah berisi tabel arsip. prod-gabungan.sql hanya untuk proyek arsip-prod yang masih kosong. Tidak ada yang diubah.';
  end if;
end $$;


-- #####################################################################
-- ##### 01-tabel.sql
-- #####################################################################

-- =====================================================================
-- 01-tabel.sql — Tabel database Arsip Digital (multi-unit)
-- Tahap 3 dari docs/rancangan.md
--
-- Asumsi pengaturan proyek Supabase:
--   * "Grant API access to new tables automatically" = OFF
--   * "Enable RLS on new tables automatically"       = ON
--
-- Prinsip di file ini:
--   * RLS diaktifkan eksplisit di setiap tabel (tidak pernah dimatikan).
--   * TIDAK ada grant untuk role `anon`. Hak `anon` dan `public` dicabut.
--   * Role `authenticated` hanya diberi hak minimum yang dibutuhkan.
--     Siapa boleh apa (peran, unit, rahasia) diatur RLS di 02-rls.sql.
--   * Belum ada policy RLS, jadi sampai Tahap 5 semua akses dari web
--     DITOLAK. Itu benar. Jangan "diperbaiki" dengan using (true).
--
-- Jalankan sekali di SQL Editor Supabase (sebagai pemilik / postgres).
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- ---------------------------------------------------------------------
-- 1. unit — lembaga (SMK, SMP, Yayasan)
-- ---------------------------------------------------------------------
create table public.unit (
  id          uuid primary key default gen_random_uuid(),
  -- Boleh kosong: tampilan lalu memakai nama bawaan "Arsip Digital"
  nama        text not null default '' constraint unit_nama_panjang check (char_length(nama) <= 150),
  jenjang     text not null check (jenjang in ('SMK', 'SMP', 'Yayasan')),
  alamat      text check (char_length(alamat) <= 500),
  logo        text check (char_length(logo) <= 300),   -- path logo di storage
  dibuat_pada timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. profiles — data user, 1 baris per akun Supabase Auth
--    Diisi otomatis oleh trigger saat user dibuat (Tahap 4).
-- ---------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  unit_id      uuid not null references public.unit (id) on delete restrict,
  nama_lengkap text not null check (char_length(nama_lengkap) between 1 and 150),
  jabatan      text check (char_length(jabatan) <= 100),
  -- Bawaan peran paling rendah. Hanya Edge Function yang boleh mengubah.
  peran        text not null default 'staf'
               check (peran in ('operator', 'kepsek', 'staf')),
  aktif        boolean not null default true,
  dibuat_pada  timestamptz not null default now()
);

create index profiles_unit_id_idx on public.profiles (unit_id);

-- ---------------------------------------------------------------------
-- 3. kategori — dua tingkat: kategori utama -> sub-kategori
-- ---------------------------------------------------------------------
create table public.kategori (
  id          uuid primary key default gen_random_uuid(),
  unit_id     uuid not null references public.unit (id) on delete restrict,
  nama        text not null check (char_length(nama) between 1 and 100),
  induk_id    uuid,                      -- kosong = kategori utama
  aktif       boolean not null default true,
  urutan      integer not null default 0 check (urutan between 0 and 10000),
  dibuat_pada timestamptz not null default now(),

  -- Dipakai FK komposit supaya relasi tidak bisa lintas unit
  constraint kategori_id_unit_key unique (id, unit_id),
  -- Induk harus dari unit yang sama
  constraint kategori_induk_fkey foreign key (induk_id, unit_id)
    references public.kategori (id, unit_id) on delete restrict,
  constraint kategori_bukan_induk_sendiri check (induk_id is distinct from id),
  -- Batas "maksimal dua tingkat" ditegakkan lewat trigger di 04-trigger.sql
  -- nulls not distinct: dua kategori utama (induk kosong) tidak boleh bernama sama
  constraint kategori_nama_unik unique nulls not distinct (unit_id, induk_id, nama)
);

create index kategori_unit_id_idx  on public.kategori (unit_id);
create index kategori_induk_id_idx on public.kategori (induk_id);

-- ---------------------------------------------------------------------
-- 4. lokasi_fisik — lemari / rak / box dokumen kertas
-- ---------------------------------------------------------------------
create table public.lokasi_fisik (
  id          uuid primary key default gen_random_uuid(),
  unit_id     uuid not null references public.unit (id) on delete restrict,
  lemari      text not null check (char_length(lemari) between 1 and 50),
  rak         text check (char_length(rak) <= 50),
  box         text check (char_length(box) <= 50),
  keterangan  text check (char_length(keterangan) <= 500),
  dibuat_pada timestamptz not null default now(),

  constraint lokasi_fisik_id_unit_key unique (id, unit_id)
);

create index lokasi_fisik_unit_id_idx on public.lokasi_fisik (unit_id);

-- ---------------------------------------------------------------------
-- 5. arsip — data arsip + metadata file
--    dihapus_pada terisi = ada di Tempat Sampah (soft delete).
-- ---------------------------------------------------------------------
create table public.arsip (
  id              uuid primary key default gen_random_uuid(),
  unit_id         uuid not null references public.unit (id) on delete restrict,
  nomor_arsip     text check (char_length(nomor_arsip) <= 100),
  judul           text not null check (char_length(judul) between 1 and 300),
  kategori_id     uuid not null,
  tanggal_dokumen date,
  tahun           smallint not null check (tahun between 1900 and 2100),
  asal_tujuan     text check (char_length(asal_tujuan) <= 300),
  keterangan      text check (char_length(keterangan) <= 2000),
  rahasia         boolean not null default false,
  lokasi_id       uuid,

  -- File di bucket private `arsip`, pola: unit_id/tahun/id-arsip.ext
  file_path       text unique check (char_length(file_path) <= 300),
  file_nama       text check (char_length(file_nama) <= 255),
  file_ukuran     integer check (file_ukuran between 1 and 5242880),  -- maks 5 MB
  file_tipe       text check (file_tipe in (
                    'application/pdf',
                    'image/jpeg',
                    'image/png',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                  )),

  -- Kolom audit. Tidak bisa diisi/diubah dari web (lihat GRANT di bawah).
  dibuat_oleh     uuid not null default auth.uid()
                  references public.profiles (id) on delete restrict,
  dibuat_pada     timestamptz not null default now(),
  diubah_oleh     uuid references public.profiles (id) on delete restrict,
  diubah_pada     timestamptz,
  dihapus_pada    timestamptz,
  dihapus_oleh    uuid references public.profiles (id) on delete restrict,

  -- Kategori & lokasi wajib dari unit yang sama dengan arsip
  constraint arsip_kategori_fkey foreign key (kategori_id, unit_id)
    references public.kategori (id, unit_id) on delete restrict,
  constraint arsip_lokasi_fkey foreign key (lokasi_id, unit_id)
    references public.lokasi_fisik (id, unit_id) on delete restrict,

  -- Path file harus di folder unitnya sendiri, tanpa "..", tanpa "/" di awal
  constraint arsip_file_path_per_unit check (
    file_path is null
    or (
      file_path like unit_id::text || '/%'
      and position('..' in file_path) = 0
      and position('//' in file_path) = 0
    )
  ),
  -- Data file lengkap atau kosong sama sekali
  constraint arsip_file_lengkap check (
    (file_path is null and file_nama is null and file_ukuran is null and file_tipe is null)
    or
    (file_path is not null and file_nama is not null and file_ukuran is not null and file_tipe is not null)
  ),
  -- Soft delete: waktu dan pelaku harus terisi bersamaan
  -- (keduanya diisi trigger di 04-trigger.sql)
  constraint arsip_hapus_konsisten check (
    (dihapus_pada is null) = (dihapus_oleh is null)
  )
);

create index arsip_unit_tahun_idx   on public.arsip (unit_id, tahun);
create index arsip_kategori_id_idx  on public.arsip (kategori_id);
create index arsip_lokasi_id_idx    on public.arsip (lokasi_id);
create index arsip_dibuat_oleh_idx  on public.arsip (dibuat_oleh);
create index arsip_dihapus_pada_idx on public.arsip (unit_id, dihapus_pada);

-- ---------------------------------------------------------------------
-- 6. log_aktivitas — diisi trigger database saja (04-trigger.sql)
-- ---------------------------------------------------------------------
create table public.log_aktivitas (
  id      bigint generated always as identity primary key,
  unit_id uuid not null references public.unit (id) on delete restrict,
  user_id uuid references public.profiles (id) on delete restrict,
  aksi    text not null
          check (aksi in ('tambah', 'ubah', 'hapus', 'pulihkan', 'unduh', 'login')),
  tabel   text check (char_length(tabel) <= 50),
  data_id text check (char_length(data_id) <= 100),
  detail  jsonb,
  waktu   timestamptz not null default now()
);

create index log_aktivitas_unit_waktu_idx on public.log_aktivitas (unit_id, waktu desc);
create index log_aktivitas_user_id_idx    on public.log_aktivitas (user_id);

-- ---------------------------------------------------------------------
-- 7. pengaturan — satu baris per unit
-- ---------------------------------------------------------------------
create table public.pengaturan (
  unit_id             uuid primary key references public.unit (id) on delete restrict,
  -- Tidak boleh melebihi batas bucket (5 MB)
  maks_ukuran_file    integer not null default 5242880
                      check (maks_ukuran_file between 1 and 5242880),
  -- Hanya boleh berisi tipe yang juga diizinkan bucket
  tipe_file_diizinkan text[] not null default array[
                        'application/pdf',
                        'image/jpeg',
                        'image/png',
                        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                      ]
                      check (tipe_file_diizinkan <@ array[
                        'application/pdf',
                        'image/jpeg',
                        'image/png',
                        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                      ]),
  format_nomor_arsip  text check (char_length(format_nomor_arsip) <= 100)
);

-- =====================================================================
-- RLS — aktif di SEMUA tabel (policy dibuat di 02-rls.sql)
-- =====================================================================
alter table public.unit          enable row level security;
alter table public.profiles      enable row level security;
alter table public.kategori      enable row level security;
alter table public.lokasi_fisik  enable row level security;
alter table public.arsip         enable row level security;
alter table public.log_aktivitas enable row level security;
alter table public.pengaturan    enable row level security;

-- =====================================================================
-- HAK AKSES (GRANT)
-- Cabut semua hak dari anon & public, lalu beri hak minimum
-- ke authenticated saja.
-- =====================================================================
revoke all on table
  public.unit, public.profiles, public.kategori, public.lokasi_fisik,
  public.arsip, public.log_aktivitas, public.pengaturan
from anon, public;

-- unit: dibaca semua user; profil unit diubah Operator (dibatasi RLS).
-- Menambah unit baru hanya lewat SQL oleh pemilik proyek.
grant select on public.unit to authenticated;
grant update (nama, alamat, logo) on public.unit to authenticated;

-- profiles: HANYA baca. Peran, unit, dan status aktif diubah lewat
-- Edge Function Kelola User (Tahap 4), bukan langsung dari web.
grant select on public.profiles to authenticated;

-- kategori & lokasi_fisik: dikelola Operator di Pengaturan (dibatasi RLS).
-- Kategori dinonaktifkan (aktif = false), tidak dihapus.
grant select on public.kategori to authenticated;
grant insert (unit_id, nama, induk_id, aktif, urutan) on public.kategori to authenticated;
grant update (nama, induk_id, aktif, urutan)          on public.kategori to authenticated;

grant select on public.lokasi_fisik to authenticated;
grant insert (unit_id, lemari, rak, box, keterangan) on public.lokasi_fisik to authenticated;
grant update (lemari, rak, box, keterangan)          on public.lokasi_fisik to authenticated;
grant delete on public.lokasi_fisik to authenticated;  -- FK restrict: tidak bisa bila masih dipakai

-- arsip: hak per kolom.
--   * id, dibuat_oleh, dibuat_pada, diubah_*, dihapus_oleh TIDAK bisa diisi dari web.
--   * unit_id tidak bisa diubah setelah dibuat.
--   * dihapus_pada bisa diubah (soft delete / pulihkan) — RLS & trigger
--     di Tahap 5/4 WAJIB membatasinya hanya untuk Operator.
--   * delete (hapus permanen) — RLS WAJIB membatasi hanya Operator.
grant select on public.arsip to authenticated;
grant insert (
  unit_id, nomor_arsip, judul, kategori_id, tanggal_dokumen, tahun,
  asal_tujuan, keterangan, rahasia, lokasi_id,
  file_path, file_nama, file_ukuran, file_tipe
) on public.arsip to authenticated;
grant update (
  nomor_arsip, judul, kategori_id, tanggal_dokumen, tahun,
  asal_tujuan, keterangan, rahasia, lokasi_id,
  file_path, file_nama, file_ukuran, file_tipe,
  dihapus_pada
) on public.arsip to authenticated;
grant delete on public.arsip to authenticated;

-- log_aktivitas: HANYA baca. Insert dari trigger (security definer).
grant select on public.log_aktivitas to authenticated;

-- pengaturan: dibaca semua user; diubah Operator (dibatasi RLS).
grant select on public.pengaturan to authenticated;
grant update (maks_ukuran_file, tipe_file_diizinkan, format_nomor_arsip)
  on public.pengaturan to authenticated;

-- (commit; file ini digabung ke transaksi utama)

-- #####################################################################
-- ##### 01b-tambah-kolom.sql
-- #####################################################################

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

-- (begin; file ini digabung ke transaksi utama)

alter table public.profiles
  add column if not exists wajib_ganti_password boolean not null default true;

-- (commit; file ini digabung ke transaksi utama)

-- #####################################################################
-- ##### 02-rls.sql
-- #####################################################################

-- =====================================================================
-- 02-rls.sql — Aturan Row Level Security semua tabel (Tahap 5)
--
-- Prinsip:
--   * Peran, unit, status aktif, dan wajib_ganti_password dibaca dari
--     tabel profiles lewat helper di schema `privat`, BUKAN dari
--     auth.jwt() / app_metadata (bisa basi setelah peran diubah).
--   * Helper mengembalikan NULL bila user tidak punya profil, nonaktif,
--     atau masih wajib ganti password -> semua policy gagal (ditolak).
--   * Semua policy hanya untuk role `authenticated`. Tidak ada policy
--     untuk anon, dan tidak ada aturan using (true).
--   * Kolom audit arsip (diubah_*, dihapus_*) dijaga trigger di
--     04-trigger.sql bagian B.
--
-- JANGAN tambahkan schema `privat` ke "Exposed schemas" di pengaturan
-- API Supabase: helper di sini tidak boleh bisa dipanggil sebagai RPC.
--
-- Jalankan setelah 01-tabel.sql dan 01b-tambah-kolom.sql.
-- Aman dijalankan ulang.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- Helper
-- =====================================================================
create schema if not exists privat;
revoke all on schema privat from public, anon;
grant usage on schema privat to authenticated;

-- Unit user yang sedang login, atau NULL bila tidak berhak akses
create or replace function privat.unit_saya()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.unit_id
  from public.profiles p
  where p.id = auth.uid()
    and p.aktif
    and not p.wajib_ganti_password
$$;

-- Peran user yang sedang login, atau NULL bila tidak berhak akses
create or replace function privat.peran_saya()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.peran
  from public.profiles p
  where p.id = auth.uid()
    and p.aktif
    and not p.wajib_ganti_password
$$;

revoke execute on function privat.unit_saya(), privat.peran_saya() from public, anon;
grant  execute on function privat.unit_saya(), privat.peran_saya() to authenticated;

-- Catatan: helper selalu dipanggil dalam bentuk (select privat.xxx())
-- supaya Postgres menghitungnya sekali per query, bukan per baris.

-- =====================================================================
-- unit
-- =====================================================================
drop policy if exists unit_select on public.unit;
create policy unit_select on public.unit
  for select to authenticated
  using (id = (select privat.unit_saya()));

drop policy if exists unit_update on public.unit;
create policy unit_update on public.unit
  for update to authenticated
  using      (id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- =====================================================================
-- profiles
-- Baris sendiri selalu terbaca (meski nonaktif / wajib ganti password)
-- supaya tampilan bisa memberi tahu statusnya. Profil rekan satu unit
-- hanya terbaca oleh user yang berhak akses.
-- Tidak ada policy insert/update/delete: perubahan lewat Edge Function.
-- =====================================================================
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or unit_id = (select privat.unit_saya())
  );

-- =====================================================================
-- kategori — dibaca semua user unit; dikelola Operator
-- (tidak ada delete: kategori dinonaktifkan)
-- =====================================================================
drop policy if exists kategori_select on public.kategori;
create policy kategori_select on public.kategori
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists kategori_insert on public.kategori;
create policy kategori_insert on public.kategori
  for insert to authenticated
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

drop policy if exists kategori_update on public.kategori;
create policy kategori_update on public.kategori
  for update to authenticated
  using      (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- =====================================================================
-- lokasi_fisik — dibaca semua user unit; dikelola Operator
-- =====================================================================
drop policy if exists lokasi_select on public.lokasi_fisik;
create policy lokasi_select on public.lokasi_fisik
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists lokasi_insert on public.lokasi_fisik;
create policy lokasi_insert on public.lokasi_fisik
  for insert to authenticated
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

drop policy if exists lokasi_update on public.lokasi_fisik;
create policy lokasi_update on public.lokasi_fisik
  for update to authenticated
  using      (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

drop policy if exists lokasi_delete on public.lokasi_fisik;
create policy lokasi_delete on public.lokasi_fisik
  for delete to authenticated
  using (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- =====================================================================
-- arsip
-- =====================================================================

-- Lihat: unit sendiri; Rahasia hanya Operator & Kepala Sekolah;
-- Tempat Sampah (dihapus_pada terisi) hanya Operator.
drop policy if exists arsip_select on public.arsip;
create policy arsip_select on public.arsip
  for select to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (not rahasia or (select privat.peran_saya()) in ('operator', 'kepsek'))
    and (dihapus_pada is null or (select privat.peran_saya()) = 'operator')
  );

-- Tambah: semua peran, di unit sendiri, atas nama sendiri.
-- (Staf boleh menandai arsip barunya Rahasia, tetapi setelah itu tidak
--  bisa melihatnya lagi. Front-end jangan memakai .select() setelah
--  insert untuk arsip Rahasia oleh Staf.)
drop policy if exists arsip_insert on public.arsip;
create policy arsip_insert on public.arsip
  for insert to authenticated
  with check (
    unit_id = (select privat.unit_saya())
    and dibuat_oleh = (select auth.uid())
    and dihapus_pada is null
  );

-- Ubah: Operator semua arsip di unitnya (termasuk hapus ke Tempat
-- Sampah & pulihkan). Kepsek/Staf hanya arsip buatannya sendiri yang
-- belum dihapus; Staf tidak bisa mengubah arsip Rahasia.
drop policy if exists arsip_update on public.arsip;
create policy arsip_update on public.arsip
  for update to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (
      (select privat.peran_saya()) = 'operator'
      or (
        dibuat_oleh = (select auth.uid())
        and dihapus_pada is null
        and (not rahasia or (select privat.peran_saya()) = 'kepsek')
      )
    )
  )
  with check (
    unit_id = (select privat.unit_saya())
    and (
      (select privat.peran_saya()) = 'operator'
      or (dibuat_oleh = (select auth.uid()) and dihapus_pada is null)
    )
  );

-- Hapus permanen: hanya Operator, hanya yang sudah di Tempat Sampah
drop policy if exists arsip_delete on public.arsip;
create policy arsip_delete on public.arsip
  for delete to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
    and dihapus_pada is not null
  );

-- =====================================================================
-- log_aktivitas — hanya dibaca Operator & Kepala Sekolah.
-- Tidak ada policy insert/update/delete (diisi trigger).
-- =====================================================================
drop policy if exists log_select on public.log_aktivitas;
create policy log_select on public.log_aktivitas
  for select to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) in ('operator', 'kepsek')
  );

-- =====================================================================
-- pengaturan — dibaca semua user unit (form butuh batas file);
-- diubah Operator
-- =====================================================================
drop policy if exists pengaturan_select on public.pengaturan;
create policy pengaturan_select on public.pengaturan
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists pengaturan_update on public.pengaturan;
create policy pengaturan_update on public.pengaturan
  for update to authenticated
  using      (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator')
  with check (unit_id = (select privat.unit_saya()) and (select privat.peran_saya()) = 'operator');

-- (commit; file ini digabung ke transaksi utama)

-- #####################################################################
-- ##### 03-storage.sql
-- #####################################################################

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

-- (begin; file ini digabung ke transaksi utama)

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

-- (commit; file ini digabung ke transaksi utama)

-- #####################################################################
-- ##### 04-trigger.sql
-- #####################################################################

-- =====================================================================
-- 04-trigger.sql — Fungsi & trigger database
--
-- Bagian A (Tahap 4): profil user & penjaga akun Operator
-- Bagian B (Tahap 5): penjaga kolom arsip, aturan kategori,
--                     relasi wajib satu unit
-- Bagian berikutnya (log) ditambahkan di tahap lanjut.
--
-- Semua fungsi:
--   * set search_path = '' (cegah pembajakan search_path)
--   * security definer, KECUALI fungsi yang perlu tahu role pemanggil
--     asli (current_user) — ditandai "security invoker"
--   * hak execute dicabut dari public, anon, authenticated
--
-- Jalankan di SQL Editor Supabase (sebagai pemilik / postgres)
-- setelah 01, 01b, 02-rls.sql, dan 03-storage.sql
-- (bagian B memakai helper di schema privat). Aman dijalankan ulang.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- A1. Buat profil otomatis saat user baru dibuat di Supabase Auth
--
-- Data diambil HANYA dari raw_app_meta_data (app_metadata), yang hanya
-- bisa diisi service_role (Edge Function kelola-user). JANGAN pernah
-- memakai raw_user_meta_data: isinya bisa diubah user sendiri lewat
-- auth.updateUser(). User biasa tidak punya hak apa pun ke tabel
-- auth.users, dan updateUser() hanya mengubah user_metadata.
--
-- Dua trigger memakai fungsi yang sama:
--   * AFTER INSERT  — bila app_metadata sudah berisi unit_id saat insert
--   * AFTER UPDATE OF raw_app_meta_data — admin createUser() di Supabase
--     Auth meng-INSERT user dulu, lalu mengisi app_metadata (unit_id,
--     peran) lewat UPDATE. Trigger ini HANYA berjalan saat unit_id
--     berubah dari kosong menjadi terisi (klausa WHEN), jadi perubahan
--     app_metadata lain (mis. data provider saat login) tidak memicu apa
--     pun, dan profil yang sengaja dihapus tidak "hidup lagi".
--
-- Fungsi ini TIDAK PERNAH mengubah profil yang sudah ada:
-- insert ... on conflict (id) do nothing.
--
-- Bila app_metadata tidak berisi unit_id (misalnya akun dibuat dari
-- dashboard atau lewat sign up yang tidak sengaja aktif), profil TIDAK
-- dibuat. User tanpa profil tidak punya akses apa pun di RLS (Tahap 5).
-- =====================================================================
create or replace function public.buat_profil_user_baru()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta  jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_nama  text;
begin
  if coalesce(new.is_anonymous, false) or nullif(trim(v_meta ->> 'unit_id'), '') is null then
    return new;
  end if;

  v_nama := left(coalesce(nullif(trim(v_meta ->> 'nama_lengkap'), ''), new.email), 150);

  -- unit_id tidak valid / peran tidak dikenal -> error -> pembuatan user batal
  insert into public.profiles (id, unit_id, nama_lengkap, jabatan, peran, aktif, wajib_ganti_password)
  values (
    new.id,
    (v_meta ->> 'unit_id')::uuid,
    v_nama,
    nullif(trim(v_meta ->> 'jabatan'), ''),
    coalesce(v_meta ->> 'peran', 'staf'),
    true,
    true
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function public.buat_profil_user_baru() from public, anon, authenticated;

drop trigger if exists buat_profil_setelah_user_dibuat on auth.users;
create trigger buat_profil_setelah_user_dibuat
  after insert on auth.users
  for each row execute function public.buat_profil_user_baru();

drop trigger if exists buat_profil_setelah_app_metadata_diisi on auth.users;
create trigger buat_profil_setelah_app_metadata_diisi
  after update of raw_app_meta_data on auth.users
  for each row
  when (
    nullif(trim(old.raw_app_meta_data ->> 'unit_id'), '') is null
    and nullif(trim(new.raw_app_meta_data ->> 'unit_id'), '') is not null
  )
  execute function public.buat_profil_user_baru();

-- =====================================================================
-- A2. Setiap unit wajib punya minimal satu Operator aktif
--
-- Mencegah unit terkunci karena Operator terakhir diturunkan perannya,
-- dinonaktifkan, atau dihapus. Baris unit dikunci (for update) supaya
-- dua aksi bersamaan tidak bisa sama-sama lolos pengecekan.
-- (Aturan "minimal 2 Operator" di rancangan dijaga secara prosedur.)
-- =====================================================================
create or replace function public.jaga_operator_aktif()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tetap_operator boolean;
begin
  if old.peran <> 'operator' or not old.aktif then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  v_tetap_operator := tg_op = 'UPDATE'
                      and new.peran = 'operator'
                      and new.aktif
                      and new.unit_id = old.unit_id;

  if not v_tetap_operator then
    perform 1 from public.unit where id = old.unit_id for update;

    if not exists (
      select 1 from public.profiles p
      where p.unit_id = old.unit_id
        and p.peran = 'operator'
        and p.aktif
        and p.id <> old.id
    ) then
      raise exception 'Unit harus punya minimal satu Operator aktif'
        using errcode = 'P0001';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke execute on function public.jaga_operator_aktif() from public, anon, authenticated;

drop trigger if exists jaga_operator_aktif on public.profiles;
create trigger jaga_operator_aktif
  before update of peran, aktif, unit_id or delete on public.profiles
  for each row execute function public.jaga_operator_aktif();

-- =====================================================================
-- A3. Hak service_role untuk Edge Function kelola-user
--
-- Karena "Grant API access to new tables automatically" = OFF,
-- service_role juga tidak otomatis punya hak ke tabel. Edge Function
-- butuh membaca profiles (cek peran pemanggil, daftar user) dan
-- mengubah kolom tertentu. unit_id dan id TIDAK bisa diubah.
-- Insert profil dilakukan trigger A1, bukan oleh service_role.
-- =====================================================================
grant select on public.profiles to service_role;
grant update (nama_lengkap, jabatan, peran, aktif, wajib_ganti_password)
  on public.profiles to service_role;

-- =====================================================================
-- A4. User biasa TIDAK boleh mengubah profil (terutama peran, unit_id,
--     aktif, wajib_ganti_password) — dua lapis pengaman:
--
--   Lapis 1 (hak akses): anon & authenticated tidak punya insert/update/
--   delete di profiles. Ditegaskan ulang di sini.
--
--   Lapis 2 (trigger): tetap menolak perubahan kolom sensitif dari role
--   anon/authenticated, walaupun suatu saat ada GRANT update yang
--   tidak sengaja ditambahkan. Perubahan hanya lewat service_role
--   (Edge Function) atau pemilik database (SQL Editor).
-- =====================================================================
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
revoke update (peran, unit_id, aktif, wajib_ganti_password)
  on public.profiles from anon, authenticated;

-- security invoker (bawaan): current_user = role pemanggil asli
create or replace function public.lindungi_kolom_profil()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      raise exception 'Profil hanya dibuat oleh sistem' using errcode = '42501';
    end if;

    if new.id                   is distinct from old.id
       or new.peran                is distinct from old.peran
       or new.unit_id              is distinct from old.unit_id
       or new.aktif                is distinct from old.aktif
       or new.wajib_ganti_password is distinct from old.wajib_ganti_password
       or new.dibuat_pada          is distinct from old.dibuat_pada
    then
      raise exception 'Kolom ini tidak boleh diubah dari aplikasi' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.lindungi_kolom_profil() from public, anon, authenticated;

drop trigger if exists lindungi_kolom_profil on public.profiles;
create trigger lindungi_kolom_profil
  before insert or update on public.profiles
  for each row execute function public.lindungi_kolom_profil();

-- =====================================================================
-- B1. Penjaga kolom arsip (security invoker)
--
-- RLS tidak bisa membatasi KOLOM per peran, jadi trigger ini:
--   * mengisi dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada,
--     dihapus_pada, dihapus_oleh dari sisi database (tidak bisa dipalsu)
--   * id, unit_id, dibuat_* tidak bisa berubah setelah dibuat
--   * hanya Operator yang boleh mengisi/mengosongkan dihapus_pada
--   * file_path baru wajib file yang diunggah user itu sendiri
--     (mencegah arsip "menunjuk" file milik arsip lain, mis. Rahasia)
--
-- Aturan pengisian otomatis hanya berlaku untuk role authenticated.
-- Perubahan dari SQL Editor (postgres) / service_role tidak dipaksa.
-- =====================================================================
create or replace function public.jaga_kolom_arsip()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_dari_web boolean := current_user = 'authenticated';
begin
  if tg_op = 'INSERT' then
    if v_dari_web then
      new.dibuat_oleh := auth.uid();
      new.dibuat_pada := now();
      new.diubah_oleh := null;
      new.diubah_pada := null;
      new.dihapus_pada := null;
      new.dihapus_oleh := null;

      if new.file_path is not null and not privat.file_milik_saya(new.file_path) then
        raise exception 'File tidak ditemukan atau bukan unggahan Anda'
          using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  -- UPDATE: kolom identitas & pembuat tidak pernah berubah
  new.id          := old.id;
  new.unit_id     := old.unit_id;
  new.dibuat_oleh := old.dibuat_oleh;
  new.dibuat_pada := old.dibuat_pada;

  if v_dari_web then
    new.diubah_oleh := auth.uid();
    new.diubah_pada := now();

    -- Hapus ke Tempat Sampah / pulihkan: khusus Operator
    if new.dihapus_pada is distinct from old.dihapus_pada then
      if (select privat.peran_saya()) is distinct from 'operator' then
        raise exception 'Hanya Operator yang boleh menghapus atau memulihkan arsip'
          using errcode = '42501';
      end if;
      if new.dihapus_pada is null then
        new.dihapus_oleh := null;          -- pulihkan
      else
        new.dihapus_pada := now();         -- waktu dari server, tidak bisa dipalsu
        new.dihapus_oleh := auth.uid();
      end if;
    else
      new.dihapus_oleh := old.dihapus_oleh;
    end if;

    -- Ganti file: file baru wajib unggahan sendiri
    if new.file_path is distinct from old.file_path
       and new.file_path is not null
       and not privat.file_milik_saya(new.file_path) then
      raise exception 'File tidak ditemukan atau bukan unggahan Anda'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_kolom_arsip() from public, anon, authenticated;

drop trigger if exists jaga_kolom_arsip on public.arsip;
create trigger jaga_kolom_arsip
  before insert or update on public.arsip
  for each row execute function public.jaga_kolom_arsip();

-- =====================================================================
-- B2. Kategori maksimal dua tingkat (kategori -> sub-kategori)
-- security definer: pengecekan melihat semua kategori, tidak terhalang RLS
-- =====================================================================
create or replace function public.jaga_tingkat_kategori()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.induk_id is not null then
    if exists (
      select 1 from public.kategori k
      where k.id = new.induk_id and k.induk_id is not null
    ) then
      raise exception 'Sub-kategori tidak boleh punya sub-kategori';
    end if;

    if tg_op = 'UPDATE' and exists (
      select 1 from public.kategori k where k.induk_id = new.id
    ) then
      raise exception 'Kategori yang punya sub-kategori tidak bisa dijadikan sub-kategori';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_tingkat_kategori() from public, anon, authenticated;

drop trigger if exists jaga_tingkat_kategori on public.kategori;
create trigger jaga_tingkat_kategori
  before insert or update of induk_id on public.kategori
  for each row execute function public.jaga_tingkat_kategori();

-- =====================================================================
-- B3. Relasi wajib satu unit (security definer: tidak terhalang RLS)
--
--   * arsip.kategori_id dan arsip.lokasi_id (bila diisi) harus menunjuk
--     baris dengan unit_id yang sama dengan arsip
--   * kategori.induk_id (bila diisi) harus menunjuk kategori dengan
--     unit_id yang sama
--
-- Lapis kedua di samping foreign key komposit (id, unit_id) di
-- 01-tabel.sql, dengan pesan error yang jelas. Pesan sengaja tidak
-- membedakan "tidak ada" dan "milik unit lain" supaya tidak bisa dipakai
-- menebak data unit lain.
--
-- Trigger arsip bernama jaga_unit_relasi_arsip supaya berjalan SETELAH
-- jaga_kolom_arsip (urutan abjad), jadi yang dicek adalah unit_id akhir.
-- =====================================================================
create or replace function public.jaga_unit_relasi_arsip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kategori_id is not null and not exists (
    select 1 from public.kategori k
    where k.id = new.kategori_id and k.unit_id = new.unit_id
  ) then
    raise exception 'Kategori tidak valid untuk unit ini' using errcode = '23503';
  end if;

  if new.lokasi_id is not null and not exists (
    select 1 from public.lokasi_fisik l
    where l.id = new.lokasi_id and l.unit_id = new.unit_id
  ) then
    raise exception 'Lokasi fisik tidak valid untuk unit ini' using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_unit_relasi_arsip() from public, anon, authenticated;

drop trigger if exists jaga_unit_relasi_arsip on public.arsip;
create trigger jaga_unit_relasi_arsip
  before insert or update on public.arsip
  for each row execute function public.jaga_unit_relasi_arsip();

create or replace function public.jaga_unit_relasi_kategori()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.induk_id is not null and not exists (
    select 1 from public.kategori k
    where k.id = new.induk_id and k.unit_id = new.unit_id
  ) then
    raise exception 'Kategori induk tidak valid untuk unit ini' using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke execute on function public.jaga_unit_relasi_kategori() from public, anon, authenticated;

drop trigger if exists jaga_unit_relasi_kategori on public.kategori;
create trigger jaga_unit_relasi_kategori
  before insert or update on public.kategori
  for each row execute function public.jaga_unit_relasi_kategori();

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- CATATAN: membuat Operator PERTAMA (sekali saja per unit)
--
-- Edge Function kelola-user hanya bisa dipanggil Operator, jadi Operator
-- pertama dibuat manual:
--   1. Jalankan 05-data-awal.sql (baris unit harus sudah ada).
--   2. Dashboard > Authentication > Users > Add user > Create new user,
--      centang "Auto Confirm User", isi password kuat.
--      (Akun ini belum punya profil = belum punya akses.)
--   3. Jalankan SQL berikut di SQL Editor, ganti email & nama.
--      JANGAN simpan email/nama asli di file repo.
--
-- insert into public.profiles (id, unit_id, nama_lengkap, jabatan, peran, wajib_ganti_password)
-- select u.id,
--        (select id from public.unit),  -- instalasi satu unit
--        'Nama Operator', 'Operator', 'operator', false
-- from auth.users u
-- where u.email = 'email-operator@contoh.sch.id';
--
-- Operator kedua dan user lain dibuat lewat menu Kelola User.
-- =====================================================================

-- #####################################################################
-- ##### 05-data-awal.sql
-- #####################################################################

-- =====================================================================
-- 05-data-awal.sql — Data awal (aman dijalankan ulang)
--
-- Hanya data umum lembaga. JANGAN menulis data pribadi, email, atau
-- password di file ini (repo public).
-- Data kategori awal & lokasi fisik contoh: 06-kategori-awal.sql.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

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

-- (commit; file ini digabung ke transaksi utama)

-- #####################################################################
-- ##### 06-kategori-awal.sql
-- #####################################################################

-- =====================================================================
-- 06-kategori-awal.sql — Kategori awal & lokasi fisik contoh
--                         untuk unit pertama (satu-satunya unit)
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

-- (begin; file ini digabung ke transaksi utama)

-- Pastikan unitnya ada tepat satu
do $$
declare
  v_jumlah integer;
begin
  select count(*) into v_jumlah from public.unit;
  if v_jumlah = 0 then
    raise exception 'Belum ada unit. Jalankan 05-data-awal.sql dulu.';
  elsif v_jumlah > 1 then
    raise exception 'Ada % unit. File ini hanya untuk instalasi dengan satu unit.', v_jumlah;
  end if;
end
$$;

-- =====================================================================
-- 1. Kategori utama
-- =====================================================================
with u as (
  select id from public.unit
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
  select id from public.unit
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
  select id from public.unit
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

-- (commit; file ini digabung ke transaksi utama)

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

-- #####################################################################
-- ##### 07-unduh.sql
-- #####################################################################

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

-- (begin; file ini digabung ke transaksi utama)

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

-- (commit; file ini digabung ke transaksi utama)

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

-- #####################################################################
-- ##### 08-dashboard.sql
-- #####################################################################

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

-- (begin; file ini digabung ke transaksi utama)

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

-- (commit; file ini digabung ke transaksi utama)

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

-- #####################################################################
-- ##### 09-log-otomatis.sql
-- #####################################################################

-- =====================================================================
-- 09-log-otomatis.sql — Log otomatis aksi arsip (Tahap 8)
--
-- Setiap tambah, ubah, hapus (ke Tempat Sampah), pulihkan, dan hapus
-- permanen arsip dicatat ke log_aktivitas oleh TRIGGER, bukan oleh
-- front-end.
--
-- Keamanan:
--   * Fungsi security definer + search_path kosong; hak eksekusi dicabut.
--     Web (authenticated) tetap TIDAK punya hak insert/update/delete di
--     log_aktivitas, jadi log hanya bisa ditulis trigger & Edge Function.
--   * Pelaku = auth.uid() (NULL bila dari SQL Editor / service_role),
--     tidak pernah dari data kiriman browser.
--   * Trigger ikut transaksi aksi: bila pencatatan gagal, aksinya batal.
--   * Detail hanya judul, nomor, sifat, dan NAMA kolom yang berubah —
--     bukan nilai lama/baru (keterangan bisa sensitif).
--   * data_id berupa teks tanpa FK, jadi log hapus permanen tetap ada
--     setelah barisnya hilang.
--
-- Juga menambah nilai aksi baru: 'hapus_permanen' dan 'bersihkan'
-- (pembersihan file sisa, lihat 10-file-sisa.sql).
--
-- Jalankan setelah 08-dashboard.sql. Aman dijalankan ulang.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- 1. Nilai aksi yang diizinkan
-- =====================================================================
do $$
declare
  v_nama text;
begin
  for v_nama in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.log_aktivitas'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%aksi%'
  loop
    execute format('alter table public.log_aktivitas drop constraint %I', v_nama);
  end loop;
end
$$;

alter table public.log_aktivitas
  add constraint log_aktivitas_aksi_check
  check (aksi in ('tambah', 'ubah', 'hapus', 'pulihkan', 'hapus_permanen', 'unduh', 'login', 'bersihkan'));

-- =====================================================================
-- 2. Trigger log arsip
-- =====================================================================
create or replace function public.catat_log_arsip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris  public.arsip;
  v_aksi   text;
  v_kolom  text[];
  v_detail jsonb;
begin
  if tg_op = 'INSERT' then
    v_baris := new;
    v_aksi  := 'tambah';
  elsif tg_op = 'DELETE' then
    v_baris := old;
    v_aksi  := 'hapus_permanen';
  else
    v_baris := new;
    if old.dihapus_pada is null and new.dihapus_pada is not null then
      v_aksi := 'hapus';
    elsif old.dihapus_pada is not null and new.dihapus_pada is null then
      v_aksi := 'pulihkan';
    else
      v_aksi := 'ubah';
      -- Nama kolom yang benar-benar berubah (kolom audit & rincian file
      -- tidak dihitung; ganti file terlihat dari file_path)
      select array_agg(b.key order by b.key)
        into v_kolom
      from jsonb_each(to_jsonb(new)) b
      where b.value is distinct from (to_jsonb(old) -> b.key)
        and b.key not in ('diubah_oleh', 'diubah_pada', 'dihapus_oleh', 'dihapus_pada',
                          'file_nama', 'file_ukuran', 'file_tipe');
      if v_kolom is null then
        return null; -- tidak ada perubahan berarti
      end if;
    end if;
  end if;

  v_detail := jsonb_build_object(
    'judul', v_baris.judul,
    'nomor_arsip', v_baris.nomor_arsip,
    'rahasia', v_baris.rahasia
  );
  if v_kolom is not null then
    v_detail := v_detail || jsonb_build_object('kolom', to_jsonb(v_kolom));
  end if;
  if tg_op = 'DELETE' then
    v_detail := v_detail || jsonb_build_object('punya_file', old.file_path is not null);
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (v_baris.unit_id, auth.uid(), v_aksi, 'arsip', v_baris.id::text, v_detail);

  return null; -- trigger AFTER: nilai kembali diabaikan
end;
$$;

revoke execute on function public.catat_log_arsip() from public, anon, authenticated;

drop trigger if exists catat_log_arsip on public.arsip;
create trigger catat_log_arsip
  after insert or update or delete on public.arsip
  for each row execute function public.catat_log_arsip();

-- Ditegaskan ulang: web tidak bisa menulis log sendiri
revoke insert, update, delete, truncate on public.log_aktivitas from anon, authenticated;

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select tgname, pg_get_triggerdef(oid) from pg_trigger
-- where tgrelid = 'public.arsip'::regclass and not tgisinternal;
--   -> ada catat_log_arsip (AFTER INSERT OR UPDATE OR DELETE)
--
-- select grantee, privilege_type from information_schema.role_table_grants
-- where table_schema = 'public' and table_name = 'log_aktivitas'
--   and grantee in ('anon', 'authenticated');
--   -> hanya authenticated: SELECT
-- =====================================================================

-- #####################################################################
-- ##### 10-file-sisa.sql
-- #####################################################################

-- =====================================================================
-- 10-file-sisa.sql — Pembersihan file sisa upload (Tahap 8)
--
-- "File sisa" = objek di bucket arsip yang TIDAK dipakai arsip mana pun
-- (termasuk arsip di Tempat Sampah), misalnya upload yang gagal
-- disimpan atau tab yang ditutup sebelum form dikirim.
--
-- Alur di halaman Pengaturan (khusus Operator):
--   1. daftar_file_sisa()       -> daftar nama file sisa unit sendiri
--   2. storage.remove([...])    -> dijaga policy arsip_file_delete
--                                  (Operator, unit sendiri, status <> 'aktif')
--   3. catat_bersihkan_file()   -> satu baris log 'bersihkan'
--
-- Keamanan:
--   * Kedua fungsi security definer + search_path kosong; hak eksekusi
--     dicabut dari public & anon, hanya authenticated.
--   * Hanya Operator aktif (privat.peran_saya / unit_saya NULL bila akun
--     nonaktif atau wajib ganti password) dan hanya folder unit sendiri.
--   * File yang berumur < 24 jam TIDAK dianggap sisa, supaya upload yang
--     sedang berlangsung (form belum disimpan) tidak ikut terhapus.
--   * File arsip di Tempat Sampah tidak pernah masuk daftar: hanya hilang
--     lewat Hapus permanen.
--   * Penghapusan tetap lewat Storage API sehingga policy storage yang
--     memutuskan; nama karangan dari browser tidak bisa menghapus file
--     unit lain atau file yang masih dipakai.
--   * Pencatat log hanya menerima nama berpola unit sendiri yang memang
--     SUDAH tidak ada di storage dan tidak dipakai arsip; pelaku =
--     auth.uid(). Isinya hanya nama file (UUID), tanpa judul/isi arsip.
--
-- Jalankan setelah 09-log-otomatis.sql (butuh aksi 'bersihkan').
-- Aman dijalankan ulang.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- 1. Daftar file sisa (umur > 24 jam)
-- =====================================================================
create or replace function public.daftar_file_sisa()
returns table (nama text, ukuran bigint, dibuat_pada timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.name,
    coalesce((o.metadata ->> 'size')::bigint, 0),
    o.created_at
  from storage.objects o
  where (select privat.peran_saya()) = 'operator'
    and o.bucket_id = 'arsip'
    and (storage.foldername(o.name))[1] = (select privat.unit_saya())::text
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.arsip a where a.file_path = o.name)
  order by o.created_at, o.name
  limit 1000
$$;

revoke all on function public.daftar_file_sisa() from public, anon;
grant execute on function public.daftar_file_sisa() to authenticated;

-- =====================================================================
-- 2. Catat pembersihan ke log_aktivitas
-- =====================================================================
create or replace function public.catat_bersihkan_file(p_nama text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit uuid := privat.unit_saya();
  v_nama text[];
begin
  if v_unit is null or privat.peran_saya() is distinct from 'operator' then
    raise exception 'Hanya Operator yang boleh mencatat pembersihan file.'
      using errcode = '42501';
  end if;

  if p_nama is null or cardinality(p_nama) = 0 then
    return 0;
  end if;
  if cardinality(p_nama) > 1000 then
    raise exception 'Terlalu banyak file dalam satu kali pencatatan.'
      using errcode = '22023';
  end if;

  select array_agg(distinct n order by n)
    into v_nama
  from unnest(p_nama) as n
  where n ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{4}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|docx)$'
    and split_part(n, '/', 1) = v_unit::text
    -- benar-benar sudah terhapus & tidak dipakai arsip
    and not exists (select 1 from storage.objects o where o.bucket_id = 'arsip' and o.name = n)
    and not exists (select 1 from public.arsip a where a.file_path = n);

  if v_nama is null then
    return 0;
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (
    v_unit, auth.uid(), 'bersihkan', 'storage', null,
    jsonb_build_object('jumlah', cardinality(v_nama), 'file', to_jsonb(v_nama))
  );

  return cardinality(v_nama);
end;
$$;

revoke all on function public.catat_bersihkan_file(text[]) from public, anon;
grant execute on function public.catat_bersihkan_file(text[]) to authenticated;

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select p.proname,
--        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_boleh,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_boleh
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public'
--   and p.proname in ('daftar_file_sisa', 'catat_bersihkan_file');
--   -> anon_boleh = false, auth_boleh = true
--
-- Di SQL Editor (tanpa login) daftar_file_sisa() mengembalikan 0 baris,
-- karena peran_saya() kosong. Uji sebenarnya lewat Pengaturan (Operator).
-- =====================================================================

-- #####################################################################
-- ##### 11-cabut-hak-sisa.sql
-- #####################################################################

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

-- (begin; file ini digabung ke transaksi utama)

revoke truncate, trigger, references on table
  public.unit, public.profiles, public.kategori, public.lokasi_fisik,
  public.arsip, public.log_aktivitas, public.pengaturan
from anon, authenticated, public;

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah). Hasil yang benar: tidak ada baris.
--
-- select table_name, grantee, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public'
--   and grantee in ('anon', 'authenticated', 'PUBLIC')
--   and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES');
-- =====================================================================

-- #####################################################################
-- ##### 12-indeks.sql
-- #####################################################################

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

-- (begin; file ini digabung ke transaksi utama)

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

-- (commit; file ini digabung ke transaksi utama)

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

-- #####################################################################
-- ##### 13-catat-login.sql
-- #####################################################################

-- =====================================================================
-- 13-catat-login.sql — Catatan login & perangkat (Batch 2)
--
-- 1. public.catat_login(p_perangkat)
--      Dipanggil halaman login setelah berhasil masuk. Menambah satu
--      baris log_aktivitas aksi 'login' dengan detail
--      {"perangkat": "mobile" | "tablet" | "desktop"}.
-- 2. public.login_perangkat_terakhir()
--      Perangkat & waktu login terakhir per user, untuk kolom Perangkat
--      di Kelola User.
--
-- Keamanan:
--   * Pelaku SELALU auth.uid() dan unit diambil dari profiles; fungsi
--     tidak menerima id user/unit dari browser.
--   * Perangkat hanya dari daftar tetap (mobile/tablet/desktop); nilai
--     lain ditolak. Tidak menyimpan user-agent mentah maupun IP.
--   * Batas: 1 catatan per user per 5 menit (advisory lock per user
--     supaya permintaan serentak tidak lolos berdua). Kelebihan
--     diabaikan diam-diam (return false), bukan error.
--   * Akun nonaktif / tanpa profil tidak dicatat. Akun dengan password
--     sementara tetap dicatat (itu login sungguhan).
--   * catat_login security definer + search_path kosong, hanya bisa
--     INSERT; hak eksekusi dicabut dari public & anon.
--   * login_perangkat_terakhir security INVOKER: tetap tunduk RLS
--     log_select (hanya Master Admin & Admin unit sendiri).
--
-- Batasan (didokumentasikan, bukan celah yang bisa ditutup dari web):
--   * Jenis perangkat ditentukan browser, jadi bisa dipalsukan. Hanya
--     informasi, jangan dipakai untuk keputusan keamanan.
--   * Pencatatan dilakukan halaman login; orang yang login lewat API
--     langsung bisa melewatinya. Waktu login resmi tetap dari
--     Supabase Auth (kolom "Login terakhir" di Kelola User).
--
-- Tidak mengubah tabel, RLS, atau grant tabel. Aman dijalankan ulang.
-- Jalankan setelah 12-indeks.sql.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- Indeks untuk cek batas 5 menit & daftar perangkat terakhir
create index if not exists log_aktivitas_login_idx
  on public.log_aktivitas (user_id, waktu desc)
  where aksi = 'login';

-- =====================================================================
-- 1. Catat login
-- =====================================================================
create or replace function public.catat_login(p_perangkat text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_unit uuid;
begin
  if v_uid is null then
    raise exception 'Belum login' using errcode = '42501';
  end if;

  if p_perangkat is null or p_perangkat not in ('mobile', 'tablet', 'desktop') then
    raise exception 'Perangkat tidak valid' using errcode = '22023';
  end if;

  select p.unit_id into v_unit
  from public.profiles p
  where p.id = v_uid and p.aktif;

  if v_unit is null then
    return false; -- akun nonaktif / tanpa profil: tidak dicatat
  end if;

  -- Satu pencatatan per user dalam satu waktu (kunci lepas di akhir transaksi)
  perform pg_advisory_xact_lock(hashtextextended('catat_login:' || v_uid::text, 0));

  if exists (
    select 1 from public.log_aktivitas l
    where l.user_id = v_uid
      and l.aksi = 'login'
      and l.waktu > now() - interval '5 minutes'
  ) then
    return false;
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (v_unit, v_uid, 'login', null, null, jsonb_build_object('perangkat', p_perangkat));

  return true;
end;
$$;

revoke execute on function public.catat_login(text) from public, anon;
grant  execute on function public.catat_login(text) to authenticated;

-- =====================================================================
-- 2. Perangkat login terakhir per user (tunduk RLS log_select)
-- =====================================================================
create or replace function public.login_perangkat_terakhir()
returns table (user_id uuid, waktu timestamptz, perangkat text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (l.user_id)
    l.user_id,
    l.waktu,
    l.detail ->> 'perangkat'
  from public.log_aktivitas l
  where l.aksi = 'login'
    and l.user_id is not null
  order by l.user_id, l.waktu desc
$$;

revoke execute on function public.login_perangkat_terakhir() from public, anon;
grant  execute on function public.login_perangkat_terakhir() to authenticated;

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select p.proname, p.prosecdef,
--        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_boleh,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_boleh
-- from pg_proc p join pg_namespace n on n.oid = p.pronamespace
-- where n.nspname = 'public' and p.proname in ('catat_login', 'login_perangkat_terakhir');
--   -> catat_login: prosecdef true; login_perangkat_terakhir: false;
--      anon_boleh false, auth_boleh true untuk keduanya
-- =====================================================================

-- #####################################################################
-- ##### 14-pengumuman.sql
-- #####################################################################

-- =====================================================================
-- 14-pengumuman.sql — Pengumuman (Batch 3A)
--
-- Tabel public.pengumuman: ditulis Master Admin (peran 'operator'),
-- dibaca semua pengguna aktif unit yang sama (Dashboard). Pengumuman
-- yang ditandai tampil_di_login dibaca halaman login lewat fungsi
-- public.pengumuman_login() — tabelnya sendiri TIDAK dibuka untuk anon.
--
-- Keamanan:
--   * RLS: select = unit sendiri; insert/update/delete = Master Admin
--     unit sendiri. Tidak ada policy untuk anon.
--   * unit_id, dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada diisi
--     trigger (BEFORE), bukan dari browser; unit_id tidak bisa diubah.
--   * Hak kolom: authenticated hanya boleh mengisi/mengubah kolom isi
--     pengumuman.
--   * pengumuman_login(): security definer, search_path kosong, hanya
--     mengembalikan judul/isi/tipe yang aktif, tampil_di_login, dan
--     dalam rentang tanggal (maks. 5). Isi ini PUBLIK: form di web
--     memperingatkan agar tidak menulis informasi rahasia.
--   * Tambah/ubah/hapus dicatat trigger ke log_aktivitas
--     (tabel = 'pengumuman').
--
-- Aman dijalankan ulang. Jalankan setelah 13-catat-login.sql.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- 1. Tabel
-- =====================================================================
create table if not exists public.pengumuman (
  id              uuid primary key default gen_random_uuid(),
  unit_id         uuid not null references public.unit (id) on delete restrict,
  judul           text check (judul is null or char_length(judul) between 1 and 100),
  isi             text not null check (char_length(btrim(isi)) between 1 and 500),
  tipe            text not null default 'info' check (tipe in ('info', 'peringatan', 'update')),
  tampil_di_login boolean not null default false,
  aktif           boolean not null default true,
  mulai           timestamptz,
  selesai         timestamptz,
  dibuat_oleh     uuid references public.profiles (id) on delete restrict,
  dibuat_pada     timestamptz not null default now(),
  diubah_oleh     uuid references public.profiles (id) on delete restrict,
  diubah_pada     timestamptz,
  constraint pengumuman_rentang_check check (selesai is null or mulai is null or selesai > mulai)
);

create index if not exists pengumuman_unit_idx        on public.pengumuman (unit_id, dibuat_pada desc);
create index if not exists pengumuman_dibuat_oleh_idx on public.pengumuman (dibuat_oleh);
create index if not exists pengumuman_diubah_oleh_idx on public.pengumuman (diubah_oleh);
create index if not exists pengumuman_login_idx       on public.pengumuman (dibuat_pada desc)
  where aktif and tampil_di_login;

alter table public.pengumuman enable row level security;

-- =====================================================================
-- 2. Hak akses (tabel baru tidak otomatis dibuka untuk API)
-- =====================================================================
revoke all on public.pengumuman from public, anon, authenticated;
grant select, delete on public.pengumuman to authenticated;
grant insert (judul, isi, tipe, tampil_di_login, aktif, mulai, selesai)
  on public.pengumuman to authenticated;
grant update (judul, isi, tipe, tampil_di_login, aktif, mulai, selesai)
  on public.pengumuman to authenticated;

-- =====================================================================
-- 3. RLS
-- =====================================================================
drop policy if exists pengumuman_select on public.pengumuman;
create policy pengumuman_select on public.pengumuman
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists pengumuman_insert on public.pengumuman;
create policy pengumuman_insert on public.pengumuman
  for insert to authenticated
  with check (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists pengumuman_update on public.pengumuman;
create policy pengumuman_update on public.pengumuman
  for update to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  )
  with check (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists pengumuman_delete on public.pengumuman;
create policy pengumuman_delete on public.pengumuman
  for delete to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

-- =====================================================================
-- 4. Trigger: isi kolom sistem
-- =====================================================================
create or replace function public.jaga_kolom_pengumuman()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.isi   := btrim(new.isi);
  new.judul := nullif(btrim(new.judul), '');

  if tg_op = 'INSERT' then
    -- Unit & pembuat dari akun yang login. Bila NULL (bukan user aktif),
    -- RLS / NOT NULL menolak baris ini.
    new.unit_id     := privat.unit_saya();
    new.dibuat_oleh := auth.uid();
    new.dibuat_pada := now();
    new.diubah_oleh := null;
    new.diubah_pada := null;
  else
    new.id          := old.id;
    new.unit_id     := old.unit_id;
    new.dibuat_oleh := old.dibuat_oleh;
    new.dibuat_pada := old.dibuat_pada;
    new.diubah_oleh := auth.uid();
    new.diubah_pada := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.jaga_kolom_pengumuman() from public, anon, authenticated;

drop trigger if exists jaga_kolom_pengumuman on public.pengumuman;
create trigger jaga_kolom_pengumuman
  before insert or update on public.pengumuman
  for each row execute function public.jaga_kolom_pengumuman();

-- =====================================================================
-- 5. Trigger: log aktivitas
-- =====================================================================
create or replace function public.catat_log_pengumuman()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris public.pengumuman;
  v_aksi  text;
begin
  if tg_op = 'INSERT' then
    v_baris := new; v_aksi := 'tambah';
  elsif tg_op = 'UPDATE' then
    v_baris := new; v_aksi := 'ubah';
  else
    v_baris := old; v_aksi := 'hapus';
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (
    v_baris.unit_id, auth.uid(), v_aksi, 'pengumuman', v_baris.id::text,
    jsonb_build_object(
      'judul', coalesce(v_baris.judul, left(v_baris.isi, 60)),
      'tipe', v_baris.tipe,
      'tampil_di_login', v_baris.tampil_di_login,
      'aktif', v_baris.aktif
    )
  );
  return null;
end;
$$;

revoke execute on function public.catat_log_pengumuman() from public, anon, authenticated;

drop trigger if exists catat_log_pengumuman on public.pengumuman;
create trigger catat_log_pengumuman
  after insert or update or delete on public.pengumuman
  for each row execute function public.catat_log_pengumuman();

-- =====================================================================
-- 6. Pengumuman untuk halaman login (boleh dipanggil anon)
-- =====================================================================
create or replace function public.pengumuman_login()
returns table (judul text, isi text, tipe text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.judul, p.isi, p.tipe
  from public.pengumuman p
  where p.aktif
    and p.tampil_di_login
    and (p.mulai is null or p.mulai <= now())
    and (p.selesai is null or p.selesai > now())
  order by p.dibuat_pada desc
  limit 5
$$;

revoke execute on function public.pengumuman_login() from public;
grant  execute on function public.pengumuman_login() to anon, authenticated;

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select grantee, privilege_type from information_schema.role_table_grants
-- where table_schema = 'public' and table_name = 'pengumuman'
--   and grantee in ('anon', 'authenticated');
--   -> anon: tidak ada; authenticated: SELECT, DELETE (+ INSERT/UPDATE
--      per kolom di information_schema.column_privileges)
--
-- select policyname, cmd, roles from pg_policies where tablename = 'pengumuman';
--   -> 4 policy, semua {authenticated}
-- =====================================================================

-- #####################################################################
-- ##### 15-laporan-bug.sql
-- #####################################################################

-- =====================================================================
-- 15-laporan-bug.sql — Laporkan Bug (Batch 3B)
--
-- Tabel public.laporan_bug + bucket storage privat 'bug' untuk foto.
--
-- Keamanan:
--   * RLS: semua pengguna aktif unit membaca teks laporan unit sendiri
--     dan membuat laporan atas nama sendiri. Hanya Master Admin
--     ('operator') yang mengubah status dan menghapus.
--   * unit_id, pelapor, status awal, dan waktu diisi trigger, bukan dari
--     browser. Pengubah hanya boleh menyentuh kolom status (hak kolom);
--     ditandai_oleh & diperbaiki_pada diisi trigger.
--   * Batas 10 laporan per pelapor per 24 jam (advisory lock per user
--     supaya kiriman serentak tidak lolos bersamaan).
--   * Foto: bucket 'bug' PRIVAT, maks. 2 MB, hanya JPG/PNG. Path wajib
--     <unit>/<pelapor>/<uuid>.jpg|png. Hanya pelapor & Master Admin
--     yang bisa membaca filenya (link sementara dari Storage API).
--     Admin (kepsek) & User lain hanya membaca teks laporan.
--   * foto_path di laporan harus file milik pelapor yang benar-benar
--     ada, dan satu file hanya untuk satu laporan (unique).
--   * Hapus laporan oleh Master Admin; foto lalu dihapus web lewat
--     Storage API. Foto yang tidak dipakai laporan mana pun boleh
--     dihapus Master Admin (bersih-bersih) dan pemiliknya (upload gagal).
--   * Semua aksi dicatat trigger ke log_aktivitas (tabel = 'laporan_bug').
--
-- Aman dijalankan ulang. Jalankan setelah 14-pengumuman.sql.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- 1. Tabel
-- =====================================================================
create table if not exists public.laporan_bug (
  id              uuid primary key default gen_random_uuid(),
  unit_id         uuid not null references public.unit (id) on delete restrict,
  pelapor         uuid not null references public.profiles (id) on delete restrict,
  judul           text not null check (char_length(btrim(judul)) between 3 and 150),
  deskripsi       text not null check (char_length(btrim(deskripsi)) between 1 and 2000),
  halaman         text check (halaman is null or char_length(halaman) <= 100),
  foto_path       text unique check (foto_path is null or char_length(foto_path) <= 200),
  status          text not null default 'baru' check (status in ('baru', 'diperbaiki')),
  ditandai_oleh   uuid references public.profiles (id) on delete restrict,
  dibuat_pada     timestamptz not null default now(),
  diperbaiki_pada timestamptz
);

create index if not exists laporan_bug_unit_idx          on public.laporan_bug (unit_id, dibuat_pada desc);
create index if not exists laporan_bug_pelapor_idx       on public.laporan_bug (pelapor, dibuat_pada desc);
create index if not exists laporan_bug_ditandai_oleh_idx on public.laporan_bug (ditandai_oleh);

alter table public.laporan_bug enable row level security;

-- =====================================================================
-- 2. Hak akses
-- =====================================================================
revoke all on public.laporan_bug from public, anon, authenticated;
grant select, delete on public.laporan_bug to authenticated;
grant insert (judul, deskripsi, halaman, foto_path) on public.laporan_bug to authenticated;
grant update (status) on public.laporan_bug to authenticated;

-- =====================================================================
-- 3. RLS
-- =====================================================================
drop policy if exists laporan_bug_select on public.laporan_bug;
create policy laporan_bug_select on public.laporan_bug
  for select to authenticated
  using (unit_id = (select privat.unit_saya()));

drop policy if exists laporan_bug_insert on public.laporan_bug;
create policy laporan_bug_insert on public.laporan_bug
  for insert to authenticated
  with check (
    unit_id = (select privat.unit_saya())
    and pelapor = (select auth.uid())
    and status = 'baru'
  );

drop policy if exists laporan_bug_update on public.laporan_bug;
create policy laporan_bug_update on public.laporan_bug
  for update to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  )
  with check (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists laporan_bug_delete on public.laporan_bug;
create policy laporan_bug_delete on public.laporan_bug
  for delete to authenticated
  using (
    unit_id = (select privat.unit_saya())
    and (select privat.peran_saya()) = 'operator'
  );

-- =====================================================================
-- 4. Trigger: kolom sistem, batas harian, validasi foto
-- =====================================================================
create or replace function public.jaga_laporan_bug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_unit  uuid := privat.unit_saya();
  v_jumlah integer;
begin
  if tg_op = 'INSERT' then
    if v_uid is null or v_unit is null then
      raise exception 'Akun tidak aktif' using errcode = '42501';
    end if;

    new.unit_id         := v_unit;
    new.pelapor         := v_uid;
    new.status          := 'baru';
    new.ditandai_oleh   := null;
    new.diperbaiki_pada := null;
    new.dibuat_pada     := now();
    new.judul           := btrim(new.judul);
    new.deskripsi       := btrim(new.deskripsi);
    new.halaman         := nullif(btrim(new.halaman), '');

    -- Batas 10 laporan per 24 jam per pelapor
    perform pg_advisory_xact_lock(hashtextextended('laporan_bug:' || v_uid::text, 0));
    select count(*) into v_jumlah
    from public.laporan_bug b
    where b.pelapor = v_uid and b.dibuat_pada > now() - interval '24 hours';
    if v_jumlah >= 10 then
      raise exception 'Batas laporan harian tercapai' using errcode = 'P0001',
        hint = 'Maksimal 10 laporan per hari.';
    end if;

    -- Foto: path milik pelapor di unitnya, file benar-benar ada di bucket
    if new.foto_path is not null then
      if new.foto_path !~ ('^' || v_unit::text || '/' || v_uid::text
            || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$') then
        raise exception 'Foto tidak valid' using errcode = '22023';
      end if;
      if not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'bug'
          and o.name = new.foto_path
          and o.owner_id = v_uid::text
      ) then
        raise exception 'Foto tidak ditemukan' using errcode = '22023';
      end if;
    end if;
  else
    -- UPDATE: hanya status yang boleh berubah (hak kolom), sisanya tetap
    new.id          := old.id;
    new.unit_id     := old.unit_id;
    new.pelapor     := old.pelapor;
    new.judul       := old.judul;
    new.deskripsi   := old.deskripsi;
    new.halaman     := old.halaman;
    new.foto_path   := old.foto_path;
    new.dibuat_pada := old.dibuat_pada;
    if new.status is distinct from old.status then
      if new.status = 'diperbaiki' then
        new.ditandai_oleh   := v_uid;
        new.diperbaiki_pada := now();
      else
        new.ditandai_oleh   := null;
        new.diperbaiki_pada := null;
      end if;
    else
      new.ditandai_oleh   := old.ditandai_oleh;
      new.diperbaiki_pada := old.diperbaiki_pada;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.jaga_laporan_bug() from public, anon, authenticated;

drop trigger if exists jaga_laporan_bug on public.laporan_bug;
create trigger jaga_laporan_bug
  before insert or update on public.laporan_bug
  for each row execute function public.jaga_laporan_bug();

-- =====================================================================
-- 5. Trigger: log aktivitas
-- =====================================================================
create or replace function public.catat_log_laporan_bug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_baris public.laporan_bug;
  v_aksi  text;
begin
  if tg_op = 'INSERT' then
    v_baris := new; v_aksi := 'tambah';
  elsif tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return null;
    end if;
    v_baris := new; v_aksi := 'ubah';
  else
    v_baris := old; v_aksi := 'hapus';
  end if;

  insert into public.log_aktivitas (unit_id, user_id, aksi, tabel, data_id, detail)
  values (
    v_baris.unit_id, auth.uid(), v_aksi, 'laporan_bug', v_baris.id::text,
    jsonb_build_object(
      'judul', v_baris.judul,
      'status', v_baris.status,
      'punya_foto', v_baris.foto_path is not null
    )
  );
  return null;
end;
$$;

revoke execute on function public.catat_log_laporan_bug() from public, anon, authenticated;

drop trigger if exists catat_log_laporan_bug on public.laporan_bug;
create trigger catat_log_laporan_bug
  after insert or update or delete on public.laporan_bug
  for each row execute function public.catat_log_laporan_bug();

-- =====================================================================
-- 6. Bucket foto (privat, 2 MB, JPG/PNG)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bug', 'bug', false, 2097152, array['image/jpeg', 'image/png'])
on conflict (id) do update
set public             = false,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- true bila file bug dipakai laporan mana pun
create or replace function privat.foto_bug_dipakai(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.laporan_bug b where b.foto_path = p_path)
$$;

revoke execute on function privat.foto_bug_dipakai(text) from public, anon;
grant  execute on function privat.foto_bug_dipakai(text) to authenticated;

-- Baca: pemilik foto, atau Master Admin unit yang sama
drop policy if exists bug_file_select on storage.objects;
create policy bug_file_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bug'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (
      owner_id = (select auth.uid())::text
      or (select privat.peran_saya()) = 'operator'
    )
  );

-- Unggah: hanya ke folder <unit>/<diri sendiri>/<uuid>.jpg|png
drop policy if exists bug_file_insert on storage.objects;
create policy bug_file_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bug'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
  );

-- Hapus: foto yang sudah tidak dipakai laporan mana pun —
-- oleh Master Admin unit itu, atau pemiliknya (upload yang batal)
drop policy if exists bug_file_delete on storage.objects;
create policy bug_file_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bug'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and not privat.foto_bug_dipakai(name)
    and (
      (select privat.peran_saya()) = 'operator'
      or owner_id = (select auth.uid())::text
    )
  );

-- Tidak ada policy UPDATE: foto tidak bisa ditimpa.

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select id, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id = 'bug';
--   -> public = false, 2097152, {image/jpeg,image/png}
--
-- select policyname, cmd from pg_policies
-- where tablename = 'laporan_bug' or policyname like 'bug_file_%';
--   -> 4 policy laporan_bug + 3 policy bug_file_*
-- =====================================================================

-- #####################################################################
-- ##### 16-cabut-rls-auto-enable.sql
-- #####################################################################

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

-- #####################################################################
-- ##### 17-identitas-unit.sql
-- #####################################################################

-- =====================================================================
-- 17-identitas-unit.sql — Nama sekolah & logo dari database
--
-- Aplikasi dipakai banyak klien (instalasi sendiri-sendiri), jadi nama
-- dan logo sekolah tidak lagi ditulis di kode. Keduanya diisi Master
-- Admin di Pengaturan -> Profil sekolah (tabel public.unit).
--
-- Isi:
--   1. unit.nama boleh kosong ('') -> tampilan memakai nama bawaan
--      "Arsip Digital". Hanya batas panjang yang tetap.
--   2. Bucket 'logo': PUBLIK untuk dibaca (logo tampil di halaman Masuk
--      sebelum login), maks. 1 MB, hanya PNG/JPG/WebP (SVG ditolak).
--   3. Policy storage: hanya Master Admin ('operator') unit itu yang
--      bisa unggah / hapus, hanya di folder <unit_id>/. Tidak ada policy
--      UPDATE (file tidak bisa ditimpa) dan tidak ada policy untuk anon
--      (isi bucket tidak bisa didaftar; file hanya bisa dibuka bila
--      path-nya diketahui).
--   4. Trigger jaga_logo_unit: unit.logo hanya boleh berisi path file
--      yang benar-benar ada di bucket 'logo', di folder unitnya, dengan
--      tipe & ukuran yang diizinkan. Isi file (magic bytes) dicek di
--      browser sebelum unggah; bucket menolak tipe lain.
--   5. Fungsi identitas_login(): untuk halaman Masuk (anon). Hanya
--      mengembalikan nama & path logo. Tabel unit TIDAK dibuka untuk
--      anon. Bila ada lebih dari satu unit, hasilnya kosong (tampilan
--      bawaan), supaya tidak memilih sekolah yang salah.
--
-- Data yang sudah ada TIDAK diubah (nama unit tetap seperti sekarang).
-- Aman dijalankan ulang. Jalankan setelah 16-cabut-rls-auto-enable.sql.
-- =====================================================================

-- (begin; file ini digabung ke transaksi utama)

-- =====================================================================
-- 1. unit.nama boleh kosong
-- =====================================================================
do $$
declare
  v_nama text;
begin
  -- Hapus batas lama "panjang 1 s.d. 150" (nama constraint bawaan)
  for v_nama in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.unit'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%char_length(nama)%'
  loop
    execute format('alter table public.unit drop constraint %I', v_nama);
  end loop;
end $$;

alter table public.unit
  add constraint unit_nama_panjang check (char_length(nama) <= 150);

-- =====================================================================
-- 2. Bucket logo (publik dibaca, 1 MB, PNG/JPG/WebP)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logo', 'logo', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public             = true,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- =====================================================================
-- 3. Policy storage logo — hanya Master Admin unit itu
--    Path wajib: <unit_id>/logo-<uuid>.png|jpg|webp
--    SELECT dibutuhkan Storage API untuk menghapus file; anon tidak
--    punya policy apa pun (file publik dibuka lewat URL publik).
-- =====================================================================
drop policy if exists logo_file_select on storage.objects;
create policy logo_file_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'logo'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (select privat.peran_saya()) = 'operator'
  );

drop policy if exists logo_file_insert on storage.objects;
create policy logo_file_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'logo'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (select privat.peran_saya()) = 'operator'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$'
  );

drop policy if exists logo_file_delete on storage.objects;
create policy logo_file_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'logo'
    and (storage.foldername(name))[1] = (select privat.unit_saya())::text
    and (select privat.peran_saya()) = 'operator'
  );

-- Tidak ada policy UPDATE: logo tidak bisa ditimpa (ganti = file baru).

-- =====================================================================
-- 4. Trigger: unit.logo harus file logo yang sah
-- =====================================================================
create or replace function public.jaga_logo_unit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.nama := btrim(new.nama);

  if new.logo is not null and new.logo is distinct from old.logo then
    if new.logo !~ ('^' || new.id::text
          || '/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$') then
      raise exception 'Logo tidak valid' using errcode = '22023';
    end if;
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'logo'
        and o.name = new.logo
        and o.metadata ->> 'mimetype' in ('image/png', 'image/jpeg', 'image/webp')
        and coalesce((o.metadata ->> 'size')::bigint, 0) between 1 and 1048576
    ) then
      raise exception 'File logo tidak ditemukan' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.jaga_logo_unit() from public, anon, authenticated;

drop trigger if exists jaga_logo_unit on public.unit;
create trigger jaga_logo_unit
  before update on public.unit
  for each row execute function public.jaga_logo_unit();

-- =====================================================================
-- 5. Identitas untuk halaman Masuk (boleh dipanggil anon)
--    Hanya nama & path logo. Lebih dari satu unit -> kosong.
-- =====================================================================
create or replace function public.identitas_login()
returns table (nama text, logo text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.nama, u.logo
  from public.unit u
  where (select count(*) from public.unit) = 1
$$;

revoke execute on function public.identitas_login() from public;
grant  execute on function public.identitas_login() to anon, authenticated;

-- (commit; file ini digabung ke transaksi utama)

-- =====================================================================
-- Cek hasil (jalankan terpisah):
--
-- select id, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id = 'logo';
--   -> public = true, 1048576, {image/png,image/jpeg,image/webp}
--
-- select policyname, cmd from pg_policies where policyname like 'logo_file_%';
--   -> 3 policy (select, insert, delete)
--
-- select * from public.identitas_login();
--   -> 1 baris (nama & logo unit) bila hanya ada satu unit
-- =====================================================================

-- #####################################################################
-- ##### Selesai
-- #####################################################################

commit;

-- Bila muncul "Success. No rows returned", lanjutkan dengan
-- supabase/prod-verifikasi.sql.
