// =====================================================================
// Halaman Ganti Password (paksa bila wajib_ganti_password = true)
//
// TAHAP 7: kirim ke Edge Function kelola-user, aksi "ganti-password"
// (password lama diverifikasi di server, flag dihapus di server).
// Pengalihan paksa di sini hanya alur tampilan; yang benar-benar
// mengunci data adalah RLS (helper privat.* mengembalikan NULL).
// =====================================================================

import { wajibLogin, keluar, simpanSesi } from "../auth.js";
import { el, ikon, cekPassword, toast } from "../utils.js";
import { PASSWORD_DEMO } from "../data-contoh.js";

const sesi = wajibLogin("ganti-password");

if (sesi) {
  document.body.classList.add("siap");

  const form = document.getElementById("form-ganti");
  const lama = document.getElementById("pw-lama");
  const baru = document.getElementById("pw-baru");
  const ulang = document.getElementById("pw-ulang");
  const pesan = document.getElementById("pesan");
  const tombol = document.getElementById("tombol-simpan");

  document.getElementById("ikon-judul").append(ikon("kunci", 24));
  document.getElementById("email-akun").value = sesi.email ?? "";
  if (!sesi.wajib_ganti_password) {
    document.getElementById("penjelasan").textContent = "Buat password baru untuk akun Anda.";
  }

  document.getElementById("tautan-keluar").addEventListener("click", (e) => {
    e.preventDefault();
    keluar();
  });

  // Tanda syarat terpenuhi
  baru.addEventListener("input", () => {
    const hasil = cekPassword(baru.value);
    for (const li of document.querySelectorAll("#syarat li")) {
      li.classList.toggle("ok", hasil[li.dataset.syarat]);
    }
  });

  const tampilkanPesan = (teks) => {
    pesan.replaceChildren(ikon("peringatan", 18), el("span", { text: teks }));
    pesan.hidden = false;
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    pesan.hidden = true;

    const hasil = cekPassword(baru.value);
    if (!lama.value) return tampilkanPesan("Password lama wajib diisi.");
    if (!hasil.panjang || !hasil.huruf || !hasil.angka) {
      return tampilkanPesan("Password baru minimal 10 karakter dan berisi huruf serta angka.");
    }
    if (baru.value !== ulang.value) return tampilkanPesan("Ulangan password baru tidak sama.");
    if (baru.value === lama.value) return tampilkanPesan("Password baru harus berbeda dari password lama.");

    tombol.disabled = true;
    tombol.textContent = "Menyimpan…";
    await new Promise((r) => setTimeout(r, 500)); // meniru jeda jaringan

    // --- MODE DEMO: password lama dicocokkan dengan password contoh ---
    if (lama.value !== PASSWORD_DEMO) {
      tombol.disabled = false;
      tombol.textContent = "Simpan password baru";
      lama.value = "";
      lama.focus();
      return tampilkanPesan("Password lama salah.");
    }

    simpanSesi({ ...sesi, wajib_ganti_password: false });
    form.reset();
    toast("Password berhasil diganti.", "sukses");
    setTimeout(() => location.replace("dashboard.html"), 600);
  });
}
