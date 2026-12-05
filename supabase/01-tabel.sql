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

begin;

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

commit;
