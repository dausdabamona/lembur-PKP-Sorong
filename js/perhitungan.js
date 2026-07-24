/**
 * Perhitungan lembur (perhitungan.html) — admin.
 * Tab 1: Daftar Perhitungan per sesi. Tab 2: Daftar Nominatif per pegawai.
 * Perhitungan dilakukan server (dataPerhitungan); halaman hanya menyajikan.
 */
(function () {
  "use strict";

  var U = window.Util, API = window.API;
  var $ = function (id) { return document.getElementById(id); };
  var KEY_PW = "lembur_admin_pw", KEY_EMAIL = "lembur_admin_email";

  var state = { data: null, tab: "rincian", email: "", pw: "" };

  function banner(tipe, teks) { $("pesan").innerHTML = teks ? '<div class="banner ' + tipe + '">' + U.esc(teks) + "</div>" : ""; }

  function init() {
    $("f-bulan").value = U.bulanIni();
    try { state.pw = sessionStorage.getItem(KEY_PW) || ""; state.email = sessionStorage.getItem(KEY_EMAIL) || ""; } catch (e) {}
    if (state.pw) { $("a-pw").value = state.pw; $("a-email").value = state.email; }
  }

  function muat() {
    state.email = $("a-email").value.trim();
    state.pw = $("a-pw").value;
    if (!state.pw) { banner("error", "Isi password admin."); return; }
    var bulan = $("f-bulan").value;
    if (!bulan) { banner("error", "Pilih bulan."); return; }
    try { sessionStorage.setItem(KEY_PW, state.pw); sessionStorage.setItem(KEY_EMAIL, state.email); } catch (e) {}

    var btn = $("btn-muat"); btn.disabled = true; btn.textContent = "Memuat…";
    banner("info", "");
    API.post("dataPerhitungan", { email: state.email, password: state.pw, bulan: bulan }).then(function (res) {
      if (!res || res.ok === false) { banner("error", (res && res.pesan) || "Gagal memuat."); return; }
      state.data = res;
      $("hasil").classList.remove("hidden");
      render();
    }).catch(function (e) { banner("error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Muat Perhitungan"; });
  }

  function pilihTab(tab) {
    state.tab = tab;
    var btns = document.querySelectorAll(".tab-btn");
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("aktif", btns[i].getAttribute("data-tab") === tab);
    render();
  }

  function render() {
    if (!state.data) return;
    if (state.tab === "rincian") renderRincian();
    else renderNominatif();
  }

  function kop(judul) {
    var d = state.data;
    return '<div class="kop" style="border:none">' +
      '<div class="k1">' + U.esc(d.namaInstansi || "Politeknik Kelautan dan Perikanan Sorong") + '</div>' +
      '<h2 class="judul-dok" style="margin-top:6px">' + U.esc(judul) + '</h2>' +
      '<div class="nomor-dok">Bulan: ' + U.esc(U.bulanPanjang(d.bulan)) + '</div></div>';
  }

  function renderRincian() {
    var d = state.data, r = d.rincian || [];
    var belum = 0;
    for (var i = 0; i < r.length; i++) if (r[i].jamSelesai && r[i].verifikasi !== "OK") belum++;

    var ringkas = r.length + " sesi";
    if (belum > 0) ringkas += " — " + belum + " sesi belum diverifikasi";
    $("ringkas").innerHTML = belum > 0
      ? '<span class="badge belum">' + belum + ' sesi belum diverifikasi — nominatif sebaiknya menunggu verifikasi BAU</span>'
      : '<span class="badge verif">Semua sesi terverifikasi</span>';

    var h = '<div class="lembar landscape">' + kop("DAFTAR PERHITUNGAN UANG LEMBUR");
    if (belum > 0) h += '<div class="peringatan-tetap no-print">' + belum + ' sesi belum diverifikasi BAU — baris kuning. Nominatif sebaiknya menunggu verifikasi.</div>';
    h += '<div class="tabel-bungkus"><table class="data"><thead><tr>' +
      '<th>No</th><th>Nama</th><th>Gol/Jenis</th><th>SPKL</th><th>Tanggal</th><th>Libur</th>' +
      '<th>Jam</th><th class="angka">Durasi</th><th class="angka">Jam Dibayar</th>' +
      '<th class="angka">Uang Lembur</th><th class="angka">Uang Makan</th><th class="angka">Bruto</th>' +
      '<th class="angka">PPh</th><th class="angka">Netto</th><th>Catatan</th><th>Verif.</th></tr></thead><tbody>';

    for (var j = 0; j < r.length; j++) {
      var s = r[j];
      var lengkap = !!s.jamSelesai;
      var bruto = (s.uangLembur || 0) + (s.uangMakan || 0);
      var golJenis = (s.golongan && s.golongan !== "-") ? (s.jenisPegawai + " " + s.golongan) : s.jenisPegawai;
      var badge = !lengkap ? '<span class="badge mulai">Tdk lengkap</span>'
        : s.verifikasi === "OK" ? '<span class="badge verif">✓</span>' : '<span class="badge belum">Belum</span>';
      var catatan = s.catatan ? '<span style="color:#b45309;font-weight:600">' + U.esc(s.catatan) + '</span>' : '';
      h += '<tr' + (lengkap && s.verifikasi !== "OK" ? ' class="belum-verif"' : '') + '>' +
        '<td>' + (j + 1) + '</td><td>' + U.esc(s.nama) + '</td><td>' + U.esc(golJenis) + '</td>' +
        '<td class="kecil">' + U.esc(s.noSpkl) + '</td><td>' + U.esc(U.tglPanjang(s.tanggalLembur)) + '</td>' +
        '<td class="pusat">' + (s.hariLibur ? "Ya" : "") + '</td>' +
        '<td>' + U.esc(U.jam5(s.jamMulai) || "—") + '–' + U.esc(U.jam5(s.jamSelesai) || "—") + '</td>' +
        '<td class="angka">' + U.durasiTeks(s.durasiMenit) + '</td>' +
        '<td class="angka">' + s.jamDibayar + '</td>' +
        '<td class="angka">' + U.ribuan(s.uangLembur) + '</td>' +
        '<td class="angka">' + U.ribuan(s.uangMakan) + '</td>' +
        '<td class="angka">' + U.ribuan(bruto) + '</td>' +
        '<td class="angka">' + U.ribuan(s.pph) + '</td>' +
        '<td class="angka">' + U.ribuan(s.netto) + '</td>' +
        '<td class="kecil">' + catatan + '</td>' +
        '<td class="pusat">' + badge + '</td></tr>';
    }
    if (!r.length) h += '<tr><td colspan="16" class="muted">Tidak ada sesi lembur pada bulan ini.</td></tr>';
    h += "</tbody></table></div></div>";
    $("area-cetak").innerHTML = h;
  }

  function renderNominatif() {
    var d = state.data, n = d.nominatif || [];
    $("ringkas").innerHTML = n.length + " pegawai";

    var tot = { sesi: 0, totalJam: 0, uangLembur: 0, uangMakan: 0, bruto: 0, pph: 0, netto: 0 };
    var h = '<div class="lembar">' + kop("DAFTAR NOMINATIF UANG LEMBUR");
    h += '<table class="kotak"><thead><tr>' +
      '<th>No</th><th>Nama / NIP</th><th>Gol</th><th>Jabatan</th><th>Sesi</th><th>Jam</th>' +
      '<th>Uang Lembur</th><th>Uang Makan</th><th>Bruto</th><th>PPh 21</th><th>Netto</th><th>Tanda Tangan</th>' +
      '</tr></thead><tbody>';
    for (var i = 0; i < n.length; i++) {
      var p = n[i];
      var bruto = (p.uangLembur || 0) + (p.uangMakan || 0);
      tot.sesi += p.sesi; tot.totalJam += p.totalJam; tot.uangLembur += p.uangLembur;
      tot.uangMakan += p.uangMakan; tot.bruto += bruto; tot.pph += p.pph; tot.netto += p.netto;
      h += '<tr><td class="pusat">' + (i + 1) + '</td>' +
        '<td>' + U.esc(p.nama) + '<br><span style="font-size:9pt">' + U.esc(p.nip || "") + '</span></td>' +
        '<td class="pusat">' + U.esc(p.golongan || p.jenisPegawai) + '</td>' +
        '<td>' + U.esc(p.jabatan || "") + '</td>' +
        '<td class="pusat">' + p.sesi + '</td>' +
        '<td class="pusat">' + p.totalJam + '</td>' +
        '<td class="kanan">' + U.ribuan(p.uangLembur) + '</td>' +
        '<td class="kanan">' + U.ribuan(p.uangMakan) + '</td>' +
        '<td class="kanan">' + U.ribuan(bruto) + '</td>' +
        '<td class="kanan">' + U.ribuan(p.pph) + '</td>' +
        '<td class="kanan">' + U.ribuan(p.netto) + '</td>' +
        '<td style="width:70px">' + (i + 1) + '.</td></tr>';
    }
    if (!n.length) h += '<tr><td colspan="12" style="text-align:center">Tidak ada data.</td></tr>';
    h += '<tr class="total"><td colspan="4" class="kanan"><b>TOTAL</b></td>' +
      '<td class="pusat">' + tot.sesi + '</td><td class="pusat">' + tot.totalJam + '</td>' +
      '<td class="kanan">' + U.ribuan(tot.uangLembur) + '</td>' +
      '<td class="kanan">' + U.ribuan(tot.uangMakan) + '</td>' +
      '<td class="kanan">' + U.ribuan(tot.bruto) + '</td>' +
      '<td class="kanan">' + U.ribuan(tot.pph) + '</td>' +
      '<td class="kanan">' + U.ribuan(tot.netto) + '</td><td></td></tr>';
    h += "</tbody></table>";

    // Blok tanda tangan PPK (kiri) & Bendahara/Kasubag (kanan).
    var tglDok = "Sorong, " + U.tglPanjang(hariIniIso());
    h += '<div class="ttd-grid"><div class="ttd">' +
      'Mengetahui,<br>Pejabat Pembuat Komitmen' +
      '<div class="ruang"></div>' +
      '<b>' + U.esc(d.namaPpk || "……………………………") + '</b><br>NIP. ' + U.esc(d.nipPpk || "…………………") +
      '</div><div class="ttd kanan">' + U.esc(tglDok) + '<br>Bendahara Pengeluaran / Kasubag' +
      '<div class="ruang"></div>' +
      '<b>' + U.esc(d.namaKasubag || "……………………………") + '</b><br>NIP. ' + U.esc(d.nipKasubag || "…………………") +
      '</div></div>';
    h += "</div>";
    $("area-cetak").innerHTML = h;
  }

  function hariIniIso() {
    var d = new Date(), m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }

  function cetak() {
    $("print-orient").textContent = "@page{size:A4 " + (state.tab === "rincian" ? "landscape" : "portrait") + ";margin:12mm}";
    window.print();
  }

  function ekspor() {
    if (!state.data) return;
    var baris, i;
    if (state.tab === "rincian") {
      baris = [["No", "Nama", "Gol/Jenis", "SPKL", "Tanggal", "Hari Libur", "Jam Mulai", "Jam Selesai", "Durasi (menit)", "Jam Dibayar", "Uang Lembur", "Uang Makan", "Bruto", "PPh", "Netto", "Catatan", "Verifikasi"]];
      var r = state.data.rincian || [];
      for (i = 0; i < r.length; i++) {
        var s = r[i];
        baris.push([i + 1, s.nama, (s.golongan && s.golongan !== "-" ? s.jenisPegawai + " " + s.golongan : s.jenisPegawai), s.noSpkl, s.tanggalLembur,
          s.hariLibur ? "Ya" : "Tidak", U.jam5(s.jamMulai), U.jam5(s.jamSelesai), s.durasiMenit, s.jamDibayar,
          s.uangLembur, s.uangMakan, (s.uangLembur || 0) + (s.uangMakan || 0), s.pph, s.netto, s.catatan, s.verifikasi === "OK" ? "OK" : ""]);
      }
      U.unduhCsv("perhitungan-" + state.data.bulan + ".csv", baris);
    } else {
      baris = [["No", "Nama", "NIP", "Gol", "Jabatan", "Jml Sesi", "Total Jam", "Uang Lembur", "Uang Makan", "Bruto", "PPh21", "Netto"]];
      var n = state.data.nominatif || [];
      for (i = 0; i < n.length; i++) {
        var p = n[i];
        baris.push([i + 1, p.nama, p.nip, p.golongan || p.jenisPegawai, p.jabatan, p.sesi, p.totalJam,
          p.uangLembur, p.uangMakan, (p.uangLembur || 0) + (p.uangMakan || 0), p.pph, p.netto]);
      }
      U.unduhCsv("nominatif-" + state.data.bulan + ".csv", baris);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("btn-muat").addEventListener("click", muat);
    $("btn-cetak").addEventListener("click", cetak);
    $("btn-csv").addEventListener("click", ekspor);
    var tabs = document.querySelectorAll(".tab-btn");
    for (var i = 0; i < tabs.length; i++) tabs[i].addEventListener("click", function () { pilihTab(this.getAttribute("data-tab")); });
    init();
  });
})();
