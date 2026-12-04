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

/**
 * Pengumuman di atas kartu login.
 * * Layar lebar: semua tampil.
 * * HP (≤ 600px): hanya yang pertama; sisanya di bagian "Lihat N
 *   pengumuman lainnya" yang bisa dibuka. Teks panjang dipotong 3 baris
 *   dengan tombol "Baca selengkapnya".
 * @param {HTMLElement} wadah  elemen #pengumuman-login (hidden bila kosong)
 * @param {Array} daftar       hasil pengumuman_login()
 */
export function pasangPengumumanLogin(wadah, daftar) {
  const data = Array.isArray(daftar) ? daftar.filter((p) => p && typeof p.isi === "string") : [];
  const hp = matchMedia("(max-width: 600px)");

  const gambar = () => {
    if (!data.length) {
      wadah.replaceChildren();
      wadah.hidden = true;
      return;
    }
    const kartu = data.map((p) => kartuPengumuman(p));
    if (hp.matches && kartu.length > 1) {
      const sisa = kartu.slice(1);
      const teksTutup = `Lihat ${sisa.length} pengumuman lainnya`;
      const ringkas = el("summary", { text: teksTutup });
      const lipat = el("details", { class: "pengumuman-lainnya" }, ringkas, el("div", { class: "pengumuman-sisa" }, sisa));
      lipat.addEventListener("toggle", () => (ringkas.textContent = lipat.open ? "Sembunyikan pengumuman lainnya" : teksTutup));
      wadah.replaceChildren(kartu[0], lipat);
    } else {
      wadah.replaceChildren(...kartu);
    }
    wadah.hidden = false;
    if (hp.matches) pasangSelengkapnya(wadah);
  };

  hp.addEventListener?.("change", gambar);
  gambar();
}

/** Tombol "Baca selengkapnya" untuk teks yang terpotong (hanya bila memang terpotong). */
function pasangSelengkapnya(wadah) {
  const cek = () => {
    for (const p of wadah.querySelectorAll(".pengumuman-teks > p")) {
      if (p.nextElementSibling?.classList.contains("tombol-selengkapnya")) continue;
      if (p.scrollHeight <= p.clientHeight + 1) continue;
      const tombol = el("button", {
        type: "button",
        class: "tombol-selengkapnya",
        "aria-expanded": "false",
        text: "Baca selengkapnya",
        on: {
          click: () => {
            const buka = !p.classList.contains("terbuka");
            p.classList.toggle("terbuka", buka);
            tombol.setAttribute("aria-expanded", String(buka));
            tombol.textContent = buka ? "Tutup" : "Baca selengkapnya";
          },
        },
      });
      p.after(tombol);
    }
  };
  // Ukuran baru diketahui setelah tampil (termasuk saat <details> dibuka)
  requestAnimationFrame(cek);
  wadah.querySelector("details")?.addEventListener("toggle", () => requestAnimationFrame(cek));
}

/** Daftar pengumuman (null bila kosong, supaya tidak menyisakan ruang). */
export function daftarPengumuman(daftar, label = "Pengumuman") {
  if (!daftar?.length) return null;
  return el("section", { class: "daftar-pengumuman", "aria-label": label }, daftar.map(kartuPengumuman));
}
