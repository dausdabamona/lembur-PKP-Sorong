# PROMPT CLAUDE CODE — Aplikasi e-Lembur Poltek KP Sorong

> Cara pakai: buka repo `dausdabamona/lembur-PKP-Sorong` di Claude Code, lalu
> berikan prompt: **"Baca PROMPT_CLAUDE_CODE.md dan kerjakan sesuai
> spesifikasi di dalamnya."** Kerjakan bertahap per halaman (urutan §4),
> commit kecil & sering.

---

## 1. Konteks & keputusan final (jangan diubah)

Aplikasi pencatat lembur + generator dokumen berbasis **SOP PM-SMM-03-002**
(SOP Lembur & Uang Makan Lembur, Poltek KP Sorong, 16 Agustus 2024), metode
sama dengan aplikasi Absen Satpam:

- **Frontend**: situs statis GitHub Pages, vanilla HTML/CSS/JS tanpa
  framework/build. Target Android low-end, UI Bahasa Indonesia.
  Situs: `https://dausdabamona.github.io/lembur-PKP-Sorong/`.
- **Backend**: Google Apps Script + Google Sheets —
  Sheet backend: `https://docs.google.com/spreadsheets/d/1TG4Si3tAPMAFxj21a8VYwQjPpZZs6VBzh2165WApmFU`
  (`google-apps-script/Code.gs` **SUDAH SELESAI & TERUJI — JANGAN DITULIS
  ULANG**, baca sebagai kontrak API).
- **Cakupan pegawai**: PNS, PPPK, PPNPN, **PJLP** (4 jenis; tarif per jenis
  di sheet Tarif).
- **Persetujuan TIDAK digital**: aplikasi = pencatat + generator dokumen.
  SPKL (Surat Perintah Kerja Lembur) dicatat admin di aplikasi SETELAH
  disetujui/ditandatangani sesuai SOP; pegawai hanya bisa absen lembur bila
  namanya tercantum di SPKL aktif → kontrol "lembur atas perintah tertulis".
- **Absen lembur** = Mulai & Selesai, wajib **foto tagging** + GPS
  (geofence bisa dimatikan = mode uji coba). Saat Selesai WAJIB isi hasil
  kerja (bahan laporan sesuai SOP).
- **Perhitungan otomatis** (server): durasi → jam penuh (pembulatan ke
  bawah) → batas maks/hari (default 3 jam hari kerja / 8 jam hari libur) →
  uang lembur (tarif hari kerja vs libur) + uang makan lembur (durasi ≥ 2
  jam, maks 1×/hari) − PPh 21 final (% per golongan; PNS III 5%, IV 15%).
  Batas 14 jam/minggu = flag (tidak memotong). Semua parameter bisa diubah
  admin. Logika teruji 13 kasus di `test/logika-lembur.test.js`.
- Identitas berbasis perangkat (`lembur_device_id` di localStorage), daftar
  via dropdown pegawai, persetujuan admin — pola sama Absen Satpam.

## 2. Status repo saat ini (modal awal — SUDAH ADA)

```
google-apps-script/Code.gs        ← backend lengkap & teruji (kontrak API)
google-apps-script/appsscript.json
js/config.js                      ← CONFIG, getDeviceId(), API.post()
test/logika-lembur.test.js        ← 13 uji perhitungan (semua lulus)
.github/workflows/deploy.yml      ← deploy Pages + injeksi Secret APPS_SCRIPT_URL
.nojekyll
PROMPT_CLAUDE_CODE.md             ← file ini
```

Sheet Tarif sudah di-seed strukturnya (PNS I–IV, PPPK, PPNPN, PJLP) dengan
nilai Rp 0 — **nilai diisi admin sesuai SBM tahun anggaran berjalan** lewat
panel admin. Jangan hardcode tarif di frontend.

## 3. Alur SOP → fitur aplikasi

| Tahap SOP | Di aplikasi |
|---|---|
| Permohonan lembur (individu/kolektif) | `dokumen.html`: form isi → cetak blanko permohonan (ttd basah di luar aplikasi) |
| SPKL diterbitkan TU/Direktur | Admin mencatat SPKL + daftar pegawai+tanggal+jam rencana di `admin.html` |
| Pelaksanaan lembur | Pegawai absen Mulai/Selesai + foto tagging di `index.html` |
| Laporan kegiatan lembur + foto | `dokumen.html`: generate laporan per SPKL (hasil kerja + foto dari absen) |
| Verifikasi kehadiran (BAU) | Admin menandai baris absen "OK" di `rekap.html`/admin |
| Perhitungan & pembayaran | `perhitungan.html`: daftar perhitungan + daftar nominatif per bulan |

## 4. Yang HARUS dibangun (urutan)

1. `css/style.css` — satu file untuk semua halaman
2. `index.html` + `js/app.js` — halaman pegawai (mobile-first)
3. `admin.html` + `js/admin.js` — panel admin (sidebar desktop)
4. `rekap.html` + `js/rekap.js` — rekap absen lembur + verifikasi
5. `perhitungan.html` + `js/perhitungan.js` — perhitungan & nominatif
6. `dokumen.html` + `js/dokumen.js` — generator 5 dokumen SOP
7. `README.md` — panduan pasang & pakai

## 5. Kontrak API (doPost, JSON, selalu ada `deviceId`; admin: `email`+`password`)

| action | payload penting | respons penting |
|---|---|---|
| `listPegawai` | — | `pegawai:[{id,nama,jenis,unit}]` |
| `daftarPerangkat` | `pegawaiId` | `deviceStatus:"pending"` |
| `cekPerangkat` | — | `terdaftar, deviceStatus, pegawaiId, nama` |
| `spklSaya` | — | `spkl:[{noSpkl,tanggal,rencanaMulai,rencanaSelesai,hariLibur,alasan,uraian}]` (SPKL aktif yang mencantumkan pegawai ini utk hari ini/kemarin), `absenTerbuka:{noSpkl,tanggalLembur,jamMulai}|null` |
| `absenLembur` | `foto` WAJIB, `lat,lng,akurasi`; saat Mulai: `noSpkl`; saat Selesai: `hasilKerja` WAJIB | `jenis:"Mulai"/"Selesai"` + pesan. Server sendiri yang menentukan Mulai/Selesai: bila ada Mulai belum ditutup → absen berikutnya = Selesai (error `butuh_hasil` bila hasilKerja kosong) |
| `rekapLembur` | `adminPassword?` | `data:[{rowIndex,idPegawai,nama,noSpkl,tanggalLembur,jenis,tanggal,jam,hasilKerja,verifikasi}]` — tanpa password: milik sendiri |
| `adminLogin` | — | — |
| `adminData` | — | `perangkat[], pegawai[], tarif[], aturan{}, pengaturan{}` |
| `simpanPegawai` | `id,nama,nip,jenis(PNS/PPPK/PPNPN/PJLP),golongan,jabatan,unit,aktif` | — |
| `setStatusPerangkat` / `hapusPerangkat` | `deviceId`(target), `statusBaru` | — |
| `adminSpkl` | — | `spkl[], detail[]` |
| `simpanSpkl` | `noSpkl, tanggalSpkl, sifat(Individu/Kolektif), uraian, pemberiPerintah, detail:[{idPegawai,tanggal,rencanaMulai,rencanaSelesai,hariLibur,alasan}]` — nomor sama = timpa (edit) | — |
| `setStatusSpkl` | `noSpkl, statusBaru(aktif/selesai/batal)` | — |
| `simpanTarif` | `baris:[{kode,jenis,golongan,tarifKerja,tarifLibur,uangMakan,pph,keterangan}]` (timpa semua) | — |
| `setVerifikasi` | `rowIndex, ok(bool)` | — |
| `dataDokumen` | `noSpkl` | `spkl, detail[], absen[], foto{key:"id|tanggal|Jenis"→url}, pegawai{id→{nip,jenis,golongan,jabatan,unit}}, namaInstansi, namaDirektur, nipDirektur, namaKasubag, nipKasubag` |
| `dataPerhitungan` | `bulan(YYYY-MM)` | `rincian[] (per sesi: jamMulai/jamSelesai/durasiMenit/jamDibayar/uangLembur/uangMakan/pph/netto/catatan/verifikasi/hariLibur), nominatif[] (per pegawai), aturan, nama pejabat2` |
| `simpanPengaturan` | `lat,lng,radius,abaikanLokasi, namaInstansi, namaDirektur,nipDirektur, namaKasubag,nipKasubag, namaPpk,nipPpk, maxJamKerja,maxJamLibur,maxJamMinggu,minMenitMakan, passwordBaru?,emailAdminBaru?` | — |

## 6. Spesifikasi per halaman

### 6.1 `index.html` + `js/app.js` (pegawai, mobile-first ≤480px)

Status: loading → daftar (dropdown `listPegawai`) → pending → absen.
Redirect desktop/perangkat admin ke `admin.html` (paksa dgn `?absen=1`) —
pola persis Absen Satpam, kunci localStorage `lembur_admin_device`.

Konten utama setelah disetujui:

- **Kartu status**: dari `spklSaya` — bila `absenTerbuka` ada → tampilkan
  "⏱ Lembur berjalan sejak {jamMulai} (SPKL {noSpkl})" + form absen
  SELESAI (foto + hasil kerja WAJIB + lokasi). Bila tidak → daftar SPKL
  saya hari ini (pilih satu) + form absen MULAI (foto + lokasi).
  Bila `spkl` kosong: "Tidak ada SPKL aktif untuk Anda hari ini — lembur
  harus berdasarkan SPKL. Hubungi bagian kepegawaian."
- Foto pakai `<input type="file" accept="image/*" capture="environment">`
  (foto kegiatan/tagging, bukan selfie) — kompres canvas 1000px q0.7.
- **Riwayat saya**: dari `rekapLembur` — daftar sesi (tanggal, SPKL,
  Mulai–Selesai, hasil kerja, badge ✓ bila `verifikasi==="OK"`).
- Ingatkan lewat banner bila ada sesi kemarin yang Mulai tanpa Selesai:
  "Sesi lembur Anda belum ditutup — absen Selesai sekarang."

### 6.2 `admin.html` + `js/admin.js` (desktop, sidebar gelap)

Login email+password (sessionStorage `lembur_admin_pw/email`), auto-login.
Menu: Beranda, SPKL, Pegawai, Tarif, Perangkat, Pengaturan + link
Rekap/Perhitungan/Dokumen.

- **Beranda**: KPI — SPKL aktif, sesi lembur berjalan hari ini (Mulai tanpa
  Selesai), sesi belum diverifikasi bulan ini, perangkat pending.
- **SPKL** (inti): tabel SPKL (no, tanggal, sifat, uraian, jumlah pegawai,
  status, aksi: edit/selesai/batal). Form buat/edit: no SPKL (teks, mis.
  `B.xxxx/PP.9.30/KP.440/VII/2026`), tanggal, sifat, uraian tugas, pemberi
  perintah, lalu **baris detail dinamis** (tambah/hapus baris): pegawai
  (dropdown), tanggal lembur, rencana mulai–selesai (input time), checkbox
  hari libur (otomatis tercentang bila tanggal = Sabtu/Minggu, bisa
  diubah), alasan. Simpan → `simpanSpkl`.
- **Pegawai**: tabel + form (id, nama, NIP/ID, jenis PNS/PPPK/PPNPN/PJLP,
  golongan — utk PNS tulis I/II/III/IV(+ruang, mis. III/a), jabatan, unit,
  aktif). Nonaktifkan, jangan hapus.
- **Tarif**: tabel editable seluruh baris (kode, jenis, golongan,
  tarif/jam hari kerja, tarif/jam hari libur, uang makan, PPh21 %,
  keterangan) + tombol tambah baris → `simpanTarif`. Beri peringatan tetap:
  "Isi sesuai SBM tahun anggaran berjalan."
- **Perangkat**: setujui/blokir/hapus (pola Absen Satpam).
- **Pengaturan**: lokasi kampus + radius + "Gunakan Lokasi Saya", mode uji
  coba, batas jam (maxJamKerja/maxJamLibur/maxJamMinggu/minMenitMakan),
  nama instansi, Direktur+NIP, Kasubag+NIP, PPK+NIP, ganti email/password.

### 6.3 `rekap.html` + `js/rekap.js`

Tanpa password = data sendiri; admin (email+password) = semua + kolom aksi
verifikasi. Filter bulan (Tanggal Lembur) & pegawai (admin). Baris per
ABSEN (Mulai/Selesai) ATAU per sesi (gabungkan pasangan — pilih per sesi,
lebih berguna): Tanggal Lembur, No SPKL, Nama, Jam Mulai, Jam Selesai,
Durasi, Hasil Kerja, Foto (link mulai & selesai), badge Verifikasi + tombol
toggle `setVerifikasi` (admin). Ekspor CSV (BOM UTF-8).

### 6.4 `perhitungan.html` + `js/perhitungan.js` (admin)

Input email+password+bulan → `dataPerhitungan`. Dua tampilan (tab):

1. **Daftar Perhitungan** (per sesi): No, Nama, Gol/Jenis, SPKL, Tanggal,
   H.Libur?, Jam Mulai–Selesai, Durasi, Jam Dibayar, Uang Lembur, Uang
   Makan, Bruto, PPh, Netto, Catatan (tampilkan mencolok bila ada — potongan
   batas harian, lebih 14 jam/minggu, sesi tidak lengkap), badge verifikasi.
   Baris TIDAK terverifikasi diberi latar kuning + ringkasan "X sesi belum
   diverifikasi — nominatif sebaiknya menunggu verifikasi BAU".
2. **Daftar Nominatif** (per pegawai): No, Nama, NIP, Gol, Jabatan, Jml
   Sesi, Total Jam, Uang Lembur, Uang Makan, Bruto, PPh21, Netto, kolom
   Tanda Tangan kosong. Baris TOTAL di bawah. Blok ttd: PPK (kiri) &
   Bendahara/Kasubag (kanan) dari pengaturan.

Keduanya: tombol Cetak (A4 landscape utk rincian, portrait boleh utk
nominatif) + ekspor CSV. Format rupiah titik ribuan.

### 6.5 `dokumen.html` + `js/dokumen.js` — generator dokumen SOP

Admin (email+password). Dua sumber:

**A. Blanko manual (tanpa data server)** — form isi → cetak:

1. **Surat Permohonan Lembur (Individu)** — sesuai lampiran SOP: identitas
   pegawai, tanggal, jam, alasan, uraian tugas, tabel persetujuan atasan +
   kepegawaian.
2. **Surat Permohonan Lembur (Kolektif)** — tabel pegawai (baris dinamis).

**B. Dari SPKL tercatat** — pilih SPKL (`dataDokumen`) → generate:

3. **SPKL (Individu/Kolektif)** — nomor, uraian, tabel pegawai/tanggal/jam
   rencana, ttd Direktur (nama+NIP dari pengaturan).
4. **Laporan Kegiatan Lembur + Surat Pengantar** (ke Kasub Bagian
   Administrasi Umum, sesuai SOP): tabel per pegawai/tanggal: jam REALISASI
   (dari absen Mulai–Selesai), hasil kerja, dan **lampiran foto tagging**
   (grid foto Mulai/Selesai per sesi, `<img>` dari URL Drive, ±45mm,
   keterangan nama+tanggal+jam di bawah foto).
5. **Daftar Hadir Lembur** per SPKL: kolom No, Nama, Tanggal, Jam Mulai,
   Paraf, Jam Selesai, Paraf (jam terisi dari absen; paraf kosong utk ttd
   basah).

Semua dokumen: halaman cetak A4 dengan `@media print`, kop sederhana
(KEMENTERIAN KELAUTAN DAN PERIKANAN / BPPSDMKP / POLITEKNIK KP SORONG —
teks saja), font Arial/Helvetica 11–12pt, margin 2cm. Tanggal dokumen
format "Sorong, 24 Juli 2026".

## 7. Desain visual

Gaya sama keluarga dgn Absen Satpam (kartu putih, radius 14px) tapi aksen
**biru tua birokrasi** `#1e3a8a` + aksen amber `#d97706`. Ikon ⏱, judul
"e-Lembur — Poltek KP Sorong". Badge: Mulai hijau, Selesai biru,
Terverifikasi hijau tua, Belum verifikasi kuning, Hari Libur merah muda.
Tap target ≥44px. Satu `css/style.css`.

## 8. Konvensi kode (WAJIB — sama dgn Absen Satpam)

- Vanilla JS IIFE `(function(){ "use strict"; ... })();`, tanpa modul ES,
  hindari optional chaining; kompatibel Chrome Android lama.
- Seluruh teks UI & komentar Bahasa Indonesia; `esc()` sebelum innerHTML;
  loading state + `finally` di setiap fetch; kompres foto sebelum kirim.
- Uang selalu integer; format tampilan `Rp 1.234.567`.
- Commit: Conventional Commits Bahasa Indonesia, kecil & sering.

## 9. Kriteria selesai (checklist)

- [ ] `node test/logika-lembur.test.js` tetap 13/13 (Code.gs tidak diubah).
- [ ] Alur pegawai: daftar → disetujui → TIDAK bisa absen tanpa SPKL →
      admin buat SPKL → absen Mulai (foto) → absen kedua otomatis jadi
      Selesai & menolak bila hasil kerja kosong → riwayat tampil.
- [ ] Lembur lintas tengah malam (mis. mulai 21.00, selesai 00.30) tercatat
      pada tanggal lembur yang benar (ikut tanggal Mulai) dan durasinya benar
      di perhitungan.
- [ ] Perhitungan: sesi 2 jam dapat uang makan, 1 jam 59 menit tidak;
      4,5 jam hari kerja dipotong ke 3 + catatan; PPh gol III 5%, IV 15%.
- [ ] Perhitungan menandai sesi belum diverifikasi & >14 jam/minggu.
- [ ] Kelima dokumen tercetak rapi A4 (uji print preview): permohonan
      individu/kolektif, SPKL, laporan+foto, daftar hadir.
- [ ] Nominatif: total kolom benar (jumlahkan manual 2-3 baris utk cek).
- [ ] Uji di layar 360px utk index & rekap.
- [ ] README lengkap (langkah §10 + alur admin awal + alur pegawai).

## 10. Deployment (untuk README)

1. Buka Sheet backend `1TG4Si3tAPMAFxj21a8VYwQjPpZZs6VBzh2165WApmFU` →
   Ekstensi → Apps Script → tempel `Code.gs` → jalankan `setup` sekali →
   Deploy Web app (Execute as: Me; Access: Anyone) → salin URL `/exec`.
2. Repo `dausdabamona/lembur-PKP-Sorong` → Settings → Secrets → Actions →
   `APPS_SCRIPT_URL` = URL /exec.
3. Settings → Pages → Source: **GitHub Actions**.
   Situs: `https://dausdabamona.github.io/lembur-PKP-Sorong/`.
4. Admin: login (password awal `admin123` — WAJIB ganti), isi data pegawai,
   isi TARIF sesuai SBM TA berjalan, isi nama pejabat (Direktur/Kasubag/
   PPK), set lokasi kampus, matikan Mode Uji Coba saat produksi.

## 11. Catatan kepatuhan (tampilkan di README)

- Aplikasi tidak menggantikan persetujuan SOP — SPKL tetap ditandatangani
  Direktur; aplikasi mencatat SETELAH terbit.
- Uang lembur & uang makan lembur PNS/PPPK mengikuti SBM; PPNPN mengikuti
  ketentuan satker (umumnya hanya uang makan lembur ≥2 jam, maks 1×/hari);
  PJLP HANYA bila diatur dalam SPK ybs — jangan bayar lembur PJLP di luar
  klausul kontrak.
- Nilai tarif TIDAK di-hardcode; wajib diisi admin dari PMK SBM berlaku.
