// =====================================================================
// Halaman Laporkan Bug (semua role)
//
// * Teks laporan dibaca semua pengguna unit (RLS). Pelapor, unit,
//   status awal, dan batas 10 laporan/hari dijaga trigger database.
// * Foto di bucket privat "bug" (2 MB, JPG/PNG). Hanya pelapor & Master
//   Admin yang bisa membukanya, lewat link sementara 60 detik.
// * Tandai diperbaiki & hapus hanya Master Admin (RLS). Hapus laporan
//   lalu fotonya; bila foto gagal dihapus, ia tidak dipakai laporan
//   mana pun dan boleh dibersihkan Master Admin kemudian.
// * Semua teks lewat el()/textContent. Log dicatat trigger.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import { supabase } from "../supabase.js";
import { ambilProfilUnit, pesanGalat } from "../data.js";
import { el, isi, ikon, formatAngka, formatUkuran, formatWaktu, konfirmasi, labelRole, tampilanKosong, toast, idUnik } from "../utils.js";

const BUCKET_BUG = "bug";
const MAKS_FOTO = 2 * 1024 * 1024;
const TIPE_FOTO = { "image/jpeg": "jpg", "image/png": "png" };
const UMUR_LINK_DETIK = 60;
// Link foto hanya diterima bila mengarah ke proyek Supabase sendiri
const ORIGIN_SUPABASE = "https://gcwvdifeulpnsblxpbcs.supabase.co";

// Pilihan halaman (teks saja; disimpan sebagai label, bukan URL)
const HALAMAN = [
  "Halaman Masuk",
  "Dashboard",
  "Data Arsip",
  "Tambah / Edit Arsip",
  "Detail Arsip",
  "Laporan",
  "Log Aktivitas",
  "Kelola User",
  "Tempat Sampah",
  "Pengumuman",
  "Pengaturan",
  "Bantuan",
  "Lainnya",
];

const sesi = await wajibLogin("laporan-bug");

if (sesi) {
  pasangLayout(sesi, { halaman: "laporan-bug", judul: "Laporkan Bug" });
  mulai(sesi);
}

async function mulai(sesi) {
  const masterAdmin = sesi.peran === "operator";
  const f = (id) => document.getElementById(id);
  const form = f("form-bug");
  const pesan = f("pesan-bug");
  const inputFoto = f("bug-foto");
  const daftarEl = f("daftar-bug");
  const info = f("info-bug");
  const filter = f("filter-status");

  f("peringatan-foto").prepend(ikon("peringatan", 18));
  isi(f("bug-halaman"), el("option", { value: "", text: "— Pilih halaman —" }), HALAMAN.map((h) => el("option", { value: h, text: h })));
  const hitung = () => (f("hitung-bug").textContent = `${f("bug-deskripsi").value.length}/2000`);
  f("bug-deskripsi").addEventListener("input", hitung);
  hitung();

  let laporan = [];
  let profil = new Map();

  // ---------------------------------------------------------------
  // Daftar
  // ---------------------------------------------------------------
  async function muat() {
    isi(daftarEl, el("p", { class: "kosong", text: "Memuat…" }));
    const [hasil, orang] = await Promise.all([
      supabase
        .from("laporan_bug")
        .select("id, pelapor, judul, deskripsi, halaman, foto_path, status, ditandai_oleh, dibuat_pada, diperbaiki_pada")
        .order("dibuat_pada", { ascending: false })
        .limit(200),
      ambilProfilUnit().catch((err) => {
        console.error(err);
        return [];
      }),
    ]);
    if (hasil.error) {
      isi(daftarEl, el("p", { class: "kosong", text: pesanGalat(hasil.error, "Gagal memuat laporan. Coba muat ulang halaman.") }));
      info.textContent = "";
      return;
    }
    laporan = hasil.data ?? [];
    profil = new Map(orang.map((p) => [p.id, p]));
    gambar();
  }

  function gambar() {
    const terpilih = filter.value ? laporan.filter((l) => l.status === filter.value) : laporan;
    const baru = laporan.filter((l) => l.status === "baru").length;
    info.textContent = laporan.length ? `${formatAngka(laporan.length)} laporan · ${formatAngka(baru)} belum diperbaiki` : "";

    if (!terpilih.length) {
      isi(
        daftarEl,
        tampilanKosong({
          ikon: "bug",
          judul: laporan.length ? "Tidak ada laporan dengan status ini" : "Belum ada laporan",
          pesan: laporan.length ? "Pilih status lain untuk melihat laporan lainnya." : "Bila menemukan masalah di aplikasi, laporkan lewat form di samping.",
        }),
      );
      return;
    }
    isi(daftarEl, terpilih.map(kartu));
  }

  function kartu(l) {
    const pelapor = profil.get(l.pelapor);
    const bolehFoto = l.foto_path && (masterAdmin || l.pelapor === sesi.id);
    const penanda = profil.get(l.ditandai_oleh);
    const idDetail = idUnik("bug");

    return el(
      "article",
      { class: `bug-kartu${l.status === "diperbaiki" ? " bug-selesai" : ""}` },
      el(
        "div",
        { class: "bug-kepala" },
        el("strong", { class: "bug-judul", text: l.judul }),
        l.status === "diperbaiki"
          ? el("span", { class: "lencana lencana-hijau" }, ikon("centang", 12), "Sudah diperbaiki")
          : el("span", { class: "lencana lencana-kuning", text: "Belum diperbaiki" }),
      ),
      el(
        "p",
        { class: "sel-sub" },
        `${pelapor?.nama_lengkap ?? "Pengguna"}${pelapor ? ` (${labelRole(pelapor.peran)})` : ""} · ${formatWaktu(l.dibuat_pada)}`,
        l.halaman ? ` · ${l.halaman}` : "",
      ),
      el("p", { class: "bug-deskripsi", id: idDetail, text: l.deskripsi }),
      l.status === "diperbaiki" && l.diperbaiki_pada
        ? el("p", { class: "sel-sub", text: `Ditandai diperbaiki${penanda ? ` oleh ${penanda.nama_lengkap}` : ""} · ${formatWaktu(l.diperbaiki_pada)}` })
        : null,
      el(
        "div",
        { class: "bug-aksi" },
        bolehFoto
          ? el("button", { type: "button", class: "tombol tombol-sekunder tombol-kecil", on: { click: (e) => lihatFoto(l, e.currentTarget) } }, ikon("mata", 16), "Lihat foto")
          : l.foto_path
            ? el("span", { class: "catatan-kecil", text: "Ada foto (hanya pelapor & Master Admin)" })
            : null,
        masterAdmin
          ? el(
              "button",
              { type: "button", class: "tombol tombol-sekunder tombol-kecil", on: { click: () => ubahStatus(l) } },
              ikon(l.status === "baru" ? "centang" : "reset", 16),
              l.status === "baru" ? "Tandai diperbaiki" : "Buka lagi",
            )
          : null,
        masterAdmin
          ? el("button", { type: "button", class: "tombol tombol-bahaya-garis tombol-kecil", title: "Hapus laporan", on: { click: () => hapus(l) } }, ikon("sampah", 16), "Hapus")
          : null,
      ),
    );
  }

  async function lihatFoto(l, tombol) {
    tombol.disabled = true;
    const { data, error } = await supabase.storage.from(BUCKET_BUG).createSignedUrl(l.foto_path, UMUR_LINK_DETIK);
    tombol.disabled = false;
    let url;
    try {
      url = new URL(data?.signedUrl);
    } catch {
      url = null;
    }
    if (error || !url || url.origin !== ORIGIN_SUPABASE) {
      if (error) console.error(error);
      toast("Foto tidak bisa dibuka. Coba lagi.", "bahaya");
      return;
    }
    const idJudul = idUnik("foto-judul");
    const dialog = el(
      "dialog",
      { class: "dialog dialog-foto", "aria-labelledby": idJudul },
      el(
        "div",
        { class: "dialog-foto-isi" },
        el("h2", { id: idJudul, text: `Foto: ${l.judul}` }),
        el("img", { src: url.href, alt: `Tangkapan layar laporan ${l.judul}`, referrerpolicy: "no-referrer" }),
        el("div", { class: "dialog-aksi" }, el("button", { type: "button", class: "tombol tombol-sekunder", text: "Tutup", on: { click: () => dialog.close() } })),
      ),
    );
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  async function ubahStatus(l) {
    const baru = l.status === "baru" ? "diperbaiki" : "baru";
    const { data, error } = await supabase.from("laporan_bug").update({ status: baru }).eq("id", l.id).select("id");
    if (error || !data?.length) {
      toast(error ? pesanGalat(error, "Status gagal diubah.") : "Anda tidak punya hak mengubah laporan ini.", "bahaya");
      return;
    }
    toast(baru === "diperbaiki" ? "Laporan ditandai sudah diperbaiki." : "Laporan dibuka lagi.", "sukses");
    muat();
  }

  async function hapus(l) {
    const ya = await konfirmasi({
      judul: "Hapus laporan?",
      pesan: el(
        "p",
        {},
        "Laporan ",
        el("strong", { text: `“${l.judul}”` }),
        l.foto_path ? " beserta fotonya" : "",
        " akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.",
      ),
      tombol: "Hapus",
      bahaya: true,
    });
    if (!ya) return;
    const { data, error } = await supabase.from("laporan_bug").delete().eq("id", l.id).select("id, foto_path");
    if (error || !data?.length) {
      toast(error ? pesanGalat(error, "Laporan gagal dihapus.") : "Laporan tidak ditemukan atau Anda tidak berhak menghapusnya.", "bahaya");
      return;
    }
    const foto = data[0].foto_path;
    if (foto) {
      const { error: eFoto } = await supabase.storage.from(BUCKET_BUG).remove([foto]);
      if (eFoto) {
        console.error(eFoto);
        toast("Laporan dihapus, tetapi fotonya gagal dihapus. Coba hapus lagi nanti.", "bahaya");
        muat();
        return;
      }
    }
    toast("Laporan berhasil dihapus.", "sukses");
    muat();
  }

  // ---------------------------------------------------------------
  // Kirim laporan
  // ---------------------------------------------------------------
  function tampilkanPesan(teks) {
    isi(pesan, ikon("peringatan", 18), el("span", { text: teks }));
    pesan.hidden = false;
    pesan.scrollIntoView({ block: "nearest" });
  }

  /** Cek isi file (bukan hanya nama/tipe yang dilaporkan browser). */
  async function cekFoto(file) {
    const ext = TIPE_FOTO[file.type];
    if (!ext) return { salah: "Foto harus berformat JPG atau PNG." };
    if (file.size > MAKS_FOTO) return { salah: `Ukuran foto ${formatUkuran(file.size)}. Maksimal 2 MB, perkecil dulu foto Anda.` };
    const b = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    if ((ext === "jpg" && !jpg) || (ext === "png" && !png)) return { salah: "File foto rusak atau bukan JPG/PNG." };
    return { ext };
  }

  function pesanKirim(error) {
    const teks = String(error?.message ?? "");
    if (/Batas laporan harian/i.test(teks)) return "Anda sudah mengirim 10 laporan hari ini. Silakan coba lagi besok.";
    if (/Foto tidak/i.test(teks)) return "Foto tidak bisa dipakai. Coba unggah ulang.";
    return pesanGalat(error, "Laporan gagal dikirim. Coba lagi.");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    pesan.hidden = true;
    const judul = f("bug-judul").value.trim();
    const deskripsi = f("bug-deskripsi").value.trim();
    const halaman = f("bug-halaman").value || null;
    const file = inputFoto.files?.[0] ?? null;

    if (judul.length < 3) return tampilkanPesan("Judul minimal 3 karakter.");
    if (!deskripsi) return tampilkanPesan("Ceritakan apa yang terjadi.");

    let ext = null;
    if (file) {
      const cek = await cekFoto(file);
      if (cek.salah) return tampilkanPesan(cek.salah);
      ext = cek.ext;
    }

    const tombol = f("tombol-kirim-bug");
    tombol.disabled = true;
    tombol.textContent = file ? "Mengunggah foto…" : "Mengirim…";
    let path = null;
    try {
      if (file) {
        path = `${sesi.unit_id}/${sesi.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from(BUCKET_BUG).upload(path, file, { contentType: file.type, upsert: false });
        if (error) {
          path = null;
          return tampilkanPesan(pesanGalat(error, "Foto gagal diunggah. Coba lagi."));
        }
      }
      tombol.textContent = "Mengirim…";
      const { error } = await supabase.from("laporan_bug").insert({ judul, deskripsi, halaman, foto_path: path });
      if (error) {
        // Foto yang tidak jadi dipakai dihapus lagi (pemilik boleh)
        if (path) await supabase.storage.from(BUCKET_BUG).remove([path]).catch(() => {});
        return tampilkanPesan(pesanKirim(error));
      }
      form.reset();
      hitung();
      toast("Terima kasih, laporan Anda sudah terkirim.", "sukses");
      muat();
    } finally {
      tombol.disabled = false;
      tombol.textContent = "Kirim laporan";
    }
  });

  filter.addEventListener("change", gambar);
  muat();
}
