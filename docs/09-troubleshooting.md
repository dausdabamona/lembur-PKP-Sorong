# 09 — Troubleshooting

Format: **Gejala → Kemungkinan penyebab → Solusi**. Untuk konteks endpoint,
lihat [`04-api.md`](04-api.md).

## Frontend / umum

### Situs tampil tapi semua aksi gagal ("Gagal menghubungi server")
- **Penyebab:** `APPS_SCRIPT_URL` masih placeholder `__APPS_SCRIPT_URL__`
  (Secret belum diisi atau workflow belum jalan), atau URL `/exec` salah.
- **Solusi:** isi Secret `APPS_SCRIPT_URL`, jalankan ulang workflow Pages,
  pastikan `GET <URL>/exec` mengembalikan `{"status":"success",...}`.

### Perubahan di HP tidak muncul / versi lama
- **Penyebab:** cache browser / service GitHub Pages.
- **Solusi:** hard refresh, tunggu propagasi Pages, cek workflow "Deploy ke
  GitHub Pages" sukses (hijau).

### Foto gagal terkirim / lambat
- **Penyebab:** foto terlalu besar / sinyal lemah.
- **Solusi:** frontend sudah mengompres (canvas 1000px, q0.7); pastikan izin
  kamera & koneksi. Bila tetap gagal, ulangi di sinyal lebih baik.

## Pendaftaran & absen (pegawai)

### "Perangkat belum terdaftar" padahal sudah daftar
- **Penyebab:** `deviceId` berubah (localStorage terhapus / mode incognito /
  ganti browser).
- **Solusi:** daftar ulang perangkat; hindari incognito; jangan hapus data
  situs. Admin setujui perangkat baru.

### "Perangkat berstatus 'pending'/'diblokir'"
- **Penyebab:** belum disetujui / diblokir admin.
- **Solusi:** admin buka menu **Perangkat** → **Setujui** (atau ubah dari
  diblokir). Endpoint: `setStatusPerangkat`.

### "Tidak ada SPKL aktif untuk Anda hari ini"
- **Penyebab:** belum ada SPKL, SPKL bukan status `aktif`, tanggal lembur bukan
  hari ini/kemarin, atau pegawai tidak tercantum di detail.
- **Solusi:** admin buat/aktifkan SPKL dengan tanggal & nama yang benar
  (`simpanSpkl`, `setStatusSpkl`).

### Absen Selesai ditolak: "Isi hasil kerja ..." (`butuh_hasil`)
- **Penyebab:** absen kedua otomatis jadi Selesai dan wajib hasil kerja.
- **Solusi:** isi kolom Hasil Kerja sebelum kirim.

### "Anda di luar area kampus"
- **Penyebab:** geofence aktif (`ABAIKAN_LOKASI=false`) dan posisi > radius,
  atau lokasi kampus/radius salah, atau GPS tidak akurat.
- **Solusi:** pastikan berada di kampus & GPS aktif; admin cek `KAMPUS_LAT/LNG/
  RADIUS`; untuk uji coba, aktifkan Mode Uji Coba (`ABAIKAN_LOKASI=true`).

### "Anda sudah absen Mulai untuk SPKL ini ... (1 tanggal = 1 sesi)"
- **Penyebab:** satu pegawai hanya boleh satu sesi per SPKL per tanggal lembur.
- **Solusi:** bila memang perlu sesi terpisah, gunakan SPKL/tanggal berbeda,
  atau perbaiki data lewat admin.

### Lembur lintas tengah malam masuk tanggal yang salah?
- **Klarifikasi:** ini **benar by design** — Selesai memakai **Tanggal Lembur =
  tanggal Mulai**, jadi sesi 21:00–00:30 tetap tercatat pada tanggal mulai.

## Admin

### Tidak bisa login admin
- **Penyebab:** email **atau** password salah (keduanya wajib cocok), atau
  belum `setup()`.
- **Solusi:** gunakan email & password yang benar; nilai awal
  `dausdaba@polikpsorong.ac.id` / `admin123`. Jika lupa, ubah lewat Apps Script
  → Project Settings → Script Properties (`ADMIN_EMAIL`/`ADMIN_PASSWORD`).

### Nominatif/perhitungan Rp 0 semua
- **Penyebab:** sheet **Tarif** masih Rp 0 (belum diisi SBM).
- **Solusi:** menu **Tarif** → isi nilai sesuai SBM TA berjalan (`simpanTarif`).

### Sesi "belum diverifikasi" (baris kuning) di perhitungan
- **Penyebab:** BAU belum menandai kehadiran.
- **Solusi:** `rekap.html` (mode admin) → **Verifikasi** (`setVerifikasi`).

### Dokumen: nama pejabat / PPK kosong
- **Penyebab:** Script Properties nama/NIP pejabat belum diisi.
- **Solusi:** **Pengaturan** → isi Direktur/Kasubag/PPK + NIP.

## Backend (Apps Script)

### Error "Aksi tidak dikenal: ..."
- **Penyebab:** `action` salah ketik / versi frontend-backend beda.
- **Solusi:** samakan nama action (lihat [`04-api.md`](04-api.md)); redeploy.

### Perubahan `Code.gs` tidak berpengaruh
- **Penyebab:** deployment memakai versi lama.
- **Solusi:** Deploy → Manage deployments → **New version**.

### Eksekusi lambat / timeout (6 menit)
- **Penyebab:** data besar + banyak baca/tulis Sheet per-baris.
- **Solusi:** optimasi baca sekali/batch tulis (rencana Fase 7); kurangi rentang
  data yang diproses.

## Regresi & CI

### `node test/logika-lembur.test.js` gagal
- **Penyebab:** logika `hitungSesi`/pemetaan tanggal berubah dan salinan uji
  tidak sinkron, atau ada bug.
- **Solusi:** samakan fungsi murni di uji dengan `Code.gs`; perbaiki hingga
  13/13 lulus sebelum menyatakan selesai.
