import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';
import { fresh, change } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController, officeThemeAmbiance, charStateOf, DESK_SLOTS, MEETING_TABLE, MEETING_SEATS, MEETING_OWNER_SEAT, DIRECTOR_HOME } from '../dist/office-iso.js';
import { WebGLOfficeRenderer, buildCamera3D } from '../dist/office-3d-gl.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const now = Date.parse('2026-12-07T15:15:00+07:00');
const iso = ms => new Date(ms).toISOString();

// ---- Stub kanvas 2D: merekam teks + semua pemanggilan beserta fill/stroke ----
function recCtx(rec) {
  const state = {};
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'canvas') return { width: 1200, height: 700 };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k === 'createPattern') return () => ({});
      if (k === 'measureText') return () => ({ width: 24 });
      if (k === 'fillText') return (...a) => { rec.texts.push(String(a[0])); rec.calls.push(['fillText', state.fillStyle ?? null, ...a]); };
      if (k in state) return state[k];
      return (...a) => { rec.calls.push([k, { fill: state.fillStyle ?? null, stroke: state.strokeStyle ?? null }, ...a]); };
    },
    set(_t, k, v) { state[k] = v; return true; },
  });
  return ctx;
}
function fakeGL() {
  return new Proxy({}, {
    get(_t, k) {
      if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
      if (k === 'getShaderInfoLog' || k === 'getProgramInfoLog') return () => '';
      return () => ({});
    },
  });
}
function ctrl2d(sim) {
  const rec = { texts: [], calls: [] };
  const ctrl = new OfficeCanvasController(sim);
  ctrl.ctx = recCtx(rec);
  ctrl._cam = { ox: 450, oy: 300, z: 1, yaw: 0.68, pitch: 0.44, persp: 0.62 };
  ctrl._z = 1;
  ctrl.dark = false;
  return { ctrl, rec };
}
// Anggota duduk di meja (tanpa jalan): seperti pola tahap-2.
function seatActor(sim, actor) {
  actor.waypoints = [];
  actor.posture = 'sit';
  sim.step(0.016);
  return actor;
}
function baseStudio() {
  const s = fresh(4);
  for (const m of s.members) m.lastSeen = iso(now - 60000);
  return s;
}
function newSim(s) {
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  return sim;
}

// ================= 1. Thinking: hanya working-diam =================
test('3D-1 §1: thinking muncul hanya saat tugas aktif + diam (bukan mengetik/bicara/idle)', () => {
  const s = baseStudio();
  const m0 = s.members[0];
  s.tasks.push({ id: 't-think', room: 'studio', assignee: m0.id, title: 'Kerjakan laporan', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim = newSim(s);
  const actor = seatActor(sim, sim.actors.get(m0.id));
  assert.equal(actor.hasActive, true, 'hasActive tersimpan dari snapshot tugas');
  assert.equal(actor.typingFresh, false, 'tanpa statusState working = tidak mengetik');
  assert.equal(actor.speaking, false, 'tanpa pesan/rapat = tidak bicara');
  assert.equal(actor.charState, 'think', 'tugas aktif + diam = think');
  assert.equal(new OfficeCanvasController(sim).actorActivityTag(actor), '💭 …', 'pil thinking = 💭 …');
  // Mengetik mengalahkan think (statusState working segar).
  const s2 = fresh(4);
  const m2 = s2.members[0];
  m2.statusState = 'working'; m2.statusUpdatedAt = iso(now - 60000); m2.lastSeen = iso(now - 60000);
  s2.tasks.push({ id: 't-type', room: 'studio', assignee: m2.id, title: 'Mengetik laporan', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim2 = new OfficeSimulation();
  sim2.syncState(s2, computeStudioPulse(s2, now), now);
  const a2 = seatActor(sim2, sim2.actors.get(m2.id));
  assert.equal(a2.charState, 'type', 'working segar = type, bukan think');
  assert.match(new OfficeCanvasController(sim2).actorActivityTag(a2), /Mengetik/, 'pil tetap Mengetik… saat mengetik');
  // Idle (tanpa tugas aktif) TIDAK boleh think — tidak ada pose palsu.
  const s3 = baseStudio();
  const sim3 = newSim(s3);
  const a3 = seatActor(sim3, sim3.actors.get(s3.members[0].id));
  assert.notEqual(a3.charState, 'think', 'tanpa tugas aktif bukan think');
  assert.doesNotMatch(new OfficeCanvasController(sim3).actorActivityTag(a3), /💭/, 'tanpa tugas aktif tidak ada pil 💭');
  // FSM murni: think butuh hasActive (bukan sekadar statusState working basi).
  assert.equal(charStateOf({ statusState: 'working', posture: 'sit' }), 'sit', 'working basi tanpa tugas = sit, bukan think');
});

test('3D-1 §1: thinkK diease masuk/keluar (transisi halus, tanpa lompat)', () => {
  const s = baseStudio();
  const m0 = s.members[0];
  s.tasks.push({ id: 't-ease', room: 'studio', assignee: m0.id, title: 'Tugas ease', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim = newSim(s);
  const actor = seatActor(sim, sim.actors.get(m0.id));
  assert.equal(actor.charState, 'think');
  assert.ok(actor.thinkK > 0 && actor.thinkK < 1, 'thinkK mulai naik bertahap (bukan 0→1 instan), nilai: ' + actor.thinkK);
  for (let i = 0; i < 30; i++) sim.step(0.05);
  assert.ok(actor.thinkK > 0.95, 'thinkK mencapai ~1 sesudah ±0,5 dtk, nilai: ' + actor.thinkK);
  // Tugas selesai/dihapus → thinkK turun lagi bertahap.
  s.tasks = s.tasks.filter(t => t.id !== 't-ease');
  sim.syncState(s, computeStudioPulse(s, now), now);
  seatActor(sim, actor);
  assert.notEqual(actor.charState, 'think', 'tanpa tugas aktif think mati');
  assert.ok(actor.thinkK < 1 && actor.thinkK > 0, 'thinkK turun bertahap, nilai: ' + actor.thinkK);
  for (let i = 0; i < 30; i++) sim.step(0.05);
  assert.ok(actor.thinkK < 0.05, 'thinkK kembali ~0, nilai: ' + actor.thinkK);
});

test('3D-1 §1: tangan kanan 2D naik ke dagu saat think (bukan saat mengetik)', () => {
  const s = baseStudio();
  const m0 = s.members[0];
  s.tasks.push({ id: 't-hand', room: 'studio', assignee: m0.id, title: 'Tugas tangan', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim = newSim(s);
  const actor = seatActor(sim, sim.actors.get(m0.id));
  const { ctrl, rec } = ctrl2d(sim);
  const skin = actor.palette.skin;
  const handSpread = () => {
    const hands = rec.calls.filter(c => c[0] === 'arc' && c[1]?.fill === skin && c[4] > 2.0 && c[4] < 2.8);
    if (hands.length < 2) return -1;
    const ys = hands.map(c => c[3]);
    return Math.max(...ys) - Math.min(...ys);
  };
  actor.thinkK = 0;
  ctrl.drawCharacter(actor, false, 1.0);
  const spreadType = handSpread();
  assert.ok(spreadType >= 0 && spreadType < 5, 'tanpa think kedua tangan sejajar di meja (spread ' + spreadType + ')');
  rec.calls.length = 0;
  actor.thinkK = 1;
  ctrl.drawCharacter(actor, false, 1.0);
  const spreadThink = handSpread();
  assert.ok(spreadThink > 8, 'saat think tangan kanan naik ke dagu (spread ' + spreadThink + ' > 8)');
  // Pil 💭 … ikut tergambar di kanvas (gerbang pil mencakup think).
  assert.ok(rec.texts.includes('💭 …'), 'pil 💭 … tergambar di kanvas 2D');
});

test('3D-1 §1: tangan kanan GL naik ke dagu saat think; pose ketik tetap saat type', () => {
  const s = baseStudio();
  const m0 = s.members[0];
  s.tasks.push({ id: 't-gl', room: 'studio', assignee: m0.id, title: 'Tugas GL', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim = newSim(s);
  const actor = seatActor(sim, sim.actors.get(m0.id));
  const glCanvas = { getContext: () => fakeGL(), width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  assert.equal(renderer.ready, true);
  const prims = [];
  renderer.drawPrim = (kind, x, y, z, sx, sy, sz, color, opts) => { prims.push({ kind, x, y, z, sx, sy, sz, color, opts }); };
  renderer.drawBoxMin = () => {};
  renderer.drawChair3D = () => {};
  const skin = actor.palette.skin;
  const maxHandZ = () => {
    const hands = prims.filter(p => p.kind === 'sphere' && p.color === skin && p.sx === 0.11);
    return hands.length ? Math.max(...hands.map(p => p.z)) : -1;
  };
  actor.thinkK = 1;
  renderer.drawHumanoid3D(actor, false, 5);
  assert.ok(maxHandZ() > 0.8, 'tangan think GL di dekat dagu (z ' + maxHandZ() + ' > 0,8)');
  prims.length = 0;
  actor.charState = 'type'; actor.thinkK = 0; actor.working = true;
  renderer.drawHumanoid3D(actor, false, 5);
  assert.ok(maxHandZ() > 0 && maxHandZ() < 0.65, 'tangan ketik GL tetap di meja (z ' + maxHandZ() + ' < 0,65)');
});

// ================= 2. Error: cincin merah + ⚠ saat blocked =================
test('3D-1 §2: blocked = cincin merah 2D + GL; waiting biasa tanpa cincin merah', () => {
  const s = baseStudio();
  const [mw, mb] = s.members;
  mw.statusState = 'waiting'; mw.statusUpdatedAt = iso(now - 60000); mw.lastSeen = iso(now - 60000);
  mb.statusState = 'blocked'; mb.statusUpdatedAt = iso(now - 60000); mb.lastSeen = iso(now - 60000);
  const sim = newSim(s);
  const aWait = seatActor(sim, sim.actors.get(mw.id));
  const aBlock = seatActor(sim, sim.actors.get(mb.id));
  assert.equal(aWait.charState, 'wait');
  assert.equal(aBlock.charState, 'wait');
  assert.equal(new OfficeCanvasController(sim).actorActivityTag(aWait), '⏳ Menunggu');
  assert.equal(new OfficeCanvasController(sim).actorActivityTag(aBlock), '⚠ Terblokir');
  // 2D: cincin merah hanya untuk blocked.
  const { ctrl, rec } = ctrl2d(sim);
  ctrl.drawCharacter(aBlock, false, 1.0);
  const redStroke = rec.calls.some(c => c[0] === 'stroke' && String(c[1]?.stroke || '').includes('239, 68, 68'));
  assert.ok(redStroke, 'cincin merah tergambar untuk blocked');
  assert.ok(rec.texts.includes('⚠ Terblokir'), 'pil ⚠ Terblokir tergambar di kanvas 2D');
  rec.calls.length = 0; rec.texts.length = 0;
  ctrl.drawCharacter(aWait, false, 1.0);
  assert.ok(!rec.calls.some(c => c[0] === 'stroke' && String(c[1]?.stroke || '').includes('239, 68, 68')), 'waiting biasa tanpa cincin merah');
  // GL: cincin merah hanya untuk blocked.
  const glCanvas = { getContext: () => fakeGL(), width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  const prims = [];
  renderer.drawPrim = (kind, x, y, z, sx, sy, sz, color, opts) => { prims.push({ kind, x, y, z, sx, sy, sz, color, opts }); };
  renderer.drawBoxMin = () => {};
  renderer.drawChair3D = () => {};
  renderer.drawHumanoid3D(aBlock, false, 5);
  assert.ok(prims.some(p => p.color === '#ef4444'), 'cincin merah GL untuk blocked');
  prims.length = 0;
  renderer.drawHumanoid3D(aWait, false, 5);
  assert.ok(!prims.some(p => p.color === '#ef4444'), 'waiting biasa tanpa cincin merah GL');
  // Sumber: cincin merah dikunci ke charState wait + statusState blocked.
  assert.match(glSrc, /isBlocked = actor\.charState === 'wait' && actor\.statusState === 'blocked'/);
  assert.match(isoSrc, /actor\.charState === 'wait' && actor\.statusState === 'blocked'/);
});

// ================= 3. Celebrate diteruskan ke GL =================
test('3D-1 §3: done nyata → celebrate GL (lengan terangkat); tanpa event tidak celebrate', () => {
  const s = baseStudio();
  const m = s.members[0];
  const sim = newSim(s);
  const actor = sim.actors.get(m.id);
  const glCanvas = { getContext: () => fakeGL(), width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  const prims = [];
  renderer.drawPrim = (kind, x, y, z, sx, sy, sz, color, opts) => { prims.push({ kind, x, y, z, sx, sy, sz, color, opts }); };
  renderer.drawBoxMin = () => {};
  renderer.drawChair3D = () => {};
  const maxArmY = () => {
    // drawPrim('box', gx, gy, TINGGI, ...) — tinggi lengan = argumen z.
    const arms = prims.filter(p => p.kind === 'box' && p.color === actor.palette.shirtBot && p.sx === 0.12 && p.sy === 0.40);
    return arms.length ? Math.max(...arms.map(p => p.z)) : -1;
  };
  seatActor(sim, actor);
  renderer.drawHumanoid3D(actor, false, 1);
  assert.ok(maxArmY() < 0.85, 'tanpa celebrate lengan di posisi normal (y ' + maxArmY() + ')');
  // Alur nyata: queued → start → review → approve = done.
  change(s, { type: 'task', room: 'studio', title: 'Uji celebrate GL', assignee: m.id });
  sim.syncState(s, computeStudioPulse(s, now), now);
  const tid = s.tasks.find(t => t.title === 'Uji celebrate GL').id;
  change(s, { type: 'start', id: tid }, m.id);
  sim.syncState(s, computeStudioPulse(s, now), now);
  change(s, { type: 'review', id: tid, note: 'Sudah tuntas' }, m.id);
  sim.syncState(s, computeStudioPulse(s, now), now);
  change(s, { type: 'approve', id: tid });
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(actor.celebrateUntil, sim.time + 2, 'transisi → done = celebrate 2 dtk');
  seatActor(sim, actor);
  prims.length = 0;
  renderer.drawHumanoid3D(actor, false, sim.time + 0.5);
  assert.ok(maxArmY() > 0.95, 'saat celebrate GL kedua lengan terangkat (y ' + maxArmY() + ' > 0,95)');
  // Sesudah 2 dtk lengan turun lagi.
  prims.length = 0;
  renderer.drawHumanoid3D(actor, false, sim.time + 2.5);
  assert.ok(maxArmY() < 0.85, 'celebrate GL mati sesudah 2 dtk (y ' + maxArmY() + ')');
});

test('3D-1 §3: renderScene GL jalan penuh dengan aktor celebrate (tanpa throw)', () => {
  const s = baseStudio();
  const m = s.members[0];
  const sim = newSim(s);
  const actor = sim.actors.get(m.id);
  actor.celebrateUntil = sim.time + 2;
  actor.charState = 'idle';
  const glCanvas = { getContext: () => fakeGL(), width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  assert.equal(renderer.ready, true);
  renderer.drawPrim = () => {};
  renderer.drawBoxMin = () => {};
  renderer.drawChair3D = () => {};
  const cam = buildCamera3D({ targetGx: 8, targetGy: 6, yaw: 0.72, pitch: 0.48, dist: 19.5, fovDeg: 38, width: 920, height: 580 });
  assert.doesNotThrow(() => renderer.renderScene({
    sim, cam, amb: officeThemeAmbiance(now, false, 'auto'), dark: false, t: sim.time + 0.5,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  }), 'renderScene dengan aktor celebrate tidak melempar');
  // celebrateUntil dibaca dari jam sim yang sama dengan t renderScene.
  assert.match(glSrc, /isCeleb = actor\.celebrateUntil && t < actor\.celebrateUntil/);
});

// ================= Anggaran: cap bundle tayang =================
// Cap 797.112 — re-baseline Fase 2 "Profil Lebih Cerdas" (main 66ec328e);
// cap lama 779.336 kedaluwarsa sesudah Fase 2 (owner 7 Des 15:42 WIB: NAIKKAN CAP).
test('3D-1: anggaran bundle tayang (minified total) ≤ cap 797.112 (re-baseline Fase 2 Profil Cerdas)', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap re-baseline Fase 2)`);
});
