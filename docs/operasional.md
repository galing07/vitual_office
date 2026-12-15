# Mengelola studio

## Siapkan tim dan grup

1. Di **Ringkasan**, gunakan **Atur studio** untuk mengganti nama ruang kerja. Dari **Grup kerja**, buat grup untuk jenis pekerjaan yang membutuhkan anggota berbeda.
2. Di **Tim**, gunakan pencarian nama, nama panggilan, jabatan, keahlian, atau jobdesk. Untuk pegawai baru, isi profil dari templat atau masukkan jabatan dan jobdesk sendiri. Studio mendukung 3–7 pegawai aktif.
3. Tetapkan **nama lengkap** untuk direktori dan **nama panggilan** untuk chat. Isi **sapaan untuk pemilik** bila pegawai harus memakai panggilan tertentu ketika menyapa. Gunakan **standar hasil** untuk menetapkan format dan kriteria penerimaan. Isi **batas keputusan** untuk menjelaskan tindakan yang perlu persetujuan.
4. Dari **Meja kerja**, lihat profil, grup dan tugas terbuka pegawai. Atur keanggotaan lewat **Informasi grup → Edit grup**. Semua pegawai aktif otomatis berada di grup utama.
5. Alihkan tugas terbuka dan batalkan jadwal aktif pegawai sebelum mengarsipkan. Arsip mempertahankan riwayat dan mencabut konektor. Saat dipulihkan, pegawai kembali ke grup utama. Tambahkan lagi ke grup lain dan terbitkan token baru bila diperlukan.

Contoh profil untuk editor. Gunakan nama **Sena Rahmat** dengan nama panggilan **Sena** dan sapaan **Pak Direktur**. Jobdesk-nya meninjau naskah. Hasilnya berupa draf Markdown dan daftar koreksi. Minta persetujuan pemilik sebelum menyatakan naskah siap terbit. Catatan kerja dapat memuat pedoman gaya yang berlaku khusus untuk studio.

## Jalankan pekerjaan

- **Percakapan.** Pilih grup, kirim pesan, sebut pegawai, balas kutipan, cari pesan, atau jadikan pesan sebagai tugas. Tab **Berkas** dan **Aktivitas** menampilkan bahan serta perubahan pekerjaan di grup itu.
- **Papan tugas.** Isi penanggung jawab, jenis, brief, hasil, prioritas dan tenggat WIB. Cari judul atau isi brief. Gabungkan filter pegawai, grup, jenis, dan prioritas. Buka tugas untuk mengubah rincian. Tugas selesai bisa diedit setelah dibuka kembali.
- **Tinjauan.** Gunakan Ringkasan untuk melihat hasil yang menunggu keputusan dan tenggat terdekat. Buka utas untuk memeriksa berkas, setujui hasil atau minta revisi. Serah-terima mengembalikan pekerjaan ke antrean pegawai penerima.
- **Kalender.** Buat tugas sekali, harian, atau mingguan. Tenggat sebuah tugas terjadwal dapat diisi setelah tugas masuk ke papan. Jadwal diproses oleh penjadwal server. Jika beberapa perulangan terlewat, studio membuat satu tugas untuk periode terakhir.
- **Berkas.** Lampirkan bahan ke percakapan atau utas, atau tulis draf Markdown dari **Berkas & konten**. Gunakan filter jenis media dan grup. Foto, video, audio, PDF, Office, CSV, JSON, Markdown dan teks didukung dengan ukuran per berkas maksimal 25 MiB.

## Riwayat dan lokasi data

| Mode atau data | Lokasi dan cara membaca |
| --- | --- |
| Chat studio Google | Supabase Postgres, kolom JSON `document` pada `public.muse_workspaces`. Pesan mencatat grup, pengirim, isi, waktu, mention, balasan, dan referensi tugas serta lampiran. |
| Chat profil daring lama | Supabase Postgres, `public.muse_linked_workspaces.document`. Ini studio yang dipasangkan dari profil lokal di situs asal. |
| Lampiran studio daring | Google Drive saat terhubung. Supabase Storage privat dipakai ketika Drive belum terhubung. Sinkronisasi dapat menyalin lampiran terdahulu ke Drive, lalu membersihkan file awal setelah salinan diverifikasi. |
| Salinan aktivitas di Drive | `Aktivitas studio.json` pada folder yang ditunjuk pemilik. Memuat grup, pesan, referensi lampiran, tugas, jadwal dan aktivitas. Job memperbarui isi berkas saat sinkronisasi berhasil. |
| Ekspor percakapan satu grup | **Informasi grup → Unduh riwayat grup**. File JSON memuat pesan dan aktivitas dari grup tersebut, termasuk waktu, pengirim, dan metadata lampiran. File asli diunduh dari lampiran di studio. |

Studio membaca percakapan dari Supabase ketika daring. Antarmuka chat awalnya menampilkan sampai 60 pesan terakhir dari grup. Gunakan **Pesan sebelumnya** untuk melihat pesan yang lebih lama, atau **Cari pesan dalam grup**. Konektor melihat halaman hingga 100 pesan dan melanjutkan dari cursor. Riwayat studio tidak memiliki penghapusan otomatis berdasarkan umur pesan di aplikasi saat ini.

Arsip Drive adalah salinan terkini yang bisa dibaca kembali secara manual. Aplikasi belum memiliki impor arsip sebagai pemulihan workspace. Simpan cadangan Supabase secara berkala sesuai fungsi backup atau ekspor pada paket proyek Anda. Untuk pemulihan lengkap, perhitungkan identitas Auth, database, penyimpanan media, Google Drive, dan konfigurasi OAuth. Uji pemulihan pada proyek terpisah sebelum mengganti database aktif. Rekoneksi Drive mungkin diperlukan bila kunci enkripsi atau proyek Supabase diganti.

Jika riwayat tampak kosong setelah masuk, pastikan Anda memakai akun Google yang sama. Login Google membuat studio milik akun Google itu.

## Layanan di server (live)

Rantai live: Cloudflare Tunnel `studio.example.com` → nginx `127.0.0.1:3001` → aplikasi Node `127.0.0.1:3000`.

- Unit systemd: `deploy/ruang-kerja-virtual.service` — terpasang di `/etc/systemd/system/ruang-kerja-virtual.service` (`enabled`, `active`); jalan sebagai pengguna `ruang-kerja-virtual`, `WorkingDirectory=/opt/ruang-kerja-virtual/current`, `ExecStart=/opt/node-hoteloria/bin/node scripts/start.mjs`, `HOST=127.0.0.1`, `PORT=3000`, `Restart=on-failure`, batas memori 256 MB.
- Vhost nginx: `deploy/nginx-ruang-kerja-virtual.conf` — listen `127.0.0.1:3001`, proxy ke `127.0.0.1:3000`.
- Konfigurasi tunnel Cloudflare (`/var/lib/cloudflared/config.yaml`) sengaja TIDAK ada di repo ini — berkas bersama yang juga memuat rute layanan lain.
