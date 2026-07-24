/* ============================================================
   BACKEND e-LEMBUR — Google Apps Script
   Politeknik KP Sorong — berbasis SOP PM-SMM-03-002
   (Lembur & Uang Makan Lembur), diperluas utk PNS/PPPK/PPNPN/PJLP
   ------------------------------------------------------------
   Model (keputusan final):
   - Aplikasi = PENCATAT + GENERATOR DOKUMEN. Persetujuan lembur
     tetap manual/ttd basah sesuai SOP; aplikasi mengawal bukti.
   - Pegawai hanya bisa absen lembur bila tercantum dalam SPKL
     yang dicatat admin (kontrol: lembur atas perintah tertulis).
   - Absen lembur = MULAI dan SELESAI, wajib foto tagging + GPS.
     Saat SELESAI wajib mengisi hasil kerja (utk laporan).
   - Perhitungan otomatis: durasi -> jam penuh (pembulatan ke
     bawah) -> batas maks/hari (hari kerja vs libur) -> uang
     lembur (tarif per jenis pegawai/golongan) + uang makan
     lembur (>= 2 jam, maks 1x/hari) - PPh 21 final per golongan.
     Batas mingguan (14 jam) ditandai (flag), tidak memotong.
   - Identitas berbasis perangkat (tanpa login), pola sama dgn
     aplikasi Absen Satpam.
   ------------------------------------------------------------
   PASANG: Sheet baru > Ekstensi > Apps Script > tempel file ini
   > jalankan setup sekali > Deploy Web app (Me / Anyone) > salin
   URL /exec ke Secret APPS_SCRIPT_URL di GitHub.
   ============================================================ */

const TZ = "GMT+9"; // WIT

const SHEET_PEGAWAI = "Pegawai";
const SHEET_PERANGKAT = "Perangkat";
const SHEET_SPKL = "SPKL";
const SHEET_SPKL_DETAIL = "SPKLDetail";
const SHEET_ABSEN = "AbsenLembur";
const SHEET_TARIF = "Tarif";
const SHEET_AREA = "AreaKerja";
const FOLDER_NAME = "Foto Lembur";

const JENIS_PEGAWAI = ["PNS", "PPPK", "PPNPN", "PJLP"];

const HEADER_PEGAWAI = ["ID", "Nama", "NIP/ID", "Jenis Pegawai", "Golongan", "Jabatan", "Unit", "Aktif", "Area"];
const HEADER_PERANGKAT = ["Device ID", "ID Pegawai", "Nama", "Status", "Didaftarkan", "Diperbarui"];
const HEADER_SPKL = ["No SPKL", "Tanggal SPKL", "Sifat", "Uraian Tugas", "Pemberi Perintah", "Status", "Dibuat"];
const HEADER_SPKL_DETAIL = ["No SPKL", "ID Pegawai", "Nama", "Tanggal Lembur", "Rencana Mulai", "Rencana Selesai", "Hari Libur", "Alasan"];
const HEADER_ABSEN = [
  "Timestamp", "Device ID", "ID Pegawai", "Nama", "No SPKL", "Tanggal Lembur",
  "Jenis", "Tanggal", "Jam", "Foto", "Latitude", "Longitude", "Akurasi (m)",
  "Jarak (m)", "Link Lokasi", "Hasil Kerja", "Verifikasi"
];
const HEADER_TARIF = ["Kode", "Jenis Pegawai", "Golongan", "Tarif/Jam Hari Kerja (Rp)", "Tarif/Jam Hari Libur (Rp)", "Uang Makan Lembur (Rp)", "PPh21 (%)", "Keterangan"];

/* Area kerja (geofence per area). Tipe: "poligon" (Koordinat = "lat,lng;lat,lng;..")
   atau "lingkaran" (Koordinat = "lat,lng" + Radius meter). Pegawai ditautkan ke
   satu Area; absen divalidasi terhadap geofence area tsb. */
const HEADER_AREA = ["Nama", "Tipe", "Koordinat", "Radius (m)", "Aktif"];
const AREA_DEFAULT = "Kampus";
const SEED_AREA = [
  ["Kampus", "poligon",
    "-0.8300083,131.2319500;-0.8275722,131.2327889;-0.8274111,131.2335889;-0.8276250,131.2359694;-0.8279278,131.2363528;-0.8303278,131.2355250",
    "", "ya"],
  ["Kapal Latih", "lingkaran", "-0.830424,131.234616", 10, "ya"]
];

/* Seed tarif: STRUKTUR baris siap pakai, NILAI Rp WAJIB diisi admin
   sesuai SBM tahun anggaran berjalan (PMK SBM terbaru). PPh21 final
   uang lembur PNS: Gol I-II 0%, III 5%, IV 15% (PP 80/2010). */
const SEED_TARIF = [
  ["PNS-I",   "PNS",   "I",  0, 0, 0, 0,  "Isi sesuai SBM TA berjalan"],
  ["PNS-II",  "PNS",   "II", 0, 0, 0, 0,  "Isi sesuai SBM TA berjalan"],
  ["PNS-III", "PNS",   "III",0, 0, 0, 5,  "Isi sesuai SBM TA berjalan"],
  ["PNS-IV",  "PNS",   "IV", 0, 0, 0, 15, "Isi sesuai SBM TA berjalan"],
  ["PPPK",    "PPPK",  "-",  0, 0, 0, 0,  "Samakan dgn golongan PNS setara bila ada"],
  ["PPNPN",   "PPNPN", "-",  0, 0, 0, 0,  "Sesuai ketentuan satker (uang makan lembur)"],
  ["PJLP",    "PJLP",  "-",  0, 0, 0, 0,  "Hanya bila diatur dlm SPK ybs"]
];

const DEFAULT_MAX_JAM_KERJA = 3;    // maks jam lembur/hari (hari kerja) — SOP
const DEFAULT_MAX_JAM_LIBUR = 8;    // maks jam lembur/hari (hari libur) — atur di pengaturan
const DEFAULT_MAX_JAM_MINGGU = 14;  // maks jam lembur/minggu — SOP (flag saja)
const DEFAULT_MIN_MENIT_MAKAN = 120; // uang makan lembur: minimal 2 jam berturut-turut
const DEFAULT_MIN_JAM_BAYAR = 2;     // lembur < minimal ini tidak dibayar (keterbatasan anggaran)

/* ====================== SETUP ============================== */
function setup() {
  getSheetPegawai(); getSheetPerangkat(); getSheetSpkl();
  getSheetSpklDetail(); getSheetAbsen(); getSheetTarif(); getSheetArea();
  perbaikiHeader();
  seedDataAwal();
  seedAreaAwal();
  const p = props();
  if (!p.getProperty("ADMIN_EMAIL")) p.setProperty("ADMIN_EMAIL", "dausdaba@polikpsorong.ac.id");
  if (!p.getProperty("ADMIN_PASSWORD")) p.setProperty("ADMIN_PASSWORD", "admin123");
  if (!p.getProperty("ABAIKAN_LOKASI")) p.setProperty("ABAIKAN_LOKASI", "true");
  if (!p.getProperty("MAX_JAM_KERJA")) p.setProperty("MAX_JAM_KERJA", String(DEFAULT_MAX_JAM_KERJA));
  if (!p.getProperty("MAX_JAM_LIBUR")) p.setProperty("MAX_JAM_LIBUR", String(DEFAULT_MAX_JAM_LIBUR));
  if (!p.getProperty("MAX_JAM_MINGGU")) p.setProperty("MAX_JAM_MINGGU", String(DEFAULT_MAX_JAM_MINGGU));
  if (!p.getProperty("MIN_MENIT_MAKAN")) p.setProperty("MIN_MENIT_MAKAN", String(DEFAULT_MIN_MENIT_MAKAN));
  if (!p.getProperty("MIN_JAM_BAYAR")) p.setProperty("MIN_JAM_BAYAR", String(DEFAULT_MIN_JAM_BAYAR));
  if (!p.getProperty("NAMA_INSTANSI")) p.setProperty("NAMA_INSTANSI", "Politeknik Kelautan dan Perikanan Sorong");
  if (!p.getProperty("NAMA_DIREKTUR")) p.setProperty("NAMA_DIREKTUR", "");
  if (!p.getProperty("NIP_DIREKTUR")) p.setProperty("NIP_DIREKTUR", "");
  if (!p.getProperty("NAMA_KASUBAG")) p.setProperty("NAMA_KASUBAG", "");
  if (!p.getProperty("NIP_KASUBAG")) p.setProperty("NIP_KASUBAG", "");
  if (!p.getProperty("NAMA_PPK")) p.setProperty("NAMA_PPK", "Firdaus Dabamona");
  if (!p.getProperty("NIP_PPK")) p.setProperty("NIP_PPK", "");
  Logger.log("Setup selesai. Password admin awal: " + p.getProperty("ADMIN_PASSWORD"));
}

/* ====================== ROUTING =========================== */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    switch (data.action) {
      case "listPegawai":        return listPegawaiPublik();
      case "daftarPerangkat":    return daftarPerangkat(data);
      case "cekPerangkat":       return cekPerangkat(data);
      case "spklSaya":           return spklSaya(data);
      case "absenLembur":        return absenLembur(data);
      case "rekapLembur":        return rekapLembur(data);
      case "adminLogin":         return adminLogin(data);
      case "adminData":          return adminData(data);
      case "simpanPegawai":      return simpanPegawai(data);
      case "setStatusPerangkat": return setStatusPerangkat(data);
      case "hapusPerangkat":     return hapusPerangkat(data);
      case "adminSpkl":          return adminSpkl(data);
      case "simpanSpkl":         return simpanSpkl(data);
      case "setStatusSpkl":      return setStatusSpkl(data);
      case "simpanTarif":        return simpanTarif(data);
      case "simpanArea":         return simpanArea(data);
      case "setVerifikasi":      return setVerifikasi(data);
      case "dataDokumen":        return dataDokumen(data);
      case "dataPerhitungan":    return dataPerhitunganApi(data);
      case "simpanPengaturan":   return simpanPengaturan(data);
      default:
        return jsonOutput({ status: "error", message: "Aksi tidak dikenal: " + data.action });
    }
  } catch (err) {
    return jsonOutput({ status: "error", message: String(err && err.message ? err.message : err) });
  }
}
function doGet() { return jsonOutput({ status: "success", message: "API e-Lembur aktif." }); }

/* ====================== PEGAWAI ========================== */
function getPegawai() {
  const values = getSheetPegawai().getDataRange().getValues();
  values.shift();
  return values.map(function (r, i) {
    return {
      rowIndex: i + 2, id: String(r[0]).trim(), nama: String(r[1] || "").trim(),
      nip: String(r[2] || ""), jenis: String(r[3] || ""), golongan: String(r[4] || ""),
      jabatan: r[5] || "", unit: r[6] || "", aktif: String(r[7] || "ya") === "ya",
      area: String(r[8] || AREA_DEFAULT).trim() || AREA_DEFAULT
    };
  }).filter(function (x) { return x.id; });
}
function cariPegawai(id) { return getPegawai().filter(function (x) { return x.id === String(id).trim(); })[0] || null; }
function listPegawaiPublik() {
  const out = getPegawai().filter(function (x) { return x.aktif; })
    .map(function (x) { return { id: x.id, nama: x.nama, jenis: x.jenis, unit: x.unit }; });
  return jsonOutput({ status: "success", pegawai: out });
}
function simpanPegawai(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const id = String(data.id || "").trim(), nama = String(data.nama || "").trim();
  if (!id || !nama) return jsonOutput({ status: "error", message: "ID & nama pegawai wajib diisi." });
  if (JENIS_PEGAWAI.indexOf(data.jenis) === -1) return jsonOutput({ status: "error", message: "Jenis pegawai harus salah satu: " + JENIS_PEGAWAI.join("/") });
  const sheet = getSheetPegawai();
  const existing = cariPegawai(id);
  const row = [id, nama, data.nip || "", data.jenis, data.golongan || "-", data.jabatan || "", data.unit || "", data.aktif === false ? "tidak" : "ya", String(data.area || AREA_DEFAULT).trim() || AREA_DEFAULT];
  if (existing) sheet.getRange(existing.rowIndex, 1, 1, row.length).setValues([row]);
  else sheet.appendRow(row);
  return jsonOutput({ status: "success", message: "Data pegawai tersimpan." });
}

/* ====================== PERANGKAT ======================== */
function daftarPerangkat(data) {
  if (!data.deviceId) return jsonOutput({ status: "error", message: "ID perangkat wajib." });
  const peg = cariPegawai(data.pegawaiId || "");
  if (!peg || !peg.aktif) return jsonOutput({ status: "error", message: "Pilih nama pegawai yang valid." });
  const ada = cariPerangkat(data.deviceId);
  if (ada) return jsonOutput({ status: "success", deviceStatus: ada.status, message: "Perangkat sudah terdaftar (" + ada.status + ")." });
  const now = new Date();
  getSheetPerangkat().appendRow([String(data.deviceId), peg.id, peg.nama, "pending", now, now]);
  return jsonOutput({ status: "success", deviceStatus: "pending", message: "Pendaftaran terkirim. Menunggu persetujuan admin." });
}
function cekPerangkat(data) {
  const dev = cariPerangkat(data.deviceId);
  if (!dev) return jsonOutput({ status: "success", terdaftar: false });
  return jsonOutput({ status: "success", terdaftar: true, deviceStatus: dev.status, pegawaiId: dev.pegawaiId, nama: dev.nama });
}
function getDataPerangkat() {
  const values = getSheetPerangkat().getDataRange().getValues();
  values.shift();
  return values.map(function (r, i) {
    return { rowIndex: i + 2, deviceId: String(r[0]), pegawaiId: String(r[1] || ""), nama: r[2], status: r[3], didaftarkan: r[4] };
  });
}
function cariPerangkat(deviceId) {
  if (!deviceId) return null;
  return getDataPerangkat().filter(function (d) { return d.deviceId === String(deviceId); })[0] || null;
}
function setStatusPerangkat(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  if (["pending", "disetujui", "diblokir"].indexOf(data.statusBaru) === -1) return jsonOutput({ status: "error", message: "Status tidak valid." });
  const dev = cariPerangkat(data.deviceId);
  if (!dev) return jsonOutput({ status: "error", message: "Perangkat tidak ditemukan." });
  getSheetPerangkat().getRange(dev.rowIndex, 4).setValue(data.statusBaru);
  getSheetPerangkat().getRange(dev.rowIndex, 6).setValue(new Date());
  return jsonOutput({ status: "success", message: "Status diperbarui." });
}
function hapusPerangkat(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const dev = cariPerangkat(data.deviceId);
  if (!dev) return jsonOutput({ status: "error", message: "Perangkat tidak ditemukan." });
  getSheetPerangkat().deleteRow(dev.rowIndex);
  return jsonOutput({ status: "success", message: "Perangkat dihapus." });
}

/* ====================== SPKL ============================= */
function getSpklSemua() {
  const values = getSheetSpkl().getDataRange().getValues();
  values.shift();
  return values.map(function (r, i) {
    return {
      rowIndex: i + 2, noSpkl: String(r[0]).trim(),
      tanggalSpkl: r[1] instanceof Date ? fmt(r[1], "yyyy-MM-dd") : String(r[1] || "").substring(0, 10),
      sifat: r[2] || "Kolektif", uraian: r[3] || "", pemberiPerintah: r[4] || "",
      status: r[5] || "aktif",
      dibuat: r[6] instanceof Date ? fmt(r[6], "yyyy-MM-dd HH:mm") : String(r[6] || "")
    };
  }).filter(function (x) { return x.noSpkl; });
}
function getSpklDetailSemua() {
  const values = getSheetSpklDetail().getDataRange().getValues();
  values.shift();
  return values.map(function (r, i) {
    return {
      rowIndex: i + 2, noSpkl: String(r[0]).trim(), idPegawai: String(r[1]).trim(), nama: r[2] || "",
      tanggal: r[3] instanceof Date ? fmt(r[3], "yyyy-MM-dd") : String(r[3] || "").substring(0, 10),
      rencanaMulai: jamStr(r[4]), rencanaSelesai: jamStr(r[5]),
      hariLibur: String(r[6] || "tidak") === "ya", alasan: r[7] || ""
    };
  }).filter(function (x) { return x.noSpkl && x.idPegawai; });
}
function jamStr(v) {
  if (v instanceof Date) return fmt(v, "HH:mm");
  const m = String(v == null ? "" : v).match(/(\d{1,2})[:.](\d{2})/);
  return m ? (pad2(parseInt(m[1], 10)) + ":" + m[2]) : "";
}

function adminSpkl(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  return jsonOutput({ status: "success", spkl: getSpklSemua(), detail: getSpklDetailSemua() });
}

function simpanSpkl(data) {
  // Membuat/menimpa satu SPKL beserta seluruh baris detailnya.
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const noSpkl = String(data.noSpkl || "").trim();
  if (!noSpkl) return jsonOutput({ status: "error", message: "Nomor SPKL wajib diisi." });
  if (!data.tanggalSpkl || !/^\d{4}-\d{2}-\d{2}$/.test(data.tanggalSpkl)) return jsonOutput({ status: "error", message: "Tanggal SPKL tidak valid." });
  if (!data.detail || !data.detail.length) return jsonOutput({ status: "error", message: "Minimal satu baris pegawai pada SPKL." });
  for (var i = 0; i < data.detail.length; i++) {
    const d = data.detail[i];
    if (!cariPegawai(d.idPegawai)) return jsonOutput({ status: "error", message: "Pegawai tidak ditemukan: " + d.idPegawai });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.tanggal || "")) return jsonOutput({ status: "error", message: "Tanggal lembur tidak valid pada baris " + (i + 1) });
  }
  const shS = getSheetSpkl(), shD = getSheetSpklDetail();
  // Hapus entri lama dgn nomor sama (edit = timpa), dari bawah agar index aman.
  const vs = shS.getDataRange().getValues();
  for (var r = vs.length - 1; r >= 1; r--) if (String(vs[r][0]).trim() === noSpkl) shS.deleteRow(r + 1);
  const vd = shD.getDataRange().getValues();
  for (var r2 = vd.length - 1; r2 >= 1; r2--) if (String(vd[r2][0]).trim() === noSpkl) shD.deleteRow(r2 + 1);
  const now = new Date();
  shS.appendRow([noSpkl, data.tanggalSpkl, data.sifat === "Individu" ? "Individu" : "Kolektif",
    String(data.uraian || "").trim(), String(data.pemberiPerintah || "").trim(), "aktif", now]);
  data.detail.forEach(function (d) {
    const peg = cariPegawai(d.idPegawai);
    shD.appendRow([noSpkl, peg.id, peg.nama, d.tanggal, jamStr(d.rencanaMulai), jamStr(d.rencanaSelesai),
      d.hariLibur ? "ya" : "tidak", String(d.alasan || "").trim()]);
  });
  return jsonOutput({ status: "success", message: "SPKL " + noSpkl + " tersimpan (" + data.detail.length + " baris pegawai)." });
}

function setStatusSpkl(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  if (["aktif", "selesai", "batal"].indexOf(data.statusBaru) === -1) return jsonOutput({ status: "error", message: "Status tidak valid." });
  const s = getSpklSemua().filter(function (x) { return x.noSpkl === String(data.noSpkl).trim(); })[0];
  if (!s) return jsonOutput({ status: "error", message: "SPKL tidak ditemukan." });
  getSheetSpkl().getRange(s.rowIndex, 6).setValue(data.statusBaru);
  return jsonOutput({ status: "success", message: "Status SPKL diperbarui." });
}

/* SPKL yang relevan utk pegawai perangkat ini (utk pilihan saat absen). */
function spklSaya(data) {
  const dev = cariPerangkat(data.deviceId);
  if (!dev) return jsonOutput({ status: "error", code: "belum_daftar", message: "Perangkat belum terdaftar." });
  if (dev.status !== "disetujui") return jsonOutput({ status: "error", code: dev.status, message: "Perangkat berstatus '" + dev.status + "'." });
  const now = new Date();
  const hariIni = fmt(now, "yyyy-MM-dd"), kemarin = tambahHari(hariIni, -1);
  const aktif = {};
  getSpklSemua().forEach(function (s) { if (s.status === "aktif") aktif[s.noSpkl] = s; });
  const milikku = getSpklDetailSemua().filter(function (d) {
    return d.idPegawai === dev.pegawaiId && aktif[d.noSpkl] && (d.tanggal === hariIni || d.tanggal === kemarin);
  }).map(function (d) {
    const s = aktif[d.noSpkl];
    return { noSpkl: d.noSpkl, tanggal: d.tanggal, rencanaMulai: d.rencanaMulai, rencanaSelesai: d.rencanaSelesai,
      hariLibur: d.hariLibur, alasan: d.alasan, uraian: s.uraian };
  });
  // Status absen berjalan: adakah Mulai tanpa Selesai?
  const buka = absenTerbuka(dev.pegawaiId);
  return jsonOutput({ status: "success", nama: dev.nama, pegawaiId: dev.pegawaiId, spkl: milikku,
    absenTerbuka: buka ? { noSpkl: buka.noSpkl, tanggalLembur: buka.tanggalLembur, jamMulai: buka.jam } : null });
}

/* ====================== ABSEN LEMBUR ===================== */
function getAbsenSemua() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ABSEN);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  values.shift();
  return values.map(function (r, i) {
    return {
      rowIndex: i + 2, idPegawai: String(r[2]), nama: r[3], noSpkl: String(r[4]),
      tanggalLembur: r[5] instanceof Date ? fmt(r[5], "yyyy-MM-dd") : String(r[5] || "").substring(0, 10),
      jenis: String(r[6]),
      tanggal: r[7] instanceof Date ? fmt(r[7], "yyyy-MM-dd") : String(r[7] || "").substring(0, 10),
      jam: r[8] instanceof Date ? fmt(r[8], "HH:mm:ss") : String(r[8] || ""),
      hasilKerja: r[15] || "", verifikasi: String(r[16] || "")
    };
  });
}
function absenTerbuka(idPegawai) {
  // Mulai terakhir yang belum punya pasangan Selesai (per pegawai+SPKL+tanggal lembur).
  const rows = getAbsenSemua().filter(function (a) { return a.idPegawai === String(idPegawai); });
  const kunci = {};
  rows.forEach(function (a) {
    const k = a.noSpkl + "|" + a.tanggalLembur;
    if (!kunci[k]) kunci[k] = { mulai: null, selesai: null, noSpkl: a.noSpkl, tanggalLembur: a.tanggalLembur };
    if (a.jenis === "Mulai") kunci[k].mulai = a;
    else if (a.jenis === "Selesai") kunci[k].selesai = a;
  });
  const buka = Object.keys(kunci).map(function (k) { return kunci[k]; })
    .filter(function (x) { return x.mulai && !x.selesai; })
    .sort(function (a, b) { return a.tanggalLembur < b.tanggalLembur ? 1 : -1; })[0];
  return buka ? { noSpkl: buka.noSpkl, tanggalLembur: buka.tanggalLembur, jam: buka.mulai.jam } : null;
}

function absenLembur(data) {
  const dev = cariPerangkat(data.deviceId);
  if (!dev) return jsonOutput({ status: "error", code: "belum_daftar", message: "Perangkat belum terdaftar." });
  if (dev.status !== "disetujui") return jsonOutput({ status: "error", code: dev.status, message: "Perangkat berstatus '" + dev.status + "'. Hubungi admin." });
  if (!data.foto) return jsonOutput({ status: "error", message: "Foto tagging wajib diambil saat absen lembur." });

  const set = getPengaturan();
  // Geofence per AREA: pegawai divalidasi terhadap area kerjanya sendiri
  // (mis. ABK -> lingkaran di kapal; pegawai kampus -> poligon pagar luar).
  const pegIni = cariPegawai(dev.pegawaiId);
  const namaArea = (pegIni && pegIni.area) ? pegIni.area : AREA_DEFAULT;
  const area = cariArea(namaArea);
  let jarak = "";
  if (!set.abaikanLokasi) {
    if (!data.lat || !data.lng) return jsonOutput({ status: "error", message: "Lokasi GPS wajib diambil." });
    const cek = validasiArea(Number(data.lat), Number(data.lng), area, set);
    if (!cek.terpakai) return jsonOutput({ status: "error", message: "Geofence area '" + namaArea + "' belum diatur admin." });
    if (typeof cek.jarak === "number") jarak = cek.jarak;
    if (!cek.ok) return jsonOutput({ status: "error", message: cek.pesan });
  } else if (data.lat && data.lng) {
    // Mode uji coba: geofence diabaikan; catat jarak bila bisa (informasi saja).
    const info = validasiArea(Number(data.lat), Number(data.lng), area, set);
    if (info.terpakai && typeof info.jarak === "number") jarak = info.jarak;
  }

  const now = new Date();
  const buka = absenTerbuka(dev.pegawaiId);
  let noSpkl, tanggalLembur, jenis;

  if (buka) {
    // Ada Mulai yang belum ditutup -> absen ini = Selesai.
    jenis = "Selesai"; noSpkl = buka.noSpkl; tanggalLembur = buka.tanggalLembur;
    if (!data.hasilKerja || !String(data.hasilKerja).trim()) {
      return jsonOutput({ status: "error", code: "butuh_hasil", message: "Isi hasil kerja lembur sebelum absen Selesai (wajib untuk laporan)." });
    }
  } else {
    // Absen Mulai: wajib menunjuk SPKL yang mencantumkan pegawai ini.
    jenis = "Mulai"; noSpkl = String(data.noSpkl || "").trim();
    if (!noSpkl) return jsonOutput({ status: "error", message: "Pilih SPKL terlebih dahulu." });
    const spkl = getSpklSemua().filter(function (s) { return s.noSpkl === noSpkl; })[0];
    if (!spkl) return jsonOutput({ status: "error", message: "SPKL tidak ditemukan." });
    if (spkl.status !== "aktif") return jsonOutput({ status: "error", message: "SPKL " + noSpkl + " berstatus '" + spkl.status + "'." });
    const hariIni = fmt(now, "yyyy-MM-dd"), kemarin = tambahHari(hariIni, -1);
    const det = getSpklDetailSemua().filter(function (d) {
      return d.noSpkl === noSpkl && d.idPegawai === dev.pegawaiId && (d.tanggal === hariIni || d.tanggal === kemarin);
    }).sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : -1; })[0];
    if (!det) return jsonOutput({ status: "error", message: "Anda tidak tercantum dalam SPKL " + noSpkl + " untuk hari ini. Hubungi bagian kepegawaian." });
    tanggalLembur = det.tanggal;
    const sudah = getAbsenSemua().filter(function (a) {
      return a.idPegawai === dev.pegawaiId && a.noSpkl === noSpkl && a.tanggalLembur === tanggalLembur && a.jenis === "Mulai";
    })[0];
    if (sudah) return jsonOutput({ status: "error", message: "Anda sudah absen Mulai untuk SPKL ini (" + sudah.jam + ") dan sudah ditutup. Satu tanggal lembur = satu sesi." });
  }

  const fotoUrl = simpanFoto(data.foto, dev.nama, jenis === "Mulai" ? "mulai" : "selesai", now);
  const linkLok = (data.lat && data.lng) ? "https://maps.google.com/?q=" + data.lat + "," + data.lng : "";
  getSheetAbsen().appendRow([
    now, dev.deviceId, dev.pegawaiId, dev.nama, noSpkl, tanggalLembur,
    jenis, fmt(now, "yyyy-MM-dd"), fmt(now, "HH:mm:ss"), fotoUrl,
    data.lat || "", data.lng || "", data.akurasi || "",
    jarak === "" ? "" : Math.round(jarak), linkLok,
    jenis === "Selesai" ? String(data.hasilKerja).trim() : "", ""
  ]);
  return jsonOutput({
    status: "success",
    jenis: jenis,
    message: "Absen " + jenis + " lembur tercatat (" + fmt(now, "HH:mm") + " WIT, SPKL " + noSpkl + ", tanggal lembur " + tanggalLembur + ")." +
      (jenis === "Mulai" ? " Jangan lupa absen Selesai + isi hasil kerja setelah lembur berakhir." : "")
  });
}

function rekapLembur(data) {
  const isAdmin = data.adminPassword && data.adminPassword === getAdminPassword();
  let rows = getAbsenSemua();
  if (!isAdmin) {
    const dev = cariPerangkat(data.deviceId);
    const idSaya = dev ? String(dev.pegawaiId) : "";
    rows = rows.filter(function (a) { return idSaya && a.idPegawai === idSaya; });
  }
  return jsonOutput({ status: "success", isAdmin: !!isAdmin, data: rows.map(function (a) {
    return { idPegawai: a.idPegawai, nama: a.nama, noSpkl: a.noSpkl, tanggalLembur: a.tanggalLembur,
      jenis: a.jenis, tanggal: a.tanggal, jam: a.jam, hasilKerja: a.hasilKerja, verifikasi: a.verifikasi, rowIndex: a.rowIndex };
  }) });
}

function setVerifikasi(data) {
  // Verifikator BAU menandai baris absen: "OK" (sah) / "" (batal tanda).
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const rowIndex = parseInt(data.rowIndex, 10);
  if (!rowIndex || rowIndex < 2) return jsonOutput({ status: "error", message: "Baris tidak valid." });
  getSheetAbsen().getRange(rowIndex, 17).setValue(data.ok ? "OK" : "");
  return jsonOutput({ status: "success", message: "Tanda verifikasi diperbarui." });
}

/* ====================== PERHITUNGAN ======================
   Logika murni dipisah agar bisa diuji (lihat test/logika-lembur.test.js). */
function pad2(n) { return n < 10 ? "0" + n : "" + n; }
function ymdKeDayNum(ymd) {
  const p = ymd.split("-").map(Number);
  return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
}
function tambahHari(ymd, n) {
  const p = ymd.split("-").map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}
function jamKeMenit(hms) {
  const m = String(hms || "").match(/(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}
function menitAbsolut(ymd, menit) { return ymdKeDayNum(ymd) * 1440 + menit; }
/* Nomor minggu ISO utk batas mingguan. */
function isoMinggu(ymd) {
  const p = ymd.split("-").map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  const hari = (d.getUTCDay() + 6) % 7; // Senin=0
  d.setUTCDate(d.getUTCDate() - hari + 3); // Kamis pada minggu yang sama
  const awalTahun = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const noMinggu = Math.ceil((((d - awalTahun) / 86400000) + 1) / 7);
  return d.getUTCFullYear() + "-W" + pad2(noMinggu);
}

/* hitungSesi: dari pasangan absen -> durasi & komponen pembayaran.
   sesi = { tanggalLembur, mulai:{tanggal,jam}, selesai:{tanggal,jam}|null, hariLibur }
   tarif = { tarifKerja, tarifLibur, uangMakan, pph }
   aturan = { maxJamKerja, maxJamLibur, minMenitMakan } */
function hitungSesi(sesi, tarif, aturan) {
  const out = { durasiMenit: 0, jamPenuh: 0, jamDibayar: 0, uangLembur: 0, uangMakan: 0, pphPersen: tarif.pph || 0, pph: 0, netto: 0, catatan: [] };
  if (!sesi.selesai) { out.catatan.push("Tidak lengkap: absen Selesai tidak ada — tidak dihitung."); return out; }
  const mAbs = menitAbsolut(sesi.mulai.tanggal, jamKeMenit(sesi.mulai.jam));
  const sAbs = menitAbsolut(sesi.selesai.tanggal, jamKeMenit(sesi.selesai.jam));
  const durasi = sAbs - mAbs;
  if (durasi <= 0) { out.catatan.push("Durasi tidak valid (Selesai <= Mulai) — tidak dihitung."); return out; }
  if (durasi > 16 * 60) { out.catatan.push("Durasi > 16 jam — periksa data, tidak dihitung."); return out; }
  out.durasiMenit = durasi;
  out.jamPenuh = Math.floor(durasi / 60); // jam penuh, pembulatan ke bawah
  const minJam = (aturan.minJamBayar != null) ? aturan.minJamBayar : 2;
  if (out.jamPenuh < minJam) {
    // Lembur di bawah minimal (mis. < 2 jam) tidak dibayar (keterbatasan anggaran).
    out.catatan.push("Kurang dari minimal " + minJam + " jam — tidak dibayar.");
    return out; // jamDibayar/uangLembur/uangMakan tetap 0
  }
  const maxJam = sesi.hariLibur ? aturan.maxJamLibur : aturan.maxJamKerja;
  out.jamDibayar = Math.min(out.jamPenuh, maxJam);
  if (out.jamPenuh > maxJam) out.catatan.push("Melebihi batas " + maxJam + " jam/hari — dipotong ke " + maxJam + " jam.");
  const perJam = sesi.hariLibur ? (tarif.tarifLibur || 0) : (tarif.tarifKerja || 0);
  out.uangLembur = out.jamDibayar * perJam;
  if (durasi >= aturan.minMenitMakan && out.jamDibayar > 0) out.uangMakan = tarif.uangMakan || 0; // uang makan hanya bila sesi dibayar
  const bruto = out.uangLembur + out.uangMakan;
  out.pph = Math.round(bruto * (out.pphPersen / 100));
  out.netto = bruto - out.pph;
  return out;
}

function getTarifMap() {
  const values = getSheetTarif().getDataRange().getValues();
  values.shift();
  const map = {};
  values.forEach(function (r) {
    const jenis = String(r[1] || "").trim(), gol = String(r[2] || "-").trim();
    map[jenis + "|" + gol] = {
      kode: r[0], tarifKerja: Number(r[3]) || 0, tarifLibur: Number(r[4]) || 0,
      uangMakan: Number(r[5]) || 0, pph: Number(r[6]) || 0
    };
  });
  return map;
}
function tarifUntuk(peg, map) {
  // Cocokkan golongan PNS ke I-IV (mis. "III/a" -> "III"); jenis lain pakai "-".
  let gol = String(peg.golongan || "-").trim();
  const romawi = gol.match(/^(IV|III|II|I)/i);
  gol = romawi ? romawi[1].toUpperCase() : "-";
  return map[peg.jenis + "|" + gol] || map[peg.jenis + "|-"] || { tarifKerja: 0, tarifLibur: 0, uangMakan: 0, pph: 0 };
}

function dataPerhitunganApi(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const bulan = data.bulan;
  if (!/^\d{4}-\d{2}$/.test(bulan || "")) return jsonOutput({ status: "error", message: "Format bulan harus YYYY-MM." });
  const aturan = getAturan();
  const tarifMap = getTarifMap();
  const pegMap = {};
  getPegawai().forEach(function (p) { pegMap[p.id] = p; });
  const detMap = {};
  getSpklDetailSemua().forEach(function (d) { detMap[d.noSpkl + "|" + d.idPegawai + "|" + d.tanggal] = d; });

  // Kelompokkan absen bulan tsb (kunci: pegawai+SPKL+tanggal lembur).
  const sesiMap = {};
  getAbsenSemua().forEach(function (a) {
    if (a.tanggalLembur.substring(0, 7) !== bulan) return;
    const k = a.idPegawai + "|" + a.noSpkl + "|" + a.tanggalLembur;
    if (!sesiMap[k]) sesiMap[k] = { idPegawai: a.idPegawai, nama: a.nama, noSpkl: a.noSpkl, tanggalLembur: a.tanggalLembur, mulai: null, selesai: null, verifikasi: "" };
    if (a.jenis === "Mulai") sesiMap[k].mulai = { tanggal: a.tanggal, jam: a.jam };
    else if (a.jenis === "Selesai") { sesiMap[k].selesai = { tanggal: a.tanggal, jam: a.jam }; sesiMap[k].hasilKerja = a.hasilKerja; }
    if (a.verifikasi === "OK") sesiMap[k].verifikasi = "OK";
  });

  const rincian = [];
  const perMinggu = {}; // idPegawai|minggu -> total jam dibayar
  Object.keys(sesiMap).sort().forEach(function (k) {
    const s = sesiMap[k];
    const peg = pegMap[s.idPegawai] || { jenis: "?", golongan: "-" };
    const det = detMap[s.noSpkl + "|" + s.idPegawai + "|" + s.tanggalLembur];
    const hariLibur = det ? det.hariLibur : false;
    if (!s.mulai) return; // Selesai yatim: abaikan (tidak mungkin lewat alur normal)
    const hasil = hitungSesi(
      { tanggalLembur: s.tanggalLembur, mulai: s.mulai, selesai: s.selesai, hariLibur: hariLibur },
      tarifUntuk(peg, tarifMap), aturan
    );
    if (!det) hasil.catatan.push("Tidak ada baris SPKL detail utk tanggal ini — periksa.");
    const mg = isoMinggu(s.tanggalLembur);
    const kMg = s.idPegawai + "|" + mg;
    perMinggu[kMg] = (perMinggu[kMg] || 0) + hasil.jamDibayar;
    rincian.push({
      idPegawai: s.idPegawai, nama: s.nama, jenisPegawai: peg.jenis, golongan: peg.golongan,
      noSpkl: s.noSpkl, tanggalLembur: s.tanggalLembur, hariLibur: hariLibur,
      jamMulai: s.mulai ? s.mulai.jam : "", jamSelesai: s.selesai ? s.selesai.jam : "",
      hasilKerja: s.hasilKerja || "", verifikasi: s.verifikasi, minggu: mg,
      durasiMenit: hasil.durasiMenit, jamDibayar: hasil.jamDibayar,
      uangLembur: hasil.uangLembur, uangMakan: hasil.uangMakan,
      pphPersen: hasil.pphPersen, pph: hasil.pph, netto: hasil.netto,
      catatan: hasil.catatan.join(" ")
    });
  });
  // Flag batas mingguan.
  rincian.forEach(function (r) {
    if (perMinggu[r.idPegawai + "|" + r.minggu] > aturan.maxJamMinggu) {
      r.catatan = (r.catatan ? r.catatan + " " : "") + "PERHATIAN: total minggu " + r.minggu + " = " +
        perMinggu[r.idPegawai + "|" + r.minggu] + " jam (> " + aturan.maxJamMinggu + " jam/minggu).";
    }
  });
  // Nominatif per pegawai.
  const nomMap = {};
  rincian.forEach(function (r) {
    if (!nomMap[r.idPegawai]) {
      const peg = pegMap[r.idPegawai] || {};
      nomMap[r.idPegawai] = { idPegawai: r.idPegawai, nama: r.nama, nip: peg.nip || "", jenisPegawai: r.jenisPegawai,
        golongan: r.golongan, jabatan: peg.jabatan || "", sesi: 0, totalJam: 0, uangLembur: 0, uangMakan: 0, pph: 0, netto: 0 };
    }
    const n = nomMap[r.idPegawai];
    n.sesi++; n.totalJam += r.jamDibayar; n.uangLembur += r.uangLembur;
    n.uangMakan += r.uangMakan; n.pph += r.pph; n.netto += r.netto;
  });
  const set = getPengaturan();
  return jsonOutput({
    status: "success", bulan: bulan, aturan: aturan, rincian: rincian,
    nominatif: Object.keys(nomMap).map(function (k) { return nomMap[k]; }),
    namaInstansi: set.namaInstansi, namaPpk: set.namaPpk, nipPpk: set.nipPpk,
    namaKasubag: set.namaKasubag, nipKasubag: set.nipKasubag,
    namaDirektur: set.namaDirektur, nipDirektur: set.nipDirektur
  });
}

/* ---------- Data utk generator dokumen (per SPKL) ---------- */
function dataDokumen(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const noSpkl = String(data.noSpkl || "").trim();
  const spkl = getSpklSemua().filter(function (s) { return s.noSpkl === noSpkl; })[0];
  if (!spkl) return jsonOutput({ status: "error", message: "SPKL tidak ditemukan." });
  const detail = getSpklDetailSemua().filter(function (d) { return d.noSpkl === noSpkl; });
  const absen = getAbsenSemua().filter(function (a) { return a.noSpkl === noSpkl; });
  const pegMap = {};
  getPegawai().forEach(function (p) { pegMap[p.id] = { nip: p.nip, jenis: p.jenis, golongan: p.golongan, jabatan: p.jabatan, unit: p.unit }; });
  // Sertakan URL foto utk lampiran laporan (foto tagging).
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_ABSEN);
  const foto = {};
  if (sheet) {
    const va = sheet.getDataRange().getValues(); va.shift();
    va.forEach(function (r) {
      if (String(r[4]) !== noSpkl) return;
      const k = String(r[2]) + "|" + (r[5] instanceof Date ? fmt(r[5], "yyyy-MM-dd") : String(r[5]).substring(0, 10)) + "|" + String(r[6]);
      foto[k] = String(r[9] || "");
    });
  }
  const set = getPengaturan();
  return jsonOutput({
    status: "success", spkl: spkl, detail: detail, absen: absen, foto: foto, pegawai: pegMap,
    namaInstansi: set.namaInstansi, namaDirektur: set.namaDirektur, nipDirektur: set.nipDirektur,
    namaKasubag: set.namaKasubag, nipKasubag: set.nipKasubag
  });
}

/* ====================== AREA KERJA (geofence) ============ */
function getSheetArea() { return getOrCreateSheet(SHEET_AREA, HEADER_AREA); }
function seedAreaAwal() {
  const sh = getSheetArea();
  if (sh.getDataRange().getNumRows() < 2) {
    sh.getRange(2, 1, SEED_AREA.length, HEADER_AREA.length).setValues(SEED_AREA);
  }
}
function getAreaSemua() {
  const values = getSheetArea().getDataRange().getValues();
  values.shift();
  return values.map(function (r, i) {
    return {
      rowIndex: i + 2, nama: String(r[0] || "").trim(), tipe: String(r[1] || "").trim().toLowerCase(),
      koordinat: String(r[2] || "").trim(), radius: Number(r[3]) || 0, aktif: String(r[4] || "ya") === "ya"
    };
  }).filter(function (x) { return x.nama; });
}
function cariArea(nama) {
  if (!nama) return null;
  const key = String(nama).trim().toLowerCase();
  return getAreaSemua().filter(function (a) { return a.nama.toLowerCase() === key; })[0] || null;
}
function simpanArea(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  if (!data.baris || !data.baris.length) return jsonOutput({ status: "error", message: "Tidak ada baris area." });
  for (var i = 0; i < data.baris.length; i++) {
    const b = data.baris[i];
    if (!String(b.nama || "").trim()) return jsonOutput({ status: "error", message: "Nama area wajib pada baris " + (i + 1) + "." });
    const tipe = String(b.tipe || "").trim().toLowerCase();
    if (tipe !== "poligon" && tipe !== "lingkaran") return jsonOutput({ status: "error", message: "Tipe area harus 'poligon' atau 'lingkaran' (baris " + (i + 1) + ")." });
    if (tipe === "lingkaran") {
      if (!parseTitik(b.koordinat)) return jsonOutput({ status: "error", message: "Koordinat lingkaran tidak valid (baris " + (i + 1) + "). Format: lat,lng" });
      if (!(Number(b.radius) > 0)) return jsonOutput({ status: "error", message: "Radius lingkaran harus > 0 (baris " + (i + 1) + ")." });
    } else if (parsePoligon(b.koordinat).length < 3) {
      return jsonOutput({ status: "error", message: "Poligon butuh minimal 3 titik (baris " + (i + 1) + "). Format: lat,lng;lat,lng;.." });
    }
  }
  const sheet = getSheetArea();
  const values = sheet.getDataRange().getValues();
  for (var r = values.length - 1; r >= 1; r--) sheet.deleteRow(r + 1);
  data.baris.forEach(function (b) {
    sheet.appendRow([String(b.nama).trim(), String(b.tipe).trim().toLowerCase(), String(b.koordinat || "").trim(),
      Number(b.radius) || "", b.aktif === false ? "tidak" : "ya"]);
  });
  return jsonOutput({ status: "success", message: "Area kerja tersimpan (" + data.baris.length + " area)." });
}

/* ---- Fungsi murni geofence (tanpa layanan GAS -> dapat diuji di Node) ---- */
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
function centroidPoligon(poly) {
  if (!poly || !poly.length) return null;
  let slat = 0, slng = 0;
  for (var i = 0; i < poly.length; i++) { slat += poly[i][0]; slng += poly[i][1]; }
  return [slat / poly.length, slng / poly.length];
}
/* Ray casting: apakah titik (lat,lng) berada di dalam poligon [[lat,lng],..]. */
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
/* Validasi posisi terhadap area -> {terpakai, ok, jarak, pesan}.
   Fallback ke lokasi kampus lama (KAMPUS_LAT/LNG/RADIUS) bila area tak berkoordinat. */
function validasiArea(lat, lng, area, set) {
  if (isNaN(lat) || isNaN(lng)) return { terpakai: false };
  if (area && area.tipe === "lingkaran") {
    const c = parseTitik(area.koordinat);
    if (c) {
      const d = haversine(lat, lng, c[0], c[1]);
      const rad = Number(area.radius) || 0;
      return { terpakai: true, jarak: Math.round(d), ok: d <= rad,
        pesan: "Absen ditolak: Anda di luar area '" + area.nama + "' (±" + Math.round(d) + " m, maks " + rad + " m)." };
    }
  } else if (area && area.tipe === "poligon") {
    const poly = parsePoligon(area.koordinat);
    if (poly.length >= 3) {
      const di = titikDalamPoligon(lat, lng, poly);
      let jctr = "";
      const ct = centroidPoligon(poly);
      if (ct) jctr = Math.round(haversine(lat, lng, ct[0], ct[1]));
      return { terpakai: true, jarak: jctr, ok: di,
        pesan: "Absen ditolak: Anda di luar area '" + area.nama + "' (di luar poligon pagar)." };
    }
  }
  if (set && !isNaN(set.lat) && !isNaN(set.lng) && set.radius) {
    const dk = haversine(lat, lng, set.lat, set.lng);
    return { terpakai: true, jarak: Math.round(dk), ok: dk <= set.radius,
      pesan: "Absen ditolak: Anda di luar area kampus (±" + Math.round(dk) + " m, maks " + set.radius + " m)." };
  }
  return { terpakai: false };
}

/* ---------- Tarif & Pengaturan ---------- */
function simpanTarif(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  if (!data.baris || !data.baris.length) return jsonOutput({ status: "error", message: "Tidak ada baris tarif." });
  const sheet = getSheetTarif();
  const values = sheet.getDataRange().getValues();
  for (var i = values.length - 1; i >= 1; i--) sheet.deleteRow(i + 1);
  data.baris.forEach(function (b) {
    sheet.appendRow([String(b.kode || "").trim(), String(b.jenis || ""), String(b.golongan || "-"),
      Number(b.tarifKerja) || 0, Number(b.tarifLibur) || 0, Number(b.uangMakan) || 0, Number(b.pph) || 0, b.keterangan || ""]);
  });
  return jsonOutput({ status: "success", message: "Tarif tersimpan (" + data.baris.length + " baris)." });
}

function getAturan() {
  const p = props();
  return {
    maxJamKerja: parseInt(p.getProperty("MAX_JAM_KERJA") || String(DEFAULT_MAX_JAM_KERJA), 10),
    maxJamLibur: parseInt(p.getProperty("MAX_JAM_LIBUR") || String(DEFAULT_MAX_JAM_LIBUR), 10),
    maxJamMinggu: parseInt(p.getProperty("MAX_JAM_MINGGU") || String(DEFAULT_MAX_JAM_MINGGU), 10),
    minMenitMakan: parseInt(p.getProperty("MIN_MENIT_MAKAN") || String(DEFAULT_MIN_MENIT_MAKAN), 10),
    minJamBayar: parseInt(p.getProperty("MIN_JAM_BAYAR") || String(DEFAULT_MIN_JAM_BAYAR), 10)
  };
}

function simpanPengaturan(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const p = props();
  if (data.lat !== undefined && data.lat !== "") p.setProperty("KAMPUS_LAT", String(data.lat));
  if (data.lng !== undefined && data.lng !== "") p.setProperty("KAMPUS_LNG", String(data.lng));
  if (data.radius !== undefined && data.radius !== "") p.setProperty("KAMPUS_RADIUS", String(data.radius));
  if (data.abaikanLokasi !== undefined) p.setProperty("ABAIKAN_LOKASI", data.abaikanLokasi ? "true" : "false");
  ["NAMA_INSTANSI", "NAMA_DIREKTUR", "NIP_DIREKTUR", "NAMA_KASUBAG", "NIP_KASUBAG", "NAMA_PPK", "NIP_PPK"].forEach(function (k) {
    const kunci = k.toLowerCase().replace(/_([a-z])/g, function (_, c) { return c.toUpperCase(); });
    if (data[kunci] !== undefined) p.setProperty(k, String(data[kunci]));
  });
  ["MAX_JAM_KERJA", "MAX_JAM_LIBUR", "MAX_JAM_MINGGU", "MIN_MENIT_MAKAN", "MIN_JAM_BAYAR"].forEach(function (k) {
    const kunci = k.toLowerCase().replace(/_([a-z])/g, function (_, c) { return c.toUpperCase(); });
    if (data[kunci] !== undefined && data[kunci] !== "") p.setProperty(k, String(parseInt(data[kunci], 10) || 0));
  });
  if (data.passwordBaru) {
    if (String(data.passwordBaru).length < 6) return jsonOutput({ status: "error", message: "Password baru minimal 6 karakter." });
    p.setProperty("ADMIN_PASSWORD", String(data.passwordBaru));
  }
  if (data.emailAdminBaru) {
    if (String(data.emailAdminBaru).indexOf("@") === -1) return jsonOutput({ status: "error", message: "Email admin tidak valid." });
    p.setProperty("ADMIN_EMAIL", String(data.emailAdminBaru).trim());
  }
  return jsonOutput({ status: "success", message: "Pengaturan disimpan." });
}

function adminLogin(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  return jsonOutput({ status: "success", message: "Login berhasil." });
}
function adminData(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "Email atau password admin salah." });
  const values = getSheetTarif().getDataRange().getValues(); values.shift();
  const tarif = values.map(function (r) {
    return { kode: r[0], jenis: r[1], golongan: r[2], tarifKerja: r[3], tarifLibur: r[4], uangMakan: r[5], pph: r[6], keterangan: r[7] || "" };
  });
  const set = getPengaturan();
  return jsonOutput({
    status: "success",
    perangkat: getDataPerangkat().map(function (d) {
      return { deviceId: d.deviceId, pegawaiId: d.pegawaiId, nama: d.nama, status: d.status,
        didaftarkan: d.didaftarkan instanceof Date ? fmt(d.didaftarkan, "yyyy-MM-dd HH:mm") : d.didaftarkan };
    }),
    pegawai: getPegawai().map(function (x) {
      return { id: x.id, nama: x.nama, nip: x.nip, jenis: x.jenis, golongan: x.golongan, jabatan: x.jabatan, unit: x.unit, aktif: x.aktif, area: x.area };
    }),
    tarif: tarif,
    areaKerja: getAreaSemua(),
    aturan: getAturan(),
    pengaturan: {
      lat: isNaN(set.lat) ? "" : set.lat, lng: isNaN(set.lng) ? "" : set.lng, radius: set.radius || "",
      abaikanLokasi: set.abaikanLokasi, namaInstansi: set.namaInstansi, adminEmail: getAdminEmail(),
      namaDirektur: set.namaDirektur, nipDirektur: set.nipDirektur,
      namaKasubag: set.namaKasubag, nipKasubag: set.nipKasubag,
      namaPpk: set.namaPpk, nipPpk: set.nipPpk
    }
  });
}

function getAdminPassword() {
  let pw = props().getProperty("ADMIN_PASSWORD");
  if (!pw) { pw = "admin123"; props().setProperty("ADMIN_PASSWORD", pw); }
  return pw;
}
function getAdminEmail() {
  let em = props().getProperty("ADMIN_EMAIL");
  if (!em) { em = "dausdaba@polikpsorong.ac.id"; props().setProperty("ADMIN_EMAIL", em); }
  return em;
}
function cekAdmin(data) {
  const emailOk = data.email !== undefined && String(data.email).trim().toLowerCase() === getAdminEmail().toLowerCase();
  const passOk = data.password !== undefined && String(data.password) === getAdminPassword();
  return emailOk && passOk;
}

/* ====================== DATA HELPER ==================== */
function props() { return PropertiesService.getScriptProperties(); }
function getPengaturan() {
  const p = props();
  return {
    lat: parseFloat(p.getProperty("KAMPUS_LAT") || ""),
    lng: parseFloat(p.getProperty("KAMPUS_LNG") || ""),
    radius: parseInt(p.getProperty("KAMPUS_RADIUS") || "0", 10),
    abaikanLokasi: (p.getProperty("ABAIKAN_LOKASI") || "true") === "true",
    namaInstansi: p.getProperty("NAMA_INSTANSI") || "Politeknik Kelautan dan Perikanan Sorong",
    namaDirektur: p.getProperty("NAMA_DIREKTUR") || "", nipDirektur: p.getProperty("NIP_DIREKTUR") || "",
    namaKasubag: p.getProperty("NAMA_KASUBAG") || "", nipKasubag: p.getProperty("NIP_KASUBAG") || "",
    namaPpk: p.getProperty("NAMA_PPK") || "", nipPpk: p.getProperty("NIP_PPK") || ""
  };
}

function perbaikiHeader() {
  [[SHEET_PEGAWAI, HEADER_PEGAWAI], [SHEET_PERANGKAT, HEADER_PERANGKAT], [SHEET_SPKL, HEADER_SPKL],
   [SHEET_SPKL_DETAIL, HEADER_SPKL_DETAIL], [SHEET_ABSEN, HEADER_ABSEN], [SHEET_TARIF, HEADER_TARIF], [SHEET_AREA, HEADER_AREA]]
    .forEach(function (pair) {
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(pair[0]);
      if (!sheet) return;
      sheet.getRange(1, 1, 1, pair[1].length).setValues([pair[1]]).setFontWeight("bold");
    });
}
function seedDataAwal() {
  const sh = getSheetTarif();
  if (sh.getDataRange().getNumRows() < 2) {
    sh.getRange(2, 1, SEED_TARIF.length, HEADER_TARIF.length).setValues(SEED_TARIF);
  }
}

function getSheetPegawai() { return getOrCreateSheet(SHEET_PEGAWAI, HEADER_PEGAWAI); }
function getSheetPerangkat() { return getOrCreateSheet(SHEET_PERANGKAT, HEADER_PERANGKAT); }
function getSheetSpkl() { return getOrCreateSheet(SHEET_SPKL, HEADER_SPKL); }
function getSheetSpklDetail() { return getOrCreateSheet(SHEET_SPKL_DETAIL, HEADER_SPKL_DETAIL); }
function getSheetAbsen() { return getOrCreateSheet(SHEET_ABSEN, HEADER_ABSEN); }
function getSheetTarif() { return getOrCreateSheet(SHEET_TARIF, HEADER_TARIF); }
function getOrCreateSheet(nama, header) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(nama);
  if (!sheet) {
    sheet = ss.insertSheet(nama);
    sheet.appendRow(header);
    sheet.getRange(1, 1, 1, header.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getFolder() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
}
function simpanFoto(base64, nama, jenis, waktu) {
  const folder = getFolder();
  const parts = base64.split(",");
  const meta = parts[0].match(/:(.*?);/);
  const contentType = meta ? meta[1] : "image/jpeg";
  const bytes = Utilities.base64Decode(parts[1]);
  const namaFile = [String(nama || "tanpa-nama").replace(/[^\w]+/g, "_"), jenis || "foto", fmt(waktu, "yyyyMMdd_HHmmss")].join("_") + ".jpg";
  const blob = Utilities.newBlob(bytes, contentType, namaFile);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000, toRad = function (x) { return x * Math.PI / 180; };
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function fmt(d, f) { return Utilities.formatDate(d, TZ, f); }
function jsonOutput(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
