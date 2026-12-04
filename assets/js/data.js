// =====================================================================
// data.js — Query bersama ke Supabase (kategori, lokasi, pesan galat)
//
// Semua query memakai sesi user, jadi RLS yang menentukan baris mana
// yang terlihat. Kode di sini tidak pernah menyaring "demi keamanan".
// =====================================================================

import { supabase } from "./supabase.js";

export const BUCKET = "arsip";
export const MAKS_BYTE = 5 * 1024 * 1024;

export const NAMA_TIPE = {
  "application/pdf": "PDF",
  "image/jpeg": "Gambar JPG",
  "image/png": "Gambar PNG",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Dokumen Word (DOCX)",
};

// ---------------------------------------------------------------------
// Teks aksi log_aktivitas (dipakai Riwayat di Detail, Log, Dashboard)
//   * aksi "unduh" dibedakan lewat detail.mode ("pratinjau" | "unduh")
//   * baris tabel "profiles" dicatat Edge Function kelola-user, jenis
//     perubahannya ada di detail.aksi_user
// ---------------------------------------------------------------------
const KALIMAT_AKSI = {
  tambah: "menambahkan arsip",
  ubah: "mengubah data arsip",
  hapus: "memindahkan ke Tempat Sampah",
  pulihkan: "memulihkan arsip",
  hapus_permanen: "menghapus arsip secara permanen",
  bersihkan: "membersihkan file sisa upload",
  unduh: "mengunduh file",
  login: "masuk ke aplikasi",
};
const LABEL_AKSI = {
  tambah: "Tambah",
  ubah: "Ubah",
  hapus: "Hapus",
  pulihkan: "Pulihkan",
  hapus_permanen: "Hapus permanen",
  bersihkan: "Bersihkan file",
  unduh: "Unduh",
  login: "Login",
};
const AKSI_USER = {
  buat: { kalimat: "menambahkan user", label: "Tambah user" },
  ubah: { kalimat: "mengubah data user", label: "Ubah user" },
  nonaktifkan: { kalimat: "menonaktifkan user", label: "Nonaktifkan" },
  aktifkan: { kalimat: "mengaktifkan kembali user", label: "Aktifkan" },
  "reset-password": { kalimat: "mereset password user", label: "Reset password" },
};

/** Label perangkat dari catatan login (nilai tetap dari fungsi catat_login). */
export const NAMA_PERANGKAT = { mobile: "HP", tablet: "Tablet", desktop: "Komputer" };
export function labelPerangkat(kode) {
  return Object.hasOwn(NAMA_PERANGKAT, kode) ? NAMA_PERANGKAT[kode] : null;
}

/** Pilihan filter aksi di halaman Log: nilai → label. "pratinjau" bukan aksi database. */
export const PILIHAN_AKSI = {
  tambah: "Tambah",
  ubah: "Ubah",
  hapus: "Hapus",
  pulihkan: "Pulihkan",
  hapus_permanen: "Hapus permanen",
  bersihkan: "Bersihkan file",
  pratinjau: "Pratinjau",
  unduh: "Unduh",
  login: "Login",
};

/** true bila baris log "unduh" sebenarnya pratinjau (detail.mode dari Edge Function `unduh`). */
function adalahPratinjau(log) {
  return log?.aksi === "unduh" && log?.detail?.mode === "pratinjau";
}

function aksiUser(log) {
  if (log?.tabel !== "profiles") return null;
  const k = log?.detail?.aksi_user;
  return typeof k === "string" && Object.hasOwn(AKSI_USER, k) ? AKSI_USER[k] : null;
}

/** Kalimat untuk linimasa, mis. "melihat pratinjau file". Butuh kolom `aksi`, `tabel` & `detail`. */
export function kalimatAksi(log) {
  if (adalahPratinjau(log)) return "melihat pratinjau file";
  const u = aksiUser(log);
  if (u) return u.kalimat;
  if (log?.tabel === "profiles") return log.aksi === "tambah" ? "menambahkan user" : "mengubah data user";
  if (log?.tabel === "pengumuman") return { tambah: "membuat pengumuman", ubah: "mengubah pengumuman", hapus: "menghapus pengumuman" }[log.aksi] ?? "mengubah pengumuman";
  if (log?.tabel === "laporan_bug") return { tambah: "mengirim laporan bug", ubah: "mengubah status laporan bug", hapus: "menghapus laporan bug" }[log.aksi] ?? "mengubah laporan bug";
  return Object.hasOwn(KALIMAT_AKSI, log?.aksi) ? KALIMAT_AKSI[log.aksi] : String(log?.aksi ?? "");
}

/** Label pendek untuk tabel/lencana, mis. "Pratinjau" atau "Unduh". */
export function labelAksi(log) {
  if (adalahPratinjau(log)) return "Pratinjau";
  const u = aksiUser(log);
  if (u) return u.label;
  return Object.hasOwn(LABEL_AKSI, log?.aksi) ? LABEL_AKSI[log.aksi] : String(log?.aksi ?? "");
}

// ---------------------------------------------------------------------
// Kategori & lokasi
// ---------------------------------------------------------------------

/** Semua kategori unit (termasuk nonaktif, karena arsip lama bisa memakainya). */
export async function ambilKategori() {
  const { data, error } = await supabase
    .from("kategori")
    .select("id, nama, induk_id, aktif, urutan")
    .order("urutan")
    .order("nama");
  if (error) throw error;
  return data ?? [];
}

/**
 * Pohon dua tingkat untuk <select>. Default hanya kategori aktif;
 * `pertahankan` = id kategori yang tetap ditampilkan walau nonaktif
 * (kategori lama milik arsip yang sedang diedit).
 */
export function pohonKategori(daftar, { pertahankan = null } = {}) {
  const tampil = (k) => k.aktif || k.id === pertahankan;
  return daftar
    .filter((k) => k.induk_id === null && (tampil(k) || daftar.some((s) => s.induk_id === k.id && s.id === pertahankan)))
    .map((k) => ({ ...k, sub: daftar.filter((s) => s.induk_id === k.id && tampil(s)) }));
}

export function petaKategori(daftar) {
  const peta = new Map(daftar.map((k) => [k.id, k]));
  return {
    cari: (id) => peta.get(id) ?? null,
    utama: (id) => {
      const k = peta.get(id);
      if (!k) return null;
      return k.induk_id ? (peta.get(k.induk_id) ?? null) : k;
    },
    /** id kategori + semua sub-kategorinya (untuk filter). */
    denganSub: (id) => [id, ...daftar.filter((s) => s.induk_id === id).map((s) => s.id)],
  };
}

export async function ambilLokasi() {
  const { data, error } = await supabase
    .from("lokasi_fisik")
    .select("id, lemari, rak, box, keterangan")
    .order("lemari")
    .order("rak")
    .order("box");
  if (error) throw error;
  return data ?? [];
}

export function labelLokasi(l) {
  if (!l) return "—";
  return [l.lemari, l.rak, l.box].filter(Boolean).join(" · ");
}

/** Profil rekan satu unit (RLS profiles_select), untuk nama pelaku di Log/Dashboard. */
export async function ambilProfilUnit() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nama_lengkap, peran, aktif")
    .order("nama_lengkap");
  if (error) throw error;
  return data ?? [];
}

// ---------------------------------------------------------------------
// Ambil banyak baris & ringkasan penyimpanan
// ---------------------------------------------------------------------
const PER_AMBIL = 1000; // batas baris per permintaan PostgREST

/**
 * Ambil semua baris sebuah query, bertahap per 1000.
 * `buatQuery()` harus membuat query BARU tiap kali dan sudah berurutan
 * stabil (mis. .order("id")), supaya tidak ada baris dobel/terlewat.
 */
export async function ambilSemua(buatQuery) {
  const hasil = [];
  for (let awal = 0; ; awal += PER_AMBIL) {
    const { data, error } = await buatQuery().range(awal, awal + PER_AMBIL - 1);
    if (error) throw error;
    hasil.push(...data);
    if (data.length < PER_AMBIL) return hasil;
  }
}

// Kuota Storage paket Free Supabase (satu proyek). Ubah bila paket naik.
export const KUOTA_STORAGE = 1024 * 1024 * 1024;

/**
 * Total file & byte arsip unit sendiri dari fungsi database
 * ringkasan_penyimpanan() (08-dashboard.sql). Hanya angka total, aman
 * untuk semua peran. Melempar error bila fungsi belum dibuat.
 */
export async function ambilRingkasanPenyimpanan() {
  const { data, error } = await supabase.rpc("ringkasan_penyimpanan");
  if (error) throw error;
  const baris = Array.isArray(data) ? data[0] : data;
  return {
    jumlahFile: Number(baris?.jumlah_file ?? 0),
    totalByte: Number(baris?.total_byte ?? 0),
  };
}

// ---------------------------------------------------------------------
// Pesan galat yang aman ditampilkan (detail teknis hanya ke console)
// ---------------------------------------------------------------------
export function pesanGalat(error, cadangan = "Terjadi kesalahan. Coba lagi.") {
  console.error(error);
  const kode = String(error?.code ?? "");
  const status = Number(error?.statusCode ?? error?.status ?? 0);
  const pesan = String(error?.message ?? "");

  if (error?.name === "TypeError" || /fetch|network/i.test(pesan)) {
    return "Tidak bisa terhubung ke server. Periksa koneksi internet.";
  }
  if (kode === "42501" || status === 403) return "Anda tidak punya hak untuk melakukan ini.";
  if (kode === "23503") return "Kategori atau lokasi tidak valid, atau data masih dipakai.";
  if (kode === "23505" || status === 409) return "Data yang sama sudah ada.";
  if (kode === "23514" || kode === "22001") return "Ada isian yang tidak sesuai aturan (panjang atau formatnya).";
  if (status === 413 || /exceeded the maximum allowed size/i.test(pesan)) return "Ukuran file melebihi batas 5 MB.";
  if (status === 415 || /mime type/i.test(pesan)) return "Tipe file tidak diizinkan. Gunakan PDF, JPG, PNG, atau DOCX.";
  if (kode === "PGRST301" || status === 401) return "Sesi Anda berakhir. Silakan masuk lagi.";
  return cadangan;
}

/** Bersihkan kata kunci pencarian: hanya huruf, angka, spasi, - / . (aman untuk filter PostgREST). */
export function bersihkanCari(teks) {
  return String(teks ?? "")
    .replace(/[^\p{L}\p{N}\s\-/.]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

// ---------------------------------------------------------------------
// Aksi arsip bersama
// ---------------------------------------------------------------------

/**
 * Soft delete (khusus Operator; dijaga RLS + trigger jaga_kolom_arsip,
 * waktu & pelaku diisi database). Mengembalikan pesan galat atau null.
 */
export async function pindahkanKeSampah(id) {
  const { data, error } = await supabase
    .from("arsip")
    .update({ dihapus_pada: new Date().toISOString() })
    .eq("id", id)
    .is("dihapus_pada", null)
    .select("id");
  if (error) return pesanGalat(error, "Gagal menghapus arsip.");
  if (!data?.length) return "Arsip tidak ditemukan atau Anda tidak punya hak menghapusnya.";
  return null;
}
