/**
 * Panel admin (admin.html) — beranda, SPKL, pegawai, tarif, perangkat, pengaturan.
 */
(function () {
  "use strict";

  var U = window.Util, API = window.API;
  var $ = function (id) { return document.getElementById(id); };
  var KEY_PW = "lembur_admin_pw", KEY_EMAIL = "lembur_admin_email";

  var state = {
    pegawai: [], tarif: [], areaKerja: [], aturan: {}, pengaturan: {},
    perangkat: [], spkl: [], detail: [], editSpkl: null
  };

  // ---------- Auth ----------
  function creds() {
    var pw = "", email = "";
    try { pw = sessionStorage.getItem(KEY_PW) || ""; email = sessionStorage.getItem(KEY_EMAIL) || ""; } catch (e) {}
    return { email: email, password: pw };
  }
  function apost(action, extra) {
    var c = creds();
    var payload = extra || {};
    payload.email = c.email; payload.password = c.password;
    return API.post(action, payload);
  }
  function banner(el, tipe, teks) {
    if (typeof el === "string") el = $(el);
    el.innerHTML = teks ? '<div class="banner ' + tipe + '">' + U.esc(teks) + "</div>" : "";
  }

  function login() {
    var email = $("in-email").value.trim();
    var pw = $("in-pw").value;
    if (!pw) { banner("login-pesan", "error", "Isi password."); return; }
    var btn = $("btn-login"); btn.disabled = true; btn.textContent = "Masuk…";
    API.post("adminLogin", { email: email, password: pw }).then(function (res) {
      if (res && res.ok !== false) {
        try {
          sessionStorage.setItem(KEY_PW, pw);
          sessionStorage.setItem(KEY_EMAIL, email);
          localStorage.setItem(CONFIG.KEY_ADMIN_DEVICE, "1");
        } catch (e) {}
        masukShell();
      } else {
        banner("login-pesan", "error", (res && res.pesan) || "Login gagal.");
      }
    }).catch(function (err) {
      banner("login-pesan", "error", err.message || "Login gagal.");
    }).finally(function () {
      btn.disabled = false; btn.textContent = "Masuk";
    });
  }

  function logout() {
    try { sessionStorage.removeItem(KEY_PW); sessionStorage.removeItem(KEY_EMAIL); } catch (e) {}
    location.reload();
  }

  function masukShell() {
    $("login-latar").classList.add("hidden");
    $("shell").classList.remove("hidden");
    muatSemua();
  }

  // ---------- Muat data ----------
  function muatSemua() {
    apost("adminData", {}).then(function (res) {
      if (!res || res.ok === false) {
        // adminData hanya gagal bila email/password admin salah -> kembali ke login.
        logout(); return;
      }
      state.pegawai = res.pegawai || [];
      state.tarif = res.tarif || [];
      state.areaKerja = res.areaKerja || [];
      state.aturan = res.aturan || {};
      state.pengaturan = res.pengaturan || {};
      state.perangkat = res.perangkat || [];
      $("info-instansi").textContent = state.pengaturan.namaInstansi || "";
      renderPegawai(); renderTarif(); renderArea(); renderPerangkat(); isiPengaturan();
      muatSpkl();
    }).catch(function (err) {
      banner("kpi-grid", "error", err.message || "Gagal memuat data.");
    });
  }

  function muatSpkl() {
    apost("adminSpkl", {}).then(function (res) {
      if (!res || res.ok === false) return;
      state.spkl = res.spkl || [];
      state.detail = res.detail || [];
      renderSpkl();
      renderBeranda();
    });
  }

  // ---------- Menu ----------
  function pilihMenu(menu) {
    var btns = document.querySelectorAll(".sidebar nav button[data-menu]");
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("aktif", btns[i].getAttribute("data-menu") === menu);
    var panels = document.querySelectorAll("section[data-panel]");
    for (var j = 0; j < panels.length; j++) panels[j].classList.toggle("hidden", panels[j].getAttribute("data-panel") !== menu);
  }

  // ---------- Beranda ----------
  function renderBeranda() {
    apost("rekapLembur", { adminPassword: creds().password }).then(function (res) {
      var data = (res && res.data) || [];
      var hariIni = new Date();
      var tglIni = fmtTglLokal(hariIni);
      var bulanIni = tglIni.substring(0, 7);

      // Sesi berjalan hari ini = Mulai tanpa Selesai pada tanggalLembur hari ini.
      var mulaiSet = {}, selesaiSet = {}, belumVerif = 0;
      for (var i = 0; i < data.length; i++) {
        var d = data[i];
        var key = d.idPegawai + "||" + d.noSpkl + "||" + d.tanggalLembur;
        if (d.jenis === "Mulai") mulaiSet[key] = d;
        if (d.jenis === "Selesai") {
          selesaiSet[key] = d;
          if (d.tanggalLembur.substring(0, 7) === bulanIni && d.verifikasi !== "OK") belumVerif++;
        }
      }
      var berjalan = 0;
      for (var k in mulaiSet) if (mulaiSet.hasOwnProperty(k) && !selesaiSet[k]) berjalan++;

      var spklAktif = 0;
      for (var s = 0; s < state.spkl.length; s++) if (state.spkl[s].status === "aktif") spklAktif++;
      var pending = 0;
      for (var p = 0; p < state.perangkat.length; p++) if (state.perangkat[p].status === "pending") pending++;

      $("kpi-grid").innerHTML =
        kpi("biru", spklAktif, "SPKL Aktif") +
        kpi("amber", berjalan, "Sesi Lembur Berjalan") +
        kpi("hijau", belumVerif, "Sesi Belum Diverifikasi (bln ini)") +
        kpi("amber", pending, "Perangkat Menunggu");
    });
  }
  function kpi(warna, angka, label) {
    return '<div class="kpi ' + warna + '"><div class="angka">' + angka + '</div><div class="label">' + U.esc(label) + '</div></div>';
  }

  // ---------- Pegawai ----------
  function namaPegawai(id) {
    for (var i = 0; i < state.pegawai.length; i++) if (String(state.pegawai[i].id) === String(id)) return state.pegawai[i].nama;
    return id;
  }
  function renderPegawai() {
    var h = '<table class="data"><thead><tr><th>ID</th><th>Nama</th><th>NIP</th><th>Jenis</th><th>Gol</th><th>Jabatan</th><th>Unit</th><th>Area</th><th>Status</th><th></th></tr></thead><tbody>';
    if (!state.pegawai.length) h += '<tr><td colspan="10" class="muted">Belum ada pegawai.</td></tr>';
    for (var i = 0; i < state.pegawai.length; i++) {
      var p = state.pegawai[i];
      h += '<tr><td>' + U.esc(p.id) + '</td><td>' + U.esc(p.nama) + '</td><td>' + U.esc(p.nip) +
        '</td><td>' + U.esc(p.jenis) + '</td><td>' + U.esc(p.golongan) + '</td><td>' + U.esc(p.jabatan) +
        '</td><td>' + U.esc(p.unit) + '</td><td>' + U.esc(p.area || "Kampus") +
        '</td><td>' + (p.aktif ? '<span class="badge aktif">Aktif</span>' : '<span class="badge blokir">Nonaktif</span>') +
        '</td><td><button class="btn kecil garis" data-edit-peg="' + U.esc(p.id) + '">Edit</button></td></tr>';
    }
    h += "</tbody></table>";
    $("pegawai-tabel").innerHTML = h;
    var btns = $("pegawai-tabel").querySelectorAll("[data-edit-peg]");
    for (var b = 0; b < btns.length; b++) btns[b].addEventListener("click", function () { formPegawai(this.getAttribute("data-edit-peg")); });
  }
  function formPegawai(id) {
    var p = null;
    if (id) for (var i = 0; i < state.pegawai.length; i++) if (String(state.pegawai[i].id) === String(id)) p = state.pegawai[i];
    $("pegawai-form-judul").textContent = p ? "Edit Pegawai" : "Tambah Pegawai";
    $("p-id").value = p ? p.id : "";
    $("p-id").disabled = !!p;
    $("p-nama").value = p ? p.nama : "";
    $("p-nip").value = p ? p.nip : "";
    $("p-jenis").value = p ? p.jenis : "PNS";
    $("p-golongan").value = p ? p.golongan : "";
    $("p-jabatan").value = p ? p.jabatan : "";
    $("p-unit").value = p ? p.unit : "";
    $("p-area").innerHTML = opsiArea(p ? (p.area || "Kampus") : "Kampus");
    $("p-aktif").checked = p ? p.aktif : true;
    banner("pegawai-form-pesan", "info", "");
    $("pegawai-form-latar").classList.remove("hidden");
  }
  function simpanPegawai() {
    var id = $("p-id").value.trim();
    if (!id || !$("p-nama").value.trim()) { banner("pegawai-form-pesan", "error", "ID dan Nama wajib."); return; }
    var payload = {
      id: id, nama: $("p-nama").value.trim(), nip: $("p-nip").value.trim(),
      jenis: $("p-jenis").value, golongan: $("p-golongan").value.trim(),
      jabatan: $("p-jabatan").value.trim(), unit: $("p-unit").value.trim(),
      area: $("p-area").value || "Kampus",
      aktif: $("p-aktif").checked
    };
    var btn = $("btn-pegawai-simpan"); btn.disabled = true; btn.textContent = "Menyimpan…";
    apost("simpanPegawai", payload).then(function (res) {
      if (res && res.ok !== false) { $("pegawai-form-latar").classList.add("hidden"); muatSemua(); banner("pegawai-pesan", "sukses", res.pesan || "Tersimpan."); }
      else banner("pegawai-form-pesan", "error", (res && res.pesan) || "Gagal.");
    }).catch(function (e) { banner("pegawai-form-pesan", "error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Simpan"; });
  }

  // ---------- Tarif ----------
  function renderTarif() {
    var body = $("tarif-body");
    body.innerHTML = "";
    for (var i = 0; i < state.tarif.length; i++) barisTarif(state.tarif[i]);
    if (!state.tarif.length) barisTarif({});
  }
  function barisTarif(t) {
    var tr = document.createElement("tr");
    tr.innerHTML =
      '<td><input class="t-kode" value="' + U.esc(t.kode || "") + '" style="min-width:80px"></td>' +
      '<td><input class="t-jenis" value="' + U.esc(t.jenis || "") + '" style="min-width:70px"></td>' +
      '<td><input class="t-gol" value="' + U.esc(t.golongan || "") + '" style="min-width:60px"></td>' +
      '<td><input class="t-kerja angka" type="number" value="' + (t.tarifKerja || 0) + '"></td>' +
      '<td><input class="t-libur angka" type="number" value="' + (t.tarifLibur || 0) + '"></td>' +
      '<td><input class="t-makan angka" type="number" value="' + (t.uangMakan || 0) + '"></td>' +
      '<td><input class="t-pph angka" type="number" value="' + (t.pph || 0) + '" style="max-width:70px"></td>' +
      '<td><input class="t-ket" value="' + U.esc(t.keterangan || "") + '"></td>' +
      '<td><button class="btn kecil merah t-hapus">×</button></td>';
    tr.querySelector(".t-hapus").addEventListener("click", function () { tr.parentNode.removeChild(tr); });
    $("tarif-body").appendChild(tr);
  }
  function simpanTarif() {
    var rows = $("tarif-body").querySelectorAll("tr");
    var baris = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var kode = r.querySelector(".t-kode").value.trim();
      var jenis = r.querySelector(".t-jenis").value.trim();
      if (!kode && !jenis) continue;
      baris.push({
        kode: kode, jenis: jenis, golongan: r.querySelector(".t-gol").value.trim(),
        tarifKerja: Number(r.querySelector(".t-kerja").value) || 0,
        tarifLibur: Number(r.querySelector(".t-libur").value) || 0,
        uangMakan: Number(r.querySelector(".t-makan").value) || 0,
        pph: Number(r.querySelector(".t-pph").value) || 0,
        keterangan: r.querySelector(".t-ket").value.trim()
      });
    }
    var btn = $("btn-tarif-simpan"); btn.disabled = true; btn.textContent = "Menyimpan…";
    apost("simpanTarif", { baris: baris }).then(function (res) {
      banner("tarif-pesan", res && res.ok !== false ? "sukses" : "error", (res && res.pesan) || "Selesai.");
      if (res && res.ok !== false) muatSemua();
    }).catch(function (e) { banner("tarif-pesan", "error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Simpan Semua"; });
  }

  // ---------- Area Kerja ----------
  function renderArea() {
    var body = $("area-body");
    body.innerHTML = "";
    for (var i = 0; i < state.areaKerja.length; i++) barisArea(state.areaKerja[i]);
    if (!state.areaKerja.length) barisArea({});
  }
  function barisArea(a) {
    a = a || {};
    var tipe = a.tipe || "poligon";
    var tr = document.createElement("tr");
    tr.innerHTML =
      '<td><input class="a-nama" value="' + U.esc(a.nama || "") + '" style="min-width:100px"></td>' +
      '<td><select class="a-tipe"><option value="poligon"' + (tipe === "poligon" ? " selected" : "") + '>poligon</option>' +
      '<option value="lingkaran"' + (tipe === "lingkaran" ? " selected" : "") + '>lingkaran</option></select></td>' +
      '<td><textarea class="a-koord" rows="2" style="min-width:240px" placeholder="lat,lng atau lat,lng;lat,lng;…">' + U.esc(a.koordinat || "") + '</textarea></td>' +
      '<td><input class="a-radius angka" type="number" value="' + (a.radius || "") + '" style="max-width:80px"></td>' +
      '<td class="pusat"><input class="a-aktif" type="checkbox"' + (a.aktif === false ? "" : " checked") + '></td>' +
      '<td><button class="btn kecil merah a-hapus">×</button></td>';
    tr.querySelector(".a-hapus").addEventListener("click", function () { tr.parentNode.removeChild(tr); });
    $("area-body").appendChild(tr);
  }
  function simpanAreaSemua() {
    var rows = $("area-body").querySelectorAll("tr");
    var baris = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var nama = r.querySelector(".a-nama").value.trim();
      if (!nama) continue;
      baris.push({
        nama: nama, tipe: r.querySelector(".a-tipe").value,
        koordinat: r.querySelector(".a-koord").value.trim(),
        radius: Number(r.querySelector(".a-radius").value) || 0,
        aktif: r.querySelector(".a-aktif").checked
      });
    }
    if (!baris.length) { banner("area-pesan", "error", "Tambah minimal 1 area."); return; }
    var btn = $("btn-area-simpan"); btn.disabled = true; btn.textContent = "Menyimpan…";
    apost("simpanArea", { baris: baris }).then(function (res) {
      banner("area-pesan", res && res.ok !== false ? "sukses" : "error", (res && res.pesan) || "Selesai.");
      if (res && res.ok !== false) muatSemua();
    }).catch(function (e) { banner("area-pesan", "error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Simpan Semua"; });
  }
  function opsiArea(terpilih) {
    var o = "", found = false;
    for (var i = 0; i < state.areaKerja.length; i++) {
      var nm = state.areaKerja[i].nama;
      o += '<option value="' + U.esc(nm) + '"' + (nm === terpilih ? " selected" : "") + '>' + U.esc(nm) + '</option>';
      if (nm === terpilih) found = true;
    }
    if (!state.areaKerja.length) return '<option value="Kampus">Kampus</option>';
    if (terpilih && !found) o = '<option value="' + U.esc(terpilih) + '" selected>' + U.esc(terpilih) + '</option>' + o;
    return o;
  }

  // ---------- Perangkat ----------
  function renderPerangkat() {
    var h = '<table class="data"><thead><tr><th>Nama</th><th>ID Pegawai</th><th>Status</th><th>Daftar</th><th>Aksi</th></tr></thead><tbody>';
    if (!state.perangkat.length) h += '<tr><td colspan="5" class="muted">Belum ada perangkat.</td></tr>';
    for (var i = 0; i < state.perangkat.length; i++) {
      var p = state.perangkat[i];
      var badge = p.status === "disetujui" ? '<span class="badge aktif">Disetujui</span>' :
        p.status === "pending" ? '<span class="badge pending">Menunggu</span>' :
          '<span class="badge blokir">Diblokir</span>';
      var aksi = '<div class="aksi-btn">';
      if (p.status !== "disetujui") aksi += '<button class="btn kecil hijau" data-dev="' + U.esc(p.deviceId) + '" data-aksi="disetujui">Setujui</button>';
      if (p.status !== "diblokir") aksi += '<button class="btn kecil amber" data-dev="' + U.esc(p.deviceId) + '" data-aksi="diblokir">Blokir</button>';
      aksi += '<button class="btn kecil merah" data-dev="' + U.esc(p.deviceId) + '" data-aksi="hapus">Hapus</button></div>';
      h += '<tr><td>' + U.esc(p.nama) + '</td><td>' + U.esc(p.pegawaiId) + '</td><td>' + badge + '</td><td>' + U.esc(p.didaftarkan) + '</td><td>' + aksi + '</td></tr>';
    }
    h += "</tbody></table>";
    $("perangkat-tabel").innerHTML = h;
    var btns = $("perangkat-tabel").querySelectorAll("[data-aksi]");
    for (var b = 0; b < btns.length; b++) btns[b].addEventListener("click", function () {
      aksiPerangkat(this.getAttribute("data-dev"), this.getAttribute("data-aksi"));
    });
  }
  function aksiPerangkat(deviceId, aksi) {
    if (aksi === "hapus") {
      if (!window.confirm("Hapus perangkat ini?")) return;
      apost("hapusPerangkat", { deviceId: deviceId }).then(function (res) {
        banner("perangkat-pesan", res && res.ok !== false ? "sukses" : "error", (res && res.pesan) || ""); muatSemua();
      });
    } else {
      apost("setStatusPerangkat", { deviceId: deviceId, statusBaru: aksi }).then(function (res) {
        banner("perangkat-pesan", res && res.ok !== false ? "sukses" : "error", (res && res.pesan) || ""); muatSemua();
      });
    }
  }

  // ---------- SPKL ----------
  function renderSpkl() {
    var jumlahDetail = {};
    for (var d = 0; d < state.detail.length; d++) jumlahDetail[state.detail[d].noSpkl] = (jumlahDetail[state.detail[d].noSpkl] || 0) + 1;
    var h = '<table class="data"><thead><tr><th>No. SPKL</th><th>Tanggal</th><th>Sifat</th><th>Uraian</th><th>Pegawai</th><th>Status</th><th>Aksi</th></tr></thead><tbody>';
    if (!state.spkl.length) h += '<tr><td colspan="7" class="muted">Belum ada SPKL.</td></tr>';
    for (var i = 0; i < state.spkl.length; i++) {
      var s = state.spkl[i];
      var badge = s.status === "aktif" ? '<span class="badge aktif">Aktif</span>' :
        s.status === "batal" ? '<span class="badge batal">Batal</span>' : '<span class="badge selesai-status">Selesai</span>';
      var aksi = '<div class="aksi-btn">' +
        '<button class="btn kecil garis" data-edit-spkl="' + U.esc(s.noSpkl) + '">Edit</button>' +
        (s.status === "aktif" ? '<button class="btn kecil abu" data-status-spkl="selesai" data-no="' + U.esc(s.noSpkl) + '">Selesai</button>' : '') +
        (s.status !== "batal" ? '<button class="btn kecil merah" data-status-spkl="batal" data-no="' + U.esc(s.noSpkl) + '">Batal</button>' : '') +
        (s.status !== "aktif" ? '<button class="btn kecil hijau" data-status-spkl="aktif" data-no="' + U.esc(s.noSpkl) + '">Aktifkan</button>' : '') +
        '</div>';
      h += '<tr><td>' + U.esc(s.noSpkl) + '</td><td>' + U.esc(U.tglPanjang(s.tanggalSpkl)) + '</td><td>' + U.esc(s.sifat) +
        '</td><td>' + U.esc(s.uraian) + '</td><td class="pusat">' + (jumlahDetail[s.noSpkl] || 0) + '</td><td>' + badge + '</td><td>' + aksi + '</td></tr>';
    }
    h += "</tbody></table>";
    $("spkl-tabel").innerHTML = h;
    var eb = $("spkl-tabel").querySelectorAll("[data-edit-spkl]");
    for (var a = 0; a < eb.length; a++) eb[a].addEventListener("click", function () { formSpkl(this.getAttribute("data-edit-spkl")); });
    var sb = $("spkl-tabel").querySelectorAll("[data-status-spkl]");
    for (var c = 0; c < sb.length; c++) sb[c].addEventListener("click", function () {
      ubahStatusSpkl(this.getAttribute("data-no"), this.getAttribute("data-status-spkl"));
    });
  }

  function ubahStatusSpkl(no, status) {
    var pesan = status === "batal" ? "Batalkan SPKL " + no + "?" : status === "selesai" ? "Tandai SPKL " + no + " selesai?" : "Aktifkan kembali SPKL " + no + "?";
    if (!window.confirm(pesan)) return;
    apost("setStatusSpkl", { noSpkl: no, statusBaru: status }).then(function (res) {
      banner("spkl-pesan", res && res.ok !== false ? "sukses" : "error", (res && res.pesan) || ""); muatSpkl();
    });
  }

  function opsiPegawai(terpilih) {
    var o = '<option value="">— pilih —</option>';
    for (var i = 0; i < state.pegawai.length; i++) {
      var p = state.pegawai[i];
      if (!p.aktif && String(p.id) !== String(terpilih)) continue;
      o += '<option value="' + U.esc(p.id) + '"' + (String(p.id) === String(terpilih) ? " selected" : "") + '>' + U.esc(p.nama) + '</option>';
    }
    return o;
  }
  function tambahBarisDetail(d) {
    d = d || {};
    var tr = document.createElement("tr");
    tr.innerHTML =
      '<td><select class="d-peg" style="min-width:130px">' + opsiPegawai(d.idPegawai) + '</select></td>' +
      '<td><input class="d-tgl" type="date" value="' + U.esc(d.tanggal || "") + '"></td>' +
      '<td><input class="d-mulai" type="time" value="' + U.esc(d.rencanaMulai || "") + '"></td>' +
      '<td><input class="d-selesai" type="time" value="' + U.esc(d.rencanaSelesai || "") + '"></td>' +
      '<td class="pusat"><input class="d-libur" type="checkbox"' + (d.hariLibur ? " checked" : "") + '></td>' +
      '<td><input class="d-alasan" value="' + U.esc(d.alasan || "") + '" style="min-width:120px"></td>' +
      '<td><button class="btn kecil merah d-hapus">×</button></td>';
    tr.querySelector(".d-hapus").addEventListener("click", function () { tr.parentNode.removeChild(tr); });
    // Auto-centang hari libur bila tanggal jatuh Sabtu/Minggu.
    var inpTgl = tr.querySelector(".d-tgl");
    inpTgl.addEventListener("change", function () {
      tr.querySelector(".d-libur").checked = U.akhirPekan(this.value);
    });
    $("detail-body").appendChild(tr);
  }

  function formSpkl(no) {
    state.editSpkl = no || null;
    var s = null;
    if (no) for (var i = 0; i < state.spkl.length; i++) if (state.spkl[i].noSpkl === no) s = state.spkl[i];
    $("spkl-form-judul").textContent = s ? "Edit SPKL" : "Buat SPKL";
    $("f-noSpkl").value = s ? s.noSpkl : "";
    $("f-noSpkl").disabled = !!s;
    $("f-tanggalSpkl").value = s ? s.tanggalSpkl : fmtTglLokal(new Date());
    $("f-sifat").value = s ? s.sifat : "Individu";
    $("f-pemberi").value = s ? s.pemberiPerintah : (state.pengaturan.namaDirektur || "");
    $("f-uraian").value = s ? s.uraian : "";
    $("detail-body").innerHTML = "";
    if (no) {
      var ada = false;
      for (var j = 0; j < state.detail.length; j++) if (state.detail[j].noSpkl === no) { tambahBarisDetail(state.detail[j]); ada = true; }
      if (!ada) tambahBarisDetail({});
    } else {
      tambahBarisDetail({});
    }
    isiGenPegawai();
    $("g-bulan").value = U.bulanIni();
    banner("spkl-form-pesan", "info", "");
    $("spkl-form-latar").classList.remove("hidden");
  }

  // ---------- Generator jadwal jaga malam (frontend saja) ----------
  function isiGenPegawai() {
    var o = "";
    for (var i = 0; i < state.pegawai.length; i++) {
      var p = state.pegawai[i];
      if (!p.aktif) continue;
      o += '<option value="' + U.esc(p.id) + '">' + U.esc(p.nama) + (p.area ? " [" + U.esc(p.area) + "]" : "") + '</option>';
    }
    $("g-pegawai").innerHTML = o || '<option value="">(belum ada pegawai aktif)</option>';
  }
  function dua(n) { return n < 10 ? "0" + n : "" + n; }
  function generateJadwal() {
    var bulan = $("g-bulan").value;
    if (!bulan) { genPesan("Pilih bulan dulu.", true); return; }
    var sel = $("g-pegawai"), terpilih = [];
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].selected && sel.options[i].value) terpilih.push(sel.options[i].value);
    if (!terpilih.length) { genPesan("Pilih minimal 1 pegawai jaga (klik nama; Ctrl untuk banyak).", true); return; }
    var mulai = $("g-mulai").value, selesai = $("g-selesai").value;
    if (!mulai || !selesai) { genPesan("Isi jam mulai & selesai.", true); return; }
    var pola = $("g-pola").value;
    var per = Math.max(1, parseInt($("g-per").value, 10) || 1);
    var filterHari = $("g-hari").value;
    var alasan = $("g-alasan").value.trim() || "Jaga malam";

    var pb = bulan.split("-"), thn = parseInt(pb[0], 10), bln = parseInt(pb[1], 10);
    var jmlHari = new Date(thn, bln, 0).getDate();
    if ($("g-timpa").checked) $("detail-body").innerHTML = "";

    var rot = 0, jumlah = 0;
    for (var d = 1; d <= jmlHari; d++) {
      var tgl = thn + "-" + dua(bln) + "-" + dua(d);
      var dow = new Date(thn, bln - 1, d).getDay();
      var akhirPekan = (dow === 0 || dow === 6);
      if (filterHari === "kerja" && akhirPekan) continue;
      if (filterHari === "pekan" && !akhirPekan) continue;
      var orang = [];
      if (pola === "semua") orang = terpilih.slice();
      else for (var k = 0; k < per && k < terpilih.length; k++) { orang.push(terpilih[rot % terpilih.length]); rot++; }
      for (var o = 0; o < orang.length; o++) {
        tambahBarisDetail({ idPegawai: orang[o], tanggal: tgl, rencanaMulai: mulai, rencanaSelesai: selesai, hariLibur: akhirPekan, alasan: alasan });
        jumlah++;
      }
    }
    genPesan(jumlah + " baris jadwal ditambahkan ke tabel. Periksa lalu Simpan SPKL.", false);
  }
  function genPesan(teks, err) {
    var el = $("gen-pesan");
    el.style.color = err ? "var(--merah)" : "var(--hijau-tua)";
    el.textContent = " " + teks;
  }

  function simpanSpkl() {
    var no = $("f-noSpkl").value.trim();
    if (!no) { banner("spkl-form-pesan", "error", "Nomor SPKL wajib."); return; }
    var rows = $("detail-body").querySelectorAll("tr");
    var detail = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var idp = r.querySelector(".d-peg").value;
      var tgl = r.querySelector(".d-tgl").value;
      if (!idp || !tgl) continue;
      detail.push({
        idPegawai: idp, tanggal: tgl,
        rencanaMulai: r.querySelector(".d-mulai").value,
        rencanaSelesai: r.querySelector(".d-selesai").value,
        hariLibur: r.querySelector(".d-libur").checked,
        alasan: r.querySelector(".d-alasan").value.trim()
      });
    }
    if (!detail.length) { banner("spkl-form-pesan", "error", "Tambah minimal 1 pegawai + tanggal."); return; }
    var payload = {
      noSpkl: no, tanggalSpkl: $("f-tanggalSpkl").value, sifat: $("f-sifat").value,
      uraian: $("f-uraian").value.trim(), pemberiPerintah: $("f-pemberi").value.trim(), detail: detail
    };
    var btn = $("btn-spkl-simpan"); btn.disabled = true; btn.textContent = "Menyimpan…";
    apost("simpanSpkl", payload).then(function (res) {
      if (res && res.ok !== false) { $("spkl-form-latar").classList.add("hidden"); banner("spkl-pesan", "sukses", res.pesan || "Tersimpan."); muatSpkl(); }
      else banner("spkl-form-pesan", "error", (res && res.pesan) || "Gagal.");
    }).catch(function (e) { banner("spkl-form-pesan", "error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Simpan SPKL"; });
  }

  // ---------- Pengaturan ----------
  function isiPengaturan() {
    var s = state.pengaturan, a = state.aturan;
    $("s-lat").value = s.lat || ""; $("s-lng").value = s.lng || "";
    $("s-radius").value = s.radius || 200; $("s-abaikan").checked = !!s.abaikanLokasi;
    $("s-maxKerja").value = a.maxJamKerja != null ? a.maxJamKerja : 3;
    $("s-maxLibur").value = a.maxJamLibur != null ? a.maxJamLibur : 8;
    $("s-maxMinggu").value = a.maxJamMinggu != null ? a.maxJamMinggu : 14;
    $("s-minMakan").value = a.minMenitMakan != null ? a.minMenitMakan : 120;
    $("s-minJam").value = a.minJamBayar != null ? a.minJamBayar : 2;
    $("s-instansi").value = s.namaInstansi || "";
    $("s-namaDirektur").value = s.namaDirektur || ""; $("s-nipDirektur").value = s.nipDirektur || "";
    $("s-namaKasubag").value = s.namaKasubag || ""; $("s-nipKasubag").value = s.nipKasubag || "";
    $("s-namaPpk").value = s.namaPpk || ""; $("s-nipPpk").value = s.nipPpk || "";
    $("s-emailBaru").value = ""; $("s-pwBaru").value = "";
  }
  function lokasiSaya() {
    var btn = $("btn-lokasi-saya"); btn.disabled = true; btn.textContent = "Mengambil…";
    U.ambilLokasi().then(function (loc) {
      $("s-lat").value = loc.lat.toFixed(6); $("s-lng").value = loc.lng.toFixed(6);
      banner("pengaturan-pesan", "sukses", "Lokasi diisi (±" + Math.round(loc.akurasi) + " m).");
    }).catch(function () { banner("pengaturan-pesan", "error", "Gagal mengambil lokasi."); })
      .finally(function () { btn.disabled = false; btn.textContent = "📍 Gunakan Lokasi Saya"; });
  }
  function simpanPengaturan() {
    var payload = {
      lat: $("s-lat").value.trim(), lng: $("s-lng").value.trim(), radius: $("s-radius").value,
      abaikanLokasi: $("s-abaikan").checked,
      maxJamKerja: $("s-maxKerja").value, maxJamLibur: $("s-maxLibur").value,
      maxJamMinggu: $("s-maxMinggu").value, minMenitMakan: $("s-minMakan").value,
      minJamBayar: $("s-minJam").value,
      namaInstansi: $("s-instansi").value.trim(),
      namaDirektur: $("s-namaDirektur").value.trim(), nipDirektur: $("s-nipDirektur").value.trim(),
      namaKasubag: $("s-namaKasubag").value.trim(), nipKasubag: $("s-nipKasubag").value.trim(),
      namaPpk: $("s-namaPpk").value.trim(), nipPpk: $("s-nipPpk").value.trim()
    };
    if ($("s-emailBaru").value.trim()) payload.emailAdminBaru = $("s-emailBaru").value.trim();
    if ($("s-pwBaru").value) payload.passwordBaru = $("s-pwBaru").value;
    var btn = $("btn-pengaturan-simpan"); btn.disabled = true; btn.textContent = "Menyimpan…";
    apost("simpanPengaturan", payload).then(function (res) {
      if (res && res.ok !== false) {
        banner("pengaturan-pesan", "sukses", res.pesan || "Tersimpan.");
        // Bila password/email diubah, perbarui sesi.
        if (payload.passwordBaru) { try { sessionStorage.setItem(KEY_PW, payload.passwordBaru); } catch (e) {} }
        if (payload.emailAdminBaru) { try { sessionStorage.setItem(KEY_EMAIL, payload.emailAdminBaru); } catch (e) {} }
        muatSemua();
      } else banner("pengaturan-pesan", "error", (res && res.pesan) || "Gagal.");
    }).catch(function (e) { banner("pengaturan-pesan", "error", e.message); })
      .finally(function () { btn.disabled = false; btn.textContent = "Simpan Pengaturan"; });
  }

  // ---------- Util lokal ----------
  function fmtTglLokal(d) {
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }

  // ---------- Init ----------
  document.addEventListener("DOMContentLoaded", function () {
    // Event menu
    var btns = document.querySelectorAll(".sidebar nav button[data-menu]");
    for (var i = 0; i < btns.length; i++) btns[i].addEventListener("click", function () { pilihMenu(this.getAttribute("data-menu")); });
    $("btn-logout").addEventListener("click", logout);
    $("btn-login").addEventListener("click", login);
    $("in-pw").addEventListener("keydown", function (e) { if (e.key === "Enter") login(); });

    // Pegawai
    $("btn-pegawai-baru").addEventListener("click", function () { formPegawai(null); });
    $("btn-pegawai-batal").addEventListener("click", function () { $("pegawai-form-latar").classList.add("hidden"); });
    $("btn-pegawai-simpan").addEventListener("click", simpanPegawai);
    // Tarif
    $("btn-tarif-tambah").addEventListener("click", function () { barisTarif({}); });
    $("btn-tarif-simpan").addEventListener("click", simpanTarif);
    // Area Kerja
    $("btn-area-tambah").addEventListener("click", function () { barisArea({}); });
    $("btn-area-simpan").addEventListener("click", simpanAreaSemua);
    // SPKL
    $("btn-spkl-baru").addEventListener("click", function () { formSpkl(null); });
    $("btn-spkl-batal").addEventListener("click", function () { $("spkl-form-latar").classList.add("hidden"); });
    $("btn-spkl-simpan").addEventListener("click", simpanSpkl);
    $("btn-tambah-detail").addEventListener("click", function () { tambahBarisDetail({}); });
    $("btn-gen-jaga").addEventListener("click", generateJadwal);
    // Pengaturan
    $("btn-lokasi-saya").addEventListener("click", lokasiSaya);
    $("btn-pengaturan-simpan").addEventListener("click", simpanPengaturan);

    // Auto-login bila ada kredensial tersimpan.
    var c = creds();
    if (c.password) masukShell();
    else $("login-latar").classList.remove("hidden");
  });
})();
