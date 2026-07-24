# 01 — Arsitektur

## Komponen sistem

| Lapis | Teknologi | Peran | Lokasi |
|---|---|---|---|
| Presentasi | HTML/CSS/JS vanilla | UI pegawai & admin | GitHub Pages (statis) |
| Aplikasi | Google Apps Script | Logika bisnis, API `doPost` | Web App `/exec` |
| Data | Google Sheets | Basis data (6 sheet) | Spreadsheet backend |
| Konfigurasi & rahasia | Script Properties | Password admin, parameter, pejabat | Terikat ke proyek GAS |
| Berkas | Google Drive | Foto tagging absen | Folder "Foto Lembur" |
| CI/CD | GitHub Actions | Injeksi URL + deploy Pages | `.github/workflows/deploy.yml` |

## Diagram komponen & batas sistem

```mermaid
flowchart TB
  subgraph Internet["Zona publik (tidak tepercaya)"]
    B1["Browser Pegawai (HP)"]
    B2["Browser Admin (desktop)"]
  end

  subgraph GH["GitHub Pages — situs statis (publik)"]
    direction TB
    HTML["index/admin/rekap/perhitungan/dokumen .html"]
    CSS["css/style.css"]
    JS["js/*.js"]
  end

  subgraph Google["Batas kepercayaan: akun Google satker"]
    direction TB
    WEBAPP["Apps Script Web App /exec<br/>(Execute as: pemilik · Access: Anyone)"]
    subgraph Store["Penyimpanan"]
      SHEETS[("Google Sheets")]
      PROPS[["Script Properties"]]
      DRIVE[["Google Drive (foto)"]]
    end
  end

  B1 & B2 -->|HTTPS GET halaman| GH
  GH -->|HTTPS POST text/plain JSON| WEBAPP
  WEBAPP --> SHEETS
  WEBAPP --> PROPS
  WEBAPP --> DRIVE

  classDef tepercaya fill:#eef2ff,stroke:#1e3a8a;
  class Google,Store tepercaya
```

**Batas kepercayaan (trust boundary)** ada di antara *situs statis publik* dan
*Web App Google*. Web App dideploy dengan akses **Anyone (anonymous)** sehingga
**siapa pun dengan URL `/exec` dapat memanggil API** — otorisasi ditegakkan
di dalam kode (bukan oleh platform). Lihat [`07-keamanan.md`](07-keamanan.md).

## Diagram relasi modul

> **Mengapa bukan class diagram?** Kode aplikasi **prosedural**: backend adalah
> kumpulan `function` global di satu berkas `Code.gs` (tanpa `class`), frontend
> adalah berkas IIFE per halaman. Class diagram akan menyesatkan. Diagram di
> bawah menggambarkan **ketergantungan antar-kelompok fungsi / berkas**.

### Backend — kelompok fungsi dalam `Code.gs`

```mermaid
flowchart TD
  DOPOST["doPost() — router"] --> AUTH["cekAdmin / getAdminEmail / getAdminPassword"]
  DOPOST --> PEG["Pegawai: getPegawai, cariPegawai, listPegawaiPublik, simpanPegawai"]
  DOPOST --> DEV["Perangkat: cekPerangkat, daftarPerangkat, setStatusPerangkat, hapusPerangkat"]
  DOPOST --> SPKL["SPKL: getSpklSemua, getSpklDetailSemua, adminSpkl, simpanSpkl, setStatusSpkl, spklSaya"]
  DOPOST --> ABS["Absen: getAbsenSemua, absenTerbuka, absenLembur, rekapLembur, setVerifikasi"]
  DOPOST --> HIT["Perhitungan: hitungSesi, getTarifMap, tarifUntuk, dataPerhitunganApi"]
  DOPOST --> DOK["Dokumen: dataDokumen"]
  DOPOST --> CFG["Tarif & Pengaturan: simpanTarif, getAturan, simpanPengaturan, adminData, adminLogin"]

  PEG & DEV & SPKL & ABS & HIT & DOK & CFG --> HELP["Helper Data: getSheet*, getOrCreateSheet, props, getPengaturan"]
  ABS --> FOTO["Foto: getFolder, simpanFoto"]
  ABS --> GEO["Geo: haversine"]
  HELP --> SHEET[("Sheets")]
  CFG --> PROPS[["Script Properties"]]
  FOTO --> DRIVE[["Drive"]]
  ALL["Util waktu: fmt, pad2, tambahHari, jamKeMenit, isoMinggu, jamStr"] -.dipakai semua.-> DOPOST
```

### Frontend — ketergantungan antar-berkas

```mermaid
flowchart TD
  subgraph shared["Dimuat semua halaman"]
    CONFIG["config.js<br/>CONFIG · getDeviceId · API.post(payload)"]
    UTIL["util.js<br/>helper + SHIM: API.post(action,payload), ok/pesan, jam5"]
  end
  CONFIG --> UTIL
  UTIL --> APP["app.js (index.html)"]
  UTIL --> ADMIN["admin.js (admin.html)"]
  UTIL --> REKAP["rekap.js (rekap.html)"]
  UTIL --> HIT["perhitungan.js (perhitungan.html)"]
  UTIL --> DOK["dokumen.js (dokumen.html)"]
```

> **Catatan lapisan kompatibilitas.** `config.js` (kontrak resmi) memakai
> `API.post(payloadTunggal)` dan amplop `{ status, message }`. Halaman-halaman
> memakai gaya `API.post(action, payload)` serta membaca `res.ok`/`res.pesan`.
> Perbedaan ini dijembatani **sekali** di `util.js` (membungkus `API.post`,
> menambah `ok`/`pesan`, memaparkan `CONFIG`/`API` ke `window`, plus helper
> `jam5()` memangkas `HH:mm:ss`→`HH:mm`).

## Alur permintaan tipikal (sequence)

Contoh: pegawai melakukan **Absen Selesai**.

```mermaid
sequenceDiagram
  autonumber
  participant U as Pegawai (browser)
  participant F as app.js
  participant A as API.post (config+util)
  participant G as doPost (Code.gs)
  participant S as Sheets/Drive

  U->>F: pilih foto + isi hasil kerja + kirim
  F->>F: kompres foto (canvas 1000px q0.7) + ambil GPS
  F->>A: API.post("absenLembur", {foto, hasilKerja, lat, lng})
  A->>G: POST text/plain JSON (+deviceId)
  G->>G: cariPerangkat(deviceId) → status "disetujui"?
  G->>G: absenTerbuka(pegawaiId) → ada Mulai belum ditutup → jenis=Selesai
  G->>S: simpanFoto(Drive) + appendRow(AbsenLembur)
  G-->>A: { status:"success", jenis:"Selesai", message }
  A-->>F: {..., ok:true, pesan}
  F-->>U: tampilkan notifikasi + muat ulang riwayat
```

## Keputusan arsitektur penting

1. **`text/plain` untuk POST** — menghindari CORS *preflight* (OPTIONS) yang
   tidak didukung mulus oleh Web App GAS. Body tetap JSON.
2. **Identitas berbasis perangkat** — pegawai tidak login; `deviceId` (UUID di
   localStorage) menautkan perangkat ke pegawai setelah disetujui admin.
3. **Rahasia via Secret + injeksi build** — URL `/exec` tidak disimpan di repo;
   `deploy.yml` mengganti `__APPS_SCRIPT_URL__` di `config.js` dari
   `secrets.APPS_SCRIPT_URL` saat deploy.
4. **Satu sumber kebenaran perhitungan** — `hitungSesi()` di `Code.gs`; uji
   Node menyalin fungsi ini (harus identik) untuk regresi cepat tanpa GAS.
