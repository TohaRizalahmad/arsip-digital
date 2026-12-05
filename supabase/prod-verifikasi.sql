-- =====================================================================
-- prod-verifikasi.sql — Cek hasil prod-gabungan.sql (HANYA MEMBACA)
--
-- Jalankan di SQL Editor arsip-prod SESUDAH prod-gabungan.sql.
-- Tidak mengubah apa pun. Hasilnya satu tabel: setiap baris satu cek,
-- kolom "status" berisi OK / GAGAL / INFO.
--
-- Semua baris harus OK (INFO hanya keterangan). Bila ada GAGAL:
-- JANGAN aktifkan GitHub Pages dulu. Salin hasilnya dan periksa
-- bersama pengembang.
--
-- Angka harapan diambil dari file 01-17. Bila ada migrasi baru,
-- sesuaikan angka di file ini.
-- =====================================================================

with
-- Tabel aplikasi yang diharapkan
tabel_harap(nama) as (
  values ('unit'), ('profiles'), ('kategori'), ('lokasi_fisik'), ('arsip'),
         ('log_aktivitas'), ('pengaturan'), ('pengumuman'), ('laporan_bug')
),
tabel_public as (
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
),
-- Fungsi milik aplikasi (bukan dari extension) di schema public & privat
fungsi_app as (
  select p.oid, n.nspname, p.proname, p.prosecdef, p.proconfig
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'privat')
    and not exists (
      select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
    )
),
fungsi_harap(nama) as (
  values ('privat.file_milik_saya'), ('privat.foto_bug_dipakai'), ('privat.peran_saya'),
         ('privat.status_file'), ('privat.unit_saya'),
         ('public.buat_profil_user_baru'), ('public.catat_bersihkan_file'),
         ('public.catat_log_arsip'), ('public.catat_log_laporan_bug'),
         ('public.catat_log_pengumuman'), ('public.catat_login'),
         ('public.daftar_file_sisa'), ('public.jaga_kolom_arsip'),
         ('public.jaga_kolom_pengumuman'), ('public.jaga_laporan_bug'),
         ('public.jaga_operator_aktif'), ('public.jaga_tingkat_kategori'),
         ('public.jaga_unit_relasi_arsip'), ('public.jaga_unit_relasi_kategori'),
         ('public.lindungi_kolom_profil'), ('public.login_perangkat_terakhir'),
         ('public.pengumuman_login'), ('public.ringkasan_penyimpanan'),
         ('public.identitas_login'), ('public.jaga_logo_unit')
),
trigger_harap(nama, tabel) as (
  values ('buat_profil_setelah_user_dibuat', 'auth.users'),
         ('buat_profil_setelah_app_metadata_diisi', 'auth.users'),
         ('jaga_operator_aktif', 'public.profiles'),
         ('lindungi_kolom_profil', 'public.profiles'),
         ('jaga_kolom_arsip', 'public.arsip'),
         ('jaga_unit_relasi_arsip', 'public.arsip'),
         ('catat_log_arsip', 'public.arsip'),
         ('jaga_tingkat_kategori', 'public.kategori'),
         ('jaga_unit_relasi_kategori', 'public.kategori'),
         ('jaga_kolom_pengumuman', 'public.pengumuman'),
         ('catat_log_pengumuman', 'public.pengumuman'),
         ('jaga_laporan_bug', 'public.laporan_bug'),
         ('catat_log_laporan_bug', 'public.laporan_bug'),
         ('jaga_logo_unit', 'public.unit')
),
trigger_ada as (
  -- Nama schema ditulis eksplisit (regclass::text membuang "public.")
  select t.tgname, n.nspname || '.' || c.relname as tabel, t.tgenabled
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where not t.tgisinternal
),
policy_storage_harap(nama) as (
  values ('arsip_file_select'), ('arsip_file_insert'), ('arsip_file_delete'),
         ('bug_file_select'), ('bug_file_insert'), ('bug_file_delete'),
         ('logo_file_select'), ('logo_file_insert'), ('logo_file_delete')
),
hasil(no, cek, harapan, nilai) as (
  -- ---------------------------------------------------------------- tabel & RLS
  select 1, 'Tabel aplikasi lengkap', '9 dari 9',
    (select count(*) from tabel_harap h join tabel_public t on t.relname = h.nama)::text || ' dari 9'
  union all
  select 2, 'Tabel di public TANPA RLS', '0',
    (select count(*) from tabel_public where not relrowsecurity)::text
  union all
  select 3, 'Tabel tak dikenal di public', '0',
    (select count(*) from tabel_public t where t.relname not in (select nama from tabel_harap))::text

  -- ---------------------------------------------------------------- hak anon
  union all
  select 4, 'Hak tabel untuk anon di public', '0',
    (select count(*) from information_schema.role_table_grants
     where grantee = 'anon' and table_schema = 'public')::text
  union all
  select 5, 'Hak kolom untuk anon di public', '0',
    (select count(*) from information_schema.role_column_grants
     where grantee = 'anon' and table_schema = 'public')::text
  union all
  select 6, 'Hak TRUNCATE/TRIGGER/REFERENCES untuk authenticated', '0',
    (select count(*) from information_schema.role_table_grants
     where grantee = 'authenticated' and table_schema = 'public'
       and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES'))::text
  union all
  select 7, 'Schema privat bisa dipakai anon', 'false',
    has_schema_privilege('anon', 'privat', 'USAGE')::text

  -- ---------------------------------------------------------------- policy
  union all
  select 8, 'Jumlah policy di tabel public', '25',
    (select count(*) from pg_policies where schemaname = 'public')::text
  union all
  select 9, 'Policy storage arsip, bug & logo', '9 dari 9',
    (select count(*) from pg_policies p join policy_storage_harap h on h.nama = p.policyname
     where p.schemaname = 'storage' and p.tablename = 'objects')::text || ' dari 9'
  union all
  select 10, 'Policy dengan aturan "true" (terbuka untuk semua)', '0',
    (select count(*) from pg_policies
     where schemaname in ('public', 'storage')
       and (btrim(coalesce(qual, '')) in ('true', '(true)')
            or btrim(coalesce(with_check, '')) in ('true', '(true)')))::text
  union all
  select 11, 'Policy yang berlaku untuk anon / public', '0',
    (select count(*) from pg_policies
     where schemaname = 'public' and ('anon' = any (roles) or 'public' = any (roles)))::text

  -- ---------------------------------------------------------------- storage
  union all
  select 12, 'Bucket arsip: privat, 5 MB, PDF/JPG/PNG/DOCX', 'true',
    coalesce((select not b.public
       and b.file_size_limit = 5242880
       and (select array_agg(m order by m) from unnest(b.allowed_mime_types) m)
           = array['application/pdf',
                   'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                   'image/jpeg', 'image/png']
     from storage.buckets b where b.id = 'arsip'), false)::text
  union all
  select 13, 'Bucket bug: privat, 2 MB, JPG/PNG', 'true',
    coalesce((select not b.public
       and b.file_size_limit = 2097152
       and (select array_agg(m order by m) from unnest(b.allowed_mime_types) m)
           = array['image/jpeg', 'image/png']
     from storage.buckets b where b.id = 'bug'), false)::text
  union all
  select 14, 'Bucket public selain logo', '0',
    (select count(*) from storage.buckets where public and id <> 'logo')::text

  -- ---------------------------------------------------------------- trigger
  union all
  select 15, 'Trigger aplikasi ada & aktif', '14 dari 14',
    (select count(*) from trigger_harap h
     join trigger_ada t on t.tgname = h.nama and t.tabel = h.tabel and t.tgenabled <> 'D')::text || ' dari 14'
  union all
  select 16, 'Event trigger ensure_rls (RLS otomatis) aktif', 'true',
    coalesce((select evtenabled <> 'D' from pg_event_trigger where evtname = 'ensure_rls'), false)::text

  -- ---------------------------------------------------------------- fungsi
  union all
  select 17, 'Fungsi aplikasi lengkap', '25 dari 25',
    (select count(*) from fungsi_harap h
     where exists (select 1 from fungsi_app f where f.nspname || '.' || f.proname = h.nama))::text || ' dari 25'
  union all
  select 18, 'Fungsi security definer tanpa search_path tetap', '0',
    (select count(*) from fungsi_app
     where prosecdef
       and not exists (select 1 from unnest(coalesce(proconfig, '{}')) c where c like 'search_path=%'))::text
  union all
  select 19, 'Fungsi yang bisa dipanggil anon (selain pengumuman_login & identitas_login)', '0',
    (select count(*) from fungsi_app
     where has_function_privilege('anon', oid, 'EXECUTE')
       and nspname || '.' || proname not in ('public.pengumuman_login', 'public.identitas_login'))::text
  union all
  select 20, 'pengumuman_login bisa dipanggil anon (halaman Masuk)', 'true',
    coalesce((select has_function_privilege('anon', oid, 'EXECUTE')
     from fungsi_app where nspname = 'public' and proname = 'pengumuman_login'), false)::text
  union all
  select 21, 'Fungsi trigger bisa dipanggil authenticated', '0',
    (select count(*) from fungsi_app f
     join pg_proc p on p.oid = f.oid
     where p.prorettype = 'trigger'::regtype
       and has_function_privilege('authenticated', f.oid, 'EXECUTE'))::text
  union all
  select 22, 'rls_auto_enable() bisa dipanggil anon/authenticated', 'false',
    coalesce((select has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
                  or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE')
              where to_regprocedure('public.rls_auto_enable()') is not null), false)::text

  -- ---------------------------------------------------------------- data awal
  union all
  -- Nama unit bisa diubah di menu Pengaturan, jadi yang dicek jumlahnya
  select 23, 'Jumlah unit / unit tanpa pengaturan', '1 / 0',
    (select count(*) from public.unit)::text || ' / ' ||
    (select count(*) from public.unit u
     where not exists (select 1 from public.pengaturan p where p.unit_id = u.id))::text
  union all
  select 24, 'Kategori awal terisi', '> 0',
    (select count(*) from public.kategori)::text
  union all
  select 25, 'Data uji dev (judul UJI- / penanda DATA-UJI)', '0',
    (select count(*) from public.arsip
     where judul like 'UJI-%' or keterangan like '%[DATA-UJI-TAHAP-9]%')::text

  -- ---------------------------------------------------------------- akun (info)
  union all
  select 26, 'Master Admin aktif (info: 0 sebelum dibuat, 2 sesudahnya)', 'info',
    (select count(*) from public.profiles where peran = 'operator' and aktif)::text
  union all
  select 27, 'Akun di Auth tanpa profil (info: harus 0)', 'info',
    (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id))::text

  -- ---------------------------------------------------------------- identitas (17)
  union all
  select 28, 'Bucket logo: publik, 1 MB, PNG/JPG/WebP (tanpa SVG)', 'true',
    coalesce((select b.public
       and b.file_size_limit = 1048576
       and (select array_agg(m order by m) from unnest(b.allowed_mime_types) m)
           = array['image/jpeg', 'image/png', 'image/webp']
     from storage.buckets b where b.id = 'logo'), false)::text
  union all
  select 29, 'identitas_login bisa dipanggil anon (halaman Masuk)', 'true',
    coalesce((select has_function_privilege('anon', oid, 'EXECUTE')
     from fungsi_app where nspname = 'public' and proname = 'identitas_login'), false)::text
  union all
  select 30, 'Policy storage logo yang berlaku untuk anon / public', '0',
    (select count(*) from pg_policies
     where schemaname = 'storage' and policyname like 'logo_file_%'
       and ('anon' = any (roles) or 'public' = any (roles)))::text
  union all
  select 31, 'Nama sekolah (info: kosong = belum diisi di Pengaturan)', 'info',
    coalesce((select case when nama = '' then '(kosong)' else 'terisi' end
              from public.unit limit 1), '-')
)
select
  no,
  cek,
  harapan,
  nilai,
  case
    when harapan = 'info' then 'INFO'
    when harapan = '> 0' then case when nilai::bigint > 0 then 'OK' else 'GAGAL' end
    when harapan = nilai then 'OK'
    else 'GAGAL'
  end as status
from hasil
order by no;
