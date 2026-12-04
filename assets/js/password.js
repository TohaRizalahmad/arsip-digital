// =====================================================================
// password.js — Form ganti password sendiri (dipakai halaman
// ganti-password.html dan Pengaturan)
//
// Dikirim ke Edge Function kelola-user, aksi "ganti-password"
// { password_lama, password_baru }. Server memverifikasi password lama,
// mengganti password, lalu menghapus flag wajib_ganti_password.
// Flag itu TIDAK bisa diubah dari browser (dijaga trigger
// lindungi_kolom_profil). Password tidak pernah disimpan di browser.
// =====================================================================

import { el, isi, ikon, cekPassword, idUnik, pasangLihatPassword } from "./utils.js";
import { panggilFungsi } from "./supabase.js";

/**
 * @param {{sesi: object, setelahBerhasil: () => void}} opsi
 * @returns {HTMLFormElement}
 */
export function buatFormGantiPassword({ sesi, setelahBerhasil }) {
  const id = idUnik("pw");
  const pesan = el("div", { class: "peringatan peringatan-bahaya", role: "alert", hidden: true });

  const bidang = (label, nama, autocomplete, maks, extra = {}) => {
    const input = el("input", {
      type: "password",
      id: `${id}-${nama}`,
      autocomplete,
      maxlength: maks,
      required: true,
      ...extra,
    });
    return {
      input,
      bungkus: el(
        "div",
        { class: "bidang" },
        el("label", { class: "bidang-label", for: input.id, text: label }),
        pasangLihatPassword(input),
      ),
    };
  };

  const lama = bidang("Password lama", "lama", "current-password", 200);
  const baru = bidang("Password baru", "baru", "new-password", 72, { "aria-describedby": `${id}-syarat` });
  const ulang = bidang("Ulangi password baru", "ulang", "new-password", 72);

  const syarat = el(
    "ul",
    { class: "syarat-password", id: `${id}-syarat`, "aria-live": "polite" },
    el("li", { dataset: { syarat: "panjang" }, text: "Minimal 10 karakter" }),
    el("li", { dataset: { syarat: "huruf" }, text: "Berisi huruf" }),
    el("li", { dataset: { syarat: "angka" }, text: "Berisi angka" }),
  );

  const tombol = el("button", { type: "submit", class: "tombol tombol-primer", text: "Simpan password baru" });

  const form = el(
    "form",
    { novalidate: true },
    pesan,
    // Bantu password manager mengenali akun
    el("input", { type: "email", autocomplete: "username", value: sesi.email ?? "", hidden: true, tabindex: -1, "aria-hidden": "true" }),
    lama.bungkus,
    baru.bungkus,
    syarat,
    ulang.bungkus,
    tombol,
  );

  baru.input.addEventListener("input", () => {
    const hasil = cekPassword(baru.input.value);
    for (const li of syarat.children) li.classList.toggle("ok", hasil[li.dataset.syarat]);
  });

  const tampilkanPesan = (teks) => {
    isi(pesan, ikon("peringatan", 18), el("span", { text: teks }));
    pesan.hidden = false;
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    pesan.hidden = true;

    // Validasi awal di browser (aturan sama dengan Edge Function)
    const hasil = cekPassword(baru.input.value);
    if (!lama.input.value) return tampilkanPesan("Password lama wajib diisi.");
    if (!hasil.panjang || !hasil.huruf || !hasil.angka) {
      return tampilkanPesan("Password baru minimal 10 karakter dan berisi huruf serta angka.");
    }
    if (baru.input.value !== ulang.input.value) return tampilkanPesan("Ulangan password baru tidak sama.");
    if (baru.input.value === lama.input.value) return tampilkanPesan("Password baru harus berbeda dari password lama.");

    tombol.disabled = true;
    tombol.textContent = "Menyimpan…";
    try {
      await panggilFungsi("kelola-user", {
        aksi: "ganti-password",
        password_lama: lama.input.value,
        password_baru: baru.input.value,
      });
    } catch (err) {
      tombol.disabled = false;
      tombol.textContent = "Simpan password baru";
      const teks = err instanceof Error ? err.message : "Gagal mengganti password.";
      if (/password lama/i.test(teks)) {
        lama.input.value = "";
        lama.input.focus();
      }
      return tampilkanPesan(teks);
    }

    form.reset();
    for (const li of syarat.children) li.classList.remove("ok");
    setelahBerhasil();
  });

  return form;
}
