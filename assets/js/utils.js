// =====================================================================
// utils.js — Helper bersama
//
// ATURAN KEAMANAN: data dari database/user SELALU ditampilkan lewat
// el() / textContent. JANGAN memakai innerHTML untuk data (cegah XSS).
// =====================================================================

const POLA_URL_BERBAHAYA = /^\s*(javascript|data|vbscript):/i;

/**
 * Membuat elemen DOM dengan aman.
 *   el('a', { class: 'x', href: 'arsip.html', text: judul })
 *   el('button', { on: { click: fn } }, ikon('tambah'), 'Tambah')
 * Anak berupa string selalu jadi teks biasa (bukan HTML).
 */
export function el(tag, props = {}, ...anak) {
  const node = document.createElement(tag);

  for (const [kunci, nilai] of Object.entries(props)) {
    if (nilai === null || nilai === undefined || nilai === false) continue;

    if (kunci === "class") {
      node.className = nilai;
    } else if (kunci === "text") {
      node.textContent = String(nilai);
    } else if (kunci === "on") {
      for (const [ev, fn] of Object.entries(nilai)) node.addEventListener(ev, fn);
    } else if (kunci === "dataset") {
      Object.assign(node.dataset, nilai);
    } else if (/^on/i.test(kunci)) {
      throw new Error("Pakai props.on untuk event, bukan atribut on*");
    } else if ((kunci === "href" || kunci === "src") && POLA_URL_BERBAHAYA.test(String(nilai))) {
      throw new Error("URL tidak diizinkan");
    } else {
      node.setAttribute(kunci, nilai === true ? "" : String(nilai));
    }
  }

  for (const a of anak.flat(Infinity)) {
    if (a === null || a === undefined || a === false) continue;
    node.append(a instanceof Node ? a : String(a));
  }
  return node;
}

/** Hapus semua isi node. */
export function kosongkan(node) {
  node.replaceChildren();
  return node;
}

/**
 * Ganti isi node. Seperti replaceChildren, tetapi array diratakan dan
 * null/false dilewati (replaceChildren bawaan mengubahnya jadi teks).
 */
export function isi(node, ...anak) {
  node.replaceChildren(...anak.flat(Infinity).filter((a) => a !== null && a !== undefined && a !== false));
  return node;
}

// ---------------------------------------------------------------------
// Ikon SVG (garis, 24x24). Data path statis buatan sendiri.
// ---------------------------------------------------------------------
const IKON = {
  dashboard: ["M3 3h7v9H3z", "M14 3h7v5h-7z", "M14 12h7v9h-7z", "M3 16h7v5H3z"],
  arsip: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
  tambah: ["M12 5v14", "M5 12h14"],
  laporan: ["M4 20V11", "M10 20V5", "M16 20v-6", "M21 20H3"],
  log: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z", "M12 7v5l3 2"],
  users: [
    "M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1",
    "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
    "M22 20v-1a4 4 0 0 0-3-3.87",
    "M16 3.13a4 4 0 0 1 0 7.75",
  ],
  sampah: ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6", "M10 11v6", "M14 11v6"],
  pengaturan: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M1 14h6", "M9 8h6", "M17 16h6"],
  keluar: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5", "M21 12H9"],
  menu: ["M3 6h18", "M3 12h18", "M3 18h18"],
  tutup: ["M18 6 6 18", "M6 6l12 12"],
  kunci: ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
  file: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z", "M14 3v6h6"],
  rahasia: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  mata: ["M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z", "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"],
  "mata-tutup": [
    "M17.94 17.94A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5.06-5.94",
    "M9.9 4.24A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.16 3.19",
    "M14.12 14.12a3 3 0 1 1-4.24-4.24",
    "M1 1l22 22",
  ],
  kuota: [
    "M21 5c0 1.66-4 3-9 3S3 6.66 3 5s4-3 9-3 9 1.34 9 3z",
    "M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5",
    "M3 12c0 1.66 4 3 9 3s9-1.34 9-3",
  ],
  kalender: ["M3 5h18v16H3z", "M16 3v4", "M8 3v4", "M3 10h18"],
  kategori: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
  info: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z", "M12 16v-4", "M12 8h.01"],
  peringatan: ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z", "M12 9v4", "M12 17h.01"],
  cari: ["M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z", "M21 21l-4.35-4.35"],
  unduh: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M7 10l5 5 5-5", "M12 15V3"],
  unggah: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M17 8l-5-5-5 5", "M12 3v12"],
  edit: ["M12 20h9", "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"],
  kembali: ["M19 12H5", "M11 18l-6-6 6-6"],
  "tab-baru": ["M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6", "M15 3h6v6", "M10 14 21 3"],
  reset: ["M3 12a9 9 0 1 0 3-6.7", "M3 4v5h5"],
  matahari: [
    "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
    "M12 2v2", "M12 20v2", "M4.93 4.93l1.41 1.41", "M17.66 17.66l1.41 1.41",
    "M2 12h2", "M20 12h2", "M6.34 17.66l-1.41 1.41", "M19.07 4.93l-1.41 1.41",
  ],
  bulan: ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"],
  bantuan: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z", "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3", "M12 17h.01"],
  panah: ["M9 18l6-6-6-6"],
  pengumuman: ["M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z", "M15.5 8.5a5 5 0 0 1 0 7", "M18.5 5.5a9 9 0 0 1 0 13"],
  bug: [
    "M8 6V5a4 4 0 0 1 8 0v1", "M6 10a6 6 0 0 1 12 0v4a6 6 0 0 1-12 0z", "M12 10v10",
    "M2 13h4", "M18 13h4", "M4 7l2.5 2", "M20 7l-2.5 2", "M4 20l2.5-2.5", "M20 20l-2.5-2.5",
  ],
  centang: ["M5 12l5 5L20 7"],
};

/** Ikon SVG sebagai elemen DOM. */
export function ikon(nama, ukuran = 20) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", ukuran);
  svg.setAttribute("height", ukuran);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of IKON[nama] ?? IKON.info) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

// ---------------------------------------------------------------------
// Format
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// Label tampilan. Kode di database TETAP (operator/kepsek/staf, kolom
// rahasia); yang berubah hanya teks di layar. Pakai fungsi di bawah,
// jangan menulis label langsung di halaman.
// ---------------------------------------------------------------------
export const NAMA_PERAN = {
  operator: "Master Admin",
  kepsek: "Admin",
  staf: "User",
};

/** Label role untuk kode peran database; kode tak dikenal tampil apa adanya. */
export function labelRole(kode) {
  return Object.hasOwn(NAMA_PERAN, kode) ? NAMA_PERAN[kode] : String(kode ?? "");
}

/** Label sifat arsip dari kolom `rahasia` (boolean). */
export const LABEL_SIFAT = { umum: "Umum", privat: "Privat" };
export function labelSifat(rahasia) {
  return rahasia ? LABEL_SIFAT.privat : LABEL_SIFAT.umum;
}

/** Lencana sifat arsip: Privat (merah + kunci) atau Umum (abu). */
export function lencanaSifat(rahasia) {
  return rahasia
    ? el("span", { class: "lencana lencana-rahasia", title: "Hanya Master Admin dan Admin yang bisa membuka" }, ikon("kunci", 12), LABEL_SIFAT.privat)
    : el("span", { class: "lencana lencana-abu", text: LABEL_SIFAT.umum });
}

const fmtTanggal = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const fmtTanggalPanjang = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const fmtAngka = new Intl.NumberFormat("id-ID");

export function formatTanggal(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : fmtTanggal.format(d);
}

const fmtWaktu = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Tanggal + jam, mis. "13 Nov 2026, 10.05" */
export function formatWaktu(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : fmtWaktu.format(d);
}

export function formatTanggalPanjang(d = new Date()) {
  return fmtTanggalPanjang.format(d);
}

export function formatAngka(n) {
  return fmtAngka.format(n);
}

export function formatUkuran(byte) {
  if (!Number.isFinite(byte) || byte <= 0) return "0 B";
  const satuan = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = byte;
  while (n >= 1024 && i < satuan.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString("id-ID", { maximumFractionDigits: i === 0 ? 0 : 1 })} ${satuan[i]}`;
}

export function inisial(nama) {
  return (
    String(nama ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((k) => k[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

export const NAMA_BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const NAMA_BULAN_PANJANG = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

// ---------------------------------------------------------------------
// Komponen kecil bersama
// ---------------------------------------------------------------------

/**
 * Tombol paginasi: ‹ 1 … 4 5 6 … 10 ›
 * @param {HTMLElement} nav
 * @param {number} halaman  halaman aktif (mulai 1)
 * @param {number} jumlah   jumlah halaman
 * @param {(ke: number) => void} keHalaman
 */
export function paginasi(nav, halaman, jumlah, keHalaman) {
  const tombol = (label, ke, opsi = {}) =>
    el("button", {
      type: "button",
      text: label,
      disabled: opsi.disabled,
      "aria-current": opsi.aktif ? "page" : null,
      "aria-label": opsi.aria ?? `Halaman ${label}`,
      on: { click: () => keHalaman(ke) },
    });

  const nomor = [];
  for (let i = 1; i <= jumlah; i++) {
    if (i === 1 || i === jumlah || Math.abs(i - halaman) <= 1) nomor.push(i);
    else if (nomor.at(-1) !== "…") nomor.push("…");
  }

  isi(
    nav,
    tombol("‹", halaman - 1, { disabled: halaman <= 1, aria: "Halaman sebelumnya" }),
    nomor.map((n) =>
      n === "…"
        ? el("button", { type: "button", disabled: true, text: "…", "aria-hidden": "true" })
        : tombol(String(n), n, { aktif: n === halaman }),
    ),
    tombol("›", halaman + 1, { disabled: halaman >= jumlah, aria: "Halaman berikutnya" }),
  );
}

/** Kartu angka ringkasan (Dashboard, Laporan). */
export function kartuStatistik({ ikon: namaIkon, warna = "", label, angka, ket = "" }) {
  return el(
    "div",
    { class: "kartu statistik" },
    el("span", { class: `statistik-ikon ${warna}` }, ikon(namaIkon, 22)),
    el(
      "div",
      { class: "statistik-isi" },
      el("div", { class: "statistik-label", text: label }),
      el("div", { class: "statistik-angka", text: angka }),
      ket ? el("div", { class: "statistik-ket", text: ket }) : null,
    ),
  );
}

// ---------------------------------------------------------------------
// Notifikasi singkat
// ---------------------------------------------------------------------
export function toast(pesan, jenis = "") {
  let wadah = document.querySelector(".toast-wadah");
  if (!wadah) {
    wadah = el("div", { class: "toast-wadah", role: "status", "aria-live": "polite" });
    document.body.append(wadah);
  }
  const t = el("div", { class: `toast ${jenis}`, text: pesan });
  wadah.append(t);
  setTimeout(() => t.remove(), 3500);
}

// Pesan yang ditampilkan di halaman berikutnya (setelah pindah halaman)
const KUNCI_KILAT = "arsip-pesan-kilat";

export function simpanPesanKilat(pesan, jenis = "sukses") {
  sessionStorage.setItem(KUNCI_KILAT, JSON.stringify({ pesan: String(pesan), jenis }));
}

export function tampilkanPesanKilat() {
  const mentah = sessionStorage.getItem(KUNCI_KILAT);
  if (!mentah) return;
  sessionStorage.removeItem(KUNCI_KILAT);
  try {
    const { pesan, jenis } = JSON.parse(mentah);
    if (typeof pesan === "string") toast(pesan, ["sukses", "bahaya"].includes(jenis) ? jenis : "");
  } catch {
    /* abaikan */
  }
}

// ---------------------------------------------------------------------
// Dialog konfirmasi (pengganti confirm() bawaan)
// ---------------------------------------------------------------------
/**
 * @param {{judul: string, pesan: string|Node, tombol?: string, bahaya?: boolean}} opsi
 * @returns {Promise<boolean>}
 */
export function konfirmasi({ judul, pesan, tombol = "Ya, lanjutkan", bahaya = false, ketik = null }) {
  return new Promise((selesai) => {
    const idJudul = idUnik("dialog-judul");
    const tombolYa = el("button", {
      class: `tombol ${bahaya ? "tombol-bahaya" : "tombol-primer"}`,
      value: "ya",
      text: tombol,
      disabled: !!ketik,
    });

    // Konfirmasi tegas: tombol baru aktif setelah kata tertentu diketik
    let bidangKetik = null;
    if (ketik) {
      const input = el("input", {
        type: "text",
        autocomplete: "off",
        spellcheck: "false",
        "aria-describedby": `${idJudul}-ketik`,
      });
      input.addEventListener("input", () => {
        tombolYa.disabled = input.value.trim() !== ketik;
      });
      bidangKetik = el(
        "label",
        { class: "bidang bidang-ketik" },
        el("span", { id: `${idJudul}-ketik` }, "Ketik ", el("code", { text: ketik }), " untuk melanjutkan"),
        input,
      );
    }

    const dialog = el(
      "dialog",
      { class: "dialog", "aria-labelledby": idJudul },
      el(
        "form",
        { method: "dialog" },
        el("h2", { id: idJudul, text: judul }),
        el("div", { class: "dialog-isi" }, pesan),
        bidangKetik,
        el(
          "div",
          { class: "dialog-aksi" },
          el("button", { class: "tombol tombol-sekunder", value: "batal", text: "Batal" }),
          tombolYa,
        ),
      ),
    );
    dialog.addEventListener("close", () => {
      selesai(dialog.returnValue === "ya");
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
    (bidangKetik?.querySelector("input") ?? dialog.querySelector('button[value="batal"]')).focus();
  });
}

let nomorId = 0;
export function idUnik(awalan = "id") {
  return `${awalan}-${++nomorId}`;
}

/**
 * Dialog berisi form. `saatKirim(form)` mengembalikan pesan salah (string)
 * untuk tetap membuka dialog, atau null bila berhasil.
 * @returns {Promise<boolean>} true bila form berhasil dikirim
 */
export function dialogForm({ judul, isi: isiForm, tombol = "Simpan", saatKirim }) {
  return new Promise((selesai) => {
    const idJudul = idUnik("dialog-judul");
    const pesan = el("div", { class: "peringatan peringatan-bahaya", role: "alert", hidden: true });
    const tombolKirim = el("button", { class: "tombol tombol-primer", type: "submit", text: tombol });
    const form = el(
      "form",
      { novalidate: true },
      el("h2", { id: idJudul, text: judul }),
      pesan,
      el("div", { class: "dialog-bidang" }, isiForm),
      el(
        "div",
        { class: "dialog-aksi" },
        el("button", { class: "tombol tombol-sekunder", type: "button", text: "Batal", on: { click: () => tutup(false) } }),
        tombolKirim,
      ),
    );
    const dialog = el("dialog", { class: "dialog dialog-lebar", "aria-labelledby": idJudul }, form);
    let berhasil = false;
    const tutup = (hasil) => {
      berhasil = hasil;
      dialog.close();
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      pesan.hidden = true;
      tombolKirim.disabled = true;
      try {
        const salah = await saatKirim(form);
        if (salah) {
          isi(pesan, ikon("peringatan", 18), el("span", { text: salah }));
          pesan.hidden = false;
          return;
        }
        tutup(true);
      } finally {
        tombolKirim.disabled = false;
      }
    });
    dialog.addEventListener("close", () => {
      selesai(berhasil);
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
    form.querySelector("input:not([type=hidden]):not([disabled]), select, textarea")?.focus();
  });
}

/**
 * Tombol tampilkan/sembunyikan password (ikon mata) untuk satu input.
 *
 * * Default tersembunyi. Tombol type="button" (tidak mengirim form),
 *   aria-label & aria-pressed mengikuti keadaan.
 * * Kembali tersembunyi saat form dikirim/di-reset (listener capture di
 *   document, jadi jalan SEBELUM handler submit halaman) dan saat halaman
 *   ditinggalkan / dipulihkan dari back-forward cache.
 * * Atribut autocomplete input (current-password / new-password) tidak
 *   disentuh, jadi pengelola password browser tetap mengenalinya.
 *
 * Input dibungkus .input-dengan-tombol (dipakai ulang bila sudah ada).
 * @param {HTMLInputElement} input
 * @returns {HTMLElement} pembungkus input + tombol
 */
export function pasangLihatPassword(input) {
  let wadah = input.parentElement;
  if (!wadah?.classList.contains("input-dengan-tombol")) {
    wadah = el("div", { class: "input-dengan-tombol" });
    input.replaceWith(wadah); // tidak berbuat apa-apa bila input belum di DOM
    wadah.append(input);
  }

  const tombol = el("button", { type: "button", class: "lihat-password" });
  if (input.id) tombol.setAttribute("aria-controls", input.id);
  wadah.append(tombol);

  const atur = (tampil) => {
    input.type = tampil ? "text" : "password";
    tombol.setAttribute("aria-pressed", String(tampil));
    tombol.setAttribute("aria-label", tampil ? "Sembunyikan password" : "Tampilkan password");
    tombol.title = tampil ? "Sembunyikan password" : "Tampilkan password";
    isi(tombol, ikon(tampil ? "mata-tutup" : "mata", 18));
  };
  atur(false);

  tombol.addEventListener("click", () => atur(input.type === "password"));

  const sembunyikan = (e) => {
    if (!e?.target || e.target === window || e.target === document || e.target.contains?.(input)) atur(false);
  };
  document.addEventListener("submit", sembunyikan, true);
  document.addEventListener("reset", sembunyikan, true);
  addEventListener("pagehide", () => atur(false));
  addEventListener("pageshow", () => atur(false));

  return wadah;
}

/** Salin teks ke clipboard. */
export async function salinTeks(teks) {
  try {
    await navigator.clipboard.writeText(teks);
    return true;
  } catch {
    return false;
  }
}

/**
 * Isi <select> kategori: kategori utama sebagai <optgroup>, bisa dipilih
 * sebagai "(semua …)" atau sub-kategorinya.
 */
export function isiPilihanKategori(select, pohon, { teksKosong = null, nilai = "" } = {}) {
  isi(
    select,
    teksKosong !== null ? el("option", { value: "", text: teksKosong }) : null,
    pohon.map((k) =>
      el(
        "optgroup",
        { label: k.nama },
        el("option", { value: k.id, text: `${k.nama} (kategori utama)` }),
        k.sub.map((s) => el("option", { value: s.id, text: s.nama })),
      ),
    ),
  );
  select.value = nilai;
}

/** Validasi password baru — sama dengan aturan di Edge Function kelola-user. */
export function cekPassword(pw) {
  return {
    panjang: pw.length >= 10 && new TextEncoder().encode(pw).length <= 72,
    huruf: /[A-Za-z]/.test(pw),
    angka: /[0-9]/.test(pw),
  };
}

// ---------------------------------------------------------------------
// Tema terang / gelap
//   * Pilihan disimpan di localStorage "arsip-tema" ("terang" | "gelap").
//   * Dipasang sebelum halaman tampil oleh assets/js/tema.js (script
//     biasa di <head>, bukan inline, jadi CSP tetap 'self').
//   * Tanpa pilihan: terang (bawaan), apa pun pengaturan perangkat.
// ---------------------------------------------------------------------
const KUNCI_TEMA = "arsip-tema";

/** Tema yang sedang tampil: "gelap" atau "terang". */
export function temaAktif() {
  const pilih = document.documentElement.getAttribute("data-tema");
  return pilih === "gelap" ? "gelap" : "terang";
}

function setTema(tema) {
  document.documentElement.setAttribute("data-tema", tema);
  try {
    localStorage.setItem(KUNCI_TEMA, tema);
  } catch {
    /* penyimpanan diblokir: tema tetap berlaku sampai halaman ditutup */
  }
}

/** Tombol pengalih tema (ikon bulan/matahari) dengan label yang jelas. */
export function tombolTema(kelas = "tombol tombol-hantu tombol-ikon") {
  const tombol = el("button", { type: "button", class: `${kelas} tombol-tema` });
  const atur = () => {
    const gelap = temaAktif() === "gelap";
    const label = gelap ? "Ganti ke tampilan terang" : "Ganti ke tampilan gelap";
    tombol.setAttribute("aria-label", label);
    tombol.title = label;
    isi(tombol, ikon(gelap ? "matahari" : "bulan", 20));
  };
  tombol.addEventListener("click", () => {
    setTema(temaAktif() === "gelap" ? "terang" : "gelap");
    atur();
  });
  atur();
  return tombol;
}

/** Tampilan kosong yang menjelaskan langkah berikutnya. */
export function tampilanKosong({ ikon: namaIkon = "arsip", judul, pesan, aksi = null }) {
  return el(
    "div",
    { class: "kosong-besar" },
    el("span", { class: "ikon-besar" }, ikon(namaIkon, 28)),
    el("h2", { text: judul }),
    pesan ? el("p", { text: pesan }) : null,
    aksi,
  );
}
