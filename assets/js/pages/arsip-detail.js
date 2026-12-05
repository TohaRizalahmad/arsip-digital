// =====================================================================
// Halaman Detail Arsip
//
// * Data diambil dengan query ber-RLS; bila kosong, pesannya SAMA untuk
//   "tidak ada" dan "tidak boleh" (tidak membocorkan arsip Rahasia).
// * Pratinjau & unduh lewat Edge Function `unduh` (Tahap 7c): signed
//   URL berumur pendek + tercatat di Log. Browser tidak membuat link.
// * Riwayat dari log_aktivitas (RLS: hanya Operator & Kepala Sekolah).
// =====================================================================

import { wajibLogin, bisaUbahArsip, bisaHapusArsip } from "../auth.js";
import { pasangLayout, pasangBantuan } from "../layout.js";
import { judulTab } from "../identitas.js";
import { supabase, panggilFungsi, ORIGIN_SUPABASE } from "../supabase.js";
import { NAMA_TIPE, ambilKategori, ambilLokasi, kalimatAksi, labelLokasi, petaKategori, pesanGalat, pindahkanKeSampah } from "../data.js";
import { el, isi, ikon, formatTanggal, formatUkuran, formatWaktu, konfirmasi, simpanPesanKilat, toast, labelRole, lencanaSifat, tampilanKosong } from "../utils.js";

const BISA_PRATINJAU = ["application/pdf", "image/jpeg", "image/png"];
// Sama dengan BERLAKU_DETIK di Edge Function `unduh`
const UMUR_LINK_MS = 60_000;

const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sesi = await wajibLogin("arsip-detail");

if (sesi) {
  pasangLayout(sesi, { halaman: "arsip", judul: "Detail Arsip" });
  mulai(sesi);
}

async function mulai(sesi) {
  const konten = document.getElementById("konten");
  const id = new URLSearchParams(location.search).get("id") ?? "";

  const tidakDitemukan = (judul = "Arsip tidak ditemukan", teks = "Arsip ini tidak ada, sudah dihapus, atau Anda tidak punya akses untuk membukanya.") =>
    konten.replaceChildren(
      el(
        "div",
        { class: "kartu" },
        tampilanKosong({
          ikon: "kunci",
          judul,
          pesan: teks,
          aksi: el("a", { class: "tombol tombol-sekunder", href: "arsip.html" }, ikon("kembali", 18), "Kembali ke Data Arsip"),
        }),
      ),
    );

  if (!POLA_UUID.test(id)) return tidakDitemukan();

  // Operator juga bisa membuka arsip di Tempat Sampah (diatur RLS)
  let a;
  let kategori;
  let lokasi;
  try {
    const [hasil, k, l] = await Promise.all([
      supabase
        .from("arsip")
        .select("id, nomor_arsip, judul, kategori_id, tanggal_dokumen, tahun, asal_tujuan, keterangan, rahasia, lokasi_id, file_path, file_nama, file_ukuran, file_tipe, dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada, dihapus_pada, dihapus_oleh")
        .eq("id", id)
        .maybeSingle(),
      ambilKategori(),
      ambilLokasi(),
    ]);
    if (hasil.error) throw hasil.error;
    a = hasil.data;
    kategori = k;
    lokasi = l;
  } catch (err) {
    return tidakDitemukan("Gagal memuat arsip", pesanGalat(err, "Coba muat ulang halaman."));
  }
  if (!a) return tidakDitemukan();

  const bolehRiwayat = sesi.peran === "operator" || sesi.peran === "kepsek";
  const nama = await ambilNama([a.dibuat_oleh, a.diubah_oleh, a.dihapus_oleh]);

  document.title = judulTab(a.judul, sesi.unit_nama);
  const kat = petaKategori(kategori);
  const k = kat.cari(a.kategori_id);
  const utama = kat.utama(a.kategori_id);
  const lok = lokasi.find((x) => x.id === a.lokasi_id) ?? null;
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
        lencanaSifat(a.rahasia),
        utama ? el("span", { class: "lencana", text: utama.nama }) : null,
        diSampah ? el("span", { class: "lencana lencana-kuning", text: "Di Tempat Sampah" }) : null,
      ),
    ),
    el(
      "div",
      { class: "aksi-kepala" },
      a.file_path
        ? el("button", { class: "tombol tombol-primer", type: "button", on: { click: (e) => unduh(e.currentTarget) } }, ikon("unduh", 18), "Unduh")
        : null,
      bisaUbahArsip(a, sesi) && !diSampah
        ? el("a", { class: "tombol tombol-sekunder", href: `arsip-form.html?id=${encodeURIComponent(a.id)}` }, ikon("edit", 18), "Edit")
        : null,
      bisaHapusArsip(sesi) && !diSampah
        ? el("button", { class: "tombol tombol-sekunder", type: "button", on: { click: () => hapus(a) } }, ikon("sampah", 18), "Hapus")
        : null,
    ),
  );

  // --- Pratinjau (dimuat setelah diklik: setiap pembukaan file tercatat di Log) ---
  const bisaPratinjau = a.file_path && BISA_PRATINJAU.includes(a.file_tipe);
  const tombolPratinjau = bisaPratinjau
    ? el("button", { class: "tombol tombol-sekunder", type: "button", on: { click: () => tampilkanPratinjau() } }, ikon("mata", 18), "Tampilkan pratinjau")
    : null;
  const pesanPratinjau = el("span", {
    class: "catatan-kecil",
    text: !a.file_path
      ? "Arsip ini tidak punya file."
      : bisaPratinjau
        ? "Demi keamanan, setiap kali file dilihat atau diunduh akan tercatat di Riwayat."
        : "Pratinjau tidak tersedia untuk dokumen Word. Gunakan tombol Unduh.",
  });
  const wadahPratinjau = el(
    "div",
    { class: "pratinjau" },
    el("span", { class: "ikon-besar" }, ikon("file", 32)),
    el("strong", { text: a.file_nama ?? "Tidak ada file" }),
    el("span", { text: `${NAMA_TIPE[a.file_tipe] ?? "File"} · ${formatUkuran(a.file_ukuran)}` }),
    tombolPratinjau,
    pesanPratinjau,
  );
  const pratinjau = el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-pratinjau" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-pratinjau", text: "Pratinjau file" })),
    wadahPratinjau,
  );

  // --- Informasi ---
  const info = [
    ["Nomor arsip", a.nomor_arsip ?? "—"],
    ["Kategori", utama?.nama ?? "—"],
    ["Sub-kategori", k?.induk_id ? k.nama : "—"],
    ["Tanggal dokumen", formatTanggal(a.tanggal_dokumen)],
    ["Tahun", String(a.tahun)],
    ["Asal / tujuan", a.asal_tujuan ?? "—"],
    ["Lokasi fisik", lok ? `${labelLokasi(lok)}${lok.keterangan ? ` (${lok.keterangan})` : ""}` : "—"],
    ["Keterangan", a.keterangan ?? "—"],
    ["Dibuat oleh", `${nama.get(a.dibuat_oleh)?.nama_lengkap ?? "—"} · ${formatTanggal(a.dibuat_pada)}`],
    ["Terakhir diubah", a.diubah_pada ? `${nama.get(a.diubah_oleh)?.nama_lengkap ?? "—"} · ${formatTanggal(a.diubah_pada)}` : "—"],
  ];
  if (diSampah) info.push(["Dihapus", `${nama.get(a.dihapus_oleh)?.nama_lengkap ?? "—"} · ${formatTanggal(a.dihapus_pada)}`]);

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
  // Dimuat SETELAH isi utama tampil; sementara itu kerangka loading.
  let kartuRiwayat = null;
  if (bolehRiwayat) {
    const kerangka = el("span", { class: "kerangka", "aria-hidden": "true" });
    kartuRiwayat = el(
      "section",
      { class: "kartu", "aria-labelledby": "judul-riwayat", "aria-busy": "true" },
      el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-riwayat", text: "Riwayat" })),
      kerangka,
    );
    ambilRiwayat(a.id).then((riwayat) => {
      kartuRiwayat.removeAttribute("aria-busy");
      kerangka.replaceWith(isiRiwayat(riwayat));
    });
  }

  konten.replaceChildren(
    kepala,
    el("div", { class: "tata-detail" }, el("div", {}, pratinjau), el("div", {}, kartuInfo, kartuRiwayat)),
  );
  pasangBantuan("arsip-detail", sesi.peran);

  /** Minta link sementara ke Edge Function `unduh`. Melempar Error berpesan aman. */
  async function mintaLink(mode) {
    const hasil = await panggilFungsi("unduh", { id: a.id, mode });
    let url;
    try {
      url = new URL(hasil?.url);
    } catch {
      throw new Error("File tidak bisa dibuka. Coba lagi.");
    }
    if (url.origin !== ORIGIN_SUPABASE) throw new Error("File tidak bisa dibuka. Coba lagi.");
    return url.href;
  }

  async function unduh(tombol) {
    tombol.disabled = true;
    try {
      const url = await mintaLink("unduh");
      // Link memakai ?download=..., jadi browser mengunduh tanpa meninggalkan halaman
      location.assign(url);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengunduh file.", "bahaya");
    } finally {
      setTimeout(() => (tombol.disabled = false), 1500);
    }
  }

  let timerLink = null;

  /** @param {HTMLButtonElement} tombol tombol yang diklik (awal atau "Muat ulang") */
  async function tampilkanPratinjau(tombol = tombolPratinjau) {
    const isiAwal = [...tombol.childNodes];
    tombol.disabled = true;
    tombol.textContent = "Memuat…";
    let url;
    try {
      url = await mintaLink("pratinjau");
    } catch (err) {
      tombol.disabled = false;
      isi(tombol, isiAwal);
      toast(err instanceof Error ? err.message : "Gagal memuat pratinjau.", "bahaya");
      return;
    }
    clearTimeout(timerLink);
    // Isi file tampil dari domain Supabase (beda origin dengan aplikasi),
    // jadi isi file tidak bisa membaca sesi login di halaman ini.
    const media =
      a.file_tipe === "application/pdf"
        ? el("iframe", { class: "pratinjau-media pratinjau-pdf", src: url, title: `Pratinjau ${a.file_nama ?? "file"}`, referrerpolicy: "no-referrer" })
        : el("img", { class: "pratinjau-media pratinjau-gambar", src: url, alt: `Pratinjau ${a.file_nama ?? "gambar arsip"}`, referrerpolicy: "no-referrer" });
    wadahPratinjau.classList.add("pratinjau-terbuka");
    isi(wadahPratinjau, media, a.file_tipe === "application/pdf" ? barCadangan(url) : null);
  }

  /**
   * Cadangan bila PDF tidak tampil di dalam halaman (pengaturan browser,
   * dsb.): buka link yang SAMA di tab baru, jadi tidak menambah catatan
   * Log. Link hanya berlaku 60 detik; setelah itu diganti tombol yang
   * meminta link baru (tercatat lagi sebagai pratinjau).
   */
  function barCadangan(url) {
    const tautan = el(
      "a",
      { class: "tombol tombol-sekunder tombol-kecil", href: url, target: "_blank", rel: "noopener noreferrer", referrerpolicy: "no-referrer" },
      ikon("tab-baru", 16),
      "Buka di tab baru",
    );
    const catatan = el("span", { class: "catatan-kecil", text: "PDF tidak tampil? Buka di tab baru (link berlaku 1 menit)." });
    const bar = el("div", { class: "pratinjau-cadangan" }, catatan, tautan);

    timerLink = setTimeout(() => {
      const muatUlang = el(
        "button",
        { class: "tombol tombol-sekunder tombol-kecil", type: "button", on: { click: () => tampilkanPratinjau(muatUlang) } },
        ikon("reset", 16),
        "Muat ulang pratinjau",
      );
      catatan.textContent = "Link pratinjau sudah kedaluwarsa. Muat ulang untuk membuka di tab baru.";
      tautan.replaceWith(muatUlang);
    }, UMUR_LINK_MS - 5_000);
    return bar;
  }

  async function hapus(arsip) {
    const ya = await konfirmasi({
      judul: "Hapus arsip?",
      pesan: el(
        "p",
        {},
        "Arsip ",
        el("strong", { text: `“${arsip.judul}”` }),
        " akan dipindahkan ke Tempat Sampah. Master Admin masih bisa memulihkannya.",
      ),
      tombol: "Pindahkan ke Tempat Sampah",
      bahaya: true,
    });
    if (!ya) return;
    const salah = await pindahkanKeSampah(arsip.id);
    if (salah) {
      toast(salah, "bahaya");
      return;
    }
    simpanPesanKilat("Arsip dipindahkan ke Tempat Sampah.");
    location.assign("arsip.html");
  }
}

/** Isi kartu Riwayat. */
function isiRiwayat(riwayat) {
  return riwayat.length
    ? el(
        "ol",
        { class: "linimasa" },
        riwayat.map((l) => {
          const u = l.pengguna;
          return el(
            "li",
            {},
            el("strong", { text: u?.nama_lengkap ?? "Sistem" }),
            ` ${kalimatAksi(l)}`,
            u ? el("span", { class: "sel-sub", text: labelRole(u.peran) }) : null,
            el("time", { datetime: l.waktu, text: formatWaktu(l.waktu) }),
          );
        }),
      )
    : el("p", { class: "kosong", text: "Belum ada riwayat untuk arsip ini." });
}

/** Nama & peran pengguna (profil satu unit terbaca lewat RLS). */
async function ambilNama(ids) {
  const unik = [...new Set(ids.filter(Boolean))];
  if (!unik.length) return new Map();
  const { data, error } = await supabase.from("profiles").select("id, nama_lengkap, peran").in("id", unik);
  if (error) console.error(error);
  return new Map((data ?? []).map((p) => [p.id, p]));
}

async function ambilRiwayat(id) {
  const { data, error } = await supabase
    .from("log_aktivitas")
    .select("id, user_id, aksi, detail, waktu")
    .eq("tabel", "arsip")
    .eq("data_id", id)
    .order("waktu", { ascending: false })
    .limit(30);
  if (error) {
    console.error(error);
    return [];
  }
  const nama = await ambilNama(data.map((l) => l.user_id));
  return data.map((l) => ({ ...l, pengguna: nama.get(l.user_id) ?? null }));
}
