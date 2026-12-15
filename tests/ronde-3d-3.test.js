import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController, CAMERA_PRESETS } from '../dist/office-iso.js';
import { BoardroomSimulation, BoardroomCanvasController } from '../dist/meeting-canvas.js';
import { renderStudioFloor } from '../dist/studio-floor.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const now = Date.parse('2026-12-07T19:00:00+07:00');
const iso = ms => new Date(ms).toISOString();
const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const meetSrc = readFileSync(new URL('../dist/meeting-canvas.js', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');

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
function newCtl(sim) {
  const ctl = new OfficeCanvasController(sim);
  assert.equal(ctl.director, false, 'sutradara default MATI');
  return ctl;
}
function nonOwnerActors(sim) {
  return [...sim.actors.values()].filter(a => !a.isOwner && !a.hidden && a.visible !== false);
}

// ================= 1. Preset sinematik tambahan =================
test('3D-3 §1: 3 preset baru ada dengan nilai sinematik yang benar', () => {
  const mc = CAMERA_PRESETS.meetingClose;
  assert.deepEqual([mc.yaw, mc.pitch, mc.zoom], [0.94, 0.42, 1.62], 'close-up rapat: yaw 0,94 / pitch 0,42 / zoom 1,62');
  assert.deepEqual(mc.look, [11.2, 2.45], 'close-up rapat menatap MEETING_TABLE (11,2 / 2,45)');
  const ll = CAMERA_PRESETS.loungeLow;
  assert.deepEqual([ll.yaw, ll.pitch, ll.zoom], [1.04, 0.30, 1.35], 'low-angle lounge: yaw 1,04 / pitch 0,30 / zoom 1,35');
  assert.deepEqual(ll.look, [13.4, 8.6], 'low-angle lounge menatap tengah lounge (13,4 / 8,6)');
  const hw = CAMERA_PRESETS.studioWide;
  assert.deepEqual([hw.yaw, hw.pitch, hw.zoom], [1.18, 0.36, 0.85], 'wide studio: yaw 1,18 / pitch 0,36 / zoom 0,85 (sudut sisi server)');
  assert.deepEqual(hw.look, [8, 6], 'wide studio menatap tengah kantor (8 / 6)');
  // Preset lama tak berubah.
  assert.equal(CAMERA_PRESETS.cinematic3d.yaw, 0.68, 'cinematic3d utuh');
  assert.equal(CAMERA_PRESETS.top.pitch, 1.5708, 'top utuh');
});

test('3D-3 §1: setCameraMode preset baru menggerakkan titik tatap + zoom (termasuk HP)', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  ctl.setCameraMode('meetingClose');
  assert.equal(ctl.camMode, 'meetingClose');
  assert.equal(ctl.targetYaw, 0.94);
  assert.equal(ctl.targetZoom, 1.62);
  assert.ok(Math.abs(ctl.targetLookGx - 11.2) < 0.01 && Math.abs(ctl.targetLookGy - 2.45) < 0.01,
    `titik tatap rapat (${ctl.targetLookGx}, ${ctl.targetLookGy})`);
  ctl.setCameraMode('loungeLow');
  assert.ok(Math.abs(ctl.targetLookGx - 13.4) < 0.01 && Math.abs(ctl.targetLookGy - 8.6) < 0.01, 'titik tatap lounge');
  assert.equal(ctl.targetZoom, 1.35);
  // HP 390: wide tetap wide — tanpa lantai zoom minimum focusPoint.
  ctl.width = 390;
  ctl.setCameraMode('studioWide');
  assert.equal(ctl.targetZoom, 0.85, 'wide di HP tetap 0,85 (exact=true, bukan 1,18)');
  assert.ok(Math.abs(ctl.targetLookGx - 8) < 0.01 && Math.abs(ctl.targetLookGy - 6) < 0.01, 'titik tatap wide');
  // Id tak dikenal tetap jatuh ke cinematic3d (perilaku lama).
  ctl.setCameraMode('tidak-ada');
  assert.equal(ctl.camMode, 'cinematic3d');
});

test('3D-3 §1: tombol preset baru + saklar sutradara dirender studio-floor', () => {
  const s = baseStudio();
  const html = renderStudioFloor(s, computeStudioPulse(s, now), now, { sideTab: 'chat' });
  for (const id of ['meetingClose', 'loungeLow', 'studioWide']) {
    assert.ok(html.includes(`data-id="${id}"`), `tombol preset ${id} ada`);
  }
  assert.ok(html.includes('data-op="isoDirectorToggle"'), 'tombol Mode Sutradara ada');
  assert.ok(html.includes('🎬 Sutradara: Off'), 'sutradara tampil Off saat default mati');
  assert.ok(html.includes('🎙 Rapat') && html.includes('🛋 Lounge') && html.includes('🔭 Wide'), 'label preset terbaca');
  const on = renderStudioFloor(s, computeStudioPulse(s, now), now, { sideTab: 'chat', director: true });
  assert.ok(on.includes('🎬 Sutradara: On'), 'sutradara tampil On bila aktif');
});

// ================= 2. Mode Sutradara =================
test('3D-3 §2: sutradara default MATI; toggle hidup/mati + lepas follow saat dimatikan', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  assert.equal(ctl.toggleDirector(), true, 'toggle pertama menyalakan');
  assert.equal(ctl.director, true);
  assert.equal(ctl.toggleDirector(), false, 'toggle kedua mematikan');
  // Mematikan melepas follow sutradara (kamera berhenti mengikuti aktor).
  ctl.toggleDirector(true);
  const a = nonOwnerActors(sim)[0];
  ctl.followId = a.id;
  ctl._dirFol = a.id;
  ctl.toggleDirector(false);
  assert.equal(ctl.followId, '', 'follow dilepas saat sutradara dimatikan');
  assert.equal(ctl._dirFol, '');
});

test('3D-3 §2: rapat dimulai -> kamera ke ruang rapat (transisi lerp, bukan potong)', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  ctl.toggleDirector(true);
  assert.equal(sim.activeMeeting, null, 'pra-kondisi: belum ada rapat');
  sim.activeMeeting = { id: 'mt1', topic: 'Rapat', active: true, participants: [] };
  ctl._dirStep(false);
  assert.equal(ctl.director, true, 'sutradara tetap hidup sesudah memindahkan kamera sendiri');
  assert.ok(Math.abs(ctl.targetLookGx - 11.15) < 0.01 && Math.abs(ctl.targetLookGy - 2.5) < 0.01,
    `kamera ke tengah ruang rapat (${ctl.targetLookGx}, ${ctl.targetLookGy})`);
  assert.equal(ctl.targetZoom, 1.30, 'zoom preset rapat via focusZone');
  // Pemicu yang sama tidak memindahkan ulang (edge, bukan level).
  const yawBefore = ctl.targetYaw;
  ctl._dirStep(false);
  assert.equal(ctl.targetYaw, yawBefore, 'rapat yang sama tidak memicu ulang');
});

test('3D-3 §2: tugas selesai (transisi nyata -> done) -> follow pegawai 2 dtk lalu lepas', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  const a = nonOwnerActors(sim)[0];
  ctl.toggleDirector(true);
  // Celebrate disetel SESUDAH sutradara nyala (nilai segar, bukan sisa sync).
  a.celebrateUntil = sim.time + 2;
  ctl._dirStep(false);
  assert.equal(ctl.followId, a.id, 'sutradara follow pegawai yang tugasnya selesai');
  assert.equal(ctl._dirFol, a.id);
  assert.ok(Math.abs(ctl.targetLookGx - a.x) < 0.01, 'titik tatap = posisi pegawai');
  // Masih dalam jendela 2 dtk: tidak retarget.
  sim.time += 1;
  ctl._dirStep(false);
  assert.equal(ctl.followId, a.id, 'follow bertahan di dalam 2 dtk');
  // Lewat 2 dtk: follow dilepas.
  sim.time += 1.1;
  ctl._dirStep(false);
  assert.equal(ctl.followId, '', 'follow dilepas sesudah 2 dtk');
  assert.equal(ctl._dirFol, '');
  // Celebrate lama (bukan transisi baru) tidak memicu ulang.
  ctl._dirStep(false);
  assert.equal(ctl.followId, '', 'celebrate basi tidak memicu follow ulang');
});

// S-01 (analis 3D-3): celebrate yang menyela pembicara tidak boleh mengunci
// kamera di aktor celebrate sesudah follow dilepas — sutradara harus kembali
// membidik pembicara yang masih bicara.
test('3D-3 §2 (S-01): A bicara -> B celebrate -> lepas follow -> kamera kembali ke A', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  const [a, b] = nonOwnerActors(sim);
  ctl.toggleDirector(true);
  a.speaking = true;
  ctl._dirStep(false);
  assert.equal(ctl._dirSpk, a.id, 'A disorot saat bicara');
  assert.ok(Math.abs(ctl.targetLookGx - a.x) < 0.01, 'titik tatap = A');
  // B celebrate menyela: follow B 2 dtk, pelacak pembicara direset.
  b.celebrateUntil = sim.time + 2;
  ctl._dirStep(false);
  assert.equal(ctl.followId, b.id, 'follow pindah ke B yang celebrate');
  assert.equal(ctl._dirSpk, '', 'pelacak pembicara direset saat follow celebrate dimulai');
  assert.ok(Math.abs(ctl.targetLookGx - b.x) < 0.01, 'titik tatap = B');
  // Lewat 2,1 dtk: follow dilepas DAN kamera kembali membidik A yang masih bicara.
  sim.time += 2.1;
  ctl._dirStep(false);
  assert.equal(ctl.followId, '', 'follow B dilepas sesudah 2 dtk');
  assert.equal(ctl._dirSpk, a.id, 'pembicara A disorot lagi');
  assert.ok(Math.abs(ctl.targetLookGx - a.x) < 0.01 && Math.abs(ctl.targetLookGy - a.y) < 0.01,
    `titik tatap kembali ke A (${ctl.targetLookGx}, ${ctl.targetLookGy})`);
  // Langkah berikut pun tetap di A selama A masih bicara.
  ctl._dirStep(false);
  assert.ok(Math.abs(ctl.targetLookGx - a.x) < 0.01, 'langkah berikut tetap membidik A');
});

test('3D-3 §2: ada yang bicara -> sorot pembicara; ganti pembicara -> pindah sorot', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  const [a, b] = nonOwnerActors(sim);
  ctl.toggleDirector(true);
  a.speaking = true;
  ctl._dirStep(false);
  assert.equal(ctl._dirSpk, a.id, 'pembicara pertama disorot');
  assert.ok(Math.abs(ctl.targetLookGx - a.x) < 0.01, 'titik tatap = pembicara pertama');
  const lookA = ctl.targetLookGx;
  a.speaking = false;
  b.speaking = true;
  ctl._dirStep(false);
  assert.equal(ctl._dirSpk, b.id, 'pembicara kedua disorot');
  assert.ok(Math.abs(ctl.targetLookGx - b.x) < 0.01 && ctl.targetLookGx !== lookA, 'titik tatap pindah ke pembicara kedua');
  // Tak ada yang bicara: kamera diam di tempat (tidak snap balik).
  b.speaking = false;
  ctl._dirStep(false);
  assert.equal(ctl._dirSpk, '');
  assert.ok(Math.abs(ctl.targetLookGx - b.x) < 0.01, 'tanpa pembicara kamera diam');
});

test('3D-3 §2: gerakan manual apa pun mematikan sutradara sampai dinyalakan lagi', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  const a = nonOwnerActors(sim)[0];
  const rearm = () => { assert.equal(ctl.toggleDirector(true), true); };
  rearm();
  ctl.rotateYaw(0.1);
  assert.equal(ctl.director, false, 'orbit manual mematikan');
  rearm();
  ctl.setCameraMode('iso');
  assert.equal(ctl.director, false, 'klik preset mematikan');
  rearm();
  ctl.setZoom(1.5);
  assert.equal(ctl.director, false, 'zoom manual mematikan');
  rearm();
  ctl.toggleFollow(a.id);
  assert.equal(ctl.director, false, 'follow manual mematikan');
  assert.equal(ctl.followId, a.id, 'follow manual sendiri tetap jalan');
  rearm();
  ctl.toggleAutoOrbit(true);
  assert.equal(ctl.director, false, 'auto-orbit manual mematikan');
  rearm();
  ctl.focusZone('lounge');
  assert.equal(ctl.director, false, 'fokus zona manual mematikan');
  rearm();
  ctl.fitAll();
  assert.equal(ctl.director, false, 'fitAll mematikan');
});

test('3D-3 §2: sutradara tidak jalan saat Mode Tenang (dan Tenang tidak mematikannya)', () => {
  const sim = newSim(baseStudio());
  const ctl = newCtl(sim);
  ctl.toggleDirector(true);
  ctl.calm = true;
  sim.activeMeeting = { id: 'mt1', topic: 'Rapat', active: true, participants: [] };
  ctl._dirStep(false);
  assert.ok(Math.abs(ctl.targetLookGx - 8) < 0.01 && Math.abs(ctl.targetLookGy - 6) < 0.01,
    'kamera diam saat Tenang');
  assert.equal(ctl.director, true, 'Tenang tidak mematikan sutradara — hanya menunda');
  assert.equal(ctl._dirMt, false, 'edge rapat tidak dikonsumsi saat Tenang');
  ctl.calm = false;
  ctl._dirStep(false);
  assert.ok(Math.abs(ctl.targetLookGx - 11.15) < 0.01, 'sutradara jalan lagi sesudah Tenang mati');
});

test('3D-3 §2: sutradara tidak membaca isi (tanpa LLM) — hanya metadata snapshot', () => {
  assert.doesNotMatch(isoSrc, /_dirStep[\s\S]{0,400}lastMsgText|_dirStep[\s\S]{0,400}statusNote/,
    'langkah sutradara tidak menyentuh isi pesan/catatan');
  assert.match(isoSrc, /activeMeeting/, 'pemicu rapat = activeMeeting');
  assert.match(isoSrc, /celebrateUntil/, 'pemicu selesai = celebrateUntil (transisi done)');
  assert.match(isoSrc, /a\.speaking/, 'pemicu bicara = actor.speaking');
});

// ================= 3. Sentuhan boardroom =================
function boardCtl() {
  const sim = new BoardroomSimulation();
  const ctl = new BoardroomCanvasController(sim, {});
  ctl.canvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 760, height: 420 }),
    classList: { toggle() {}, remove() {}, add() {} },
  };
  return { sim, ctl };
}

test('3D-3 §3: seret sentuhan 1 jari mengubah kemiringan boardroom (orbit)', () => {
  const { sim, ctl } = boardCtl();
  assert.equal(sim._brT, 0, 'bias tilt awal 0');
  ctl.onPointerDown({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 200 });
  ctl.onPointerMove({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 240 });
  assert.ok(sim._brT < 0, `seret ke bawah memiringkan ke denah (_brT=${sim._brT})`);
  assert.ok(sim._brT >= -0.6, 'bias tilt dijepit [-0,6, 0,6]');
  // step() sim menerapkan bias ke camTilt (bukan controller).
  sim.camTilt = 1;
  for (let i = 0; i < 40; i++) sim.step(0.05);
  assert.ok(sim.camTilt < 0.99 && sim.camTilt > 0.8, `camTilt bergerak ke target bias (${sim.camTilt.toFixed(3)})`);
  // Seret mouse tanpa tekan tidak mengubah tilt (hover saja).
  const before = sim._brT;
  ctl.onPointerMove({ pointerType: 'mouse', pointerId: 9, clientX: 50, clientY: 50 });
  assert.equal(sim._brT, before, 'hover mouse bukan orbit');
});

test('3D-3 §3: pinch 2 jari mengubah zoom boardroom (lazy init + jepit)', () => {
  const { sim, ctl } = boardCtl();
  assert.equal(ctl._brZ, 1, 'zoom awal 1');
  ctl.onPointerDown({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 100 });
  ctl.onPointerDown({ pointerType: 'touch', pointerId: 2, clientX: 200, clientY: 100 });
  ctl.onPointerMove({ pointerType: 'touch', pointerId: 1, clientX: 80, clientY: 100 });
  assert.equal(ctl._brZ, 1, 'gerakan pertama hanya inisialisasi baseline pinch');
  ctl.onPointerMove({ pointerType: 'touch', pointerId: 2, clientX: 220, clientY: 100 });
  assert.ok(Math.abs(ctl._brZ - 140 / 120) < 0.01, `pinch membuka zoom ke ${(ctl._brZ).toFixed(3)} (harap 1,167)`);
  // Jepit atas 1,6.
  ctl.onPointerMove({ pointerType: 'touch', pointerId: 2, clientX: 400, clientY: 100 });
  assert.equal(ctl._brZ, 1.6, 'zoom dijepit maks 1,6');
  ctl.onPointerUp({ pointerId: 1 });
  ctl.onPointerUp({ pointerId: 2 });
  assert.equal(ctl._pinchD, 0, 'baseline pinch direset saat jari diangkat');
  // Render memakai zoom (bukan hanya state).
  assert.match(meetSrc, /\* this\._brZ;/, 'render mengalikan skala dengan _brZ');
  const cssSrc = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
  assert.match(cssSrc, /\.arena-canvas\{[^}]*touch-action: none/, 'kanvas boardroom tidak digulir browser saat disentuh');
});

test('3D-3 §3: sentuhan tidak lagi diabaikan di onPointerMove boardroom', () => {
  // Baris lama `if (e.pointerType === 'touch') return;` di awal handler HARUS hilang;
  // yang tersisa hanya penahan hover (sentuhan tak punya hover) sesudah blok gestur.
  const move = meetSrc.slice(meetSrc.indexOf('  onPointerMove(e) {'), meetSrc.indexOf('  onPointerUp(e) {'));
  assert.doesNotMatch(move, /onPointerMove\(e\) \{\s*if \(e\.pointerType === 'touch'\) return;/,
    'tidak ada lagi return dini untuk sentuhan di awal onPointerMove');
  assert.match(move, /_brT/, 'handler menyentuh kemiringan');
  assert.match(move, /_pinchD/, 'handler menyentuh pinch');
});

// ================= Anggaran + hemat (kunci dedup) =================
test('3D-3: anggaran bundle tayang (minified total) ≤ cap 797.112', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap)`);
});

test('3D-3: hemat pendamping terkunci di sumber (dedup nyata, bukan pangkas komentar)', () => {
  assert.match(isoSrc, /_panTo\(gx, gy\)/, 'probe kamera didedup ke _panTo (3 tempat)');
  assert.match(isoSrc, /_applyPreset\(preset\)/, 'terap preset didedup ke _applyPreset (3 tempat)');
  assert.match(floorSrc, /\.map\(\(\[id, label, title\]\)/, 'tombol mode kamera dirender via .map');
  assert.match(floorSrc, /\.map\(\(\[id, label, op, cls\]\)/, 'tombol zona HUD dirender via .map');
  assert.match(uiSrc, /function refreshNotes\(\)/, 'notifikasi didedup ke refreshNotes');
  assert.match(uiSrc, /function roomPeers\(rm\)/, 'filter ruangan didedup ke roomPeers');
  assert.match(uiSrc, /function pickRoleTemplate\(/, 'prolog templat peran didedup');
  assert.match(uiSrc, /function swapSel\(f,sel,dropIfGone\)/, 'tambal selektor didedup ke swapSel');
});
