// =====================================================================
// layout.js — Sidebar dan topbar
//
// Menu tampil sesuai peran HANYA untuk kenyamanan. Pengaman sebenarnya
// tetap RLS di database.
// =====================================================================

import { el, isi, ikon, inisial, labelRole, tampilkanPesanKilat, tombolTema, idUnik } from "./utils.js";
import { bolehBuka, keluar } from "./auth.js";
import { BANTUAN_HALAMAN, untukPeran } from "./bantuan-isi.js";
import { NAMA_APLIKASI, judulTab, pasangFavicon, pasangGambarLogo, pasangKaki, urlLogo } from "./identitas.js";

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
      { id: "pengumuman", label: "Pengumuman", ikon: "pengumuman" },
      { id: "pengaturan", label: "Pengaturan", ikon: "pengaturan" },
    ],
  },
  {
    grup: "Lainnya",
    item: [
      { id: "laporan-bug", label: "Laporkan Bug", ikon: "bug" },
      { id: "bantuan", label: "Bantuan", ikon: "bantuan" },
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
  pasangBantuan(halaman, sesi.peran);
  document.title = judulTab(judul, sesi.unit_nama);
  pasangFavicon(urlLogo(sesi.unit_logo));
  pasangKaki(sesi.unit_nama);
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

  // Nama & logo sekolah dari Pengaturan; kosong -> bawaan aplikasi
  const logo = el("img", { class: "logo-gambar", id: "logo-sidebar", alt: "", width: "40", height: "40" });
  pasangGambarLogo(logo, urlLogo(sesi.unit_logo));
  sidebar.replaceChildren(
    el(
      "div",
      { class: "sidebar-brand" },
      logo,
      el(
        "div",
        {},
        el("strong", { text: NAMA_APLIKASI }),
        sesi.unit_nama ? el("small", { id: "nama-sekolah-sidebar", text: sesi.unit_nama }) : null,
      ),
    ),
    nav,
    el("div", { class: "sidebar-kaki", text: NAMA_APLIKASI }),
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
      el("span", { text: labelRole(sesi.peran) }),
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
    tombolTema(),
    pengguna,
  );
}

// ---------------------------------------------------------------------
// Bantuan per halaman: tombol "Bantuan" di kepala halaman membuka panel
// langkah-langkah yang sesuai role. Halaman yang kepalanya dibuat
// belakangan (detail arsip) memanggil pasangBantuan() sendiri.
// ---------------------------------------------------------------------
export function pasangBantuan(halaman, peran) {
  const data = BANTUAN_HALAMAN[halaman];
  const kepala = document.querySelector(".kepala-halaman");
  if (!data || !kepala || kepala.querySelector(".tombol-bantuan")) return;

  const langkah = data.langkah.filter((b) => untukPeran(b, peran));
  const idPanel = idUnik("bantuan");

  const panel = el(
    "section",
    { class: "panel-bantuan", id: idPanel, hidden: true, "aria-label": "Bantuan halaman ini" },
    el("h2", { text: "Cara memakai halaman ini" }),
    el("ol", {}, langkah.map((b) => el("li", { text: b.teks }))),
    halaman === "bantuan"
      ? null
      : el("p", { class: "teks-kecil" }, "Panduan lengkap dan tanya jawab ada di halaman ", el("a", { href: "bantuan.html", text: "Bantuan" }), "."),
  );

  const tombol = el(
    "button",
    {
      type: "button",
      class: "tombol tombol-sekunder tombol-bantuan",
      "aria-expanded": "false",
      "aria-controls": idPanel,
      title: "Tampilkan petunjuk halaman ini",
      on: {
        click: () => {
          const buka = panel.hidden;
          panel.hidden = !buka;
          tombol.setAttribute("aria-expanded", String(buka));
        },
      },
    },
    ikon("bantuan", 18),
    el("span", { text: "Bantuan" }),
  );

  // Taruh di grup tombol kepala halaman (buat bila belum ada)
  let aksi = kepala.querySelector(".aksi-kepala");
  if (!aksi) {
    aksi = el("div", { class: "aksi-kepala" });
    for (const anak of [...kepala.children].slice(1)) aksi.append(anak);
    kepala.append(aksi);
  }
  aksi.prepend(tombol);
  kepala.after(panel);
}
