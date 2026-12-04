// =====================================================================
// bantuan-isi.js — Teks petunjuk penggunaan (statis)
//
// * `deskripsi`: satu kalimat di bawah judul halaman.
// * `langkah`  : isi panel "Bantuan" di halaman itu. `untuk` = daftar
//   kode peran yang melihat langkah tersebut (tanpa `untuk` = semua).
// Menyaring per role hanya supaya petunjuk relevan — hak akses yang
// sebenarnya tetap dijaga database.
// Teks ditampilkan lewat textContent; jangan menulis HTML di sini.
// =====================================================================

const ADMIN = ["operator", "kepsek"];
const MASTER = ["operator"];

export const BANTUAN_HALAMAN = {
  dashboard: {
    deskripsi: "Ringkasan arsip sekolah: jumlah arsip, arsip per kategori, dan arsip yang baru ditambahkan.",
    langkah: [
      { teks: "Lihat kartu angka di atas untuk jumlah arsip yang bisa Anda buka." },
      { teks: "Klik nama kategori atau judul arsip untuk membukanya." },
      { teks: "Klik Tambah Arsip untuk menyimpan dokumen baru." },
      { teks: "Kartu Penyimpanan menunjukkan sisa ruang untuk file arsip.", untuk: MASTER },
    ],
  },
  arsip: {
    deskripsi: "Daftar semua arsip yang bisa Anda buka. Cari dengan kata kunci atau saring berdasarkan kategori dan tahun.",
    langkah: [
      { teks: "Ketik judul, nomor arsip, atau asal/tujuan surat di kolom Cari." },
      { teks: "Pilih kategori dan tahun untuk mempersempit hasil. Klik Reset untuk mengulang." },
      { teks: "Gunakan pilihan Sifat untuk menampilkan arsip Umum atau Privat saja.", untuk: ADMIN },
      { teks: "Klik judul arsip untuk melihat detail, pratinjau, dan mengunduh file." },
      { teks: "Ikon pensil untuk mengubah data arsip. Anda hanya bisa mengubah arsip yang Anda tambahkan sendiri.", untuk: ["kepsek", "staf"] },
      { teks: "Ikon pensil untuk mengubah, ikon tempat sampah untuk memindahkan arsip ke Tempat Sampah.", untuk: MASTER },
    ],
  },
  "arsip-form": {
    deskripsi: "Isi data arsip dan unggah file dokumennya. Kolom bertanda * wajib diisi.",
    langkah: [
      { teks: "Isi judul dan pilih kategori. Nomor arsip boleh dikosongkan bila dokumen tidak bernomor." },
      { teks: "Isi tanggal dokumen sesuai tanggal di surat. Tahun terisi otomatis dari tanggal." },
      { teks: "Pilih lokasi fisik bila dokumen aslinya disimpan di lemari/rak tertentu." },
      { teks: "Unggah file PDF, JPG, PNG, atau DOCX, maksimal 5 MB." },
      { teks: "Nyalakan Privat hanya untuk dokumen yang tidak boleh dilihat semua staf." },
      { teks: "Perhatian: setelah disimpan sebagai Privat, Anda tidak bisa membuka arsip itu lagi.", untuk: ["staf"] },
      { teks: "Klik Simpan. Bila ada kolom yang belum benar, pesan merah akan muncul di bawah kolom tersebut." },
    ],
  },
  "arsip-detail": {
    deskripsi: "Rincian satu arsip beserta file dokumennya.",
    langkah: [
      { teks: "Klik Tampilkan pratinjau untuk melihat file langsung di halaman ini." },
      { teks: "Klik Unduh untuk menyimpan file ke perangkat. Setiap pratinjau dan unduhan tercatat." },
      { teks: "Bila pratinjau tidak muncul, gunakan tautan Buka di tab baru." },
      { teks: "Bagian Riwayat menunjukkan siapa yang menambah, mengubah, atau membuka arsip ini.", untuk: ADMIN },
      { teks: "Klik Edit untuk memperbaiki data arsip (bila Anda berhak mengubahnya)." },
    ],
  },
  laporan: {
    deskripsi: "Rekap jumlah arsip per kategori dan per bulan, bisa dicetak atau diunduh sebagai Excel.",
    langkah: [
      { teks: "Pilih tahun, kategori, dan sifat arsip di bagian atas." },
      { teks: "Grafik menunjukkan jumlah arsip per bulan berdasarkan tanggal dokumen." },
      { teks: "Klik Ekspor Excel untuk mengunduh rekap dalam file Excel." },
      { teks: "Klik Cetak / PDF untuk mencetak atau menyimpan laporan sebagai PDF." },
    ],
  },
  log: {
    deskripsi: "Catatan siapa melakukan apa dan kapan. Catatan dibuat otomatis dan tidak bisa diubah atau dihapus.",
    langkah: [
      { teks: "Saring berdasarkan aksi, pengguna, atau rentang tanggal." },
      { teks: "Ketik judul arsip atau nama pengguna di kolom Cari." },
      { teks: "Klik judul arsip di kolom Data untuk membuka arsipnya." },
    ],
  },
  users: {
    deskripsi: "Tambah, ubah, dan nonaktifkan akun pengguna. Satu orang satu akun.",
    langkah: [
      { teks: "Klik Tambah user, isi email, nama, dan role, lalu simpan." },
      { teks: "Catat password sementara yang muncul dan berikan langsung kepada orangnya. Password itu hanya tampil sekali." },
      { teks: "Pengguna baru wajib mengganti password saat pertama kali masuk." },
      { teks: "Pengguna yang sudah tidak bertugas dinonaktifkan, bukan dihapus, supaya catatan lama tetap utuh." },
      { teks: "Kolom Perangkat menunjukkan jenis perangkat (HP, Tablet, atau Komputer) saat login terakhir. Ini hanya perkiraan." },
      { teks: "Lupa password? Klik Reset password pada baris pengguna untuk membuat password sementara baru." },
    ],
  },
  sampah: {
    deskripsi: "Arsip yang dihapus disimpan di sini dan masih bisa dipulihkan.",
    langkah: [
      { teks: "Klik Pulihkan untuk mengembalikan arsip ke Data Arsip." },
      { teks: "Klik Hapus permanen untuk menghapus arsip beserta filenya selamanya. Tindakan ini tidak bisa dibatalkan." },
    ],
  },
  pengaturan: {
    deskripsi: "Atur kategori, lokasi penyimpanan, profil sekolah, dan password akun Anda.",
    langkah: [
      { teks: "Kategori: tambah kategori atau sub-kategori. Kategori yang tidak dipakai lagi dinonaktifkan, bukan dihapus.", untuk: MASTER },
      { teks: "Lokasi fisik: catat lemari, rak, dan box tempat dokumen asli disimpan.", untuk: MASTER },
      { teks: "Profil sekolah: ubah nama dan alamat sekolah yang tampil di aplikasi dan laporan.", untuk: MASTER },
      { teks: "File sisa: hapus file unggahan yang tidak jadi disimpan sebagai arsip.", untuk: MASTER },
      { teks: "Ganti password: masukkan password lama, lalu password baru minimal 10 karakter berisi huruf dan angka." },
    ],
  },
  pengumuman: {
    deskripsi: "Buat pengumuman untuk semua pengguna di Dashboard, dan bila perlu juga di halaman Masuk.",
    langkah: [
      { teks: "Klik Buat pengumuman, isi judul (boleh kosong) dan isi pengumuman maksimal 500 karakter." },
      { teks: "Pilih tipe: Info, Peringatan, atau Pembaruan. Pratinjau tampil di bawah form." },
      { teks: "Atur jadwal Mulai dan Berhenti tampil bila pengumuman hanya berlaku sementara." },
      { teks: "Centang Tampilkan juga di halaman Masuk hanya untuk informasi umum. Pengumuman di halaman Masuk bisa dibaca siapa saja, jadi jangan menulis informasi rahasia." },
      { teks: "Matikan centang Aktif untuk menyembunyikan pengumuman tanpa menghapusnya." },
    ],
  },
  "laporan-bug": {
    deskripsi: "Laporkan masalah atau error di aplikasi supaya bisa segera diperbaiki.",
    langkah: [
      { teks: "Tulis judul singkat dan ceritakan langkah yang Anda lakukan serta pesan yang muncul." },
      { teks: "Pilih halaman tempat masalah muncul." },
      { teks: "Lampirkan tangkapan layar bila perlu (JPG/PNG, maksimal 2 MB). Jangan unggah screenshot yang berisi data Privat." },
      { teks: "Setiap pengguna bisa mengirim maksimal 10 laporan per hari." },
      { teks: "Semua pengguna bisa membaca teks laporan, tetapi foto hanya bisa dibuka pelapor dan Master Admin." },
      { teks: "Klik Tandai diperbaiki setelah masalah selesai, atau Hapus untuk menghapus laporan beserta fotonya.", untuk: MASTER },
    ],
  },
  bantuan: {
    deskripsi: "Panduan singkat memakai aplikasi dan jawaban atas pertanyaan yang sering diajukan.",
    langkah: [
      { teks: "Pilih topik di bawah untuk membaca panduannya." },
      { teks: "Setiap halaman juga punya tombol Bantuan di pojok kanan atas." },
    ],
  },
};

/** Panduan per fitur untuk halaman Bantuan. */
export const PANDUAN = [
  {
    judul: "Mencari arsip",
    untuk: null,
    isi: [
      "Buka menu Data Arsip.",
      "Ketik sebagian judul, nomor arsip, atau asal/tujuan surat di kolom Cari.",
      "Persempit hasil dengan memilih kategori dan tahun.",
      "Klik judul arsip untuk melihat detail dan filenya.",
    ],
  },
  {
    judul: "Menambah arsip",
    untuk: null,
    isi: [
      "Klik Tambah Arsip di menu atau di Dashboard.",
      "Isi judul, kategori, dan tanggal dokumen.",
      "Unggah file PDF, JPG, PNG, atau DOCX (maksimal 5 MB).",
      "Pilih sifat Umum atau Privat, lalu klik Simpan.",
    ],
  },
  {
    judul: "Melihat dan mengunduh file",
    untuk: null,
    isi: [
      "Buka detail arsip.",
      "Klik Tampilkan pratinjau untuk melihat file, atau Unduh untuk menyimpannya.",
      "Setiap pratinjau dan unduhan dicatat demi keamanan.",
    ],
  },
  {
    judul: "Laporan dan Log Aktivitas",
    untuk: ADMIN,
    isi: [
      "Laporan menampilkan rekap arsip per kategori dan per bulan, bisa diekspor ke Excel atau dicetak.",
      "Log Aktivitas menampilkan siapa melakukan apa dan kapan.",
    ],
  },
  {
    judul: "Mengelola pengguna",
    untuk: MASTER,
    isi: [
      "Buka Kelola User, klik Tambah user, isi data, lalu simpan.",
      "Berikan password sementara langsung kepada orangnya; pengguna wajib menggantinya saat pertama masuk.",
      "Nonaktifkan akun pengguna yang sudah tidak bertugas.",
    ],
  },
  {
    judul: "Menghapus dan memulihkan arsip",
    untuk: MASTER,
    isi: [
      "Arsip yang dihapus masuk ke Tempat Sampah dan masih bisa dipulihkan.",
      "Hapus permanen menghapus arsip beserta filenya selamanya.",
    ],
  },
  {
    judul: "Kategori, lokasi, dan profil sekolah",
    untuk: MASTER,
    isi: [
      "Buka Pengaturan, lalu pilih bagian yang ingin diubah.",
      "Kategori yang sudah dipakai arsip tidak dihapus, tetapi dinonaktifkan.",
    ],
  },
  {
    judul: "Melaporkan bug",
    untuk: null,
    isi: [
      "Buka menu Laporkan Bug.",
      "Isi judul, ceritakan apa yang terjadi, dan pilih halamannya.",
      "Lampirkan tangkapan layar bila perlu, tanpa data Privat.",
      "Status laporan berubah menjadi Sudah diperbaiki setelah ditangani.",
    ],
  },
  {
    judul: "Membuat pengumuman",
    untuk: MASTER,
    isi: [
      "Buka menu Pengumuman, lalu klik Buat pengumuman.",
      "Pengumuman tampil di Dashboard semua pengguna sesuai jadwal.",
      "Pengumuman yang ditampilkan di halaman Masuk bisa dibaca siapa saja.",
    ],
  },
];

/** Pertanyaan yang sering diajukan. */
export const TANYA_JAWAB = [
  {
    tanya: "Saya lupa password. Apa yang harus dilakukan?",
    jawab: "Hubungi Master Admin sekolah. Master Admin akan membuatkan password sementara, lalu Anda diminta membuat password baru saat masuk.",
    untuk: ["kepsek", "staf"],
  },
  {
    tanya: "Ada pengguna yang lupa password. Bagaimana cara membantunya?",
    jawab: "Buka Kelola User, klik Reset password pada baris pengguna itu, lalu berikan password sementara yang muncul secara langsung kepadanya.",
    untuk: MASTER,
  },
  {
    tanya: "Apa bedanya arsip Umum dan Privat?",
    jawab: "Arsip Umum bisa dilihat semua pengguna. Arsip Privat hanya bisa dilihat dan diunduh oleh Master Admin dan Admin.",
    untuk: null,
  },
  {
    tanya: "Saya menyimpan arsip sebagai Privat, tetapi sekarang tidak bisa membukanya.",
    jawab: "Itu memang aturannya: arsip Privat hanya untuk Master Admin dan Admin. Hubungi Master Admin bila arsip itu perlu diubah.",
    untuk: ["staf"],
  },
  {
    tanya: "Bagaimana cara mencari arsip dengan cepat?",
    jawab: "Di Data Arsip, ketik sebagian judul atau nomor arsip di kolom Cari, lalu saring dengan kategori dan tahun.",
    untuk: null,
  },
  {
    tanya: "File saya tidak bisa diunggah.",
    jawab: "Pastikan file berformat PDF, JPG, PNG, atau DOCX dan ukurannya tidak lebih dari 5 MB. Perkecil ukuran file atau ubah formatnya, lalu coba lagi.",
    untuk: null,
  },
  {
    tanya: "Pratinjau file tidak muncul.",
    jawab: "Gunakan tautan Buka di tab baru di bawah pratinjau, atau klik Unduh untuk membuka file di perangkat Anda.",
    untuk: null,
  },
  {
    tanya: "Bagaimana cara melaporkan masalah atau error?",
    jawab: "Buka menu Laporkan Bug, tulis apa yang terjadi dan di halaman mana, lalu klik Kirim laporan. Master Admin akan menindaklanjutinya.",
    untuk: ["kepsek", "staf"],
  },
  {
    tanya: "Bagaimana cara melaporkan masalah aplikasi?",
    jawab: "Pengguna melapor lewat menu Laporkan Bug. Periksa laporan di sana, sampaikan kepada pengembang aplikasi bila perlu, lalu tandai Sudah diperbaiki setelah selesai.",
    untuk: MASTER,
  },
  {
    tanya: "Bagaimana mengganti tampilan terang atau gelap?",
    jawab: "Klik ikon bulan atau matahari di bagian atas halaman. Pilihan Anda tersimpan di perangkat ini.",
    untuk: null,
  },
];

/** true bila butir bantuan berlaku untuk peran ini. */
export function untukPeran(butir, peran) {
  return !butir.untuk || butir.untuk.includes(peran);
}
