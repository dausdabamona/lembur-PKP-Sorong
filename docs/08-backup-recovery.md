# 08 — Backup & Recovery

> **Status saat ini (jujur):** aplikasi **belum memiliki backup otomatis** dan
> **belum ada SOP restore**. Dokumen ini mencatat kondisi apa adanya + gap.
> Implementasi backup otomatis + SOP restore dijadwalkan **Fase 4**.

## Kondisi saat ini (apa adanya)

| Komponen | Perlindungan yang ada | Sumber |
|---|---|---|
| Data Sheets | **Riwayat versi Google Sheets** (otomatis, bawaan Google) | File → Version history |
| Foto (Drive) | Ada di Drive; **Trash 30 hari** bila terhapus | Google Drive |
| Kode `Code.gs` | Versi deployment Apps Script + **repo Git** | GAS "Manage deployments" / GitHub |
| Frontend | **Repo Git** (GitHub) | GitHub |
| Konfigurasi (Script Properties) | **Tidak ada backup** khusus | — |

Artinya: bila baris Sheet terhapus/tertimpa, pemulihan hanya bisa lewat
**Version history** Google (manual, per file, granularitas terbatas), bukan
dari cadangan terjadwal milik satker.

## Gap yang teridentifikasi

1. **Tidak ada salinan terjadwal** (harian/mingguan/bulanan) ke lokasi
   terpisah — bila Spreadsheet rusak/terhapus permanen, tidak ada cadangan
   mandiri.
2. **Tidak ada retensi** yang dikelola (berapa lama cadangan disimpan).
3. **Tidak ada SOP restore** tertulis + langkah verifikasi hasil restore.
4. **Script Properties** (termasuk parameter & nama pejabat) tidak dicadangkan.
5. **Tidak ada uji pemulihan** berkala (restore drill).
6. Ketergantungan penuh pada satu akun Google (single point of failure).

## Rencana (akan diisi Fase 4)

Fase 4 akan menambahkan:
- `backupHarian()`, `backupMingguan()`, `backupBulanan()` — menyalin seluruh
  Spreadsheet ke folder Drive `Backup <NamaApp>/harian|mingguan|bulanan`
  dengan nama berisi tanggal; retensi contoh: harian 14, mingguan 8, bulanan 12.
- Pemasang **trigger time-driven** (harian, mingguan Senin, bulanan tanggal 1).
- Fungsi bantu **restore** (menyalin cadangan ke Spreadsheet **baru**, tidak
  menimpa produksi otomatis) + SOP langkah demi langkah + verifikasi.

## SOP darurat sementara (sebelum Fase 4)

Sampai backup otomatis tersedia, lakukan manual:

1. **Cadangan manual mingguan:** buka Spreadsheet → **File → Make a copy** →
   simpan ke folder `Backup e-Lembur/manual` dengan nama `e-Lembur YYYY-MM-DD`.
2. **Ekspor CSV** rekap/perhitungan penting dari aplikasi (tombol Ekspor CSV di
   `rekap.html`/`perhitungan.html`) dan simpan di penyimpanan satker.
3. **Catat Script Properties** (screenshot/registry manual) setelah tiap
   perubahan pengaturan penting.
4. **Restore manual:** dari salinan, **File → Make a copy** menjadi Spreadsheet
   baru, **verifikasi** jumlah baris & beberapa nilai kunci, baru arahkan
   deployment ke salinan tsb bila benar-benar perlu.

> Verifikasi sebelum dipakai: bandingkan jumlah baris tiap sheet, cek beberapa
> baris absen terakhir, dan pastikan sheet Tarif berisi nilai (bukan Rp 0).
