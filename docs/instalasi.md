# Instalasi dan peluncuran Ruang Muse

## 1. Pilih proyek Supabase

| Pilihan | Gunakan ketika | Tindakan |
| --- | --- | --- |
| Proyek yang sudah dipakai Ruang Muse | Melanjutkan studio di Supabase `YOUR_PROJECT_REF` | Pertahankan konfigurasi bawaan untuk frontend. Cek versi Edge Function dan konfigurasi Authentication. |
| Proyek Supabase baru | Membuat lingkungan uji atau instalasi terpisah | Pasang migrasi dan fungsi dari repo. Studio dimulai dengan database baru. |

Bila memakai proyek lama, jangan mengeksekusi migrasi inisialisasi pada tabel yang sudah terpasang. Bandingkan riwayat migrasi dan cadangkan database sebelum membuat perubahan. Tabel dengan data dan akun Google terkait dengan proyek Supabase tempat tabel itu dibuat.

## 2. Pasang backend di proyek baru

1. Buat proyek Supabase. Salin **Project Reference ID** dari Project Settings dan **Publishable key** dari API Keys.
2. Salin `.env.example` menjadi `.env`, lalu isi `PROJECT_REF` dan `SUPABASE_PUBLISHABLE_KEY`.
3. Instal [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). Jalankan dari checkout repo.

```sh
npm run prepare:deploy
npm run build
npm test
cd .deploy
supabase login
supabase link --project-ref "<PROJECT_REF>"
supabase db push --dry-run
supabase db push
supabase secrets set APP_ORIGIN="https://<SUBDOMAIN>"
supabase functions deploy muse-team
```

`prepare:deploy` mengisi `dist/config.js`, membuat direktori kerja CLI di `.deploy`, dan memasukkan URL fungsi dari proyek tujuan ke migrasi sinkronisasi Drive. Jalankan kembali saat pindah proyek. Direktori kerja dan `.env` diabaikan Git. Jangan gunakan secret key sebagai pengganti publishable key.

Keempat migrasi memasang tabel workspace, tabel profil daring lama, jadwal tugas, serta antrean Drive. Periksa bahwa Supabase dapat menjalankan `pg_cron` dan `pg_net`. Job **ruang-muse-tugas-terjadwal** dan **ruang-muse-drive** dijalankan tiap menit. Fungsi membuat bucket privat **ruang-muse-media-v1** saat memerlukan unggahan sementara atau ketika Drive belum terhubung.

Konfigurasi fungsi mematikan pemeriksaan JWT di gateway untuk fungsi `muse-team`. Handler memvalidasi sesi pemilik ke Auth, token pegawai terhadap hash di studio, dan tiket sinkronisasi terhadap antrean. Akses langsung dari klien ke tabel studio dibatasi dengan RLS dan perizinan database.

## 3. Pasang frontend di subdomain

Untuk domain Ruang Muse yang sudah dipilih, ikuti panduan konfigurasi nginx di `deploy/nginx-ruang-kerja-virtual.conf`.

| Pengaturan | Nilai |
| --- | --- |
| Runtime | Node.js ≥ 22.15 |
| Build command untuk proyek bawaan | `npm run build` |
| Build command untuk proyek lain | Jalankan `node scripts/prepare-deploy.mjs` dengan dua variabel publik dari host, lalu `npm run build` |
| Start command | `npm start` |
| Alamat bind | `HOST=0.0.0.0` untuk container. VPS dengan reverse proxy pada mesin yang sama dapat memakai bawaan `127.0.0.1`. |
| Port | `PORT` dari host atau port bawaan 3000 |
| Origin Drive | `APP_ORIGIN=https://<SUBDOMAIN>` di secrets Edge Function |

Hubungkan host ke repo privat melalui izin hosting yang dibatasi ke repo ini. Daftarkan subdomain di hosting, salin target CNAME atau A dan catatan verifikasi yang diberikan penyedia, lalu periksa HTTPS. Pertahankan path saat proxy meneruskan permintaan. Rute `/masuk`, `/ringkasan`, `/ruang`, `/tim`, `/tugas`, `/agenda`, `/koneksi`, `/berkas` dan `/drive` harus dapat dibuka langsung.

`npm start` melayani antarmuka dan aset. Supabase menangani Auth, database, API, Storage, dan penjadwal. Server Node tidak membutuhkan disk untuk menyimpan chat atau hasil kerja. Mode profil daring lama menggunakan jembatan autentikasi khusus situs asal. Di host sendiri, gunakan Google Auth untuk studio daring.

## 4. Aktifkan login Gmail pemilik

Siapkan aplikasi Google Auth di Google Cloud. Lengkapi halaman branding, pilih audience, dan tambahkan email pemilik sebagai test user bila proyek External masih berstatus Testing. Buat OAuth client bertipe **Web application**.

| Pengaturan | Nilai yang dipasang |
| --- | --- |
| Google OAuth → Authorized JavaScript origins | `https://<SUBDOMAIN>` |
| Google OAuth → Authorized redirect URIs | `https://<PROJECT_REF>.supabase.co/auth/v1/callback` |
| Supabase → Authentication → Sign In / Providers → Google | Aktifkan Google lalu isi Client ID dan Client Secret |
| Supabase → Authentication → URL Configuration → Site URL | `https://<SUBDOMAIN>` |
| Supabase → Authentication → URL Configuration → Redirect URLs | `https://<SUBDOMAIN>/masuk` |
| Redirect lokal opsional | `http://127.0.0.1:3000/masuk` |

Untuk Supabase Ruang Muse, callback Google persisnya `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. Salin nilai callback dari Supabase jika memakai proyek lain. Jika mencoba login lokal, tambahkan `http://127.0.0.1:3000` sebagai origin lokal. Host, port dan path yang dipakai browser harus cocok. Selesaikan proses login di tab yang sama agar browser dapat mengembalikan kode PKCE.

Setiap identitas Google yang dapat mendaftar di proyek dapat membuat studio miliknya sendiri. Login Google yang hanya meminta identitas dasar mengikuti pengecualian Google untuk daftar penguji. Jika akses situs harus dibatasi, atur akses hosting atau kebijakan pendaftaran Supabase yang sesuai. Daftar penguji tetap berlaku untuk izin Drive saat proyek masih Testing.

[Panduan Google provider Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google) · [Pengaturan redirect Supabase](https://supabase.com/docs/guides/auth/redirect-urls)

## 5. Uji dan rawat instalasi

1. Aktifkan HTTPS dan buka `/masuk` di tab privat.
2. Masuk dengan Gmail pemilik, pilih nama studio dan jumlah pegawai. Keluar, masuk lagi, lalu pastikan studio yang sama terbuka.
3. Buka `https://<PROJECT_REF>.supabase.co/functions/v1/muse-team/openapi.json` dan pastikan judulnya **Ruang Muse**. Panggilan tanpa kredensial ke fungsi utama harus menghasilkan HTTP 401.
4. Jalankan uji Muse, lampiran dan Drive di [panduan integrasi](integrasi.md).
5. Untuk pembaruan, jalankan pengujian, deploy fungsi bila backend berubah, dan deploy frontend yang berasal dari revisi yang sama. Periksa App Logs dan Edge Function Logs jika rute gagal. Pantau Cron untuk tugas dan Drive.
6. Saat mengubah domain, perbarui DNS, sertifikat, Site URL, allowlist redirect, `APP_ORIGIN`, serta callback Drive OAuth. Uji login dan berkas lagi sebelum mengalihkan pemilik.

| Kendala | Periksa |
| --- | --- |
| Login Google belum aktif | Provider Google harus aktif di Supabase. Status pengaturan dibaca saat tombol ditekan. |
| `redirect_uri_mismatch` | Cocokkan callback consent yang gagal. Login memakai `/auth/v1/callback` di Supabase. Penyimpanan memakai `/drive` di frontend. |
| OAuth gagal setelah Google | Periksa test user, branding, allowlist `/masuk`, tab asal, waktu perangkat, dan origin situs. |
| Aplikasi tidak cocok dengan database | Periksa `dist/config.js` dan deploy Edge Function dari revisi frontend yang sama. |
| Jadwal belum membuat tugas | Periksa waktu WIB, keanggotaan pegawai, dan histori job Cron di Supabase. |
