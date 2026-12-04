// =====================================================================
// Halaman Ganti Password (paksa bila wajib_ganti_password = true)
//
// Pengalihan paksa hanya alur tampilan; yang benar-benar mengunci data
// adalah RLS (helper privat.* mengembalikan NULL selama flag masih true).
// =====================================================================

import { wajibLogin, keluar } from "../auth.js";
import { ikon } from "../utils.js";
import { buatFormGantiPassword } from "../password.js";

const sesi = await wajibLogin("ganti-password");

if (sesi) {
  document.body.classList.add("siap");
  document.getElementById("ikon-judul").append(ikon("kunci", 24));

  if (!sesi.wajib_ganti_password) {
    document.getElementById("penjelasan").textContent = "Buat password baru untuk akun Anda.";
  }

  document.getElementById("wadah-form").append(
    buatFormGantiPassword({
      sesi,
      // Setelah ganti password, masuk ulang dengan password baru
      setelahBerhasil: () => keluar("password-diganti"),
    }),
  );

  document.getElementById("tautan-keluar").addEventListener("click", (e) => {
    e.preventDefault();
    keluar();
  });
}
