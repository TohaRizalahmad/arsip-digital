// =====================================================================
// Halaman Pengaturan
//   Operator : Kategori, Lokasi fisik, Profil unit, File sisa, Ganti password
//   Lainnya  : Ganti password saja
//
// Tersambung ke Supabase (Tahap 7d). Yang menegakkan aturan adalah
// database, bukan halaman ini:
//   * insert/update kategori, lokasi, unit hanya Operator (02-rls.sql)
//   * kategori TIDAK punya grant delete → hanya bisa dinonaktifkan
//   * maksimal dua tingkat + induk satu unit (trigger jaga_tingkat_kategori,
//     jaga_unit_relasi_kategori di 04-trigger.sql)
//   * lokasi yang masih dipakai arsip tidak bisa dihapus (FK restrict)
//   * profil unit: nama, alamat, logo (grant per kolom + RLS unit_update);
//     logo di bucket publik 'logo', unggah/hapus hanya Master Admin di
//     folder unitnya; unit.logo dijaga trigger jaga_logo_unit
//     (17-identitas-unit.sql)
//   * file sisa: daftar dari fungsi daftar_file_sisa() (Operator, unit
//     sendiri, tidak dipakai arsip mana pun, umur > 24 jam); hapus lewat
//     Storage API (policy arsip_file_delete); log lewat
//     catat_bersihkan_file() (10-file-sisa.sql)
// Bagian Operator tidak dibuat sama sekali untuk peran lain.
// =====================================================================

import { wajibLogin, keluar } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { buatFormGantiPassword } from "../password.js";
import { el, isi, ikon, idUnik, formatAngka, formatUkuran, formatWaktu, konfirmasi, dialogForm, toast } from "../utils.js";
import { supabase } from "../supabase.js";
import { pasangFavicon, pasangGambarLogo, pasangKaki, urlLogo, judulTab } from "../identitas.js";
import {
  BUCKET,
  KUOTA_STORAGE,
  MAKS_BYTE,
  ambilKategori,
  ambilLokasi,
  ambilRingkasanPenyimpanan,
  ambilSemua,
  labelLokasi,
  pesanGalat,
} from "../data.js";

// Pesan dari trigger database (04-trigger.sql) yang aman ditampilkan
const PESAN_TRIGGER = [
  "Sub-kategori tidak boleh punya sub-kategori",
  "Kategori yang punya sub-kategori tidak bisa dijadikan sub-kategori",
];

function galat(error, cadangan) {
  const pesan = String(error?.message ?? "");
  if (error?.code === "P0001" && PESAN_TRIGGER.includes(pesan)) {
    console.error(error);
    return `${pesan}.`;
  }
  return pesanGalat(error, cadangan);
}

const sesi = await wajibLogin("pengaturan");

if (sesi) {
  pasangLayout(sesi, { halaman: "pengaturan", judul: "Pengaturan" });
  mulai(sesi);
}

async function mulai(sesi) {
  const panel = document.getElementById("panel");

  if (sesi.peran !== "operator") {
    document.getElementById("sub-judul").textContent = "Password akun Anda.";
    isi(panel, panelPassword(sesi));
    return;
  }

  // Data bersama semua panel Operator. Dimuat sekali; tiap panel memuat
  // ulang bagiannya sendiri setelah menyimpan.
  isi(panel, el("p", { class: "kosong", text: "Memuat pengaturan…" }));
  const data = { kategori: [], lokasi: [], arsip: [], unit: null };
  try {
    await Promise.all([muatKategori(data), muatLokasi(data), muatPemakaian(data), muatUnit(data, sesi)]);
  } catch (err) {
    isi(panel, el("div", { class: "peringatan peringatan-bahaya", role: "alert" }, ikon("peringatan", 18), el("span", { text: pesanGalat(err, "Gagal memuat pengaturan.") })));
    return;
  }

  const BAGIAN = [
    { id: "kategori", label: "Kategori", ikon: "kategori", buat: () => panelKategori(data) },
    { id: "lokasi", label: "Lokasi fisik", ikon: "arsip", buat: () => panelLokasi(data) },
    { id: "unit", label: "Profil sekolah", ikon: "info", buat: () => panelUnit(data, sesi) },
    { id: "file-sisa", label: "File sisa", ikon: "file", buat: () => panelFileSisa() },
    { id: "password", label: "Ganti password", ikon: "kunci", buat: () => panelPassword(sesi) },
  ];

  const daftarTab = document.getElementById("tab");
  const tombolTab = BAGIAN.map((b) =>
    el(
      "button",
      {
        type: "button",
        role: "tab",
        id: `tab-${b.id}`,
        "aria-controls": "panel",
        on: { click: () => buka(b.id, true) },
      },
      ikon(b.ikon, 16),
      b.label,
    ),
  );
  isi(daftarTab, tombolTab);
  daftarTab.hidden = false;

  // Panah kiri/kanan berpindah tab (pola ARIA tabs)
  daftarTab.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = tombolTab.indexOf(document.activeElement);
    if (i < 0) return;
    const j = (i + (e.key === "ArrowRight" ? 1 : -1) + tombolTab.length) % tombolTab.length;
    buka(BAGIAN[j].id, true);
    tombolTab[j].focus();
  });

  panel.setAttribute("role", "tabpanel");

  function buka(id, simpanDiUrl) {
    // Nilai dari URL dicocokkan dengan daftar yang ada (whitelist)
    const bagian = BAGIAN.find((b) => b.id === id) ?? BAGIAN[0];
    tombolTab.forEach((t, i) => {
      const pilih = BAGIAN[i] === bagian;
      t.setAttribute("aria-selected", String(pilih));
      t.tabIndex = pilih ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", `tab-${bagian.id}`);
    isi(panel, bagian.buat());
    if (simpanDiUrl) history.replaceState(null, "", `#${bagian.id}`);
  }

  buka(location.hash.slice(1), false);
}

// =====================================================================
// Pemuat data (RLS: unit sendiri; Operator melihat semua arsip unit,
// termasuk Rahasia & Tempat Sampah, jadi hitungan pemakaian lengkap)
// =====================================================================
async function muatKategori(data) {
  data.kategori = await ambilKategori();
}

async function muatLokasi(data) {
  data.lokasi = await ambilLokasi();
}

async function muatPemakaian(data) {
  data.arsip = await ambilSemua(() =>
    supabase.from("arsip").select("id, kategori_id, lokasi_id, dihapus_pada").order("id"),
  );
}

async function muatUnit(data, sesi) {
  const { data: unit, error } = await supabase
    .from("unit")
    .select("id, nama, jenjang, alamat, logo")
    .eq("id", sesi.unit_id)
    .single();
  if (error) throw error;
  data.unit = unit;
}

// =====================================================================
// Panel: Kategori
// =====================================================================
function panelKategori(data) {
  const daftar = el("ul", { class: "pohon" });
  const tombolTambah = el("button", { type: "button", class: "tombol tombol-primer tombol-kecil", on: { click: () => formKategori(null, null) } }, ikon("tambah", 16), "Kategori utama");

  const kartu = el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-kategori" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-kategori", text: "Kategori arsip" }), tombolTambah),
    el(
      "div",
      { class: "peringatan peringatan-info peringatan-dalam" },
      ikon("info", 18),
      el(
        "span",
        {},
        "Maksimal dua tingkat: kategori utama dan sub-kategori. Kategori ",
        el("strong", { text: "tidak dihapus" }),
        ", hanya dinonaktifkan: arsip lama tetap memakai kategorinya, tetapi kategori nonaktif tidak muncul lagi di pilihan form.",
      ),
    ),
    daftar,
  );

  const jumlahArsip = (id) => data.arsip.filter((a) => a.dihapus_pada === null && a.kategori_id === id).length;
  const anak = (id) => data.kategori.filter((k) => k.induk_id === id).sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, "id"));
  const utama = () => anak(null);

  function gambar() {
    isi(
      daftar,
      utama().map((k) => {
        const sub = anak(k.id);
        const total = jumlahArsip(k.id) + sub.reduce((n, s) => n + jumlahArsip(s.id), 0);
        return el(
          "li",
          {},
          barisKategori(k, total, true),
          sub.length ? el("ul", { class: "pohon" }, sub.map((s) => el("li", {}, barisKategori(s, jumlahArsip(s.id), false, k)))) : null,
        );
      }),
    );
  }

  function barisKategori(k, jumlah, adalahUtama, induk = null) {
    const aksi = [];
    if (adalahUtama && k.aktif) {
      aksi.push(tombolIkon("tambah", `Tambah sub-kategori di ${k.nama}`, () => formKategori(null, k)));
    }
    aksi.push(tombolIkon("edit", `Ubah ${k.nama}`, () => formKategori(k, induk)));
    aksi.push(
      k.aktif
        ? el("button", { type: "button", class: "tombol tombol-hantu tombol-kecil", on: { click: () => nonaktifkan(k) } }, "Nonaktifkan")
        : el("button", { type: "button", class: "tombol tombol-sekunder tombol-kecil", on: { click: () => aktifkan(k) } }, "Aktifkan"),
    );

    return el(
      "div",
      { class: `pohon-baris ${adalahUtama ? "induk" : "sub"}${k.aktif ? "" : " nonaktif"}` },
      el(
        "span",
        { class: "nama" },
        k.nama,
        k.aktif ? null : el("span", { class: "lencana lencana-abu lencana-sebaris", text: "Nonaktif" }),
      ),
      el("span", { class: "pohon-jumlah", text: `${formatAngka(jumlah)} arsip` }),
      el("div", { class: "grup-aksi" }, aksi),
    );
  }

  async function formKategori(k, indukAwal) {
    const baru = k === null;
    const punyaSub = !baru && k.induk_id === null && anak(k.id).length > 0;

    const nama = el("input", { id: idUnik("kat"), maxlength: 100, required: true, value: k?.nama ?? "" });

    // Hanya kategori UTAMA yang aktif boleh jadi induk → otomatis maks 2 tingkat
    const induk = el(
      "select",
      { id: idUnik("kat"), disabled: punyaSub },
      el("option", { value: "", text: "— Jadikan kategori utama —" }),
      utama()
        .filter((u) => u.aktif && u.id !== k?.id)
        .map((u) => el("option", { value: u.id, text: u.nama })),
    );
    induk.value = (indukAwal ?? null)?.id ?? k?.induk_id ?? "";

    const urutan = el("input", { id: idUnik("kat"), type: "number", min: 0, max: 10000, step: 1, inputmode: "numeric", value: String(k?.urutan ?? 0) });

    const bidang = (label, input, wajib, bantuan) =>
      el(
        "div",
        { class: "bidang" },
        el("label", { class: `bidang-label${wajib ? " wajib" : ""}`, for: input.id, text: label }),
        input,
        bantuan ? el("p", { class: "bidang-bantuan", text: bantuan }) : null,
      );

    const judul = baru ? (indukAwal ? `Sub-kategori baru di ${indukAwal.nama}` : "Kategori utama baru") : `Ubah kategori`;

    const ok = await dialogForm({
      judul,
      tombol: baru ? "Tambah" : "Simpan",
      isi: [
        bidang("Nama kategori", nama, true),
        bidang(
          "Induk",
          induk,
          false,
          punyaSub
            ? "Tidak bisa dipindah: kategori ini punya sub-kategori (maksimal dua tingkat)."
            : "Sub-kategori tidak bisa punya sub-kategori lagi.",
        ),
        bidang("Urutan tampil", urutan, false, "Angka kecil tampil lebih dulu."),
      ],
      saatKirim: async () => {
        const n = nama.value.trim();
        const indukId = induk.value || null;
        const u = Number.parseInt(urutan.value, 10);
        if (!n) return "Nama kategori wajib diisi.";
        if (!Number.isInteger(u) || u < 0 || u > 10000) return "Urutan harus angka 0 sampai 10000.";
        if (indukId && punyaSub) return "Kategori yang punya sub-kategori tidak bisa dijadikan sub-kategori.";
        if (indukId && !data.kategori.some((x) => x.id === indukId && x.induk_id === null && x.aktif)) {
          return "Induk harus kategori utama yang aktif.";
        }
        const kembar = data.kategori.some(
          (x) => x.id !== k?.id && x.induk_id === indukId && x.nama.toLocaleLowerCase("id") === n.toLocaleLowerCase("id"),
        );
        if (kembar) return "Sudah ada kategori dengan nama itu di tingkat yang sama.";

        const { data: hasil, error } = baru
          ? await supabase
              .from("kategori")
              .insert({ unit_id: sesi.unit_id, nama: n, induk_id: indukId, urutan: u })
              .select("id")
          : await supabase.from("kategori").update({ nama: n, induk_id: indukId, urutan: u }).eq("id", k.id).select("id");
        if (error) return galat(error, "Kategori gagal disimpan.");
        if (!hasil?.length) return "Kategori tidak ditemukan atau Anda tidak punya hak mengubahnya.";
        return null;
      },
    });
    if (ok) {
      await muatUlang();
      toast(baru ? "Kategori ditambahkan." : "Kategori disimpan.", "sukses");
    }
  }

  async function muatUlang() {
    try {
      await muatKategori(data);
    } catch (err) {
      toast(pesanGalat(err, "Gagal memuat ulang kategori."), "bahaya");
    }
    gambar();
  }

  /** Ubah status aktif beberapa kategori sekaligus. Mengembalikan true bila berhasil. */
  async function setAktif(ids, aktif) {
    const { data: hasil, error } = await supabase.from("kategori").update({ aktif }).in("id", ids).select("id");
    if (error) {
      toast(galat(error, "Status kategori gagal diubah."), "bahaya");
      return false;
    }
    if (hasil?.length !== ids.length) {
      toast("Sebagian kategori gagal diubah. Muat ulang halaman.", "bahaya");
      await muatUlang();
      return false;
    }
    return true;
  }

  async function nonaktifkan(k) {
    const subAktif = k.induk_id === null ? anak(k.id).filter((s) => s.aktif) : [];
    const ya = await konfirmasi({
      judul: "Nonaktifkan kategori?",
      tombol: "Nonaktifkan",
      pesan: el(
        "div",
        {},
        el("p", {}, el("strong", { text: k.nama }), " tidak akan muncul lagi di pilihan kategori saat menambah atau mengubah arsip. Arsip yang sudah memakainya tidak berubah."),
        subAktif.length
          ? el("p", { class: "dialog-catatan", text: `${subAktif.length} sub-kategori di dalamnya ikut dinonaktifkan.` })
          : null,
        el("p", { class: "dialog-catatan", text: "Bisa diaktifkan kembali kapan saja." }),
      ),
    });
    if (!ya) return;
    if (!(await setAktif([k.id, ...subAktif.map((x) => x.id)], false))) return;
    await muatUlang();
    toast("Kategori dinonaktifkan.", "sukses");
  }

  async function aktifkan(k) {
    const induk = k.induk_id ? data.kategori.find((x) => x.id === k.induk_id) : null;
    if (induk && !induk.aktif) {
      toast(`Aktifkan dulu kategori utamanya (${induk.nama}).`, "bahaya");
      return;
    }
    if (!(await setAktif([k.id], true))) return;
    await muatUlang();
    toast(
      k.induk_id === null && anak(k.id).some((s) => !s.aktif)
        ? "Kategori diaktifkan. Sub-kategori yang nonaktif bisa diaktifkan satu per satu."
        : "Kategori diaktifkan.",
      "sukses",
    );
  }

  gambar();
  return kartu;
}

// =====================================================================
// Panel: Lokasi fisik
// =====================================================================
function panelLokasi(data) {
  const tbody = el("tbody");
  const tombolTambah = el("button", { type: "button", class: "tombol tombol-primer tombol-kecil", on: { click: () => formLokasi(null) } }, ikon("tambah", 16), "Lokasi");

  // Termasuk arsip di Tempat Sampah: FK tetap menahan selama barisnya ada
  const dipakai = (id) => data.arsip.filter((a) => a.lokasi_id === id).length;

  const kartu = el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-lokasi" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-lokasi", text: "Lokasi penyimpanan fisik" }), tombolTambah),
    el(
      "div",
      { class: "tabel-wadah" },
      el(
        "table",
        { class: "tabel tabel-responsif" },
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            el("th", { scope: "col", text: "Lemari" }),
            el("th", { scope: "col", text: "Rak" }),
            el("th", { scope: "col", text: "Box" }),
            el("th", { scope: "col", text: "Keterangan" }),
            el("th", { scope: "col", class: "kanan", text: "Dipakai" }),
            el("th", { scope: "col" }, el("span", { class: "sr-only", text: "Aksi" })),
          ),
        ),
        tbody,
      ),
    ),
    el("div", { class: "kaki-tabel" }, el("span", { text: "Lokasi yang masih dipakai arsip (termasuk di Tempat Sampah) tidak bisa dihapus." })),
  );

  function gambar() {
    if (data.lokasi.length === 0) {
      isi(tbody, el("tr", {}, el("td", { class: "kosong", colspan: 6, text: "Belum ada lokasi." })));
      return;
    }
    isi(
      tbody,
      data.lokasi.map((l) => {
        const n = dipakai(l.id);
        return el(
          "tr",
          {},
          el("td", { class: "sel-utama", "data-label": "Lemari" }, el("span", { class: "sel-judul", text: l.lemari })),
          el("td", { "data-label": "Rak", text: l.rak ?? "—" }),
          el("td", { "data-label": "Box", text: l.box ?? "—" }),
          el("td", { "data-label": "Keterangan", text: l.keterangan ?? "—" }),
          el("td", { class: "kanan sel-nowrap", "data-label": "Dipakai", text: `${formatAngka(n)} arsip` }),
          el(
            "td",
            { class: "sel-aksi" },
            el(
              "div",
              { class: "grup-aksi" },
              tombolIkon("edit", `Ubah ${labelLokasi(l)}`, () => formLokasi(l)),
              n > 0
                ? el(
                    "button",
                    { type: "button", class: "tombol-aksi", disabled: true, title: "Masih dipakai arsip", "aria-label": `Hapus ${labelLokasi(l)} (tidak bisa, masih dipakai arsip)` },
                    ikon("sampah", 18),
                  )
                : tombolIkon("sampah", `Hapus ${labelLokasi(l)}`, () => hapus(l), true),
            ),
          ),
        );
      }),
    );
  }

  async function formLokasi(l) {
    const input = (nama, maks, wajib = false) => el("input", { id: idUnik("lok"), name: nama, maxlength: maks, required: wajib, value: l?.[nama] ?? "" });
    const f = { lemari: input("lemari", 50, true), rak: input("rak", 50), box: input("box", 50), keterangan: input("keterangan", 500) };
    const bidang = (label, i, wajib = false) =>
      el("div", { class: "bidang" }, el("label", { class: `bidang-label${wajib ? " wajib" : ""}`, for: i.id, text: label }), i);
    f.keterangan.placeholder = "Contoh: Ruang TU";

    const ok = await dialogForm({
      judul: l ? "Ubah lokasi" : "Lokasi baru",
      tombol: l ? "Simpan" : "Tambah",
      isi: [
        bidang("Lemari", f.lemari, true),
        el("div", { class: "dua-kolom" }, bidang("Rak", f.rak), bidang("Box", f.box)),
        bidang("Keterangan", f.keterangan),
      ],
      saatKirim: async () => {
        const v = Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.value.trim() || null]));
        if (!v.lemari) return "Nama lemari wajib diisi.";
        const kembar = data.lokasi.some(
          (x) => x.id !== l?.id && [x.lemari, x.rak, x.box].join("|").toLowerCase() === [v.lemari, v.rak, v.box].join("|").toLowerCase(),
        );
        if (kembar) return "Lokasi dengan lemari, rak, dan box yang sama sudah ada.";
        const { data: hasil, error } = l
          ? await supabase.from("lokasi_fisik").update(v).eq("id", l.id).select("id")
          : await supabase.from("lokasi_fisik").insert({ unit_id: sesi.unit_id, ...v }).select("id");
        if (error) return pesanGalat(error, "Lokasi gagal disimpan.");
        if (!hasil?.length) return "Lokasi tidak ditemukan atau Anda tidak punya hak mengubahnya.";
        return null;
      },
    });
    if (ok) {
      await muatUlang();
      toast(l ? "Lokasi disimpan." : "Lokasi ditambahkan.", "sukses");
    }
  }

  async function muatUlang() {
    try {
      await Promise.all([muatLokasi(data), muatPemakaian(data)]);
    } catch (err) {
      toast(pesanGalat(err, "Gagal memuat ulang lokasi."), "bahaya");
    }
    gambar();
  }

  async function hapus(l) {
    const ya = await konfirmasi({
      judul: "Hapus lokasi?",
      pesan: el("p", {}, el("strong", { text: labelLokasi(l) }), " belum dipakai arsip mana pun dan akan dihapus dari daftar."),
      tombol: "Hapus",
      bahaya: true,
    });
    if (!ya) return;
    const { data: hasil, error } = await supabase.from("lokasi_fisik").delete().eq("id", l.id).select("id");
    if (error) {
      // 23503: masih dipakai arsip (FK restrict), termasuk arsip yang baru ditambahkan orang lain
      toast(error.code === "23503" ? "Lokasi masih dipakai arsip, tidak bisa dihapus." : pesanGalat(error, "Lokasi gagal dihapus."), "bahaya");
      await muatUlang();
      return;
    }
    if (!hasil?.length) {
      toast("Lokasi tidak ditemukan atau sudah dihapus.", "bahaya");
      await muatUlang();
      return;
    }
    await muatUlang();
    toast("Lokasi dihapus.", "sukses");
  }

  gambar();
  return kartu;
}

// =====================================================================
// Panel: Profil unit
// =====================================================================
function panelUnit(data, sesi) {
  const pesan = el("div", { class: "peringatan peringatan-bahaya", role: "alert", hidden: true });
  const nama = el("input", { id: idUnik("unit"), maxlength: 150, value: data.unit.nama ?? "" });
  const alamat = el("textarea", { id: idUnik("unit"), maxlength: 500, rows: 3 });
  alamat.value = data.unit.alamat ?? "";
  const tombol = el("button", { type: "submit", class: "tombol tombol-primer", text: "Simpan" });

  const form = el(
    "form",
    { class: "kartu-isi form-unit", novalidate: true },
    pesan,
    el(
      "div",
      { class: "bidang" },
      el("label", { class: "bidang-label", for: nama.id, text: "Nama sekolah" }),
      nama,
      el("p", { class: "bidang-bantuan", text: "Tampil di halaman Masuk, sidebar, judul tab, laporan, dan hasil cetak. Bila dikosongkan, yang tampil hanya \"Arsip Digital\"." }),
    ),
    el("div", { class: "bidang" }, el("label", { class: "bidang-label", for: alamat.id, text: "Alamat" }), alamat),
    tombol,
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    pesan.hidden = true;
    const n = nama.value.trim();
    tombol.disabled = true;
    const ubahan = { nama: n, alamat: alamat.value.trim() || null };
    const { data: hasil, error } = await supabase.from("unit").update(ubahan).eq("id", sesi.unit_id).select("id");
    tombol.disabled = false;
    if (error || !hasil?.length) {
      const teks = error ? pesanGalat(error, "Profil sekolah gagal disimpan.") : "Anda tidak punya hak mengubah profil sekolah.";
      isi(pesan, ikon("peringatan", 18), el("span", { text: teks }));
      pesan.hidden = false;
      return;
    }
    Object.assign(data.unit, ubahan);
    // Nama baru langsung dipakai di halaman ini (selalu lewat textContent)
    sesi.unit_nama = n || null;
    document.title = judulTab("Pengaturan", sesi.unit_nama);
    pasangKaki(sesi.unit_nama);
    toast("Profil sekolah berhasil disimpan. Sidebar memakai nama baru setelah halaman dimuat ulang.", "sukses");
  });

  const teksKuota = el("dd", { text: "Menghitung…" });
  ambilRingkasanPenyimpanan()
    .then(({ totalByte }) => {
      teksKuota.textContent = `${formatUkuran(totalByte)} dari ${formatUkuran(KUOTA_STORAGE)} terpakai`;
    })
    .catch((err) => {
      console.error(err);
      teksKuota.textContent = "Belum bisa dihitung. Coba muat ulang halaman.";
    });

  return el(
    "div",
    { class: "grid-dua grid-pengaturan" },
    el(
      "div",
      { class: "tumpuk" },
      el("section", { class: "kartu", "aria-labelledby": "judul-unit" }, el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-unit", text: "Profil sekolah" })), form),
      kartuLogo(data, sesi),
    ),
    el(
      "section",
      { class: "kartu", "aria-labelledby": "judul-batas" },
      el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-batas", text: "Batas sistem" })),
      el(
        "dl",
        { class: "info-daftar" },
        el("dt", { text: "Jenjang" }),
        el("dd", { text: data.unit.jenjang }),
        el("dt", { text: "Ukuran file maks." }),
        el("dd", { text: formatUkuran(MAKS_BYTE) }),
        el("dt", { text: "Tipe file" }),
        el("dd", { text: "PDF, JPG, PNG, DOCX" }),
        el("dt", { text: "Kuota penyimpanan" }),
        teksKuota,
      ),
      el("p", { class: "kartu-isi catatan-kecil", text: "Batas ini berlaku untuk semua pengguna dan tidak bisa diubah dari halaman ini." }),
    ),
  );
}

// =====================================================================
// Logo sekolah (Master Admin)
//   * Hanya PNG/JPG/WebP, maks. 1 MB. SVG ditolak. Isi file dicek dari
//     beberapa byte pertamanya (magic bytes) dan harus bisa dibaca
//     sebagai gambar; tipe yang dikirim ke Storage diambil dari hasil
//     cek ini, bukan dari nama file.
//   * Bucket 'logo' (17-identitas-unit.sql) juga menolak tipe lain dan
//     file > 1 MB; trigger jaga_logo_unit memastikan unit.logo hanya
//     menunjuk file logo yang sah di folder unit ini.
//   * Ganti logo = file baru (nama acak), lalu file lama dihapus.
// =====================================================================
const LOGO_MAKS_BYTE = 1024 * 1024;
const BUCKET_LOGO = "logo";

/** {tipe, ext} dari magic bytes, atau null bila bukan PNG/JPG/WebP. */
async function kenaliGambar(file) {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const sama = (awal, pola) => pola.every((v, i) => b[awal + i] === v);
  if (sama(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { tipe: "image/png", ext: "png" };
  if (sama(0, [0xff, 0xd8, 0xff])) return { tipe: "image/jpeg", ext: "jpg" };
  // "RIFF" .... "WEBP"
  if (sama(0, [0x52, 0x49, 0x46, 0x46]) && sama(8, [0x57, 0x45, 0x42, 0x50])) return { tipe: "image/webp", ext: "webp" };
  return null;
}

/** Pesan galat (string) atau {tipe, ext} bila file boleh diunggah. */
async function periksaLogo(file) {
  if (!file) return "Pilih file logo dulu.";
  if (file.size === 0) return "File kosong.";
  if (file.size > LOGO_MAKS_BYTE) return `Ukuran logo maksimal ${formatUkuran(LOGO_MAKS_BYTE)}.`;
  const jenis = await kenaliGambar(file);
  if (!jenis) return "Logo harus berupa gambar PNG, JPG, atau WebP (SVG tidak diterima).";
  // Pastikan benar-benar bisa dibaca sebagai gambar (bukan hanya awalannya)
  try {
    const gambar = await createImageBitmap(file);
    gambar.close();
  } catch {
    return "File gambar rusak atau tidak bisa dibaca.";
  }
  return jenis;
}

function kartuLogo(data, sesi) {
  const pesan = el("div", { class: "peringatan peringatan-bahaya", role: "alert", hidden: true });
  const pratinjau = el("img", { alt: "Logo sekolah saat ini", width: "56", height: "56" });
  const keterangan = el("p", { class: "catatan-kecil" });
  const input = el("input", { type: "file", id: idUnik("logo"), accept: "image/png,image/jpeg,image/webp", class: "sr-only" });
  const tombolPilih = el("label", { class: "tombol tombol-sekunder tombol-kecil", for: input.id }, ikon("unggah", 16), el("span", { text: "Pilih logo" }));
  const tombolHapus = el("button", { type: "button", class: "tombol tombol-hantu tombol-kecil", on: { click: () => hapusLogo() } }, ikon("sampah", 16), "Hapus logo");
  let sibuk = false;

  function gambar() {
    const url = urlLogo(data.unit.logo);
    pasangGambarLogo(pratinjau, url);
    keterangan.textContent = url ? "Logo sekolah sedang dipakai." : "Belum ada logo; memakai ikon bawaan aplikasi.";
    tombolHapus.hidden = !url;
    // Terapkan langsung di halaman ini
    const logoSidebar = document.getElementById("logo-sidebar");
    if (logoSidebar) pasangGambarLogo(logoSidebar, url);
    pasangFavicon(url);
  }

  function tampilkanPesan(teks) {
    isi(pesan, ikon("peringatan", 18), el("span", { text: teks }));
    pesan.hidden = false;
  }

  function setSibuk(v) {
    sibuk = v;
    input.disabled = v;
    tombolHapus.disabled = v;
    tombolPilih.classList.toggle("nonaktif", v);
  }

  /** Simpan path logo baru (atau null) ke unit; true bila berhasil. */
  async function simpanPath(path) {
    const { data: hasil, error } = await supabase.from("unit").update({ logo: path }).eq("id", sesi.unit_id).select("id");
    if (error || !hasil?.length) {
      tampilkanPesan(error ? pesanGalat(error, "Logo gagal disimpan.") : "Anda tidak punya hak mengubah logo sekolah.");
      return false;
    }
    return true;
  }

  /** Hapus file lama; gagal hanya diberitahukan (file tidak dipakai lagi). */
  async function hapusFile(path) {
    if (!path) return;
    const { error } = await supabase.storage.from(BUCKET_LOGO).remove([path]);
    if (error) {
      console.error(error);
      toast("Logo lama belum terhapus dari penyimpanan. Tidak berbahaya, hanya memakai sedikit ruang.");
    }
  }

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file || sibuk) return;
    pesan.hidden = true;
    setSibuk(true);
    try {
      const hasil = await periksaLogo(file);
      if (typeof hasil === "string") return tampilkanPesan(hasil);

      const lama = data.unit.logo;
      const path = `${sesi.unit_id}/logo-${crypto.randomUUID()}.${hasil.ext}`;
      const { error } = await supabase.storage.from(BUCKET_LOGO).upload(path, file, {
        contentType: hasil.tipe,
        cacheControl: "31536000", // nama file selalu baru, aman disimpan lama
        upsert: false,
      });
      if (error) return tampilkanPesan(pesanGalat(error, "Logo gagal diunggah."));

      if (!(await simpanPath(path))) {
        await hapusFile(path); // batal: jangan tinggalkan file yatim
        return;
      }
      data.unit.logo = path;
      gambar();
      await hapusFile(lama);
      toast("Logo sekolah berhasil diganti.", "sukses");
    } finally {
      setSibuk(false);
    }
  });

  async function hapusLogo() {
    if (sibuk || !data.unit.logo) return;
    const ya = await konfirmasi({
      judul: "Hapus logo sekolah?",
      pesan: "Halaman Masuk, sidebar, dan ikon tab akan kembali memakai ikon bawaan aplikasi.",
      tombol: "Hapus logo",
      bahaya: true,
    });
    if (!ya) return;
    pesan.hidden = true;
    setSibuk(true);
    try {
      const lama = data.unit.logo;
      if (!(await simpanPath(null))) return;
      data.unit.logo = null;
      gambar();
      await hapusFile(lama);
      toast("Logo dihapus. Sekarang memakai ikon bawaan.", "sukses");
    } finally {
      setSibuk(false);
    }
  }

  gambar();

  return el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-logo" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-logo", text: "Logo sekolah" })),
    el(
      "div",
      { class: "kartu-isi" },
      pesan,
      el("div", { class: "logo-pratinjau" }, pratinjau, keterangan),
      el("div", { class: "grup-aksi" }, input, tombolPilih, tombolHapus),
      el("p", { class: "bidang-bantuan", text: `PNG, JPG, atau WebP, maksimal ${formatUkuran(LOGO_MAKS_BYTE)}. Sebaiknya persegi (misalnya 256 × 256 piksel). Tampil di halaman Masuk, sidebar, dan ikon tab browser.` }),
    ),
  );
}

// =====================================================================
// Panel: File sisa upload (Operator)
//   File yang tidak dipakai arsip mana pun (termasuk Tempat Sampah) dan
//   berumur > 24 jam. Penentu sebenarnya adalah database & policy
//   storage; halaman ini hanya menampilkan dan meminta penghapusan.
// =====================================================================
const PER_HAPUS = 100; // nama file per permintaan Storage API

function panelFileSisa() {
  const tbody = el("tbody");
  const ringkasan = el("span", { text: "" });
  const tombolMuat = el("button", { type: "button", class: "tombol tombol-sekunder tombol-kecil", on: { click: () => muat() } }, ikon("reset", 16), "Muat ulang");
  const tombolHapus = el("button", { type: "button", class: "tombol tombol-bahaya tombol-kecil", disabled: true, on: { click: () => bersihkan() } }, ikon("sampah", 16), "Hapus semua");
  let daftar = [];
  let sibuk = false;

  const kartu = el(
    "section",
    { class: "kartu", "aria-labelledby": "judul-file-sisa" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-file-sisa", text: "File sisa upload" }), el("div", { class: "grup-aksi" }, tombolMuat, tombolHapus)),
    el(
      "p",
      { class: "kartu-isi catatan-kecil" },
      "File yang terunggah tetapi tidak dipakai arsip mana pun, misalnya karena form tidak jadi disimpan. ",
      "Hanya file berumur lebih dari 24 jam yang ditampilkan, supaya upload yang sedang berlangsung tidak ikut terhapus. ",
      "File arsip di Tempat Sampah tidak termasuk.",
    ),
    el(
      "div",
      { class: "tabel-wadah" },
      el(
        "table",
        { class: "tabel tabel-responsif" },
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            el("th", { scope: "col", text: "File" }),
            el("th", { scope: "col", class: "kanan", text: "Ukuran" }),
            el("th", { scope: "col", text: "Diunggah" }),
          ),
        ),
        tbody,
      ),
    ),
    el("div", { class: "kaki-tabel" }, ringkasan),
  );

  function pesan(teks) {
    isi(tbody, el("tr", {}, el("td", { class: "kosong", colspan: 3, text: teks })));
  }

  function gambar() {
    const total = daftar.reduce((n, f) => n + Number(f.ukuran ?? 0), 0);
    ringkasan.textContent = daftar.length ? `${formatAngka(daftar.length)} file · ${formatUkuran(total)}` : "";
    tombolHapus.disabled = sibuk || daftar.length === 0;
    tombolMuat.disabled = sibuk;
    if (!daftar.length) {
      pesan("Tidak ada file sisa. Penyimpanan bersih.");
      return;
    }
    isi(
      tbody,
      daftar.map((f) =>
        el(
          "tr",
          {},
          // Nama file berupa UUID buatan sistem; tetap ditampilkan sebagai teks
          el("td", { class: "sel-utama", "data-label": "File" }, el("span", { class: "sel-judul", text: String(f.nama).split("/").pop() }), el("span", { class: "sel-sub", text: `Folder ${String(f.nama).split("/")[1] ?? "—"}` })),
          el("td", { class: "kanan sel-nowrap", "data-label": "Ukuran", text: formatUkuran(Number(f.ukuran ?? 0)) }),
          el("td", { class: "sel-tanggal", "data-label": "Diunggah" }, el("time", { datetime: f.dibuat_pada, text: formatWaktu(f.dibuat_pada) })),
        ),
      ),
    );
  }

  async function muat() {
    sibuk = true;
    tombolHapus.disabled = true;
    tombolMuat.disabled = true;
    pesan("Memeriksa penyimpanan…");
    const { data, error } = await supabase.rpc("daftar_file_sisa");
    sibuk = false;
    if (error) {
      daftar = [];
      gambar();
      pesan(pesanGalat(error, "Gagal memeriksa file sisa. Coba muat ulang."));
      return;
    }
    daftar = Array.isArray(data) ? data : [];
    gambar();
  }

  async function bersihkan() {
    const jumlah = daftar.length;
    if (!jumlah) return;
    const ya = await konfirmasi({
      judul: "Hapus file sisa?",
      pesan: el("p", {}, el("strong", { text: `${formatAngka(jumlah)} file` }), " yang tidak dipakai arsip mana pun akan dihapus permanen dari penyimpanan. Tindakan ini tidak bisa dibatalkan."),
      tombol: "Hapus semua",
      bahaya: true,
    });
    if (!ya) return;

    sibuk = true;
    gambar();
    const nama = daftar.map((f) => String(f.nama));
    const terhapus = [];
    let galatTerakhir = null;
    for (let i = 0; i < nama.length; i += PER_HAPUS) {
      // Policy arsip_file_delete memeriksa ulang di server: unit sendiri,
      // Operator, dan file tidak dipakai arsip aktif
      const { data, error } = await supabase.storage.from(BUCKET).remove(nama.slice(i, i + PER_HAPUS));
      if (error) {
        galatTerakhir = error;
        continue;
      }
      for (const o of data ?? []) if (typeof o?.name === "string") terhapus.push(o.name);
    }

    if (terhapus.length) {
      // Pencatat log memeriksa sendiri bahwa file memang sudah tidak ada
      const { error } = await supabase.rpc("catat_bersihkan_file", { p_nama: terhapus });
      if (error) console.error(error);
    }

    sibuk = false;
    if (galatTerakhir) {
      toast(pesanGalat(galatTerakhir, "Sebagian file gagal dihapus."), "bahaya");
    } else if (terhapus.length < jumlah) {
      toast(`${formatAngka(terhapus.length)} dari ${formatAngka(jumlah)} file dihapus. Sisanya mungkin sudah dipakai arsip atau dihapus orang lain.`);
    } else {
      toast(`${formatAngka(terhapus.length)} file sisa dihapus.`, "sukses");
    }
    await muat();
  }

  muat();
  return kartu;
}

// =====================================================================
// Panel: Ganti password (semua peran)
// =====================================================================
function panelPassword(sesi) {
  const wadah = el("div");
  const pasang = () =>
    isi(
      wadah,
      buatFormGantiPassword({
        sesi,
        // Sama seperti halaman Ganti Password: keluar lalu masuk dengan password baru
        setelahBerhasil: () => keluar("password-diganti"),
      }),
    );
  pasang();

  return el(
    "section",
    { class: "kartu kartu-sempit", "aria-labelledby": "judul-password" },
    el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-password", text: "Ganti password" })),
    el(
      "div",
      { class: "kartu-isi form-password" },
      el("p", { class: "teks-sedang", text: "Masukkan password lama, lalu password baru minimal 10 karakter yang berisi huruf dan angka." }),
      wadah,
    ),
  );
}

// ---------------------------------------------------------------------
function tombolIkon(namaIkon, label, aksi, bahaya = false) {
  return el(
    "button",
    { type: "button", class: `tombol-aksi${bahaya ? " bahaya" : ""}`, title: label, "aria-label": label, on: { click: aksi } },
    ikon(namaIkon, 18),
  );
}

