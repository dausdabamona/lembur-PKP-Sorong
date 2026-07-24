# 06 — Konfigurasi

Konfigurasi tersebar di tiga tempat: **Script Properties** (backend, rahasia &
parameter), **`js/config.js`** (frontend), dan **sheet Tarif** (nilai uang).

## A. Script Properties (backend)

Disimpan di proyek Apps Script (`PropertiesService.getScriptProperties()`).
Diisi default oleh `setup()`; diubah admin lewat `simpanPengaturan`
(dipetakan dari nama camelCase di request ke KUNCI_UPPER_SNAKE).

| Kunci | Default | Diubah via | Keterangan |
|---|---|---|---|
| `ADMIN_EMAIL` | `dausdaba@polikpsorong.ac.id` | `emailAdminBaru` | Email login admin |
| `ADMIN_PASSWORD` | `admin123` | `passwordBaru` (≥6) | **Plaintext** — WAJIB diganti |
| `ABAIKAN_LOKASI` | `true` | `abaikanLokasi` | `true` = Mode Uji Coba (geofence mati) |
| `KAMPUS_LAT` | — | `lat` | Latitude pusat kampus |
| `KAMPUS_LNG` | — | `lng` | Longitude pusat kampus |
| `KAMPUS_RADIUS` | — | `radius` | Radius geofence (meter) |
| `MAX_JAM_KERJA` | `3` | `maxJamKerja` | Batas jam lembur/hari kerja |
| `MAX_JAM_LIBUR` | `8` | `maxJamLibur` | Batas jam lembur/hari libur |
| `MAX_JAM_MINGGU` | `14` | `maxJamMinggu` | Batas jam/minggu (flag saja) |
| `MIN_MENIT_MAKAN` | `120` | `minMenitMakan` | Ambang uang makan lembur |
| `NAMA_INSTANSI` | `Politeknik Kelautan dan Perikanan Sorong` | `namaInstansi` | Kop dokumen |
| `NAMA_DIREKTUR` / `NIP_DIREKTUR` | kosong | `namaDirektur`/`nipDirektur` | TTD SPKL |
| `NAMA_KASUBAG` / `NIP_KASUBAG` | kosong | `namaKasubag`/`nipKasubag` | TTD nominatif/pengantar |
| `NAMA_PPK` / `NIP_PPK` | `Firdaus Dabamona` / kosong | `namaPpk`/`nipPpk` | TTD laporan/hadir |

> **Catatan keamanan:** `ADMIN_PASSWORD` disimpan **plaintext** dan dikirim di
> setiap request admin. Lihat [`07-keamanan.md`](07-keamanan.md).

### Nilai turunan
- `getAturan()` → `{ maxJamKerja, maxJamLibur, maxJamMinggu, minMenitMakan }`.
- `getPengaturan()` → lokasi + `abaikanLokasi` + nama/NIP pejabat + instansi.

## B. `js/config.js` (frontend)

```js
const CONFIG = {
  APPS_SCRIPT_URL: "__APPS_SCRIPT_URL__", // diganti saat deploy
  OFFSET_JAM: 9,      // WIT (informasi tampilan)
  LABEL_ZONA: "WIT"
};
```

- **`APPS_SCRIPT_URL`** — placeholder `__APPS_SCRIPT_URL__` diganti nilai Secret
  `APPS_SCRIPT_URL` oleh workflow (`sed`). Jangan hardcode URL asli di repo.
- **`getDeviceId()`** — membuat/menyimpan UUID di `localStorage`
  (`lembur_device_id`).
- **`API.post(payload)`** — POST `text/plain` JSON; `util.js` membungkusnya agar
  menerima `API.post(action, payload)` dan menambah `ok`/`pesan`.

### Kunci penyimpanan browser
| Penyimpanan | Kunci | Isi |
|---|---|---|
| localStorage | `lembur_device_id` | UUID perangkat |
| localStorage | `lembur_admin_device` | Penanda perangkat admin (redirect index → admin) |
| sessionStorage | `lembur_admin_pw` | Password admin (sesi tab) |
| sessionStorage | `lembur_admin_email` | Email admin (sesi tab) |

## C. Sheet Tarif (nilai uang)

Diisi admin lewat menu **Tarif** (`simpanTarif`). **Wajib** sesuai SBM tahun
anggaran berjalan; **tidak** di-hardcode. Lihat [`03-struktur-data.md`](03-struktur-data.md).

## Parameter yang boleh diubah admin (ringkas)

- Batas jam (kerja/libur/minggu), ambang uang makan.
- Lokasi kampus + radius + Mode Uji Coba.
- Identitas instansi + pejabat (Direktur/Kasubag/PPK) + NIP.
- Email & password admin.
- Seluruh baris Tarif.
