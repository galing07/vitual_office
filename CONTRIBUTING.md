# Panduan Kontribusi (Contributing)

Terima kasih telah tertarik berkontribusi pada **Ruang Kerja Virtual (Ruang Muse)**! Proyek ini berlisensi **GNU GPL v3.0 (`GPL-3.0-or-later`)** sehingga setiap kontribusi yang masuk akan dirilis di bawah lisensi yang sama.

## Prinsip Utama Kode

1. **Zero Production Dependencies:** Jangan menambahkan dependensi npm di `dependencies`. Gunakan API standar Node.js `>=22.15` & Deno (`fetch`, `crypto`, `FormData`, Web APIs).
2. **Strict CSP 100%:** Dilarang menulis atribut inline `style="..."` di seluruh modul `dist/*.js` atau HTML yang dirender. Gunakan kelas CSS di `dist/studio.css` (tanpa `!important`).
3. **Anggaran Bundle & Performa:** Jaga ukuran aset ter-minify tetap berada di bawah batas uji (`tests/tahap-5-performa.test.js`).
4. **Jangan Pernah Commit Rahasia:** Pastikan `.env`, token, Chat ID, atau domain pribadi tidak pernah masuk ke diff.

## Alur Pengembangan

```bash
# 1. Fork & clone repositori
git clone https://github.com/kangaman/ruang-kerja-virtual.git
cd ruang-kerja-virtual

# 2. Jalankan build & seluruh unit test (wajib lulus 100%)
npm run build
npm test

# 3. Jalankan server lokal untuk uji visual
npm run dev
```

## Mengajukan Pull Request

- Buat branch deskriptif (`feat/nama-fitur` atau `fix/nama-perbaikan`).
- Sertakan unit test di `tests/` untuk fitur baru atau perbaikan bug.
- Pastikan `npm run build` dan `npm test` lulus **0 gagal** sebelum mengajukan PR.
