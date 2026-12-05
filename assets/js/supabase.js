// =====================================================================
// supabase.js — Koneksi ke Supabase, dipilih menurut alamat halaman
//
// Library: @supabase/supabase-js 2.120.0, disimpan di repo
// (assets/vendor/supabase-js-2.120.0.js) dan dimuat lewat <script>
// biasa SEBELUM modul halaman. Tidak memakai CDN, jadi CSP script-src
// cukup 'self'.
//
// Dua lingkungan:
// * localhost / 127.0.0.1 (Live Server)   -> arsip-dev
// * https://toharizalahmad.github.io      -> arsip-prod
// Alamat lain (salinan situs, file://, domain asing) TIDAK tersambung
// ke mana pun: halaman berhenti dengan pesan.
//
// HANYA publishable (anon) key yang boleh ada di sini. Key ini memang
// publik: siapa pun bisa melihatnya di repo. Yang melindungi data adalah
// RLS (02-rls.sql) dan aturan storage (03-storage.sql).
// JANGAN PERNAH menaruh secret / service_role key di file front-end.
//
// Bila URL prod diganti, ganti juga di CSP (connect-src, dan img-src +
// frame-src di arsip-detail.html) semua file .html, dan preconnect di
// assets/js/tema.js. Lihat panduan peluncuran (panduan internal pengembang).
// =====================================================================

const LINGKUNGAN = {
  dev: {
    nama: "arsip-dev",
    url: "https://gcwvdifeulpnsblxpbcs.supabase.co",
    kunci: "sb_publishable_g8XHroDm64RSrp4AJ7aesg_Q_Q4lGuS",
  },
  prod: {
    nama: "arsip-prod",
    url: "https://nhjsoiblsgijwdwmftsy.supabase.co",
    kunci: "sb_publishable_yczaki2fCm1MxfonKKeT0Q_rpWozMWU",
  },
};

// Sementara: fase uji coba (HANYA data contoh). Setelah domain sendiri
// dibeli, GANTI nilai ini dengan alamat baru (panduan peluncuran internal,
// langkah 13).
const ORIGIN_PROD = "https://toharizalahmad.github.io";

/** Pilih lingkungan dari origin halaman; null bila tidak dikenal. */
function pilihLingkungan(loc) {
  if (loc.protocol === "http:" || loc.protocol === "https:") {
    if (loc.hostname === "localhost" || loc.hostname === "127.0.0.1") return LINGKUNGAN.dev;
  }
  if (loc.origin === ORIGIN_PROD) return LINGKUNGAN.prod;
  return null;
}

/** Hentikan halaman dengan pesan sederhana (tanpa tersambung ke server). */
function hentikan(pesan) {
  const tampil = () => {
    const p = document.createElement("p");
    p.className = "pesan-hentikan";
    p.setAttribute("role", "alert");
    p.textContent = pesan;
    document.body.replaceChildren(p);
  };
  if (document.body) tampil();
  else document.addEventListener("DOMContentLoaded", tampil, { once: true });
  throw new Error(pesan);
}

const env = pilihLingkungan(location);
if (!env) {
  hentikan("Alamat ini bukan alamat resmi aplikasi Arsip Digital. Buka aplikasi dari alamat resminya.");
}
if (env.url.includes("ganti-") || !env.kunci.startsWith("sb_publishable_")) {
  hentikan("Aplikasi belum selesai disiapkan. Silakan hubungi Master Admin sekolah.");
}

const URL_SUPABASE = env.url;
const KUNCI_PUBLIK = env.kunci;

/** Origin server Supabase yang aktif (untuk cek signed URL). */
export const ORIGIN_SUPABASE = new URL(URL_SUPABASE).origin;

const lib = globalThis.supabase;
if (!lib || typeof lib.createClient !== "function") {
  throw new Error("Library Supabase belum dimuat. Periksa <script src=\"assets/vendor/...\"> di halaman.");
}

// Bersihkan sisa sesi mode demo Tahap 6 di browser yang pernah mencobanya
localStorage.removeItem("arsip-demo-sesi");

export const supabase = lib.createClient(URL_SUPABASE, KUNCI_PUBLIK, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false, // tidak memakai magic link / OAuth
    storageKey: "arsip-sesi",
  },
});

// Pesan dari server yang masih memakai istilah lama -> kalimat untuk
// pengguna. Kode server tidak perlu diubah atau di-deploy ulang.
const PESAN_SERVER = {
  "Hanya Operator": "Hanya Master Admin yang bisa melakukan ini.",
  "Unit harus punya minimal satu Operator aktif": "Sekolah harus punya minimal satu Master Admin aktif.",
  "Peran tidak valid": "Role tidak valid.",
  "Belum login": "Sesi Anda berakhir. Silakan masuk lagi.",
  "Akun tidak aktif": "Akun Anda tidak aktif. Silakan hubungi Master Admin sekolah.",
  "Ganti password sementara Anda terlebih dahulu": "Silakan ganti password sementara Anda terlebih dahulu.",
  "User tidak ditemukan": "Pengguna tidak ditemukan.",
  "ID user tidak valid": "Pengguna tidak ditemukan.",
  "Aksi tidak dikenal": "Permintaan tidak dikenali. Muat ulang halaman lalu coba lagi.",
  "Field tidak dikenal": "Permintaan tidak dikenali. Muat ulang halaman lalu coba lagi.",
  "Mode tidak valid": "Permintaan tidak dikenali. Muat ulang halaman lalu coba lagi.",
  "Format data tidak valid": "Isian tidak lengkap atau tidak sesuai. Periksa lagi lalu coba simpan.",
  "Data terlalu besar": "Isian terlalu panjang.",
  "Akun tidak punya email": "Akun ini tidak punya email.",
};

/** Ubah pesan server ke bahasa pengguna; tambahkan titik bila belum ada. */
function rapikanPesan(teks) {
  const t = teks.trim();
  if (Object.hasOwn(PESAN_SERVER, t)) return PESAN_SERVER[t];
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/**
 * Panggil Edge Function. Mengembalikan data JSON, atau melempar Error
 * yang pesannya aman ditampilkan (berasal dari GagalAman di server).
 * Token login dikirim otomatis oleh supabase-js di header Authorization.
 */
export async function panggilFungsi(nama, body) {
  const { data, error } = await supabase.functions.invoke(nama, { body });
  if (!error) return data;

  let pesan = "Terjadi kesalahan. Coba lagi.";
  if (error.name === "FunctionsHttpError" && error.context) {
    try {
      const isi = await error.context.json();
      if (typeof isi?.error === "string" && isi.error.length <= 200) pesan = rapikanPesan(isi.error);
    } catch {
      /* body bukan JSON: pakai pesan umum */
    }
  } else if (error.name === "FunctionsFetchError" || error.name === "FunctionsRelayError") {
    pesan = "Tidak bisa terhubung ke server. Periksa koneksi internet.";
  }
  throw new Error(pesan);
}
