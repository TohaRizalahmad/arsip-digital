// =====================================================================
// Halaman Detail Arsip
//
// TAHAP 7–8:
//   * Data diambil dengan query ber-RLS; bila kosong, tampilkan pesan
//     yang SAMA untuk "tidak ada" dan "tidak boleh".
//   * Pratinjau & unduh lewat Edge Function `unduh-arsip` (signed URL
//     berumur pendek + tercatat di Log). PDF ditampilkan di <iframe
//     sandbox>, gambar di <img>, DOCX hanya bisa diunduh.
//   * Riwayat dari tabel log_aktivitas (hanya terlihat oleh Operator &
//     Kepala Sekolah sesuai RLS).
// =====================================================================

import { wajibLogin, bisaUbahArsip, bisaHapusArsip } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, ikon, formatTanggal, formatUkuran, formatWaktu, konfirmasi, simpanPesanKilat, toast, NAMA_PERAN } from "../utils.js";
import { LOG, arsipTerlihat, cariKategori, cariLokasi, cariUser, kategoriUtama, labelLokasi } from "../data-contoh.js";

const NAMA_TIPE = {
  "application/pdf": "PDF",
  "image/jpeg": "Gambar JPG",
  "image/png": "Gambar PNG",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Dokumen Word (DOCX)",
};

const NAMA_AKSI = {
  tambah: "menambahkan arsip",
  ubah: "mengubah data arsip",
  hapus: "memindahkan ke Tempat Sampah",
  pulihkan: "memulihkan arsip",
  unduh: "mengunduh file",
};

const sesi = wajibLogin("arsip-detail");

if (sesi) {
  pasangLayout(sesi, { halaman: "arsip", judul: "Detail Arsip" });
  mulai(sesi);
}

function mulai(sesi) {
  const konten = document.getElementById("konten");
  const id = new URLSearchParams(location.search).get("id");

  // Operator juga bisa membuka detail arsip di Tempat Sampah
  const a = arsipTerlihat(sesi.peran).find((x) => x.id === id) ?? null;

  if (!a) {
    konten.replaceChildren(
      el(
        "div",
        { class: "kartu kosong-besar" },
        el("span", { class: "ikon-besar" }, ikon("kunci", 28)),
        el("h2", { text: "Arsip tidak ditemukan" }),
        el("p", { text: "Arsip ini tidak ada, sudah dihapus, atau Anda tidak punya akses untuk membukanya." }),
        el("a", { class: "tombol tombol-sekunder", href: "arsip.html" }, ikon("kembali", 18), "Kembali ke Data Arsip"),
      ),
    );
    return;
  }

  document.title = `${a.judul} · Arsip Digital`;
  const kategori = cariKategori(a.kategori_id);
  const utama = kategoriUtama(a.kategori_id);
  const pembuat = cariUser(a.dibuat_oleh);
  const pengubah = a.diubah_oleh ? cariUser(a.diubah_oleh) : null;
  const lokasi = cariLokasi(a.lokasi_id);
  const diSampah = a.dihapus_pada !== null;

  // --- Kepala halaman ---
  const kepala = el(
    "div",
    { class: "kepala-halaman" },
    el(
      "div",
      {},
      el("a", { href: "arsip.html", class: "remah" }, "← Data Arsip"),
      el("h1", { text: a.judul }),
      el(
        "div",
        { class: "judul-detail" },
        a.rahasia
          ? el("span", { class: "lencana lencana-rahasia" }, ikon("kunci", 12), "Rahasia")
          : el("span", { class: "lencana lencana-abu", text: "Biasa" }),
        utama ? el("span", { class: "lencana", text: utama.nama }) : null,
        diSampah ? el("span", { class: "lencana lencana-kuning", text: "Di Tempat Sampah" }) : null,
      ),
    ),
    el(
      "div",
      { class: "aksi-kepala" },
      el("button", { class: "tombol tombol-primer", type: "button", on: { click: () => unduh(a) } }, ikon("unduh", 18), "Unduh"),
      bisaUbahArsip(a, sesi) && !diSampah
        ? el("a", { class: "tombol tombol-sekunder", href: `arsip-form.html?id=${encodeURIComponent(a.id)}` }, ikon("edit", 18), "Edit")
        : null,
      bisaHapusArsip(sesi) && !diSampah
        ? el("button", { class: "tombol tombol-sekunder", type: "button", on: { click: () => hapus(a) } }, ikon("sampah", 18), "Hapus")
        : null,
    ),
  );

  // --- Pratinjau ---
  const pratinjau = el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-pratinjau" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-pratinjau", text: "Pratinjau file" })),
    el(
      "div",
      { class: "pratinjau" },
      el("span", { class: "ikon-besar" }, ikon("file", 32)),
      el("strong", { text: a.file_nama ?? "Tidak ada file" }),
      el("span", { text: `${NAMA_TIPE[a.file_tipe] ?? "File"} · ${formatUkuran(a.file_ukuran)}` }),
      el("span", { text: "Mode demo: pratinjau file akan tampil setelah tersambung ke Supabase (Tahap 7)." }),
    ),
  );

  // --- Informasi ---
  const info = [
    ["Nomor arsip", a.nomor_arsip ?? "—"],
    ["Kategori", utama?.nama ?? "—"],
    ["Sub-kategori", kategori?.induk_id ? kategori.nama : "—"],
    ["Tanggal dokumen", formatTanggal(a.tanggal_dokumen)],
    ["Tahun", String(a.tahun)],
    ["Asal / tujuan", a.asal_tujuan ?? "—"],
    ["Lokasi fisik", lokasi ? `${labelLokasi(lokasi)}${lokasi.keterangan ? ` (${lokasi.keterangan})` : ""}` : "—"],
    ["Keterangan", a.keterangan ?? "—"],
    ["Dibuat oleh", `${pembuat?.nama_lengkap ?? "—"} · ${formatTanggal(a.dibuat_pada)}`],
    ["Terakhir diubah", pengubah ? `${pengubah.nama_lengkap} · ${formatTanggal(a.diubah_pada)}` : "—"],
  ];
  if (diSampah) info.push(["Dihapus", `${cariUser(a.dihapus_oleh)?.nama_lengkap ?? "—"} · ${formatTanggal(a.dihapus_pada)}`]);

  const kartuInfo = el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-info" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-info", text: "Informasi arsip" })),
    el(
      "dl",
      { class: "info-daftar" },
      info.map(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })]),
    ),
  );

  // --- Riwayat (Log hanya untuk Operator & Kepsek, sesuai RLS log_aktivitas) ---
  let kartuRiwayat = null;
  if (sesi.peran === "operator" || sesi.peran === "kepsek") {
    const riwayat = LOG.filter((l) => l.tabel === "arsip" && l.data_id === a.id);
    kartuRiwayat = el(
      "section",
      { class: "kartu", "aria-labelledby": "judul-riwayat" },
      el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-riwayat", text: "Riwayat" })),
      riwayat.length
        ? el(
            "ol",
            { class: "linimasa" },
            riwayat.map((l) => {
              const u = cariUser(l.user_id);
              return el(
                "li",
                {},
                el("strong", { text: u?.nama_lengkap ?? "Sistem" }),
                ` ${NAMA_AKSI[l.aksi] ?? l.aksi}`,
                u ? el("span", { class: "sel-sub", text: NAMA_PERAN[u.peran] }) : null,
                el("time", { datetime: l.waktu, text: formatWaktu(l.waktu) }),
              );
            }),
          )
        : el("p", { class: "kosong", text: "Belum ada riwayat." }),
    );
  }

  konten.replaceChildren(
    kepala,
    el("div", { class: "tata-detail" }, el("div", {}, pratinjau), el("div", {}, kartuInfo, kartuRiwayat)),
  );

  async function unduh(arsip) {
    // MODE DEMO. Tahap 7: panggil Edge Function unduh-arsip.
    toast(`Demo: “${arsip.file_nama}” akan diunduh lewat link sementara (Tahap 7).`);
  }

  async function hapus(arsip) {
    const ya = await konfirmasi({
      judul: "Hapus arsip?",
      pesan: el(
        "p",
        {},
        "Arsip ",
        el("strong", { text: `“${arsip.judul}”` }),
        " akan dipindahkan ke Tempat Sampah. Operator masih bisa memulihkannya.",
      ),
      tombol: "Pindahkan ke Tempat Sampah",
      bahaya: true,
    });
    if (!ya) return;
    simpanPesanKilat("Arsip dipindahkan ke Tempat Sampah (demo).");
    location.assign("arsip.html");
  }
}
