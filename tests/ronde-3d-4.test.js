import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController, CAMERA_PRESETS, MEETING_TABLE, MEETING_PODIUM, MEETING_SEATS, MEETING_OWNER_SEAT, DIRECTOR_HOME, DESK_SLOTS, isWalkable, officeThemeAmbiance } from '../dist/office-iso.js';
import { WebGLOfficeRenderer, buildCamera3D } from '../dist/office-3d-gl.js';
import { renderStudioFloor } from '../dist/studio-floor.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const now = Date.parse('2026-12-07T19:30:00+07:00');
const iso = ms => new Date(ms).toISOString();

// ---- Stub kanvas 2D (pola ronde-3d-1): merekam teks + pemanggilan ----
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
function resync(sim, s) { sim.syncState(s, computeStudioPulse(s, now), now); }
function startMt(s, ids, mode = 'round-robin', responded = []) {
  s.meetings = [{ id: 'mt1', room: 'studio', topic: 'Rapat', mode, participants: ids, turnIndex: 0, responded, active: true }];
  return s.meetings[0];
}
function stepUntil(sim, pred, max = 1200) {
  for (let i = 0; i < max; i++) { sim.step(0.05); if (pred()) return i + 1; }
  return -1;
}
function standActor(actor) {
  actor.waypoints = [];
  actor.posture = 'stand';
  actor.departDelay = 0;
  return actor;
}
function seatActor(sim, actor) {
  actor.waypoints = [];
  actor.posture = 'sit';
  sim.step(0.016);
  return actor;
}

// ================= 1. Podium + presenter =================
test('3D-4 §1: MEETING_PODIUM di depan layar LED, walkable, jauh dari kursi', () => {
  assert.deepEqual([MEETING_PODIUM.x, MEETING_PODIUM.y], [14.55, 1.05], 'podium (14,55 / 1,05)');
  assert.ok(isWalkable(MEETING_PODIUM.x, MEETING_PODIUM.y), 'podium bisa dicapai pathfinding');
  assert.ok(MEETING_PODIUM.x >= 10.35 && MEETING_PODIUM.x <= 14.85, 'podium di depan bentang layar LED (x 10,35–14,85)');
  for (const s of [...MEETING_SEATS, MEETING_OWNER_SEAT]) {
    const d = Math.hypot(MEETING_PODIUM.x - s.x, MEETING_PODIUM.y - s.y);
    assert.ok(d >= 0.8, `jarak podium ke kursi (${s.x},${s.y}) = ${d.toFixed(2)} ≥ 0,8 (tanpa dorong separation)`);
  }
});

test('3D-4 §1: round-robin — pembicara giliran jadi presenter di podium, sisanya duduk', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  assert.equal(sim.presenterId, m0.id, 'presenter = peserta giliran pertama');
  const a0 = sim.actors.get(m0.id);
  assert.equal(a0.homeX, MEETING_PODIUM.x, 'home presenter = podium (x)');
  assert.equal(a0.homeY, MEETING_PODIUM.y, 'home presenter = podium (y)');
  assert.equal(a0.homePosture, 'stand', 'presenter berdiri (bukan duduk)');
  assert.equal(a0.homeFacing, 'sw', 'presenter menghadap meja/audiens');
  assert.equal(a0.homeZoneLabel, 'Presentasi di Podium', 'label zona presenter');
  assert.equal(a0.speaking, true, 'pembicara giliran = speaking');
  const a1 = sim.actors.get(m1.id);
  assert.equal(a1.homePosture, 'sit', 'pendengar tetap duduk');
  assert.notEqual(a1.homeX, MEETING_PODIUM.x, 'pendengar tidak di podium');
  assert.equal(sim.presenterId, sim.actors.get(m0.id).id, 'presenterId tunggal');
});

test('3D-4 §1: presenter berjalan ke podium lalu berdiri (tanpa teleport)', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  const sim = newSim(s); // sync dulu tanpa rapat: aktor ada di meja kerja
  assert.ok(sim.actors.get(m0.id).homeX !== MEETING_PODIUM.x, 'pra-kondisi: presenter belum di podium');
  startMt(s, [m0.id, m1.id], 'round-robin');
  resync(sim, s);
  const a0 = sim.actors.get(m0.id);
  assert.equal(a0.homeX, MEETING_PODIUM.x, 'home presenter berpindah ke podium');
  assert.ok(a0.waypoints.length > 0, 'presenter berjalan (waypoint ada, bukan teleport)');
  const n = stepUntil(sim, () => !a0.waypoints.length);
  assert.ok(n > 0, `presenter tiba di podium sesudah ${n} langkah`);
  assert.ok(Math.abs(a0.x - MEETING_PODIUM.x) < 0.1 && Math.abs(a0.y - MEETING_PODIUM.y) < 0.1,
    `posisi akhir = podium (${a0.x.toFixed(2)}, ${a0.y.toFixed(2)})`);
  assert.equal(a0.posture, 'stand', 'tiba → posture stand');
  assert.equal(a0.facing, 'sw', 'tiba → facing sw');
});

test('3D-4 §1: pembicara pertama menang — urutan sama dengan sutradara 3D-3', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  const mt = startMt(s, [m0.id, m1.id], 'round-robin');
  mt.turnIndex = 1; // giliran = m1, tapi m0 mengirim pesan (chatFresh) duluan
  s.messages.push({ id: 1, actor: m0.id, kind: 'chat', room: 'studio', body: 'Saya duluan', at: iso(now - 10000) });
  const sim = newSim(s);
  assert.equal(sim.presenterId, m0.id, 'm0 bicara (pesan) + m1 giliran → presenter = m0 (urutan aktor pertama)');
  const ctl = new OfficeCanvasController(sim);
  ctl.toggleDirector(true);
  ctl._dirStep(false);
  assert.equal(ctl._dirSpk, m0.id, 'sutradara menyorot pembicara yang sama');
});

test('3D-4 §1: simultan — peserta pertama yang belum merespons jadi presenter; semua merespons → kosong', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'simultaneous', [m0.id]);
  const sim = newSim(s);
  assert.equal(sim.presenterId, m1.id, 'simultan: m0 sudah merespons → presenter = m1');
  const s2 = baseStudio();
  const [n0, n1] = s2.members;
  startMt(s2, [n0.id, n1.id], 'simultaneous', [n0.id, n1.id]);
  const sim2 = newSim(s2);
  assert.equal(sim2.presenterId, '', 'semua sudah merespons + tanpa pesan → tanpa presenter');
});

test('3D-4 §1: tanpa rapat / tanpa pembicara → tanpa presenter', () => {
  const sim = newSim(baseStudio());
  assert.ok(!sim.presenterId, 'tanpa rapat: presenterId kosong');
  const s2 = baseStudio();
  const [m0, m1] = s2.members;
  startMt(s2, [m0.id, m1.id], 'round-robin');
  const sim2 = newSim(s2);
  // Giliran bicara selalu ada di round-robin; matikan via responded tidak
  // berlaku — jadi uji lewat rapat tanpa peserta bicara: mode simultan semua respons.
  assert.equal(sim2.presenterId, m0.id, 'pra-kondisi: round-robin selalu punya presenter');
  const s3 = baseStudio();
  startMt(s3, [s3.members[0].id], 'simultaneous', [s3.members[0].id]);
  const sim3 = newSim(s3);
  assert.equal(sim3.presenterId, '', 'rapat aktif tapi tak ada yang bicara → tanpa presenter');
});

test('3D-4 §1: giliran berpindah — presenter pindah, mantan presenter kembali ke kursi', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  const mt = startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  assert.equal(sim.presenterId, m0.id, 'awal: presenter m0');
  mt.turnIndex = 1;
  resync(sim, s);
  assert.equal(sim.presenterId, m1.id, 'giliran pindah → presenter m1');
  const a0 = sim.actors.get(m0.id);
  const seat = MEETING_SEATS[0];
  assert.equal(a0.homeX, seat.x, 'mantan presenter pulang ke kursinya (x)');
  assert.equal(a0.homeY, seat.y, 'mantan presenter pulang ke kursinya (y)');
  assert.equal(a0.homePosture, 'sit', 'mantan presenter duduk lagi');
});

test('3D-4 §1: owner bicara → owner jadi presenter di podium (bukan anggota)', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  // Pesan anggota dulu (prevLastMsgId 0→1), lalu pesan owner, lalu sync ke-3.
  s.messages.push({ id: 1, actor: m0.id, kind: 'chat', room: 'studio', body: 'Hadir', at: iso(now - 20000) });
  const sim = newSim(s);
  assert.equal(sim.presenterId, m0.id, 'pra-kondisi: presenter anggota dulu');
  s.messages.push({ id: 2, actor: 'owner', kind: 'chat', room: 'studio', body: 'Arahan pembuka', at: iso(now - 5000) });
  resync(sim, s);
  assert.equal(sim.actors.get('owner').speaking, true, 'pesan owner → owner.speaking');
  resync(sim, s);
  assert.equal(sim.presenterId, 'owner', 'owner bicara → presenter = owner');
  const owner = sim.actors.get('owner');
  assert.equal(owner.homeX, MEETING_PODIUM.x, 'owner ke podium (x)');
  assert.equal(owner.homeY, MEETING_PODIUM.y, 'owner ke podium (y)');
  assert.equal(owner.desiredPosture, 'stand', 'owner berdiri saat presentasi');
  assert.equal(owner.zoneLabel, 'Presentasi di Podium', 'label zona owner');
  assert.ok(owner.waypoints.length > 0, 'owner berjalan ke podium (bukan teleport)');
});

// ================= 2. Sorotan =================
test('3D-4 §2: elips amber 2D hanya di bawah presenter (bukan semua pembicara)', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  const mt = startMt(s, [m0.id, m1.id], 'round-robin');
  mt.turnIndex = 1; // m1 giliran; m0 bicara via pesan → dua-duanya speaking
  s.messages.push({ id: 1, actor: m0.id, kind: 'chat', room: 'studio', body: 'Saya juga bicara', at: iso(now - 10000) });
  const sim = newSim(s);
  assert.equal(sim.presenterId, m0.id, 'pra-kondisi: presenter m0 (pertama)');
  const { ctrl, rec } = ctrl2d(sim);
  const ellipses = [];
  const orig = ctrl.drawEllipse3D.bind(ctrl);
  ctrl.drawEllipse3D = (...a) => { ellipses.push(a); return orig(...a); };
  ctrl.drawCharacter(standActor(sim.actors.get(m0.id)), false, 1.0);
  assert.ok(ellipses.some(e => e[6] === '#f5b301'), 'elips amber tergambar di bawah presenter');
  ellipses.length = 0; rec.calls.length = 0;
  ctrl.drawCharacter(standActor(sim.actors.get(m1.id)), false, 1.0);
  assert.ok(!ellipses.some(e => e[6] === '#f5b301'), 'pembicara kedua (bukan presenter) tanpa elips amber');
});

test('3D-4 §2: GL renderScene — podium + cincin amber presenter, tanpa throw', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  assert.equal(sim.presenterId, m0.id, 'pra-kondisi: presenter m0');
  const renderer = new WebGLOfficeRenderer({ getContext: () => fakeGL(), width: 920, height: 580 });
  assert.equal(renderer.ready, true, 'renderer siap dengan GL palsu');
  const prims = [];
  const boxes = [];
  renderer.drawPrim = (kind, x, y, z, sx, sy, sz, color, opts) => { prims.push({ kind, x, y, z, sx, sy, sz, color, opts }); };
  renderer.drawBoxMin = (...a) => { boxes.push(a); };
  renderer.drawChair3D = () => {};
  const cam = buildCamera3D({ targetGx: 8, targetGy: 6, yaw: 0.72, pitch: 0.48, dist: 19.5, fovDeg: 38, width: 920, height: 580 });
  renderer.renderScene({
    sim, cam, amb: officeThemeAmbiance(now, false, 'auto'), dark: false, t: 5,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  });
  assert.equal(renderer._presId, m0.id, 'renderScene membaca presenterId sim');
  assert.ok(boxes.some(b => b[0] === 14.35 && b[1] === 1.30 && b[2] === 0 && b[3] === 0.4 && b[4] === 0.3 && b[5] === 0.9),
    'podium GL tergambar (pedestal 14,35/1,30, sesuai MEETING_PODIUM − 0,2/+0,25)');
  assert.ok(boxes.some(b => b[0] === 14.29 && b[1] === 1.24 && b[2] === 0.9),
    'papan atas podium GL tergambar');
  assert.ok(prims.some(p => p.kind === 'cyl' && p.opts?.emissive === '#f5b301'),
    'cincin presenter GL berwarna amber (#f5b301)');
  assert.ok(!prims.some(p => p.kind === 'cyl' && p.opts?.emissive === '#34d399' && p.x === sim.actors.get(m0.id).x),
    'presenter tidak lagi bercincin hijau bicara');
  // Tanpa presenter: podium tetap (furnitur), cincin amber hilang.
  const sim2 = newSim(baseStudio());
  prims.length = 0; boxes.length = 0;
  renderer.renderScene({
    sim: sim2, cam, amb: officeThemeAmbiance(now, false, 'auto'), dark: false, t: 5,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  });
  assert.ok(!prims.some(p => p.kind === 'cyl' && p.opts?.emissive === '#f5b301'), 'tanpa presenter: tanpa cincin amber');
  assert.ok(boxes.some(b => b[0] === 14.35 && b[1] === 1.30), 'podium tetap ada sebagai furnitur');
});

// ================= 3. Reaksi: hanya dari event nyata =================
test('3D-4 §3: pesan baru saat rapat → pendengar mengangguk; pengirim tidak; tanpa pesan baru → diam', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  s.messages.push({ id: 1, actor: m0.id, kind: 'chat', room: 'studio', body: 'Hadir', at: iso(now - 20000) });
  const sim = newSim(s);
  for (const a of sim.actors.values()) assert.ok(!a.nodUntil, 'sync pertama: belum ada angguk (pesan lama bukan event)');
  s.messages.push({ id: 2, actor: m1.id, kind: 'chat', room: 'studio', body: 'Setuju', at: iso(now - 5000) });
  resync(sim, s);
  assert.ok(sim.actors.get(m0.id).nodUntil > sim.time, 'pendengar m0 mengangguk sesudah pesan m1');
  assert.ok(sim.actors.get('owner').nodUntil > sim.time, 'owner (pendengar rapat) ikut mengangguk');
  assert.ok(!sim.actors.get(m1.id).nodUntil, 'pengirim pesan tidak mengangguk ke dirinya sendiri');
  // Sync lagi tanpa pesan baru: nodUntil tidak disegarkan.
  const nodBefore = sim.actors.get(m0.id).nodUntil;
  sim.step(1);
  resync(sim, s);
  assert.equal(sim.actors.get(m0.id).nodUntil, nodBefore, 'tanpa pesan baru: angguk tidak diperpanjang');
});

test('3D-4 §3: tanpa rapat, pesan baru tidak membuat siapa pun mengangguk', () => {
  const s = baseStudio();
  s.messages.push({ id: 1, actor: s.members[0].id, kind: 'chat', room: 'studio', body: 'Halo', at: iso(now - 20000) });
  const sim = newSim(s);
  s.messages.push({ id: 2, actor: s.members[1].id, kind: 'chat', room: 'studio', body: 'Hai', at: iso(now - 5000) });
  resync(sim, s);
  for (const a of sim.actors.values()) assert.ok(!a.nodUntil, 'di luar rapat: tanpa angguk');
});

test('3D-4 §3: giliran berpindah → pembicara baru angkat tangan 2 dtk; sync pertama tidak', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  const mt = startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  assert.ok(!sim.actors.get(m0.id).handUntil, 'sync pertama (giliran awal): tanpa angkat tangan');
  mt.turnIndex = 1;
  resync(sim, s);
  assert.equal(sim.actors.get(m1.id).handUntil, sim.time + 2, 'giliran baru → handUntil = time+2');
  assert.ok(!sim.actors.get(m0.id).handUntil, 'mantan pembicara tidak angkat tangan');
  // Sync lagi tanpa pindah giliran: tidak disegarkan.
  const handBefore = sim.actors.get(m1.id).handUntil;
  sim.step(1);
  resync(sim, s);
  assert.equal(sim.actors.get(m1.id).handUntil, handBefore, 'tanpa pindah giliran: handUntil tidak diperpanjang');
});

test('3D-4 §3: mode simultan tidak punya giliran → tidak ada angkat tangan', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'simultaneous');
  const sim = newSim(s);
  for (const a of sim.actors.values()) assert.ok(!a.handUntil, 'simultan: tanpa handUntil');
});

test('3D-4 §3: tangan kanan 2D terangkat saat handUntil (pose nyata, bukan acak)', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  const actor = standActor(sim.actors.get(m0.id));
  const skin = actor.palette.skin;
  const { ctrl, rec } = ctrl2d(sim);
  const handSpread = () => {
    const hands = rec.calls.filter(c => c[0] === 'arc' && c[1]?.fill === skin && c[4] > 2.0 && c[4] < 2.8);
    if (hands.length < 2) return -1;
    const ys = hands.map(c => c[3]);
    return Math.max(...ys) - Math.min(...ys);
  };
  actor.handUntil = 0;
  ctrl.drawCharacter(actor, false, 1.0);
  const spreadPlain = handSpread();
  assert.ok(spreadPlain >= 0 && spreadPlain < 5, 'tanpa handUntil kedua telapak sejajar (spread ' + spreadPlain + ')');
  rec.calls.length = 0;
  actor.handUntil = 5;
  ctrl.drawCharacter(actor, false, 1.0);
  const spreadHand = handSpread();
  assert.ok(spreadHand > 8, 'saat handUntil tangan kanan terangkat (spread ' + spreadHand + ' > 8)');
});

test('3D-4 §3: kepala 2D mengangguk saat nodUntil (turun saat sin puncak)', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  const listener = seatActor(sim, sim.actors.get(m1.id));
  const skin = listener.palette.skin;
  const { ctrl, rec } = ctrl2d(sim);
  const headY = () => {
    const heads = rec.calls.filter(c => c[0] === 'arc' && c[1]?.fill === skin && c[4] > 8 && c[4] < 14);
    return heads.length ? heads[0][3] : -1;
  };
  listener.nodUntil = 0;
  ctrl.drawCharacter(listener, false, 1.122); // sin(1,4·t) ≈ 1 → angguk maks
  const yPlain = headY();
  assert.ok(yPlain > 0, 'kepala tergambar tanpa nodUntil');
  rec.calls.length = 0;
  listener.nodUntil = 5;
  ctrl.drawCharacter(listener, false, 1.122);
  const yNod = headY();
  assert.ok(yNod - yPlain > 0.5, `kepala turun saat nodUntil (selisih ${(yNod - yPlain).toFixed(2)} > 0,5)`);
});

test('3D-4 §3: lengan GL terangkat saat handUntil (pose armsUp, bukan timer)', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  const presenter = sim.actors.get(m0.id);
  const renderer = new WebGLOfficeRenderer({ getContext: () => fakeGL(), width: 920, height: 580 });
  const prims = [];
  renderer.drawPrim = (kind, x, y, z, sx, sy, sz, color, opts) => { prims.push({ kind, x, y, z, sx, sy, sz, color, opts }); };
  renderer.drawBoxMin = () => {};
  renderer.drawChair3D = () => {};
  const cam = buildCamera3D({ targetGx: 8, targetGy: 6, yaw: 0.72, pitch: 0.48, dist: 19.5, fovDeg: 38, width: 920, height: 580 });
  const scene = () => renderer.renderScene({
    sim, cam, amb: officeThemeAmbiance(now, false, 'auto'), dark: false, t: 5,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  });
  const maxArmZ = () => {
    const arms = prims.filter(p => p.kind === 'box' && p.sx === 0.12 && p.sy === 0.40 && p.sz === 0.12);
    return arms.length ? Math.max(...arms.map(p => p.z)) : -1;
  };
  presenter.handUntil = 0;
  scene();
  const zPlain = maxArmZ();
  assert.ok(zPlain > 0 && zPlain < 1.15, 'tanpa handUntil lengan tertinggi di gestur bicara (z ' + zPlain.toFixed(2) + ' < 1,15)');
  prims.length = 0;
  presenter.handUntil = 10; // > t render (5) → lengan terangkat
  scene();
  const zHand = maxArmZ();
  assert.ok(zHand > 1.2, 'saat handUntil lengan terangkat (z ' + zHand.toFixed(2) + ' > 1,2)');
});

// ================= 4. Kejujuran + konsistensi sutradara =================
test('3D-4 §4: sutradara 3D-3 mengikuti pembicara yang sama dengan presenter', () => {
  const s = baseStudio();
  const [m0, m1] = s.members;
  startMt(s, [m0.id, m1.id], 'round-robin');
  const sim = newSim(s);
  const ctl = new OfficeCanvasController(sim);
  assert.equal(ctl.director, false, 'sutradara default MATI');
  ctl.toggleDirector(true);
  ctl._dirStep(false);
  assert.equal(ctl._dirSpk, m0.id, 'sutradara menyorot m0');
  assert.equal(sim.presenterId, ctl._dirSpk, 'presenter = pembicara yang disorot sutradara');
  assert.ok(Math.abs(ctl.targetLookGx - sim.actors.get(m0.id).x) < 0.01, 'titik tatap = posisi presenter');
});

test('3D-4 §4: presenter/angguk/tangan tidak membaca isi pesan atau status', () => {
  const pres = isoSrc.slice(isoSrc.indexOf('const isPres = inMeeting'), isoSrc.indexOf('if (isPres) presId = m.id;') + 26);
  assert.doesNotMatch(pres, /lastMsgText|statusNote|body/, 'pemilihan presenter tidak menyentuh isi/status');
  assert.match(pres, /isSpeaking && !ownerIsPres && !presId/, 'presenter = yang pertama bicara');
  const nod = isoSrc.slice(isoSrc.indexOf('// Ronde 3D-4: pesan baru saat rapat'), isoSrc.indexOf('this.prevLastMsgId = newest.id;'));
  assert.doesNotMatch(nod, /lastMsgText|statusNote|body/, 'angguk hanya dari kedatangan pesan, bukan isinya');
  assert.match(nod, /newest\.kind === 'chat' && newest\.actor/, 'angguk butuh pesan chat nyata ber-aktor');
  const hand = isoSrc.slice(isoSrc.indexOf('// Ronde 3D-4: giliran round-robin berpindah'), isoSrc.indexOf('this._prevTurn = turnId;'));
  assert.doesNotMatch(hand, /lastMsgText|statusNote|Math\.random/, 'tangan hanya dari pindah giliran, tanpa acak/isi');
  assert.match(hand, /turnId !== this\._prevTurn/, 'tangan dipicu transisi giliran nyata');
});

// ================= 5. Anggaran + hemat =================
test('3D-4: anggaran bundle tayang (minified total) ≤ cap 797.112', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap)`);
});

test('3D-4: hemat pendamping terkunci di sumber (dedup nyata, bukan pangkas komentar)', () => {
  assert.match(floorSrc, /const taskRow = \(t, mb\) =>/, 'baris tugas didedup ke taskRow (tab Pegawai + Tugas)');
  assert.match(floorSrc, /taskRow\(t, true\)/, 'tab Pegawai memakai taskRow ringkas');
  assert.match(floorSrc, /taskRow\(t, false\)/, 'tab Tugas memakai taskRow lengkap');
  assert.match(uiSrc, /async function sendDirected\(a\)/, 'arahan ber-target didedup ke sendDirected');
  assert.match(uiSrc, /await sendDirected\(a\)/, 'arenaSpeak + floorIntercom memakai sendDirected');
  assert.match(glSrc, /function packGeo\(pos, norm\)/, 'kemas mesh didedup ke packGeo');
  assert.match(glSrc, /return packGeo\(pos, norm\);/, '3 generator mesh memakai packGeo');
  assert.match(isoSrc, /function camGeom\(cam/, 'nilai kamera didedup ke camGeom');
  assert.match(isoSrc, /camGeom\(cam\)/, 'project3D + unproject3D memakai camGeom');
});

test('3D-4: taskRow tidak mengubah HTML — tab Pegawai ringkas, tab Tugas lengkap', () => {
  const s = baseStudio();
  const [m0] = s.members;
  s.tasks.push(
    { id: 't-rev', room: 'studio', assignee: m0.id, title: 'Tinjau desain banner', status: 'review', kind: 'umum', created: iso(now - 3600000), conclusion: { summary: 'Desain siap dipakai', recommendation: '', keyPoints: [], confidence: 8 } },
    { id: 't-que', room: 'studio', assignee: m0.id, title: 'Tulis laporan QA', status: 'queued', kind: 'umum', created: iso(now - 3600000) },
  );
  const pulse = computeStudioPulse(s, now);
  // Cabang AI siap: label pendek vs panjang.
  s.aiEngine = { configured: true };
  const memberHtml = renderStudioFloor(s, pulse, now, { sideTab: 'member', selectedMemberId: m0.id });
  assert.ok(memberHtml.includes('Tinjau desain banner'), 'tab Pegawai menampilkan tugas review');
  assert.ok(memberHtml.includes('✓ Setujui'), 'tab Pegawai: tombol Setujui ada');
  assert.ok(!memberHtml.includes('Tinjau →'), 'tab Pegawai: tanpa tombol Tinjau →');
  assert.ok(memberHtml.includes('⚡ Jalan'), 'tab Pegawai: label Jalan (bukan Jalankan)');
  assert.ok(memberHtml.includes('💡 Desain siap dipakai'), 'tab Pegawai: snippet kesimpulan ada');
  assert.ok(!memberHtml.includes('Kesimpulan:'), 'tab Pegawai: snippet tanpa label Kesimpulan');
  const tasksHtml = renderStudioFloor(s, pulse, now, { sideTab: 'tasks' });
  assert.ok(tasksHtml.includes('Tinjau desain banner'), 'tab Tugas menampilkan tugas review');
  assert.ok(tasksHtml.includes('Tinjau →'), 'tab Tugas: tombol Tinjau → ada');
  assert.ok(tasksHtml.includes('⚡ Jalankan'), 'tab Tugas: label Jalankan');
  assert.ok(tasksHtml.includes('Kesimpulan:'), 'tab Tugas: label Kesimpulan pada snippet');
  assert.ok(tasksHtml.includes('QA 8/10'), 'tab Tugas: skor QA penugas tampil');
  // Cabang AI belum siap: label fallback pendek vs panjang.
  delete s.aiEngine;
  const memberHtml2 = renderStudioFloor(s, pulse, now, { sideTab: 'member', selectedMemberId: m0.id });
  assert.ok(memberHtml2.includes('⚡ Kerjakan</button>'), 'tab Pegawai (AI mati): label Kerjakan');
  const tasksHtml2 = renderStudioFloor(s, pulse, now, { sideTab: 'tasks' });
  assert.ok(tasksHtml2.includes('⚡ Kerjakan Cepat'), 'tab Tugas (AI mati): label Kerjakan Cepat');
  assert.ok(tasksHtml2.includes('📋 Muse'), 'tab Tugas (AI mati): tombol Muse ada');
});

// S-01 (3D-4): dedup taskRow sempat mengubah tombol "✓ Setujui" tab Pegawai
// dari class="primary" (main 3D-3) menjadi "soft" — tes label saja tidak
// menangkapnya. Tes ini mengunci class per cabang pada HTML render nyata.
test('3D-4 S-01: class tombol "✓ Setujui" per cabang identik main 3D-3', () => {
  const s = baseStudio();
  const [m0] = s.members;
  s.tasks.push(
    { id: 't-rev', room: 'studio', assignee: m0.id, title: 'Tinjau desain banner', status: 'review', kind: 'umum', created: iso(now - 3600000), conclusion: { summary: 'Desain siap dipakai', recommendation: '', keyPoints: [], confidence: 8 } },
  );
  const pulse = computeStudioPulse(s, now);
  const memberHtml = renderStudioFloor(s, pulse, now, { sideTab: 'member', selectedMemberId: m0.id });
  assert.ok(memberHtml.includes('<button type="button" class="primary" data-op="approve" data-id="t-rev">✓ Setujui</button>'),
    'tab Pegawai: tombol Setujui class="primary" (seperti main 3D-3)');
  const tasksHtml = renderStudioFloor(s, pulse, now, { sideTab: 'tasks' });
  assert.ok(tasksHtml.includes('<button type="button" class="soft" data-op="approve" data-id="t-rev">✓ Setujui</button>'),
    'tab Tugas: tombol Setujui class="soft" (seperti main 3D-3)');
  assert.ok(tasksHtml.includes('<button type="button" class="primary" data-op="taskDetail" data-id="t-rev">Tinjau →</button>'),
    'tab Tugas: tombol Tinjau → tetap class="primary"');
});

// ================= 6. Regresi 3D-1/3D-2/3D-3 =================
test('3D-4 regresi: preset 3D-3 utuh + sutradara default MATI', () => {
  assert.deepEqual([CAMERA_PRESETS.meetingClose.yaw, CAMERA_PRESETS.meetingClose.pitch, CAMERA_PRESETS.meetingClose.zoom], [0.94, 0.42, 1.62], 'preset rapat utuh');
  assert.deepEqual(CAMERA_PRESETS.meetingClose.look, [11.2, 2.45], 'preset rapat menatap meja');
  assert.deepEqual([CAMERA_PRESETS.loungeLow.yaw, CAMERA_PRESETS.studioWide.zoom], [1.04, 0.85], 'preset lounge/wide utuh');
  const sim = newSim(baseStudio());
  assert.equal(new OfficeCanvasController(sim).director, false, 'sutradara default MATI (3D-3)');
});

test('3D-4 regresi: thinking 3D-1 (thinkK naik) + fog 3D-2 (uFogCol) utuh', () => {
  const s = baseStudio();
  const m0 = s.members[0];
  s.tasks.push({ id: 't-think', room: 'studio', assignee: m0.id, title: 'Kerjakan laporan', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim = newSim(s);
  const actor = seatActor(sim, sim.actors.get(m0.id));
  assert.equal(actor.charState, 'think', 'tugas aktif + diam = think (3D-1)');
  for (let i = 0; i < 30; i++) sim.step(0.05);
  assert.ok(actor.thinkK > 0.95, 'thinkK mencapai ~1 (3D-1), nilai: ' + actor.thinkK);
  assert.match(glSrc, /uFogCol/, 'fog 3D-2: uniform uFogCol ada');
  assert.match(isoSrc, /meetingClose: \{/, 'preset meetingClose 3D-3 ada di sumber');
});
