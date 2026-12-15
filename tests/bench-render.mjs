// Bench stub Node untuk render() kantor 2D — Tahap 5.1 (R-1 A–C).
//
// CARA PAKAI: node tests/bench-render.mjs
// MENGUKUR: waktu JS render() per frame (avg/p95) pada 3 rezim:
//   (a) kamera diam — cache lapisan statis HIT (blit drawImage);
//   (b) kamera bergerak (yaw +0.01/frame) — cache MISS tiap frame;
//   (c) tanpa cache (dipaksa miss) — pembanding manfaat cache.
// JUJUR: ini stub Node, BUKAN pengukuran browser. Canvas di-stub (semua
// operasi 2D no-op) sehingga yang terukur = biaya logika JS render(), BUKAN
// rasterisasi browser. Frame p95 browser + pesan-masuk <100 ms tetap butuh
// verifikasi browser/HP owner. Angka di bawah hanya untuk membandingkan
// rezim (a)/(b)/(c) secara relatif, bukan klaim absolut performa browser.
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController } from '../dist/office-iso.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const now = Date.parse('2026-12-07T10:00:00+07:00');
const iso = ms => new Date(ms).toISOString();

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

function makeCtrl() {
  const s = fresh(4);
  s.revision = 42;
  const [m0, m1, m2] = s.members;
  m0.lastSeen = iso(now - 3 * 60000);
  m1.lastSeen = iso(now - 30 * 60000);
  m2.lastSeen = iso(now - 120 * 60000);
  s.tasks.push(
    { id: 't1', room: 'studio', assignee: m0.id, title: 'Audit keamanan sistem', status: 'active', kind: 'umum', created: iso(now - 3600000) },
    { id: 't2', room: 'studio', assignee: m1.id, title: 'Poster Peluncuran', status: 'review', kind: 'umum', created: iso(now - 3600000) },
  );
  s.messages.push(
    { id: 201, room: 'studio', actor: m0.id, kind: 'chat', body: 'Audit selesai', at: iso(now - 60000) },
  );
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  sim.time = 5;
  const ctrl = new OfficeCanvasController(sim);
  const rec = { texts: [], draws: 0 }; // drawImage di kanvas UTAMA = blit cache
  const recCap = { texts: [], draws: 0 }; // drawImage di offscreen = tangkap lapisan statis
  globalThis.document = { hidden: false, createElement: () => stubCanvas(recCap), addEventListener() {} };
  ctrl.canvas = stubCanvas(rec);
  ctrl.ctx = stubCtx(rec);
  ctrl.width = 920; ctrl.height = 580; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
  ctrl.dark = false; ctrl.now = now;
  return { ctrl, rec, sim };
}

const N = 200;
console.log('== Bench render() kantor 2D (stub Node — logika JS saja, bukan rasterisasi) ==');
{ // (a) kamera diam: cache HIT sesudah frame pertama.
  const { ctrl, rec } = makeCtrl();
  const times = [];
  let rebuilds = 0;
  for (let i = 0; i < N; i++) {
    const k0 = ctrl._staticKey;
    const t0 = performance.now();
    ctrl.render();
    times.push(performance.now() - t0);
    if (ctrl._staticKey !== k0) rebuilds++;
  }
  times.sort((a, b) => a - b);
  console.log(`(a) kamera diam, cache HIT: n=${N} avg=${(times.reduce((a, b) => a + b, 0) / N).toFixed(3)} ms p95=${times[Math.floor(N * 0.95)].toFixed(3)} ms | blit=${rec.draws} | rebuild=${rebuilds}`);
}
{
  const { ctrl, rec } = makeCtrl();
  const times = [];
  let rebuilds = 0;
  for (let i = 0; i < N; i++) {
    ctrl.yaw += 0.01; ctrl.targetYaw = ctrl.yaw;
    const k0 = ctrl._staticKey;
    const t0 = performance.now();
    ctrl.render();
    times.push(performance.now() - t0);
    if (ctrl._staticKey !== k0) rebuilds++;
  }
  times.sort((a, b) => a - b);
  console.log(`(b') kamera bergerak (yaw+0.01/frame): n=${N} avg=${(times.reduce((a, b) => a + b, 0) / N).toFixed(3)} ms p95=${times[Math.floor(N * 0.95)].toFixed(3)} ms | blit=${rec.draws} | rebuild=${rebuilds}`);
}
{
  const { ctrl, rec } = makeCtrl();
  const times = [];
  let rebuilds = 0;
  for (let i = 0; i < N; i++) {
    ctrl._staticKey = ''; // paksa bangun ulang lapisan statis tiap frame
    const k0 = ctrl._staticKey;
    const t0 = performance.now();
    ctrl.render();
    times.push(performance.now() - t0);
    if (ctrl._staticKey !== k0) rebuilds++;
  }
  times.sort((a, b) => a - b);
  console.log(`(c') tanpa cache (kunci dikosongkan tiap frame): n=${N} avg=${(times.reduce((a, b) => a + b, 0) / N).toFixed(3)} ms p95=${times[Math.floor(N * 0.95)].toFixed(3)} ms | blit=${rec.draws} | rebuild=${rebuilds}`);
}
delete globalThis.document;
