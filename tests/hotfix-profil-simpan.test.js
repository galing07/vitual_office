// Tes hotfix profil-simpan (Ruang Muse): tombol Simpan hilang di modal Edit
// profil / Tambah pegawai + teks select terpotong di field-grid.
//
// AKAR MASALAH (terverifikasi render headless, bukan dugaan):
// 1. `optional()`/`textArea()` di editMember (ui.js) memakai
//    `'" maxlength="'+X[key]||200+'">'` — preseden `+` di atas `||` membuat
//    ekor `"></label>` TIDAK PERNAH ditempel; parser HTML menelan markup
//    berikutnya ke dalam nilai atribut sehingga <button class="primary">
//    tidak pernah terbentuk (0 tombol di form). Hidup sejak Gelombang A
//    (deploy Tahap 2, main 04500b8e); di 8ef9655d masih benar.
// 2. Sesudah (1) diperbaiki, form tetap lebih tinggi dari dialog 92dvh
//    (desktop: form 925 px vs dialog 707 px; HP 390: form 1316 px vs
//    dialog 776 px) sehingga tombol di ujung bawah tidak terlihat tanpa
//    scroll penuh — diperbaiki dengan sticky footer.
// 3. Label opsi select lebih lebar dari kolomnya (desktop 2 kolom ~206 px,
//    HP 1 kolom ~300 px): "Level 2 · Mandiri + Self-QA (Rekomendasi)"
//    261/316 px, "Kreatif persuasif (narasi & sudut pandang)" 266/313 px,
//    "Mendalam & Kritis (Standar Pakar) — …" 620/735 px — diperbaiki
//    dengan menyingkat label (nama kedalaman tanpa glosa, dst.).
//
// Tes browser memakai Chromium headless sungguhan (CDP): aplikasi nyata
// dari dist/ disajikan lokal, Supabase diintersepsi dengan fixture —
// TANPA login, TANPA jaringan luar, TANPA secret. Bila Chromium tidak ada
// di mesin ini, tes browser di-skip dengan alasan jelas (bukan PASS palsu);
// tes sumber tetap jalan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fresh } from '../dist/team.js';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const uiSrc = read('../dist/ui.js');
const cssSrc = read('../dist/style.css');

// ---------- tes sumber (tanpa browser) ----------

test('Hotfix profil-simpan: optional()/textArea() menghasilkan markup utuh', () => {
  // Pola rusak (preseden ||): ekor sesudah ||200 tidak pernah ditempel.
  assert.doesNotMatch(uiSrc, /\[key\]\|\|200\+'/, 'tidak ada lagi pola [key]||200+ tanpa kurung');
  assert.match(uiSrc, /\(\(teamExpert\?teamExpert\.personalFields:\{\}\)\[key\]\|\|200\)\+'/, 'maxlength memakai ((...)[key]||200)');
  // Uji fungsional: ekstrak kedua helper apa adanya, jalankan dengan stub.
  const m = { nickname: '', address: '', specialties: 'Riset', deliverables: 'Laporan', style: '', instructions: '', memory: '' };
  const teamExpert = { personalFields: { nickname: 24, address: 100, specialties: 800, deliverables: 2800, style: 1200, instructions: 4000, memory: 4000 } };
  const esc = v => String(v ?? '').replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const optExpr = uiSrc.match(/const optional=\(label,key\)=>([^;]*);/)?.[1];
  const taExpr = uiSrc.match(/const textArea=\(label,key,hint\)=>([^;]*);/)?.[1];
  assert.ok(optExpr, 'optional() ditemukan di ui.js');
  assert.ok(taExpr, 'textArea() ditemukan di ui.js');
  const optional = eval('(label,key)=>' + optExpr); // eslint-disable-line no-eval
  const textArea = eval('(label,key,hint)=>' + taExpr); // eslint-disable-line no-eval
  assert.equal(optional('Nama panggilan', 'nickname'), '<label>Nama panggilan<input name="nickname" value="" maxlength="24"></label>');
  assert.equal(optional('Keahlian', 'specialties'), '<label>Keahlian<input name="specialties" value="Riset" maxlength="800"></label>');
  const ta = textArea('Standar hasil', 'deliverables', 'Format');
  assert.match(ta, /maxlength="2800" rows="3"/, 'textarea menutup atribut maxlength lalu rows');
  assert.ok(ta.endsWith('>Laporan</textarea></label>'), 'textarea menutup tag + label');
  assert.ok(ta.startsWith('<label>Standar hasil<textarea name="deliverables"'), 'textarea membuka tag utuh');
});

test('Hotfix profil-simpan: label opsi select muat di kolom (sumber)', () => {
  for (const old of ['Konfirmasi rencana dulu', 'Mandiri + Self-QA (Rekomendasi)', 'Eksekutif ringkas (3 poin + tabel)', 'Analitis mendalam (bukti &amp; opsi)', 'Kreatif persuasif (narasi &amp; sudut pandang)', 'Teknis presisi (langkah &amp; cek tepi)']) {
    assert.doesNotMatch(uiSrc, new RegExp(old.replace(/[()+.]/g, '\\$&')), `label lama "${old}" sudah tidak ada`);
  }
  assert.doesNotMatch(uiSrc, /slice\(0,58\)/, 'glosa kedalaman 58 karakter sudah dihapus');
  for (const label of ['Level 1 · Konfirmasi rencana', 'Level 2 · Mandiri + Self-QA', 'Eksekutif ringkas (3 poin)', 'Analitis mendalam (bukti)', 'Kreatif persuasif (narasi)', 'Teknis presisi (langkah)']) {
    assert.ok(uiSrc.includes(label), `label singkat "${label}" ada`);
  }
  // Nama kedalaman terpanjang ("Pemikir Tanpa Batas (Polymath)") muat di
  // HP 390 (avail 300 px, font 16 px ≈ 333 px untuk nama lama 41 karakter).
  assert.doesNotMatch(uiSrc, /Pemikir Tanpa Batas \(Polymath & Terobosan\)/, 'nama unlimited sudah disingkat di ui.js');
  const teamSrc = read('../dist/team.js');
  assert.doesNotMatch(teamSrc, /Pemikir Tanpa Batas \(Polymath & Terobosan\)/, 'nama unlimited sudah disingkat di team.js');
  assert.equal(teamSrc.match(/Pemikir Tanpa Batas \(Polymath\)/g)?.length, 1, 'nama singkat muncul 1× di team.js');
  const backendSrc = read('../backend/team.js');
  assert.equal(backendSrc, teamSrc, 'backend/team.js tetap sinkron dengan dist/team.js');
});

test('Hotfix profil-simpan: tombol submit form modal sticky di bawah dialog', () => {
  assert.match(cssSrc, /\.form>button\.primary\s*\{[^}]*position:\s*sticky[^}]*bottom:\s*0/s, 'CSS .form>button.primary sticky bottom:0 ada');
  assert.match(uiSrc, /<button class="primary">'\s*\+submit\s*\+'\s*<\/button>/, 'form() tetap me-render <button class="primary"> di akhir form');
});

// Cap 797.112 — re-baseline perbaikan visual B1+B2 Fase 2 "Profil Lebih Cerdas"
// (+511 dari 796.601: footer tombol di luar area scroll + reset scrollTop dialog).
// Keputusan owner 7 Des 2026 15:42 WIB: NAIKKAN CAP, deploy Fase 2 apa adanya.
// Total minified terukur sendiri 797.112; cap = total terukur, tanpa margin tambahan.
test('Hotfix profil-simpan: anggaran bundle tayang ≤ cap 797.112 (re-baseline Fase 2 Profil Cerdas, keputusan owner 7 Des 15:42 WIB)', async () => {
  const dir = new URL('../dist/', import.meta.url);
  let total = 0;
  for (const f of readdirSync(dir).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    const raw = readFileSync(new URL(f, dir), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap bundle tayang)`);
});

// ---------- tes browser (Chromium headless sungguhan via CDP) ----------

const CHROME_CANDIDATES = [
  join(process.env.HOME || '', '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  join(process.env.HOME || '', '.cache/ms-playwright/chromium-1255/chrome-linux/chrome'),
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
];
const CHROME = CHROME_CANDIDATES.find(p => p && existsSync(p));
const SKIP_BROWSER = CHROME ? false : 'Chromium headless tidak tersedia di mesin ini — tes browser hanya jalan di VM kerja (cache ms-playwright).';

function fixtureState() {
  const st = fresh(6);
  st.revision = 1;
  st.owner = 'owner-1';
  const kirana = st.members.find(m => m.name === 'Kirana');
  kirana.brief = 'Merancang eksperimen pemasaran dan mengukur hasil.';
  kirana.cognitiveDepth = 'deep';
  kirana.lastSeen = new Date(Date.now() - 5 * 60000).toISOString();
  return st;
}

const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.json': 'application/json' };

async function runBrowserChecks(width) {
  const height = width <= 500 ? 844 : 768;
  const st = fixtureState();
  const stateJson = () => JSON.stringify(st);
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/') p = '/index.html';
      let body, ctype;
      try { body = await readFile(new URL('.' + p, new URL('../dist/', import.meta.url))); ctype = MIME[p.slice(p.lastIndexOf('.'))] || 'application/octet-stream'; }
      catch {
        if (!p.includes('.')) { body = await readFile(new URL('index.html', new URL('../dist/', import.meta.url))); ctype = 'text/html'; }
        else { res.writeHead(404); res.end('nf'); return; }
      }
      res.writeHead(200, { 'Content-Type': ctype });
      res.end(body);
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const cdpPort = 9350 + width;
  const chrome = spawn(CHROME, [`--remote-debugging-port=${cdpPort}`, '--no-sandbox', '--disable-gpu', `--window-size=${width},${height}`, `--user-data-dir=${join(tmpdir(), 'ruang-muse-profil-simpan-' + width)}`, 'about:blank'], { stdio: 'ignore' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const errors = [];
  let diagEval = null;
  try {
    const getJson = async path => {
      for (let i = 0; i < 50; i++) {
        try { const r = await fetch(`http://127.0.0.1:${cdpPort}${path}`); if (r.ok) return await r.json(); } catch {}
        await sleep(200);
      }
      throw Error('CDP tidak merespons di port ' + cdpPort);
    };
    await getJson('/json/version');
    const targets = await getJson('/json/list');
    const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let idSeq = 0; const pending = new Map();
    const b64 = s => Buffer.from(s, 'utf8').toString('base64');
    const CORS = [
      { name: 'Access-Control-Allow-Origin', value: 'http://127.0.0.1:' + port },
      { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
      { name: 'Access-Control-Allow-Headers', value: 'apikey, Authorization, Content-Type, Accept' },
    ];
    const send = (method, params = {}) => new Promise((res, rej) => {
      const id = ++idSeq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
    });
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CONSOLE.ERROR: ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
      if (m.method === 'Fetch.requestPaused') {
        const { requestId, request } = m.params;
        const url = request.url;
        const fulfill = (code, body, ct = 'application/json') => send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [...CORS, { name: 'Content-Type', value: ct }], body: b64(body) });
        if (request.method === 'OPTIONS') return void send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: CORS, body: b64('') });
        if (url.includes('/functions/v1/muse-team/ping')) return void fulfill(200, JSON.stringify({ version: 571, serverTime: new Date().toISOString() }));
        if (url.includes('/functions/v1/muse-team/stream')) return void fulfill(200, 'event: ready\ndata: {"revision":1}\n\n', 'text/event-stream');
        if (url.includes('/functions/v1/muse-team')) {
          if (request.method === 'GET') return void fulfill(200, stateJson());
          const body = JSON.parse(request.postData || '{}');
          if (body.type === 'driveStatus') return void fulfill(200, JSON.stringify({ connected: false }));
          if (body.type === 'member') {
            if (body.id) {
              const mem = st.members.find(x => x.id === body.id);
              if (mem) for (const k of ['name', 'nickname', 'role', 'address', 'avatar', 'specialties', 'autonomy', 'workStyle', 'cognitiveDepth', 'brief', 'deliverables', 'style', 'instructions', 'memory']) if (body[k] !== undefined) mem[k] = body[k];
            } else {
              const nm = { id: 'baru-' + Date.now(), name: body.name, nickname: body.nickname || '', role: body.role, brief: body.brief || '', active: true, lastSeen: null, autonomy: body.autonomy || 'autonomous', workStyle: body.workStyle || 'executive', cognitiveDepth: body.cognitiveDepth || 'deep', avatar: body.avatar || '0', color: 0 };
              st.members.push(nm); st.rooms[0].members.push(nm.id);
            }
            st.revision++;
          }
          return void fulfill(200, stateJson());
        }
        send('Fetch.continueRequest', { requestId });
      }
    };
    const evalJs = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw Error('evaluate gagal: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    };
    diagEval = evalJs;
    const waitFor = async (expr, label, timeout = 20000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        try { if (await evalJs(expr)) return; } catch {}
        await sleep(250);
      }
      throw Error('timeout menunggu: ' + label);
    };
    const measure = `(()=>{
      const dlg=document.querySelector('dialog[open]');
      const form=document.querySelector('#member');
      const btn=form.querySelector('button.primary');
      const r=btn.getBoundingClientRect();
      const cv=document.createElement('canvas').getContext('2d');
      const selects=[...form.querySelectorAll('select')].map(s=>{
        const f=getComputedStyle(s); cv.font=f.fontStyle+' '+f.fontWeight+' '+f.fontSize+' '+f.fontFamily;
        const avail=s.clientWidth-34;
        return {name:s.name, avail, opts:[...s.options].map(o=>({text:o.text, w:Math.round(cv.measureText(o.text).width), trunc:cv.measureText(o.text).width>avail}))};
      });
      return {title:document.querySelector('#dialog-title')?.textContent||'', vh:innerHeight,
        dialog:{scrollTop:dlg.scrollTop, scrollH:dlg.scrollHeight},
        button:{label:btn.textContent.trim(), top:Math.round(r.top), bottom:Math.round(r.bottom), position:getComputedStyle(btn).position, visibleNoScroll:r.top>=0&&r.bottom<=innerHeight},
        selects};
    })()`;
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: '*supabase.co*', requestStage: 'Request' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `sessionStorage.setItem('ruang-muse.auth', JSON.stringify({access_token:'probe-token',refresh_token:'probe-refresh',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer'}));` });
    if (width <= 500) await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/tim` });
    await waitFor(`!!document.querySelector('.team-row [data-op="editMember"]')`, 'tombol Edit di /tim');
    // B1: tombol Simpan TIDAK BOLEH menimpa kontrol/label form di posisi scroll
    // mana pun. Rect tiap elemen dipotong dulu oleh kotak terlihat .form-scroll
    // (konten yang ter-scroll keluar tidak benar-benar terlihat di sana).
    const overlapBtnEval = `(()=>{
      const btn=document.querySelector('#member button.primary').getBoundingClientRect();
      const sc=document.querySelector('#member .form-scroll').getBoundingClientRect();
      const bad=[];
      for (const el of document.querySelectorAll('#member input, #member select, #member textarea, #member label, #member legend, #member summary, #member pre')) {
        const r0=el.getBoundingClientRect();
        const r={left:Math.max(r0.left,sc.left),top:Math.max(r0.top,sc.top),right:Math.min(r0.right,sc.right),bottom:Math.min(r0.bottom,sc.bottom)};
        if (r.right<=r.left||r.bottom<=r.top) continue;
        const ix=Math.min(btn.right,r.right)-Math.max(btn.left,r.left);
        const iy=Math.min(btn.bottom,r.bottom)-Math.max(btn.top,r.top);
        if (ix>2&&iy>2) bad.push(el.tagName+'['+(el.getAttribute('name')||el.textContent.trim().slice(0,20))+'] ix='+Math.round(ix)+' iy='+Math.round(iy));
      }
      return bad;
    })()`;
    // --- Edit profil Kirana ---
    await evalJs(`[...document.querySelectorAll('[data-op="editMember"]')].find(b=>b.closest('.team-row')?.textContent.includes('Kirana'))?.click()`);
    await waitFor(`!!(document.querySelector('dialog[open]') && document.querySelector('#member'))`, 'modal Edit profil');
    await sleep(500);
    let m = await evalJs(measure);
    assert.equal(m.title, 'Edit profil Kirana');
    assert.equal(m.button.label, 'Simpan profil', 'tombol submit ADA di DOM (dulu hilang karena markup rusak)');
    // B1: tombol Simpan profil #member BUKAN lagi sticky penimpa — ia duduk di
    // footer luar area scroll (dialog flex), tetap selalu terlihat tanpa scroll.
    // Aturan sticky generik .form>button.primary tetap ada (tes CSS di atas)
    // untuk form modal lain.
    assert.equal(m.button.position, 'static', 'tombol #member di footer luar scroll, bukan sticky');
    assert.equal(m.dialog.scrollTop, 0, 'pengukuran tanpa scroll');
    assert.ok(m.button.visibleNoScroll, `tombol terlihat tanpa scroll (top=${m.button.top} bottom=${m.button.bottom} vh=${m.vh})`);
    for (const s of m.selects) for (const o of s.opts) assert.ok(!o.trunc, `select ${s.name} "${o.text}" muat (w=${o.w} avail=${s.avail})`);
    assert.deepEqual(await evalJs(overlapBtnEval), [], 'B1: tombol Simpan tidak menimpa kontrol/label saat Edit dibuka');
    // B1 di ujung bawah scroll (dulu: legend Langkah 2 / summary / label /
    // <pre> pratinjau tertutup tombol) + B2: Edit dibiarkan ter-scroll sebelum Simpan.
    await evalJs(`document.querySelector('#member .form-scroll').scrollTop = document.querySelector('#member .form-scroll').scrollHeight`);
    await sleep(300);
    assert.deepEqual(await evalJs(overlapBtnEval), [], 'B1: tombol Simpan tidak menimpa kontrol/label di ujung bawah scroll');
    const saved1 = await evalJs(`(async()=>{
      const name=document.querySelector('#member [name="name"]');
      name.value='Kirana Uji Simpan'; name.dispatchEvent(new Event('input',{bubbles:true}));
      const st0=document.querySelector('dialog[open]').scrollTop;
      document.querySelector('#member button.primary').click();
      await new Promise(r=>setTimeout(r,900));
      return {scrollTopBeforeClick:st0, dialogOpen: !!document.querySelector('dialog[open]'), notice: document.querySelector('#notice')?.textContent||'', teamHasNew: [...document.querySelectorAll('.team-row strong')].some(el=>el.textContent.includes('Kirana Uji Simpan'))};
    })()`);
    assert.equal(saved1.scrollTopBeforeClick, 0, 'klik Simpan tanpa scroll');
    assert.equal(saved1.dialogOpen, false, 'dialog menutup sesudah simpan');
    assert.match(saved1.notice, /Perubahan disimpan/, 'flash "Perubahan disimpan."');
    assert.ok(saved1.teamHasNew, 'nama baru tampil di direktori tim');
    // --- Tambah pegawai (form member yang sama) ---
    await waitFor(`!!document.querySelector('[data-op="newMember"]')`, 'tombol Tambah pegawai');
    await evalJs(`document.querySelector('[data-op="newMember"]').click()`);
    await waitFor(`!!(document.querySelector('dialog[open]') && document.querySelector('#member'))`, 'modal Tambah pegawai');
    await sleep(500);
    m = await evalJs(measure);
    assert.equal(m.title, 'Tambah pegawai');
    assert.equal(m.button.label, 'Simpan profil');
    assert.ok(m.button.visibleNoScroll, `tombol Tambah terlihat tanpa scroll (top=${m.button.top} bottom=${m.button.bottom} vh=${m.vh})`);
    for (const s of m.selects) for (const o of s.opts) assert.ok(!o.trunc, `select ${s.name} "${o.text}" muat (w=${o.w} avail=${s.avail})`);
    assert.deepEqual(await evalJs(overlapBtnEval), [], 'B1: tombol Simpan tidak menimpa kontrol/label saat Tambah dibuka');
    const tambahScroll = await evalJs(`({dlg: document.querySelector('dialog[open]').scrollTop, form: document.querySelector('#member .form-scroll')?.scrollTop})`);
    assert.equal(tambahScroll.dlg, 0, 'B2: dialog scrollTop 0 saat Tambah dibuka');
    assert.equal(tambahScroll.form, 0, 'B2: Tambah terbuka di atas (form-scroll 0) sesudah Edit yang di-scroll ditutup');
    const saved2 = await evalJs(`(async()=>{
      const set=(n,v)=>{const el=document.querySelector('#member [name="'+n+'"]'); if(!el) return false; el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); return true;};
      set('name','Anggota Baru Tes'); set('role','Riset'); set('brief','Mengumpulkan bukti dan mencatat sumber.');
      const st0=document.querySelector('dialog[open]').scrollTop;
      document.querySelector('#member button.primary').click();
      await new Promise(r=>setTimeout(r,900));
      return {scrollTopBeforeClick:st0, dialogOpen: !!document.querySelector('dialog[open]'), notice: document.querySelector('#notice')?.textContent||'', teamHasNew: [...document.querySelectorAll('.team-row strong')].some(el=>el.textContent.includes('Anggota Baru Tes')), count: document.querySelectorAll('.team-row').length};
    })()`);
    assert.equal(saved2.scrollTopBeforeClick, 0, 'klik Simpan Tambah tanpa scroll');
    assert.equal(saved2.dialogOpen, false, 'dialog Tambah menutup sesudah simpan');
    assert.ok(saved2.teamHasNew && saved2.count === 7, 'pegawai baru tampil (7 baris)');
    assert.deepEqual(errors, [], 'tanpa error konsol/halaman selama alur');
    ws.close();
  } catch (e) {
    try {
      if (diagEval) console.log('DIAGNOSTIK BROWSER:', JSON.stringify(await diagEval(`({title: document.title, url: location.href, appText: document.querySelector('#app')?.innerText?.slice(0, 400) || '', hasTeamRows: !!document.querySelector('.team-row'), hasDialog: !!document.querySelector('dialog[open]')})`)));
    } catch {}
    console.log('DIAGNOSTIK BROWSER errors:', JSON.stringify(errors.slice(0, 5)));
    throw e;
  } finally {
    try { chrome.kill(); } catch {}
    await new Promise(r => server.close(r));
  }
}

test('Hotfix profil-simpan (browser): Edit + Tambah pegawai, desktop 1366x768', { skip: SKIP_BROWSER }, async () => {
  await runBrowserChecks(1366);
});

test('Hotfix profil-simpan (browser): Edit + Tambah pegawai, HP 390px', { skip: SKIP_BROWSER }, async () => {
  await runBrowserChecks(390);
});
