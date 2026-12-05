// =====================================================================
// identitas.js — Nama sekolah & logo dari database (bukan dari kode)
//
// Satu kode dipakai banyak klien. Nama & logo diisi Master Admin di
// Pengaturan -> Profil sekolah (tabel unit, 17-identitas-unit.sql).
// * Nama kosong -> hanya nama aplikasi "Arsip Digital".
// * Belum ada logo -> ikon bawaan aplikasi.
// * Nama selalu dipasang lewat textContent (lewat el()/textContent),
//   tidak pernah sebagai HTML.
// * Logo dari bucket publik 'logo'; hanya path dengan pola yang sah
//   yang dijadikan URL (domain Supabase sudah ada di CSP img-src).
// =====================================================================

import { supabase } from "./supabase.js";

export const NAMA_APLIKASI = "Arsip Digital";
export const IKON_BAWAAN = "assets/img/ikon-aplikasi.svg";

const BUCKET_LOGO = "logo";
const POLA_PATH_LOGO =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

/** Nama sekolah yang sudah dirapikan, atau null bila kosong. */
export function namaSekolah(nama) {
  const n = typeof nama === "string" ? nama.trim() : "";
  return n || null;
}

/** URL publik logo, atau null bila belum ada / path tidak sah. */
export function urlLogo(path) {
  if (typeof path !== "string" || !POLA_PATH_LOGO.test(path)) return null;
  return supabase.storage.from(BUCKET_LOGO).getPublicUrl(path).data.publicUrl;
}

/** "Judul · Arsip Digital · Nama Sekolah" (nama dilewati bila kosong). */
export function judulTab(judul, nama) {
  return [judul, NAMA_APLIKASI, namaSekolah(nama)].filter(Boolean).join(" · ");
}

/** "Arsip Digital · Nama Sekolah" atau "Arsip Digital" saja. */
export function teksKaki(nama) {
  return [NAMA_APLIKASI, namaSekolah(nama)].filter(Boolean).join(" · ");
}

/** Pasang gambar logo; gagal dimuat -> kembali ke ikon bawaan. */
export function pasangGambarLogo(img, url) {
  img.onerror = null;
  if (url) {
    img.onerror = () => {
      img.onerror = null;
      img.src = IKON_BAWAAN;
    };
  }
  img.src = url ?? IKON_BAWAAN;
}

/** Favicon tab: logo sekolah, atau ikon bawaan. */
export function pasangFavicon(url) {
  let link = document.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.append(link);
  }
  if (url) link.removeAttribute("type");
  else link.type = "image/svg+xml";
  link.href = url ?? IKON_BAWAAN;
}

/** Semua footer halaman aplikasi. */
export function pasangKaki(nama) {
  for (const kaki of document.querySelectorAll(".kaki-halaman")) kaki.textContent = teksKaki(nama);
}
