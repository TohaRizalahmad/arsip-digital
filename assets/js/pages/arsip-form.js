// =====================================================================
// Halaman Tambah / Edit Arsip
//
// Validasi file di sini hanya untuk kenyamanan. Pengaman sebenarnya:
// batas ukuran & tipe di bucket (03-storage.sql), policy storage, dan
// trigger jaga_kolom_arsip (04-trigger.sql).
//
// TAHAP 7 (urutan simpan):
//   1. path = `${unit_id}/${tahun}/${crypto.randomUUID()}.${ext}`
//   2. upload ke bucket `arsip` dengan contentType dari ekstensi,
//      upsert: false
//   3. insert/update baris arsip dengan file_path tsb.
//   4. bila langkah 3 gagal, hapus file yang baru diunggah.
// =====================================================================

import { wajibLogin, bisaUbahArsip } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { el, isi, ikon, formatUkuran, isiPilihanKategori, konfirmasi, simpanPesanKilat } from "../utils.js";
import { LOKASI, arsipTerlihat, labelLokasi, pohonKategori } from "../data-contoh.js";

const MAKS_BYTE = 5 * 1024 * 1024;

// Ekstensi yang diizinkan -> tipe MIME & tanda tangan awal file
const TIPE_FILE = {
  pdf: { mime: "application/pdf", awal: [[0x25, 0x50, 0x44, 0x46]] }, // %PDF
  jpg: { mime: "image/jpeg", awal: [[0xff, 0xd8, 0xff]] },
  jpeg: { mime: "image/jpeg", awal: [[0xff, 0xd8, 0xff]] },
  png: { mime: "image/png", awal: [[0x89, 0x50, 0x4e, 0x47]] },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    awal: [[0x50, 0x4b, 0x03, 0x04]], // ZIP
  },
};

const sesi = wajibLogin("arsip-form");

if (sesi) {
  const id = new URLSearchParams(location.search).get("id");
  const judulHalaman = id ? "Edit Arsip" : "Tambah Arsip";
  pasangLayout(sesi, { halaman: id ? "arsip" : "arsip-form", judul: judulHalaman });
  mulai(sesi, id);
}

function mulai(sesi, id) {
  const form = document.getElementById("form-arsip");
  const f = (nama) => document.getElementById(nama);

  f("tombol-kembali").prepend(ikon("kembali", 18));
  f("ikon-unggah").append(ikon("unggah", 22));

  // --- Mode edit: arsip harus terlihat & boleh diubah ---
  let lama = null;
  if (id) {
    lama = arsipTerlihat(sesi.peran).find((a) => a.id === id && a.dihapus_pada === null) ?? null;
    f("judul-halaman").textContent = "Edit Arsip";
    f("sub-halaman").textContent = "Ubah data arsip atau ganti file dokumennya.";
    const kembali = lama ? `arsip-detail.html?id=${encodeURIComponent(lama.id)}` : "arsip.html";
    f("tombol-kembali").href = kembali;
    f("tombol-batal").href = kembali;

    // Pesan sama untuk "tidak ada" dan "tidak boleh" (seperti RLS)
    if (!lama || !bisaUbahArsip(lama, sesi)) {
      tolak(lama ? "Anda tidak punya hak mengubah arsip ini." : "Arsip tidak ditemukan atau Anda tidak punya akses.");
      return;
    }
  }

  // --- Pilihan ---
  isiPilihanKategori(f("kategori"), pohonKategori(), { teksKosong: "Pilih kategori…" });
  isi(
    f("lokasi"),
    el("option", { value: "", text: "Belum ditentukan" }),
    LOKASI.map((l) => el("option", { value: l.id, text: `${labelLokasi(l)}${l.keterangan ? ` (${l.keterangan})` : ""}` })),
  );

  // --- Isi nilai ---
  if (lama) {
    f("judul").value = lama.judul;
    f("nomor").value = lama.nomor_arsip ?? "";
    f("kategori").value = lama.kategori_id;
    f("tanggal").value = lama.tanggal_dokumen ?? "";
    f("tahun").value = String(lama.tahun);
    f("asal").value = lama.asal_tujuan ?? "";
    f("keterangan").value = lama.keterangan ?? "";
    f("rahasia").checked = lama.rahasia;
    f("lokasi").value = lama.lokasi_id ?? "";
    f("tombol-simpan").textContent = "Simpan perubahan";
  } else {
    f("tahun").value = String(new Date().getFullYear());
  }

  // --- Tahun mengikuti tanggal ---
  f("tanggal").addEventListener("change", () => {
    const t = f("tanggal").value.slice(0, 4);
    if (/^\d{4}$/.test(t)) f("tahun").value = t;
  });

  // --- Hitung karakter keterangan ---
  const hitung = () => (f("hitung-ket").textContent = `${f("keterangan").value.length}/2000`);
  f("keterangan").addEventListener("input", hitung);
  hitung();

  // --- Peringatan Rahasia untuk Staf ---
  const peringatanStaf = f("peringatan-staf");
  peringatanStaf.append(
    ikon("peringatan", 18),
    el(
      "span",
      {},
      el("strong", { text: "Perhatian: " }),
      "setelah disimpan sebagai Rahasia, Anda (Staf) tidak bisa lagi melihat, membuka, atau mengubah arsip ini. Hanya Operator dan Kepala Sekolah yang bisa.",
    ),
  );
  const cekRahasia = () => {
    peringatanStaf.hidden = !(sesi.peran === "staf" && f("rahasia").checked);
  };
  f("rahasia").addEventListener("change", cekRahasia);
  cekRahasia();

  // --- File ---
  let fileBaru = null;
  const area = f("area-unggah");
  const inputFile = f("file");
  const pesanFile = f("pesan-file");

  const tampilkanBerkas = () => {
    const wadah = f("berkas-terpilih");
    if (fileBaru) {
      wadah.replaceChildren(
        kartuBerkas(fileBaru.name, `${formatUkuran(fileBaru.size)} · file baru`, () => {
          fileBaru = null;
          inputFile.value = "";
          tampilkanBerkas();
        }),
      );
    } else if (lama?.file_nama) {
      wadah.replaceChildren(kartuBerkas(lama.file_nama, `${formatUkuran(lama.file_ukuran)} · file saat ini`));
    } else {
      wadah.replaceChildren();
    }
  };

  const pilihFile = async (file) => {
    pesanFile.hidden = true;
    if (!file) return;
    const salah = await periksaFile(file);
    if (salah) {
      pesanFile.textContent = salah;
      pesanFile.hidden = false;
      inputFile.value = "";
      return;
    }
    fileBaru = file;
    tampilkanBerkas();
  };

  inputFile.addEventListener("change", () => pilihFile(inputFile.files[0]));
  area.addEventListener("dragover", (e) => {
    e.preventDefault();
    area.classList.add("seret");
  });
  area.addEventListener("dragleave", () => area.classList.remove("seret"));
  area.addEventListener("drop", (e) => {
    e.preventDefault();
    area.classList.remove("seret");
    pilihFile(e.dataTransfer?.files?.[0]);
  });
  tampilkanBerkas();

  // --- Simpan ---
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pesanForm = f("pesan-form");
    pesanForm.hidden = true;
    for (const n of form.querySelectorAll("[aria-invalid]")) n.removeAttribute("aria-invalid");

    const salah = [];
    const tandai = (idBidang, teks) => {
      f(idBidang).setAttribute("aria-invalid", "true");
      salah.push({ idBidang, teks });
    };

    if (!f("judul").value.trim()) tandai("judul", "Judul wajib diisi.");
    if (!f("kategori").value) tandai("kategori", "Kategori wajib dipilih.");
    const tahun = Number(f("tahun").value);
    if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 2100) tandai("tahun", "Tahun harus antara 1900 dan 2100.");
    if (!lama && !fileBaru) salah.push({ idBidang: "file", teks: "File dokumen wajib diunggah." });

    if (salah.length) {
      pesanForm.replaceChildren(
        ikon("peringatan", 18),
        el("div", {}, el("strong", { text: "Periksa kembali:" }), el("ul", {}, salah.map((s) => el("li", { text: s.teks })))),
      );
      pesanForm.hidden = false;
      f(salah[0].idBidang).focus();
      return;
    }

    // Staf menyimpan arsip Rahasia -> konfirmasi sekali lagi
    if (sesi.peran === "staf" && f("rahasia").checked) {
      const ya = await konfirmasi({
        judul: "Simpan sebagai Rahasia?",
        pesan: "Setelah disimpan, Anda tidak bisa lagi melihat atau membuka arsip ini. Pastikan data dan file sudah benar.",
        tombol: "Ya, simpan sebagai Rahasia",
        bahaya: true,
      });
      if (!ya) return;
    }

    const tombol = f("tombol-simpan");
    tombol.disabled = true;
    tombol.textContent = "Menyimpan…";
    await new Promise((r) => setTimeout(r, 600)); // MODE DEMO: meniru unggah & simpan

    simpanPesanKilat(lama ? "Perubahan arsip disimpan (demo)." : "Arsip baru disimpan (demo).");
    const masihTerlihat = !(sesi.peran === "staf" && f("rahasia").checked);
    location.assign(lama && masihTerlihat ? `arsip-detail.html?id=${encodeURIComponent(lama.id)}` : "arsip.html");
  });
}

function tolak(pesan) {
  const kotak = document.getElementById("pesan-akses");
  kotak.replaceChildren(ikon("kunci", 18), el("span", { text: pesan }));
  kotak.hidden = false;
  document.getElementById("form-arsip").hidden = true;
}

function kartuBerkas(nama, keterangan, hapus) {
  return el(
    "div",
    { class: "berkas" },
    el("span", { class: "ikon-berkas" }, ikon("file", 20)),
    el("div", { class: "berkas-info" }, el("strong", { text: nama, title: nama }), el("span", { text: keterangan })),
    hapus
      ? el(
          "button",
          { class: "tombol-aksi bahaya", type: "button", title: "Batalkan file", "aria-label": "Batalkan file", on: { click: hapus } },
          ikon("tutup", 18),
        )
      : null,
  );
}

/** Mengembalikan pesan salah, atau null bila file layak diunggah. */
async function periksaFile(file) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const tipe = TIPE_FILE[ext];
  if (!tipe) return "Tipe file tidak diizinkan. Gunakan PDF, JPG, PNG, atau DOCX.";
  if (file.size === 0) return "File kosong.";
  if (file.size > MAKS_BYTE) return `Ukuran file ${formatUkuran(file.size)}, melebihi batas 5 MB.`;
  if (file.type && file.type !== tipe.mime) return "Isi file tidak sesuai dengan ekstensinya.";

  // Cek tanda tangan awal file (mis. PDF selalu diawali "%PDF")
  const awal = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const cocok = tipe.awal.some((pola) => pola.every((b, i) => awal[i] === b));
  if (!cocok) return "Isi file tidak sesuai dengan ekstensinya.";
  return null;
}
