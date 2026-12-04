// =====================================================================
// Halaman Tempat Sampah (khusus Operator)
//
// * Pulihkan: dihapus_pada = null (RLS + trigger: khusus Operator).
// * Hapus permanen: hapus file di storage DULU, lalu baris arsip.
//   Bila file gagal dihapus, baris tidak dihapus, jadi tidak ada file
//   arsip (bisa jadi Rahasia) yang tertinggal tanpa jejak. Bila baris
//   gagal dihapus setelah file terhapus, ulangi saja: arsip tetap di
//   Tempat Sampah dan langkah hapus file dilewati.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { BUCKET, ambilKategori, petaKategori, pesanGalat } from "../data.js";
import { el, isi, ikon, formatAngka, formatWaktu, formatUkuran, konfirmasi, toast } from "../utils.js";

const BATAS = 200;

const sesi = await wajibLogin("sampah");

if (sesi) {
  pasangLayout(sesi, { halaman: "sampah", judul: "Tempat Sampah" });
  mulai(sesi);
}

async function mulai() {
  const tbody = document.getElementById("tabel-sampah");
  const info = document.getElementById("info-sampah");
  document.getElementById("tombol-file-sisa").prepend(ikon("cari", 18));

  let daftar = [];
  let kat = petaKategori([]);
  let nama = new Map();
  let lebih = false;

  async function muat() {
    isi(tbody, el("tr", {}, el("td", { class: "kosong", colspan: 6, text: "Memuat…" })));
    try {
      const [hasil, kategori] = await Promise.all([
        supabase
          .from("arsip")
          .select("id, nomor_arsip, judul, kategori_id, rahasia, file_path, file_nama, file_ukuran, dihapus_pada, dihapus_oleh", { count: "exact" })
          .not("dihapus_pada", "is", null)
          .order("dihapus_pada", { ascending: false })
          .limit(BATAS),
        ambilKategori(),
      ]);
      if (hasil.error) throw hasil.error;
      daftar = hasil.data;
      lebih = (hasil.count ?? 0) > daftar.length;
      kat = petaKategori(kategori);
      const ids = [...new Set(daftar.map((a) => a.dihapus_oleh).filter(Boolean))];
      if (ids.length) {
        const { data } = await supabase.from("profiles").select("id, nama_lengkap").in("id", ids);
        nama = new Map((data ?? []).map((p) => [p.id, p.nama_lengkap]));
      }
      gambar();
    } catch (err) {
      isi(tbody, el("tr", {}, el("td", { class: "kosong", colspan: 6, text: pesanGalat(err, "Gagal memuat Tempat Sampah.") })));
      info.textContent = "";
    }
  }

  function gambar() {
    if (daftar.length === 0) {
      isi(tbody, el("tr", {}, el("td", { class: "kosong", colspan: 6, text: "Tempat Sampah kosong." })));
    } else {
      isi(tbody, daftar.map(baris));
    }

    const total = daftar.reduce((n, a) => n + (a.file_ukuran ?? 0), 0);
    info.textContent =
      `${formatAngka(daftar.length)} arsip${lebih ? ` (${BATAS} terbaru)` : ""} · ${formatUkuran(total)} masih memakai kuota storage`;
  }

  function baris(a) {
    const k = kat.cari(a.kategori_id);
    const utama = kat.utama(a.kategori_id);

    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Judul" },
        el("a", { class: "sel-judul", href: `arsip-detail.html?id=${encodeURIComponent(a.id)}`, text: a.judul }),
        el("span", { class: "sel-sub", text: a.file_nama ?? "Tidak ada file" }),
      ),
      el("td", { "data-label": "Kategori", text: k ? (utama && utama.id !== k.id ? `${utama.nama} › ${k.nama}` : k.nama) : "—" }),
      el(
        "td",
        { class: "sel-nowrap", "data-label": "Sifat" },
        a.rahasia ? el("span", { class: "lencana lencana-rahasia" }, ikon("rahasia", 14), "Rahasia") : el("span", { class: "lencana lencana-abu", text: "Biasa" }),
      ),
      el(
        "td",
        { "data-label": "Dihapus" },
        el("span", { class: "sel-tanggal", text: formatWaktu(a.dihapus_pada) }),
        el("span", { class: "sel-sub", text: `oleh ${nama.get(a.dihapus_oleh) ?? "—"}` }),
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
    const { data, error } = await supabase
      .from("arsip")
      .update({ dihapus_pada: null })
      .eq("id", a.id)
      .not("dihapus_pada", "is", null)
      .select("id");
    if (error || !data?.length) {
      toast(error ? pesanGalat(error, "Gagal memulihkan arsip.") : "Arsip tidak ditemukan atau sudah dipulihkan.", "bahaya");
      return muat();
    }
    daftar = daftar.filter((x) => x.id !== a.id);
    gambar();
    toast("Arsip dipulihkan.", "sukses");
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

    // 1. File dulu
    if (a.file_path) {
      const salah = await hapusFilePermanen(a.file_path);
      if (salah) {
        toast(salah, "bahaya");
        return;
      }
    }
    // 2. Baris arsip (RLS: Operator & arsip sudah di Tempat Sampah)
    const { error, count } = await supabase
      .from("arsip")
      .delete({ count: "exact" })
      .eq("id", a.id)
      .not("dihapus_pada", "is", null);
    if (error || count === 0) {
      toast(error ? pesanGalat(error, "Data arsip gagal dihapus. Coba lagi.") : "Arsip tidak ditemukan.", "bahaya");
      return muat();
    }
    daftar = daftar.filter((x) => x.id !== a.id);
    gambar();
    toast(`“${a.judul}” dihapus permanen.`, "sukses");
  }

  muat();
}

/**
 * Hapus file arsip dari storage. remove() tidak memberi galat bila
 * ditolak policy (hasilnya hanya kosong), jadi bila kosong periksa
 * apakah file masih ada. Mengembalikan pesan galat atau null.
 */
async function hapusFilePermanen(path) {
  const { data, error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) return pesanGalat(error, "File gagal dihapus. Arsip tidak dihapus.");
  if (data?.length) return null;

  const folder = path.slice(0, path.lastIndexOf("/"));
  const namaFile = path.slice(path.lastIndexOf("/") + 1);
  const { data: ada, error: eCek } = await supabase.storage.from(BUCKET).list(folder, { search: namaFile, limit: 1 });
  if (eCek) return pesanGalat(eCek, "File gagal dihapus. Arsip tidak dihapus.");
  // Tidak ada lagi (mis. percobaan sebelumnya sudah menghapusnya) -> lanjut
  return ada?.some((o) => o.name === namaFile) ? "File gagal dihapus. Arsip tidak dihapus." : null;
}
