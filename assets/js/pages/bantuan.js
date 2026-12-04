// =====================================================================
// Halaman Bantuan — panduan per fitur & tanya jawab, sesuai role.
// Isi statis dari bantuan-isi.js, ditampilkan lewat el()/textContent.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, isi, labelRole } from "../utils.js";
import { PANDUAN, TANYA_JAWAB, untukPeran } from "../bantuan-isi.js";

const KETERANGAN_ROLE = [
  ["operator", "Mengelola pengguna, kategori, lokasi, dan pengaturan sekolah. Bisa melihat semua arsip, mengubah, menghapus, dan memulihkannya."],
  ["kepsek", "Bisa melihat semua arsip termasuk Privat, menambah arsip, membuka Laporan dan Log Aktivitas."],
  ["staf", "Bisa melihat arsip Umum dan menambah arsip. Arsip Privat tidak bisa dibuka."],
];

const sesi = await wajibLogin("bantuan");

if (sesi) {
  pasangLayout(sesi, { halaman: "bantuan", judul: "Bantuan" });

  isi(
    document.getElementById("daftar-panduan"),
    PANDUAN.filter((p) => untukPeran(p, sesi.peran)).map((p) =>
      el("details", { class: "lipat" }, el("summary", { text: p.judul }), el("ol", {}, p.isi.map((t) => el("li", { text: t })))),
    ),
  );

  isi(
    document.getElementById("daftar-tanya"),
    TANYA_JAWAB.filter((t) => untukPeran(t, sesi.peran)).map((t) =>
      el("details", { class: "lipat" }, el("summary", { text: t.tanya }), el("p", { text: t.jawab })),
    ),
  );

  document.getElementById("role-anda").textContent = `Anda masuk sebagai ${labelRole(sesi.peran)}.`;
  isi(
    document.getElementById("daftar-role"),
    KETERANGAN_ROLE.map(([kode, teks]) => [el("dt", { text: labelRole(kode) }), el("dd", { text: teks })]),
  );
}
