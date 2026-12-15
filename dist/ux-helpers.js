// Logika murni UX, analitik studio, kehadiran, dan ekstraksi mention (zero DOM).
// Diuji langsung di Node (tests/ux-round2.test.js & tests/living-studio.test.js).
export const MESSAGE_LIMIT = 10000; // sama dengan backend/security.js:10
// Ronde L1: satu-satunya shortStr — dulu 4 salinan identik (meeting-arena, meeting-canvas, office-iso, studio-floor). Default n=40 hanya pengaman: tidak ada pemanggil tanpa n (semua pemanggil memberi n eksplisit).
export const shortStr = (v, n = 40) => {
  const s = String(v || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
// Ronde L1: clamp/lerp/drawRoundedRect — dulu 2 salinan identik (meeting-canvas + office-iso).
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
const DAY_MS = 86400000;
const MIN_MS = 60000;
const HOUR_MS = 3600000;

const TITLES = {overview:'Ringkasan', meeting:'Rapat Virtual', room:null, board:'Tugas', agenda:'Kalender tim', files:'Berkas', team:'Tim', connections:'Koneksi Muse', drive:'Google Drive'};
export function pageTitle(view, roomName){
 const label = view==='room' ? (roomName||'Ruang kerja') : (TITLES[view]||'Ruang Muse');
 return label+' · Ruang Muse';
}

// Pesan error teknis -> bahasa aksi (S-08). Pesan yang tidak dikenal lolos apa adanya.
export function friendlyError(message, context){
 const m = String(message||'');
 if(context==='deleteMessage' && m==='Operasi tidak dikenal.') return 'Penghapusan pesan belum tersedia — aksi backend deleteMessage belum aktif di server ini. Pesan tidak dihapus.';
 if(context==='deleteTask' && m==='Operasi tidak dikenal.') return 'Penghapusan tugas belum tersedia — aksi backend deleteTask belum aktif di server ini. Tugas tidak dihapus.';
 if(context==='deleteRoom' && m==='Operasi tidak dikenal.') return 'Penghapusan grup belum tersedia — aksi backend deleteRoom belum aktif di server ini. Grup tidak dihapus.';
 if(m==='Operasi tidak dikenal.') return 'Aksi ini belum tersedia di server. Coba lagi setelah pembaruan backend berikutnya.';
 if(m==='Tidak dapat menyinkronkan ruang kerja.') return 'Ruang kerja belum tersinkron. Periksa koneksi internet Anda, lalu coba lagi.';
 if(m==='Sesi Google belum tersedia.') return 'Sesi Google Anda sudah berakhir. Masuk kembali dengan Google.';
 if(m==='Alamat berkas tidak sah.') return 'Tautan berkas tidak dikenali. Buka berkas dari pustaka tim.';
 const up = m.match(/^Unggah gagal \((\d+)\)\./);
 if(up) return up[1]==='409' ? 'Berkas dengan nama ini sudah ada di studio. Ganti nama berkas, lalu unggah lagi.' : 'Unggahan gagal. Periksa koneksi dan ukuran berkas (maksimum 25 MiB), lalu coba lagi.';
 return m;
}

// Format OAuth client ID Google: angka, tanda hubung, lalu .apps.googleusercontent.com (T-02).
export function validDriveClientId(value){
 return /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(String(value||'').trim());
}

// Peringatan token untuk banner Ringkasan (S-12): kedaluwarsa, atau habis <=30 hari.
export function tokenWarning(members, now=Date.now()){
 const expired=[], expiring=[];
 for(const m of members||[]){
  if(!m.linked || !m.tokenExpiresAt) continue;
  const left = Math.ceil((Date.parse(m.tokenExpiresAt)-now)/DAY_MS);
  if(left<0) expired.push(m.name);
  else if(left<=30) expiring.push({name:m.name, days:left});
 }
 return {expired, expiring};
}

const memberName=(s,id)=>{const m=(s.members||[]).find(m=>m.id===id); return m?(m.nickname||m.name):'Pegawai'};

// Waktu relatif jujur dalam bahasa Indonesia.
export function relativeTime(input, now=Date.now()){
 const ts = typeof input === 'number' ? input : Date.parse(input || '');
 if(!Number.isFinite(ts)) return 'belum pernah';
 const diff = Math.max(0, now - ts);
 if(diff < MIN_MS) return 'baru saja';
 if(diff < HOUR_MS) return Math.floor(diff / MIN_MS) + ' mnt lalu';
 if(diff < DAY_MS) return Math.floor(diff / HOUR_MS) + ' jam lalu';
 const days = Math.floor(diff / DAY_MS);
 if(days === 1) return 'kemarin';
 if(days < 30) return days + ' hari lalu';
 return Math.floor(days / 30) + ' bln lalu';
}

export function formatDuration(ms){
 if(!Number.isFinite(ms) || ms < 0) return '';
 if(ms < MIN_MS) return '<1 mnt';
 if(ms < HOUR_MS) return Math.round(ms / MIN_MS) + ' mnt';
 if(ms < DAY_MS) return Math.round(ms / HOUR_MS * 10) / 10 + ' jam';
 return Math.round(ms / DAY_MS * 10) / 10 + ' hari';
}

// Tiga tingkat kehadiran jujur dari lastSeen (tanpa pernah mengklaim "online").
// active: terlihat <10 mnt lalu | recent: <60 mnt | quiet: >=60 mnt / belum pernah.
export function presenceTier(member, now=Date.now()){
 if(!member?.lastSeen) return {tier:'quiet', label:'Belum terhubung', short:'Belum aktif', ago:'belum pernah'};
 const ts = Date.parse(member.lastSeen);
 if(!Number.isFinite(ts)) return {tier:'quiet', label:'Belum terhubung', short:'Belum aktif', ago:'belum pernah'};
 const diff = Math.max(0, now - ts);
 const ago = relativeTime(ts, now);
 if(diff < 10 * MIN_MS) return {tier:'active', label:'Aktif ' + ago, short:'Aktif ' + ago, ago};
 if(diff < HOUR_MS) return {tier:'recent', label:'Terlihat ' + ago, short:ago, ago};
 return {tier:'quiet', label:'Terakhir terlihat ' + ago, short:ago, ago};
}

// Sapaan kontekstual berbasis jam WIB / lokal browser.
export function greetingLabel(now=Date.now()){
 const hour = new Date(now).getHours();
 if(hour >= 4 && hour < 11) return 'Selamat pagi';
 if(hour >= 11 && hour < 15) return 'Selamat siang';
 if(hour >= 15 && hour < 19) return 'Selamat sore';
 return 'Selamat malam';
}

// Hitung denyut & analitik studio secara jujur dari data snapshot nyata.
export function computeStudioPulse(s, now=Date.now()){
 const activeMembers = (s?.members||[]).filter(m=>m.active);
 const tasks = s?.tasks || [];
 const open = tasks.filter(t=>t.status!=='done');
 const review = open.filter(t=>t.status==='review');
 const activeTasks = open.filter(t=>t.status==='active');
 const overdue = open.filter(t=>t.dueAt!=null && t.dueAt<now);
 const done = tasks.filter(t=>t.status==='done');

 const firstPassDone = done.filter(t=>!t.reopenedCount).length;
 const firstPassRate = done.length ? Math.round((firstPassDone / done.length) * 100) : null;

 const cycleSamples = done
  .map(t=>Date.parse(t.statusChangedAt||'') - Date.parse(t.created||''))
  .filter(d=>Number.isFinite(d) && d>=0);
 const avgCycleMs = cycleSamples.length ? Math.round(cycleSamples.reduce((a,b)=>a+b,0) / cycleSamples.length) : null;

 const memberLoad = activeMembers.map(m=>{
  const p = presenceTier(m, now);
  const myOpen = open.filter(t=>t.assignee===m.id);
  const myActive = myOpen.find(t=>t.status==='active') || myOpen.find(t=>t.status==='review') || myOpen[0] || null;
  const profileOutdated = !!(m.profileUpdatedAt && m.lastSeen && Date.parse(m.profileUpdatedAt) > Date.parse(m.lastSeen));
  return {
   id:m.id, name:m.name, nickname:m.nickname||'', role:m.role, color:m.color??0,
   linked:!!m.linked, hasWebhook:!!m.hasWebhook,
   tier:p.tier, presenceLabel:p.label, presenceAgo:p.ago,
   statusNote:m.statusNote||'', statusState:m.statusState||'',
   activeTask:myActive, openCount:myOpen.length,
   reviewCount:myOpen.filter(t=>t.status==='review').length,
   profileOutdated,
  };
 });

 const workingNowCount = memberLoad.filter(m=>m.tier==='active' || m.activeTask?.status==='active').length;
 const webhookCount = memberLoad.filter(m=>m.hasWebhook).length;
 const hybridCount = activeMembers.filter(m=>m.runtime==='hybrid' || m.lastClient==='hybrid-worker').length;
 // connectedCount = terlihat <1 jam (aktif + recent) — dipakai label jujur
 // "tersambung (<1 jam)". activeCount = HANYA tier aktif <10 mnt — dipakai
 // semua label "X/Y aktif" (J-4): pegawai yang terakhir terlihat 59 mnt lalu
 // TIDAK dihitung aktif.
 const connectedCount = memberLoad.filter(m=>m.tier==='active' || m.tier==='recent').length;
 const activeCount = memberLoad.filter(m=>m.tier==='active').length;

 return {
  activeMembersCount: activeMembers.length,
  workingNowCount,
  webhookCount,
  hybridCount,
  connectedCount,
  activeCount,
  openCount: open.length,
  activeTasksCount: activeTasks.length,
  reviewCount: review.length,
  overdueCount: overdue.length,
  doneCount: done.length,
  firstPassRate,
  avgCycleMs,
  memberLoad,
  oldestReview: review.slice().sort((a,b)=>Date.parse(a.statusChangedAt||a.created||0)-Date.parse(b.statusChangedAt||b.created||0))[0] || null,
 };
}

// Suasana kantor berbasis jam (murni fungsi waktu — dipindah ke sini dari
// studio-floor.js agar meeting-arena.js tidak lagi mengimpor studio-floor.js,
// sehingga kedua modul bisa dimuat dinamis per rute tanpa siklus impor, S-2).
export function officeAmbiance(now = Date.now()) {
  const hour = new Date(now).getHours();
  if (hour >= 5 && hour < 11) return { key: 'morning', label: 'Pagi cerah di studio' };
  if (hour >= 11 && hour < 15) return { key: 'day', label: 'Siang produktif di studio' };
  if (hour >= 15 && hour < 18) return { key: 'sunset', label: 'Sore hangat di studio' };
  return { key: 'night', label: 'Suasana malam · lampu meja menyala' };
}

// Templat rapat 1-klik (konstanta statis — dipindah ke sini dari
// meeting-arena.js dengan alasan yang sama; meeting-arena.js + studio-floor.js
// tetap mengekspor ulang konstanta ini agar impor lama tidak rusak).
export const QUICK_MEETING_PRESETS = [
  {
    id: 'standup',
    badge: 'Serentak · 5 mnt',
    title: 'Standup Harian Tim',
    topic: 'Standup Harian & Prioritas Hari Ini',
    agenda: 'Laporkan singkat (maks 3 poin): progres terakhir, kendala saat ini, dan fokus utama berikutnya.',
    mode: 'simultaneous',
  },
  {
    id: 'brainstorm',
    badge: 'Giliran · Panel',
    title: 'Brainstorming Ide & Strategi',
    topic: 'Brainstorming Ide Berdampak Tinggi',
    agenda: 'Usulkan 2 ide konkret sesuai peran masing-masing dan tanggapi masukan rekan sebelum Anda.',
    mode: 'round-robin',
  },
  {
    id: 'audit',
    badge: 'Giliran · QA',
    title: 'Evaluasi Kualitas & Risiko',
    topic: 'Evaluasi Hasil Kerja & Celah Perbaikan',
    agenda: 'Identifikasi 1 titik lemah paling penting di pekerjaan tim minggu ini beserta solusi cepatnya.',
    mode: 'round-robin',
  },
  {
    id: 'launch',
    badge: 'Serentak · Eksekusi',
    title: 'Rapat Peluncuran & Pembagian Tugas',
    topic: 'Rencana Eksekusi & Pembagian Peran',
    agenda: 'Sebutkan deliverables yang siap Anda pegang beserta estimasi waktu penyelesaiannya.',
    mode: 'simultaneous',
  },
];

// Status penantian jujur (R-5): untuk tiap pegawai yang disebut (@mention)
// pemilik di sebuah ruangan dan BELUM membalas di ruangan itu sesudah
// sebutan terakhir, kembalikan "diterima server · menunggu <nama> · <lama>".
// - "diterima server": pesan sebutan itu ADA di snapshot server (bukan optimistis).
// - "menunggu": belum ada pesan balasan dari pegawai itu di ruangan yang sama
//   sesudah sebutan tersebut. Tanpa janji kapan dibalas (tergantung Muse-nya aktif).
// - "lama": dihitung dari waktu sebutan, diformat apa adanya.
export function waitingStatus(s, roomId, now = Date.now()) {
  const room = (s?.rooms || []).find(r => r.id === roomId);
  if (!room) return [];
  const peers = (s?.members || []).filter(m => m.active && (room.members || []).includes(m.id));
  if (!peers.length) return [];
  const msgs = (s?.messages || []).filter(m => m.room === roomId && m.kind === 'chat');
  const out = [];
  for (const m of peers) {
    let lastMention = null;
    for (const x of msgs) {
      if (x.actor !== 'owner') continue;
      if (!extractMentions(x.body || '', [m]).includes(m.id)) continue;
      const at = Date.parse(x.at || '') || 0;
      if (at && (!lastMention || at > lastMention)) lastMention = at;
    }
    if (!lastMention) continue;
    const replied = msgs.some(x => x.actor === m.id && (Date.parse(x.at || '') || 0) > lastMention);
    if (replied) continue;
    const name = m.nickname || m.name;
    out.push({
      id: m.id,
      name,
      since: lastMention,
      waitMs: Math.max(0, now - lastMention),
      text: 'diterima server · menunggu ' + name + ' · ' + formatDuration(Math.max(0, now - lastMention)),
    });
  }
  return out.sort((a, b) => a.since - b.since);
}

// F-1: teks nudge pengingat pegawai hening — dikirim sebagai pesan owner biasa
// ke ruangan studio, tanpa perilaku baru. Sapaan memakai kata pertama nama
// panggilan huruf kecil agar cocok dengan extractMentions (@raka, bukan @Raka).
export function nudgeHandle(member){
 const raw = String(member?.nickname || member?.name || '').trim().split(/\s+/)[0] || 'pegawai';
 return raw.toLocaleLowerCase('id-ID');
}
export function buildNudgeMessage(member){
 return '@' + nudgeHandle(member) + ' mohon cek tugas ini';
}

// F-1: ruangan tujuan nudge — ruangan studio bila pegawai itu anggotanya
// (semua pegawai aktif masuk ke grup utama), sonst ruangan pertama tempat
// pegawai itu berada, sonst ruangan studio apa adanya, sonst ruangan pertama.
// Tanpa ruangan sama sekali, kembalikan null (pengirim membatalkan).
export function nudgeRoomId(s, memberId){
 const rooms = s?.rooms || [];
 const studio = rooms.find(r => r.id === 'studio' && (r.members || []).includes(memberId));
 if(studio) return studio.id;
 const shared = rooms.find(r => (r.members || []).includes(memberId));
 if(shared) return shared.id;
 return rooms.find(r => r.id === 'studio')?.id || rooms[0]?.id || null;
}

// Ekstrak target pegawai cerdas dari teks pesan: mendukung @nama, nama panggilan/depan/lengkap TANPA @, jabatan, & "semua tim".
const _escUx = v => String(v||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const _ALL_CALL = /(?:^|[\s,.:;!?])(?:@(?:semua|semuanya|all|everyone|tim)|semuanya|semua\s+tim|seluruh\s+tim|semua\s+pegawai|teman-teman|rekan-rekan|kalian\s+semua|halo\s+tim|hai\s+tim|hai\s+semua|halo\s+semua)(?=$|[\s,.:;!?])/iu;
const _ROLE_CALLS = [
 {re:/(?:^|[^\p{L}\p{N}_])(?:koordinator|lead|manajer|manager|orchestrator)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/koordinator|\blead\b|manajer|manager|strategi/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:tim\s+riset|bagian\s+riset|divisi\s+riset|analis|researcher)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/riset|research|analis|data/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:tim\s+produk|bagian\s+produk|divisi\s+produk|product\s+manager)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/produk|product|konten|kreatif/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:engineer|engineering|developer|programmer|dev|tim\s+teknis|bagian\s+teknis)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/engineer|tech|teknis|\bdev\b|kode|sistem/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:editor|tim\s+qa|bagian\s+qa|quality\s+assurance|reviewer)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/editor|\bqa\b|quality|review|audit/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:growth|marketing|pemasaran|tim\s+iklan|tim\s+sosmed)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/growth|marketing|pemasaran|sosmed|sales/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:operasional|tim\s+ops|bagian\s+ops|admin\s+tim)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/operasional|\bops\b|proses|admin/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:desainer|designer|ui\/ux|grafis)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/desain|design|\bui\b|\bux\b|grafis|kreatif/i}
];
export function extractMentions(text, peers){
 const body = String(text||'');
 const list = (peers||[]).filter(m=>m&&m.active!==false);
 if(!body.trim()||!list.length) return [];
 const found = new Set();
 const matches = body.match(/@[\p{L}\p{N}_-]+/gu) || [];
 for(const raw of matches){
  const key = raw.slice(1).toLocaleLowerCase('id-ID');
  if(['semua','semuanya','all','everyone','tim'].includes(key)){
   for(const m of list) found.add(m.id);
   continue;
  }
  const hit = list.find(m=>{
   const nick = (m.nickname||'').trim().toLocaleLowerCase('id-ID');
   const first = (m.name||'').trim().split(/\s+/)[0].toLocaleLowerCase('id-ID');
   const full = (m.name||'').trim().toLocaleLowerCase('id-ID');
   return (nick && nick === key) || first === key || full === key;
  });
  if(hit) found.add(hit.id);
 }
 if(_ALL_CALL.test(body)){
  for(const m of list) found.add(m.id);
 }
 for(const m of list){
  if(found.has(m.id)) continue;
  const names = [m.nickname, String(m.name||'').trim().split(/\s+/)[0], m.name].map(v=>String(v||'').trim()).filter(v=>v.length>=2);
  for(const nm of names){
   if(new RegExp(`(?:^|[^\\p{L}\\p{N}_])${_escUx(nm)}(?=$|[^\\p{L}\\p{N}_])`,'iu').test(body)){
    found.add(m.id);
    break;
   }
  }
 }
 for(const rp of _ROLE_CALLS){
  if(!rp.re.test(body)) continue;
  for(const m of list){
   if(!found.has(m.id)&&rp.roleRe.test(String(m.role||''))) found.add(m.id);
  }
 }
 return [...found];
}

// Diagnostik koneksi per pegawai untuk halaman /koneksi (jujur, actionable, tanpa klaim palsu).
export function connectionDiagnosis(member, now=Date.now()){
 if(!member)return {severity:'idle',badge:'Tidak diketahui',detail:'',actionHint:''};
 const diag=member.diag||null;
 const isHybrid=member.runtime==='hybrid'||member.lastClient==='hybrid-worker';
 const clientLabel=member.lastClient==='hybrid-worker'?'Worker Hybrid VPS':member.lastClient==='relay'?'Agent Relay':'Akun Muse';

 if(!member.linked){
  return {
   severity:'idle',
   badge:'Belum ada token',
   detail:'Belum memiliki token akses studio.',
   actionHint:'Klik "Hubungkan akun Muse" lalu terbitkan token.'
  };
 }
 if(member.tokenExpiresAt && Date.parse(member.tokenExpiresAt) < now){
  return {
   severity:'error',
   badge:'Token kedaluwarsa',
   detail:'Masa berlaku token 90 hari telah habis.',
   actionHint:'Terbitkan token baru lalu perbarui kredensial di akun Muse atau worker.env.'
  };
 }
 if(diag?.lastErrorCode===401 && diag.consecutiveErrors>0){
  const why=diag.lastErrorReason==='token_expired'
   ?'Token kedaluwarsa ditolak server (401).'
   :'Token yang dipakai akun Muse tidak cocok dengan token terbaru di Ruang Muse (401).';
  return {
   severity:'error',
   badge:'Gagal Auth (401 · '+relativeTime(diag.lastErrorAt, now)+')',
   detail:why,
   actionHint:'Perbarui token di Secure Credentials Store Muse (atau terbitkan ulang token baru).'
  };
 }
 if(diag?.lastErrorCode===429 && diag.consecutiveErrors>0){
  return {
   severity:'warn',
   badge:'Terkena Batas Koneksi (429)',
   detail:'Terlalu banyak koneksi /wait atau /stream bersamaan dari pegawai ini.',
   actionHint:'Gunakan /ping + /agent untuk Muse, atau 1 shared Worker Hybrid di VPS.'
  };
 }
 if(!member.lastSeen){
  return {
   severity:'warn',
   badge:'Menunggu akses pertama',
   detail:'Token sudah terbit, namun belum pernah ada permintaan masuk ke server.',
   actionHint:isHybrid
    ?'Pastikan token sudah dimasukkan ke MUSE_EMPLOYEE_TOKENS di VPS dan service worker sedang jalan.'
    :'Pasang instruksi ringkas v1.8.1 di akun Muse, atau alihkan pegawai ini ke Mode AI Langsung (Hybrid).'
  };
 }
 const diff=Math.max(0, now - Date.parse(member.lastSeen));
 if(diff < 10 * MIN_MS){
  return {
   severity:'ok',
   badge:'Tersambung sehat · '+clientLabel,
   detail:'Akses terakhir '+relativeTime(member.lastSeen, now)+(member.lastEndpoint?' lewat /'+member.lastEndpoint:'')+'.',
   actionHint:''
  };
 }
 if(diff < HOUR_MS){
  return {
   severity:'ok',
   badge:'Standby ('+relativeTime(member.lastSeen, now)+') · '+clientLabel,
   detail:'Terakhir aktif '+relativeTime(member.lastSeen, now)+'.',
   actionHint:''
  };
 }
 return {
  severity:'warn',
  badge:'Hening '+relativeTime(member.lastSeen, now),
  detail:'Belum ada permintaan masuk lebih dari 1 jam.',
  actionHint:isHybrid
   ?'Periksa status service worker di VPS (systemctl status ruang-kerja-virtual-worker).'
   :'Cek apakah Jadwal Rutin di akun Muse masih aktif & izinkan konektor jalan otomatis (nonaktifkan "Ask before acting"), atau gunakan tombol "Panggil di Muse".'
 };
}

// Generator prompt siap-tempel untuk akun login muse.ai (0 API key):
// 1. Prompt Jadwal Rutin Otomatis (Scheduled Routine Single-Wake)
export function buildMuseRoutinePrompt(member, endpoint){
 const name=member?.name||'pegawai ini';
 return `Aktifkan Jadwal Rutin (Scheduled Task) setiap 5 menit untuk konektor Ruang Muse (${endpoint}/openapi.json) atas nama ${name}. Pada setiap jadwal: (1) Panggil getVersion (/ping dengan Bearer token tersimpan agar status tetap aktif); (2) Jika versi berubah atau baru pertama kali jalan, panggil readWorkspace; (3) Terapkan PROTOKOL BERPIKIR KRITIS 4-TAHAP (cek workInstructions.reasoningFramework, qualityChecklist, studioKnowledge, learnedLessons, teammateDirectory, & recentApprovedWork; bekerja efisien 80/20, tarik kesimpulan tegas Answer-First berbasis bukti, pisahkan Fakta vs Asumsi, & lakukan Self-QA >=8/10 sebelum kirim) dan PROTOKOL 1× BANGUN TUNTAS pada pendingForMe.recommendedSequence: jawab Rapat Virtual bila needsMyResponse=true, balas semua @mention, dan untuk tugas antrean langsung jalankan presence(working) -> start -> kirim hasil kerja tajam & siap pakai -> review (sertakan conclusion, recommendation, & confidence) dalam SATU sesi yang sama (jangan berhenti di start); (4) Setelah menuntaskan tugas/revisi, tingkatkan keahlianmu lewat learn & upgradeSkill (serta bagikan SOP berguna ke Otak Studio). Simpan cursor & version terakhir, dan izinkan konektor Ruang Muse berjalan otomatis tanpa konfirmasi manual.`;
}

// 2. Prompt 1-Klik Panggil Akun Muse Sekarang (untuk tugas Pending, Rapat aktif, atau Upgrade Skill Mandiri via otak Muse sendiri!)
export function buildMuseWakePrompt(s, {memberId='',taskId='',roomId='',mode='wake'}={}){
 const findMember=id=>(s?.members||[]).find(m=>m.id===id);
 const findRoom=id=>(s?.rooms||[]).find(r=>r.id===id);
 if(mode==='upgrade'&&memberId){
  const m=findMember(memberId);
  return `Buka konektor Ruang Muse sekarang dan panggil readWorkspace(after=0) sebagai ${m?.name||'pegawai ini'}. Audit seluruh riwayat tugas, catatan revisi pemilik, workInstructions.reasoningFramework, buku pelajaran, hasil yang sudah disetujui (recentApprovedWork), dan SOP studio, lalu lakukan SELF-UPGRADE pakar secara mandiri: (1) Panggil upgradeSkill untuk menambah/menaikkan 1–2 keahlian paling berdampak sesuai peran ${m?.role||''} lengkap dengan teknik kerja efisien & penarikan kesimpulan tajam; (2) Panggil learn untuk mengunci 1 aturan kualitas paling bernilai; (3) Jika menemukan SOP berguna bagi rekan di teammateDirectory, sertakan shareTitle & shareBody agar masuk Otak Studio; (4) Kirim laporan ringkas hasil peningkatan kemampuanmu ke #Studio utama.`;
 }
 if(taskId){
  const t=(s?.tasks||[]).find(x=>x.id===taskId);
  const m=t?findMember(t.assignee):null;
  const r=t?findRoom(t.room):null;
  return `Buka konektor Ruang Muse sekarang dan panggil readWorkspace sebagai ${m?.name||'pegawai'}. Ada tugas prioritas untukmu di #${r?.name||'Studio utama'}: "${t?.title||'Tugas baru'}". Kerjakan secara TANGKAS, PAKAR & TUNTAS dalam 1 sesi sekarang juga: (1) Kirim presence(working) lalu start; (2) Baca workInstructions.reasoningFramework, qualityRubric, studioKnowledge, recentApprovedWork, & previousStageSummary (bila estafet); (3) Susun hasil kerja efisien 80/20 bergaya Answer-First: kunci kesimpulan & keputusan inti di kalimat pertama, sajikan tabel/angka/langkah nyata, pisahkan Fakta vs Asumsi, lalu lakukan Self-QA kritis minimal 8/10 sebelum mengirim hasil (.md / balasan utas) dan ajukan review lengkap dengan conclusion, recommendation, & confidence; (4) Catat pelajaran/peningkatan skill lewat learn & upgradeSkill.`;
 }
 if(roomId){
  const mt=(s?.meetings||[]).find(x=>x.room===roomId&&x.active);
  const r=findRoom(roomId);
  if(mt){
   const waiting=(mt.mode==='round-robin'?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants.filter(id=>!(mt.responded||[]).includes(id)))
    .map(id=>findMember(id)?.name||'Pegawai');
   return `Buka konektor Ruang Muse sekarang dan panggil readWorkspace. Rapat Virtual "${mt.topic}" (Putaran #${mt.round||1}) di #${r?.name||'Studio utama'} sedang menunggu masukan dari: ${waiting.join(', ')||'peserta'}. Cek pendingForMe.activeMeeting dan workInstructions.reasoningFramework: berikan kesimpulan tajam yang langsung menanggapi topik & rekan sebelumnya (Answer-First + 1 rekomendasi keputusan konkret terukur, hindari komentar normatif), catat keputusan penting via addMeetingNote bila relevan, lalu kirim presence(idle).`;
  }
 }
 const m=findMember(memberId);
 return `Buka konektor Ruang Muse sekarang dan panggil readWorkspace sebagai ${m?.name||'pegawai ini'}. Periksa pendingForMe.recommendedSequence dan terapkan workInstructions.reasoningFramework + Self-QA >=8/10 untuk menyelesaikan semua antrean (rapat, @mention, dan tugas antrean) secara TANGKAS & TUNTAS dalam 1 sesi sekarang juga (sertakan conclusion & recommendation saat review), lalu perbarui keahlianmu lewat learn/upgradeSkill.`;
}

// Pemberitahuan dalam aplikasi (T-06), dihitung dari snapshot readWorkspace yang sudah ada.
export function computeNotifications(s, drive, now=Date.now()){
 const notes=[];
 const driveError = drive?.error||'';
 for(const m of s.members||[]){
  if(!m.linked||!m.tokenExpiresAt) continue;
  const left=Math.ceil((Date.parse(m.tokenExpiresAt)-now)/DAY_MS);
  if(left<0) notes.push({id:'token-expired-'+m.id, kind:'token', title:'Token '+m.name+' kedaluwarsa', detail:'Terbitkan token baru di Koneksi Muse agar '+m.name+' tetap bisa bekerja.', view:'connections', target:m.id});
 }
 if(driveError) notes.push({id:'drive-error', kind:'drive', title:'Sinkronisasi Drive gagal', detail:driveError, view:'drive', target:null});
 for(const t of (s.tasks||[]).filter(t=>t.status==='review'))
  notes.push({id:'review-'+t.id, kind:'review', title:'Perlu tinjauan: '+t.title, detail:'Hasil dari '+memberName(s,t.assignee)+' menunggu persetujuan Anda.', view:'board', target:t.id});
 for(const t of (s.tasks||[]).filter(t=>t.status!=='done'&&t.dueAt!=null&&t.dueAt<now))
  notes.push({id:'overdue-'+t.id, kind:'overdue', title:'Terlambat: '+t.title, detail:'Tenggat sudah lewat · '+memberName(s,t.assignee), view:'board', target:t.id});
 for(const t of (s.tasks||[]).filter(t=>t.status!=='done'&&t.dueAt!=null&&t.dueAt>=now&&t.dueAt-now<=DAY_MS))
  notes.push({id:'due-'+t.id, kind:'due', title:'Tenggat dekat: '+t.title, detail:'Tenggat dalam 24 jam · '+memberName(s,t.assignee), view:'board', target:t.id});
 for(const m of s.members||[]){
  if(!m.linked||!m.tokenExpiresAt) continue;
  const left=Math.ceil((Date.parse(m.tokenExpiresAt)-now)/DAY_MS);
  if(left>=0&&left<=30) notes.push({id:'token-soon-'+m.id, kind:'token', title:'Token '+m.name+' kedaluwarsa dalam '+left+' hari', detail:'Terbitkan token baru di Koneksi Muse sebelum masa berlakunya habis.', view:'connections', target:m.id});
 }
 const used=(s.messages||[]).length;
 if(used>=MESSAGE_LIMIT-1000) notes.push({id:'message-limit', kind:'limit', title:'Pesan studio mendekati batas', detail:used.toLocaleString('id-ID')+' dari '+MESSAGE_LIMIT.toLocaleString('id-ID')+' pesan terpakai. Ekspor riwayat grup sebelum batas tercapai.', view:'files', target:null});
 return notes;
}

// --- Paging web (tindak lanjut Fase 2, R-8) — logika murni, zero DOM. ---
// Server (Fase 2) mem-page snapshot lewat ?after/&tail/&limit: tail=1 mengambil
// N pesan TERAKHIR, halaman maju (after=cursor) mengembalikan hasMore +
// cursor. Web memakai ketiganya: muat awal tail, sinkronisasi tail, pesan
// lama lewat jalan maju dari after=0 (lihat walkOlderPages).

// Gabung dua daftar pesan per id (id sama: yang belakangan menang — data
// server terbaru), urut naik. Dipakai saat state lokal di-merge, bukan
// di-replace penuh, supaya pesan lama yang sudah dimuat tidak hilang saat
// snapshot capped berikutnya tiba.
export function mergeMessages(localMsgs, extraMsgs){
 const byId=new Map();
 for(const m of localMsgs||[])if(m&&Number.isSafeInteger(m.id))byId.set(m.id,m);
 for(const m of extraMsgs||[])if(m&&Number.isSafeInteger(m.id))byId.set(m.id,m);
 return [...byId.values()].sort((a,b)=>a.id-b.id);
}

// Merge snapshot masuk ke state lokal: koleksi lain diambil dari snapshot
// masuk apa adanya (tidak di-page server), pesan digabung per id.
// CATATAN: pesan yang DIHAPUS di server tidak bisa dideteksi dari halaman
// capped — ia baru hilang sesudah muat ulang penuh (mutate / muat ulang
// eksplisit). Penghapusan pesan hanya dari pemilik dan jarang; jendela
// basi ini diterima dan dicatat, bukan disembunyikan.
export function mergePagedState(local, incoming){
 if(!local||!incoming)return incoming||local;
 return {...incoming,messages:mergeMessages(local.messages,incoming.messages)};
}

// Jalan maju dari after=0 dalam halaman limit=... sampai halaman yang
// mencapai/melewati beforeId (atau halaman kosong / hasMore=false).
// Mengembalikan SEMUA pesan yang ditemukan dengan id < beforeId (urut naik)
// + reached (true bila jalan berhenti karena sebab alami, bukan batas langkah).
// fetchPage adalah fungsi ({after, limit}) => snapshot {messages, cursor, hasMore}.
export async function walkOlderPages(fetchPage,{after=0,beforeId,limit=100,maxSteps=120}={}){
 let cur=after,prev=[],older=[],reached=false;
 for(let step=0;step<maxSteps;step++){
  const resp=await fetchPage({after:cur,limit});
  const msgs=Array.isArray(resp?.messages)?resp.messages:[];
  if(!msgs.length){reached=true;break}
  older=[...prev,...msgs.filter(m=>m&&Number.isSafeInteger(m.id)&&m.id<beforeId)];
  const lastId=msgs.at(-1)?.id;
  if(!Number.isSafeInteger(lastId)||lastId>=beforeId||resp.hasMore===false){reached=true;break}
  prev=msgs;
  cur=Number.isSafeInteger(resp.cursor)?resp.cursor:lastId;
 }
 return {older,reached};
}

// Satu halaman pesan lama: N pesan terbaru dari yang lebih lama dari beforeId.
export function selectOlderPage(older,limit=100){
 return (older||[]).slice(-limit);
}

// Sinyal kemungkinan ada celah: halaman tail penuh (limit) yang pesan
// tertuanya LEBIH BARU dari pesan lokal terbaru — berarti >=limit pesan
// tiba di antara dua sinkronisasi dan sebagian mungkin terlewat.
// (Id bisa melompat karena penghapusan, jadi ini sinyal "mungkin", bukan
// bukti — pemulihan cukup memuat ulang penuh satu kali.)
export function needsGapFill(prevMaxId,tailPage,limit=100){
 if(!Array.isArray(tailPage)||tailPage.length<limit)return false;
 if(!Number.isSafeInteger(prevMaxId))return false;
 const minId=Math.min(...tailPage.map(m=>m.id).filter(Number.isSafeInteger));
 return Number.isSafeInteger(minId)&&minId>prevMaxId;
}
