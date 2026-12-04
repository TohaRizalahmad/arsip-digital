// =====================================================================
// Halaman Tempat Sampah (khusus Operator)
//
// TAHAP 7:
//   * Pulihkan  : update arsip set dihapus_pada = null (RLS: Operator).
//   * Hapus permanen: hapus file di storage DULU, lalu baris arsip.
//     Bila file gagal dihapus, baris tidak dihapus (supaya tidak ada
//     file yatim). Sisa yang tetap lolos dibersihkan fitur "File sisa
//     upload" (Tahap 8, Edge Function).
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, isi, ikon, formatAngka, formatWaktu, formatUkuran, konfirmasi, toast } from "../utils.js";
import { arsipTerlihat, cariKategori, kategoriUtama, cariUser } from "../data-contoh.js";

const sesi = wajibLogin("sampah");

if (sesi) {
  pasangLayout(sesi, { halaman: "sampah", judul: "Tempat Sampah" });
  mulai(sesi);
}

function mulai(sesi) {
  // MODE DEMO: perubahan hanya selama halaman terbuka
  let daftar = arsipTerlihat(sesi.peran)
    .filter((a) => a.dihapus_pada !== null)
    .map((a) => ({ ...a }));
  const tbody = document.getElementById("tabel-sampah");
  document.getElementById("tombol-file-sisa").prepend(ikon("cari", 18));

  function gambar() {
    daftar.sort((a, b) => b.dihapus_pada.localeCompare(a.dihapus_pada));

    if (daftar.length === 0) {
      isi(tbody, el("tr", {}, el("td", { class: "kosong", colspan: 6, text: "Tempat Sampah kosong." })));
    } else {
      isi(tbody, daftar.map(baris));
    }

    const total = daftar.reduce((n, a) => n + (a.file_ukuran ?? 0), 0);
    document.getElementById("info-sampah").textContent =
      `${formatAngka(daftar.length)} arsip · ${formatUkuran(total)} masih memakai kuota storage`;
  }

  function baris(a) {
    const kat = cariKategori(a.kategori_id);
    const utama = kategoriUtama(a.kategori_id);
    const penghapus = cariUser(a.dihapus_oleh);

    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Judul" },
        el("a", { class: "sel-judul", href: `arsip-detail.html?id=${encodeURIComponent(a.id)}`, text: a.judul }),
        el("span", { class: "sel-sub", text: a.file_nama ?? "Tidak ada file" }),
      ),
      el("td", { "data-label": "Kategori", text: kat ? (utama && utama.id !== kat.id ? `${utama.nama} › ${kat.nama}` : kat.nama) : "—" }),
      el(
        "td",
        { class: "sel-nowrap", "data-label": "Sifat" },
        a.rahasia ? el("span", { class: "lencana lencana-rahasia" }, ikon("rahasia", 14), "Rahasia") : el("span", { class: "lencana lencana-abu", text: "Biasa" }),
      ),
      el(
        "td",
        { "data-label": "Dihapus" },
        el("span", { class: "sel-tanggal", text: formatWaktu(a.dihapus_pada) }),
        el("span", { class: "sel-sub", text: `oleh ${penghapus?.nama_lengkap ?? "—"}` }),
      ),
      el("td", { class: "kanan sel-nowrap", "data-label": "Ukuran", text: formatUkuran(a.file_ukuran) }),
      el(
        "td",
        { class: "sel-aksi" },
        el(
          "div",
          { class: "grup-aksi" },
          el("button", { type: "button", class: "tombol tombol-sekunder tombol-kecil", on: { click: () => pulihkan(a) } }, ikon("reset", 16), "Pulihkan"),
          el(
            "button",
            { type: "button", class: "tombol tombol-bahaya-garis tombol-kecil", on: { click: () => hapusPermanen(a) } },
            ikon("sampah", 16),
            "Hapus permanen",
          ),
        ),
      ),
    );
  }

  async function pulihkan(a) {
    const ya = await konfirmasi({
      judul: "Pulihkan arsip?",
      pesan: el("p", {}, el("strong", { text: a.judul }), " akan kembali ke Data Arsip dengan kategori, lokasi, dan file yang sama."),
      tombol: "Pulihkan",
    });
    if (!ya) return;
    await jeda();
    daftar = daftar.filter((x) => x.id !== a.id);
    gambar();
    toast("Arsip dipulihkan (demo).", "sukses");
  }

  async function hapusPermanen(a) {
    const ya = await konfirmasi({
      judul: "Hapus permanen?",
      bahaya: true,
      tombol: "Hapus permanen",
      ketik: "HAPUS",
      pesan: el(
        "div",
        {},
        el(
          "div",
          { class: "peringatan peringatan-bahaya" },
          ikon("peringatan", 18),
          el("span", {}, el("strong", { text: "Tindakan ini tidak bisa dibatalkan. " }), "Tidak ada salinan cadangan di aplikasi."),
        ),
        el("p", { class: "dialog-catatan" }, "Yang akan dihapus selamanya:"),
        el(
          "ul",
          { class: "daftar-poin" },
          el("li", {}, "Data arsip ", el("strong", { text: a.judul }), a.nomor_arsip ? ` (${a.nomor_arsip})` : ""),
          el("li", {}, "File ", el("strong", { text: a.file_nama ?? "—" }), ` (${formatUkuran(a.file_ukuran)}) dari storage`),
        ),
        el("p", { class: "dialog-catatan", text: "Catatan di Log Aktivitas tetap disimpan. Bila dokumen fisiknya masih ada, pastikan memang sudah tidak diperlukan." }),
      ),
    });
    if (!ya) return;
    await jeda();
    daftar = daftar.filter((x) => x.id !== a.id);
    gambar();
    toast(`“${a.judul}” dihapus permanen (demo).`, "sukses");
  }

  gambar();
}

const jeda = () => new Promise((r) => setTimeout(r, 400));
