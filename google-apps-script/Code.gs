/**
 * e-Lembur — Poltek KP Sorong
 * Backend Google Apps Script (Web App) + Google Sheets.
 *
 * Aplikasi = PENCATAT lembur + GENERATOR dokumen sesuai SOP PM-SMM-03-002.
 * Persetujuan TIDAK digital: SPKL dicatat admin SETELAH ditandatangani
 * Direktur; pegawai hanya bisa absen bila namanya ada di SPKL aktif.
 *
 * Cara pasang (ringkas):
 *   1. Buka Sheet backend -> Ekstensi -> Apps Script -> tempel file ini.
 *   2. Jalankan fungsi setup() SATU KALI (memberi izin Drive + membuat sheet).
 *   3. Deploy -> New deployment -> Web app
 *      (Execute as: Me; Who has access: Anyone) -> salin URL /exec.
 *
 * Kontrak API: seluruh permintaan lewat doPost, body JSON, selalu ada
 * "action" dan "deviceId". Aksi admin butuh "email" + "password".
 */

"use strict";

/* ============================================================
 *  KONSTANTA & DEFAULT
 * ============================================================ */

var SH = {
  PEGAWAI: "Pegawai",
  PERANGKAT: "Perangkat",
  SPKL: "SPKL",
  SPKL_DETAIL: "SpklDetail",
  ABSEN: "Absen",
  TARIF: "Tarif",
  PENGATURAN: "Pengaturan"
};

var HEADER = {
  Pegawai: ["id", "nama", "nip", "jenis", "golongan", "jabatan", "unit", "aktif"],
  Perangkat: ["deviceId", "pegawaiId", "nama", "status", "waktuDaftar"],
  SPKL: ["noSpkl", "tanggalSpkl", "sifat", "uraian", "pemberiPerintah", "status", "waktuInput"],
  SpklDetail: ["noSpkl", "idPegawai", "tanggal", "rencanaMulai", "rencanaSelesai", "hariLibur", "alasan"],
  Absen: ["waktu", "idPegawai", "nama", "noSpkl", "tanggalLembur", "jenis", "jam", "hariLibur", "hasilKerja", "lat", "lng", "akurasi", "fotoUrl", "verifikasi"],
  Tarif: ["kode", "jenis", "golongan", "tarifKerja", "tarifLibur", "uangMakan", "pph", "keterangan"],
  Pengaturan: ["kunci", "nilai"]
};

var PENGATURAN_DEFAULT = {
  password: "admin123",
  emailAdmin: "",
  lat: "",
  lng: "",
  radius: "200",
  abaikanLokasi: "true",
  namaInstansi: "Politeknik Kelautan dan Perikanan Sorong",
  namaDirektur: "",
  nipDirektur: "",
  namaKasubag: "",
  nipKasubag: "",
  namaPpk: "",
  nipPpk: "",
  maxJamKerja: "3",
  maxJamLibur: "8",
  maxJamMinggu: "14",
  minMenitMakan: "120",
  folderFoto: ""
};

/* jenis, kode, golongan, pph default -> diseed dengan tarif Rp 0. */
var TARIF_SEED = [
  ["PNS-I", "PNS", "I", 0, 0, 0, 0, "Isi sesuai SBM TA berjalan"],
  ["PNS-II", "PNS", "II", 0, 0, 0, 0, "Isi sesuai SBM TA berjalan"],
  ["PNS-III", "PNS", "III", 0, 0, 0, 5, "PPh 21 final 5% (gol III)"],
  ["PNS-IV", "PNS", "IV", 0, 0, 0, 15, "PPh 21 final 15% (gol IV)"],
  ["PPPK", "PPPK", "-", 0, 0, 0, 0, "Isi sesuai SBM TA berjalan"],
  ["PPNPN", "PPNPN", "-", 0, 0, 0, 0, "Umumnya hanya uang makan lembur"],
  ["PJLP", "PJLP", "-", 0, 0, 0, 0, "Hanya bila diatur dalam SPK/kontrak"]
];

/* ============================================================
 *  LOGIKA-MURNI (dapat diuji di Node — jangan pakai layanan GAS di sini)
 *  Blok di antara penanda BEGIN/END diekstrak oleh test/logika-lembur.test.js.
 * ============================================================ */

// ===== BEGIN LOGIKA-MURNI =====
function angka_(v, d) {
  var n = Number(v);
  if (!isFinite(n)) return (typeof d === "number" ? d : 0);
  return n;
}

/** Selisih menit antara dua waktu (Date atau ISO string), tak pernah negatif.
 *  Lembur lintas tengah malam ditangani karena memakai timestamp penuh. */
function menitAntara(mulai, selesai) {
  var a = (mulai instanceof Date) ? mulai : new Date(mulai);
  var b = (selesai instanceof Date) ? selesai : new Date(selesai);
  var ms = b.getTime() - a.getTime();
  if (ms < 0) ms = 0;
  return Math.floor(ms / 60000);
}

/**
 * Hitung satu sesi lembur (Mulai–Selesai).
 * @param {Object} sesi    {mulai, selesai} ATAU {durasiMenit}; {hariLibur}
 * @param {Object} tarif   {tarifKerja, tarifLibur, uangMakan, pph}
 * @param {Object} aturan  {maxJamKerja, maxJamLibur, maxJamMinggu, minMenitMakan}
 * @param {Object} konteks {jamTerpakaiHariIni, makanTerpakaiHariIni, jamMingguSebelum}
 * @return {Object} rincian perhitungan sesi.
 */
function hitungSesi(sesi, tarif, aturan, konteks) {
  sesi = sesi || {};
  tarif = tarif || {};
  aturan = aturan || {};
  konteks = konteks || {};

  var hariLibur = !!sesi.hariLibur;
  var durasiMenit = (typeof sesi.durasiMenit === "number")
    ? sesi.durasiMenit
    : menitAntara(sesi.mulai, sesi.selesai);

  // Durasi -> jam penuh (pembulatan ke bawah).
  var jamPenuh = Math.floor(durasiMenit / 60);

  // Batas maksimum per hari (kerja vs libur), memperhitungkan jam yang
  // sudah dibayar dari sesi lain pada hari yang sama.
  var maxHari = hariLibur ? angka_(aturan.maxJamLibur, 8) : angka_(aturan.maxJamKerja, 3);
  var terpakai = angka_(konteks.jamTerpakaiHariIni, 0);
  var tersedia = Math.max(0, maxHari - terpakai);
  var jamDibayar = Math.min(jamPenuh, tersedia);

  var catatan = [];
  if (jamPenuh > jamDibayar) {
    catatan.push("Melebihi batas " + maxHari + " jam/hari (" +
      (hariLibur ? "libur" : "kerja") + "); dibayar " + jamDibayar + " jam");
  }

  // Uang lembur = jam dibayar x tarif per jam sesuai jenis hari.
  var tarifJam = hariLibur ? angka_(tarif.tarifLibur, 0) : angka_(tarif.tarifKerja, 0);
  var uangLembur = jamDibayar * tarifJam;

  // Uang makan lembur: durasi >= batas (default 120 menit), maks 1x/hari.
  var minMakan = angka_(aturan.minMenitMakan, 120);
  var uangMakan = 0;
  if (durasiMenit >= minMakan) {
    if (konteks.makanTerpakaiHariIni) {
      catatan.push("Uang makan sudah diberikan hari ini (maks 1x/hari)");
    } else {
      uangMakan = angka_(tarif.uangMakan, 0);
    }
  }

  // PPh 21 final: persen per golongan, dikenakan atas uang lembur.
  var pphPersen = angka_(tarif.pph, 0);
  var pph = Math.round(uangLembur * pphPersen / 100);

  var bruto = uangLembur + uangMakan;
  var netto = bruto - pph;

  // Batas 14 jam/minggu: hanya penanda, tidak memotong pembayaran.
  var maxMinggu = angka_(aturan.maxJamMinggu, 14);
  var jamMingguSebelum = angka_(konteks.jamMingguSebelum, 0);
  var lewatMinggu = (jamMingguSebelum + jamDibayar) > maxMinggu;
  if (lewatMinggu) {
    catatan.push("Akumulasi > " + maxMinggu + " jam/minggu (tidak memotong pembayaran)");
  }

  return {
    durasiMenit: durasiMenit,
    jamPenuh: jamPenuh,
    jamDibayar: jamDibayar,
    tarifJam: tarifJam,
    uangLembur: uangLembur,
    uangMakan: uangMakan,
    pph: pph,
    pphPersen: pphPersen,
    bruto: bruto,
    netto: netto,
    hariLibur: hariLibur,
    dapatMakan: uangMakan > 0,
    lewatMinggu: lewatMinggu,
    catatan: catatan
  };
}
// ===== END LOGIKA-MURNI =====

/* ============================================================
 *  ROUTER WEB APP
 * ============================================================ */

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, app: "e-Lembur Poltek KP Sorong", ts: new Date().toISOString() }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var res;
  try {
    var body = (e && e.postData && e.postData.contents) ? JSON.parse(e.postData.contents) : {};
    res = rute_(body || {});
    if (res && res.ok === undefined) res.ok = true;
  } catch (err) {
    res = { ok: false, error: "server_error", pesan: String(err && err.message ? err.message : err) };
  }
  return ContentService
    .createTextOutput(JSON.stringify(res))
    .setMimeType(ContentService.MimeType.JSON);
}

function rute_(body) {
  var action = body.action || "";
  switch (action) {
    case "listPegawai": return aksiListPegawai_(body);
    case "daftarPerangkat": return aksiDaftarPerangkat_(body);
    case "cekPerangkat": return aksiCekPerangkat_(body);
    case "spklSaya": return aksiSpklSaya_(body);
    case "absenLembur": return aksiAbsenLembur_(body);
    case "rekapLembur": return aksiRekapLembur_(body);
    case "adminLogin": return aksiAdminLogin_(body);
    case "adminData": return aksiAdminData_(body);
    case "simpanPegawai": return aksiSimpanPegawai_(body);
    case "setStatusPerangkat": return aksiSetStatusPerangkat_(body);
    case "hapusPerangkat": return aksiHapusPerangkat_(body);
    case "adminSpkl": return aksiAdminSpkl_(body);
    case "simpanSpkl": return aksiSimpanSpkl_(body);
    case "setStatusSpkl": return aksiSetStatusSpkl_(body);
    case "simpanTarif": return aksiSimpanTarif_(body);
    case "setVerifikasi": return aksiSetVerifikasi_(body);
    case "dataDokumen": return aksiDataDokumen_(body);
    case "dataPerhitungan": return aksiDataPerhitungan_(body);
    case "simpanPengaturan": return aksiSimpanPengaturan_(body);
    default: return { ok: false, error: "aksi_tidak_dikenal", pesan: "Aksi tidak dikenal: " + action };
  }
}

/* ============================================================
 *  HELPER SPREADSHEET
 * ============================================================ */

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(nama) {
  var s = ss_().getSheetByName(nama);
  if (!s) {
    s = ss_().insertSheet(nama);
    var h = HEADER[nama];
    if (h) s.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight("bold");
  }
  return s;
}

/** Baca seluruh baris sebagai array objek + nomor baris fisik (_row). */
function bacaObjek_(nama) {
  var s = sheet_(nama);
  var lastRow = s.getLastRow();
  var head = HEADER[nama];
  if (lastRow < 2) return [];
  var values = s.getRange(2, 1, lastRow - 1, head.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var o = { _row: i + 2 };
    for (var j = 0; j < head.length; j++) o[head[j]] = values[i][j];
    out.push(o);
  }
  return out;
}

function konfigSemua_() {
  var rows = bacaObjek_(SH.PENGATURAN);
  var cfg = {};
  var k;
  for (k in PENGATURAN_DEFAULT) if (PENGATURAN_DEFAULT.hasOwnProperty(k)) cfg[k] = PENGATURAN_DEFAULT[k];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].kunci) cfg[rows[i].kunci] = rows[i].nilai;
  }
  return cfg;
}

function konfigSet_(kunci, nilai) {
  var s = sheet_(SH.PENGATURAN);
  var rows = bacaObjek_(SH.PENGATURAN);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].kunci === kunci) {
      s.getRange(rows[i]._row, 2).setValue(nilai);
      return;
    }
  }
  s.appendRow([kunci, nilai]);
}

function boolStr_(v) {
  return (v === true || v === "true" || v === "TRUE" || v === 1 || v === "1") ? true : false;
}

/* ============================================================
 *  SETUP (jalankan sekali)
 * ============================================================ */

function setup() {
  // Buat semua sheet + header.
  var nama;
  for (nama in SH) if (SH.hasOwnProperty(nama)) sheet_(SH[nama]);

  // Seed Pengaturan (hanya kunci yang belum ada).
  var cfgAda = {};
  var rows = bacaObjek_(SH.PENGATURAN);
  for (var i = 0; i < rows.length; i++) cfgAda[rows[i].kunci] = true;
  var k;
  for (k in PENGATURAN_DEFAULT) {
    if (PENGATURAN_DEFAULT.hasOwnProperty(k) && !cfgAda[k]) {
      sheet_(SH.PENGATURAN).appendRow([k, PENGATURAN_DEFAULT[k]]);
    }
  }

  // Seed Tarif bila masih kosong.
  if (bacaObjek_(SH.TARIF).length === 0) {
    var t = sheet_(SH.TARIF);
    for (var j = 0; j < TARIF_SEED.length; j++) t.appendRow(TARIF_SEED[j]);
  }

  // Siapkan folder foto di Drive.
  folderFoto_();

  return "Setup selesai. Sheet & folder foto siap. Password admin awal: admin123 (WAJIB diganti).";
}

/* ============================================================
 *  FOTO (Drive)
 * ============================================================ */

function folderFoto_() {
  var cfg = konfigSemua_();
  if (cfg.folderFoto) {
    try { return DriveApp.getFolderById(cfg.folderFoto); } catch (e) { /* buat ulang */ }
  }
  var folder = DriveApp.createFolder("Foto e-Lembur - Poltek KP Sorong");
  konfigSet_("folderFoto", folder.getId());
  return folder;
}

function simpanFoto_(dataUrl, namaFile) {
  if (!dataUrl) return "";
  var m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl));
  if (!m) return "";
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], namaFile || "foto.jpg");
  var file = folderFoto_().createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return "https://drive.google.com/uc?export=view&id=" + file.getId();
}

/* ============================================================
 *  UTIL WAKTU (zona waktu spreadsheet, mis. Asia/Jayapura)
 * ============================================================ */

function tz_() { return ss_().getSpreadsheetTimeZone() || "Asia/Jayapura"; }
function fmtTgl_(d) { return Utilities.formatDate(d, tz_(), "yyyy-MM-dd"); }
function fmtJam_(d) { return Utilities.formatDate(d, tz_(), "HH:mm"); }

/* ============================================================
 *  AKSI: PEGAWAI & PERANGKAT
 * ============================================================ */

function aksiListPegawai_(body) {
  var rows = bacaObjek_(SH.PEGAWAI);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    if (!boolStr_(rows[i].aktif)) continue;
    out.push({ id: rows[i].id, nama: rows[i].nama, jenis: rows[i].jenis, unit: rows[i].unit });
  }
  return { pegawai: out };
}

function perangkatByDevice_(deviceId) {
  if (!deviceId) return null;
  var rows = bacaObjek_(SH.PERANGKAT);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].deviceId) === String(deviceId)) return rows[i];
  }
  return null;
}

function pegawaiById_(id) {
  var rows = bacaObjek_(SH.PEGAWAI);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === String(id)) return rows[i];
  }
  return null;
}

function aksiDaftarPerangkat_(body) {
  var deviceId = body.deviceId;
  var pegawaiId = body.pegawaiId;
  if (!deviceId) return { ok: false, error: "tanpa_device", pesan: "deviceId kosong." };
  if (!pegawaiId) return { ok: false, error: "tanpa_pegawai", pesan: "Pilih nama pegawai dulu." };
  var peg = pegawaiById_(pegawaiId);
  if (!peg) return { ok: false, error: "pegawai_tidak_ada", pesan: "Pegawai tidak ditemukan." };

  var ada = perangkatByDevice_(deviceId);
  var s = sheet_(SH.PERANGKAT);
  if (ada) {
    s.getRange(ada._row, 2).setValue(pegawaiId);
    s.getRange(ada._row, 3).setValue(peg.nama);
    if (ada.status === "blokir") s.getRange(ada._row, 4).setValue("pending");
  } else {
    s.appendRow([deviceId, pegawaiId, peg.nama, "pending", new Date()]);
  }
  return { deviceStatus: "pending", pesan: "Pendaftaran dikirim. Menunggu persetujuan admin." };
}

function aksiCekPerangkat_(body) {
  var p = perangkatByDevice_(body.deviceId);
  if (!p) return { terdaftar: false, deviceStatus: "belum", pegawaiId: "", nama: "" };
  return {
    terdaftar: true,
    deviceStatus: p.status,
    pegawaiId: p.pegawaiId,
    nama: p.nama
  };
}

/* ============================================================
 *  AKSI: SPKL SAYA + ABSEN
 * ============================================================ */

/** Perangkat harus terdaftar & aktif, kembalikan pegawaiId. */
function pegawaiDariDevice_(deviceId) {
  var p = perangkatByDevice_(deviceId);
  if (!p) return { error: "belum_daftar", pesan: "Perangkat belum terdaftar." };
  if (p.status !== "aktif") return { error: "belum_aktif", pesan: "Perangkat belum disetujui admin." };
  return { pegawaiId: p.pegawaiId, nama: p.nama };
}

/** Cari sesi Mulai yang belum ditutup (Selesai) untuk pegawai. */
function absenTerbuka_(pegawaiId) {
  var rows = bacaObjek_(SH.ABSEN);
  var mineMulai = [];
  var adaSelesaiSetelah = {};
  var i;
  for (i = 0; i < rows.length; i++) {
    if (String(rows[i].idPegawai) !== String(pegawaiId)) continue;
    if (rows[i].jenis === "Mulai") mineMulai.push(rows[i]);
  }
  // Sesi terbuka = Mulai terakhir tanpa Selesai sesudahnya.
  // Karena satu sesi terbuka pada satu waktu, ambil Mulai terakhir lalu
  // pastikan tak ada Selesai dengan waktu lebih baru.
  var last = null;
  for (i = 0; i < mineMulai.length; i++) {
    if (!last || new Date(mineMulai[i].waktu) > new Date(last.waktu)) last = mineMulai[i];
  }
  if (!last) return null;
  for (i = 0; i < rows.length; i++) {
    if (String(rows[i].idPegawai) !== String(pegawaiId)) continue;
    if (rows[i].jenis === "Selesai" && new Date(rows[i].waktu) >= new Date(last.waktu)) {
      return null; // sudah ditutup
    }
  }
  return last;
}

function aksiSpklSaya_(body) {
  var pd = pegawaiDariDevice_(body.deviceId);
  if (pd.error) return { ok: false, error: pd.error, pesan: pd.pesan };
  var pegawaiId = pd.pegawaiId;

  var now = new Date();
  var hariIni = fmtTgl_(now);
  var kemarin = fmtTgl_(new Date(now.getTime() - 24 * 3600 * 1000));

  // SPKL aktif yang memuat pegawai ini utk hari ini / kemarin.
  var spklRows = bacaObjek_(SH.SPKL);
  var statusMap = {};
  var uraianMap = {};
  var k;
  for (k = 0; k < spklRows.length; k++) {
    statusMap[spklRows[k].noSpkl] = spklRows[k].status;
    uraianMap[spklRows[k].noSpkl] = spklRows[k].uraian;
  }

  var detail = bacaObjek_(SH.SPKL_DETAIL);
  var spkl = [];
  for (var i = 0; i < detail.length; i++) {
    var d = detail[i];
    if (String(d.idPegawai) !== String(pegawaiId)) continue;
    if (statusMap[d.noSpkl] !== "aktif") continue;
    var tgl = fmtTgl_(new Date(d.tanggal));
    if (tgl !== hariIni && tgl !== kemarin) continue;
    spkl.push({
      noSpkl: d.noSpkl,
      tanggal: tgl,
      rencanaMulai: d.rencanaMulai,
      rencanaSelesai: d.rencanaSelesai,
      hariLibur: boolStr_(d.hariLibur),
      alasan: d.alasan,
      uraian: uraianMap[d.noSpkl] || ""
    });
  }

  var terbuka = absenTerbuka_(pegawaiId);
  var absenTerbuka = null;
  if (terbuka) {
    absenTerbuka = {
      noSpkl: terbuka.noSpkl,
      tanggalLembur: fmtTgl_(new Date(terbuka.tanggalLembur)),
      jamMulai: terbuka.jam
    };
  }

  return { nama: pd.nama, spkl: spkl, absenTerbuka: absenTerbuka };
}

function aksiAbsenLembur_(body) {
  var pd = pegawaiDariDevice_(body.deviceId);
  if (pd.error) return { ok: false, error: pd.error, pesan: pd.pesan };
  var pegawaiId = pd.pegawaiId;

  if (!body.foto) return { ok: false, error: "butuh_foto", pesan: "Foto tagging wajib." };

  var cfg = konfigSemua_();

  // Cek geofence bila tidak diabaikan.
  if (!boolStr_(cfg.abaikanLokasi)) {
    var lat = Number(body.lat), lng = Number(body.lng);
    var clat = Number(cfg.lat), clng = Number(cfg.lng), radius = angka_(cfg.radius, 200);
    if (!isFinite(lat) || !isFinite(lng)) {
      return { ok: false, error: "tanpa_lokasi", pesan: "Lokasi GPS tidak terbaca. Aktifkan GPS." };
    }
    if (isFinite(clat) && isFinite(clng) && (clat !== 0 || clng !== 0)) {
      var jarak = jarakMeter_(lat, lng, clat, clng);
      if (jarak > radius) {
        return { ok: false, error: "luar_area", pesan: "Anda di luar area kampus (" + Math.round(jarak) + " m). Absen ditolak." };
      }
    }
  }

  var now = new Date();
  var terbuka = absenTerbuka_(pegawaiId);
  var s = sheet_(SH.ABSEN);

  if (terbuka) {
    // ---- Absen SELESAI ----
    var hasil = (body.hasilKerja || "").toString().trim();
    if (!hasil) return { ok: false, error: "butuh_hasil", pesan: "Isi hasil kerja lembur (wajib) sebelum absen Selesai." };
    var url2 = simpanFoto_(body.foto, "selesai_" + pegawaiId + "_" + now.getTime() + ".jpg");
    s.appendRow([
      now, pegawaiId, pd.nama, terbuka.noSpkl, fmtTgl_(new Date(terbuka.tanggalLembur)),
      "Selesai", fmtJam_(now), boolStr_(terbuka.hariLibur), hasil,
      Number(body.lat) || "", Number(body.lng) || "", Number(body.akurasi) || "", url2, ""
    ]);
    return { jenis: "Selesai", pesan: "Absen Selesai tercatat. Terima kasih." };
  }

  // ---- Absen MULAI ----
  var noSpkl = (body.noSpkl || "").toString().trim();
  if (!noSpkl) return { ok: false, error: "butuh_spkl", pesan: "Pilih SPKL untuk lembur ini." };

  // Validasi: pegawai memang tercantum di SPKL aktif utk hari ini/kemarin.
  var sah = spklSahUntuk_(pegawaiId, noSpkl, now);
  if (!sah.ok) return { ok: false, error: sah.error, pesan: sah.pesan };

  var url1 = simpanFoto_(body.foto, "mulai_" + pegawaiId + "_" + now.getTime() + ".jpg");
  s.appendRow([
    now, pegawaiId, pd.nama, noSpkl, fmtTgl_(now),
    "Mulai", fmtJam_(now), sah.hariLibur, "",
    Number(body.lat) || "", Number(body.lng) || "", Number(body.akurasi) || "", url1, ""
  ]);
  return { jenis: "Mulai", pesan: "Absen Mulai tercatat. Jangan lupa absen Selesai + isi hasil kerja." };
}

function spklSahUntuk_(pegawaiId, noSpkl, now) {
  var spklRows = bacaObjek_(SH.SPKL);
  var status = null;
  for (var i = 0; i < spklRows.length; i++) {
    if (spklRows[i].noSpkl === noSpkl) { status = spklRows[i].status; break; }
  }
  if (status === null) return { ok: false, error: "spkl_tidak_ada", pesan: "SPKL tidak ditemukan." };
  if (status !== "aktif") return { ok: false, error: "spkl_nonaktif", pesan: "SPKL tidak berstatus aktif." };

  var hariIni = fmtTgl_(now);
  var kemarin = fmtTgl_(new Date(now.getTime() - 24 * 3600 * 1000));
  var detail = bacaObjek_(SH.SPKL_DETAIL);
  for (var j = 0; j < detail.length; j++) {
    var d = detail[j];
    if (d.noSpkl !== noSpkl) continue;
    if (String(d.idPegawai) !== String(pegawaiId)) continue;
    var tgl = fmtTgl_(new Date(d.tanggal));
    if (tgl === hariIni || tgl === kemarin) {
      return { ok: true, hariLibur: boolStr_(d.hariLibur) };
    }
  }
  return { ok: false, error: "tidak_terjadwal", pesan: "Anda tidak terjadwal lembur di SPKL ini untuk hari ini." };
}

function jarakMeter_(lat1, lon1, lat2, lon2) {
  var R = 6371000;
  var toRad = function (x) { return x * Math.PI / 180; };
  var dLat = toRad(lat2 - lat1);
  var dLon = toRad(lon2 - lon1);
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ============================================================
 *  AKSI: REKAP
 * ============================================================ */

function aksiRekapLembur_(body) {
  var semua = false;
  if (body.adminPassword) {
    var cfg = konfigSemua_();
    if (String(body.adminPassword) === String(cfg.password)) semua = true;
    else return { ok: false, error: "password_salah", pesan: "Password admin salah." };
  }

  var filterPeg = null;
  if (!semua) {
    var pd = pegawaiDariDevice_(body.deviceId);
    if (pd.error) return { ok: false, error: pd.error, pesan: pd.pesan };
    filterPeg = pd.pegawaiId;
  }

  var rows = bacaObjek_(SH.ABSEN);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r.waktu) continue;
    if (filterPeg !== null && String(r.idPegawai) !== String(filterPeg)) continue;
    out.push({
      rowIndex: r._row,
      idPegawai: r.idPegawai,
      nama: r.nama,
      noSpkl: r.noSpkl,
      tanggalLembur: fmtTgl_(new Date(r.tanggalLembur)),
      jenis: r.jenis,
      tanggal: fmtTgl_(new Date(r.waktu)),
      jam: r.jam,
      hasilKerja: r.hasilKerja,
      hariLibur: boolStr_(r.hariLibur),
      fotoUrl: r.fotoUrl,
      verifikasi: r.verifikasi
    });
  }
  return { data: out, admin: semua };
}

/* ============================================================
 *  AKSI: ADMIN — LOGIN & DATA
 * ============================================================ */

function cekAdmin_(body) {
  var cfg = konfigSemua_();
  if (String(body.password) !== String(cfg.password)) {
    return { ok: false, error: "password_salah", pesan: "Password salah." };
  }
  if (cfg.emailAdmin && String(body.email || "").toLowerCase() !== String(cfg.emailAdmin).toLowerCase()) {
    return { ok: false, error: "email_salah", pesan: "Email admin tidak cocok." };
  }
  return { ok: true, cfg: cfg };
}

function aksiAdminLogin_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  return { ok: true, pesan: "Login berhasil." };
}

function aksiAdminData_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var cfg = c.cfg;

  var aturan = {
    maxJamKerja: angka_(cfg.maxJamKerja, 3),
    maxJamLibur: angka_(cfg.maxJamLibur, 8),
    maxJamMinggu: angka_(cfg.maxJamMinggu, 14),
    minMenitMakan: angka_(cfg.minMenitMakan, 120)
  };
  var pengaturan = {
    lat: cfg.lat, lng: cfg.lng, radius: angka_(cfg.radius, 200),
    abaikanLokasi: boolStr_(cfg.abaikanLokasi),
    namaInstansi: cfg.namaInstansi,
    namaDirektur: cfg.namaDirektur, nipDirektur: cfg.nipDirektur,
    namaKasubag: cfg.namaKasubag, nipKasubag: cfg.nipKasubag,
    namaPpk: cfg.namaPpk, nipPpk: cfg.nipPpk,
    emailAdmin: cfg.emailAdmin
  };

  return {
    perangkat: bacaObjek_(SH.PERANGKAT).map(function (p) {
      return { deviceId: p.deviceId, pegawaiId: p.pegawaiId, nama: p.nama, status: p.status, waktuDaftar: p.waktuDaftar ? fmtTgl_(new Date(p.waktuDaftar)) : "" };
    }),
    pegawai: bacaObjek_(SH.PEGAWAI).map(function (p) {
      return { id: p.id, nama: p.nama, nip: p.nip, jenis: p.jenis, golongan: p.golongan, jabatan: p.jabatan, unit: p.unit, aktif: boolStr_(p.aktif) };
    }),
    tarif: bacaObjek_(SH.TARIF).map(function (t) {
      return { kode: t.kode, jenis: t.jenis, golongan: t.golongan, tarifKerja: angka_(t.tarifKerja, 0), tarifLibur: angka_(t.tarifLibur, 0), uangMakan: angka_(t.uangMakan, 0), pph: angka_(t.pph, 0), keterangan: t.keterangan };
    }),
    aturan: aturan,
    pengaturan: pengaturan
  };
}

function aksiSimpanPegawai_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  if (!body.id) return { ok: false, error: "tanpa_id", pesan: "ID pegawai wajib." };

  var s = sheet_(SH.PEGAWAI);
  var rows = bacaObjek_(SH.PEGAWAI);
  var baris = [
    body.id, body.nama || "", body.nip || "", body.jenis || "",
    body.golongan || "", body.jabatan || "", body.unit || "",
    boolStr_(body.aktif)
  ];
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === String(body.id)) {
      s.getRange(rows[i]._row, 1, 1, baris.length).setValues([baris]);
      return { ok: true, pesan: "Data pegawai diperbarui." };
    }
  }
  s.appendRow(baris);
  return { ok: true, pesan: "Pegawai baru ditambahkan." };
}

function aksiSetStatusPerangkat_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var target = body.deviceId;
  var statusBaru = body.statusBaru;
  var p = perangkatByDevice_(target);
  if (!p) return { ok: false, error: "tidak_ada", pesan: "Perangkat tidak ditemukan." };
  sheet_(SH.PERANGKAT).getRange(p._row, 4).setValue(statusBaru);
  return { ok: true, pesan: "Status perangkat diubah ke " + statusBaru + "." };
}

function aksiHapusPerangkat_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var p = perangkatByDevice_(body.deviceId);
  if (!p) return { ok: false, error: "tidak_ada", pesan: "Perangkat tidak ditemukan." };
  sheet_(SH.PERANGKAT).deleteRow(p._row);
  return { ok: true, pesan: "Perangkat dihapus." };
}

/* ============================================================
 *  AKSI: ADMIN — SPKL
 * ============================================================ */

function aksiAdminSpkl_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  return {
    spkl: bacaObjek_(SH.SPKL).map(function (r) {
      return { noSpkl: r.noSpkl, tanggalSpkl: fmtTgl_(new Date(r.tanggalSpkl)), sifat: r.sifat, uraian: r.uraian, pemberiPerintah: r.pemberiPerintah, status: r.status };
    }),
    detail: bacaObjek_(SH.SPKL_DETAIL).map(function (d) {
      return { noSpkl: d.noSpkl, idPegawai: d.idPegawai, tanggal: fmtTgl_(new Date(d.tanggal)), rencanaMulai: d.rencanaMulai, rencanaSelesai: d.rencanaSelesai, hariLibur: boolStr_(d.hariLibur), alasan: d.alasan };
    })
  };
}

function aksiSimpanSpkl_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var noSpkl = (body.noSpkl || "").toString().trim();
  if (!noSpkl) return { ok: false, error: "tanpa_nomor", pesan: "Nomor SPKL wajib." };

  // Upsert header SPKL.
  var sSpkl = sheet_(SH.SPKL);
  var spklRows = bacaObjek_(SH.SPKL);
  var header = [noSpkl, body.tanggalSpkl || "", body.sifat || "Individu", body.uraian || "", body.pemberiPerintah || "", "aktif", new Date()];
  var ketemu = false;
  for (var i = 0; i < spklRows.length; i++) {
    if (spklRows[i].noSpkl === noSpkl) {
      // Pertahankan status lama bila sudah ada.
      header[5] = spklRows[i].status || "aktif";
      sSpkl.getRange(spklRows[i]._row, 1, 1, header.length).setValues([header]);
      ketemu = true;
      break;
    }
  }
  if (!ketemu) sSpkl.appendRow(header);

  // Timpa detail: hapus semua detail nomor ini lalu tulis ulang.
  var sDet = sheet_(SH.SPKL_DETAIL);
  var detRows = bacaObjek_(SH.SPKL_DETAIL);
  for (var j = detRows.length - 1; j >= 0; j--) {
    if (detRows[j].noSpkl === noSpkl) sDet.deleteRow(detRows[j]._row);
  }
  var detail = body.detail || [];
  for (var k = 0; k < detail.length; k++) {
    var d = detail[k];
    sDet.appendRow([noSpkl, d.idPegawai || "", d.tanggal || "", d.rencanaMulai || "", d.rencanaSelesai || "", boolStr_(d.hariLibur), d.alasan || ""]);
  }
  return { ok: true, pesan: "SPKL " + noSpkl + " disimpan (" + detail.length + " baris)." };
}

function aksiSetStatusSpkl_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var sSpkl = sheet_(SH.SPKL);
  var rows = bacaObjek_(SH.SPKL);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].noSpkl === body.noSpkl) {
      sSpkl.getRange(rows[i]._row, 6).setValue(body.statusBaru);
      return { ok: true, pesan: "Status SPKL diubah ke " + body.statusBaru + "." };
    }
  }
  return { ok: false, error: "tidak_ada", pesan: "SPKL tidak ditemukan." };
}

/* ============================================================
 *  AKSI: ADMIN — TARIF
 * ============================================================ */

function aksiSimpanTarif_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var baris = body.baris || [];
  var s = sheet_(SH.TARIF);
  var last = s.getLastRow();
  if (last > 1) s.getRange(2, 1, last - 1, HEADER.Tarif.length).clearContent();
  for (var i = 0; i < baris.length; i++) {
    var b = baris[i];
    s.appendRow([b.kode || "", b.jenis || "", b.golongan || "", angka_(b.tarifKerja, 0), angka_(b.tarifLibur, 0), angka_(b.uangMakan, 0), angka_(b.pph, 0), b.keterangan || ""]);
  }
  return { ok: true, pesan: "Tarif disimpan (" + baris.length + " baris)." };
}

/* ============================================================
 *  AKSI: ADMIN — VERIFIKASI
 * ============================================================ */

function aksiSetVerifikasi_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var row = Number(body.rowIndex);
  if (!row || row < 2) return { ok: false, error: "baris_salah", pesan: "rowIndex tidak valid." };
  var kolomVerif = HEADER.Absen.length; // kolom terakhir
  sheet_(SH.ABSEN).getRange(row, kolomVerif).setValue(body.ok ? "OK" : "");
  return { ok: true, pesan: body.ok ? "Diverifikasi." : "Verifikasi dibatalkan." };
}

/* ============================================================
 *  PASANGKAN ABSEN -> SESI (Mulai + Selesai)
 * ============================================================ */

/** Pasangkan baris absen jadi sesi per pegawai + noSpkl + tanggalLembur. */
function pasangkanSesi_(absenRows) {
  // Kelompokkan.
  var grup = {};
  for (var i = 0; i < absenRows.length; i++) {
    var r = absenRows[i];
    if (!r.waktu) continue;
    var key = r.idPegawai + "||" + r.noSpkl + "||" + fmtTgl_(new Date(r.tanggalLembur));
    if (!grup[key]) grup[key] = [];
    grup[key].push(r);
  }
  var sesi = [];
  for (var k in grup) {
    if (!grup.hasOwnProperty(k)) continue;
    var arr = grup[k];
    arr.sort(function (a, b) { return new Date(a.waktu) - new Date(b.waktu); });
    var buka = null;
    for (var j = 0; j < arr.length; j++) {
      var a = arr[j];
      if (a.jenis === "Mulai") {
        if (buka) {
          // Mulai ganda tanpa Selesai -> sesi sebelumnya tidak lengkap.
          sesi.push(bentukSesi_(buka, null));
        }
        buka = a;
      } else if (a.jenis === "Selesai") {
        sesi.push(bentukSesi_(buka, a));
        buka = null;
      }
    }
    if (buka) sesi.push(bentukSesi_(buka, null));
  }
  return sesi;
}

function bentukSesi_(mulai, selesai) {
  var ref = mulai || selesai;
  return {
    idPegawai: ref.idPegawai,
    nama: ref.nama,
    noSpkl: ref.noSpkl,
    tanggalLembur: fmtTgl_(new Date(ref.tanggalLembur)),
    hariLibur: boolStr_(ref.hariLibur),
    waktuMulai: mulai ? new Date(mulai.waktu) : null,
    waktuSelesai: selesai ? new Date(selesai.waktu) : null,
    jamMulai: mulai ? mulai.jam : "",
    jamSelesai: selesai ? selesai.jam : "",
    hasilKerja: selesai ? selesai.hasilKerja : (mulai ? mulai.hasilKerja : ""),
    verifikasi: selesai ? selesai.verifikasi : "",
    rowVerif: selesai ? selesai._row : (mulai ? mulai._row : 0),
    lengkap: !!(mulai && selesai)
  };
}

/** Nomor minggu ISO (utk pengelompokan batas 14 jam/minggu). */
function kunciMinggu_(d) {
  var date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  var dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  var firstThursday = date.getTime();
  date.setUTCMonth(0, 1);
  if (date.getUTCDay() !== 4) {
    date.setUTCMonth(0, 1 + ((4 - date.getUTCDay()) + 7) % 7);
  }
  var week = 1 + Math.round((firstThursday - date.getTime()) / (7 * 24 * 3600 * 1000));
  return new Date(firstThursday).getUTCFullYear() + "-W" + week;
}

/* ============================================================
 *  AKSI: PERHITUNGAN
 * ============================================================ */

function aksiDataPerhitungan_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var cfg = c.cfg;
  var bulan = (body.bulan || "").toString(); // YYYY-MM
  if (!/^\d{4}-\d{2}$/.test(bulan)) return { ok: false, error: "bulan_salah", pesan: "Format bulan harus YYYY-MM." };

  var aturan = {
    maxJamKerja: angka_(cfg.maxJamKerja, 3),
    maxJamLibur: angka_(cfg.maxJamLibur, 8),
    maxJamMinggu: angka_(cfg.maxJamMinggu, 14),
    minMenitMakan: angka_(cfg.minMenitMakan, 120)
  };

  // Peta tarif per jenis+golongan & per jenis.
  var tarifRows = bacaObjek_(SH.TARIF);
  var tarifMap = {};
  for (var t = 0; t < tarifRows.length; t++) {
    var tr = tarifRows[t];
    tarifMap[tr.jenis + "||" + (tr.golongan || "-")] = tr;
    if (!tarifMap[tr.jenis + "||*"]) tarifMap[tr.jenis + "||*"] = tr;
  }
  function tarifUntuk_(peg) {
    if (!peg) return { tarifKerja: 0, tarifLibur: 0, uangMakan: 0, pph: 0 };
    return tarifMap[peg.jenis + "||" + (peg.golongan || "-")] || tarifMap[peg.jenis + "||*"] || { tarifKerja: 0, tarifLibur: 0, uangMakan: 0, pph: 0 };
  }

  // Peta pegawai.
  var pegRows = bacaObjek_(SH.PEGAWAI);
  var pegMap = {};
  for (var p = 0; p < pegRows.length; p++) pegMap[String(pegRows[p].id)] = pegRows[p];

  // Sesi pada bulan tsb (berdasarkan tanggalLembur).
  var absen = bacaObjek_(SH.ABSEN);
  var sesiSemua = pasangkanSesi_(absen);
  var sesi = [];
  for (var i = 0; i < sesiSemua.length; i++) {
    if (String(sesiSemua[i].tanggalLembur).substring(0, 7) === bulan) sesi.push(sesiSemua[i]);
  }
  // Urutkan berdasarkan pegawai lalu waktu.
  sesi.sort(function (a, b) {
    if (String(a.idPegawai) !== String(b.idPegawai)) return String(a.idPegawai) < String(b.idPegawai) ? -1 : 1;
    var wa = a.waktuMulai || a.waktuSelesai || 0;
    var wb = b.waktuMulai || b.waktuSelesai || 0;
    return new Date(wa) - new Date(wb);
  });

  // Akumulator per hari / per minggu untuk konteks.
  var jamHari = {};   // key idPegawai||tgl -> jam terpakai
  var makanHari = {}; // key idPegawai||tgl -> bool
  var jamMinggu = {}; // key idPegawai||W -> jam

  var rincian = [];
  var nomMap = {};
  var nomor = 0;

  for (var s = 0; s < sesi.length; s++) {
    var se = sesi[s];
    var peg = pegMap[String(se.idPegawai)];
    var tarif = tarifUntuk_(peg);
    var tgl = se.tanggalLembur;
    var kh = se.idPegawai + "||" + tgl;
    var refDate = se.waktuMulai || se.waktuSelesai || new Date(tgl);
    var km = se.idPegawai + "||" + kunciMinggu_(new Date(refDate));

    var hasil;
    if (!se.lengkap) {
      // Sesi tidak lengkap -> tidak dihitung, hanya ditandai.
      hasil = {
        durasiMenit: 0, jamPenuh: 0, jamDibayar: 0, tarifJam: 0,
        uangLembur: 0, uangMakan: 0, pph: 0, pphPersen: angka_(tarif.pph, 0),
        bruto: 0, netto: 0, hariLibur: se.hariLibur, dapatMakan: false,
        lewatMinggu: false, catatan: [se.waktuMulai ? "Sesi belum ditutup (tanpa Selesai)" : "Sesi tanpa Mulai"]
      };
    } else {
      var konteks = {
        jamTerpakaiHariIni: jamHari[kh] || 0,
        makanTerpakaiHariIni: !!makanHari[kh],
        jamMingguSebelum: jamMinggu[km] || 0
      };
      hasil = hitungSesi(
        { mulai: se.waktuMulai, selesai: se.waktuSelesai, hariLibur: se.hariLibur },
        tarif, aturan, konteks
      );
      jamHari[kh] = (jamHari[kh] || 0) + hasil.jamDibayar;
      if (hasil.dapatMakan) makanHari[kh] = true;
      jamMinggu[km] = (jamMinggu[km] || 0) + hasil.jamDibayar;
    }

    rincian.push({
      no: rincian.length + 1,
      idPegawai: se.idPegawai,
      nama: se.nama,
      jenis: peg ? peg.jenis : "",
      golongan: peg ? peg.golongan : "",
      nip: peg ? peg.nip : "",
      jabatan: peg ? peg.jabatan : "",
      noSpkl: se.noSpkl,
      tanggal: tgl,
      hariLibur: se.hariLibur,
      jamMulai: se.jamMulai,
      jamSelesai: se.jamSelesai,
      durasiMenit: hasil.durasiMenit,
      jamDibayar: hasil.jamDibayar,
      uangLembur: hasil.uangLembur,
      uangMakan: hasil.uangMakan,
      pph: hasil.pph,
      bruto: hasil.bruto,
      netto: hasil.netto,
      catatan: hasil.catatan.join("; "),
      lewatMinggu: hasil.lewatMinggu,
      lengkap: se.lengkap,
      verifikasi: se.verifikasi
    });

    // Akumulasi nominatif per pegawai.
    var idp = String(se.idPegawai);
    if (!nomMap[idp]) {
      nomor++;
      nomMap[idp] = {
        no: nomor, idPegawai: se.idPegawai, nama: se.nama,
        nip: peg ? peg.nip : "", golongan: peg ? peg.golongan : "",
        jenis: peg ? peg.jenis : "", jabatan: peg ? peg.jabatan : "",
        jmlSesi: 0, totalJam: 0, uangLembur: 0, uangMakan: 0, bruto: 0, pph: 0, netto: 0, belumVerif: 0
      };
    }
    var nm = nomMap[idp];
    nm.jmlSesi += 1;
    nm.totalJam += hasil.jamDibayar;
    nm.uangLembur += hasil.uangLembur;
    nm.uangMakan += hasil.uangMakan;
    nm.bruto += hasil.bruto;
    nm.pph += hasil.pph;
    nm.netto += hasil.netto;
    if (se.lengkap && se.verifikasi !== "OK") nm.belumVerif += 1;
  }

  var nominatif = [];
  for (var key in nomMap) if (nomMap.hasOwnProperty(key)) nominatif.push(nomMap[key]);
  nominatif.sort(function (a, b) { return a.no - b.no; });

  return {
    bulan: bulan,
    rincian: rincian,
    nominatif: nominatif,
    aturan: aturan,
    namaInstansi: cfg.namaInstansi,
    namaPpk: cfg.namaPpk, nipPpk: cfg.nipPpk,
    namaKasubag: cfg.namaKasubag, nipKasubag: cfg.nipKasubag,
    namaDirektur: cfg.namaDirektur, nipDirektur: cfg.nipDirektur
  };
}

/* ============================================================
 *  AKSI: DATA DOKUMEN (per SPKL)
 * ============================================================ */

function aksiDataDokumen_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;
  var cfg = c.cfg;
  var noSpkl = (body.noSpkl || "").toString();
  if (!noSpkl) return { ok: false, error: "tanpa_nomor", pesan: "Pilih SPKL." };

  var spklRows = bacaObjek_(SH.SPKL);
  var spkl = null;
  for (var i = 0; i < spklRows.length; i++) {
    if (spklRows[i].noSpkl === noSpkl) {
      spkl = { noSpkl: spklRows[i].noSpkl, tanggalSpkl: fmtTgl_(new Date(spklRows[i].tanggalSpkl)), sifat: spklRows[i].sifat, uraian: spklRows[i].uraian, pemberiPerintah: spklRows[i].pemberiPerintah, status: spklRows[i].status };
      break;
    }
  }
  if (!spkl) return { ok: false, error: "tidak_ada", pesan: "SPKL tidak ditemukan." };

  var detail = [];
  var detRows = bacaObjek_(SH.SPKL_DETAIL);
  for (var j = 0; j < detRows.length; j++) {
    if (detRows[j].noSpkl !== noSpkl) continue;
    detail.push({ noSpkl: noSpkl, idPegawai: detRows[j].idPegawai, tanggal: fmtTgl_(new Date(detRows[j].tanggal)), rencanaMulai: detRows[j].rencanaMulai, rencanaSelesai: detRows[j].rencanaSelesai, hariLibur: boolStr_(detRows[j].hariLibur), alasan: detRows[j].alasan });
  }

  var absen = [];
  var foto = {};
  var absenRows = bacaObjek_(SH.ABSEN);
  for (var a = 0; a < absenRows.length; a++) {
    var r = absenRows[a];
    if (r.noSpkl !== noSpkl) continue;
    var tgl = fmtTgl_(new Date(r.tanggalLembur));
    absen.push({ idPegawai: r.idPegawai, nama: r.nama, tanggalLembur: tgl, jenis: r.jenis, jam: r.jam, hasilKerja: r.hasilKerja, fotoUrl: r.fotoUrl, verifikasi: r.verifikasi });
    if (r.fotoUrl) foto[r.idPegawai + "|" + tgl + "|" + r.jenis] = r.fotoUrl;
  }

  // Peta pegawai relevan.
  var pegawai = {};
  var pegRows = bacaObjek_(SH.PEGAWAI);
  for (var p = 0; p < pegRows.length; p++) {
    pegawai[String(pegRows[p].id)] = { nama: pegRows[p].nama, nip: pegRows[p].nip, jenis: pegRows[p].jenis, golongan: pegRows[p].golongan, jabatan: pegRows[p].jabatan, unit: pegRows[p].unit };
  }

  return {
    spkl: spkl, detail: detail, absen: absen, foto: foto, pegawai: pegawai,
    namaInstansi: cfg.namaInstansi,
    namaDirektur: cfg.namaDirektur, nipDirektur: cfg.nipDirektur,
    namaKasubag: cfg.namaKasubag, nipKasubag: cfg.nipKasubag,
    namaPpk: cfg.namaPpk, nipPpk: cfg.nipPpk
  };
}

/* ============================================================
 *  AKSI: SIMPAN PENGATURAN
 * ============================================================ */

function aksiSimpanPengaturan_(body) {
  var c = cekAdmin_(body);
  if (!c.ok) return c;

  var kunciLangsung = [
    "lat", "lng", "radius", "namaInstansi",
    "namaDirektur", "nipDirektur", "namaKasubag", "nipKasubag",
    "namaPpk", "nipPpk", "maxJamKerja", "maxJamLibur", "maxJamMinggu", "minMenitMakan"
  ];
  for (var i = 0; i < kunciLangsung.length; i++) {
    var k = kunciLangsung[i];
    if (body[k] !== undefined) konfigSet_(k, body[k]);
  }
  if (body.abaikanLokasi !== undefined) konfigSet_("abaikanLokasi", boolStr_(body.abaikanLokasi) ? "true" : "false");
  if (body.passwordBaru) konfigSet_("password", String(body.passwordBaru));
  if (body.emailAdminBaru !== undefined) konfigSet_("emailAdmin", String(body.emailAdminBaru));

  return { ok: true, pesan: "Pengaturan disimpan." };
}
