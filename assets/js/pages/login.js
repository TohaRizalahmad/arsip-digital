// =====================================================================
// Halaman Login (index.html)
// =====================================================================

import { el, ikon } from "../utils.js";
import { ambilSesi, masuk, tujuanSetelahLogin, PESAN_LOGIN } from "../auth.js";

const param = new URLSearchParams(location.search);
const next = param.get("next");

const form = document.getElementById("form-login");
const inputEmail = document.getElementById("email");
const inputPassword = document.getElementById("password");
const tombolMasuk = document.getElementById("tombol-masuk");
const pesan = document.getElementById("pesan-login");
const info = document.getElementById("info-login");
const tombolLihat = document.getElementById("lihat-password");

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

// --- Tampilkan / sembunyikan password ---
tombolLihat.append(ikon("mata", 18));
tombolLihat.addEventListener("click", () => {
  const tampil = inputPassword.type === "password";
  inputPassword.type = tampil ? "text" : "password";
  tombolLihat.setAttribute("aria-pressed", String(tampil));
  tombolLihat.setAttribute("aria-label", tampil ? "Sembunyikan password" : "Tampilkan password");
  tombolLihat.replaceChildren(ikon(tampil ? "mata-tutup" : "mata", 18));
});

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
    location.replace(sesi.wajib_ganti_password ? "ganti-password.html" : tujuanSetelahLogin(next));
  } catch (err) {
    inputPassword.value = "";
    tampilkanPesan(err instanceof Error ? err.message : "Gagal masuk. Coba lagi.");
    inputPassword.focus();
    tombolMasuk.disabled = false;
    tombolMasuk.textContent = "Masuk";
  }
});
