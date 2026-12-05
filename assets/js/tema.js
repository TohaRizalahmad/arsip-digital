// =====================================================================
// tema.js — Pasang tema pilihan user SEBELUM halaman tampil, dan buka
// koneksi awal (preconnect) ke server Supabase.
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

// ---------------------------------------------------------------------
// Preconnect: buka koneksi (DNS + TLS) ke Supabase sejak awal, sambil
// file JS lain masih diunduh, supaya permintaan pertama (cek profil,
// login) tidak menunggu jabat tangan koneksi. Tidak mengirim data apa
// pun dan tidak butuh perubahan CSP (domainnya sudah ada di connect-src).
// Pilihan server sama dengan supabase.js: localhost -> arsip-dev,
// selain itu -> arsip-prod (supabase.js tetap yang menolak alamat asing).
// Bila URL prod diganti, ganti juga di sini.
// ---------------------------------------------------------------------
(function () {
  var lokal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  var asal = lokal ? "https://gcwvdifeulpnsblxpbcs.supabase.co" : "https://nhjsoiblsgijwdwmftsy.supabase.co";
  var link = document.createElement("link");
  link.rel = "preconnect";
  link.href = asal;
  // Permintaan supabase-js berjenis CORS tanpa cookie -> koneksi "anonymous"
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
})();
