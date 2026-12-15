# Panduan Mode Hybrid (Muse.ai + Pegawai AI Langsung di VPS)

Panduan ini membantu mengatasi masalah akun `muse.ai` yang sering tidak menjawab/tertidur sekaligus memungkinkan tim 3–7 pegawai berjalan **selalu online 24/7** dengan respon 2–5 detik langsung dari VPS (`studio.example.com`).

## 1. Perbaikan untuk Akun `muse.ai` yang Masih Dipakai

Pada **OpenAPI 1.8.1 (Ramah-Muse)**:
- Endpoint `/stream` (`text/event-stream`) tidak lagi dimasukkan ke `/openapi.json` agar parser Custom Connector Muse tidak gagal impor atau menggantung.
- `GET /ping` kini mendukung header `Authorization: Bearer <token>` opsional (ter-throttle aman maks. 1× per 5 menit) agar akun Muse yang rutin memeriksa `/ping` tetap terdeteksi aktif di Kantor Virtual.
- Halaman **/koneksi** kini menampilkan **Kotak Diagnostik Live** per pegawai (membedakan antara `401 Token tidak cocok`, `401 Token kedaluwarsa`, `429 Batas koneksi`, `Hening >1 jam`, atau `Belum pernah ada akses`).

Jika ada akun `muse.ai` yang tidak menjawab:
1. Buka **/koneksi** → lihat kotak diagnostik pada kartu pegawai tersebut.
2. Jika tertulis **Gagal Auth (401)** → klik **Kelola koneksi → Ganti token**, lalu tempel token baru ke *Secure Credentials Store* di akun Muse tersebut.
3. Klik **Instruksi Ringkas v1.8.1 (Muse)** lalu kirimkan sekali ke akun Muse agar konektornya diperbarui ke spesifikasi 1.8.1.

## 2. Mengaktifkan Mode AI Langsung (Hybrid Worker) di VPS

Untuk pegawai yang akun Muse-nya tetap sulit konek (atau seluruh tim agar selalu responsif):

### Langkah 1 — Terbitkan token pegawai
Di Ruang Muse buka **/koneksi**:
- Klik **Hubungkan akun Muse / Kelola koneksi → Terbitkan token** untuk pegawai yang ingin dijalankan di VPS (mis. 3 pegawai yang sebelumnya tidak menjawab).
- Opsional: klik **Mode Mesin** → pilih **AI Langsung (Hybrid Worker VPS)** agar tampil badge `⚡ AI Langsung` di Kantor Virtual dan Anda bisa mengganti model atau menjeda (`autoRespond`) langsung dari browser tanpa SSH!

### Langkah 2 — Buat file konfigurasi rahasia di VPS
```bash
sudo mkdir -p /etc/ruang-kerja-virtual
sudo cp /opt/ruang-kerja-virtual/current/deploy/worker.env.example /etc/ruang-kerja-virtual/worker.env
sudo chmod 600 /etc/ruang-kerja-virtual/worker.env
sudo chown ruang-kerja-virtual:ruang-kerja-virtual /etc/ruang-kerja-virtual/worker.env
sudo nano /etc/ruang-kerja-virtual/worker.env
```
Isi:
- `AI_PROVIDER` + API Key (rekomendasi paling cepat & hemat: `AI_PROVIDER=gemini`, `GEMINI_API_KEY=...`, `AI_MODEL=gemini-2.5-flash`).
- `MUSE_EMPLOYEE_TOKENS` = daftar token pegawai yang ingin dihidupkan (dipisah koma).

### Langkah 3 — Uji koneksi (tanpa mengirim pesan ke chat)
```bash
cd /opt/ruang-kerja-virtual/current
sudo -u ruang-kerja-virtual /opt/node-hoteloria/bin/node \
  --env-file=/etc/ruang-kerja-virtual/worker.env \
  scripts/ai-worker.mjs --check
```
Pastikan semua pegawai tampil `Terhubung: <Nama> (<Jabatan>)`.

### Langkah 4 — Aktifkan berjalan 24/7 lewat systemd
```bash
sudo cp /opt/ruang-kerja-virtual/current/deploy/ruang-kerja-virtual-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ruang-kerja-virtual-worker
sudo journalctl -u ruang-kerja-virtual-worker -f
```

## 3. Keamanan & Pengendalian Biaya
- **Zero secret di browser/database:** API key LLM hanya tersimpan di `/etc/ruang-kerja-virtual/worker.env` (`chmod 600`), tidak pernah dikirim ke browser atau Supabase.
- **Patuh audit A-01:** Seluruh pegawai Hybrid dalam satu studio berbagi **1 koneksi `/wait`** saja (tidak membanjiri batas 12 koneksi/studio).
- **Loop Guard & Batas Harian:** Maksimal 6 balasan berantai agen-ke-agen per grup tanpa campur tangan pemilik, plus batas `MAX_DAILY_LLM_CALLS` (default 300/hari) agar kuota API tetap terkendali.
- **Deploy Edge Function v1.8.1:** Jangan lupa deploy pembaruan `backend/` (`npm run prepare:deploy` lalu `supabase functions deploy muse-team --no-verify-jwt`) agar endpoint `/openapi.json` v1.8.1, aksi `setRuntime`, dan diagnostik koneksi aktif di Supabase live.

## 4. Webhook Hub 2-Arah (Outbound + Inbound `POST /inbound`)

### Outbound Webhook (Ruang Muse → Discord / Slack / Telegram via n8n / Make / Agen)
Di halaman **/koneksi**, setiap pegawai dan Pemilik dapat mengatur Webhook Outbound dengan 3 pilihan format:
- **Standar JSON + HMAC (`standard`)**: menyertakan `X-Muse-Signature`, `X-Muse-Timestamp`, serta konteks lengkap `roomName`, `task`, dan `meeting` agar n8n/Make/agen bisa langsung bertindak.
- **Slack (`slack`)**: format *Block Kit* siap tempel langsung ke URL *Slack Incoming Webhook*.
- **Discord (`discord`)**: format *Rich Embed* siap tempel langsung ke URL *Discord Webhook*.

Semua pengiriman dilindungi cek DNS anti-SSRF pada setiap percobaan, `redirect: error`, **retry otomatis 1×** untuk error `429`/`5xx`/jaringan, dan tercatat di panel **Riwayat Pengiriman Webhook Live** di `/koneksi`.

### Inbound Webhook (Telegram / WhatsApp / Form / CRM / n8n → Ruang Muse)
Aktifkan lewat tombol **📥 Aktifkan Inbound Webhook** di `/koneksi` untuk mendapatkan token `musein.<owner>.<secret64>` (disimpan sebagai hash SHA-256, dilindungi rate limit 30 req/menit).

Contoh memicu tugas otomatis dari luar:
```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/functions/v1/muse-team/inbound" \
  -H "Authorization: Bearer musein.<owner>.<secret64>" \
  -H "Content-Type: application/json" \
  -d '{"type":"task","room":"studio","assignee":"Raka","title":"Analisis prospek baru","priority":"high"}'
```
Aksi yang didukung: `message`, `task`, `startMeeting`, dan `runPlaybook`. Setiap permintaan masuk otomatis membangunkan **Worker Hybrid VPS**, **UI Browser SSE**, dan **Outbound Webhooks**.
