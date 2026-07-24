/**
 * Generator dokumen SOP lembur (dokumen.html) — admin.
 * A. Blanko manual: permohonan individu & kolektif.
 * B. Dari SPKL tercatat: SPKL, laporan kegiatan + foto, daftar hadir.
 */
(function () {
  "use strict";

  var U = window.Util, API = window.API;
  var $ = function (id) { return document.getElementById(id); };
  var KEY_PW = "lembur_admin_pw", KEY_EMAIL = "lembur_admin_email";

  var state = { email: "", pw: "", pengaturan: {}, spklList: [] };

  function banner(el, tipe, teks) { $(el).innerHTML = teks ? '<div class="banner ' + tipe + '">' + U.esc(teks) + "</div>" : ""; }

  // ---------- Kop surat (teks saja) ----------
  function kop() {
    var instansi = (state.pengaturan.namaInstansi || "POLITEKNIK KELAUTAN DAN PERIKANAN SORONG").toUpperCase();
    return '<div class="kop">' +
      '<div class="k1">KEMENTERIAN KELAUTAN DAN PERIKANAN</div>' +
      '<div class="k2">BADAN PENYULUHAN DAN PENGEMBANGAN SUMBER DAYA MANUSIA<br>KELAUTAN DAN PERIKANAN</div>' +
      '<div class="k3">' + U.esc(instansi) + '</div>' +
      '<div class="alamat">Jalan Kapitan Pattimura, Suprau, Distrik Sorong Barat, Kota Sorong, Papua Barat Daya</div>' +
      '</div>';
  }

  function tglSorong(iso) { return "Sorong, " + U.tglPanjang(iso || hariIniIso()); }
  function hariIniIso() {
    var d = new Date(), m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }

  function tampilCetak(html, landscape) {
    $("print-orient").textContent = "@page{size:A4 " + (landscape ? "landscape" : "portrait") + ";margin:15mm}";
    $("area-cetak").innerHTML = html;
    $("toolbar").classList.remove("hidden");
    window.scrollTo(0, 0);
  }
  function tutup() { $("area-cetak").innerHTML = ""; $("toolbar").classList.add("hidden"); $("form-area").classList.add("hidden"); }

  // ============ LOGIN ============
  function init() {
    try { state.pw = sessionStorage.getItem(KEY_PW) || ""; state.email = sessionStorage.getItem(KEY_EMAIL) || ""; } catch (e) {}
    if (state.pw) { $("a-pw").value = state.pw; $("a-email").value = state.email; masuk(); }
  }
  function login() {
    state.email = $("a-email").value.trim(); state.pw = $("a-pw").value;
    if (!state.pw) { banner("login-pesan", "error", "Isi password."); return; }
    var btn = $("btn-login"); btn.disabled = true; btn.textContent = "Masuk…";
    API.post("adminLogin", { email: state.email, password: state.pw }).then(function (res) {
      if (res && res.ok !== false) {
        try { sessionStorage.setItem(KEY_PW, state.pw); sessionStorage.setItem(KEY_EMAIL, state.email); } catch (e) {}
        masuk();
      } else banner("login-pesan", "error", (res && res.pesan) || "Login gagal.");
    }).catch(function (e) { banner("login-pesan", "error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Masuk"; });
  }
  function masuk() {
    $("login-card").classList.add("hidden");
    $("pemilih").classList.remove("hidden");
    // Muat pengaturan (pejabat) + daftar SPKL.
    apost("adminData", {}).then(function (res) { if (res && res.pengaturan) state.pengaturan = res.pengaturan; });
    apost("adminSpkl", {}).then(function (res) {
      state.spklList = (res && res.spkl) || [];
      var opt = '<option value="">— pilih SPKL —</option>';
      for (var i = 0; i < state.spklList.length; i++) {
        var s = state.spklList[i];
        opt += '<option value="' + U.esc(s.noSpkl) + '">' + U.esc(s.noSpkl) + " (" + U.esc(s.sifat) + ", " + U.esc(s.status) + ")</option>";
      }
      $("pilih-spkl").innerHTML = opt;
    });
  }
  function apost(action, extra) {
    var p = extra || {}; p.email = state.email; p.password = state.pw;
    return API.post(action, p);
  }

  // ============ ROUTER DOKUMEN ============
  function pilihDokumen(jenis) {
    if (jenis === "permohonan-individu") return formPermohonanIndividu();
    if (jenis === "permohonan-kolektif") return formPermohonanKolektif();
    // Dokumen dari SPKL.
    var no = $("pilih-spkl").value;
    if (!no) { banner("pesan", "error", "Pilih SPKL dulu."); return; }
    banner("pesan", "info", "Memuat data SPKL…");
    apost("dataDokumen", { noSpkl: no }).then(function (res) {
      if (!res || res.ok === false) { banner("pesan", "error", (res && res.pesan) || "Gagal memuat."); return; }
      banner("pesan", "info", "");
      if (jenis === "spkl") dokSpkl(res);
      else if (jenis === "laporan") dokLaporan(res);
      else if (jenis === "hadir") dokHadir(res);
    }).catch(function (e) { banner("pesan", "error", e.message); });
  }

  // ============ A1. PERMOHONAN INDIVIDU ============
  function formPermohonanIndividu() {
    var fa = $("form-area");
    fa.classList.remove("hidden");
    fa.innerHTML = '<h3>Surat Permohonan Lembur (Individu)</h3>' +
      '<div class="grid2">' +
      inp("pi-nama", "Nama") + inp("pi-nip", "NIP / ID") +
      inp("pi-jabatan", "Jabatan") + inp("pi-unit", "Unit Kerja") +
      inp("pi-tanggal", "Tanggal Lembur", "date") +
      inp("pi-jam", "Jam (mis. 16.00–19.00)") +
      inp("pi-atasan", "Atasan Langsung (penyetuju)") +
      inp("pi-kepeg", "Kepegawaian (mengetahui)") +
      '</div>' +
      '<label>Alasan Lembur</label><textarea id="pi-alasan"></textarea>' +
      '<label>Uraian Tugas</label><textarea id="pi-uraian"></textarea>' +
      '<div style="margin-top:12px"><button class="btn" id="pi-buat">Buat Dokumen</button></div>';
    $("pi-buat").addEventListener("click", function () {
      var v = ambil(["pi-nama", "pi-nip", "pi-jabatan", "pi-unit", "pi-tanggal", "pi-jam", "pi-atasan", "pi-kepeg", "pi-alasan", "pi-uraian"]);
      var h = '<div class="lembar">' + kop() +
        '<h2 class="judul-dok">SURAT PERMOHONAN LEMBUR</h2>' +
        '<p style="margin-top:18px">Yang bertanda tangan di bawah ini:</p>' +
        idBaris("Nama", v["pi-nama"]) + idBaris("NIP / ID", v["pi-nip"]) +
        idBaris("Jabatan", v["pi-jabatan"]) + idBaris("Unit Kerja", v["pi-unit"]) +
        '<p style="margin-top:12px">Dengan ini mengajukan permohonan untuk melaksanakan kerja lembur dengan rincian:</p>' +
        idBaris("Hari / Tanggal", U.tglPanjang(v["pi-tanggal"], true)) +
        idBaris("Waktu", v["pi-jam"]) +
        idBaris("Alasan", v["pi-alasan"]) +
        idBaris("Uraian Tugas", v["pi-uraian"]) +
        '<p style="margin-top:12px">Demikian permohonan ini dibuat untuk dapat ditindaklanjuti sesuai ketentuan.</p>' +
        blokTtdTiga(v["pi-atasan"], v["pi-kepeg"], v["pi-nama"], v["pi-tanggal"]) +
        '</div>';
      tampilCetak(h, false);
    });
  }

  // ============ A2. PERMOHONAN KOLEKTIF ============
  function formPermohonanKolektif() {
    var fa = $("form-area");
    fa.classList.remove("hidden");
    fa.innerHTML = '<h3>Surat Permohonan Lembur (Kolektif)</h3>' +
      '<div class="grid2">' +
      inp("pk-unit", "Unit Kerja") + inp("pk-tanggal", "Tanggal Lembur", "date") +
      inp("pk-pengusul", "Pengusul (nama)") + inp("pk-jabpengusul", "Jabatan Pengusul") +
      inp("pk-atasan", "Atasan (penyetuju)") + inp("pk-kepeg", "Kepegawaian (mengetahui)") +
      '</div>' +
      '<label>Alasan / Uraian Tugas Umum</label><textarea id="pk-uraian"></textarea>' +
      '<h4 style="margin-top:12px">Daftar Pegawai</h4>' +
      '<div class="tabel-bungkus"><table class="data" id="pk-tabel"><thead><tr>' +
      '<th>Nama</th><th>NIP/ID</th><th>Jabatan</th><th>Jam</th><th></th></tr></thead><tbody id="pk-body"></tbody></table></div>' +
      '<button class="btn garis kecil" id="pk-tambah" style="margin-top:8px">+ Baris</button>' +
      '<div style="margin-top:12px"><button class="btn" id="pk-buat">Buat Dokumen</button></div>';
    barisKolektif();
    $("pk-tambah").addEventListener("click", barisKolektif);
    $("pk-buat").addEventListener("click", function () {
      var v = ambil(["pk-unit", "pk-tanggal", "pk-pengusul", "pk-jabpengusul", "pk-atasan", "pk-kepeg", "pk-uraian"]);
      var rows = $("pk-body").querySelectorAll("tr");
      var trs = "";
      var n = 0;
      for (var i = 0; i < rows.length; i++) {
        var nama = rows[i].querySelector(".k-nama").value.trim();
        if (!nama) continue;
        n++;
        trs += '<tr><td class="pusat">' + n + '</td><td>' + U.esc(nama) + '</td><td>' +
          U.esc(rows[i].querySelector(".k-nip").value) + '</td><td>' +
          U.esc(rows[i].querySelector(".k-jabatan").value) + '</td><td>' +
          U.esc(rows[i].querySelector(".k-jam").value) + '</td></tr>';
      }
      var h = '<div class="lembar">' + kop() +
        '<h2 class="judul-dok">SURAT PERMOHONAN LEMBUR (KOLEKTIF)</h2>' +
        '<p style="margin-top:16px">Bersama ini kami mengajukan permohonan kerja lembur bagi pegawai ' +
        U.esc(v["pk-unit"]) + ' pada hari ' + U.esc(U.tglPanjang(v["pk-tanggal"], true)) + ' dengan uraian tugas: ' +
        U.esc(v["pk-uraian"]) + '.</p>' +
        '<table class="kotak"><thead><tr><th>No</th><th>Nama</th><th>NIP/ID</th><th>Jabatan</th><th>Jam</th></tr></thead><tbody>' +
        (trs || '<tr><td colspan="5" class="pusat">—</td></tr>') + '</tbody></table>' +
        '<p style="margin-top:12px">Demikian permohonan ini disampaikan untuk mendapat persetujuan.</p>' +
        blokTtdTiga(v["pk-atasan"], v["pk-kepeg"], v["pk-pengusul"], v["pk-tanggal"], v["pk-jabpengusul"]) +
        '</div>';
      tampilCetak(h, false);
    });
  }
  function barisKolektif() {
    var tr = document.createElement("tr");
    tr.innerHTML = '<td><input class="k-nama"></td><td><input class="k-nip"></td><td><input class="k-jabatan"></td><td><input class="k-jam" placeholder="16.00–19.00"></td>' +
      '<td><button class="btn kecil merah k-hapus">×</button></td>';
    tr.querySelector(".k-hapus").addEventListener("click", function () { tr.parentNode.removeChild(tr); });
    $("pk-body").appendChild(tr);
  }

  // ============ B3. SPKL ============
  function dokSpkl(d) {
    var s = d.spkl, det = d.detail || [], peg = d.pegawai || {};
    var kolektif = (s.sifat === "Kolektif") || det.length > 1;
    var trs = "";
    for (var i = 0; i < det.length; i++) {
      var dt = det[i];
      var pg = peg[String(dt.idPegawai)] || {};
      trs += '<tr><td class="pusat">' + (i + 1) + '</td>' +
        '<td>' + U.esc(dt.nama || dt.idPegawai) + '<br><span style="font-size:9pt">' + U.esc(pg.nip || "") + '</span></td>' +
        '<td>' + U.esc(pg.jabatan || "") + '</td>' +
        '<td class="pusat">' + U.esc(U.tglPanjang(dt.tanggal)) + '</td>' +
        '<td class="pusat">' + U.esc(dt.rencanaMulai) + '–' + U.esc(dt.rencanaSelesai) + (dt.hariLibur ? '<br><span style="font-size:8pt">(hari libur)</span>' : '') + '</td>' +
        '<td>' + U.esc(dt.alasan || s.uraian) + '</td></tr>';
    }
    var h = '<div class="lembar">' + kop() +
      '<h2 class="judul-dok">SURAT PERINTAH KERJA LEMBUR' + (kolektif ? ' (KOLEKTIF)' : '') + '</h2>' +
      '<div class="nomor-dok">Nomor: ' + U.esc(s.noSpkl) + '</div>' +
      '<p style="margin-top:12px"><b>Dasar:</b> Kebutuhan penyelesaian pekerjaan — ' + U.esc(s.uraian || "-") + '.</p>' +
      '<p style="margin-top:8px">Memberi perintah kepada pegawai berikut untuk melaksanakan kerja lembur:</p>' +
      '<table class="kotak"><thead><tr><th>No</th><th>Nama / NIP</th><th>Jabatan</th><th>Tanggal</th><th>Jam Rencana</th><th>Uraian Tugas</th></tr></thead><tbody>' +
      (trs || '<tr><td colspan="6" class="pusat">—</td></tr>') + '</tbody></table>' +
      '<p style="margin-top:12px">Demikian surat perintah ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.</p>' +
      blokTtdSatu("Direktur", d.namaDirektur, d.nipDirektur, s.tanggalSpkl) +
      '</div>';
    tampilCetak(h, false);
  }

  // ============ B4. LAPORAN KEGIATAN + FOTO ============
  function dokLaporan(d) {
    var sesi = pasangkanAbsen(d.absen || [], d.foto || {});
    var peg = d.pegawai || {};
    var namaPpk = state.pengaturan.namaPpk, nipPpk = state.pengaturan.nipPpk;

    // Surat pengantar.
    var pengantar = '<div class="lembar">' + kop() +
      '<div style="margin-top:10px">' + U.esc(tglSorong()) + '</div>' +
      '<table style="width:100%;border:none;margin-top:6px"><tr>' +
      '<td style="border:none;width:60%;vertical-align:top">Nomor&nbsp;: ……………………<br>Lampiran&nbsp;: 1 (satu) berkas<br>Hal&nbsp;: Laporan Kegiatan Lembur</td>' +
      '<td style="border:none;vertical-align:top">Kepada Yth.<br>Kepala Sub Bagian Administrasi Umum<br>di Tempat</td></tr></table>' +
      '<p style="margin-top:16px">Dengan hormat, bersama ini kami sampaikan laporan pelaksanaan kegiatan lembur ' +
      'berdasarkan SPKL Nomor <b>' + U.esc(d.spkl.noSpkl) + '</b> beserta lampiran dokumentasi foto kegiatan. ' +
      'Mohon dapat digunakan sebagai bahan verifikasi dan proses pembayaran uang lembur sesuai ketentuan.</p>' +
      '<p style="margin-top:8px">Demikian disampaikan, atas perhatiannya diucapkan terima kasih.</p>' +
      blokTtdSatu("Pejabat Pembuat Komitmen", namaPpk, nipPpk) +
      '<div class="putus"></div></div>';

    // Laporan tabel realisasi.
    var trs = "";
    for (var i = 0; i < sesi.length; i++) {
      var s = sesi[i];
      var pg = peg[String(s.idPegawai)] || {};
      trs += '<tr><td class="pusat">' + (i + 1) + '</td>' +
        '<td>' + U.esc(s.nama || pg.nama) + '</td>' +
        '<td class="pusat">' + U.esc(U.tglPanjang(s.tanggalLembur)) + '</td>' +
        '<td class="pusat">' + U.esc(s.jamMulai || "—") + '–' + U.esc(s.jamSelesai || "—") + '</td>' +
        '<td>' + U.esc(s.hasilKerja || "") + '</td>' +
        '<td class="pusat">' + (s.verifikasi === "OK" ? "✓" : "") + '</td></tr>';
    }
    var laporan = '<div class="lembar">' + kop() +
      '<h2 class="judul-dok">LAPORAN KEGIATAN LEMBUR</h2>' +
      '<div class="nomor-dok">SPKL Nomor: ' + U.esc(d.spkl.noSpkl) + '</div>' +
      '<table class="kotak"><thead><tr><th>No</th><th>Nama</th><th>Tanggal</th><th>Jam Realisasi</th><th>Hasil Kerja</th><th>Verif.</th></tr></thead><tbody>' +
      (trs || '<tr><td colspan="6" class="pusat">Belum ada realisasi absen.</td></tr>') + '</tbody></table>';

    // Lampiran foto.
    var fotoHtml = '';
    for (var j = 0; j < sesi.length; j++) {
      var se = sesi[j];
      if (se.fotoMulai) fotoHtml += fotoItem(se.fotoMulai, (se.nama || "") + " — Mulai", se.tanggalLembur, se.jamMulai);
      if (se.fotoSelesai) fotoHtml += fotoItem(se.fotoSelesai, (se.nama || "") + " — Selesai", se.tanggalLembur, se.jamSelesai);
    }
    if (fotoHtml) {
      laporan += '<h3 style="margin-top:18px">Lampiran: Dokumentasi Foto Tagging</h3><div class="foto-grid">' + fotoHtml + '</div>';
    }
    laporan += blokTtdSatu("Pejabat Pembuat Komitmen", namaPpk, nipPpk) + '</div>';

    tampilCetak(pengantar + laporan, false);
  }
  function fotoItem(url, judul, tanggal, jam) {
    return '<div class="foto-item"><img src="' + U.esc(url) + '" alt="foto" loading="lazy">' +
      '<div>' + U.esc(judul) + '<br>' + U.esc(U.tglPanjang(tanggal)) + ' ' + U.esc(jam || "") + '</div></div>';
  }

  // ============ B5. DAFTAR HADIR ============
  function dokHadir(d) {
    var sesi = pasangkanAbsen(d.absen || [], d.foto || {});
    var trs = "";
    for (var i = 0; i < sesi.length; i++) {
      var s = sesi[i];
      trs += '<tr><td class="pusat">' + (i + 1) + '</td>' +
        '<td>' + U.esc(s.nama) + '</td>' +
        '<td class="pusat">' + U.esc(U.tglPanjang(s.tanggalLembur)) + '</td>' +
        '<td class="pusat">' + U.esc(s.jamMulai || "") + '</td><td style="width:70px"></td>' +
        '<td class="pusat">' + U.esc(s.jamSelesai || "") + '</td><td style="width:70px"></td></tr>';
    }
    var h = '<div class="lembar">' + kop() +
      '<h2 class="judul-dok">DAFTAR HADIR LEMBUR</h2>' +
      '<div class="nomor-dok">SPKL Nomor: ' + U.esc(d.spkl.noSpkl) + '</div>' +
      '<table class="kotak"><thead><tr><th>No</th><th>Nama</th><th>Tanggal</th><th>Jam Mulai</th><th>Paraf</th><th>Jam Selesai</th><th>Paraf</th></tr></thead><tbody>' +
      (trs || '<tr><td colspan="7" class="pusat">Belum ada realisasi absen.</td></tr>') + '</tbody></table>' +
      blokTtdSatu("Pejabat Pembuat Komitmen", state.pengaturan.namaPpk, state.pengaturan.nipPpk) +
      '</div>';
    tampilCetak(h, false);
  }

  // ============ PASANGKAN ABSEN -> SESI ============
  // foto: peta {"idPegawai|tanggalLembur|Jenis" -> url} dari dataDokumen.
  function pasangkanAbsen(absen, foto) {
    foto = foto || {};
    var grup = {};
    for (var i = 0; i < absen.length; i++) {
      var a = absen[i];
      var key = a.idPegawai + "||" + a.tanggalLembur;
      if (!grup[key]) grup[key] = { idPegawai: a.idPegawai, nama: a.nama, tanggalLembur: a.tanggalLembur, jamMulai: "", jamSelesai: "", hasilKerja: "", fotoMulai: "", fotoSelesai: "", verifikasi: "" };
      var g = grup[key];
      if (a.jenis === "Mulai") { g.jamMulai = U.jam5(a.jam); g.fotoMulai = foto[a.idPegawai + "|" + a.tanggalLembur + "|Mulai"] || ""; }
      if (a.jenis === "Selesai") { g.jamSelesai = U.jam5(a.jam); g.fotoSelesai = foto[a.idPegawai + "|" + a.tanggalLembur + "|Selesai"] || ""; g.hasilKerja = a.hasilKerja; g.verifikasi = a.verifikasi; }
    }
    var arr = [];
    for (var k in grup) if (grup.hasOwnProperty(k)) arr.push(grup[k]);
    arr.sort(function (a, b) {
      if (a.tanggalLembur !== b.tanggalLembur) return a.tanggalLembur < b.tanggalLembur ? -1 : 1;
      return (a.nama || "") < (b.nama || "") ? -1 : 1;
    });
    return arr;
  }

  // ============ POTONGAN HTML ============
  function inp(id, label, tipe) {
    return '<div><label>' + U.esc(label) + '</label><input id="' + id + '" type="' + (tipe || "text") + '"></div>';
  }
  function ambil(ids) {
    var v = {};
    for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); v[ids[i]] = el ? el.value.trim() : ""; }
    return v;
  }
  function idBaris(label, nilai) {
    return '<div class="baris-identitas"><div>' + U.esc(label) + '</div><div>:</div><div>' + U.esc(nilai || "……………………") + '</div></div>';
  }
  function blokTtdSatu(jabatan, nama, nip, tanggal) {
    return '<div class="ttd-grid"><div class="ttd">&nbsp;</div><div class="ttd kanan">' +
      U.esc(tglSorong(tanggal)) + '<br>' + U.esc(jabatan) +
      '<div class="ruang"></div><b>' + U.esc(nama || "……………………………") + '</b><br>NIP. ' + U.esc(nip || "…………………") +
      '</div></div>';
  }
  function blokTtdTiga(atasan, kepeg, pemohon, tanggal, jabPemohon) {
    return '<div class="ttd-grid" style="margin-top:24px">' +
      '<div class="ttd">Menyetujui,<br>Atasan Langsung<div class="ruang"></div><b>' + U.esc(atasan || "……………………") + '</b></div>' +
      '<div class="ttd kanan">' + U.esc(tglSorong(tanggal)) + '<br>' + U.esc(jabPemohon || "Pemohon") +
      '<div class="ruang"></div><b>' + U.esc(pemohon || "……………………") + '</b></div>' +
      '</div>' +
      '<div class="ttd-grid" style="margin-top:6px"><div class="ttd">Mengetahui,<br>Kepegawaian<div class="ruang"></div><b>' + U.esc(kepeg || "……………………") + '</b></div><div class="ttd"></div></div>';
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("btn-login").addEventListener("click", login);
    $("a-pw").addEventListener("keydown", function (e) { if (e.key === "Enter") login(); });
    $("btn-cetak").addEventListener("click", function () { window.print(); });
    $("btn-tutup").addEventListener("click", tutup);
    var btns = document.querySelectorAll("[data-dok]");
    for (var i = 0; i < btns.length; i++) btns[i].addEventListener("click", function () { pilihDokumen(this.getAttribute("data-dok")); });
    init();
  });
})();
