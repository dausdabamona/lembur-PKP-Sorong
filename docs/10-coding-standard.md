# 10 — Standar Koding (deskriptif)

> Standar ini **menggambarkan kode yang ADA sekarang**, bukan aspirasi. Tujuan:
> perubahan baru konsisten dengan gaya yang sudah berjalan. Bila suatu poin
> ingin diperketat, lakukan lewat fase perbaikan (mis. Fase 2/5), jangan
> mengubah gaya secara sepihak.

## Bahasa & penamaan

- **Seluruh teks UI, komentar, dan pesan: Bahasa Indonesia.**
- Nama fungsi/variabel: **camelCase**, deskriptif, Bahasa Indonesia
  (`cariPegawai`, `simpanSpkl`, `hitungSesi`, `absenTerbuka`).
- Konstanta modul: **UPPER_SNAKE_CASE** (`SHEET_PEGAWAI`, `DEFAULT_MAX_JAM_KERJA`,
  `HEADER_ABSEN`).
- Fungsi util pendek boleh disingkat wajar (`fmt`, `pad2`, `esc`, `jam5`).

## Backend (Google Apps Script — prosedural)

- **Satu berkas** `Code.gs`, dikelompokkan dengan komentar pemisah
  `/* ===== NAMA MODUL ===== */`.
- Gaya **prosedural**: fungsi global, tanpa `class`.
- Amplop respons **selalu** lewat `jsonOutput(obj)` →
  `ContentService ... setMimeType(JSON)`; objek memuat `status`
  (`"success"`/`"error"`) dan biasanya `message`.
- **Guard admin di awal**: `if (!cekAdmin(data)) return jsonOutput({status:"error", ...});`
- **Validasi ringkas**: cek keberadaan/format lalu `return` error lebih awal
  (early return), bukan `throw`.
- Baca sheet lewat helper `getSheet<Nama>()` + `getDataRange().getValues()`,
  `values.shift()` membuang header, `.map()` ke objek ber-`rowIndex`.
- Waktu diformat via `fmt(date, pola)` dengan zona `TZ = "GMT+9"` (WIT).
- Campuran `const`/`let`/`var` mengikuti kode sekitarnya (GAS V8). Loop indeks
  memakai `var i` pada beberapa tempat — pertahankan konsistensi lokal.

### Pola respons saat ini (yang akan diperluas Fase 2)
```js
function contohEndpoint(data) {
  if (!cekAdmin(data)) return jsonOutput({ status: "error", message: "..." });
  // ... validasi param wajib, early return bila salah ...
  // ... aksi ...
  return jsonOutput({ status: "success", message: "..." /*, field data */ });
}
```
> **Catatan:** saat ini belum semua endpoint dibungkus `try/catch/finally`
> individual; hanya `doPost` yang punya `try/catch` global (mengembalikan
> `err.message` mentah). Perketat di Fase 2 (amplop standar aditif).

## Frontend (vanilla JS, tanpa build)

- **Satu IIFE per berkas**: `(function () { "use strict"; ... })();` — tidak ada
  modul ES, tidak ada bundler.
- **Kompatibilitas Chrome Android lama**: hindari `optional chaining` (`?.`) dan
  fitur sangat baru; utamakan `var`/fungsi biasa di dalam IIFE halaman.
- **Keamanan DOM**: **selalu** `Util.esc(x)` sebelum menaruh data ke
  `innerHTML`.
- **State fetch**: tiap panggilan API memakai pola loading → `.then` → `.catch`
  → **`.finally`** (mengembalikan tombol ke keadaan semula).
- **Foto**: kompres via `Util.kompresFoto` (canvas 1000px, kualitas 0.7) sebelum
  kirim.
- **Uang**: selalu **integer**; tampilan `Util.rupiah` → `Rp 1.234.567`
  (titik ribuan).
- **Jam dari backend**: `HH:mm:ss` → tampilkan `Util.jam5()` = `HH:mm`.
- **Akses global**: `CONFIG`, `API`, `getDeviceId` (dari `config.js`) + `Util`
  (dari `util.js`). Halaman memanggil `API.post(action, payload)` (gaya shim).

### Pola halaman
```js
(function () {
  "use strict";
  var U = window.Util, API = window.API;
  var $ = function (id) { return document.getElementById(id); };
  // ... state lokal, fungsi render, event ...
  document.addEventListener("DOMContentLoaded", function () { /* wire events + init */ });
})();
```

## HTML / CSS

- **HTML**: satu berkas per halaman; kelas Bahasa Indonesia (`kartu`, `badge`,
  `banner`, `tabel-bungkus`). Struktur "view" di-toggle dengan kelas `hidden`.
- **CSS**: **satu berkas** `css/style.css` untuk semua halaman; variabel di
  `:root` (`--biru`, `--amber`, `--radius`), aksen biru tua `#1e3a8a` + amber
  `#d97706`. Tap target ≥ 44px. Blok cetak `@media print` untuk dokumen A4.
- Ikon memakai emoji (`⏱`, `🗂`, `🧮`, `🖨`) — tanpa pustaka ikon eksternal.

## Uji (Node)

- Uji logika **murni** di `test/*.test.js`, dijalankan `node test/<nama>.test.js`.
- `test/logika-lembur.test.js` menyalin fungsi murni dari `Code.gs`
  (`hitungSesi`, `isoMinggu`, pemetaan tanggal) — **salinan harus identik**
  dengan `Code.gs`.
- **Gate regresi**: uji harus **lulus penuh** di akhir setiap fase yang
  menyentuh kode.

## Git & commit

- **Conventional Commits Bahasa Indonesia**: `feat:`, `fix:`, `docs:`,
  `refactor:`, `test:`, `chore:` + deskripsi ringkas Bahasa Indonesia.
  Contoh: `feat(keamanan): validasi input dan escape formula`.
- Commit **kecil & sering**, satu tujuan per commit.
- Satu **fase = satu (atau sedikit) commit** dengan pesan sesuai instruksi fase.

## Yang sengaja TIDAK dilakukan (batasan sadar)

- Tidak ada framework/bundler/TypeScript (target: statis sederhana).
- Tidak ada ORM/DBMS (memakai Sheets — lihat keterbatasan di
  [`03-struktur-data.md`](03-struktur-data.md)).
- Tidak ada login pegawai (identitas berbasis perangkat — lihat
  [`07-keamanan.md`](07-keamanan.md)).
