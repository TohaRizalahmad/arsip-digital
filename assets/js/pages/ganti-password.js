// =====================================================================
// Halaman Ganti Password (paksa bila wajib_ganti_password = true)
//
// Pengalihan paksa hanya alur tampilan; yang benar-benar mengunci data
// adalah RLS (helper privat.* mengembalikan NULL selama flag masih true).
// =====================================================================

import { wajibLogin, keluar } from "../auth.js";
import { ikon, toast } from "../utils.js";
import { buatFormGantiPassword } from "../password.js";

const sesi = wajibLogin("ganti-password");

if (sesi) {
  document.body.classList.add("siap");
  document.getElementById("ikon-judul").append(ikon("kunci", 24));

  if (!sesi.wajib_ganti_password) {
    document.getElementById("penjelasan").textContent = "Buat password baru untuk akun Anda.";
  }

  document.getElementById("wadah-form").append(
    buatFormGantiPassword({
      sesi,
      setelahBerhasil: () => {
        toast("Password berhasil diganti.", "sukses");
        setTimeout(() => location.replace("dashboard.html"), 600);
      },
    }),
  );

  document.getElementById("tautan-keluar").addEventListener("click", (e) => {
    e.preventDefault();
    keluar();
  });
}
