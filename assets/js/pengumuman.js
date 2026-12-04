// =====================================================================
// pengumuman.js — Tampilan pengumuman bersama (login, Dashboard,
// halaman Pengumuman). Semua teks lewat el()/textContent.
// =====================================================================

import { el, ikon } from "./utils.js";

export const TIPE_PENGUMUMAN = {
  info: { label: "Info", ikon: "info", kelas: "pengumuman-info" },
  peringatan: { label: "Peringatan", ikon: "peringatan", kelas: "pengumuman-peringatan" },
  update: { label: "Pembaruan", ikon: "pengumuman", kelas: "pengumuman-update" },
};

function tipe(kode) {
  return Object.hasOwn(TIPE_PENGUMUMAN, kode) ? TIPE_PENGUMUMAN[kode] : TIPE_PENGUMUMAN.info;
}

/** true bila pengumuman aktif dan berada dalam rentang tanggalnya. */
export function sedangBerlaku(p, sekarang = Date.now()) {
  if (!p.aktif) return false;
  if (p.mulai && new Date(p.mulai).getTime() > sekarang) return false;
  if (p.selesai && new Date(p.selesai).getTime() <= sekarang) return false;
  return true;
}

/** Kartu satu pengumuman. */
export function kartuPengumuman(p) {
  const t = tipe(p.tipe);
  return el(
    "article",
    { class: `pengumuman ${t.kelas}` },
    el("span", { class: "pengumuman-ikon" }, ikon(t.ikon, 18)),
    el(
      "div",
      { class: "pengumuman-teks" },
      el("strong", { text: p.judul || t.label }),
      el("p", { text: p.isi }),
    ),
  );
}

/** Daftar pengumuman (null bila kosong, supaya tidak menyisakan ruang). */
export function daftarPengumuman(daftar, label = "Pengumuman") {
  if (!daftar?.length) return null;
  return el("section", { class: "daftar-pengumuman", "aria-label": label }, daftar.map(kartuPengumuman));
}
