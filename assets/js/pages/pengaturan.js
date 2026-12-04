// =====================================================================
// Halaman Pengaturan
//   Operator : Kategori, Lokasi fisik, Profil unit, Ganti password
//   Lainnya  : Ganti password saja
//
// Yang menegakkan aturan di Tahap 7 adalah database, bukan halaman ini:
//   * insert/update kategori, lokasi, unit hanya Operator (02-rls.sql)
//   * kategori TIDAK punya grant delete → hanya bisa dinonaktifkan
//   * maksimal dua tingkat + induk satu unit (trigger jaga_tingkat_kategori,
//     jaga_unit_relasi_kategori di 04-trigger.sql)
//   * lokasi yang masih dipakai arsip tidak bisa dihapus (FK restrict)
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { buatFormGantiPassword } from "../password.js";
import { el, isi, ikon, idUnik, formatAngka, formatUkuran, konfirmasi, dialogForm, toast } from "../utils.js";
import { UNIT, KATEGORI, LOKASI, ARSIP, KUOTA_STORAGE, labelLokasi } from "../data-contoh.js";

const MAKS_UPLOAD = 5 * 1024 * 1024;

const sesi = wajibLogin("pengaturan");

if (sesi) {
  pasangLayout(sesi, { halaman: "pengaturan", judul: "Pengaturan" });
  mulai(sesi);
}

function mulai(sesi) {
  const panel = document.getElementById("panel");

  if (sesi.peran !== "operator") {
    document.getElementById("sub-judul").textContent = "Password akun Anda.";
    isi(panel, panelPassword(sesi));
    return;
  }

  // MODE DEMO: salinan data, perubahan hanya selama halaman terbuka
  const data = {
    kategori: structuredClone(KATEGORI),
    lokasi: structuredClone(LOKASI),
    unit: structuredClone(UNIT),
  };

  const BAGIAN = [
    { id: "kategori", label: "Kategori", ikon: "kategori", buat: () => panelKategori(data) },
    { id: "lokasi", label: "Lokasi fisik", ikon: "arsip", buat: () => panelLokasi(data) },
    { id: "unit", label: "Profil unit", ikon: "info", buat: () => panelUnit(data) },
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

  const jumlahArsip = (id) => ARSIP.filter((a) => a.dihapus_pada === null && a.kategori_id === id).length;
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

        await jeda();
        if (baru) {
          data.kategori.push({ id: `k-baru-${Date.now()}`, unit_id: UNIT.id, nama: n, induk_id: indukId, aktif: true, urutan: u });
        } else {
          Object.assign(k, { nama: n, induk_id: indukId, urutan: u });
        }
        return null;
      },
    });
    if (ok) {
      gambar();
      toast(baru ? "Kategori ditambahkan (demo)." : "Kategori disimpan (demo).", "sukses");
    }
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
    await jeda();
    k.aktif = false;
    for (const s of subAktif) s.aktif = false;
    gambar();
    toast("Kategori dinonaktifkan (demo).", "sukses");
  }

  async function aktifkan(k) {
    const induk = k.induk_id ? data.kategori.find((x) => x.id === k.induk_id) : null;
    if (induk && !induk.aktif) {
      toast(`Aktifkan dulu kategori utamanya (${induk.nama}).`, "bahaya");
      return;
    }
    await jeda();
    k.aktif = true;
    gambar();
    toast(
      k.induk_id === null && anak(k.id).some((s) => !s.aktif)
        ? "Kategori diaktifkan. Sub-kategori yang nonaktif bisa diaktifkan satu per satu."
        : "Kategori diaktifkan (demo).",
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
  const dipakai = (id) => ARSIP.filter((a) => a.lokasi_id === id).length;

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
        await jeda();
        if (l) Object.assign(l, v);
        else data.lokasi.push({ id: `l-baru-${Date.now()}`, unit_id: UNIT.id, ...v });
        return null;
      },
    });
    if (ok) {
      gambar();
      toast(l ? "Lokasi disimpan (demo)." : "Lokasi ditambahkan (demo).", "sukses");
    }
  }

  async function hapus(l) {
    const ya = await konfirmasi({
      judul: "Hapus lokasi?",
      pesan: el("p", {}, el("strong", { text: labelLokasi(l) }), " belum dipakai arsip mana pun dan akan dihapus dari daftar."),
      tombol: "Hapus",
      bahaya: true,
    });
    if (!ya) return;
    await jeda();
    data.lokasi = data.lokasi.filter((x) => x.id !== l.id);
    gambar();
    toast("Lokasi dihapus (demo).", "sukses");
  }

  gambar();
  return kartu;
}

// =====================================================================
// Panel: Profil unit
// =====================================================================
function panelUnit(data) {
  const pesan = el("div", { class: "peringatan peringatan-bahaya", role: "alert", hidden: true });
  const nama = el("input", { id: idUnik("unit"), maxlength: 150, required: true, value: data.unit.nama });
  const alamat = el("textarea", { id: idUnik("unit"), maxlength: 500, rows: 3 });
  alamat.value = data.unit.alamat ?? "";
  const tombol = el("button", { type: "submit", class: "tombol tombol-primer", text: "Simpan" });

  const form = el(
    "form",
    { class: "kartu-isi form-unit", novalidate: true },
    pesan,
    el("div", { class: "bidang" }, el("label", { class: "bidang-label wajib", for: nama.id, text: "Nama unit" }), nama, el("p", { class: "bidang-bantuan", text: "Tampil di sidebar, judul laporan, dan hasil cetak." })),
    el("div", { class: "bidang" }, el("label", { class: "bidang-label", for: alamat.id, text: "Alamat" }), alamat),
    el("div", { class: "bidang" }, el("span", { class: "bidang-label", text: "Logo" }), el("p", { class: "catatan-kecil", text: "Unggah logo menyusul di Tahap 8." })),
    tombol,
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    pesan.hidden = true;
    const n = nama.value.trim();
    if (!n) {
      isi(pesan, ikon("peringatan", 18), el("span", { text: "Nama unit wajib diisi." }));
      pesan.hidden = false;
      return;
    }
    tombol.disabled = true;
    await jeda();
    tombol.disabled = false;
    Object.assign(data.unit, { nama: n, alamat: alamat.value.trim() || null });
    toast("Profil unit disimpan (demo).", "sukses");
  });

  const terpakai = ARSIP.reduce((n, a) => n + (a.file_ukuran ?? 0), 0);

  return el(
    "div",
    { class: "grid-dua grid-pengaturan" },
    el("section", { class: "kartu", "aria-labelledby": "judul-unit" }, el("div", { class: "kartu-kepala" }, el("h2", { id: "judul-unit", text: "Profil unit" })), form),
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
        el("dd", { text: formatUkuran(MAKS_UPLOAD) }),
        el("dt", { text: "Tipe file" }),
        el("dd", { text: "PDF, JPG, PNG, DOCX" }),
        el("dt", { text: "Kuota storage" }),
        el("dd", { text: `${formatUkuran(terpakai)} dari ${formatUkuran(KUOTA_STORAGE)} terpakai` }),
      ),
      el("p", { class: "kartu-isi catatan-kecil", text: "Batas ini dijaga oleh bucket storage dan database, jadi tidak bisa diubah dari halaman ini." }),
    ),
  );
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
        setelahBerhasil: () => toast("Password berhasil diganti (demo).", "sukses"),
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

const jeda = () => new Promise((r) => setTimeout(r, 300));
