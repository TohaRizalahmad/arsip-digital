// =====================================================================
// Halaman Laporan (Operator & Kepala Sekolah)
//
// Angka rekap dihitung di browser dari query ber-RLS (Tahap 7d):
// Operator & Kepala Sekolah memang boleh melihat semua arsip unitnya,
// termasuk Rahasia, jadi hasil query = isi laporan. Arsip di Tempat
// Sampah tidak dihitung. Satu tahun diambil bertahap per 1000 baris.
// Ekspor Excel (Tahap 8): file .xlsx dibuat di browser dari angka yang
// sama dengan tampilan (xlsx.js). Teks ditulis sebagai sel teks, bukan
// rumus, dan awalan = + - @ tab/CR dinetralkan (formula injection).
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { ambilKategori, ambilSemua, petaKategori, pesanGalat } from "../data.js";
import { buatXlsx, unduhBlob } from "../xlsx.js";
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
const KOLOM = "id, kategori_id, tanggal_dokumen, rahasia, file_ukuran";

const sesi = await wajibLogin("laporan");

if (sesi) {
  pasangLayout(sesi, { halaman: "laporan", judul: "Laporan" });
  mulai(sesi);
}

/** "Laporan Arsip <nama sekolah>", atau "Laporan Arsip" bila nama kosong. */
function judulLaporan() {
  return ["Laporan Arsip", sesi.unit_nama].filter(Boolean).join(" ");
}

/** Semua arsip aktif (bukan Tempat Sampah) satu tahun. */
function ambilArsipTahun(tahun) {
  return ambilSemua(() =>
    supabase.from("arsip").select(KOLOM).eq("tahun", tahun).is("dihapus_pada", null).order("id"),
  );
}

async function mulai(sesi) {
  const fTahun = document.getElementById("f-tahun");
  const fKategori = document.getElementById("f-kategori");
  const fSifat = document.getElementById("f-sifat");

  document.getElementById("tombol-excel").prepend(ikon("unduh", 18));
  document.getElementById("tombol-cetak").prepend(ikon("file", 18));

  const tbodyKategori = document.getElementById("tabel-kategori");
  const pesanMuat = (teks) =>
    isi(tbodyKategori, el("tr", {}, el("td", { colspan: 6, class: "kosong", text: teks })));
  pesanMuat("Memuat laporan…");

  // --- Data pendukung: kategori & rentang tahun ---
  const tahunIni = new Date().getFullYear();
  let pohon;
  let kat;
  let tahunMin;
  let tahunMaks;
  try {
    const [daftarKat, min, maks] = await Promise.all([
      ambilKategori(),
      supabase.from("arsip").select("tahun").is("dihapus_pada", null).order("tahun", { ascending: true }).limit(1),
      supabase.from("arsip").select("tahun").is("dihapus_pada", null).order("tahun", { ascending: false }).limit(1),
    ]);
    if (min.error) throw min.error;
    if (maks.error) throw maks.error;
    // Semua kategori utama, termasuk nonaktif (arsip lama tetap terhitung)
    pohon = daftarKat.filter((k) => k.induk_id === null);
    kat = petaKategori(daftarKat);
    tahunMin = Math.min(min.data[0]?.tahun ?? tahunIni, tahunIni);
    tahunMaks = Math.max(maks.data[0]?.tahun ?? tahunIni, tahunIni);
  } catch (err) {
    pesanMuat(pesanGalat(err, "Gagal memuat laporan."));
    return;
  }
  const kategoriUtama = (id) => kat.utama(id);

  // --- Pilihan filter ---
  const daftarTahun = [];
  for (let t = tahunMaks; t >= tahunMin; t--) daftarTahun.push(t);
  isi(fTahun, daftarTahun.map((t) => el("option", { value: String(t), text: String(t) })));
  fTahun.value = String(tahunIni);

  isi(
    fKategori,
    el("option", { value: "", text: "Semua kategori" }),
    pohon.map((k) => el("option", { value: k.id, text: k.aktif ? k.nama : `${k.nama} (nonaktif)` })),
  );

  // Data satu tahun disimpan; kategori & sifat disaring di browser
  let semua = [];
  let tahunTermuat = null;
  let urutan = 0;

  async function muatTahun() {
    const tahun = Number(fTahun.value);
    const nomor = ++urutan;
    pesanMuat("Memuat laporan…");
    try {
      const data = await ambilArsipTahun(tahun);
      if (nomor !== urutan) return;
      semua = data;
      tahunTermuat = tahun;
      gambar();
    } catch (err) {
      if (nomor !== urutan) return;
      pesanMuat(pesanGalat(err, "Gagal memuat laporan."));
    }
  }

  fTahun.addEventListener("change", muatTahun);
  for (const f of [fKategori, fSifat]) f.addEventListener("change", () => tahunTermuat !== null && gambar());

  // --- Tombol ---
  document.getElementById("tombol-excel").addEventListener("click", eksporExcel);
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

  await muatTahun();

  // -------------------------------------------------------------------
  /** Arsip tahun termuat yang lolos filter kategori & sifat. */
  function dataTersaring() {
    const idKat = fKategori.value;
    const sifat = fSifat.value;
    return semua.filter(
      (a) =>
        (!idKat || kategoriUtama(a.kategori_id)?.id === idKat) &&
        (sifat !== "rahasia" || a.rahasia) &&
        (sifat !== "biasa" || !a.rahasia),
    );
  }

  function teksFilter() {
    const idKat = fKategori.value;
    const sifat = fSifat.value;
    const namaKat = idKat ? pohon.find((k) => k.id === idKat)?.nama : null;
    return [`Tahun ${tahunTermuat}`, namaKat, sifat ? (sifat === "rahasia" ? "Privat" : "Umum") : null]
      .filter(Boolean)
      .join(" · ");
  }

  function gambar() {
    const tahun = tahunTermuat;
    const data = dataTersaring();
    const keterangan = teksFilter();
    document.getElementById("sub-laporan").textContent = `Rekap arsip ${keterangan}.`;
    document.getElementById("judul-cetak").textContent =
      `${judulLaporan()} — ${keterangan} — dicetak ${formatTanggal(new Date().toISOString())}`;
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

  /** Jumlah per bulan dari tanggal dokumen; arsip tanpa tanggal dihitung terpisah. */
  function hitungPerBulan(data) {
    const perBulan = Array.from({ length: 12 }, () => 0);
    let tanpaTanggal = 0;
    for (const a of data) {
      const b = Number(a.tanggal_dokumen?.slice(5, 7));
      if (b >= 1 && b <= 12) perBulan[b - 1]++;
      else tanpaTanggal++;
    }
    return { perBulan, tanpaTanggal };
  }

  function gambarBulan(data, tahun) {
    const { perBulan, tanpaTanggal } = hitungPerBulan(data);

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
      tanpaTanggal
        ? el("tr", {}, el("td", { text: "Tanpa tanggal dokumen" }), el("td", { class: "kanan", text: formatAngka(tanpaTanggal) }))
        : null,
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
        aktif: k.aktif,
        biasa: milik.filter((a) => !a.rahasia).length,
        rahasia: milik.filter((a) => a.rahasia).length,
        jumlah: milik.length,
        ukuran: milik.reduce((n, a) => n + (a.file_ukuran ?? 0), 0),
      };
    });
  }

  /** Baris tabel kategori: tanpa filter semua kategori aktif tampil (termasuk 0); nonaktif hanya bila punya arsip. */
  function kategoriTampil(data) {
    const baris = hitungPerKategori(data);
    return fKategori.value ? baris.filter((k) => k.jumlah > 0) : baris.filter((k) => k.aktif || k.jumlah > 0);
  }

  function gambarKategori(data) {
    const tampil = kategoriTampil(data);
    const maks = Math.max(1, ...tampil.map((k) => k.jumlah));
    const tbody = tbodyKategori;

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
            el("td", { class: "kanan", "data-label": "Umum", text: formatAngka(k.biasa) }),
            el("td", { class: "kanan", "data-label": "Privat", text: formatAngka(k.rahasia) }),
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
        el("td", { class: "kanan", "data-label": "Umum", text: formatAngka(total("biasa")) }),
        el("td", { class: "kanan", "data-label": "Privat", text: formatAngka(total("rahasia")) }),
        el("td", { class: "kanan", "data-label": "Jumlah", text: formatAngka(total("jumlah")) }),
        el("td", { class: "kanan sel-nowrap", "data-label": "Ukuran", text: formatUkuran(total("ukuran")) }),
        el("td", { "data-label": "" }),
      ),
    );
  }

  // -------------------------------------------------------------------
  // Ekspor Excel — angka sama persis dengan tampilan (filter yang sama)
  // -------------------------------------------------------------------
  function eksporExcel() {
    if (tahunTermuat === null) {
      toast("Laporan belum selesai dimuat.");
      return;
    }
    const tahun = tahunTermuat;
    const data = dataTersaring();
    const kategori = kategoriTampil(data);
    const { perBulan, tanpaTanggal } = hitungPerBulan(data);
    const kb = (b) => Math.round((b / 1024) * 10) / 10;
    const tebal = (v) => ({ v, tebal: true });
    const kepala = [
      [tebal(judulLaporan())],
      [teksFilter()],
      [`Dibuat ${formatTanggal(new Date().toISOString())}`],
      [],
    ];
    const total = (kunci) => kategori.reduce((n, k) => n + k[kunci], 0);

    const blob = buatXlsx([
      {
        nama: "Per kategori",
        lebar: [40, 10, 10, 10, 14],
        baris: [
          ...kepala,
          ["Kategori", "Umum", "Privat", "Jumlah", "Ukuran (KB)"].map(tebal),
          ...kategori.map((k) => [k.aktif ? k.nama : `${k.nama} (nonaktif)`, k.biasa, k.rahasia, k.jumlah, kb(k.ukuran)]),
          ["Total", total("biasa"), total("rahasia"), total("jumlah"), kb(total("ukuran"))].map(tebal),
        ],
      },
      {
        nama: "Per bulan",
        lebar: [26, 10],
        baris: [
          ...kepala,
          ["Bulan", "Jumlah"].map(tebal),
          ...perBulan.map((n, i) => [NAMA_BULAN_PANJANG[i], n]),
          ...(tanpaTanggal ? [["Tanpa tanggal dokumen", tanpaTanggal]] : []),
          ["Total", data.length].map(tebal),
        ],
      },
    ]);

    // Nama file hanya dari angka & teks tetap (tanpa input user)
    unduhBlob(blob, `laporan-arsip-${tahun}.xlsx`);
    toast("File Excel dibuat.", "sukses");
  }
}
