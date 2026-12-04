// =====================================================================
// data-contoh.js — DATA CONTOH untuk Tahap 6 (tampilan saja)
//
// Semua nama, email, dan dokumen di sini FIKTIF. File ini dihapus /
// tidak dipakai lagi setelah halaman tersambung ke Supabase (Tahap 7).
// Bentuk data mengikuti kolom tabel di supabase/01-tabel.sql.
// =====================================================================

export const UNIT = {
  id: "u-smk",
  nama: "SMK Al Falah Rumbia",
  jenjang: "SMK",
  alamat: "Rumbia (alamat contoh)",
};

// Kuota Storage paket Free Supabase
export const KUOTA_STORAGE = 1024 * 1024 * 1024; // 1 GB

// Password untuk semua akun contoh (hanya mode demo)
export const PASSWORD_DEMO = "Contoh12345";

export const USERS = [
  { id: "p-op1", nama_lengkap: "Operator Satu", jabatan: "Operator Sekolah", email: "operator1@contoh.sch.id", peran: "operator", aktif: true, wajib_ganti_password: false },
  { id: "p-op2", nama_lengkap: "Operator Dua", jabatan: "Kepala TU", email: "operator2@contoh.sch.id", peran: "operator", aktif: true, wajib_ganti_password: false },
  { id: "p-ks", nama_lengkap: "Kepala Sekolah Contoh", jabatan: "Kepala Sekolah", email: "kepsek@contoh.sch.id", peran: "kepsek", aktif: true, wajib_ganti_password: false },
  { id: "p-st1", nama_lengkap: "Staf Tata Usaha", jabatan: "Staf TU", email: "staf1@contoh.sch.id", peran: "staf", aktif: true, wajib_ganti_password: false },
  { id: "p-st2", nama_lengkap: "Staf Kurikulum", jabatan: "Staf Kurikulum", email: "staf2@contoh.sch.id", peran: "staf", aktif: true, wajib_ganti_password: true },
  { id: "p-st3", nama_lengkap: "Staf Lama", jabatan: "Staf Sarpras", email: "staf3@contoh.sch.id", peran: "staf", aktif: false, wajib_ganti_password: false },
];

// Kategori utama (induk_id = null) dan sub-kategori
const UTAMA = [
  ["k1", "Persuratan", ["Surat masuk", "Surat keluar", "Undangan", "Surat edaran", "Nota dinas"]],
  ["k2", "Kelembagaan", ["SK pendirian/izin operasional", "Akreditasi", "Profil sekolah", "Renstra/RKS", "MoU", "Akta yayasan"]],
  ["k3", "Kepegawaian (GTK)", ["SK pengangkatan/mutasi", "Data guru & tendik", "Sertifikat pendidik", "SKP", "Surat tugas"]],
  ["k4", "Kesiswaan", ["Data PPDB", "Buku induk", "Mutasi siswa", "Prestasi", "Beasiswa/PIP", "Tata tertib & pelanggaran"]],
  ["k5", "Kurikulum", ["KOSP", "Jadwal pelajaran", "Perangkat ajar", "Nilai & rapor", "Asesmen", "Ijazah/SKL"]],
  ["k6", "Hubin", ["PKL/Prakerin", "MoU DU/DI", "Uji kompetensi (UKK)", "Sertifikasi/LSP", "Alumni & BKK"]],
  ["k7", "Sarana & Prasarana", ["Inventaris", "Berita acara serah terima", "Pemeliharaan", "Bukti pengadaan"]],
  ["k8", "Keuangan", ["RKAS", "BOS (laporan & SPJ)", "Bukti kas", "Laporan pertanggungjawaban", "SPP"]],
  ["k9", "Rapat & Kegiatan", ["Notulen rapat", "Laporan kegiatan", "Dokumentasi foto", "Proposal kegiatan"]],
];

export const KATEGORI = UTAMA.flatMap(([id, nama, sub], i) => [
  { id, unit_id: UNIT.id, nama, induk_id: null, aktif: true, urutan: i + 1 },
  ...sub.map((s, j) => ({ id: `${id}-${j + 1}`, unit_id: UNIT.id, nama: s, induk_id: id, aktif: true, urutan: j + 1 })),
]);

export const LOKASI = [
  { id: "l1", unit_id: UNIT.id, lemari: "Lemari A", rak: "Rak 1", box: "Box 01", keterangan: "Ruang TU" },
  { id: "l2", unit_id: UNIT.id, lemari: "Lemari A", rak: "Rak 2", box: "Box 02", keterangan: "Ruang TU" },
  { id: "l3", unit_id: UNIT.id, lemari: "Lemari B", rak: "Rak 1", box: "Box 05", keterangan: "Ruang Kepala Sekolah" },
];

const MB = 1024 * 1024;

// [id, nomor, judul, kategori, tanggal, asal/tujuan, rahasia, lokasi, ukuran, tipe, dibuat_oleh, dihapus?]
const BARIS = [
  ["a01", "421/045/SMK-AF/XI/2026", "Undangan Rapat Koordinasi MKKS", "k1-3", "2026-11-28", "MKKS SMK Kabupaten", false, "l1", 0.4, "pdf", "p-st1"],
  ["a02", "005/112/SMK-AF/XI/2026", "Surat Keluar Permohonan Narasumber", "k1-2", "2026-11-25", "Dinas Pendidikan Provinsi", false, "l1", 0.3, "pdf", "p-st1"],
  ["a03", "800/021/SMK-AF/XI/2026", "SK Pembagian Tugas Mengajar Semester Genap", "k3-1", "2026-11-20", "Internal", true, "l3", 1.2, "pdf", "p-ks"],
  ["a04", "-", "Notulen Rapat Dewan Guru November", "k9-1", "2026-11-18", "Internal", false, "l2", 0.6, "docx", "p-st2"],
  ["a05", "900/033/SMK-AF/XI/2026", "Laporan Penggunaan Dana BOS Triwulan III", "k8-2", "2026-11-12", "Dinas Pendidikan Provinsi", true, "l3", 3.8, "pdf", "p-op1"],
  ["a06", "-", "Dokumentasi Kegiatan Peringatan Hari Guru", "k9-3", "2026-11-25", "Internal", false, "l2", 2.4, "jpg", "p-st1"],
  ["a07", "420/087/SMK-AF/X/2026", "MoU PKL dengan Mitra Industri Otomotif", "k6-2", "2026-10-30", "Mitra industri (contoh)", false, "l1", 1.6, "pdf", "p-op2"],
  ["a08", "-", "Rekap Nilai Rapor Tengah Semester Ganjil", "k5-4", "2026-10-21", "Internal", true, "l3", 2.1, "pdf", "p-op1"],
  ["a09", "-", "Jadwal Pelajaran Semester Ganjil 2026/2027", "k5-2", "2026-07-15", "Internal", false, "l2", 0.5, "pdf", "p-st2"],
  ["a10", "-", "Data Penerima PIP Tahun 2026", "k4-5", "2026-09-10", "Dinas Pendidikan Provinsi", true, "l3", 0.9, "pdf", "p-op2"],
  ["a11", "-", "Berita Acara Serah Terima Komputer Lab", "k7-2", "2026-08-19", "Internal", false, "l1", 0.7, "pdf", "p-st1"],
  ["a12", "-", "Inventaris Ruang Praktik TKR", "k7-1", "2026-08-02", "Internal", false, "l1", 0.4, "docx", "p-st1"],
  ["a13", "-", "Sertifikat Akreditasi Sekolah", "k2-2", "2025-12-05", "BAN-PDM", false, "l3", 1.1, "pdf", "p-op1"],
  ["a14", "-", "RKAS Tahun Anggaran 2026", "k8-1", "2026-01-15", "Internal", true, "l3", 2.7, "pdf", "p-op1"],
  ["a15", "-", "Hasil Uji Kompetensi Keahlian 2026", "k6-3", "2026-05-20", "LSP (contoh)", false, "l2", 1.9, "pdf", "p-op2"],
  ["a16", "-", "Surat Edaran Libur Semester Ganjil", "k1-4", "2025-12-12", "Wali murid", false, "l1", 0.2, "pdf", "p-st1"],
  ["a17", "-", "Daftar Siswa Baru PPDB 2026", "k4-1", "2026-07-08", "Internal", false, "l2", 0.8, "pdf", "p-st2"],
  ["a18", "-", "Draf Proposal Lomba (salah unggah)", "k9-4", "2026-10-02", "Internal", false, null, 0.3, "docx", "p-st1", "2026-10-03T09:12:00+08:00"],
  ["a19", "-", "Undangan Rapat Komite (terunggah dua kali)", "k1-2", "2026-11-05", "Komite Sekolah", false, "l1", 0.3, "pdf", "p-st2", "2026-11-06T10:40:00+08:00"],
  ["a20", "-", "Draf Rekap Honor Pembina Ekskul (versi lama)", "k8-2", "2026-09-28", "Internal", true, "l3", 0.5, "pdf", "p-op2", "2026-11-28T14:05:00+08:00"],
];

const MIME = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export const ARSIP = BARIS.map(([id, nomor, judul, kategori_id, tanggal, asal, rahasia, lokasi_id, mb, ext, oleh, dihapus]) => ({
  id,
  unit_id: UNIT.id,
  nomor_arsip: nomor === "-" ? null : nomor,
  judul,
  kategori_id,
  tanggal_dokumen: tanggal,
  tahun: Number(tanggal.slice(0, 4)),
  asal_tujuan: asal,
  keterangan: null,
  rahasia,
  lokasi_id,
  file_path: `${UNIT.id}/${tanggal.slice(0, 4)}/${id}.${ext}`,
  file_nama: `${judul}.${ext}`,
  file_ukuran: Math.round(mb * MB),
  file_tipe: MIME[ext],
  dibuat_oleh: oleh,
  dibuat_pada: `${tanggal}T08:30:00+08:00`,
  diubah_oleh: null,
  diubah_pada: null,
  dihapus_pada: dihapus ?? null,
  dihapus_oleh: dihapus ? "p-op1" : null,
}));

// Siapa yang memindahkan ke Tempat Sampah (default p-op1)
Object.assign(ARSIP.find((a) => a.id === "a19"), { dihapus_oleh: "p-st2" });
Object.assign(ARSIP.find((a) => a.id === "a20"), { dihapus_oleh: "p-op2" });

// Arsip yang pernah diubah (sesuai LOG di bawah)
for (const [id, oleh, waktu] of [
  ["a05", "p-op1", "2026-11-13T10:05:00+08:00"],
  ["a07", "p-op2", "2026-11-02T13:20:00+08:00"],
]) {
  Object.assign(ARSIP.find((a) => a.id === id), { diubah_oleh: oleh, diubah_pada: waktu });
}

// ---------------------------------------------------------------------
// Simulasi RLS (Tahap 6 saja). Pada Tahap 7 penyaringan ini dilakukan
// oleh database (02-rls.sql), BUKAN oleh JavaScript.
// ---------------------------------------------------------------------
export function arsipTerlihat(peran) {
  return ARSIP.filter(
    (a) =>
      (!a.rahasia || peran === "operator" || peran === "kepsek") &&
      (a.dihapus_pada === null || peran === "operator"),
  );
}

// ---------------------------------------------------------------------
// Log aktivitas contoh (Tahap 8: diisi trigger database)
// ---------------------------------------------------------------------
let nomorLog = 0;
const log = (user_id, aksi, tabel, data_id, detail, waktu) => ({
  id: ++nomorLog,
  unit_id: UNIT.id,
  user_id,
  aksi,
  tabel,
  data_id,
  detail,
  waktu,
});

export const LOG = [
  ...ARSIP.map((a) => log(a.dibuat_oleh, "tambah", "arsip", a.id, { judul: a.judul }, a.dibuat_pada)),
  log("p-op1", "ubah", "arsip", "a05", { judul: "Laporan Penggunaan Dana BOS Triwulan III", kolom: ["keterangan"] }, "2026-11-13T10:05:00+08:00"),
  log("p-ks", "unduh", "arsip", "a05", { judul: "Laporan Penggunaan Dana BOS Triwulan III" }, "2026-11-14T09:40:00+08:00"),
  log("p-st1", "unduh", "arsip", "a01", { judul: "Undangan Rapat Koordinasi MKKS" }, "2026-11-29T07:55:00+08:00"),
  log("p-op2", "ubah", "arsip", "a07", { judul: "MoU PKL dengan Mitra Industri Otomotif", kolom: ["lokasi_id"] }, "2026-11-02T13:20:00+08:00"),
  log("p-op1", "hapus", "arsip", "a18", { judul: "Draf Proposal Lomba (salah unggah)" }, "2026-10-03T09:12:00+08:00"),
  log("p-op1", "login", "auth", null, {}, "2026-12-04T07:10:00+08:00"),
  log("p-ks", "login", "auth", null, {}, "2026-12-03T07:32:00+08:00"),
  log("p-st1", "login", "auth", null, {}, "2026-12-03T07:45:00+08:00"),
].sort((a, b) => b.waktu.localeCompare(a.waktu));

export function cariUser(id) {
  return USERS.find((u) => u.id === id) ?? null;
}

export function cariLokasi(id) {
  return LOKASI.find((l) => l.id === id) ?? null;
}

export function labelLokasi(l) {
  if (!l) return "—";
  return [l.lemari, l.rak, l.box].filter(Boolean).join(" · ");
}

/** Kategori utama beserta sub-kategorinya, urut. */
export function pohonKategori() {
  return KATEGORI.filter((k) => k.induk_id === null && k.aktif)
    .sort((a, b) => a.urutan - b.urutan)
    .map((k) => ({
      ...k,
      sub: KATEGORI.filter((s) => s.induk_id === k.id && s.aktif).sort((a, b) => a.urutan - b.urutan),
    }));
}

export function cariKategori(id) {
  return KATEGORI.find((k) => k.id === id) ?? null;
}

/** Kategori utama dari sebuah kategori/sub-kategori. */
export function kategoriUtama(id) {
  const k = cariKategori(id);
  if (!k) return null;
  return k.induk_id ? cariKategori(k.induk_id) : k;
}
