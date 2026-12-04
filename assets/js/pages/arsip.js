// =====================================================================
// Halaman Data Arsip — tabel, cari, filter, paginasi
//
// TAHAP 7: filter & paginasi dikirim sebagai query Supabase
// (.ilike/.eq/.range). Arsip yang tidak boleh dilihat sudah disaring
// RLS, bukan oleh kode di sini.
// =====================================================================

import { wajibLogin, bisaUbahArsip, bisaHapusArsip, bisaLihatRahasia } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, isi, ikon, formatAngka, formatTanggal, isiPilihanKategori, konfirmasi, toast } from "../utils.js";
import { arsipTerlihat, cariKategori, kategoriUtama, pohonKategori } from "../data-contoh.js";

const PER_HALAMAN = 10;

const sesi = wajibLogin("arsip");

if (sesi) {
  pasangLayout(sesi, { halaman: "arsip", judul: "Data Arsip" });
  mulai(sesi);
}

function mulai(sesi) {
  // Data arsip aktif (Tempat Sampah punya halaman sendiri)
  let semua = arsipTerlihat(sesi.peran).filter((a) => a.dihapus_pada === null);

  const fCari = document.getElementById("f-cari");
  const fKategori = document.getElementById("f-kategori");
  const fTahun = document.getElementById("f-tahun");
  const fSifat = document.getElementById("f-sifat");
  const tbody = document.getElementById("tabel-arsip");

  document.getElementById("tombol-tambah").prepend(ikon("tambah", 18));
  document.getElementById("wadah-cari").prepend(ikon("cari", 18));
  document.getElementById("tombol-reset").prepend(ikon("reset", 16));

  // Staf tidak punya arsip Rahasia untuk difilter
  if (!bisaLihatRahasia(sesi)) document.getElementById("bidang-sifat").hidden = true;

  // --- Isi pilihan filter ---
  isiPilihanKategori(fKategori, pohonKategori(), { teksKosong: "Semua kategori" });
  const daftarTahun = [...new Set(semua.map((a) => a.tahun))].sort((a, b) => b - a);
  isi(
    fTahun,
    el("option", { value: "", text: "Semua tahun" }),
    daftarTahun.map((t) => el("option", { value: String(t), text: String(t) })),
  );

  // --- Baca filter dari URL (nilai divalidasi terhadap pilihan yang ada) ---
  const url = new URLSearchParams(location.search);
  fCari.value = (url.get("q") ?? "").slice(0, 100);
  setJikaAda(fKategori, url.get("kategori"));
  setJikaAda(fTahun, url.get("tahun"));
  if (bisaLihatRahasia(sesi)) setJikaAda(fSifat, url.get("sifat"));
  let halaman = Math.max(1, Number.parseInt(url.get("hal") ?? "1", 10) || 1);

  // --- Gambar ulang tabel ---
  function gambar() {
    const q = fCari.value.trim().toLowerCase();
    const kat = fKategori.value;
    const tahun = fTahun.value;
    const sifat = fSifat.value;

    const hasil = semua
      .filter((a) => {
        if (q && ![a.judul, a.nomor_arsip, a.asal_tujuan].some((v) => v?.toLowerCase().includes(q))) return false;
        if (kat && a.kategori_id !== kat && cariKategori(a.kategori_id)?.induk_id !== kat) return false;
        if (tahun && String(a.tahun) !== tahun) return false;
        if (sifat === "rahasia" && !a.rahasia) return false;
        if (sifat === "biasa" && a.rahasia) return false;
        return true;
      })
      .sort((a, b) => (b.tanggal_dokumen ?? "").localeCompare(a.tanggal_dokumen ?? ""));

    const jumlahHalaman = Math.max(1, Math.ceil(hasil.length / PER_HALAMAN));
    halaman = Math.min(halaman, jumlahHalaman);
    const awal = (halaman - 1) * PER_HALAMAN;
    const tampil = hasil.slice(awal, awal + PER_HALAMAN);

    document.getElementById("ringkasan").textContent =
      `${formatAngka(semua.length)} arsip yang bisa Anda akses`;

    if (tampil.length === 0) {
      tbody.replaceChildren(
        el(
          "tr",
          {},
          el("td", { colspan: 6, class: "kosong", text: "Tidak ada arsip yang cocok dengan pencarian atau filter." }),
        ),
      );
    } else {
      tbody.replaceChildren(...tampil.map((a) => baris(a)));
    }

    document.getElementById("info-halaman").textContent = hasil.length
      ? `Menampilkan ${awal + 1}–${awal + tampil.length} dari ${formatAngka(hasil.length)} arsip`
      : "0 arsip";
    gambarPaginasi(jumlahHalaman);
    simpanKeUrl();
  }

  function baris(a) {
    const kategori = cariKategori(a.kategori_id);
    const utama = kategoriUtama(a.kategori_id);
    const urlDetail = `arsip-detail.html?id=${encodeURIComponent(a.id)}`;

    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Judul" },
        el("a", { class: "sel-judul", href: urlDetail, text: a.judul }),
        el("span", { class: "sel-sub", text: a.nomor_arsip ?? "Tanpa nomor" }),
      ),
      el(
        "td",
        { "data-label": "Kategori" },
        el("span", { text: utama?.nama ?? "—" }),
        kategori?.induk_id ? el("span", { class: "sel-sub", text: kategori.nama }) : null,
      ),
      el("td", { class: "sel-tanggal", "data-label": "Tanggal", text: formatTanggal(a.tanggal_dokumen) }),
      el("td", { "data-label": "Asal / Tujuan", text: a.asal_tujuan ?? "—" }),
      el(
        "td",
        { class: "sel-nowrap", "data-label": "Sifat" },
        a.rahasia
          ? el("span", { class: "lencana lencana-rahasia" }, ikon("kunci", 12), "Rahasia")
          : el("span", { class: "lencana lencana-abu", text: "Biasa" }),
      ),
      el(
        "td",
        { class: "sel-aksi" },
        el(
          "div",
          { class: "grup-aksi" },
          el("a", { class: "tombol-aksi", href: urlDetail, title: "Lihat detail", "aria-label": `Detail ${a.judul}` }, ikon("mata", 18)),
          bisaUbahArsip(a, sesi)
            ? el(
                "a",
                {
                  class: "tombol-aksi",
                  href: `arsip-form.html?id=${encodeURIComponent(a.id)}`,
                  title: "Edit",
                  "aria-label": `Edit ${a.judul}`,
                },
                ikon("edit", 18),
              )
            : null,
          bisaHapusArsip(sesi)
            ? el(
                "button",
                {
                  class: "tombol-aksi bahaya",
                  type: "button",
                  title: "Hapus ke Tempat Sampah",
                  "aria-label": `Hapus ${a.judul}`,
                  on: { click: () => hapus(a) },
                },
                ikon("sampah", 18),
              )
            : null,
        ),
      ),
    );
  }

  async function hapus(a) {
    const ya = await konfirmasi({
      judul: "Hapus arsip?",
      pesan: el(
        "p",
        {},
        "Arsip ",
        el("strong", { text: `“${a.judul}”` }),
        " akan dipindahkan ke Tempat Sampah. Operator masih bisa memulihkannya.",
      ),
      tombol: "Pindahkan ke Tempat Sampah",
      bahaya: true,
    });
    if (!ya) return;
    // MODE DEMO: hanya dihapus dari tampilan
    semua = semua.filter((x) => x.id !== a.id);
    toast("Arsip dipindahkan ke Tempat Sampah (demo).", "sukses");
    gambar();
  }

  function gambarPaginasi(jumlah) {
    const nav = document.getElementById("paginasi");
    const tombol = (label, ke, opsi = {}) =>
      el("button", {
        type: "button",
        text: label,
        disabled: opsi.disabled,
        "aria-current": opsi.aktif ? "page" : null,
        "aria-label": opsi.aria ?? `Halaman ${label}`,
        on: {
          click: () => {
            halaman = ke;
            gambar();
          },
        },
      });

    const nomor = [];
    for (let i = 1; i <= jumlah; i++) {
      if (i === 1 || i === jumlah || Math.abs(i - halaman) <= 1) nomor.push(i);
      else if (nomor.at(-1) !== "…") nomor.push("…");
    }

    isi(
      nav,
      tombol("‹", halaman - 1, { disabled: halaman === 1, aria: "Halaman sebelumnya" }),
      nomor.map((n) =>
        n === "…" ? el("button", { type: "button", disabled: true, text: "…", "aria-hidden": "true" }) : tombol(String(n), n, { aktif: n === halaman }),
      ),
      tombol("›", halaman + 1, { disabled: halaman === jumlah, aria: "Halaman berikutnya" }),
    );
  }

  function simpanKeUrl() {
    const p = new URLSearchParams();
    if (fCari.value.trim()) p.set("q", fCari.value.trim());
    if (fKategori.value) p.set("kategori", fKategori.value);
    if (fTahun.value) p.set("tahun", fTahun.value);
    if (fSifat.value) p.set("sifat", fSifat.value);
    if (halaman > 1) p.set("hal", String(halaman));
    const qs = p.toString();
    history.replaceState(null, "", qs ? `arsip.html?${qs}` : "arsip.html");
  }

  // --- Event ---
  let jedaKetik;
  fCari.addEventListener("input", () => {
    clearTimeout(jedaKetik);
    jedaKetik = setTimeout(() => {
      halaman = 1;
      gambar();
    }, 250);
  });
  for (const f of [fKategori, fTahun, fSifat]) {
    f.addEventListener("change", () => {
      halaman = 1;
      gambar();
    });
  }
  document.getElementById("filter").addEventListener("submit", (e) => e.preventDefault());
  document.getElementById("filter").addEventListener("reset", () => {
    setTimeout(() => {
      halaman = 1;
      gambar();
    });
  });

  gambar();
}

/** Pilih nilai hanya bila ada di daftar <option> (abaikan nilai URL yang aneh). */
function setJikaAda(select, nilai) {
  if (nilai && [...select.options].some((o) => o.value === nilai)) select.value = nilai;
}
