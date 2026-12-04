// =====================================================================
// auth.js — Login, sesi, dan pengecekan akses halaman
//
// TAHAP 6 (MODE_DEMO = true): login memakai data contoh dan sesi
// disimpan di localStorage.
//
// TAHAP 7 WAJIB:
//   * Login lewat supabase.auth.signInWithPassword.
//   * Peran, unit, aktif, wajib_ganti_password dibaca dari tabel
//     profiles SETIAP halaman dimuat — JANGAN dari localStorage.
//   * MODE_DEMO = false dan pengganti peran di topbar dihapus.
//
// Ingat: pengecekan di sini hanya untuk alur tampilan. Pengaman
// sebenarnya adalah RLS di database (02-rls.sql, 03-storage.sql).
// =====================================================================

import { USERS, PASSWORD_DEMO } from "./data-contoh.js";

export const MODE_DEMO = true;

const KUNCI_SESI = "arsip-demo-sesi";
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
};

// ---------------------------------------------------------------------
// Sesi
// ---------------------------------------------------------------------
export function ambilSesi() {
  try {
    const s = JSON.parse(localStorage.getItem(KUNCI_SESI) ?? "null");
    if (s && typeof s.id === "string" && SEMUA.includes(s.peran) && typeof s.nama_lengkap === "string") {
      return s;
    }
  } catch {
    /* sesi rusak -> dianggap belum login */
  }
  localStorage.removeItem(KUNCI_SESI);
  return null;
}

export function simpanSesi(sesi) {
  // Password TIDAK pernah disimpan
  const { id, nama_lengkap, jabatan, email, peran, wajib_ganti_password } = sesi;
  localStorage.setItem(
    KUNCI_SESI,
    JSON.stringify({ id, nama_lengkap, jabatan, email, peran, wajib_ganti_password: !!wajib_ganti_password }),
  );
}

// ---------------------------------------------------------------------
// Login / keluar
// ---------------------------------------------------------------------
const jeda = (ms) => new Promise((r) => setTimeout(r, ms));

/** Mengembalikan sesi, atau melempar Error dengan pesan aman untuk ditampilkan. */
export async function masuk(email, password) {
  await jeda(500); // meniru jeda jaringan
  const user = USERS.find((u) => u.email === String(email).trim().toLowerCase());

  // Pesan sama untuk email tidak terdaftar & password salah
  if (!user || password !== PASSWORD_DEMO) {
    throw new Error("Email atau password salah.");
  }
  if (!user.aktif) {
    throw new Error("Akun tidak aktif. Hubungi Operator sekolah.");
  }
  simpanSesi(user);
  return ambilSesi();
}

export function keluar() {
  localStorage.removeItem(KUNCI_SESI);
  location.replace("index.html");
}

// ---------------------------------------------------------------------
// Pengecekan di awal setiap halaman
// ---------------------------------------------------------------------

/**
 * Panggil paling awal di setiap halaman yang butuh login.
 * Mengembalikan sesi, atau null bila halaman dialihkan.
 */
export function wajibLogin(halaman) {
  const sesi = ambilSesi();

  if (!sesi) {
    location.replace(`index.html?next=${encodeURIComponent(halaman)}`);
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
