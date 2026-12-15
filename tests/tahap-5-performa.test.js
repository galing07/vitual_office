import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController } from '../dist/office-iso.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';
import { renderStudioFloor } from '../dist/studio-floor.js';
import { archiveOldMessages } from '../scripts/archive-lib.mjs';

const now = Date.parse('2026-12-07T10:00:00+07:00');
const iso = ms => new Date(ms).toISOString();
const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');
const teamSrc = readFileSync(new URL('../dist/team.js', import.meta.url), 'utf8');
const teamBackendSrc = readFileSync(new URL('../backend/team.js', import.meta.url), 'utf8');
const studioCss = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
const styleCss = readFileSync(new URL('../dist/style.css', import.meta.url), 'utf8');

// ---- Stub canvas 2D (pola gelombang-b) ----
function stubCtx(rec) {
  return new Proxy({}, {
    get(t, k) {
      if (k === 'canvas') return { width: 1200, height: 700 };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k === 'createPattern') return () => ({});
      if (k === 'measureText') return () => ({ width: 24 });
      if (k === 'fillText') return (...a) => { rec.texts.push(String(a[0])); };
      if (k === 'drawImage') return () => { rec.draws++; };
      if (typeof k === 'string') return () => {};
      return undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
function stubCanvas(rec) {
  return { width: 1200, height: 700, isConnected: true, getContext: () => stubCtx(rec), getBoundingClientRect: () => ({ width: 1200, height: 700, left: 0, top: 0 }), style: {}, classList: { toggle() {} }, addEventListener() {}, parentElement: { getBoundingClientRect: () => ({ width: 1200, height: 700 }) } };
}
function snapshot() {
  const s = fresh(4);
  s.revision = 42;
  const [m0, m1, m2] = s.members;
  m0.lastSeen = iso(now - 3 * 60000);
  m1.lastSeen = iso(now - 30 * 60000);
  m2.lastSeen = iso(now - 120 * 60000);
  s.tasks.push(
    { id: 't1', room: 'studio', assignee: m0.id, title: 'Audit keamanan', status: 'active', kind: 'umum', created: iso(now - 3600000) },
    { id: 't2', room: 'studio', assignee: m1.id, title: 'Poster Peluncuran', status: 'review', kind: 'umum', created: iso(now - 3600000) },
  );
  s.messages.push({ id: 201, room: 'studio', actor: m0.id, kind: 'chat', body: 'Audit selesai', at: iso(now - 60000) });
  return s;
}
function makeCtrl() {
  const s = snapshot();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  sim.time = 5;
  const ctrl = new OfficeCanvasController(sim);
  const rec = { texts: [], draws: 0 };
  globalThis.document = { hidden: false, createElement: () => stubCanvas(rec), addEventListener() {} };
  globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 3, innerWidth: 1200 };
  ctrl.canvas = stubCanvas(rec);
  ctrl.ctx = stubCtx(rec);
  ctrl.width = 1200; ctrl.height = 700; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
  ctrl.dark = false; ctrl.now = now;
  return { ctrl, rec, sim };
}

// ================= 0. Hemat kode nyata (S-T4-2) =================
// Cap 797.112 — re-baseline perbaikan visual B1+B2 Fase 2 "Profil Lebih Cerdas"
// (+511 dari 796.601: footer tombol di luar area scroll + reset scrollTop dialog):
// total minified terukur sendiri 797.112 (metode tes ini); cap = total terukur,
// tanpa margin tambahan (pola L1). Keputusan owner 7 Des 2026 15:42 WIB: NAIKKAN
// CAP, deploy Fase 2 apa adanya.
test('Tahap 5.0: anggaran bundle tayang (minified total) ≤ cap 797.112 B (re-baseline Fase 2 Profil Cerdas, keputusan owner 7 Des 15:42 WIB)', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} B harus ≤ 797.112 B (cap re-baseline Fase 2)`);
});

test('Tahap 5.0: tickLocal DIHAPUS dari team.js (0 pemanggil produksi); archiveOldMessages PINDAH ke scripts/archive-lib.mjs', () => {
  assert.doesNotMatch(teamBackendSrc, /export function tickLocal/, 'tickLocal tidak ada lagi di backend/team.js');
  assert.doesNotMatch(teamSrc, /export function tickLocal/, 'tickLocal tidak ada lagi di dist/team.js');
  assert.doesNotMatch(teamBackendSrc, /export function archiveOldMessages/, 'archiveOldMessages tidak ada lagi di backend/team.js');
  assert.doesNotMatch(teamSrc, /export function archiveOldMessages/, 'archiveOldMessages tidak ada lagi di dist/team.js');
  assert.doesNotMatch(teamBackendSrc, /from ['"]\.\.\/scripts\/archive-lib/, 'team.js tidak bergantung ke skrip arsip');
  // Perilaku pindahan tetap benar (kasus J-6 yang sama seperti fase2-server.test.js).
  const doc = { name: 'Studio Uji', messages: [
    { id: 1, room: 'studio', actor: 'x', kind: 'chat', body: 'lama', at: '2025-01-01T00:00:00.000Z' },
    { id: 2, room: 'studio', actor: 'x', kind: 'chat', body: 'baru', at: '2026-01-01T00:00:00.000Z' },
    { id: 3, room: 'studio', actor: 'x', kind: 'chat', body: 'tugas', task: 't1', at: '2025-01-01T00:00:00.000Z' },
  ] };
  const { archive, pruned } = archiveOldMessages(doc, { beforeAt: '2025-06-01T00:00:00.000Z', keepLast: 1 });
  assert.equal(archive.count, 1, 'hanya pesan chat lama yang diarsipkan');
  assert.equal(archive.messages[0].id, 1, 'yang diarsipkan = pesan id 1');
  assert.equal(pruned.messages.length, 2, 'pesan baru + pesan bertugas dipertahankan');
  assert.throws(() => archiveOldMessages(doc, {}), /beforeId atau beforeAt/, 'tanpa batas eksplisit tetap lempar');
});

test('Tahap 5.0: CSS mati dihapus — .av/.c0-.c6 (style.css), .char-lg + .av (studio.css)', () => {
  assert.doesNotMatch(styleCss, /^\.av \{/m, 'aturan .av (avatar inisial lama) hilang dari style.css');
  for (const c of ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6']) {
    assert.doesNotMatch(styleCss, new RegExp('^\\.' + c + ' \\{', 'm'), `aturan .${c} hilang dari style.css`);
  }
  assert.doesNotMatch(studioCss, /\.char-lg\{/, 'ukuran char-lg (tidak pernah dipakai: hanya xs/sm/md) hilang');
  assert.doesNotMatch(studioCss, /\.rail-account \.av/, 'aturan .rail-account .av hilang (0 elemen ber-class av)');
  assert.doesNotMatch(studioCss, /\.presence-chip \.av\{/, 'aturan .presence-chip .av hilang');
  assert.doesNotMatch(studioCss, /\.chat-post\.by-owner \.av/, 'selektor .chat-post.by-owner .av hilang');
  assert.match(studioCss, /\.presence-chip \.char-av\{/, 'aturan .presence-chip .char-av (yang hidup) tetap ada');
  assert.match(studioCss, /\.char-md\{/, 'ukuran char-md (dipakai) tetap ada');
  // Rebase: sisa dead rule R-T5-3 (.chat-post>.av + :not(.av)) ikut dibersihkan.
  assert.doesNotMatch(studioCss, /\.chat-post>\.av/, 'selektor .chat-post>.av mati sudah dihapus (R-T5-3)');
  assert.doesNotMatch(studioCss, /:not\(\.av\)/, 'penyaring :not(.av) mati sudah dihapus (R-T5-3)');
});

// Rebase: nama grup tidak boleh ter-render vertikal huruf-per-huruf di kolom
// sempit (screenshot owner 12:10 WIB, "Ruang Rapat Utama") — nama dipaksa satu
// baris + ellipsis, di kedua wadah nama grup (rail + sidebar ruang).
test('Rebase: nama grup satu baris + ellipsis (anti-vertikal di kolom sempit)', () => {
  assert.match(studioCss, /\.channel-link>span:first-of-type,\.room-mini-btn>span\{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/, 'aturan ellipsis nama grup ada di studio.css');
});

// ================= 5.2 Quality setting =================
test('Tahap 5.2: setQuality — default Auto, validasi nilai, tersimpan (localStorage try/catch)', () => {
  const store = new Map();
  const prevLs = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, v); } };
  try {
    const { ctrl, sim } = makeCtrl();
    assert.equal(ctrl.quality, 'auto', 'default Auto tanpa simpanan');
    assert.equal(ctrl.setQuality('low'), 'low', 'setQuality(low) mengembalikan low');
    assert.equal(store.get('ruang-muse.quality'), 'low', 'pilihan tersimpan di localStorage');
    assert.equal(sim.degraded, true, 'Low mematikan partikel/awan/goyang via sim.degraded');
    assert.equal(ctrl.setQuality('bogus'), 'auto', 'nilai tak dikenal jatuh ke Auto');
    assert.equal(sim.degraded, false, 'keluar dari Low mengembalikan FX (bila tidak degraded FPS)');
    assert.equal(ctrl.setQuality('high'), 'high', 'setQuality(high) mengembalikan high');
    // Nilai tersimpan dibaca konstruktor berikutnya.
    const ctrl2 = new OfficeCanvasController(sim);
    assert.equal(ctrl2.quality, 'high', 'konstruktor membaca kualitas tersimpan');
  } finally {
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    delete globalThis.document; delete globalThis.window;
  }
});

test('Tahap 5.2: DPR per kualitas — Low 1, Medium 1.5, High 2, Auto bertahap 2→1.5→1.25→1', () => {
  const { ctrl } = makeCtrl();
  try {
    ctrl.setQuality('low'); ctrl.resize();
    assert.equal(ctrl.canvas.width, 1200, 'Low: DPR 1 (lebar 1200 = 1200×1)');
    ctrl.setQuality('medium'); ctrl.resize();
    assert.equal(ctrl.canvas.width, 1800, 'Medium: DPR 1.5 (1200×1.5)');
    ctrl.setQuality('high'); ctrl.resize();
    assert.equal(ctrl.canvas.width, 2400, 'High: DPR 2 (1200×2, devicePixelRatio 3)');
    ctrl.setQuality('auto'); ctrl.resize();
    assert.equal(ctrl.canvas.width, 2400, 'Auto langkah 0: DPR penuh');
    for (const [step, w] of [[1, 1800], [2, 1500], [3, 1200]]) {
      ctrl._dprStep = step; ctrl.resize();
      assert.equal(ctrl.canvas.width, w, `Auto langkah ${step}: lebar kanvas ${w}`);
    }
  } finally { delete globalThis.document; delete globalThis.window; }
});

test('Tahap 5.2: adaptive DPR — FPS <30 selama 3 dtk turun selangkah, FPS >50 pulih; Low tetap jalan', () => {
  const { ctrl, sim } = makeCtrl();
  globalThis.requestAnimationFrame = () => 0;
  try {
    ctrl.quality = 'auto'; ctrl._dprStep = 0; ctrl.degraded = false;
    // Jendela FPS 3 dtk dipenuhi manual sebelum tiap loop (loop mereset penghitung).
    ctrl.lastTs = 1000; ctrl._fpsN = 60; ctrl._fpsT = 2.99; // 60 frame / ~3 dtk = ~20 FPS
    ctrl.loop(1010);
    assert.equal(ctrl.degraded, true, 'FPS ~20 → degraded');
    assert.equal(ctrl._dprStep, 1, 'FPS rendah → DPR turun selangkah');
    assert.equal(ctrl.canvas.width, 1800, 'DPR turun diterapkan via resize()');
    ctrl.lastTs = 2010; ctrl._fpsN = 180; ctrl._fpsT = 2.99; // ~60 FPS
    ctrl.loop(2020);
    assert.equal(ctrl.degraded, false, 'FPS ~60 → pulih dari degraded');
    assert.equal(ctrl._dprStep, 0, 'FPS pulih → DPR naik kembali');
    assert.equal(ctrl.canvas.width, 2400, 'DPR pulih diterapkan');
    // Low (bukan Auto): FPS rendah tidak mengubah DPR, tapi FX tetap mati.
    ctrl.setQuality('low');
    ctrl.lastTs = 3020; ctrl._fpsN = 60; ctrl._fpsT = 2.99;
    ctrl.loop(3030);
    assert.equal(ctrl._dprStep, 0, 'Low: DPR tidak diotak-atik adaptive');
    assert.equal(sim.degraded, true, 'Low: FX tetap mati walau FPS pulih');
    // Mode Tenang + degradasi otomatis tetap jalan (regresi Gelombang C).
    assert.equal(ctrl.setCalm(true), true, 'setCalm tetap jalan');
    assert.equal(ctrl.rafId, 0, 'Tenang tetap mematikan rAF');
    assert.equal(ctrl.setCalm(false), false, 'keluar Tenang tetap jalan');
  } finally {
    delete globalThis.document; delete globalThis.window; delete globalThis.requestAnimationFrame;
  }
});

test('Tahap 5.2: bayangan + pemandangan jauh mati di Low; diteruskan ke GL via lowFx; tombol ada di UI', () => {
  assert.match(isoSrc, /if \(this\.quality !== 'low'\) this\.drawFurnitureShadows/, 'bayangan furnitur mati di Low');
  assert.match(isoSrc, /if \(this\.quality !== 'low'\) this\.drawEllipse3D\(actor\.x, actor\.y, 0\.01/, 'bayangan pijakan karakter mati di Low');
  assert.match(isoSrc, /lowFx: this\.quality === 'low'/, 'lowFx diteruskan ke renderer GL');
  assert.match(glSrc, /renderScene\(\{ sim, cam, amb, dark, t, hideRoof, lowFx,/, 'renderScene GL menerima lowFx');
  assert.match(glSrc, /const skyline = lowFx \? \[\] : \[/, 'skyline (jarak pandang) mati di Low');
  assert.match(glSrc, /for \(const \[cx0, cy0, cz0\] of \(lowFx \? \[\] :/, 'awan GL mati di Low');
  assert.match(isoSrc, /action === 'setQuality'/, 'op setQuality diteruskan ke controller');
  assert.match(isoSrc, /out = sharedCtrl\.setQuality\(payload\)/, 'setQuality diteruskan ke controller via controlIsoOffice (getState mati dihapus hotfix-owner-burst: 0 pemanggil)');
  assert.match(uiSrc, /isoQualityCycle/, 'handler tombol Kualitas ada di ui.js');
  assert.match(uiSrc, /quality:isoQuality/, 'ui.js meneruskan quality ke panel lantai');
  // Ronde 3D-3: tombol orbit digabung ke .map — asersi bentuk sumber diganti
  // render nyata (perilaku sama, cek lebih kuat).
  const sQ = snapshot();
  const htmlQ = renderStudioFloor(sQ, computeStudioPulse(sQ, now), now, { quality: 'auto' });
  assert.match(htmlQ, /data-op="isoQualityCycle"/, 'tombol Kualitas ada di panel lantai (render nyata)');
  assert.match(htmlQ, /Kualitas: Otomatis/, 'label tombol menampilkan kualitas aktif (render nyata)');
  // Label per tingkat (renderStudioFloor nyata).
  const s = snapshot();
  const pulse = computeStudioPulse(s, now);
  for (const [q, label] of [['auto', 'Otomatis'], ['low', 'Rendah'], ['medium', 'Sedang'], ['high', 'Tinggi']]) {
    const html = renderStudioFloor(s, pulse, now, { quality: q });
    assert.match(html, new RegExp('Kualitas: ' + label), `label tombol untuk quality=${q} = ${label}`);
  }
});

// ================= 5.1 Cache lapisan statis (verifikasi, bukan bangun ulang) =================
test('Tahap 5.1: cache lapisan statis — render ke-2 blit, kamera bergerak invalidasi, tema invalidasi', () => {
  const { ctrl, rec } = makeCtrl();
  try {
    ctrl.render();
    const key1 = ctrl._staticKey;
    assert.ok(key1, 'cache statis dibuat pada render pertama');
    assert.ok(ctrl._staticCanvas, 'offscreen cache ada');
    const draws1 = rec.draws;
    ctrl.render();
    assert.ok(rec.draws > draws1, 'render ke-2 mem-blit cache (drawImage kanvas utama)');
    assert.equal(ctrl._staticKey, key1, 'kamera diam: kunci cache stabil (1 rebuild)');
    // Kamera bergerak → kunci berubah (keterbatasan desain: cache ruang-layar).
    ctrl.yaw += 0.01;
    ctrl.render();
    assert.notEqual(ctrl._staticKey, key1, 'yaw bergerak menginvalidasi cache');
    // Ganti kualitas ke Low → bayangan hilang dari lapisan statis (invalidasi).
    ctrl.setQuality('low');
    ctrl.render();
    assert.notEqual(ctrl._staticKey, key1, 'ganti kualitas menginvalidasi cache');
    assert.match(isoSrc, /this\.width, this\.height, dark, amb\.key, this\.sim\.reviewCount/, 'kunci cache memuat ukuran/tema/ambience/kamera');
  } finally { delete globalThis.document; delete globalThis.window; }
});

test('Tahap 5.1/R-7: sunAlpha/lampGlow konstan per amb.key — kunci amb.key sudah mencakup keduanya', () => {
  // officeThemeAmbiance mengembalikan 1 dari 5 preset tetap; sunAlpha/lampGlow
  // literal per preset, bukan fungsi waktu berjalan — jadi amb.key di kunci
  // cache sudah menentukan keduanya persis (R-7 A–C: bukan masalah).
  for (const v of ['sunAlpha: 0.04', 'sunAlpha: 0.22', 'sunAlpha: 0.17', 'sunAlpha: 0.24', 'sunAlpha: 0.06']) {
    assert.match(isoSrc, new RegExp(v.replace('.', '\\.')), `preset memuat ${v}`);
  }
  assert.doesNotMatch(isoSrc, /sunAlpha: Math|sunAlpha: [a-zA-Z]+\./, 'sunAlpha bukan hasil hitung waktu berjalan');
  assert.match(isoSrc, /amb\.key, this\.sim\.reviewCount/, 'kunci cache memuat amb.key');
});

// ================= 5.4 draw() DOM (ukur dulu — tidak diubah) =================
test('Tahap 5.4: jalur panas poll sudah parsial — full draw() hanya di else untuk view sekunder', () => {
  // Poll/SSE hanya memanggil applyIncomingState bila revisi berubah.
  assert.match(uiSrc, /if\(v===version&&live&&!busy&&!next\.unchanged&&!next\.onboarding\)applyIncomingState/, 'poll: applyIncomingState hanya bila revisi berubah');
  assert.match(uiSrc, /if\(!next\|\|next\.unchanged\|\|next\.onboarding\|\|busy\)return;/, 'applyIncomingState menolak snapshot unchanged/basi');
  // Cabang parsial: meeting, overview+kanvas, overview tanpa lantai, room chat.
  assert.match(uiSrc, /if\(view==='meeting'&&document\.querySelector\('#meeting-arena-canvas'\)\)/, 'meeting: patch parsial arena');
  assert.match(uiSrc, /if\(view==='overview'&&showFloor&&document\.querySelector\('#iso-office-canvas'\)\)/, 'overview: patch parsial panel+ticker+pill');
  assert.match(uiSrc, /if\(view==='room'&&activeTab==='chat'&&s\.rooms\.some/, 'room chat: patch parsial feed + seksi');
  assert.match(uiSrc, /current!==document\.activeElement&&current\.innerHTML!==updated\.innerHTML/, 'room: select #send tidak disentuh saat fokus');
  // Hanya else yang full draw() — dan tepat 1 di applyIncomingState.
  const applyFn = uiSrc.slice(uiSrc.indexOf('function applyIncomingState'), uiSrc.indexOf('function startStream'));
  assert.equal((applyFn.match(/draw\(\)/g) || []).length, 1, 'applyIncomingState: tepat 1 draw() (cabang else view sekunder)');
  assert.match(applyFn, /\}else draw\(\);/, 'fallback else = full draw() untuk view sekunder');
  // draw() sendiri tetap rebuild penuh (72+ situs pemanggil = aksi pengguna,
  // bukan loop panas) — tidak ditulis ulang di ronde ini.
  assert.match(uiSrc, /function draw\(\)\{/, 'draw() tetap ada sebagai rebuild penuh');
  assert.match(uiSrc, /app\.innerHTML='/, 'draw() memakai app.innerHTML penuh');
});
