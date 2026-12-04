# Panduan Deploy Edge Function lewat Dashboard Supabase

Untuk proyek **arsip-dev**. Ada dua fungsi:

| Nama fungsi (harus persis) | File di repo | Dipakai untuk |
| --- | --- | --- |
| `kelola-user` | `supabase/functions/kelola-user/index.ts` | Ganti password, dan nanti Kelola User |
| `unduh` | `supabase/functions/unduh/index.ts` | Pratinjau & unduh file arsip |

> **Jangan** pernah menyalin secret key / service_role key ke mana pun (file, chat, atau kolom secret buatan sendiri).
> Kedua fungsi mengambil semua kunci otomatis dari secret bawaan Supabase:
>
> | Secret bawaan | Dipakai untuk |
> | --- | --- |
> | `SUPABASE_URL` | alamat proyek |
> | `SUPABASE_SECRET_KEYS` | kunci rahasia (format JSON, kunci `default`) untuk aksi admin |
> | `SUPABASE_PUBLISHABLE_KEYS` | kunci publik (format JSON, kunci `default`) untuk query atas nama user |
> | `SUPABASE_JWKS` | kunci publik JWT Signing Keys, untuk memeriksa token login |
> | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` (DEPRECATED) | hanya cadangan bila dua kunci baru di atas tidak ada |

---

## Langkah 0 — Jalankan SQL `07-unduh.sql` dulu

1. Buka [supabase.com/dashboard](https://supabase.com/dashboard), pilih proyek **arsip-dev**.
2. Menu kiri: **SQL Editor** → **New query**.
3. Salin seluruh isi `supabase/07-unduh.sql`, tempel, lalu klik **Run**.
4. Harus muncul *Success. No rows returned*.

Tanpa langkah ini, fungsi `unduh` akan gagal mencatat Log (dan karena itu tidak memberi link).

---

## Langkah 1 — Pasang secret `ALLOWED_ORIGINS`

Secret ini menentukan alamat web mana yang boleh memanggil fungsi (CORS). Cukup sekali untuk semua fungsi.

1. Menu kiri: **Edge Functions** → pilih tab/menu **Secrets**.
   (Di beberapa versi dashboard letaknya di **Project Settings → Edge Functions**.)
2. Di bagian **Add new secret**:
   - **Name**: `ALLOWED_ORIGINS`
   - **Value**: `http://localhost:5500,http://127.0.0.1:5500`
3. Klik **Save**.

Perhatikan:

- Tanpa spasi, tanpa garis miring `/` di akhir, tanpa path (`/index.html`).
- `http`, bukan `https`, untuk alamat lokal.
- Di daftar secret yang sama Anda akan melihat `SUPABASE_URL`, `SUPABASE_SECRET_KEYS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_JWKS`, dan kunci lama berlabel **DEPRECATED**. Semuanya bawaan Supabase: **biarkan, jangan diubah, jangan disalin, jangan dihapus**. Label DEPRECATED tidak masalah: kode memakai kunci baru dan hanya jatuh ke kunci lama bila kunci baru tidak ada.
- Nanti untuk GitHub Pages (Tahap 10) nilainya diganti/ditambah, misalnya `https://namaakun.github.io`.

---

## Langkah 2 — Deploy `kelola-user`

### Bila fungsi belum ada

1. Menu kiri: **Edge Functions** → **Deploy a new function** → pilih **Via Editor**.
2. Editor terbuka berisi contoh kode di file `index.ts`. **Hapus semua isinya.**
3. Buka file `supabase/functions/kelola-user/index.ts` di VS Code, tekan **Ctrl+A**, **Ctrl+C**, lalu tempel (**Ctrl+V**) ke editor dashboard.
4. Isi **Function name** (biasanya di bagian bawah/atas editor) dengan: `kelola-user`
5. Klik **Deploy function**. Tunggu sampai muncul status berhasil.

### Bila fungsi sudah pernah dibuat (memperbarui kode)

1. **Edge Functions** → klik `kelola-user` → tab **Code**.
2. Ganti seluruh isi `index.ts` dengan isi file terbaru dari repo.
3. Klik **Deploy updates** (atau **Deploy**).

---

## Langkah 3 — Deploy `unduh`

Sama seperti langkah 2, tetapi:

- kode dari `supabase/functions/unduh/index.ts`
- **Function name**: `unduh`

---

## Langkah 4 — Pengaturan Verify JWT

Cek dulu jenis kunci JWT proyek: **Project Settings → JWT Keys**.

| Kunci yang dipakai (*current key*) | Verify JWT untuk `kelola-user` & `unduh` |
| --- | --- |
| **JWT Signing Keys** baru (ECC P-256 / RSA) | **OFF** |
| **Legacy JWT secret** (HS256) | **ON** (boleh juga OFF) |

Cara mengubah, untuk **masing-masing** fungsi:

1. **Edge Functions** → klik nama fungsi → tab **Details** (atau **Settings**).
2. Cari pilihan **Verify JWT with legacy secret** / **Enforce JWT Verification**.
3. Atur sesuai tabel, lalu **Save** bila ada tombolnya.

Kenapa OFF aman: pilihan gateway itu memeriksa token dengan *legacy secret*, sehingga token dari JWT Signing Keys baru bisa ditolak (401 *Invalid JWT*) padahal sah. Kedua fungsi **selalu memeriksa token sendiri** di dalam kode, apa pun pengaturan gateway:

1. Token baru (ES256/RS256): tanda tangan, penerbit (`.../auth/v1`), audience `authenticated`, dan masa berlaku dicek dengan `SUPABASE_JWKS`.
2. Semua token: Supabase Auth (`getUser`) harus menerima token itu dan ID user-nya harus sama.

Tanpa token yang lolos dua pemeriksaan itu, fungsi membalas 401 *Sesi tidak valid* sebelum menyentuh data apa pun.

---

## Langkah 5 — Uji

Buka web lewat Live Server di `http://localhost:5500`, login sebagai Operator.

1. **Ganti password** (tautan "Ganti password"): isi password lama & baru → berhasil, lalu diminta login ulang dengan password baru.
2. **Pratinjau**: buka Detail sebuah arsip PDF → **Tampilkan pratinjau** → PDF tampil. Ulangi untuk arsip JPG.
3. **Unduh**: klik **Unduh** → file terunduh dengan nama aslinya.
4. **Log**: SQL Editor →
   ```sql
   select waktu, aksi, detail from public.log_aktivitas order by waktu desc limit 5;
   ```
   Harus ada baris `unduh` dengan `detail` berisi `"mode": "pratinjau"` / `"unduh"`.
5. **Link kedaluwarsa**: klik Unduh, salin link dari riwayat unduhan browser, tunggu lebih dari 1 menit, buka lagi → harus ditolak.
6. **Staf** (bila ada akunnya): buka `arsip-detail.html?id=<id arsip Rahasia>` → "Arsip tidak ditemukan".

## Bila ada masalah

| Gejala | Penyebab & solusi |
| --- | --- |
| Console browser: *blocked by CORS policy* | `ALLOWED_ORIGINS` tidak persis sama dengan alamat di address bar (cek `localhost` vs `127.0.0.1`, port, `/` di akhir). |
| Pesan "Origin tidak diizinkan" | Sama seperti di atas. |
| Error 401 *Invalid JWT* padahal sudah login | Verify JWT di gateway masih ON padahal proyek memakai JWT Signing Keys. Matikan (Langkah 4). |
| Error 401 *Sesi tidak valid, silakan login ulang* | Token ditolak pemeriksaan di dalam fungsi: logout lalu login lagi. Bila tetap terjadi, lihat tab **Logs** fungsi itu. |
| Pesan "Terjadi kesalahan di server" | **Edge Functions** → fungsi → tab **Logs**. Baca pesan merahnya. |
| Logs: *Env Supabase tidak lengkap* | Kunci baru dan kunci lama sama-sama tidak tersedia. Cek **Project Settings → API Keys**: harus ada minimal satu *publishable key* dan satu *secret key* (nama `default`). Jangan membuat secret `SUPABASE_*` sendiri. |
| Logs: *... ada tetapi formatnya tidak dikenali; memakai ...* | Isi `SUPABASE_SECRET_KEYS`/`SUPABASE_PUBLISHABLE_KEYS` tidak berbentuk JSON yang diharapkan, sehingga dipakai kunci lama. Fungsi tetap jalan; laporkan ke saya. |
| Logs: *SUPABASE_JWKS tidak valid* | Pemeriksaan lokal dilewati, tetapi token tetap dicek Supabase Auth. Laporkan ke saya. |
| Logs: *Log unduh gagal* / *permission denied for table log_aktivitas* | `07-unduh.sql` belum dijalankan. |
| Pratinjau PDF kosong / ditolak, tetapi Unduh berhasil | Browser atau Supabase menolak PDF di dalam bingkai. Pakai tombol Unduh; laporkan ke saya untuk dicari jalan lain. |
| Function name salah ketik | Hapus fungsi itu (tab **Details** → **Delete function**), deploy ulang dengan nama persis `kelola-user` / `unduh`. |
