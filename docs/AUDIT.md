# AUDIT MENYELURUH — e-Lembur Poltek KP Sorong

> Dokumen ini adalah ringkasan audit arsitektur, keamanan, dan performa
> aplikasi **e-Lembur**. Bersifat **apa adanya** (deskriptif) — menggambarkan
> kondisi kode saat audit, bukan kondisi ideal. Untuk detail per topik, lihat
> tautan di [Peta Dokumentasi](#peta-dokumentasi).
>
> Tanggal audit: 2026-07-24 · Basis: commit terakhir cabang
> `claude/elembur-poltek-kp-sorong-qsoa4i`.

## 1. Ringkasan aplikasi

e-Lembur adalah **pencatat lembur + generator dokumen** berbasis SOP
PM-SMM-03-002 (Lembur & Uang Makan Lembur) Politeknik KP Sorong. Aplikasi
**tidak** menggantikan persetujuan lembur — SPKL tetap ditandatangani Direktur
secara manual; aplikasi mencatat SPKL **setelah** terbit, lalu pegawai hanya
bisa absen bila namanya tercantum pada SPKL aktif.

| Aspek | Kenyataan |
|---|---|
| Frontend | Situs statis GitHub Pages, HTML/CSS/JS vanilla, **tanpa build step** |
| Backend | Google Apps Script (satu berkas `Code.gs`, ~768 baris, **prosedural**) |
| Database | Google Sheets (6 sheet data) + Script Properties (konfigurasi & rahasia) |
| Berkas biner | Foto absen disimpan di Google Drive |
| Identitas pegawai | Berbasis **perangkat** (deviceId di localStorage), bukan login |
| Identitas admin | Email + password (disimpan di Script Properties) |
| Komunikasi | `fetch` POST `text/plain` (menghindari preflight CORS) → JSON |
| Uji otomatis | `test/logika-lembur.test.js` (13 kasus, logika perhitungan murni) |

## 2. Diagram arsitektur (tingkat tinggi)

```mermaid
flowchart LR
  subgraph Klien["Perangkat pengguna (browser)"]
    HP["📱 Pegawai — index.html"]
    ADM["🖥️ Admin — admin/rekap/perhitungan/dokumen.html"]
  end

  subgraph Pages["GitHub Pages (situs statis)"]
    CFG["js/config.js — CONFIG, getDeviceId, API.post"]
    UTL["js/util.js — helper + lapisan kompatibilitas"]
    APP["js/app.js · admin.js · rekap.js · perhitungan.js · dokumen.js"]
  end

  subgraph GAS["Google Apps Script (Web App /exec)"]
    ROUTE["doPost / doGet — router 19 action"]
    LOGIC["Fungsi bisnis: pegawai, perangkat, SPKL, absen, hitung, dokumen"]
  end

  subgraph Data["Penyimpanan Google"]
    SHEET[("Google Sheets — 6 sheet")]
    PROPS[["Script Properties — config & rahasia"]]
    DRIVE[["Google Drive — foto"]]
  end

  HP --> APP
  ADM --> APP
  APP --> CFG --> ROUTE
  APP --> UTL
  ROUTE --> LOGIC
  LOGIC --> SHEET
  LOGIC --> PROPS
  LOGIC --> DRIVE
```

Detail lengkap: [`01-arsitektur.md`](01-arsitektur.md).

## 3. Daftar modul

Kode **prosedural** (bukan berorientasi objek), jadi "modul" di sini berarti
*kelompok fungsi berdasarkan tanggung jawab* (backend) dan *berkas IIFE per
halaman* (frontend). Lihat diagram relasi modul di
[`01-arsitektur.md`](01-arsitektur.md).

**Backend (`google-apps-script/Code.gs`)** — kelompok fungsi:
Routing · Pegawai · Perangkat · SPKL · Absen Lembur · Rekap · Perhitungan ·
Dokumen · Tarif & Pengaturan · Admin (auth) · Helper Data · Foto (Drive) ·
Util Waktu.

**Frontend (`js/`)**:
`config.js` (konfigurasi + API), `util.js` (helper bersama + shim
kompatibilitas), `app.js` (pegawai), `admin.js` (panel admin), `rekap.js`,
`perhitungan.js`, `dokumen.js`.

## 4. Kelebihan

1. **Sederhana & murah**: tanpa server, tanpa build, mudah dipasang satker.
2. **Selaras SOP**: kontrol "lembur atas perintah tertulis" ditegakkan (absen
   hanya bila ada SPKL aktif yang mencantumkan pegawai — `spklSaya`/
   `absenLembur`).
3. **Logika perhitungan teruji**: 13 kasus di `test/logika-lembur.test.js`
   (pembulatan jam, batas harian, uang makan ≥2 jam, PPh, lintas tengah malam).
4. **Kontrak API konsisten**: amplop `{ status, message, ... }` seragam via
   `jsonOutput()`; frontend dibungkus lapisan kompatibilitas di `util.js`.
5. **Bukti kuat**: absen wajib foto tagging + GPS + hasil kerja (bahan laporan).
6. **Backward-compatible by design**: nilai tarif tidak di-hardcode; parameter
   (batas jam, lokasi, pejabat) dapat diubah admin lewat Script Properties.

## 5. Kekurangan

1. **Validasi input minim**: banyak endpoint tidak memeriksa panjang/tipe/
   format string sebelum menulis ke Sheet. → *target Fase 2*.
2. **Risiko formula injection**: nilai string ditulis apa adanya ke Sheet
   (tidak diberi prefiks kutip pada `= + - @`). → *target Fase 2*.
3. **Tidak ada audit trail**: perubahan data/aksi admin tidak tercatat. →
   *target Fase 3*.
4. **Tidak ada backup otomatis**: hanya mengandalkan Google Sheets. →
   *target Fase 4*.
5. **Fungsi besar & duplikasi**: pola `cekAdmin` + amplop error diulang di
   hampir semua endpoint; beberapa fungsi panjang (`absenLembur`,
   `dataPerhitunganApi`). → *target Fase 5*.
6. **Error mentah bisa bocor**: `doPost` mengembalikan `err.message` mentah
   pada exception tak terduga. → *target Fase 2*.
7. **Uji terbatas pada logika murni**: interaksi Sheet/Drive/GAS tidak
   ter-cover uji otomatis (keterbatasan wajar GAS). → *target Fase 6*.

## 6. Prioritas perbaikan

| # | Perbaikan | Fase | Dampak | Usaha |
|---|---|---|---|---|
| 1 | Validasi + sanitasi input + escape formula | 2 | Tinggi | Sedang |
| 2 | Amplop respons standar aditif + try/catch/finally | 2 | Tinggi | Sedang |
| 3 | Audit trail (sheet AuditLog) | 3 | Tinggi | Sedang |
| 4 | Backup otomatis + SOP restore | 4 | Tinggi | Sedang |
| 5 | Refactor duplikasi & fungsi besar | 5 | Sedang | Sedang |
| 6 | Perluas test + CI (lint + test sebelum deploy) | 6 | Sedang | Kecil |
| 7 | Dashboard sistem + profiling baca/tulis Sheet | 7 | Sedang | Sedang |

## 7. Risiko keamanan (ringkas)

Analisis lengkap: [`07-keamanan.md`](07-keamanan.md) &
[`THREAT_MODEL.md`](THREAT_MODEL.md).

| Risiko | Tingkat | Catatan |
|---|---|---|
| Endpoint publik (akses "Anyone") → enumerasi & brute-force | **Medium** | Siapa pun dengan URL bisa memanggil `listPegawai`, `daftarPerangkat`, mencoba `adminLogin` |
| Password admin plaintext di Script Properties + dikirim tiap request | **Medium** | Tidak ada token sesi; mitigasi utama = HTTPS |
| `deviceId` buatan klien → dapat dipalsukan | **Medium** | Filter data "milik sendiri" (`rekapLembur`) bergantung pada deviceId |
| Formula injection ke Sheet | **Medium** | Nilai `=...` dari input bisa aktif saat Sheet dibuka |
| Foto Drive "Anyone with link" | **Low–Medium** | Tautan dapat menyebar |
| Tidak ada rate limiting / audit | **Medium** | Susah mendeteksi penyalahgunaan (audit → Fase 3) |

## 8. Risiko performa (ringkas)

Analisis lengkap: [`PERFORMANCE.md`](PERFORMANCE.md) *(akan diisi Fase 7)*.

- **Baca sheet berulang**: `cariPegawai`/`cariPerangkat` memanggil
  `getPegawai()`/`getDataPerangkat()` (baca seluruh sheet) tiap panggilan;
  di dalam loop (`simpanSpkl`, `dataPerhitunganApi`) bisa berkali-kali.
- **Tulis per-baris**: `appendRow` di dalam `forEach` (mis. `simpanSpkl`,
  `simpanTarif`) — banyak round-trip; idealnya batch `setValues`.
- **`getDataRange().getValues()`** membaca seluruh sheet termasuk kolom foto
  (URL panjang) meski tidak semua dipakai.
- Skala satker kecil (puluhan–ratusan baris) → dampak nyata masih rendah,
  tetapi perlu diperhatikan saat data tumbuh (kuota GAS 6 menit/eksekusi).

## 9. Rekomendasi jangka pendek (0–1 bulan)

1. Fase 2: validasi/sanitasi/escape + amplop respons standar aditif.
2. Fase 3: audit trail agar setiap perubahan tercatat (pengendalian intern).
3. Fase 4: backup otomatis harian/mingguan/bulanan + SOP restore teruji.
4. Ganti password admin awal (`admin123`) dan email admin sesungguhnya.

## 10. Rekomendasi jangka panjang (1–6 bulan)

1. Pertimbangkan token sesi admin ber-expiry (ganti pengiriman password tiap
   request) — tetap dalam batas kemampuan GAS.
2. Hash password admin (mis. SHA-256 + salt) alih-alih plaintext.
3. Kunci penulisan kritis dengan `LockService` untuk mengurangi race Sheet.
4. Pertimbangkan migrasi data ke basis data transaksional bila volume &
   konkurensi meningkat (Sheets bukan DBMS transaksional).
5. Uji end-to-end frontend otomatis (mis. Playwright + backend tiruan).

## Peta dokumentasi

| Berkas | Isi |
|---|---|
| [`01-arsitektur.md`](01-arsitektur.md) | Komponen, alur, batas sistem (Mermaid) |
| [`02-bisnis-proses.md`](02-bisnis-proses.md) | Proses bisnis end-to-end (flowchart) |
| [`03-struktur-data.md`](03-struktur-data.md) | Sheet: kolom, tipe, contoh, relasi |
| [`04-api.md`](04-api.md) | Semua action `doPost`: parameter, respons, error |
| [`05-deployment.md`](05-deployment.md) | Pasang Apps Script, deploy, Secret, Pages |
| [`06-konfigurasi.md`](06-konfigurasi.md) | Script Properties, config.js, parameter admin |
| [`07-keamanan.md`](07-keamanan.md) | Model identitas, peran, titik kepercayaan, batasan |
| [`08-backup-recovery.md`](08-backup-recovery.md) | Kondisi backup saat ini + gap |
| [`09-troubleshooting.md`](09-troubleshooting.md) | Gejala → penyebab → solusi |
| [`10-coding-standard.md`](10-coding-standard.md) | Standar dari kode yang ada |
| [`THREAT_MODEL.md`](THREAT_MODEL.md) | STRIDE + OWASP Top 10 + CWE + data-flow |
