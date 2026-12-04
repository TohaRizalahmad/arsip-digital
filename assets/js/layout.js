// =====================================================================
// layout.js — Sidebar dan topbar
//
// Menu tampil sesuai peran HANYA untuk kenyamanan. Pengaman sebenarnya
// tetap RLS di database.
// =====================================================================

import { el, isi, ikon, inisial, NAMA_PERAN, tampilkanPesanKilat } from "./utils.js";
import { bolehBuka, keluar } from "./auth.js";

const MENU = [
  {
    grup: "Utama",
    item: [
      { id: "dashboard", label: "Dashboard", ikon: "dashboard" },
      { id: "arsip", label: "Data Arsip", ikon: "arsip" },
      { id: "arsip-form", label: "Tambah Arsip", ikon: "tambah" },
    ],
  },
  {
    grup: "Laporan",
    item: [
      { id: "laporan", label: "Laporan", ikon: "laporan" },
      { id: "log", label: "Log Aktivitas", ikon: "log" },
    ],
  },
  {
    grup: "Administrasi",
    item: [
      { id: "users", label: "Kelola User", ikon: "users" },
      { id: "sampah", label: "Tempat Sampah", ikon: "sampah" },
      { id: "pengaturan", label: "Pengaturan", ikon: "pengaturan" },
    ],
  },
];

/**
 * Pasang sidebar & topbar. Halaman cukup punya:
 *   <aside id="sidebar">, <div id="sidebar-overlay">, <header id="topbar">
 * @param {object} sesi  hasil wajibLogin()
 * @param {{halaman: string, judul: string}} opsi
 */
export function pasangLayout(sesi, { halaman, judul }) {
  buatSidebar(sesi, halaman);
  buatTopbar(sesi, judul);
  document.title = `${judul} · Arsip Digital`;
  document.body.classList.add("siap");
  tampilkanPesanKilat();
}

// ---------------------------------------------------------------------
function buatSidebar(sesi, halamanAktif) {
  const sidebar = document.getElementById("sidebar");

  const nav = el("nav", { class: "sidebar-nav", "aria-label": "Menu utama" });
  for (const grup of MENU) {
    const item = grup.item.filter((m) => bolehBuka(m.id, sesi.peran));
    if (item.length === 0) continue;
    nav.append(el("div", { class: "nav-grup", text: grup.grup }));
    for (const m of item) {
      nav.append(
        el(
          "a",
          {
            class: "nav-link",
            href: `${m.id}.html`,
            "aria-current": m.id === halamanAktif ? "page" : null,
          },
          ikon(m.ikon),
          el("span", { text: m.label }),
        ),
      );
    }
  }

  sidebar.replaceChildren(
    el(
      "div",
      { class: "sidebar-brand" },
      el("span", { class: "logo-kotak" }, ikon("arsip", 20)),
      el("div", {}, el("strong", { text: "E-Arsip" }), el("small", { text: sesi.unit_nama ?? "Arsip Digital" })),
    ),
    nav,
    el("div", { class: "sidebar-kaki", text: "Arsip Digital" }),
  );

  // Sidebar HP
  const overlay = document.getElementById("sidebar-overlay");
  overlay?.addEventListener("click", tutupSidebar);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") tutupSidebar();
  });
}

function bukaSidebar() {
  document.body.classList.add("sidebar-terbuka");
  document.querySelector(".tombol-menu")?.setAttribute("aria-expanded", "true");
}

function tutupSidebar() {
  document.body.classList.remove("sidebar-terbuka");
  document.querySelector(".tombol-menu")?.setAttribute("aria-expanded", "false");
}

// ---------------------------------------------------------------------
function buatTopbar(sesi, judul) {
  const topbar = document.getElementById("topbar");

  const tombolMenu = el(
    "button",
    {
      class: "tombol-menu",
      type: "button",
      "aria-label": "Buka menu",
      "aria-controls": "sidebar",
      "aria-expanded": "false",
      on: {
        click: () =>
          document.body.classList.contains("sidebar-terbuka") ? tutupSidebar() : bukaSidebar(),
      },
    },
    ikon("menu"),
  );

  const pengguna = el(
    "div",
    { class: "pengguna" },
    el("span", { class: "avatar", "aria-hidden": "true", text: inisial(sesi.nama_lengkap) }),
    el(
      "div",
      { class: "pengguna-info" },
      el("strong", { text: sesi.nama_lengkap }),
      el("span", { text: NAMA_PERAN[sesi.peran] }),
    ),
    el(
      "button",
      {
        class: "tombol tombol-hantu tombol-ikon",
        type: "button",
        title: "Keluar",
        "aria-label": "Keluar",
        on: { click: () => keluar() },
      },
      ikon("keluar"),
    ),
  );

  isi(
    topbar,
    tombolMenu,
    el("div", { class: "topbar-judul", text: judul }),
    pengguna,
  );
}
