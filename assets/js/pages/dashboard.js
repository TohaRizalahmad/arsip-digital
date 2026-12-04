// =====================================================================
// Halaman Dashboard
// TAHAP 6: angka dihitung dari data contoh. TAHAP 7: dari Supabase
// (jumlah arsip lewat query ber-RLS, kuota lewat fungsi/view khusus).
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, ikon, formatAngka, formatTanggal, formatTanggalPanjang, formatUkuran } from "../utils.js";
import { ARSIP, KATEGORI, KUOTA_STORAGE, arsipTerlihat, cariKategori, kategoriUtama } from "../data-contoh.js";

const sesi = wajibLogin("dashboard");

if (sesi) {
  pasangLayout(sesi, { halaman: "dashboard", judul: "Dashboard" });
  tampilkan(sesi);
}

function tampilkan(sesi) {
  const namaDepan = sesi.nama_lengkap.split(" ")[0];
  document.getElementById("sapaan").textContent = `Selamat datang, ${namaDepan}`;
  document.getElementById("tanggal-hari-ini").textContent = formatTanggalPanjang();
  document.getElementById("tombol-tambah").prepend(ikon("tambah", 18));

  if (new URLSearchParams(location.search).has("ditolak")) {
    document.getElementById("pesan-ditolak").hidden = false;
    history.replaceState(null, "", "dashboard.html");
  }

  // Hanya arsip yang boleh dilihat peran ini, dan bukan di Tempat Sampah
  const arsip = arsipTerlihat(sesi.peran).filter((a) => a.dihapus_pada === null);
  const tahunIni = new Date().getFullYear();

  // --- Kartu statistik ---
  const kartu = [
    { ikon: "arsip", warna: "biru", label: "Total arsip", angka: formatAngka(arsip.length), ket: "Arsip yang bisa Anda akses" },
    {
      ikon: "kalender",
      warna: "ungu",
      label: `Arsip tahun ${tahunIni}`,
      angka: formatAngka(arsip.filter((a) => a.tahun === tahunIni).length),
      ket: "Berdasarkan tahun dokumen",
    },
    sesi.peran === "staf"
      ? {
          ikon: "kategori",
          warna: "hijau",
          label: "Kategori aktif",
          angka: formatAngka(KATEGORI.filter((k) => k.induk_id === null && k.aktif).length),
          ket: "Kategori utama",
        }
      : {
          ikon: "rahasia",
          warna: "merah",
          label: "Arsip rahasia",
          angka: formatAngka(arsip.filter((a) => a.rahasia).length),
          ket: "Tidak terlihat oleh Staf",
        },
  ];

  const statistik = document.getElementById("statistik");
  statistik.replaceChildren(...kartu.map(kartuStatistik), kartuKuota());

  // --- Per kategori utama ---
  const hitung = new Map();
  for (const a of arsip) {
    const k = kategoriUtama(a.kategori_id);
    if (k) hitung.set(k.id, (hitung.get(k.id) ?? 0) + 1);
  }
  const urut = KATEGORI.filter((k) => k.induk_id === null)
    .map((k) => ({ nama: k.nama, jumlah: hitung.get(k.id) ?? 0 }))
    .sort((a, b) => b.jumlah - a.jumlah);
  const maks = Math.max(1, ...urut.map((k) => k.jumlah));

  document.getElementById("daftar-kategori").replaceChildren(
    ...urut.map((k) => {
      const isi = el("div", { class: "batang-isi" });
      isi.style.width = `${(k.jumlah / maks) * 100}%`;
      return el(
        "li",
        {},
        el("div", { class: "baris-label" }, el("span", { text: k.nama }), el("span", { text: formatAngka(k.jumlah) })),
        el("div", { class: "batang", role: "presentation" }, isi),
      );
    }),
  );

  // --- Arsip terbaru ---
  const terbaru = [...arsip].sort((a, b) => b.dibuat_pada.localeCompare(a.dibuat_pada)).slice(0, 6);
  const tbody = document.getElementById("tabel-terbaru");
  if (terbaru.length === 0) {
    tbody.replaceChildren(el("tr", {}, el("td", { colspan: 4, class: "kosong", text: "Belum ada arsip." })));
  } else {
    tbody.replaceChildren(...terbaru.map(barisArsip));
  }
}

function kartuStatistik({ ikon: namaIkon, warna, label, angka, ket }) {
  return el(
    "div",
    { class: "kartu statistik" },
    el("span", { class: `statistik-ikon ${warna}` }, ikon(namaIkon, 22)),
    el(
      "div",
      { class: "statistik-isi" },
      el("div", { class: "statistik-label", text: label }),
      el("div", { class: "statistik-angka", text: angka }),
      el("div", { class: "statistik-ket", text: ket }),
    ),
  );
}

function kartuKuota() {
  // Kuota dihitung dari SEMUA file unit (termasuk Rahasia & Tempat Sampah),
  // karena semuanya memakai ruang Storage.
  const terpakai = ARSIP.reduce((n, a) => n + (a.file_ukuran ?? 0), 0);
  const persen = Math.min(100, (terpakai / KUOTA_STORAGE) * 100);

  const isi = el("div", { class: `batang-isi${persen >= 80 ? " waspada" : ""}` });
  isi.style.width = `${Math.max(persen, 1)}%`;

  return el(
    "div",
    { class: "kartu statistik" },
    el("span", { class: "statistik-ikon hijau" }, ikon("kuota", 22)),
    el(
      "div",
      { class: "statistik-isi" },
      el("div", { class: "statistik-label", text: "Kuota penyimpanan" }),
      el("div", { class: "statistik-angka", text: `${persen.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%` }),
      el(
        "div",
        {
          class: "batang",
          role: "progressbar",
          "aria-label": "Kuota penyimpanan terpakai",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": Math.round(persen),
        },
        isi,
      ),
      el("div", {
        class: "statistik-ket",
        text: `${formatUkuran(terpakai)} dari ${formatUkuran(KUOTA_STORAGE)} · sisa ${formatUkuran(KUOTA_STORAGE - terpakai)}`,
      }),
    ),
  );
}

function barisArsip(a) {
  const kategori = cariKategori(a.kategori_id);
  const utama = kategoriUtama(a.kategori_id);
  return el(
    "tr",
    {},
    el(
      "td",
      { class: "sel-utama", "data-label": "Judul" },
      el("a", { class: "sel-judul", href: `arsip-detail.html?id=${encodeURIComponent(a.id)}`, text: a.judul }),
      el("span", { class: "sel-sub", text: a.nomor_arsip ?? "Tanpa nomor" }),
    ),
    el(
      "td",
      { "data-label": "Kategori" },
      el("span", { text: utama?.nama ?? "—" }),
      kategori && kategori.induk_id ? el("span", { class: "sel-sub", text: kategori.nama }) : null,
    ),
    el("td", { class: "sel-tanggal", "data-label": "Tanggal", text: formatTanggal(a.tanggal_dokumen) }),
    el(
      "td",
      { class: "sel-nowrap", "data-label": "Sifat" },
      a.rahasia
        ? el("span", { class: "lencana lencana-rahasia" }, ikon("kunci", 12), "Rahasia")
        : el("span", { class: "lencana lencana-abu", text: "Biasa" }),
    ),
  );
}
