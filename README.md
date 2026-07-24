# ⏱ e-Lembur — Politeknik KP Sorong

Aplikasi **pencatat lembur + generator dokumen** berbasis SOP
**PM-SMM-03-002** (SOP Lembur & Uang Makan Lembur, Poltek KP Sorong).
Frontend statis (GitHub Pages, vanilla HTML/CSS/JS) + backend Google Apps
Script & Google Sheets.

> **Aplikasi ini TIDAK menggantikan persetujuan.** SPKL (Surat Perintah
> Kerja Lembur) tetap ditandatangani Direktur sesuai SOP. Admin mencatat
> SPKL di aplikasi **setelah** terbit; pegawai hanya bisa absen lembur bila
> namanya tercantum dalam SPKL aktif → menjaga prinsip "lembur atas
> perintah tertulis".

- **Situs**: <https://dausdabamona.github.io/lembur-PKP-Sorong/>
- **Sheet backend**: `1TG4Si3tAPMAFxj21a8VYwQjPpZZs6VBzh2165WApmFU`

---

## 📚 Dokumentasi (`docs/`)

Dokumentasi teknis lengkap (untuk developer & pengelola) ada di folder
[`docs/`](docs/):

| Berkas | Isi |
|---|---|
| [`docs/AUDIT.md`](docs/AUDIT.md) | **Mulai dari sini** — audit menyeluruh: arsitektur, kelebihan/kekurangan, prioritas, risiko |
| [`docs/01-arsitektur.md`](docs/01-arsitektur.md) | Komponen, batas sistem, relasi modul, alur (Mermaid) |
| [`docs/02-bisnis-proses.md`](docs/02-bisnis-proses.md) | Proses bisnis end-to-end (flowchart) |
| [`docs/03-struktur-data.md`](docs/03-struktur-data.md) | Sheet: kolom, tipe, contoh, relasi (ER) |
| [`docs/04-api.md`](docs/04-api.md) | Referensi 19 action `doPost`: parameter, respons, error, contoh |
| [`docs/05-deployment.md`](docs/05-deployment.md) | Pasang Apps Script, deploy Web App, Secret, Pages |
| [`docs/06-konfigurasi.md`](docs/06-konfigurasi.md) | Script Properties, `config.js`, parameter admin |
| [`docs/07-keamanan.md`](docs/07-keamanan.md) | Model identitas, peran, titik kepercayaan, keterbatasan |
| [`docs/08-backup-recovery.md`](docs/08-backup-recovery.md) | Kondisi backup saat ini + gap + SOP darurat |
| [`docs/09-troubleshooting.md`](docs/09-troubleshooting.md) | Gejala → penyebab → solusi |
| [`docs/10-coding-standard.md`](docs/10-coding-standard.md) | Standar koding dari kode yang ada |
| [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) | STRIDE + OWASP Top 10 + CWE + data-flow trust boundary |

---

## Fitur

| Halaman | Untuk | Isi |
|---|---|---|
| `index.html` | Pegawai (HP) | Daftar perangkat, absen **Mulai/Selesai** + foto tagging & GPS, riwayat lembur |
| `admin.html` | Admin | SPKL, data pegawai, tarif, perangkat, pengaturan, KPI beranda |
| `rekap.html` | Pegawai / Admin | Rekap absen per sesi, verifikasi kehadiran (admin), ekspor CSV |
| `perhitungan.html` | Admin | Daftar perhitungan per sesi + daftar nominatif per pegawai, cetak & CSV |
| `dokumen.html` | Admin | 5 dokumen SOP: permohonan (individu/kolektif), SPKL, laporan+foto, daftar hadir |

### Perhitungan otomatis (server)
Durasi → jam penuh (**pembulatan ke bawah**) → batas maks/hari (default **3
jam** hari kerja / **8 jam** hari libur) → **uang lembur** (tarif hari kerja
vs libur) + **uang makan lembur** (durasi ≥ 2 jam, maks 1×/hari) − **PPh 21
final** (% per golongan; PNS gol III 5%, gol IV 15%). Akumulasi **> 14
jam/minggu** hanya ditandai (tidak memotong). Semua parameter dapat diubah
admin. Logika teruji **13 kasus** di `test/logika-lembur.test.js`.

---

## Cara Pasang (Deployment)

### 1. Backend (Google Apps Script)
1. Buka Sheet backend
   `https://docs.google.com/spreadsheets/d/1TG4Si3tAPMAFxj21a8VYwQjPpZZs6VBzh2165WApmFU`.
2. **Ekstensi → Apps Script**, tempel isi `google-apps-script/Code.gs`
   (dan sesuaikan `appsscript.json` bila perlu; zona waktu `Asia/Jayapura`).
3. Jalankan fungsi **`setup`** satu kali (izinkan akses Drive & Spreadsheet).
   Ini membuat sheet (Pegawai, Perangkat, SPKL, SpklDetail, Absen, Tarif,
   Pengaturan), menyemai Tarif (nilai Rp 0), dan membuat folder foto di
   Drive.
4. **Deploy → New deployment → Web app**
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
   - Salin URL yang berakhiran `/exec`.

### 2. Hubungkan Frontend
1. Repo GitHub **Settings → Secrets and variables → Actions → New secret**:
   `APPS_SCRIPT_URL` = URL `/exec` tadi.
2. **Settings → Pages → Source: GitHub Actions**.
3. Push ke `main` (atau jalankan workflow **Deploy ke GitHub Pages**
   manual). Workflow menyuntik URL backend ke `js/config.js` saat build.

Situs terbit di `https://dausdabamona.github.io/lembur-PKP-Sorong/`.

> **Uji lokal:** ganti sementara `APPS_SCRIPT_URL: "__APPS_SCRIPT_URL__"` di
> `js/config.js` dengan URL `/exec` Anda, lalu buka `index.html` lewat
> server statis (mis. `python3 -m http.server`).

### 3. Konfigurasi awal admin
Login admin (`admin.html`) — **email `dausdaba@polikpsorong.ac.id` +
password `admin123`** (nilai awal dari `setup()`; keduanya wajib cocok):
1. **⚙️ Pengaturan → ganti password** (WAJIB) & isi email admin.
2. **👥 Pegawai** — tambah data pegawai (PNS/PPPK/PPNPN/PJLP).
3. **💰 Tarif** — isi tarif **sesuai SBM tahun anggaran berjalan** (PMK SBM).
   Nilai TIDAK boleh dikira-kira.
4. **⚙️ Pengaturan** — isi nama Direktur/Kasubag/PPK + NIP, set lokasi
   kampus + radius, dan **matikan Mode Uji Coba** saat produksi.

---

## Alur Penggunaan

### Admin
1. Terima SPKL yang sudah ditandatangani Direktur.
2. **📋 SPKL → + Buat SPKL**: isi nomor, tanggal, sifat, uraian, pemberi
   perintah, lalu tambah baris pegawai + tanggal + jam rencana (checkbox
   hari libur otomatis tercentang bila akhir pekan).
3. Setujui perangkat pegawai di **📱 Perangkat**.
4. Setelah pelaksanaan: verifikasi kehadiran di **🗂 Rekap** (tandai "OK").
5. **🧮 Perhitungan**: cek daftar perhitungan & nominatif per bulan, cetak.
6. **🖨 Dokumen**: cetak SPKL, laporan kegiatan + foto, daftar hadir.

### Pegawai
1. Buka situs di HP → pilih nama → **Daftarkan Perangkat** → tunggu
   disetujui admin.
2. Saat lembur (nama ada di SPKL aktif): pilih SPKL → **Absen Mulai** (foto
   tagging + GPS).
3. Selesai lembur: **Absen Selesai** (foto + **isi hasil kerja**, wajib).
4. Lihat **Riwayat Lembur Saya**; badge ✓ muncul setelah diverifikasi BAU.

---

## Pengembangan

```
node test/logika-lembur.test.js     # 13 uji perhitungan (harus 13/13 lulus)
```

Struktur:
```
index.html  admin.html  rekap.html  perhitungan.html  dokumen.html
css/style.css
js/config.js  js/util.js  js/app.js  js/admin.js  js/rekap.js
js/perhitungan.js  js/dokumen.js
google-apps-script/Code.gs  google-apps-script/appsscript.json
test/logika-lembur.test.js
.github/workflows/deploy.yml
```

Konvensi: vanilla JS IIFE tanpa modul (kompatibel Chrome Android lama),
seluruh teks Bahasa Indonesia, `esc()` sebelum `innerHTML`, uang selalu
integer & ditampilkan `Rp 1.234.567`. Logika perhitungan berada di blok
`LOGIKA-MURNI` pada `Code.gs` dan diuji langsung oleh berkas test (satu
sumber kebenaran).

---

## Catatan Kepatuhan

- Aplikasi **mencatat** lembur setelah SPKL terbit — bukan pengganti
  persetujuan SOP. SPKL tetap ditandatangani Direktur.
- Uang lembur & uang makan lembur **PNS/PPPK** mengikuti **SBM**; **PPNPN**
  mengikuti ketentuan satker (umumnya hanya uang makan lembur ≥ 2 jam, maks
  1×/hari); **PJLP HANYA** bila diatur dalam SPK/kontrak yang bersangkutan —
  jangan bayar lembur PJLP di luar klausul kontrak.
- **Nilai tarif TIDAK di-hardcode**; wajib diisi admin dari PMK SBM yang
  berlaku.
- Foto tagging & GPS untuk kontrol kehadiran; Mode Uji Coba mematikan
  geofence untuk pengujian — matikan saat produksi.
