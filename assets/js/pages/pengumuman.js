// =====================================================================
// Halaman Pengumuman (khusus Master Admin)
//
// * Hak tulis dijaga RLS (hanya peran operator unit sendiri); unit,
//   pembuat, dan waktu diisi trigger database.
// * Pengumuman "Tampil di halaman Masuk" bisa dibaca SIAPA SAJA tanpa
//   login (lewat fungsi pengumuman_login), jadi form memberi peringatan
//   yang tidak bisa disembunyikan.
// * Semua teks lewat el()/textContent. Log dicatat trigger.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { pesanGalat } from "../data.js";
import { TIPE_PENGUMUMAN, kartuPengumuman, sedangBerlaku } from "../pengumuman.js";
import { el, isi, ikon, formatAngka, formatWaktu, konfirmasi, dialogForm, idUnik, tampilanKosong, toast } from "../utils.js";

const KOLOM = "id, judul, isi, tipe, tampil_di_login, aktif, mulai, selesai, dibuat_pada, diubah_pada";

const sesi = await wajibLogin("pengumuman");

if (sesi) {
  pasangLayout(sesi, { halaman: "pengumuman", judul: "Pengumuman" });
  mulai();
}

async function mulai() {
  const tbody = document.getElementById("tabel-pengumuman");
  const info = document.getElementById("info-pengumuman");
  const tombolTambah = document.getElementById("tombol-tambah");
  tombolTambah.prepend(ikon("tambah", 18));
  tombolTambah.addEventListener("click", () => bukaForm(null));

  let daftar = [];

  function barisPesan(isiSel) {
    isi(tbody, el("tr", {}, el("td", { colspan: 6, class: typeof isiSel === "string" ? "kosong" : null }, isiSel)));
  }

  async function muat() {
    barisPesan("Memuat…");
    const { data, error } = await supabase.from("pengumuman").select(KOLOM).order("dibuat_pada", { ascending: false });
    if (error) {
      barisPesan(pesanGalat(error, "Gagal memuat pengumuman. Coba muat ulang halaman."));
      info.textContent = "";
      return;
    }
    daftar = data ?? [];
    gambar();
  }

  function gambar() {
    if (!daftar.length) {
      barisPesan(
        tampilanKosong({
          ikon: "pengumuman",
          judul: "Belum ada pengumuman",
          pesan: "Buat pengumuman untuk memberi tahu semua pengguna, misalnya jadwal libur atau perubahan aturan.",
          aksi: el("button", { type: "button", class: "tombol tombol-primer", on: { click: () => bukaForm(null) } }, ikon("tambah", 18), "Buat pengumuman"),
        }),
      );
      info.textContent = "";
      return;
    }
    isi(tbody, daftar.map(baris));
    const tampil = daftar.filter((p) => sedangBerlaku(p)).length;
    info.textContent = `${formatAngka(daftar.length)} pengumuman · ${formatAngka(tampil)} sedang tampil`;
  }

  function status(p) {
    const sekarang = Date.now();
    if (!p.aktif) return el("span", { class: "lencana lencana-abu", text: "Nonaktif" });
    if (p.mulai && new Date(p.mulai).getTime() > sekarang) return el("span", { class: "lencana lencana-biru", text: "Terjadwal" });
    if (p.selesai && new Date(p.selesai).getTime() <= sekarang) return el("span", { class: "lencana lencana-abu", text: "Berakhir" });
    return el("span", { class: "lencana lencana-hijau", text: "Sedang tampil" });
  }

  function baris(p) {
    const t = TIPE_PENGUMUMAN[p.tipe] ?? TIPE_PENGUMUMAN.info;
    const jadwal = p.mulai || p.selesai ? `${p.mulai ? formatWaktu(p.mulai) : "Sekarang"} – ${p.selesai ? formatWaktu(p.selesai) : "seterusnya"}` : "Tanpa batas waktu";
    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Pengumuman" },
        el("span", { class: "sel-judul", text: p.judul || "(tanpa judul)" }),
        el("span", { class: "sel-sub sel-potong", text: p.isi }),
      ),
      el("td", { class: "sel-nowrap", "data-label": "Tipe", text: t.label }),
      el(
        "td",
        { "data-label": "Tampil di" },
        el(
          "div",
          { class: "tumpuk-lencana" },
          el("span", { class: "lencana lencana-abu", text: "Dashboard" }),
          p.tampil_di_login ? el("span", { class: "lencana lencana-kuning", title: "Bisa dibaca siapa saja tanpa login", text: "Halaman Masuk" }) : null,
        ),
      ),
      el("td", { class: "sel-tanggal", "data-label": "Jadwal", text: jadwal }),
      el("td", { "data-label": "Status" }, status(p)),
      el(
        "td",
        { class: "sel-aksi" },
        el(
          "div",
          { class: "grup-aksi" },
          el("button", { type: "button", class: "tombol-aksi", title: "Ubah pengumuman", "aria-label": `Ubah pengumuman ${p.judul || ""}`.trim(), on: { click: () => bukaForm(p) } }, ikon("edit", 18)),
          el("button", { type: "button", class: "tombol-aksi bahaya", title: "Hapus pengumuman", "aria-label": `Hapus pengumuman ${p.judul || ""}`.trim(), on: { click: () => hapus(p) } }, ikon("sampah", 18)),
        ),
      ),
    );
  }

  // -------------------------------------------------------------------
  async function bukaForm(lama) {
    const f = bidangForm(lama);
    const ok = await dialogForm({
      judul: lama ? "Ubah pengumuman" : "Buat pengumuman",
      isi: f.isi,
      tombol: lama ? "Simpan perubahan" : "Simpan",
      saatKirim: async () => {
        const nilai = f.nilai();
        if (typeof nilai === "string") return nilai;
        const q = lama
          ? supabase.from("pengumuman").update(nilai).eq("id", lama.id).select("id")
          : supabase.from("pengumuman").insert(nilai).select("id");
        const { data, error } = await q;
        if (error) return pesanGalat(error, "Pengumuman gagal disimpan. Coba lagi.");
        if (!data?.length) return "Anda tidak punya hak mengubah pengumuman ini.";
        return null;
      },
    });
    if (ok) {
      toast(lama ? "Perubahan pengumuman berhasil disimpan." : "Pengumuman berhasil dibuat.", "sukses");
      muat();
    }
  }

  async function hapus(p) {
    const ya = await konfirmasi({
      judul: "Hapus pengumuman?",
      pesan: el("p", {}, "Pengumuman ", el("strong", { text: `“${p.judul || p.isi.slice(0, 60)}”` }), " akan dihapus dan tidak tampil lagi. Tindakan ini tidak bisa dibatalkan."),
      tombol: "Hapus",
      bahaya: true,
    });
    if (!ya) return;
    const { data, error } = await supabase.from("pengumuman").delete().eq("id", p.id).select("id");
    if (error || !data?.length) {
      toast(error ? pesanGalat(error, "Pengumuman gagal dihapus.") : "Pengumuman tidak ditemukan atau Anda tidak berhak menghapusnya.", "bahaya");
      return;
    }
    toast("Pengumuman berhasil dihapus.", "sukses");
    muat();
  }

  muat();
}

// ---------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------

/** "2026-12-04T08:30" (waktu lokal) dari ISO, untuk <input type=datetime-local>. */
function keInputWaktu(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const dua = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}T${dua(d.getHours())}:${dua(d.getMinutes())}`;
}

function dariInputWaktu(teks) {
  if (!teks) return null;
  const d = new Date(teks);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function bidangForm(lama) {
  const id = (n) => idUnik(`pg-${n}`);
  const bungkus = (label, input, { wajib = false, bantuan = null } = {}) =>
    el(
      "div",
      { class: "bidang" },
      el("label", { class: `bidang-label${wajib ? " wajib" : ""}`, for: input.id, text: label }),
      input,
      bantuan ? el("p", { class: "bidang-bantuan", text: bantuan }) : null,
    );

  const judul = el("input", { id: id("judul"), maxlength: 100, value: lama?.judul ?? "", placeholder: "Contoh: Libur semester" });
  const teks = el("textarea", { id: id("isi"), maxlength: 500, rows: 4, required: true });
  teks.value = lama?.isi ?? "";
  const hitung = el("span", { class: "hitung-karakter" });
  const perbaruiHitung = () => (hitung.textContent = `${teks.value.length}/500`);
  teks.addEventListener("input", perbaruiHitung);
  perbaruiHitung();

  const tipe = el(
    "select",
    { id: id("tipe") },
    Object.entries(TIPE_PENGUMUMAN).map(([k, v]) => el("option", { value: k, text: v.label, selected: (lama?.tipe ?? "info") === k })),
  );

  const mulai = el("input", { id: id("mulai"), type: "datetime-local", value: keInputWaktu(lama?.mulai) });
  const selesai = el("input", { id: id("selesai"), type: "datetime-local", value: keInputWaktu(lama?.selesai) });

  const login = el("input", { type: "checkbox", checked: lama?.tampil_di_login ?? false });
  const aktif = el("input", { type: "checkbox", checked: lama?.aktif ?? true });

  // Peringatan selalu terlihat; makin menonjol saat "halaman Masuk" dicentang
  const peringatan = el(
    "div",
    { class: "peringatan peringatan-kuning", role: "note" },
    ikon("peringatan", 18),
    el("span", {}, el("strong", { text: "Perhatian: " }), "Pengumuman di halaman login dapat dibaca siapa saja. Jangan menulis informasi rahasia."),
  );
  const aturPeringatan = () => peringatan.classList.toggle("peringatan-bahaya", login.checked);
  login.addEventListener("change", aturPeringatan);
  aturPeringatan();

  // Pratinjau langsung
  const wadahPratinjau = el("div", { class: "pratinjau-pengumuman" });
  const perbaruiPratinjau = () =>
    isi(wadahPratinjau, kartuPengumuman({ judul: judul.value.trim(), isi: teks.value.trim() || "Isi pengumuman tampil di sini.", tipe: tipe.value }));
  for (const x of [judul, teks, tipe]) x.addEventListener("input", perbaruiPratinjau);
  perbaruiPratinjau();

  const isiForm = [
    bungkus("Judul", judul, { bantuan: "Boleh dikosongkan." }),
    el(
      "div",
      { class: "bidang" },
      el("label", { class: "bidang-label wajib", for: teks.id }, "Isi pengumuman ", hitung),
      teks,
    ),
    bungkus("Tipe", tipe, { bantuan: "Info untuk kabar biasa, Peringatan untuk hal penting, Pembaruan untuk perubahan aplikasi." }),
    el(
      "div",
      { class: "baris-bidang" },
      bungkus("Mulai tampil", mulai, { bantuan: "Kosongkan untuk langsung tampil." }),
      bungkus("Berhenti tampil", selesai, { bantuan: "Kosongkan bila tanpa batas." }),
    ),
    el("label", { class: "centang-baris" }, aktif, el("span", { text: "Aktif (tampil sesuai jadwal)" })),
    el("label", { class: "centang-baris" }, login, el("span", { text: "Tampilkan juga di halaman Masuk" })),
    peringatan,
    el("p", { class: "bidang-label", text: "Pratinjau" }),
    wadahPratinjau,
  ];

  return {
    isi: isiForm,
    nilai() {
      const isiTeks = teks.value.trim();
      if (!isiTeks) return "Isi pengumuman wajib diisi.";
      if (isiTeks.length > 500) return "Isi pengumuman maksimal 500 karakter.";
      const m = dariInputWaktu(mulai.value);
      const s = dariInputWaktu(selesai.value);
      if (m === undefined || s === undefined) return "Format tanggal tidak valid.";
      if (m && s && new Date(s) <= new Date(m)) return "Waktu berhenti tampil harus setelah waktu mulai.";
      return {
        judul: judul.value.trim() || null,
        isi: isiTeks,
        tipe: tipe.value,
        tampil_di_login: login.checked,
        aktif: aktif.checked,
        mulai: m,
        selesai: s,
      };
    },
  };
}
