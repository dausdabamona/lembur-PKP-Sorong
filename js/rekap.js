/**
 * Rekap absen lembur (rekap.html).
 * Tanpa login = data milik sendiri. Login admin = semua + verifikasi.
 * Tampilan digabung PER SESI (pasangan Mulai + Selesai).
 */
(function () {
  "use strict";

  var U = window.Util, API = window.API;
  var $ = function (id) { return document.getElementById(id); };
  var KEY_PW = "lembur_admin_pw", KEY_EMAIL = "lembur_admin_email";

  var state = { admin: false, email: "", pw: "", sesi: [] };

  function banner(tipe, teks) { $("pesan").innerHTML = teks ? '<div class="banner ' + tipe + '">' + U.esc(teks) + "</div>" : ""; }

  function init() {
    $("f-bulan").value = U.bulanIni();
    // Ambil kredensial admin bila tersimpan dari admin.html.
    try {
      state.pw = sessionStorage.getItem(KEY_PW) || "";
      state.email = sessionStorage.getItem(KEY_EMAIL) || "";
    } catch (e) {}
    if (state.pw) { state.admin = true; $("a-email").value = state.email; $("a-pw").value = state.pw; }
    tandaiMode();
    muat();
  }

  function tandaiMode() {
    $("mode-info").textContent = state.admin
      ? "Mode Admin — menampilkan seluruh pegawai, dapat memverifikasi."
      : "Mode Pegawai — menampilkan lembur milik perangkat ini saja.";
    $("grup-peg").classList.toggle("hidden", !state.admin);
  }

  function masukAdmin() {
    state.email = $("a-email").value.trim();
    state.pw = $("a-pw").value;
    if (!state.pw) { banner("error", "Isi password admin."); return; }
    // Verifikasi ringan via adminLogin.
    API.post("adminLogin", { email: state.email, password: state.pw }).then(function (res) {
      if (res && res.ok !== false) {
        state.admin = true;
        try { sessionStorage.setItem(KEY_PW, state.pw); sessionStorage.setItem(KEY_EMAIL, state.email); } catch (e) {}
        tandaiMode(); muat();
      } else { banner("error", (res && res.pesan) || "Login admin gagal."); }
    }).catch(function (e) { banner("error", e.message); });
  }

  function muat() {
    banner("info", "");
    $("tabel").innerHTML = '<div class="spinner"></div>';
    var payload = {};
    if (state.admin) payload.adminPassword = state.pw;
    API.post("rekapLembur", payload).then(function (res) {
      if (!res || res.ok === false) { $("tabel").innerHTML = ""; banner("error", (res && res.pesan) || "Gagal memuat."); return; }
      var sesi = gabungSesi(res.data || []);
      state.sesi = sesi;
      isiFilterPegawai(sesi);
      render();
    }).catch(function (e) { $("tabel").innerHTML = ""; banner("error", e.message); });
  }

  function gabungSesi(data) {
    var grup = {};
    for (var i = 0; i < data.length; i++) {
      var d = data[i];
      var key = d.idPegawai + "||" + d.noSpkl + "||" + d.tanggalLembur;
      if (!grup[key]) grup[key] = {
        idPegawai: d.idPegawai, nama: d.nama, noSpkl: d.noSpkl, tanggalLembur: d.tanggalLembur,
        hariLibur: d.hariLibur, jamMulai: "", jamSelesai: "", hasilKerja: "",
        fotoMulai: "", fotoSelesai: "", verifikasi: "", rowVerif: 0
      };
      var g = grup[key];
      if (d.jenis === "Mulai") { g.jamMulai = d.jam; g.fotoMulai = d.fotoUrl; }
      if (d.jenis === "Selesai") {
        g.jamSelesai = d.jam; g.fotoSelesai = d.fotoUrl; g.hasilKerja = d.hasilKerja;
        g.verifikasi = d.verifikasi; g.rowVerif = d.rowIndex;
      }
    }
    var arr = [];
    for (var k in grup) if (grup.hasOwnProperty(k)) arr.push(grup[k]);
    arr.sort(function (a, b) {
      if (a.tanggalLembur !== b.tanggalLembur) return a.tanggalLembur < b.tanggalLembur ? 1 : -1;
      return (a.nama || "") < (b.nama || "") ? -1 : 1;
    });
    return arr;
  }

  function isiFilterPegawai(sesi) {
    if (!state.admin) return;
    var seen = {}, opt = '<option value="">Semua</option>';
    for (var i = 0; i < sesi.length; i++) {
      if (seen[sesi[i].idPegawai]) continue;
      seen[sesi[i].idPegawai] = true;
      opt += '<option value="' + U.esc(sesi[i].idPegawai) + '">' + U.esc(sesi[i].nama) + "</option>";
    }
    var lama = $("f-peg").value;
    $("f-peg").innerHTML = opt;
    $("f-peg").value = lama;
  }

  function terfilter() {
    var bulan = $("f-bulan").value;
    var peg = state.admin ? $("f-peg").value : "";
    var out = [];
    for (var i = 0; i < state.sesi.length; i++) {
      var s = state.sesi[i];
      if (bulan && s.tanggalLembur.substring(0, 7) !== bulan) continue;
      if (peg && String(s.idPegawai) !== String(peg)) continue;
      out.push(s);
    }
    return out;
  }

  function durasi(s) {
    if (!s.jamMulai || !s.jamSelesai) return "";
    var m = jamKeMenit(s.jamMulai), n = jamKeMenit(s.jamSelesai);
    if (n < m) n += 24 * 60; // lintas tengah malam
    return U.durasiTeks(n - m);
  }
  function jamKeMenit(hhmm) {
    var p = String(hhmm).split(":");
    return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
  }

  function render() {
    var data = terfilter();
    if (!data.length) { $("tabel").innerHTML = '<p class="muted">Tidak ada data untuk filter ini.</p>'; $("ringkas").textContent = ""; return; }

    var belum = 0;
    var h = '<table class="data"><thead><tr>' +
      '<th>Tgl Lembur</th><th>No SPKL</th><th>Nama</th><th>Mulai</th><th>Selesai</th><th>Durasi</th>' +
      '<th>Hasil Kerja</th><th>Foto</th><th>Verifikasi</th>' + (state.admin ? '<th>Aksi</th>' : '') + '</tr></thead><tbody>';
    for (var i = 0; i < data.length; i++) {
      var s = data[i];
      var lengkap = s.jamMulai && s.jamSelesai;
      var verif = s.verifikasi === "OK";
      if (lengkap && !verif) belum++;
      var badge = !lengkap ? '<span class="badge mulai">Belum selesai</span>'
        : verif ? '<span class="badge verif">✓ OK</span>' : '<span class="badge belum">Belum</span>';
      var foto = (s.fotoMulai ? '<a href="' + U.esc(s.fotoMulai) + '" target="_blank">Mulai</a>' : '') +
        (s.fotoMulai && s.fotoSelesai ? ' · ' : '') +
        (s.fotoSelesai ? '<a href="' + U.esc(s.fotoSelesai) + '" target="_blank">Selesai</a>' : '');
      var aksi = "";
      if (state.admin) {
        aksi = lengkap
          ? '<td><button class="btn kecil ' + (verif ? 'amber' : 'hijau') + '" data-row="' + s.rowVerif + '" data-ok="' + (verif ? "0" : "1") + '">' + (verif ? "Batalkan" : "Verifikasi") + '</button></td>'
          : '<td class="muted kecil">—</td>';
      }
      h += '<tr' + (lengkap && !verif ? ' class="belum-verif"' : '') + '>' +
        '<td>' + U.esc(U.tglPanjang(s.tanggalLembur)) + (s.hariLibur ? ' <span class="badge libur">Libur</span>' : '') + '</td>' +
        '<td>' + U.esc(s.noSpkl) + '</td><td>' + U.esc(s.nama) + '</td>' +
        '<td>' + U.esc(s.jamMulai || "—") + '</td><td>' + U.esc(s.jamSelesai || "—") + '</td>' +
        '<td>' + U.esc(durasi(s)) + '</td>' +
        '<td>' + U.esc(s.hasilKerja) + '</td><td class="kecil">' + foto + '</td>' +
        '<td class="pusat">' + badge + '</td>' + aksi + '</tr>';
    }
    h += "</tbody></table>";
    $("tabel").innerHTML = h;

    if (state.admin && belum > 0) $("ringkas").innerHTML = '<span class="badge belum">' + belum + ' sesi belum diverifikasi</span>';
    else $("ringkas").textContent = data.length + " sesi.";

    if (state.admin) {
      var btns = $("tabel").querySelectorAll("[data-row]");
      for (var b = 0; b < btns.length; b++) btns[b].addEventListener("click", function () {
        verifikasi(this.getAttribute("data-row"), this.getAttribute("data-ok") === "1");
      });
    }
  }

  function verifikasi(row, ok) {
    API.post("setVerifikasi", { email: state.email, password: state.pw, rowIndex: Number(row), ok: ok }).then(function (res) {
      if (res && res.ok !== false) muat();
      else banner("error", (res && res.pesan) || "Gagal verifikasi.");
    }).catch(function (e) { banner("error", e.message); });
  }

  function ekspor() {
    var data = terfilter();
    if (!data.length) { banner("error", "Tidak ada data untuk diekspor."); return; }
    var baris = [["Tanggal Lembur", "No SPKL", "Nama", "Jam Mulai", "Jam Selesai", "Durasi", "Hari Libur", "Hasil Kerja", "Verifikasi"]];
    for (var i = 0; i < data.length; i++) {
      var s = data[i];
      baris.push([s.tanggalLembur, s.noSpkl, s.nama, s.jamMulai, s.jamSelesai, durasi(s),
        s.hariLibur ? "Ya" : "Tidak", s.hasilKerja, s.verifikasi === "OK" ? "OK" : ""]);
    }
    U.unduhCsv("rekap-lembur-" + ($("f-bulan").value || "semua") + ".csv", baris);
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("btn-muat").addEventListener("click", muat);
    $("btn-admin").addEventListener("click", masukAdmin);
    $("btn-csv").addEventListener("click", ekspor);
    $("f-bulan").addEventListener("change", render);
    $("f-peg").addEventListener("change", render);
    init();
  });
})();
