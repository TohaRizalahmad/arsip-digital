// =====================================================================
// Halaman Login (index.html)
// =====================================================================

import { el, ikon } from "../utils.js";
import { MODE_DEMO, ambilSesi, masuk, tujuanSetelahLogin } from "../auth.js";
import { USERS, PASSWORD_DEMO } from "../data-contoh.js";
import { NAMA_PERAN } from "../utils.js";

const next = new URLSearchParams(location.search).get("next");

// Sudah login -> langsung ke tujuan
if (ambilSesi()) {
  location.replace(tujuanSetelahLogin(next));
}

const form = document.getElementById("form-login");
const inputEmail = document.getElementById("email");
const inputPassword = document.getElementById("password");
const tombolMasuk = document.getElementById("tombol-masuk");
const pesan = document.getElementById("pesan-login");
const tombolLihat = document.getElementById("lihat-password");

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

// --- Daftar akun contoh (mode demo saja) ---
if (MODE_DEMO) {
  const kotak = document.getElementById("demo-akun");
  kotak.append(
    el("strong", { text: "Mode demo — akun contoh" }),
    el("span", { text: `Password semua akun: ${PASSWORD_DEMO}` }),
    el(
      "ul",
      {},
      USERS.map((u) =>
        el(
          "li",
          {},
          el("button", {
            type: "button",
            text: u.email,
            on: {
              click: () => {
                inputEmail.value = u.email;
                inputPassword.value = PASSWORD_DEMO;
                inputPassword.focus();
              },
            },
          }),
          ` — ${NAMA_PERAN[u.peran]}`,
          !u.aktif ? " (nonaktif)" : "",
          u.wajib_ganti_password ? " (wajib ganti password)" : "",
        ),
      ),
    ),
  );
  kotak.hidden = false;
}
