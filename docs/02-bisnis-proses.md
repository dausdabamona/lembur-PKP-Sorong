# 02 — Proses Bisnis End-to-End

Aplikasi memetakan tahapan SOP PM-SMM-03-002 ke fitur. Aplikasi **mencatat**
setelah persetujuan manual terbit; ia **bukan** alat persetujuan.

## Peta SOP → aplikasi

| Tahap SOP | Di aplikasi | Action backend |
|---|---|---|
| Permohonan lembur (individu/kolektif) | `dokumen.html` cetak blanko permohonan | — (manual) |
| SPKL diterbitkan & ditandatangani Direktur | Admin mencatat SPKL di `admin.html` | `simpanSpkl` |
| Pelaksanaan lembur | Pegawai absen Mulai/Selesai + foto di `index.html` | `absenLembur` |
| Laporan kegiatan + foto | `dokumen.html` generate laporan per SPKL | `dataDokumen` |
| Verifikasi kehadiran (BAU) | Admin tandai "OK" di `rekap.html` | `setVerifikasi` |
| Perhitungan & pembayaran | `perhitungan.html` daftar + nominatif | `dataPerhitungan` |

## Alur besar (end-to-end)

```mermaid
flowchart TD
  A([Kebutuhan lembur]) --> B["Pegawai/unit ajukan permohonan<br/>(blanko dari dokumen.html, ttd basah)"]
  B --> C{"Disetujui atasan<br/>& Direktur?"}
  C -- Tidak --> Z([Selesai — tidak lembur])
  C -- Ya --> D["Direktur terbitkan SPKL (ttd basah)"]
  D --> E["Admin catat SPKL + daftar pegawai/tanggal/jam<br/>(admin.html → simpanSpkl)"]
  E --> F["Pegawai daftarkan perangkat<br/>(index.html → daftarPerangkat)"]
  F --> G{Admin setujui<br/>perangkat?}
  G -- Tidak --> F
  G -- Ya --> H["Absen MULAI + foto + GPS<br/>(absenLembur → jenis Mulai)"]
  H --> I["Absen SELESAI + foto + hasil kerja<br/>(absenLembur → jenis Selesai)"]
  I --> J["Admin verifikasi kehadiran<br/>(rekap.html → setVerifikasi = OK)"]
  J --> K["Hitung uang lembur + uang makan − PPh<br/>(perhitungan.html → dataPerhitungan)"]
  K --> L["Generate dokumen: SPKL, laporan+foto,<br/>daftar hadir (dokumen.html → dataDokumen)"]
  L --> M([Pembayaran sesuai daftar nominatif])
```

## Sub-alur 1 — Pendaftaran perangkat pegawai

```mermaid
flowchart TD
  A([Buka index.html di HP]) --> B["cekPerangkat(deviceId)"]
  B --> C{terdaftar?}
  C -- Belum --> D["Pilih nama (listPegawai) → daftarPerangkat"]
  D --> E["Status: pending"]
  C -- Ya, pending --> E
  C -- Ya, disetujui --> H([Bisa absen])
  C -- Ya, diblokir --> X([Tampil pesan diblokir])
  E --> F["Admin buka menu Perangkat<br/>(adminData) → setStatusPerangkat = disetujui"]
  F --> H
```

## Sub-alur 2 — Absen lembur (server menentukan Mulai/Selesai)

```mermaid
flowchart TD
  A([Pegawai kirim absen + foto]) --> B{Perangkat<br/>disetujui?}
  B -- Tidak --> X([Ditolak])
  B -- Ya --> C{"Geofence aktif<br/>(ABAIKAN_LOKASI=false)?"}
  C -- Ya --> C1{Dalam radius<br/>kampus?}
  C1 -- Tidak --> X2([Ditolak: di luar area])
  C1 -- Ya --> D
  C -- Tidak --> D{"Ada sesi Mulai<br/>belum ditutup?<br/>(absenTerbuka)"}
  D -- Ya --> E{hasilKerja terisi?}
  E -- Tidak --> X3([Ditolak: butuh_hasil])
  E -- Ya --> F["Catat jenis = Selesai<br/>(tanggalLembur ikut Mulai → aman lintas tengah malam)"]
  D -- Tidak --> G{"noSpkl valid & pegawai<br/>tercantum utk hari ini/kemarin?"}
  G -- Tidak --> X4([Ditolak: tidak terjadwal])
  G -- Ya --> H{"Sudah pernah Mulai<br/>di SPKL+tanggal ini?"}
  H -- Ya --> X5([Ditolak: 1 tanggal = 1 sesi])
  H -- Tidak --> I["Catat jenis = Mulai"]
  F --> Y([Sukses])
  I --> Y
```

## Sub-alur 3 — Perhitungan (server, dari pasangan absen)

```mermaid
flowchart TD
  A([dataPerhitungan bulan YYYY-MM]) --> B["Ambil semua AbsenLembur bulan tsb"]
  B --> C["Kelompokkan per (pegawai|SPKL|tanggalLembur)<br/>Mulai + Selesai = satu sesi"]
  C --> D["hitungSesi(): durasi → jam penuh (bulat bawah)<br/>→ batas maks/hari → uang lembur + uang makan − PPh"]
  D --> E["Akumulasi jam per minggu ISO → flag > 14 jam/minggu"]
  E --> F["rincian[] (per sesi) + nominatif[] (per pegawai)"]
  F --> G([Tampilkan tab Perhitungan & Nominatif, cetak/CSV])
```

Aturan perhitungan (parameter dapat diubah admin; nilai default):

- Durasi → **jam penuh** dengan pembulatan **ke bawah** (`Math.floor`).
- Batas **3 jam/hari kerja**, **8 jam/hari libur** (`MAX_JAM_KERJA/LIBUR`).
- **Uang makan lembur** bila durasi **≥ 120 menit** (`MIN_MENIT_MAKAN`).
- **PPh 21** dihitung dari **bruto** (uang lembur + uang makan) × persen golongan
  (PNS III 5%, IV 15%).
- Akumulasi **> 14 jam/minggu** → hanya **penanda** (catatan), tidak memotong.
- Sesi tak lengkap / durasi tak wajar (≤0 atau > 16 jam) → **0** + catatan.
