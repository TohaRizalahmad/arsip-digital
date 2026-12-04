// =====================================================================
// Halaman Laporan (Operator & Kepala Sekolah)
//
// TAHAP 7: angka rekap dari Supabase (query ber-RLS atau view rekap).
// TAHAP 8 — Ekspor Excel: buat CSV/XLSX di browser. WAJIB menetralkan
// "formula injection": sel teks yang diawali = + - @ (atau tab/CR)
// diberi awalan ' supaya tidak dijalankan sebagai rumus oleh Excel.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import {
  el,
  isi,
  ikon,
  kartuStatistik,
  formatAngka,
  formatTanggal,
  formatUkuran,
  toast,
  NAMA_BULAN,
  NAMA_BULAN_PANJANG,
} from "../utils.js";
import { UNIT, arsipTerlihat, kategoriUtama, pohonKategori } from "../data-contoh.js";

const sesi = wajibLogin("laporan");

if (sesi) {
  pasangLayout(sesi, { halaman: "laporan", judul: "Laporan" });
  mulai(sesi);
}

function mulai(sesi) {
  // Laporan tidak menghitung arsip di Tempat Sampah
  const semua = arsipTerlihat(sesi.peran).filter((a) => a.dihapus_pada === null);
  const pohon = pohonKategori();

  const fTahun = document.getElementById("f-tahun");
  const fKategori = document.getElementById("f-kategori");
  const fSifat = document.getElementById("f-sifat");

  document.getElementById("tombol-excel").prepend(ikon("unduh", 18));
  document.getElementById("tombol-cetak").prepend(ikon("file", 18));

  // --- Pilihan filter ---
  const tahunIni = new Date().getFullYear();
  const daftarTahun = [...new Set([tahunIni, ...semua.map((a) => a.tahun)])].sort((a, b) => b - a);
  isi(fTahun, daftarTahun.map((t) => el("option", { value: String(t), text: String(t) })));
  fTahun.value = String(tahunIni);

  isi(
    fKategori,
    el("option", { value: "", text: "Semua kategori" }),
    pohon.map((k) => el("option", { value: k.id, text: k.nama })),
  );

  for (const f of [fTahun, fKategori, fSifat]) f.addEventListener("change", gambar);

  // --- Tombol ---
  document.getElementById("tombol-excel").addEventListener("click", () => {
    toast("Ekspor Excel dibuat di Tahap 8.");
  });
  document.getElementById("tombol-cetak").addEventListener("click", () => window.print());
  // Tabel bulanan ikut tercetak walau sedang dilipat
  const lipat = document.getElementById("lipat-bulan");
  let lipatTadi = false;
  addEventListener("beforeprint", () => {
    lipatTadi = lipat.open;
    lipat.open = true;
  });
  addEventListener("afterprint", () => {
    lipat.open = lipatTadi;
  });

  gambar();

  // -------------------------------------------------------------------
  function gambar() {
    const tahun = Number(fTahun.value);
    const kat = fKategori.value;
    const sifat = fSifat.value;

    const data = semua.filter(
      (a) =>
        a.tahun === tahun &&
        (!kat || kategoriUtama(a.kategori_id)?.id === kat) &&
        (sifat !== "rahasia" || a.rahasia) &&
        (sifat !== "biasa" || !a.rahasia),
    );

    const namaKat = kat ? pohon.find((k) => k.id === kat)?.nama : null;
    const keterangan = [`Tahun ${tahun}`, namaKat, sifat ? (sifat === "rahasia" ? "Rahasia" : "Biasa") : null]
      .filter(Boolean)
      .join(" · ");
    document.getElementById("sub-laporan").textContent = `Rekap arsip ${keterangan}.`;
    document.getElementById("judul-cetak").textContent =
      `Laporan Arsip ${UNIT.nama} — ${keterangan} — dicetak ${formatTanggal(new Date().toISOString())}`;
    document.getElementById("judul-bulan").textContent = `Arsip per bulan · ${tahun}`;

    gambarStatistik(data);
    gambarBulan(data, tahun);
    gambarKategori(data);
  }

  function gambarStatistik(data) {
    const perKat = hitungPerKategori(data).filter((k) => k.jumlah > 0);
    const terbanyak = perKat.sort((a, b) => b.jumlah - a.jumlah)[0];
    isi(
      document.getElementById("statistik"),
      kartuStatistik({ ikon: "arsip", warna: "biru", label: "Jumlah arsip", angka: formatAngka(data.length), ket: "Sesuai filter" }),
      kartuStatistik({
        ikon: "rahasia",
        warna: "merah",
        label: "Arsip rahasia",
        angka: formatAngka(data.filter((a) => a.rahasia).length),
        ket: "Dari jumlah di samping",
      }),
      kartuStatistik({
        ikon: "kategori",
        warna: "ungu",
        label: "Kategori terbanyak",
        angka: terbanyak ? formatAngka(terbanyak.jumlah) : "0",
        ket: terbanyak ? terbanyak.nama : "Belum ada arsip",
      }),
      kartuStatistik({
        ikon: "kuota",
        warna: "hijau",
        label: "Ukuran file",
        angka: formatUkuran(data.reduce((n, a) => n + (a.file_ukuran ?? 0), 0)),
        ket: "Total file arsip ini",
      }),
    );
  }

  function gambarBulan(data, tahun) {
    const perBulan = Array.from({ length: 12 }, () => 0);
    for (const a of data) {
      const b = Number(a.tanggal_dokumen?.slice(5, 7));
      if (b >= 1 && b <= 12) perBulan[b - 1]++;
    }

    // Skala "rapi": puncak dibulatkan ke kelipatan 2 langkah
    const maks = Math.max(...perBulan);
    const langkah = Math.max(1, Math.ceil(maks / 4));
    const puncak = langkah * 4;
    const garis = [0, puncak / 2, puncak];

    const sumbu = el("div", { class: "grafik-sumbu", "aria-hidden": "true" });
    const plot = el("div", { class: "grafik-plot" });
    for (const g of garis) {
      const label = el("span", { text: formatAngka(g) });
      label.style.bottom = `${(g / puncak) * 100}%`;
      sumbu.append(label);
      const baris = el("div", { class: `grafik-garis${g === 0 ? " dasar" : ""}` });
      baris.style.bottom = `${(g / puncak) * 100}%`;
      plot.append(baris);
    }

    const kolom = el(
      "div",
      { class: "grafik-kolom", role: "list", "aria-label": `Jumlah arsip per bulan tahun ${tahun}` },
      perBulan.map((n, i) => {
        const teks = `${NAMA_BULAN_PANJANG[i]} ${tahun}: ${formatAngka(n)} arsip`;
        const batang = el("div", { class: "kolom-batang" });
        batang.style.height = `${(n / puncak) * 100}%`;
        return el(
          "div",
          { class: "kolom", role: "listitem", tabindex: 0, "aria-label": teks },
          el("span", { class: "kolom-tip", "aria-hidden": "true", text: teks }),
          batang,
        );
      }),
    );
    plot.append(kolom);

    isi(
      document.getElementById("grafik-bulan"),
      el(
        "div",
        { class: "grafik" },
        sumbu,
        plot,
        el("div", { class: "grafik-label", "aria-hidden": "true" }, NAMA_BULAN.map((b) => el("span", { text: b }))),
      ),
    );

    // Tabel
    isi(
      document.getElementById("tabel-bulan"),
      perBulan.map((n, i) =>
        el("tr", {}, el("td", { text: NAMA_BULAN_PANJANG[i] }), el("td", { class: "kanan", text: formatAngka(n) })),
      ),
    );
    isi(
      document.getElementById("total-bulan"),
      el("tr", {}, el("td", { text: "Total" }), el("td", { class: "kanan", text: formatAngka(data.length) })),
    );
  }

  function hitungPerKategori(data) {
    return pohon.map((k) => {
      const milik = data.filter((a) => kategoriUtama(a.kategori_id)?.id === k.id);
      return {
        nama: k.nama,
        biasa: milik.filter((a) => !a.rahasia).length,
        rahasia: milik.filter((a) => a.rahasia).length,
        jumlah: milik.length,
        ukuran: milik.reduce((n, a) => n + (a.file_ukuran ?? 0), 0),
      };
    });
  }

  function gambarKategori(data) {
    // Tanpa filter kategori: semua kategori tampil (termasuk yang 0)
    const baris = hitungPerKategori(data);
    const tampil = fKategori.value ? baris.filter((k) => k.jumlah > 0) : baris;
    const maks = Math.max(1, ...tampil.map((k) => k.jumlah));
    const tbody = document.getElementById("tabel-kategori");

    if (tampil.length === 0) {
      isi(tbody, el("tr", {}, el("td", { colspan: 6, class: "kosong", text: "Tidak ada arsip untuk filter ini." })));
    } else {
      isi(
        tbody,
        tampil.map((k) => {
          const isiBatang = el("div", { class: "batang-isi" });
          isiBatang.style.width = `${(k.jumlah / maks) * 100}%`;
          return el(
            "tr",
            {},
            el("td", { class: "sel-utama sel-judul", "data-label": "Kategori", text: k.nama }),
            el("td", { class: "kanan", "data-label": "Biasa", text: formatAngka(k.biasa) }),
            el("td", { class: "kanan", "data-label": "Rahasia", text: formatAngka(k.rahasia) }),
            el("td", { class: "kanan", "data-label": "Jumlah" }, el("strong", { text: formatAngka(k.jumlah) })),
            el("td", { class: "kanan sel-nowrap", "data-label": "Ukuran", text: formatUkuran(k.ukuran) }),
            el("td", { class: "batang-sel", "data-label": "Proporsi" }, el("div", { class: "batang", role: "presentation" }, isiBatang)),
          );
        }),
      );
    }

    const total = (kunci) => tampil.reduce((n, k) => n + k[kunci], 0);
    isi(
      document.getElementById("total-kategori"),
      el(
        "tr",
        {},
        el("td", { text: "Total", "data-label": "" }),
        el("td", { class: "kanan", "data-label": "Biasa", text: formatAngka(total("biasa")) }),
        el("td", { class: "kanan", "data-label": "Rahasia", text: formatAngka(total("rahasia")) }),
        el("td", { class: "kanan", "data-label": "Jumlah", text: formatAngka(total("jumlah")) }),
        el("td", { class: "kanan sel-nowrap", "data-label": "Ukuran", text: formatUkuran(total("ukuran")) }),
        el("td", { "data-label": "" }),
      ),
    );
  }
}
