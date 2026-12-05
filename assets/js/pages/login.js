// =====================================================================
// Halaman Login (index.html)
// =====================================================================

import { el, ikon, pasangLihatPassword, tombolTema } from "../utils.js";
import { supabase } from "../supabase.js";
import { pasangPengumumanLogin } from "../pengumuman.js";
import { judulTab, namaSekolah, pasangFavicon, pasangGambarLogo, teksKaki, urlLogo } from "../identitas.js";
import { ambilSesi, masuk, tandaiPerluCatatLogin, tujuanSetelahLogin, PESAN_LOGIN } from "../auth.js";

const param = new URLSearchParams(location.search);
const next = param.get("next");

const form = document.getElementById("form-login");
const inputEmail = document.getElementById("email");
const inputPassword = document.getElementById("password");
const tombolMasuk = document.getElementById("tombol-masuk");
const pesan = document.getElementById("pesan-login");
const info = document.getElementById("info-login");

document.getElementById("login-alat").append(tombolTema());

// --- Pengumuman untuk halaman login (fungsi publik, hanya judul/isi/tipe) ---
// Dimulai paling awal dan tidak ditunggu, sekaligus membuka koneksi ke
// Supabase sebelum user menekan Masuk.
supabase
  .rpc("pengumuman_login")
  .then(({ data, error }) => {
    if (error) return console.error(error);
    pasangPengumumanLogin(document.getElementById("pengumuman-login"), data);
  });

// --- Nama & logo sekolah (fungsi publik: hanya nama & path logo) ---
// Gagal / kosong -> tetap tampilan bawaan "Arsip Digital".
supabase.rpc("identitas_login").then(({ data, error }) => {
  if (error) return console.error(error);
  const baris = Array.isArray(data) ? data[0] : null;
  const nama = namaSekolah(baris?.nama);
  const logo = urlLogo(baris?.logo);
  const elNama = document.getElementById("nama-sekolah-login");
  elNama.textContent = nama ?? "";
  elNama.hidden = !nama;
  document.getElementById("kaki-login").textContent = teksKaki(nama);
  document.title = judulTab("Masuk", nama);
  if (logo) {
    pasangGambarLogo(document.getElementById("logo-login"), logo);
    pasangFavicon(logo);
  }
});

// Sudah login -> langsung ke tujuan (gagal koneksi: tetap tampilkan form)
try {
  const sesi = await ambilSesi();
  if (sesi?.aktif) {
    location.replace(sesi.wajib_ganti_password ? "ganti-password.html" : tujuanSetelahLogin(next));
  }
} catch {
  /* abaikan, pengguna tetap bisa mencoba masuk */
}

// Pesan dari halaman lain: hanya kode yang dikenal (teks tidak diambil dari URL)
const kode = param.get("pesan");
if (kode && Object.hasOwn(PESAN_LOGIN, kode)) {
  info.replaceChildren(ikon("info", 18), el("span", { text: PESAN_LOGIN[kode] }));
  info.hidden = false;
}

// --- Tampilkan / sembunyikan password (komponen bersama) ---
pasangLihatPassword(inputPassword);

function tampilkanPesan(teks) {
  info.hidden = true;
  pesan.replaceChildren(ikon("peringatan", 18), el("span", { text: teks }));
  pesan.hidden = false;
}

// --- Kirim form ---
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  pesan.hidden = true;

  const email = inputEmail.value.trim();
  const password = inputPassword.value;
  if (!email || !password) {
    tampilkanPesan("Email dan password wajib diisi.");
    (email ? inputPassword : inputEmail).focus();
    return;
  }

  tombolMasuk.disabled = true;
  tombolMasuk.textContent = "Memeriksa…";
  try {
    const sesi = await masuk(email, password);
    // Pencatatan login dikerjakan halaman tujuan setelah sesi
    // terverifikasi (tetap tercatat, tapi user tidak menunggu di sini)
    tandaiPerluCatatLogin();
    location.replace(sesi.wajib_ganti_password ? "ganti-password.html" : tujuanSetelahLogin(next));
  } catch (err) {
    inputPassword.value = "";
    tampilkanPesan(err instanceof Error ? err.message : "Gagal masuk. Coba lagi.");
    inputPassword.focus();
    tombolMasuk.disabled = false;
    tombolMasuk.textContent = "Masuk";
  }
});
