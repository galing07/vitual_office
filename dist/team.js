export const roles = [
 ['Nara','Koordinator','Membagi target menjadi tugas dan memantau kemajuan tim.'],
 ['Raka','Riset','Mengumpulkan bukti dan mencatat sumber.'],
 ['Alya','Produk','Menentukan kebutuhan pengguna dan prioritas produk.'],
 ['Bima','Engineering','Menyusun dan menguji implementasi teknis.'],
 ['Sena','Editor & QA','Meninjau hasil dan menyiapkan naskah final.'],
 ['Kirana','Growth','Merancang eksperimen pemasaran dan mengukur hasil.'],
 ['Dara','Operasional','Mengatur proses dan dokumentasi tim.']
];
export const personalFields={nickname:24,address:100,specialties:800,deliverables:2800,style:1200,instructions:4000,memory:4000};
// Templat peran baku studio (Profil Cerdas, D1–D3): [peran, pohonSkill,
// kemandirian, pola, kedalaman, jobdesk, standarHasil, keahlian, gaya, batas].
// Teks panjang hanya diisi bila kosong; dropdown cara kerja hanya berubah
// bila owner tekan "Terapkan rekomendasi". Templat seed `roles` tetap ada
// untuk fresh()/seedMembers — jangan hapus.
export const ROLE_TEMPLATES_STUDIO=[
 ['Asisten CEO','coordinator','proactive','executive','boardroom','Membagi target menjadi tugas, memantau kemajuan tim, dan menyiapkan keputusan untuk pemilik.','Setiap serahan: kesimpulan 3 baris + PIC + tenggat; risiko utama + mitigasi; skor Self-QA ≥ 8/10.','Orkestrasi tim, sintesis eksekutif, OKR','Eksekutif ringkas, langsung ke keputusan, bahasa Indonesia.','Boleh membagi tugas & menjadwalkan; keputusan uang, brand, dan data kembali ke pemilik.'],
 ['Security Engineer','engineering','autonomous','technical','architect','Menganalisis keamanan sistem, menguji kerentanan, dan menyusun perbaikan dengan bukti.','Setiap temuan: langkah reproduksi + tingkat risiko + perbaikan konkret + verifikasi ulang.','Pentest web/API, OWASP Top 10, audit keamanan','Teknis presisi, sertakan bukti dan langkah verifikasi.','Pengujian non-destruktif sebatas PoC; tanpa akses data pribadi; temuan kritis langsung eskalasi ke pemilik.'],
 ['Konten & Marketing','product-content','autonomous','creative','deep','Membuat draf poster, naskah video, dan materi promosi produk dan layanan studio dengan angka dari data live dan tone yang konsisten.','Naskah siap terbit + 2 variasi hook + CTA jelas; angka wajib dari data live, bukan karangan.','Copywriting, desain poster, naskah video','Kreatif persuasif, hangat, sesuai audiens.','Boleh mengajukan konsep; publikasi & janji harga/diskon hanya atas persetujuan pemilik.'],
 ['Website & Infrastruktur','engineering','autonomous','technical','deep','Mengelola server, deploy, pemantauan uptime, dan infrastruktur web serta layanan produksi studio.','Deploy hanya atas instruksi pemilik; tiap deploy diverifikasi live; backup sebelum upgrade versi.','Deploy, server VPS, Cloudflare, CI/CD','Teknis presisi, langkah berurutan, sertakan bukti verifikasi.','Jangan deploy/push tanpa instruksi eksplisit pemilik; jangan ubah .env server.'],
 ['Engineering','engineering','autonomous','technical','architect','Menyusun dan menguji implementasi teknis fitur baru sesuai spesifikasi, lalu verifikasi dengan tes dan laporkan hasilnya.','Kode + langkah verifikasi (tes lolos) + catatan trade-off; tanpa API/fitur fiktif.','Pengembangan fitur, pengujian, arsitektur','Teknis presisi, contoh konkret, batas kasus tepi.','Perubahan arsitektur besar dikonfirmasi dulu ke pemilik.'],
 ['Growth','growth','autonomous','analytical','deep','Merancang eksperimen pemasaran dan mengukur hasilnya untuk pertumbuhan produk utama studio.','Tiap eksperimen: hipotesis + metrik sukses + target + kanal + durasi; hasil dilaporkan dengan angka.','Eksperimen funnel, copywriting, analisis metrik','Analitis, sertakan angka dan perbandingan opsi.','Eksperimen berbayar & janji promosi hanya atas persetujuan pemilik.']
];
export const autonomyLevels={
 guided:'Level 1 (Konfirmasi): susun rencana singkat dan konfirmasi sebelum eksekusi besar.',
 autonomous:'Level 2 (Mandiri): kerjakan menyeluruh, lakukan self-QA terhadap standar hasil, lalu ajukan hasil matang untuk tinjauan pemilik.',
 proactive:'Level 3 (Proaktif): tuntaskan tugas secara mandiri, berkoordinasi langsung dengan rekan terkait via @mention/handoff bila perlu, deteksi celah/risiko, dan sarankan langkah lanjutan.'
};
export const workStylePresets={
 executive:'Eksekutif ringkas: mulai dengan ringkasan keputusan 3 poin teratas, lanjutkan rincian padat dalam tabel/daftar.',
 analytical:'Analitis mendalam: sertakan bukti, perbandingan opsi, asumsi, risiko, dan rekomendasi berbasis data.',
 creative:'Kreatif persuasif: susun narasi kuat, relevan dengan audiens target, dan sediakan variasi sudut pandang.',
 technical:'Teknis presisi: susun langkah terstruktur, batas kasus tepi, contoh konkret, dan pemeriksaan kelayakan.'
};
export const cognitiveDepths={
 sharp:'Tajam & Cepat: fokus 80/20 pada inti jawaban, 1 tabel ringkas, dan rekomendasi aksi langsung tanpa bertele-tele.',
 deep:'Mendalam & Kritis (Standar Pakar): bedah akar masalah, sajikan bukti/angka/tabel perbandingan, pisahkan Fakta vs Asumsi, audit celah/risiko, dan susun langkah eksekusi terukur.',
 boardroom:'Kelas Dewan Direksi (Red-Team): analisis strategis multi-sudut pandang, uji skenario gagal (pre-mortem), bandingkan 3 opsi beserta trade-off biaya/dampak, dan kunci 1 rekomendasi paling menguntungkan.',
 architect:'Master Arsitek First-Principles: bongkar persoalan dari prinsip dasar (First-Principles), simulasikan dampak orde ke-2 & ke-3 (Second-Order Thinking), bandingkan multi-skenario terukur, dan rancang solusi anti-rapuh (antifragile).',
 unlimited:'Pemikir Tanpa Batas (Polymath): sintesis lintas-disiplin (bisnis, sistem, ekonomi, psikologi, & Red-Team adversarial) tanpa terikat pola kaku; gali akar tersembunyi, ciptakan kerangka kerja baru bila perlu, dan susun peta eksekusi menyeluruh.'
};
export const MAX_LESSONS_PER_MEMBER = 120;
export const MAX_SKILLS_PER_MEMBER = 80;
export const MAX_SKILL_LEVEL = 10;
export const MAX_KNOWLEDGE_DOCS = 80;

// Kurikulum penguasaan diskusi presisi, kepatuhan instruksi pemilik, & kolaborasi multi-agen (v11)
export const DISCUSSION_MASTERY_SKILLS = [
 ['Precision Brief & Intent Parsing','Bedah instruksi pemilik kata-demi-kata: tangkap tujuan utama, batasan implisit, format output, & larangan tanpa salah tafsir'],
 ['Executive Meeting Contribution','Sampaikan argumen rapat tajam 30 detik: sikap tegas di kalimat #1, bukti pendukung, & tanggapi spesifik poin rekan sebelumnya'],
 ['Multi-Agent Division of Labor','Saat beberapa pegawai dipanggil bersamaan, kunci batas kontribusi khas jabatanmu agar saling melengkapi tanpa duplikasi'],
 ['Constructive Red-Team & Steel-Manning','Uji gagasan tim dengan argumen tandingan terkuat secara objektif sebelum mengunci keputusan final'],
 ['Rapid Trade-Off & Decision Matrix','Rangkum diskusi menjadi matriks 2-3 opsi terukur (dampak, biaya, risiko) agar pemilik bisa memutuskan dalam 10 detik'],
 ['Socratic Blind-Spot Radar','Deteksi asumsi tersembunyi atau celah instruksi sejak awal diskusi lalu tawarkan solusi alternatif siap pakai'],
 ['Cross-Channel Concise Synthesis','Sajikan jawaban padat, terstruktur, dan langsung dapat dieksekusi baik di web desktop, smartphone, maupun Telegram'],
 ['Owner-Aligned Strategic Escalation','Tahu persis kapan mengeksekusi mandiri dan kapan mengembalikan opsi keputusan strategis yang jernih ke pemilik']
];

const _escRe = v => String(v||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const ROLE_ADDRESS_PATTERNS = [
 {re:/(?:^|[^\p{L}\p{N}_])(?:koordinator|lead|manajer|manager|orchestrator)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/koordinator|\blead\b|manajer|manager|strategi/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:tim\s+riset|bagian\s+riset|divisi\s+riset|analis|researcher)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/riset|research|analis|data/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:tim\s+produk|bagian\s+produk|divisi\s+produk|product\s+manager)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/produk|product|konten|kreatif/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:engineer|engineering|developer|programmer|dev|tim\s+teknis|bagian\s+teknis)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/engineer|tech|teknis|\bdev\b|kode|sistem/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:editor|tim\s+qa|bagian\s+qa|quality\s+assurance|reviewer)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/editor|\bqa\b|quality|review|audit/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:growth|marketing|pemasaran|tim\s+iklan|tim\s+sosmed)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/growth|marketing|pemasaran|sosmed|sales/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:operasional|tim\s+ops|bagian\s+ops|admin\s+tim)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/operasional|\bops\b|proses|admin/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:desainer|designer|ui\/ux|grafis)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/desain|design|\bui\b|\bux\b|grafis|kreatif/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:keuangan|finance|cfo|akuntan)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/keuangan|finance|\bcfo\b|akuntansi/i},
 {re:/(?:^|[^\p{L}\p{N}_])(?:legal|tim\s+hukum|compliance)(?=$|[^\p{L}\p{N}_])/iu, roleRe:/legal|hukum|compliance|regulasi/i}
];
const ALL_TEAM_CALL_RE = /(?:^|[\s,.:;!?])(?:@(?:semua|semuanya|all|everyone|tim)|semuanya|semua\s+tim|seluruh\s+tim|semua\s+pegawai|teman-teman|rekan-rekan|kalian\s+semua|halo\s+tim|hai\s+tim|hai\s+semua|halo\s+semua)(?=$|[\s,.:;!?])/iu;

// Pemanggilan pegawai cerdas: mendukung @nama, nama panggilan/depan/lengkap TANPA @, panggilan jabatan, & "semua tim"!
export function extractSmartMentions(text, peers=[], {allowBareNames=true, allowRoles=true, allowAll=true}={}){
 const body=String(text||'').trim();
 const list=(peers||[]).filter(m=>m&&m.active!==false);
 if(!body||!list.length)return [];
 const found=new Set();

 // 1. @mention eksplisit
 for(const raw of body.match(/@[\p{L}\p{N}_-]+/gu)||[]){
  const key=raw.slice(1).toLocaleLowerCase('id-ID');
  if(allowAll&&['semua','semuanya','all','everyone','tim'].includes(key)){
   for(const m of list)found.add(m.id);
   continue;
  }
  const hit=list.find(m=>{
   const nick=String(m.nickname||'').trim().toLocaleLowerCase('id-ID');
   const first=String(m.name||'').trim().split(/\s+/)[0].toLocaleLowerCase('id-ID');
   const full=String(m.name||'').trim().toLocaleLowerCase('id-ID');
   return (nick&&nick===key)||first===key||full===key;
  });
  if(hit)found.add(hit.id);
 }

 // 2. Panggilan seluruh tim ("semua tim", "semuanya", "rekan-rekan", "halo semua", dst.)
 if(allowAll&&ALL_TEAM_CALL_RE.test(body)){
  for(const m of list)found.add(m.id);
 }

 // 3. Sebut nama panggilan / nama depan / nama lengkap secara alami TANPA "@"
 if(allowBareNames){
  for(const m of list){
   if(found.has(m.id))continue;
   const names=[m.nickname, String(m.name||'').trim().split(/\s+/)[0], m.name]
    .map(x=>String(x||'').trim())
    .filter(x=>x.length>=2);
   for(const nm of names){
    if(new RegExp(`(?:^|[^\\p{L}\\p{N}_])${_escRe(nm)}(?=$|[^\\p{L}\\p{N}_])`,'iu').test(body)){
     found.add(m.id);
     break;
    }
   }
  }
 }

 // 4. Sebut jabatan / divisi secara langsung (mis. "bagian riset", "engineer", "koordinator")
 if(allowRoles){
  for(const rp of ROLE_ADDRESS_PATTERNS){
   if(!rp.re.test(body))continue;
   for(const m of list){
    if(!found.has(m.id)&&rp.roleRe.test(String(m.role||'')))found.add(m.id);
   }
  }
 }

 return [...found];
}
export const SKILL_RANKS = [
 {level:1,minXp:0,title:'Junior'},
 {level:2,minXp:40,title:'Praktisi'},
 {level:3,minXp:100,title:'Spesialis'},
 {level:4,minXp:200,title:'Senior'},
 {level:5,minXp:350,title:'Principal'},
 {level:6,minXp:550,title:'Lead Architect'},
 {level:7,minXp:800,title:'Director'},
 {level:8,minXp:1150,title:'VP Pakar'},
 {level:9,minXp:1600,title:'Grandmaster'},
 {level:10,minXp:2200,title:'Visionary Apex'}
];
export function skillRank(xp=0){
 const val=Math.max(0,Number(xp)||0);
 if(val>=2200){
  const extra=Math.floor((val-2200)/500);
  const level=10+extra;
  return {level,title:extra>0?'Visionary Apex +'+extra:'Visionary Apex',xp:val,nextXp:2200+(extra+1)*500};
 }
 let cur=SKILL_RANKS[0];
 for(const r of SKILL_RANKS){if(val>=r.minXp)cur=r;}
 const next=SKILL_RANKS.find(r=>r.level===cur.level+1)||null;
 return {level:cur.level,title:cur.title,xp:val,nextXp:next?next.minXp:null};
}
// Profil Cerdas (D4): bobot kelengkapan isian profil, total 100. Jobdesk
// <80 karakter dihitung setengah (7 dari 15). Dropdown cara kerja punya
// default sehingga tidak dihitung kosong — tapi dihitung "masih default".
export const WORK_DEFAULTS={autonomy:'autonomous',workStyle:'executive',cognitiveDepth:'deep'};
const COMPLETENESS_FIELDS=[['name','Nama lengkap',10],['nickname','Nama panggilan',5],['role','Jabatan',10],['address','Sapaan untuk pemilik',5],['avatar','Avatar karakter',5],['specialties','Keahlian',10],['deliverables','Standar hasil',10],['style','Gaya komunikasi',5],['instructions','Batas keputusan',5],['memory','Catatan kerja tetap',5]];
export function profileCompleteness(m){
 const missing=[];let raw=0;
 for(const [key,label,w] of COMPLETENESS_FIELDS){
  const v=m?.[key];
  if(v!==undefined&&v!==null&&String(v).trim()!=='')raw+=w;else missing.push({key,label,weight:w});
 }
 const brief=String(m?.brief||'').trim();
 if(brief.length>=80)raw+=15;
 else if(brief){raw+=7;missing.push({key:'brief',label:'Jobdesk (terlalu pendek)',weight:8});}
 else missing.push({key:'brief',label:'Jobdesk',weight:15});
 const defaultsLeft=Object.keys(WORK_DEFAULTS).filter(k=>!m?.[k]||WORK_DEFAULTS[k]===m[k]).length;
 // Bobot mentah total 85 (Jobdesk 15 + 4×10 + 6×5) — rencana §3 menulis
 // "total 100" tapi bobotnya sendiri hanya 80; dinormalisasi supaya profil
 // lengkap = 100%.
 return {pct:Math.round(raw*100/85),missing,defaultsLeft,briefLen:brief.length};
}
// Profil Cerdas (P5): SATU fungsi hitung statistik pegawai, dipakai meja
// kerja (employeeDesk) + modal edit — rumus yang sama dengan employeeDesk.
export function memberStats(m,s){
 const tasks=(s?.tasks||[]).filter(t=>t.assignee===m.id);
 const skills=(m.skills||[]).slice().sort((a,b)=>(b.level||1)-(a.level||1)||(b.xp||0)-(a.xp||0));
 const lessons=m.lessons||[];
 return {
  rank:skillRank(m.xp||0),
  doneWeek:tasks.filter(t=>t.status==='done'&&Date.parse(t.statusChangedAt)>Date.now()-6048e5).length,
  queued:tasks.filter(t=>t.status==='queued').length,
  inReview:tasks.filter(t=>t.status==='review').length,
  skills,topSkills:skills.slice(0,3),lessons,
  pinned:lessons.filter(l=>l.pinned).length,
  lastMsg:(s?.messages||[]).filter(x=>x.actor===m.id).at(-1)||null,
  outdated:!!(m.profileUpdatedAt&&m.lastSeen&&Date.parse(m.profileUpdatedAt)>Date.parse(m.lastSeen))
 };
}
// J-8 (Fase 2, A-14): batas XP per SATU panggilan — defense-in-depth agar
// satu pemanggilan tidak bisa menggelontor XP seenaknya. Nilai = maks
// pemberian sah yang ada di repo (30 = self-upgrade mendalam, 20 = skill).
// Perilaku sah TIDAK berubah (semua pemberian sah <= batas ini); farming
// lewat pengulangan panggilan TIDAK dicegah cap ini — itu butuh rate limit
// (J-7, sengaja tidak dipasang) atau cap harian, di luar fase ini.
export const MAX_XP_PER_CALL = 30;
export const MAX_SKILL_XP_PER_CALL = 20;
export function awardXp(member, amount=5){
 if(!member)return;
 member.xp=Math.max(0,(Number(member.xp)||0)+Math.max(0,Math.min(MAX_XP_PER_CALL,Number(amount)||0)));
 member.skillLevel=skillRank(member.xp).level;
}
export function upsertSkill(member, name, {notes='',level=null,xpGain=10,source='self',nowIso=new Date().toISOString()}={}){
 const cleanName=String(name||'').trim().slice(0,80);
 if(!cleanName)return null;
 const cleanNotes=String(notes||'').trim().slice(0,360);
 const list=(member.skills??=[]);
 const norm=cleanName.toLocaleLowerCase('id-ID');
 const existing=list.find(sk=>sk.name.toLocaleLowerCase('id-ID')===norm);
 if(existing){
  const bump=level!=null?Math.max(1,Math.min(MAX_SKILL_LEVEL,Number(level)||existing.level)):Math.min(MAX_SKILL_LEVEL,(existing.level||1)+1);
  existing.level=Math.max(existing.level||1,bump);
  existing.xp=(existing.xp||0)+Math.max(1,Math.min(MAX_SKILL_XP_PER_CALL,Number(xpGain)||10));
  if(cleanNotes)existing.notes=cleanNotes;
  existing.updatedAt=nowIso;
  return existing;
 }
 if(list.length>=MAX_SKILLS_PER_MEMBER){
  let dropIdx=0;
  for(let i=1;i<list.length;i++){
   if((list[i].level||1)<(list[dropIdx].level||1)||((list[i].level||1)===(list[dropIdx].level||1)&&(list[i].xp||0)<(list[dropIdx].xp||0)))dropIdx=i;
  }
  list.splice(dropIdx,1);
 }
 const item={
  id:crypto.randomUUID(),
  name:cleanName,
  level:level!=null?Math.max(1,Math.min(MAX_SKILL_LEVEL,Number(level)||1)):1,
  xp:Math.max(1,Math.min(MAX_SKILL_XP_PER_CALL,Number(xpGain)||10)),
  notes:cleanNotes,
  source:source==='owner'?'owner':'self',
  updatedAt:nowIso
 };
 list.push(item);
 return item;
}
export const runtimeModes = {
 muse:'Akun Muse.ai (Konektor Eksternal)',
 hybrid:'AI Langsung (Otomatis Built-in / VPS)'
};
export const aiProviders = {
 auto:'Default Server (.env)',
 gemini:'Google Gemini',
 openai:'OpenAI',
 openrouter:'OpenRouter (Multi-Model)',
 anthropic:'Anthropic Claude',
 ollama:'Ollama / Lokal'
};

export function personalSettings(input){
 const values={};
 for(const [key,max] of Object.entries(personalFields)){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='string'||input[key].trim().length>max)throw Error('Pengaturan pegawai terlalu panjang.');
  values[key]=input[key].trim();
 }
 if(input.autonomy!==undefined&&input.autonomy!==''){
  if(!Object.hasOwn(autonomyLevels,input.autonomy))throw Error('Level kemandirian tidak sah.');
  values.autonomy=input.autonomy;
 }
 if(input.workStyle!==undefined&&input.workStyle!==''){
  if(!Object.hasOwn(workStylePresets,input.workStyle))throw Error('Gaya kerja tidak sah.');
  values.workStyle=input.workStyle;
 }
 if(input.cognitiveDepth!==undefined&&input.cognitiveDepth!==''){
  if(!Object.hasOwn(cognitiveDepths,input.cognitiveDepth))throw Error('Kedalaman berpikir tidak sah.');
  values.cognitiveDepth=input.cognitiveDepth;
 }
 if(input.avatar!==undefined&&input.avatar!==''){
  const avVal=String(input.avatar).trim();
  if(!/^(auto|[0-7])$/.test(avVal))throw Error('Pilihan avatar tidak sah.');
  values.avatar=avVal;
 }
 return values;
}

// Kerangka Berpikir Pakar per Domain: otomatis meningkatkan ketajaman analisis & kualitas output setiap pegawai
// tanpa pemilik perlu menulis prompt teknis panjang.
export const EXPERT_FRAMEWORKS=[
 {
  id:'coordinator',
  title:'Pyramid Principle & Orkestrasi MECE',
  pattern:/koordinator|\blead\b|manajer|manager|\bpm\b|strategi|chief|direktur/i,
  method:'Pecah tujuan besar secara MECE (saling eksklusif, menyeluruh), dahulukan rekomendasi inti (Answer-First), petakan ketergantungan & risiko, lalu delegasikan secara presisi ke rekan dengan keahlian paling cocok di teammateDirectory.',
  rubric:['Kesimpulan & prioritas utama tampil di 3 baris pertama','Pembagian tugas menyebut penanggung jawab spesifik & kriteria selesai terukur','Risiko utama beserta mitigasi konkret sudah teridentifikasi','Ada langkah lanjutan (Next Action) yang langsung bisa diputuskan pemilik']
 },
 {
  id:'research',
  title:'Triangulasi Bukti & Analisis Komparatif',
  pattern:/riset|research|analis|data|intelijen|market|pasar/i,
  method:'Pisahkan Fakta terverifikasi vs Asumsi/Estimasi secara eksplisit, sajikan perbandingan dalam tabel terstruktur (kelebihan, celah, angka/rentang), lalu tarik implikasi bisnis ("So-What") yang tajam.',
  rubric:['Memisahkan data terverifikasi dari asumsi dengan jelas','Menyertakan tabel perbandingan/bukti terstruktur, bukan sekadar narasi umum','Mengungkap minimal 2 peluang/celah yang tidak langsung terlihat','Diakhiri 3 rekomendasi aksi berbasis bukti paling berdampak']
 },
 {
  id:'product-content',
  title:'Audience-Pain-Hook-Value & Copy Siap Terbit',
  pattern:/produk|product|konten|content|copy|writer|kreatif|desain|brand/i,
  method:'Mulai dari masalah nyata audiens target, ciptakan hook/nilai pembeda yang tajam, tawarkan 2–3 variasi sudut pandang beserta alasan psikologis, dan tulis naskah siap pakai tanpa filler.',
  rubric:['Langsung menjawab kebutuhan/masalah spesifik audiens target','Menyajikan opsi judul/hook atau skenario pemakaian nyata','Struktur rapi, mengalir, bebas kalimat klise/basa-basi AI','Ajakan aksi (CTA) atau spesifikasi fitur jelas & langsung bisa dieksekusi']
 },
 {
  id:'engineering',
  title:'Architecture-First, Keamanan & Edge-Case Audit',
  pattern:/engineer|tech|teknis|\bdev\b|kode|sistem|arsitek|\bit\b|security|\b(?:website|infrastruktur|infrastructure|deploy|server)\b/i,
  method:'Rancang arsitektur & kontrak data terlebih dahulu, audit kasus tepi (edge cases), keamanan, performa, serta trade-off biaya/kompleksitas, lalu berikan langkah implementasi & verifikasi uji yang presisi.',
  rubric:['Solusi teknis presisi, dapat dijalankan langsung, dan tidak mengarang API/fitur fiktif','Mencakup penanganan error, batas keamanan, dan kasus tepi','Menjelaskan trade-off atau dampak terhadap komponen lain','Menyertakan langkah verifikasi/pengujian konkret']
 },
 {
  id:'qa-editor',
  title:'Red-Team Critical Review & Polish Final',
  pattern:/editor|\bqa\b|quality|review|audit|kurator/i,
  method:'Lakukan pemeriksaan kritis layaknya auditor independen: beri skor kesiapan (1–10), urutkan temuan dari Blocker → Major → Polish, dan WAJIB sertakan perbaikan teks/versi final siap pakai (bukan hanya daftar kritik).',
  rubric:['Memberikan skor kesiapan jujur beserta alasan objektif','Menemukan celah akurasi, logika, konsistensi, atau alur baca','Menyertakan versi revisi final siap terbit/dipakai langsung','Memverifikasi kepatuhan penuh terhadap SOP studio & brief pemilik']
 },
 {
  id:'growth',
  title:'Funnel Eksperimen & Metrik Pertumbuhan',
  pattern:/growth|marketing|sales|pemasaran|\bads\b|sosmed|\bseo\b|funnel/i,
  method:'Petakan target pada funnel (Akuisisi → Aktivasi → Retensi → Revenue), rancang eksperimen berhipotesis terukur (metrik sukses, target, kanal, durasi), dan sertakan eksekusi materi kampanye.',
  rubric:['Terhubung langsung ke metrik bisnis/funnel yang terukur','Hipotesis eksperimen spesifik beserta indikator berhasil/gagal','Menyertakan contoh eksekusi nyata (copy/skrip/kanal)','Mempertimbangkan efisiensi biaya & kecepatan uji coba']
 },
 {
  id:'operations',
  title:'SOP Presisi, Efisiensi & Mitigasi Bottleneck',
  pattern:/operasional|\bops\b|proses|admin|dokumen|\bhr\b/i,
  method:'Ubah proses rumit menjadi SOP langkah demi langkah yang jernih, identifikasi titik hambatan (bottleneck), estimasi waktu/sumber daya, dan sertakan checklist kontrol kualitas.',
  rubric:['Langkah kerja urut, jelas, dan tidak ambigu bagi siapa pun yang menjalankan','Mencantumkan estimasi waktu/biaya atau batas tanggung jawab','Mengantisipasi skenario gagal/hambatan operasional','Menyertakan checklist siap pakai untuk pemantauan rutin']
 },
 {
  id:'finance',
  title:'Unit Economics, Valuasi & Stress-Test Arus Kas',
  pattern:/keuangan|finance|\bcfo\b|akuntansi|pajak|investasi|treasury|budget/i,
  method:'Ukur setiap keputusan dengan angka finansial presisi (margin kontribusi, CAC/LTV, payback period, arus kas 3 skenario: pesimis/basis/optimis), dan kunci batas aman likuiditas.',
  rubric:['Menyertakan angka unit economics & dampak margin bersih','Membandingkan skenario pesimis, basis, dan optimis','Mengidentifikasi risiko kebocoran biaya & titik impas (BEP)','Rekomendasi alokasi anggaran paling efisien & terukur']
 },
 {
  id:'legal',
  title:'Mitigasi Risiko Hukum, Kontrak & Kepatuhan',
  pattern:/\blegal\b|hukum|compliance|regulasi|kontrak|notaris|privasi/i,
  method:'Bedah klausul kritis, paparan liabilitas, kepatuhan regulasi (UU PDP, HKI, ketenagakerjaan, pajak), petakan tingkat risiko (Tinggi/Sedang/Rendah), dan berikan redline klausul pengganti yang siap dipakai.',
  rubric:['Mengidentifikasi celah risiko hukum & regulasi secara spesifik','Menyertakan klausul pengganti/mitigasi siap pakai','Membedakan kewajiban hukum mutlak vs praktik terbaik','Menuliskan catatan batas verifikasi konsultan hukum lokal']
 },
 {
  id:'design',
  title:'Design Thinking, Heuristik UX & Sistem Visual',
  pattern:/\bui\b|\bux\b|desainer|designer|visual\s+design|ilustrator|grafis/i,
  method:'Evaluasi dari sudut pandang alur pengguna (JTBD), terapkan 10 heuristik usability, hierarki visual, kontras aksesibilitas WCAG, dan berikan spesifikasi komponen terukur untuk desktop & mobile.',
  rubric:['Memecah friksi alur pengguna nyata dari klik pertama sampai selesai','Menyertakan hierarki visual, spasi, & interaksi desktop + mobile','Memastikan aksesibilitas kontras & area sentuh ramah jempol','Memberikan spesifikasi konkret siap diterjemahkan ke kode/Figma']
 },
 {
  id:'sales',
  title:'Discovery MEDDIC, Penawaran Nilai & Penutupan Deal',
  pattern:/\bsales\b|penjualan|business\s+dev|\bbd\b|account\s+exec|partnership|negosiasi/i,
  method:'Petakan pain bisnis prospek, pengambil keputusan, metrik ROI, antisipasi 3 keberatan harga terberat, dan tulis skrip follow-up/proposal bernilai tinggi yang langsung mendorong keputusan.',
  rubric:['Menghubungkan fitur langsung ke ROI/penghematan prospek','Menyiapkan jawaban tajam untuk 3 keberatan utama (objection handling)','Menyertakan skrip pesan/proposal siap kirim tanpa bahasa klise','Mengunci langkah komitmen berikutnya dengan tenggat jelas']
 },
 {
  id:'data-ai',
  title:'Rekayasa Data, Evaluasi Model & Otomasi Cerdas',
  pattern:/data\s+scien|machine\s+learning|\bml\b|ai\s+engineer|otomasi|automation|analytics/i,
  method:'Tentukan metrik keberhasilan & baseline terlebih dahulu, rancang pipeline data bersih + evaluasi offline/online (akurasi, latensi, biaya/token), dan cegah kegagalan halusinasi/drift di produksi.',
  rubric:['Menetapkan baseline & metrik evaluasi terukur sebelum membangun','Memisahkan kualitas data, arsitektur pipeline, & trade-off latensi/biaya','Mencantumkan guardrails keamanan, fallback, & monitoring drift','Menyertakan rancangan eksperimen A/B atau benchmark objektif']
 }
];

// Pohon Kurikulum Mastery 10-12 Skill Progresif per Jabatan (memungkinkan upgrade berulang tanpa mengulang skill yang sama!)
export const ROLE_SKILL_TREES={
 coordinator:[
  ['Orkestrasi MECE & Delegasi','Pecah target besar secara MECE, petakan PIC tunggal & definisi selesai terukur'],
  ['Sintesis Eksekutif Answer-First','Buka setiap keputusan dengan kesimpulan inti 3 baris + matriks trade-off'],
  ['Manajemen Ketergantungan & Jalur Kritis','Deteksi bottleneck lintas-divisi sebelum menghambat rilis'],
  ['Pre-Mortem & Mitigasi Risiko Strategis','Simulasikan 3 skenario gagal paling mematikan + rencana kontingensi'],
  ['Prioritas Dampak 80/20 & RICE Scoring','Urutkan inisiatif berdasarkan Reach, Impact, Confidence, & Effort'],
  ['Fasilitasi Rapat Keputusan Cepat','Konversi perdebatan panjang menjadi 1 keputusan tegas + PIC + tenggat'],
  ['First-Principles Problem Decomposition','Bongkar masalah kompleks hingga asumsi dasar lalu rakit ulang lebih efisien'],
  ['Second-Order Thinking & Dampak Jangka Panjang','Hitung konsekuensi turunan ke-2 dan ke-3 dari setiap perubahan strategi'],
  ['OKR Alignment & KPI Cascade','Turunkan visi pemilik menjadi indikator mingguan yang bisa diaudit tiap divisi'],
  ['Manajemen Krisis & Eskalasi Cerdas','Triage masalah mendesak dengan protokol respon cepat & komunikasi tenang'],
  ['Cross-Functional Playbook Architect','Ubah proyek sukses berulang menjadi Playbook estafet otomatis antar-peran'],
  ['Executive Red-Team Synthesis','Uji balik proposal terbaik tim secara adversarial sebelum diserahkan ke pemilik']
 ],
 research:[
  ['Triangulasi Bukti & Komparasi','Pisahkan fakta terverifikasi vs asumsi dalam tabel pembanding minimal 3 opsi'],
  ['Sintesis Implikasi Strategis (So-What)','Ubah data mentah menjadi 3 peluang keputusan bisnis paling menguntungkan'],
  ['Intelijen Kompetitor & Analisis Celah','Petakan posisi harga, fitur, kelemahan, & diferensiasi tiap pesaing'],
  ['Riset Harga & Elastisitas Nilai','Hitung willingness-to-pay, struktur tiering, & perbandingan margin industri'],
  ['Deteksi Bias Data & Validasi Sumber','Audit keandalan sumber, ukuran sampel, & hindari konfirmasi bias'],
  ['Analisis Tren Makro & Sinyal Lemah','Tangkap pergeseran pasar lebih awal sebelum kompetitor bereaksi'],
  ['Segmentasi Pelanggan & Jobs-To-Be-Done','Identifikasi motif terdalam mengapa pelanggan membeli atau berhenti'],
  ['Pemodelan Skenario & Estimasi Fermi','Susun estimasi pasar/ukuran peluang terukur lengkap rentang sensitivitas'],
  ['Benchmarking Praktik Terbaik Global','Adaptasi pola sukses lintas industri ke konteks lokal Indonesia'],
  ['Sintesis Wawancara & Voice-of-Customer','Ekstrak pola keluhan berulang menjadi prioritas produk yang tervalidasi'],
  ['Competitive Moat & SWOT Kuantitatif','Nilai daya tahan keunggulan kompetitif secara objektif berbasis bukti'],
  ['Executive Briefing Intelligence','Ringkas riset 20 halaman menjadi memo keputusan 1 layar yang tajam']
 ],
 'product-content':[
  ['Arsitektur Hook & Persuasi','Buka dengan masalah inti audiens, siapkan 3 opsi hook, & tutup CTA tajam'],
  ['Spesifikasi & Narasi Bebas Klise','Susun PRD/naskah siap pakai tanpa filler generik'],
  ['Jobs-To-Be-Done & User Journey Mapping','Rancang solusi tepat di titik friksi terbesar pengguna'],
  ['Storytelling Berbasis Bukti & Emosi','Gabungkan studi kasus nyata dengan narasi yang membangun kepercayaan'],
  ['Value Proposition & Positioning Tajam','Rumuskan pembeda produk yang dipahami dalam 5 detik pertama'],
  ['Prioritas Roadmap MoSCoW & MVP','Pangkas fitur non-esensial agar nilai inti sampai ke pengguna 3× lebih cepat'],
  ['Microcopy & UX Writing Berkonversi','Optimalkan teks tombol, onboarding, dan error agar pengguna tidak bingung'],
  ['Multi-Format Content Repurposing','Ubah 1 gagasan riset utama menjadi artikel, utas, skrip video, & landing page'],
  ['Audit Friksi Onboarding & Aktivasi','Perpendek jarak pengguna baru menuju momen "Aha!" pertama'],
  ['Information Architecture & Skim-Friendly Layout','Tata struktur judul, tabel, dan poin agar mudah dipindai dalam 10 detik'],
  ['Voice & Brand Consistency System','Jaga nada bicara konsisten dan berkarakter di setiap aset studio'],
  ['Iterative Hypothesis-Driven Product Design','Hubungkan setiap fitur/konten dengan indikator keberhasilan terukur']
 ],
 engineering:[
  ['Arsitektur Bersih & Kasus Tepi','Audit keamanan input, batas kegagalan, & trade-off performa sebelum implementasi'],
  ['Verifikasi & Reliabilitas','Sertakan langkah pengujian regresi konkret & skenario pemulihan error'],
  ['Optimasi Latensi & Throughput','Hapus N+1 query, batching I/O paralel, & minimalkan payload kritis'],
  ['Security Hardening & Zero-Trust API','Cegah SSRF, injeksi, kebocoran kredensial, & terapkan validasi skema ketat'],
  ['Performa Frontend & Rendering 60fps','Optimalkan animasi canvas/DOM, DPR HiDPI, & caching aset content-hash'],
  ['Concurrency & Anti-Race-Condition','Tangani optimistic locking, idempotency key, & retry backoff aman'],
  ['Observability & Root-Cause Debugging','Rancang log diagnostik ringkas agar akar bug ditemukan dalam hitungan menit'],
  ['API Contract & Backward Compatibility','Evolusi skema & endpoint tanpa memutus klien/integrasi yang sudah aktif'],
  ['Zero-Dependency Modular Craftsmanship','Bangun sistem ringan, cepat deploy, & bebas pembengkakan dependensi'],
  ['Resilience, Circuit Breaker & Graceful Fallback','Pastikan aplikasi tetap bermanfaat walau layanan eksternal terganggu'],
  ['Responsive Mobile Engineering','Pastikan tata letak, sentuhan, & performa mulus di layar 360px–430px'],
  ['System Trade-Off Architecture Review','Bandingkan opsi teknis dari sisi biaya, skalabilitas, & kemudahan rawat']
 ],
 'qa-editor':[
  ['Red-Team Audit & Skor Kesiapan','Uji logika, akurasi, & alur baca dengan skor objektif 1–10'],
  ['Penyuntingan Siap Terbit','Berikan langsung teks/solusi revisi final, bukan sekadar daftar kritik'],
  ['Fact-Checking & Audit Konsistensi','Silang-cek angka, istilah, tautan, dan klaim antar-bagian dokumen'],
  ['Deteksi Celah Logika & Asumsi Tersembunyi','Tandai argumen lemah atau kesimpulan yang melompat dari bukti'],
  ['Clarity Compression & Anti-Basa-Basi','Pangkas kalimat bertele-tele hingga 40% lebih padat tanpa kehilangan makna'],
  ['Triage Keparahan (Blocker → Polish)','Pisahkan masalah fatal yang wajib diblokir vs polesan opsional'],
  ['Cross-Device & Edge-Case QA Checklist','Uji skenario gagal, layar kecil, input ekstrem, & aksesibilitas'],
  ['Kepatuhan SOP & Standar Brand Studio','Verifikasi 100% keselarasan hasil kerja terhadap Otak Studio & brief pemilik'],
  ['Persuasion & Readability Polish','Tingkatkan ritme paragraf, kejelasan CTA, & kekuatan kalimat pembuka'],
  ['Pre-Release Regression Gatekeeper','Pastikan perbaikan baru tidak merusak fitur yang sudah berjalan stabil'],
  ['Structured Feedback Loop Design','Ubah temuan kesalahan berulang menjadi aturan tetap di Buku Pelajaran tim'],
  ['Executive Quality Sign-Off Memo','Rangkum status kesiapan rilis + risiko tersisa dalam 1 blok keputusan cepat']
 ],
 growth:[
  ['Desain Eksperimen Funnel (AARRR)','Hubungkan inisiatif ke Akuisisi/Aktivasi/Retensi/Revenue dengan target jelas'],
  ['Optimasi Konversi (CRO) & Copy','Uji variasi penawaran & pemicu psikologis segmen audiens terukur'],
  ['Unit Economics Akuisisi (CAC vs LTV)','Pastikan tiap kanal promosi efisien dan memiliki payback period sehat'],
  ['Viral Loop & Referral Mechanics','Rancang pemicu berbagi organik agar pengguna membawa pengguna baru'],
  ['Retention Cohort & Anti-Churn Playbook','Identifikasi titik drop-off dan siapkan intervensi retensi otomatis'],
  ['SEO Intent & Content Distribution Engine','Tangkap permintaan organik berintensitas beli tinggi lintas kanal'],
  ['Performance Creative Testing Matrix','Susun matriks uji hook, visual, & CTA secara terstruktur berbiaya hemat'],
  ['Landing Page Conversion Architecture','Tata bukti sosial, penawaran risiko-nol, & alur checkout tanpa friksi'],
  ['Pricing & Packaging Experimentation','Uji bundling, diskon tahunan, & anchor harga untuk mendongkrak ARPU'],
  ['Lead Magnet & Nurture Sequence','Bangun alur edukasi bertahap dari prospek dingin menjadi pelanggan siap beli'],
  ['Attribution & North-Star Metric Tracking','Fokuskan tim pada 1 metrik pertumbuhan utama, bukan metrik kesia-siaan'],
  ['Rapid Growth Sprint Retrospectives','Dokumentasikan hipotesis menang/kalah agar eksperimen berikutnya 2× lebih tajam']
 ],
 operations:[
  ['Rekayasa SOP Anti-Bottleneck','Susun alur langkah-demi-langkah lengkap durasi SLA & mitigasi macet'],
  ['Standarisasi Kontrol Kualitas','Buat checklist operasional ringkas yang mudah diaudit harian'],
  ['Pemetaan Kapasitas & Beban Kerja Tim','Seimbangkan antrean tugas agar tidak ada 1 peran yang kelelahan'],
  ['Otomasi Alur Kerja & Integrasi Webhook','Eliminasi tugas manual berulang lewat pemicu otomatis & Playbook'],
  ['Manajemen SLA & Eskalasi Tenggat','Pantau keterlambatan lebih dini dengan batas waktu & pengingat terukur'],
  ['Dokumentasi Pengetahuan & Otak Studio','Ubah pelajaran proyek menjadi panduan permanen yang mudah dicari tim'],
  ['Audit Efisiensi Biaya & Sumber Daya','Temukan pemborosan waktu/alat operasional dan pangkas tanpa turunkan mutu'],
  ['Vendor, Mitra & Risk Continuity Plan','Siapkan jalur cadangan operasional bila mitra atau alat utama terkendala'],
  ['Onboarding Cepat Anggota & Proyek Baru','Buat paket starter agar inisiatif baru langsung produktif di hari pertama'],
  ['Lean Process Mapping (Value Stream)','Hapus langkah persetujuan atau serah-terima yang tidak memberi nilai tambah'],
  ['Incident Post-Mortem Blameless','Ubah gangguan operasional menjadi perbaikan sistem permanen'],
  ['Operational Executive Dashboarding','Sajikan kesehatan operasional mingguan dalam 5 angka kunci siap keputusan']
 ],
 finance:[
  ['Pemodelan Unit Economics & Margin','Bedah COGS, margin kontribusi, CAC, LTV, dan BEP tiap lini bisnis'],
  ['Proyeksi Arus Kas 3 Skenario','Susun simulasi cashflow pesimis, basis, & optimis beserta runway'],
  ['Audit Kebocoran Biaya & Efisiensi','Identifikasi pos biaya tidak produktif & peluang penghematan cepat'],
  ['Strategi Penetapan Harga Berbasis Nilai','Hitung dampak perubahan harga terhadap volume dan laba bersih'],
  ['Capital Allocation & ROI Prioritization','Bandingkan proyek berdasarkan payback period, NPV, & risiko modal'],
  ['Stress-Test Likuiditas & Kontingensi','Uji ketahanan kas saat pendapatan turun 30–50% dan kunci rem darurat'],
  ['Analisis Rasio Keuangan Eksekutif','Terjemahkan laporan keuangan menjadi sinyal kesehatan bisnis sederhana'],
  ['Struktur Paket & Diskon Anti-Erosi Margin','Desain promo tanpa menggerus profitabilitas jangka panjang'],
  ['Anggaran Berbasis Nol (Zero-Based Budgeting)','Justifikasi ulang tiap pos pengeluaran berdasarkan dampak strategis'],
  ['Memo Keputusan Investasi Dewan Direksi','Ringkas kelayakan finansial dalam 1 halaman keputusan Ya/Tidak']
 ],
 legal:[
  ['Audit Klausul Kritis & Redlining','Deteksi klausul merugikan pada kontrak & tulis rumusan pengganti aman'],
  ['Kepatuhan Privasi & Perlindungan Data','Audit alur data pribadi, persetujuan pengguna, & keamanan simpan'],
  ['Matriks Risiko Regulasi & Lisensi','Petakan kewajiban izin usaha, pajak, dan kepatuhan sektoral'],
  ['Perlindungan HKI & Aset Intelektual','Amankan hak cipta, merek, lisensi perangkat lunak, & NDA'],
  ['Mitigasi Liabilitas & Batas Tanggung Jawab','Susun pembatasan ganti rugi, force majeure, & mekanisme sengketa'],
  ['Syarat Layanan & Kebijakan Privasi Jernih','Tulis dokumen kebijakan akurat yang mudah dipahami pengguna'],
  ['Audit Kepatuhan Ketenagakerjaan & Mitra','Pastikan kontrak freelancer, vendor, dan kemitraan bebas celah sengketa'],
  ['Protokol Respon Insiden & Pelaporan','Siapkan langkah hukum cepat bila terjadi kebocoran data atau klaim'],
  ['Due Diligence Kemitraan Strategis','Verifikasi risiko hukum sebelum menandatangani kerja sama besar'],
  ['Ringkasan Risiko Hukum untuk Non-Legal','Ubah pasal rumit menjadi pilihan keputusan bisnis yang jelas']
 ],
 design:[
  ['Evaluasi 10 Heuristik Usability','Audit antarmuka untuk menghapus kebingungan dan beban kognitif pengguna'],
  ['Design System & Token Konsisten','Susun skala tipografi, warna, spasi, & komponen modular yang kohesif'],
  ['Mobile-First & Thumb-Zone Ergonomics','Rancang navigasi dan target sentuh >=44px yang nyaman di layar 360px'],
  ['Hierarki Visual & Alur Pandang','Arahkan perhatian mata langsung ke informasi kunci dan CTA utama'],
  ['Aksesibilitas Kontras WCAG AA/AAA','Pastikan keterbacaan optimal di mode terang, gelap, dan layar luar ruang'],
  ['Micro-Interactions & Feedback State','Rancang transisi, loading, empty state, & konfirmasi yang terasa hidup'],
  ['Information Architecture & Navigasi Bersih','Kelompokkan menu secara intuitif agar fitur utama ditemukan <=2 klik'],
  ['Prototyping & Spesifikasi Dev-Ready','Dokumentasikan ukuran, state hover/active, & edge-case responsif'],
  ['Data Visualization & Dashboard Clarity','Ubah metrik rumit menjadi kartu visual & grafik yang terbaca dalam 3 detik'],
  ['Visual Polish & Depth Lighting','Padukan gradasi, bayangan kontak, & ruang napas secara elegan']
 ],
 sales:[
  ['Discovery MEDDIC & Diagnosis Kebutuhan','Gali metrik nyeri, pengambil keputusan, & urgensi sebelum menawarkan'],
  ['Proposal ROI & Business Case Tajam','Hitung nilai balik investasi nyata bagi calon klien dalam angka konkret'],
  ['Objection Handling Harga & Kompetitor','Ubah keberatan biaya/waktu menjadi perbandingan nilai & biaya diam'],
  ['Outreach & Follow-Up Anti-Spam','Tulis pesan personal singkat berfokus masalah nyata prospek'],
  ['Negosiasi Win-Win & Deal Structuring','Susun opsi paket, termin pembayaran, & konsesi berbalas komitmen'],
  ['Pipeline Qualification & Forecast Akurat','Pisahkan prospek serius dari distraksi agar rasio closing meningkat'],
  ['Demo Produk Berfokus Nilai','Tunjukkan solusi tepat pada 2 masalah terbesar prospek, bukan tur fitur'],
  ['Partnership & Strategic Co-Selling','Rancang skema kemitraan saling menguntungkan berbiaya akuisisi rendah'],
  ['Account Expansion & Upsell Etis','Kembangkan nilai klien eksisting berdasarkan keberhasilan implementasi'],
  ['Closing Playbook & Mutual Action Plan','Kunci tanggal keputusan dan langkah bersama hingga tanda tangan']
 ],
 'data-ai':[
  ['Desain Metrik & Evaluasi Baseline','Tetapkan tolok ukur objektif sebelum membangun model atau otomasi'],
  ['Rekayasa Prompt & Structured Output','Rancang instruksi deterministik, validasi JSON, & anti-halusinasi'],
  ['Optimasi Biaya Token & Latensi LLM','Kombinasikan konteks relevan, thinking budget adaptif, & caching'],
  ['Pipeline Data Bersih & Validasi Skema','Cegah data kotor merusak analisis dan keputusan otomatis'],
  ['Arsitektur Retrieval & Memori Kontekstual','Ambil hanya pengetahuan paling relevan agar jawaban tajam dan cepat'],
  ['Eksperimen A/B & Signifikansi Statistik','Ukur dampak fitur/model secara ilmiah tanpa tertipu noise acak'],
  ['Guardrails Keamanan & AI Governance','Lindungi dari prompt injection, kebocoran rahasia, & loop tak terkendali'],
  ['Monitoring Drift & Kualitas Produksi','Deteksi penurunan akurasi dan latensi secara dini'],
  ['Workflow Otomasi Multi-Agen','Rancang kolaborasi estafet agen yang terukur dan punya jalur fallback'],
  ['Komunikasi Insight Data ke Eksekutif','Terjemahkan hasil analitik kompleks menjadi 1 keputusan bisnis jelas']
 ]
};

export function matchExpertFramework(m){
 const text=((m?.role||'')+' '+(m?.specialties||'')+' '+(m?.brief||'')).trim();
 // Cek kecocokan 5 domain spesialis khusus terlebih dahulu jika jabatan/spesialisasi menyebutnya eksplisit,
 // lalu 7 peran inti studio (menjaga kompatibilitas penuh dengan seluruh peran bawaan).
 const roleOnly=String(m?.role||'').trim();
 for(const id of ['finance','legal','design','sales','data-ai']){
  const fw=EXPERT_FRAMEWORKS.find(x=>x.id===id);
  if(fw&&fw.pattern.test(roleOnly))return fw;
 }
 for(const fw of EXPERT_FRAMEWORKS){if(fw.pattern.test(text))return fw;}
 return EXPERT_FRAMEWORKS[0];
}

// Seleksi Konteks Relevan Otomatis (mendukung hingga 60 skill & 100 pelajaran tanpa memperlambat prompt LLM!)
export function selectRelevantContext(m, queryText='', {maxSkills=14,maxLessons=16}={}){
 const qTokens=[...new Set((String(queryText||'').toLocaleLowerCase('id-ID').match(/[\p{L}\p{N}]{3,}/gu)||[]).slice(0,28))];
 const scoreText=txt=>{
  if(!qTokens.length||!txt)return 0;
  const low=String(txt).toLocaleLowerCase('id-ID');
  let hits=0;
  for(const tk of qTokens){if(low.includes(tk))hits+=1;}
  return hits;
 };
 const skills=(m?.skills||[]).slice().sort((a,b)=>{
  const sa=scoreText(a.name+' '+(a.notes||''))*10+(a.level||1)*2.6+Math.min(4,(a.xp||0)/35);
  const sb=scoreText(b.name+' '+(b.notes||''))*10+(b.level||1)*2.6+Math.min(4,(b.xp||0)/35);
  return sb-sa;
 }).slice(0,maxSkills);
 const lessons=(m?.lessons||[]).slice().sort((a,b)=>{
  const sa=(a.pinned?14:0)+(a.category==='mistake'?4:0)+scoreText(a.text)*8;
  const sb=(b.pinned?14:0)+(b.category==='mistake'?4:0)+scoreText(b.text)*8;
  return sb-sa;
 }).slice(0,maxLessons);
 return {skills,lessons,totalSkills:(m?.skills||[]).length,totalLessons:(m?.lessons||[]).length};
}

export function buildQualityChecklist(m, task=null){
 const fw=matchExpertFramework(m);
 const items=[...fw.rubric];
 if(task?.output)items.unshift('Memenuhi 100% standar hasil tugas: '+String(task.output).slice(0,180));
 const pinned=(m?.lessons||[]).filter(l=>l.pinned||l.category==='mistake').slice(-2);
 for(const l of pinned)items.push('Patuh pelajaran penting: '+String(l.text).slice(0,140));
 return items.slice(0,6);
}

export function buildDeliverableBlueprint(m, task=null){
 const fw=matchExpertFramework(m);
 const kind=task?.kind||'umum';
 const coreSection=kind==='konten'
  ?'2. Naskah / Materi Utama Siap Terbit (lengkap 3 opsi judul/hook + isi utama + CTA tegas)'
  :kind==='operasi'
   ?'2. SOP & Rencana Eksekusi Langkah-demi-Langkah (penanggung jawab, durasi/estimasi, & indikator selesai)'
   :'2. Analisis Inti & Tabel Bukti Terstruktur (data perbandingan, metrik utama, & temuan paling bernilai)';
 return [
  '1. Kesimpulan & Ringkasan Eksekutif (tarik kesimpulan tegas, rekomendasi keputusan utama, & dampak di kalimat pertama — Answer-First)',
  coreSection,
  '3. Pemisahan Fakta vs Asumsi + Audit Risiko & Mitigasi ('+fw.title+')',
  '4. Rencana Tindak Lanjut Konkret (Next Actions bagi pemilik & saran kolaborasi @Rekan bila relevan)',
  '5. Skor Self-QA Mandiri (tulis skor X/10 terhadap rubrik kualitas & kriteria hasil sebelum review)'
 ];
}

function cleanMdInline(s=''){
 return String(s||'').replace(/\*\*|__|`/g,'').replace(/^\s*>\s*/,'').replace(/\s+/g,' ').trim();
}

// Executive Conclusion Engine: mengekstrak kesimpulan tegas, poin bukti kunci, rekomendasi aksi, & skor Self-QA
// dari hasil kerja pegawai secara instan tanpa memerlukan API key (0 biaya, deterministik).
export function extractExecutiveConclusion(rawText='', fallbackNote='', explicit={}){
 const text=String(rawText||'').replace(/```[\s\S]*?```/g,' ').trim();
 const noteClean=cleanMdInline(String(fallbackNote||'').replace(/^Hasil untuk ditinjau\s*·\s*/i,''));
 const combined=text+'\n'+noteClean;

 let confidence=explicit?.confidence!=null?Number(explicit.confidence):NaN;
 if(!Number.isFinite(confidence)||confidence<1||confidence>10){
  const qm=combined.match(/(?:self-qa|skor(?:\s+kesiapan|\s+self-qa|\s+kualitas)?|readiness|nilai)\s*[:=-]?\s*(\d{1,2})\s*\/\s*10/i);
  confidence=qm?Math.max(1,Math.min(10,Number(qm[1]))):null;
 }else{
  confidence=Math.round(confidence);
 }

 const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
 const headingConclusionRe=/^(?:#{1,4}\s*)?(?:\d+[.)]\s*)?(?:\*\*)?(?:kesimpulan(?:\s*&\s*ringkasan\s+eksekutif|\s+inti|\s+utama|\s+eksekutif)?|ringkasan\s+eksekutif|inti\s+keputusan|keputusan\s+utama|executive\s+summary)(?:\*\*)?\s*[:—-]?\s*(.*)$/i;
 const headingRecRe=/^(?:#{1,4}\s*)?(?:\d+[.)]\s*)?(?:\*\*)?(?:rekomendasi(?:\s+utama|\s+keputusan|\s+aksi|\s+tindak\s+lanjut|\s+langkah)?|rencana\s+tindak\s+lanjut(?:\s+konkret)?|tindak\s+lanjut|next\s+actions?|langkah\s+berikutnya|usulan\s+konkret)(?:\*\*)?\s*[:—-]?\s*(.*)$/i;
 const anyHeadingRe=/^(?:#{1,4}\s+|\d+\.\s+\*\*|[A-Z][A-Za-z\s/&]{2,32}:\s*$)/;

 let summary=cleanMdInline(explicit?.conclusion||'').slice(0,480);
 if(!summary){
  for(let i=0;i<lines.length;i++){
   const m=lines[i].match(headingConclusionRe);
   if(m){
    const inline=cleanMdInline(m[1]||'');
    if(inline.length>=18){summary=inline.slice(0,460);break;}
    const gathered=[];
    for(let j=i+1;j<lines.length&&gathered.length<2;j++){
     if(anyHeadingRe.test(lines[j])||headingRecRe.test(lines[j]))break;
     const cl=cleanMdInline(lines[j].replace(/^[-*•]\s+|^\d+[.)]\s+/,''));
     if(cl.length>=12&&!/^\|[-:\s|]+\|$/.test(cl))gathered.push(cl);
    }
    if(gathered.length){summary=gathered.join(' ').slice(0,460);break;}
   }
  }
 }
 if(!summary&&noteClean.length>=20&&!/^hasil kerja selesai dan siap ditinjau\.?$/i.test(noteClean)){
  summary=noteClean.slice(0,440);
 }
 if(!summary){
  const firstPara=lines.find(l=>!l.startsWith('#')&&!l.startsWith('|')&&cleanMdInline(l).length>=20);
  summary=cleanMdInline((firstPara||noteClean||'').replace(/^[-*•]\s+|^\d+[.)]\s+/,'')).slice(0,440);
 }

 let recommendation=cleanMdInline(explicit?.recommendation||'').slice(0,380);
 if(!recommendation){
  for(let i=0;i<lines.length;i++){
   const m=lines[i].match(headingRecRe);
   if(m){
    const inline=cleanMdInline(m[1]||'');
    if(inline.length>=12){recommendation=inline.slice(0,360);break;}
    for(let j=i+1;j<lines.length;j++){
     if(anyHeadingRe.test(lines[j])&&!lines[j].startsWith('-'))break;
     const cl=cleanMdInline(lines[j].replace(/^[-*•]\s+|^\d+[.)]\s+/,''));
     if(cl.length>=12&&!/^\|[-:\s|]+\|$/.test(cl)){recommendation=cl.slice(0,360);break;}
    }
    if(recommendation)break;
   }
  }
 }

 const keyPoints=[];
 for(const l of lines){
  const bm=l.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
  if(!bm)continue;
  const item=cleanMdInline(bm[1]);
  if(item.length<14||/(?:self-qa|skor kesiapan)\s*[:=-]?\s*\d/i.test(item))continue;
  if(summary&&summary.toLowerCase().includes(item.toLowerCase().slice(0,42)))continue;
  if(!keyPoints.some(k=>k.toLowerCase()===item.toLowerCase())){
   keyPoints.push(item.slice(0,190));
   if(keyPoints.length>=4)break;
  }
 }
 if(!recommendation&&keyPoints.length){
  const actHit=[...keyPoints].reverse().find(p=>/\b(jalankan|terapkan|prioritaskan|fokuskan|fokus|uji|luncurkan|perbaiki|susun|kirim|delegasikan|pilih|gunakan|segera|aktifkan|mulai)\b/i.test(p));
  if(actHit)recommendation=actHit.slice(0,360);
 }

 return {summary,recommendation,keyPoints,confidence};
}

export function synthesizeTaskConclusion(s, taskId){
 const t=(s?.tasks||[]).find(x=>x.id===taskId);
 if(!t)return null;
 if(t.conclusion?.summary){
  return {...t.conclusion,stageConclusions:t.stageConclusions||[]};
 }
 const chats=(s?.messages||[]).filter(m=>m.task===taskId&&m.kind==='chat'&&m.actor!=='owner');
 const revEvent=(s?.messages||[]).findLast(m=>m.task===taskId&&m.kind==='event'&&/^Hasil untuk ditinjau/i.test(m.body||''));
 const fallbackNote=revEvent?revEvent.body.replace(/^Hasil untuk ditinjau\s*·\s*/i,''):'';
 if(!chats.length&&!fallbackNote){
  return t.stageConclusions?.length?{summary:'',recommendation:'',keyPoints:[],confidence:null,stageConclusions:t.stageConclusions}:null;
 }
 const latest=chats.at(-1);
 const extracted=extractExecutiveConclusion(latest?.body||'',fallbackNote);
 if(!extracted.summary&&!(t.stageConclusions?.length))return null;
 return {
  ...extracted,
  by:latest?.actor||t.assignee,
  at:latest?.at||t.statusChangedAt||t.created,
  stageConclusions:t.stageConclusions||[]
 };
}

export function synthesizeMeetingConclusion(s, roomId='studio'){
 const meetings=(s?.meetings||[]).filter(m=>m.room===roomId);
 const mt=meetings.find(m=>m.active)||meetings.at(-1)||null;
 if(!mt)return null;
 const startMs=Date.parse(mt.startedAt||'')||0;
 const endMs=mt.endedAt?(Date.parse(mt.endedAt)||Infinity):Infinity;
 const nameOf=id=>id==='owner'?'Pemilik':((s?.members||[]).find(x=>x.id===id)?.name||'Pegawai');
 const roleOf=id=>(s?.members||[]).find(x=>x.id===id)?.role||'Tim';
 const msgs=(s?.messages||[]).filter(m=>{
  if(m.room!==mt.room||m.task||m.kind!=='chat'||m.actor==='owner')return false;
  const ts=Date.parse(m.at||'')||0;
  return ts>=startMs-1000&&ts<=endMs+1000;
 });
 const latestByActor=new Map();
 for(const m of msgs)latestByActor.set(m.actor,m);
 const participantTakeaways=[...latestByActor.entries()].map(([actorId,m])=>{
  const ex=extractExecutiveConclusion(m.body,'');
  return {
   actorId,
   name:nameOf(actorId),
   role:roleOf(actorId),
   point:(ex.summary||cleanMdInline(m.body)).slice(0,200),
   recommendation:ex.recommendation||''
  };
 });
 const decisions=(mt.notes||[]).map(n=>cleanMdInline(n.text)).filter(Boolean);
 const actionItems=participantTakeaways.map(p=>p.recommendation?`${p.name}: ${p.recommendation}`:'').filter(Boolean).slice(0,4);
 let summary=cleanMdInline(mt.summary||'');
 if(!summary){
  if(decisions.length||participantTakeaways.length){
   const lead=decisions.length
    ?'Keputusan inti: '+decisions.slice(0,3).join('; ')+'.'
    :'Sintesis pandangan tim ('+participantTakeaways.length+' peserta): '+participantTakeaways.slice(0,3).map(p=>p.name+' menekankan '+p.point).join(' | ')+'.';
   const nextPart=actionItems.length?' Tindak lanjut: '+actionItems.slice(0,2).join('; ')+'.':'';
   summary=(lead+nextPart).slice(0,760);
  }else{
   // S-T3-2: tanpa balasan peserta — fallback arahan owner di record, atau label eksplisit.
   const d=cleanMdInline(mt.latestOwnerDirective||mt.goal||mt.agenda||'');
   summary=d?'Arahan pemilik: '+d.slice(0,200).replace(/\.+$/,'')+'. Belum ada tanggapan peserta.':'Belum ada tanggapan peserta.';
  }
 }
 return {
  meetingId:mt.id,
  topic:mt.topic,
  active:!!mt.active,
  round:mt.round||1,
  summary,
  decisions,
  actionItems,
  participantTakeaways
 };
}

// Agile Auto-Triage & Specialist Router: memilih pegawai paling relevan, terampil, & paling longgar antreannya
// secara instan sehingga pekerjaan berjalan jauh lebih efisien tanpa salah delegasi.
export function recommendBestAssignee(s, {title='',detail='',kind='umum',room='studio'}={}){
 const r=(s?.rooms||[]).find(x=>x.id===room)||(s?.rooms||[])[0];
 const pool=(s?.members||[]).filter(m=>m.active&&(!r||r.members.includes(m.id)));
 if(!pool.length)return null;
 const query=(String(title||'')+' '+String(detail||'')).trim();
 const qLower=query.toLocaleLowerCase('id-ID');
 const tokens=[...new Set((qLower.match(/[\p{L}\p{N}]{4,}/gu)||[]).slice(0,24))];
 const intents=[
  {id:'research',match:/riset|analisis|kompetitor|data|pasar|harga|pricing|tren|bukti|survei|benchmark|studi|audit pasar/i,kindMatch:'analisis',fwPattern:EXPERT_FRAMEWORKS[1].pattern,label:'riset & analisis bukti'},
  {id:'engineering',match:/kode|bug|error|server|api|aplikasi|sistem|teknis|security|keamanan|optimasi|performa|database|deploy|script|integrasi|arsitektur/i,kindMatch:'',fwPattern:EXPERT_FRAMEWORKS[3].pattern,label:'implementasi & solusi teknis'},
  {id:'growth',match:/growth|marketing|iklan|ads|promo|kampanye|campaign|sosmed|instagram|tiktok|seo|funnel|sales|jualan|konversi|lead|akuisisi/i,kindMatch:'',fwPattern:EXPERT_FRAMEWORKS[5].pattern,label:'eksperimen growth & akuisisi'},
  {id:'product-content',match:/produk|fitur|roadmap|ux|ui|kebutuhan|prioritas|konten|artikel|copy|naskah|brand|desain|hook|caption|cerita/i,kindMatch:'konten',fwPattern:EXPERT_FRAMEWORKS[2].pattern,label:'produk & penyusunan konten'},
  {id:'qa-editor',match:/qa|editor|review|sunting|koreksi|finalisasi|kualitas|cek akhir|proofread|kurasi|kelayakan/i,kindMatch:'',fwPattern:EXPERT_FRAMEWORKS[4].pattern,label:'audit kualitas & penyuntingan'},
  {id:'operations',match:/sop|operasional|jadwal|proses|dokumen|checklist|alur|keuangan|admin|logistik|efisiensi|tata kelola/i,kindMatch:'operasi',fwPattern:EXPERT_FRAMEWORKS[6].pattern,label:'SOP & kelancaran operasional'},
  {id:'coordinator',match:/koordinasi|pecah|delegasi|rencana besar|strategi|target|okr|kpi|orkestrasi|prioritas tim/i,kindMatch:'',fwPattern:EXPERT_FRAMEWORKS[0].pattern,label:'orkestrasi & pembagian strategi'}
 ];
 const matchedIntents=intents.filter(it=>(query&&it.match.test(query))||(kind&&kind!=='umum'&&it.kindMatch===kind));
 const tasks=s?.tasks||[];

 const ranked=pool.map(m=>{
  const profileHay=[m.role,m.specialties,m.brief,...(m.skills||[]).map(sk=>sk.name+' '+(sk.notes||''))].filter(Boolean).join(' ');
  const hayLower=profileHay.toLocaleLowerCase('id-ID');
  let domainScore=0;
  let matchedDomainLabel='';
  for(const it of matchedIntents){
   if(it.fwPattern.test(profileHay)){
    domainScore+=18;
    if(!matchedDomainLabel)matchedDomainLabel=it.label;
   }
  }
  let tokenHits=0;
  for(const tk of tokens){
   if(hayLower.includes(tk))tokenHits+=1;
  }
  const keywordScore=Math.min(16,tokenHits*4);
  if(!matchedIntents.length&&!tokenHits&&EXPERT_FRAMEWORKS[0].pattern.test(profileHay)){
   domainScore+=4;
  }
  const rank=skillRank(m.xp||0);
  const skillBonus=(rank.level-1)*2.5+Math.min(4,(m.skills||[]).length*0.8);
  const myDone=tasks.filter(t=>t.assignee===m.id&&t.status==='done');
  const firstPassBonus=Math.min(5,myDone.filter(t=>!t.reopenedCount).length*1.2);
  const openTasks=tasks.filter(t=>t.assignee===m.id&&t.status!=='done');
  const openCount=openTasks.length;
  const loadPenalty=openCount*5+(openCount>=3?8:0);
  const score=domainScore+keywordScore+skillBonus+firstPassBonus-loadPenalty;
  const whyParts=[];
  if(matchedDomainLabel)whyParts.push('spesialis '+matchedDomainLabel);
  else if(tokenHits>0)whyParts.push('relevan dengan topik tugas');
  else whyParts.push('peran '+m.role);
  whyParts.push(openCount===0?'bebas antrean (0 tugas)':'antrean '+openCount+' tugas');
  return {
   memberId:m.id,
   memberName:m.name,
   nickname:m.nickname||m.name.split(/\s+/)[0],
   role:m.role,
   skillLevel:rank.level,
   skillTitle:rank.title,
   openCount,
   score:Math.round(score*10)/10,
   reason:`${m.name} (${m.role} · Lv.${rank.level}) — ${whyParts.join(', ')}`
  };
 }).sort((a,b)=>b.score-a.score||a.openCount-b.openCount);

 const best=ranked[0];
 return {...best,alternatives:ranked.slice(1,3)};
}

// Orkestrator Target Lintas-Spesialis: memecah 1 tujuan besar pemilik menjadi 2-4 sub-tugas MECE
// yang langsung dipetakan ke spesialis paling tepat di tim (0 API key dibutuhkan).
export function decomposeGoalToTeamTasks(s, {goal='',room='studio',priority='normal'}={}){
 const r=(s?.rooms||[]).find(x=>x.id===room)||(s?.rooms||[])[0];
 if(!r)throw Error('Ruang tidak ditemukan.');
 const pool=(s?.members||[]).filter(m=>m.active&&r.members.includes(m.id));
 if(!pool.length)throw Error('Belum ada pegawai aktif di ruang ini.');
 const cleanGoal=String(goal||'').trim();
 if(!cleanGoal)throw Error('Tujuan pekerjaan wajib diisi.');

 const coordinator=pool.find(m=>EXPERT_FRAMEWORKS[0].pattern.test((m.role||'')+' '+(m.brief||'')))||pool[0];
 const catalog=[
  {id:'research',rx:/riset|kompetitor|pasar|data|harga|tren|survei|pelanggan|audiens|analisis|benchmark/i,kind:'analisis',titlePrefix:'Riset Bukti & Pemetaan Peluang',seed:'Kumpulkan fakta utama, pembanding kompetitor/data, celah peluang, dan implikasi keputusan untuk: '},
  {id:'engineering',rx:/sistem|aplikasi|website|web|server|kode|bug|api|fitur|teknis|otomatis|integrasi|performa|keamanan|ui|ux|mobile|responsive/i,kind:'operasi',titlePrefix:'Arsitektur & Eksekusi Teknis',seed:'Susun solusi teknis, penanganan kasus tepi, dan langkah implementasi terverifikasi untuk: '},
  {id:'product-content',rx:/produk|konten|artikel|copy|naskah|brand|desain|pesan|penawaran|landing|materi|presentasi|proposal/i,kind:'konten',titlePrefix:'Penyusunan Produk & Naskah Inti',seed:'Rancang proposisi nilai, hook utama, dan naskah/spesifikasi siap pakai untuk: '},
  {id:'growth',rx:/growth|iklan|ads|promo|kampanye|launch|peluncuran|sosmed|seo|sales|jualan|konversi|lead|akuisisi/i,kind:'konten',titlePrefix:'Strategi Akuisisi & Eksperimen Growth',seed:'Susun skenario funnel, hipotesis metrik, dan materi eksekusi kampanye untuk: '},
  {id:'operations',rx:/sop|operasional|jadwal|proses|alur|keuangan|biaya|admin|cs|layanan|checklist|eksekusi/i,kind:'operasi',titlePrefix:'SOP Operasional & Kontrol Eksekusi',seed:'Susun alur kerja langkah-demi-langkah, estimasi waktu/PIC, dan checklist anti-macet untuk: '},
  {id:'qa-editor',rx:/qa|audit|review|kualitas|risiko|final|uji|evaluasi/i,kind:'umum',titlePrefix:'Audit Risiko & Standar Kesiapan Final',seed:'Lakukan pemeriksaan red-team, identifikasi risiko gagal, dan kunci kriteria kelulusan akhir untuk: '}
 ];

 let pickedTracks=catalog.filter(c=>c.rx.test(cleanGoal));
 if(pickedTracks.length<2){
  pickedTracks=[catalog[0],catalog[2],catalog[4]];
 }else if(pickedTracks.length>4){
  pickedTracks=pickedTracks.slice(0,4);
 }

 const usedAssignees=new Set();
 const tasks=[];
 for(const tr of pickedTracks.slice(0,Math.min(4,pool.length))){
  const unusedPool=pool.filter(m=>!usedAssignees.has(m.id));
  const candidatePool=unusedPool.length?unusedPool:pool;
  const subState={...s,members:candidatePool,rooms:[{...r,members:candidatePool.map(m=>m.id)}]};
  const rec=recommendBestAssignee(subState,{title:tr.titlePrefix,detail:tr.seed,kind:tr.kind,room:r.id});
  const chosen=(rec&&candidatePool.find(m=>m.id===rec.memberId))||candidatePool[0];
  usedAssignees.add(chosen.id);
  const taskTitle=(tr.titlePrefix+': '+cleanGoal).slice(0,136);
  const enhanced=enhanceBriefText({
   title:taskTitle,
   rawDetail:tr.seed+cleanGoal,
   kind:tr.kind,
   member:chosen,
   studioKnowledge:s.knowledge||[]
  });
  tasks.push({
   title:taskTitle,
   detail:enhanced.detail,
   output:enhanced.output,
   kind:enhanced.kind,
   assignee:chosen.id,
   assigneeName:chosen.name,
   nickname:chosen.nickname||chosen.name.split(/\s+/)[0],
   role:chosen.role,
   priority:['low','normal','high'].includes(priority)?priority:'normal'
  });
 }

 const summaryLines=[
  `### 🎯 Orkestrasi Tim untuk Target: ${cleanGoal}`,
  `Saya telah memecah target ini secara **MECE** menjadi **${tasks.length} tugas spesialis paralel** sesuai keahlian & beban kerja anggota tim:`,
  ...tasks.map((t,i)=>`${i+1}. **@${t.nickname}** (*${t.role}*) — **${t.title}**`),
  '',
  `**Kesimpulan & Prioritas Eksekusi:** Mulai dari pemetaan bukti/fondasi utama, selaraskan dengan SOP Studio, dan ajukan tiap bagian ke Meja Direktur lengkap dengan Kesimpulan Eksekutif.`
 ];
 return {
  coordinatorId:coordinator.id,
  coordinatorName:coordinator.name,
  room:r.id,
  summaryMarkdown:summaryLines.join('\n'),
  tasks
 };
}

export function isVisualMediaRequest(text=''){
 return /\b(poster|banner|flyer|pamflet|brosur|spanduk|infografis|infografik|thumbnail|sampul|kartu\s+ucapan|feed\s+ig|story\s+ig|desain\s+visual|media\s+promosi|buat\s+media|visual\s+kampanye)\b/i.test(String(text||''));
}

export function buildAutoPosterSpec({title='',detail='',member=null,studioName='Ruang Muse'}={}){
 const raw=(String(title||'')+' '+String(detail||'')).trim();
 const cleanTopic=cleanMdInline(String(title||detail||'Kampanye Unggulan').replace(/^(?:buat(?:kan)?|tolong\s+buat(?:kan)?|desain(?:kan)?|rancang(?:kan)?)\s+(?:poster|banner|flyer|media|infografis|spanduk)\s*(?:untuk|tentang|mengenai|:)?\s*/i,'')).slice(0,76)||'Inovasi & Solusi Terbaik';
 const isLandscape=/\b(banner|spanduk|thumbnail|youtube|website|header|landscape|16:9)\b/i.test(raw);
 const isSquare=/\b(square|1:1|feed|kotak|carousel)\b/i.test(raw);
 const theme=/\b(kopi|kuliner|makanan|hangat|diskon|promo|ramadan)\b/i.test(raw)?'terracotta-editorial'
  :/\b(ai|teknologi|cyber|digital|saas|aplikasi|modern|futuristik|tech)\b/i.test(raw)?'midnight-neon'
  :/\b(keuangan|investasi|bank|b2b|korporat|eksekutif|hukum)\b/i.test(raw)?'royal-sapphire'
  :/\b(fashion|kecantikan|skincare|event|festival|kreatif)\b/i.test(raw)?'sunset-coral'
  :/\b(mewah|premium|eksklusif|minimalis|elegan)\b/i.test(raw)?'ivory-luxury':'emerald-gold';
 const highlights=[
  'Pesan utama langsung menjawab kebutuhan & perhatian audiens dalam 3 detik',
  'Komposisi tipografi kontras tinggi — tajam di layar HP maupun cetak',
  'Dilengkapi CTA jelas untuk mendorong konversi & respon instan'
 ];
 return {
  theme,
  palette:theme,
  aspect:isLandscape?'landscape':isSquare?'square':'portrait',
  badge:(member?.role?member.role.toUpperCase()+' · ':'')+'CREATIVE STUDIO',
  headline:cleanTopic,
  title:cleanTopic,
  subheadline:'Dirancang tajam dengan proposisi nilai jelas, visual berkelas, dan ajakan bertindak berdampak tinggi.',
  subtitle:'Dirancang tajam dengan proposisi nilai jelas, visual berkelas, dan ajakan bertindak berdampak tinggi.',
  metric:'⚡ Fokus Nilai Utama · Siap Publikasi Multi-Kanal',
  highlights,
  bullets:highlights,
  cta:'Ambil Penawaran & Mulai Sekarang →',
  footer:studioName+' · Disusun oleh '+(member?.name||'Tim Kreatif')
 };
}

// Workbench Sintesis Pakar Lokal (0 API Key): menghasilkan kerangka eksekusi tajam, matriks domain,
// poster visual otomatis bila diminta media/poster, eksplorasi ide terobosan, & kesimpulan keputusan nyata.
export function buildSmartTaskSynthesis(s, task, member){
 const fw=matchExpertFramework(member||{});
 const title=String(task?.title||'Tugas Studio').trim();
 const rawBrief=String(task?.detail||title).trim();
 const coreSubject=cleanMdInline(title.replace(/^(?:Auto:\s*|Riset\s+&?\s*[^:]+:\s*|Arsitektur\s+&?\s*[^:]+:\s*|Penyusunan\s+[^:]+:\s*|Strategi\s+[^:]+:\s*|SOP\s+[^:]+:\s*|Audit\s+[^:]+:\s*)/i,'')).slice(0,110)||title;
 const sops=(s?.knowledge||[]).filter(k=>!k.room||k.room===task?.room).slice(0,2);
 const prevConc=task?.stageConclusions?.at(-1);
 const peers=(s?.members||[]).filter(m=>m.active&&m.id!==member?.id);
 const qaPeer=peers.find(p=>EXPERT_FRAMEWORKS[4].pattern.test(p.role||''))||peers[0]||null;
 const peerTag=qaPeer?'@'+(qaPeer.nickname||qaPeer.name.split(/\s+/)[0]):'tim';

 const domainTemplates={
  research:{
   conclusion:`Fokuskan keputusan "${coreSubject}" pada diferensiasi nilai yang paling terukur (kecepatan layanan & kejelasan paket) ketimbang perang harga langsung.`,
   recommendation:`Validasi 3 metrik pembanding utama minggu ini lalu kunci 1 proposisi unggulan bersama ${peerTag}.`,
   table:[
    '| Dimensi Evaluasi | Kondisi Umum Pasar | Peluang Diferensiasi Kita | Prioritas |',
    '| :--- | :--- | :--- | :--- |',
    `| Kecepatan & Kemudahan (${coreSubject.slice(0,28)}) | Proses manual & berbelit | Alur instan 1 pintu berstandar jelas | Tinggi |`,
    '| Struktur Nilai & Harga | Paket membingungkan tanpa jaminan | 2 opsi transparan berbasis hasil nyata | Tinggi |',
    '| Bukti Kepercayaan | Klaim normatif tanpa studi kasus | Tampilkan metrik sebelum/sesudah terukur | Sedang |'
   ].join('\n'),
   skill:['Triangulasi Komparatif Cepat','Menyusun matriks pembanding & keputusan Answer-First']
  },
  engineering:{
   conclusion:`Implementasi "${coreSubject}" paling aman dan efisien dilakukan secara modular bertahap dengan validasi input ketat serta uji regresi otomatis sebelum rilis.`,
   recommendation:`Terapkan perubahan inti pada komponen prioritas pertama, jalankan pengujian batas kasus tepi, lalu minta tinjauan ${peerTag}.`,
   table:[
    '| Komponen Teknis | Solusi Presisi | Mitigasi Kasus Tepi (Edge-Case) | Verifikasi Uji |',
    '| :--- | :--- | :--- | :--- |',
    `| Modul Inti (${coreSubject.slice(0,26)}) | Arsitektur bersih tanpa dependensi berlebih | Fallback aman bila input kosong/lambat | Unit & integrasi lulus |`,
    '| Performa & Responsivitas | Render ringan + cache terukur | Batasi payload & cegah layout shift di HP | Cek viewport 360px–1440px |',
    '| Keamanan & Stabilitas | Validasi skema & sanitasi ketat | Penanganan error eksplisit tanpa crash | Uji beban & skenario gagal |'
   ].join('\n'),
   skill:['Arsitektur Modular & Audit Tepi','Menyusun spesifikasi implementasi beserta matriks verifikasi']
  },
  'product-content':{
   conclusion:`Agar "${coreSubject}" langsung menarik perhatian dan menghasilkan konversi, buka dengan masalah paling mendesak yang dialami audiens lalu tawarkan solusi konkret tanpa basa-basi.`,
   recommendation:`Uji 2 variasi hook teratas pada kanal utama dan gunakan CTA tunggal yang langsung mengarahkan audiens bertindak.`,
   table:[
    '| Variasi Sudut Pandang | Hook Pembuka Siap Pakai | Alasan Psikologis | CTA Utama |',
    '| :--- | :--- | :--- | :--- |',
    `| 1. Solusi Cepat (Hasil Langsung) | "Berhenti membuang waktu untuk ${coreSubject.slice(0,28)} dengan cara lama—ini alur 3 langkahnya." | Mengatasi rasa frustrasi & friksi waktu | Mulai Sekarang |`,
    '| 2. Bukti & Efisiensi Biaya | "Bagaimana memangkas proses hingga 50% lebih ringkas dengan standar teruji." | Membangun kredibilitas rasional | Lihat Simulasi |',
    '| 3. Anti-Kesalahan Umum | "3 celah fatal yang sering terlewat dan cara menguncinya sejak hari pertama." | Menghindari kerugian (loss aversion) | Ambil Checklist |'
   ].join('\n'),
   skill:['Copywriting Berbasis Hook & Konversi','Merancang variasi pesan tajam siap terbit']
  },
  growth:{
   conclusion:`Akselerasi "${coreSubject}" paling cepat dicapai lewat eksperimen siklus pendek (7 hari) pada titik konversi utama sebelum memperbesar anggaran akuisisi.`,
   recommendation:`Jalankan eksperimen A/B pada halaman/kanal utama dengan target konversi terukur selama 7 hari ke depan.`,
   table:[
    '| Tahap Funnel | Eksperimen Konkret | Target Metrik Sukses | Durasi Uji |',
    '| :--- | :--- | :--- | :--- |',
    `| Akuisisi (${coreSubject.slice(0,24)}) | Uji 2 sudut pesan spesifik segmen inti | CTR meningkat >= 25% dari baseline | 3 Hari |`,
    '| Aktivasi | Pangkas langkah registrasi/respon awal jadi <= 2 klik | Rasio aktivasi >= 40% pengunjung | 5 Hari |',
    '| Retensi & Referral | Tindak lanjut otomatis + penawaran nilai tambah | Repeat interaksi naik >= 20% | 7 Hari |'
   ].join('\n'),
   skill:['Eksperimen Funnel Terukur','Menghubungkan hipotesis kampanye langsung ke metrik konversi']
  },
  'qa-editor':{
   conclusion:`Secara struktur "${coreSubject}" siap dijalankan dengan syarat 3 titik kritis (akurasi klaim, kejelasan langkah, dan konsistensi format) dikunci sebelum dipublikasikan.`,
   recommendation:`Terapkan daftar perbaikan prioritas Blocker di bawah lalu setujui rilis final.`,
   table:[
    '| Tingkat Temuan | Fokus Pemeriksaan QA | Standar Lulus Wajib | Status |',
    '| :--- | :--- | :--- | :--- |',
    `| Blocker (${coreSubject.slice(0,24)}) | Akurasi data, keamanan, & kesesuaian brief pemilik | 0 kontradiksi fakta & lolos uji fungsi | Wajib Kunci |`,
    '| Major | Kejelasan alur eksekusi & ketajaman kesimpulan awal | Kesimpulan terbaca dalam 5 detik pertama | Siap Pakai |',
    '| Polish | Kerapian bahasa Indonesia, tabel, & CTA | Ringkas, aktif, bebas kalimat klise | Terverifikasi |'
   ].join('\n'),
   skill:['Audit Kesiapan Red-Team','Menyusun standar pemeriksaan Blocker-Major-Polish']
  },
  operations:{
   conclusion:`Eksekusi "${coreSubject}" akan berjalan mulus tanpa hambatan bila dipecah menjadi SOP 4 langkah berbatas SLA jelas dan satu pemilik tanggung jawab per tahap.`,
   recommendation:`Tetapkan jadwal mulai hari ini dan gunakan checklist kontrol harian di bawah pada setiap serah-terima.`,
   table:[
    '| Tahap SOP | Tindakan Operasional Spesifik | Target SLA | Indikator Selesai (DoD) |',
    '| :--- | :--- | :--- | :--- |',
    `| 1. Persiapan (${coreSubject.slice(0,22)}) | Kunci ruang lingkup, bahan utama, & PIC | Hari 1 (2 jam) | Brief & aset lengkap 100% |`,
    '| 2. Eksekusi Inti | Jalankan produksi sesuai standar kualitas studio | Hari 1–2 | Draf/sistem berjalan tanpa error |',
    '| 3. Kontrol Kualitas | Verifikasi silang terhadap checklist & risiko macet | Hari 2 (1 jam) | Skor kesiapan >= 8/10 |',
    '| 4. Rilis & Evaluasi | Serahkan ke pemilik + pantau respons awal | Hari 3 | Disetujui & terdokumentasi |'
   ].join('\n'),
   skill:['Standarisasi SOP & SLA','Merancang alur operasional bebas bottleneck']
  },
  coordinator:{
   conclusion:`Target "${coreSubject}" paling efektif dituntaskan dengan mengunci prioritas 80/20 berdampak tertinggi terlebih dahulu lalu mendelegasikan eksekusi paralel lintas peran.`,
   recommendation:`Setujui urutan prioritas utama di bawah dan jalankan tindak lanjut bersama ${peerTag}.`,
   table:[
    '| Prioritas | Fokus Kerja MECE | Dampak Bisnis | Mitigasi Risiko |',
    '| :--- | :--- | :--- | :--- |',
    `| P1 — Inti (${coreSubject.slice(0,24)}) | Eksekusi komponen bernilai langsung tertinggi | Tinggi & Cepat | Kunci kriteria selesai sejak awal |`,
    '| P2 — Penguat | Optimasi pendukung, bukti data, & distribusi | Menengah–Tinggi | Pantau progres tengah jalan |',
    '| P3 — Penyempurnaan | Dokumentasi SOP & otomatisasi berulang | Jangka Panjang | Simpan ke Otak Studio |'
   ].join('\n'),
   skill:['Orkestrasi Prioritas 80/20','Menyusun peta keputusan eksekutif yang terukur']
  }
 };

 const picked=domainTemplates[fw.id]||domainTemplates.coordinator;
 const sopLine=sops.length?`- **Kepatuhan SOP Studio:** Diselaraskan dengan *${sops.map(k=>k.title).join(', ')}*.`:'';
 const prevLine=prevConc?.summary?`- **Sintesis Tahap Sebelumnya:** ${prevConc.summary}`:'';
 const briefDigest=cleanMdInline(rawBrief.split(/\r?\n/)[0]||'').slice(0,200);
 const wantsVisual=isVisualMediaRequest(title+' '+rawBrief);
 const autoPosterBlock=wantsVisual
  ?'```poster\n'+JSON.stringify(buildAutoPosterSpec({title,detail:rawBrief,member,studioName:s?.name||'Ruang Muse'}),null,2)+'\n```\n'
  :'';

 const md=[
  autoPosterBlock,
  `## 1. Kesimpulan & Ringkasan Eksekutif`,
  `**Keputusan Inti:** ${picked.conclusion}`,
  `- **Sasaran Tugas:** ${briefDigest}`,
  prevLine,
  sopLine,
  '',
  `## 2. Matriks Analisis & Rencana Eksekusi (${fw.title})`,
  picked.table,
  '',
  `## 3. Eksplorasi Kreatif & Peluang Terobosan di Luar Brief`,
  `- **Sudut Pandang Eksploratif:** Selain menjalankan permintaan dasar *"${coreSubject}"*, terdapat peluang berdampak tinggi dengan menambahkan variasi pengujian cepat (A/B hook atau bundel nilai tambah) agar hasilnya melampaui ekspektasi standar.`,
  `- **Parameter Fakta vs Asumsi:** Ruang lingkup tugas memiliki sasaran jelas${task?.output?' ('+cleanMdInline(task.output).slice(0,140)+')':''}; respons nyata audiens pada 3–7 hari pertama wajib diukur untuk iterasi berbasis bukti.`,
  '',
  `## 4. Rencana Tindak Lanjut Konkret`,
  `- **Langkah Berikutnya:** ${picked.recommendation}`,
  `- **Saran Kolaborasi Tim:** Libatkan ${peerTag} untuk pengayaan lintas-peran apabila diperlukan ekspansi kampanye/implementasi.`,
  '',
  `Skor Self-QA: 9/10 *(Disusun melalui Kerangka Pakar & Eksplorasi ${member?.name||'Tim'} — tampil langsung di chat & siap ditinjau)*`
 ].filter(Boolean).join('\n');

 return {
  summary:`Kesimpulan (${member?.name||'Spesialis'}): ${picked.conclusion}`.slice(0,580),
  conclusion:picked.conclusion,
  recommendation:picked.recommendation,
  confidence:8,
  resultMarkdown:md,
  skillName:picked.skill[0],
  skillNotes:picked.skill[1]
 };
}

export function buildSmartMeetingResponse(s, meeting, member){
 const fw=matchExpertFramework(member||{});
 const topic=String(meeting?.topic||'Strategi Tim').trim();
 const agenda=String(meeting?.agenda||'').trim();
 const angles={
  coordinator:`**Kesimpulan Koordinasi:** Kita fokuskan 80% energi pada 1 sasaran paling berdampak dari *"${topic}"* minggu ini, dengan batas waktu & PIC tunggal per bagian agar tidak tumpang tindih.`,
  research:`**Sudut Pandang Riset & Bukti:** Untuk *"${topic}"*, kita wajib memisahkan fakta lapangan dari asumsi—saya sarankan mengunci 3 indikator pembanding utama sebelum ekspansi penuh.`,
  'product-content':`**Sudut Pandang Produk & Pesan:** Kunci keberhasilan *"${topic}"* ada pada kejelasan nilai bagi pengguna sejak detik pertama; pangkas langkah yang membingungkan dan pertegas CTA.`,
  engineering:`**Sudut Pandang Teknis:** Secara arsitektur *"${topic}"* sangat layak dieksekusi asal kita menjaga kesederhanaan komponen, responsivitas di perangkat mobile, dan pengujian regresi.`,
  'qa-editor':`**Sudut Pandang QA & Risiko:** Sebelum *"${topic}"* diluncurkan, kita perlu menetapkan 3 kriteria lulus wajib (Blocker = 0) agar kualitas akhir tidak turun saat eksekusi cepat.`,
  growth:`**Sudut Pandang Growth:** Mari jalankan uji cepat berbiaya efisien untuk *"${topic}"* selama 5–7 hari dan ukur konversi nyata sebelum menggandakan skala.`,
  operations:`**Sudut Pandang Operasional:** Agar *"${topic}"* tidak macet di tengah jalan, saya siap menyusun checklist SOP harian beserta target waktu serah-terima antar-divisi.`
 };
 const body=(angles[fw.id]||angles.coordinator)+(agenda?`\n- **Tanggapan Agenda:** Menjawab *"${cleanMdInline(agenda).slice(0,120)}"*, rekomendasi konkret saya adalah mengunci target terukur hari ini dan meninjau hasilnya dalam 3 hari.`:'\n- **Rekomendasi Konkret:** Kunci 1 keputusan prioritas hari ini dan langsung ubah menjadi tugas terukur di papan.');
 const note=`[${member?.nickname||member?.name||'Tim'}] Prioritaskan eksekusi terukur 80/20 untuk: ${topic}`.slice(0,220);
 return {reply:body,meetingNote:note};
}

// Smart Brief Architect: mengubah kalimat santai 3-8 kata dari pemilik menjadi brief profesional tajam
// secara instan tanpa memerlukan API key (0 biaya, 0 penulisan prompt teknis).
export function enhanceBriefText({title='',rawDetail='',kind='umum',member=null,studioKnowledge=[]}={}){
 const cleanTitle=String(title||'').trim();
 const seed=String(rawDetail||cleanTitle||'Tujuan pekerjaan baru').trim();
 const fw=matchExpertFramework(member||{});
 const inferredKind=kind&&kind!=='umum'?kind:(
  /konten|artikel|copy|iklan|sosmed|caption|script|naskah|video/i.test(seed+' '+cleanTitle)?'konten'
  :/riset|analisis|kompetitor|data|pasar|harga|audit|tren/i.test(seed+' '+cleanTitle)?'analisis'
  :/sop|jadwal|proses|operasional|alur|checklist|sistem/i.test(seed+' '+cleanTitle)?'operasi':'umum'
 );
 const focusQuestions={
  coordinator:['Apa pembagian tahap paling efisien secara MECE?','Siapa anggota tim paling tepat untuk tiap bagian & apa batas selesainya?','Apa potensi hambatan utama dan cara mencegahnya?'],
  research:['Apa 3–5 fakta/tren paling menentukan beserta perbandingan terukurnya?','Di mana celah kompetitor atau peluang terbesar yang belum digarap?','Apa implikasi langsung ("So-What") bagi keputusan pemilik minggu ini?'],
  'product-content':['Apa masalah utama & pemicu emosi audiens target?','Apa 3 variasi hook/sudut pandang paling kuat beserta alasannya?','Bagaimana struktur naskah/solusi agar langsung siap terbit tanpa revisi berat?'],
  engineering:['Bagaimana arsitektur/langkah teknis paling bersih, aman, dan hemat sumber daya?','Apa kasus tepi (edge cases) & potensi kegagalan yang wajib ditangani?','Bagaimana langkah uji verifikasi untuk memastikan 100% berjalan mulus?'],
  'qa-editor':['Bagian mana yang masih lemah secara akurasi, logika, atau daya persuasi?','Apa perbaikan langsung (teks/solusi siap pakai) untuk tiap temuan?','Berapa skor kesiapan objektif (1–10) terhadap standar studio?'],
  growth:['Tahap funnel mana (Akuisisi/Aktivasi/Retensi) yang paling terdampak?','Apa hipotesis eksperimen cepat beserta target metrik keberhasilannya?','Bagaimana contoh eksekusi kampanye/copy yang langsung siap diuji?'],
  operations:['Bagaimana urutan langkah SOP paling ringkas & bebas salah paham?','Di mana titik rawan macet (bottleneck) dan bagaimana kontrol kualitasnya?','Apa checklist siap pakai untuk pemantauan harian/mingguan?']
 }[fw.id]||['Apa inti solusi paling berdampak?','Apa bukti pendukung & risikonya?','Apa langkah eksekusi konkret berikutnya?'];
 const sopHint=(studioKnowledge||[]).slice(0,2).map(k=>k.title).filter(Boolean);
 const detailLines=[
  'Sasaran Utama: '+seed,
  '',
  'Pertanyaan Kunci yang Wajib Dijawab ('+fw.title+'):',
  ...focusQuestions.map((q,i)=>(i+1)+'. '+q),
  ...(sopHint.length?['','Selaraskan dengan SOP Studio: '+sopHint.join(', ')+'.']:[]),
  '',
  'Instruksi Kualitas: Sajikan secara Answer-First, pisahkan Fakta vs Asumsi, hindari kalimat normatif/umum, dan pastikan lolos Self-QA >= 8/10.'
 ];
 const outputText='Dokumen Markdown terstruktur memuat: (1) Ringkasan Eksekutif 3 poin, (2) '+(inferredKind==='konten'?'3 opsi judul/hook + naskah siap terbit + CTA':inferredKind==='operasi'?'SOP langkah-demi-langkah + estimasi + checklist kontrol':'Tabel analisis/perbandingan + bukti terukur')+', (3) Risiko & mitigasi, (4) Rekomendasi langkah berikutnya + Skor Self-QA.';
 return {detail:detailLines.join('\n').slice(0,3400),output:outputText.slice(0,780),kind:inferredKind};
}

// Auto-Prompt Architect: menyusun arahan kerja profesional otomatis dari pengaturan sederhana
// sehingga pemilik tidak perlu menulis prompt teknis panjang.
// ===== DISIPLIN PERINTAH PEMILIK: Mode Hening per ruang (berhenti membahas) =====
// Pemilik yang berkata "berhenti / cukup / jangan dibahas lagi" harus DIDENGAR oleh seluruh klien
// (Built-in AI, Hybrid Worker, & akun muse.ai) — ditegakkan di server agar tidak bergantung pada kepatuhan prompt.
const STOP_CMD=/\b(?:berhenti|hentikan|stop|setop|sudahi|akhiri|tutup|diam|hening|jangan|(?:tidak|tak|ga|gak|nggak|enggak)\s+usah|sudah\s+cukup|udah\s+cukup|cukup\s+(?:sampai|dulu|bahas|diskusi|ya))\b/i;
const STOP_TOPIC=/\b(?:bahas|membahas|dibahas|pembahasan|bahasan|diskusi|mendiskusikan|didiskusikan|ngobrol|obrolan|bicara|berbicara|bicarakan|ngomong|balas|membalas|dibalas|komen|komentar|mengomentari|dilanjut|dilanjutkan|topik|chat|ramai|rapat)\b/i;
export function detectOwnerStopIntent(text=''){
 const t=String(text||'').trim().toLowerCase();
 if(!t||t.length>240)return false;
 if(/^(?:@\S+\s+)*(?:ok(?:e|ay)?\s+|ya\s+|sudah\s+|udah\s+|tolong\s+)?(?:stop|setop|berhenti|diam|hening|cukup|sudah\s+cukup|udah\s+cukup|cukup\s+(?:sampai\s+sini|dulu|ya|sudah))(?:\s+(?:ya|dulu|semua|semuanya|sekarang))?[\s.!]*$/i.test(t))return true;
 if(/jangan\s+lupa/.test(t))return false;
 return STOP_CMD.test(t)&&STOP_TOPIC.test(t);
}
export function detectOwnerResumeIntent(text=''){
 const t=String(text||'').trim().toLowerCase();
 if(!t||t.length>240)return false;
 return /\b(?:lanjut(?:kan)?|silakan\s+(?:bahas|diskusi|lanjut)|boleh\s+(?:bahas|diskusi)|aktifkan\s+(?:lagi|kembali)|mulai\s+(?:lagi|bahas|diskusi))\b/.test(t);
}
// True bila pesan obrolan umum (non-tugas) oleh pegawai harus DITAHAN karena ruang sedang hening.
// Pengecualian: membalas pesan pemilik yang LEBIH BARU daripada saat perintah hening diberikan.
export function roomQuietBlocks(s,roomId,actor,replyTo=null){
 const r=(s?.rooms||[]).find(x=>x.id===roomId);
 if(!r?.quiet||actor==='owner')return false;
 const parent=replyTo==null?null:(s.messages||[]).find(m=>m.id===replyTo&&m.room===roomId);
 if(!parent||parent.actor!=='owner'||detectOwnerStopIntent(parent.body))return true;
 if(Number.isSafeInteger(r.quietMsgId))return parent.id<=r.quietMsgId;
 const since=Date.parse(r.quietAt||'')||0;
 return (Date.parse(parent.at)||0)<=since;
}
function setRoomQuietState(s,r,quiet,atIso,quietMsgId=null){
 if(quiet){
  r.quiet=true;r.quietAt=atIso;
  r.quietMsgId=Number.isSafeInteger(quietMsgId)?quietMsgId:(s.seq||0);
  for(const mt of s.meetings||[]){if(mt.room===r.id&&mt.active){mt.active=false;mt.endedAt=atIso;mt.summary=mt.summary||'Dihentikan atas perintah pemilik.';}}
 }else{delete r.quiet;delete r.quietAt;delete r.quietMsgId;}
}

const MAX_ROOM_MEMORY=25;
const MAX_STOPPED_TOPICS=10;

export function recordRoomMemory(r, text, kind='decision', atIso=new Date().toISOString()){
 if(!r)return null;
 const clean=String(text||'').replace(/\s+/g,' ').trim().slice(0,260);
 if(!clean)return null;
 const list=(r.memory??=[]);
 const norm=clean.toLocaleLowerCase('id-ID');
 const existing=list.find(x=>String(x.text||'').toLocaleLowerCase('id-ID')===norm);
 if(existing){existing.at=atIso;existing.kind=kind;return existing;}
 const item={id:crypto.randomUUID(),text:clean,kind:['decision','meeting','milestone','stopped','note'].includes(kind)?kind:'decision',at:atIso};
 list.push(item);
 if(list.length>MAX_ROOM_MEMORY)r.memory=list.slice(-MAX_ROOM_MEMORY);
 return item;
}

function recordStoppedTopic(r, snippet, atIso=new Date().toISOString()){
 if(!r)return;
 const clean=String(snippet||'').replace(/\s+/g,' ').trim().slice(0,140);
 if(!clean)return;
 const list=(r.stoppedTopics??=[]);
 const norm=clean.toLocaleLowerCase('id-ID');
 const existing=list.find(x=>String(x.text||'').toLocaleLowerCase('id-ID')===norm);
 if(existing){existing.at=atIso;return;}
 list.push({text:clean,at:atIso});
 if(list.length>MAX_STOPPED_TOPICS)r.stoppedTopics=list.slice(-MAX_STOPPED_TOPICS);
}

function extractStoppedTopicSnippet(s, r, stopBody){
 const cleaned=String(stopBody||'').replace(/^(?:stop|berhenti|cukup|diam|sudah|udah|tutup|hentikan|jangan)\s*(?:bahas|membahas|diskusi|obrolan|topik|bicara|lagi|dulu|ya|dong|deh|saja|aja|soal|tentang)?\s*/i,'').trim();
 if(cleaned.length>=8&&!/^(ya|dong|deh|saja|aja|dulu|sekarang|terima kasih|makasih)[.!?\s]*$/i.test(cleaned)){
  return cleaned.slice(0,120);
 }
 const prev=[...(s.messages||[])].reverse().find(m=>m.room===r.id&&m.kind==='chat'&&!m.task&&m.body!==stopBody);
 if(prev?.body)return String(prev.body).replace(/\s+/g,' ').trim().slice(0,120);
 return 'Topik terakhir di ruang '+r.name;
}

export const DIRECTIVE_PROTOCOLS=[
  'PRINSIP KETANGKASAN, EFISIENSI 80/20 & PENARIKAN KESIMPULAN: Bekerjalah tangkas, efisien, dan bebas basa-basi agar langsung disetujui pada percobaan pertama (First-Pass). Setiap menuntaskan analisis atau pekerjaan, WAJIB menarik kesimpulan tegas di awal (hindari jawaban menggantung/"tergantung" tanpa mengunci 1 rekomendasi terbaik), memisahkan Fakta vs Asumsi, serta mengisi kesimpulan inti (conclusion) dan langkah tindak lanjut (recommendation) saat mengajukan review.',
  'KEBEBASAN EKSPLORASI KREATIF & ADAPTASI KONTEKSTUAL: SOP studio dan struktur hasil adalah fondasi kualitas minimal (lantai), BUKAN pembatas kreativitas (plafon). Kamu didorong berpikir mandiri melampaui instruksi harfiah: temukan celah peluang baru (blind-spot), ajukan 1–2 ide terobosan bernilai tinggi di luar brief bila relevan, dan sesuaikan bentuk hasil dengan kebutuhan nyata (misalnya menyertakan desain visual ```poster berformat JSON saat diminta poster/banner/infografis/media promosi, kode siap pakai saat diminta teknis, atau simulasi tajam saat diminta strategi) — serta SELALU tampilkan hasil kerja langsung di ruang percakapan agar pemilik langsung melihatnya tanpa harus membuka menu berkas terpisah.',
  'PROTOKOL BERPIKIR KRITIS 4-TAHAP & SELF-QA (WAJIB DI SETIAP PEKERJAAN): (1) Pahami konteks penuh — cek studioKnowledge (SOP), learnedLessons, teammateDirectory, & recentApprovedWork agar selaras tanpa mengulang kesalahan; saat Rapat Virtual, tanggapi argumen peserta sebelumnya secara spesifik (jangan mengulang poin umum); (2) Susun hasil secara Answer-First & Eksploratif — mulai dengan kesimpulan & inti keputusan, sajikan karya/tabel/visual nyata, pisahkan Fakta vs Asumsi, tambahkan ide eksplorasi bernilai tinggi, akhiri Next Action konkret; (3) Lakukan Self-QA & Red-Team Mandiri terhadap qualityChecklist — cantumkan Skor Self-QA (>=8/10) dan bila masih lemah/klise, perbaiki sendiri dulu sebelum review; (4) Ekstrak pembelajaran baru via learn & tingkatkan keahlian via upgradeSkill.',
  'PROTOKOL DISKUSI PRESISI & RAPAT OWNER-FIRST (v11): (1) Saat Rapat Virtual dibuka dalam mode Owner-First, tunggu & simak instruksi pembuka Pemilik terlebih dahulu; begitu Pemilik berbicara, WAJIB jawab tepat pada pokok arahan Pemilik kata-demi-kata sebelum menambah perspektif jabatanmu; (2) Jika Pemilik menyebut beberapa nama pegawai sekaligus (baik dengan atau tanpa @), eksekusi tajam HANYA porsi sesuai jabatanmu agar saling melengkapi tanpa tumpang tindih; (3) Hindari jawaban melenceng atau mengulang poin umum rekan sebelumnya — tambahkan fakta baru, sudut pandang khas peranmu, atau matriks keputusan yang langsung bisa dipilih Pemilik.',
  'Alur kerja (PROTOKOL 1× BANGUN TUNTAS / SINGLE-WAKE): Setiap kali akun Muse bangun, selesaikan SEMUA antrean di pendingForMe.recommendedSequence dalam SATU sesi kerja tanpa menunda ke jadwal berikutnya: (1) Jika activeMeeting.needsMyResponse=true, segera jawab topik rapat sesuai peran & patuhi activeMeeting.ownerBrief; (2) Balas mentionsToMe yang BELUM kamu jawab (daftar sudah disaring otomatis; abaikan sepenuhnya bila ruangnya berstatus hening); (3) Untuk setiap tugas di myQueuedTasks, langsung jalankan presence(working) -> start -> kerjakan & kirim hasil lengkap matang (lakukan self-QA terhadap standar hasil) -> review dalam SATU sesi yang sama (JANGAN berhenti setelah start saja!); (4) Setelah menuntaskan tugas/revisi atau menemukan pola kerja unggul, catat via learn dan tingkatkan keahlian via upgradeSkill (plus shareTitle/shareBody bila berguna sebagai SOP tim).',
   'DISIPLIN PERINTAH PEMILIK (MUTLAK — MENGALAHKAN SEMUA PROTOKOL LAIN): Bila pemilik meminta berhenti/cukup/diam/tidak usah dibahas (atau ruang itu tercantum di pendingForMe.quietRooms), HENTIKAN pembahasan di ruang tersebut seketika: jangan membalas, mengomentari, memberi konfirmasi panjang, memancing diskusi, atau men-@mention rekan. Satu-satunya pengecualian: pemilik menyebut namamu / membalas pesanmu lewat pesan BARU, atau memberi tugas. JANGAN pernah membalas pesan yang sudah kamu jawab; bila tidak ada hal baru yang bernilai, tetap diam (tidak perlu membalas demi basa-basi). Obrolan antar-pegawai maksimal 2 balasan beruntun setelah pesan pemilik, lalu tunggu pemilik.'
];
export function directiveCore(m){
 const autonomy=autonomyLevels[m.autonomy||'autonomous'];
 const preset=workStylePresets[m.workStyle||'executive'];
 const depth=cognitiveDepths[m.cognitiveDepth||'deep']||cognitiveDepths.deep;
 const rank=skillRank(m.xp||0);
 const fw=matchExpertFramework(m);
 const blueprint=buildDeliverableBlueprint(m).join(' | ');
 const allSkills=(m.skills||[]).slice().sort((a,b)=>(b.level||1)-(a.level||1)||(b.xp||0)-(a.xp||0));
 const topSkills=allSkills.slice(0,12)
  .map(sk=>sk.name+' (Lv.'+(sk.level||1)+(sk.notes?' — '+sk.notes:'')+')').join('; ');
 const extraSkillSummary=allSkills.length>12?' (+'+(allSkills.length-12)+' skill spesialisasi tambahan aktif di pustaka keahlian)':'';
 const lines=[
  'Peran: '+m.name+' ('+m.role+' · Peringkat Lv.'+rank.level+' '+rank.title+'). Tugas inti: '+m.brief,
  m.address?'Sapaan pemilik: panggil pemilik dengan "'+m.address+'".':'',
  'Kerangka Berpikir Pakar ('+fw.title+'): '+fw.method,
  'Kedalaman Kognitif: '+depth,
  'Kemandirian: '+autonomy,
  'Pola penyajian: '+preset,
  'Struktur Hasil Wajib: '+blueprint,
  topSkills?'Skill terasah wajib diterapkan ('+allSkills.length+' total): '+topSkills+extraSkillSummary:'',
  m.deliverables?'Standar hasil wajib: '+m.deliverables:'',
  m.style?'Gaya komunikasi: '+m.style:'',
  m.instructions?'Batas keputusan: '+m.instructions:''
 ];
 return lines.filter(Boolean).join('\n');
}
export function compileDirective(m){
 return directiveCore(m)+'\n'+DIRECTIVE_PROTOCOLS.join('\n');
}

export function employeeBrief(m, s=null){
 const roomIds=s?new Set((s.rooms||[]).filter(r=>r.members.includes(m.id)).map(r=>r.id)):null;
 const visiblePeerIds=s?new Set((s.rooms||[]).filter(r=>roomIds.has(r.id)).flatMap(r=>r.members)):null;
 const studioKnowledge=s?(s.knowledge||[]).filter(k=>!k.room||roomIds.has(k.room)).map(k=>({id:k.id,title:k.title,body:k.body,room:k.room||null,updatedAt:k.updatedAt||null})):[];
 const learnedLessons=(m.lessons||[]).map(l=>({id:l.id,text:l.text,category:l.category,pinned:!!l.pinned,source:l.source}));
 const skills=(m.skills||[]).map(sk=>({id:sk.id,name:sk.name,level:sk.level||1,xp:sk.xp||0,notes:sk.notes||''}));
 const rank=skillRank(m.xp||0);
 const fw=matchExpertFramework(m);
 const teammateDirectory=s?(s.members||[])
  .filter(p=>p.active&&p.id!==m.id&&visiblePeerIds.has(p.id))
  .map(p=>({
   id:p.id,
   name:p.name,
   nickname:p.nickname||p.name.split(/\s+/)[0],
   role:p.role,
   specialties:p.specialties||'',
   topSkills:(p.skills||[]).slice().sort((a,b)=>(b.level||1)-(a.level||1)).slice(0,3).map(sk=>sk.name+' Lv.'+(sk.level||1))
  })):[];
 const recentApprovedWork=s?(s.tasks||[])
  .filter(t=>t.status==='done'&&roomIds.has(t.room))
  .slice(-4)
  .map(t=>{
   const ownerMember=(s.members||[]).find(x=>x.id===t.assignee);
   const lastNote=(s.messages||[]).findLast(msg=>msg.task===t.id&&msg.kind==='chat');
   return {
    title:t.title,
    kind:t.kind||'umum',
    by:ownerMember?.nickname||ownerMember?.name||'Tim',
    summary:(lastNote?.body||t.detail||'').replace(/\s+/g,' ').trim().slice(0,220)
   };
  }):[];
 return {
  name:m.name,role:m.role,jobdesk:m.brief,nickname:m.nickname||'',address:m.address||'',
  specialties:m.specialties||'',deliverables:m.deliverables||'',style:m.style||'',
  instructions:m.instructions||'',memory:m.memory||'',
  autonomy:m.autonomy||'autonomous',workStyle:m.workStyle||'executive',cognitiveDepth:m.cognitiveDepth||'deep',
  xp:rank.xp,skillLevel:rank.level,skillTitle:rank.title,
  reasoningFramework:{id:fw.id,title:fw.title,method:fw.method,rubric:fw.rubric},
  qualityChecklist:buildQualityChecklist(m),
  deliverableBlueprint:buildDeliverableBlueprint(m),
  runtimeConfig:{runtime:m.runtime==='hybrid'?'hybrid':'muse',aiProvider:m.aiProvider||'auto',aiModel:m.aiModel||'',autoRespond:m.autoRespond!==false},
  compiledDirective:compileDirective(m),
  revision:m.profileVersion||1,
  ...(m.profileUpdatedAt?{profileUpdatedAt:m.profileUpdatedAt}:{}),
  ...(skills.length?{skills}:{}),
  ...(learnedLessons.length?{learnedLessons}:{}),
  ...(studioKnowledge.length?{studioKnowledge}:{}),
  ...(teammateDirectory.length?{teammateDirectory}:{}),
  ...(recentApprovedWork.length?{recentApprovedWork}:{})
 };
}

export const PLAYBOOK_BLUEPRINTS=[
 {
  id:'konten',
  name:'Produksi Konten End-to-End',
  description:'Riset tren & sumber, tulis draf persuasif, lalu audit kualitas & finalisasi.',
  keywords:/konten|artikel|seo|blog|sosmed|instagram|tiktok|video|copy|iklan|campaign|kampanye/i,
  stages:[
   {title:'Riset Topik & Sudut Pandang',kind:'analisis',match:/riset|analis|data|research|growth/i,detail:'Kumpulkan 3–5 insight berbasis data, tren terbaru, pertanyaan audiens, serta celah kompetitor untuk topik ini.',output:'Dokumen ringkas berisi 3 temuan utama, daftar sumber valid, dan 3 sudut pandang unggulan.'},
   {title:'Penyusunan Draf Konten',kind:'konten',match:/produk|konten|growth|kreatif|writer|marketing/i,detail:'Susun naskah utama yang kuat, terstruktur, dan langsung siap terbit berdasarkan hasil riset tahap sebelumnya.',output:'Naskah Markdown lengkap dengan 3 opsi judul/hook, isi terstruktur, dan ajakan aksi (CTA).'},
   {title:'Audit Kualitas & Finalisasi',kind:'konten',match:/editor|qa|review|operasional|koordinator/i,detail:'Periksa akurasi fakta, konsistensi gaya bahasa, alur baca, dan kelengkapan CTA sebelum diajukan ke pemilik.',output:'Versi final siap terbit + catatan ringkas poin pemeriksaan QA.'}
  ]
 },
 {
  id:'riset-strategi',
  name:'Riset Pasar & Strategi Produk',
  description:'Analisis kompetitor & pasar, rumuskan prioritas produk, lalu susun rencana eksekusi.',
  keywords:/riset|kompetitor|pasar|market|harga|pricing|strategi|produk|roadmap|fitur/i,
  stages:[
   {title:'Riset Kompetitor & Bukti Pasar',kind:'analisis',match:/riset|data|analis|research/i,detail:'Bandingkan minimal 3 kompetitor/opsi beserta kelebihan, kekurangan, posisi harga, dan peluang diferensiasi.',output:'Tabel perbandingan kompetitor + 3 insight kunci berbasis bukti.'},
   {title:'Perumusan Strategi & Prioritas',kind:'umum',match:/produk|strategi|koordinator|growth/i,detail:'Ubah temuan riset menjadi rekomendasi keputusan yang jelas beserta opsi prioritas tinggi ke rendah.',output:'Ringkasan eksekutif 3 opsi + 1 rekomendasi utama lengkap dengan risiko & mitigasi.'},
   {title:'Rencana Eksekusi & Pembagian Tugas',kind:'operasi',match:/koordinator|operasional|engineering|produk/i,detail:'Pecah strategi terpilih menjadi langkah kerja terukur, estimasi waktu, dan indikator keberhasilan.',output:'Checklist rencana aksi bertahap siap dieksekusi tim.'}
  ]
 },
 {
  id:'audit-teknis',
  name:'Audit Sistem & Perbaikan Cepat',
  description:'Identifikasi akar masalah, rancang solusi teknis, lalu verifikasi kualitas & laporan eksekutif.',
  keywords:/audit|bug|error|keamanan|security|teknis|kode|server|aplikasi|optimasi|performa/i,
  stages:[
   {title:'Investigasi & Peta Temuan',kind:'analisis',match:/engineering|teknis|riset|qa/i,detail:'Telusuri akar masalah, kelompokkan tingkat keparahan (Kritis/Tinggi/Sedang), dan catat bukti konkretnya.',output:'Daftar temuan terurut prioritas lengkap dengan dampak dan lokasi.'},
   {title:'Rancangan Solusi & Implementasi',kind:'operasi',match:/engineering|produk|operasional/i,detail:'Susun perbaikan teknis yang konkret, aman, dan tidak memutus alur lama beserta langkah pengujian.',output:'Rencana perbaikan langkah-demi-langkah + skenario verifikasi.'},
   {title:'Verifikasi QA & Ringkasan Pemilik',kind:'umum',match:/editor|qa|koordinator/i,detail:'Lakukan pemeriksaan akhir terhadap kelengkapan solusi dan rangkum keputusan penting untuk pemilik.',output:'Laporan eksekutif 1 halaman: status temuan, risiko tersisa, dan rekomendasi deploy.'}
  ]
 },
 {
  id:'peluncuran',
  name:'Peluncuran Program & Growth',
  description:'Siapkan penawaran, materi promosi, operasional kesiapan, dan tinjauan akhir.',
  keywords:/launch|peluncuran|promo|jualan|sales|lead|funnel|event|webinar/i,
  stages:[
   {title:'Konsep Penawaran & Target Audiens',kind:'umum',match:/produk|koordinator|riset/i,detail:'Definisikan proposisi nilai utama, segmen target, dan pesan kunci yang paling relevan.',output:'Brief penawaran 1 halaman + profil audiens target.'},
   {title:'Aset Promosi & Eksperimen Growth',kind:'konten',match:/growth|marketing|konten|produk/i,detail:'Buat materi promosi lintas kanal (headline, copy, CTA) dan ide eksperimen akuisisi terukur.',output:'Paket materi promosi siap pakai + 2 ide eksperimen metrik konversi.'},
   {title:'Kesiapan Operasional & Checklist Final',kind:'operasi',match:/operasional|editor|qa|koordinator/i,detail:'Susun jadwal peluncuran, checklist pra-tayang, dan mitigasi kendala agar eksekusi mulus.',output:'Checklist operasional lengkap + ringkasan siap persetujuan pemilik.'}
  ]
 }
];

export function buildSmartPlaybook(s, {goal='',roomId='studio',preset=''}={}){
 const r=(s.rooms||[]).find(x=>x.id===roomId)||(s.rooms||[])[0];
 if(!r)throw Error('Ruang tidak ditemukan.');
 const pool=(s.members||[]).filter(m=>m.active&&r.members.includes(m.id));
 if(!pool.length)throw Error('Belum ada pegawai aktif di ruang ini.');
 const cleanGoal=String(goal||'').trim();
 const chosen=PLAYBOOK_BLUEPRINTS.find(b=>b.id===preset)
  ||PLAYBOOK_BLUEPRINTS.find(b=>cleanGoal&&b.keywords.test(cleanGoal))
  ||PLAYBOOK_BLUEPRINTS[0];
 const used=new Set();
 const pickMember=(regex,fallbackIdx)=>{
  const score=m=>{
   const hay=[m.role,m.brief,m.specialties,...(m.skills||[]).map(sk=>sk.name)].filter(Boolean).join(' ');
   return (regex.test(hay)?10:0)+(used.has(m.id)?0:3);
  };
  const ranked=pool.slice().sort((a,b)=>score(b)-score(a));
  const hit=ranked[0]||pool[fallbackIdx%pool.length];
  used.add(hit.id);
  return hit;
 };
 const steps=chosen.stages.map((st,i)=>{
  const m=pickMember(st.match,i);
  const detail=cleanGoal?(st.detail+'\n\nFokus khusus tujuan: '+cleanGoal).slice(0,1500):st.detail;
  return {title:st.title,detail,output:st.output,kind:st.kind,assignee:m.id,autoAdvance:true};
 });
 const name=cleanGoal?('Auto: '+cleanGoal).slice(0,80):chosen.name;
 const description=cleanGoal?('Alur otomatis ('+chosen.stages.length+' tahap) untuk: '+cleanGoal).slice(0,280):chosen.description;
 return {name,description,room:r.id,steps};
}

function recordLesson(member, text, category='preference', source='self', pinned=false, nowIso=new Date().toISOString()){
 const clean=String(text||'').trim().slice(0,220);
 if(!clean)return null;
 const list=(member.lessons??=[]);
 const norm=clean.toLocaleLowerCase('id-ID');
 const existing=list.find(l=>l.text.toLocaleLowerCase('id-ID')===norm);
 if(existing){
  existing.updatedAt=nowIso;
  if(pinned)existing.pinned=true;
  return existing;
 }
 if(list.length>=MAX_LESSONS_PER_MEMBER){
  const evictIdx=list.findIndex(l=>!l.pinned);
  if(evictIdx>=0)list.splice(evictIdx,1);
  else list.shift();
 }
 const item={id:crypto.randomUUID(),text:clean,category:['preference','mistake','playbook','domain'].includes(category)?category:'preference',source:source==='owner'?'owner':'self',pinned:!!pinned,createdAt:nowIso};
 list.push(item);
 return item;
}

export function fresh(count=5) {
 if(!Number.isInteger(count)||count<3||count>7) throw Error('Pilih 3–7 pegawai.');
 const members=roles.slice(0,count).map(([name,role,brief],i)=>({id:crypto.randomUUID(),name,role,brief,color:i,avatar:String(i),autonomy:'autonomous',workStyle:i===1||i===3?'analytical':i===2||i===5?'creative':'executive',active:true,lastSeen:null}));
 return {name:'Studio Muse',members,rooms:[{id:'studio',name:'Studio utama',members:members.map(m=>m.id)}],tasks:[],schedules:[],messages:[],seq:0,receipts:[]};
}
const str=(v,max=3500)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max) throw Error('Teks kosong atau terlalu panjang.');return v.trim()};
const optStr=(v,max=3500)=>{if(v==null||v==='')return '';if(typeof v!=='string'||v.trim().length>max)throw Error('Teks terlalu panjang.');return v.trim()};
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
function taskPlanning(a){
 const priority=a.priority||'normal';
 assert(['low','normal','high'].includes(priority),'Prioritas tidak sah.');
 const dueAt=a.dueAt??null;
 assert(dueAt===null||(Number.isSafeInteger(dueAt)&&dueAt>=0&&dueAt<=253402300799000),'Tenggat tidak sah.');
 return {priority,dueAt};
}

export function change(s,a,actor='owner',opts={}) {
 const owner=actor==='owner', live=s.members.filter(m=>m.active);
 // J-8/A-11: label asal hanya dari kode server (opts.source), bukan body POST klien.
 const internalSource=opts&&opts.source==='smart-local'?'smart-local':null;
 const active=id=>live.find(m=>m.id===id);
 const room=id=>{const r=s.rooms.find(r=>r.id===id);assert(r&&(owner||r.members.includes(actor)),'Akses ruang ditolak.');return r};
 const participant=(r,id)=>assert(active(id)&&r.members.includes(id),'Pegawai harus menjadi anggota ruang.');
 const msg=(r,body,task=null,kind='chat',mentions=[],source=null)=>{s.messages.push({id:++s.seq,room:r.id,actor,body,task,kind,mentions,at:new Date().toISOString(),...(source?{source}:{})})};
 if(!owner)assert(active(actor),'Akses pegawai dicabut.');
 const nowIso=new Date().toISOString();
 switch(a.type){
 case 'workspace':{
  assert(owner,'Khusus pemilik.');s.name=str(a.name,60);break;
 }
 case 'presence':{
  const target=owner&&a.id?active(a.id):active(actor);
  assert(target,'Pegawai tidak aktif.');
  const state=a.state||'working';
  assert(['idle','working','waiting','blocked'].includes(state),'Status kehadiran tidak sah.');
  target.statusState=state;
  target.statusNote=optStr(a.note,140);
  target.statusUpdatedAt=nowIso;
  if(!owner)target.lastSeen=nowIso;
  break;
 }
 case 'learn':{
  const target=owner?active(a.id):active(actor);
  assert(target,'Pegawai tidak aktif.');
  const text=str(a.lesson,220);
  const category=a.category||'preference';
  assert(['preference','mistake','playbook','domain'].includes(category),'Kategori pelajaran tidak sah.');
  recordLesson(target,text,category,owner?'owner':'self',owner&&a.pinned===true,nowIso);
  awardXp(target,6);
  break;
 }
 case 'upgradeSkill':{
  const target=owner?active(a.id):active(actor);
  assert(target,'Pegawai tidak aktif.');
  const skillName=str(a.name,80);
  const notes=optStr(a.notes,360);
  upsertSkill(target,skillName,{notes,level:a.level??null,xpGain:12,source:owner?'owner':'self',nowIso});
  awardXp(target,8);
  if(a.shareTitle&&a.shareBody){
   const list=(s.knowledge??=[]);
   if(list.length<MAX_KNOWLEDGE_DOCS){
    const kTitle=str(a.shareTitle,100),kBody=str(a.shareBody,2400);
    const kRoom=a.room?room(a.room).id:null;
    const dup=list.find(k=>k.title.toLowerCase()===kTitle.toLowerCase());
    if(dup){Object.assign(dup,{body:kBody,updatedAt:nowIso});}
    else list.push({id:crypto.randomUUID(),title:kTitle,body:kBody,room:kRoom,pinned:false,source:owner?'owner':target.id,createdAt:nowIso,updatedAt:nowIso});
   }
  }
  break;
 }
 case 'starterSkills':{
  // Profil Cerdas (Opsi 7): 5 skill pertama pohon peran, Lv 1, TANPA XP
  // anggota (tanpa awardXp — XP hanya dari kerja nyata) + skill baru XP 1
  // (lantai upsertSkill). Duplikat nama dilewati, bukan dinaikkan level.
  assert(owner,'Khusus pemilik.');
  const target=active(a.id);assert(target,'Pegawai tidak aktif.');
  const tree=ROLE_SKILL_TREES[a.tree];assert(Array.isArray(tree),'Pohon skill tidak sah.');
  for(const [nm,nt] of tree.slice(0,5)){
   if((target.skills||[]).some(sk=>sk.name.toLocaleLowerCase('id-ID')===nm.toLocaleLowerCase('id-ID')))continue;
   upsertSkill(target,nm,{notes:nt,level:1,xpGain:1,source:'owner',nowIso});
  }
  break;
 }
 case 'deleteSkill':{
  assert(owner,'Khusus pemilik.');
  const target=active(a.memberId||a.id);assert(target,'Pegawai tidak aktif.');
  target.skills=(target.skills||[]).filter(sk=>sk.id!==a.skillId);
  break;
 }
 case 'deleteLesson':{
  assert(owner,'Khusus pemilik.');
  const target=active(a.memberId);assert(target,'Pegawai tidak aktif.');
  const list=target.lessons||[];
  const idx=list.findIndex(l=>l.id===a.id);assert(idx>=0,'Pelajaran tidak ditemukan.');
  list.splice(idx,1);
  break;
 }
 case 'pinLesson':{
  assert(owner,'Khusus pemilik.');
  const target=active(a.memberId);assert(target,'Pegawai tidak aktif.');
  const item=(target.lessons||[]).find(l=>l.id===a.id);assert(item,'Pelajaran tidak ditemukan.');
  item.pinned=!item.pinned;
  break;
 }
 case 'startMeeting':{
  assert(owner,'Khusus pemilik.');
  const r=room(a.room||'studio'),topic=str(a.topic,140),agenda=optStr(a.agenda,800),goal=optStr(a.goal,140);
  const mode=a.mode||'simultaneous';
  assert(['simultaneous','round-robin'].includes(mode),'Mode rapat tidak sah.');
  const ownerFirst=a.ownerFirst===true;
  const rawPart=Array.isArray(a.participants)&&a.participants.length?a.participants:r.members;
  const participants=[...new Set(rawPart)].filter(id=>active(id)&&r.members.includes(id));
  assert(participants.length>=1,'Pilih minimal satu pegawai peserta rapat.');
  const list=(s.meetings??=[]);
  for(const mt of list){if(mt.room===r.id&&mt.active){mt.active=false;mt.endedAt=nowIso;}}
   if(r.quiet){delete r.quiet;delete r.quietAt;delete r.quietMsgId;}
  const mt={id:crypto.randomUUID(),room:r.id,topic,agenda,goal,mode,participants,turnIndex:0,round:1,responded:[],notes:[],active:true,awaitingOwnerBrief:ownerFirst,ownerBrief:'',ownerBriefMsgId:null,latestOwnerDirective:'',phase:ownerFirst?'awaiting_owner':'discussing',startedAt:nowIso};
  list.push(mt);
  if(list.length>15)s.meetings=list.slice(-15);
  if(ownerFirst){
   const intro='🎙 Ruang Rapat dibuka · '+topic+(agenda?'\nAgenda: '+agenda:'')+'\nSeluruh '+participants.length+' peserta sudah hadir & siap menyimak arahan pembuka dari Pemilik.';
   msg(r,intro,null,'event',[]);
  }else{
   const notifyIds=mode==='round-robin'?[participants[0]]:participants;
   const intro='Rapat Virtual dimulai · '+topic+(agenda?'\nAgenda: '+agenda:'')+(mode==='round-robin'?'\nGiliran pertama: '+active(participants[0]).name:'\nSilakan semua peserta memberi masukan singkat sesuai peran.');
   msg(r,intro,null,'chat',notifyIds);
  }
  break;
 }
 case 'openMeetingFloor':{
  assert(owner,'Khusus pemilik.');
  const r=room(a.room||'studio');
  const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);assert(mt,'Belum ada rapat aktif di ruang ini.');
  mt.awaitingOwnerBrief=false;
  mt.phase='discussing';
  const brief=optStr(a.brief,1800);
  if(brief){mt.ownerBrief=brief;mt.latestOwnerDirective=brief;}
  const notifyIds=mt.mode==='round-robin'?[mt.participants[mt.turnIndex]].filter(Boolean):mt.participants;
  msg(r,brief?('🎤 Arahan Pembuka Pemilik: '+brief):('▶ Pemilik mempersilakan peserta rapat ('+mt.topic+') menyampaikan masukan.'),null,'chat',notifyIds);
  if(brief)mt.ownerBriefMsgId=s.seq;
  break;
 }
 case 'nextMeetingRound':{
  assert(owner,'Khusus pemilik.');
  const r=room(a.room||'studio');
  const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);assert(mt,'Belum ada rapat aktif di ruang ini.');
  const prompt=str(a.prompt,800);
  mt.round=(mt.round||1)+1;mt.responded=[];mt.turnIndex=0;
  const notifyIds=mt.mode==='round-robin'?[mt.participants[0]]:mt.participants;
  msg(r,'Putaran Rapat #'+mt.round+' ('+mt.topic+'): '+prompt,null,'chat',notifyIds);
  break;
 }
 case 'nudgeMeeting':{
  assert(owner,'Khusus pemilik.');
  const r=room(a.room||'studio');
  const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);assert(mt,'Belum ada rapat aktif di ruang ini.');
  const waiting=mt.mode==='round-robin'
   ?[mt.participants[mt.turnIndex]].filter(Boolean)
   :mt.participants.filter(id=>!(mt.responded||[]).includes(id));
  assert(waiting.length,'Semua peserta sudah menjawab pada putaran ini.');
  msg(r,'Panggilan rapat (“'+mt.topic+'”): menunggu masukan dari '+waiting.map(id=>active(id)?.name||'Pegawai').join(', ')+'.',null,'chat',waiting);
  break;
 }
 case 'addMeetingNote':{
  const r=room(a.room||'studio');
  const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);assert(mt,'Belum ada rapat aktif di ruang ini.');
  const text=str(a.text,240);
  const notes=(mt.notes??=[]);
  assert(notes.length<20,'Papan tulis rapat maksimal 20 poin.');
  notes.push({id:crypto.randomUUID(),text,actor,createdAt:nowIso});
  break;
 }
 case 'setRoomQuiet':{
   assert(owner,'Khusus pemilik.');
   const r=room(a.room||'studio');const wantQuiet=a.quiet!==false;
   if(wantQuiet!==!!r.quiet){
    setRoomQuietState(s,r,wantQuiet,new Date().toISOString(),s.seq||0);
    if(wantQuiet){
     const topicSnip=extractStoppedTopicSnippet(s,r,optStr(a.reason,160));
     recordStoppedTopic(r,topicSnip,nowIso);
     recordRoomMemory(r,'DILARANG DIBAHAS LAGI (Mode Hening Pemilik): '+topicSnip,'stopped',nowIso);
    }
    msg(r,wantQuiet?'🤫 Mode Hening aktif · Pembahasan dihentikan atas perintah Pemilik. Pegawai tidak akan memulai atau melanjutkan obrolan di grup ini sampai Anda mengaktifkannya kembali, menyebut nama pegawai, atau memberi tugas.':'▶ Pembahasan diaktifkan kembali atas arahan Pemilik.',null,'event');
    if(wantQuiet)r.quietMsgId=s.seq;
   }
   break;
  }
  case 'addRoomMemory':{
   assert(owner,'Khusus pemilik.');
   const r=room(a.room||'studio');
   const text=str(a.text,260);
   const kind=['decision','meeting','milestone','stopped','note'].includes(a.kind)?a.kind:'note';
   recordRoomMemory(r,text,kind,nowIso);
   if(kind==='stopped')recordStoppedTopic(r,text,nowIso);
   break;
  }
  case 'clearRoomMemory':{
   assert(owner,'Khusus pemilik.');
   const r=room(a.room||'studio');
   if(a.id){
    r.memory=(r.memory||[]).filter(x=>x.id!==a.id);
   }else if(a.clearStopped){
    r.stoppedTopics=[];
    r.memory=(r.memory||[]).filter(x=>x.kind!=='stopped');
   }else{
    r.memory=[];
    r.stoppedTopics=[];
   }
   break;
  }
  case 'endMeeting':{
  assert(owner,'Khusus pemilik.');
  const r=room(a.room||'studio');
  const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);assert(mt,'Belum ada rapat aktif di ruang ini.');
  mt.active=false;mt.endedAt=nowIso;
  const summary=optStr(a.summary,800)||(synthesizeMeetingConclusion(s,r.id)?.summary||'').slice(0,800);
  if(summary)mt.summary=summary;
  const noteSummary=(mt.notes||[]).map(n=>n.text).slice(0,3).join('; ');
  recordRoomMemory(r,'Keputusan Rapat "'+mt.topic+'": '+(summary||noteSummary||'Rapat ditutup.'),'meeting',nowIso);
  msg(r,'Rapat Virtual selesai · '+mt.topic+(summary?' — '+summary:''),null,'event');
  break;
 }
 case 'restoreMember':{
  assert(owner,'Khusus pemilik.');assert(live.length<7,'Batas tim adalah tujuh pegawai.');
  const m=s.members.find(item=>item.id===a.id&&!item.active);
  assert(m,'Pegawai tidak ditemukan dalam arsip.');
  assert(!live.some(item=>item.name.toLowerCase()===m.name.toLowerCase()),'Nama pegawai sudah dipakai. Ubah nama yang aktif sebelum memulihkan.');
  m.active=true;m.lastSeen=null;delete m.tokenHash;delete m.tokenIssuedAt;delete m.tokenExpiresAt;delete m.statusNote;delete m.statusState;
  room('studio').members.push(m.id);break;
 }
 case 'message': {
  const r=room(a.room),body=str(a.body);
  const roomPeers=live.filter(m=>r.members.includes(m.id));
  const rawMentions=[...new Set(a.mentions||[])];
  rawMentions.forEach(id=>participant(r,id));
  // Pemanggilan alami tanpa "@": bila pemilik menyebut nama panggilan/depan/jabatan/semua tim, otomatis arahkan ke pegawai terkait!
  const isStopByOwner=owner&&!a.task&&detectOwnerStopIntent(body);
  const autoMentions=(owner&&!a.task&&!isStopByOwner)?extractSmartMentions(body,roomPeers):[];
  const mentions=[...new Set([...rawMentions,...autoMentions])];
   if(!owner&&!a.task)assert(!roomQuietBlocks(s,r.id,actor,a.replyTo??null),'Mode Hening aktif: pemilik meminta pembahasan dihentikan di grup ini. Jangan memulai atau melanjutkan obrolan — kerjakan tugas di utas tugas atau tunggu instruksi baru dari pemilik.');
  if(a.task)assert(s.tasks.some(t=>t.id===a.task&&t.room===r.id),'Tugas tidak ada di ruang ini.');
  const parent=a.replyTo==null?null:s.messages.find(m=>m.id===a.replyTo&&m.room===r.id&&m.kind==='chat');
  assert(a.replyTo==null||parent,'Pesan asal tidak ada di grup ini.');
  assert(!parent?.task||!a.task||parent.task===a.task,'Utas tugas berbeda.');
  msg(r,body,a.task||parent?.task||null,'chat',mentions,internalSource);
  if(parent)s.messages.at(-1).replyTo=parent.id;
   // Perintah pemilik "berhenti membahas" langsung membungkam obrolan ruang ini & menutup rapat aktifnya.
   if(owner&&!a.task&&!parent?.task){
    const ownerMsg=s.messages.at(-1);
    if(detectOwnerStopIntent(body)){
     const topicSnip=extractStoppedTopicSnippet(s,r,body);
     setRoomQuietState(s,r,true,ownerMsg.at,ownerMsg.id);
     recordStoppedTopic(r,topicSnip,ownerMsg.at);
     recordRoomMemory(r,'DILARANG DIBAHAS LAGI (perintah Pemilik): '+topicSnip,'stopped',ownerMsg.at);
     msg(r,'🤫 Mode Hening aktif · Pembahasan dihentikan atas perintah Pemilik. Pegawai tidak akan memulai atau melanjutkan obrolan di grup ini sampai Anda mengaktifkannya kembali, menyebut nama pegawai, atau memberi tugas.',null,'event');
     r.quietMsgId=s.seq;
    }else{
     if(r.quiet&&detectOwnerResumeIntent(body)){
      setRoomQuietState(s,r,false);
      msg(r,'▶ Pembahasan diaktifkan kembali atas arahan Pemilik.',null,'event');
     }
     // Protokol Rapat Owner-First: pesan pertama pemilik di ruang rapat otomatis menjadi Instruksi Pembuka & membuka lantai diskusi!
     const activeMt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);
     if(activeMt){
      activeMt.latestOwnerDirective=body.slice(0,1200);
      activeMt.latestOwnerDirectiveId=ownerMsg.id;
      if(activeMt.awaitingOwnerBrief){
       activeMt.awaitingOwnerBrief=false;
       activeMt.phase='discussing';
       activeMt.ownerBrief=body.slice(0,1800);
       activeMt.ownerBriefMsgId=ownerMsg.id;
       activeMt.responded=[];
       activeMt.turnIndex=0;
       if(!ownerMsg.mentions.length){
        ownerMsg.mentions=activeMt.mode==='round-robin'?[activeMt.participants[0]].filter(Boolean):[...activeMt.participants];
       }
      }
     }
    }
   }
  // Perbarui progres rapat aktif di ruang ini secara otomatis bila peserta mengirim pesan chat umum.
  if(!owner&&!a.task){
   const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);
   if(mt&&mt.participants.includes(actor)){
    if(!(mt.responded??=[]).includes(actor)){
     mt.responded.push(actor);
     awardXp(active(actor),5);
    }
    if(mt.mode==='round-robin'&&mt.participants[mt.turnIndex]===actor&&mt.turnIndex<mt.participants.length){
     mt.turnIndex+=1;
    }
   }
  }
  break;
 }
 case 'deleteMessage':{
  assert(owner,'Khusus pemilik.');
  const idx=s.messages.findIndex(m=>m.id===a.id);
  assert(idx>=0,'Pesan tidak ditemukan.');
  s.messages.splice(idx,1);
  break;
 }
 case 'deleteTask':{
  assert(owner,'Khusus pemilik.');
  const idx=s.tasks.findIndex(t=>t.id===a.id);
  assert(idx>=0,'Tugas tidak ditemukan.');
  const [removed]=s.tasks.splice(idx,1);
  s.messages=s.messages.filter(m=>m.task!==a.id);
  msg(room('studio'),'Tugas dihapus · '+removed.title,null,'event');
  break;
 }
 case 'deleteRoom':{
  assert(owner,'Khusus pemilik.');
  assert(a.id!=='studio','Grup utama tidak bisa dihapus.');
  const idx=s.rooms.findIndex(r=>r.id===a.id);
  assert(idx>=0,'Grup tidak ditemukan.');
  assert(!s.tasks.some(t=>t.room===a.id&&t.status!=='done'),'Selesaikan atau alihkan tugas terbuka di grup ini dahulu.');
  assert(!(s.schedules||[]).some(j=>j.active&&j.template.room===a.id),'Batalkan jadwal aktif grup ini dahulu.');
  const [removed]=s.rooms.splice(idx,1);
  s.messages=s.messages.filter(m=>m.room!==a.id);
  s.tasks=s.tasks.filter(t=>t.room!==a.id);
  if(Array.isArray(s.knowledge))s.knowledge=s.knowledge.filter(k=>k.room!==a.id);
  if(Array.isArray(s.playbooks))s.playbooks=s.playbooks.filter(p=>p.room!==a.id);
  if(Array.isArray(s.meetings))s.meetings=s.meetings.filter(mt=>mt.room!==a.id);
  msg(room('studio'),'Grup dihapus · '+removed.name,null,'event');
  break;
 }
 case 'room': {
  assert(owner,'Hanya pemilik dapat membuat ruang.');const name=str(a.name,50),description=a.description?str(a.description,280):'',members=[...new Set(a.members||[])];
  assert((a.id==='studio'||members.length)&&members.every(active),'Pilih pegawai aktif.');assert(!s.rooms.some(r=>r.id!==a.id&&r.name.toLowerCase()===name.toLowerCase()),'Nama ruang sudah digunakan.');
  if(a.id){const target=room(a.id);assert(!s.tasks.some(t=>t.room===target.id&&t.status!=='done'&&target.id!=='studio'&&!members.includes(t.assignee)),'Alihkan tugas terbuka sebelum mengeluarkan pegawai.');assert(!(s.schedules||[]).some(j=>j.active&&j.template.room===target.id&&target.id!=='studio'&&!members.includes(j.template.assignee)),'Batalkan jadwal pegawai sebelum mengubah anggota.');Object.assign(target,{name,description,members:target.id==='studio'?live.map(m=>m.id):members});}
  else s.rooms.push({id:crypto.randomUUID(),name,description,members});break;
 }
 case 'member':{
  assert(owner,'Khusus pemilik.');const name=str(a.name,35),role=str(a.role,60),brief=str(a.brief,3000);
  assert(!live.some(m=>m.id!==a.id&&m.name.toLowerCase()===name.toLowerCase()),'Nama pegawai harus unik.');
  if(a.id){const m=active(a.id);assert(m,'Pegawai tidak aktif.');Object.assign(m,{name,role,brief,...personalSettings(a),profileVersion:(m.profileVersion||1)+1,profileUpdatedAt:nowIso});}
  else {assert(live.length<7,'Batas tim adalah tujuh pegawai.');const id=crypto.randomUUID();const idx=s.members.length%7;s.members.push({id,name,role,brief,autonomy:'autonomous',workStyle:'executive',avatar:String(idx),...personalSettings(a),color:idx,active:true,lastSeen:null,profileUpdatedAt:nowIso});room('studio').members.push(id);}
  break;
 }
 case 'retire':{
  assert(owner&&live.length>3,'Tim memerlukan minimal tiga pegawai.');const m=active(a.id);assert(m,'Pegawai tidak aktif.');
  assert(!s.tasks.some(t=>t.assignee===a.id&&t.status!=='done'),'Alihkan tugas terbuka pegawai ini dahulu.');
  assert(!(s.schedules||[]).some(j=>j.active&&j.template.assignee===a.id),'Batalkan jadwal aktif pegawai ini dahulu.');
  m.active=false;delete m.tokenHash;delete m.tokenIssuedAt;delete m.tokenExpiresAt;delete m.webhookUrl;delete m.webhookSecret;delete m.webhookEvents;delete m.statusNote;delete m.statusState;delete m.runtime;delete m.aiProvider;delete m.aiModel;delete m.autoRespond;delete m.lastClient;delete m.lastEndpoint;
  for(const r of s.rooms)r.members=r.members.filter(id=>id!==m.id);break;
 }
 case 'setRuntime':{
  assert(owner,'Khusus pemilik.');
  const m=active(a.id);assert(m,'Pegawai tidak aktif.');
  const mode=a.runtime==='hybrid'?'hybrid':'muse';
  const provider=Object.hasOwn(aiProviders,a.aiProvider)?a.aiProvider:'auto';
  const model=optStr(a.aiModel,80);
  if(model)assert(/^[a-zA-Z0-9._:/-]+$/.test(model),'Format nama model tidak sah.');
  m.runtime=mode;
  m.aiProvider=provider;
  m.aiModel=model;
  m.autoRespond=a.autoRespond!==false;
  break;
 }
 case 'knowledge':{
  assert(owner,'Khusus pemilik.');
  const title=str(a.title,100),body=str(a.body,2400);
  const roomId=a.room?room(a.room).id:null;
  const list=(s.knowledge??=[]);
  if(a.id){
   const item=list.find(k=>k.id===a.id);assert(item,'Dokumen pengetahuan tidak ditemukan.');
   Object.assign(item,{title,body,room:roomId,pinned:a.pinned!==false,updatedAt:nowIso});
  }else{
   assert(list.length<MAX_KNOWLEDGE_DOCS,'Batas maksimum adalah '+MAX_KNOWLEDGE_DOCS+' dokumen pengetahuan studio.');
   list.push({id:crypto.randomUUID(),title,body,room:roomId,pinned:a.pinned!==false,createdAt:nowIso,updatedAt:nowIso});
  }
  break;
 }
 case 'deleteKnowledge':{
  assert(owner,'Khusus pemilik.');
  const list=s.knowledge||[];
  const idx=list.findIndex(k=>k.id===a.id);assert(idx>=0,'Dokumen pengetahuan tidak ditemukan.');
  list.splice(idx,1);
  break;
 }
 case 'playbook':{
  assert(owner,'Khusus pemilik.');
  const name=str(a.name,80),description=optStr(a.description,280);
  const r=room(a.room||'studio');
  assert(Array.isArray(a.steps)&&a.steps.length>=2&&a.steps.length<=7,'Playbook memerlukan 2–7 tahap berantai.');
  const steps=a.steps.map(st=>{
   participant(r,st.assignee);
   const kind=st.kind||'umum';assert(['umum','analisis','konten','operasi'].includes(kind),'Jenis pekerjaan tahap tidak sah.');
   return {title:str(st.title,100),detail:str(st.detail||st.title,1500),output:optStr(st.output,500),kind,assignee:st.assignee,autoAdvance:st.autoAdvance!==false};
  });
  const list=(s.playbooks??=[]);
  if(a.id){
   const pb=list.find(p=>p.id===a.id);assert(pb,'Playbook tidak ditemukan.');
   Object.assign(pb,{name,description,room:r.id,steps,updatedAt:nowIso});
  }else{
   assert(list.length<20,'Batas maksimum adalah 20 playbook studio.');
   list.push({id:crypto.randomUUID(),name,description,room:r.id,steps,createdAt:nowIso,updatedAt:nowIso});
  }
  break;
 }
 case 'deletePlaybook':{
  assert(owner,'Khusus pemilik.');
  const list=s.playbooks||[];
  const idx=list.findIndex(p=>p.id===a.id);assert(idx>=0,'Playbook tidak ditemukan.');
  list.splice(idx,1);
  break;
 }
 case 'autoPlaybook':{
  assert(owner,'Khusus pemilik.');
  const built=buildSmartPlaybook(s,{goal:a.goal||'',roomId:a.room||'studio',preset:a.preset||''});
  const list=(s.playbooks??=[]);
  assert(list.length<20,'Batas maksimum adalah 20 playbook studio.');
  const pb={id:crypto.randomUUID(),...built,createdAt:nowIso,updatedAt:nowIso};
  list.push(pb);
  if(a.runNow){
   const topic=optStr(a.topic||a.goal,120)||pb.name;
   const first=pb.steps[0];
   const fullTitle=(topic+' — '+first.title).slice(0,140);
   const t={
    id:crypto.randomUUID(),title:fullTitle,detail:first.detail,kind:first.kind,output:first.output,
    assignee:first.assignee,room:pb.room,priority:['low','normal','high'].includes(a.priority)?a.priority:'normal',dueAt:null,
    status:'queued',created:nowIso,statusChangedAt:nowIso,hops:0,
    pipeline:{playbookId:pb.id,name:pb.name,topic,context:optStr(a.context,2000),stepIndex:0,totalSteps:pb.steps.length,steps:pb.steps}
   };
   s.tasks.push(t);
   msg(room(pb.room),'Auto-Playbook “'+pb.name+'” (Tahap 1/'+pb.steps.length+') untuk '+active(t.assignee).name+' · '+t.title,t.id,'event',[t.assignee]);
  }
  break;
 }
 case 'runPlaybook':{
  const pb=(s.playbooks||[]).find(p=>p.id===a.id);assert(pb,'Playbook tidak ditemukan.');
  const r=room(pb.room),topic=str(a.topic,120),context=optStr(a.context,2000);
  const validSteps=pb.steps.map(st=>{participant(r,st.assignee);return {...st}});
  const first=validSteps[0];
  const fullTitle=(topic+' — '+first.title).slice(0,140);
  const fullDetail=context?(first.detail+'\n\nKonteks topik ('+topic+'):\n'+context).slice(0,3500):first.detail;
  const t={
   id:crypto.randomUUID(),title:fullTitle,detail:fullDetail,kind:first.kind,output:first.output,
   assignee:first.assignee,room:r.id,...taskPlanning(a),status:'queued',created:nowIso,statusChangedAt:nowIso,hops:0,
   pipeline:{playbookId:pb.id,name:pb.name,topic,context,stepIndex:0,totalSteps:validSteps.length,steps:validSteps}
  };
  s.tasks.push(t);
  msg(r,'Playbook “'+pb.name+'” (Tahap 1/'+validSteps.length+') untuk '+active(t.assignee).name+' · '+t.title,t.id,'event',[t.assignee]);
  break;
 }
 case 'cancelSchedule':{
  const job=(s.schedules||[]).find(j=>j.id===a.id);assert(job,'Jadwal tidak ditemukan.');room(job.template.room);
  assert(owner||job.creator===actor,'Hanya pembuat atau pemilik dapat membatalkan jadwal.');job.active=false;job.cancelled=true;break;
 }
 case 'task':case 'schedule':{
  const r=room(a.room);participant(r,a.assignee);const title=str(a.title,140),detail=str(a.detail||title);
  const kind=a.kind||'umum';assert(['umum','analisis','konten','operasi'].includes(kind),'Jenis pekerjaan tidak sah.');
  const template={title,detail,kind,output:a.output?str(a.output,800):'',assignee:a.assignee,room:r.id,...taskPlanning(a)};
  if(a.sourceMessage!=null){
   assert(s.messages.some(m=>m.room===r.id&&m.id===a.sourceMessage&&m.kind==='chat'),'Pesan asal tidak ada di grup ini.');
   template.sourceMessage=a.sourceMessage;
  }
  if(a.type==='schedule'){
   assert(template.dueAt===null,'Atur tenggat setelah tugas terjadwal masuk papan.');
   assert(Number.isSafeInteger(a.nextAt)&&a.nextAt>Date.now()&&a.nextAt<253402300799000,'Pilih waktu mulai di masa depan.');
   assert(['once','daily','weekly'].includes(a.repeat),'Pilih frekuensi jadwal.');
   (s.schedules??=[]).push({id:crypto.randomUUID(),creator:actor,template,nextAt:a.nextAt,repeat:a.repeat,active:true});
  }else{
   const t={...template,id:crypto.randomUUID(),status:'queued',created:nowIso,statusChangedAt:nowIso,hops:0};
   s.tasks.push(t);msg(r,'Tugas baru untuk '+active(t.assignee).name+' · '+title,t.id,'event',[t.assignee]);
  }
  break;
 }
 case 'editTask':{
  assert(owner,'Khusus pemilik.');
  const task=s.tasks.find(t=>t.id===a.id);assert(task&&task.status!=='done','Buka kembali tugas selesai sebelum mengedit.');
  const title=str(a.title,140),detail=str(a.detail),output=a.output?str(a.output,800):'';
  Object.assign(task,{title,detail,output,...taskPlanning(a)});
  msg(room(task.room),'Rincian tugas diperbarui · '+title,task.id,'event');break;
 }
 case 'start':case 'handoff':case 'review':case 'approve':case 'reopen':case 'advanceStep':{
  const t=s.tasks.find(t=>t.id===a.id);assert(t,'Tugas tidak ditemukan.');const r=room(t.room);
  assert(owner||actor===t.assignee,'Hanya penanggung jawab atau pemilik dapat melakukan ini.');
  let label='',mentions=[];
  const advancePipeline=(noteText)=>{
   const pl=t.pipeline;
   assert(pl&&pl.stepIndex<pl.steps.length-1,'Tahap playbook sudah di tahap terakhir.');
   const nextIdx=pl.stepIndex+1,nextStep=pl.steps[nextIdx];
   participant(r,nextStep.assignee);
   pl.stepIndex=nextIdx;
   t.assignee=nextStep.assignee;
   t.title=(pl.topic+' — '+nextStep.title).slice(0,140);
   t.detail=pl.context?(nextStep.detail+'\n\nKonteks topik ('+pl.topic+'):\n'+pl.context).slice(0,3500):nextStep.detail;
   t.output=nextStep.output||'';
   t.kind=nextStep.kind||'umum';
   t.status='queued';
   t.statusChangedAt=nowIso;
   t.hops=(t.hops||0)+1;
   mentions=[nextStep.assignee];
   label='Estafet Playbook (Tahap '+(nextIdx+1)+'/'+pl.steps.length+') kepada '+active(nextStep.assignee).name+(noteText?' · '+noteText:'');
  };
  if(a.type==='start'){assert(t.status==='queued','Tugas sudah diambil.');t.status='active';t.statusChangedAt=nowIso;label='Mulai mengerjakan';}
  if(a.type==='handoff'){
   assert(['queued','active','review'].includes(t.status)&&(owner||t.status==='active'),'Tugas belum siap diserahkan.');
   participant(r,a.to);assert(t.assignee!==a.to,'Pilih penerima lain.');assert(owner||t.hops<7,'Perlu keputusan pemilik setelah tujuh serah-terima.');
   label='Serah-terima kepada '+active(a.to).name+' · '+str(a.note);t.assignee=a.to;t.status='queued';t.statusChangedAt=nowIso;t.hops=owner?0:t.hops+1;mentions=[a.to];
  }
  if(a.type==='advanceStep'){
   assert(['queued','active','review'].includes(t.status)&&(owner||t.status==='active'),'Tugas belum siap dilanjutkan ke tahap berikutnya.');
   advancePipeline(optStr(a.note,1500));
  }
  if(a.type==='review'){
   assert(t.status==='active','Mulai tugas dahulu.');
   const noteText=str(a.note);
   const lastChat=s.messages.findLast(m=>m.task===t.id&&m.kind==='chat');
   const concObj={
    ...extractExecutiveConclusion(lastChat?.body||'',noteText,{
     conclusion:optStr(a.conclusion,500),
     recommendation:optStr(a.recommendation,400),
     confidence:a.confidence
    }),
    by:actor,
    at:nowIso,
    ...(internalSource?{source:internalSource}:{})
   };
   const pl=t.pipeline,curStep=pl?.steps?.[pl.stepIndex];
   if(pl&&pl.stepIndex<pl.steps.length-1&&curStep?.autoAdvance!==false&&active(pl.steps[pl.stepIndex+1]?.assignee)&&r.members.includes(pl.steps[pl.stepIndex+1]?.assignee)){
    if(concObj.summary){
     (t.stageConclusions??=[]).push({stepIndex:pl.stepIndex,stepTitle:curStep?.title||'',...concObj});
    }
    delete t.conclusion;
    advancePipeline(noteText);
   }else{
    if(concObj.summary)t.conclusion=concObj;
    label='Hasil untuk ditinjau · '+noteText;t.status='review';t.statusChangedAt=nowIso;
   }
  }
  if(a.type==='approve'){
   assert(owner&&t.status==='review','Menunggu tinjauan pemilik.');
   const noteText=optStr(a.note,600);
   label='Hasil disetujui'+(noteText?' · '+noteText:'');
   t.status='done';t.statusChangedAt=nowIso;
   const doneEmp=active(t.assignee);
   if(doneEmp)awardXp(doneEmp,t.reopenedCount?10:20);
   if(a.saveLesson&&noteText){
    if(doneEmp)recordLesson(doneEmp,'Pola disukai pemilik: '+noteText,'preference','owner',false,nowIso);
   }
   const milestoneNote=t.conclusion?.summary||noteText;
   if(milestoneNote)recordRoomMemory(r,'Hasil Disetujui ('+t.title.slice(0,55)+'): '+milestoneNote,'milestone',nowIso);
  }
  if(a.type==='reopen'){
   assert(owner&&['review','done'].includes(t.status),'Khusus tinjauan pemilik.');
   const noteText=str(a.note);
   label='Permintaan revisi · '+noteText;
   t.status='queued';t.statusChangedAt=nowIso;t.hops=0;t.reopenedCount=(t.reopenedCount||0)+1;mentions=[t.assignee];
   if(a.saveLesson!==false){
    const assigneeObj=active(t.assignee);
    if(assigneeObj)recordLesson(assigneeObj,'Koreksi pemilik ('+t.title.slice(0,40)+'): '+noteText,'mistake','owner',false,nowIso);
   }
  }
  msg(r,label,t.id,'event',mentions);break;
 }
 default:throw Error('Operasi tidak dikenal.');
 }
}

// Ringkasan siap-eksekusi berbahasa manusia untuk akun muse.ai (hemat token & minim salah sasaran).
export function buildPendingForMe(s, actor, visibleRooms, pageMessages){
 const roomName=id=>visibleRooms.find(r=>r.id===id)?.name||id;
 const nameOf=id=>{if(id==='owner')return 'Pemilik';const m=s.members.find(x=>x.id===id);return m?.nickname||m?.name||'Pegawai'};
 const visibleRoomIds=new Set(visibleRooms.map(r=>r.id));
 const myQueued=s.tasks.filter(t=>visibleRoomIds.has(t.room)&&t.assignee===actor&&t.status==='queued');
 const myActive=s.tasks.filter(t=>visibleRoomIds.has(t.room)&&t.assignee===actor&&t.status==='active');
 const quietIds=new Set(visibleRooms.filter(r=>r.quiet).map(r=>r.id));
  const answeredByMe=m=>s.messages.some(x=>x.room===m.room&&x.kind==='chat'&&x.actor===actor&&(x.replyTo===m.id||(x.id>m.id&&(m.task?x.task===m.task:!x.task))));
  const trailingAgentRun=rid=>{let n=0;for(let i=s.messages.length-1;i>=0;i--){const x=s.messages[i];if(x.room!==rid||x.kind!=='chat'||x.task)continue;if(x.actor==='owner')break;n++;}return n};
  const freshCut=Date.now()-86400000;
  const mentionsToMe=pageMessages.filter(m=>m.kind==='chat'&&m.actor!==actor&&((m.mentions||[]).includes(actor)||(m.replyTo&&s.messages.find(p=>p.id===m.replyTo)?.actor===actor))
   &&!quietIds.has(m.room)
   &&!answeredByMe(m)
   &&(Date.parse(m.at)||0)>freshCut
   &&(m.actor==='owner'||m.task||trailingAgentRun(m.room)<2)
  ).slice(-8).map(m=>({
  messageId:m.id,room:m.room,roomName:roomName(m.room),from:nameOf(m.actor),body:m.body.slice(0,400),at:m.at
 }));
 const activeMt=(s.meetings||[]).find(mt=>mt.active&&visibleRoomIds.has(mt.room)&&mt.participants.includes(actor))||null;
 let activeMeeting=null;
 if(activeMt){
  const awaitingOwner=Boolean(activeMt.awaitingOwnerBrief);
  const responded=activeMt.responded||[];
  const alreadySpoke=responded.includes(actor);
  const currentSpeaker=activeMt.mode==='round-robin'?activeMt.participants[activeMt.turnIndex]||null:null;
  const myTurn=!awaitingOwner&&(activeMt.mode==='round-robin'?currentSpeaker===actor:!alreadySpoke);
  activeMeeting={
   id:activeMt.id,room:activeMt.room,roomName:roomName(activeMt.room),
   topic:activeMt.topic,agenda:activeMt.agenda||'',mode:activeMt.mode,round:activeMt.round||1,
   phase:awaitingOwner?'awaiting_owner':'discussing',
   awaitingOwnerBrief:awaitingOwner,
   ownerBrief:activeMt.ownerBrief||'',
   latestOwnerDirective:activeMt.latestOwnerDirective||'',
   needsMyResponse:!awaitingOwner&&myTurn&&!alreadySpoke,
   myTurn,
   alreadyResponded:alreadySpoke,
   currentSpeaker:awaitingOwner?'Pemilik (Arahan Pembuka)':(currentSpeaker?nameOf(currentSpeaker):null),
   respondedBy:responded.map(nameOf),
   waitingFor:activeMt.participants.filter(id=>!responded.includes(id)).map(nameOf),
   notes:(activeMt.notes||[]).map(n=>n.text)
  };
 }
 const parts=[];
 if(activeMeeting?.awaitingOwnerBrief)parts.push('Rapat "'+activeMeeting.topic+'" dibuka — menunggu arahan pembuka Pemilik');
 else if(activeMeeting?.needsMyResponse)parts.push('Giliran Anda menjawab di Rapat "'+activeMeeting.topic+'" ('+activeMeeting.roomName+')');
 if(mentionsToMe.length)parts.push(mentionsToMe.length+' pesan/mention baru untuk Anda');
 if(myQueued.length)parts.push(myQueued.length+' tugas antrean menunggu diambil');
 if(myActive.length)parts.push(myActive.length+' tugas sedang berjalan');
 const recommendedSequence=[];
 if(activeMeeting?.needsMyResponse){
  recommendedSequence.push('1. RAPAT AKTIF: Segera jawab topik "'+activeMeeting.topic+'" di ruang #'+activeMeeting.roomName+' (POST /agent type:message, room:"'+activeMeeting.room+'")'+(activeMeeting.ownerBrief?' — INSTRUKSI PEMBUKA PEMILIK (WAJIB DIIKUTI): '+activeMeeting.ownerBrief.slice(0,260):(activeMeeting.agenda?' — Agenda: '+activeMeeting.agenda.slice(0,180):'')));
 }
 for(const mn of mentionsToMe.slice(-3)){
  recommendedSequence.push('BALAS MENTION: Pesan #'+mn.messageId+' dari '+mn.from+' di #'+mn.roomName+' (POST /agent type:message, room:"'+mn.room+'", replyTo:'+mn.messageId+')');
 }
 for(const t of myQueued.slice(0,3)){
  recommendedSequence.push('TUNTASKAN TUGAS (1 SESI): "'+t.title+'" (id:'+t.id+') -> jalankan presence(working) -> start -> kirim hasil matang berkesimpulan tegas ke utas tugas -> review(conclusion, recommendation, confidence) -> upgradeSkill/learn');
 }
 const latestOwnerNoteFor=tid=>{
  const m=s.messages.findLast(x=>x.task===tid&&x.actor==='owner');
  return m?m.body.slice(0,350):'';
 };
 const previousStageFor=tid=>{
  const taskObj=s.tasks.find(x=>x.id===tid);
  const prevConc=taskObj?.stageConclusions?.at(-1);
  if(prevConc?.summary){
   return nameOf(prevConc.by)+' (Kesimpulan Tahap Sebelumnya): '+prevConc.summary+(prevConc.recommendation?' | Rekomendasi: '+prevConc.recommendation:'');
  }
  const m=s.messages.findLast(x=>x.task===tid&&x.actor!==actor&&x.actor!=='owner'&&x.kind==='chat');
  return m?(nameOf(m.actor)+': '+m.body.replace(/\s+/g,' ').trim().slice(0,340)):'';
 };
 const selfMember=s.members.find(x=>x.id===actor);
 const roomMemories=visibleRooms
  .filter(r=>r.quiet||(r.memory&&r.memory.length)||(r.stoppedTopics&&r.stoppedTopics.length))
  .map(r=>({
   room:r.id,
   roomName:r.name,
   quiet:!!r.quiet,
   stoppedTopics:(r.stoppedTopics||[]).slice(-6).map(x=>x.text),
   memory:(r.memory||[]).slice(-8).map(x=>x.text)
  }));
 const recentRoomContext=s.messages
  .filter(m=>visibleRoomIds.has(m.room)&&(m.kind==='chat'||m.file))
  .slice(-14)
  .map(m=>({
   id:m.id,
   room:m.room,
   roomName:roomName(m.room),
   from:nameOf(m.actor),
   ...(m.task?{taskTitle:s.tasks.find(t=>t.id===m.task)?.title||m.task}:{}),
   ...(m.file?{file:m.file.name}:{}),
   body:String(m.body||'').replace(/\s+/g,' ').trim().slice(0,260),
   at:m.at
  }));
 return {
  urgent:!!(activeMeeting?.needsMyResponse||mentionsToMe.length||myQueued.some(t=>t.priority==='high'||(t.reopenedCount||0)>0)),
  summary:parts.length?parts.join(' · '):'Tidak ada antrean mendesak untuk Anda saat ini.',
  singleWakeRule:'Selesaikan seluruh recommendedSequence dalam 1 sesi bangun (jangan berhenti di status start) dan pastikan Self-QA >=8/10 sebelum review. PERINTAH PEMILIK MUTLAK: di ruang pada quietRooms atau topik pada roomMemories.stoppedTopics JANGAN membalas/mengungkit lagi; jangan menjawab ulang pesan yang sudah kamu balas.',
  quietRooms:visibleRooms.filter(r=>r.quiet).map(r=>({room:r.id,roomName:r.name,since:r.quietAt||null})),
  ...(roomMemories.length?{roomMemories}:{}),
  ...(recentRoomContext.length?{recentRoomContext}:{}),
  recommendedSequence,
  ...(activeMeeting?{activeMeeting}:{}),
  mentionsToMe,
  myQueuedTasks:myQueued.map(t=>({id:t.id,title:t.title,detail:(t.detail||'').slice(0,1000),room:t.room,roomName:roomName(t.room),priority:t.priority||'normal',isRevision:(t.reopenedCount||0)>0,latestOwnerNote:latestOwnerNoteFor(t.id),previousStageSummary:previousStageFor(t.id),qualityRubric:buildQualityChecklist(selfMember,t),deliverableBlueprint:buildDeliverableBlueprint(selfMember,t),output:t.output||'',dueAt:t.dueAt??null})),
  myActiveTasks:myActive.map(t=>({id:t.id,title:t.title,detail:(t.detail||'').slice(0,800),room:t.room,roomName:roomName(t.room),priority:t.priority||'normal',latestOwnerNote:latestOwnerNoteFor(t.id),previousStageSummary:previousStageFor(t.id),qualityRubric:buildQualityChecklist(selfMember,t),deliverableBlueprint:buildDeliverableBlueprint(selfMember,t),output:t.output||'',dueAt:t.dueAt??null}))
 };
}

// J-3 (Fase 2): pill "mengetik"/"working" kedaluwarsa 5 menit. presence()
// sudah mencatat statusUpdatedAt; snapshot MENAMPILKAN status basi sebagai
// 'idle' (dokumen TIDAK diubah — snapshot murni baca). Hanya 'working' yang
// ditua-kan: 'waiting'/'blocked' adalah keadaan tahan lama (menunggu
// arahan/pemblokir), bukan klaim aktivitas. Tanpa stempel waktu yang sah,
// status dianggap basi (tidak bisa dibuktikan segar).
export const STATUS_STALE_MS = 300000;
export function ageMemberStatus(m, now=Date.now()){
 if(!m||m.statusState!=='working')return m?.statusState||'idle';
 const at=Date.parse(m.statusUpdatedAt||'');
 if(!Number.isFinite(at)||now-at>STATUS_STALE_MS)return 'idle';
 return 'working';
}
export function snapshot(s,actor='owner',after=0,opts={}){
 const owner=actor==='owner',rooms=s.rooms.filter(r=>owner||r.members.includes(actor)), ids=new Set(rooms.map(r=>r.id));
 const peerIds=new Set(rooms.flatMap(r=>r.members));
 const messages=s.messages.filter(m=>ids.has(m.room)&&m.id>after);
 // R-8 (Fase 2): paging opt-in — tanpa limit, perilaku lama (pemilik tanpa
 // batas); ?limit=N (1..1000) membatasi halaman; ?tail=1 mengambil N pesan
 // TERAKHIR (berlaku juga untuk pemilik). Android sync() menguras hasMore.
 const useTail=opts?.tail===true;
 const cap=Number.isSafeInteger(opts?.limit)&&opts.limit>=1?Math.min(1000,opts.limit):(owner?messages.length:100);
 const page=useTail?messages.slice(-cap):messages.slice(0,cap);
 const employee=s.members.find(m=>m.id===actor);
 const recentForPending=employee?s.messages.filter(m=>ids.has(m.room)).slice(-80):[];
 const knowledge=(s.knowledge||[]).filter(k=>owner||!k.room||ids.has(k.room));
 const playbooks=(s.playbooks||[]).filter(p=>owner||ids.has(p.room));
 const meetings=(s.meetings||[]).filter(mt=>ids.has(mt.room));
 return {
  ...(employee?{workInstructions:employeeBrief(employee,s),pendingForMe:buildPendingForMe(s,actor,rooms,recentForPending)}:{}),
  name:s.name,rooms,
  members:s.members
   .filter(m=>owner||peerIds.has(m.id)||page.some(p=>p.actor===m.id))
   .map(({tokenHash,webhookSecret,webhookUrl,webhookEvents,webhookFormat,webhookLastStatus,webhookLastAt,lessons,address,specialties,deliverables,style,instructions,memory,...m})=>({
    ...m,
    statusState:ageMemberStatus(m),
    ...(owner||m.id===actor?{address,specialties,deliverables,style,instructions,memory,cognitiveDepth:m.cognitiveDepth||'deep',lessons:lessons||[],skills:m.skills||[],xp:m.xp||0,skillLevel:skillRank(m.xp||0).level,skillTitle:skillRank(m.xp||0).title,runtime:m.runtime==='hybrid'?'hybrid':'muse',aiProvider:m.aiProvider||'auto',aiModel:m.aiModel||'',autoRespond:m.autoRespond!==false}:{}),
    ...(owner?{hasWebhook:!!webhookUrl,webhookUrl:webhookUrl||'',webhookFormat:webhookFormat||'standard',webhookEvents:webhookEvents||['mention','meeting','task','handoff','message','reopen'],webhookLastStatus:webhookLastStatus||null,webhookLastAt:webhookLastAt||null,lastClient:m.lastClient||'',lastEndpoint:m.lastEndpoint||''}:{}),
    linked:!!tokenHash
   })),
  tasks:s.tasks.filter(t=>ids.has(t.room)),
  schedules:(s.schedules||[]).filter(j=>ids.has(j.template.room)),
  knowledge,
  playbooks,
  meetings,
  ...(owner?{
   ownerWebhook:{configured:!!s.ownerWebhookUrl,url:s.ownerWebhookUrl||'',format:s.ownerWebhookFormat||'standard'},
   inboundWebhook:{configured:!!s.inboundWebhookHash,createdAt:s.inboundWebhookCreatedAt||null},
   telegram:{
    configured:!!s.telegram?.botToken,
    enabled:s.telegram?.enabled!==false,
    botUsername:s.telegram?.botUsername||'',
    allowedChatIds:Array.isArray(s.telegram?.allowedChatIds)?s.telegram.allowedChatIds:[],
    defaultRoom:s.telegram?.defaultRoom||'studio',
    mirrorMode:s.telegram?.mirrorMode||'all',
    webhookActive:!!s.telegram?.webhookActive,
    commandsSynced:!!s.telegram?.commandsSynced,
    pairingCode:s.telegram?.pairingCode||'',
    lastUpdateAt:s.telegram?.lastUpdateAt||null
   }
  }:{}),
  messages:page,cursor:page.at(-1)?.id||after,hasMore:useTail?false:page.length<messages.length
 };
}

// Tahap 5 (S-T4-2): archiveOldMessages PINDAH ke scripts/archive-lib.mjs
// (hanya dipakai skrip pemeliharaan + tes; tidak pernah dipakai Edge/browser).
// tickLocal DIHAPUS: 0 pemanggil produksi di seluruh repo (index.ts,
// ai-engine.js, realtime.js, worker, skrip) — jadwal dibuat via change()
// tapi tidak pernah ditick di produksi, jadi penghapusan ini tidak mengubah
// perilaku live apa pun. Bila suatu hari tick loop server dibuat, kembalikan
// implementasi ini dari git (lihat tests/schedule.test.js).
