// =====================================================================
// Edge Function: kelola-user
//
// Satu-satunya jalan untuk membuat/mengubah user. Memakai service_role
// key dari env bawaan Supabase (JANGAN pernah ditulis di file mana pun).
//
// Aksi (body JSON: { "aksi": "...", ... }):
//   Semua user aktif:
//     ganti-password  { password_lama, password_baru }
//   Khusus Operator (hanya untuk user di unitnya sendiri):
//     daftar          {}
//     buat            { email, nama_lengkap, jabatan?, peran }
//     ubah            { id, nama_lengkap?, jabatan?, peran? }
//     nonaktifkan     { id }
//     aktifkan        { id }
//     reset-password  { id }
//
// Setiap aksi Operator dicatat ke log_aktivitas (tabel "profiles",
// pelaku = Operator dari token). Password TIDAK pernah ikut dicatat.
//
// Secret yang perlu diset (selain env bawaan Supabase):
//   ALLOWED_ORIGINS  daftar origin dipisah koma, contoh:
//                    http://localhost:5500,http://127.0.0.1:5500
//
// Kunci: SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS (format baru),
// fallback ke SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY (lama).
// Token user diverifikasi di dalam fungsi (SUPABASE_JWKS + Supabase
// Auth), jadi tetap aman walaupun "Verify JWT" di gateway dimatikan.
// Lihat docs/deploy-edge-function.md.
// =====================================================================

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";
import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from "npm:jose@5";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const PERAN_VALID = ["operator", "kepsek", "staf"] as const;
type Peran = (typeof PERAN_VALID)[number];

const MAKS_BODY = 10_000; // byte
const BAN_SELAMANYA = "876000h"; // ±100 tahun

type Profil = {
  id: string;
  unit_id: string;
  nama_lengkap: string;
  jabatan: string | null;
  peran: Peran;
  aktif: boolean;
  wajib_ganti_password: boolean;
};

// Kesalahan yang pesannya aman ditampilkan ke pengguna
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
// CORS
// ---------------------------------------------------------------------
function headerCors(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    // Balasan bisa berisi password sementara: jangan disimpan cache
    "Cache-Control": "no-store",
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
// Validasi input
// ---------------------------------------------------------------------
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function teks(nilai: unknown, nama: string, min: number, maks: number): string {
  if (typeof nilai !== "string") throw new GagalAman(400, `${nama} wajib diisi`);
  const t = nilai.trim();
  if (t.length < min || t.length > maks) {
    throw new GagalAman(400, `${nama} harus ${min}–${maks} karakter`);
  }
  return t;
}

function teksOpsional(nilai: unknown, nama: string, maks: number): string | null {
  if (nilai === undefined || nilai === null || nilai === "") return null;
  return teks(nilai, nama, 1, maks);
}

function uuid(nilai: unknown): string {
  if (typeof nilai !== "string" || !POLA_UUID.test(nilai)) {
    throw new GagalAman(400, "ID user tidak valid");
  }
  return nilai.toLowerCase();
}

function email(nilai: unknown): string {
  const e = teks(nilai, "Email", 3, 254).toLowerCase();
  if (!POLA_EMAIL.test(e)) throw new GagalAman(400, "Format email tidak valid");
  return e;
}

function peran(nilai: unknown): Peran {
  if (typeof nilai !== "string" || !PERAN_VALID.includes(nilai as Peran)) {
    throw new GagalAman(400, "Peran tidak valid");
  }
  return nilai as Peran;
}

function passwordBaru(nilai: unknown): string {
  if (typeof nilai !== "string") throw new GagalAman(400, "Password baru wajib diisi");
  // bcrypt hanya memakai 72 byte pertama
  if (nilai.length < 10 || new TextEncoder().encode(nilai).length > 72) {
    throw new GagalAman(400, "Password baru harus 10–72 karakter");
  }
  if (!/[A-Za-z]/.test(nilai) || !/[0-9]/.test(nilai)) {
    throw new GagalAman(400, "Password baru harus berisi huruf dan angka");
  }
  return nilai;
}

// Hanya izinkan field yang dikenal untuk tiap aksi
function hanyaField(body: Record<string, unknown>, izin: string[]) {
  for (const k of Object.keys(body)) {
    if (k !== "aksi" && !izin.includes(k)) {
      throw new GagalAman(400, `Field tidak dikenal: ${k.slice(0, 40)}`);
    }
  }
}

// ---------------------------------------------------------------------
// Password sementara acak (tanpa karakter yang mirip: 0/O, 1/l/I)
// ---------------------------------------------------------------------
function buatPasswordSementara(panjang = 16): string {
  const huruf = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const angka = "23456789";
  const semua = huruf + angka;
  const acak = (n: number) => {
    // rejection sampling supaya distribusi merata
    const batas = 256 - (256 % n);
    const b = new Uint8Array(1);
    do crypto.getRandomValues(b); while (b[0] >= batas);
    return b[0] % n;
  };
  for (;;) {
    let p = "";
    for (let i = 0; i < panjang; i++) p += semua[acak(semua.length)];
    if (/[A-Za-z]/.test(p) && /[0-9]/.test(p)) return p;
  }
}

// ---------------------------------------------------------------------
// Akses data
// ---------------------------------------------------------------------
async function ambilProfil(admin: SupabaseClient, id: string): Promise<Profil | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, unit_id, nama_lengkap, jabatan, peran, aktif, wajib_ganti_password")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as Profil | null;
}

// Target harus ada di unit yang sama dengan Operator, dan bukan dirinya sendiri
async function ambilTarget(admin: SupabaseClient, operator: Profil, id: string): Promise<Profil> {
  if (id === operator.id) {
    throw new GagalAman(400, "Aksi ini tidak bisa dilakukan pada akun sendiri");
  }
  const target = await ambilProfil(admin, id);
  if (!target || target.unit_id !== operator.unit_id) {
    throw new GagalAman(404, "User tidak ditemukan");
  }
  return target;
}

async function ubahProfil(admin: SupabaseClient, id: string, data: Partial<Profil>) {
  const { error } = await admin.from("profiles").update(data).eq("id", id);
  if (error) {
    if (error.message?.includes("minimal satu Operator aktif")) {
      throw new GagalAman(409, "Unit harus punya minimal satu Operator aktif");
    }
    throw error;
  }
}

/**
 * Catat aksi Kelola User ke log_aktivitas. Perubahan lewat service_role
 * tidak punya auth.uid(), jadi pelakunya dicatat di sini. Aksinya sudah
 * terjadi, sehingga kegagalan mencatat hanya ditulis ke log fungsi.
 */
async function catatLog(
  admin: SupabaseClient,
  operator: Profil,
  aksi: "tambah" | "ubah",
  targetId: string,
  detail: Record<string, unknown>,
) {
  const { error } = await admin.from("log_aktivitas").insert({
    unit_id: operator.unit_id,
    user_id: operator.id,
    aksi,
    tabel: "profiles",
    data_id: targetId,
    detail,
  });
  if (error) console.error("Log kelola-user gagal:", error);
}

// ---------------------------------------------------------------------
// Aksi
// ---------------------------------------------------------------------
async function gantiPassword(
  admin: SupabaseClient,
  userId: string,
  userEmail: string,
  body: Record<string, unknown>,
) {
  hanyaField(body, ["password_lama", "password_baru"]);
  const lama = body.password_lama;
  if (typeof lama !== "string" || lama.length === 0 || lama.length > 200) {
    throw new GagalAman(400, "Password lama wajib diisi");
  }
  const baru = passwordBaru(body.password_baru);
  if (baru === lama) {
    throw new GagalAman(400, "Password baru harus berbeda dari password lama");
  }

  // Verifikasi password lama: mencegah sesi yang tercuri mengganti password
  const cek = createClient(SUPABASE_URL, KUNCI_PUBLIK, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: salah } = await cek.auth.signInWithPassword({
    email: userEmail,
    password: lama,
  });
  if (salah) throw new GagalAman(400, "Password lama salah");
  await cek.auth.signOut({ scope: "local" }); // buang sesi verifikasi saja

  const { error } = await admin.auth.admin.updateUserById(userId, { password: baru });
  if (error) throw error;
  await ubahProfil(admin, userId, { wajib_ganti_password: false });
  return { ok: true };
}

async function daftar(admin: SupabaseClient, operator: Profil) {
  const { data: profil, error } = await admin
    .from("profiles")
    .select("id, nama_lengkap, jabatan, peran, aktif, wajib_ganti_password, dibuat_pada")
    .eq("unit_id", operator.unit_id)
    .order("nama_lengkap");
  if (error) throw error;

  // Email & login terakhir ada di Auth, bukan di tabel profiles
  const { data: auth, error: e2 } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (e2) throw e2;
  const peta = new Map(auth.users.map((u) => [u.id, u]));

  return {
    users: (profil ?? []).map((p) => ({
      ...p,
      email: peta.get(p.id)?.email ?? null,
      login_terakhir: peta.get(p.id)?.last_sign_in_at ?? null,
    })),
  };
}

async function buat(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["email", "nama_lengkap", "jabatan", "peran"]);
  const e = email(body.email);
  const nama = teks(body.nama_lengkap, "Nama lengkap", 1, 150);
  const jabatan = teksOpsional(body.jabatan, "Jabatan", 100);
  const p = peran(body.peran);
  const password = buatPasswordSementara();

  const { data, error } = await admin.auth.admin.createUser({
    email: e,
    password,
    email_confirm: true,
    // Dibaca trigger buat_profil_user_baru. unit_id SELALU unit Operator.
    // Setelah profil dibuat, sumber kebenaran peran adalah tabel profiles.
    app_metadata: { unit_id: operator.unit_id, peran: p, nama_lengkap: nama, jabatan },
  });
  if (error || !data.user) {
    console.error("createUser gagal:", error);
    throw new GagalAman(409, "User gagal dibuat. Pastikan email belum terdaftar.");
  }

  // Pastikan profil benar-benar terbentuk; bila tidak, batalkan akunnya
  const profil = await ambilProfil(admin, data.user.id);
  if (!profil) {
    await admin.auth.admin.deleteUser(data.user.id);
    throw new Error("Profil tidak terbentuk setelah createUser");
  }

  await catatLog(admin, operator, "tambah", data.user.id, {
    aksi_user: "buat",
    nama: profil.nama_lengkap,
    peran: profil.peran,
  });

  // Password sementara hanya dikembalikan sekali ke Operator
  return { id: data.user.id, email: e, password_sementara: password };
}

async function ubah(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["id", "nama_lengkap", "jabatan", "peran"]);
  const target = await ambilTarget(admin, operator, uuid(body.id));
  const data: Partial<Profil> = {};
  if (body.nama_lengkap !== undefined) data.nama_lengkap = teks(body.nama_lengkap, "Nama lengkap", 1, 150);
  if (body.jabatan !== undefined) data.jabatan = teksOpsional(body.jabatan, "Jabatan", 100);
  if (body.peran !== undefined) data.peran = peran(body.peran);
  if (Object.keys(data).length === 0) throw new GagalAman(400, "Tidak ada data yang diubah");
  await ubahProfil(admin, target.id, data);

  // Hanya kolom yang benar-benar berubah
  const sebelum: Record<string, unknown> = {};
  const sesudah: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    const lama = target[k as keyof Profil];
    if (lama !== v) {
      sebelum[k] = lama;
      sesudah[k] = v;
    }
  }
  await catatLog(admin, operator, "ubah", target.id, {
    aksi_user: "ubah",
    nama: data.nama_lengkap ?? target.nama_lengkap,
    sebelum,
    sesudah,
  });
  return { ok: true };
}

async function nonaktifkan(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["id"]);
  const target = await ambilTarget(admin, operator, uuid(body.id));
  // Profil dulu: begitu aktif = false, RLS langsung menolak aksesnya
  await ubahProfil(admin, target.id, { aktif: false });
  const { error } = await admin.auth.admin.updateUserById(target.id, { ban_duration: BAN_SELAMANYA });
  if (error) throw error;
  await catatLog(admin, operator, "ubah", target.id, { aksi_user: "nonaktifkan", nama: target.nama_lengkap });
  return { ok: true };
}

async function aktifkan(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["id"]);
  const target = await ambilTarget(admin, operator, uuid(body.id));
  const { error } = await admin.auth.admin.updateUserById(target.id, { ban_duration: "none" });
  if (error) throw error;
  await ubahProfil(admin, target.id, { aktif: true });
  await catatLog(admin, operator, "ubah", target.id, { aksi_user: "aktifkan", nama: target.nama_lengkap });
  return { ok: true };
}

async function resetPassword(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["id"]);
  const target = await ambilTarget(admin, operator, uuid(body.id));
  const password = buatPasswordSementara();
  // Tandai dulu, supaya akses terkunci walau langkah berikutnya gagal
  await ubahProfil(admin, target.id, { wajib_ganti_password: true });
  const { error } = await admin.auth.admin.updateUserById(target.id, { password });
  if (error) throw error;
  await catatLog(admin, operator, "ubah", target.id, { aksi_user: "reset-password", nama: target.nama_lengkap });
  return { id: target.id, password_sementara: password };
}

// ---------------------------------------------------------------------
// Handler utama
// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");

  // Browser dari origin yang tidak diizinkan ditolak
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return balas(null, 403, { error: "Origin tidak diizinkan" });
  }
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headerCors(origin) });
  if (req.method !== "POST") return balas(origin, 405, { error: "Metode tidak diizinkan" });

  try {
    if (!SUPABASE_URL || !KUNCI_RAHASIA || !KUNCI_PUBLIK) {
      throw new Error("Env Supabase tidak lengkap");
    }

    // --- Identitas pemanggil (dari JWT, bukan dari body) ---
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) throw new GagalAman(401, "Belum login");

    const pengguna = await verifikasiToken(token);

    const admin = createClient(SUPABASE_URL, KUNCI_RAHASIA, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const pemanggil = await ambilProfil(admin, pengguna.id);
    if (!pemanggil || !pemanggil.aktif) throw new GagalAman(403, "Akun tidak aktif");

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

    // --- Aksi untuk semua user aktif ---
    if (body.aksi === "ganti-password") {
      if (!pengguna.email) throw new GagalAman(400, "Akun tidak punya email");
      return balas(origin, 200, await gantiPassword(admin, pemanggil.id, pengguna.email, body));
    }

    // --- Aksi khusus Operator ---
    if (pemanggil.peran !== "operator") throw new GagalAman(403, "Hanya Operator");
    if (pemanggil.wajib_ganti_password) {
      throw new GagalAman(403, "Ganti password sementara Anda terlebih dahulu");
    }

    switch (body.aksi) {
      case "daftar":
        hanyaField(body, []);
        return balas(origin, 200, await daftar(admin, pemanggil));
      case "buat":
        return balas(origin, 200, await buat(admin, pemanggil, body));
      case "ubah":
        return balas(origin, 200, await ubah(admin, pemanggil, body));
      case "nonaktifkan":
        return balas(origin, 200, await nonaktifkan(admin, pemanggil, body));
      case "aktifkan":
        return balas(origin, 200, await aktifkan(admin, pemanggil, body));
      case "reset-password":
        return balas(origin, 200, await resetPassword(admin, pemanggil, body));
      default:
        throw new GagalAman(400, "Aksi tidak dikenal");
    }
  } catch (err) {
    if (err instanceof GagalAman) return balas(origin, err.status, { error: err.message });
    // Detail hanya ke log Edge Function, tidak ke browser
    console.error("kelola-user error:", err);
    return balas(origin, 500, { error: "Terjadi kesalahan di server" });
  }
});
