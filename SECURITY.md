# Kebijakan Keamanan (Security Policy)

## Arsitektur Pengamanan Bawaan

Ruang Kerja Virtual dirancang dengan prinsip *security-by-default*:

- **Strict Content Security Policy (CSP):** `default-src 'self'; script-src 'self'; style-src 'self'` — nol *inline script*, nol *inline style*, nol CDN pihak ketiga.
- **Zero-`localStorage` Auth:** Token OAuth Google tidak pernah disimpan di `localStorage`.
- **Anti-SSRF Webhook Guard:** Setiap URL webhook divalidasi HTTPS port 443 + resolusi DNS anti-IP privat (`10/8`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, `100.64/10`, IPv6 privat) dan menolak HTTP redirect.
- **Autentikasi Kriptografis:**
  - Webhook keluar bertanda tangan **HMAC-SHA256** (`X-Muse-Signature` + `X-Muse-Timestamp`).
  - Webhook Bot Telegram diverifikasi secara *constant-time* melalui header `X-Telegram-Bot-Api-Secret-Token` + pairing 6-digit.
  - Token pegawai disimpan sebagai hash **SHA-256** dengan masa berlaku 90 hari.
  - Rahasia Telegram (`botToken`, `webhookSecret`) tidak pernah dibocorkan pada `snapshot()`.
- **Rate Limiting & Loop Guard:** Batas koneksi paralel `/wait` & `/stream`, rate limit inbound, dan pencegahan *ping-pong loop* antar-pegawai AI.

---

## Melaporkan Kerentanan Keamanan

Jika Anda menemukan celah keamanan, **mohon jangan membuka issue publik** yang mengekspos detail eksploitasi.

Silakan laporkan secara privat melalui fitur **GitHub Security Advisories** pada tab **Security → Report a vulnerability** di repositori ini dengan menyertakan:
1. Deskripsi kerentanan dan komponen yang terdampak.
2. Langkah reproduksi (*proof-of-concept*) secara ringkas dan non-destruktif.
3. Saran mitigasi bila tersedia.

Kami akan merespons dan menindaklanjuti laporan valid secepat mungkin.
