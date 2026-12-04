// =====================================================================
// Halaman Kelola User (khusus Operator)
//
// Semua data & aksi lewat Edge Function kelola-user (Tahap 7d):
//   daftar | buat | ubah | nonaktifkan | aktifkan | reset-password
// Halaman ini tidak membaca/mengubah tabel profiles secara langsung.
// Aturan yang dicerminkan di tampilan (dan DITEGAKKAN di server):
//   * Operator tidak bisa mengubah / menonaktifkan / reset akun sendiri.
//   * Unit wajib punya minimal satu Operator aktif (trigger database).
//   * Password sementara dibuat di server dan hanya dikirim sekali.
// =====================================================================

import { wajibLogin } from "../auth.js";
import { pasangLayout } from "../layout.js";
import {
  el,
  isi,
  ikon,
  idUnik,
  formatAngka,
  formatWaktu,
  konfirmasi,
  dialogForm,
  salinTeks,
  toast,
  NAMA_PERAN,
} from "../utils.js";
import { supabase, panggilFungsi } from "../supabase.js";
import { labelPerangkat } from "../data.js";

const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERAN_LENCANA = { operator: "", kepsek: "lencana-biru", staf: "lencana-abu" };

const sesi = await wajibLogin("users");

if (sesi) {
  pasangLayout(sesi, { halaman: "users", judul: "Kelola User" });
  mulai(sesi);
}

async function mulai(sesi) {
  let daftar = [];
  let perangkat = new Map(); // user_id -> { waktu, perangkat }
  const tbody = document.getElementById("tabel-user");
  const info = document.getElementById("info-user");

  const tombolTambah = document.getElementById("tombol-tambah");
  tombolTambah.prepend(ikon("tambah", 18));
  tombolTambah.addEventListener("click", tambah);

  const operatorAktif = () => daftar.filter((u) => u.peran === "operator" && u.aktif);

  function barisPesan(teks) {
    isi(tbody, el("tr", {}, el("td", { colspan: 7, class: "kosong", text: teks })));
  }

  /** Ambil ulang daftar dari server. false bila gagal (pesan sudah tampil). */
  async function muat() {
    try {
      const [hasil] = await Promise.all([panggilFungsi("kelola-user", { aksi: "daftar" }), muatPerangkat()]);
      if (!Array.isArray(hasil?.users)) throw new Error("Data user tidak valid.");
      daftar = hasil.users;
      gambar();
      return true;
    } catch (err) {
      daftar = [];
      barisPesan(err instanceof Error ? err.message : "Gagal memuat daftar user.");
      info.textContent = "";
      return false;
    }
  }

  /** Perangkat login terakhir (informasi saja). Gagal -> kolom berisi "—". */
  async function muatPerangkat() {
    const { data, error } = await supabase.rpc("login_perangkat_terakhir");
    if (error) {
      console.error(error);
      perangkat = new Map();
      return;
    }
    perangkat = new Map((data ?? []).map((r) => [r.user_id, r]));
  }

  /** Jalankan aksi di server, lalu muat ulang daftar. Mengembalikan hasil atau null. */
  async function jalankan(body, pesanGagal) {
    try {
      const hasil = await panggilFungsi("kelola-user", body);
      await muat();
      return hasil ?? {};
    } catch (err) {
      toast(err instanceof Error ? err.message : pesanGagal, "bahaya");
      return null;
    }
  }

  function gambar() {
    const urut = [...daftar].sort(
      (a, b) => Number(b.aktif) - Number(a.aktif) || a.nama_lengkap.localeCompare(b.nama_lengkap, "id"),
    );
    if (urut.length) isi(tbody, urut.map(baris));
    else barisPesan("Belum ada user.");

    const aktif = daftar.filter((u) => u.aktif).length;
    info.textContent =
      `${formatAngka(daftar.length)} user · ${formatAngka(aktif)} aktif · ${formatAngka(operatorAktif().length)} Master Admin aktif`;

    // Rancangan: minimal 2 Operator (dijaga secara prosedur)
    const peringatan = document.getElementById("peringatan-operator");
    if (operatorAktif().length < 2) {
      isi(
        peringatan,
        ikon("peringatan", 18),
        el("span", {
          text: "Hanya ada satu Master Admin aktif. Sebaiknya tambahkan Master Admin kedua (misalnya Kepala TU) supaya aplikasi tetap bisa dikelola bila satu akun bermasalah.",
        }),
      );
      peringatan.hidden = false;
    } else {
      peringatan.hidden = true;
    }
  }

  function baris(u) {
    const diriSendiri = u.id === sesi.id;
    const login = u.login_terakhir;

    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Nama" },
        el("span", { class: "sel-judul", text: u.nama_lengkap }),
        diriSendiri ? el("span", { class: "lencana lencana-akun", text: "Akun Anda" }) : null,
        el("span", { class: "sel-sub", text: u.email ?? "—" }),
      ),
      el("td", { "data-label": "Jabatan", text: u.jabatan ?? "—" }),
      el("td", { class: "sel-nowrap", "data-label": "Role" }, el("span", { class: `lencana ${PERAN_LENCANA[u.peran] ?? "lencana-abu"}`, text: NAMA_PERAN[u.peran] ?? u.peran })),
      el(
        "td",
        { "data-label": "Status" },
        el(
          "div",
          { class: "tumpuk-lencana" },
          u.aktif
            ? el("span", { class: "lencana lencana-hijau", text: "Aktif" })
            : el("span", { class: "lencana lencana-abu", text: "Nonaktif" }),
          u.aktif && u.wajib_ganti_password ? el("span", { class: "lencana lencana-kuning", text: "Password sementara" }) : null,
        ),
      ),
      el("td", { class: "sel-tanggal", "data-label": "Login terakhir", text: login ? formatWaktu(login) : "Belum pernah" }),
      el("td", { class: "sel-nowrap", "data-label": "Perangkat" }, selPerangkat(u.id)),
      el(
        "td",
        { class: "sel-aksi" },
        diriSendiri
          ? el("span", { class: "sel-sub", text: "Ganti password di Pengaturan" })
          : el(
              "div",
              { class: "grup-aksi" },
              u.aktif
                ? [
                    tombolAksi("edit", `Ubah ${u.nama_lengkap}`, () => ubah(u)),
                    tombolAksi("kunci", `Reset password ${u.nama_lengkap}`, () => resetPassword(u)),
                    tombolAksi("keluar", `Nonaktifkan ${u.nama_lengkap}`, () => nonaktifkan(u), true),
                  ]
                : el("button", { type: "button", class: "tombol tombol-sekunder tombol-kecil", text: "Aktifkan", on: { click: () => aktifkan(u) } }),
            ),
      ),
    );
  }

  function selPerangkat(id) {
    const p = perangkat.get(id);
    const label = labelPerangkat(p?.perangkat);
    if (!label) return el("span", { class: "sel-sub", text: "—" });
    return el("span", { title: `Login tercatat ${formatWaktu(p.waktu)}. Jenis perangkat hanya perkiraan.`, text: label });
  }

  // -------------------------------------------------------------------
  // Aksi
  // -------------------------------------------------------------------
  async function tambah() {
    const f = bidangUser();
    let dibuat = null;
    let password = null;
    const ok = await dialogForm({
      judul: "Tambah user",
      tombol: "Buat akun",
      isi: [f.email.bungkus, f.nama.bungkus, f.jabatan.bungkus, f.peran.bungkus, catatanAkunBaru()],
      saatKirim: async () => {
        const email = f.email.input.value.trim().toLowerCase();
        const nama = f.nama.input.value.trim();
        if (!POLA_EMAIL.test(email) || email.length > 254) return "Format email tidak valid.";
        if (!nama) return "Nama lengkap wajib diisi.";
        try {
          const hasil = await panggilFungsi("kelola-user", {
            aksi: "buat",
            email,
            nama_lengkap: nama,
            jabatan: f.jabatan.input.value.trim(),
            peran: f.peran.input.value,
          });
          if (typeof hasil?.password_sementara !== "string") return "Akun dibuat, tetapi password sementara tidak diterima. Lakukan reset password.";
          dibuat = { nama_lengkap: nama, email: hasil.email ?? email };
          password = hasil.password_sementara;
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "User gagal dibuat.";
        }
      },
    });
    if (!ok || !dibuat) return;
    await muat();
    await tampilkanPasswordSementara(dibuat, password, "Akun dibuat");
    password = null;
  }

  async function ubah(u) {
    const f = bidangUser(u);
    const ok = await dialogForm({
      judul: `Ubah ${u.nama_lengkap}`,
      isi: [f.nama.bungkus, f.jabatan.bungkus, f.peran.bungkus],
      saatKirim: async () => {
        const nama = f.nama.input.value.trim();
        if (!nama) return "Nama lengkap wajib diisi.";
        const peranBaru = f.peran.input.value;
        if (u.peran === "operator" && peranBaru !== "operator" && operatorAktif().length <= 1) {
          return "Sekolah harus punya minimal satu Master Admin aktif.";
        }
        const jabatan = f.jabatan.input.value.trim();
        const body = { aksi: "ubah", id: u.id };
        if (nama !== u.nama_lengkap) body.nama_lengkap = nama;
        if (jabatan !== (u.jabatan ?? "")) body.jabatan = jabatan;
        if (peranBaru !== u.peran) body.peran = peranBaru;
        if (Object.keys(body).length === 2) return null; // tidak ada perubahan
        try {
          await panggilFungsi("kelola-user", body);
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Data user gagal disimpan.";
        }
      },
    });
    if (ok) {
      await muat();
      toast("Data user disimpan.", "sukses");
    }
  }

  async function resetPassword(u) {
    const ya = await konfirmasi({
      judul: "Reset password?",
      pesan: el(
        "p",
        {},
        "Password lama ",
        el("strong", { text: u.nama_lengkap }),
        " langsung tidak berlaku. Anda akan mendapat password sementara baru, dan pengguna wajib menggantinya saat login.",
      ),
      tombol: "Reset password",
    });
    if (!ya) return;
    const hasil = await jalankan({ aksi: "reset-password", id: u.id }, "Password gagal direset.");
    if (!hasil) return;
    if (typeof hasil.password_sementara !== "string") {
      toast("Password direset, tetapi password sementara tidak diterima. Ulangi reset.", "bahaya");
      return;
    }
    await tampilkanPasswordSementara(u, hasil.password_sementara, "Password direset");
  }

  async function nonaktifkan(u) {
    if (u.peran === "operator" && operatorAktif().length <= 1) {
      toast("Tidak bisa: sekolah harus punya minimal satu Master Admin aktif.", "bahaya");
      return;
    }
    const ya = await konfirmasi({
      judul: "Nonaktifkan user?",
      pesan: el(
        "div",
        {},
        el("p", {}, el("strong", { text: u.nama_lengkap }), " tidak akan bisa login lagi, dan sesi yang sedang terbuka langsung kehilangan akses ke data."),
        el("p", { class: "dialog-catatan", text: "Akun tidak dihapus. Arsip buatannya dan log aktivitasnya tetap tersimpan, dan akun bisa diaktifkan kembali." }),
      ),
      tombol: "Nonaktifkan",
      bahaya: true,
    });
    if (!ya) return;
    if (await jalankan({ aksi: "nonaktifkan", id: u.id }, "User gagal dinonaktifkan.")) {
      toast(`${u.nama_lengkap} dinonaktifkan.`, "sukses");
    }
  }

  async function aktifkan(u) {
    const ya = await konfirmasi({
      judul: "Aktifkan kembali?",
      pesan: el("p", {}, el("strong", { text: u.nama_lengkap }), " bisa login lagi dengan password terakhirnya. Bila lupa, lakukan reset password."),
      tombol: "Aktifkan",
    });
    if (!ya) return;
    if (await jalankan({ aksi: "aktifkan", id: u.id }, "User gagal diaktifkan.")) {
      toast(`${u.nama_lengkap} diaktifkan kembali.`, "sukses");
    }
  }

  barisPesan("Memuat daftar user…");
  await muat();
}

// ---------------------------------------------------------------------
// Bagian form & dialog
// ---------------------------------------------------------------------
function bidangUser(u = null) {
  const bidang = (label, input, wajib = false, bantuan = null) => {
    input.id = idUnik("user");
    return {
      input,
      bungkus: el(
        "div",
        { class: "bidang" },
        el("label", { class: `bidang-label${wajib ? " wajib" : ""}`, for: input.id, text: label }),
        input,
        bantuan ? el("p", { class: "bidang-bantuan", text: bantuan }) : null,
      ),
    };
  };

  const peran = el(
    "select",
    {},
    ["staf", "kepsek", "operator"].map((p) => el("option", { value: p, text: NAMA_PERAN[p], selected: (u?.peran ?? "staf") === p })),
  );

  return {
    email: bidang("Email", el("input", { type: "email", maxlength: 254, autocomplete: "off", required: true }), true, "Dipakai untuk login. Tidak bisa diubah setelah dibuat."),
    nama: bidang("Nama lengkap", el("input", { maxlength: 150, required: true, value: u?.nama_lengkap ?? "" }), true),
    jabatan: bidang("Jabatan", el("input", { maxlength: 100, value: u?.jabatan ?? "", placeholder: "Contoh: Staf TU" })),
    peran: bidang("Role", peran, true, "User tidak bisa melihat arsip Privat. Admin bisa melihat semua arsip. Master Admin juga mengelola pengguna dan pengaturan."),
  };
}

function catatanAkunBaru() {
  return el(
    "p",
    { class: "dialog-catatan" },
    "Password sementara dibuat otomatis dan hanya ditampilkan sekali setelah akun dibuat. Pengguna wajib menggantinya saat login pertama.",
  );
}

/** Dialog password sementara: tampil SEKALI, harus dicentang sebelum ditutup. */
function tampilkanPasswordSementara(u, password, judul) {
  return new Promise((selesai) => {
    const idJudul = idUnik("dialog-judul");
    const keluaran = el("output", { "aria-label": "Password sementara", text: password });
    const tombolSalin = el(
      "button",
      {
        type: "button",
        class: "tombol tombol-sekunder tombol-kecil",
        on: {
          click: async () => {
            const ok = await salinTeks(password);
            toast(ok ? "Password disalin." : "Gagal menyalin. Catat secara manual.", ok ? "sukses" : "bahaya");
          },
        },
      },
      ikon("file", 16),
      "Salin",
    );

    const centang = el("input", { type: "checkbox" });
    const tombolTutup = el("button", { type: "submit", class: "tombol tombol-primer", text: "Selesai", disabled: true });
    centang.addEventListener("change", () => (tombolTutup.disabled = !centang.checked));

    const dialog = el(
      "dialog",
      { class: "dialog dialog-lebar", "aria-labelledby": idJudul },
      el(
        "form",
        { method: "dialog" },
        el("h2", { id: idJudul, text: judul }),
        el(
          "p",
          { class: "dialog-isi dialog-isi-rapat" },
          "Password sementara untuk ",
          el("strong", { text: u.nama_lengkap }),
          ` (${u.email ?? "email tidak diketahui"}):`,
        ),
        el("div", { class: "kotak-rahasia" }, keluaran, tombolSalin),
        el(
          "div",
          { class: "peringatan peringatan-kuning" },
          ikon("peringatan", 18),
          el(
            "span",
            {},
            el("strong", { text: "Hanya ditampilkan sekali. " }),
            "Catat dan berikan langsung kepada pengguna (jangan lewat grup chat). Setelah dialog ini ditutup, password tidak bisa dilihat lagi; bila hilang, lakukan reset password.",
          ),
        ),
        el("label", { class: "centang-konfirmasi" }, centang, el("span", { text: "Saya sudah mencatat password ini" })),
        el("div", { class: "dialog-aksi" }, tombolTutup),
      ),
    );

    // Cegah tertutup tidak sengaja dengan tombol Escape
    dialog.addEventListener("cancel", (e) => e.preventDefault());
    dialog.addEventListener("close", () => {
      keluaran.textContent = ""; // buang dari tampilan
      dialog.remove();
      selesai();
    });

    document.body.append(dialog);
    dialog.showModal();
    tombolSalin.focus();
  });
}

function tombolAksi(namaIkon, label, aksi, bahaya = false) {
  return el(
    "button",
    { type: "button", class: `tombol-aksi${bahaya ? " bahaya" : ""}`, title: label, "aria-label": label, on: { click: aksi } },
    ikon(namaIkon, 18),
  );
}
