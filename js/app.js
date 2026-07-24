/**
 * Halaman pegawai (index.html) — daftar perangkat, absen Mulai/Selesai, riwayat.
 */
(function () {
  "use strict";

  var U = window.Util, API = window.API;
  var $ = function (id) { return document.getElementById(id); };
  var state = {
    nama: "",
    spkl: [],
    absenTerbuka: null,
    fotoData: "",
    lokasi: null
  };

  // --- Redirect perangkat admin / desktop ke admin.html (paksa buka absen dgn ?absen=1) ---
  (function redirectMungkin() {
    var params = new URLSearchParams(window.location.search);
    if (params.get("absen") === "1") return; // dipaksa mode absen
    var adminDevice = false;
    try { adminDevice = window.localStorage.getItem(CONFIG.KEY_ADMIN_DEVICE) === "1"; } catch (e) {}
    var desktop = window.innerWidth >= 900 && !("ontouchstart" in window);
    if (adminDevice || desktop) {
      window.location.replace("admin.html");
    }
  })();

  function tampil(idAktif) {
    var semua = ["v-loading", "v-daftar", "v-pending", "v-blokir", "v-absen"];
    for (var i = 0; i < semua.length; i++) {
      var el = $(semua[i]);
      if (el) el.classList.toggle("hidden", semua[i] !== idAktif);
    }
  }

  function banner(el, tipe, teks) {
    el.innerHTML = teks ? '<div class="banner ' + tipe + '">' + U.esc(teks) + "</div>" : "";
  }

  // ============ INIT ============
  function init() {
    API.post("cekPerangkat", {}).then(function (res) {
      if (!res || res.ok === false) { rute("belum"); return; }
      if (!res.terdaftar) { rute("belum"); return; }
      rute(res.deviceStatus, res);
    }).catch(function (err) {
      $("v-loading").innerHTML = '<div class="banner error">Gagal menghubungi server. ' +
        U.esc(err.message || "") + '</div><p class="tengah"><button class="btn garis" onclick="location.reload()">Coba Lagi</button></p>';
    });
  }

  function rute(status, res) {
    if (status === "disetujui") { mulaiAbsen(res); return; }
    if (status === "pending") {
      $("pending-nama").textContent = (res && res.nama) || "";
      tampil("v-pending");
      return;
    }
    if (status === "diblokir") { tampil("v-blokir"); return; }
    muatDaftar();
  }

  // ============ PENDAFTARAN ============
  function muatDaftar() {
    tampil("v-daftar");
    var sel = $("pilih-pegawai");
    API.post("listPegawai", {}).then(function (res) {
      var list = (res && res.pegawai) || [];
      if (!list.length) { sel.innerHTML = '<option value="">(Belum ada data pegawai)</option>'; return; }
      var opt = '<option value="">— pilih nama —</option>';
      for (var i = 0; i < list.length; i++) {
        opt += '<option value="' + U.esc(list[i].id) + '">' + U.esc(list[i].nama) +
          (list[i].unit ? " — " + U.esc(list[i].unit) : "") + "</option>";
      }
      sel.innerHTML = opt;
    }).catch(function () {
      sel.innerHTML = '<option value="">(gagal memuat)</option>';
    });
  }

  function daftar() {
    var id = $("pilih-pegawai").value;
    if (!id) { banner($("daftar-pesan"), "error", "Pilih nama Anda dulu."); return; }
    var btn = $("btn-daftar");
    btn.disabled = true; btn.textContent = "Mengirim…";
    API.post("daftarPerangkat", { pegawaiId: id }).then(function (res) {
      if (res && res.ok !== false) { init(); }
      else { banner($("daftar-pesan"), "error", (res && res.pesan) || "Gagal mendaftar."); }
    }).catch(function (err) {
      banner($("daftar-pesan"), "error", err.message || "Gagal mendaftar.");
    }).finally(function () {
      btn.disabled = false; btn.textContent = "Daftarkan Perangkat";
    });
  }

  // ============ ABSEN ============
  function mulaiAbsen(res) {
    tampil("v-absen");
    if (res && res.nama) { state.nama = res.nama; $("salam").textContent = "Halo, " + res.nama; }
    muatSpklSaya();
    muatRiwayat();
  }

  function muatSpklSaya() {
    $("status-lembur").innerHTML = '<div class="spinner"></div>';
    API.post("spklSaya", {}).then(function (res) {
      if (!res || res.ok === false) {
        $("status-lembur").innerHTML = '<div class="banner error">' + U.esc((res && res.pesan) || "Gagal memuat SPKL.") + "</div>";
        return;
      }
      if (res.nama) { state.nama = res.nama; $("salam").textContent = "Halo, " + res.nama; }
      state.spkl = res.spkl || [];
      state.absenTerbuka = res.absenTerbuka || null;
      renderStatus();
    }).catch(function (err) {
      $("status-lembur").innerHTML = '<div class="banner error">' + U.esc(err.message || "Gagal memuat.") + "</div>";
    });
  }

  function renderStatus() {
    var box = $("status-lembur");
    var kotak = $("kotak-absen");
    resetForm();

    if (state.absenTerbuka) {
      // Ada sesi berjalan -> form SELESAI.
      var t = state.absenTerbuka;
      box.innerHTML = '<div class="banner ingat">⏱ Lembur berjalan sejak <b>' + U.esc(t.jamMulai) +
        '</b> (SPKL ' + U.esc(t.noSpkl) + ', tgl ' + U.esc(U.tglPanjang(t.tanggalLembur)) + ').</div>' +
        '<p class="kecil muted">Absen <b>Selesai</b> di bawah setelah mengisi hasil kerja.</p>';
      $("judul-absen").textContent = "Absen Selesai";
      $("grup-spkl").classList.add("hidden");
      $("grup-hasil").classList.remove("hidden");
      $("btn-absen").textContent = "Kirim Absen Selesai";
      $("btn-absen").className = "btn block hijau";
      kotak.classList.remove("hidden");
      return;
    }

    if (!state.spkl.length) {
      box.innerHTML = '<div class="banner info">Tidak ada SPKL aktif untuk Anda hari ini — ' +
        'lembur harus berdasarkan SPKL. Hubungi bagian kepegawaian.</div>';
      kotak.classList.add("hidden");
      return;
    }

    // Ada SPKL -> form MULAI.
    box.innerHTML = '<div class="banner sukses">✅ Anda tercantum di ' + state.spkl.length +
      ' SPKL. Pilih SPKL lalu absen <b>Mulai</b>.</div>';
    var sel = $("pilih-spkl");
    var opt = "";
    for (var i = 0; i < state.spkl.length; i++) {
      var s = state.spkl[i];
      opt += '<option value="' + U.esc(s.noSpkl) + '">' + U.esc(s.noSpkl) +
        " — " + U.esc(U.tglPanjang(s.tanggal)) +
        " (" + U.esc(s.rencanaMulai) + "–" + U.esc(s.rencanaSelesai) + ")" +
        (s.hariLibur ? " [Libur]" : "") + "</option>";
    }
    sel.innerHTML = opt;
    $("judul-absen").textContent = "Absen Mulai";
    $("grup-spkl").classList.remove("hidden");
    $("grup-hasil").classList.add("hidden");
    $("btn-absen").textContent = "Kirim Absen Mulai";
    $("btn-absen").className = "btn block";
    kotak.classList.remove("hidden");
  }

  function resetForm() {
    state.fotoData = ""; state.lokasi = null;
    $("foto").value = "";
    $("foto-preview").style.display = "none";
    $("hasil-kerja").value = "";
    $("info-lokasi").textContent = "📍 Lokasi belum diambil.";
    banner($("absen-pesan"), "info", "");
  }

  function onFoto() {
    var file = $("foto").files[0];
    if (!file) return;
    $("info-lokasi").textContent = "⏳ Memproses foto & mengambil lokasi…";
    U.kompresFoto(file, 1000, 0.7).then(function (data) {
      state.fotoData = data;
      var img = $("foto-preview");
      img.src = data; img.style.display = "block";
    }).catch(function () {
      banner($("absen-pesan"), "error", "Gagal memproses foto.");
    });
    // Ambil lokasi paralel.
    U.ambilLokasi().then(function (loc) {
      state.lokasi = loc;
      $("info-lokasi").textContent = "📍 Lokasi terkunci (±" + Math.round(loc.akurasi) + " m).";
    }).catch(function () {
      state.lokasi = null;
      $("info-lokasi").textContent = "⚠️ Lokasi tidak terbaca. Aktifkan GPS bila diminta admin.";
    });
  }

  function kirimAbsen() {
    if (!state.fotoData) { banner($("absen-pesan"), "error", "Ambil foto tagging dulu."); return; }
    var payload = { foto: state.fotoData };
    if (state.lokasi) {
      payload.lat = state.lokasi.lat; payload.lng = state.lokasi.lng; payload.akurasi = state.lokasi.akurasi;
    }
    if (state.absenTerbuka) {
      var hasil = $("hasil-kerja").value.trim();
      if (!hasil) { banner($("absen-pesan"), "error", "Isi hasil kerja lembur (wajib)."); return; }
      payload.hasilKerja = hasil;
    } else {
      var no = $("pilih-spkl").value;
      if (!no) { banner($("absen-pesan"), "error", "Pilih SPKL dulu."); return; }
      payload.noSpkl = no;
    }

    var btn = $("btn-absen");
    var labelLama = btn.textContent;
    btn.disabled = true; btn.textContent = "Mengirim…";
    banner($("absen-pesan"), "info", "");
    API.post("absenLembur", payload).then(function (res) {
      if (res && res.ok !== false) {
        banner($("absen-pesan"), "sukses", res.pesan || "Absen tercatat.");
        muatSpklSaya();
        muatRiwayat();
      } else {
        banner($("absen-pesan"), "error", (res && res.pesan) || "Absen gagal.");
      }
    }).catch(function (err) {
      banner($("absen-pesan"), "error", err.message || "Absen gagal.");
    }).finally(function () {
      btn.disabled = false; btn.textContent = labelLama;
    });
  }

  // ============ RIWAYAT ============
  function muatRiwayat() {
    var box = $("riwayat");
    box.innerHTML = '<div class="spinner"></div>';
    API.post("rekapLembur", {}).then(function (res) {
      if (!res || res.ok === false) { box.innerHTML = '<p class="muted kecil">Gagal memuat riwayat.</p>'; return; }
      renderRiwayat(box, (res.data || []));
    }).catch(function () {
      box.innerHTML = '<p class="muted kecil">Gagal memuat riwayat.</p>';
    });
  }

  function renderRiwayat(box, data) {
    // Gabungkan per sesi (Mulai+Selesai) per noSpkl+tanggalLembur.
    var grup = {};
    for (var i = 0; i < data.length; i++) {
      var d = data[i];
      var key = d.noSpkl + "||" + d.tanggalLembur;
      if (!grup[key]) grup[key] = { noSpkl: d.noSpkl, tanggal: d.tanggalLembur, mulai: "", selesai: "", hasil: "", verif: "" };
      if (d.jenis === "Mulai") grup[key].mulai = U.jam5(d.jam);
      if (d.jenis === "Selesai") { grup[key].selesai = U.jam5(d.jam); grup[key].hasil = d.hasilKerja; grup[key].verif = d.verifikasi; }
    }
    var arr = [];
    for (var k in grup) if (grup.hasOwnProperty(k)) arr.push(grup[k]);
    arr.sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : -1; });

    if (!arr.length) { box.innerHTML = '<p class="muted kecil">Belum ada riwayat lembur.</p>'; return; }

    var belumTutup = null;
    var html = "";
    for (var j = 0; j < arr.length; j++) {
      var s = arr[j];
      var badge = s.verif === "OK"
        ? '<span class="badge verif">✓ Terverifikasi</span>'
        : (s.selesai ? '<span class="badge belum">Belum verifikasi</span>' : '<span class="badge mulai">Berjalan</span>');
      if (s.mulai && !s.selesai && !belumTutup) belumTutup = s;
      html += '<div class="kartu" style="padding:12px;margin-bottom:10px">' +
        '<div style="display:flex;justify-content:space-between;gap:8px">' +
        '<b>' + U.esc(U.tglPanjang(s.tanggal)) + '</b>' + badge + '</div>' +
        '<div class="kecil muted">SPKL ' + U.esc(s.noSpkl) + '</div>' +
        '<div class="kecil">🕐 ' + U.esc(s.mulai || "—") + ' – ' + U.esc(s.selesai || "belum selesai") + '</div>' +
        (s.hasil ? '<div class="kecil" style="margin-top:4px">📝 ' + U.esc(s.hasil) + '</div>' : '') +
        '</div>';
    }
    box.innerHTML = html;

    // Banner pengingat sesi belum ditutup.
    if (belumTutup && !state.absenTerbuka) {
      banner($("banner-belum"), "ingat", "Sesi lembur Anda belum ditutup — absen Selesai sekarang.");
    } else {
      banner($("banner-belum"), "ingat", "");
    }
  }

  // ============ EVENT ============
  document.addEventListener("DOMContentLoaded", function () {
    $("btn-daftar").addEventListener("click", daftar);
    $("btn-cek-ulang").addEventListener("click", init);
    $("foto").addEventListener("change", onFoto);
    $("btn-absen").addEventListener("click", kirimAbsen);
    init();
  });
})();
