// =====================================================================
// tema.js — Pasang tema pilihan user SEBELUM halaman tampil
//
// Dimuat sebagai <script src> biasa (bukan module, bukan inline) di
// <head>, supaya warna sudah benar sebelum isi halaman digambar (tanpa
// kedipan) dan CSP script-src tetap 'self'.
// Hanya nilai "terang" / "gelap" yang diterima; nilai lain diabaikan
// sehingga tampilan memakai bawaan: TERANG.
// =====================================================================
(function () {
  var tema = null;
  try {
    tema = window.localStorage.getItem("arsip-tema");
  } catch (e) {
    tema = null;
  }
  if (tema === "terang" || tema === "gelap") {
    document.documentElement.setAttribute("data-tema", tema);
  }
})();
