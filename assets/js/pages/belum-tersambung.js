// =====================================================================
// SEMENTARA (Tahap 7a): halaman yang belum disambungkan ke Supabase.
// Login, cek peran, dan layout sudah asli. Isi halaman menyusul di
// tahap yang tertulis di bawah; saat itu <script> halaman dikembalikan
// ke assets/js/pages/<nama>.js dan file ini dihapus.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, ikon, isi, toast } from "../utils.js";

const HALAMAN = {
  dashboard: { judul: "Dashboard", tahap: "7d" },
  arsip: { judul: "Data Arsip", tahap: "7b" },
  "arsip-form": { judul: "Tambah Arsip", tahap: "7b" },
  "arsip-detail": { judul: "Detail Arsip", tahap: "7b" },
  sampah: { judul: "Tempat Sampah", tahap: "7b" },
  users: { judul: "Kelola User", tahap: "7c" },
  laporan: { judul: "Laporan", tahap: "7d" },
  log: { judul: "Log Aktivitas", tahap: "7d" },
  pengaturan: { judul: "Pengaturan", tahap: "7d" },
};

const id = document.body.dataset.halaman;
const info = Object.hasOwn(HALAMAN, id) ? HALAMAN[id] : null;

const sesi = info ? await wajibLogin(id) : null;

if (sesi) {
  pasangLayout(sesi, { halaman: id, judul: info.judul });

  if (id === "dashboard" && new URLSearchParams(location.search).has("ditolak")) {
    toast("Anda tidak punya akses ke halaman itu.", "bahaya");
  }

  isi(
    document.getElementById("konten"),
    el(
      "div",
      { class: "kartu kosong-besar" },
      el("span", { class: "ikon-besar" }, ikon("info", 28)),
      el("h1", { class: "judul-gagal", text: `${info.judul} belum tersambung` }),
      el("p", { text: `Halaman ini disambungkan ke database di Tahap ${info.tahap}.` }),
      el("p", { class: "catatan-kecil", text: `Masuk sebagai ${sesi.nama_lengkap} · ${sesi.email ?? ""}` }),
      el("a", { class: "tombol tombol-sekunder", href: "ganti-password.html" }, ikon("kunci", 18), "Ganti password"),
    ),
  );
}
