// =====================================================================
// Halaman Kelola User (khusus Operator)
//
// TAHAP 7: semua aksi lewat Edge Function kelola-user
//   daftar | buat | ubah | nonaktifkan | aktifkan | reset-password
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
import { USERS, LOG } from "../data-contoh.js";

const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERAN_LENCANA = { operator: "", kepsek: "lencana-biru", staf: "lencana-abu" };

const sesi = wajibLogin("users");

if (sesi) {
  pasangLayout(sesi, { halaman: "users", judul: "Kelola User" });
  mulai(sesi);
}

function mulai(sesi) {
  // MODE DEMO: salinan data, perubahan hanya selama halaman terbuka
  const daftar = structuredClone(USERS);
  const tbody = document.getElementById("tabel-user");

  const tombolTambah = document.getElementById("tombol-tambah");
  tombolTambah.prepend(ikon("tambah", 18));
  tombolTambah.addEventListener("click", tambah);

  const operatorAktif = () => daftar.filter((u) => u.peran === "operator" && u.aktif);
  const loginTerakhir = (id) => LOG.find((l) => l.aksi === "login" && l.user_id === id)?.waktu ?? null;

  function gambar() {
    const urut = [...daftar].sort(
      (a, b) => Number(b.aktif) - Number(a.aktif) || a.nama_lengkap.localeCompare(b.nama_lengkap, "id"),
    );
    isi(tbody, urut.map(baris));

    const aktif = daftar.filter((u) => u.aktif).length;
    document.getElementById("info-user").textContent =
      `${formatAngka(daftar.length)} user · ${formatAngka(aktif)} aktif · ${formatAngka(operatorAktif().length)} Operator aktif`;

    // Rancangan: minimal 2 Operator (dijaga secara prosedur)
    const peringatan = document.getElementById("peringatan-operator");
    if (operatorAktif().length < 2) {
      isi(
        peringatan,
        ikon("peringatan", 18),
        el("span", {
          text: "Hanya ada satu Operator aktif. Tambahkan Operator kedua (misalnya Kepala TU) supaya sistem tidak terkunci bila satu akun bermasalah.",
        }),
      );
      peringatan.hidden = false;
    } else {
      peringatan.hidden = true;
    }
  }

  function baris(u) {
    const diriSendiri = u.id === sesi.id;
    const login = loginTerakhir(u.id);

    return el(
      "tr",
      {},
      el(
        "td",
        { class: "sel-utama", "data-label": "Nama" },
        el("span", { class: "sel-judul", text: u.nama_lengkap }),
        diriSendiri ? el("span", { class: "lencana lencana-akun", text: "Akun Anda" }) : null,
        el("span", { class: "sel-sub", text: u.email }),
      ),
      el("td", { "data-label": "Jabatan", text: u.jabatan ?? "—" }),
      el("td", { class: "sel-nowrap", "data-label": "Peran" }, el("span", { class: `lencana ${PERAN_LENCANA[u.peran]}`, text: NAMA_PERAN[u.peran] })),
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

  // -------------------------------------------------------------------
  // Aksi
  // -------------------------------------------------------------------
  async function tambah() {
    const f = bidangUser();
    let dibuat = null;
    const ok = await dialogForm({
      judul: "Tambah user",
      tombol: "Buat akun",
      isi: [f.email.bungkus, f.nama.bungkus, f.jabatan.bungkus, f.peran.bungkus, catatanAkunBaru()],
      saatKirim: async () => {
        const email = f.email.input.value.trim().toLowerCase();
        const nama = f.nama.input.value.trim();
        if (!POLA_EMAIL.test(email) || email.length > 254) return "Format email tidak valid.";
        if (!nama) return "Nama lengkap wajib diisi.";
        await jeda();
        // Pesan sama seperti Edge Function (tidak memastikan email terdaftar)
        if (daftar.some((u) => u.email === email)) return "User gagal dibuat. Pastikan email belum terdaftar.";

        dibuat = {
          id: `p-baru-${Date.now()}`,
          nama_lengkap: nama,
          jabatan: f.jabatan.input.value.trim() || null,
          email,
          peran: f.peran.input.value,
          aktif: true,
          wajib_ganti_password: true,
        };
        daftar.push(dibuat);
        return null;
      },
    });
    if (!ok || !dibuat) return;
    gambar();
    // MODE DEMO: di Tahap 7 password ini dikirim oleh Edge Function
    await tampilkanPasswordSementara(dibuat, buatPasswordSementara(), "Akun dibuat");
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
          return "Unit harus punya minimal satu Operator aktif.";
        }
        await jeda();
        Object.assign(u, { nama_lengkap: nama, jabatan: f.jabatan.input.value.trim() || null, peran: peranBaru });
        return null;
      },
    });
    if (ok) {
      gambar();
      toast("Data user disimpan (demo).", "sukses");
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
    await jeda();
    u.wajib_ganti_password = true;
    gambar();
    await tampilkanPasswordSementara(u, buatPasswordSementara(), "Password direset");
  }

  async function nonaktifkan(u) {
    if (u.peran === "operator" && operatorAktif().length <= 1) {
      toast("Tidak bisa: unit harus punya minimal satu Operator aktif.", "bahaya");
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
    await jeda();
    u.aktif = false;
    gambar();
    toast(`${u.nama_lengkap} dinonaktifkan (demo).`, "sukses");
  }

  async function aktifkan(u) {
    const ya = await konfirmasi({
      judul: "Aktifkan kembali?",
      pesan: el("p", {}, el("strong", { text: u.nama_lengkap }), " bisa login lagi dengan password terakhirnya. Bila lupa, lakukan reset password."),
      tombol: "Aktifkan",
    });
    if (!ya) return;
    await jeda();
    u.aktif = true;
    gambar();
    toast(`${u.nama_lengkap} diaktifkan kembali (demo).`, "sukses");
  }

  gambar();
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
    peran: bidang("Peran", peran, true, "Staf tidak bisa melihat arsip Rahasia. Kepala Sekolah bisa melihat semua arsip."),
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
          ` (${u.email}):`,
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

/**
 * MODE DEMO saja. Di Tahap 7 password sementara dibuat Edge Function
 * (crypto.getRandomValues di server), bukan di browser.
 */
function buatPasswordSementara(panjang = 16) {
  const huruf = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const angka = "23456789";
  const semua = huruf + angka;
  const batas = 256 - (256 % semua.length);
  for (;;) {
    let p = "";
    const b = new Uint8Array(1);
    while (p.length < panjang) {
      crypto.getRandomValues(b);
      if (b[0] < batas) p += semua[b[0] % semua.length];
    }
    if (/[A-Za-z]/.test(p) && /[0-9]/.test(p)) return p;
  }
}

const jeda = () => new Promise((r) => setTimeout(r, 400));
