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

begin;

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

commit;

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
