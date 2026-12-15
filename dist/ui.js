// team.js (137 KB) dimuat DINAMIS (P-1), hanya di rute tugas/rapat/profil.
// Situs panggil memakai teamExpert (null = belum termuat) + fallback aman.
// Lambang studio Ruang Muse — SVG geometris asli (zamrud & emas).
function studioCrestSvg(size=24){
 const s=Number(size)||24;
 return '<svg width="'+s+'" height="'+Math.round(s*0.86)+'" viewBox="0 0 28 24" fill="none" role="img" aria-label="Lambang studio">'
  +'<path d="M14 2L25 8.5V15.5L14 22L3 15.5V8.5L14 2Z" fill="#0f766e" stroke="#f5b301" stroke-width="1.8"/>'
  +'<path d="M14 6.5L19.5 12L14 17.5L8.5 12L14 6.5Z" fill="#f5b301"/>'
  +'<circle cx="14" cy="12" r="2.2" fill="#0f766e"/>'
  +'</svg>';
}
let teamExpert=null,teamExpertPromise=null;
function loadTeamExpert(){
 if(teamExpert)return Promise.resolve(teamExpert);
 if(!teamExpertPromise)teamExpertPromise=import('./team.js').then(m=>{teamExpert=m;if(s)draw();return m;}).catch(e=>{teamExpertPromise=null;throw e;});
 return teamExpertPromise;
}
import {api,apiPage,PAGE_LIMIT,callback,login,session,signout,endpoint,connectStream} from './auth.js';
import {formats,describe,maxBytes} from './file-types.js';
import {sizeLabel,uploadFile,storageURL} from './media.js';
import {renderMarkdown,renderCsvTable,renderJsonPreview,escapeHtml as esc} from './markdown.js';
import {renderPosterSvg,normalizePosterSpec,extractPosterSpecsFromText,buildPosterMarkdownBlock,rasterizePosterToPngBlob,POSTER_PALETTES} from './poster-studio.js';
import {renderCharacterAvatar,AVATAR_LABELS} from './avatars.js';
import {isSoundMuted,toggleSoundMute,playChime} from './sound.js';
import {pageTitle,friendlyError,validDriveClientId,tokenWarning,computeNotifications,relativeTime,formatDuration,presenceTier,greetingLabel,computeStudioPulse,extractMentions,connectionDiagnosis,buildMuseRoutinePrompt,buildMuseWakePrompt,waitingStatus,buildNudgeMessage,nudgeRoomId,QUICK_MEETING_PRESETS,mergePagedState,mergeMessages,walkOlderPages,selectOlderPage,needsGapFill} from './ux-helpers.js';

// Modul rute dimuat dinamis (S-2) saat rutenya dibuka (bukan di awal).
// poster-studio TETAP statis: markdown.js menariknya untuk blok ```poster (render sinkron).
const lazyCache = {};
// `importer` HARUS berupa import() literal per modul (bukan import(url)):
// build-worker.mjs hanya menambahkan hash versi ?v= pada penulisan literal.
function loadRouteModule(key, importer) {
  if (lazyCache[key]) return lazyCache[key];
  const p = importer().then(m => { lazyCache[key] = Promise.resolve(m); return m; }).catch(e => { delete lazyCache[key]; throw e; });
  lazyCache[key] = p;
  return p;
}
const loadFloor = () => loadRouteModule('floor', () => import('./studio-floor.js'));
const loadIso = () => loadRouteModule('iso', () => import('./office-iso.js'));
const loadArena = () => loadRouteModule('arena', () => import('./meeting-arena.js'));
const loadBoardroom = () => loadRouteModule('boardroom', () => import('./meeting-canvas.js'));
let floorMod = null, isoMod = null, arenaMod = null, boardroomMod = null;
// Muat modul + gambar ulang saat tiba (bila masih di rute itu). Gagal muat
// mengembalikan null (bukan throw) agar UI tetap jalan tanpa modul itu.
function ensureFloor() {
  if (floorMod) return Promise.resolve(floorMod);
  return loadFloor().then(m => { floorMod = m; if (view === 'overview') draw(); return m; }).catch(() => null);
}
function ensureIso() {
  if (isoMod) return Promise.resolve(isoMod);
  return loadIso().then(m => { isoMod = m; if (view === 'overview' && showFloor) draw(); return m; }).catch(() => null);
}
function ensureArena() {
  if (arenaMod) return Promise.resolve(arenaMod);
  return loadArena().then(m => { arenaMod = m; if (view === 'meeting') draw(); return m; }).catch(() => null);
}
function ensureBoardroom() {
  if (boardroomMod) return Promise.resolve(boardroomMod);
  return loadBoardroom().then(m => { boardroomMod = m; if (view === 'meeting') draw(); return m; }).catch(() => null);
}
// Kontrol kantor iso: pastikan modul termuat dulu (klik pertama memuatnya).
async function isoCtl(action, payload) {
  const m = isoMod || await ensureIso().catch(() => null);
  return m?.controlIsoOffice(action, payload);
}

let previewURL='',previewVersion=0;
const mediaUrlCache=new Map();
const app=document.querySelector('#app'),dlg=document.querySelector('#dialog'),msg=document.querySelector('#notice');
const status={queued:'Antrean',active:'Dikerjakan',review:'Perlu tinjauan',done:'Selesai'};
const paths={
 room:'M3 5h18v12H9l-5 4v-4H3z',
 board:'M3 4h18v16H3z M9 4v16 M15 4v16',
 team:'M15 20H3v-2a6 6 0 0112 0z M12 7a3 3 0 11-6 0 3 3 0 016 0 M16 5a3 3 0 010 6 M17 14a5 5 0 014 5',
 plus:'M12 5v14 M5 12h14',
 hash:'M9 3L6 21 M17 3l-3 18 M3 9h18 M2 15h18',
 menu:'M3 6h18 M3 12h18 M3 18h18',
 clip:'M8 13l7-7a3 3 0 014 4l-8 8a5 5 0 11-7-7l8-8 M7 14l8-8',
 at:'M17 12a5 5 0 11-1-3 M17 7v7c0 3 4 3 4 0a9 9 0 10-4 6',
 send:'M3 4l18 8-18 8 3-8z M6 12h15',
 reply:'M9 5l-6 6 6 6 M4 11h9a7 7 0 017 7',
 taskplus:'M4 5h10v14H4z M7 9h4 M7 13h3 M18 7v8 M14 11h8',
 search:'M16 16l5 5 M18 10a7 7 0 11-14 0 7 7 0 0114 0',
 info:'M21 12a9 9 0 11-18 0 9 9 0 0118 0 M12 11v6 M12 7v.5',
 chevron:'M6 9l6 6 6-6',
 close:'M6 6l12 12 M6 18L18 6',
 overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 agenda:'M3 6h18v15H3z M7 3v6 M17 3v6 M3 11h18 M7 15h3',
 files:'M2 6h8l2 3h10l-2 11H3z',
 connections:'M8 4v5 M16 4v5 M6 9h12v2a6 6 0 01-6 6v4 M6 11a6 6 0 006 6',
 clock:'M12 7v5l3 2 M21 12a9 9 0 11-18 0 9 9 0 0118 0',
 arrow:'M4 12h15 M13 6l6 6-6 6',
 settings:'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4',
 out:'M13 4H4v16h9 M10 12h10m-4-4 4 4-4 4',
 check:'M5 12l4 4L19 6',
 bell:'M18 9a6 6 0 10-12 0c0 6-2 7-2 7h16s-2-1-2-7 M10 20a2 2 0 004 0',
 book:'M4 19.5A2.5 2.5 0 016.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z',
 moon:'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
 sun:'M12 4V2 M12 22v-2 M4.9 4.9L3.5 3.5 M20.5 20.5l-1.4-1.4 M2 12h2 M20 12h2 M4.9 19.1l-1.4 1.4 M20.5 3.5l-1.4 1.4 M12 16a4 4 0 100-8 4 4 0 000 8z',
 layers:'M12 2L2 7l10 5 10-5-10-5z M2 12l10 5 10-5 M2 17l10 5 10-5',
 volume:'M11 5L6 9H2v6h4l5 4V5z M15.5 8.5a5 5 0 010 7 M19 5a9 9 0 010 14',
 mute:'M11 5L6 9H2v6h4l5 4V5z M23 9l-6 6 M17 9l6 6',
 mic:'M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3z M19 10v2a7 7 0 01-14 0v-2 M12 19v4 M8 23h8',
 help:'M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3 M12 17h.01 M21 12a9 9 0 11-18 0 9 9 0 0118 0'
};
const icon=k=>'<svg class="svgicon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+(paths[k]||paths.info)+'"/></svg>';
const routes={overview:'/ringkasan',meeting:'/rapat',room:'/ruang',board:'/tugas',agenda:'/agenda',files:'/berkas',team:'/tim',connections:'/koneksi',drive:'/drive'};
const headings={overview:'Ringkasan',meeting:'Rapat Virtual',room:'Ruang kerja',board:'Tugas',agenda:'Kalender tim',files:'Berkas',team:'Tim',connections:'Koneksi Muse',drive:'Google Drive'};
const kinds={umum:'Umum',analisis:'Analisis',konten:'Produksi konten',operasi:'Operasional'};
const priorities={low:'Rendah',normal:'Normal',high:'Tinggi'};
const repeats={once:'Sekali',daily:'Harian',weekly:'Mingguan'};
const webhookEventLabels={mention:'Saat disebut (@mention)',meeting:'Saat dipanggil / giliran Rapat Virtual',task:'Saat diberi tugas baru',handoff:'Saat menerima serah-terima / estafet',review:'Saat hasil diajukan untuk tinjauan',message:'Semua pesan di grup yang diikuti',reopen:'Saat ada permintaan revisi',approve:'Saat hasil disetujui pemilik',file:'Saat ada lampiran berkas baru'};
const webhookFormatLabels={standard:'Standar JSON + HMAC (n8n / Make / Agen Custom)',slack:'Slack Incoming Webhook (Block Kit)',discord:'Discord Webhook (Rich Embed)'};
const lessonCategories={preference:'Preferensi pemilik',mistake:'Koreksi / hindari',playbook:'Pola kerja',domain:'Konteks bisnis'};
const taskOutputTemplates=[
 ['','Pilih templat standar hasil (opsional)…','umum',''],
 ['riset','Laporan Riset & Analisis Kompetitor','analisis','Dokumen Markdown berisi: (1) Ringkasan 3 temuan utama, (2) Tabel perbandingan harga/fitur/kelebihan-kekurangan, (3) Daftar sumber valid, (4) 3 rekomendasi aksi konkret.'],
 ['konten','Draf Konten / Copywriting Siap Terbit','konten','Naskah Markdown berisi: (1) 3 pilihan judul/hook, (2) Isi naskah rapi sesuai audiens target, (3) Ajakan aksi (CTA) jelas, (4) Catatan visual/pendukung.'],
 ['rencana','Rencana Aksi & Roadmap Eksekusi','operasi','Dokumen terstruktur berisi: (1) Tujuan terukur, (2) Urutan langkah prioritas beserta penanggung jawab, (3) Estimasi risiko & mitigasi, (4) Indikator selesai.'],
 ['qa','Audit Kualitas & Daftar Perbaikan','umum','Daftar temuan terurut dari prioritas tinggi ke rendah, alasan risiko, dan usulan perbaikan langsung untuk tiap poin.'],
 ['eksekutif','Ringkasan Eksekutif Pengambilan Keputusan','analisis','Ringkasan 1 halaman: inti masalah, 2–3 opsi beserta plus-minus, dan 1 rekomendasi utama yang siap diputuskan pemilik.']
];

let peopleTab='active',peopleQuery='',taskOwner='',taskRoom='',taskPriority='',taskQuery='';
const dayMs=86400000,zone=7*3600000;
const dayOf=t=>new Date(t+zone).toISOString().slice(0,10);
const dateOf=d=>Date.parse(d+'T00:00:00+07:00');
const wib=(t,opts)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',...opts}).format(new Date(t));
let selectedDay=dayOf(Date.now()),fileFilter='all',taskFilter='all',libraryRoom='all',floorRoom='all';
let s,live=false,view=initialView(),rid=new URLSearchParams(location.search).get('grup')||'studio',openNav=false,busy=false,polling=false,version=0,ownerId='',timer,setup=false,lastFocus=null,currentNotes=[],driveLoading=false,cancelUploadFn=null,currentRedirectUri='',lastPollError=0,pendingMsgs=[],nudgeSending=new Set();
let rtMode='sync',streamAbort=null,streamRetryTimer=null,openTaskId=null,droppedFile=null;
let serverPing=null,serverPingTimer=0,lastStateAt=0;
let prevTaskStatuses=new Map(),recentlyMoved=new Set(),lastKnownSeq=0;
let prevMemberTiers=new Map(),recentSpeakers=new Map(),recentArrivals=new Set();

let showFloor=true,theme='light',office25d=true,arenaCam='25d',arenaRoomId='',isoSideTab='chat',isoSelectedMember='',isoMobilePane='both',isoCamMode='cinematic3d',isoAmbiance='auto',isoDragOrbit=false,isoFollowId='',isoInteracted=false,isoCalm=false,isoRoofHidden=false,isoQuality='auto',isoDirector=false;
// Ronde L1 perbaikan: dua blok reset isoMobilePane 'map'→'both' (pilih anggota via kanvas & via op isoSelectMember) disatukan di sini — perilaku sama persis, hemat −165 char (minified, terukur). Kembalikan true bila reset terjadi (pemanggil isoSelectMember butuh resize kanvas).
function resetMobilePaneFromMap(){
 if(isoMobilePane!=='map')return false;
 isoMobilePane='both';
 const sh=document.querySelector('.iso-office-shell');
 if(sh)sh.setAttribute('data-mobile-pane','both');
 for(const b of (document.querySelectorAll?.('.iso-mobile-mode-btn')||[]))b.classList.toggle('active',b.dataset.id==='both');
 return true;
}
const UI_SESSION_KEY='ruang-muse.ui-ctx.v1';
try{
 showFloor=localStorage.getItem('ruang-muse.floor')!=='0';
 theme=localStorage.getItem('ruang-muse.theme')||'light';
 office25d=localStorage.getItem('ruang-muse.office25d')!=='0';
 arenaCam=localStorage.getItem('ruang-muse.arenaCam')==='top'?'top':'25d';
 const savedCam=localStorage.getItem('ruang-muse.isoCamMode');
 const ISO_CAM_MODES=['cinematic3d','iso','top','meetingClose','loungeLow','studioWide'];
 if(ISO_CAM_MODES.includes(savedCam))isoCamMode=savedCam;
 isoCalm=localStorage.getItem('ruang-muse.calm-motion')==='1';
 const savedQ=localStorage.getItem('ruang-muse.quality');
 if(['low','medium','high'].includes(savedQ))isoQuality=savedQ;
}catch{}
function applyTheme(){try{document.documentElement?.setAttribute('data-theme',theme)}catch{}}
applyTheme();
try{if(document.body)document.body.dataset.calm=isoCalm?'1':'0';}catch{}

const drafts=new Map();
function saveUiSession(){
 try{
  const draftObj={};
  for(const [k,v] of drafts.entries()){
   if(v&&(String(v.body||'').trim()||v.replyTo))draftObj[k]={body:String(v.body||'').slice(0,3500),mention:v.mention||'',replyTo:v.replyTo||''};
  }
  sessionStorage.setItem(UI_SESSION_KEY,JSON.stringify({rid,floorRoom,isoSideTab,isoSelectedMember,activeTab:typeof activeTab==='string'?activeTab:'chat',isoAmbiance,isoDragOrbit,drafts:draftObj}));
 }catch{}
}
function restoreUiSession(){
 try{
  const raw=JSON.parse(sessionStorage.getItem(UI_SESSION_KEY)||'null');
  if(!raw||typeof raw!=='object')return;
  if(!new URLSearchParams(location.search).has('grup')&&typeof raw.rid==='string'&&raw.rid)rid=raw.rid;
  if(typeof raw.floorRoom==='string'&&raw.floorRoom)floorRoom=raw.floorRoom;
  if(['chat','member','tasks','meeting'].includes(raw.isoSideTab))isoSideTab=raw.isoSideTab;
  if(typeof raw.isoSelectedMember==='string')isoSelectedMember=raw.isoSelectedMember;
  if(['auto','morning','day','sunset','night'].includes(raw.isoAmbiance))isoAmbiance=raw.isoAmbiance;
  if(typeof raw.isoDragOrbit==='boolean')isoDragOrbit=raw.isoDragOrbit;
  if(raw.drafts&&typeof raw.drafts==='object'){
   for(const [k,v] of Object.entries(raw.drafts)){
    if(v&&typeof v==='object')drafts.set(k,v);
   }
  }
 }catch{}
}
restoreUiSession();

function normalizeStudioState(data){
 if(!data||typeof data!=='object')return data;
 if(Array.isArray(data.messages)&&data.messages.length>1){
  const seen=new Map();
  for(const m of data.messages){
   if(m&&Number.isSafeInteger(m.id))seen.set(m.id,m);
  }
  data.messages=[...seen.values()].sort((a,b)=>a.id-b.id);
 }
 return data;
}

function initialView(){
 const path=location.pathname.replace(/\/$/,'')||'/';
 if(path==='/'&&new URLSearchParams(location.search).has('grup'))return 'room';
 return Object.keys(routes).find(k=>routes[k]===path)||'overview';
}
function navigate(next){
 if(next==='overview'&&view==='meeting')flyBack=true;
 const path=(routes[next]||'/')+(next==='room'&&rid!=='studio'?'?grup='+encodeURIComponent(rid):'');
 if(location.pathname+location.search!==path)history.pushState({view:next},'',path);
 else history.replaceState({view:next},'',path);
 view=next;openNav=false;
 // S-2: siapkan modul rute tujuan selagi pengguna berpindah.
 if(next==='overview'&&showFloor)ensureFloor();
 if(next==='meeting'){ensureArena();ensureBoardroom();}
 if(['board','team','meeting'].includes(next))loadTeamExpert().catch(()=>{});
}
window.addEventListener('popstate',e=>{
 view=e.state?.view||initialView();rid=new URLSearchParams(location.search).get('grup')||'studio';activeTab='chat';openNav=false;
 if(dlg.open)dlg.close();
 if(s&&!setup)draw();
});
// S-5: kantor iso baru dipasang sesudah interaksi pertama (klik/ketuk/tombol).
// Sebelum itu overview menampilkan tombol "Muat peta kantor" di kanvas.
// Hotfix karakter-HP 4: gate P-7 (Gelombang B) DIHAPUS — di HP kecil (<760 px)
// tap pertama dulu TIDAK me-mount iso, padahal di main 8ef9655d mount jalan di
// HP juga. Kembalikan perilaku 8ef9655d: mount pada interaksi pertama di
// semua lebar; tombol "Muat peta kantor" tetap sebagai fallback bila mount gagal.
function armIsoInteraction(){
 if(isoInteracted)return;
 isoInteracted=true;
 if(view==='overview'&&showFloor)ensureIso();
}
window.addEventListener('pointerdown',armIsoInteraction,{once:true,passive:true});
window.addEventListener('keydown',armIsoInteraction,{once:true,passive:true});
function flash(str){msg.textContent=friendlyError(str);clearTimeout(timer);timer=setTimeout(()=>msg.textContent='',6200)}
async function copyPromptText(text,okMsg,fallbackTitle='Salin Prompt untuk Tab Muse'){
 try{
  await navigator.clipboard.writeText(text);
  flash(okMsg);
 }catch{
  modal(fallbackTitle,'<div class="form"><p>Salin prompt berikut lalu tempel langsung di tab <strong>muse.ai</strong> akun pegawai terkait:</p><textarea id="pairtext" readonly rows="6">'+esc(text)+'</textarea><div class="actions wrap">'+btn('Salin prompt','copy','primary')+'<a class="btn" href="https://muse.ai/" target="_blank" rel="noopener noreferrer">Buka Muse ↗</a></div></div>');
 }
}
const members=()=>s.members.filter(m=>m.active),member=id=>s.members.find(m=>m.id===id),room=()=>s.rooms.find(r=>r.id===rid)||s.rooms[0];
const author=id=>id==='owner'?'Pemilik':member(id)?.nickname||member(id)?.name||'Pegawai';
const av=id=>renderCharacterAvatar(member(id),{owner:id==='owner',size:'sm',label:author(id)});
const time=t=>wib(Date.parse(t),{hour:'2-digit',minute:'2-digit'});
const by=(id,detail)=>'<div class="person">'+av(id)+'<div><strong>'+esc(author(id))+'</strong><small>'+esc(detail)+'</small></div></div>';
const btn=(title,action,kind='btn',id='')=>'<button class="'+kind+'" data-op="'+action+'" data-id="'+esc(id)+'">'+title+'</button>';
const opts=(arr,sel)=>arr.map(m=>'<option value="'+esc(m.id)+'" '+(sel===m.id?'selected':'')+'>'+esc(m.nickname?m.nickname+' ('+m.name+')':m.name)+'</option>').join('');
const safeDate=t=>new Date(t).toLocaleString('id-ID');

function recordMovedTasks(nextState,announceAudio=false){
 const moved=new Set();
 let newReview=false;
 if(prevTaskStatuses.size){
  for(const t of nextState.tasks||[]){
   const old=prevTaskStatuses.get(t.id);
   if(old&&old!==t.status){
    moved.add(t.id);
    if(t.status==='review')newReview=true;
   }
  }
 }
 prevTaskStatuses=new Map((nextState.tasks||[]).map(t=>[t.id,t.status]));
 const nowTs=Date.now();
 const nextTiers=new Map();
 for(const m of (nextState.members||[]).filter(x=>x.active)){
  const t=presenceTier(m,nowTs).tier;
  nextTiers.set(m.id,t);
  const oldTier=prevMemberTiers.get(m.id);
  if(oldTier&&oldTier==='quiet'&&(t==='active'||t==='recent')){
   recentArrivals.add(m.id);
   setTimeout(()=>{recentArrivals.delete(m.id)},12000);
  }
 }
 prevMemberTiers=nextTiers;
 const newMsgs=lastKnownSeq>0?(nextState.messages||[]).filter(m=>m.id>lastKnownSeq&&m.actor!=='owner'&&m.kind==='chat'):[];
 for(const nm of newMsgs){
  recentSpeakers.set(nm.actor,nowTs);
  recentArrivals.add(nm.actor);
  setTimeout(()=>{recentArrivals.delete(nm.actor)},10000);
 }
 const newestMsg=(nextState.messages||[]).at(-1);
 const newEmployeeChat=newMsgs.length>0;
 if(newestMsg?.id)lastKnownSeq=Math.max(lastKnownSeq,newestMsg.id);
 if(announceAudio){
  if(newReview)playChime('review');
  else if(newEmployeeChat)playChime('message');
 }
 if(moved.size){
  recentlyMoved=moved;
  setTimeout(()=>{recentlyMoved=new Set()},3000);
 }
}

function rememberMediaUrl(fileId,url){
 if(!fileId||!url||url.startsWith('blob:'))return;
 mediaUrlCache.set(fileId,{url,exp:Date.now()+12*60000});
}

async function resolveCachedFileUrl(fileId){
 const hit=mediaUrlCache.get(fileId);
 if(hit&&hit.exp>Date.now())return hit.url;
 const url=storageURL((await api({type:'openFile',fileId,requestId:crypto.randomUUID()})).url).href;
 rememberMediaUrl(fileId,url);
 return url;
}

function hydrateVisibleMedia(){
 if(!s||typeof document?.querySelectorAll!=='function')return;
 const nodes=Array.from(document.querySelectorAll('img.auto-media-img[data-file-id]'));
 if(!nodes.length)return;
 const pendingIds=new Set();
 for(const img of nodes){
  const fid=img.dataset.fileId;
  if(!fid||img.dataset.hydrated==='1')continue;
  const cached=mediaUrlCache.get(fid);
  if(cached&&cached.exp>Date.now()){
   img.src=cached.url;
   img.dataset.hydrated='1';
   img.classList.add('is-loaded');
   img.closest?.('.has-thumb, .inline-media-thumb')?.classList.add('thumb-ready');
   continue;
  }
  if(!live||img.dataset.hydrating==='1')continue;
  img.dataset.hydrating='1';
  pendingIds.add(fid);
 }
 for(const fid of pendingIds){
  void resolveCachedFileUrl(fid).then(url=>{
   for(const el of Array.from(document.querySelectorAll?.('img.auto-media-img[data-file-id]')||[]).filter(x=>x.dataset.fileId===fid)){
    el.src=url;
    el.dataset.hydrated='1';
    delete el.dataset.hydrating;
    el.classList.add('is-loaded');
    el.closest?.('.has-thumb, .inline-media-thumb')?.classList.add('thumb-ready');
   }
  }).catch(()=>{
   for(const el of Array.from(document.querySelectorAll?.('img.auto-media-img[data-file-id]')||[]).filter(x=>x.dataset.fileId===fid)){
    delete el.dataset.hydrating;
    el.classList.add('is-error');
   }
  });
 }
}

function fileCard(m){
 if(!m.file)return '';
 const f=m.file;
 if(f.mime&&f.mime.startsWith('image/')){
  const ext=f.name.includes('.')?f.name.split('.').at(-1).toUpperCase():'IMG';
  return '<figure class="inline-media-card"><button type="button" class="inline-media-thumb" data-op="openMedia" data-id="'+esc(f.id)+'" aria-label="Buka pratinjau '+esc(f.name)+'"><img class="auto-media-img" data-file-id="'+esc(f.id)+'" alt="'+esc(f.name)+'" loading="lazy"><span class="inline-media-badge">🖼 '+esc(ext)+' · Klik perbesar</span></button><figcaption class="inline-media-meta"><div><strong>'+esc(f.name)+'</strong><small>'+esc(sizeLabel(f.size))+' · Pratinjau langsung</small></div>'+btn('🔍 Review &amp; Unduh','openMedia','soft',f.id)+'</figcaption></figure>';
 }
 return btn('<strong>'+esc(f.name)+'</strong><small>'+esc(sizeLabel(f.size))+' · Pratinjau &amp; buka berkas</small>','openMedia','tinycard attachment',f.id);
}
function fileForm(task,compose=false,preFile=null,roomOnly=''){
 const roomId=roomOnly||(task?s.tasks.find(t=>t.id===task)?.room:rid);
 if(!roomId)return;
 droppedFile=preFile||null;
 const accept=Object.keys(formats).map(x=>'.'+x).join(',');
 const dest=view==='files'&&libraryRoom!=='all'?libraryRoom:roomId;
 const destinations=task?hidden('room',roomId)+hidden('task',task):'<label>Ruang<select name="room">'+opts(s.rooms,dest)+'</select></label><label>Utas tugas<select name="task">'+fileTaskOptions(dest)+'</select></label>';
 const pickedText=preFile?esc(preFile.name)+' · '+sizeLabel(preFile.size)+(preFile.size>maxBytes?' · <span class="error">Melebihi batas 25 MiB — pilih berkas yang lebih kecil.</span>':' · Siap dikirim'):'';
 const input=compose?field('Nama draf','draftName','',110)+area('Isi konten (Markdown)','draftBody','',100000):'<label>Pilih berkas<input name="file" type="file" accept="'+accept+'" '+(preFile?'':'required')+'></label><small>Gambar, video, audio, PDF, Office, CSV, JSON, Markdown, dan teks. Maksimum 25 MiB.</small><p class="file-picked" aria-live="polite">'+pickedText+'</p><div class="upload-progress" hidden><div class="upload-bar"><i></i></div><div class="upload-row"><span class="upload-pct">Mengunggah… 0%</span><button type="button" class="textbtn danger-text" data-op="cancelUpload">Batal</button></div></div>';
 modal(compose?'Tulis konten':'Lampirkan berkas',form('upload',destinations+input+'<label>Keterangan (opsional)<textarea name="caption" rows="2" maxlength="3500"></textarea></label>',compose?'Simpan draf':'Kirim berkas'));
}
function fileTaskOptions(roomId){return '<option value="">Percakapan umum</option>'+s.tasks.filter(t=>t.room===roomId).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title)+'</option>').join('')}
function clearPreview(){previewVersion++;if(previewURL)URL.revokeObjectURL(previewURL);previewURL=''}

async function buildFilePreviewHtml(f,url){
 const src=esc(url),category=f.mime.split('/')[0];
 if(category==='image')return '<img class="file-preview" src="'+src+'" alt="'+esc(f.name)+'">';
 if(category==='audio'||category==='video')return '<'+category+' class="file-preview" controls preload="metadata" src="'+src+'"></'+category+'>';
 if(f.mime==='application/pdf')return '<iframe class="file-pdf" title="'+esc(f.name)+'" src="'+src+'"></iframe>';
 const textTypes=['text/markdown','text/plain','text/csv','application/json'];
 if(textTypes.includes(f.mime)&&f.size<=512*1024){
  try{
   const res=await fetch(url);
   if(res.ok){
    const raw=await res.text();
    if(f.mime==='text/markdown'||f.name.toLowerCase().endsWith('.md'))return '<div class="review-doc-body">'+renderMarkdown(raw)+'</div>';
    if(f.mime==='text/csv'||f.name.toLowerCase().endsWith('.csv'))return renderCsvTable(raw);
    if(f.mime==='application/json'||f.name.toLowerCase().endsWith('.json'))return renderJsonPreview(raw);
    return '<pre class="md-pre"><code>'+esc(raw.slice(0,60000))+'</code></pre>';
   }
  }catch{}
 }
 return '<p class="empty">Pratinjau langsung belum tersedia untuk format ini — klik Unduh berkas di bawah.</p>';
}

async function showFile(id){
 const m=s.messages.find(m=>m.file?.id===id);if(!m)return;
 const f=m.file;modal(f.name,'<p class="empty"><span class="spinner" aria-hidden="true"></span> Memuat pratinjau berkas…</p>',true);const ver=previewVersion;
 let url;
 try{url=await resolveCachedFileUrl(id)}
 catch(e){if(dlg.open&&ver===previewVersion)modal(f.name,'<p class="error">'+esc(e.message)+'</p>');return}
 if(!dlg.open||ver!==previewVersion){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return}
 const player=await buildFilePreviewHtml(f,url);
 if(!dlg.open||ver!==previewVersion){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return}
 const download=new URL(url);download.searchParams.set('download',f.name);
 modal(f.name,'<div class="form"><small>'+esc(f.mime)+' · '+sizeLabel(f.size)+' · '+(f.driveId?'Google Drive':(driveInfo?.connected?'Menunggu salinan Drive':'Penyimpanan studio'))+'</small>'+player+'<div class="actions wrap"><a class="btn link" href="'+esc(download.href)+'" download="'+esc(f.name)+'" rel="noreferrer">Unduh berkas</a>'+(m.task?btn('Buka Review Studio tugas','taskDetail','primary',m.task):'')+'</div></div>',true);
 if(url.startsWith('blob:'))previewURL=url;
}

function deadline(t){
 if(t.dueAt==null)return '';
 const late=t.status!=='done'&&t.dueAt<Date.now();
 return '<span class="due '+(late?'overdue':'')+'">'+(late?'Terlambat · ':'')+wib(t.dueAt,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' WIB</span>';
}
function taskAttachments(taskId){return s.messages.filter(m=>m.task===taskId&&m.file)}
function taskSeenBadge(t){
 if(t.status!=='queued')return '';
 const m=member(t.assignee);
 const seen=m?.lastSeen&&Date.parse(m.lastSeen)>=Date.parse(t.statusChangedAt||t.created||0);
 return seen?'<span class="seen-pill">Terbaca pegawai</span>':'<span class="seen-pill waiting">Menunggu bangun</span>';
}
function card(t){
 const files=taskAttachments(t.id);
 const ageMs=Date.now()-Date.parse(t.statusChangedAt||t.created||Date.now());
 const ageText=ageMs>=60000?formatDuration(ageMs)+' di '+status[t.status]:'baru saja';
 const movedCls=recentlyMoved.has(t.id)?' just-moved':'';
 const stage=t.pipeline?'<span class="card-pill">Tahap '+(t.pipeline.stepIndex+1)+'/'+t.pipeline.totalSteps+'</span>':'';
 const hops=t.hops>0?'<span class="card-pill">'+t.hops+'× estafet</span>':'';
 const fileBadge=files.length?'<span class="card-pill file">📎 '+files.length+' lampiran</span>':'';
 const conc=t.status==='review'&&teamExpert?teamExpert.synthesizeTaskConclusion(s,t.id):null;
 const concSnippet=conc?.summary?'<span class="iso-conc-snippet">💡 '+esc(short(conc.summary,92))+'</span>':'';
 const quick=t.status==='review'
  ?'<div class="card-quick"><button type="button" class="primary" data-op="taskDetail" data-id="'+esc(t.id)+'">Tinjau →</button><button type="button" class="soft" data-op="approve" data-id="'+esc(t.id)+'">✓ Setujui</button></div>'
  :t.status==='queued'
   ?(s.aiEngine?.configured
     ?'<div class="card-quick"><button type="button" class="soft" data-op="runAgentTask" data-id="'+esc(t.id)+'">⚡ Jalankan sekarang</button></div>'
     :'<div class="card-quick"><button type="button" class="primary" data-op="smartAssistTask" data-id="'+esc(t.id)+'">⚡ Kerjakan Cepat</button><button type="button" class="soft" data-op="wakeMuseTask" data-id="'+esc(t.id)+'">📋 Muse</button></div>')
   :'';
 return '<article class="tinycard'+movedCls+'"><button type="button" class="card-trigger" data-op="taskDetail" data-id="'+esc(t.id)+'"><span class="tasktype">'+esc(kinds[t.kind]||'Umum')+(t.priority==='high'?' <span class="card-pill hot">Prioritas tinggi</span>':'')+stage+'</span><strong>'+esc(t.title)+'</strong><small>'+esc(author(t.assignee))+' · '+status[t.status]+' · '+esc(ageText)+'</small>'+concSnippet+'<div class="card-meta-row">'+taskSeenBadge(t)+hops+fileBadge+deadline(t)+'</div></button>'+quick+'</article>';
}

let driveInfo=null,driveError='';
const driveCall=(type,args={})=>api({type,...args,requestId:crypto.randomUUID()});
async function refreshDrive(){
 driveLoading=true;if(view==='drive')draw();
 try{driveInfo=await driveCall('driveStatus');driveError=''}catch(e){driveError=e.message}
 driveLoading=false;
 if(s)draw();
}
function drivePage(){
 const connected=driveInfo?.connected;
 const synced=s.messages.filter(m=>m.file?.driveId).length,total=s.messages.filter(m=>m.file).length;
 const controls=btn(connected?'Perbarui izin Google':'Hubungkan Google Drive','driveSetup','primary')+btn(driveLoading?'Memeriksa status…':'Periksa status','driveRefresh','btn');
 const folder=connected?'<a class="btn" target="_blank" rel="noopener noreferrer" href="https://drive.google.com/drive/folders/'+esc(driveInfo.folder)+'">Buka folder di Drive</a>':'';
 return '<div class="drive-layout"><section class="panel drive-main"><div class="drive-title"><span class="drive-symbol">'+icon('files')+'</span><div><h2>Folder kerja tim</h2><p>'+esc(connected?driveInfo.name:'Pilih tujuan penyimpanan studio')+'</p></div></div><div class="storage-state">'+esc(driveLoading?'Memeriksa status…':connected?'Terhubung':driveInfo?'Belum terhubung':'Status belum diperiksa')+'</div>'+(driveLoading?'<p><span class="spinner" aria-hidden="true"></span> Memeriksa status sinkronisasi…</p>':'')+'<div class="actions wrap">'+controls+folder+'</div>'+(driveError||driveInfo?.error?'<p class="error" role="alert">'+esc(driveError||driveInfo.error)+'</p>':'')+(driveInfo?.redirectUri===null?'<p class="error" role="alert">Alamat studio ini belum diizinkan untuk OAuth Drive. Tambahkan origin ini ke APP_ORIGIN atau APP_ALLOWED_ORIGINS di Supabase, lalu periksa status kembali.</p>':'')+'</section><section class="panel subpanel"><h2>Arsip kegiatan</h2><p>Percakapan, penugasan, jadwal, dan serah-terima disalin ke <strong>Aktivitas studio.json</strong> di folder tim.</p>'+(connected?'<p>'+synced+' dari '+total+' berkas daring tersimpan di Drive.</p><small>'+(driveInfo.lastSync?'Sinkronisasi terakhir · '+esc(safeDate(driveInfo.lastSync)):'Menunggu sinkronisasi pertama')+'</small>'+btn('Sinkronkan kembali','driveRetry','btn'):'<small>Arsip otomatis mulai setelah pemilik menyetujui akses Google.</small>')+'</section></div>';
}
function driveSetup(){
 const link='https://console.cloud.google.com/apis/credentials';
 if(driveInfo?.redirectUri===null){
  modal('Atur alamat Drive','<p>Alamat studio ini belum diizinkan untuk OAuth Drive. Tambahkan origin ini ke APP_ORIGIN atau APP_ALLOWED_ORIGINS di Supabase, lalu periksa status kembali.</p><p class="tip">'+esc(location.origin)+'</p>');return
 }
 const redirectUri=driveInfo?.redirectUri||location.origin+'/drive';
 currentRedirectUri=redirectUri;
 modal('Hubungkan Google Drive',form('driveSetup','<p>Hubungkan folder Google Drive sebagai arsip studio. Ikuti 5 langkah di bawah ini — sekitar 5 menit.</p><ol class="drive-steps"><li>Buka <a target="_blank" rel="noopener noreferrer" href="'+link+'">Google Cloud Console → Credentials</a>, lalu pilih atau buat proyek.</li><li>Aktifkan <strong>Google Drive API</strong> di Library, lalu atur <strong>layar persetujuan OAuth</strong>. Bila aplikasi berstatus Testing, tambahkan akun Google Anda sebagai pengguna uji.</li><li>Buat OAuth client bertipe <strong>Web application</strong>.</li><li>Di <strong>Authorized redirect URIs</strong>, tempel alamat berikut persis seperti ini:</li><li>Isi <strong>OAuth client ID</strong> dan <strong>Client secret</strong> di bawah ini, lalu tekan <strong>"Lanjut ke Google"</strong>.</li></ol><code class="redirect-uri">'+esc(redirectUri)+'</code><button type="button" class="btn" data-op="copyRedirect">Salin redirect URI</button><label>OAuth client ID<input required name="clientId" autocomplete="off" placeholder="123456789012-abc…apps.googleusercontent.com"></label><small>Format client ID: angka, tanda hubung, lalu .apps.googleusercontent.com. Form memeriksa formatnya sebelum dikirim.</small><label>Client secret<input required type="password" name="clientSecret" autocomplete="new-password"></label>'+(driveInfo?.connected?'<small>Gunakan akun Google yang memiliki akses ke folder terhubung.</small>':'<label>Nama folder baru<input name="folderName" required maxlength="110" value="'+esc(s.name)+'"></label><small>Folder baru dibuat di Drive Saya. Anda bisa memindahkannya ke direktori pilihan di Google Drive, dan studio tetap mengenalinya.</small><details class="setup-guide"><summary>Gunakan folder yang sudah diizinkan</summary><label>ID folder Google Drive<input name="folderId" maxlength="200"></label><small>Folder harus sudah dapat diakses oleh OAuth client ini. Jika belum, gunakan folder baru lalu pindahkan.</small></details>'),'Lanjut ke Google'));
}

function employeeDesk(id){
 const m=member(id);if(!m)return;
 const p=presenceTier(m);
 const tasks=s.tasks.filter(t=>t.assignee===id&&t.status!=='done');
 // 4.1: statistik tugas dari snapshot (tanpa angka karangan) + model AI.
 // Satu fungsi hitung bersama memberStats() (dipakai juga modal edit).
 const st=teamExpert?teamExpert.memberStats(m,s):null;
 const doneWeek=st?st.doneWeek:s.tasks.filter(t=>t.assignee===id&&t.status==='done'&&Date.parse(t.statusChangedAt)>Date.now()-6048e5).length;
 const queued=st?st.queued:tasks.filter(t=>t.status==='queued').length;
 const inReview=st?st.inReview:tasks.filter(t=>t.status==='review').length;
 const aiModel=m.runtime==='hybrid'?((m.aiProvider||'auto')==='auto'?'default VPS':m.aiProvider)+(m.aiModel?' / '+m.aiModel:''):'Akun Muse.ai';
 const groups=s.rooms.filter(r=>r.members.includes(id));
 const lessons=st?st.lessons:m.lessons||[];
 const skills=st?st.skills:m.skills||[];
 const rank=st?st.rank:{level:'—',title:'',xp:m.xp||0,nextXp:null};
 const fw=teamExpert?teamExpert.matchExpertFramework(m):{title:'—',method:''};
 const rubric=teamExpert?teamExpert.buildQualityChecklist(m):[];
 const frameworkCard='<section class="iso-framework-card"><div class="between wrap"><strong>🎓 Kerangka Berpikir Pakar: '+esc(fw.title)+'</strong><span class="tag">Self-QA ≥ 8/10</span></div><p>'+esc(fw.method)+'</p><ul>'+rubric.slice(0,4).map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul></section>';
 const outdated=st?st.outdated:m.profileUpdatedAt&&m.lastSeen&&Date.parse(m.profileUpdatedAt)>Date.parse(m.lastSeen);
 const waitingHere=(s.rooms||[]).flatMap(r=>waitingStatus(s,r.id)).find(w=>w.id===id);
 const lastMsgHere=st?st.lastMsg:(s.messages||[]).filter(x=>x.actor===id).at(-1);
 const waitingLine=waitingHere?'<p class="tip">⏳ Menunggu balasan sejak '+esc(time(waitingHere.since))+' — ditandai owner, belum dibalas.</p>':'';
 const lastMsgLine=lastMsgHere?'<p class="tip"><strong>Balasan terakhir:</strong> “'+esc(String(lastMsgHere.body||'').slice(0,80))+'” · '+esc(time(lastMsgHere.at))+'</p>':'';
 const skillsHtml=skills.length
  ?'<div class="skill-chips">'+skills.slice().sort((a,b)=>(b.level||1)-(a.level||1)||(b.xp||0)-(a.xp||0)).map(sk=>'<div class="skill-card"><div class="between"><strong>'+esc(sk.name)+'</strong><span class="tag">Lv.'+(sk.level||1)+'/10</span></div>'+(sk.notes?'<small>'+esc(sk.notes)+'</small>':'')+'<div class="actions wrap">'+((sk.level||1)<10?btn('+1 Lv','boostSkill','soft',id+'|'+sk.id):'<span class="tag">Maks Lv.10</span>')+btn('Hapus','deleteSkill','textbtn danger-text',id+'|'+sk.id)+'</div></div>').join('')+'</div>'
  :'<small>Belum ada skill terstruktur. Klik <strong>🚀 Deep Upgrade (+5 Skill &amp; Pola Pikir)</strong> di atas agar pegawai langsung membuka 5 skill pakar sesuai jabatannya.</small>';
 const lessonsHtml=lessons.length
  ?'<div class="lesson-list">'+lessons.slice().reverse().map(l=>'<div class="lesson-item '+(l.pinned?'is-pinned':'')+'"><div><p>'+esc(l.text)+'</p><div class="lesson-tags"><span class="tag">'+esc(lessonCategories[l.category]||l.category)+'</span><small>'+(l.source==='owner'?'Dari Pemilik':'Belajar mandiri')+(l.pinned?' · Dikunci':'')+'</small></div></div><div class="actions">'+btn(l.pinned?'Lepas':'Kunci','pinLesson','textbtn',id+'|'+l.id)+btn('Hapus','deleteLesson','textbtn danger-text',id+'|'+l.id)+'</div></div>').join('')+'</div>'
  :'<small>Belum ada pelajaran tercatat. Pelajaran muncul otomatis saat Anda memberi revisi atau saat pegawai belajar mandiri lewat aksi <code>learn</code>.</small>';
 const wakeControls=s.aiEngine?.configured
  ?btn('⚡ Bangunkan sekarang','runAgentMember','soft',id)+btn('💬 Upgrade Diskusi','selfUpgradeMemberDiscussion','soft',id)+btn('🚀 Deep Upgrade (+5 Skill & Pola Pikir)','selfUpgradeMemberDeep','soft',id)+btn('🧠 Upgrade Skill','selfUpgradeMember','btn',id)
  :btn('⚡ Kerjakan Antrean Cepat','smartAssistMember','soft',id)+btn('💬 Upgrade Diskusi','selfUpgradeMemberDiscussion','soft',id)+btn('🚀 Deep Upgrade (+5 Skill & Pola Pikir)','selfUpgradeMemberDeep','soft',id)+btn('🧠 Upgrade Skill','selfUpgradeMember','btn',id)+btn('📋 Panggil di Tab Muse','wakeMuseMember','btn',id)+btn('📋 Minta Muse Upgrade Skill','upgradeMuseMember','btn',id)+btn('⏰ Jadwal Rutin','museRoutineModal','btn',id);
 modal(m.name,'<div class="form">'+by(id,m.role+' · Lv.'+rank.level+' '+rank.title+' ('+rank.xp+' XP) · '+p.label)+'<p class="tip">⚡ Model AI: '+esc(aiModel)+' · 📊 '+doneWeek+' selesai minggu ini · '+queued+' antrean · '+inReview+' tinjauan</p>'+(m.statusNote?'<p class="tip"><strong>Status kerja langsung:</strong> '+esc(m.statusNote)+'</p>':'')+waitingLine+lastMsgLine+(outdated?'<div class="token-banner"><strong>Jobdesk diperbarui sesudah '+esc(m.name)+' terakhir terlihat.</strong><span>Otomatis terbaca pada pemeriksaan berikutnya.</span></div>':'')+'<div class="actions wrap">'+btn('Berikan tugas','assignDesk','primary',id)+btn(m.autoRespond===false?'▶ Lanjutkan':'⏸ Jeda','togglePause','btn',id)+wakeControls+btn('Edit profil','editMember','btn',id)+btn('Koneksi','connect','btn',id)+'</div>'+frameworkCard+'<div class="between wrap"><h3>🏅 Pustaka Skill &amp; Evolusi ('+skills.length+' skill · Lv.'+rank.level+' '+rank.title+(rank.nextXp?' · target '+rank.nextXp+' XP':'')+')</h3>'+btn('+ Tambah skill','skillModal','textbtn',id)+'</div>'+skillsHtml+'<div class="between wrap"><h3>🧠 Buku Pelajaran Mandiri ('+lessons.length+' pelajaran)</h3>'+btn('+ Ajarkan aturan','learnModal','soft',id)+'</div>'+lessonsHtml+'<details class="setup-guide"><summary>Lihat Prompt Otomatis (Auto-Prompt Architect)</summary><pre class="md-pre sp-mt-sm"><code>'+esc(teamExpert?teamExpert.compileDirective(m):'')+'</code></pre></details><dl class="profile-facts">'+profileDetails(m)+'</dl><h3>Grup kerja</h3><div class="actions wrap">'+groups.map(r=>btn(esc(r.name),'channel','btn',r.id)).join('')+'</div><h3>Tugas terbuka</h3>'+(tasks.map(card).join('')||'<small>Belum ada tugas terbuka.</small>')+'</div>',true);
}
function skillModal(memberId){
 const m=member(memberId);if(!m)return;
 const lvOpts=[
  [1,'Level 1 · Dasar'],[2,'Level 2 · Praktisi'],[3,'Level 3 · Spesialis'],[4,'Level 4 · Senior'],[5,'Level 5 · Principal'],
  [6,'Level 6 · Lead Architect'],[7,'Level 7 · Director'],[8,'Level 8 · VP Pakar'],[9,'Level 9 · Grandmaster'],[10,'Level 10 · Visionary Apex']
 ].map(([v,lbl])=>'<option value="'+v+'" '+(v===3?'selected':'')+'>'+lbl+'</option>').join('');
 modal('Tambah / Upgrade Skill · '+m.name,form('upgradeSkill',hidden('id',memberId)+field('Nama keahlian / skill','name','',80)+'<label>Level Penguasaan (1–10)<select name="level">'+lvOpts+'</select></label>'+area('Praktik terbaik / kerangka mental yang harus diterapkan saat memakai skill ini','notes','',360).replace('required',''),'Simpan Skill'));
}
function learnModal(memberId){
 const m=member(memberId);if(!m)return;
 modal('Ajarkan pelajaran tetap · '+m.name,form('learn',hidden('id',memberId)+'<p>Tulis dalam bahasa sehari-hari (tanpa perlu menulis prompt teknis). Pegawai akan otomatis menerapkannya pada semua tugas mendatang.</p><label>Kategori<select name="category">'+Object.entries(lessonCategories).map(([k,v])=>'<option value="'+k+'">'+esc(v)+'</option>').join('')+'</select></label>'+area('Pelajaran / aturan kerja','lesson','',220)+'<label class="line"><input type="checkbox" name="pinned" value="1" checked> Kunci pelajaran ini (jangan pernah tergeser)</label>','Simpan pelajaran'));
}
function profileDetails(m){
 const autoLabel=({guided:'Level 1 · Konfirmasi rencana',autonomous:'Level 2 · Mandiri + Self-QA',proactive:'Level 3 · Proaktif lintas tim'})[m.autonomy||'autonomous'];
 const styleLabel=({executive:'Eksekutif ringkas',analytical:'Analitis mendalam',creative:'Kreatif persuasif',technical:'Teknis presisi'})[m.workStyle||'executive'];
 const depthLabel=({sharp:'Tajam & Cepat (80/20)',deep:'Mendalam & Kritis (Pakar)',boardroom:'Kelas Dewan Direksi (Red-Team)',architect:'Master Arsitek First-Principles',unlimited:'Pemikir Tanpa Batas (Polymath)'})[m.cognitiveDepth||'deep']||'Mendalam & Kritis (Pakar)';
 return [['Kedalaman berpikir',depthLabel],['Level kemandirian',autoLabel],['Pola penyajian',styleLabel],['Nama panggilan',m.nickname],['Sapaan untuk pemilik',m.address],['Keahlian',m.specialties],['Jobdesk',m.brief],['Standar hasil',m.deliverables],['Gaya komunikasi',m.style],['Batas keputusan',m.instructions],['Catatan kerja',m.memory]]
  .filter(([,value])=>value).map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('');
}
function rosterRows(){
 const archived=peopleTab==='archived';
 const rows=s.members.filter(m=>m.active!==archived&&matches(peopleQuery,m.name,m.nickname,m.role,m.specialties,m.brief));
 return rows.map(m=>{
  const tasks=s.tasks.filter(t=>t.assignee===m.id&&t.status!=='done').length;
  const groups=s.rooms.filter(r=>r.members.includes(m.id)).length;
  const lessons=(m.lessons||[]).length;
  const skills=(m.skills||[]).length;
  const rank=teamExpert?teamExpert.skillRank(m.xp||0):{level:'—',title:'',xp:m.xp||0,nextXp:null};
  const comp=teamExpert?teamExpert.profileCompleteness(m):null;
  const p=presenceTier(m);
  const dotCls=archived?'':p.tier==='active'?'connected':p.tier==='recent'?'recent':'';
  const connection=archived?'Diarsipkan':m.lastSeen?p.label:m.linked?'Menunggu akses':'Belum ditautkan';
  const quietMins=m.lastSeen?Math.floor((Date.now()-Date.parse(m.lastSeen))/60000):null;
  const quietChip=!archived&&p.tier==='quiet'&&quietMins!=null&&quietMins>30?'<span class="tag review">Hening &gt;30 mnt</span>':'';
  const lastMsgR=(s.messages||[]).filter(x=>x.actor===m.id).at(-1);
  const lastNudgeAt=(s.messages||[]).filter(x=>x.actor==='owner'&&(x.mentions||[]).includes(m.id)&&String(x.body||'').includes('mohon cek tugas ini')).at(-1)?.at||null;
  return '<article class="team-row"><div class="team-person">'+av(m.id)+'<div><strong>'+esc(m.name)+'</strong><span>'+esc(m.role)+(m.nickname?' · '+esc(m.nickname):'')+' · Lv.'+rank.level+' '+esc(rank.title)+'</span>'+(comp&&comp.pct<100?'<span class="tag review">Profil '+comp.pct+'% · Lengkapi</span>':'')+'</div></div><div class="team-role"><p>'+esc(m.brief)+'</p>'+(m.statusNote?'<small>Sedang: '+esc(m.statusNote)+'</small>':m.specialties?'<small>'+esc(m.specialties)+'</small>':'')+(lastMsgR?'<small>“'+esc(String(lastMsgR.body||'').slice(0,60))+'” · '+esc(time(lastMsgR.at))+'</small>':'')+'</div><div class="team-status"><span class="status-dot '+dotCls+'">'+esc(connection)+'</span>'+quietChip+(archived?'':'<small>'+groups+' grup · '+tasks+' tugas · '+skills+' skill · '+lessons+' pelajaran'+(m.lastSeen?' · Terakhir aktif '+esc(time(m.lastSeen)):'')+(lastNudgeAt?' · Diingatkan '+esc(time(lastNudgeAt)):'')+'</small>')+'</div><div class="team-actions">'+(archived?btn('Pulihkan','restoreMember','btn',m.id):btn('Meja kerja','employeeDesk','btn',m.id)+btn('Edit','editMember','textbtn',m.id))+'</div></article>';
 }).join('')||'<p class="subpanel empty">'+(peopleQuery?'Tidak ada pegawai yang cocok.':'Belum ada pegawai yang diarsipkan.')+'</p>';
}
function roster(){
 const archived=s.members.length-members().length;
 return '<section class="panel team-directory"><div class="directory-tools">'+filterBar('peopleTab',peopleTab,{active:'Aktif ('+members().length+')',archived:'Arsip ('+archived+')'})+'<input type="search" id="people-search" aria-label="Cari pegawai" placeholder="Cari nama, panggilan, atau jabatan" value="'+esc(peopleQuery)+'"></div><div class="team-column-labels" aria-hidden="true"><span>Pegawai</span><span>Jobdesk</span><span>Status &amp; belajar</span><span></span></div><div id="directory-rows">'+rosterRows()+'</div></section>';
}

const matches=(query,...values)=>values.join(' ').toLocaleLowerCase('id').includes(query.trim().toLocaleLowerCase('id'));

function overview(){
 const now=Date.now(),open=s.tasks.filter(t=>t.status!=='done');
 const due=open.filter(t=>t.dueAt!=null).sort((a,b)=>a.dueAt-b.dueAt);
 const review=open.filter(t=>t.status==='review');
 const attention=[...new Map([...review,...due].map(t=>[t.id,t])).values()].slice(0,5);
 const upcoming=(s.schedules||[]).filter(j=>j.active).sort((a,b)=>a.nextAt-b.nextAt)[0];
 const activity=s.messages.filter(m=>m.kind==='event').slice(-6).reverse();
 const unread=unreadCounts();
 const unreadTotal=[...unread.values()].reduce((a,b)=>a+b,0);
 const pulse=computeStudioPulse(s,now);
 const warn=tokenWarning(members());
 const tokenParts=[];
 if(warn.expired.length) tokenParts.push('Token '+warn.expired.join(', ')+' kedaluwarsa.');
 if(warn.expiring.length) tokenParts.push('Token '+warn.expiring.map(e=>e.name+' ('+e.days+' hari lagi)').join(', ')+' segera kedaluwarsa.');
 const tokenBanner=tokenParts.length?'<div class="token-banner" role="alert"><strong>'+esc(tokenParts.join(' '))+'</strong><span>Terbitkan token baru agar pegawai tetap bisa bekerja.</span>'+btn('Buka Koneksi','connections','btn')+'</div>':'';

 // S-2: lantai kantor dimuat dinamis; sebelum modul tiba tampilkan penanda
 // muat (bukan layar kosong), lalu gambar ulang saat modul tiba (ensureFloor).
 const floorHtml=()=>{
  if(!floorMod){ensureFloor();return '<section class="panel subpanel"><div><h2>Memuat kantor virtual…</h2><small>Modul lantai kantor sedang dimuat.</small></div></section>';}
  return floorMod.renderStudioFloor(s,pulse,now,{floorRoom,office25d,camMode:isoCamMode,ambiance:isoAmbiance,dragOrbit:isoDragOrbit,followId:isoFollowId,hideRoof:isoRoofHidden,recentSpeakers,recentArrivals,sideTab:isoSideTab,selectedMemberId:isoSelectedMember,mobilePane:isoMobilePane,isoReady:isoInteracted&&Boolean(isoMod),nudgeSending:[...nudgeSending],ping:serverPing,lastSyncAt:lastStateAt,rtMode,calm:isoCalm,quality:isoQuality,director:isoDirector});
 };
 const presenceOrFloor=showFloor
  ?floorHtml()
  :`<section class="panel subpanel" aria-label="Tim aktif di studio">
    <div class="studio-strip-head"><strong>✦ Tim aktif di studio</strong></div>
    <div class="between sp-mb-sm"><div><div class="studio-kicker">✦ Studio Eksekutif — Ruang Kerja Virtual</div><h2>${esc(greetingLabel(now))} · ${esc(s.name)}</h2><small>${esc(wib(now,{weekday:'long',day:'numeric',month:'long'}))} · ${pulse.workingNowCount} pegawai bergerak, ${review.length} tinjauan menunggu</small></div><div class="actions wrap">${btn('Buka Kantor 2D','toggleFloor','primary')}${btn('Mulai Rapat','startMeetingModal','soft')}${btn(icon('plus')+' Buat tugas','newTask','btn')}</div></div>
    <div class="presence-strip">${pulse.memberLoad.map(m=>{
     const desk=`<button type="button" class="studio-desk tier-${m.tier} ${m.tier==='active'?'is-working':''}" data-op="employeeDesk" data-id="${esc(m.id)}">
     <div class="desk-top">${av(m.id)}<div class="desk-id"><strong>${esc(m.nickname||m.name)}</strong><small>${esc(m.role)}</small></div></div>
     <div class="desk-status"><span class="presence-dot ${m.tier}"></span><span>${esc(m.presenceLabel)}</span>${member(m.id)?.lastSeen?'<small class="desk-seen"> · Terakhir aktif '+esc(time(member(m.id).lastSeen))+'</small>':''}</div>
     <p class="desk-work">${esc(m.statusNote||(m.activeTask?m.activeTask.title:'Siap menerima arahan'))}</p>
    </button>`;
     // F-1: tombol Ingatkan hanya untuk tier Hening (>=60 mnt, presenceTier).
     // Tombol jadi saudara kartu (bukan di dalamnya) karena kartu sendiri
     // sudah berupa <button> — tombol bersarang tidak valid.
     const sending=nudgeSending.has(m.id);
     const nudge=m.tier==='quiet'?`<button type="button" class="btn nudge-btn" data-op="nudgeMember" data-id="${esc(m.id)}"${sending?' disabled':''}>${sending?'Mengirim…':'Ingatkan'}</button>`:'';
     return '<div class="studio-desk-wrap">'+desk+nudge+'</div>';
    }).join('')}</div>
   </section>`;

 const queuedCount=open.filter(t=>t.status==='queued').length;
 const pulseStrip=`<section class="pulse-kpis" aria-label="Metrik kecepatan dan kualitas studio">
  <div class="pulse-kpi"><small>Lolos Percobaan Pertama</small><strong>${pulse.firstPassRate!=null?pulse.firstPassRate+'%':'Siap diukur'}</strong></div>
  <div class="pulse-kpi"><small>Rata-rata Siklus Tugas</small><strong>${pulse.avgCycleMs!=null?esc(formatDuration(pulse.avgCycleMs)):'—'}</strong></div>
  <div class="pulse-kpi"><small>Tugas Tuntas</small><strong>${pulse.doneCount} selesai</strong></div>
  <div class="pulse-kpi"><small>Antrean Siap Eksekusi</small><div class="between wrap"><strong>${queuedCount} antrean</strong>${queuedCount?btn('⚡ Eksekusi','smartAssistAll','soft'):''}</div></div>
 </section>`;

 return `<div class="studio-overview">
  ${tokenBanner}
  ${presenceOrFloor}
  <nav class="overview-links" aria-label="Ringkasan pekerjaan">${[['Tugas terbuka',open.length,'board','board'],['Perlu tinjauan',review.length,'reviewBoard','check'],['Tim',members().length,'team','team'],['Grup kerja',s.rooms.length,'groupList','room']].map(([label,count,op,glyph])=>btn('<span class="overview-icon">'+icon(glyph)+'</span><span>'+label+(op==='groupList'&&unreadTotal?' <span class="unread-pill">'+unreadTotal+' baru</span>':'')+'</span><strong>'+count+'</strong>',op,'overview-link')).join('')}</nav>
  ${pulseStrip}
  <div class="overview-columns">
   <div class="overview-stack">
    <section class="panel">
     <header class="panelhead"><div><h2>Perlu perhatian</h2><p>Tinjauan hasil dan tenggat terdekat</p></div>${btn('Tugas '+icon('arrow'),'board','textbtn')}</header>
     ${attention.length?attention.map(t=>btn('<span class="queue-icon '+(t.status==='review'?'is-review':'')+'">'+icon(t.status==='review'?'check':'clock')+'</span><span class="overview-row-body"><strong>'+esc(t.title)+'</strong><small>'+esc(author(t.assignee))+' · '+status[t.status]+'</small></span>'+deadline(t)+icon('arrow'),'taskDetail','overview-row',t.id)).join(''):'<div class="overview-empty">'+icon('check')+'<p>Belum ada tugas yang perlu ditinjau atau memiliki tenggat.</p>'+btn('Lihat pekerjaan berjalan','board','textbtn')+'</div>'}
    </section>
    <section class="panel">
     <header class="panelhead"><div><h2>Denyut aktivitas tim</h2><p>Garis waktu perubahan terbaru di seluruh studio</p></div></header>
     ${activity.length?activity.map(m=>'<div class="overview-event">'+av(m.actor)+'<div><small><strong>'+esc(author(m.actor))+'</strong> · <span class="rel-time">'+esc(relativeTime(m.at,now))+'</span> · '+esc(wib(Date.parse(m.at),{hour:'2-digit',minute:'2-digit'}))+' WIB</small><p>'+esc(m.body)+'</p>'+(m.task?btn('Buka di Review Studio','taskDetail','textbtn',m.task):'')+'</div></div>').join(''):'<div class="overview-empty"><p>Aktivitas muncul saat tim membuat atau memperbarui tugas.</p></div>'}
    </section>
   </div>
   <aside class="overview-stack" aria-label="Grup dan agenda">
    <section class="panel"><header class="panelhead"><h2>Grup kerja</h2>${groupButton('Buat grup','newRoom','plus')}</header>
     ${s.rooms.slice(0,5).map(r=>btn('<span class="queue-icon">'+icon('hash')+'</span><span class="overview-row-body"><strong>'+esc(r.name)+'</strong><small>'+r.members.length+' anggota'+(unread.has(r.id)?' · '+unread.get(r.id)+' belum dibaca':'')+'</small></span>'+icon('arrow'),'channel','overview-row',r.id)).join('')}
     ${s.rooms.length>5?'<div class="subpanel">'+btn('Semua grup','groupList','textbtn')+'</div>':''}
    </section>
    <section class="panel"><header class="panelhead"><h2>Agenda berikutnya</h2>${btn('Kalender','agenda','textbtn')}</header>
     ${upcoming?btn('<span class="queue-icon">'+icon('agenda')+'</span><span class="overview-row-body"><strong>'+esc(upcoming.template.title)+'</strong><small>'+esc(wib(upcoming.nextAt,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))+' WIB · '+esc(author(upcoming.template.assignee))+'</small></span>','showSchedule','overview-row',upcoming.id):'<div class="overview-empty"><p>Belum ada tugas terjadwal.</p>'+btn('Jadwalkan tugas','newSchedule','textbtn')+'</div>'}
    </section>
   </aside>
  </div>
 </div>`;
}

function openStudioSearch(){
 modal('Perintah cepat & cari di studio','<label class="studio-search-field">'+icon('search')+'<input id="studio-search" type="search" aria-label="Cari grup, tugas, pegawai, atau berkas" placeholder="Cari grup, tugas, pegawai, atau berkas… (atau pilih aksi)" autocomplete="off"></label><div id="studio-results" class="search-results"></div>');
 studioSearchResults('');
 document.querySelector('#studio-search')?.focus();
}
function studioSearchResults(value){
 const el=document.querySelector('#studio-results');if(!el)return;
 const pulse=computeStudioPulse(s);
 const quickActions=[
  ...(pulse.oldestReview?[['Tinjau hasil tertua: '+pulse.oldestReview.title,'Buka Review Studio layar belah','taskDetail',pulse.oldestReview.id,'check']]:[]),
  ['Pecah target besar ke seluruh tim','Koordinator otomatis membagi menjadi 2–4 tugas spesialis','orchestrateModal','','layers'],
  ['Eksekusi semua antrean sekarang','Jalankan antrean tugas & rapat secara tangkas','smartAssistAll','','arrow'],
  ['Buka Arena Rapat Virtual 2.5D','Panggung ruang rapat 2.5D dengan animasi datang & bicara','meeting','','mic'],
  ['Mulai Rapat Virtual (Owner-First)','Kumpulkan tim menyimak arahan pembuka Anda terlebih dahulu','startMeetingModal','','room'],
  ['✈️ Hubungkan Bot Telegram 2-Arah','Diskusi & rapat dengan seluruh pegawai langsung dari Telegram','telegramModal','','connections'],
  ['Buat tugas baru','Tugaskan pekerjaan dengan pemilihan spesialis otomatis','newTask','','plus'],
  ['Jalankan Playbook estafet','Alur kerja otomatis lintas pegawai','openPlaybooks','','layers'],
  ['Ekspor Laporan Progres Tugas (.md)','Unduh ringkasan eksekutif & kesimpulan seluruh tugas','exportBoardReport','','files'],
  ['💬 Upgrade Diskusi & Ketajaman Tim','Perkuat skill rapat Owner-First, klarifikasi presisi & sintesis keputusan','selfUpgradeAllDiscussion','','team'],
  ['🚀 Deep Upgrade Seluruh Tim (+5 Skill & Pola Pikir)','Tingkatkan 5 skill jabatan & kedalaman berpikir semua pegawai','selfUpgradeAllDeep','','team'],
  ['Upgrade Skill Seluruh Tim','Tingkatkan keahlian & XP semua anggota secara mandiri','selfUpgradeAll','','team'],
  ['Tambah Pengetahuan / SOP Studio','Dibaca otomatis oleh seluruh pegawai','newKnowledge','','book'],
  ['Ubah perspektif Kantor ('+(office25d?'Datar 2D':'Perspektif 2.5D')+')','Ganti tampilan kedalaman kantor virtual','toggleOffice25d','','overview'],
  ['Ganti tema ('+(theme==='dark'?'Studio Terang':'Studio Malam')+')','Sesuaikan kenyamanan mata','toggleTheme','',theme==='dark'?'sun':'moon'],
  ['Ubah tampilan Kantor ('+(showFloor?'Mode kartu':'Kantor Virtual 2.5D')+')','Beralih antara Kantor 2.5D dan strip kehadiran','toggleFloor','','overview']
 ].filter(([t,d])=>!value.trim()||matches(value,t,d));
 const groups=s.rooms.filter(r=>matches(value,r.name,r.description)).map(r=>[r.name,r.description||r.members.length+' anggota','channel',r.id,'hash']);
 const tasks=s.tasks.filter(t=>matches(value,t.title,t.detail)).slice().reverse().map(t=>[t.title,status[t.status]+' · '+author(t.assignee),'taskDetail',t.id,'board']);
 const people=members().filter(m=>matches(value,m.name,m.nickname,m.role,m.brief)).map(m=>[m.name,m.role,'employeeDesk',m.id,'team']);
 const files=s.messages.filter(m=>m.file&&matches(value,m.file.name)).slice().reverse().map(m=>[m.file.name,sizeLabel(m.file.size),'openMedia',m.file.id,'files']);
 const docs=(s.knowledge||[]).filter(k=>matches(value,k.title,k.body)).map(k=>[k.title,'Pengetahuan Studio','editKnowledge',k.id,'book']);
 const sections=[['Aksi cepat',quickActions],['Grup',groups],['Tugas',tasks],['Pegawai',people],['Pengetahuan',docs],['Berkas',files]];
 el.innerHTML=sections.filter(([,rows])=>rows.length).map(([label,rows])=>'<section class="search-section"><h3>'+label+'</h3>'+rows.slice(0,6).map(([title,detail,op,id,glyph])=>btn(icon(glyph)+'<span class="overview-row-body"><strong>'+esc(title)+'</strong><small>'+esc(detail)+'</small></span>'+icon('arrow'),op,'search-item',id)).join('')+'</section>').join('')||'<p class="empty">Tidak ada hasil. Coba nama grup, judul tugas, atau nama berkas yang lain.</p>';
}

function connections(){
 const ownerHook=s.ownerWebhook?.configured;
 const inboundHook=s.inboundWebhook?.configured;
 const tgInfo=s.telegram||{configured:false,enabled:false,botUsername:'',allowedChatIds:[],webhookActive:false};
 const aiEng=s.aiEngine||{configured:false,provider:'gemini',model:'gemini-2.5-flash',autoPilotFallback:true};
 const pulse=computeStudioPulse(s);
 const whLogs=s.webhookLogs||[];
 const aiBanner=aiEng.configured
  ?`<section class="diag-box ok sp-mb">
     <div class="between wrap sp-gap">
      <div><strong>⚡ Mesin AI Otomatis Built-in Aktif (${esc(aiEng.provider)} / ${esc(aiEng.model)})</strong><small class="sp-block">Pesan, Rapat Virtual 2.5D, tugas antrean, komunikasi berantai antar-pegawai, upgrade skill, dan Auto-Playbook langsung dieksekusi otomatis di Supabase. Auto-Pilot untuk akun Muse yang hening: <strong>${aiEng.autoPilotFallback?'Aktif':'Hanya mode Hybrid'}</strong>.</small></div>
      <div class="actions wrap">${btn(aiEng.autoPilotFallback?'Mode Hybrid Saja':'Aktifkan Auto-Pilot Penuh','toggleAutoPilot','btn')}${btn('⚡ Bangunkan Semua Antrean','runAgentAll','primary')}</div>
     </div>
    </section>`
  :`<section class="diag-box ok sp-mb">
     <div class="between wrap sp-gap">
      <div><strong>🌐 Mode Akun Login muse.ai Aktif (0 API Key · Protokol 1× Bangun Tuntas)</strong><small class="sp-block">Dioptimalkan penuh untuk banyak akun login <code>muse.ai</code> tanpa perlu API key. Agar status tidak macet di Pending: <strong>(1)</strong> pasang konektor v1.8.1 &amp; token tiap pegawai, <strong>(2)</strong> aktifkan <strong>Jadwal Rutin (Scheduled Task)</strong> 5–15 menit di tiap akun Muse, dan <strong>(3)</strong> izinkan konektor jalan otomatis (matikan <em>Ask before acting</em>).</small></div>
      <div class="actions wrap">${btn('⏰ Panduan Jadwal Rutin Muse','museRoutineModal','primary')}<a class="btn" href="https://muse.ai/" target="_blank" rel="noopener noreferrer">Buka Muse ↗</a></div>
     </div>
    </section>`;
 const rtBanner=`${aiBanner}<section class="panel subpanel sp-mb">
   <div class="between wrap sp-gap">
    <div>
     <h2>🌐 Pusat Koneksi Akun Muse, Bot Telegram &amp; Webhook Hub 2-Arah (OpenAPI 1.8.1)</h2>
     <p class="sp-muted sp-mt-xs">Jalankan hingga 7 akun login <code>muse.ai</code> dengan protokol <strong>Single-Wake</strong>, ngobrol &amp; pimpin rapat langsung dari <strong>Bot Telegram 2-Arah</strong> (sebut nama tanpa <code>@</code>), atau hubungkan Webhook Slack/Discord/n8n.</p>
    </div>
    <div class="actions wrap">
     ${btn(tgInfo.configured?'✈️ Bot Telegram ('+(tgInfo.botUsername?'@'+tgInfo.botUsername:'Aktif')+')':'✈️ Hubungkan Bot Telegram','telegramModal',tgInfo.configured?'soft':'primary')}
     ${btn('⏰ Prompt Jadwal Rutin Muse','museRoutineModal','soft')}
     ${btn(inboundHook?'📥 Inbound Webhook (Aktif)':'📥 Aktifkan Inbound Webhook','inboundWebhookModal','btn')}
     ${btn(ownerHook?'🔔 Webhook Pemilik ('+esc(s.ownerWebhook?.format||'standard')+')':'🔔 Notifikasi Pemilik','ownerWebhookModal','btn')}
     ${btn('Opsi Worker / API','hybridGuide','btn')}
     ${btn('Relay Lokal','relayGuide','btn')}
    </div>
   </div>
   <div class="pulse-kpis sp-mt">
    <div class="pulse-kpi"><small>Pegawai tersambung (&lt;1 jam)</small><strong>${pulse.connectedCount}/${pulse.activeMembersCount}</strong></div>
    <div class="pulse-kpi"><small>Bot Telegram 2-Arah</small><strong>${tgInfo.configured?(tgInfo.enabled?(tgInfo.botUsername?'@'+esc(tgInfo.botUsername):'Aktif'):'Dijeda'):'Belum aktif'}</strong></div>
    <div class="pulse-kpi"><small>Webhook Push aktif</small><strong>${pulse.webhookCount}/${pulse.activeMembersCount}</strong></div>
    <div class="pulse-kpi"><small>Inbound Trigger</small><strong>${inboundHook?'Aktif':'Off'}</strong></div>
   </div>
  </section>`;
 const cards='<div class="roster">'+members().map(m=>{
  const p=presenceTier(m);
  const diag=connectionDiagnosis(m);
  const isHybrid=m.runtime==='hybrid'||m.lastClient==='hybrid-worker';
  const paused=isHybrid&&m.autoRespond===false;
  const rtBadge=paused
   ?'<span class="runtime-pill paused">⏸ Hybrid Dijeda</span>'
   :isHybrid
    ?'<span class="runtime-pill hybrid">⚡ AI Langsung'+(m.aiProvider&&m.aiProvider!=='auto'?' · '+esc(m.aiProvider):'')+(m.aiModel?' / '+esc(m.aiModel):'')+'</span>'
    :'<span class="runtime-pill">🌐 Akun Muse.ai</span>';
  const last=m.lastSeen?'Akses terakhir · '+relativeTime(m.lastSeen)+' ('+safeDate(m.lastSeen)+')':m.linked?'Belum ada permintaan masuk':'Belum terhubung';
  const tokenAge=!m.linked||!m.tokenExpiresAt?'':(()=>{
   const left=Math.ceil((Date.parse(m.tokenExpiresAt)-Date.now())/86400000);
   if(left<0)return 'Token kedaluwarsa — terbitkan token baru.';
   if(left<=30)return 'Token berlaku sampai '+safeDate(m.tokenExpiresAt)+' · tersisa '+left+' hari.';
   return 'Token berlaku sampai '+safeDate(m.tokenExpiresAt)+'.';
  })();
  const diagBox='<div class="diag-box '+diag.severity+'"><strong>'+esc(diag.badge)+'</strong><small>'+esc(diag.detail)+'</small>'+(diag.actionHint?'<small class="diag-hint">Saran: '+esc(diag.actionHint)+'</small>':'')+'</div>';
  const whStatus=m.webhookLastAt?' · terakhir '+(m.webhookLastOk?'OK ('+m.webhookLastStatus+')':'gagal ('+(m.webhookLastStatus||m.webhookLastError||'err')+')')+' '+relativeTime(m.webhookLastAt):'';
  const hookLine=m.hasWebhook?'⚡ Webhook ['+(m.webhookFormat||'standard')+'] · '+m.webhookUrl+whStatus:(isHybrid?'Worker VPS memantau via 1 shared /wait':'Konektor Muse memakai /ping + /agent (JSON cepat)');
  return '<article class="panel membercard"><div class="between wrap sp-gap">'+by(m.id,m.role+' · '+p.label)+rtBadge+'</div>'+diagBox+'<small>'+esc(last)+(tokenAge?'<br>'+esc(tokenAge):'')+'<br>'+esc(hookLine)+'</small><div class="actions wrap">'+btn(m.linked?'Kelola koneksi':'Hubungkan akun Muse','connect','soft',m.id)+(m.linked?btn('📋 Panggil di Muse','wakeMuseMember','btn',m.id)+btn('⏰ Jadwal Rutin','museRoutineModal','btn',m.id):'')+btn(m.hasWebhook?'Atur Webhook':'+ Webhook Push','webhookModal','btn',m.id)+btn('Mode Mesin','runtimeModal','textbtn',m.id)+(m.linked?btn('Cek sekarang','checkAgent','textbtn',m.id):'')+'</div></article>';
 }).join('')+'</div>';
 const logPanel=`<section class="panel subpanel sp-mt">
   <div class="between wrap sp-gap">
    <div><h2>📜 Riwayat Pengiriman Webhook Live</h2><small class="sp-muted">Menampilkan hingga 25 pengiriman terakhir dari sesi server berjalan (termasuk retry otomatis untuk error 5xx/jaringan).</small></div>
    ${ownerHook?btn('⚡ Uji Webhook Pemilik','testOwnerWebhook','btn'):''}
   </div>
   ${whLogs.length?'<div class="wh-log-list">'+whLogs.slice(0,12).map(l=>'<div class="wh-log-row"><span class="wh-badge '+(l.ok?'ok':'fail')+'">'+(l.ok?'OK '+l.status:'GAGAL '+(l.status||l.error||'err'))+'</span><div><strong>'+esc(l.targetName)+'</strong> <small>· event <code>'+esc(l.event)+'</code> · format <code>'+esc(l.format)+'</code>'+(l.attempts>1?' · '+l.attempts+'× coba':'')+'</small></div><small>'+l.latencyMs+' ms</small><small>'+esc(relativeTime(l.at))+'</small></div>').join('')+'</div>':'<p class="empty sp-mt-sm">Belum ada pengiriman webhook tercatat di sesi server ini. Atur URL webhook lalu klik Uji kirim.</p>'}
  </section>`;
 return rtBanner+cards+logPanel;
}

const notifKindLabel={review:'Tinjauan',overdue:'Terlambat',due:'Tenggat',token:'Token',drive:'Drive',limit:'Batas pesan'};
function notificationsModal(){
 modal('Pemberitahuan','<div class="notif-list">'+(currentNotes.length?currentNotes.map(n=>'<button class="notif-item" data-op="openNotification" data-id="'+esc(n.id)+'"><span class="notif-kind '+n.kind+'">'+esc(notifKindLabel[n.kind]||'Info')+'</span><span class="notif-body"><strong>'+esc(n.title)+'</strong><small>'+esc(n.detail)+'</small></span></button>').join(''):'<p class="empty">Belum ada pemberitahuan. Tinjauan, tenggat, token, dan Drive akan muncul di sini.</p>')+'</div>');
}

let reviewOnly=false;
function boardRows(){
 const rows=s.tasks.filter(t=>(taskFilter==='all'||(t.kind||'umum')===taskFilter)&&(!taskOwner||t.assignee===taskOwner)&&(!taskRoom||t.room===taskRoom)&&(!taskPriority||(t.priority||'normal')===taskPriority)&&matches(taskQuery,t.title,t.detail,t.output));
 return Object.entries(status).filter(([key])=>!reviewOnly||key==='review').map(([key,label])=>{
  const lane=rows.filter(t=>t.status===key).sort((a,b)=>(a.dueAt??Infinity)-(b.dueAt??Infinity)||Date.parse(b.statusChangedAt||b.created)-Date.parse(a.statusChangedAt||a.created));
  return '<details class="lane '+(key==='review'?'lane-review':'')+'" open><summary><h3><span>'+label+'</span><span class="lane-count">'+lane.length+'</span></h3></summary>'+lane.map(card).join('')+(!lane.length?'<p class="empty">Belum ada tugas.</p>':'')+'</details>';
 }).join('');
}
function board(){
 const options=(name,label,rows,value)=>'<select id="'+name+'" aria-label="'+label+'"><option value="">'+label+'</option>'+opts(rows,value)+'</select>';
 const flow='<div class="flow-strip" aria-label="Alur tahap tugas"><span class="flow-pill">1 · Antrean</span><span>→</span><span class="flow-pill">2 · Dikerjakan</span><span>→</span><span class="flow-pill review-step">3 · Perlu tinjauan</span><span>→</span><span class="flow-pill">4 · Selesai</span><span>· Kartu bergerak mengikuti status &amp; estafet Playbook.</span></div>';
 return flow+'<div class="board-tools"><div class="actions wrap">'+filterBar('filterTask',taskFilter,{all:'Semua jenis',...kinds})+(reviewOnly?btn('Tampilkan semua status','clearReview','btn'):'')+'</div><div class="board-filters"><input type="search" id="task-search" aria-label="Cari tugas" placeholder="Cari judul atau brief tugas" value="'+esc(taskQuery)+'">'+options('taskOwner','Semua pegawai',s.members,taskOwner)+options('taskRoom','Semua grup',s.rooms,taskRoom)+options('taskPriority','Semua prioritas',Object.entries(priorities).map(([id,name])=>({id,name})),taskPriority)+'</div></div><div class="board '+(reviewOnly?'board-review':'')+'" id="board-rows">'+boardRows()+'</div>';
}
function filterBar(op,selected,labels){
 return '<div class="filterbar">'+Object.entries(labels).map(([v,label])=>btn(esc(label),op,'filterbtn '+(selected===v?'selected':''),v)).join('')+'</div>';
}
const fileKind=f=>['image','video','audio'].includes(f.mime.split('/')[0])?f.mime.split('/')[0]:'document';
function collectStudioPosters(roomScope='all'){
 const out=[];
 for(const m of (s.messages||[])){
  if(roomScope!=='all'&&m.room!==roomScope)continue;
  const specs=extractPosterSpecsFromText(m.body||'');
  for(const spec of specs){
   const raw=encodeURIComponent(JSON.stringify(spec));
   out.push({spec,raw,msg:m,task:m.task?s.tasks.find(t=>t.id===m.task):null});
  }
 }
 return out.reverse();
}

function filesPage(){
 const labels={all:'Semua berkas',image:'Gambar & Visual',video:'Video',audio:'Audio',document:'Dokumen'};
 const items=s.messages.filter(m=>m.file&&(libraryRoom==='all'||m.room===libraryRoom)&&(fileFilter==='all'||fileKind(m.file)===fileFilter)).reverse();
 const posters=(fileFilter==='all'||fileFilter==='image')?collectStudioPosters(libraryRoom):[];
 const docs=s.knowledge||[];
 const brain=`<section class="panel sp-mb">
   <div class="panelhead"><div><h2>🧠 Pengetahuan &amp; SOP Studio (Otak Bersama)</h2><p>Menjadi fondasi kualitas seluruh pegawai — sementara eksplorasi kreatif tetap terbuka sesuai konteks kebutuhan.</p></div>${btn(icon('plus')+' Tambah SOP','newKnowledge','soft')}</div>
   <div class="subpanel">${docs.length?'<div class="knowledge-grid">'+docs.map(k=>{
    const scopeName=k.room?(s.rooms.find(r=>r.id===k.room)?.name||'Grup'):'Seluruh studio';
    return '<article class="panel knowledge-card"><div class="between"><strong>'+esc(k.title)+'</strong><span class="tag">'+esc(scopeName)+'</span></div><p>'+esc(k.body)+'</p><div class="actions wrap">'+btn('Edit','editKnowledge','btn',k.id)+btn('Hapus','deleteKnowledge','textbtn danger-text',k.id)+'</div></article>';
   }).join('')+'</div>':'<p class="empty">Simpan panduan gaya bahasa, standar kualitas, daftar harga, atau SOP studio di sini agar semua pegawai selalu selaras.</p>'}</div>
  </section>`;
 const posterGallery=posters.length?`<section class="panel sp-mb">
   <div class="panelhead"><div><h2>🎨 Galeri Poster &amp; Desain Visual Studio (${posters.length})</h2><p>Seluruh poster &amp; media visual yang dibuat pegawai tampil langsung tanpa klik dulu — siap diunduh PNG HD / SVG atau disimpan ke pustaka.</p></div>${btn('🎨 Buat Poster Baru','newPosterModal','primary')}</div>
   <div class="subpanel"><div class="visual-gallery-grid">${posters.map(p=>{
    const svg=renderPosterSvg(p.spec,{compact:true});
    return '<article class="visual-gallery-card"><button type="button" class="visual-gallery-stage" data-op="openPosterPreview" data-id="'+esc(p.raw)+'" aria-label="Review poster '+esc(p.spec.title)+'">'+svg+'</button><div class="visual-gallery-meta"><strong>'+esc(p.spec.title)+'</strong><small>'+esc(author(p.msg.actor))+' · '+esc(relativeTime(p.msg.at))+(p.task?' · '+esc(short(p.task.title,34)):'')+'</small><div class="actions wrap">'+btn('🔍 Review','openPosterPreview','soft',p.raw)+btn('⬇ PNG HD','downloadPosterPng','btn',p.raw)+btn('💾 Simpan PNG','savePosterToFiles','textbtn',p.raw)+'</div></div></article>';
   }).join('')}</div></div>
  </section>`:'';
 return brain+posterGallery+'<section class="panel library"><div class="panelhead"><div><h2>🖼 Pustaka Berkas &amp; Pratinjau Langsung</h2><p>Gambar tampil langsung di galeri — klik kartu mana saja untuk review penuh atau unduh.</p></div><select aria-label="Filter ruang berkas" id="libraryRoom"><option value="all">Semua ruang</option>'+opts(s.rooms,libraryRoom)+'</select></div><div class="subpanel">'+filterBar('filterFiles',fileFilter,labels)+(items.length?'<div class="filegrid">'+items.map(m=>{const f=m.file,k=fileKind(f),ext=esc(f.name.split('.').at(-1).toUpperCase());const cover=k==='image'?'<button class="filecover image has-thumb" data-op="openMedia" data-id="'+esc(f.id)+'" aria-label="Pratinjau gambar '+esc(f.name)+'"><img class="auto-media-img file-thumb-img" data-file-id="'+esc(f.id)+'" alt="'+esc(f.name)+'" loading="lazy"><span class="filecover-ext">🖼 '+ext+'</span></button>':'<button class="filecover '+k+'" data-op="openMedia" data-id="'+esc(f.id)+'"><span>'+ext+'</span></button>';return '<article class="filetile">'+cover+'<div class="filetile-body"><button class="textbtn filetile-title" data-op="openMedia" data-id="'+esc(f.id)+'">'+esc(f.name)+'</button><small>'+esc(author(m.actor))+' · '+sizeLabel(f.size)+' · '+(f.driveId?'Google Drive':(driveInfo?.connected?'Menunggu salinan Drive':'Penyimpanan studio'))+'</small><div class="actions wrap">'+btn('🔍 Review','openMedia','soft',f.id)+(m.task?btn(esc(short(s.tasks.find(t=>t.id===m.task)?.title||'Utas tugas',24)),'taskDetail','textbtn',m.task):'')+'</div></div></article>'}).join('')+'</div>':'<p class="empty">Belum ada berkas untuk pilihan ini. Unggah gambar/dokumen atau klik <strong>Buat Poster Visual</strong> di atas.</p>')+'</div></section>';
}

function agenda(){
 const at=dateOf(selectedDay),weekday=(new Date(at+zone).getUTCDay()+6)%7,monday=at-weekday*dayMs,jobs=s.schedules||[];
 const active=jobs.filter(j=>j.active).sort((a,b)=>a.nextAt-b.nextAt);
 const occurs=(j,d)=>{const gap=(dateOf(d)-dateOf(dayOf(j.nextAt)))/dayMs;return gap===0||(gap>0&&(j.repeat==='daily'||(j.repeat==='weekly'&&gap%7===0)))};
 const planned=active.filter(j=>occurs(j,selectedDay)),done=s.tasks.filter(t=>t.scheduledFor&&dayOf(t.scheduledFor)===selectedDay);
 const rows=planned.map(j=>'<div class="agenda-row"><b>'+wib(j.nextAt,{hour:'2-digit',minute:'2-digit'})+'</b><div><strong>'+esc(j.template.title)+'</strong><small>'+esc(author(j.template.assignee))+' · '+repeats[j.repeat]+'</small></div>'+btn('Atur','showSchedule','btn',j.id)+'</div>');
 return '<div class="workspace"><section class="panel"><div class="panelhead"><h2>'+wib(at,{month:'long',year:'numeric'})+'</h2><div class="actions">'+btn('Sebelumnya','weekPrev','btn')+btn('Berikutnya','weekNext','btn')+'</div></div><div class="subpanel"><div class="week">'+Array.from({length:7},(_,i)=>{const t=monday+i*dayMs,d=dayOf(t);return btn('<small>'+wib(t,{weekday:'short'})+'</small><b>'+wib(t,{day:'numeric'})+'</b>','selectDay','day '+(selectedDay===d?'selected':''),d)}).join('')+'</div><div class="between daytitle"><h3>'+wib(at,{weekday:'long',day:'numeric',month:'long'})+'</h3>'+btn('Hari ini','today','textbtn')+'</div>'+rows.join('')+done.map(card).join('')+(!rows.length&&!done.length?'<p class="empty">Belum ada penugasan pada hari ini.</p>':'')+'</div></section><aside class="panel subpanel"><h2>Jadwal aktif</h2>'+(active.map(j=>'<button class="tinycard" data-op="showSchedule" data-id="'+j.id+'"><strong>'+esc(j.template.title)+'</strong><small>'+wib(j.nextAt,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' WIB · '+repeats[j.repeat]+'</small></button>').join('')||'<p class="empty">Jadwalkan pekerjaan untuk satu kali, harian, atau mingguan.</p>')+'</aside></div>';
}

const roomTabs={chat:'Percakapan',tasks:'Tugas',files:'Berkas',activity:'Aktivitas',info:'Info'};
let activeTab='chat',visibleCount=60,highlightId=null;
// Paging web (tindak lanjut Fase 2, R-8): muat awal capped 100 pesan;
// pesan lama dimuat per halaman lewat tombol "Pesan sebelumnya".
// olderExhausted=true berarti jalan maju sudah membuktikan tidak ada pesan
// yang lebih lama dari yang lokal (di-reset tiap muat ulang penuh).
let olderLoading=false,olderExhausted=false,gapRecovering=false;
const groupMessages=()=>s.messages.filter(m=>m.room===room().id);
const currentDraft=()=>drafts.get(rid)||{};
const short=(value,max=100)=>value.length>max?value.slice(0,max-1)+'…':value;
function groupButton(label,op,glyph,id=''){
 return '<button type="button" data-op="'+op+'" data-id="'+esc(id)+'" class="toolbtn" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(glyph)+'</button>';
}
let readKey='',lastRead={};
function syncReadIndex(){
 const key='ruang-muse.read.v1.live.'+(s.owner||ownerId);
 if(readKey===key)return;
 readKey=key;
 try{lastRead=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{lastRead={}}
 const known=new Set(Object.keys(lastRead));
 for(const r of s.rooms)lastRead[r.id]??=0;
 for(const m of s.messages){if(!known.has(m.room)&&m.kind==='chat')lastRead[m.room]=Math.max(lastRead[m.room]||0,m.id)}
 saveReadIndex();
}
function saveReadIndex(){
 try{
  const saved=JSON.parse(localStorage.getItem(readKey)||'{}')||{};
  for(const id of Object.keys(lastRead))lastRead[id]=Math.max(lastRead[id],Number(saved[id])||0);
  localStorage.setItem(readKey,JSON.stringify(lastRead));
 }catch{}
}
function unreadCounts(){
 const counts=new Map();
 for(const m of s.messages){if(m.actor!=='owner'&&m.kind==='chat'&&m.id>(lastRead[m.room]||0))counts.set(m.room,(counts.get(m.room)||0)+1)}
 return counts;
}
function markRead(feed){
 if(!feed||document.hidden||feed.scrollHeight-feed.scrollTop-feed.clientHeight>36)return;
 const id=feed.dataset.room,last=s.messages.findLast(m=>m.room===id&&m.kind==='chat')?.id||0;
 if(last<=(lastRead[id]||0))return;
 lastRead[id]=last;saveReadIndex();
 document.querySelector('.channel-link.selected .unread')?.remove();
}

function renderRoomMeetingStage(r){
 const mt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);
 if(!mt)return '';
 const awaitingOwner=Boolean(mt.awaitingOwnerBrief);
 const responded=mt.responded||[];
 const turnId=mt.mode==='round-robin'?mt.participants[mt.turnIndex]:null;
 const seats=mt.participants.map(pid=>{
  const done=!awaitingOwner&&responded.includes(pid);
  const isTurn=!awaitingOwner&&(mt.mode==='round-robin'?turnId===pid:!done);
  const cls=awaitingOwner?'seat-wait':done?'seat-done':isTurn?'seat-speaking':'seat-wait';
  const mark=awaitingOwner?'🎯':done?'✓':isTurn?'●':'○';
  return '<button type="button" class="vo-seat '+cls+'" data-op="employeeDesk" data-id="'+esc(pid)+'">'+renderCharacterAvatar(member(pid),{size:'xs'})+'<span class="vo-seat-name">'+esc(author(pid))+'</span><span class="vo-seat-badge">'+mark+'</span></button>';
 }).join('');
 const ownerBanner=awaitingOwner
  ?'<div class="owner-first-banner compact" role="status"><div><strong>🎤 Protokol Owner-First — Tim Siap Menyimak</strong><small>Kirim arahan pembuka Anda di kolom chat di bawah agar seluruh peserta membaca instruksi dulu, atau langsung persilakan tim bicara.</small></div>'+btn('▶ Persilakan Tim Bicara','openMeetingFloor','primary',r.id)+'</div>'
  :(mt.ownerBrief?'<div class="owner-brief-strip"><small><strong>📌 Arahan Pembuka Pemilik:</strong> '+esc(short(mt.ownerBrief,200))+'</small></div>':'');
 const notes=mt.notes||[];
 const wb='<div class="meeting-whiteboard"><div class="between"><strong>Papan Tulis Keputusan ('+notes.length+')</strong>'+btn('+ Catat keputusan','addMeetingNoteModal','textbtn',r.id)+'</div>'+(notes.length?notes.map(n=>'<div class="whiteboard-item"><span>• '+esc(n.text)+'</span>'+btn('→ Jadikan tugas','noteToTask','soft',n.text)+'</div>').join(''):'<small>Catat poin kesepakatan rapat di sini, lalu ubah menjadi tugas dalam 1 klik.</small>')+'</div>';
 return '<section class="meeting-stage-bar" aria-label="Panggung Rapat Virtual"><div class="between wrap"><div><span class="vo-mode-pill">'+(awaitingOwner?'🎤 Menunggu Arahan Pemilik':(mt.mode==='round-robin'?'Mode Giliran':'Mode Serentak')+' · Putaran #'+(mt.round||1))+'</span> <strong class="sp-mt-xs">Rapat: '+esc(mt.topic)+'</strong>'+(mt.agenda?'<small class="sp-block">'+esc(mt.agenda)+'</small>':'')+'</div><div class="actions wrap">'+(awaitingOwner?btn('▶ Persilakan Tim Bicara','openMeetingFloor','primary',r.id):(s.aiEngine?.configured?btn('⚡ Jawabkan Peserta','runAgentMeeting','primary',r.id):btn('📋 Panggil di Muse','wakeMuseMeeting','primary',r.id))+btn('Putaran berikut','nextMeetingRoundModal','soft',r.id)+btn('Panggil peserta','nudgeMeeting','btn',r.id))+btn('Tutup rapat','endMeetingModal','textbtn danger-text',r.id)+'</div></div>'+ownerBanner+'<div class="vo-seats-wrap">'+seats+'</div>'+wb+'</section>';
}

function channelTools(){
 const r=room(),peers=roomPeers(r);
 const roomFiles=groupMessages().filter(m=>m.file).slice(-3).reverse();
 return '<div class="room-summary">'+(r.description?'<p class="room-description">'+esc(r.description)+'</p>':'')+'<div class="info-section"><div class="info-title"><h2>Anggota grup</h2><span>'+peers.length+'</span></div>'+peers.map(m=>{
  const count=s.tasks.filter(t=>t.room===r.id&&t.assignee===m.id&&t.status!=='done').length;
  const p=presenceTier(m);
  return btn('<div class="person">'+av(m.id)+'<div><strong>'+esc(author(m.id))+'</strong><small><span class="presence-dot '+p.tier+' sp-dot-inline"></span>'+esc(p.short)+'</small></div></div><small>'+count+' tugas</small>','employeeDesk','person-row',m.id);
 }).join('')+'</div>'+(roomFiles.length?'<div class="info-section"><h2>Berkas terbaru</h2>'+roomFiles.map(m=>fileCard(m)).join('')+'</div>':'')+'<div class="info-section"><h2>Pengaturan grup</h2>'+btn(icon('team')+' Edit grup','editRoom','quietrow',r.id)+btn('✈️ Diskusi lewat Bot Telegram','telegramModal','quietrow')+btn('Unduh riwayat grup','exportGroup','quietrow',r.id)+btn('Koneksi Muse','connections','quietrow')+(r.id!=='studio'?btn('Hapus grup','deleteRoom','quietrow danger-text',r.id):'')+'</div></div>';
}
function groupList(){
 const unread=unreadCounts();
 modal('Pilih grup','<div class="form">'+s.rooms.map(r=>{
  const last=s.messages.findLast(m=>m.room===r.id&&m.kind==='chat');
  return btn('<span class="group-hash">#</span><span><strong>'+esc(r.name)+(unread.has(r.id)?' · '+unread.get(r.id)+' baru':'')+'</strong><small>'+esc(last?short(last.body,65):r.description||'Belum ada percakapan')+'</small></span>','channel','group-option '+(rid===r.id?'chosen':''),r.id);
 }).join('')+btn('Buat grup','newRoom','soft')+'</div>');
}
function findMessages(){
 modal('Cari pesan dalam grup','<div class="form"><label>Pencarian<input id="chat-search" type="search" placeholder="Pesan, pengirim, atau nama berkas…" autocomplete="off"></label><div id="chat-results" class="search-results"></div></div>');
 searchResults('');document.querySelector('#chat-search')?.focus();
}
function chatStreamMessages(roomMsgs){
 const tasksWithEmployeeChat=new Set(roomMsgs.filter(m=>m.kind==='chat'&&m.task&&m.actor!=='owner').map(m=>m.task));
 return roomMsgs.filter(m=>{
  if(m.kind==='chat'||m.file)return true;
  if(m.kind==='event'&&!m.task&&/^(?:🤫 Mode Hening|▶ Pembahasan diaktifkan)/u.test(m.body||''))return true;
  if(m.kind==='event'&&m.task&&!tasksWithEmployeeChat.has(m.task)&&/^Hasil untuk ditinjau/i.test(m.body||''))return true;
  return false;
 });
}
function searchResults(value){
 const q=value.trim().toLocaleLowerCase('id-ID');
 const rows=chatStreamMessages(groupMessages()).filter(m=>[m.body,author(m.actor),m.actor==='owner'?'Anda':'',m.file?.name].filter(Boolean).join(' ').toLocaleLowerCase('id-ID').includes(q)).reverse();
 const el=document.querySelector('#chat-results');if(!el)return;
 el.innerHTML='<small>'+(q?rows.length+' pesan ditemukan':'Pesan terbaru')+'</small>'+rows.slice(0,40).map(m=>btn('<strong>'+esc(author(m.actor))+'</strong><small>'+esc(wib(Date.parse(m.at),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))+'</small><span>'+esc(short(m.body,140))+'</span>','jumpMessage','search-row',m.id)).join('')+(!rows.length?'<p class="empty">Tidak ada pesan yang cocok.</p>':'')+(rows.length>40?'<small>40 pesan terbaru. Persempit pencarian untuk hasil lainnya.</small>':'');
}
function jumpMessage(id){
 const msg=s.messages.find(m=>m.id===Number(id));if(!msg)return;
 if(dlg.open)dlg.close();rid=msg.room;activeTab='chat';navigate('room');
 const rows=chatStreamMessages(groupMessages());
 visibleCount=Math.max(60,rows.length-rows.findIndex(m=>m.id===msg.id));highlightId=msg.id;draw();
 document.querySelector('#message-'+msg.id)?.scrollIntoView({block:'center',behavior:'instant'});
}
function note(m,lookup,linked){
 const parent=lookup.get(m.replyTo),task=s.tasks.find(t=>t.id===m.task);
 const quote=parent?btn('<strong>'+esc(author(parent.actor))+'</strong><span>'+esc(short(parent.body,115))+'</span>','jumpMessage','quote',parent.id):'';
 const own=m.actor==='owner';
 const related=(linked.get(m.id)||[]).map(t=>btn(icon('board')+'<span>'+esc(t.title)+'</span>','taskDetail','msg-task',t.id)).join('');
 const taskBar=task&&!own
  ?'<div class="chat-task-bar"><span class="tag '+esc(task.status)+'">'+esc(status[task.status]||task.status)+'</span>'+btn(icon('board')+' <span>'+esc(short(task.title,48))+'</span>','taskDetail','msg-task',task.id)+(task.status==='review'?btn('✓ Setujui Hasil','approve','primary',task.id):'')+btn('🔍 Review Tugas','taskDetail','soft',task.id)+'</div>'
  :(task?btn(icon('board')+' '+esc(task.title),'taskDetail','msg-task',task.id):'');
 return '<article class="chat-post '+(own?'by-owner ':'')+(m.id===highlightId?'located':'')+'" id="message-'+m.id+'">'+av(m.actor)+'<div class="post-content"><header><strong>'+esc(own?'Anda':author(m.actor))+'</strong><span class="role-label">'+esc(own?'Pemilik':member(m.actor)?.role||'Pegawai')+'</span><time>'+time(m.at)+'</time></header>'+quote+'<div class="bodycopy">'+renderMarkdown(m.body)+'</div>'+fileCard(m)+(m.mentions||[]).map(id=>'<span class="mention">@'+esc(author(id))+'</span>').join(' ')+taskBar+related+'<div class="post-tools">'+groupButton('Balas pesan','quoteMessage','reply',m.id)+groupButton('Jadikan tugas','messageTask','taskplus',m.id)+groupButton('Hapus pesan','deleteMessage','close',m.id)+'</div></div></article>';
}
function timeline(){
 const messages=chatStreamMessages(groupMessages()),lookup=new Map(messages.map(m=>[m.id,m])),linked=new Map();
 for(const t of s.tasks){if(t.sourceMessage&&t.room===rid)linked.set(t.sourceMessage,[...(linked.get(t.sourceMessage)||[]),t])}
 let date='';
 const rows=messages.slice(-visibleCount).map(m=>{
  const day=dayOf(Date.parse(m.at));const divider=day!==date?'<div class="date-rule"><span>'+esc(day===dayOf(Date.now())?'Hari ini':wib(Date.parse(m.at),{day:'numeric',month:'long',year:'numeric'}))+'</span></div>':'';
  date=day;return divider+note(m,lookup,linked);
 }).join('');
 const pendingHtml=pendingMsgs.filter(p=>p.room===rid).map(p=>'<article class="chat-post by-owner sending">'+av('owner')+'<div class="post-content"><header><strong>Anda</strong><span class="role-label">Pemilik</span><time>Mengirim…</time></header><div class="bodycopy">'+renderMarkdown(p.body)+'</div></div></article>').join('');
 const nowMs=Date.now();
 const workingRoomPeers=members().filter(m=>room().members.includes(m.id)&&m.statusState==='working'&&m.lastSeen&&(nowMs-Date.parse(m.lastSeen))<10*60000);
 const typingSuffix=(()=>{const ls=workingRoomPeers[0]?.lastSeen?Date.parse(workingRoomPeers[0].lastSeen):0;const mins=ls?Math.floor((nowMs-ls)/60000):0;return mins>=4?' (terakhir terlihat '+mins+' mnt lalu)':'';})();
 const typingHtml=workingRoomPeers.length?'<div class="typing-pill" role="status" aria-live="polite"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span><strong>'+esc(workingRoomPeers.map(m=>author(m.id)).slice(0,3).join(', '))+'</strong> '+esc(short(workingRoomPeers[0]?.statusNote||'sedang menyusun jawaban…',64))+esc(typingSuffix)+'</span></div>':'';
 const moreLocal=messages.length>visibleCount;
 // Tombol tetap tampil selama server mungkin menyimpan pesan yang lebih lama
 // (olderExhausted=false) walau semua pesan lokal sudah terungkap — kliknya
 // memuat satu halaman lama dari server (loadOlderMessages), bukan hanya
 // menambah visibleCount.
 return ((moreLocal||!olderExhausted)?btn(olderLoading?'Memuat…':'Pesan sebelumnya','olderMessages','older'):'')+(rows+pendingHtml+typingHtml||'<div class="room-empty">'+icon('room')+'<h3>Mulai percakapan atau Rapat Virtual</h3><p>Klik <strong>Mulai Rapat</strong> untuk memanggil seluruh akun Muse secara teratur, ketik <code>@nama</code>, seret berkas, atau ketik <code>/tugas judul</code>.</p></div>');
}
function editor(r,peers){
 const d=currentDraft(),parent=s.messages.find(m=>m.id===Number(d.replyTo)&&m.room===r.id);
 const activeMt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);
 const awaitingOwner=Boolean(activeMt?.awaitingOwnerBrief);
 const reply=parent?'<div class="reply-draft"><div><b>Membalas '+esc(author(parent.actor))+'</b><small>'+esc(short(parent.body,90))+'</small></div>'+groupButton('Batalkan balasan','cancelQuote','close')+'</div>':'';
 const placeholder=awaitingOwner
  ?'🎤 Rapat Owner-First terbuka — tulis arahan pembuka Anda di sini (seluruh tim menyimak dulu)…'
  :r.quiet
   ?'Mode Hening aktif — cukup sebut nama (tanpa @) untuk bertanya spesifik, atau ketik "lanjutkan diskusi"…'
   :'Tulis pesan di '+esc(r.name)+'… (cukup sebut nama tanpa @, mis. "Raka cek ini" · /stop · /rapat · /poster · /tugas)';
 return '<form id="send" class="chat-editor"><div id="mention-popover" class="mention-popover" hidden></div><div id="chat-target-hint" class="live-target-hint" hidden></div>'+reply+hidden('replyTo',parent?.id||'')+'<textarea name="body" rows="2" maxlength="3500" aria-label="Pesan grup" required placeholder="'+placeholder+'">'+esc(d.body||'')+'</textarea><div class="editor-tools"><div class="line wrap">'+groupButton('Lampirkan berkas','attach','clip')+btn('🎨 Poster','newPosterModal','soft')+btn(r.quiet?'▶ Lanjutkan':'🤫 Heningkan','toggleRoomQuiet',r.quiet?'primary':'btn',r.id)+'<label class="mention-select">'+icon('at')+'<select aria-label="Sebut pegawai" name="mention"><option value="">Sebut pegawai (opsional)</option>'+opts(peers,d.mention)+'</select></label><span class="editor-hint">Nama tanpa @ otomatis tepat sasaran · Ctrl+Enter</span></div><button type="submit" class="send-btn">'+(awaitingOwner?'Kirim Arahan Pembuka ':'Kirim ')+icon('send')+'</button></div></form>';
}
function roomPanel(r){
 if(activeTab==='info')return '<div class="context-list"><div class="info-panel">'+channelTools()+'</div></div>';
 if(activeTab==='tasks'){
  const rows=s.tasks.filter(t=>t.room===r.id);
  return '<div class="context-list"><div class="info-title"><h2>Tugas grup</h2>'+btn('Buat tugas','newTask','soft')+'</div>'+(rows.length?rows.slice().reverse().map(card).join(''):'<p class="empty">Belum ada tugas di grup ini.</p>')+'</div>';
 }
 if(activeTab==='files'){
  const rows=groupMessages().filter(m=>m.file).reverse();
  return '<div class="context-list"><div class="info-title"><h2>Berkas grup</h2>'+btn('Unggah berkas','attach','soft')+'</div>'+(rows.length?rows.map(m=>fileCard(m)).join(''):'<p class="empty">Lampiran dari percakapan dan utas tugas akan muncul di sini.</p>')+'</div>';
 }
 const events=groupMessages().filter(m=>m.kind==='event').reverse();
 return '<div class="context-list"><h2>Aktivitas grup</h2>'+(events.length?events.map(m=>'<div class="activity-item"><span class="activity-icon">'+icon('board')+'</span><div><small>'+esc(author(m.actor))+' · '+esc(relativeTime(m.at))+' · '+esc(wib(Date.parse(m.at),{hour:'2-digit',minute:'2-digit'}))+'</small><p>'+esc(m.body)+'</p>'+(m.task?btn('Lihat tugas','taskDetail','textbtn',m.task):'')+'</div></div>').join(''):'<p class="empty">Perubahan status tugas akan tercatat di sini.</p>')+'</div>';
}
function workspace(){
 const r=room(),peers=roomPeers(r);
 const unread=unreadCounts();
 const openRoomTasks=s.tasks.filter(t=>t.room===r.id&&t.status!=='done');
 const activeMt=(s.meetings||[]).find(m=>m.room===r.id&&m.active);
 const counts={tasks:s.tasks.filter(t=>t.room===r.id).length,files:groupMessages().filter(m=>m.file).length};
 const tabs=Object.entries(roomTabs).map(([key,label])=>'<button data-op="roomTab" data-id="'+key+'" class="room-tab '+(activeTab===key?'selected':'')+'" aria-pressed="'+(activeTab===key)+'">'+label+(counts[key]?'<span>'+counts[key]+'</span>':'')+'</button>').join('');
 const presenceChips=peers.map(m=>{
  const p=presenceTier(m);
  return '<button type="button" class="presence-chip" data-op="employeeDesk" data-id="'+esc(m.id)+'" title="'+esc(p.label+(m.statusNote?' · '+m.statusNote:''))+'">'+renderCharacterAvatar(m,{size:'xs'})+'<span class="presence-dot '+p.tier+'"></span><span>'+esc(author(m.id))+'</span></button>';
 }).join('');
 const roomSidebar=`<aside class="room-sidebar" aria-label="Ruang dan tugas terkait">
   <div><h2>Grup kerja</h2>${s.rooms.map(x=>btn('<span># '+esc(x.name)+'</span>'+(unread.has(x.id)?'<span class="unread">'+unread.get(x.id)+'</span>':''),'channel','room-mini-btn '+(x.id===r.id?'selected':''),x.id)).join('')}</div>
   <div><h2>Tugas di ruang ini (${openRoomTasks.length})</h2>${openRoomTasks.slice(0,5).map(t=>btn('<strong>'+esc(short(t.title,40))+'</strong><small>'+esc(author(t.assignee))+' · '+status[t.status]+'</small>','taskDetail','tinycard',t.id)).join('')||'<small class="empty">Belum ada tugas terbuka.</small>'}${btn('+ Buat tugas di sini','newTask','soft')}</div>
  </aside>`;
 const quietBanner=r.quiet?'<div class="quiet-room-banner" role="status"><div><strong>🤫 Mode Hening Aktif</strong><small>Seluruh pegawai berhenti membahas di grup ini atas perintah Anda (kecuali dipanggil @nama baru atau diberi tugas).</small></div>'+btn('▶ Lanjutkan Diskusi','toggleRoomQuiet','soft',r.id)+'</div>':'';
 const memBadge=(r.memory||[]).length?' ('+(r.memory||[]).length+')':'';
 // R-5: status penantian jujur — @mention pemilik yang belum dibalas di grup ini.
 const waiting=waitingStatus(s,r.id);
 const waitingHtml=waiting.length?'<div class="room-waiting" role="status">'+waiting.map(w=>'<span>⏳ '+esc(w.text)+'</span>').join('')+'</div>':'';
 const roomHead='<header class="room-head"><div class="room-titles"><button type="button" class="group-picker" data-op="groupList">Grup kerja '+icon('chevron')+'</button><h1>'+esc(r.name)+(r.quiet?' <span class="tag review">🤫 Hening</span>':'')+'</h1></div><div class="header-tools">'+btn('🧠 Memori'+memBadge,'roomMemoryModal','btn',r.id)+btn('📝 Buat ringkasan','summaryDraft','btn',r.id)+btn(r.quiet?'▶ Lanjutkan':'🤫 Heningkan','toggleRoomQuiet',r.quiet?'primary':'btn',r.id)+(activeMt?'':btn('Mulai Rapat','startMeetingModal','soft',r.id))+groupButton('Cari pesan dalam grup','messageSearch','search')+groupButton('Informasi grup','roomInfo','info')+'</div></header><div class="room-presence-bar" aria-label="Kehadiran anggota grup">'+presenceChips+'</div>'+waitingHtml;
 return '<div class="room-layout">'+roomSidebar+'<section class="chat-area" id="chat-dropzone">'+roomHead+'<nav aria-label="Tampilan grup" class="room-tabs">'+tabs+'</nav>'+(activeTab==='chat'?quietBanner+renderRoomMeetingStage(r)+'<div class="chat-feed" data-room="'+esc(r.id)+'" id="feed">'+timeline()+'</div>'+editor(r,peers):roomPanel(r))+'</section><aside class="inspector" aria-label="Rincian ruang kerja"><div class="inspector-heading">'+icon('info')+'<b>Detail grup</b></div>'+channelTools()+'</aside></div>';
}

function meetingPage(){
 const now=Date.now();
 const pulse=computeStudioPulse(s,now);
 // S-2: arena rapat dimuat dinamis; sebelum modul tiba tampilkan penanda muat.
 if(!arenaMod){ensureArena();return '<section class="panel"><div><h2>Memuat arena rapat…</h2><small>Modul arena rapat sedang dimuat.</small></div></section>';}
 return arenaMod.renderMeetingArena(s,pulse,now,{camera:arenaCam,roomId:arenaRoomId,recentSpeakers,recentArrivals});
}

let renderedView='';
let flyBack=false; // Gelombang C §6.3: keluar rapat → kamera potong langsung ke tampilan semua (Q8).
function draw(){
 if(!s)return;
 document.body?.classList.remove('immersive-nav-open'); // Ronde L1: drawer rail imersif ikut tertutup bila draw() membangun ulang DOM (navigasi/sinkronisasi penuh).
 const fb=new Map();
 for(const id of recentlyMoved){const b=document.querySelector('.tinycard .card-trigger[data-id="'+id+'"]');if(b)fb.set(id,b.getBoundingClientRect());}
 const currentFocus=document.activeElement;
 const search=['people-search','task-search'].includes(currentFocus?.id)?currentFocus:null;
 const old=document.querySelector('#feed');
 const oldArena=document.querySelector('#arena-feed');
 const nearEnd=!old||old.dataset?.room!==rid||old.scrollHeight-old.scrollTop-old.clientHeight<35;
 const nearArenaEnd=!oldArena||oldArena.scrollHeight-oldArena.scrollTop-oldArena.clientHeight<40;
 const railTop=document.querySelector('.rail')?.scrollTop||0,position=old?.scrollTop,arenaPos=oldArena?.scrollTop;
 const entering=renderedView!==view;
 if(entering)renderedView=view;
 if(!s.rooms.some(r=>r.id===rid))rid=s.rooms[0].id;
 document.title=pageTitle(view,room()?.name);
 syncReadIndex();
 const unread=unreadCounts();
 const activeMeetingCount=(s.meetings||[]).filter(mt=>mt.active).length;
 refreshNotes();
 const nav=(label,key,which,badge=0)=>'<button type="button" class="navbtn '+(view===key?'active':'')+'" data-op="'+key+'" '+(view===key?'aria-current="page"':'')+'>'+icon(which)+'<span>'+label+'</span>'+(badge?'<span class="unread bottom-badge" aria-label="'+badge+' aktif">'+badge+'</span>':'')+'</button>';
 const menu=[['Ringkasan','overview','overview'],['Rapat Virtual','meeting','mic',activeMeetingCount],['Ruang kerja','room','room'],['Tugas','board','board'],['Kalender','agenda','agenda'],['Berkas','files','files'],['Tim','team','team']];
 const integrations=[['Koneksi Muse','connections','connections'],['Google Drive','drive','files']];
 const studioMenu='<nav class="studio-nav" aria-label="Menu studio">'+menu.map(n=>nav(...n)).join('')+'</nav>';
 const groupMenu='<section class="group-section"><div class="between"><h3>Grup kerja</h3>'+groupButton('Buat grup','newRoom','plus')+'</div>'+s.rooms.map(r=>btn(icon('hash')+'<span>'+esc(r.name)+'</span>'+(unread.has(r.id)?'<span class="unread" aria-label="'+unread.get(r.id)+' pesan baru">'+unread.get(r.id)+'</span>':''),'channel','navbtn channel-link '+(view==='room'&&rid===r.id?'selected':''),r.id)).join('')+'</section>';
 const pulse=computeStudioPulse(s);
 const studioSub=pulse.activeCount?pulse.activeCount+' pegawai aktif':members().length+' pegawai siap';
 const accountActions=groupButton('Keluar','logout','out');
 const rail='<aside id="studio-sidebar" class="rail '+(openNav?'open':'')+'"><div class="logo"><span class="mark">m</span>Ruang Muse <span class="studio-crest" aria-hidden="true">'+studioCrestSvg(20)+'</span></div><button data-op="workspaceSettings" class="studio-identity"><span class="studio-tile">'+esc(s.name.slice(0,1).toUpperCase())+'</span><span><strong>'+esc(s.name)+'</strong><small>'+esc(studioSub)+'</small></span>'+icon('settings')+'</button>'+studioMenu+'<button type="button" class="navbtn" data-op="studioSearch">'+icon('search')+'<span>Perintah &amp; cari</span></button>'+groupMenu+'<nav class="service-nav" aria-label="Integrasi"><h3>Integrasi</h3>'+integrations.map(n=>nav(...n)).join('')+'</nav><div class="rail-account">'+by('owner','Pemilik studio')+accountActions+'</div></aside>';
 const bellCount=currentNotes.length;
 const bell='<button type="button" class="bell" data-op="notifications" aria-label="Pemberitahuan'+(bellCount?' · '+bellCount+' baru':'')+'">'+icon('bell')+(bellCount?'<span class="bell-badge" aria-hidden="true">'+(bellCount>99?'99+':bellCount)+'</span>':'')+'</button>';
 const soundBtn=groupButton(isSoundMuted()?'Aktifkan suara notifikasi studio':'Matikan suara notifikasi studio','toggleSound',isSoundMuted()?'mute':'volume');
 const themeBtn=groupButton(theme==='dark'?'Ganti ke Studio Terang':'Ganti ke Studio Malam','toggleTheme',theme==='dark'?'sun':'moon');
 const helpBtn=groupButton('Pintasan keyboard (?)','shortcutsModal','help');
 const rtPill='<span class="rt-pill '+(rtMode==='live'?'live':'')+'" title="'+(rtMode==='live'?'Tersambung via aliran SSE':'Sinkronisasi otomatis aktif')+'"><span class="rt-dot" aria-hidden="true"></span><span>'+(rtMode==='live'?'Tersambung':'Sinkron')+'</span></span>';
 const bar='<header class="bar"><div class="line"><button type="button" class="mobilemenu" aria-label="Navigasi studio" aria-expanded="'+openNav+'" aria-controls="studio-sidebar" data-op="menu">'+icon('menu')+'</button><span class="crumb">'+esc(s.name)+' <span aria-hidden="true">/</span> <b>'+headings[view]+'</b></span></div><div class="bar-tools">'+rtPill+soundBtn+themeBtn+helpBtn+bell+'<button class="studio-search" aria-label="Cari di studio" data-op="studioSearch">'+icon('search')+'<span>Cari di studio</span><kbd>Ctrl K</kbd></button></div></header>';
 const queuedTotal=s.tasks.filter(t=>t.status==='queued').length;
 const actions={board:(queuedTotal?btn('⚡ Eksekusi Antrean ('+queuedTotal+')','smartAssistAll','soft'):'')+btn('🧠 Pecah Target Tim','orchestrateModal','soft')+btn('✨ Auto-Playbook','autoPlaybookModal','btn')+btn('📄 Laporan (.md)','exportBoardReport','btn')+btn(icon('plus')+' Buat tugas','newTask','primary'),agenda:btn(icon('plus')+' Jadwalkan tugas','newSchedule','primary'),files:btn('🎨 Buat Poster Visual','newPosterModal','soft')+btn('Tulis konten','compose','btn')+btn('Unggah berkas','attach','primary'),team:btn('💬 Upgrade Diskusi Tim','selfUpgradeAllDiscussion','soft')+btn('🚀 Deep Upgrade Tim (+5)','selfUpgradeAllDeep','soft')+btn('🧠 Upgrade Skill Tim','selfUpgradeAll','btn')+(members().length<7?btn(icon('plus')+' Tambah pegawai','newMember','primary'):''),connections:'',drive:''};
 const description={board:'Atur penanggung jawab, alur estafet Playbook, brief, dan tinjauan hasil.',agenda:'Penugasan satu kali dan berulang dalam WIB.',files:'Pengetahuan bersama (SOP), bahan analisis, dan hasil produksi dari seluruh ruang.',team:members().length+' pegawai aktif dari 7 tempat.',connections:'Pasangkan akun login Muse (0 API key), atur Jadwal Rutin Single-Wake, Webhook 2-Arah, & pantau diagnostik tim.',drive:'Atur folder untuk hasil kerja dan arsip kegiatan.'};
 const content={overview,meeting:meetingPage,room:workspace,board,agenda,files:filesPage,team:roster,connections,drive:drivePage};
 const heading=['room','overview','meeting'].includes(view)?'':'<header class="heading"><div><h1>'+headings[view]+'</h1><p>'+description[view]+'</p></div><div class="actions wrap">'+actions[view]+'</div></header>';
 const bottom='<nav class="bottomnav" aria-label="Menu utama"'+(openNav?' inert':'')+'>'+[['Ringkasan','overview','overview',0],['Rapat','meeting','mic',activeMeetingCount],['Ruang kerja','room','room',[...unread.values()].reduce((a,b)=>a+b,0)],['Tugas','board','board',0],['Tim','team','team',0]].map(n=>nav(...n)).join('')+'</nav>';
 app.innerHTML='<div class="shell"><button aria-label="Tutup navigasi" class="mobileback '+(openNav?'open':'')+'" data-op="menu"></button>'+rail+'<div class="content"'+(openNav?' inert':'')+'>'+bar+'<main id="konten-utama" class="main '+(view==='room'?'room-main':'')+(entering?' entering':'')+'">'+heading+content[view]()+'</main></div>'+bottom+'</div>';
 for(const [id,o] of fb){const b=document.querySelector('.tinycard .card-trigger[data-id="'+id+'"]');if(!b)continue;const n=b.getBoundingClientRect(),dx=o.left-n.left,dy=o.top-n.top;if(dx||dy){b.style.transform='translate('+dx+'px,'+dy+'px)';requestAnimationFrame(()=>{b.style.transition='transform 300ms ease';b.style.transform='';});}}
 const railElement=document.querySelector('.rail');if(railElement)railElement.scrollTop=railTop;
 if(search){const input=document.querySelector('#'+search.id);if(input){input.focus({preventScroll:true});input.setSelectionRange(search.selectionStart,search.selectionEnd)}}
 const feed=document.querySelector('#feed');if(feed){feed.scrollTop=nearEnd?feed.scrollHeight:position||0;markRead(feed)}
 const arenaFeed=document.querySelector('#arena-feed');if(arenaFeed){arenaFeed.scrollTop=nearArenaEnd?arenaFeed.scrollHeight:arenaPos||0}
 const isoChatFeed=document.querySelector('#iso-chat-feed');if(isoChatFeed)isoChatFeed.scrollTop=isoChatFeed.scrollHeight;
 if(view==='overview'&&showFloor){
  const canvas=document.querySelector('#iso-office-canvas');
  if(canvas){
   // S-5: kantor iso baru dipasang sesudah interaksi pertama (isoInteracted);
   // sebelum itu kanvas dibiarkan kosong dengan tombol "Muat peta kantor".
   if(isoInteracted&&isoMod){
   isoMod.mountIsoOffice(canvas,s,pulse,{
    dark:theme==='dark',
    camMode:isoCamMode,
    ambiance:isoAmbiance,
    dragOrbitMode:isoDragOrbit,
    floorRoom,
    recentSpeakers,
    recentArrivals,
    callbacks:{
     onSelectMember:mid=>{
      isoSelectedMember=mid;isoSideTab='member';saveUiSession();
      resetMobilePaneFromMap();
      patchIsoSidePanel();
     },
     onOpenMember:mid=>{employeeDesk(mid);},
     onSelectZone:z=>{
      if(z==='meeting'){isoSideTab='meeting';patchIsoSidePanel();}
      else if(z==='director'){isoSideTab='tasks';patchIsoSidePanel();}
      else if(z==='server'){
       const aiSt=s.aiEngine?.configured?('Mesin AI '+s.aiEngine.provider+'/'+s.aiEngine.model+' Aktif'):'Mode Akun Muse & Smart-Local';
       const activeCnt=members().filter(m=>presenceTier(m).tier==='active').length;
       flash('🖥 Klaster Rak Server AI 3×42U · '+aiSt+' · '+activeCnt+' pegawai aktif ('+(s.messages||[]).length+' log riwayat).');
      }
      else if(z==='lounge'){isoSideTab='meeting';patchIsoSidePanel();}
     },
     // Gelombang B §3.5: klik rak server (bukan lantai zona) → tab Server.
     onSelectServer:()=>{
      isoSideTab='server';saveUiSession();armServerPing();patchIsoSidePanel();
     },
     onOpenMeeting:()=>{if(isoMod?.flyIsoToMeeting)isoMod.flyIsoToMeeting(()=>{navigate('meeting');draw();});else{navigate('meeting');draw();}}
    }
   });
   }else if(isoInteracted){ensureIso();}
  }
 }else if(isoMod){isoMod.unmountIsoOffice();}
 if(flyBack){flyBack=false;if(view==='overview'&&showFloor)isoMod?.flyIsoFromMeeting?.();}
 if(view==='meeting'){
  const mtCanvas=document.querySelector('#meeting-arena-canvas');
  if(mtCanvas&&boardroomMod){
   boardroomMod.mountMeetingBoardroom(mtCanvas,s,{
    dark:theme==='dark',
    camera:arenaCam,
    roomId:arenaRoomId,
    recentSpeakers,
    callbacks:{onSelectMember:mid=>employeeDesk(mid)}
   });
  }else if(mtCanvas){ensureBoardroom();}
 }else if(boardroomMod){boardroomMod.unmountMeetingBoardroom();}
 hydrateVisibleMedia();
}

// Gelombang B §3.5: versi global + waktu server dari GET /ping publik
// (respons hanya {version, serverTime}). Diambil saat panel Server dibuka +
// tiap 30 dtk selama terbuka; timeout 5 dtk; gagal → snapshot tetap tampil.
async function refreshServerPing(){
 if(!s)return;
 try{
  const c=new AbortController();const to=setTimeout(()=>c.abort(),5000);
  const r=await fetch(endpoint+'/ping',{signal:c.signal});clearTimeout(to);
  const d=await r.json();
  serverPing=Number.isSafeInteger(d?.version)?{version:d.version,serverTime:d.serverTime||'',at:Date.now()}:{error:true,at:Date.now()};
 }catch{serverPing={error:true,at:Date.now()};}
 if(isoSideTab==='server')patchIsoSidePanel();
}
function armServerPing(){
 refreshServerPing();
 clearInterval(serverPingTimer);
 serverPingTimer=setInterval(()=>{if(isoSideTab==='server'&&view==='overview')refreshServerPing();else clearInterval(serverPingTimer);},30000);
}

function patchIsoSidePanel(){
 if(!s||view!=='overview'||!showFloor||!floorMod)return;
 const panel=document.querySelector('#iso-side-panel');
 if(!panel)return;
 const now=Date.now();
 const pulse=computeStudioPulse(s,now);
 const activeForm=document.activeElement?.closest('#floorIntercom, #isoMemberChat');
 const formId=activeForm?.id||'';
 const savedBody=activeForm?.elements?.body?.value||'';
 const savedTarget=activeForm?.elements?.target?.value||'';
 const savedSel=document.activeElement?.selectionStart??savedBody.length;
 panel.innerHTML=floorMod.renderIsoSidePanel(s,pulse,now,{floorRoom,sideTab:isoSideTab,selectedMemberId:isoSelectedMember,nudgeSending:[...nudgeSending],ping:serverPing,lastSyncAt:lastStateAt,rtMode});
 for(const b of (document.querySelectorAll?.('.iso-mobile-av')||[]))b.classList.toggle('active',b.dataset.id===isoSelectedMember);
 const isoChatFeed=document.querySelector('#iso-chat-feed');
 if(isoChatFeed)isoChatFeed.scrollTop=isoChatFeed.scrollHeight;
 if(formId){
  const nf=document.querySelector('#'+formId);
  if(nf){
   if(nf.elements.target&&savedTarget)nf.elements.target.value=savedTarget;
   if(nf.elements.body){
    nf.elements.body.value=savedBody;
    nf.elements.body.focus({preventScroll:true});
    nf.elements.body.setSelectionRange?.(savedSel,savedSel);
   }
  }
 }
 hydrateVisibleMedia();
}

function modal(title,body,wide=false){
 clearPreview();
 if(!dlg.open)lastFocus=(typeof HTMLElement!=='undefined'&&document.activeElement instanceof HTMLElement)?document.activeElement:null;
 dlg.classList?.toggle('dialog-review',!!wide);
 dlg.setAttribute?.('aria-labelledby','dialog-title');
 dlg.innerHTML='<div class="between dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2>'+groupButton('Tutup dialog','close','close')+'</div>'+body;
 if(!dlg.open)dlg.showModal();
 // B2: dialog dipakai ulang antar mode/pegawai — scrollTop lama (mis. 2185
 // sesudah Edit di-scroll) TIDAK BOLEH terbawa ke modal berikutnya.
 dlg.scrollTop=0;
 const heading=dlg.querySelector?.('#dialog-title');
 if(heading){heading.setAttribute('tabindex','-1');heading.focus?.({preventScroll:true})}
}
const field=(label,name,value='',max=140)=>'<label>'+label+'<input name="'+name+'" required maxlength="'+max+'" value="'+esc(value)+'"></label>';
const area=(label,name,value='',max=3500)=>'<label>'+label+'<textarea name="'+name+'" required maxlength="'+max+'" rows="3">'+esc(value)+'</textarea></label>';
const form=(id,body,submit='Simpan')=>'<form id="'+id+'" class="form">'+body+'<p class="error" role="alert"></p><button class="primary">'+submit+'</button></form>';

function ownerEntry(){
 document.title='Masuk · Ruang Muse';
 app.innerHTML='<main id="konten-utama" class="owner-entry"><section class="entry-card"><figure class="entry-scene"><img src="/studio.svg" alt="Ilustrasi studio tim Muse" fetchpriority="high" width="740" height="320"></figure><div class="entry-content"><div class="logo"><span class="mark">m</span>Ruang Muse</div><h1>Masuk ke kantor virtual Anda</h1><p>Pimpin rapat tim Muse, delegasikan tugas berstandar tinggi, dan latih pegawai belajar mandiri dalam satu studio.</p>'+btn('Masuk dengan Google','login','primary')+'<p id="owner-error" role="alert"></p></div></section></main>';
}
function intro(){
 document.title='Bentuk tim Anda · Ruang Muse';
 setup=true;app.innerHTML='<main id="konten-utama" class="main"><div class="logo"><span class="mark">m</span>Ruang Muse</div><section class="panel subpanel sp-center-card"><h1>Bentuk tim Anda</h1>'+form('init',field('Nama studio','name','Studio Muse',60)+'<label>Jumlah pegawai<select name="count">'+[3,4,5,6,7].map(x=>'<option '+(x===5?'selected':'')+'>'+x+'</option>').join('')+'</select></label><p>Peran awal mencakup koordinator, riset, dan produk. Anda dapat menyesuaikan setiap jobdesk.</p>','Buka ruang kerja')+btn('Keluar','logout','textbtn')+'</section></main>';
}

// Modal Ruang Rapat Virtual
function startMeetingModal(roomId=''){
 const r=s.rooms.find(x=>x.id===roomId)||room();
 const peers=roomPeers(r);
 modal('Mulai Rapat Virtual',form('startMeeting','<label>Ruang rapat<select name="room">'+opts(s.rooms,r.id)+'</select></label>'+field('Topik rapat','topic','',140)+'<label>Tujuan rapat (opsional)<input name="goal" maxlength="140" placeholder="Mis. Putuskan 3 prioritas minggu ini"></label><label>Agenda / konteks awal (opsional)<textarea name="agenda" rows="2" maxlength="800" placeholder="Mis. Evaluasi campaign minggu ini &amp; target prioritas Q4"></textarea></label><label>Pola bicara peserta<select name="mode"><option value="simultaneous">Serentak (Standup — semua peserta menjawab 1× secara paralel)</option><option value="round-robin">Giliran (Panel — peserta 1 bicara, lalu peserta 2 menanggapi, dst.)</option></select></label><label class="line"><input type="checkbox" name="ownerFirst" value="1" checked> <strong>Protokol Owner-First:</strong> pegawai duduk menyimak dulu, baru bicara setelah Anda memberi arahan pembuka</label><fieldset class="checks"><legend>Peserta rapat</legend>'+peers.map(m=>'<label><input type="checkbox" name="participants" value="'+esc(m.id)+'" checked> '+esc(m.name)+' · '+esc(m.role)+'</label>').join('')+'</fieldset>','Buka Meja Rapat'));
}
function nextMeetingRoundModal(roomId){
 modal('Putaran Rapat Berikutnya',form('nextMeetingRound',hidden('room',roomId)+area('Pertanyaan lanjutan untuk seluruh peserta','prompt','',800),'Mulai putaran berikutnya'));
}
function addMeetingNoteModal(roomId){
 modal('Catat ke Papan Tulis Rapat',form('addMeetingNote',hidden('room',roomId)+field('Poin keputusan / tindak lanjut','text','',240),'Tambahkan ke Papan Tulis'));
}
function endMeetingModal(roomId){
 const syn=teamExpert?teamExpert.synthesizeMeetingConclusion(s,roomId||rid):null;
 const autoHint=syn?.summary?'<div class="iso-framework-pill sp-mb-sm"><strong>🧠 Kesimpulan rapat disintesis otomatis (templat lokal)</strong><small>Siap disimpan atau sesuaikan seperlunya</small></div>':'';
 modal('Tutup Rapat Virtual?',form('endMeeting',hidden('room',roomId)+autoHint+'<label>Kesimpulan &amp; keputusan penutup rapat<textarea name="summary" rows="4" maxlength="800" placeholder="Rangkuman keputusan utama &amp; langkah tindak lanjut">'+esc(syn?.summary||'')+'</textarea></label>','Simpan Kesimpulan & Selesaikan Rapat'));
}

function renderTaskThreadHtml(taskId){
 const msgs=s.messages.filter(m=>m.task===taskId);
 return msgs.length?msgs.map(m=>'<div class="event"><div class="between"><b>'+esc(author(m.actor))+'</b><small>'+esc(relativeTime(m.at))+'</small></div><div class="bodycopy sp-mt-xs">'+renderMarkdown(m.body)+'</div>'+fileCard(m)+'</div>').join(''):'<p class="empty">Belum ada diskusi pada utas tugas ini.</p>';
}

function details(id,selectedFileId=null){
 const t=s.tasks.find(t=>t.id===id);if(!t)return;
 openTaskId=id;
 const allowed=({queued:['start','handoff'],active:['handoff','review'],review:['approve','reopen','handoff'],done:['reopen']})[t.status];
 const labels={start:'Mulai',handoff:'Serah-terima',review:'Ajukan hasil',approve:'✓ Setujui hasil',reopen:'↺ Minta revisi'};
 const files=taskAttachments(id);
 const previewTarget=files.find(m=>m.file.id===selectedFileId)||files.at(-1)||null;
 const latestDeliverable=s.messages.findLast(m=>m.task===id&&m.actor!=='owner'&&(m.kind==='chat'||/^Hasil untuk ditinjau/i.test(m.body||'')))||null;
 const conc=teamExpert?teamExpert.synthesizeTaskConclusion(s,id):null;
 const pl=t.pipeline;
 const stepper=pl?'<div class="pipeline-stepper" aria-label="Tahap Playbook"><strong>'+esc(pl.name)+':</strong>'+pl.steps.map((st,i)=>'<span class="pipe-step '+(i<pl.stepIndex?'done':i===pl.stepIndex?'current':'')+'">'+(i+1)+'. '+esc(st.title)+' ('+esc(author(st.assignee))+')</span>').join('<span>→</span>')+'</div>':'';
 const canAdvance=pl&&pl.stepIndex<pl.steps.length-1&&t.status!=='done';
 const ageMs=Date.now()-Date.parse(t.statusChangedAt||t.created||Date.now());
 const conclusionCard=conc&&(conc.summary||(conc.stageConclusions||[]).length)
  ?`<section class="conclusion-card" aria-label="Kesimpulan Eksekutif dan Rekomendasi">
     <div class="conclusion-head">
      <span class="conclusion-kicker">🧠 KESIMPULAN EKSEKUTIF &amp; KEPUTUSAN</span>
      ${conc.confidence?'<span class="conclusion-qa">Self-QA '+conc.confidence+'/10</span>':''}
     </div>
     ${conc.summary?'<p class="conclusion-summary">'+esc(conc.summary)+'</p>':''}
     ${(conc.keyPoints||[]).length?'<ul class="conclusion-points">'+conc.keyPoints.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul>':''}
     ${conc.recommendation?'<div class="conclusion-rec"><div><small><strong>Rekomendasi Tindak Lanjut</strong></small><p>'+esc(conc.recommendation)+'</p></div>'+btn('⚡ Jadikan Tugas','conclusionToTask','soft',conc.recommendation.slice(0,120))+'</div>':''}
     ${(conc.stageConclusions||[]).length?'<div class="conclusion-stages"><small><strong>Riwayat Kesimpulan Tahap Estafet:</strong></small>'+conc.stageConclusions.map(sc=>'<div class="conclusion-stage-item"><span class="tag">'+esc(sc.stepTitle||('Tahap '+(sc.stepIndex+1)))+' · '+esc(author(sc.by))+'</span><small>'+esc(sc.summary)+'</small></div>').join('')+'</div>':''}
    </section>`
  :'';
 const leftContent=previewTarget
  ?'<div id="review-file-stage"><p class="empty"><span class="spinner" aria-hidden="true"></span> Memuat pratinjau langsung…</p></div>'
  :latestDeliverable
   ?'<div class="deliverable-banner"><small>Disusun oleh <strong>'+esc(author(latestDeliverable.actor))+'</strong> · '+esc(relativeTime(latestDeliverable.at))+'</small></div><div class="review-doc-body">'+renderMarkdown(latestDeliverable.body)+'</div><details class="setup-guide sp-mt-sm"><summary>Lihat brief asli &amp; standar hasil</summary><div class="sp-mt-sm">'+renderMarkdown(t.detail)+'</div>'+(t.output?'<div class="tip sp-mt-sm"><b>Standar hasil yang diminta</b><div class="sp-mt-xs">'+renderMarkdown(t.output)+'</div></div>':'')+'</details>'
   :'<div class="review-doc-body">'+renderMarkdown(t.detail)+'</div>'+(t.output?'<div class="tip"><b>Standar hasil yang diminta</b><div class="sp-mt-xs">'+renderMarkdown(t.output)+'</div></div>':'');
 const leftPane=`<section class="review-doc-pane" aria-label="Pratinjau dokumen hasil">
   <div class="between wrap">
    <h3>${previewTarget?'Lampiran hasil: '+esc(previewTarget.file.name):latestDeliverable?'Hasil Kerja Pegawai':'Brief &amp; kriteria hasil'}</h3>
    ${files.length>1?'<div class="actions wrap">'+files.map(m=>btn(esc(m.file.name),'previewTaskFile',m.file.id===previewTarget?.file.id?'soft':'btn',id+'|'+m.file.id)).join('')+'</div>':''}
   </div>
   ${leftContent}
  </section>`;
 const rightPane=`<section class="review-meta-pane">
   <div class="line wrap">
    <span class="tag ${t.status}">${status[t.status]}</span>
    <strong>${esc(author(t.assignee))}</strong>
    <small>· ${esc(formatDuration(ageMs))} di tahap ini</small>
    ${taskSeenBadge(t)}
    ${t.hops?'<small>· '+t.hops+'× estafet</small>':''}
   </div>
   <div class="line wrap"><small>Prioritas ${priorities[t.priority||'normal']}</small>${deadline(t)}${t.sourceMessage?btn('Lihat pesan asal','jumpMessage','textbtn',t.sourceMessage):''}</div>
   ${stepper}
   ${conclusionCard}
   ${previewTarget?'<details class="setup-guide"><summary>Lihat brief &amp; standar hasil</summary><div class="sp-mt-sm">'+renderMarkdown(t.detail)+'</div>'+(t.output?'<div class="tip sp-mt-sm"><b>Hasil yang diminta</b><p>'+esc(t.output)+'</p></div>':'')+'</details>':''}
   <div class="review-decision-bar">
    ${t.status==='queued'?(s.aiEngine?.configured?btn('⚡ Jalankan otomatis sekarang','runAgentTask','primary',id):btn('⚡ Kerjakan Kerangka Pakar','smartAssistTask','primary',id)+btn('📋 Panggil di Tab Muse','wakeMuseTask','soft',id)+'<a class="btn" href="https://muse.ai/" target="_blank" rel="noopener noreferrer">Buka Muse ↗</a>'):''}
    ${allowed.map(op=>btn(labels[op],op,op==='approve'?'primary':'btn',id)).join('')}
    ${canAdvance?btn('Estafet tahap berikut →','advanceStep','soft',id):''}
    ${t.status!=='done'?btn('Edit rincian','editTask','textbtn',id):''}
    ${btn('Hapus tugas','deleteTask','textbtn danger-text',id)}
   </div>
   <div class="between"><h3>Utas tugas (langsung)</h3>${btn(icon('clip')+' Lampirkan','attach','btn',id)}</div>
   <div class="thread" id="task-thread-live">${renderTaskThreadHtml(id)}</div>
   ${form('reply',area('Balasan atau catatan tinjauan','body')+'<input type="hidden" name="id" value="'+esc(id)+'">','Kirim balasan')}
  </section>`;

 modal(t.title,'<div class="review-studio">'+leftPane+rightPane+'</div>',true);
 hydrateVisibleMedia();
 if(previewTarget)void loadReviewStage(previewTarget.file);
}

async function loadReviewStage(f){
 const ver=previewVersion;
 const stage=document.querySelector('#review-file-stage');
 if(!stage)return;
 try{
  const url=await resolveCachedFileUrl(f.id);
  if(!dlg.open||ver!==previewVersion)return;
  const html=await buildFilePreviewHtml(f,url);
  if(!dlg.open||ver!==previewVersion)return;
  const dl=new URL(url);dl.searchParams.set('download',f.name);
  const target=document.querySelector('#review-file-stage');
  if(target)target.innerHTML=html+'<div class="actions wrap sp-mt"><a class="btn" href="'+esc(dl.href)+'" download="'+esc(f.name)+'" rel="noreferrer">Unduh berkas</a><small>'+esc(f.mime)+' · '+sizeLabel(f.size)+'</small></div>';
 }catch(e){
  const target=document.querySelector('#review-file-stage');
  if(target)target.innerHTML='<p class="error">'+esc(e.message)+'</p>';
 }
}

function newPosterModal(titleSeed=''){
 const paletteOpts=Object.entries(POSTER_PALETTES).map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v.name)+'</option>').join('');
 const destRoom=view==='files'&&libraryRoom!=='all'?libraryRoom:rid;
 modal('🎨 Studio Poster & Media Visual Instan',form('createPoster','<p>Buat poster, flyer, banner, atau kartu visual beresolusi tinggi yang langsung tampil di kolom chat sekaligus dapat diunduh sebagai <strong>PNG HD (1080p)</strong> atau disimpan ke pustaka Berkas.</p><div class="grid2"><label>Ruang tujuan<select name="room">'+opts(s.rooms,destRoom)+'</select></label><label>Format rasio<select name="aspect"><option value="portrait">Portrait IG / Flyer (4:5 · 1080×1350)</option><option value="square">Square Feed / Carousel (1:1 · 1080×1080)</option><option value="landscape">Banner / Presentasi (16:9 · 1200×675)</option></select></label></div><label>Tema &amp; nuansa warna<select name="palette">'+paletteOpts+'</select></label><div class="grid2">'+field('Label atas (kicker)','kicker','KAMPANYE EKSKLUSIF',48)+field('Badge aksen (opsional)','badge','TERBARU',28)+'</div>'+field('Judul utama poster','title',titleSeed,96)+'<label>Subjudul / pesan inti<textarea name="subtitle" rows="2" maxlength="180" placeholder="Jelaskan nilai utama atau penawaran dalam 1–2 kalimat tajam"></textarea></label><label>Poin sorotan utama (1 baris per poin, maks 4)<textarea name="bullets" rows="3" maxlength="320" placeholder="Kualitas eksekutif siap publikasi\nDesain proporsional & tajam di semua layar\nSiap diunduh PNG HD & SVG"></textarea></label><div class="grid2"><label>Tombol ajakan / CTA<input name="cta" maxlength="44" value="Pelajari &amp; Mulai Sekarang →"></label><label>Catatan kaki / brand<input name="footer" maxlength="70" value="'+esc(s.name||'Ruang Muse Studio')+'"></label></div><label class="line"><input type="checkbox" name="alsoSavePng" value="1" checked> Simpan otomatis salinan gambar <strong>.PNG HD</strong> ke Pustaka Berkas</label>','🎨 Terbitkan ke Chat & Galeri'),true);
}

function decodePosterSpecPayload(raw){
 try{return normalizePosterSpec(JSON.parse(decodeURIComponent(raw||'')))}catch{return null}
}

function posterFileSlug(spec){
 return (spec.title||'poster-studio').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,48)||'poster-studio';
}

function openPlaybooks(){
 const list=s.playbooks||[];
 modal('Playbook estafet otomatis','<div class="form"><p>Rancang alur kerja berantai lintas pegawai secara <strong>otomatis dari 1 kalimat tujuan</strong> atau manual. Saat pegawai tahap 1 selesai, tugas otomatis diestafetkan ke tahap berikutnya hingga tahap akhir masuk tinjauan Anda.</p><div class="actions wrap">'+btn('✨ Buatkan Playbook Otomatis','autoPlaybookModal','primary')+btn(icon('plus')+' Susun manual','newPlaybook','soft')+'</div>'+(list.length?list.map(pb=>{
  const chain=pb.steps.map((st,i)=>(i+1)+'. '+st.title+' ('+author(st.assignee)+')').join(' → ');
  return '<article class="panel subpanel"><div class="between wrap"><strong>'+esc(pb.name)+'</strong><span class="tag">'+pb.steps.length+' tahap</span></div>'+(pb.description?'<small class="sp-block sp-mt-xs">'+esc(pb.description)+'</small>':'')+'<p class="sp-pb-chain">'+esc(chain)+'</p><div class="actions wrap">'+btn('Jalankan Playbook →','runPlaybookModal','primary',pb.id)+btn('Hapus','deletePlaybook','textbtn danger-text',pb.id)+'</div></article>';
 }).join(''):'<p class="empty">Belum ada Playbook. Klik <strong>Buatkan Playbook Otomatis</strong> di atas untuk langsung menyusun alur estafet sesuai anggota tim Anda.</p>')+'</div>');
}
function autoPlaybookModal(){
 const blueprintCards=(teamExpert?teamExpert.PLAYBOOK_BLUEPRINTS:[]).map(bp=>'<button type="button" class="arena-preset-card" data-op="quickAutoPlaybook" data-id="'+bp.id+'"><strong>'+esc(bp.name)+'</strong><small>'+esc(bp.description)+'</small></button>').join('');
 modal('✨ Generator Playbook Otomatis','<div class="form">'+form('generatePlaybook','<p>Tulis tujuan bisnis atau pekerjaan Anda dalam <strong>1 kalimat santai</strong> — sistem akan otomatis memecahnya menjadi tahap berantai dan memilih pegawai paling cocok sesuai peran &amp; skill.</p>'+area('Tujuan / alur yang ingin dibuatkan Playbook','goal','',400)+'<label>Ruang kerja<select name="room">'+opts(s.rooms,rid)+'</select></label><label class="line"><input type="checkbox" name="runNow" value="1" checked> Langsung jalankan Tahap 1 sekarang (otomatis masuk papan &amp; memanggil pegawai)</label>','✨ Buat Playbook Otomatis')+'<h3>Atau pilih 1-Klik Blueprint Siap Pakai</h3><div class="arena-presets-grid">'+blueprintCards+'</div></div>',true);
}
function orchestrateModal(prefill=''){
 modal('🧠 Orkestrator Target Lintas-Spesialis',form('orchestrateGoal','<p>Tulis <strong>1 target besar</strong> Anda — Koordinator akan otomatis memecahnya secara <strong>MECE</strong> menjadi <strong>2–4 tugas paralel</strong> untuk spesialis paling relevan (Riset, Produk/Konten, Engineering, Growth, atau Operasional) lengkap dengan brief tajam &amp; kriteria hasil.</p>'+area('Target atau proyek yang ingin dibagi ke tim','goal',prefill,400)+'<div class="field-grid"><label>Ruang kerja<select name="room">'+opts(s.rooms,rid)+'</select></label><label>Prioritas<select name="priority"><option value="normal">Normal</option><option value="high">Tinggi</option><option value="low">Rendah</option></select></label></div>','🧠 Pecah & Delegasikan ke Tim Sekarang'));
}
function newPlaybookModal(){
 const mList=members();
 const stepBlock=(idx,defTitle,defMember)=>`<fieldset class="profile-section"><legend>Tahap ${idx+1}</legend><div class="field-grid"><label>Judul tahap<input name="s_title_${idx}" maxlength="100" value="${esc(defTitle)}" ${idx<2?'required':''} placeholder="Mis. Riset sumber"></label><label>Penanggung jawab<select name="s_assignee_${idx}">${opts(mList,defMember)}</select></label></div><label>Instruksi tahap<textarea name="s_detail_${idx}" rows="2" maxlength="1500" placeholder="Apa yang harus dilakukan pada tahap ini"></textarea></label><label>Standar hasil (opsional)<input name="s_output_${idx}" maxlength="500" placeholder="Mis. Ringkasan Markdown + daftar tautan"></label></fieldset>`;
 modal('Buat Playbook estafet',form('playbook',field('Nama Playbook','name','Produksi Konten End-to-End',80)+'<label>Deskripsi singkat<input name="description" maxlength="280" placeholder="Riset topik, tulis draf, lalu audit QA otomatis"></label><label>Ruang kerja<select name="room">'+opts(s.rooms,rid)+'</select></label>'+stepBlock(0,'Riset & bahan',mList[1]?.id||mList[0]?.id)+stepBlock(1,'Penyusunan draf',mList[2]?.id||mList[0]?.id)+stepBlock(2,'Audit QA & finalisasi (opsional)',mList[4]?.id||mList[0]?.id),'Simpan Playbook'));
}
function runPlaybookModal(id){
 const pb=(s.playbooks||[]).find(p=>p.id===id);if(!pb)return;
 modal('Jalankan: '+pb.name,form('runPlaybook',hidden('id',pb.id)+'<p class="tip">'+esc(pb.steps.map((st,i)=>(i+1)+'. '+st.title+' ('+author(st.assignee)+')').join(' → '))+'</p>'+field('Topik / proyek','topic','',120)+'<label>Konteks tambahan (opsional)<textarea name="context" rows="3" maxlength="2000" placeholder="Target audiens, referensi, atau catatan penting untuk seluruh tahap"></textarea></label>'+planningFields(null,false),'Jalankan estafet sekarang'));
}
function knowledgeModal(id=''){
 const k=(s.knowledge||[]).find(x=>x.id===id);
 modal(k?'Edit Pengetahuan Studio':'Tambah Pengetahuan / SOP Studio',form('knowledge',(k?hidden('id',k.id):'')+field('Judul panduan / SOP','title',k?.title||'',100)+'<label>Cakupan<select name="room"><option value="">Seluruh studio (semua pegawai)</option>'+opts(s.rooms,k?.room||'')+'</select></label>'+area('Isi panduan / pengetahuan (dibaca otomatis oleh tim)','body',k?.body||'',2400),'Simpan pengetahuan'));
}

function connect(id){
 const m=member(id);
 const diag=connectionDiagnosis(m);
 modal('Hubungkan '+m.name,'<div class="form"><div class="diag-box '+diag.severity+'"><strong>Status: '+esc(diag.badge)+'</strong><small>'+esc(diag.detail)+(diag.actionHint?' '+esc(diag.actionHint):'')+'</small></div><p>Pasangkan akun login <strong>muse.ai</strong> untuk <strong>'+esc(m.name)+'</strong> tanpa perlu API key — cukup 2 langkah: (1) pasang konektor v1.8.1 + token, lalu (2) aktifkan Jadwal Rutin Single-Wake.</p><p class="tip">'+esc(m.linked?'Penerbitan token baru langsung membatalkan token lama.':'Terbitkan token khusus pegawai ini (berlaku 90 hari), lalu tempel ke Secure Credentials Store akun Muse-nya.')+'</p><div class="actions wrap">'+btn(m.linked?'Ganti token':'Terbitkan token','issue','primary',id)+(m.linked?btn('⏰ Prompt Jadwal Rutin','museRoutineModal','soft',id)+btn('📋 Panggil di Muse','wakeMuseMember','btn',id):'')+'</div>'+(m.linked?'<p>Spesifikasi <a href="'+endpoint+'/openapi.json" target="_blank" rel="noreferrer">OpenAPI 1.8.1 (Ramah-Muse)</a> memakai endpoint JSON stabil + protokol <strong>1× Bangun Tuntas</strong> agar akun Muse langsung menuntaskan tugas tanpa macet di Pending.</p><div class="actions wrap">'+btn('Instruksi Konektor v1.8.1','briefConnector','btn',id)+btn('Atur Webhook Push','webhookModal','btn',id)+btn('Mode Mesin (Opsional)','runtimeModal','btn',id)+btn('Cabut akses','revoke','btn danger',id)+'</div>':'')+'</div>');
}
function museRoutineModal(memberId=''){
 const mList=members();
 const selected=member(memberId)||mList[0]||null;
 const promptText=buildMuseRoutinePrompt(selected,endpoint);
 modal('⏰ Jadwal Rutin & Anti-Pending Akun Login Muse','<div class="form"><p>Karena <strong>muse.ai</strong> memakai konsep login (tanpa API key), akun Muse akan tidur saat tab tidak dibuka. Tempelkan prompt di bawah <strong>1 kali saja</strong> di tiap akun Muse agar pegawai bangun berkala dan menyelesaikan tugas <strong>tuntas dalam 1 sesi (Single-Wake)</strong>.</p><label>Pilih akun pegawai<select id="routineMemberPicker">'+opts(mList,selected?.id||'')+'</select></label><label>Prompt Jadwal Rutin Siap-Tempel (Single-Wake)<textarea id="routinetext" readonly rows="7">'+esc(promptText)+'</textarea></label><div class="actions wrap">'+btn('📋 Salin Prompt Jadwal Rutin','copyRoutine','primary')+'<a class="btn" href="https://muse.ai/" target="_blank" rel="noopener noreferrer">Buka Muse ↗</a></div><div class="diag-box ok"><strong>Checklist 3 Penyebab Akun Muse Sering Pending</strong><small class="sp-block">1. <strong>Belum ada Jadwal Rutin:</strong> tempel prompt di atas agar akun Muse cek <code>/ping</code> tiap 5–15 menit.<br>2. <strong>Tertahan "Ask before acting":</strong> di pengaturan konektor Ruang Muse pada akun Muse, izinkan tool berjalan otomatis tanpa menunggu klik Approve.<br>3. <strong>Ingin respon detik ini juga:</strong> klik tombol <strong>📋 Panggil di Tab Muse</strong> pada kartu tugas, Review Studio, Meja Pegawai, atau Arena Rapat 2.5D lalu tempel di tab Muse-nya.</small></div></div>');
}
function runtimeModal(id){
 const m=member(id);if(!m)return;
 const curMode=m.runtime==='hybrid'?'hybrid':'muse';
 const curProv=m.aiProvider||'auto';
 modal('Mode Mesin · '+m.name,form('setRuntime',hidden('id',id)+
  '<p>Pilih bagaimana <strong>'+esc(m.name)+'</strong> dijalankan. API key LLM <strong>tidak pernah disimpan di browser atau database</strong> — cukup taruh 1 API key di file <code>worker.env</code> pada VPS Anda.</p>'+
  '<label>Mode eksekusi<select name="runtime">'+Object.entries(teamExpert?teamExpert.runtimeModes:{}).map(([k,v])=>'<option value="'+k+'" '+(curMode===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'+
  '<div class="field-grid"><label>Provider LLM (untuk Mode Hybrid)<select name="aiProvider">'+Object.entries(teamExpert?teamExpert.aiProviders:{}).map(([k,v])=>'<option value="'+k+'" '+(curProv===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'+
  '<label>Model khusus (opsional)<input name="aiModel" maxlength="80" value="'+esc(m.aiModel||'')+'" placeholder="Kosong = ikut default VPS (mis. gemini-2.5-flash)"></label></div>'+
  '<label class="line"><input type="checkbox" name="autoRespond" value="1" '+(m.autoRespond!==false?'checked':'')+'> Aktifkan respon otomatis (Rapat Virtual, @mention, &amp; tugas antrean)</label>'+
  '<p class="tip">Jika mode diganti ke <strong>AI Langsung (Hybrid)</strong>, pastikan token '+esc(m.name)+' sudah dimasukkan ke <code>MUSE_EMPLOYEE_TOKENS</code> di VPS. Perubahan provider/model/jeda di sini langsung berlaku tanpa restart worker!</p>','Simpan Mode Mesin'));
}
function hybridGuideModal(){
 const envSnippet=`# Simpan di /etc/ruang-kerja-virtual/worker.env (chmod 600)\nMUSE_ENDPOINT=${endpoint}\n\n# Cukup 1 API key untuk menghidupkan hingga 7 pegawai!\nAI_PROVIDER=gemini\nGEMINI_API_KEY=ISI_API_KEY_ANDA_DI_SINI\nAI_MODEL=gemini-2.5-flash\n\n# Tempel token pegawai yang ingin dijalankan di VPS (pisah koma)\nMUSE_EMPLOYEE_TOKENS=muse.<owner>.<id1>.<hex>,muse.<owner>.<id2>.<hex>\n\n# Pengaman biaya otomatis\nMAX_DAILY_LLM_CALLS=300\nMAX_OUTPUT_TOKENS=1400`;
 const runCmd=`# 1. Uji koneksi token & API key (tanpa mengirim pesan)\nnode --env-file=/etc/ruang-kerja-virtual/worker.env scripts/ai-worker.mjs --check\n\n# 2. Jalankan 24/7 lewat systemd (unit siap pakai di deploy/)\nsudo cp deploy/ruang-kerja-virtual-worker.service /etc/systemd/system/\nsudo systemctl daemon-reload && sudo systemctl enable --now ruang-kerja-virtual-worker`;
 modal('Worker AI Langsung (Mode Hybrid VPS)','<div class="form"><p>Gunakan worker Node.js bawaan (tanpa paket npm tambahan, hemat RAM ~40 MB) di VPS <code>studio.example.com</code> agar pegawai yang akun Muse-nya sering tidak menjawab selalu <strong>online 24/7</strong> dan menjawab Rapat Virtual dalam <strong>2–5 detik</strong>.</p><p><strong>Keunggulan Hybrid:</strong> Semua pegawai di studio yang sama berbagi <strong>1 koneksi <code>/wait</code></strong> (patuh batas A-01), mendukung Gemini / OpenAI / OpenRouter / Anthropic / Ollama, dan API key tetap aman di server VPS.</p><label>1. Contoh isi <code>worker.env</code><textarea id="pairtext" readonly rows="10">'+esc(envSnippet)+'</textarea></label>'+btn('Salin templat worker.env','copy','soft')+'<label>2. Perintah uji &amp; aktifkan di VPS</label><pre class="md-pre"><code>'+esc(runCmd)+'</code></pre></div>');
}
function webhookModal(id){
 const m=member(id);if(!m)return;
 const currentEvents=m.webhookEvents||['mention','meeting','task','handoff','message','reopen'];
 const curFmt=m.webhookFormat||'standard';
 // A-04: saat mengedit webhook lama, default pertahankan secret (keepSecret=true) kecuali user mencentang rotasi.
 const rotateCheck=m.hasWebhook?'<label class="line"><input type="checkbox" name="rotateSecret" value="1"> Buat ulang (rotasi) secret HMAC baru</label>':'';
 modal('Webhook Push · '+m.name,form('setWebhook',hidden('id',id)+hidden('hadWebhook',m.hasWebhook?'1':'0')+'<p>Ketika <strong>@'+esc(author(id))+'</strong> disebut, dipanggil rapat, atau diberi tugas, server mendorong HTTP POST bertanda tangan <code>X-Muse-Signature</code> + <code>X-Muse-Timestamp</code> (retry otomatis 1× bila 5xx/timeout) lengkap dengan konteks rapat &amp; tugas.</p><label>URL Webhook (domain HTTPS publik, port 443)<input name="url" type="url" value="'+esc(m.webhookUrl||'')+'" placeholder="https://n8n.domain-anda.com/webhook/muse"></label><label>Format payload<select name="format">'+Object.entries(webhookFormatLabels).map(([k,lbl])=>'<option value="'+k+'" '+(curFmt===k?'selected':'')+'>'+esc(lbl)+'</option>').join('')+'</select></label><fieldset class="checks"><legend>Pemicu bangun otomatis</legend>'+Object.entries(webhookEventLabels).map(([k,lbl])=>'<label><input type="checkbox" name="events" value="'+k+'" '+(currentEvents.includes(k)?'checked':'')+'> '+esc(lbl)+'</label>').join('')+'</fieldset>'+rotateCheck+'<p class="tip">Dilindungi cek DNS anti-SSRF pada setiap percobaan, <code>redirect: error</code>, dan <strong>Loop Guard</strong> (maks. 12 pemicu agen-ke-agen/menit/grup).</p>','Simpan Webhook')+(m.hasWebhook?'<div class="actions wrap sp-mt">'+btn('⚡ Uji kirim Webhook sekarang','testWebhook','soft',id)+'</div>':''));
}
function ownerWebhookModal(){
 const cur=s.ownerWebhook?.url||'';
 const curFmt=s.ownerWebhook?.format||'standard';
 const rotateCheck=cur?'<label class="line"><input type="checkbox" name="rotateSecret" value="1"> Buat ulang (rotasi) secret HMAC baru</label>':'';
 modal('Webhook Notifikasi Pemilik',form('setOwnerWebhook',hidden('hadWebhook',cur?'1':'0')+'<p>Terima notifikasi langsung ke <strong>Discord, Slack, Telegram Bot (via n8n/Make), atau WhatsApp Gateway</strong> saat pegawai mengajukan hasil atau mengirim pesan. Kosongkan URL untuk mematikan.</p><label>URL Webhook Notifikasi (domain HTTPS publik, port 443)<input name="url" type="url" value="'+esc(cur)+'" placeholder="https://discord.com/api/webhooks/... atau https://hooks.slack.com/..."></label><label>Format payload<select name="format">'+Object.entries(webhookFormatLabels).map(([k,lbl])=>'<option value="'+k+'" '+(curFmt===k?'selected':'')+'>'+esc(lbl)+'</option>').join('')+'</select></label>'+rotateCheck,'Simpan Webhook Pemilik')+(cur?'<div class="actions wrap sp-mt">'+btn('⚡ Uji kirim notifikasi','testOwnerWebhook','soft')+'</div>':''));
}
function inboundWebhookModal(freshToken=''){
 const active=s.inboundWebhook?.configured;
 const inUrl=endpoint+'/inbound';
 const sampleTok=freshToken||'musein.<owner>.<secret64>';
 const curlMsg=`curl -X POST "${inUrl}" \\\n  -H "Authorization: Bearer ${sampleTok}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"message","room":"studio","source":"Telegram","body":"@Raka tolong rangkum tren minggu ini"}'`;
 const curlTask=`curl -X POST "${inUrl}" \\\n  -H "Authorization: Bearer ${sampleTok}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"task","room":"studio","assignee":"Raka","title":"Riset lead baru","detail":"Analisis prospek masuk dari form website","priority":"high"}'`;
 const tokBox=freshToken?'<div class="diag-box ok"><strong>Token Inbound Webhook Baru (tampil sekali — simpan sekarang!):</strong><input id="pairtoken" readonly value="'+esc(freshToken)+'">'+btn('Salin token Inbound','copyToken','primary')+'</div>':'';
 modal('📥 Inbound Webhook (Terima Perintah Eksternal)','<div class="form"><p>Buka jalur <strong>2-arah</strong> agar <strong>Telegram Bot, WhatsApp Gateway, Google Form, n8n, Make, atau Zapier</strong> dapat langsung mengirim pesan, membuat tugas (cukup pakai nama pegawai!), memulai Rapat Virtual, atau menjalankan Playbook di Ruang Muse.</p>'+tokBox+'<p><strong>Endpoint:</strong> <code>POST '+esc(inUrl)+'</code> · Status: <strong>'+(active?'Aktif':'Belum aktif')+'</strong>'+(s.inboundWebhook?.createdAt?' (dibuat '+esc(safeDate(s.inboundWebhook.createdAt))+')':'')+' · Dilindungi hash SHA-256 &amp; rate limit 30 req/menit.</p><div class="actions wrap">'+btn(active?'Rotasi token Inbound baru':'Aktifkan & Terbitkan Token Inbound','enableInboundWebhook','primary')+(active?btn('Cabut / Matikan Inbound','disableInboundWebhook','btn danger'):'')+'</div><label>Contoh 1 — Kirim pesan + @mention dari Telegram / WhatsApp / n8n</label><pre class="md-pre"><code>'+esc(curlMsg)+'</code></pre><label>Contoh 2 — Buat tugas otomatis dari Form / CRM (bisa juga type: startMeeting / runPlaybook)</label><pre class="md-pre"><code>'+esc(curlTask)+'</code></pre></div>');
}
function telegramModal(setupInfo=null,healthInfo=null){
 const tg=s.telegram||{configured:false,enabled:false,botUsername:'',allowedChatIds:[],defaultRoom:'studio',mirrorMode:'all',webhookActive:false,commandsSynced:false,pairingCode:''};
 const botUser=setupInfo?.botUsername||tg.botUsername||'';
 const pairCode=setupInfo?.pairingCode||tg.pairingCode||'';
 const whActive=setupInfo?setupInfo.webhookActive:tg.webhookActive;
 const cmdOk=setupInfo?setupInfo.commandsSynced:tg.commandsSynced;
 const curMirror=setupInfo?.mirrorMode||tg.mirrorMode||'all';
 const whErr=setupInfo?.webhookError||healthInfo?.webhookInfo?.lastError||'';
 const chatCount=(tg.allowedChatIds||[]).length;
 const healthLine=healthInfo?.webhookInfo
  ?'<br>Diagnostik Live: <strong>'+(healthInfo.webhookInfo.url?'Webhook aktif':'Belum terpasang')+'</strong> · Antrean pending: <strong>'+healthInfo.webhookInfo.pendingCount+'</strong>'+(healthInfo.webhookInfo.lastError?' · Error terakhir: '+esc(healthInfo.webhookInfo.lastError):' · Sehat (0 error)')
  :'';
 const statusBanner=tg.configured
  ?'<div class="diag-box '+(whErr?'warn':'ok')+'"><strong>✈️ Bot Telegram Pro '+(botUser?'@'+esc(botUser):'Terhubung')+' · '+(tg.enabled?'Aktif':'Dijeda')+'</strong><small class="sp-block">Webhook 2-arah: <strong>'+(whActive?'Aktif (pesan, tombol 1-tap, &amp; media penuh)':'Manual / Bridge VPS')+'</strong> · Menu perintah "/": <strong>'+(cmdOk?'Tersinkron':'Siap sinkron')+'</strong> · Chat terotorisasi: <strong>'+chatCount+'</strong>'+(pairCode?' · Kode tautkan: <code>/pair '+esc(pairCode)+'</code>':'')+(whErr?'<br>Catatan webhook: '+esc(whErr):'')+healthLine+'</small></div>'
  :'<div class="diag-box"><strong>✈️ Jalur Diskusi &amp; Media 2-Arah Penuh via Bot Telegram (30 Detik)</strong><small class="sp-block">Kirim &amp; terima <strong>foto, video, pesan suara (voice note), poster vektor (.svg), &amp; dokumen hasil kerja</strong> langsung di Telegram! Pimpin Rapat Owner-First, panggil pegawai tanpa <code>@</code>, <strong>swipe-reply</strong> pesan mereka, dan setujui hasil dengan <strong>tombol 1-tap</strong>.</small></div>';
 const cmdGuide=`/menu               — Dasbor tombol 1-tap (Rapat, Review, Berkas, Ruang, Hening)\n/rapat <topik>      — Buka Rapat Owner-First (Anda bicara pembuka dulu)\n/mulai · /putaran   — Persilakan tim bicara / lanjut putaran berikutnya\n/catat · /tutup     — Catat keputusan papan tulis / tutup & rangkum rapat\n/tugas <nama> <isi> — Tugaskan pekerjaan (otomatis pilih spesialis)\n/tinjau · /setujui  — Review hasil kerja & setujui/revisi langsung 1-tap\n/proyek <target>    — Pecah 1 target besar jadi 2–4 tugas paralel (MECE)\n/poster <konsep>    — Terbitkan poster & langsung kirim file .svg ke Telegram\n/berkas             — Pilih & kirim ulang foto/video/suara/dokumen ke Telegram\n/upgrade [deep]     — Upgrade kecerdasan diskusi & skill seluruh tim\n/memori [aturan]    — Lihat atau simpan memori permanen grup\n/stop · /lanjut     — Aktifkan / matikan Mode Hening grup\n/ruang · /tim       — Pilih grup kerja (1-tap) / lihat roster & level tim\nKirim Media / Voice — Foto, video, suara, & dokumen otomatis disimpan & dibaca AI!`;
 const tokenLabel=tg.configured?'Token Bot Telegram dari @BotFather (kosongkan jika tidak diganti)':'Token Bot Telegram dari @BotFather';
 const mirrorOpts=[
  ['all','Lengkap — cerminkan seluruh balasan, rapat, & hasil tugas (Rekomendasi)'],
  ['focused','Fokus — hanya balasan langsung, rapat aktif, & hasil siap review'],
  ['compact','Ringkas HP — potong naskah panjang agar cepat dibaca di smartphone']
 ].map(([v,lbl])=>'<option value="'+v+'" '+(curMirror===v?'selected':'')+'>'+esc(lbl)+'</option>').join('');
 modal('✈️ Bot Telegram Pro · Diskusi 2-Arah',
  '<div class="form">'+statusBanner+
  form('setTelegramBot',
   '<label>'+tokenLabel+'<input name="botToken" type="password" autocomplete="new-password" '+(tg.configured?'':'required ')+'placeholder="Contoh: <BOT_ID>:<TOKEN_DARI_BOTFATHER>"></label>'+
   '<div class="field-grid"><label>Chat ID Telegram Pemilik (opsional — otomatis lewat /pair)<input name="allowedChatIds" value="'+esc((tg.allowedChatIds||[]).join(', '))+'" placeholder="Kosongkan dulu lalu kirim /pair di chat bot"></label>'+
   '<label>Grup diskusi default<select name="defaultRoom">'+opts(s.rooms,tg.defaultRoom||'studio')+'</select></label></div>'+
   '<label>Mode cerminan balasan tim ke Telegram<select name="mirrorMode">'+mirrorOpts+'</select></label>'+
   '<label class="line"><input type="checkbox" name="registerWebhook" value="1" checked> Daftarkan Webhook &amp; Menu Perintah "/" otomatis ke server Ruang Muse</label>'+
   '<label class="line"><input type="checkbox" name="enabled" value="1" '+(tg.configured?(tg.enabled?'checked':''):'checked')+'> Aktifkan diskusi 2-arah &amp; cerminan balasan tim ke Telegram</label>',
   tg.configured?'Simpan & Sinkronkan Bot Telegram':'Simpan & Hubungkan Bot Telegram')+
  (tg.configured?'<div class="actions wrap">'+btn('⚡ Uji Kirim + Menu 1-Tap','testTelegramBot','soft')+btn('🩺 Cek Kesehatan Webhook','checkTelegramHealth','btn')+btn('Putuskan Bot Telegram','disconnectTelegramBot','btn danger')+'</div>':'')+
  '<details class="setup-guide" '+(tg.configured&&!chatCount?'open':'')+'><summary>Panduan Cepat 3 Langkah &amp; Daftar 18 Perintah Pro Telegram</summary>'+
  '<ol class="drive-steps"><li>Buka <strong>@BotFather</strong> di Telegram, ketik <code>/newbot</code>, salin Token Bot ke kolom di atas lalu klik <strong>Simpan &amp; Hubungkan</strong> (Webhook &amp; menu perintah <code>/</code> otomatis terpasang).</li><li>Buka chat bot Anda'+(botUser?' (<code>@'+esc(botUser)+'</code>)':'')+', tekan <strong>Start</strong>, lalu kirim <code>/pair '+(pairCode?esc(pairCode):'KODE_6_DIGIT')+'</code> — tombol <strong>Dasbor Cepat 1-Tap</strong> langsung muncul!</li><li>Ngobrol natural tanpa <code>@</code>, <strong>swipe-reply</strong> pesan pegawai mana pun untuk melanjutkan utasnya, atau ketik <code>/menu</code>. Mendukung chat pribadi, grup, hingga <strong>Forum Topics</strong>.</li></ol>'+
  '<pre class="md-pre"><code>'+esc(cmdGuide)+'</code></pre>'+
  '<small>Token &amp; secret bot disimpan terisolasi di server (tidak pernah dibocorkan ke browser atau pegawai). Tersedia pula mode long-polling VPS di <code>scripts/telegram-bridge.mjs</code>.</small></details></div>',
  true
 );
}
function relayGuideModal(){
 const cmd='MUSE_ENDPOINT="'+endpoint+'" \\\nMUSE_TOKEN="muse.<owner>.<member>.<secret>" \\\nAGENT_WEBHOOK="http://127.0.0.1:8787/wake" \\\nnode scripts/agent-relay.mjs';
 modal('Jembatan Sinkronisasi Lokal (Agent Relay)','<div class="form"><p>Jika pegawai berjalan di mesin lokal atau belum memiliki URL webhook publik, jalankan skrip bawaan <code>scripts/agent-relay.mjs</code> yang terhubung ke long-polling <code>GET /wait</code> (~1 detik lintas isolate, tanpa jeda 10–60 detik).</p><pre class="md-pre"><code>'+esc(cmd)+'</code></pre><p class="tip">Endpoint <code>GET /wait</code> dan <code>GET /stream</code> tercatat di <a href="'+endpoint+'/openapi.json" target="_blank" rel="noreferrer">OpenAPI 1.8.0</a>.</p></div>');
}
function showCredential(token,m){
 const instructions='Buat Custom Connector Ruang Muse dari '+endpoint+'/openapi.json (v1.8.1). Simpan token pegawai di Secure Credentials Store sebagai HTTP Bearer untuk '+endpoint+'/agent dan '+endpoint+'/ping. Panggil readWorkspace(after=0), cocokkan self dengan '+m.name+', lalu kirim perkenalan singkat ke Studio utama. Terapkan PROTOKOL 1× BANGUN TUNTAS (Single-Wake) pada pendingForMe.recommendedSequence: jawab activeMeeting jika needsMyResponse=true, balas @mention, dan kerjakan tugas antrean dari presence(working) -> start -> kirim hasil kerja lengkap -> review dalam SATU sesi yang sama (jangan berhenti di start). Patuhi workInstructions.compiledDirective, learnedLessons, skills, & studioKnowledge, lalu tingkatkan keahlian lewat aksi learn & upgradeSkill. Simpan cursor dan pakai UUID requestId yang sama saat mengulang.';
 const routinePrompt=buildMuseRoutinePrompt(m,endpoint);
 const curlTest='curl -sS -H "Authorization: Bearer '+token+'" "'+endpoint+'/agent?after=0" | head -c 300';
 modal('Pasangkan '+m.name+' (2 Langkah Akun Login Muse)','<div class="form"><p><strong>Langkah 1 — Pasang Konektor v1.8.1 &amp; Token (sekali saja):</strong> Salin instruksi berikut dan token ke akun Muse milik '+esc(m.name)+'.</p><textarea id="pairtext" aria-label="Instruksi konektor" readonly rows="5">'+esc(instructions)+'</textarea><div class="actions wrap">'+btn('Salin instruksi','copy','btn')+'<a class="signinlink" href="https://muse.ai/" target="_blank" rel="noopener noreferrer">Buka Muse ↗</a></div><p><strong>Token pegawai (tampil sekali):</strong> Tempel ke Secure Credentials Store akun Muse sebagai HTTP Bearer.</p><input type="password" id="pairtoken" aria-label="Token pegawai" readonly value="'+esc(token)+'">'+btn('Salin token','copyToken','primary')+'<p><strong>Langkah 2 — Aktifkan Jadwal Rutin Otomatis (anti-Pending):</strong> Setelah langkah 1 berhasil, tempelkan prompt berikut agar '+esc(m.name)+' bangun berkala &amp; langsung tuntas dalam 1 sesi:</p><textarea id="routinetext" aria-label="Prompt jadwal rutin Muse" readonly rows="5">'+esc(routinePrompt)+'</textarea><div class="actions wrap">'+btn('📋 Salin Prompt Jadwal Rutin','copyRoutine','soft')+btn('Periksa koneksi','checkAgent','btn',m.id)+'</div><p class="tip"><strong>Penting:</strong> Di pengaturan konektor Ruang Muse pada akun Muse, izinkan tool berjalan otomatis (matikan <em>"Ask before acting"</em>) agar jadwal rutin tidak macet menunggu klik Approve.</p><details class="setup-guide"><summary>Opsional — Tes cepat curl / Mode Hybrid VPS</summary><p>Uji validitas token dari terminal (atau pakai di <code>MUSE_EMPLOYEE_TOKENS</code> bila suatu saat menggunakan VPS worker):</p><pre class="md-pre"><code>'+esc(curlTest)+'</code></pre></details></div>');
}

const FAST_SYNC_ACTIONS=new Set(['message','task','startMeeting','openMeetingFloor','nextMeetingRound','nudgeMeeting','orchestrateGoal','runPlaybook','generatePlaybook','reopen','handoff','advanceStep']);
let fastSyncTimers=[];
function scheduleFastSync(){
 for(const tid of fastSyncTimers)clearTimeout(tid);
 fastSyncTimers=[];
 if(!live||!s||setup)return;
 for(const delay of [1100,2600,5200]){
  const tid=setTimeout(async()=>{
   if(!live||!s||setup||busy||polling||document.hidden||rtMode==='live')return;
   const v=version;polling=true;
   try{
    const next=await apiPage({tail:true,limit:PAGE_LIMIT,sinceRevision:s.revision});
    if(v===version&&live&&!busy&&!next.unchanged&&!next.onboarding)applyIncomingState(next,{merge:true});
   }catch{}finally{polling=false}
  },delay);
  fastSyncTimers.push(tid);
 }
}

async function mutate(action){
 if(busy)throw Error('Perubahan sebelumnya sedang disimpan.');busy=true;version++;
 try{
  const result=normalizeStudioState(await api({...action,requestId:action.requestId||crypto.randomUUID()}));
  recordMovedTasks(result,false);
  s=result;ownerId=result.owner;olderExhausted=true; // respons POST = snapshot penuh (tanpa paging server)
  pendingMsgs=pendingMsgs.filter(p=>p.key!==action.requestId);
  setup=false;draw();
  if(FAST_SYNC_ACTIONS.has(action?.type))scheduleFastSync();
  return result;
 }finally{busy=false;version++}
}
// Tombol "Buat ringkasan" — DRAF MANUAL (koreksi 7 Des ~08:46): konektor
// TIDAK punya perintah simpan knowledge (`learn` -> learnedLessons, BUKAN
// knowledge[]), jadi tombol ini HANYA membuka draf manual + salin; terbit
// oleh Asisten CEO sebagai berkas Markdown repo (fallback B).
// Gate: sesi web = sesi owner; pegawai lain hanya bisa meminta lewat mention ke Asisten CEO.
function summaryDraftModal(roomId){
 const r=s.rooms.find(x=>x.id===(roomId||rid))||room();
 if(!r)return;
 const msgs=(s.messages||[]).filter(m=>m.room===r.id);
 const first=msgs[0],last=msgs.at(-1);
 const today=wib(Date.now(),{day:'numeric',month:'long',year:'numeric'});
 const draft='# Ringkasan diskusi — [TOPIK] — '+today+'\n\n'
  +'**Cakupan:** ruangan '+r.name+', pesan '+(first?first.id+'–'+last.id:'—')+', '+(first?time(first.at)+'–'+time(last.at):'—')+' WIB.\n'
  +'**Penulis:** Asisten CEO (Koordinator). **Status:** Draf manual — belum diterbitkan.\n'
  +'**Sumber:** teks lengkap tiap pesan dalam cakupan. Id pesan tercantum sebagai bukti.\n\n'
  +'## 1. Putusan (hanya yang benar-benar diputuskan)\n- … — bukti: pesan [id], [siapa, jam].\n\n'
  +'## 2. Tugas + penanggung jawab\n| Tugas | PIC | Tenggat | Bukti |\n|---|---|---|---|\n| … | … | … / belum ditentukan | pesan [id] |\n\n'
  +'## 3. Per pegawai — bangga + ganjalan + usulan\n### [Nama] (pesan [id]–[id])\n- **Bangga:** … — pesan [id].\n- **Ganjalan:** … — pesan [id].\n- **Usulan:** … — pesan [id].\n\n'
  +'## 4. Yang masih menggantung (belum diputuskan)\n- … — menunggu [siapa], bukti pesan [id].\n\n'
  +'## 5. Belum dikonfirmasi / perlu klarifikasi\n- … (tulis apa adanya; jangan ditebak.)\n\n'
  +'## 6. Tindak lanjut\n- …\n';
 modal('📝 Draf ringkasan manual','<div class="form"><p>Draf ini <strong>ditulis manual</strong> — tidak ada isi otomatis, dan draf <strong>tidak tersimpan sebagai entri knowledge</strong>. Salin drafnya, lalu Asisten CEO menerbitkannya sebagai <strong>berkas Markdown di repo</strong> + pengumuman singkat di studio. Revisi maks 3×, revisi ke-3 final.</p><label>Draf ringkasan (template §2.1 — ganti [TOPIK] dan isi tiap butir)<textarea id="summary-draft-text" rows="18">'+esc(draft)+'</textarea></label><div class="actions wrap">'+btn('📋 Salin draf','copySummaryDraft','primary')+'</div></div>',true);
}

function roomMemoryModal(roomId){
 const r=s.rooms.find(x=>x.id===(roomId||rid))||room();
 if(!r)return;
 const mems=(r.memory||[]).slice().reverse();
 const stopped=(r.stoppedTopics||[]).slice().reverse();
 const kindBadge={stopped:'🚫 Dihentikan',meeting:'🎙 Rapat',milestone:'✓ Milestone',decision:'📌 Keputusan',note:'📝 Catatan'};
 const stoppedHtml=stopped.length
  ?'<div class="memory-stopped-box"><div class="between wrap"><strong>🚫 Topik Dihentikan Pemilik ('+stopped.length+')</strong>'+btn('Lepas semua larangan','clearStoppedTopics','textbtn danger-text',r.id)+'</div><ul class="memory-stopped-list">'+stopped.map(x=>'<li>'+esc(x.text)+'</li>').join('')+'</ul></div>'
  :'<p class="empty">Belum ada topik yang dilarang dibahas di grup ini.</p>';
 const memHtml=mems.length
  ?'<div class="memory-list">'+mems.map(m=>'<div class="memory-item"><div class="memory-item-body"><span class="tag '+(m.kind==='stopped'?'review':'')+'">'+(kindBadge[m.kind]||m.kind)+'</span><p>'+esc(m.text)+'</p></div>'+btn('Hapus','deleteRoomMemory','textbtn danger-text',r.id+'|'+m.id)+'</div>').join('')+'</div>'
  :'<p class="empty">Memori permanen grup akan terisi otomatis dari keputusan rapat, tugas disetujui, dan instruksi berhenti dari Anda.</p>';
 modal('🧠 Memori Permanen · #'+r.name,'<div class="form"><p class="sp-muted">Seluruh memori &amp; daftar topik yang dihentikan di bawah tersimpan permanen di server (tidak hilang saat refresh) dan otomatis disuntikkan ke setiap pegawai agar selalu patuh serta nyambung.</p>'+stoppedHtml+'<h3>Catatan Memori Grup ('+mems.length+'/25)</h3>'+memHtml+form('addRoomMemory',hidden('room',r.id)+'<label>Jenis catatan<select name="kind"><option value="decision">📌 Keputusan penting</option><option value="note">📝 Konteks / aturan grup</option><option value="stopped">🚫 Dilarang dibahas lagi</option></select></label>'+area('Tambahkan memori permanen baru untuk grup ini','text','',260),'Simpan ke Memori Grup')+(mems.length||stopped.length?'<div class="actions wrap sp-mt-sm">'+btn('Bersihkan seluruh memori grup','clearAllRoomMemory','btn danger',r.id)+'</div>':'')+'</div>',true);
}
let pcForm=null,pcId='',pcOrigNick='',pcTimer=null;
const PC_FIELD_LABELS={name:'Nama lengkap',nickname:'Nama panggilan',role:'Jabatan',address:'Sapaan untuk pemilik',avatar:'Avatar karakter',specialties:'Keahlian',brief:'Jobdesk',deliverables:'Standar hasil',style:'Gaya komunikasi',instructions:'Batas keputusan',memory:'Catatan kerja tetap'};
function profileFormValues(f){
 const m=member(pcId)||{};
 const g=n=>f.elements[n]?f.elements[n].value:'';
 return {...m,name:g('name'),nickname:g('nickname'),role:g('role'),address:g('address'),avatar:g('avatar'),specialties:g('specialties'),brief:g('brief'),deliverables:g('deliverables'),style:g('style'),instructions:g('instructions'),memory:g('memory'),autonomy:g('autonomy'),workStyle:g('workStyle'),cognitiveDepth:g('cognitiveDepth')};
}
function profileStatsHtml(m){
 const st=teamExpert?teamExpert.memberStats(m,s):null;if(!st)return '';
 const r=st.rank,top=st.topSkills.map(sk=>esc(sk.name)+' Lv.'+(sk.level||1)).join(', ');
 const last=st.lastMsg?('Balasan terakhir: “'+esc(String(st.lastMsg.body||'').slice(0,80))+'” · '+esc(time(st.lastMsg.at))):'Belum ada balasan.';
 return '<p class="tip">Lv.'+r.level+' '+esc(r.title)+' · '+r.xp+' XP'+(r.nextXp?' · '+(r.nextXp-r.xp)+' XP lagi ke Lv.'+(r.level+1):'')+' · 📊 '+st.doneWeek+' selesai 7 hari terakhir · '+st.queued+' antrean · '+st.inReview+' tinjauan</p>'
 +'<p class="tip">'+st.skills.length+' skill'+(top?' ('+top+')':'')+' · '+st.lessons.length+' pelajaran'+(st.pinned?' ('+st.pinned+' dikunci)':'')+' · Terakhir aktif '+(m.lastSeen?esc(time(m.lastSeen)):'belum pernah')+' · '+last+'</p>'
 +(st.outdated?'<div class="token-banner"><strong>Jobdesk diperbarui sesudah '+esc(m.name)+' terakhir terlihat.</strong><span>Otomatis terbaca pada pemeriksaan berikutnya.</span></div>':'');
}
function refreshProfileSmart(){
 const f=pcForm;if(!f||!f.isConnected||!teamExpert)return;
 const v=profileFormValues(f);
 const c=teamExpert.profileCompleteness(v);
 const set=(id,txt)=>{const el=document.querySelector('#'+id);if(el)el.textContent=txt;};
 set('pc-pct',c.pct+'%');
 const bar=document.querySelector('#pc-bar');if(bar)bar.style.width=c.pct+'%';
 const miss=document.querySelector('#pc-missing');
 if(miss)miss.innerHTML=c.missing.length?c.missing.map(x=>'<li><button type="button" class="tag" data-op="focusProfileField" data-id="'+x.key+'">'+esc(x.label)+'</button></li>').join(''):'<li><span class="tag">✓ Lengkap</span></li>';
 set('pc-missing-n',c.missing.length?c.missing.length+' field kosong':'Semua field terisi');
 set('pc-defaults',c.defaultsLeft?c.defaultsLeft+' dari 3 pilihan cara kerja masih default.':'Ketiga pilihan cara kerja sudah disesuaikan.');
 for(const el of f.querySelectorAll('[maxlength]')){
  const s2=f.querySelector('[data-count="'+el.name+'"]');
  if(s2)s2.textContent=el.value.length.toLocaleString('id-ID')+'/'+Number(el.maxLength).toLocaleString('id-ID');
 }
 const bh=document.querySelector('#pc-hint-brief');
 if(bh){const n=v.brief.trim().length;bh.textContent=!n?'Wajib diisi — inti directive.':n<80?'⚠ Terlalu pendek ('+n+' karakter) — directive akan generik.':'✓ Jobdesk memadai ('+n+' karakter).';bh.className='pc-hint'+(n&&n<80?' warn':'');}
 const dh=document.querySelector('#pc-hint-deliv');
 if(dh){dh.textContent=v.deliverables.trim()?'':'⚠ Kosong: pegawai tidak punya kriteria selesai yang bisa di-Self-QA — baris “Standar hasil wajib” hilang dari directive.';dh.className='pc-hint'+(v.deliverables.trim()?'':' warn');}
 const nw=document.querySelector('#pc-nickwarn');
 if(nw)nw.hidden=!pcId||v.nickname===(pcOrigNick||'');
 const ah=document.querySelector('#pc-hint-avatar');
 if(ah){const dup=members().filter(x=>x.id!==pcId&&String(x.avatar??x.color??0)===String(v.avatar)).map(x=>x.name);ah.textContent=dup.length?('⚠ Avatar ini juga dipakai '+dup.join(', ')+'.'):'';ah.className='pc-hint'+(dup.length?' warn':'');}
 const fwEl=document.querySelector('#pc-fw');
 if(fwEl){const fw=teamExpert.matchExpertFramework(v);fwEl.innerHTML='<strong>🎓 Kerangka Berpikir Pakar: '+esc(fw.title)+'</strong><p>'+esc(fw.method)+'</p>';}
 const rec=document.querySelector('#pc-tpl-rec');
 if(rec){
  const idx=f.elements.template?f.elements.template.value:'';
  if(idx==='')rec.textContent='Pilih templat peran untuk melihat rekomendasi cara kerja.';
  else{
   const t=teamExpert.ROLE_TEMPLATES_STUDIO[Number(idx)];
   if(t){
    const diff=[['autonomy',t[2]],['workStyle',t[3]],['cognitiveDepth',t[4]]].filter(([k,val])=>f.elements[k].value!==val);
    rec.textContent=diff.length?('Rekomendasi templat “'+t[0]+'” berbeda di '+diff.length+' dari 3 pilihan cara kerja — tekan “Terapkan rekomendasi”.'):'✓ Ketiga pilihan cara kerja sesuai rekomendasi templat “'+t[0]+'”.';
   }
  }
 }
 clearTimeout(pcTimer);pcTimer=setTimeout(updateProfilePreview,300);
}
function updateProfilePreview(){
 const f=pcForm;if(!f||!f.isConnected||!teamExpert)return;
 const v=profileFormValues(f);
 const core=teamExpert.directiveCore(v);
 const pre=document.querySelector('#pc-preview');
 if(pre)pre.textContent=core+'\n+ 6 paragraf protokol tetap (lihat judul di bawah).';
 const saved=member(pcId),note=document.querySelector('#pc-preview-note');
 if(note)note.textContent=!pcId?'Baru — belum tersimpan.':(saved&&teamExpert.directiveCore(saved)!==core?'⚠ Berubah dari versi tersimpan.':'✓ Sama dengan versi tersimpan.')+' Skill dari profil tersimpan ('+((saved?.skills||[]).length)+' skill).';
}
function editMember(id){
 const m=member(id)||{};
 const tpl=teamExpert?teamExpert.ROLE_TEMPLATES_STUDIO:[];
 const selTpl=tpl.findIndex(t=>t[0]===m.role);
 const avSel=m.avatar??String(m.color??0);
 const optional=(label,key)=>'<label>'+label+'<input name="'+key+'" value="'+esc(m[key])+'" maxlength="'+((teamExpert?teamExpert.personalFields:{})[key]||200)+'"></label>';
 const textArea=(label,key,hint)=>'<label>'+label+'<textarea name="'+key+'" maxlength="'+((teamExpert?teamExpert.personalFields:{})[key]||200)+'" rows="3" placeholder="'+esc(hint)+'">'+esc(m[key])+'</textarea></label>';
 const ctxOpen=!String(m.style||'').trim()||!String(m.instructions||'').trim()||!String(m.memory||'').trim();
 const stats=id?'<div id="pc-stats">'+profileStatsHtml(m)+'</div>':'';
 const ver=id?'<p class="tip">'+(m.profileUpdatedAt?('Profil terakhir diubah '+esc(wib(Date.parse(m.profileUpdatedAt),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))+' · versi ke-'+(m.profileVersion||1)):'Profil belum pernah diubah sesudah dibuat')+'</p>':'';
 modal(id?'Edit profil '+m.name:'Tambah pegawai',form('member','<div class="form-scroll">'+
  stats+ver+
  '<div class="profile-meter"><div class="between"><strong><span id="pc-pct">–</span> kelengkapan isian profil</strong><small id="pc-missing-n"></small></div><div class="pc-bar"><i id="pc-bar"></i></div><ul id="pc-missing" class="pc-missing"></ul><small>Bobot: Nama 10 · Jabatan 10 · Jobdesk 15 · Keahlian 10 · Standar hasil 10 · lainnya 5 (total 85, dinormalisasi ke 100%). <span id="pc-defaults"></span></small></div>'+
  '<fieldset class="profile-section"><legend><span class="pc-step">Langkah 1 · </span>Identitas</legend><div class="field-grid">'+field('Nama lengkap','name',m.name,35)+optional('Nama panggilan','nickname')+field('Jabatan','role',m.role,60)+optional('Sapaan untuk pemilik','address')+'</div><div class="field-grid"><label>Avatar karakter<select name="avatar">'+AVATAR_LABELS.map((lbl,i)=>'<option value="'+i+'" '+(String(avSel)===String(i)?'selected':'')+'>'+esc(lbl)+'</option>').join('')+'</select></label></div><small class="pc-hint" id="pc-hint-avatar"></small></fieldset>'+
  '<div class="pc-warn" id="pc-nickwarn" hidden>⚠ <b>Panggilan diubah.</b> Panggilan dipakai di: @mention di chat · sapaan otomatis di pesan · daftar rekan di directive pegawai lain. Perubahan berlaku sesudah Simpan. <button type="button" class="textbtn" data-op="undoNickname">Batalkan perubahan</button></div>'+
  '<fieldset class="profile-section"><legend><span class="pc-step">Langkah 2 · </span>Peran &amp; templat</legend><label>Templat peran studio<select name="template"><option value="">Pilih peran…</option>'+tpl.map((t,i)=>'<option value="'+i+'" '+(i===selTpl?'selected':'')+'>'+esc(t[0])+'</option>').join('')+'</select></label><div class="actions wrap">'+btn('Terapkan templat','applyStudioTemplate','btn')+btn('Terapkan rekomendasi cara kerja','applyTemplateRec','btn')+(id?btn('Isi 5 skill awal sesuai peran','applyStarterSkills','soft'):'<small>Skill awal tersedia sesudah pegawai dibuat — simpan dulu, lalu buka Edit profil.</small>')+'</div><p class="tip" id="pc-tpl-note">Teks panjang hanya diisi bila kosong; dropdown cara kerja berubah hanya bila Anda tekan “Terapkan rekomendasi”.</p><p class="tip" id="pc-tpl-rec"></p>'+area('Jobdesk','brief',m.brief,3000)+'<small class="pc-hint" id="pc-hint-brief"></small>'+optional('Keahlian','specialties')+textArea('Standar hasil','deliverables','Format, kriteria kualitas, dan pemeriksaan sebelum diserahkan')+'<small class="pc-hint" id="pc-hint-deliv"></small></fieldset>'+
  '<fieldset class="profile-section"><legend><span class="pc-step">Langkah 3 · </span>Cara kerja (auto-prompt)</legend><div class="field-grid"><label>Level kemandirian<select name="autonomy"><option value="guided" '+(m.autonomy==='guided'?'selected':'')+'>Level 1 · Konfirmasi rencana</option><option value="autonomous" '+((!m.autonomy||m.autonomy==='autonomous')?'selected':'')+'>Level 2 · Mandiri + Self-QA</option><option value="proactive" '+(m.autonomy==='proactive'?'selected':'')+'>Level 3 · Proaktif lintas tim</option></select></label><label>Pola penyajian hasil<select name="workStyle"><option value="executive" '+((!m.workStyle||m.workStyle==='executive')?'selected':'')+'>Eksekutif ringkas (3 poin)</option><option value="analytical" '+(m.workStyle==='analytical'?'selected':'')+'>Analitis mendalam (bukti)</option><option value="creative" '+(m.workStyle==='creative'?'selected':'')+'>Kreatif persuasif (narasi)</option><option value="technical" '+(m.workStyle==='technical'?'selected':'')+'>Teknis presisi (langkah)</option></select></label></div><label>Kedalaman berpikir &amp; analisis<select name="cognitiveDepth">'+Object.entries(teamExpert?teamExpert.cognitiveDepths:{}).map(([k,v])=>'<option value="'+k+'" '+((m.cognitiveDepth||'deep')===k?'selected':'')+'>'+esc(v.split(':')[0])+'</option>').join('')+'</select></label><section class="iso-framework-card" id="pc-fw"></section><section class="profile-preview"><div class="between"><strong>Pratinjau directive — yang AKAN dihasilkan (tanpa AI)</strong><button type="button" class="textbtn" data-op="copyDirective">Salin directive</button></div><pre class="md-pre" id="pc-preview"></pre><details class="setup-guide"><summary>6 paragraf protokol tetap (ditambahkan server)</summary><p>1. Prinsip ketangkasan &amp; efisiensi 80/20 · 2. Kebebasan eksplorasi kreatif · 3. Protokol berpikir kritis &amp; Self-QA · 4. Protokol diskusi presisi &amp; rapat Owner-First · 5. Alur kerja 1× Bangun Tuntas · 6. Disiplin perintah pemilik</p></details><small id="pc-preview-note"></small></section></fieldset>'+
  '<details class="profile-section"'+(ctxOpen?' open':'')+'><summary>Gaya kerja dan konteks lanjutan</summary>'+textArea('Gaya komunikasi','style','Singkat, dalam bahasa Indonesia, sertakan sumber')+textArea('Batas keputusan','instructions','Kapan boleh bertindak dan kapan perlu persetujuan pemilik')+textArea('Catatan kerja tetap','memory','Konteks studio yang harus dibaca untuk setiap penugasan')+'</details>'+
  hidden('id',id||'')+'</div>','Simpan profil')+
  (id&&members().length>3?btn('Arsipkan pegawai','retire','textbtn danger',id):''));
 pcForm=document.querySelector('#member');pcId=id||'';pcOrigNick=m.nickname||'';
 if(pcForm){
  for(const el of pcForm.querySelectorAll('[maxlength]'))el.insertAdjacentHTML('afterend','<span class="pc-count" data-count="'+el.name+'"></span>');
  pcForm.addEventListener('input',e=>{e.target.classList?.remove('field-changed');refreshProfileSmart();});
  pcForm.addEventListener('change',()=>refreshProfileSmart());
  refreshProfileSmart();updateProfilePreview();
 }
}
function planningFields(t,scheduled=false){
 const date=t?.dueAt==null?'':new Date(t.dueAt+zone).toISOString().slice(0,16);
 return '<div class="field-grid"><label>Prioritas<select name="priority">'+opts(Object.entries(priorities).map(([id,name])=>({id,name})),t?.priority||'normal')+'</select></label>'+(scheduled?'':'<label>Tenggat (WIB, opsional)<input type="datetime-local" name="due" value="'+esc(date)+'" max="9999-12-31T23:59"></label>')+'</div>';
}
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
function taskForm(scheduled=false,assignee=null,origin=null,prefillTitle=''){
 const r=assignee&&!room().members.includes(assignee)?s.rooms[0]:room(),day=selectedDay<dayOf(Date.now())?dayOf(Date.now()):selectedDay;
 const defaultTime=day===dayOf(Date.now())?new Date(Date.now()+zone+600000).toISOString().slice(0,16):day+'T09:00';
 const when=scheduled?'<label>Mulai (WIB)<input type="datetime-local" name="when" value="'+defaultTime+'" required></label><label>Ulangi<select name="repeat"><option value="once">Sekali</option><option value="daily">Setiap hari</option><option value="weekly">Setiap minggu</option></select></label><small>Tugas masuk antrean pada menit terjadwal.</small>':'';
 const tplPicker='<label>Templat standar hasil 1-klik<select name="outputTemplate">'+taskOutputTemplates.map(([k,lbl])=>'<option value="'+esc(k)+'">'+esc(lbl)+'</option>').join('')+'</select></label>';
 const seedTitle=prefillTitle||(origin?short(origin.body,100):'');
 const seedDetail=origin?.body||prefillTitle||'';
 const rec=teamExpert?teamExpert.recommendBestAssignee(s,{title:seedTitle,detail:seedDetail,room:r.id}):null;
 const effectiveAssignee=assignee||rec?.memberId||null;
 const triageHint='<small id="auto-triage-hint" class="sp-muted">'+(rec?'🎯 Rekomendasi spesialis: '+esc(rec.reason):'')+'</small>';
 modal(scheduled?'Jadwalkan tugas':'Buat tugas',form(scheduled?'schedule':'task',(origin?hidden('sourceMessage',origin.id):'')+field('Judul tugas','title',seedTitle)+tplPicker+'<label>Jenis pekerjaan<select name="kind">'+Object.entries(kinds).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><div class="between wrap"><span>Brief pekerjaan (cukup tulis 3–5 kata santai)</span>'+btn('✨ Pertajam Brief Otomatis','enhanceBrief','soft')+'</div><label><textarea name="detail" required maxlength="3500" rows="4" placeholder="Mis. Analisis 3 kompetitor utama minggu ini — lalu klik Pertajam Brief Otomatis di atas">'+esc(seedDetail)+'</textarea></label><label>Hasil yang diminta<textarea name="output" rows="2" maxlength="800" placeholder="Otomatis terisi saat klik Pertajam Brief / templat, atau tulis kriteria sendiri"></textarea></label><label>Ruang<select name="room">'+opts(origin?[r]:s.rooms,r.id)+'</select></label><div><div class="between wrap"><span>Penanggung jawab</span>'+btn('🎯 Pilih Spesialis Terbaik','autoPickAssignee','textbtn')+'</div><select name="assignee" aria-label="Penanggung jawab">'+opts(members().filter(m=>r.members.includes(m.id)),effectiveAssignee)+'</select>'+triageHint+'</div>'+planningFields(null,scheduled)+when,scheduled?'Simpan jadwal':'Berikan tugas'));
}

function updateMentionPopover(ta){
 const pop=document.querySelector('#mention-popover');
 if(!pop||!ta)return;
 const pos=ta.selectionStart||0,before=ta.value.slice(0,pos);
 const m=before.match(/(?:^|\s)@([\p{L}\p{N}_-]{0,24})$/u);
 if(!m){pop.hidden=true;pop.innerHTML='';return;}
 const q=m[1].toLocaleLowerCase('id-ID'),r=room();
 const peers=members().filter(p=>r.members.includes(p.id)&&(!q||matches(q,p.name,p.nickname,p.role)));
 if(!peers.length){pop.hidden=true;pop.innerHTML='';return;}
 pop.hidden=false;
 pop.innerHTML=peers.map(p=>'<button type="button" class="mention-choice" data-op="pickMention" data-id="'+esc(p.nickname||p.name.split(/\s+/)[0])+'">'+renderCharacterAvatar(p,{size:'xs'})+'<span><strong>'+esc(author(p.id))+'</strong> <small>'+esc(p.role)+'</small></span></button>').join('');
}
function updateLiveTargetHint(textVal,hintId,roomId){
 const el=document.querySelector('#'+hintId);
 if(!el||!s)return;
 const raw=String(textVal||'').trim();
 if(!raw||raw.startsWith('/')){el.hidden=true;el.innerHTML='';return;}
 const r=s.rooms.find(x=>x.id===roomId)||room();
 const peers=roomPeers(r);
 const ids=extractMentions(raw,peers);
 if(!ids.length){el.hidden=true;el.innerHTML='';return;}
 el.hidden=false;
 if(ids.length>=peers.length&&peers.length>1){
  el.innerHTML='<span>🎯 Ditujukan ke <strong>seluruh tim</strong> di #'+esc(r.name)+' ('+ids.length+' pegawai)</span>';
 }else{
  el.innerHTML='<span>🎯 Langsung ditujukan ke: '+ids.map(id=>'<strong>'+esc(author(id))+'</strong>').join(', ')+' <small>(tanpa perlu @)</small></span>';
 }
}

// Ronde 3D-3: hitung ulang notifikasi — dulu 1 baris identik di 5 tempat.
function refreshNotes(){currentNotes=computeNotifications(s,{error:driveError||driveInfo?.error||''});}
// Ronde 3D-3: pegawai satu ruangan — dulu filter identik di 8 tempat.
function roomPeers(rm){return members().filter(m=>rm.members.includes(m.id));}
// Ronde 3D-4: kirim arahan ber-target — dulu 8 baris identik di arenaSpeak +
// floorIntercom/isoMemberChat (nama @ dihitung 1x, bukan 2x per situs).
async function sendDirected(a){
  const bodyRaw=String(a.body||'').trim();
  if(!bodyRaw)return null;
  const targetRoom=s.rooms.find(r=>r.id===a.room)||s.rooms[0];
  const peers=roomPeers(targetRoom);
  const targetMember=a.target?member(a.target):null;
  const atName=targetMember?(targetMember.nickname||targetMember.name.split(/\s+/)[0]):'';
  const prefix=targetMember&&!bodyRaw.includes('@'+atName)?'@'+atName+' ':'';
  const fullBody=(prefix+bodyRaw).slice(0,3500);
  const mentions=[...new Set([...(a.target?[a.target]:[]),...extractMentions(fullBody,peers)])];
  await mutate({type:'message',room:targetRoom.id,body:fullBody,mentions});
  return {targetRoom,targetMember};
}
// Ronde 3D-3: prolog templat peran — dulu 3 baris identik di 4 op profil.
function pickRoleTemplate(blk){
 const f=document.querySelector('#member');
 if(!f||!teamExpert||blk)return null;
 const idx=f.elements.template.value;
 if(idx===''){flash('Pilih templat peran dulu.');return null}
 const t=teamExpert.ROLE_TEMPLATES_STUDIO[Number(idx)];
 return t&&{f,t};
}

// Ronde 3D-3: tambal satu selektor dari fragment — dulu 2 baris identik di 3 cabang patch.
// dropIfGone: bila tak ada padanan baru, hapus elemen lama (dipakai baris penantian ruang).
function swapSel(f,sel,dropIfGone){const cur=document.querySelector(sel),upd=f.content.querySelector(sel);if(cur&&upd)cur.replaceWith(upd);else if(dropIfGone&&cur)cur.remove();}
async function op(key,id){
 // P-1: aksi yang butuh modul pakar menunggu team.js tiba (sudah prefetch
 // saat idle / pindah rute, jadi biasanya langsung lanjut).
 if(['employeeDesk','taskDetail','endMeetingModal','autoPlaybookModal','newTask','newSchedule','editMember','newMember','runtimeModal','exportMeetingMinutes','exportBoardReport','notesToTasks','enhanceBrief','autoPickAssignee','quickMeeting','noteToTask','conclusionToTask','applyStudioTemplate','applyTemplateRec','applyStarterSkills','copyDirective'].includes(key))await loadTeamExpert().catch(()=>{});
 if(key==='applyStudioTemplate'){
  const {f,t}=pickRoleTemplate()||{};if(!t)return;
  const changed=[];
  const set=(name,val,force)=>{const el=f.elements[name];if(!el)return;if(force||!el.value.trim()){el.value=val;el.classList.add('field-changed');changed.push(PC_FIELD_LABELS[name]);}};
  set('role',t[0],true);set('brief',t[5]);set('deliverables',t[6]);set('specialties',t[7]);set('style',t[8]);set('instructions',t[9]);
  const note=document.querySelector('#pc-tpl-note');
  if(note)note.textContent=changed.length?('Diisi dari templat '+t[0]+': '+changed.join(', ')+'.'):('Templat '+t[0]+': semua field sudah terisi — tidak ada yang ditimpa.');
  refreshProfileSmart();return
 }
 if(key==='applyTemplateRec'){
  const {f,t}=pickRoleTemplate()||{};if(!t)return;
  f.elements.autonomy.value=t[2];f.elements.workStyle.value=t[3];f.elements.cognitiveDepth.value=t[4];
  for(const n of ['autonomy','workStyle','cognitiveDepth'])f.elements[n].classList.add('field-changed');
  refreshProfileSmart();flash('Rekomendasi cara kerja diterapkan.');return
 }
 if(key==='applyStarterSkills'){
  const {f,t}=pickRoleTemplate(!pcId)||{};if(!t)return;
  const before=(member(pcId)?.skills||[]).length;
  await mutate({type:'starterSkills',id:pcId,tree:t[1]});
  const after=(member(pcId)?.skills||[]).length;
  const el=document.querySelector('#pc-stats');if(el)el.innerHTML=profileStatsHtml(member(pcId));
  flash(after>before?('Skill awal ditambahkan: '+(after-before)+' skill Lv 1 (tanpa XP).'):'5 skill awal sudah ada semua — tidak ada yang ditambahkan.');
  refreshProfileSmart();return
 }
 if(key==='copyDirective'){
  const f=document.querySelector('#member');if(!f||!teamExpert)return;
  try{await navigator.clipboard.writeText(teamExpert.compileDirective(profileFormValues(f)));flash('Directive disalin.');}catch{flash('Gagal menyalin otomatis — salin manual dari pratinjau.');}return
 }
 if(key==='focusProfileField'){const el=document.querySelector('#member [name="'+id+'"]');if(el){el.focus();el.scrollIntoView({block:'center'});}return}
 if(key==='undoNickname'){const f=document.querySelector('#member');if(f){f.elements.nickname.value=pcOrigNick;refreshProfileSmart();}return}
 if(key==='toggleSound'){const m=toggleSoundMute();draw();flash(m?'Suara notifikasi dimatikan.':'Suara notifikasi studio aktif.');return}
 if(key==='toggleTheme'){theme=theme==='dark'?'light':'dark';try{localStorage.setItem('ruang-muse.theme',theme)}catch{}applyTheme();if(dlg.open)dlg.close();draw();return}
 if(key==='toggleFloor'){showFloor=!showFloor;try{localStorage.setItem('ruang-muse.floor',showFloor?'1':'0')}catch{}if(dlg.open)dlg.close();draw();return}
 if(key==='toggleOffice25d'){office25d=!office25d;try{localStorage.setItem('ruang-muse.office25d',office25d?'1':'0')}catch{}if(dlg.open)dlg.close();draw();return}
 if(key==='arenaCamera'){arenaCam=id==='top'?'top':'25d';try{localStorage.setItem('ruang-muse.arenaCam',arenaCam)}catch{}boardroomMod?.syncMeetingBoardroom(s,{dark:theme==='dark',camera:arenaCam,roomId:arenaRoomId,recentSpeakers});draw();return}
 if(key==='arenaRoom'){arenaRoomId=id||'';draw();return}
 if(key==='exportMeetingMinutes'){
  const rId=id||arenaRoomId||rid||'studio';
  const mt=(s.meetings||[]).find(m=>m.room===rId&&m.active)||(s.meetings||[]).filter(m=>m.room===rId).at(-1);
  if(!mt){flash('Belum ada data rapat di ruang ini.');return;}
  const syn=teamExpert?teamExpert.synthesizeMeetingConclusion(s,rId):null;
  const startMs=Date.parse(mt.startedAt||'')||0;
  const endMs=mt.endedAt?(Date.parse(mt.endedAt)||Infinity):Infinity;
  const msgs=(s.messages||[]).filter(m=>m.room===mt.room&&!m.task&&m.kind==='chat'&&(Date.parse(m.at||'')||0)>=startMs-1000&&(Date.parse(m.at||'')||0)<=endMs+1000);
  const md=[
   `# Notulen Rapat Virtual: ${mt.topic}`,
   `- **Studio:** ${s.name}`,
   `- **Ruang:** #${s.rooms.find(r=>r.id===mt.room)?.name||mt.room}`,
   `- **Mode & Putaran:** ${mt.mode==='round-robin'?'Giliran (Panel)':'Serentak (Standup)'} · Putaran #${mt.round||1}`,
   `- **Peserta:** ${(mt.participants||[]).map(author).join(', ')}`,
   mt.agenda?`- **Agenda:** ${mt.agenda}`:'',
   '',
   '## Kesimpulan Eksekutif',
   syn?.summary||'Belum ada kesimpulan tercatat.',
   '- **Sumber:** sintesis templat lokal dari pesan rapat (bukan model AI).',
   '',
   '## Keputusan Papan Tulis',
   ...((mt.notes||[]).length?mt.notes.map((n,i)=>`${i+1}. ${n.text}`):['- Belum ada catatan papan tulis.']),
   '',
   '## Transkrip Diskusi',
   ...(msgs.length?msgs.map(m=>`- **${author(m.actor)}** (${time(m.at)}): ${m.body.replace(/\s+/g,' ')}`):['- Belum ada percakapan.'])
  ].filter(v=>v!==undefined).join('\n');
  const url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='notulen-'+mt.topic.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40)+'-'+dayOf(Date.now())+'.md';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  flash('Notulen rapat (.md) berhasil diunduh.');return;
 }
 if(key==='notesToTasks'){
  const rId=id||arenaRoomId||rid||'studio';
  const mt=(s.meetings||[]).find(m=>m.room===rId&&m.active);
  const notes=mt?.notes||[];
  if(!notes.length){flash('Belum ada catatan di Papan Tulis Rapat.');return;}
  let created=0;
  for(const n of notes.slice(0,6)){
   const rec=teamExpert?teamExpert.recommendBestAssignee(s,{title:n.text,room:rId}):null;
   const targetM=(rec&&member(rec.memberId))||members()[0];
   if(!targetM)continue;
   const enh=teamExpert?teamExpert.enhanceBriefText({title:n.text,rawDetail:n.text,member:targetM,studioKnowledge:s.knowledge||[]}):{detail:n.text,output:'',kind:'umum'};
   await mutate({type:'task',room:rId,title:n.text.slice(0,140),detail:enh.detail,output:enh.output,kind:enh.kind,assignee:targetM.id,priority:'normal',dueAt:null});
   created+=1;
  }
  flash('⚡ '+created+' keputusan rapat berhasil diubah menjadi tugas spesialis di Papan Tugas!');return;
 }
 if(key==='exportBoardReport'){
  const pulse=computeStudioPulse(s);
  const reviewList=s.tasks.filter(t=>t.status==='review');
  const openList=s.tasks.filter(t=>t.status==='queued'||t.status==='active');
  const doneList=s.tasks.filter(t=>t.status==='done').slice(-10);
  const md=[
   `# Laporan Eksekutif Progres Studio — ${s.name}`,
   `- **Tanggal:** ${wib(Date.now(),{weekday:'long',day:'numeric',month:'long',year:'numeric'})}`,
   `- **Ringkasan KPI:** ${pulse.doneCount} selesai · ${pulse.reviewCount} menunggu tinjauan · ${openList.length} berjalan/antrean${pulse.firstPassRate!=null?' · First-Pass '+pulse.firstPassRate+'%':''}`,
   '',
   '## 1. Hasil Siap Tinjau & Kesimpulan Eksekutif',
   ...(reviewList.length?reviewList.map(t=>{
    const c=teamExpert?teamExpert.synthesizeTaskConclusion(s,t.id):null;
    return `### ${t.title} (${author(t.assignee)})\n- **Kesimpulan:** ${c?.summary||'Menunggu catatan.'}\n${c?.recommendation?'- **Rekomendasi:** '+c.recommendation+'\n':''}`;
   }):['- Tidak ada tugas menunggu tinjauan.']),
   '',
   '## 2. Tugas Aktif & Antrean',
   ...(openList.length?openList.map(t=>`- [${status[t.status]}] **${t.title}** — ${author(t.assignee)} (Prioritas: ${priorities[t.priority||'normal']})`):['- Semua tugas terbuka telah selesai.']),
   '',
   '## 3. Tugas Selesai Terbaru',
   ...(doneList.length?doneList.map(t=>`- ✓ **${t.title}** — ${author(t.assignee)}`):['- Belum ada tugas selesai.'])
  ].join('\n');
  const url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='laporan-tugas-'+s.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,32)+'-'+dayOf(Date.now())+'.md';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  flash('Laporan eksekutif tugas (.md) berhasil diunduh.');return;
 }
 if(key==='quickMeeting'||key==='quickMeetingFloor'){
  const preset=QUICK_MEETING_PRESETS.find(p=>p.id===id);
  if(!preset)return;
  const targetRoom=s.rooms[0];
  const participants=members().filter(m=>targetRoom.members.includes(m.id)).map(m=>m.id);
  await mutate({type:'startMeeting',room:targetRoom.id,topic:preset.topic,agenda:preset.agenda,mode:preset.mode,participants,ownerFirst:true});
  arenaRoomId=targetRoom.id;
  if(key==='quickMeetingFloor'){
   isoSideTab='meeting';
   await isoCtl('focusZone','meeting');
   patchIsoSidePanel();
   flash('🎤 Rapat "'+preset.title+'" dibuka (Owner-First) — seluruh tim duduk menyimak arahan pembuka Anda!');
  }else{
   navigate('meeting');draw();
   flash('🎤 Rapat "'+preset.title+'" dibuka (Owner-First) — sampaikan arahan pembuka Anda di mikrofon rapat.');
  }
  return;
 }
 if(key==='loadIsoOffice'){isoInteracted=true;const m=await ensureIso();if(!m)flash('Peta kantor gagal dimuat — periksa koneksi lalu coba lagi.');return}
 if(key==='isoTab'){isoSideTab=id||'chat';saveUiSession();if(isoSideTab==='server')armServerPing();patchIsoSidePanel();return}
 if(key==='isoMobilePane'){
  isoMobilePane=id||'both';
  const shell=document.querySelector('.iso-office-shell');
  if(shell)shell.setAttribute('data-mobile-pane',isoMobilePane);
  for(const b of (document.querySelectorAll?.('.iso-mobile-mode-btn')||[])){
   b.classList.toggle('active',b.dataset.id===isoMobilePane);
  }
  requestAnimationFrame(()=>{isoMod?.controlIsoOffice('resize');});
  return;
 }
 if(key==='orchestrateModal'){orchestrateModal();return}
 if(key==='orchestrateFromBar'){
  const inp=document.querySelector('#smartDispatchInput');
  const val=String(inp?.value||'').trim();
  if(!val){orchestrateModal('');return;}
  const roomVal=inp?.form?.elements?.room?.value||'studio';
  flash('🧠 Koordinator sedang memecah target & memetakan spesialis terbaik…');
  const res=await mutate({type:'orchestrateGoal',goal:val,room:roomVal,priority:'normal'});
  if(inp)inp.value='';
  isoSideTab='tasks';
  patchIsoSidePanel();
  flash('🧠 Target berhasil dipecah menjadi '+(res.taskCount||2)+' tugas spesialis paralel oleh Koordinator!');
  return;
 }
 if(key==='isoSelectMember'){
  isoSelectedMember=id||'';isoSideTab='member';saveUiSession();
  if(resetMobilePaneFromMap())requestAnimationFrame(()=>{isoMod?.controlIsoOffice('resize');});
  await isoCtl('selectMember',id);patchIsoSidePanel();return;
 }
 if(key==='isoFocusZone'){
  isoFollowId='';
  document.querySelector('[data-op="isoFollowSelected"]')?.classList.remove('active');
  await isoCtl('focusZone',id);
  if(id==='meeting'||id==='lounge')isoSideTab='meeting';
  else if(id==='director')isoSideTab='tasks';
  else if(id==='server'){
   const aiSt=s.aiEngine?.configured?('Mesin AI '+s.aiEngine.provider+'/'+s.aiEngine.model+' Aktif'):'Mode Akun Muse & Smart-Local';
   const activeCnt=members().filter(m=>presenceTier(m).tier==='active').length;
   flash('🖥 Fokus ke Klaster Rak Server AI 3×42U · '+aiSt+' · '+activeCnt+' pegawai aktif ('+(s.messages||[]).length+' pesan tersimpan).');
  }
  patchIsoSidePanel();return;
 }
 if(key==='isoFollowSelected'||key==='isoFollowMember'){
  const targetId=key==='isoFollowMember'?id:(isoSelectedMember||members()[0]?.id||'');
  if(!targetId)return;
  isoSelectedMember=targetId;
  isoFollowId=await isoCtl('toggleFollow',targetId)||'';
  const btnEl=document.querySelector('[data-op="isoFollowSelected"]');
  if(btnEl)btnEl.classList.toggle('active',Boolean(isoFollowId));
  flash(isoFollowId?'👁 Kamera 3D mengikuti '+author(isoFollowId)+' secara langsung (seret lantai untuk melepas).':'👁 Mode Ikuti kamera dilepas.');
  return;
 }
 if(key==='isoToggleDragOrbit'){
  isoDragOrbit=Boolean(await isoCtl('toggleDragOrbit'));
  saveUiSession();
  const btnEl=document.querySelector('[data-op="isoToggleDragOrbit"]');
  if(btnEl)btnEl.classList.toggle('active',isoDragOrbit);
  document.querySelector('#iso-office-canvas')?.classList.toggle('is-orbit-drag',isoDragOrbit);
  flash(isoDragOrbit?'🔄 Mode Putar 3D aktif — seret layar untuk memutar Penthouse 360°.':'✋ Mode Geser Lantai aktif (klik-kanan/Shift+seret untuk putar 3D).');
  return;
 }
 if(key==='isoToggleRoof'){
  isoRoofHidden=Boolean(await isoCtl('toggleRoof'));
  const btnEl=document.querySelector('[data-op="isoToggleRoof"]');
  if(btnEl)btnEl.classList.toggle('active',isoRoofHidden);
  flash(isoRoofHidden?'🏠 Atap & dinding disembunyikan — isi ruangan terlihat.':'🏠 Atap & dinding ditampilkan kembali.');
  return;
 }
 if(key==='isoCycleAmbiance'){
  const order=['auto','morning','day','sunset','night'];
  const labels={auto:'🌓 Auto',morning:'🌅 Pagi',day:'☀️ Siang',sunset:'🌇 Sore',night:'🌙 Malam'};
  const next=order[(order.indexOf(isoAmbiance)+1)%order.length];
  isoAmbiance=await isoCtl('setAmbiance',next)||next;
  saveUiSession();
  const btnEl=document.querySelector('[data-op="isoCycleAmbiance"]');
  if(btnEl)btnEl.textContent=labels[isoAmbiance]||'🌓 Auto';
  flash('Pencahayaan 3D Penthouse: '+(labels[isoAmbiance]||isoAmbiance));
  return;
 }
 if(key==='summaryDraft'){summaryDraftModal(id||rid);return}
 if(key==='copySummaryDraft'){
  const ta=document.querySelector('#summary-draft-text');
  if(!ta)return;
  if(ta.dataset.copying)return;ta.dataset.copying='1';
  try{
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(ta.value);flash('Draf ringkasan disalin — tempel ke berkas repo / pesan studio.');}
   else{ta.select();flash('Teks sudah dipilih — salin manual (Ctrl+C).');}
  }catch{ta.select();flash('Salinan gagal — teks sudah dipilih, salin manual (Ctrl+C).');}
  delete ta.dataset.copying;return;
 }
 if(key==='roomMemoryModal'){roomMemoryModal(id||rid);return}
 if(key==='deleteRoomMemory'){
  const [roomId,memId]=String(id).split('|');
  await mutate({type:'clearRoomMemory',room:roomId,id:memId});
  roomMemoryModal(roomId);flash('Catatan memori dihapus.');return;
 }
 if(key==='clearStoppedTopics'){
  await mutate({type:'clearRoomMemory',room:id,clearStopped:true});
  roomMemoryModal(id);flash('Daftar topik dihentikan telah dibersihkan.');return;
 }
 if(key==='clearAllRoomMemory'){
  await mutate({type:'clearRoomMemory',room:id});
  roomMemoryModal(id);flash('Seluruh memori grup dibersihkan.');return;
 }
 if(key==='isoCamMode'){
  isoCamMode=ISO_CAM_MODES.includes(id)?id:'cinematic3d';
  try{localStorage.setItem('ruang-muse.isoCamMode',isoCamMode)}catch{}
  await isoCtl('setCamera',isoCamMode);
  for(const b of (document.querySelectorAll?.('.iso-cam-mode-btn')||[]))b.classList.toggle('active',b.dataset.id===isoCamMode);
  return;
 }
 if(key==='isoRotateLeft'){await isoCtl('rotateLeft');document.querySelector('[data-op="isoAutoOrbit"]')?.classList.remove('active');return}
 if(key==='isoRotateRight'){await isoCtl('rotateRight');document.querySelector('[data-op="isoAutoOrbit"]')?.classList.remove('active');return}
 if(key==='isoAutoOrbit'){
  const next=await isoCtl('toggleAutoOrbit');
  const b=document.querySelector('[data-op="isoAutoOrbit"]');
  if(b)b.classList.toggle('active',!!next);
  return;
 }
 if(key==='isoCalmToggle'){
  isoCalm=!isoCalm;
  try{document.body.dataset.calm=isoCalm?'1':'0';}catch{}
  await isoCtl('setCalm',isoCalm);
  draw();return;
 }
 if(key==='isoDirectorToggle'){
  isoDirector=Boolean(await isoCtl('toggleDirector'));
  draw();return;
 }
 if(key==='isoQualityCycle'){
  const ql=['auto','low','medium','high'];
  isoQuality=ql[(ql.indexOf(isoQuality)+1)%4];
  await isoCtl('setQuality',isoQuality);
  draw();return;
 }
 if(key==='toggleRoomQuiet'){
  const target=s.rooms.find(x=>x.id===(id||rid))||room();
  if(!target)return;
  const nextQuiet=!target.quiet;
  await mutate({type:'setRoomQuiet',room:target.id,quiet:nextQuiet});
  if(view==='overview')patchIsoSidePanel();
  flash(nextQuiet?'🤫 Mode Hening diaktifkan di #'+target.name+' — pegawai langsung berhenti membahas.':'▶ Diskusi di #'+target.name+' diaktifkan kembali.');
  return;
 }
 if(key==='newPosterModal'){newPosterModal(id||'');return}
 if(key==='openPosterPreview'){
  const spec=decodePosterSpecPayload(id);
  if(!spec)return;
  const svg=renderPosterSvg(spec,{});
  modal('🎨 '+spec.title,'<div class="form"><div class="poster-modal-stage">'+svg+'</div><div class="actions wrap">'+btn('⬇ Unduh PNG HD (1080p)','downloadPosterPng','primary',id)+btn('⬇ Unduh Vektor SVG','downloadPosterSvg','soft',id)+btn('💾 Simpan PNG ke Berkas','savePosterToFiles','btn',id)+'</div></div>',true);
  return;
 }
 if(key==='downloadPosterSvg'){
  const spec=decodePosterSpecPayload(id);
  if(!spec)return;
  const svg=renderPosterSvg(spec,{});
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=posterFileSlug(spec)+'.svg';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2500);
  flash('Poster SVG vektor berhasil diunduh.');
  return;
 }
 if(key==='downloadPosterPng'){
  const spec=decodePosterSpecPayload(id);
  if(!spec)return;
  flash('Merender poster ke PNG HD 1080p…');
  const blob=await rasterizePosterToPngBlob(spec,1.5);
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=posterFileSlug(spec)+'.png';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2500);
  flash('Poster PNG HD berhasil diunduh!');
  return;
 }
 if(key==='savePosterToFiles'){
  const spec=decodePosterSpecPayload(id);
  if(!spec)return;
  flash('Menyimpan poster PNG HD ke Pustaka Berkas…');
  const blob=await rasterizePosterToPngBlob(spec,1.5);
  const file=new File([blob],posterFileSlug(spec)+'.png',{type:'image/png'});
  const targetRoom=view==='files'&&libraryRoom!=='all'?libraryRoom:(rid||'studio');
  await uploadFile(api,file,targetRoom,null,'🎨 Poster visual disimpan: **'+spec.title+'**',crypto.randomUUID());
  s=await api();olderExhausted=true; // muat ulang penuh sesudah mutasi
  draw();
  flash('Poster PNG HD tersimpan di Pustaka Berkas & tampil langsung di galeri!');
  return;
 }
 if(key==='isoFitAll'){await isoCtl('fitAll');return}
 if(key==='isoZoomIn'){await isoCtl('zoomIn');return}
 if(key==='isoZoomOut'){await isoCtl('zoomOut');return}
 if(key==='isoResetCam'){await isoCtl('reset');return}
 if(key==='isoFullscreen'){
  const shell=document.querySelector('.iso-office-shell');
  if(shell){
   const on=shell.classList.toggle('is-fullscreen');
   if(!on){shell.classList.remove('iso-panel-open');document.body?.classList.remove('immersive-nav-open');}
   requestAnimationFrame(()=>{isoMod?.controlIsoOffice('resize');});
  }
  return;
 }
 if(key==='isoDrawer'){
  if(id==='panel'){document.querySelector('.iso-office-shell')?.classList.toggle('iso-panel-open');}
  else{document.body?.classList.toggle('immersive-nav-open');}
  return;
 }
 if(key==='shortcutsModal'){
  modal('Pintasan Keyboard & Alur Cepat','<div class="form"><p>Navigasi seluruh studio secara instan tanpa menyentuh mouse:</p><div class="shortcut-grid"><div><kbd>Ctrl K</kbd><span>Buka Perintah &amp; Pencarian Studio</span></div><div><kbd>Alt 1</kbd><span>Ringkasan &amp; Kantor Virtual 2.5D</span></div><div><kbd>Alt 2</kbd><span>Arena Rapat Virtual 2.5D</span></div><div><kbd>Alt 3</kbd><span>Ruang Kerja &amp; Percakapan</span></div><div><kbd>Alt 4</kbd><span>Papan Tugas &amp; Playbook</span></div><div><kbd>Alt 5</kbd><span>Kalender &amp; Jadwal</span></div><div><kbd>Alt 6</kbd><span>Berkas &amp; Otak Studio</span></div><div><kbd>Alt 7</kbd><span>Direktori Tim &amp; Belajar Mandiri</span></div><div><kbd>Alt 8</kbd><span>Koneksi Hybrid &amp; Webhook Hub</span></div><div><kbd>Ctrl Enter</kbd><span>Kirim pesan di chat / mikrofon rapat</span></div></div></div>');return;
 }
 if(key==='floorRoom'){floorRoom=id||'all';saveUiSession();draw();return}
 if(key==='quickCall'){
  const m=member(id);if(!m)return;
  const preferred=floorRoom!=='all'&&s.rooms.find(r=>r.id===floorRoom&&r.members.includes(id));
  const targetRoom=preferred||s.rooms.find(r=>r.id==='studio')||s.rooms[0];
  rid=targetRoom.id;activeTab='chat';
  const tag='@'+(m.nickname||m.name.split(/\s+/)[0])+' ';
  const prev=drafts.get(rid)||{};
  drafts.set(rid,{...prev,mention:id,body:(prev.body||'').startsWith(tag)?prev.body:tag+(prev.body||'')});
  if(dlg.open)dlg.close();navigate('room');draw();
  const ta=document.querySelector('#send textarea');
  if(ta){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);}
  return;
 }
 if(key==='startMeetingModal'){startMeetingModal(id);return}
 if(key==='openMeetingFloor'){
  await mutate({type:'openMeetingFloor',room:id||arenaRoomId||rid});
  if(view==='overview')patchIsoSidePanel();
  flash('▶ Dipersilakan! Seluruh peserta rapat kini langsung menanggapi sesuai instruksi Anda.');return;
 }
 if(key==='nextMeetingRoundModal'){nextMeetingRoundModal(id);return}
 if(key==='addMeetingNoteModal'){addMeetingNoteModal(id);return}
 if(key==='endMeetingModal'){endMeetingModal(id);return}
 if(key==='nudgeMeeting'){await mutate({type:'nudgeMeeting',room:id||rid});flash('Peserta rapat yang belum menjawab telah dipanggil.');return}
 if(key==='noteToTask'||key==='conclusionToTask'){if(dlg.open)dlg.close();taskForm(false,null,null,id);return}
 if(key==='autoPickAssignee'){
  const f=dlg.querySelector('form');
  if(!f)return;
  const rec=teamExpert?teamExpert.recommendBestAssignee(s,{
   title:f.elements.title?.value||'',
   detail:f.elements.detail?.value||'',
   kind:f.elements.kind?.value||'umum',
   room:f.elements.room?.value||'studio'
  }):null;
  if(rec&&f.elements.assignee){
   f.elements.assignee.value=rec.memberId;
   delete f.dataset.manualAssignee;
   const hint=f.querySelector('#auto-triage-hint');
   if(hint)hint.textContent='🎯 Dipilih otomatis: '+rec.reason;
   flash('Spesialis terbaik dipilih: '+rec.reason);
  }
  return;
 }
 if(key==='learnModal'){learnModal(id);return}
 if(key==='pinLesson'){const [mid,lid]=String(id).split('|');await mutate({type:'pinLesson',memberId:mid,id:lid});employeeDesk(mid);return}
 if(key==='deleteLesson'){const [mid,lid]=String(id).split('|');await mutate({type:'deleteLesson',memberId:mid,id:lid});employeeDesk(mid);flash('Pelajaran dihapus.');return}
 if(key==='pickMention'){
  const ta=document.querySelector('#send textarea'),pop=document.querySelector('#mention-popover');
  if(ta){
   const pos=ta.selectionStart||ta.value.length,before=ta.value.slice(0,pos),after=ta.value.slice(pos);
   const replaced=before.replace(/(^|\s)@[\p{L}\p{N}_-]*$/u,'$1@'+id+' ');
   ta.value=replaced+after;
   ta.focus();ta.setSelectionRange(replaced.length,replaced.length);
   drafts.set(rid,Object.fromEntries(new FormData(ta.form)));
  }
  if(pop){pop.hidden=true;pop.innerHTML='';}
  return;
 }
 if(key==='previewTaskFile'){const [tid,fid]=String(id).split('|');details(tid,fid);return}
 if(key==='openPlaybooks'){openPlaybooks();return}
 if(key==='autoPlaybookModal'){autoPlaybookModal();return}
 if(key==='quickAutoPlaybook'){
  flash('Menyusun Playbook otomatis sesuai komposisi tim…');
  const res=await mutate({type:'generatePlaybook',preset:id,room:rid||'studio',runNow:false});
  openPlaybooks();flash('Playbook otomatis selesai dibuat ('+(res.generatedMode==='ai'?'AI':'Smart Blueprint')+').');return;
 }
 if(key==='skillModal'){skillModal(id);return}
 if(key==='boostSkill'){
  const [mid,skid]=String(id).split('|');
  const m=member(mid),sk=(m?.skills||[]).find(x=>x.id===skid);
  if(!m||!sk)return;
  const nextLv=Math.min(10,(sk.level||1)+1);
  await mutate({type:'upgradeSkill',id:mid,name:sk.name,level:nextLv,notes:sk.notes||''});
  employeeDesk(mid);
  flash('Skill "'+sk.name+'" naik ke Lv.'+nextLv+'/10 (+8 XP)!');return;
 }
 if(key==='deleteSkill'){const [mid,skid]=String(id).split('|');await mutate({type:'deleteSkill',memberId:mid,skillId:skid});employeeDesk(mid);flash('Skill dihapus.');return}
 if(['selfUpgradeMember','selfUpgradeAll','selfUpgradeMemberDeep','selfUpgradeAllDeep','selfUpgradeMemberDiscussion','selfUpgradeAllDiscussion'].includes(key)){
  const isDiscussion=key.endsWith('Discussion');
  const isDeep=key.endsWith('Deep');
  const isMember=key.startsWith('selfUpgradeMember');
  const intensity=isDiscussion?'discussion':(isDeep?'deep':'standard');
  flash(isDiscussion?(isMember?'💬 Meng-upgrade kecerdasan diskusi & rapat Owner-First…':'💬 Meng-upgrade kecerdasan diskusi seluruh tim (+5 skill rapat & presisi)…'):isDeep?(isMember?'🚀 Menjalankan Deep Upgrade (+5 skill & pola pikir)…':'🚀 Menjalankan Deep Upgrade seluruh tim (+5 skill & pola pikir)…'):(isMember?'Meng-upgrade skill & pengetahuan pegawai secara mandiri…':'Mengevaluasi & meng-upgrade skill seluruh tim…'));
  const res=await mutate({type:'selfUpgrade',intensity,...(isMember?{id}:{})});
  const list=res.upgradedSummary||[];
  const totalAdded=list.reduce((n,x)=>n+((x.upgraded||[]).length),0);
  if(isMember&&dlg.open)employeeDesk(id);
  else if(view==='overview')patchIsoSidePanel();
  flash((isDiscussion?'💬 Upgrade Diskusi selesai! ':isDeep?'🚀 Deep Upgrade selesai! ':'Upgrade skill selesai! ')+totalAdded+' peningkatan skill diterapkan untuk '+list.length+' pegawai — siap rapat presisi.');return;
 }
 if(key==='toggleAutoPilot'){
  const nextVal=!(s.aiEngine?.autoPilotFallback!==false);
  await mutate({type:'setAutoPilot',enabled:nextVal});
  flash(nextVal?'Auto-Pilot penuh aktif — pegawai yang hening otomatis dibangunkan Built-in AI.':'Auto-Pilot disetel hanya untuk pegawai Mode Hybrid.');return;
 }
 if(key==='smartAssistTask'||key==='smartAssistMeeting'||key==='smartAssistMember'||key==='smartAssistAll'){
  flash('⚡ Menyusun eksekusi & kesimpulan pakar…');
  const payload={
   type:'smartAssist',
   ...(key==='smartAssistTask'?{taskId:id}:key==='smartAssistMeeting'?{roomId:id||rid}:key==='smartAssistMember'?{memberId:id}:{})
  };
  const res=await mutate(payload);
  if(key==='smartAssistTask'&&dlg.open)details(id);
  else if(key==='smartAssistMember'&&dlg.open)employeeDesk(id);
  flash(res.executed?(res.mode==='ai'?'⚡ Selesai! '+res.executed+' aksi dieksekusi penuh oleh AI.':'⚡ Selesai! Kerangka analisis & kesimpulan pakar siap ditinjau di Meja Direktur.'):'Tidak ada antrean yang perlu dijalankan saat ini.');
  return;
 }
 if(key==='runAgentTask'||key==='runAgentMeeting'||key==='runAgentMember'||key==='runAgentAll'){
  flash('Membangunkan pegawai untuk langsung mengeksekusi…');
  const payload={
   type:'runAgentNow',
   ...(key==='runAgentTask'?{taskId:id}:key==='runAgentMeeting'?{roomId:id||rid}:key==='runAgentMember'?{memberId:id}:{})
  };
  const res=await mutate(payload);
  if(key==='runAgentTask'&&dlg.open)details(id);
  else if(key==='runAgentMember'&&dlg.open)employeeDesk(id);
  flash(res.executed?'Selesai! '+res.executed+' aksi pegawai berhasil dieksekusi langsung.':'Tidak ada antrean yang perlu dijalankan saat ini.');return;
 }
 if(key==='newPlaybook'){newPlaybookModal();return}
 if(key==='runPlaybookModal'){runPlaybookModal(id);return}
 if(key==='deletePlaybook'){modal('Hapus Playbook?',form('deletePlaybook',hidden('id',id)+'<p>Playbook akan dihapus. Tugas yang sedang berjalan tetap dilanjutkan.</p>','Hapus Playbook'));return}
 if(key==='newKnowledge'){knowledgeModal();return}
 if(key==='editKnowledge'){knowledgeModal(id);return}
 if(key==='deleteKnowledge'){modal('Hapus Pengetahuan Studio?',form('deleteKnowledge',hidden('id',id)+'<p>Panduan ini tidak lagi disertakan ke workInstructions pegawai.</p>','Hapus panduan'));return}
 if(key==='webhookModal'){webhookModal(id);return}
 if(key==='ownerWebhookModal'){ownerWebhookModal();return}
 if(key==='inboundWebhookModal'){inboundWebhookModal();return}
 if(key==='telegramModal'){telegramModal();return}
 if(key==='checkTelegramHealth'){
  flash('Memeriksa status live Webhook Telegram…');
  const res=await api({type:'telegramStatus',requestId:crypto.randomUUID()});
  telegramModal(null,res);
  flash(res.webhookInfo?.ok?'🩺 Webhook Telegram sehat ('+res.webhookInfo.pendingCount+' pending).':'Gagal memeriksa status Telegram: '+(res.webhookInfo?.error||res.error||'err'));
  return;
 }
 if(key==='testTelegramBot'){
  flash('Mengirim pesan uji + tombol Menu 1-Tap ke Bot Telegram Anda…');
  const res=await api({type:'testTelegramBot',requestId:crypto.randomUUID()});
  flash(res.ok?'✈️ Pesan uji + Menu 1-Tap terkirim ke '+res.sent+' chat Telegram Anda!':'Gagal mengirim ke Telegram: '+(res.error||'cek Chat ID / token bot.'));
  return;
 }
 if(key==='disconnectTelegramBot'){
  await mutate({type:'setTelegramBot',disconnect:true});
  dlg.close();flash('Koneksi Bot Telegram diputus dan webhook dihapus.');return;
 }
 if(key==='enableInboundWebhook'){
  const res=await mutate({type:'setInboundWebhook',enabled:true});
  inboundWebhookModal(res.inboundToken||'');
  flash('Token Inbound Webhook aktif — simpan token sebelum menutup dialog.');return;
 }
 if(key==='disableInboundWebhook'){
  await mutate({type:'setInboundWebhook',enabled:false});
  dlg.close();flash('Inbound Webhook dimatikan dan token lama dicabut.');return;
 }
 if(key==='runtimeModal'){runtimeModal(id);return}
 // 4.2: saklar Pause/Resume = setRuntime autoRespond (logika sudah ada di runtimeModal).
 if(key==='togglePause'){const m=member(id);if(!m)return;const on=m.autoRespond===false;await mutate({type:'setRuntime',id,runtime:m.runtime||'muse',aiProvider:m.aiProvider||'auto',aiModel:m.aiModel||'',autoRespond:on});employeeDesk(id);flash(on?'Respon otomatis aktif.':'Respon otomatis dijeda.');return}
 if(key==='museRoutineModal'){museRoutineModal(id);return}
 if(key==='wakeMuseTask'){
  const t=s.tasks.find(x=>x.id===id);
  const who=t?author(t.assignee):'pegawai';
  await copyPromptText(buildMuseWakePrompt(s,{taskId:id}),'Prompt panggilan tugas disalin! Tempel di tab Muse '+who+' (1× bangun langsung tuntas).','Panggil '+who+' di Tab Muse');
  return;
 }
 if(key==='wakeMuseMeeting'){
  await copyPromptText(buildMuseWakePrompt(s,{roomId:id||rid}),'Prompt panggilan Rapat Virtual disalin! Tempel di tab Muse peserta yang menunggu.','Panggil Peserta Rapat di Tab Muse');
  return;
 }
 if(key==='wakeMuseMember'){
  const who=author(id);
  await copyPromptText(buildMuseWakePrompt(s,{memberId:id}),'Prompt panggilan untuk '+who+' disalin! Tempel di tab akun Muse-nya.','Panggil '+who+' di Tab Muse');
  return;
 }
 if(key==='upgradeMuseMember'){
  const who=author(id);
  await copyPromptText(buildMuseWakePrompt(s,{memberId:id,mode:'upgrade'}),'Prompt Self-Upgrade untuk '+who+' disalin! Tempel di tab Muse-nya agar belajar & naik level lewat otak Muse sendiri.','Upgrade Skill '+who+' via Tab Muse');
  return;
 }
 if(key==='hybridGuide'){hybridGuideModal();return}
 if(key==='relayGuide'){relayGuideModal();return}
 if(key==='testWebhook'||key==='testOwnerWebhook'){
  flash('Mengirim uji ping webhook…');
  const res=await api({type:'testWebhook',...(key==='testOwnerWebhook'?{target:'owner'}:{id}),requestId:crypto.randomUUID()});
  if(Array.isArray(res.webhookLogs)){s.webhookLogs=res.webhookLogs;if(!dlg.open)draw();}
  flash(res.ok?'Webhook merespons OK ('+res.status+') dalam '+res.latencyMs+' ms.':'Webhook gagal ('+(res.status||res.error||'timeout')+'). Periksa endpoint Anda.');
  return;
 }
 if(key==='advanceStep'){modal('Lanjutkan ke tahap Playbook berikutnya',form('advanceStep',hidden('id',id)+area('Catatan serah-terima untuk tahap berikutnya (opsional)','note','',1500).replace('required',''),'Estafet sekarang'));return}
 if(key==='exportGroup'){
  const group=s.rooms.find(r=>r.id===id);if(!group)return;
  const messages=s.messages.filter(m=>m.room===id).map(({file,...m})=>({...m,sender:author(m.actor),...(file?{file:{id:file.id,name:file.name,mime:file.mime,size:file.size}}:{})}));
  const payload={studio:s.name,group:{id:group.id,name:group.name,description:group.description||''},exportedAt:new Date().toISOString(),messages};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='riwayat-'+group.name.replace(/[^\p{L}\p{N}-]+/gu,'-')+'-'+dayOf(Date.now())+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);return
 }
 if(key==='workspaceSettings'){modal('Pengaturan studio',form('workspace',field('Nama studio','name',s.name,60),'Simpan nama studio'));return}
 if(key==='peopleTab'){peopleTab=id;draw();return}
 if(key==='reviewBoard'){reviewOnly=true;taskFilter='all';taskOwner=taskRoom=taskPriority=taskQuery='';navigate('board');draw();return}
 if(key==='clearReview'){reviewOnly=false;draw();return}
 if(key==='restoreMember'){modal('Pulihkan '+member(id).name+'?',form('restoreMember',hidden('id',id)+'<p>Pegawai masuk kembali ke grup utama. Atur ulang grup dan terbitkan token baru jika ingin menghubungkan Muse.</p>','Pulihkan pegawai'));return}
 if(key==='enhanceBrief'){
  const f=dlg.querySelector('form');
  if(!f)return;
  const titleVal=f.elements.title?.value||'';
  const rawVal=f.elements.detail?.value||'';
  const kindVal=f.elements.kind?.value||'umum';
  const assId=f.elements.assignee?.value||'';
  const targetM=member(assId)||members()[0]||null;
  const res=teamExpert?teamExpert.enhanceBriefText({title:titleVal,rawDetail:rawVal,kind:kindVal,member:targetM,studioKnowledge:s.knowledge||[]}):{detail:rawVal,output:'',kind:kindVal};
  if(f.elements.detail)f.elements.detail.value=res.detail;
  if(f.elements.output&&!f.elements.output.value.trim())f.elements.output.value=res.output;
  if(f.elements.kind&&res.kind)f.elements.kind.value=res.kind;
  flash('Brief & standar hasil dipertajam otomatis sesuai kerangka pakar '+(targetM?.name||'tim')+'!');
  return;
 }
 if(key==='editTask'){
  const task=s.tasks.find(t=>t.id===id);if(!task)return;
  modal('Edit rincian tugas',form('editTask',hidden('id',id)+field('Judul','title',task.title,140)+'<div class="between wrap"><span>Brief</span>'+btn('✨ Pertajam Brief Otomatis','enhanceBrief','soft')+'</div><label><textarea name="detail" required maxlength="3500" rows="4">'+esc(task.detail)+'</textarea></label><label>Hasil yang diminta<textarea name="output" maxlength="800" rows="2">'+esc(task.output)+'</textarea></label>'+planningFields(task),'Simpan perubahan'));return
 }
 if(key==='studioSearch'){openStudioSearch();return}
 if(key==='groupList'){groupList();return}
 if(key==='roomInfo'){modal(room().name,channelTools());return}
 if(key==='messageSearch'){findMessages();return}
 if(key==='roomTab'){if(Object.hasOwn(roomTabs,id)){activeTab=id;saveUiSession();draw()}return}
 if(key==='jumpMessage'){jumpMessage(id);return}
 if(key==='olderMessages'){
  const feed=document.querySelector('#feed'),top=feed?feed.scrollTop:0,height=feed?feed.scrollHeight:0;
  const restoreScroll=()=>{const next=document.querySelector('#feed');if(next)next.scrollTop=top+next.scrollHeight-height};
  // Masih ada pesan lokal yang belum terungkap: ungkap 60 lagi (tanpa jaringan).
  if(chatStreamMessages(groupMessages()).length>visibleCount){visibleCount+=60;draw();restoreScroll();return}
  // Semua pesan lokal sudah terungkap: muat satu halaman lama dari server.
  if(olderLoading||olderExhausted)return;
  const p=loadOlderMessages();draw(); // draw di sini menampilkan "Memuat…"
  const ok=await p;
  if(ok){visibleCount+=60;draw();restoreScroll()}else draw();
  return;
 }
 if(key==='quoteMessage'||key==='cancelQuote'){drafts.set(rid,{...currentDraft(),requestId:undefined,replyTo:key==='quoteMessage'?id:''});draw();document.querySelector('#send textarea')?.focus();return}
 if(key==='messageTask'){const origin=groupMessages().find(m=>m.id===Number(id));if(origin)taskForm(false,null,origin);return}
 if(key==='drive'){navigate('drive');draw();if(live)await refreshDrive();return}
 if(key==='driveSetup'){driveSetup();return}
 if(key==='driveRefresh'){if(driveLoading)return;await refreshDrive();return}
 if(key==='driveRetry'){await driveCall('driveRetry');await refreshDrive();flash('Sinkronisasi masuk antrean.');return}
 if(key==='notifications'){notificationsModal();return}
 if(key==='openNotification'){const n=currentNotes.find(n=>n.id===id);if(!n)return;if(dlg.open)dlg.close();if(n.view==='board'&&n.target){navigate('board');draw();details(n.target)}else{navigate(n.view);draw()}return}
 if(key==='copyRedirect'){try{await navigator.clipboard.writeText(currentRedirectUri);flash('Redirect URI disalin.')}catch{flash('Salin alamat redirect secara manual dari kolom di atas.')}return}
 if(key==='cancelUpload'){if(cancelUploadFn){cancelUploadFn();cancelUploadFn=null}else flash('Unggahan tidak bisa dibatalkan di tahap ini.');return}
 if(key==='deleteMessage'){modal('Hapus pesan?',form('deleteMessage',hidden('id',id)+'<p>Pesan akan dihapus permanen dari grup ini dan membebaskan kuota riwayat studio.</p>','Hapus pesan'));return}
 if(key==='deleteTask'){const t=s.tasks.find(t=>t.id===id);if(!t)return;modal('Hapus tugas?',form('deleteTask',hidden('id',id)+'<p>Tugas “'+esc(t.title)+'” beserta seluruh utas pesannya akan dihapus permanen.</p>','Hapus tugas'));return}
 if(key==='deleteRoom'){const r=s.rooms.find(r=>r.id===id);if(!r||r.id==='studio')return;modal('Hapus grup?',form('deleteRoom',hidden('id',id)+'<p>Grup “'+esc(r.name)+'” beserta seluruh pesannya akan dihapus permanen. Pastikan tidak ada tugas terbuka atau jadwal aktif di grup ini.</p>','Hapus grup'));return}
 if(key==='employeeDesk'){employeeDesk(id);return}
 if(key==='nudgeMember'){
  // F-1: satu ketuk mengirim nudge sebagai PESAN OWNER BIASA ke ruangan studio,
  // jalur kirim yang sama seperti chat biasa (mutate type:'message' + optimistis).
  // Tanpa auto-claim, tanpa paksaan. Klik ganda dicegah: nudgeSending diperiksa
  // sebelum await pertama, tombol nonaktif selama pengiriman berlangsung.
  const m=member(id);
  if(!m)return;
  if(nudgeSending.has(id))return;
  const roomId=nudgeRoomId(s,id);
  if(!roomId){flash('Tidak ada grup tujuan untuk pengingat ini.');return}
  const body=buildNudgeMessage(m),requestId=crypto.randomUUID();
  nudgeSending.add(id);draw();
  pendingMsgs.push({key:requestId,room:roomId,body,at:new Date().toISOString(),actor:'owner',kind:'chat',mentions:[id]});
  draw();
  try{
   await mutate({type:'message',requestId,room:roomId,body,mentions:[id]});
   flash('Pengingat terkirim ke '+author(id)+' di '+(s.rooms.find(r=>r.id===roomId)?.name||'grup')+'.');
  }catch(err){pendingMsgs=pendingMsgs.filter(p=>p.key!==requestId);draw();throw err}
  finally{nudgeSending.delete(id);draw()}
  return;
 }
 if(key==='assignDesk'){taskForm(false,id);return}
 if(key==='reload'){location.reload();return}
 if(key==='close'){dlg.close();return}
 if(key==='menu'){if(document.body?.classList.contains('immersive-nav-open')){document.body?.classList.remove('immersive-nav-open');return}openNav=!openNav;draw();document.querySelector(openNav?'.studio-identity':'.mobilemenu')?.focus();return}
 if(key==='login'){try{await login()}catch(err){const warning=document.querySelector('#owner-error');if(warning)warning.textContent=err.message;else flash(err.message)}return}
 if(key==='logout'){stopStream();await signout();location.replace(location.pathname);return}
 if(key==='channel'){if(dlg.open)dlg.close();rid=id;activeTab='chat';highlightId=null;visibleCount=60;saveUiSession();navigate('room');draw();return}
 if(['overview','meeting','room','team','board','connections','agenda','files'].includes(key)){if(key==='board')reviewOnly=false;if(dlg.open)dlg.close();navigate(key);draw();return}
 if(key==='selectDay'||key==='today'||key==='weekNext'||key==='weekPrev'){selectedDay=key==='selectDay'?id:key==='today'?dayOf(Date.now()):dayOf(dateOf(selectedDay)+(key==='weekNext'?7:-7)*dayMs);draw();return}
 if(key==='filterFiles'||key==='filterTask'){if(key==='filterFiles')fileFilter=id;else taskFilter=id;draw();return}
 if(key==='compose'){fileForm(null,true);return}
 if(key==='newSchedule'){taskForm(true);return}
 if(key==='showSchedule'){const j=(s.schedules||[]).find(x=>x.id===id);if(!j)return;modal(j.template.title,'<div class="form"><b>'+wib(j.nextAt,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' WIB · '+repeats[j.repeat]+'</b><p>'+esc(j.template.detail)+'</p><p>'+esc(author(j.template.assignee))+' · '+esc(j.template.output||kinds[j.template.kind])+'</p>'+btn('Batalkan jadwal','cancelJob','btn danger',id)+'</div>');return}
 if(key==='cancelJob'){modal('Batalkan jadwal?',form('cancelSchedule',hidden('id',id)+'<p>Penugasan berikutnya dihentikan. Tugas yang sudah masuk papan tetap tersedia.</p>','Batalkan jadwal'));return}
 if(key==='newTask'){taskForm();return}
 if(key==='taskDetail'){details(id);return}
 if(key==='newMember'||key==='editMember'){editMember(id);return}
 if(key==='newRoom'||key==='editRoom'){const r=key==='editRoom'?s.rooms.find(r=>r.id===id):null;modal(r?'Atur grup kerja':'Buat grup kerja',form('room',(r?hidden('id',r.id):'')+field('Nama grup','name',r?.name||'',50)+'<label>Deskripsi grup<textarea name="description" rows="3" maxlength="280">'+esc(r?.description)+'</textarea></label>'+(r?.id==='studio'?'<small>Semua pegawai aktif masuk ke grup utama.</small>':'<fieldset class="checks"><legend>Anggota grup</legend>'+members().map(m=>'<label><input type="checkbox" '+(!r||r.members.includes(m.id)?'checked':'')+' name="members" value="'+m.id+'">'+esc(m.name)+' · '+esc(m.role)+'</label>').join('')+'</fieldset>'),r?'Simpan grup':'Buat grup'));return}
 if(key==='briefConnector'){
  const name=member(id)?.name||'pegawai ini';
  modal('Instruksi Ringkas v1.8.1 (Ramah-Muse)','<div class="form"><p>Salin satu kali ke akun Muse untuk '+esc(name)+'. Versi 1.8.1 memakai endpoint JSON stabil + protokol <strong>1× Bangun Tuntas (Single-Wake)</strong> agar tidak macet di status Pending.</p><textarea id="pairtext" readonly rows="6">'+esc('Perbarui konektor Ruang Muse menggunakan '+endpoint+'/openapi.json (versi 1.8.1). Pakai token pegawai tersimpan untuk /agent dan /ping. Pada tiap pemeriksaan: panggil getVersion (/ping dengan Bearer token), lalu readWorkspace jika ada pembaruan. Terapkan PROTOKOL 1× BANGUN TUNTAS pada pendingForMe.recommendedSequence: jawab activeMeeting bila needsMyResponse=true, balas @mention, dan kerjakan tugas antrean dari presence(working) -> start -> unggah hasil lengkap -> review dalam SATU sesi yang sama. Patuhi workInstructions.compiledDirective, learnedLessons, skills, & studioKnowledge, lalu catat pelajaran & naikkan keahlian lewat learn dan upgradeSkill.')+'</textarea><div class="actions wrap">'+btn('Salin instruksi','copy','primary')+btn('⏰ Prompt Jadwal Rutin','museRoutineModal','soft',id)+'</div></div>');return
 }
 if(key==='checkAgent'){const result=await api();s=result;olderExhausted=true;draw();const m=member(id);const d=connectionDiagnosis(m);flash(m?.lastSeen?d.badge+' ('+safeDate(m.lastSeen)+')':d.badge+' — '+d.detail);return}
 if(key==='connect'){if(!live){dlg.close();navigate('connections');draw();return}connect(id);return}
 if(key==='attach'){fileForm(id);return}
 if(key==='attachMeeting'){fileForm(null,false,null,id);return}
 if(key==='roomFiles'){const files=s.messages.filter(m=>m.room===rid&&m.file);modal('Berkas ruang',files.length?files.slice().reverse().map(m=>fileCard(m)+(m.task?btn(esc(s.tasks.find(t=>t.id===m.task)?.title||'Utas tugas'),'taskDetail','textbtn',m.task):'')).join(''):'<p class="empty">Belum ada lampiran di ruang ini.</p>');return}
 if(key==='openMedia'){await showFile(id);return}
 if(key==='copy'||key==='copyToken'||key==='copyRoutine'){const sel=key==='copy'?'#pairtext':key==='copyRoutine'?'#routinetext':'#pairtoken';const input=document.querySelector(sel);try{await navigator.clipboard.writeText(input.value);flash(key==='copy'?'Instruksi disalin.':key==='copyRoutine'?'Prompt Jadwal Rutin disalin! Tempel di tab akun Muse pegawai terkait.':'Token disalin untuk kolom kredensial Muse.')}catch{input?.select();flash('Tekan Salin pada perangkat Anda.')}return}
 if(key==='issue'){
  const token='muse.'+ownerId+'.'+id+'.'+Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),n=>n.toString(16).padStart(2,'0')).join('');
  const tokenIssuedAt=new Date().toISOString(),tokenExpiresAt=new Date(Date.now()+90*86400000).toISOString();
  await mutate({type:'credential',id,hash,tokenIssuedAt,tokenExpiresAt});showCredential(token,member(id));return;
 }
 if(['retire','revoke'].includes(key)){modal(key==='retire'?'Arsipkan pegawai?':'Cabut koneksi?',form(key,hidden('id',id)+'<p>Akses '+esc(author(id))+' ke konektor akan dihentikan.</p>','Konfirmasi'));return}
 if(['start','approve'].includes(key)){await mutate({type:key,id});if(dlg.open)details(id);else flash(key==='approve'?'Hasil disetujui!':'Tugas dimulai.');return}
 if(['handoff','review','reopen'].includes(key)){
  const t=s.tasks.find(t=>t.id===id),r=s.rooms.find(r=>r.id===t.room);
  const labels={handoff:'Serah-terima',review:'Ajukan hasil',reopen:'Minta revisi'};
  const learnOpt=key==='reopen'?'<label class="line"><input type="checkbox" name="saveLesson" value="1" checked> Simpan catatan ini ke Buku Pelajaran '+esc(author(t.assignee))+' agar tidak diulang lagi</label>':'';
  modal(labels[key],form(key,hidden('id',id)+(key==='handoff'?'<label>Penerima<select name="to" required>'+opts(members().filter(m=>m.id!==t.assignee&&r.members.includes(m.id)))+'</select></label>':'')+area(key==='reopen'?'Hal yang perlu diperbaiki (bahasa sehari-hari)':'Hasil dan catatan','note')+learnOpt,labels[key]));return
 }
}

document.addEventListener('click',async e=>{const b=e.target.closest('[data-op]');if(!b)return;e.preventDefault();try{await op(b.dataset.op,b.dataset.id)}catch(error){flash(error.message)}});
document.addEventListener('scroll',e=>{if(e.target.id==='feed')markRead(e.target)},true);
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&s&&!setup&&!dlg.open){e.preventDefault();openStudioSearch();return}
 if(e.key==='Escape'&&!dlg.open){
  if(document.body?.classList.contains('immersive-nav-open')){document.body?.classList.remove('immersive-nav-open');return}
  const pn=document.querySelector('.iso-panel-open');
  if(pn){pn.classList.remove('iso-panel-open');return}
  const fs=document.querySelector('.iso-office-shell.is-fullscreen');
  if(fs){fs.classList.remove('is-fullscreen');fs.classList.remove('iso-panel-open');document.body?.classList.remove('immersive-nav-open');requestAnimationFrame(()=>{isoMod?.controlIsoOffice('resize');});return}
  if(openNav){void op('menu');return}
 }
 if(e.target.matches?.('#send textarea, #arenaSpeak textarea')&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();e.target.form.requestSubmit();return}
 if(!s||setup||dlg.open||e.target.matches?.('input, textarea, select'))return;
 if(e.key==='?'){e.preventDefault();void op('shortcutsModal');return}
 if(e.altKey&&!e.ctrlKey&&!e.metaKey){
  const map={'1':'overview','2':'meeting','3':'room','4':'board','5':'agenda','6':'files','7':'team','8':'connections'};
  if(map[e.key]){e.preventDefault();void op(map[e.key]);}
 }
});
document.addEventListener('input',e=>{
 if(e.target.id==='studio-search')studioSearchResults(e.target.value);
 if(e.target.id==='people-search'){peopleQuery=e.target.value;document.querySelector('#directory-rows').innerHTML=rosterRows()}
 if(e.target.id==='task-search'){taskQuery=e.target.value;document.querySelector('#board-rows').innerHTML=boardRows()}
 if(e.target.id==='chat-search')searchResults(e.target.value);
 if(e.target.id==='smartDispatchInput'&&s){
  const roomVal=e.target.form?.elements?.room?.value||'studio';
  const rec=teamExpert?teamExpert.recommendBestAssignee(s,{title:e.target.value,room:roomVal}):null;
  const hint=document.querySelector('#smart-dispatch-hint');
  if(hint&&rec)hint.textContent='🎯 '+rec.nickname+' · '+rec.role+' (Lv.'+rec.skillLevel+')';
 }
 if(['task','schedule'].includes(e.target.form?.id)&&['title','detail'].includes(e.target.name)&&s){
  const f=e.target.form;
  const rec=teamExpert?teamExpert.recommendBestAssignee(s,{title:f.elements.title?.value||'',detail:f.elements.detail?.value||'',kind:f.elements.kind?.value||'umum',room:f.elements.room?.value||'studio'}):null;
  if(rec){
   if(!f.dataset.manualAssignee&&f.elements.assignee)f.elements.assignee.value=rec.memberId;
   const hint=f.querySelector('#auto-triage-hint');
   if(hint)hint.textContent='🎯 Rekomendasi spesialis: '+rec.reason;
  }
 }
 if(e.target.form?.id==='send'){
  drafts.set(rid,Object.fromEntries(new FormData(e.target.form)));
  saveUiSession();
  if(e.target.name==='body'){
   updateMentionPopover(e.target);
   updateLiveTargetHint(e.target.value,'chat-target-hint',rid);
  }
 }
 if(e.target.form?.id==='floorIntercom'&&e.target.name==='body'){
  updateLiveTargetHint(e.target.value,'floor-target-hint',e.target.form.elements?.room?.value||rid);
 }
 if(e.target.form?.id==='arenaSpeak'&&e.target.name==='body'){
  updateLiveTargetHint(e.target.value,'arena-target-hint',e.target.form.elements?.room?.value||arenaRoomId||rid);
 }
});
document.addEventListener('change',e=>{
 if(['taskOwner','taskRoom','taskPriority'].includes(e.target.id)){
  if(e.target.id==='taskOwner')taskOwner=e.target.value;
  if(e.target.id==='taskRoom')taskRoom=e.target.value;
  if(e.target.id==='taskPriority')taskPriority=e.target.value;
  document.querySelector('#board-rows').innerHTML=boardRows();return
 }
 if(e.target.form?.id==='member'&&e.target.name==='template'){refreshProfileSmart();return}
 if(['task','schedule'].includes(e.target.form?.id)&&e.target.name==='outputTemplate'){
  const hit=taskOutputTemplates.find(([k])=>k===e.target.value);
  if(hit&&hit[0]){
   e.target.form.elements.kind.value=hit[2];
   e.target.form.elements.output.value=hit[3];
  }
  return;
 }
 if(e.target.form?.id==='startMeeting'&&e.target.name==='room'){
  const r=s.rooms.find(x=>x.id===e.target.value);
  const box=e.target.form.querySelector('fieldset.checks');
  if(r&&box){
   const peers=roomPeers(r);
   box.innerHTML='<legend>Peserta rapat</legend>'+peers.map(m=>'<label><input type="checkbox" name="participants" value="'+esc(m.id)+'" checked> '+esc(m.name)+' · '+esc(m.role)+'</label>').join('');
  }
  return;
 }
 if(e.target.id==='libraryRoom'){libraryRoom=e.target.value;draw();return}
 if(e.target.id==='routineMemberPicker'){
  const ta=document.querySelector('#routinetext');
  if(ta)ta.value=buildMuseRoutinePrompt(member(e.target.value),endpoint);
  return;
 }
 if(e.target.form?.getAttribute('id')==='upload'&&e.target.name==='room'){const field=e.target.form.elements.task;field.innerHTML=fileTaskOptions(e.target.value)}
 if(e.target.name==='file'&&e.target.form?.id==='upload'){
  droppedFile=null;
  const info=e.target.form.querySelector('.file-picked'),file=e.target.files?.[0];
  if(info)info.innerHTML=file?esc(file.name)+' · '+sizeLabel(file.size)+(file.size>maxBytes?' · <span class="error">Melebihi batas 25 MiB — pilih berkas yang lebih kecil.</span>':''):'';
 }
 if(e.target.form?.getAttribute('id')==='upload'&&['file','room','task','draftName','draftBody'].includes(e.target.name))delete e.target.form.dataset.uploadId;
 if(['task','schedule'].includes(e.target.form?.getAttribute('id'))&&e.target.name==='room'){
  const r=s.rooms.find(r=>r.id===e.target.value);e.target.form.elements.assignee.innerHTML=opts(members().filter(m=>r.members.includes(m.id)));
 }
 if(['task','schedule'].includes(e.target.form?.getAttribute('id'))&&e.target.name==='assignee'){
  e.target.form.dataset.manualAssignee='1';
 }
 if(e.target.form?.id==='send')drafts.set(rid,Object.fromEntries(new FormData(e.target.form)));
});

document.addEventListener('dragover',e=>{
 const dz=e.target.closest?.('#chat-dropzone');
 if(!dz||!s||view!=='room')return;
 e.preventDefault();dz.classList.add('drop-active');
});
document.addEventListener('dragleave',e=>{
 const dz=e.target.closest?.('#chat-dropzone');
 if(dz&&!dz.contains(e.relatedTarget))dz.classList.remove('drop-active');
});
document.addEventListener('drop',e=>{
 const dz=e.target.closest?.('#chat-dropzone');
 if(!dz||!s||view!=='room')return;
 e.preventDefault();dz.classList.remove('drop-active');
 const f=e.dataTransfer?.files?.[0];
 if(f)fileForm(null,false,f);
});
document.addEventListener('paste',e=>{
 if(!s||view!=='room'||dlg.open)return;
 if(!e.target.closest?.('#send'))return;
 const f=Array.from(e.clipboardData?.files||[])[0];
 if(f){e.preventDefault();fileForm(null,false,f);}
});

document.addEventListener('submit',async e=>{
 const f=e.target;e.preventDefault();if(busy)return;
 const data=new FormData(f),a=Object.fromEntries(data),kind=f.getAttribute('id'),button=f.querySelector('button[type=submit],button:not([type])');if(button)button.disabled=true;
 try{
  if(kind==='driveSetup'){
   if(!validDriveClientId(a.clientId))throw Error('Client ID tidak sesuai format. Salin utuh dari Google Cloud Console — bentuknya angka, tanda hubung, lalu .apps.googleusercontent.com.');
   const result=await driveCall('driveConnect',a),url=new URL(result.url);
   if(url.origin!=='https://accounts.google.com')throw Error('Alamat persetujuan Google tidak sah.');
   f.reset();location.assign(url.href);return;
  }
  if(kind==='upload'){
   const picked=data.get('file');
   const file=a.draftName?new File([a.draftBody],a.draftName.trim().replace(/\.md$/i,'')+'.md',{type:'text/markdown'}):(picked&&picked.size?picked:droppedFile);
   if(!file)throw Error('Pilih berkas terlebih dahulu.');
   describe(file.name,file.size);
   const id=f.dataset.uploadId||=crypto.randomUUID(),task=a.task||null,roomId=a.room,body=a.caption.trim();
   busy=true;version++;if(button)button.textContent='Mengirim…';
   const progress=f.querySelector('.upload-progress'),bar=f.querySelector('.upload-bar i'),pct=f.querySelector('.upload-pct');
   if(progress)progress.hidden=false;
   cancelUploadFn=null;
   try{
    await uploadFile(api,file,roomId,task,body,id,{onProgress:(loaded,total)=>{const p=Math.round(loaded/total*100);if(bar)bar.style.width=p+'%';if(pct)pct.textContent=p+'% · '+sizeLabel(loaded)+' dari '+sizeLabel(total)},onCancel:fn=>{cancelUploadFn=fn}});
    droppedFile=null;
    s=await api();olderExhausted=true; // muat ulang penuh sesudah unggah berkas
    draw();if(task)details(task);else dlg.close();flash('Berkas terkirim.');
   }finally{busy=false;version++;cancelUploadFn=null;if(button)button.textContent='Kirim berkas'}
   return
  }
  if(kind==='init'){await mutate({type:'init',name:a.name,count:Number(a.count)});navigate('overview');draw();startStream();return}
  if(kind==='send'){
   const bodyText=String(a.body||'').trim();
   if(/^\/(?:stop|hening|diam)(?:\s+|$)/i.test(bodyText)){
    drafts.delete(rid);
    await mutate({type:'setRoomQuiet',room:rid,quiet:true});
    draw();flash('🤫 Mode Hening aktif — seluruh pegawai langsung berhenti membahas di grup ini.');return;
   }
   if(/^\/lanjut(?:\s+|$)/i.test(bodyText)){
    drafts.delete(rid);
    await mutate({type:'setRoomQuiet',room:rid,quiet:false});
    draw();flash('▶ Diskusi grup diaktifkan kembali.');return;
   }
   if(/^\/poster(?:\s+|$)/i.test(bodyText)){
    const titleHint=bodyText.replace(/^\/poster\s*/i,'').trim();
    drafts.delete(rid);draw();newPosterModal(titleHint);return;
   }
   if(/^\/tugas(?:\s+|$)/i.test(bodyText)){
    const titleHint=bodyText.replace(/^\/tugas\s*/i,'').trim();
    drafts.delete(rid);draw();taskForm(false,a.mention||null,null,titleHint);return;
   }
   if(/^\/tim(?:\s+|$)/i.test(bodyText)){
    const goalHint=bodyText.replace(/^\/tim\s*/i,'').trim();
    drafts.delete(rid);
    if(!goalHint){draw();orchestrateModal('');return;}
    flash('🧠 Koordinator sedang memecah target lintas-spesialis…');
    const res=await mutate({type:'orchestrateGoal',goal:goalHint,room:rid,priority:'normal'});
    flash('🧠 Target berhasil dipecah menjadi '+(res.taskCount||2)+' tugas spesialis!');return;
   }
   if(/^\/rapat(?:\s+|$)/i.test(bodyText)){
    const topicHint=bodyText.replace(/^\/rapat\s*/i,'').trim();
    drafts.delete(rid);
    if(!topicHint){draw();startMeetingModal(rid);return;}
    const r=room();
    const participants=members().filter(m=>r.members.includes(m.id)).map(m=>m.id);
    await mutate({type:'startMeeting',room:r.id,topic:topicHint.slice(0,140),agenda:'',mode:'simultaneous',participants,ownerFirst:true});
    arenaRoomId=r.id;navigate('meeting');draw();flash('🎤 Rapat Owner-First "'+topicHint.slice(0,40)+'" dibuka — tim menyimak arahan pembuka Anda!');return;
   }
   const dest=rid,pending={...currentDraft(),...a};
   pending.requestId??=crypto.randomUUID();drafts.set(dest,pending);
   const r=room(),peers=roomPeers(r);
   const mentions=[...new Set([...(a.mention?[a.mention]:[]),...extractMentions(bodyText,peers)])];
   const optimistic={key:pending.requestId,room:dest,body:bodyText,at:new Date().toISOString(),actor:'owner',kind:'chat',mentions,...(a.replyTo?{replyTo:Number(a.replyTo)}:{})};
   pendingMsgs.push(optimistic);draw();
   const feed0=document.querySelector('#feed');if(feed0)feed0.scrollTop=feed0.scrollHeight;
   try{
    await mutate({type:'message',requestId:pending.requestId,room:dest,body:bodyText,mentions,...(a.replyTo?{replyTo:Number(a.replyTo)}:{})});
   }catch(err){pendingMsgs=pendingMsgs.filter(p=>p.key!==pending.requestId);draw();throw err}
   isoMod?.ownerTypeBurst?.();
   if(drafts.get(dest)===pending){drafts.delete(dest);saveUiSession();}draw();const feed=document.querySelector('#feed');if(feed&&rid===dest){feed.scrollTop=feed.scrollHeight;document.querySelector('#send textarea')?.focus()}return
  }
  if(kind==='reply'){
   const t=s.tasks.find(t=>t.id===a.id);await mutate({type:'message',room:t.room,body:a.body,task:t.id});details(t.id);return
  }
  if(kind==='startMeeting'){
   const participants=data.getAll('participants');
   const ownerFirst=a.ownerFirst==='1';
   await mutate({type:'startMeeting',room:a.room,topic:a.topic,agenda:a.agenda||'',goal:a.goal||'',mode:a.mode,participants,ownerFirst});
   rid=a.room;arenaRoomId=a.room;activeTab='chat';dlg.close();navigate('meeting');draw();flash(ownerFirst?'🎤 Rapat Owner-First dibuka — seluruh tim duduk menyimak, sampaikan arahan pembuka Anda dulu!':'Rapat Virtual dimulai — peserta telah dipanggil ke meja.');return;
  }
  if(kind==='arenaSpeak'){
   const r=await sendDirected(a);
   if(!r)return;
   const arenaFeed=document.querySelector('#arena-feed');
   if(arenaFeed)arenaFeed.scrollTop=arenaFeed.scrollHeight;
   flash('Arahan disampaikan ke ruang rapat.');return;
  }
  if(kind==='nextMeetingRound'||kind==='addMeetingNote'||kind==='endMeeting'){
   await mutate({type:kind,...a});
   dlg.close();flash(kind==='endMeeting'?'Rapat Virtual ditutup.':kind==='addMeetingNote'?'Dicatat ke Papan Tulis Rapat.':'Putaran rapat baru dimulai.');return;
  }
  if(kind==='learn'){
   await mutate({type:'learn',id:a.id,lesson:a.lesson,category:a.category,pinned:a.pinned==='1'});
   employeeDesk(a.id);flash('Pelajaran tersimpan (+6 XP) di memori pegawai.');return;
  }
  if(kind==='upgradeSkill'){
   await mutate({type:'upgradeSkill',id:a.id,name:a.name,level:Number(a.level||2),notes:a.notes||''});
   employeeDesk(a.id);flash('Skill pegawai ditingkatkan (+8 XP) & otomatis masuk prompt kerja.');return;
  }
  if(kind==='orchestrateGoal'){
   flash('🧠 Memecah target secara MECE & membagikan ke spesialis terbaik…');
   const res=await mutate({type:'orchestrateGoal',goal:a.goal,room:a.room||'studio',priority:a.priority||'normal'});
   dlg.close();
   if(view==='overview'){isoSideTab='tasks';patchIsoSidePanel();}
   else{navigate('board');draw();}
   flash('🧠 Target berhasil dipecah menjadi '+(res.taskCount||2)+' tugas spesialis paralel!');
   return;
  }
  if(kind==='generatePlaybook'){
   flash('Merancang Playbook estafet otomatis sesuai peran tim…');
   const runNow=a.runNow==='1';
   const res=await mutate({type:'generatePlaybook',goal:a.goal,room:a.room||'studio',runNow});
   if(runNow){dlg.close();navigate('board');draw();flash('Auto-Playbook dibuat & Tahap 1 langsung berjalan!');}
   else{openPlaybooks();flash('Auto-Playbook selesai disusun ('+(res.generatedMode==='ai'?'AI':'Smart Architect')+').');}
   return;
  }
  if(kind==='playbook'){
   const steps=[];
   for(let i=0;i<3;i++){
    const title=(a['s_title_'+i]||'').trim();
    if(!title)continue;
    steps.push({title,detail:(a['s_detail_'+i]||title).trim(),output:(a['s_output_'+i]||'').trim(),kind:'umum',assignee:a['s_assignee_'+i],autoAdvance:true});
   }
   await mutate({type:'playbook',name:a.name,description:a.description||'',room:a.room,steps});
   openPlaybooks();flash('Playbook estafet disimpan.');return;
  }
  if(kind==='runPlaybook'){
   const dueAt=a.due?Date.parse(a.due+':00+07:00'):null;
   await mutate({type:'runPlaybook',id:a.id,topic:a.topic,context:a.context||'',priority:a.priority||'normal',dueAt});
   dlg.close();navigate('board');draw();flash('Playbook dijalankan — tahap 1 masuk papan tugas.');return;
  }
  if(kind==='smartDispatchForm'){
   const goalRaw=String(a.goal||'').trim();
   if(!goalRaw)return;
   const roomVal=a.room||'studio';
   const rec=teamExpert?teamExpert.recommendBestAssignee(s,{title:goalRaw,room:roomVal}):null;
   const chosenMember=(rec&&member(rec.memberId))||members()[0];
   if(!chosenMember)throw Error('Belum ada pegawai aktif.');
   const enhanced=teamExpert?teamExpert.enhanceBriefText({title:goalRaw,rawDetail:goalRaw,member:chosenMember,studioKnowledge:s.knowledge||[]}):{detail:goalRaw,output:'',kind:'umum'};
   await mutate({
    type:'task',
    room:roomVal,
    title:goalRaw.slice(0,140),
    detail:enhanced.detail,
    output:enhanced.output,
    kind:enhanced.kind,
    assignee:chosenMember.id,
    priority:'normal',
    dueAt:null
   });
   f.reset();
   isoSelectedMember=chosenMember.id;
   isoSideTab='tasks';
   await isoCtl('selectMember',chosenMember.id);
   patchIsoSidePanel();
   flash('⚡ Delegasi cerdas ke '+chosenMember.name+' ('+chosenMember.role+') — brief pakar & standar hasil otomatis disiapkan!');
   return;
  }
  if(kind==='floorIntercom'||kind==='isoMemberChat'){
   const r=await sendDirected(a);
   if(!r)return;
   f.reset();
   flash('Arahan terkirim ke #'+(r.targetRoom.name||'Studio')+(r.targetMember?' (@'+author(r.targetMember.id)+')':'')+'.');
   return;
  }
  if(kind==='setWebhook'){
   const keepSecret=a.hadWebhook==='1'&&a.rotateSecret!=='1';
   const res=await mutate({type:'setWebhook',id:a.id,url:a.url||'',format:a.format||'standard',events:data.getAll('events'),keepSecret});
   if(res.webhookSecret){
    modal('Secret Webhook (tampil sekali)','<div class="form"><p>Gunakan secret ini untuk memverifikasi header <code>X-Muse-Signature</code> (HMAC-SHA256) di server agen Anda:</p><input id="pairtoken" readonly value="'+esc(res.webhookSecret)+'">'+btn('Salin secret','copyToken','primary')+'</div>');
   }else{dlg.close();flash('Pengaturan webhook disimpan (secret lama tetap dipertahankan).');}
   return;
  }
  if(kind==='setOwnerWebhook'){
   const keepSecret=a.hadWebhook==='1'&&a.rotateSecret!=='1';
   const res=await mutate({type:'setOwnerWebhook',url:a.url||'',format:a.format||'standard',keepSecret});
   if(res.ownerWebhookSecret){
    modal('Secret Webhook Pemilik (tampil sekali)','<div class="form"><p>Verifikasi header <code>X-Muse-Signature</code> (HMAC-SHA256) dengan secret berikut:</p><input id="pairtoken" readonly value="'+esc(res.ownerWebhookSecret)+'">'+btn('Salin secret','copyToken','primary')+'</div>');
   }else{dlg.close();flash('Webhook notifikasi pemilik diperbarui.');}
   return;
  }
  if(kind==='setTelegramBot'){
   flash('Menghubungkan, memverifikasi, & menyinkronkan Menu Bot Telegram…');
   const res=await mutate({
    type:'setTelegramBot',
    botToken:(a.botToken||'').trim(),
    allowedChatIds:(a.allowedChatIds||'').trim(),
    defaultRoom:a.defaultRoom||'studio',
    mirrorMode:a.mirrorMode||'all',
    registerWebhook:a.registerWebhook==='1',
    enabled:a.enabled==='1'
   });
   telegramModal(res.telegramSetup||null);
   flash(res.telegramSetup?.webhookActive?'✈️ Bot Telegram @'+(res.telegramSetup.botUsername||'bot')+' aktif 2-arah + Menu "/" tersinkron!':'Pengaturan Bot Telegram tersimpan.');
   return;
  }
  if(kind==='createPoster'){
   const bullets=String(a.bullets||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
   const spec=normalizePosterSpec({
    palette:a.palette||'royal',
    aspect:a.aspect||'portrait',
    kicker:a.kicker||'STUDIO VISUAL',
    badge:a.badge||'',
    title:a.title||'Poster Visual',
    subtitle:a.subtitle||'',
    bullets,
    cta:a.cta||'',
    footer:a.footer||s.name||'Ruang Muse'
   });
   const targetRoom=a.room||rid||'studio';
   const md='🎨 **Poster Visual: '+spec.title+'**\n'+(spec.subtitle?spec.subtitle+'\n\n':'\n')+buildPosterMarkdownBlock(spec);
   await mutate({type:'message',requestId:crypto.randomUUID(),room:targetRoom,body:md,mentions:[]});
   if(a.alsoSavePng==='1'&&live){
    try{
     const blob=await rasterizePosterToPngBlob(spec,1.5);
     const file=new File([blob],posterFileSlug(spec)+'.png',{type:'image/png'});
     await uploadFile(api,file,targetRoom,null,'🖼 Salinan PNG HD: '+spec.title,crypto.randomUUID());
     s=await api();olderExhausted=true; // muat ulang penuh sesudah terbit poster
    }catch{}
   }
   dlg.close();
   if(view!=='files'){rid=targetRoom;activeTab='chat';navigate('room');}
   draw();
   flash('🎨 Poster visual diterbitkan langsung di chat'+(a.alsoSavePng==='1'?' & Pustaka Berkas':'')+'!');
   return;
  }
  if(kind==='addRoomMemory'){
   await mutate({type:'addRoomMemory',room:a.room||rid,text:a.text,kind:a.kind||'decision'});
   roomMemoryModal(a.room||rid);flash('🧠 Memori grup tersimpan permanen.');return;
  }
  if(kind==='setRuntime'){
   await mutate({type:'setRuntime',id:a.id,runtime:a.runtime,aiProvider:a.aiProvider,aiModel:a.aiModel||'',autoRespond:a.autoRespond==='1'});
   dlg.close();flash('Mode mesin pegawai diperbarui.');return;
  }
  if(a.sourceMessage)a.sourceMessage=Number(a.sourceMessage);
  if(kind==='task'||kind==='editTask'){
   delete a.outputTemplate;
   a.dueAt=a.due?Date.parse(a.due+':00+07:00'):null;
   if(a.due&&!Number.isFinite(a.dueAt))throw Error('Tenggat tidak sah.');
   delete a.due;
  }
  if(kind==='reopen'){a.saveLesson=a.saveLesson==='1';}
  if(kind==='member')delete a.template;
  if(kind==='schedule'){delete a.outputTemplate;a.nextAt=Date.parse(a.when+':00+07:00');if(!Number.isFinite(a.nextAt))throw Error('Waktu mulai tidak sah.');delete a.when}
  if(kind==='room')a.members=data.getAll('members');
  if(kind==='deleteMessage')a.id=Number(a.id);
  if(kind==='knowledge'&&!a.room)a.room=null;
  await mutate(kind==='revoke'?{type:'credential',id:a.id,hash:null}:{...a,type:kind});
  if(kind==='schedule'){selectedDay=dayOf(a.nextAt);navigate('agenda');draw()}
  if(kind==='room'){rid=a.id||s.rooms.at(-1).id;navigate('room');openNav=false;draw()}
  if(kind==='deleteRoom'){rid='studio';navigate('overview');draw()}
  if(['review','reopen','handoff','editTask','advanceStep'].includes(kind))details(a.id);else dlg.close();
  flash('Perubahan disimpan.');
 }catch(err){const text=friendlyError(err.message,kind.startsWith('delete')?kind:undefined);const p=f.querySelector('.error');if(p)p.textContent=text;else flash(text)}
 finally{if(button?.isConnected)button.disabled=false}
});

// Paging web (tindak lanjut Fase 2, R-8): muat SATU halaman pesan lama dari
// server — jalan maju dari after=0 dalam halaman limit=100 (hasMore/cursor)
// sampai halaman yang mencapai pesan lokal tertua, lalu ambil 100 pesan
// terbaru dari yang lebih lama itu. Mengembalikan true bila ada halaman
// baru yang di-merge ke state lokal.
async function loadOlderMessages(){
 if(olderLoading||olderExhausted||!s||!Array.isArray(s.messages)||!s.messages.length)return false;
 const oldest=Math.min(...s.messages.map(m=>m.id).filter(Number.isSafeInteger));
 if(!Number.isSafeInteger(oldest))return false;
 olderLoading=true;
 try{
  const {older,reached}=await walkOlderPages(o=>apiPage(o),{after:0,beforeId:oldest,limit:PAGE_LIMIT});
  if(reached&&older.length===0){olderExhausted=true;return false}
  const page=selectOlderPage(older,PAGE_LIMIT);
  if(!page.length)return false;
  s={...s,messages:mergeMessages(s.messages,page)};
  return true;
 }catch(e){flash(e.message);return false}
 finally{olderLoading=false}
}

// Pemulihan celah sinkronisasi: bila satu halaman tail penuh tiba dan pesan
// tertuanya lebih baru dari pesan lokal terbaru, >=100 pesan mungkin tiba
// di antara dua sinkronisasi. Jarang terjadi (poll 3 dtk); pulihkan dengan
// SATU muat ulang penuh, bukan jalan page-per-page.
async function recoverGap(){
 if(gapRecovering||!live||!s)return;gapRecovering=true;
 try{
  const full=normalizeStudioState(await api());
  if(full&&!full.onboarding&&Number.isSafeInteger(full.revision)){s=full;olderExhausted=true;draw()}
 }catch{}
 finally{gapRecovering=false}
}

function applyIncomingState(next,{merge=false}={}){
 if(!next||next.unchanged||next.onboarding||busy)return;
 lastStateAt=Date.now();
 // Pelindung revisi monotonik: tolak snapshot basi dari SSE/poll terlambat agar riwayat tidak melompat mundur!
 if(s&&Number.isSafeInteger(s.revision)&&Number.isSafeInteger(next.revision)&&next.revision<s.revision)return;
 next=normalizeStudioState(next);
 // Paging (R-8): snapshot capped (tail 100) di-merge per id ke state lokal,
 // bukan replace penuh — pesan lama yang sudah dimuat tetap ada.
 const incomingMsgs=next.messages;
 const prevMax=merge&&s?Math.max(0,...(s.messages||[]).map(m=>m.id).filter(Number.isSafeInteger)):null;
 if(merge&&s)next=mergePagedState(s,next);
 recordMovedTasks(next,true);
 s=next;
 if(merge&&prevMax!==null&&needsGapFill(prevMax,incomingMsgs,PAGE_LIMIT))void recoverGap();
 if(dlg.open){
  if(openTaskId){
   const liveThread=document.querySelector('#task-thread-live');
   if(liveThread){
    const nearBottom=liveThread.scrollHeight-liveThread.scrollTop-liveThread.clientHeight<40;
    liveThread.innerHTML=renderTaskThreadHtml(openTaskId);
    if(nearBottom)liveThread.scrollTop=liveThread.scrollHeight;
    hydrateVisibleMedia();
   }
  }
  refreshNotes();
  return;
 }
 if(view==='meeting'&&document.querySelector('#meeting-arena-canvas')){
  boardroomMod?.syncMeetingBoardroom(s,{dark:theme==='dark',camera:arenaCam,roomId:arenaRoomId,recentSpeakers});
  const arenaFeed=document.querySelector('#arena-feed');
  const nearEnd=!arenaFeed||arenaFeed.scrollHeight-arenaFeed.scrollTop-arenaFeed.clientHeight<40;
  const fragment=document.createElement('template');fragment.innerHTML=meetingPage();
  const nextFeed=fragment.content.querySelector('#arena-feed');
  if(arenaFeed&&nextFeed)arenaFeed.replaceChildren(...nextFeed.childNodes);
  if(arenaFeed&&nearEnd)arenaFeed.scrollTop=arenaFeed.scrollHeight;
  for(const sel of ['.arena-header','.arena-room-backdrop','.arena-dock']){
   swapSel(fragment,sel);
  }
  refreshNotes();
  return;
 }
 if(view==='overview'&&showFloor&&document.querySelector('#iso-office-canvas')){
  const now=Date.now(),pulse=computeStudioPulse(s,now);
  isoMod?.syncIsoOffice(s,pulse,{dark:theme==='dark',floorRoom,recentSpeakers,recentArrivals});
  patchIsoSidePanel();
  const oldTicker=document.querySelector('#iso-ticker-slot');
  if(oldTicker&&floorMod&&!document.hidden){
   const tmp=document.createElement('template');tmp.innerHTML=floorMod.renderLiveTicker(s,now);
   if(tmp.content.firstElementChild)oldTicker.replaceWith(tmp.content.firstElementChild);
  }
  const onlinePill=document.querySelector('#iso-online-pill');
  if(onlinePill){
   const onlineCount=pulse.activeCount??(pulse.memberLoad||[]).filter(m=>m.tier==='active').length;
   onlinePill.textContent=onlineCount+'/'+(pulse.memberLoad||[]).length+' aktif';
  }
  const actPill=document.querySelector('#iso-activity-pill');
  if(actPill){
   const activeMtIds=new Set((s.meetings||[]).find(mt=>mt.active)?.participants||[]);
   const loads=pulse.memberLoad||[];
   const busyN=loads.filter(m=>activeMtIds.has(m.id)||m.openCount>0||m.tier==='active').length;
   actPill.textContent='💻 '+busyN+' kerja · ☕ '+Math.max(0,loads.length-busyN)+' santai';
  }
  refreshNotes();
  return;
 }
 if(view==='overview'&&!showFloor&&document.querySelector('.presence-strip')){
  // P-6: overview tanpa lantai — tambal strip kehadiran + KPI saja.
  const fragment=document.createElement('template');fragment.innerHTML=overview();
  for(const sel of ['.presence-strip','.pulse-kpis','.overview-links']){
   swapSel(fragment,sel);
  }
  refreshNotes();
  return;
 }
 if(view==='room'&&activeTab==='chat'&&s.rooms.some(r=>r.id===rid)){
  // P-6: pesan masuk di ruang — tambal feed + header/bar, tanpa mengganti
  // #send (draf ketikan aman) dan tanpa innerHTML ulang seluruh halaman.
  const feed=document.querySelector('#feed'),nearEnd=feed&&feed.scrollHeight-feed.scrollTop-feed.clientHeight<35;
  const fragment=document.createElement('template');fragment.innerHTML=workspace();
  const nextFeed=fragment.content.querySelector('#feed');
  if(feed&&nextFeed)feed.replaceChildren(...nextFeed.childNodes);
  if(feed&&nearEnd){feed.scrollTop=feed.scrollHeight;markRead(feed)}
  for(const sel of ['.room-head','.room-presence-bar','.room-waiting','.room-tabs','.meeting-stage-bar','.inspector','.room-sidebar']){
   swapSel(fragment,sel,sel==='.room-waiting'); // penantian terjawab: hapus barisnya
  }
  const counts=unreadCounts();
  for(const button of (document.querySelectorAll?.('.channel-link')||[])){
   button.querySelector('.unread')?.remove();
   const n=counts.get(button.dataset.id);
   if(n){const badge=document.createElement('span');badge.className='unread';badge.textContent=n;badge.setAttribute('aria-label',n+' pesan baru');button.append(badge)}
  }
  const current=document.querySelector('#send select'),updated=fragment.content.querySelector('#send select');
  if(current&&updated&&current!==document.activeElement&&current.innerHTML!==updated.innerHTML)current.innerHTML=updated.innerHTML;
  hydrateVisibleMedia();
 }else draw();
}

function stopStream(){
 clearTimeout(streamRetryTimer);streamRetryTimer=null;
 streamAbort?.abort?.();streamAbort=null;
 rtMode='sync';
}
function updateRtIndicator(){
 const pill=document.querySelector('.rt-pill');
 if(!pill)return;
 pill.classList.toggle('live',rtMode==='live');
 const txt=pill.querySelector('span:last-child');
 if(txt)txt.textContent=rtMode==='live'?'Tersambung':'Sinkron';
}
function startStream(){
 if(!live||!s||setup||typeof AbortController==='undefined'||typeof ReadableStream==='undefined'||typeof document?.createElement!=='function')return;
 if(document.hidden)return;
 stopStream();
 const ctrl=new AbortController();
 streamAbort=ctrl;
 connectStream({
  sinceRevision:s.revision,
  tail:true,limit:PAGE_LIMIT,
  signal:ctrl.signal,
  onReady:data=>{
   rtMode='live';updateRtIndicator();
   if(data&&Number.isSafeInteger(data.revision)&&data.revision!==s.revision)applyIncomingState(data,{merge:true});
  },
  onUpdate:data=>{
   rtMode='live';updateRtIndicator();
   applyIncomingState(data,{merge:true});
  },
  onClose:reason=>{
   if(streamAbort!==ctrl)return;
   streamAbort=null;
   rtMode='sync';updateRtIndicator();
   if(!live||document.hidden)return;
   streamRetryTimer=setTimeout(startStream,reason==='cycle'?400:4000);
  }
 }).catch(()=>{
  if(streamAbort!==ctrl)return;
  streamAbort=null;
  rtMode='sync';updateRtIndicator();
  if(live&&!document.hidden)streamRetryTimer=setTimeout(startStream,10000);
 });
}

// P-10: ganti teks tahap pada skeleton boot (bila masih tampil).
function setBootStage(text){
 const p=document.querySelector('#app .boot-skeleton p');
 if(p)p.textContent=text;
}

async function start(){
 try{
  const q=new URLSearchParams(location.search);
  const returning=view==='drive'&&q.has('state')&&(q.has('code')||q.has('error'));
  if(returning)history.replaceState(null,'',location.pathname);else {await callback();view=initialView();rid=new URLSearchParams(location.search).get('grup')||rid||'studio'}
  if(location.pathname.replace(/\/$/,'')==='/masuk')history.replaceState(null,'','/ringkasan'+location.search);
  live=!!session();
  if(live){
   // P-10: hasMore snapshot tail selalu false di server (team.js) — BUKAN
   // sinyal ada/tidaknya halaman lama; olderExhausted tetap false di awal.
   setBootStage('Memuat 100 pesan terbaru…');
   const result=normalizeStudioState(await apiPage({tail:true,limit:PAGE_LIMIT}));ownerId=result.owner;
   olderExhausted=false;
   if(result.onboarding){intro();return}
   if(!result.rooms.some(r=>r.id===rid))rid=result.rooms[0]?.id||'studio';
   if(floorRoom!=='all'&&!result.rooms.some(r=>r.id===floorRoom))floorRoom='all';
   if(isoSelectedMember&&!result.members.some(m=>m.active&&m.id===isoSelectedMember))isoSelectedMember='';
   recordMovedTasks(result,false);s=result;
  }else{ownerEntry();return}
  draw();
  startStream();
  void refreshDrive();
  // P-1: tarik modul pakar saat idle agar modal tugas/rapat/profil lengkap.
  if('requestIdleCallback' in window)requestIdleCallback(()=>loadTeamExpert().catch(()=>{}),{timeout:3000});
  else setTimeout(()=>loadTeamExpert().catch(()=>{}),1500);
  if(view==='drive'&&live){
   if(returning){
    try{if(q.has('error'))throw Error('Izin Google belum diberikan.');await driveCall('driveFinish',{code:q.get('code'),state:q.get('state')});flash('Folder Google Drive terhubung.')}
    catch(e){await refreshDrive();driveError=e.message;draw();return}
   }
   await refreshDrive();
  }
 }catch(e){
  document.title='Studio belum terbuka · Ruang Muse';
  app.innerHTML='<main id="konten-utama" class="main"><div class="logo"><span class="mark">m</span>Ruang Muse</div><section class="panel subpanel sp-err-card"><h1>Studio belum terbuka</h1><p class="empty">'+esc(e.message)+'</p><div class="actions wrap">'+btn('Coba lagi','reload','primary')+btn('Kembali ke halaman masuk','logout','btn')+'</div></section></main>';
 }
}

let lastPoll=0;
setInterval(async()=>{
 if(!s||setup||busy||polling||document.hidden||rtMode==='live')return;
 const hasActivePulse=(s.members||[]).some(m=>m.active&&m.statusState==='working')||(s.meetings||[]).some(mt=>mt.active);
 const interval=(view==='room'||view==='meeting'||hasActivePulse)?3000:7500;
 if(Date.now()-lastPoll<interval)return;lastPoll=Date.now();
 const v=version;polling=true;
 try{
  const next=await apiPage({tail:true,limit:PAGE_LIMIT,sinceRevision:s.revision});
  if(v===version&&live&&!busy&&!next.unchanged&&!next.onboarding)applyIncomingState(next,{merge:true});
 }catch(e){if(Date.now()-lastPollError>60000){lastPollError=Date.now();flash(e.message)}}finally{polling=false}
},2500);

document.addEventListener('visibilitychange',()=>{
 if(document.hidden)stopStream();
 else if(live&&s&&!setup)startStream();
});
dlg.addEventListener('close',()=>{
 if(!dlg.open){
  clearPreview();openTaskId=null;droppedFile=null;
  dlg.classList?.remove('dialog-review');
  dlg.replaceChildren?.();
  if(lastFocus&&lastFocus.isConnected)lastFocus.focus();
  lastFocus=null;
  if(s&&!setup)draw();
 }
});
start();
window.matchMedia?.('(min-width: 761px)').addEventListener('change',e=>{if(e.matches&&openNav){openNav=false;draw()}});
