// =====================================================================
// Halaman Log Aktivitas (Operator & Kepala Sekolah, hanya lihat)
//
// * Baris disaring RLS log_select (unit sendiri, Operator/Kepsek).
//   Staf ditolak di database, bukan hanya oleh menu.
// * Tidak ada tombol ubah/hapus: tidak ada policy/grant selain SELECT.
// * Filter & paginasi di server. Nilai filter divalidasi dulu (aksi dari
//   daftar tetap, tanggal berformat, user dari daftar profil, kata kunci
//   lewat bersihkanCari) sebelum masuk ke query.
// * Isi `detail` (jsonb) bisa berisi teks dari user (judul arsip, nama):
//   selalu ditampilkan sebagai teks, tidak pernah sebagai HTML.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { PILIHAN_AKSI, ambilProfilUnit, bersihkanCari, labelAksi, labelPerangkat, pesanGalat } from "../data.js";
import { el, isi, ikon, formatAngka, formatWaktu, paginasi, NAMA_PERAN } from "../utils.js";

const PER_HALAMAN = 15;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KELAS_AKSI = {
  tambah: "lencana-hijau",
  ubah: "lencana-biru",
  hapus: "lencana-rahasia",
  pulihkan: "lencana-kuning",
  hapus_permanen: "lencana-rahasia",
  bersihkan: "lencana-abu",
  unduh: "",
  login: "lencana-abu",
};

const NAMA_KOLOM = {
  judul: "judul",
  nomor_arsip: "nomor",
  kategori_id: "kategori",
  tanggal_dokumen: "tanggal",
  tahun: "tahun",
  asal_tujuan: "asal/tujuan",
  keterangan: "keterangan",
  lokasi_id: "lokasi fisik",
  rahasia: "sifat",
  file_path: "file",
  nama_lengkap: "nama",
  jabatan: "jabatan",
  peran: "peran",
};

const sesi = await wajibLogin("log");

if (sesi) {
  pasangLayout(sesi, { halaman: "log", judul: "Log Aktivitas" });
  mulai();
}

async function mulai() {
  const fCari = document.getElementById("f-cari");
  const fAksi = document.getElementById("f-aksi");
  const fUser = document.getElementById("f-user");
  const fDari = document.getElementById("f-dari");
  const fSampai = document.getElementById("f-sampai");
  const tbody = document.getElementById("tabel-log");
  const infoHalaman = document.getElementById("info-halaman");
  const nav = document.getElementById("paginasi");
  let halaman = 1;
  let urutan = 0; // abaikan jawaban query lama yang datang terlambat

  document.getElementById("wadah-cari").prepend(ikon("cari", 18));
  document.getElementById("tombol-reset").prepend(ikon("reset", 16));

  isi(
    fAksi,
    el("option", { value: "", text: "Semua aksi" }),
    Object.entries(PILIHAN_AKSI).map(([k, v]) => el("option", { value: k, text: v })),
  );

  barisPesan("Memuat log…");
  let profil;
  try {
    profil = await ambilProfilUnit();
  } catch (err) {
    barisPesan(pesanGalat(err, "Gagal memuat log aktivitas."));
    return;
  }
  const petaProfil = new Map(profil.map((p) => [p.id, p]));
  isi(
    fUser,
    el("option", { value: "", text: "Semua pengguna" }),
    profil.map((p) => el("option", { value: p.id, text: p.aktif ? p.nama_lengkap : `${p.nama_lengkap} (nonaktif)` })),
  );

  function barisPesan(teks) {
    isi(tbody, el("tr", {}, el("td", { colspan: 4, class: "kosong", text: teks })));
  }

  /** Tanggal lokal (yyyy-mm-dd) → ISO; `geser` hari ditambahkan (untuk batas "sampai"). */
  function awalHari(tanggal, geser = 0) {
    if (!POLA_TANGGAL.test(tanggal)) return null;
    const d = new Date(`${tanggal}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + geser);
    return d.toISOString();
  }

  async function muat() {
    const nomor = ++urutan;
    let q = supabase
      .from("log_aktivitas")
      .select("id, user_id, aksi, tabel, data_id, detail, waktu", { count: "exact" })
      .order("waktu", { ascending: false })
      .order("id", { ascending: false });

    const aksi = fAksi.value;
    if (aksi === "pratinjau") {
      q = q.eq("aksi", "unduh").eq("detail->>mode", "pratinjau");
    } else if (aksi === "unduh") {
      q = q.eq("aksi", "unduh").or("detail->>mode.is.null,detail->>mode.neq.pratinjau");
    } else if (Object.hasOwn(PILIHAN_AKSI, aksi)) {
      q = q.eq("aksi", aksi);
    }

    if (POLA_UUID.test(fUser.value) && petaProfil.has(fUser.value)) q = q.eq("user_id", fUser.value);

    const dari = awalHari(fDari.value);
    const sampai = awalHari(fSampai.value, 1);
    if (dari) q = q.gte("waktu", dari);
    if (sampai) q = q.lt("waktu", sampai);

    const cari = bersihkanCari(fCari.value);
    if (cari) {
      // bersihkanCari() membuang koma, kurung, tanda kutip, % dan *
      const pola = `*${cari}*`;
      const kata = cari.toLowerCase();
      const idCocok = profil.filter((p) => p.nama_lengkap.toLowerCase().includes(kata)).map((p) => p.id);
      const syarat = [`detail->>judul.ilike.${pola}`, `detail->>nama.ilike.${pola}`];
      if (idCocok.length) syarat.push(`user_id.in.(${idCocok.join(",")})`);
      q = q.or(syarat.join(","));
    }

    const awal = (halaman - 1) * PER_HALAMAN;
    const { data, error, count } = await q.range(awal, awal + PER_HALAMAN - 1);
    if (nomor !== urutan) return;

    if (error) {
      // Halaman di luar jangkauan setelah filter berubah
      if (error.code === "PGRST103" && halaman > 1) {
        halaman = 1;
        return muat();
      }
      barisPesan(pesanGalat(error, "Gagal memuat log aktivitas."));
      infoHalaman.textContent = "";
      isi(nav);
      return;
    }

    const jumlah = count ?? 0;
    const jumlahHalaman = Math.max(1, Math.ceil(jumlah / PER_HALAMAN));
    if (data.length) isi(tbody, data.map(baris));
    else barisPesan("Tidak ada aktivitas yang cocok dengan filter.");

    infoHalaman.textContent = jumlah
      ? `Menampilkan ${formatAngka(awal + 1)}–${formatAngka(awal + data.length)} dari ${formatAngka(jumlah)} aktivitas`
      : "0 aktivitas";
    paginasi(nav, halaman, jumlahHalaman, (ke) => {
      halaman = ke;
      muat();
    });
  }

  function baris(l) {
    const u = petaProfil.get(l.user_id);
    const kelas = labelAksi(l) === "Pratinjau" ? "lencana-abu" : KELAS_AKSI[l.aksi] ?? "lencana-abu";
    return el(
      "tr",
      {},
      el("td", { class: "sel-tanggal", "data-label": "Waktu" }, el("time", { datetime: l.waktu, text: formatWaktu(l.waktu) })),
      el(
        "td",
        { class: "sel-utama", "data-label": "Pengguna" },
        el("span", { class: "sel-judul", text: u?.nama_lengkap ?? (l.user_id ? "Pengguna lain" : "Sistem") }),
        u ? el("span", { class: "sel-sub", text: NAMA_PERAN[u.peran] ?? "" }) : null,
      ),
      el("td", { class: "sel-nowrap", "data-label": "Aksi" }, el("span", { class: `lencana ${kelas}`, text: labelAksi(l) })),
      el("td", { "data-label": "Data" }, isiData(l)),
    );
  }

  function teksNilai(kolom, nilai) {
    if (nilai === null || nilai === undefined || nilai === "") return "—";
    if (kolom === "peran") return NAMA_PERAN[nilai] ?? String(nilai);
    return String(nilai);
  }

  function isiData(l) {
    const d = l.detail && typeof l.detail === "object" ? l.detail : {};
    if (l.aksi === "login") {
      const perangkat = labelPerangkat(d.perangkat);
      return el("span", { class: "sel-sub", text: perangkat ? `Masuk ke aplikasi · ${perangkat}` : "Masuk ke aplikasi" });
    }

    // Kelola User (dicatat Edge Function kelola-user)
    if (l.tabel === "profiles") {
      const target = petaProfil.get(l.data_id);
      const nama = target?.nama_lengkap ?? (typeof d.nama === "string" ? d.nama : "User");
      let sub = null;
      if (d.sebelum && d.sesudah && typeof d.sesudah === "object") {
        sub = Object.keys(d.sesudah)
          .map((k) => `${NAMA_KOLOM[k] ?? k}: ${teksNilai(k, d.sebelum?.[k])} → ${teksNilai(k, d.sesudah[k])}`)
          .join("; ");
      } else if (d.aksi_user === "buat" && typeof d.peran === "string") {
        sub = `Role: ${teksNilai("peran", d.peran)}`;
      }
      return el("div", {}, el("span", { text: `User: ${nama}` }), sub ? el("span", { class: "sel-sub", text: sub }) : null);
    }

    // Pengumuman & laporan bug (dicatat trigger)
    if (l.tabel === "pengumuman" || l.tabel === "laporan_bug") {
      const judul = typeof d.judul === "string" ? d.judul : "—";
      const jenis = l.tabel === "pengumuman" ? "Pengumuman" : "Laporan bug";
      let sub = null;
      if (l.tabel === "laporan_bug" && l.aksi === "ubah") sub = d.status === "diperbaiki" ? "Ditandai sudah diperbaiki" : "Dibuka lagi";
      if (l.tabel === "pengumuman" && d.tampil_di_login === true) sub = "Tampil di halaman Masuk";
      return el(
        "div",
        {},
        // Halaman Pengumuman khusus Master Admin, jadi hanya laporan bug yang ditautkan
        l.tabel === "laporan_bug" && l.aksi !== "hapus" ? el("a", { href: "laporan-bug.html", text: `${jenis}: ${judul}` }) : el("span", { text: `${jenis}: ${judul}` }),
        sub ? el("span", { class: "sel-sub", text: sub }) : null,
      );
    }

    // Pembersihan file sisa (dicatat fungsi catat_bersihkan_file)
    if (l.tabel === "storage") {
      const jumlah = Number.isInteger(d.jumlah) ? d.jumlah : 0;
      return el("span", { text: `${formatAngka(jumlah)} file sisa upload dihapus` });
    }

    const judul = typeof d.judul === "string" ? d.judul : null;
    const kolom = Array.isArray(d.kolom) ? d.kolom.map((k) => NAMA_KOLOM[k] ?? String(k)).join(", ") : null;
    // Arsip yang sudah dihapus permanen tidak punya halaman detail lagi
    const adaHalaman = l.aksi !== "hapus_permanen";
    return el(
      "div",
      {},
      adaHalaman && l.tabel === "arsip" && POLA_UUID.test(l.data_id ?? "")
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
      muat();
    }, 300);
  });
  for (const f of [fAksi, fUser, fDari, fSampai]) {
    f.addEventListener("change", () => {
      halaman = 1;
      muat();
    });
  }
  const form = document.getElementById("filter");
  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("reset", () =>
    setTimeout(() => {
      halaman = 1;
      muat();
    }),
  );

  await muat();
}
