// =====================================================================
// Halaman Dashboard (semua peran)
//   * Jumlah & daftar arsip dari query ber-RLS: tiap peran hanya
//     menghitung arsip yang boleh ia lihat (Staf tanpa Rahasia, Tempat
//     Sampah tidak dihitung).
//   * Kuota dari fungsi ringkasan_penyimpanan() (08-dashboard.sql) yang
//     hanya mengembalikan total unit, tanpa rincian arsip.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { daftarPengumuman, sedangBerlaku } from "../pengumuman.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { KUOTA_STORAGE, ambilKategori, ambilRingkasanPenyimpanan, ambilSemua, petaKategori, pesanGalat } from "../data.js";
import { el, ikon, kartuStatistik, formatAngka, formatTanggal, formatTanggalPanjang, formatUkuran, lencanaSifat, tampilanKosong } from "../utils.js";
const sesi = await wajibLogin("dashboard");

if (sesi) {
  pasangLayout(sesi, { halaman: "dashboard", judul: "Dashboard" });
  tampilkan(sesi);
}

async function tampilkan(sesi) {
  const namaDepan = sesi.nama_lengkap.split(" ")[0];
  document.getElementById("sapaan").textContent = `Selamat datang, ${namaDepan}`;
  document.getElementById("tanggal-hari-ini").textContent = formatTanggalPanjang();
  document.getElementById("tombol-tambah").prepend(ikon("tambah", 18));

  if (new URLSearchParams(location.search).has("ditolak")) {
    document.getElementById("pesan-ditolak").hidden = false;
    history.replaceState(null, "", "dashboard.html");
  }

  const tahunIni = new Date().getFullYear();
  const statistik = document.getElementById("statistik");
  const daftarKategori = document.getElementById("daftar-kategori");
  const tbody = document.getElementById("tabel-terbaru");
  // Kerangka loading selama data utama dimuat
  statistik.replaceChildren(...Array.from({ length: 4 }, kartuKerangka));
  daftarKategori.replaceChildren(...Array.from({ length: 4 }, () => el("li", { "aria-hidden": "true" }, kerangka("60%"), kerangka("100%", 8))));
  tbody.replaceChildren(...Array.from({ length: 4 }, () => el("tr", { "aria-hidden": "true" }, el("td", { colspan: 4 }, kerangka("100%")))));
  statistik.setAttribute("aria-busy", "true");

  // Hanya arsip yang boleh dilihat peran ini (RLS), dan bukan di Tempat Sampah
  let arsip;
  let daftarKat;
  let terbaru;
  try {
    [arsip, daftarKat, terbaru] = await Promise.all([
      ambilSemua(() => supabase.from("arsip").select("id, kategori_id, tahun, rahasia").is("dihapus_pada", null).order("id")),
      ambilKategori(),
      supabase
        .from("arsip")
        .select("id, judul, nomor_arsip, kategori_id, tanggal_dokumen, rahasia")
        .is("dihapus_pada", null)
        .order("dibuat_pada", { ascending: false })
        .limit(6)
        .then(({ data, error }) => {
          if (error) throw error;
          return data;
        }),
    ]);
  } catch (err) {
    const pesan = pesanGalat(err, "Gagal memuat ringkasan arsip.");
    statistik.removeAttribute("aria-busy");
    statistik.replaceChildren(el("div", { class: "peringatan peringatan-bahaya", role: "alert" }, ikon("peringatan", 18), el("span", { text: pesan })));
    daftarKategori.replaceChildren();
    tbody.replaceChildren(el("tr", {}, el("td", { colspan: 4, class: "kosong", text: pesan })));
    return;
  }
  const kat = petaKategori(daftarKat);
  const kategoriUtama = (id) => kat.utama(id);

  // --- Kartu statistik ---
  const kartu = [
    { ikon: "arsip", warna: "biru", label: "Total arsip", angka: formatAngka(arsip.length), ket: "Arsip yang bisa Anda akses" },
    {
      ikon: "kalender",
      warna: "ungu",
      label: `Arsip tahun ${tahunIni}`,
      angka: formatAngka(arsip.filter((a) => a.tahun === tahunIni).length),
      ket: "Berdasarkan tahun dokumen",
    },
    sesi.peran === "staf"
      ? {
          ikon: "kategori",
          warna: "hijau",
          label: "Kategori aktif",
          angka: formatAngka(daftarKat.filter((k) => k.induk_id === null && k.aktif).length),
          ket: "Kategori utama",
        }
      : {
          ikon: "rahasia",
          warna: "merah",
          label: "Arsip rahasia",
          angka: formatAngka(arsip.filter((a) => a.rahasia).length),
          ket: "Tidak terlihat oleh Staf",
        },
  ];

  const wadahKuota = kartuKerangka();
  statistik.replaceChildren(...kartu.map(kartuStatistik), wadahKuota);
  statistik.removeAttribute("aria-busy");

  // --- Per kategori utama ---
  const hitung = new Map();
  for (const a of arsip) {
    const k = kategoriUtama(a.kategori_id);
    if (k) hitung.set(k.id, (hitung.get(k.id) ?? 0) + 1);
  }
  // Kategori nonaktif hanya tampil bila masih punya arsip
  const urut = daftarKat
    .filter((k) => k.induk_id === null && (k.aktif || hitung.has(k.id)))
    .map((k) => ({ nama: k.nama, jumlah: hitung.get(k.id) ?? 0 }))
    .sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama, "id"));
  const maks = Math.max(1, ...urut.map((k) => k.jumlah));

  daftarKategori.replaceChildren(
    ...urut.map((k) => {
      const isi = el("div", { class: "batang-isi" });
      isi.style.width = `${(k.jumlah / maks) * 100}%`;
      return el(
        "li",
        {},
        el("div", { class: "baris-label" }, el("span", { text: k.nama }), el("span", { text: formatAngka(k.jumlah) })),
        el("div", { class: "batang", role: "presentation" }, isi),
      );
    }),
  );

  if (!urut.length) daftarKategori.replaceChildren(el("li", { class: "kosong", text: "Belum ada kategori." }));

  // --- Arsip terbaru ---
  if (terbaru.length === 0) {
    tbody.replaceChildren(
      el(
        "tr",
        {},
        el(
          "td",
          { colspan: 4 },
          tampilanKosong({
            judul: "Belum ada arsip",
            pesan: "Simpan dokumen pertama Anda lewat tombol Tambah Arsip.",
            aksi: el("a", { class: "tombol tombol-primer", href: "arsip-form.html" }, ikon("tambah", 18), "Tambah Arsip"),
          }),
        ),
      ),
    );
  } else {
    tbody.replaceChildren(...terbaru.map((a) => barisArsip(a, kat)));
  }

  // --- Data pelengkap: dimuat SETELAH konten utama tampil ---
  // Kuota terpisah: bila fungsinya gagal, bagian lain tetap tampil
  ambilRingkasanPenyimpanan()
    .catch((err) => {
      console.error(err);
      return null;
    })
    .then((hasil) => wadahKuota.replaceWith(kartuKuota(hasil)));
  muatPengumuman();
}

/** Kerangka satu kartu statistik (dipakai selama memuat). */
function kartuKerangka() {
  return el(
    "div",
    { class: "kartu statistik", "aria-hidden": "true" },
    el("span", { class: "statistik-ikon kerangka" }),
    el("div", { class: "statistik-isi" }, kerangka("70%"), kerangka("45%", 24), kerangka("85%")),
  );
}

/** Satu batang kerangka. */
function kerangka(lebar, tinggi = 14) {
  const b = el("span", { class: "kerangka" });
  b.style.width = lebar;
  b.style.height = `${tinggi}px`;
  b.style.marginBottom = "8px";
  return b;
}

/** Pengumuman aktif unit ini (maks. 3). Gagal dimuat -> tidak tampil. */
async function muatPengumuman() {
  const { data, error } = await supabase
    .from("pengumuman")
    .select("id, judul, isi, tipe, aktif, mulai, selesai")
    .eq("aktif", true)
    .order("dibuat_pada", { ascending: false })
    .limit(20);
  if (error) {
    console.error(error);
    return;
  }
  const berlaku = (data ?? []).filter((p) => sedangBerlaku(p)).slice(0, 3);
  const daftar = daftarPengumuman(berlaku);
  if (daftar) document.getElementById("wadah-pengumuman").replaceChildren(daftar);
}

function kartuKuota(ringkasan) {
  // Kuota dihitung dari SEMUA file unit (termasuk Rahasia & Tempat Sampah),
  // karena semuanya memakai ruang Storage. Angka dari fungsi database.
  if (!ringkasan) {
    return kartuStatistik({ ikon: "kuota", warna: "hijau", label: "Kuota penyimpanan", angka: "—", ket: "Belum bisa dihitung" });
  }
  const terpakai = ringkasan.totalByte;
  const persen = Math.min(100, (terpakai / KUOTA_STORAGE) * 100);

  const isi = el("div", { class: `batang-isi${persen >= 80 ? " waspada" : ""}` });
  isi.style.width = `${Math.max(persen, 1)}%`;

  return el(
    "div",
    { class: "kartu statistik" },
    el("span", { class: "statistik-ikon hijau" }, ikon("kuota", 22)),
    el(
      "div",
      { class: "statistik-isi" },
      el("div", { class: "statistik-label", text: "Kuota penyimpanan" }),
      el("div", { class: "statistik-angka", text: `${persen.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%` }),
      el(
        "div",
        {
          class: "batang",
          role: "progressbar",
          "aria-label": "Kuota penyimpanan terpakai",
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": Math.round(persen),
        },
        isi,
      ),
      el("div", {
        class: "statistik-ket",
        text: `${formatUkuran(terpakai)} dari ${formatUkuran(KUOTA_STORAGE)} · sisa ${formatUkuran(Math.max(0, KUOTA_STORAGE - terpakai))}`,
      }),
    ),
  );
}

function barisArsip(a, kat) {
  const kategori = kat.cari(a.kategori_id);
  const utama = kat.utama(a.kategori_id);
  return el(
    "tr",
    {},
    el(
      "td",
      { class: "sel-utama", "data-label": "Judul" },
      el("a", { class: "sel-judul", href: `arsip-detail.html?id=${encodeURIComponent(a.id)}`, text: a.judul }),
      el("span", { class: "sel-sub", text: a.nomor_arsip ?? "Tanpa nomor" }),
    ),
    el(
      "td",
      { "data-label": "Kategori" },
      el("span", { text: utama?.nama ?? "—" }),
      kategori && kategori.induk_id ? el("span", { class: "sel-sub", text: kategori.nama }) : null,
    ),
    el("td", { class: "sel-tanggal", "data-label": "Tanggal", text: formatTanggal(a.tanggal_dokumen) }),
    el(
      "td",
      { class: "sel-nowrap", "data-label": "Sifat" },
      lencanaSifat(a.rahasia),
    ),
  );
}
