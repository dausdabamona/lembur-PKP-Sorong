/**
 * Utilitas bersama e-Lembur (dipakai semua halaman).
 * Tanpa modul ES, kompatibel Chrome Android lama.
 */
(function () {
  "use strict";

  var BULAN_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var HARI_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

  /** Escape HTML sebelum dimasukkan lewat innerHTML. */
  function esc(s) {
    if (s === null || s === undefined) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Integer -> "Rp 1.234.567". */
  function rupiah(n) {
    n = Math.round(Number(n) || 0);
    var neg = n < 0;
    n = Math.abs(n);
    var s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? "-Rp " : "Rp ") + s;
  }

  /** Integer -> "1.234.567" (tanpa Rp, untuk sel angka). */
  function ribuan(n) {
    n = Math.round(Number(n) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  /** "2026-07-24" -> "Kamis, 24 Juli 2026" (atau tanpa hari). */
  function tglPanjang(iso, denganHari) {
    var d = parseIso(iso);
    if (!d) return iso || "";
    var t = d.getDate() + " " + BULAN_ID[d.getMonth()] + " " + d.getFullYear();
    if (denganHari) return HARI_ID[d.getDay()] + ", " + t;
    return t;
  }

  /** "2026-07" -> "Juli 2026". */
  function bulanPanjang(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    var m = parseInt(p[1], 10) - 1;
    return (BULAN_ID[m] || "") + " " + p[0];
  }

  function parseIso(iso) {
    if (!iso) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) { var d = new Date(iso); return isNaN(d.getTime()) ? null : d; }
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  }

  /** Apakah tanggal ISO jatuh di Sabtu/Minggu. */
  function akhirPekan(iso) {
    var d = parseIso(iso);
    if (!d) return false;
    var h = d.getDay();
    return h === 0 || h === 6;
  }

  /** Menit -> "3 jam 15 mnt". */
  function durasiTeks(menit) {
    menit = Math.max(0, Math.round(Number(menit) || 0));
    var j = Math.floor(menit / 60), m = menit % 60;
    var s = "";
    if (j) s += j + " jam ";
    s += m + " mnt";
    return s.trim();
  }

  /** Bulan berjalan "YYYY-MM". */
  function bulanIni() {
    var d = new Date();
    var m = d.getMonth() + 1;
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m);
  }

  /**
   * Kompres gambar dari <input type=file> ke data URL JPEG (maks sisi 1000px, q0.7).
   * @return {Promise<string>} data URL.
   */
  function kompresFoto(file, maxSisi, kualitas) {
    maxSisi = maxSisi || 1000;
    kualitas = kualitas || 0.7;
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error("Tidak ada file")); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("Gagal membaca file")); };
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = function () { reject(new Error("Gagal memuat gambar")); };
        img.onload = function () {
          var w = img.width, h = img.height;
          if (w > h && w > maxSisi) { h = Math.round(h * maxSisi / w); w = maxSisi; }
          else if (h >= w && h > maxSisi) { w = Math.round(w * maxSisi / h); h = maxSisi; }
          var canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          try {
            resolve(canvas.toDataURL("image/jpeg", kualitas));
          } catch (e) { reject(e); }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Ambil lokasi GPS.
   * @return {Promise<{lat,lng,akurasi}>}
   */
  function ambilLokasi(opsi) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject(new Error("GPS tidak didukung")); return; }
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, akurasi: pos.coords.accuracy });
        },
        function (err) { reject(err); },
        opsi || { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  /** Unduh teks sebagai berkas (CSV dgn BOM UTF-8). */
  function unduhCsv(namaFile, baris2D) {
    var isi = baris2D.map(function (baris) {
      return baris.map(function (sel) {
        var s = (sel === null || sel === undefined) ? "" : String(sel);
        if (/[",\n;]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
        return s;
      }).join(",");
    }).join("\r\n");
    var blob = new Blob(["﻿" + isi], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = namaFile;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /** "HH:mm:ss" -> "HH:mm" (jam dari backend memakai detik). */
  function jam5(s) { return String(s == null ? "" : s).slice(0, 5); }

  /* ============================================================
   *  Lapisan kompatibilitas dengan config.js resmi.
   *  config.js resmi memakai API.post(payloadTunggal) & amplop
   *  { status:"success"/"error", message }. Halaman ini memakai
   *  API.post(action, payload) serta membaca res.ok / res.pesan,
   *  jadi kita bungkus di sini (satu tempat) tanpa mengubah backend.
   * ============================================================ */
  if (typeof API !== "undefined" && API && typeof API.post === "function") {
    var _postAsli = API.post.bind(API);
    API.post = function (aksiAtauPayload, payload) {
      var body;
      if (typeof aksiAtauPayload === "string") { body = payload || {}; body.action = aksiAtauPayload; }
      else { body = aksiAtauPayload || {}; }
      return _postAsli(body).then(function (res) {
        if (res && typeof res === "object") {
          if (res.ok === undefined) res.ok = (res.status === "success");
          if (res.pesan === undefined) res.pesan = res.message;
        }
        return res;
      });
    };
    window.API = API;
  }
  if (typeof CONFIG !== "undefined" && CONFIG) {
    if (!CONFIG.KEY_DEVICE) CONFIG.KEY_DEVICE = "lembur_device_id";
    if (!CONFIG.KEY_ADMIN_DEVICE) CONFIG.KEY_ADMIN_DEVICE = "lembur_admin_device";
    window.CONFIG = CONFIG;
  }
  if (typeof getDeviceId !== "undefined") window.getDeviceId = getDeviceId;

  window.Util = {
    esc: esc, rupiah: rupiah, ribuan: ribuan, jam5: jam5,
    tglPanjang: tglPanjang, bulanPanjang: bulanPanjang,
    akhirPekan: akhirPekan, durasiTeks: durasiTeks, bulanIni: bulanIni,
    kompresFoto: kompresFoto, ambilLokasi: ambilLokasi, unduhCsv: unduhCsv,
    parseIso: parseIso, BULAN_ID: BULAN_ID, HARI_ID: HARI_ID
  };
})();
