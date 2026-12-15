<p align="center">
  <img src="docs/hero-banner.svg" alt="Ruang Kerja Virtual — Kantor Virtual 3D WebGL & Tim Pegawai AI" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--or--later-10b981?style=for-the-badge" alt="License GPL-3.0"></a>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A522.15-0f766e?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js >= 22.15">
  <img src="https://img.shields.io/badge/Dependencies-0%20npm%20prod-f59e0b?style=for-the-badge" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/WebGL%203D-Penthouse%20%2B%20Server%20Rack-3b82f6?style=for-the-badge" alt="WebGL 3D">
  <img src="https://img.shields.io/badge/Telegram%20Bot-2--Way%20Media%20%2B%20Vision-0284c7?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram 2-Way">
  <img src="https://img.shields.io/badge/CSP-Strict%20100%25-8b5cf6?style=for-the-badge" alt="Strict CSP">
</p>

<p align="center">
  <strong>Kantor Virtual 3D WebGL Zero-Dependency untuk Memimpin Tim 3–7 Pegawai AI Secara Kolaboratif</strong><br>
  <em>Self-hosted 3D virtual office web app with Owner-First meetings, AI Server Rack telemetry, 2-way Telegram Media/Vision Bot, and multi-agent task orchestration — zero npm production dependencies.</em>
</p>

# Ruang Muse (v3.9 · OpenAPI 1.8.1)

> **Rilis Open-Source (`GPL-3.0-or-later`)** · Mencakup seluruh fitur hingga ronde **v13** (Bot Telegram Pro Media 2-Arah & Multimodal Vision/Audio) dan **Ronde 3D-4** (Podium Rapat, Mode Sutradara, & Fog/Soft Shadows WebGL).

---

## Mengapa Ruang Kerja Virtual?

Mengelola banyak agen AI di tab terpisah sering membuat konteks terputus, hasil kerja tersebar, dan sulit diawasi dari HP. **Ruang Kerja Virtual (Ruang Muse)** menyatukan seluruh tim AI spesialis Anda (*Koordinator, Riset, Produk, Engineering, Editor/QA, Growth, Operasional*) ke dalam satu **Penthouse Eksekutif 3D** yang hidup, terstruktur, dan bisa dikendalikan penuh dari **Web Desktop, Smartphone, maupun Telegram**.

| Fitur Unggulan | Deskripsi Singkat |
| --- | --- |
| **Penthouse 3D WebGL Real-Time** | Shader PBR-style (*Blinn-Phong*), jarak *fog*, *soft shadows*, **Klaster 3×42U Rak Server AI** ber-LED reaktif, **Podium & Presenter Rapat**, **Mode Sutradara**, 3 preset kamera sinematik, *Follow-Cam*, orbit 360°, serta *fallback* Canvas 2D otomatis. |
| **Kehidupan Kantor Dinamis** | Pegawai yang sedang luang otomatis menyeduh kopi, bersantai di sofa lounge, mengecek rak server AI, atau mengobrol — lalu seketika berjalan ke meja kerja atau podium rapat begitu mendapat tugas/panggilan. |
| **Rapat Owner-First & Panggil Tanpa `@`** | Saat rapat dibuka, tim duduk menyimak sampai **Anda menyampaikan arahan pembuka lebih dulu**. Di kolom chat & interkom, cukup sebut nama (*"Raka dan Alya cek laporan"*) atau jabatan (*"bagian riset"*, *"semua tim"*) tanpa perlu mengetik `@`. |
| **Bot Telegram Pro 2-Arah + Media & Vision** | Diskusi, pimpin rapat, **swipe-reply** pesan pegawai, setujui/revisi tugas lewat **tombol 1-tap**, hingga **kirim & terima foto, video, pesan suara (`.ogg`), poster `.svg`, dan laporan `.md`** langsung di Telegram — lengkap dengan **Gemini Vision & Native Audio**. |
| **Poster Studio & Review Layar Belah** | Hasil desain visual & poster langsung dirender di kolom chat (unduh PNG HD 1080p atau SVG vektor), dilengkapi *Review Studio* layar belah, *Executive Conclusion Engine*, & *Playbook* estafet otomatis. |
| **Evolusi Skill Tanpa Batas** | Hingga **80 skill/pegawai (Lv.1–10)**, **120 pelajaran tetap**, **80 SOP studio**, tombol 1-klik *Upgrade Diskusi* & *Deep Mastery*, *Mode Hening* mutlak saat Anda minta berhenti, serta *Memori Permanen Grup*. |
| **3 Mode Mesin Fleksibel** | Berjalan mulus di **Mode 0-API-Key** (konektor `OpenAPI 1.8.1` + *Smart-Local*), **Built-in AI** di Supabase Edge (Gemini / OpenAI / Anthropic / OpenRouter), atau **Hybrid Worker VPS 24/7**. |
| **Keamanan & Nol Dependensi** | **0 paket npm produksi**, Strict CSP (`0` inline style/script), anti-SSRF DNS guard, HMAC-SHA256 webhook, OAuth PKCE tanpa `localStorage`, dan **340+ unit test otomatis**. |

---

## Arsitektur Sistem

```mermaid
flowchart LR
  OwnerWeb["Browser Desktop / HP<br/>(WebGL 3D Penthouse + Chat + Review)"] -->|HTTPS + SSE /stream| Edge["Supabase Edge Function<br/>(backend/index.ts · OpenAPI 1.8.1)"]
  OwnerTG["Bot Telegram Pro<br/>(Foto · Video · Suara · Poster · 1-Tap Menu)"] <-->|Webhook Secret + Media API| Edge
  Edge <--> DB[("Supabase PostgreSQL<br/>& Private Storage")]
  Edge <--> AI["Built-in AI / Vision / Audio<br/>(Gemini · OpenAI · Anthropic · OpenRouter)"]
  Edge <--> Agents["Konektor Eksternal / Hybrid Worker VPS<br/>(GET /wait · POST /agent)"]
  Edge -.->|Opsional| GDrive["Google Drive Arsip Studio"]
```

---

## Mulai Cepat (5 Menit)

### Prasyarat
- **Node.js `>= 22.15`** (ESM bawaan, tanpa perlu `npm install` dependensi produksi)
- Akun **Supabase** gratis (untuk database, Auth Google OAuth, Storage, & Edge Function)
- *(Opsional)* 1 API Key **Gemini / OpenAI / Anthropic / OpenRouter** untuk eksekusi AI otomatis & Vision/Audio
- *(Opsional)* Token Bot dari **@BotFather** untuk jalur diskusi 2-arah Telegram

### 1. Clone, Build, & Uji Lokal

```bash
git clone https://github.com/kangaman/ruang-kerja-virtual.git
cd ruang-kerja-virtual

# Build bundel aset ter-minify + verifikasi sintaks & 340+ unit test
npm run build
npm test

# Jalankan web server lokal (http://127.0.0.1:3000)
npm start
```

### 2. Siapkan Backend Supabase Anda Sendiri

Salin `.env.example` menjadi `.env` lalu isi kredensial proyek Supabase Anda:

```env
PROJECT_REF=your_20_char_project_ref
SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

Jalankan script penyiapan deploy (otomatis mengisi `dist/config.js` & memetakan migrasi SQL ke proyek Anda):

```bash
npm run prepare:deploy
npm run build
```

Lalu jalankan migrasi SQL & deploy Edge Function ke proyek Supabase Anda:

```bash
# Deploy database schema & fungsi edge dari folder .deploy/supabase
supabase link --project-ref <YOUR_PROJECT_REF>
supabase db push --workdir .deploy/supabase
supabase functions deploy muse-team --project-ref <YOUR_PROJECT_REF> --no-verify-jwt
```

Setel secret lingkungan di Supabase Edge Function:

```bash
# Wajib: origin domain web Anda & daftar email pemilik (opsional tapi disarankan)
supabase secrets set APP_ORIGIN="https://studio.example.com" \
  OWNER_EMAILS="email-anda@domain.com"

# Opsional: aktifkan Built-in AI + Vision + Native Audio (cukup 1 API key!)
supabase secrets set GEMINI_API_KEY="your_gemini_api_key"
```

> Panduan lengkap konfigurasi Google OAuth, Google Drive, nginx, systemd, dan Worker Hybrid tersedia di:
> - [Panduan Instalasi & Supabase](docs/instalasi.md)
> - [Panduan Operasional & Backup](docs/operasional.md)
> - [Panduan Integrasi Konektor & Webhook](docs/integrasi.md)
> - [Panduan Worker Hybrid VPS](docs/worker-hybrid.md)

---

## Menggunakan Bot Telegram Pro (Setup 30 Detik)

1. Buka **@BotFather** di Telegram → kirim `/newbot` → salin **Token Bot**.
2. Di Web Ruang Kerja Virtual, buka **Koneksi → `✈️ Hubungkan Bot Telegram`** → tempel token → klik **Simpan & Hubungkan** *(Webhook + 19 menu perintah `/` otomatis terdaftar)*.
3. Buka bot Anda di Telegram, tekan **Start**, lalu kirim **`/pair KODE_6_DIGIT`** yang tampil di layar.

**Perintah Utama di Telegram:**
- Ketik bebas tanpa `@`: `"Raka dan Alya analisis strategi Q4"` atau **swipe-reply** pesan pegawai mana pun
- Kirim langsung **foto, video, voice note (`.ogg`), atau dokumen** (maks. 20 MB) → otomatis masuk Berkas Studio & dianalisis AI secara multimodal!
- `/menu` — Dasbor tombol 1-tap (Rapat, Tinjau Hasil, Berkas, Ruang, Mode Hening, Antrean)
- `/rapat <topik>` · `/mulai` · `/putaran` · `/catat` · `/tutup` — Siklus Rapat Owner-First lengkap
- `/tugas <nama> <judul>` · `/tinjau` · `/setujui` · `/revisi` · `/proyek <target besar>`
- `/poster <konsep>` · `/berkas` · `/upgrade [deep]` · `/memori [aturan]` · `/stop` · `/lanjut` · `/ruang` · `/tim` · `/status`

---

## Struktur Proyek

```text
├── backend/                # Edge Function TypeScript/ESM, AI engine, Telegram Pro, media, security, SQL
│   ├── index.ts            # Router utama Supabase Edge Function (REST, SSE, /wait, /telegram, /inbound)
│   ├── team.js             # Mesin domain studio, rapat Owner-First, skill tree, memori permanen
│   ├── ai-engine.js        # Orkestrator LLM multi-provider (Gemini/OpenAI/Anthropic/OpenRouter) + Vision/Audio
│   ├── telegram.js         # Bot Telegram Pro 2-arah (inline keyboard, media upload/download, swipe-reply)
│   ├── poster-svg.js       # Renderer poster vektor .svg sisi server
│   ├── realtime.js         # SSE /stream, long-poll /wait, webhook HMAC-SHA256 & anti-SSRF
│   └── *.sql               # Skema PostgreSQL, trigger versi /ping, & jadwal cron
├── dist/                   # Frontend web SPA zero-dependency (WebGL 3D, Canvas 2D, Poster Studio, UI)
│   ├── office-3d-gl.js     # Mesin WebGL 3D Penthouse, Rak Server AI 3×42U, Fog, Soft Shadows, Presenter
│   ├── office-iso.js       # Simulasi karakter dinamis, A* pathfinding, Mode Sutradara, fallback Canvas 2D
│   ├── meeting-arena.js    # Arena Rapat Virtual 2.5D & Papan Tulis Keputusan
│   ├── studio.svg          # Ilustrasi vektor orisinal halaman masuk (bebas hak cipta)
│   └── ui.js               # Antarmuka SPA lengkap desktop & smartphone
├── scripts/                # Build minifier, server Node.js, Hybrid AI Worker, Relay, & Telegram Bridge
├── deploy/                 # Templat konfigurasi nginx & systemd siap produksi
├── docs/                   # Dokumentasi instalasi, operasional, integrasi, & worker hybrid
└── tests/                  # 340+ unit & integration test (node:test)
```

---

## Keamanan, Hak Cipta, & Lisensi

- **Lisensi:** Proyek ini dirilis di bawah lisensi **[GNU General Public License versi 3 atau lebih baru (`GPL-3.0-or-later`)](LICENSE)**. Siapa pun bebas menggunakan, mempelajari, memodifikasi, dan mendistribusikan ulang proyek ini dengan syarat mempertahankan pemberitahuan hak cipta serta merilis karya turunan di bawah lisensi GPL-3.0 yang sama.
- **Pemberitahuan Aset Pihak Ketiga:** Lihat [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) untuk atribusi lisensi font *Plus Jakarta Sans* (SIL OFL 1.1).
- **Kebijakan Keamanan:** Lihat [SECURITY.md](SECURITY.md) untuk ringkasan pengamanan & pelaporan kerentanan.
- **Kontribusi:** Lihat [CONTRIBUTING.md](CONTRIBUTING.md).
- **Disclaimer Merek Dagang:** **Ruang Kerja Virtual (Ruang Muse)** adalah proyek sumber terbuka independen dan tidak berafiliasi dengan `muse.ai`, Google/Gemini, Supabase, Telegram, OpenAI, Anthropic, maupun OpenRouter. Seluruh merek dagang pihak ketiga adalah milik masing-masing pemegang haknya.
