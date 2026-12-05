// =====================================================================
// auth.js — Login, sesi, dan pengecekan akses halaman
//
// * Login lewat Supabase Auth (email + password).
// * Peran, unit, aktif, dan wajib_ganti_password dibaca dari tabel
//   profiles SETIAP halaman dimuat, bukan dari localStorage / JWT.
//
// Ingat: pengecekan di sini hanya untuk alur tampilan. Siapa pun bisa
// memanggil API Supabase langsung dengan publishable key. Pengaman
// sebenarnya adalah RLS di database (02-rls.sql, 03-storage.sql).
// =====================================================================

import { supabase } from "./supabase.js";
import { el, ikon } from "./utils.js";

const SEMUA = ["operator", "kepsek", "staf"];

export const PERAN = SEMUA;

// Peran yang boleh membuka tiap halaman (sesuai docs/rancangan.md)
export const HAK_HALAMAN = {
  dashboard: SEMUA,
  arsip: SEMUA,
  "arsip-form": SEMUA,
  "arsip-detail": SEMUA,
  laporan: ["operator", "kepsek"],
  log: ["operator", "kepsek"],
  users: ["operator"],
  sampah: ["operator"],
  pengaturan: SEMUA, // non-Operator hanya bagian ganti password
  "ganti-password": SEMUA,
  bantuan: SEMUA,
  pengumuman: ["operator"],
  "laporan-bug": SEMUA,
};

const KOLOM_PROFIL = "id, unit_id, nama_lengkap, jabatan, peran, aktif, wajib_ganti_password, unit(nama, logo)";

// Pesan untuk halaman login (?pesan=...). Hanya kode dari daftar ini.
export const PESAN_LOGIN = {
  nonaktif: "Akun Anda tidak aktif. Silakan hubungi Master Admin sekolah.",
  "password-diganti": "Password berhasil diganti. Silakan masuk dengan password baru.",
  "sesi-habis": "Sesi Anda berakhir. Silakan masuk lagi.",
};

// ---------------------------------------------------------------------
// Sesi
// ---------------------------------------------------------------------

/**
 * Sesi + profil dari database, atau null bila belum login.
 * Melempar Error bila server tidak bisa dihubungi.
 */
export async function ambilSesi() {
  const { data, error: eSesi } = await supabase.auth.getSession();
  if (eSesi) throw eSesi;
  const session = data.session;
  if (!session) return null;

  // Query ini sekaligus memvalidasi token di server (token palsu -> 401)
  const { data: profil, error } = await supabase
    .from("profiles")
    .select(KOLOM_PROFIL)
    .eq("id", session.user.id)
    .maybeSingle();

  if (error) {
    // Token ditolak server: anggap belum login
    if (error.code === "PGRST301" || /jwt/i.test(error.message ?? "")) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return null;
    }
    throw error;
  }
  if (!profil || !SEMUA.includes(profil.peran)) return null;

  return {
    id: profil.id,
    unit_id: profil.unit_id,
    // unit(...) null bila masih wajib ganti password (RLS unit menolak).
    // Nama kosong -> null (tampilan memakai nama aplikasi bawaan).
    unit_nama: typeof profil.unit?.nama === "string" ? profil.unit.nama.trim() || null : null,
    unit_logo: profil.unit?.logo ?? null,
    nama_lengkap: profil.nama_lengkap,
    jabatan: profil.jabatan,
    peran: profil.peran,
    aktif: profil.aktif,
    wajib_ganti_password: profil.wajib_ganti_password,
    email: session.user.email ?? null,
  };
}

// ---------------------------------------------------------------------
// Login / keluar
// ---------------------------------------------------------------------

/** Mengembalikan sesi, atau melempar Error dengan pesan aman untuk ditampilkan. */
export async function masuk(email, password) {
  const { error } = await supabase.auth.signInWithPassword({
    email: String(email).trim().toLowerCase(),
    password: String(password),
  });

  if (error) {
    if (error.status === 429) throw new Error("Terlalu banyak percobaan masuk. Tunggu beberapa menit, lalu coba lagi.");
    if (error.name === "AuthRetryableFetchError" || error.status === 0) {
      throw new Error("Tidak bisa terhubung ke server. Periksa koneksi internet.");
    }
    // Pesan sama untuk email tidak terdaftar, password salah, dan akun
    // yang diblokir: tidak membocorkan email mana yang terdaftar.
    throw new Error("Email atau password salah, atau akun tidak aktif.");
  }

  const sesi = await ambilSesi();
  if (!sesi) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    throw new Error("Akun belum siap dipakai. Silakan hubungi Master Admin sekolah.");
  }
  if (!sesi.aktif) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    throw new Error(PESAN_LOGIN.nonaktif);
  }
  return sesi;
}

/**
 * Jenis perangkat untuk catatan login: "mobile" | "tablet" | "desktop".
 * Ditebak dari browser, jadi bisa dipalsukan — hanya informasi.
 * User-agent mentah TIDAK dikirim ke server.
 */
export function jenisPerangkat() {
  const ua = navigator.userAgent || "";
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tablet";
  // iPadOS terbaru mengaku Mac; kenali dari layar sentuh
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return "tablet";
  if (navigator.userAgentData?.mobile || /Mobi|iPhone|iPod|Android/i.test(ua)) return "mobile";
  return "desktop";
}

// Penanda "login ini belum dicatat" (sessionStorage, per tab). Isinya
// hanya "1" — BUKAN token / profil. Dipasang halaman login, lalu
// halaman tujuan yang mencatat setelah sesi terverifikasi, sehingga
// user tidak menunggu pencatatan sebelum pindah halaman.
const KUNCI_CATAT_LOGIN = "arsip-catat-login";

/** Dipanggil halaman login tepat sebelum pindah ke halaman tujuan. */
export function tandaiPerluCatatLogin() {
  try {
    sessionStorage.setItem(KUNCI_CATAT_LOGIN, "1");
  } catch {
    // sessionStorage diblokir: catat langsung (tanpa ditunggu)
    catatLogin();
  }
}

/** Catat login bila ada penanda dari halaman login (dipanggil wajibLogin). */
function catatLoginBilaPerlu() {
  let perlu = false;
  try {
    perlu = sessionStorage.getItem(KUNCI_CATAT_LOGIN) === "1";
    if (perlu) sessionStorage.removeItem(KUNCI_CATAT_LOGIN);
  } catch {
    /* abaikan */
  }
  if (perlu) catatLogin();
}

/**
 * Catat login ke Log Aktivitas (maks. 1 kali / 5 menit per user, dijaga
 * database). Berjalan di belakang: gagal mencatat tidak menghalangi
 * halaman, galat hanya ke console.
 */
export function catatLogin() {
  return supabase
    .rpc("catat_login", { p_perangkat: jenisPerangkat() })
    .then(({ error }) => {
      if (error) console.error(error);
    })
    .catch((err) => console.error(err));
}

/** Keluar dari perangkat ini (sesi di server ikut dicabut), lalu ke halaman login. */
export async function keluar(kodePesan = null) {
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    /* tetap lanjut ke halaman login */
  }
  location.replace(kodePesan && Object.hasOwn(PESAN_LOGIN, kodePesan) ? `index.html?pesan=${kodePesan}` : "index.html");
}

// ---------------------------------------------------------------------
// Pengecekan di awal setiap halaman
// ---------------------------------------------------------------------

/**
 * Panggil paling awal di setiap halaman yang butuh login:
 *   const sesi = await wajibLogin("arsip");
 * Mengembalikan sesi, atau null bila halaman dialihkan.
 *
 * Urutan: sesi lokal (getSession, tanpa jaringan) -> belum login
 * langsung dialihkan; sudah login -> profil SELALU dibaca ulang dari
 * database (peran, aktif, wajib ganti password). Selama menunggu, yang
 * tampil hanya kerangka loading (CSS body.app:not(.siap)) tanpa menu
 * atau data, jadi tidak ada yang perlu "ditarik kembali" bila profil
 * ternyata berubah. Data halaman baru dimuat setelah fungsi ini selesai.
 */
export async function wajibLogin(halaman) {
  let sesi;
  try {
    sesi = await ambilSesi();
  } catch (err) {
    console.error(err);
    tampilkanGagalMuat();
    return null;
  }

  if (!sesi) {
    location.replace(`index.html?next=${encodeURIComponent(halaman)}`);
    return null;
  }
  if (!sesi.aktif) {
    await keluar("nonaktif");
    return null;
  }
  if (sesi.wajib_ganti_password && halaman !== "ganti-password") {
    location.replace("ganti-password.html");
    return null;
  }
  const izin = HAK_HALAMAN[halaman];
  if (!izin || !izin.includes(sesi.peran)) {
    location.replace("dashboard.html?ditolak=1");
    return null;
  }

  // Keluar di tab lain / sesi dicabut -> tinggalkan halaman ini
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") location.replace("index.html?pesan=sesi-habis");
  });

  // Login baru dari halaman Masuk: catat di belakang (tidak ditunggu)
  catatLoginBilaPerlu();

  return sesi;
}

/** Halaman tujuan setelah login. Hanya nama halaman dari daftar (cegah open redirect). */
export function tujuanSetelahLogin(next) {
  if (typeof next === "string" && Object.hasOwn(HAK_HALAMAN, next) && next !== "ganti-password") {
    return `${next}.html`;
  }
  return "dashboard.html";
}

export function bolehBuka(halaman, peran) {
  return HAK_HALAMAN[halaman]?.includes(peran) ?? false;
}

function tampilkanGagalMuat() {
  document.body.classList.add("siap");
  document.body.replaceChildren(
    el(
      "main",
      { class: "halaman-tengah" },
      el(
        "div",
        { class: "kartu kosong-besar" },
        el("span", { class: "ikon-besar" }, ikon("peringatan", 28)),
        el("h1", { class: "judul-gagal", text: "Tidak bisa terhubung ke server" }),
        el("p", { text: "Periksa koneksi internet, lalu muat ulang halaman." }),
        el("button", { type: "button", class: "tombol tombol-primer", text: "Muat ulang", on: { click: () => location.reload() } }),
      ),
    ),
  );
}

// ---------------------------------------------------------------------
// Hak TAMPILAN untuk tombol (cermin dari 02-rls.sql). Hanya menentukan
// tombol mana yang muncul; database tetap yang memutuskan.
// ---------------------------------------------------------------------

/** Edit arsip: Operator semua; Kepsek/Staf hanya buatannya sendiri yang belum dihapus; Staf bukan Rahasia. */
export function bisaUbahArsip(arsip, sesi) {
  if (!arsip || !sesi) return false;
  if (sesi.peran === "operator") return true;
  return (
    arsip.dibuat_oleh === sesi.id &&
    arsip.dihapus_pada === null &&
    (!arsip.rahasia || sesi.peran === "kepsek")
  );
}

/** Hapus ke Tempat Sampah: hanya Operator. */
export function bisaHapusArsip(sesi) {
  return sesi?.peran === "operator";
}

/** Boleh melihat / memilih tanda Rahasia di filter. */
export function bisaLihatRahasia(sesi) {
  return sesi?.peran === "operator" || sesi?.peran === "kepsek";
}
