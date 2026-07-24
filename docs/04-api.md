# 04 — Referensi API (`doPost`)

Semua permintaan: **HTTP POST** ke URL Web App `/exec`, header
`Content-Type: text/plain;charset=utf-8`, body **JSON**. Router: `doPost(e)`
membaca `data.action`.

## Konvensi umum

- **`action`** (string, wajib) memilih endpoint.
- **`deviceId`** (string) otomatis disertakan `API.post` untuk semua request.
- **Endpoint admin** wajib menyertakan **`email`** + **`password`** (dicek oleh
  `cekAdmin`: keduanya harus cocok dengan Script Properties `ADMIN_EMAIL` &
  `ADMIN_PASSWORD`).
- **Amplop respons** (dibuat `jsonOutput`): selalu ada **`status`**
  (`"success"`/`"error"`) dan biasanya **`message`**. Endpoint tertentu
  menambah field data (mis. `pegawai`, `data`, `spkl`).
  > Frontend menambah alias `ok` (=`status==="success"`) dan `pesan`
  > (=`message`) di lapisan `util.js` — lihat [`01-arsitektur.md`](01-arsitektur.md).
- **`GET`** (`doGet`) mengembalikan `{ status:"success", message:"API e-Lembur aktif." }`
  (uji ketersediaan).

Format contoh request memakai gaya `API.post(action, payload)` (frontend);
di kabel yang terkirim adalah objek gabungan `{ action, ...payload, deviceId }`.

---

## Modul: Publik & Pegawai (identitas berbasis perangkat)

### `listPegawai`
Daftar pegawai **aktif** untuk dropdown pendaftaran. *Tanpa auth.*

- **Param:** —
- **Respons:** `{ status, pegawai:[{ id, nama, jenis, unit }] }`

```jsonc
// request
{ "action": "listPegawai", "deviceId": "a1b2..." }
// response
{ "status": "success", "pegawai": [ { "id": "19850101", "nama": "Budi", "jenis": "PNS", "unit": "Umum" } ] }
```

### `daftarPerangkat`
Daftarkan perangkat ini ke seorang pegawai (status awal `pending`).

- **Param:** `pegawaiId` (wajib), `deviceId` (wajib, otomatis)
- **Respons sukses:** `{ status, deviceStatus:"pending", message }`
- **Error:** ID perangkat kosong; pegawai tidak valid/nonaktif. Bila sudah
  terdaftar → `{ status:"success", deviceStatus:<status kini>, message }`.

### `cekPerangkat`
Cek status perangkat saat membuka aplikasi.

- **Param:** `deviceId`
- **Respons:** `{ status, terdaftar:bool, deviceStatus?, pegawaiId?, nama? }`
  (`deviceStatus` ∈ `pending|disetujui|diblokir`)

### `spklSaya`
SPKL aktif yang mencantumkan pegawai perangkat ini untuk **hari ini/kemarin**,
plus status sesi berjalan.

- **Param:** `deviceId`
- **Prasyarat:** perangkat berstatus `disetujui` (else `{status:"error", code}`)
- **Respons:**
  ```jsonc
  { "status":"success", "nama":"Budi", "pegawaiId":"19850101",
    "spkl":[{ "noSpkl","tanggal","rencanaMulai","rencanaSelesai","hariLibur","alasan","uraian" }],
    "absenTerbuka": null /* atau { noSpkl, tanggalLembur, jamMulai } */ }
  ```
- **Error code:** `belum_daftar`, `pending`, `diblokir`.

### `absenLembur`
Catat absen. **Server menentukan Mulai/Selesai**: bila ada Mulai belum ditutup
→ absen ini = **Selesai**; jika tidak → **Mulai**.

- **Param:** `deviceId`, `foto` (data URL base64, **wajib**), `lat`,`lng`,`akurasi`
  (opsional), saat **Mulai**: `noSpkl` (wajib), saat **Selesai**: `hasilKerja` (wajib)
- **Prasyarat:** perangkat `disetujui`; bila geofence aktif (`ABAIKAN_LOKASI=false`)
  wajib dalam radius kampus.
- **Respons:** `{ status:"success", jenis:"Mulai"|"Selesai", message }`
- **Error penting:** `code:"belum_daftar"`, `code:<status>`, foto kosong,
  `code:"butuh_hasil"` (Selesai tanpa hasil kerja), di luar area, `noSpkl` kosong,
  tidak terjadwal, "sudah Mulai & ditutup (1 tanggal = 1 sesi)".

```jsonc
// request (Selesai)
{ "action":"absenLembur", "deviceId":"a1b2...", "foto":"data:image/jpeg;base64,...",
  "hasilKerja":"Menyusun laporan", "lat":-0.87, "lng":131.25, "akurasi":10 }
// response
{ "status":"success", "jenis":"Selesai", "message":"Absen Selesai lembur tercatat ..." }
```

### `rekapLembur`
Rekap baris absen. **Tanpa** `adminPassword` → hanya milik perangkat ini;
**dengan** `adminPassword` yang benar → semua.

- **Param:** `deviceId`; opsional `adminPassword`
- **Respons:** `{ status, isAdmin:bool, data:[{ idPegawai,nama,noSpkl,tanggalLembur,
  jenis,tanggal,jam,hasilKerja,verifikasi,rowIndex }] }`
- **Catatan:** `rowIndex` dipakai `setVerifikasi`. Field foto **tidak** dikirim di
  sini (foto ada di `dataDokumen`).

---

## Modul: Admin — Autentikasi

### `adminLogin`
Verifikasi kredensial admin.

- **Param:** `email`, `password`
- **Respons:** `{ status:"success", message:"Login berhasil." }` atau
  `{ status:"error", message:"Email atau password admin salah." }`

### `adminData`
Muat seluruh data untuk panel admin.

- **Param:** `email`, `password`
- **Respons:**
  ```jsonc
  { "status":"success",
    "perangkat":[{ deviceId,pegawaiId,nama,status,didaftarkan }],
    "pegawai":[{ id,nama,nip,jenis,golongan,jabatan,unit,aktif }],
    "tarif":[{ kode,jenis,golongan,tarifKerja,tarifLibur,uangMakan,pph,keterangan }],
    "aturan":{ maxJamKerja,maxJamLibur,maxJamMinggu,minMenitMakan },
    "pengaturan":{ lat,lng,radius,abaikanLokasi,namaInstansi,adminEmail,
                   namaDirektur,nipDirektur,namaKasubag,nipKasubag,namaPpk,nipPpk } }
  ```
  > `pengaturan` memakai key **`adminEmail`** (bukan `emailAdmin`). Password
  > **tidak** pernah dikembalikan.

---

## Modul: Admin — Pegawai

### `simpanPegawai`
Tambah/ubah pegawai (upsert berdasarkan `id`).

- **Param:** `email`,`password`, `id`(wajib), `nama`(wajib), `nip`, `jenis`
  (∈ PNS/PPPK/PPNPN/PJLP), `golongan`, `jabatan`, `unit`, `aktif`(bool)
- **Respons:** `{ status:"success", message }`
- **Error:** kredensial salah; ID/nama kosong; jenis tidak valid.

---

## Modul: Admin — Perangkat

### `setStatusPerangkat`
- **Param:** `email`,`password`, `deviceId`(target), `statusBaru`
  (∈ `pending`/`disetujui`/`diblokir`)
- **Respons:** `{ status:"success", message }`

### `hapusPerangkat`
- **Param:** `email`,`password`, `deviceId`(target)
- **Respons:** `{ status:"success", message }`

---

## Modul: Admin — SPKL

### `adminSpkl`
- **Param:** `email`,`password`
- **Respons:** `{ status, spkl:[{ rowIndex,noSpkl,tanggalSpkl,sifat,uraian,
  pemberiPerintah,status,dibuat }], detail:[{ rowIndex,noSpkl,idPegawai,nama,
  tanggal,rencanaMulai,rencanaSelesai,hariLibur,alasan }] }`

### `simpanSpkl`
Buat/timpa satu SPKL + seluruh detailnya (nomor sama = edit).

- **Param:** `email`,`password`, `noSpkl`(wajib), `tanggalSpkl`(`YYYY-MM-DD`),
  `sifat`(Individu/Kolektif), `uraian`, `pemberiPerintah`,
  `detail:[{ idPegawai, tanggal, rencanaMulai, rencanaSelesai, hariLibur, alasan }]`
- **Validasi:** tiap `detail.idPegawai` harus ada; `detail.tanggal` `YYYY-MM-DD`;
  minimal 1 detail.
- **Respons:** `{ status:"success", message }`

### `setStatusSpkl`
- **Param:** `email`,`password`, `noSpkl`, `statusBaru`(∈ aktif/selesai/batal)
- **Respons:** `{ status:"success", message }`

---

## Modul: Admin — Tarif & Pengaturan

### `simpanTarif`
Timpa **seluruh** baris tarif.

- **Param:** `email`,`password`,
  `baris:[{ kode,jenis,golongan,tarifKerja,tarifLibur,uangMakan,pph,keterangan }]`
- **Respons:** `{ status:"success", message }`

### `simpanArea`
Timpa **seluruh** area kerja (geofence). *(`adminData` mengembalikan
`areaKerja:[{ nama,tipe,koordinat,radius,aktif }]`.)*

- **Param:** `email`,`password`,
  `baris:[{ nama, tipe("poligon"|"lingkaran"), koordinat, radius, aktif }]`
  - `poligon`: `koordinat = "lat,lng;lat,lng;…"` (≥3 titik), `radius` diabaikan.
  - `lingkaran`: `koordinat = "lat,lng"`, `radius` > 0 (meter).
- **Respons:** `{ status:"success", message }`
- **Catatan:** pegawai ditautkan ke area lewat `simpanPegawai`
  (param `area`; default `"Kampus"`). `absenLembur` memvalidasi GPS terhadap
  geofence area pegawai (poligon = point-in-polygon; lingkaran = jarak ≤ radius).

### `simpanPengaturan`
Ubah Script Properties (parsial — hanya field yang dikirim).

- **Param (semua opsional kecuali kredensial):** `email`,`password`;
  `lat`,`lng`,`radius`,`abaikanLokasi`; `maxJamKerja`,`maxJamLibur`,
  `maxJamMinggu`,`minMenitMakan`; `namaInstansi`; `namaDirektur`,`nipDirektur`,
  `namaKasubag`,`nipKasubag`,`namaPpk`,`nipPpk`; `passwordBaru`(≥6),
  `emailAdminBaru`(mengandung `@`)
- **Respons:** `{ status:"success", message }`
- **Catatan:** `lat/lng/radius` hanya ditulis bila **tidak kosong**.

---

## Modul: Admin — Verifikasi

### `setVerifikasi`
Tandai/hapus tanda verifikasi BAU pada satu baris absen.

- **Param:** `email`,`password`, `rowIndex`(≥2), `ok`(bool)
- **Efek:** menulis `OK`/kosong di kolom Verifikasi (kolom 17) baris tsb.
- **Respons:** `{ status:"success", message }`

---

## Modul: Admin — Laporan/Dokumen

### `dataDokumen`
Data lengkap untuk generator dokumen per SPKL.

- **Param:** `email`,`password`, `noSpkl`
- **Respons:**
  ```jsonc
  { "status":"success",
    "spkl":{ ... }, "detail":[ ... ],
    "absen":[{ idPegawai,nama,noSpkl,tanggalLembur,jenis,tanggal,jam,hasilKerja,verifikasi }],
    "foto":{ "<idPegawai>|<tanggalLembur>|<Jenis>":"<urlDrive>" },
    "pegawai":{ "<id>":{ nip,jenis,golongan,jabatan,unit } },
    "namaInstansi","namaDirektur","nipDirektur","namaKasubag","nipKasubag" }
  ```
  > `dataDokumen` **tidak** mengirim `namaPpk/nipPpk` — frontend mengambil PPK
  > dari `adminData.pengaturan`. Foto diambil dari peta `foto` (bukan dari
  > baris `absen`).

### `dataPerhitungan`
Perhitungan uang lembur untuk satu bulan.

- **Param:** `email`,`password`, `bulan`(`YYYY-MM`)
- **Respons:**
  ```jsonc
  { "status":"success", "bulan":"2026-07", "aturan":{...},
    "rincian":[{ idPegawai,nama,jenisPegawai,golongan,noSpkl,tanggalLembur,hariLibur,
                 jamMulai,jamSelesai,hasilKerja,verifikasi,minggu,durasiMenit,jamDibayar,
                 uangLembur,uangMakan,pphPersen,pph,netto,catatan }],
    "nominatif":[{ idPegawai,nama,nip,jenisPegawai,golongan,jabatan,sesi,totalJam,
                   uangLembur,uangMakan,pph,netto }],
    "namaInstansi","namaPpk","nipPpk","namaKasubag","nipKasubag","namaDirektur","nipDirektur" }
  ```
  > **Bruto tidak dikirim** (frontend menghitung `uangLembur+uangMakan`).
  > Flag > 14 jam/minggu muncul di string `catatan`. Sesi tak lengkap →
  > `jamSelesai` kosong + `catatan`.

---

## Ringkasan matriks auth

| Action | Auth | Milik-sendiri vs semua |
|---|---|---|
| `listPegawai`, `cekPerangkat`, `daftarPerangkat`, `spklSaya`, `absenLembur` | deviceId | milik perangkat |
| `rekapLembur` | deviceId (+opsional adminPassword) | milik perangkat / semua |
| `adminLogin`, `adminData`, `simpanPegawai`, `setStatusPerangkat`, `hapusPerangkat`, `adminSpkl`, `simpanSpkl`, `setStatusSpkl`, `simpanTarif`, `setVerifikasi`, `dataDokumen`, `dataPerhitungan`, `simpanPengaturan` | email+password | admin penuh |

## Contoh error standar

```jsonc
{ "status": "error", "message": "Email atau password admin salah." }
{ "status": "error", "code": "butuh_hasil", "message": "Isi hasil kerja lembur sebelum absen Selesai ..." }
{ "status": "error", "message": "Aksi tidak dikenal: fooBar" }
```

> Pada Fase 2, amplop akan **ditambah** field aditif `errorCode`, `timestamp`,
> `requestId` (tanpa menghapus `status`/`message`/`data`). Dokumen ini akan
> diperbarui saat itu.
