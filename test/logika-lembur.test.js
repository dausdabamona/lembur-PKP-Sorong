/**
 * Uji logika perhitungan lembur.
 *
 * Sumber kebenaran = blok LOGIKA-MURNI di google-apps-script/Code.gs.
 * Berkas ini membaca Code.gs, mengekstrak blok di antara penanda
 *   // ===== BEGIN LOGIKA-MURNI =====  ...  // ===== END LOGIKA-MURNI =====
 * lalu mengevaluasinya di Node sehingga uji ini benar-benar menguji kode
 * yang berjalan di server (tanpa menyalin/menduplikasi logika).
 *
 * Jalankan:  node test/logika-lembur.test.js
 */

"use strict";

var fs = require("fs");
var path = require("path");

var kode = fs.readFileSync(path.join(__dirname, "..", "google-apps-script", "Code.gs"), "utf8");
var mulai = kode.indexOf("// ===== BEGIN LOGIKA-MURNI =====");
var akhir = kode.indexOf("// ===== END LOGIKA-MURNI =====");
if (mulai < 0 || akhir < 0) {
  console.error("GAGAL: penanda LOGIKA-MURNI tidak ditemukan di Code.gs");
  process.exit(1);
}
var blok = kode.substring(mulai, akhir);

// Bungkus blok dalam fungsi (mode non-strict) lalu kembalikan fungsinya —
// deklarasi fungsi tetap lokal dan diekspor lewat return.
var pabrik = new Function(blok + "\nreturn { hitungSesi: hitungSesi, menitAntara: menitAntara };");
var api = pabrik();
var hitungSesi = api.hitungSesi;
var menitAntara = api.menitAntara;

// --- kerangka uji sederhana ---
var lulus = 0, gagal = 0;
function cek(nama, kondisi, detail) {
  if (kondisi) { lulus++; console.log("  ok  - " + nama); }
  else { gagal++; console.log(" GAGAL - " + nama + (detail ? "  => " + detail : "")); }
}

// Aturan & tarif contoh (bukan nilai SBM sebenarnya — hanya utk uji).
var ATURAN = { maxJamKerja: 3, maxJamLibur: 8, maxJamMinggu: 14, minMenitMakan: 120 };
var TARIF_III = { tarifKerja: 13000, tarifLibur: 18000, uangMakan: 35000, pph: 5 };  // gol III
var TARIF_IV = { tarifKerja: 15000, tarifLibur: 20000, uangMakan: 35000, pph: 15 };  // gol IV

function tgl(h, m, hari) {
  hari = hari || "2026-07-24";
  return new Date(hari + "T" + (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m) + ":00");
}

console.log("== Uji logika lembur ==");

// 1. Durasi & jam penuh normal (3 jam hari kerja).
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(20, 0), hariLibur: false }, TARIF_III, ATURAN, {});
  cek("1. 17:00-20:00 = 180 menit, 3 jam, uang lembur 39.000",
    r.durasiMenit === 180 && r.jamPenuh === 3 && r.jamDibayar === 3 && r.uangLembur === 39000,
    JSON.stringify(r));
})();

// 2. Pembulatan ke bawah (2 jam 45 menit -> 2 jam).
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(19, 45), hariLibur: false }, TARIF_III, ATURAN, {});
  cek("2. 2 jam 45 menit dibulatkan ke bawah jadi 2 jam (26.000)",
    r.durasiMenit === 165 && r.jamPenuh === 2 && r.jamDibayar === 2 && r.uangLembur === 26000,
    JSON.stringify(r));
})();

// 3. Uang makan lembur untuk durasi tepat 2 jam.
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(19, 0), hariLibur: false }, TARIF_III, ATURAN, {});
  cek("3. Durasi 2 jam (120 menit) dapat uang makan 35.000",
    r.durasiMenit === 120 && r.uangMakan === 35000 && r.dapatMakan === true,
    JSON.stringify(r));
})();

// 4. Tidak dapat uang makan untuk 1 jam 59 menit.
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(18, 59), hariLibur: false }, TARIF_III, ATURAN, {});
  cek("4. Durasi 1 jam 59 menit (119 menit) TIDAK dapat uang makan",
    r.durasiMenit === 119 && r.uangMakan === 0 && r.dapatMakan === false,
    JSON.stringify(r));
})();

// 5. Batas 3 jam hari kerja (4,5 jam dipotong ke 3).
(function () {
  var r = hitungSesi({ mulai: tgl(16, 0), selesai: tgl(20, 30), hariLibur: false }, TARIF_III, ATURAN, {});
  cek("5. 4,5 jam hari kerja dipotong ke 3 jam + ada catatan",
    r.jamPenuh === 4 && r.jamDibayar === 3 && r.catatan.length > 0 && r.uangLembur === 39000,
    JSON.stringify(r));
})();

// 6. Batas 8 jam hari libur (9 jam dipotong ke 8).
(function () {
  var r = hitungSesi({ mulai: tgl(8, 0), selesai: tgl(17, 0), hariLibur: true }, TARIF_III, ATURAN, {});
  cek("6. 9 jam hari libur dipotong ke 8 jam (tarif libur 18.000 -> 144.000)",
    r.jamPenuh === 9 && r.jamDibayar === 8 && r.uangLembur === 144000 && r.catatan.length > 0,
    JSON.stringify(r));
})();

// 7. PPh gol III = 5%.
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(20, 0), hariLibur: false }, TARIF_III, ATURAN, {});
  // uang lembur 39.000 * 5% = 1.950 ; bruto 39.000 + 35.000 = 74.000 ; netto 72.050
  cek("7. PPh gol III 5% dari 39.000 = 1.950; netto = 72.050",
    r.pph === 1950 && r.bruto === 74000 && r.netto === 72050,
    JSON.stringify(r));
})();

// 8. PPh gol IV = 15%.
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(20, 0), hariLibur: false }, TARIF_IV, ATURAN, {});
  // uang lembur 3*15.000 = 45.000 ; PPh 15% = 6.750 ; bruto 80.000 ; netto 73.250
  cek("8. PPh gol IV 15% dari 45.000 = 6.750; netto = 73.250",
    r.uangLembur === 45000 && r.pph === 6750 && r.bruto === 80000 && r.netto === 73250,
    JSON.stringify(r));
})();

// 9. Lembur lintas tengah malam (21:00 - 00:30 esok = 3,5 jam).
(function () {
  var m = new Date("2026-07-24T21:00:00");
  var s = new Date("2026-07-25T00:30:00");
  var r = hitungSesi({ mulai: m, selesai: s, hariLibur: false }, TARIF_III, ATURAN, {});
  cek("9. 21:00-00:30 lintas tengah malam = 210 menit, jam penuh 3",
    menitAntara(m, s) === 210 && r.durasiMenit === 210 && r.jamPenuh === 3 && r.jamDibayar === 3,
    JSON.stringify(r));
})();

// 10. Hari libur memakai tarif libur.
(function () {
  var r = hitungSesi({ mulai: tgl(8, 0), selesai: tgl(10, 0), hariLibur: true }, TARIF_III, ATURAN, {});
  // 2 jam * tarif libur 18.000 = 36.000, dapat uang makan.
  cek("10. Hari libur 2 jam pakai tarif libur (36.000) + uang makan",
    r.jamDibayar === 2 && r.uangLembur === 36000 && r.uangMakan === 35000,
    JSON.stringify(r));
})();

// 11. Uang makan maksimal 1x/hari.
(function () {
  var r = hitungSesi({ mulai: tgl(19, 0), selesai: tgl(21, 30), hariLibur: false }, TARIF_III, ATURAN,
    { makanTerpakaiHariIni: true });
  cek("11. Sesi kedua di hari sama TIDAK dapat uang makan lagi (maks 1x/hari)",
    r.durasiMenit === 150 && r.uangMakan === 0,
    JSON.stringify(r));
})();

// 12. Batas harian memperhitungkan jam yang sudah dibayar hari itu.
(function () {
  var r = hitungSesi({ mulai: tgl(19, 0), selesai: tgl(21, 0), hariLibur: false }, TARIF_III, ATURAN,
    { jamTerpakaiHariIni: 2 });
  // max 3 jam/hari, sudah 2 -> sisa 1 jam dibayar meski durasi 2 jam.
  cek("12. Sudah 2 jam hari ini, sesi 2 jam -> hanya 1 jam dibayar + catatan",
    r.jamPenuh === 2 && r.jamDibayar === 1 && r.uangLembur === 13000 && r.catatan.length > 0,
    JSON.stringify(r));
})();

// 13. Penanda > 14 jam/minggu (tidak memotong pembayaran).
(function () {
  var r = hitungSesi({ mulai: tgl(17, 0), selesai: tgl(20, 0), hariLibur: false }, TARIF_III, ATURAN,
    { jamMingguSebelum: 13 });
  // 13 + 3 = 16 > 14 -> lewatMinggu true, tapi uang lembur tetap 3 jam.
  cek("13. Akumulasi > 14 jam/minggu ditandai TAPI pembayaran tetap penuh",
    r.lewatMinggu === true && r.jamDibayar === 3 && r.uangLembur === 39000,
    JSON.stringify(r));
})();

console.log("\n== Hasil: " + lulus + " lulus, " + gagal + " gagal ==");
if (gagal > 0) process.exit(1);
