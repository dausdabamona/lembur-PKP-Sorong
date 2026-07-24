# THREAT MODEL — e-Lembur Poltek KP Sorong

Metodologi: **STRIDE** (kategori ancaman) + pemetaan **OWASP Top 10 (2021)** +
**CWE**. Skor risiko = kombinasi *Dampak* × *Kemungkinan* → **High / Medium /
Low**. Konteks: satker kecil, data absensi/keuangan lembur (nominal terbatas),
tanpa PII sensitif tinggi selain NIP/nama.

## Data-Flow Diagram dengan trust boundary

```mermaid
flowchart TB
  subgraph EXT["🌐 Zona tidak tepercaya (publik)"]
    U1["Pegawai (browser HP)"]
    U2["Admin (browser)"]
    ATK["Penyerang (punya URL /exec)"]
  end

  subgraph TB1["── Trust boundary: situs statis GitHub Pages ──"]
    FE["HTML/CSS/JS (config.js, util.js, *.js)"]
  end

  subgraph TB2["── Trust boundary: Google Apps Script (akun satker) ──"]
    API["doPost / doGet (router + otorisasi in-code)"]
    LOGIC["Fungsi bisnis + hitungSesi"]
  end

  subgraph TB3["── Data store (akun Google pemilik) ──"]
    SHEET[("Sheets")]
    PROPS[["Script Properties (ADMIN_PASSWORD)"]]
    DRIVE[["Drive (foto, Anyone-with-link)"]]
  end

  U1 & U2 -->|HTTPS| FE
  ATK -.->|HTTPS langsung ke /exec| API
  FE -->|POST text/plain JSON + deviceId| API
  U2 -->|email+password di body| API
  API --> LOGIC
  LOGIC --> SHEET
  LOGIC --> PROPS
  LOGIC --> DRIVE

  classDef trust fill:#eef2ff,stroke:#1e3a8a;
  class TB2,TB3 trust
```

Aliran melewati **tiga batas kepercayaan**: (1) klien → Pages, (2) Pages/klien
→ Web App, (3) Web App → penyimpanan Google. Batas paling kritis adalah **(2)**
karena Web App berakses *Anyone* — penyerang bisa melewati frontend dan memukul
`/exec` langsung.

## Analisis STRIDE

### S — Spoofing (pemalsuan identitas)
| ID | Ancaman | OWASP / CWE | Dampak | Kemungkinan | Skor | Mitigasi |
|---|---|---|---|---|---|---|
| S1 | `deviceId` dipalsukan untuk menyamar perangkat pegawai lain (baca rekap) | A07 / CWE-290, CWE-346 | Sedang (bocor rekap pegawai lain) | Sedang (deviceId sederhana, perlu tahu nilainya) | **Medium** | Token perangkat ditandatangani server; jangan pakai deviceId sbg satu-satunya identitas |
| S2 | Brute-force `adminLogin` (endpoint publik, tanpa throttle) | A07 / CWE-307 | Tinggi (ambil alih admin) | Sedang (password lemah `admin123` bila tak diganti) | **High** | Wajib ganti password kuat; audit percobaan (Fase 3); throttle/lockout |

### T — Tampering (pengubahan data)
| ID | Ancaman | OWASP / CWE | Dampak | Kemungkinan | Skor | Mitigasi |
|---|---|---|---|---|---|---|
| T1 | **Formula injection**: input diawali `= + - @` aktif saat Sheet dibuka | A03 / CWE-1236 | Sedang (eksfiltrasi via `IMPORTRANGE`/`HYPERLINK`, korupsi data) | Sedang | Prefiks kutip untuk nilai berbahaya (Fase 2) |
| T2 | Payload manipulatif (panjang/tipe tak tervalidasi) merusak baris Sheet | A03 / CWE-20 | Sedang | Sedang | Validasi tipe/panjang/format (Fase 2) |
| T3 | Race condition tulis (`simpanSpkl` delete+append, `setVerifikasi` rowIndex) | CWE-362 | Sedang (data tumpang tindih) | Rendah (konkurensi rendah) | `LockService` pada tulis kritis |

### R — Repudiation (penyangkalan)
| ID | Ancaman | OWASP / CWE | Dampak | Kemungkinan | Skor | Mitigasi |
|---|---|---|---|---|---|---|
| R1 | Tidak ada audit trail → perubahan data/aksi admin tak terlacak | A09 / CWE-778 | Sedang (pengendalian intern lemah) | Tinggi (memang belum ada) | Sheet **AuditLog** (Fase 3) |

### I — Information Disclosure (kebocoran informasi)
| ID | Ancaman | OWASP / CWE | Dampak | Kemungkinan | Skor | Mitigasi |
|---|---|---|---|---|---|---|
| I1 | `ADMIN_PASSWORD` plaintext + dikirim tiap request | A02 / CWE-256, CWE-319 | Tinggi | Rendah–Sedang (butuh akses properti/log/MITM) | **Medium** | Hash+salt; token sesi; pastikan HTTPS |
| I2 | Enumerasi `listPegawai` oleh anonim (nama pegawai) | A01 / CWE-200 | Rendah (nama bukan rahasia tinggi) | Tinggi | Terima sebagai risiko rendah; audit akses |
| I3 | Error mentah bocor via `doPost` catch (`err.message`) | A05 / CWE-209 | Rendah–Sedang | Sedang | Amplop error standar tanpa detail internal (Fase 2) |
| I4 | Foto Drive "Anyone with link" | A01 / CWE-200 | Sedang (foto lokasi kerja) | Rendah | Tinjau kebijakan berbagi; folder terbatas |

### D — Denial of Service
| ID | Ancaman | OWASP / CWE | Dampak | Kemungkinan | Skor | Mitigasi |
|---|---|---|---|---|---|---|
| D1 | Spam `daftarPerangkat`/`absenLembur` (foto besar) menguras kuota GAS/Drive | A04 / CWE-770, CWE-400 | Sedang (layanan berhenti sampai kuota pulih) | Sedang | Batasi ukuran payload/foto (Fase 2); audit; kuota Google |
| D2 | Payload sangat besar memicu error/limit eksekusi 6 menit | CWE-400 | Rendah | Rendah | Batas ukuran + validasi |

### E — Elevation of Privilege
| ID | Ancaman | OWASP / CWE | Dampak | Kemungkinan | Skor | Mitigasi |
|---|---|---|---|---|---|---|
| E1 | Memanggil endpoint admin tanpa kredензial | A01 / CWE-862 | Tinggi | Rendah (semua endpoint admin memanggil `cekAdmin`) | **Low** (kontrol sudah ada) | Pertahankan; tambah uji regresi otorisasi |
| E2 | Pegawai membaca data pegawai lain via parameter | A01 / CWE-639 (IDOR) | Sedang | Rendah–Sedang (butuh deviceId valid) | **Medium** | Verifikasi kepemilikan by deviceId (sudah ada) + token perangkat |

## Ringkasan skor

| Skor | Ancaman |
|---|---|
| **High** | S2 (brute-force admin bila password lemah) |
| **Medium** | S1, I1, T1, T2, I4, D1, E2 |
| **Low** | E1, R1(operasional), I2, I3, T3, D2 |

## Rencana mitigasi bertahap

- **Fase 2 (keamanan backend):** T1, T2, I3, D1/D2 (validasi, sanitasi, escape,
  batas ukuran, amplop error standar).
- **Fase 3 (audit trail):** R1, dan deteksi S2/D1.
- **Jangka panjang:** S1/E2 (token perangkat), I1 (hash + token sesi), T3
  (`LockService`), I4 (kebijakan berbagi foto), throttle `adminLogin`.

## Aset & dampak (konteks)

| Aset | Sensitivitas | Bila bocor/rusak |
|---|---|---|
| Data absen & perhitungan lembur | Sedang | Salah bayar, sengketa |
| Kredensial admin | Tinggi | Ambil alih seluruh data |
| Nama/NIP pegawai | Rendah–Sedang | Privasi terbatas |
| Foto tagging | Sedang | Info lokasi/kegiatan |
