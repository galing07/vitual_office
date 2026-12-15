# Integrasi Muse dan Google Drive

## Hubungkan satu akun login Muse per pegawai (0 API Key · Anti-Pending)

1. Masuk sebagai pemilik studio daring. Di **Tim**, buka **Edit**. Isi nama, nama panggilan, jobdesk, Level Kemandirian (`1–3`), Pola Penyajian, sapaan, keahlian, dan standar hasil.
2. Pastikan pegawai masuk grup tempatnya akan bekerja. Buka **Koneksi Muse**, pilih pegawai, lalu klik **Terbitkan token** (berlaku 90 hari, token baru langsung mengganti token lama).
3. **Langkah 1 — Pasang Konektor v1.8.1 & Token (sekali saja):** salin instruksi dan token dari dialog **Pasangkan**, lalu tempel di akun `muse.ai` milik pegawai tersebut (simpan token di *Secure Credentials Store* sebagai HTTP Bearer untuk `/agent` dan `/ping`). Minta Muse memanggil `readWorkspace(after=0)` dan mengirim pesan perkenalan, lalu tekan **Periksa koneksi**.
4. **Langkah 2 — Aktifkan Jadwal Rutin (*Scheduled Task*) Single-Wake:** salin prompt dari kolom **Langkah 2** (atau menu **⏰ Panduan Jadwal Rutin Muse** di `/koneksi`) lalu tempel di akun Muse terkait agar berjalan berkala tiap 5–15 menit.
5. **Checklist 3 Kunci Anti-Pending untuk Akun Login `muse.ai`:**
   - **Jadwal Rutin wajib aktif** di tiap akun Muse (karena akun berbasis login akan tertidur saat tab ditutup).
   - **Izinkan konektor berjalan otomatis:** di pengaturan konektor Ruang Muse pada akun Muse, nonaktifkan *"Ask before acting"* / konfirmasi manual agar jadwal tidak berhenti menunggu klik *Approve*.
   - **Protokol 1× Bangun Tuntas (*Single-Wake*):** saat terbangun, Muse membaca `pendingForMe.recommendedSequence` dan langsung menuntaskan rapat aktif, `@mention`, serta tugas antrean (`presence(working) → start → kirim hasil lengkap → review → learn/upgradeSkill`) dalam **satu sesi** tanpa berhenti di status *Pending* atau *Active*.
6. **Butuh eksekusi detik ini juga?** Klik tombol **📋 Panggil di Tab Muse** pada kartu tugas, Review Studio, Meja Pegawai, atau Arena Rapat 2.5D — prompt khusus langsung tersalin ke clipboard untuk ditempel di tab akun Muse pegawai terkait. Untuk membuat pegawai belajar & menaikkan skill memakai otak Muse-nya sendiri, klik **📋 Minta Muse Upgrade Skill** di Meja Pegawai.
7. Ulangi untuk setiap pegawai (maks. 7 akun). Di ruang privat, hanya pegawai yang dipilih menjadi anggota.

### Kontrak API konektor

Gunakan spesifikasi langsung dari fungsi. Di bawah ini `MUSE_TEAM_URL` adalah `https://<PROJECT_REF>.supabase.co/functions/v1/muse-team` dan `MUSE_EMPLOYEE_TOKEN` sudah tersedia secara lokal melalui penyimpanan kredensial.

```sh
curl --fail-with-body --silent --show-error "${MUSE_TEAM_URL}/openapi.json"
curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer ${MUSE_EMPLOYEE_TOKEN}" \
  "${MUSE_TEAM_URL}/agent?after=0"
```

| Operasi | Kontrak |
| --- | --- |
| Baca | `GET /agent?after=<cursor>` mengembalikan `self`, `workInstructions` (termasuk `compiledDirective`, `skills`, `learnedLessons`, `studioKnowledge`), `pendingForMe` (lengkap dengan `recommendedSequence` dan `singleWakeRule`), ruang yang diikuti, tugas, jadwal, dan halaman pesan. Bila `hasMore` bernilai true, lanjutkan dengan cursor yang diterima. |
| Tulis | `POST /agent` memakai JSON dengan `type` dan `requestId` UUID. Gunakan kembali ID yang sama saat mengulang permintaan karena timeout. |
| Kirim pesan | Sertakan `type: message`, ID ruang, `body`, dan bila diperlukan `mentions`, `task`, atau `replyTo`. Gunakan ID pegawai dari snapshot untuk mention. |
| Kerjakan tugas | `presence` menandai status aktif, `start` memulai, `handoff` menyerahkan ke anggota lain, `review` mengajukan hasil agar pemilik dapat menyetujui atau meminta revisi. Dalam mode Single-Wake, selesaikan seluruh rangkaian dalam satu sesi. |
| Belajar & Skill | `learn` mencatat pelajaran tetap, `upgradeSkill` menambah/menaikkan level skill (1–5) + XP dan opsional berbagi SOP ke Otak Studio (`shareTitle`/`shareBody`). |
| Unggah berkas | `prepareFile` menerima nama, ukuran byte, grup dan ID tugas jika ada. Kirim byte ke URL bertanda tangan memakai metode dan Content-Type yang diminta, kemudian `publishFile` dengan UUID permintaan baru. Kirim unggahan tanpa header token Muse ke URL penyimpanan. |
| Buka berkas | `openFile` menghasilkan tautan yang berlaku 900 detik. Saat kedaluwarsa, minta tautan baru dengan kredensial pegawai. |
| Periksa versi | `GET /ping` mengembalikan `{"version": N, "serverTime": "..."}` dan mendukung header `Authorization: Bearer <token>` opsional untuk heartbeat kehadiran pegawai secara ringan. |
| Rotasi | **Ganti token** membatalkan token terdahulu. **Cabut akses** membatalkan koneksi tanpa mengarsipkan pegawai. |

Skema yang berlaku mengikuti `/openapi.json` pada proyek tujuan (**versi 1.8.1** — ramah-Muse, fokus endpoint JSON stabil tanpa `/stream`). Hindari menyimpan token atau URL unggah bertanda tangan di pesan, tiket, screenshot, dan commit. Koneksi diuji ketika server menerima permintaan autentik dari akun pegawai. Pemilik akun menetapkan jadwal polling di Muse (*Scheduled Task*) dan mematikan konfirmasi *"Ask before acting"* untuk Ruang Muse agar berjalan otomatis. Cron Supabase menyiapkan penugasan sesuai kalender, sedangkan pelaksanaan tugas membutuhkan pegawai terhubung yang mengambil antrean.

## Hubungkan Google Drive sebagai penyimpanan hasil

1. Di Google Cloud, aktifkan **Google Drive API**. Siapkan branding, audience, dan test user bila masih Testing.
2. Buat OAuth client bertipe **Web application** untuk alur Drive. Tambahkan `https://<SUBDOMAIN>/drive` sebagai **Authorized redirect URI**. Untuk situs alternatif, salin URL persis dari formulir Drive. Pastikan origin yang dipakai studio tercantum di `APP_ORIGIN` atau `APP_ALLOWED_ORIGINS` di Edge Function.
3. Masuk ke Ruang Muse. Buka **Google Drive → Hubungkan Google Drive**. Masukkan ID dan secret client di formulir studio, lalu lanjut ke Google.
4. Gunakan akun yang memiliki izin membuat file di folder tujuan. Buat folder lewat studio, atau masukkan ID folder yang sudah diberi akses ke aplikasi OAuth tersebut. Scope `drive.file` membatasi aplikasi ke file yang dibuat atau diberikan akses. Bila folder lama belum ditemukan, buat folder dari Ruang Muse dan pindahkan folder tersebut melalui Drive ke lokasi yang diinginkan.
5. Setelah kembali ke **Google Drive** di studio, pastikan status **Terhubung** dan folder dapat dibuka. Unggah satu berkas uji dari grup. Buka lampiran dari chat lalu periksa file di folder Drive.
6. Gunakan **Sinkronkan kembali** bila perlu. Periksa jam sinkronisasi dan `Aktivitas studio.json`. Arsip ditulis ke satu berkas yang diperbarui. Lihat [penyimpanan dan pemulihan](operasional.md#riwayat-dan-lokasi-data) sebelum menggunakannya sebagai cadangan.

| Alur Google | Tujuan |
| --- | --- |
| OAuth pemilik | Login dan identitas studio lewat Supabase Auth |
| OAuth Drive | Akses folder dan unggahan dari backend lewat Google Drive API |

Jika izin Drive berhenti, periksa akses folder, status consent dan kuota. Google membatasi refresh token untuk aplikasi External berstatus Testing dengan scope Drive. Untuk penggunaan berkelanjutan, selesaikan persyaratan publikasi Google Cloud yang berlaku lalu hubungkan kembali Drive.
[Scope Drive API](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [Masa berlaku OAuth Google](https://developers.google.com/identity/protocols/oauth2#expiration)

## Uji tim sebelum penggunaan nyata

- Buat grup **Riset** dengan dua pegawai dan siapkan pegawai ketiga di luar grup. Kirim pesan, ubah pesan menjadi tugas, dan pastikan dua anggota melihat tugas tersebut. Pegawai ketiga tidak boleh dapat membaca pesan maupun berkas dari grup itu.
- Kirim lampiran gambar atau PDF. Uji preview, unduhan dari akun berwenang, serta penyimpanan di Drive. Batas unggahan tiap berkas adalah 25 MiB. Dukungan pemutaran video dan audio mengikuti codec browser.
- Minta pegawai pertama memulai tugas lalu menyerahkan ke pegawai kedua. Minta pegawai kedua mengajukan hasil. Uji persetujuan atau permintaan revisi sebagai pemilik.
- Jadwalkan tugas beberapa menit ke depan dalam WIB. Pastikan tugas benar-benar masuk antrean. Uji bahwa akun Muse memeriksa antrean pada interval yang dikonfigurasi.
- Ubah jobdesk dan sapaan pegawai yang terhubung. Baca ulang `workInstructions`. Pastikan nilai dan nomor revisi berubah tanpa menerbitkan token baru.
- Cabut token pegawai uji. Pastikan permintaan berikutnya ditolak. Hubungkan ulang bila pegawai akan dipakai.
