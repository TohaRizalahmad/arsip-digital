// =====================================================================
// Halaman Data Arsip — tabel, cari, filter, paginasi (server-side)
//
// Arsip yang tidak boleh dilihat (unit lain, Rahasia untuk Staf, isi
// Tempat Sampah untuk non-Operator) sudah disaring RLS. Filter di sini
// hanya pilihan tampilan.
// =====================================================================

import { wajibLogin, bisaUbahArsip, bisaHapusArsip, bisaLihatRahasia } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { ambilKategori, petaKategori, pesanGalat, bersihkanCari, pindahkanKeSampah } from "../data.js";
import { el, isi, ikon, formatAngka, paginasi, formatTanggal, isiPilihanKategori, konfirmasi, toast, lencanaSifat, tampilanKosong } from "../utils.js";

const PER_HALAMAN = 10;
const KOLOM = "id, nomor_arsip, judul, kategori_id, tanggal_dokumen, asal_tujuan, rahasia, dibuat_oleh, dihapus_pada";

const sesi = await wajibLogin("arsip");

if (sesi) {
  pasangLayout(sesi, { halaman: "arsip", judul: "Data Arsip" });
  mulai(sesi);
}

async function mulai(sesi) {
  const fCari = document.getElementById("f-cari");
  const fKategori = document.getElementById("f-kategori");
  const fTahun = document.getElementById("f-tahun");
  const fSifat = document.getElementById("f-sifat");
  const tbody = document.getElementById("tabel-arsip");
  const ringkasan = document.getElementById("ringkasan");

  document.getElementById("tombol-tambah").prepend(ikon("tambah", 18));
  document.getElementById("wadah-cari").prepend(ikon("cari", 18));
  document.getElementById("tombol-reset").prepend(ikon("reset", 16));

  // Staf tidak punya arsip Rahasia untuk difilter
  if (!bisaLihatRahasia(sesi)) document.getElementById("bidang-sifat").hidden = true;

  barisPesan("Memuat arsip…");

  // --- Data pendukung: kategori & rentang tahun ---
  let kategori;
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
    kategori = daftarKat;
    const sekarang = new Date().getFullYear();
    tahunMin = min.data[0]?.tahun ?? sekarang;
    tahunMaks = Math.max(maks.data[0]?.tahun ?? sekarang, sekarang);
  } catch (err) {
    barisPesan(pesanGalat(err, "Gagal memuat data arsip."));
    ringkasan.textContent = "";
    return;
  }
  const kat = petaKategori(kategori);

  // Filter kategori: tampilkan juga kategori nonaktif (arsip lama tetap bisa dicari)
  isiPilihanKategori(
    fKategori,
    kategori.filter((k) => k.induk_id === null).map((k) => ({ ...k, sub: kategori.filter((s) => s.induk_id === k.id) })),
    { teksKosong: "Semua kategori" },
  );
  const daftarTahun = [];
  for (let t = tahunMaks; t >= tahunMin; t--) daftarTahun.push(t);
  isi(
    fTahun,
    el("option", { value: "", text: "Semua tahun" }),
    daftarTahun.map((t) => el("option", { value: String(t), text: String(t) })),
  );

  // --- Baca filter dari URL (nilai divalidasi terhadap pilihan yang ada) ---
  const url = new URLSearchParams(location.search);
  fCari.value = (url.get("q") ?? "").slice(0, 100);
  setJikaAda(fKategori, url.get("kategori"));
  setJikaAda(fTahun, url.get("tahun"));
  if (bisaLihatRahasia(sesi)) setJikaAda(fSifat, url.get("sifat"));
  let halaman = Math.max(1, Number.parseInt(url.get("hal") ?? "1", 10) || 1);

  // Total arsip yang bisa diakses (untuk ringkasan)
  supabase
    .from("arsip")
    .select("id", { count: "exact", head: true })
    .is("dihapus_pada", null)
    .then(({ count, error }) => {
      ringkasan.textContent = error ? "" : `${formatAngka(count ?? 0)} arsip yang bisa Anda akses`;
    });

  // --- Ambil satu halaman dari server ---
  let nomorPermintaan = 0;
  async function gambar() {
    const nomor = ++nomorPermintaan;
    const cari = bersihkanCari(fCari.value);
    const dari = (halaman - 1) * PER_HALAMAN;

    let q = supabase.from("arsip").select(KOLOM, { count: "exact" }).is("dihapus_pada", null);
    if (cari) {
      // bersihkanCari() membuang koma, kurung, tanda kutip, % dan *
      // sehingga kata kunci tidak bisa mengubah susunan filter
      const pola = `"*${cari}*"`;
      q = q.or(`judul.ilike.${pola},nomor_arsip.ilike.${pola},asal_tujuan.ilike.${pola}`);
    }
    if (fKategori.value) q = q.in("kategori_id", kat.denganSub(fKategori.value));
    if (fTahun.value) q = q.eq("tahun", Number(fTahun.value));
    if (bisaLihatRahasia(sesi) && fSifat.value) q = q.eq("rahasia", fSifat.value === "rahasia");
    q = q
      .order("tanggal_dokumen", { ascending: false, nullsFirst: false })
      .order("dibuat_pada", { ascending: false })
      .range(dari, dari + PER_HALAMAN - 1);

    const { data, count, error } = await q;
    if (nomor !== nomorPermintaan) return; // sudah ada permintaan yang lebih baru

    if (error) {
      // Halaman di luar jangkauan (mis. ?hal=99) -> kembali ke halaman 1
      if (error.code === "PGRST103" && halaman > 1) {
        halaman = 1;
        return gambar();
      }
      barisPesan(pesanGalat(error, "Gagal memuat data arsip."));
      return;
    }

    const total = count ?? 0;
    const jumlahHalaman = Math.max(1, Math.ceil(total / PER_HALAMAN));
    if (data.length === 0 && halaman > 1 && total > 0) {
      halaman = jumlahHalaman;
      return gambar();
    }

    if (data.length === 0) {
      const adaFilter = cari || fKategori.value || fTahun.value || fSifat.value;
      isi(
        tbody,
        el(
          "tr",
          {},
          el(
            "td",
            { colspan: 6 },
            adaFilter
              ? tampilanKosong({
                  ikon: "cari",
                  judul: "Arsip tidak ditemukan",
                  pesan: "Coba kata kunci lain, atau klik Reset untuk menghapus semua filter.",
                })
              : tampilanKosong({
                  judul: "Belum ada arsip",
                  pesan: "Mulai dengan menyimpan dokumen pertama Anda.",
                  aksi: el("a", { class: "tombol tombol-primer", href: "arsip-form.html" }, ikon("tambah", 18), "Tambah Arsip"),
                }),
          ),
        ),
      );
    } else {
      isi(tbody, data.map((a) => baris(a)));
    }

    document.getElementById("info-halaman").textContent = total
      ? `Menampilkan ${dari + 1}–${dari + data.length} dari ${formatAngka(total)} arsip`
      : "0 arsip";
    paginasi(document.getElementById("paginasi"), halaman, jumlahHalaman, (ke) => {
      halaman = ke;
      gambar();
    });
    simpanKeUrl();
  }

  function barisPesan(teks) {
    isi(tbody, el("tr", {}, el("td", { colspan: 6, class: "kosong", text: teks })));
  }

  function baris(a) {
    const k = kat.cari(a.kategori_id);
    const utama = kat.utama(a.kategori_id);
    const urlDetail = `arsip-detail.html?id=${encodeURIComponent(a.id)}`;

    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Judul" },
        el("a", { class: "sel-judul", href: urlDetail, text: a.judul }),
        el("span", { class: "sel-sub", text: a.nomor_arsip ?? "Tanpa nomor" }),
      ),
      el(
        "td",
        { "data-label": "Kategori" },
        el("span", { text: utama?.nama ?? "—" }),
        k?.induk_id ? el("span", { class: "sel-sub", text: k.nama }) : null,
      ),
      el("td", { class: "sel-tanggal", "data-label": "Tanggal", text: formatTanggal(a.tanggal_dokumen) }),
      el("td", { "data-label": "Asal / Tujuan", text: a.asal_tujuan ?? "—" }),
      el(
        "td",
        { class: "sel-nowrap", "data-label": "Sifat" },
        lencanaSifat(a.rahasia),
      ),
      el(
        "td",
        { class: "sel-aksi" },
        el(
          "div",
          { class: "grup-aksi" },
          el("a", { class: "tombol-aksi", href: urlDetail, title: "Lihat detail", "aria-label": `Detail ${a.judul}` }, ikon("mata", 18)),
          bisaUbahArsip(a, sesi)
            ? el(
                "a",
                { class: "tombol-aksi", href: `arsip-form.html?id=${encodeURIComponent(a.id)}`, title: "Edit", "aria-label": `Edit ${a.judul}` },
                ikon("edit", 18),
              )
            : null,
          bisaHapusArsip(sesi)
            ? el(
                "button",
                {
                  class: "tombol-aksi bahaya",
                  type: "button",
                  title: "Hapus ke Tempat Sampah",
                  "aria-label": `Hapus ${a.judul}`,
                  on: { click: () => hapus(a) },
                },
                ikon("sampah", 18),
              )
            : null,
        ),
      ),
    );
  }

  async function hapus(a) {
    const ya = await konfirmasi({
      judul: "Hapus arsip?",
      pesan: el(
        "p",
        {},
        "Arsip ",
        el("strong", { text: `“${a.judul}”` }),
        " akan dipindahkan ke Tempat Sampah. Master Admin masih bisa memulihkannya.",
      ),
      tombol: "Pindahkan ke Tempat Sampah",
      bahaya: true,
    });
    if (!ya) return;
    const hasil = await pindahkanKeSampah(a.id);
    if (hasil) {
      toast(hasil, "bahaya");
      return;
    }
    toast("Arsip dipindahkan ke Tempat Sampah.", "sukses");
    gambar();
  }

  function simpanKeUrl() {
    const p = new URLSearchParams();
    if (fCari.value.trim()) p.set("q", fCari.value.trim());
    if (fKategori.value) p.set("kategori", fKategori.value);
    if (fTahun.value) p.set("tahun", fTahun.value);
    if (fSifat.value) p.set("sifat", fSifat.value);
    if (halaman > 1) p.set("hal", String(halaman));
    const qs = p.toString();
    history.replaceState(null, "", qs ? `arsip.html?${qs}` : "arsip.html");
  }

  // --- Event ---
  let jedaKetik;
  fCari.addEventListener("input", () => {
    clearTimeout(jedaKetik);
    jedaKetik = setTimeout(() => {
      halaman = 1;
      gambar();
    }, 350);
  });
  for (const f of [fKategori, fTahun, fSifat]) {
    f.addEventListener("change", () => {
      halaman = 1;
      gambar();
    });
  }
  document.getElementById("filter").addEventListener("submit", (e) => e.preventDefault());
  document.getElementById("filter").addEventListener("reset", () => {
    setTimeout(() => {
      halaman = 1;
      gambar();
    });
  });

  gambar();
}

/** Pilih nilai hanya bila ada di daftar <option> (abaikan nilai URL yang aneh). */
function setJikaAda(select, nilai) {
  if (nilai && [...select.options].some((o) => o.value === nilai)) select.value = nilai;
}
