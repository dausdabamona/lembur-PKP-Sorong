# 03 — Struktur Data (Google Sheets)

Basis data adalah **Google Sheets**. Header kolom dibuat/di-perbaiki otomatis
oleh `setup()` dan `perbaikiHeader()`. Baris pertama = header, data mulai baris
2 (`rowIndex` di kode = nomor baris fisik, dimulai dari 2).

> **Keterbatasan yang jujur diakui:** Google Sheets **bukan** DBMS
> transaksional. Tidak ada tipe kolom yang dipaksakan, tidak ada foreign key,
> tidak ada penguncian baris default. Relasi di bawah bersifat **konseptual**
> (dijaga oleh kode), bukan constraint basis data. Penulisan bersamaan dapat
> menimbulkan *race condition*.

## Ringkasan sheet

| Sheet (konstanta) | Nama tab | Fungsi |
|---|---|---|
| `SHEET_PEGAWAI` | `Pegawai` | Master pegawai |
| `SHEET_PERANGKAT` | `Perangkat` | Perangkat terdaftar + status |
| `SHEET_SPKL` | `SPKL` | Header Surat Perintah Kerja Lembur |
| `SHEET_SPKL_DETAIL` | `SPKLDetail` | Baris pegawai/tanggal/jam rencana per SPKL |
| `SHEET_ABSEN` | `AbsenLembur` | Catatan absen Mulai/Selesai |
| `SHEET_TARIF` | `Tarif` | Tarif per jenis pegawai/golongan |
| `SHEET_AREA` | `AreaKerja` | Area kerja + geofence (poligon/lingkaran) per area |

Selain sheet, konfigurasi & rahasia disimpan di **Script Properties** (lihat
[`06-konfigurasi.md`](06-konfigurasi.md)) — bukan di sheet.

## Diagram relasi antar-sheet

```mermaid
erDiagram
  Pegawai      ||--o{ Perangkat   : "ID → ID Pegawai"
  Pegawai      ||--o{ SPKLDetail  : "ID → ID Pegawai"
  SPKL         ||--o{ SPKLDetail  : "No SPKL → No SPKL"
  Pegawai      ||--o{ AbsenLembur : "ID → ID Pegawai"
  SPKL         ||--o{ AbsenLembur : "No SPKL → No SPKL"
  Pegawai      }o--|| Tarif       : "Jenis+Golongan (pencocokan)"

  Pegawai {
    string ID PK
    string Nama
    string NIP_ID
    string JenisPegawai "PNS|PPPK|PPNPN|PJLP"
    string Golongan
    string Jabatan
    string Unit
    string Aktif "ya|tidak"
  }
  Perangkat {
    string DeviceID PK
    string IDPegawai FK
    string Nama
    string Status "pending|disetujui|diblokir"
    datetime Didaftarkan
    datetime Diperbarui
  }
  SPKL {
    string NoSPKL PK
    date   TanggalSPKL
    string Sifat "Individu|Kolektif"
    string UraianTugas
    string PemberiPerintah
    string Status "aktif|selesai|batal"
    datetime Dibuat
  }
  SPKLDetail {
    string NoSPKL FK
    string IDPegawai FK
    string Nama
    date   TanggalLembur
    string RencanaMulai "HH:mm"
    string RencanaSelesai "HH:mm"
    string HariLibur "ya|tidak"
    string Alasan
  }
  AbsenLembur {
    datetime Timestamp
    string DeviceID
    string IDPegawai FK
    string Nama
    string NoSPKL FK
    date   TanggalLembur
    string Jenis "Mulai|Selesai"
    date   Tanggal
    string Jam "HH:mm:ss"
    string Foto "URL Drive"
    number Latitude
    number Longitude
    number Akurasi
    number Jarak
    string LinkLokasi
    string HasilKerja
    string Verifikasi "OK|kosong"
  }
  Tarif {
    string Kode PK
    string JenisPegawai
    string Golongan
    number TarifJamKerja
    number TarifJamLibur
    number UangMakanLembur
    number PPh21
    string Keterangan
  }
```

## Rincian kolom per sheet

### Pegawai (`HEADER_PEGAWAI`)
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | ID | string | `19850101` | Kunci unik (dipakai relasi). Sering = NIP |
| 2 | Nama | string | `Budi Santoso` | Wajib |
| 3 | NIP/ID | string | `198501012010011001` | Untuk dokumen |
| 4 | Jenis Pegawai | enum | `PNS` | `PNS`/`PPPK`/`PPNPN`/`PJLP` |
| 5 | Golongan | string | `III/a` | Untuk PNS; non-PNS `-` |
| 6 | Jabatan | string | `Staf Keuangan` | |
| 7 | Unit | string | `Bagian Umum` | |
| 8 | Aktif | `ya`/`tidak` | `ya` | Non-aktif tidak muncul di dropdown |

### Perangkat (`HEADER_PERANGKAT`)
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | Device ID | string | `a1b2c3-uuid` | Dibuat klien (localStorage) |
| 2 | ID Pegawai | string(FK) | `19850101` | → Pegawai.ID |
| 3 | Nama | string | `Budi Santoso` | Cache nama pegawai |
| 4 | Status | enum | `disetujui` | `pending`/`disetujui`/`diblokir` |
| 5 | Didaftarkan | datetime | `2026-07-20 08:00` | |
| 6 | Diperbarui | datetime | `2026-07-21 09:12` | Diisi saat status berubah |

### SPKL (`HEADER_SPKL`)
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | No SPKL | string | `B.123/PP.9.30/KP.440/VII/2026` | Kunci unik |
| 2 | Tanggal SPKL | date | `2026-07-24` | Format `YYYY-MM-DD` |
| 3 | Sifat | enum | `Kolektif` | `Individu`/`Kolektif` |
| 4 | Uraian Tugas | string | `Penyusunan laporan keuangan` | |
| 5 | Pemberi Perintah | string | `Direktur` | |
| 6 | Status | enum | `aktif` | `aktif`/`selesai`/`batal` |
| 7 | Dibuat | datetime | `2026-07-24 09:00` | |

### SPKLDetail (`HEADER_SPKL_DETAIL`)
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | No SPKL | string(FK) | `B.123/...` | → SPKL.No SPKL |
| 2 | ID Pegawai | string(FK) | `19850101` | → Pegawai.ID |
| 3 | Nama | string | `Budi Santoso` | Cache |
| 4 | Tanggal Lembur | date | `2026-07-24` | |
| 5 | Rencana Mulai | `HH:mm` | `16:00` | |
| 6 | Rencana Selesai | `HH:mm` | `19:00` | |
| 7 | Hari Libur | `ya`/`tidak` | `tidak` | Otomatis dicentang akhir pekan di UI |
| 8 | Alasan | string | `Kejar tenggat SPM` | |

### AbsenLembur (`HEADER_ABSEN`)
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | Timestamp | datetime | `2026-07-24 16:00:03` | Waktu server saat catat |
| 2 | Device ID | string | `a1b2c3-uuid` | |
| 3 | ID Pegawai | string(FK) | `19850101` | → Pegawai.ID |
| 4 | Nama | string | `Budi Santoso` | |
| 5 | No SPKL | string(FK) | `B.123/...` | → SPKL.No SPKL |
| 6 | Tanggal Lembur | date | `2026-07-24` | **Selesai ikut tanggal Mulai** (lintas tengah malam) |
| 7 | Jenis | enum | `Mulai` | `Mulai`/`Selesai` |
| 8 | Tanggal | date | `2026-07-24` | Tanggal aksi (bisa beda dgn Tanggal Lembur) |
| 9 | Jam | `HH:mm:ss` | `16:00:03` | Frontend memangkas ke `HH:mm` |
| 10 | Foto | URL | `https://drive.google.com/...` | Tautan Drive |
| 11 | Latitude | number | `-0.8765` | Boleh kosong |
| 12 | Longitude | number | `131.2543` | Boleh kosong |
| 13 | Akurasi (m) | number | `12` | |
| 14 | Jarak (m) | number | `35` | Dihitung bila lokasi kampus diatur |
| 15 | Link Lokasi | URL | `https://maps.google.com/?q=...` | |
| 16 | Hasil Kerja | string | `Menyusun laporan` | Wajib saat Selesai |
| 17 | Verifikasi | `OK`/kosong | `OK` | Diisi admin via `setVerifikasi` |

### Tarif (`HEADER_TARIF`)
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | Kode | string | `PNS-III` | |
| 2 | Jenis Pegawai | string | `PNS` | Pencocokan ke Pegawai.Jenis |
| 3 | Golongan | string | `III` | Golongan PNS dipetakan `III/a`→`III` |
| 4 | Tarif/Jam Hari Kerja (Rp) | number | `20000` | **Diisi admin per SBM** |
| 5 | Tarif/Jam Hari Libur (Rp) | number | `40000` | |
| 6 | Uang Makan Lembur (Rp) | number | `37000` | |
| 7 | PPh21 (%) | number | `5` | PNS III 5%, IV 15% |
| 8 | Keterangan | string | `Isi sesuai SBM TA berjalan` | |

> **Seed awal:** `setup()` mengisi 7 baris Tarif (PNS I–IV, PPPK, PPNPN, PJLP)
> dengan **nilai Rp 0** — admin **wajib** mengisi nilai sesuai SBM tahun
> anggaran berjalan. Nilai tarif **tidak di-hardcode**.

## Pemetaan tarif ke pegawai (`tarifUntuk`)

Golongan PNS seperti `III/a` dipetakan ke `III` (regex `^(IV|III|II|I)`), lalu
dicari kunci `Jenis|Golongan` (mis. `PNS|III`); non-PNS memakai `Jenis|-`.
Bila tidak ketemu → tarif 0 (aman).

### AreaKerja (`HEADER_AREA`) — geofence per area
| # | Kolom | Tipe | Contoh | Catatan |
|---|---|---|---|---|
| 1 | Nama | string | `Kampus` / `Kapal Latih` | Ditautkan dari Pegawai.Area |
| 2 | Tipe | enum | `poligon` / `lingkaran` | |
| 3 | Koordinat | string | poligon: `lat,lng;lat,lng;…` · lingkaran: `lat,lng` | |
| 4 | Radius (m) | number | `10` | Hanya untuk lingkaran |
| 5 | Aktif | `ya`/`tidak` | `ya` | |

> **Kolom baru pada Pegawai:** `Area` (kolom ke-9) — menautkan pegawai ke satu
> area kerja (default `Kampus`). Saat absen, GPS divalidasi terhadap geofence
> area tsb: **poligon** → *point-in-polygon* (ray casting); **lingkaran** →
> jarak haversine ≤ radius. ABK contohnya di area **Kapal Latih** (lingkaran
> 10 m), pegawai kampus di **Kampus** (poligon pagar luar). Seed awal `setup()`:
> Kampus (poligon 6 titik) + Kapal Latih (lingkaran 10 m).

## Catatan integritas & konkurensi

- **Timpa saat edit SPKL** (`simpanSpkl`): menghapus semua baris SPKL & detail
  bernomor sama lalu menulis ulang — **tidak atomik**; bila dua admin menyimpan
  bersamaan, hasil bisa tercampur.
- **`setVerifikasi`/`setStatus*`**: pola baca-ubah-tulis pada `rowIndex` —
  rentan bila baris bergeser akibat penghapusan bersamaan.
- Rekomendasi jangka panjang: `LockService` untuk operasi tulis kritis
  (lihat [`AUDIT.md`](AUDIT.md) §10).
