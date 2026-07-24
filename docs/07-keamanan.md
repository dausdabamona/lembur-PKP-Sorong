# 07 — Keamanan

Dokumen ini menjelaskan model keamanan **apa adanya** dan **keterbatasan yang
diketahui**. Analisis ancaman terstruktur ada di [`THREAT_MODEL.md`](THREAT_MODEL.md).

## Model identitas

Aplikasi memakai **dua tingkat identitas** yang berbeda kekuatannya:

### 1. Pegawai — identitas berbasis perangkat (lemah, by design)
- `getDeviceId()` membuat UUID di `localStorage` (`lembur_device_id`).
- Perangkat ditautkan ke pegawai (`daftarPerangkat`) lalu **disetujui admin**.
- Setelah `disetujui`, request memuat `deviceId` sebagai "identitas".
- **Bukan login**: tidak ada password pegawai. `deviceId` **dibuat & dikirim
  klien**, sehingga **dapat dipalsukan** — siapa pun yang tahu `deviceId` orang
  lain dapat berpura-pura menjadi perangkat itu.

### 2. Admin — email + password
- Disimpan di Script Properties (`ADMIN_EMAIL`, `ADMIN_PASSWORD`).
- Dicek `cekAdmin(data)`: **email DAN password** harus cocok.
- Frontend menyimpan kredensial di `sessionStorage` dan **mengirimkannya pada
  setiap** request admin (tidak ada token sesi ber-expiry).

## Peran & hak

| Peran | Cara diidentifikasi | Hak |
|---|---|---|
| Publik (anonim) | — | `listPegawai`, `cekPerangkat`, `daftarPerangkat`, `GET` ping |
| Pegawai (perangkat disetujui) | `deviceId` | `spklSaya`, `absenLembur`, `rekapLembur` (milik sendiri) |
| Admin | `email`+`password` | Semua endpoint admin (CRUD, verifikasi, laporan, pengaturan) |

## Titik kepercayaan (trust points)

1. **Deployment "Execute as: Me"** — kode berjalan sebagai pemilik, sehingga
   punya akses penuh ke Spreadsheet & Drive pemilik. Semua kontrol akses ada di
   **dalam kode**, bukan di platform.
2. **Deployment "Access: Anyone (anonymous)"** — endpoint publik; **URL `/exec`
   = permukaan serang**. Kerahasiaan URL bukan kontrol keamanan yang kuat.
3. **HTTPS** — satu-satunya pelindung utama untuk password admin yang dikirim
   di body.
4. **Persetujuan admin atas perangkat** — gerbang agar hanya perangkat yang
   disetujui bisa absen.
5. **Kaitan SPKL** — absen hanya untuk pegawai yang tercantum di SPKL aktif
   (kontrol domain, bukan kontrol keamanan siber).

## Kontrol yang SUDAH ada

- Otorisasi admin diverifikasi di **setiap** endpoint admin (audit ulang: tidak
  ditemukan endpoint admin yang melewatkan `cekAdmin`).
- `rekapLembur` tanpa `adminPassword` **memfilter berdasarkan `pegawaiId`
  perangkat** — data pegawai lain tidak dikembalikan (kecuali `deviceId`
  dipalsukan).
- `spklSaya`/`absenLembur` menolak perangkat non-`disetujui`.
- Password admin **tidak pernah** dikembalikan oleh `adminData`.
- Geofence opsional untuk memastikan absen di area kampus.

## Keterbatasan yang diketahui (jujur)

| # | Keterbatasan | Dampak | Rencana |
|---|---|---|---|
| K1 | `deviceId` dibuat klien → **spoofable** | Bisa membaca rekap pegawai lain bila tahu deviceId | Token perangkat ditandatangani server (jangka panjang) |
| K2 | Password admin **plaintext** di Script Properties + dikirim tiap request | Bocor bila properti/URL/log terekspos | Hash + salt; token sesi (Fase lanjutan) |
| K3 | Endpoint **publik** tanpa rate limiting | Brute-force `adminLogin`; enumerasi `listPegawai` | Audit (Fase 3) + throttle (jangka panjang) |
| K4 | **Formula injection** ke Sheet (input `=...` tidak di-escape) | Formula aktif saat Sheet dibuka admin | Escape prefiks kutip (Fase 2) |
| K5 | **Validasi input minim** (panjang/tipe/format) | Data korup, error tak terduga | Validasi ketat (Fase 2) |
| K6 | Foto Drive dibagikan **"Anyone with link"** | Tautan foto bisa menyebar | Tinjau kebijakan berbagi (jangka panjang) |
| K7 | Error mentah bisa bocor di `doPost` catch | Kebocoran info internal | Amplop error standar (Fase 2) |
| K8 | Tidak ada audit trail | Sulit menelusuri perubahan | AuditLog (Fase 3) |
| K9 | Sheets non-transaksional → race condition | Data tumpang tindih saat konkuren | `LockService` (jangka panjang) |

## Rekomendasi (ringkas)

- **Segera:** ganti `admin123`, isi email admin asli, matikan Mode Uji Coba
  di produksi.
- **Fase 2:** validasi/sanitasi/escape + amplop error standar.
- **Fase 3:** audit trail (login admin, CRUD, approve/blokir, absen, verifikasi,
  ubah pengaturan, generate/ekspor).
- **Jangka panjang:** hash password, token sesi ber-expiry, `LockService`.
