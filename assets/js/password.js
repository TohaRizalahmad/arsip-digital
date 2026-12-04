// =====================================================================
// password.js — Form ganti password sendiri (dipakai halaman
// ganti-password.html dan Pengaturan)
//
// TAHAP 7: kirim ke Edge Function kelola-user, aksi "ganti-password"
// { password_lama, password_baru }. Password lama diverifikasi di
// server, dan flag wajib_ganti_password dihapus di server.
// Password TIDAK pernah disimpan di localStorage / log.
// =====================================================================

import { el, isi, ikon, cekPassword, idUnik } from "./utils.js";
import { simpanSesi } from "./auth.js";
import { PASSWORD_DEMO } from "./data-contoh.js";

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
    return { input, bungkus: el("div", { class: "bidang" }, el("label", { class: "bidang-label", for: input.id, text: label }), input) };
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

    const hasil = cekPassword(baru.input.value);
    if (!lama.input.value) return tampilkanPesan("Password lama wajib diisi.");
    if (!hasil.panjang || !hasil.huruf || !hasil.angka) {
      return tampilkanPesan("Password baru minimal 10 karakter dan berisi huruf serta angka.");
    }
    if (baru.input.value !== ulang.input.value) return tampilkanPesan("Ulangan password baru tidak sama.");
    if (baru.input.value === lama.input.value) return tampilkanPesan("Password baru harus berbeda dari password lama.");

    tombol.disabled = true;
    tombol.textContent = "Menyimpan…";
    await new Promise((r) => setTimeout(r, 500)); // meniru jeda jaringan

    // --- MODE DEMO: password lama dicocokkan dengan password contoh ---
    const benar = lama.input.value === PASSWORD_DEMO;
    tombol.disabled = false;
    tombol.textContent = "Simpan password baru";
    if (!benar) {
      lama.input.value = "";
      lama.input.focus();
      return tampilkanPesan("Password lama salah.");
    }

    simpanSesi({ ...sesi, wajib_ganti_password: false });
    form.reset();
    for (const li of syarat.children) li.classList.remove("ok");
    setelahBerhasil();
  });

  return form;
}
