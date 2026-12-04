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
// Secret yang perlu diset (selain env bawaan Supabase):
//   ALLOWED_ORIGINS  daftar origin dipisah koma, contoh:
//                    http://127.0.0.1:5500,http://localhost:5500
//
// Deploy dengan verifikasi JWT AKTIF (jangan pakai --no-verify-jwt).
// =====================================================================

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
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
// CORS
// ---------------------------------------------------------------------
function headerCors(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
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
  const cek = createClient(SUPABASE_URL, ANON_KEY, {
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
  return { ok: true };
}

async function nonaktifkan(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["id"]);
  const target = await ambilTarget(admin, operator, uuid(body.id));
  // Profil dulu: begitu aktif = false, RLS langsung menolak aksesnya
  await ubahProfil(admin, target.id, { aktif: false });
  const { error } = await admin.auth.admin.updateUserById(target.id, { ban_duration: BAN_SELAMANYA });
  if (error) throw error;
  return { ok: true };
}

async function aktifkan(admin: SupabaseClient, operator: Profil, body: Record<string, unknown>) {
  hanyaField(body, ["id"]);
  const target = await ambilTarget(admin, operator, uuid(body.id));
  const { error } = await admin.auth.admin.updateUserById(target.id, { ban_duration: "none" });
  if (error) throw error;
  await ubahProfil(admin, target.id, { aktif: true });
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
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !ANON_KEY) {
      throw new Error("Env Supabase tidak lengkap");
    }

    // --- Identitas pemanggil (dari JWT, bukan dari body) ---
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) throw new GagalAman(401, "Belum login");

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: eAuth } = await admin.auth.getUser(token);
    if (eAuth || !auth.user) throw new GagalAman(401, "Sesi tidak valid, silakan login ulang");

    const pemanggil = await ambilProfil(admin, auth.user.id);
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
      if (!auth.user.email) throw new GagalAman(400, "Akun tidak punya email");
      return balas(origin, 200, await gantiPassword(admin, pemanggil.id, auth.user.email, body));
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
