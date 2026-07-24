# 05 — Deployment

Dua bagian yang harus disambungkan: **backend** (Apps Script Web App) dan
**frontend** (GitHub Pages). URL Web App disuntik ke frontend saat build.

## Prasyarat

- Akun Google satker (pemilik Spreadsheet backend).
- Akses tulis ke repo GitHub `dausdabamona/lembur-PKP-Sorong`.
- Spreadsheet backend: `1TG4Si3tAPMAFxj21a8VYwQjPpZZs6VBzh2165WApmFU`.

## Langkah 1 — Backend (Google Apps Script)

```mermaid
flowchart LR
  A["Buka Spreadsheet backend"] --> B["Ekstensi → Apps Script"]
  B --> C["Tempel google-apps-script/Code.gs"]
  C --> D["Set zona waktu proyek = Asia/Jayapura<br/>(appsscript.json)"]
  D --> E["Jalankan fungsi setup() sekali<br/>(izinkan akses Sheets & Drive)"]
  E --> F["Deploy → New deployment → Web app"]
  F --> G["Execute as: Me · Access: Anyone"]
  G --> H["Salin URL diakhiri /exec"]
```

1. Buka Spreadsheet → **Ekstensi → Apps Script**.
2. Tempel isi `google-apps-script/Code.gs` (ganti berkas `Code.gs` default).
   Sesuaikan `appsscript.json` (zona waktu `Asia/Jayapura`, `runtimeVersion: V8`).
3. Jalankan fungsi **`setup`** satu kali. Google akan meminta izin akses
   Spreadsheet & Drive → **Allow**. `setup()` membuat 6 sheet + header, menyemai
   Tarif (Rp 0), dan mengisi Script Properties default (termasuk
   `ADMIN_PASSWORD = admin123`).
4. **Deploy → New deployment → pilih tipe "Web app"**:
   - **Execute as:** *Me* (pemilik) — agar bisa menulis Sheet/Drive pemilik.
   - **Who has access:** *Anyone* — frontend statis memanggil tanpa login Google.
   - Klik **Deploy**, salin **URL** yang berakhiran `/exec`.

> Setiap kali `Code.gs` berubah signifikan, buat **New version** pada deployment
> yang sama (atau "Manage deployments" → edit → New version) agar URL tetap.

## Langkah 2 — Hubungkan frontend (Secret + Pages)

1. GitHub repo → **Settings → Secrets and variables → Actions → New repository
   secret**: nama **`APPS_SCRIPT_URL`**, nilai = URL `/exec` dari Langkah 1.
2. GitHub repo → **Settings → Pages → Build and deployment → Source: GitHub
   Actions**.
3. Push ke branch `main` **atau** jalankan workflow **"Deploy ke GitHub Pages"**
   secara manual (`workflow_dispatch`).

Alur workflow (`.github/workflows/deploy.yml`):

```mermaid
flowchart LR
  P["push ke main / manual"] --> C["Checkout"]
  C --> S["sed: __APPS_SCRIPT_URL__ → secrets.APPS_SCRIPT_URL di js/config.js"]
  S --> G{Secret kosong?}
  G -- Ya --> ERR["::error:: gagal (exit 1)"]
  G -- Tidak --> U["upload-pages-artifact (seluruh repo)"]
  U --> D["deploy-pages → situs terbit"]
```

- Placeholder di `js/config.js`: `APPS_SCRIPT_URL: "__APPS_SCRIPT_URL__"`.
- Workflow **gagal sengaja** bila Secret belum diisi (mencegah deploy tanpa
  backend).
- Situs terbit di **`https://dausdabamona.github.io/lembur-PKP-Sorong/`**.

## Langkah 3 — Konfigurasi awal (admin)

Login `admin.html` — **email `dausdaba@polikpsorong.ac.id` + password
`admin123`** (nilai awal `setup()`; keduanya wajib cocok):

1. **Pengaturan → ganti password** (WAJIB) & email admin.
2. **Pegawai** — tambah data pegawai (PNS/PPPK/PPNPN/PJLP).
3. **Tarif** — isi nilai **sesuai SBM tahun anggaran berjalan**.
4. **Pengaturan** — nama Direktur/Kasubag/PPK + NIP, lokasi kampus + radius,
   dan **matikan Mode Uji Coba** (`ABAIKAN_LOKASI=false`) saat produksi.

## Uji lokal (tanpa deploy)

Ganti sementara `APPS_SCRIPT_URL: "__APPS_SCRIPT_URL__"` di `js/config.js`
dengan URL `/exec`, lalu:

```bash
python3 -m http.server 8080
# buka http://localhost:8080/index.html
```

> Jangan commit URL `/exec` yang asli ke repo — kembalikan placeholder sebelum
> commit.

## Verifikasi pasca-deploy

- `GET <URL>/exec` → `{"status":"success","message":"API e-Lembur aktif."}`.
- Buka situs → daftar perangkat → setujui di admin → absen Mulai/Selesai →
  cek `rekap.html`.
- Jalankan regresi lokal: `node test/logika-lembur.test.js` (13/13).
