// =====================================================================
// Halaman Tambah / Edit Arsip
//
// Validasi file di sini hanya untuk kenyamanan. Pengaman sebenarnya:
// batas ukuran & tipe di bucket (03-storage.sql), policy storage, dan
// trigger jaga_kolom_arsip (04-trigger.sql).
//
// Urutan simpan:
//   1. path = `${unit_id}/${tahun}/${crypto.randomUUID()}.${ext}`
//      (pola yang sama dipaksa policy storage arsip_file_insert)
//   2. upload ke bucket `arsip`, contentType dari ekstensi, upsert: false
//   3. insert/update baris arsip dengan file_path tsb. Trigger memeriksa
//      bahwa file itu memang unggahan user ini.
//   4. bila langkah 3 gagal, hapus file yang baru diunggah;
//      bila edit dengan file baru berhasil, hapus file lama.
//   File yang gagal dihapus jadi "file sisa upload" (dibersihkan Tahap 8).
// =====================================================================

import { wajibLogin, bisaUbahArsip } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { BUCKET, MAKS_BYTE, ambilKategori, ambilLokasi, labelLokasi, pesanGalat, pohonKategori } from "../data.js";
import { el, isi, ikon, formatUkuran, isiPilihanKategori, konfirmasi, simpanPesanKilat } from "../utils.js";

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

const sesi = await wajibLogin("arsip-form");

if (sesi) {
  const id = new URLSearchParams(location.search).get("id");
  const judulHalaman = id ? "Edit Arsip" : "Tambah Arsip";
  pasangLayout(sesi, { halaman: id ? "arsip" : "arsip-form", judul: judulHalaman });
  mulai(sesi, id);
}

async function mulai(sesi, id) {
  const form = document.getElementById("form-arsip");
  const f = (nama) => document.getElementById(nama);

  f("tombol-kembali").prepend(ikon("kembali", 18));
  f("ikon-unggah").append(ikon("unggah", 22));

  // --- Data pendukung ---
  let kategori;
  let lokasi;
  let lama = null;
  try {
    const muat = [ambilKategori(), ambilLokasi()];
    if (id) {
      muat.push(
        supabase
          .from("arsip")
          .select("id, nomor_arsip, judul, kategori_id, tanggal_dokumen, tahun, asal_tujuan, keterangan, rahasia, lokasi_id, file_path, file_nama, file_ukuran, file_tipe, dibuat_oleh, dihapus_pada")
          .eq("id", id)
          .is("dihapus_pada", null)
          .maybeSingle()
          .then(({ data, error }) => {
            // id bukan uuid -> anggap tidak ditemukan
            if (error && error.code !== "22P02") throw error;
            return data ?? null;
          }),
      );
    }
    [kategori, lokasi, lama] = await Promise.all(muat);
  } catch (err) {
    tolak(pesanGalat(err, "Gagal memuat data. Coba muat ulang halaman."));
    return;
  }

  // --- Mode edit: arsip harus terlihat (RLS) & boleh diubah ---
  if (id) {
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

  // --- Pilihan (kategori nonaktif tidak bisa dipilih, kecuali yang sedang dipakai) ---
  isiPilihanKategori(f("kategori"), pohonKategori(kategori, { pertahankan: lama?.kategori_id ?? null }), {
    teksKosong: "Pilih kategori…",
  });
  isi(
    f("lokasi"),
    el("option", { value: "", text: "Belum ditentukan" }),
    lokasi.map((l) => el("option", { value: l.id, text: `${labelLokasi(l)}${l.keterangan ? ` (${l.keterangan})` : ""}` })),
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
      "setelah disimpan sebagai Privat, Anda tidak bisa lagi melihat, membuka, atau mengubah arsip ini. Hanya Master Admin dan Admin yang bisa.",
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
        judul: "Simpan sebagai Privat?",
        pesan: "Setelah disimpan, Anda tidak bisa lagi melihat atau membuka arsip ini. Pastikan data dan file sudah benar.",
        tombol: "Ya, simpan sebagai Privat",
        bahaya: true,
      });
      if (!ya) return;
    }

    const tombol = f("tombol-simpan");
    const teksTombol = tombol.textContent;
    tombol.disabled = true;

    const gagal = (teks) => {
      pesanForm.replaceChildren(ikon("peringatan", 18), el("span", { text: teks }));
      pesanForm.hidden = false;
      pesanForm.scrollIntoView({ block: "center" });
      tombol.disabled = false;
      tombol.textContent = teksTombol;
    };

    const rahasia = f("rahasia").checked;
    const nilai = {
      judul: f("judul").value.trim(),
      nomor_arsip: f("nomor").value.trim() || null,
      kategori_id: f("kategori").value,
      tanggal_dokumen: f("tanggal").value || null,
      tahun,
      asal_tujuan: f("asal").value.trim() || null,
      keterangan: f("keterangan").value.trim() || null,
      rahasia,
      lokasi_id: f("lokasi").value || null,
    };

    // 1–2. Unggah file baru ke folder unit sendiri
    let pathBaru = null;
    if (fileBaru) {
      tombol.textContent = "Mengunggah file…";
      const ext = ekstensi(fileBaru.name);
      pathBaru = `${sesi.unit_id}/${tahun}/${crypto.randomUUID()}.${ext === "jpeg" ? "jpg" : ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(pathBaru, fileBaru, {
        contentType: TIPE_FILE[ext].mime,
        upsert: false,
      });
      if (error) return gagal(pesanGalat(error, "File gagal diunggah. Coba lagi."));
      Object.assign(nilai, {
        file_path: pathBaru,
        file_nama: namaFileAman(fileBaru.name),
        file_ukuran: fileBaru.size,
        file_tipe: TIPE_FILE[ext].mime,
      });
    }

    // 3. Simpan baris arsip. Staf yang memberi tanda Rahasia tidak boleh
    //    membaca baris itu lagi (RLS), jadi jangan minta data kembalian.
    tombol.textContent = "Menyimpan…";
    const bisaDibacaLagi = !(sesi.peran === "staf" && rahasia);
    let idTersimpan = lama?.id ?? null;
    let error;
    if (lama && bisaDibacaLagi) {
      // 0 baris kembali = ditolak RLS (server tidak memberi pesan galat)
      const r = await supabase.from("arsip").update(nilai).eq("id", lama.id).is("dihapus_pada", null).select("id");
      error = r.error ?? (r.data?.length ? null : { code: "42501" });
    } else if (lama) {
      // Staf menandai Rahasia: baris tidak boleh dibaca lagi, jadi tanpa data kembalian
      ({ error } = await supabase.from("arsip").update(nilai).eq("id", lama.id).is("dihapus_pada", null));
    } else if (bisaDibacaLagi) {
      const r = await supabase.from("arsip").insert({ unit_id: sesi.unit_id, ...nilai }).select("id").single();
      error = r.error;
      idTersimpan = r.data?.id ?? null;
    } else {
      ({ error } = await supabase.from("arsip").insert({ unit_id: sesi.unit_id, ...nilai }));
    }

    if (error) {
      // 4. Batalkan unggahan supaya tidak jadi file sisa
      if (pathBaru) await hapusFile(pathBaru);
      return gagal(pesanGalat(error, "Arsip gagal disimpan. Coba lagi."));
    }

    // Edit dengan file baru: file lama tidak dipakai lagi
    if (lama?.file_path && pathBaru) await hapusFile(lama.file_path);

    simpanPesanKilat(lama ? "Perubahan arsip berhasil disimpan." : "Arsip baru berhasil disimpan.");
    location.assign(bisaDibacaLagi && idTersimpan ? `arsip-detail.html?id=${encodeURIComponent(idTersimpan)}` : "arsip.html");
  });
}

/** Hapus file (best effort). Bila gagal, file tercatat sebagai sisa upload. */
async function hapusFile(path) {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) console.error("File gagal dihapus:", path, error);
}

function ekstensi(nama) {
  return nama.split(".").pop()?.toLowerCase() ?? "";
}

/** Nama file asli untuk ditampilkan: tanpa karakter kontrol, maks 255. */
function namaFileAman(nama) {
  const bersih = String(nama).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (bersih || "dokumen").slice(-255);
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
  const ext = ekstensi(file.name);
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
