// =====================================================================
// Halaman Log Aktivitas (Operator & Kepala Sekolah, hanya lihat)
//
// Tidak ada tombol ubah/hapus: RLS log_aktivitas hanya punya policy
// SELECT, dan log diisi trigger database (Tahap 8).
// Isi kolom `detail` (jsonb) bisa berisi teks dari user (mis. judul
// arsip) — selalu ditampilkan sebagai teks, tidak pernah sebagai HTML.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, isi, ikon, formatAngka, formatWaktu, paginasi, NAMA_PERAN } from "../utils.js";
import { LOG, USERS, cariUser } from "../data-contoh.js";

const PER_HALAMAN = 15;

const AKSI = {
  tambah: { label: "Tambah", kelas: "lencana-hijau" },
  ubah: { label: "Ubah", kelas: "lencana-biru" },
  hapus: { label: "Hapus", kelas: "lencana-rahasia" },
  pulihkan: { label: "Pulihkan", kelas: "lencana-kuning" },
  unduh: { label: "Unduh", kelas: "" },
  login: { label: "Login", kelas: "lencana-abu" },
};

const NAMA_KOLOM = {
  judul: "judul",
  nomor_arsip: "nomor",
  kategori_id: "kategori",
  keterangan: "keterangan",
  lokasi_id: "lokasi fisik",
  rahasia: "sifat",
  file_path: "file",
};

const sesi = wajibLogin("log");

if (sesi) {
  pasangLayout(sesi, { halaman: "log", judul: "Log Aktivitas" });
  mulai();
}

function mulai() {
  const fCari = document.getElementById("f-cari");
  const fAksi = document.getElementById("f-aksi");
  const fUser = document.getElementById("f-user");
  const fDari = document.getElementById("f-dari");
  const fSampai = document.getElementById("f-sampai");
  const tbody = document.getElementById("tabel-log");
  let halaman = 1;

  document.getElementById("wadah-cari").prepend(ikon("cari", 18));
  document.getElementById("tombol-reset").prepend(ikon("reset", 16));

  isi(
    fAksi,
    el("option", { value: "", text: "Semua aksi" }),
    Object.entries(AKSI).map(([k, v]) => el("option", { value: k, text: v.label })),
  );
  isi(
    fUser,
    el("option", { value: "", text: "Semua pengguna" }),
    USERS.map((u) => el("option", { value: u.id, text: u.nama_lengkap })),
  );

  function gambar() {
    const q = fCari.value.trim().toLowerCase();
    const dari = fDari.value;
    const sampai = fSampai.value;

    const hasil = LOG.filter((l) => {
      const tanggal = l.waktu.slice(0, 10);
      if (fAksi.value && l.aksi !== fAksi.value) return false;
      if (fUser.value && l.user_id !== fUser.value) return false;
      if (dari && tanggal < dari) return false;
      if (sampai && tanggal > sampai) return false;
      if (q) {
        const nama = cariUser(l.user_id)?.nama_lengkap ?? "";
        const judul = typeof l.detail?.judul === "string" ? l.detail.judul : "";
        if (!`${nama} ${judul}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const jumlahHalaman = Math.max(1, Math.ceil(hasil.length / PER_HALAMAN));
    halaman = Math.min(halaman, jumlahHalaman);
    const awal = (halaman - 1) * PER_HALAMAN;
    const tampil = hasil.slice(awal, awal + PER_HALAMAN);

    if (tampil.length === 0) {
      isi(tbody, el("tr", {}, el("td", { colspan: 4, class: "kosong", text: "Tidak ada aktivitas yang cocok dengan filter." })));
    } else {
      isi(tbody, tampil.map(baris));
    }

    document.getElementById("info-halaman").textContent = hasil.length
      ? `Menampilkan ${awal + 1}–${awal + tampil.length} dari ${formatAngka(hasil.length)} aktivitas`
      : "0 aktivitas";
    paginasi(document.getElementById("paginasi"), halaman, jumlahHalaman, (ke) => {
      halaman = ke;
      gambar();
    });
  }

  function baris(l) {
    const u = cariUser(l.user_id);
    const aksi = AKSI[l.aksi] ?? { label: l.aksi, kelas: "lencana-abu" };
    return el(
      "tr",
      {},
      el("td", { class: "sel-tanggal", "data-label": "Waktu" }, el("time", { datetime: l.waktu, text: formatWaktu(l.waktu) })),
      el(
        "td",
        { class: "sel-utama", "data-label": "Pengguna" },
        el("span", { class: "sel-judul", text: u?.nama_lengkap ?? "Sistem" }),
        u ? el("span", { class: "sel-sub", text: NAMA_PERAN[u.peran] }) : null,
      ),
      el("td", { class: "sel-nowrap", "data-label": "Aksi" }, el("span", { class: `lencana ${aksi.kelas}`, text: aksi.label })),
      el("td", { "data-label": "Data" }, isiData(l)),
    );
  }

  function isiData(l) {
    if (l.aksi === "login") return el("span", { class: "sel-sub", text: "Masuk ke aplikasi" });

    const judul = typeof l.detail?.judul === "string" ? l.detail.judul : null;
    const kolom = Array.isArray(l.detail?.kolom)
      ? l.detail.kolom.map((k) => NAMA_KOLOM[k] ?? String(k)).join(", ")
      : null;

    return el(
      "div",
      {},
      l.tabel === "arsip" && l.data_id
        ? el("a", { href: `arsip-detail.html?id=${encodeURIComponent(l.data_id)}`, text: judul ?? "Arsip" })
        : el("span", { text: judul ?? l.tabel ?? "—" }),
      kolom ? el("span", { class: "sel-sub", text: `Diubah: ${kolom}` }) : null,
    );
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
  for (const f of [fAksi, fUser, fDari, fSampai]) {
    f.addEventListener("change", () => {
      halaman = 1;
      gambar();
    });
  }
  const form = document.getElementById("filter");
  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("reset", () =>
    setTimeout(() => {
      halaman = 1;
      gambar();
    }),
  );

  gambar();
}
