// =====================================================================
// Edge Function: unduh
//
// Satu-satunya jalan membuka file arsip (pratinjau atau unduh).
//   1. Hak baca dicek dengan client ber-JWT USER, jadi RLS tabel arsip
//      berlaku penuh (unit, Rahasia, Tempat Sampah, akun aktif,
//      wajib ganti password).
//   2. Signed URL (60 detik) dibuat dengan secret key, HANYA untuk
//      file_path yang tercatat di baris arsip itu (bukan dari input).
//   3. Aksi dicatat ke log_aktivitas (aksi "unduh"). Bila pencatatan
//      gagal, link TIDAK diberikan.
//
// Body JSON: { "id": "<uuid arsip>", "mode": "unduh" | "pratinjau" }
// Balasan:   { url, nama, tipe, berlaku_detik }
//
// Secret yang perlu diset (selain env bawaan Supabase):
//   ALLOWED_ORIGINS  daftar origin dipisah koma, contoh:
//                    http://localhost:5500,http://127.0.0.1:5500
//
// Kunci: SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS (format baru),
// fallback ke SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY (lama).
// Semuanya env bawaan Supabase: JANGAN pernah ditulis di file mana pun.
// Token user diverifikasi di dalam fungsi (SUPABASE_JWKS + Supabase
// Auth), jadi tetap aman walaupun "Verify JWT" di gateway dimatikan.
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from "npm:jose@5";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const BUCKET = "arsip";
const BERLAKU_DETIK = 60;
const MAKS_BODY = 2_000; // byte
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODE_VALID = ["unduh", "pratinjau"] as const;

// Pesan SAMA untuk "tidak ada", "tidak berhak", dan "tidak punya file":
// pemanggil tidak bisa menebak keberadaan arsip Rahasia.
const PESAN_TIDAK_ADA = "Arsip tidak ditemukan atau Anda tidak punya akses.";

class GagalAman extends Error {
  constructor(public status: number, pesan: string) {
    super(pesan);
  }
}

// ---------------------------------------------------------------------
// Kunci API: format baru (JSON dictionary) dengan fallback ke kunci lama
// ---------------------------------------------------------------------
/**
 * SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS berisi JSON dictionary
 * { "<nama kunci>": "<kunci>" }. Dipakai kunci bernama "default", atau
 * kunci pertama bila "default" tidak ada. Bila env baru kosong atau
 * formatnya tidak dikenali, dipakai env lama (SUPABASE_SERVICE_ROLE_KEY /
 * SUPABASE_ANON_KEY). Nilai kunci TIDAK pernah ditulis ke log.
 */
function ambilKunci(namaBaru: string, awalan: string, namaLama: string): string {
  const mentah = Deno.env.get(namaBaru)?.trim();
  if (mentah) {
    try {
      const d = JSON.parse(mentah);
      if (d && typeof d === "object" && !Array.isArray(d)) {
        const isi = typeof d.default === "string"
          ? d.default
          : Object.values(d).find((v): v is string => typeof v === "string");
        if (typeof isi === "string" && isi.startsWith(awalan)) return isi;
      }
    } catch {
      /* bukan JSON: jatuh ke kunci lama */
    }
    console.warn(`${namaBaru} ada tetapi formatnya tidak dikenali; memakai ${namaLama}`);
  }
  return Deno.env.get(namaLama) ?? "";
}

const KUNCI_RAHASIA = ambilKunci("SUPABASE_SECRET_KEYS", "sb_secret_", "SUPABASE_SERVICE_ROLE_KEY");
const KUNCI_PUBLIK = ambilKunci("SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_", "SUPABASE_ANON_KEY");

// JWKS (kunci publik JWT Signing Keys) untuk verifikasi token secara lokal
const JWKS = (() => {
  const mentah = Deno.env.get("SUPABASE_JWKS")?.trim();
  if (!mentah) return null;
  try {
    const d = JSON.parse(mentah);
    const set = Array.isArray(d) ? { keys: d } : d;
    if (!Array.isArray(set?.keys) || set.keys.length === 0) return null;
    return createLocalJWKSet(set);
  } catch {
    console.warn("SUPABASE_JWKS tidak valid; verifikasi lokal dilewati");
    return null;
  }
})();

const PESAN_SESI = "Sesi tidak valid, silakan login ulang";

/**
 * Verifikasi token login user, dua lapis:
 *   1. Token bertanda tangan JWT Signing Key baru (ES256/RS256/EdDSA):
 *      tanda tangan, issuer, audience "authenticated", dan masa berlaku
 *      dicek lokal dengan SUPABASE_JWKS. Token HS256 (kunci lama) dan
 *      proyek tanpa JWKS melewati lapis ini.
 *   2. SELALU: Supabase Auth (getUser) harus menerima token itu, jadi user
 *      masih ada dan token sah menurut server, apa pun jenis kuncinya.
 * Tidak bergantung pada pengaturan "Verify JWT" di gateway.
 */
async function verifikasiToken(token: string): Promise<{ id: string; email: string | null }> {
  let alg: string;
  try {
    alg = String(decodeProtectedHeader(token).alg ?? "");
  } catch {
    throw new GagalAman(401, PESAN_SESI);
  }

  let sub: string | null = null;
  if (alg !== "HS256" && JWKS) {
    try {
      const { payload } = await jwtVerify(token, JWKS, {
        issuer: `${SUPABASE_URL}/auth/v1`,
        audience: "authenticated",
        algorithms: ["ES256", "RS256", "EdDSA"],
      });
      sub = typeof payload.sub === "string" ? payload.sub : null;
    } catch {
      throw new GagalAman(401, PESAN_SESI);
    }
    if (!sub) throw new GagalAman(401, PESAN_SESI);
  }

  const auth = createClient(SUPABASE_URL, KUNCI_PUBLIK, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user) throw new GagalAman(401, PESAN_SESI);
  if (sub && data.user.id !== sub) throw new GagalAman(401, PESAN_SESI);
  return { id: data.user.id, email: data.user.email ?? null };
}

// ---------------------------------------------------------------------
// Nama file unduhan
// ---------------------------------------------------------------------
const EKSTENSI_VALID = ["pdf", "jpg", "jpeg", "png", "docx"];
const MAKS_NAMA = 150; // karakter, tanpa ekstensi

/**
 * Nama file aman untuk header Content-Disposition, nama asli sebisa
 * mungkin dipertahankan (kurung, spasi, huruf non-Latin tetap utuh).
 *   * Dibuang: karakter kontrol (termasuk CR/LF), / \ : * ? " < > |
 *     dan karakter format Unicode (mis. pembalik arah teks U+202E yang
 *     bisa menyamarkan ekstensi).
 *   * Ekstensi SELALU diambil dari file_path di storage (sudah divalidasi
 *     saat upload), bukan dari nama yang diketik, jadi nama unduhan tidak
 *     bisa berakhiran .html/.exe.
 *   * Spasi beruntun dirapikan; titik/spasi di awal-akhir dibuang;
 *     panjang dibatasi; nama kosong diganti "arsip".
 */
function namaUnduhanAman(fileNama: string | null, filePath: string): string {
  const extPath = (filePath.split(".").pop() ?? "").toLowerCase();
  const ext = EKSTENSI_VALID.includes(extPath) ? extPath : "";

  let dasar = (fileNama ?? "").normalize("NFC");
  // buang ekstensi bawaan nama bila sejenis dengan ekstensi file
  const titik = dasar.lastIndexOf(".");
  const extNama = titik > 0 ? dasar.slice(titik + 1).toLowerCase() : "";
  const jpg = (e: string) => e === "jpg" || e === "jpeg";
  if (ext && (extNama === ext || (jpg(extNama) && jpg(ext)))) dasar = dasar.slice(0, titik);
  dasar = dasar
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "")
    .replace(/[/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  dasar = Array.from(dasar).slice(0, MAKS_NAMA).join("").trim();
  if (!dasar) dasar = "arsip";
  return ext ? `${dasar}.${ext}` : dasar;
}

// ---------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------
function headerCors(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store", // signed URL jangan disimpan cache
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Headers"] = "authorization, x-client-info, apikey, content-type";
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return h;
}

function balas(origin: string | null, status: number, isi: unknown): Response {
  return new Response(JSON.stringify(isi), { status, headers: headerCors(origin) });
}

// ---------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");

  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return balas(null, 403, { error: "Origin tidak diizinkan" });
  }
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headerCors(origin) });
  if (req.method !== "POST") return balas(origin, 405, { error: "Metode tidak diizinkan" });

  try {
    if (!SUPABASE_URL || !KUNCI_RAHASIA || !KUNCI_PUBLIK) {
      throw new Error("Env Supabase tidak lengkap");
    }

    // --- Token user ---
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) throw new GagalAman(401, "Belum login");

    const pengguna = await verifikasiToken(token);

    // Client atas nama USER: semua query tunduk pada RLS
    const user = createClient(SUPABASE_URL, KUNCI_PUBLIK, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    // --- Body ---
    const mentah = await req.text();
    if (mentah.length > MAKS_BODY) throw new GagalAman(413, "Data terlalu besar");
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(mentah);
    } catch {
      throw new GagalAman(400, "Format data tidak valid");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new GagalAman(400, "Format data tidak valid");
    }
    for (const k of Object.keys(body)) {
      if (k !== "id" && k !== "mode") throw new GagalAman(400, "Field tidak dikenal");
    }
    const id = body.id;
    if (typeof id !== "string" || !POLA_UUID.test(id)) throw new GagalAman(404, PESAN_TIDAK_ADA);
    const mode = body.mode ?? "unduh";
    if (typeof mode !== "string" || !(MODE_VALID as readonly string[]).includes(mode)) {
      throw new GagalAman(400, "Mode tidak valid");
    }

    // --- 1. Cek hak baca lewat RLS (JWT user) ---
    const { data: arsip, error: eArsip } = await user
      .from("arsip")
      .select("id, unit_id, judul, file_path, file_nama, file_tipe")
      .eq("id", id.toLowerCase())
      .maybeSingle();
    if (eArsip) throw eArsip;
    if (!arsip || !arsip.file_path) throw new GagalAman(404, PESAN_TIDAK_ADA);

    // --- 2. Signed URL dengan secret key, untuk path dari database ---
    const admin = createClient(SUPABASE_URL, KUNCI_RAHASIA, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Opsi `download` supabase-js TIDAK dipakai: nama di-encode dua kali
    // (URLSearchParams lalu encodeURI), sehingga "[" terunduh sebagai
    // "%5B". Parameter download ditambahkan sendiri di bawah, encode sekali.
    const { data: tanda, error: eTanda } = await admin.storage
      .from(BUCKET)
      .createSignedUrl(arsip.file_path, BERLAKU_DETIK);
    if (eTanda || !tanda?.signedUrl) {
      console.error("createSignedUrl gagal:", eTanda);
      throw new GagalAman(404, "File arsip tidak ditemukan di penyimpanan.");
    }
    const link = new URL(tanda.signedUrl);
    if (mode === "unduh") {
      // "unduh": Content-Disposition attachment dengan nama asli yang aman
      link.searchParams.set("download", namaUnduhanAman(arsip.file_nama, arsip.file_path));
    }

    // --- 3. Catat ke log. Gagal mencatat = link tidak diberikan ---
    const { error: eLog } = await admin.from("log_aktivitas").insert({
      unit_id: arsip.unit_id,
      user_id: pengguna.id,
      aksi: "unduh",
      tabel: "arsip",
      data_id: arsip.id,
      detail: { mode, judul: arsip.judul },
    });
    if (eLog) {
      console.error("Log unduh gagal:", eLog);
      throw new Error("Pencatatan log gagal");
    }

    return balas(origin, 200, {
      url: link.toString(),
      nama: arsip.file_nama,
      tipe: arsip.file_tipe,
      berlaku_detik: BERLAKU_DETIK,
    });
  } catch (err) {
    if (err instanceof GagalAman) return balas(origin, err.status, { error: err.message });
    // Detail hanya ke log Edge Function, tidak ke browser
    console.error("unduh error:", err);
    return balas(origin, 500, { error: "Terjadi kesalahan di server" });
  }
});
