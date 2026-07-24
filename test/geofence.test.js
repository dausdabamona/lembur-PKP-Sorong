/* Uji logika geofence area (fungsi murni dari Code.gs).
   Jalankan: node test/geofence.test.js
   Menguji point-in-polygon (pagar kampus) & parsing koordinat. */
"use strict";

/* ==== SALINAN fungsi murni dari Code.gs (harus identik) ==== */
function parseTitik(str) {
  const m = String(str == null ? "" : str).split(",");
  if (m.length < 2) return null;
  const lat = parseFloat(m[0]), lng = parseFloat(m[1]);
  if (isNaN(lat) || isNaN(lng)) return null;
  return [lat, lng];
}
function parsePoligon(str) {
  const out = [];
  String(str == null ? "" : str).split(";").forEach(function (bagian) {
    const t = parseTitik(bagian);
    if (t) out.push(t);
  });
  return out;
}
function titikDalamPoligon(lat, lng, poly) {
  let inside = false;
  const n = poly.length;
  for (var i = 0, j = n - 1; i < n; j = i++) {
    const yi = poly[i][0], xi = poly[i][1];
    const yj = poly[j][0], xj = poly[j][1];
    const potong = ((yi > lat) !== (yj > lat)) &&
      (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    if (potong) inside = !inside;
  }
  return inside;
}

/* ==== rangka uji ==== */
let lulus = 0, gagal = 0;
function uji(nama, dapat, harap) {
  const d = JSON.stringify(dapat), h = JSON.stringify(harap);
  if (d === h) { lulus++; console.log("  OK  " + nama); }
  else { gagal++; console.log("GAGAL " + nama + "\n      dapat : " + d + "\n      harap : " + h); }
}

// Poligon pagar luar kampus Poltek KP Sorong (6 titik, sesuai seed Code.gs).
const KAMPUS = "-0.8300083,131.2319500;-0.8275722,131.2327889;-0.8274111,131.2335889;-0.8276250,131.2359694;-0.8279278,131.2363528;-0.8303278,131.2355250";
const poly = parsePoligon(KAMPUS);

console.log("== Parsing koordinat ==");
uji("parseTitik valid", parseTitik("-0.830424,131.234616"), [-0.830424, 131.234616]);
uji("parseTitik tidak valid -> null", parseTitik("abc"), null);
uji("parseTitik kurang koma -> null", parseTitik("-0.83"), null);
uji("parsePoligon menghasilkan 6 titik", poly.length, 6);

console.log("== Point-in-polygon (pagar kampus) ==");
uji("Pusat kampus -> DI DALAM", titikDalamPoligon(-0.828479, 131.234363, poly), true);
uji("Kewadiran III (-0.829306,131.233862) -> DI DALAM", titikDalamPoligon(-0.8293058, 131.2338617, poly), true);
uji("ABK Kapal (-0.830424,131.234616) -> DI LUAR pagar (wajib pakai lingkaran kapal)",
  titikDalamPoligon(-0.830424, 131.234616, poly), false);
uji("Titik jauh (Jakarta) -> DI LUAR", titikDalamPoligon(-6.2, 106.8, poly), false);
uji("Titik (0,0) -> DI LUAR", titikDalamPoligon(0, 0, poly), false);

console.log("\nHasil: " + lulus + " lulus, " + gagal + " gagal");
process.exit(gagal ? 1 : 0);
