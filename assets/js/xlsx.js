// =====================================================================
// xlsx.js — Membuat file Excel (.xlsx) sederhana di browser
//
// Tanpa library dan tanpa server: file .xlsx adalah ZIP berisi beberapa
// file XML. ZIP dibuat tanpa kompresi ("store") + CRC32.
//
// Keamanan (formula injection / CSV injection):
//   * Semua teks ditulis sebagai sel *inline string* (t="inlineStr"),
//     bukan rumus — Excel tidak pernah menjalankannya.
//   * Tambahan: teks yang diawali = + - @ tab atau CR diberi awalan '
//     supaya tetap aman bila file disimpan ulang sebagai CSV lalu dibuka
//     di aplikasi lain.
//   * Karakter yang tidak sah di XML dibuang, karakter khusus di-escape.
//   * Hanya angka berhingga yang ditulis sebagai sel angka.
// =====================================================================

const TIPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Karakter yang tidak boleh ada di XML 1.0
const POLA_TAK_SAH_XML = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu;
// Awalan yang bisa dibaca sebagai rumus oleh aplikasi spreadsheet
const POLA_AWALAN_RUMUS = /^[=+\-@\t\r]/;

/** Teks aman untuk sel: buang karakter tak sah, netralkan awalan rumus. */
export function netralkanSel(nilai) {
  let teks = String(nilai ?? "").replace(POLA_TAK_SAH_XML, "");
  if (POLA_AWALAN_RUMUS.test(teks)) teks = `'${teks}`;
  return teks.slice(0, 32767); // batas panjang sel Excel
}

function escapeXml(teks) {
  return teks.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Nama kolom Excel: 0 → A, 25 → Z, 26 → AA. */
function namaKolom(i) {
  let nama = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    nama = String.fromCharCode(65 + ((n - 1) % 26)) + nama;
  }
  return nama;
}

/**
 * Satu sel. `sel` boleh berupa:
 *   string / number / null, atau objek { v, tebal: true }.
 */
function xmlSel(sel, ref) {
  const obj = sel !== null && typeof sel === "object" ? sel : { v: sel };
  const gaya = obj.tebal ? ' s="1"' : "";
  const v = obj.v;
  if (v === null || v === undefined || v === "") return gaya ? `<c r="${ref}"${gaya}/>` : "";
  if (typeof v === "number" && Number.isFinite(v)) {
    return `<c r="${ref}"${gaya}><v>${v}</v></c>`;
  }
  const teks = escapeXml(netralkanSel(v));
  return `<c r="${ref}"${gaya} t="inlineStr"><is><t xml:space="preserve">${teks}</t></is></c>`;
}

function xmlLembar({ baris, lebar = [] }) {
  const cols = lebar.length
    ? `<cols>${lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Number(w) || 10}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const isiBaris = baris
    .map((b, r) => {
      const sel = (b ?? []).map((s, c) => xmlSel(s, `${namaKolom(c)}${r + 1}`)).join("");
      return `<row r="${r + 1}">${sel}</row>`;
    })
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `${cols}<sheetData>${isiBaris}</sheetData></worksheet>`
  );
}

/** Nama sheet sesuai aturan Excel (maks 31 karakter, tanpa []:*?/\). */
function namaLembar(nama, i) {
  const bersih = String(nama ?? "").replace(POLA_TAK_SAH_XML, "").replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31);
  return bersih || `Sheet${i + 1}`;
}

function berkasXlsx(lembar) {
  const n = lembar.length;
  const nama = lembar.map((l, i) => namaLembar(l.nama, i));
  const berkas = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      Array.from({ length: n }, (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      ).join("") +
      "</Types>",
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>",
    "xl/workbook.xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<sheets>${nama.map((nm, i) => `<sheet name="${escapeXml(nm)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
      "</workbook>",
    "xl/_rels/workbook.xml.rels":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      Array.from({ length: n }, (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      ).join("") +
      `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      "</Relationships>",
    "xl/styles.xml":
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      "</styleSheet>",
  };
  lembar.forEach((l, i) => {
    berkas[`xl/worksheets/sheet${i + 1}.xml`] = xmlLembar(l);
  });
  return berkas;
}

// ---------------------------------------------------------------------
// ZIP tanpa kompresi
// ---------------------------------------------------------------------
const TABEL_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABEL_CRC[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function waktuDos(d) {
  return {
    waktu: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    tanggal: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function buatZip(berkas) {
  const enc = new TextEncoder();
  const { waktu, tanggal } = waktuDos(new Date());
  const bagian = [];
  const pusat = [];
  let offset = 0;

  for (const [nama, isiTeks] of Object.entries(berkas)) {
    const namaB = enc.encode(nama);
    const data = enc.encode(isiTeks);
    const crc = crc32(data);

    const lokal = new DataView(new ArrayBuffer(30));
    lokal.setUint32(0, 0x04034b50, true);
    lokal.setUint16(4, 20, true); // versi
    lokal.setUint16(6, 0x0800, true); // nama file UTF-8
    lokal.setUint16(8, 0, true); // store
    lokal.setUint16(10, waktu, true);
    lokal.setUint16(12, tanggal, true);
    lokal.setUint32(14, crc, true);
    lokal.setUint32(18, data.length, true);
    lokal.setUint32(22, data.length, true);
    lokal.setUint16(26, namaB.length, true);
    lokal.setUint16(28, 0, true);
    bagian.push(new Uint8Array(lokal.buffer), namaB, data);

    const p = new DataView(new ArrayBuffer(46));
    p.setUint32(0, 0x02014b50, true);
    p.setUint16(4, 20, true);
    p.setUint16(6, 20, true);
    p.setUint16(8, 0x0800, true);
    p.setUint16(10, 0, true);
    p.setUint16(12, waktu, true);
    p.setUint16(14, tanggal, true);
    p.setUint32(16, crc, true);
    p.setUint32(20, data.length, true);
    p.setUint32(24, data.length, true);
    p.setUint16(28, namaB.length, true);
    p.setUint32(42, offset, true);
    pusat.push(new Uint8Array(p.buffer), namaB);

    offset += 30 + namaB.length + data.length;
  }

  const ukuranPusat = pusat.reduce((n, b) => n + b.length, 0);
  const jumlah = Object.keys(berkas).length;
  const akhir = new DataView(new ArrayBuffer(22));
  akhir.setUint32(0, 0x06054b50, true);
  akhir.setUint16(8, jumlah, true);
  akhir.setUint16(10, jumlah, true);
  akhir.setUint32(12, ukuranPusat, true);
  akhir.setUint32(16, offset, true);

  return new Blob([...bagian, ...pusat, new Uint8Array(akhir.buffer)], { type: TIPE_XLSX });
}

/**
 * Buat Blob .xlsx.
 * @param {{nama: string, baris: Array<Array<any>>, lebar?: number[]}[]} lembar
 */
export function buatXlsx(lembar) {
  return buatZip(berkasXlsx(lembar));
}

/** Unduh Blob sebagai file (nama file sebaiknya sudah aman: huruf, angka, - . ). */
export function unduhBlob(blob, namaFile) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
