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
