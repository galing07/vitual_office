import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController, SERVER_HIT, rackStatusColor, project3D } from '../dist/office-iso.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';
import { renderServerPanel, renderIsoSidePanel } from '../dist/studio-floor.js';

const now = Date.parse('2026-12-07T10:00:00+07:00');
const iso = ms => new Date(ms).toISOString();

function snapshotWithData() {
  const s = fresh(4);
  s.revision = 42;
  const [m0, m1, m2] = s.members;
  m0.lastSeen = iso(now - 3 * 60000); // aktif <10 mnt
  m1.lastSeen = iso(now - 30 * 60000); // terlihat <1 jam
  m2.lastSeen = iso(now - 120 * 60000); // hening
  s.tasks.push(
    { id: 't1', room: 'studio', assignee: m0.id, title: 'Audit keamanan sistem', status: 'active', kind: 'umum', created: iso(now - 3600000) },
    { id: 't2', room: 'studio', assignee: m1.id, title: 'Poster Peluncuran revisi 2', status: 'review', kind: 'umum', created: iso(now - 3600000) },
    { id: 't3', room: 'studio', assignee: m0.id, title: 'Tugas antre', status: 'queued', kind: 'umum', created: iso(now - 3600000) },
  );
  s.messages.push(
    { id: 201, room: 'studio', actor: m0.id, kind: 'chat', body: 'Audit selesai', at: iso(now - 60000) },
    { id: 202, room: 'studio', actor: m1.id, kind: 'chat', body: 'Poster dikirim', at: iso(now - 120000), file: { id: 'f1', name: 'poster.png', size: 1572864 } },
  );
  return { s, members: [m0, m1, m2] };
}

// ---- Stub canvas 2D (Proxy no-op + perekam fillText/drawImage) ----
function stubCtx(rec) {
  return new Proxy({}, {
    get(t, k) {
      if (k === 'canvas') return { width: 920, height: 580 };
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
  return { width: 920, height: 580, getContext: () => stubCtx(rec), getBoundingClientRect: () => ({ width: 920, height: 580, left: 0, top: 0 }), style: {}, classList: { toggle() {} }, addEventListener() {} };
}

test('Gelombang B §3.5: panel server — semua field berlabel sumber, tanpa klaim tanpa sumber', () => {
  const { s } = snapshotWithData();
  const pulse = computeStudioPulse(s, now);
  const html = renderServerPanel(s, pulse, now, { ping: { version: 7, serverTime: '2026-12-07T02:00:00.000Z', at: now }, lastSyncAt: now, rtMode: 'live' });
  assert.match(html, /Versi global ruang/, 'field versi ada');
  assert.match(html, />7</, 'versi dari /ping tampil');
  assert.match(html, /GET \/ping publik/, 'sumber versi dilabeli');
  assert.match(html, /Revisi snapshot/, 'field revisi ada');
  assert.match(html, />42</, 'revisi snapshot tampil');
  assert.match(html, /Rilis tercatat \(deploy 7 Des ~01:10 WIB\)/, 'rilis berlabel catatan deploy');
  assert.match(html, /v3\.9 · main 8ef9655d · Edge Function v31/, 'rilis tercatat benar');
  assert.match(html, /Terakhir deploy tercatat<\/strong><span><b>7 Des 2026 ~01:10 WIB/, 'pengganti uptime = tanggal deploy tercatat');
  assert.doesNotMatch(html, /uptime/i, 'TIDAK ada field uptime (tidak ada sumbernya)');
  assert.doesNotMatch(html, /live terverifikasi/i, 'tidak ada klaim "live terverifikasi"');
  assert.match(html, /1 aktif \(&lt;10 mnt\) · 1 terlihat &lt;1 jam · 2 hening/, 'hitung tier dari snapshot');
  assert.match(html, /Audit keamanan sistem/, 'yang sedang bekerja = tugas aktif nyata');
  assert.match(html, /2 pesan · 3 tugas terbuka · 1 siap tinjau/, 'pesan & tugas dari snapshot');
  assert.match(html, /1 berkas terunggah · total 1\.5 MB · 2 pesan/, 'ukuran data = file snapshot dijumlah');
  assert.match(html, /Terhubung \(SSE\) · revisi 42 · pembaruan terakhir/, 'kesehatan koneksi dilabeli data klien');
  assert.match(html, /Jejak deploy \(catatan deploy, bukan live\)/, 'jejak deploy dilabeli bukan live');
  assert.match(html, /v3\.8 — rilis sebelumnya, tersimpan sebagai rollback/, 'jejak deploy entri ke-2');
});

test('Gelombang B §3.5: /ping gagal — "versi tidak dapat dimuat", snapshot tetap tampil', () => {
  const { s } = snapshotWithData();
  const pulse = computeStudioPulse(s, now);
  const html = renderServerPanel(s, pulse, now, { ping: { error: true, at: now }, lastSyncAt: now, rtMode: 'sync' });
  assert.match(html, /versi tidak dapat dimuat/, 'gagal /ping dilabeli, bukan angka karangan');
  assert.match(html, />42</, 'revisi snapshot tetap tampil saat /ping gagal');
  assert.match(html, /Audit keamanan sistem/, 'tugas aktif tetap tampil saat /ping gagal');
});

test('Gelombang B §3.5: tab Server ada di panel samping', () => {
  const { s } = snapshotWithData();
  const pulse = computeStudioPulse(s, now);
  const html = renderIsoSidePanel(s, pulse, now, { sideTab: 'server', ping: { version: 7, serverTime: '2026-12-07T02:00:00.000Z', at: now }, lastSyncAt: now, rtMode: 'sync' });
  assert.match(html, /data-op="isoTab" data-id="server"/, 'tab Server ada');
  assert.match(html, /Ruang Mesin — Rak Server AI/, 'isi panel server ter-render di tab');
});

test('Gelombang B §3.5: hit-test rak server + klik ≤300 ms, direktur tidak bergerak', () => {
  const { s } = snapshotWithData();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  sim.time = 5;
  const ctrl = new OfficeCanvasController(sim);
  const cam = ctrl.currentTransform();
  // Titik tengah rak (grid 0.58, 8.28) diproyeksikan ke layar lalu di-hit-test.
  const p = project3D(0.58, 8.28, 0, cam);
  const t0 = performance.now();
  const hit = ctrl.hitTest(p.x, p.y);
  const hitMs = performance.now() - t0;
  assert.deepEqual(hit, { type: 'server' }, 'klik rak → {type:server}');
  assert.ok(hitMs < 300, 'hit-test rak <300 ms (aktual ' + hitMs.toFixed(2) + ' ms)');
  // Panel server render <300 ms (data snapshot sudah ada).
  const pulse = computeStudioPulse(s, now);
  const t1 = performance.now();
  renderServerPanel(s, pulse, now, { ping: { version: 7, serverTime: '2026-12-07T02:00:00.000Z', at: now }, lastSyncAt: now, rtMode: 'sync' });
  assert.ok(performance.now() - t1 < 300, 'render panel server <300 ms');
  // onPointerUp pada rak memanggil onSelectServer, direktur TIDAK bergerak.
  const owner = sim.actors.get('owner');
  const before = [owner.x, owner.y];
  let serverCb = 0;
  ctrl.callbacks = { onSelectServer: () => { serverCb++; } };
  ctrl.canvasCoords = () => ({ x: p.x, y: p.y });
  ctrl.pointers = new Map();
  ctrl.onPointerDown({ pointerType: 'mouse', button: 0, pointerId: 1, clientX: 0, clientY: 0 });
  ctrl.onPointerUp({ pointerId: 1 });
  assert.equal(serverCb, 1, 'klik rak memanggil onSelectServer');
  assert.deepEqual([owner.x, owner.y], before, 'direktur tidak bergerak saat klik rak');
  // Area sentuh +20%: titik di luar rect (grid 1.15, 8.28) kena saat sentuh, tidak saat mouse.
  const pOut = project3D(1.15, 8.28, 0, cam);
  ctrl._touchPointer = false;
  assert.equal(ctrl.hitTest(pOut.x, pOut.y).type, 'floor', 'di luar rect (mouse) = lantai biasa');
  ctrl._touchPointer = true;
  assert.equal(ctrl.hitTest(pOut.x, pOut.y).type, 'server', 'di luar rect (sentuh) = rak (area +20%)');
});

test('Gelombang B §5.3: lampu status rak — hijau aktif, kuning hanya-recent, abu-abu hening', () => {
  assert.equal(rackStatusColor({ active: 1, recent: 0, quiet: 2 }), '#34d399');
  assert.equal(rackStatusColor({ active: 0, recent: 2, quiet: 1 }), '#f59e0b');
  assert.equal(rackStatusColor({ active: 0, recent: 0, quiet: 3 }), '#94a3b8');
  assert.equal(rackStatusColor(null), '#94a3b8');
});

test('Gelombang B §1.6: cache statis — render ke-2 memakai blit, ganti tema/reviewCount invalidasi', () => {
  const { s } = snapshotWithData();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  sim.time = 5;
  const ctrl = new OfficeCanvasController(sim);
  const rec = { texts: [], draws: 0 };
  globalThis.document = { hidden: false, createElement: () => stubCanvas(rec), addEventListener() {} };
  try {
    ctrl.canvas = stubCanvas(rec);
    ctrl.ctx = stubCtx(rec);
    ctrl.width = 920; ctrl.height = 580; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
    ctrl.dark = false; ctrl.now = now;
    ctrl.render();
    const key1 = ctrl._staticKey;
    assert.ok(key1, 'cache statis dibuat pada render pertama');
    assert.ok(ctrl._staticCanvas, 'offscreen cache ada');
    const drawsAfterFirst = rec.draws;
    ctrl.render();
    assert.ok(rec.draws > drawsAfterFirst, 'render ke-2 mem-blit cache (drawImage)');
    // Ganti tema → kunci berubah (tidak ada artefak tema lama).
    ctrl.dark = true; ctrl.now = now;
    ctrl.render();
    assert.notEqual(ctrl._staticKey, key1, 'ganti tema menginvalidasi cache');
    const keyDark = ctrl._staticKey;
    // reviewCount berubah → invalidasi lagi.
    sim.reviewCount = 3;
    ctrl.render();
    assert.notEqual(ctrl._staticKey, keyDark, 'reviewCount berubah menginvalidasi cache');
    // Tema kembali + reviewCount kembali (1 = dari pulse awal) → kunci awal pulih.
    ctrl.dark = false; sim.reviewCount = 1;
    ctrl.render();
    assert.equal(ctrl._staticKey, key1, 'kunci cache kembali seperti semula');
  } finally {
    delete globalThis.document;
  }
});

test('Gelombang B §1.7: badge/zone 2D vs WebGL overlay — 0 perbedaan konten', () => {
  const { s } = snapshotWithData();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  sim.time = 5;
  const ctrl = new OfficeCanvasController(sim);
  const rec2d = { texts: [], draws: 0 };
  const recGL = { texts: [], draws: 0 };
  ctrl.canvas = stubCanvas(rec2d);
  ctrl.ctx = stubCtx(rec2d);
  ctrl.width = 920; ctrl.height = 580; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
  ctrl.dark = false; ctrl.now = now;
  ctrl.render();
  const badges2d = rec2d.texts.filter(t => /RUANG|AREA|LOUNGE/.test(t));
  ctrl.ctx = stubCtx(recGL);
  ctrl.renderWebGLOverlay(false, 5);
  const badgesGL = recGL.texts.filter(t => /RUANG|AREA|LOUNGE/.test(t));
  assert.deepEqual(badgesGL, badges2d, 'badge WebGL overlay == badge 2D (satu fungsi drawZoneBadges)');
  assert.ok(badges2d.some(t => t.includes('RUANG MESIN')), 'badge server ada di kedua jalur');
  assert.ok(badges2d.some(t => t.includes('revisi 42') || t.includes('PEGAWAI BEKERJA')), 'badge server memuat data nyata, bukan OPTIMAL');
  assert.ok(!badges2d.join(' ').includes('OPTIMAL'), 'kata OPTIMAL sudah hilang dari badge');
});

test('Gelombang B P-7 + /ping: gate HP di armIsoInteraction DIHAPUS (hotfix karakter-HP 4), fetch /ping 5 dtk + refresh 30 dtk', () => {
  const ui = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
  // Hotfix karakter-HP 4 (7 Des 2026): early-return window.innerWidth<760 di
  // armIsoInteraction dihapus — mount iso pada interaksi pertama di semua
  // lebar seperti main 8ef9655d; tombol "Muat peta kantor" tetap fallback.
  assert.doesNotMatch(ui, /window\.innerWidth<760/, 'P-7: gate HP <760 px sudah dihapus dari ui.js');
  assert.match(ui, /function armIsoInteraction\(\)\{\s*if\(isoInteracted\)return;\s*isoInteracted=true;/, 'armIsoInteraction mount pada interaksi pertama tanpa cek lebar');
  assert.match(ui, /loadIsoOffice/, 'tombol "Muat peta kantor" (loadIsoOffice) tetap sebagai fallback');
  assert.match(ui, /onSelectServer/, 'klik rak membuka tab Server via onSelectServer');
  assert.match(ui, /fetch\(endpoint\+'\/ping'/, 'versi server dari GET /ping');
  assert.match(ui, /setTimeout\(\(\)=>c\.abort\(\),5000\)/, 'timeout /ping 5 dtk');
  assert.match(ui, /setInterval\(\(\)=>\{if\(isoSideTab==='server'/, 'refresh /ping tiap 30 dtk saat panel terbuka');
  assert.match(ui, /},30000\)/, 'interval 30 dtk');
  const iso = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
  assert.match(iso, /SERVER_HIT = \{ x0: 0\.06, y0: 7\.12, x1: 1\.10, y1: 9\.46 \}/, 'hit area rak sesuai spesifikasi');
  assert.match(iso, /drawLights\(amb, dark, t\)/, 'satu fungsi drawLights');
  assert.match(iso, /zonePattern\(zoneId, dark\)/, 'tekstur lantai prosedural per zona');
  assert.doesNotMatch(iso, /OPTIMAL/, 'kata OPTIMAL hilang dari office-iso.js');
});
