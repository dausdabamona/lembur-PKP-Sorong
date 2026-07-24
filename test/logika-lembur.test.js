/* Uji logika perhitungan lembur (porting fungsi murni dari Code.gs).
   Jalankan: node test/logika-lembur.test.js */
"use strict";

function pad2(n) { return n < 10 ? "0" + n : "" + n; }
function ymdKeDayNum(ymd) {
  const p = ymd.split("-").map(Number);
  return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
}
function jamKeMenit(hms) {
  const m = String(hms || "").match(/(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}
function menitAbsolut(ymd, menit) { return ymdKeDayNum(ymd) * 1440 + menit; }
function isoMinggu(ymd) {
  const p = ymd.split("-").map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  const hari = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - hari + 3); // Kamis pada minggu yang sama
  const awalTahun = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const noMinggu = Math.ceil((((d - awalTahun) / 86400000) + 1) / 7);
  return d.getUTCFullYear() + "-W" + pad2(noMinggu);
}

/* ==== SALINAN hitungSesi dari Code.gs (harus identik) ==== */
function hitungSesi(sesi, tarif, aturan) {
  const out = { durasiMenit: 0, jamPenuh: 0, jamDibayar: 0, uangLembur: 0, uangMakan: 0, pphPersen: tarif.pph || 0, pph: 0, netto: 0, catatan: [] };
  if (!sesi.selesai) { out.catatan.push("Tidak lengkap: absen Selesai tidak ada — tidak dihitung."); return out; }
  const mAbs = menitAbsolut(sesi.mulai.tanggal, jamKeMenit(sesi.mulai.jam));
  const sAbs = menitAbsolut(sesi.selesai.tanggal, jamKeMenit(sesi.selesai.jam));
  const durasi = sAbs - mAbs;
  if (durasi <= 0) { out.catatan.push("Durasi tidak valid (Selesai <= Mulai) — tidak dihitung."); return out; }
  if (durasi > 16 * 60) { out.catatan.push("Durasi > 16 jam — periksa data, tidak dihitung."); return out; }
  out.durasiMenit = durasi;
  out.jamPenuh = Math.floor(durasi / 60);
  const minJam = (aturan.minJamBayar != null) ? aturan.minJamBayar : 2;
  if (out.jamPenuh < minJam) {
    out.catatan.push("Kurang dari minimal " + minJam + " jam — tidak dibayar.");
    return out;
  }
  const maxJam = sesi.hariLibur ? aturan.maxJamLibur : aturan.maxJamKerja;
  out.jamDibayar = Math.min(out.jamPenuh, maxJam);
  if (out.jamPenuh > maxJam) out.catatan.push("Melebihi batas " + maxJam + " jam/hari — dipotong ke " + maxJam + " jam.");
  const perJam = sesi.hariLibur ? (tarif.tarifLibur || 0) : (tarif.tarifKerja || 0);
  out.uangLembur = out.jamDibayar * perJam;
  if (durasi >= aturan.minMenitMakan && out.jamDibayar > 0) out.uangMakan = tarif.uangMakan || 0;
  const bruto = out.uangLembur + out.uangMakan;
  out.pph = Math.round(bruto * (out.pphPersen / 100));
  out.netto = bruto - out.pph;
  return out;
}

/* ==== rangka uji ==== */
const ATURAN = { maxJamKerja: 3, maxJamLibur: 8, maxJamMinggu: 14, minMenitMakan: 120, minJamBayar: 2 };
const TARIF_G3 = { tarifKerja: 20000, tarifLibur: 40000, uangMakan: 37000, pph: 5 };   // contoh angka (bukan SBM resmi)
const TARIF_PPNPN = { tarifKerja: 0, tarifLibur: 0, uangMakan: 30000, pph: 0 };

let lulus = 0, gagal = 0;
function uji(nama, dapat, harap) {
  const d = JSON.stringify(dapat), h = JSON.stringify(harap);
  if (d === h) { lulus++; console.log("  OK  " + nama); }
  else { gagal++; console.log("GAGAL " + nama + "\n      dapat : " + d + "\n      harap : " + h); }
}
function ringkas(r) {
  return { menit: r.durasiMenit, jam: r.jamDibayar, lembur: r.uangLembur, makan: r.uangMakan, pph: r.pph, netto: r.netto, adaCatatan: r.catatan.length > 0 };
}
function sesi(tglMulai, jamMulai, tglSelesai, jamSelesai, libur) {
  return { tanggalLembur: tglMulai, mulai: { tanggal: tglMulai, jam: jamMulai }, selesai: jamSelesai ? { tanggal: tglSelesai, jam: jamSelesai } : null, hariLibur: !!libur };
}

console.log("== Durasi & pembulatan jam penuh ==");
uji("17.00-20.00 hari kerja = 3 jam penuh, bruto 60rb+37rb, PPh 5%",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "20:00"), TARIF_G3, ATURAN)),
  { menit: 180, jam: 3, lembur: 60000, makan: 37000, pph: 4850, netto: 92150, adaCatatan: false });
uji("17.00-19.50 = 2 jam 50 mnt -> dibayar 2 jam (pembulatan bawah)",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "19:50"), TARIF_G3, ATURAN)),
  { menit: 170, jam: 2, lembur: 40000, makan: 37000, pph: 3850, netto: 73150, adaCatatan: false });

console.log("== Batas maksimum harian ==");
uji("17.00-21.30 hari kerja = 4.5 jam -> dipotong ke 3 jam + catatan",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "21:30"), TARIF_G3, ATURAN)),
  { menit: 270, jam: 3, lembur: 60000, makan: 37000, pph: 4850, netto: 92150, adaCatatan: true });
uji("hari libur 08.00-17.30 = 9.5 jam -> dipotong ke 8 jam, tarif libur",
  ringkas(hitungSesi(sesi("2026-07-11", "08:00", "2026-07-11", "17:30", true), TARIF_G3, ATURAN)),
  { menit: 570, jam: 8, lembur: 320000, makan: 37000, pph: 17850, netto: 339150, adaCatatan: true });

console.log("== Minimal 2 jam & uang makan lembur ==");
uji("1 jam 59 mnt -> DI BAWAH minimal 2 jam, TIDAK dibayar",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "18:59"), TARIF_G3, ATURAN)),
  { menit: 119, jam: 0, lembur: 0, makan: 0, pph: 0, netto: 0, adaCatatan: true });
uji("tepat 2 jam -> DAPAT uang makan",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "19:00"), TARIF_G3, ATURAN)),
  { menit: 120, jam: 2, lembur: 40000, makan: 37000, pph: 3850, netto: 73150, adaCatatan: false });
uji("PPNPN 2.5 jam: hanya uang makan (tarif lembur 0), PPh 0",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "19:30"), TARIF_PPNPN, ATURAN)),
  { menit: 150, jam: 2, lembur: 0, makan: 30000, pph: 0, netto: 30000, adaCatatan: false });

console.log("== Lintas tengah malam & data cacat ==");
uji("21.00 - 00.30 besoknya = 3.5 jam -> 3 jam dibayar",
  ringkas(hitungSesi(sesi("2026-07-06", "21:00", "2026-07-07", "00:30"), TARIF_G3, ATURAN)),
  { menit: 210, jam: 3, lembur: 60000, makan: 37000, pph: 4850, netto: 92150, adaCatatan: false });
uji("Mulai tanpa Selesai -> 0, ada catatan",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", null, null), TARIF_G3, ATURAN)),
  { menit: 0, jam: 0, lembur: 0, makan: 0, pph: 0, netto: 0, adaCatatan: true });
uji("Selesai <= Mulai -> 0, ada catatan",
  ringkas(hitungSesi(sesi("2026-07-06", "17:00", "2026-07-06", "16:00"), TARIF_G3, ATURAN)),
  { menit: 0, jam: 0, lembur: 0, makan: 0, pph: 0, netto: 0, adaCatatan: true });
uji("durasi > 16 jam -> 0, ada catatan (data mencurigakan)",
  ringkas(hitungSesi(sesi("2026-07-06", "07:00", "2026-07-07", "00:30"), TARIF_G3, ATURAN)),
  { menit: 0, jam: 0, lembur: 0, makan: 0, pph: 0, netto: 0, adaCatatan: true });

console.log("== Minggu ISO (batas 14 jam/minggu) ==");
uji("6 Jul 2026 (Senin) dan 12 Jul (Minggu) satu minggu ISO",
  [isoMinggu("2026-07-06"), isoMinggu("2026-07-12")], ["2026-W28", "2026-W28"]);
uji("13 Jul 2026 (Senin) minggu berikutnya",
  isoMinggu("2026-07-13"), "2026-W29");

console.log("\nHasil: " + lulus + " lulus, " + gagal + " gagal");
process.exit(gagal ? 1 : 0);
