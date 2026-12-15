import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController, officeThemeAmbiance, DESK_SLOTS, MEETING_TABLE, MEETING_SEATS, MEETING_OWNER_SEAT, DIRECTOR_HOME } from '../dist/office-iso.js';
import { WebGLOfficeRenderer, buildCamera3D } from '../dist/office-3d-gl.js';
import { personCharacterKey } from '../dist/avatars.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');

const now = Date.parse('2026-12-07T11:45:00+07:00');
const iso = ms => new Date(ms).toISOString();

// ID member contoh (RFC-4122) untuk pengujian pemetaan karakter.
const LEAD_ID = '00000000-0000-4000-a000-000000000001';
const GUARDIAN_ID = '00000000-0000-4000-a000-000000000002';
const CREATOR_ID = '00000000-0000-4000-a000-000000000003';
const ARCHITECT_ID = '00000000-0000-4000-a000-000000000004';

// Stub kanvas 2D (pola gelombang-b): Proxy no-op + perekam fillText/drawImage.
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
function stubCanvas(rec, parent) {
  return {
    width: 920, height: 580,
    getContext: () => stubCtx(rec),
    getBoundingClientRect: () => ({ width: 920, height: 580, left: 0, top: 0 }),
    style: {}, classList: { toggle() {} }, addEventListener() {},
    isConnected: true, parentElement: parent || null,
  };
}

// Anggota + lastSeen, tanpa tugas (kecuali disebut lain).
function syncedSim(lastSeenMinutes, taskList = []) {
  const s = fresh(4);
  const [m0, m1] = s.members;
  m0.lastSeen = iso(now - lastSeenMinutes[0] * 60000);
  m1.lastSeen = iso(now - lastSeenMinutes[1] * 60000);
  for (const t of taskList) s.tasks.push(t);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  return { s, sim, m0, m1 };
}
function resync(sim, s, lastSeenMinutes, taskList = []) {
  s.tasks = (s.tasks || []).filter(t => !taskList.some(x => x.id === t.id));
  for (const t of taskList) s.tasks.push(t);
  const [m0, m1] = s.members;
  m0.lastSeen = iso(now - lastSeenMinutes[0] * 60000);
  m1.lastSeen = iso(now - lastSeenMinutes[1] * 60000);
  sim.syncState(s, computeStudioPulse(s, now), now);
  return { m0, m1 };
}
function stepUntil(sim, pred, max = 800) {
  for (let i = 0; i < max; i++) { sim.step(0.05); if (pred()) return i + 1; }
  return -1;
}

// ---- (a) loop bertahan bila satu drawable melempar ----
test('Hotfix (a): loop bertahan bila render melempar sekali — frame berikut tetap terjadwal', () => {
  const rafCalls = [];
  globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, innerWidth: 390 };
  globalThis.document = { hidden: false, createElement: () => stubCanvas({ texts: [], draws: 0 }) };
  globalThis.requestAnimationFrame = cb => { rafCalls.push(cb); return rafCalls.length; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const { sim } = syncedSim([3, 30]);
    const rec = { texts: [], draws: 0 };
    const ctrl = new OfficeCanvasController(sim);
    ctrl.canvas = stubCanvas(rec);
    ctrl.ctx = stubCtx(rec);
    ctrl.width = 920; ctrl.height = 580; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
    ctrl.dark = false; ctrl.now = now; ctrl.lastTs = 1000;
    const origRender = ctrl.render.bind(ctrl);
    let calls = 0;
    ctrl.render = () => { calls++; if (calls === 1) throw new Error('gradient boom'); return origRender(); };
    const before = rafCalls.length;
    ctrl.loop(1016);
    assert.equal(calls, 1, 'render dipanggil sekali dan melempar');
    assert.equal(ctrl._renderErrors, 1, 'error beruntun tercatat');
    assert.equal(globalThis.window.__isoLastError, 'gradient boom', 'error terakhir tersimpan di window.__isoLastError');
    assert.ok(rafCalls.length > before, 'frame berikutnya tetap terjadwal sesudah throw (watchdog)');
    // Frame berikut sukses → penghitung reset.
    ctrl.loop(1032);
    assert.equal(ctrl._renderErrors, 0, 'error beruntun reset sesudah frame sukses');
    assert.ok(rafCalls.length > before + 1, 'loop terus berjalan');
  } finally {
    delete globalThis.window; delete globalThis.document;
    delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  }
});

test('Hotfix (a2): 3 error beruntun mematikan GL dan lanjut paksa di 2D', () => {
  const rafCalls = [];
  globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, innerWidth: 390 };
  globalThis.document = { hidden: false, createElement: () => stubCanvas({ texts: [], draws: 0 }) };
  globalThis.requestAnimationFrame = cb => { rafCalls.push(cb); return rafCalls.length; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const { sim } = syncedSim([3, 30]);
    const rec = { texts: [], draws: 0 };
    const ctrl = new OfficeCanvasController(sim);
    ctrl.canvas = stubCanvas(rec);
    ctrl.ctx = stubCtx(rec);
    ctrl.width = 920; ctrl.height = 580; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
    ctrl.dark = false; ctrl.now = now; ctrl.lastTs = 1000;
    let destroyed = 0;
    ctrl.glRenderer = { ready: true, destroy() { destroyed++; } };
    ctrl.render = () => { throw new Error('selalu gagal'); };
    ctrl.loop(1016);
    ctrl.loop(1032);
    assert.equal(ctrl._renderErrors, 2, '2 error: GL belum dimatikan');
    assert.ok(ctrl.glRenderer, 'GL masih ada sesudah 2 error');
    ctrl.loop(1048);
    assert.equal(ctrl._renderErrors, 3, '3 error beruntun');
    assert.equal(destroyed, 1, 'glRenderer.destroy() dipanggil sekali');
    assert.equal(ctrl.glRenderer, null, 'glRenderer null → frame berikut pakai 2D');
    assert.equal(ctrl._glCam, null, '_glCam dibersihkan');
    assert.ok(rafCalls.length >= 3, 'loop tetap terjadwal sesudah GL dimatikan');
  } finally {
    delete globalThis.window; delete globalThis.document;
    delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  }
});

test('Hotfix (2): handler webglcontextlost jatuh ke 2D secara eksplisit; restored init ulang', () => {
  assert.match(isoSrc, /webglcontextlost/, 'attach() mendaftarkan webglcontextlost');
  assert.match(isoSrc, /webglcontextrestored/, 'attach() mendaftarkan webglcontextrestored');
  assert.match(isoSrc, /_onGLContextLost\(\) \{[\s\S]{0,400}this\.glRenderer = null/, 'lost → glRenderer = null');
  assert.match(isoSrc, /_onGLContextLost\(\) \{[\s\S]{0,400}this\._glCam = null/, 'lost → _glCam = null (cabang 2D di render)');
  assert.match(isoSrc, /_onGLContextRestored\(\) \{[\s\S]{0,300}new WebGLOfficeRenderer/, 'restored → init ulang renderer');
  const { sim } = syncedSim([3, 30]);
  const ctrl = new OfficeCanvasController(sim);
  const rec = { texts: [], draws: 0 };
  ctrl.canvas = stubCanvas(rec);
  ctrl.ctx = stubCtx(rec);
  let destroyed = 0;
  ctrl.glRenderer = { ready: true, destroy() { destroyed++; } };
  ctrl._glCam = { vp: [1] };
  ctrl._onGLContextLost();
  assert.equal(destroyed, 1, 'lost → destroy dipanggil');
  assert.equal(ctrl.glRenderer, null, 'lost → glRenderer null');
  assert.equal(ctrl._glCam, null, 'lost → _glCam null');
  assert.match(String(ctrl._lastRenderError?.message || ''), /webglcontextlost/, 'error terakhir mencatat context loss');
});

// ---- (b) kamera NaN disanitasi ----
test('Hotfix (b): kamera NaN/Infinity disanitasi ke default di currentTransform/setZoom', () => {
  const { sim } = syncedSim([3, 30]);
  const ctrl = new OfficeCanvasController(sim);
  ctrl.zoom = NaN; ctrl.targetZoom = NaN;
  ctrl.panX = NaN; ctrl.panY = Infinity;
  ctrl.targetPanX = -Infinity; ctrl.targetPanY = NaN;
  ctrl.lookGx = NaN; ctrl.lookGy = -Infinity;
  ctrl.targetLookGx = Infinity; ctrl.targetLookGy = NaN;
  const cam = ctrl.currentTransform();
  assert.equal(ctrl.zoom, 1, 'zoom NaN → 1');
  assert.equal(ctrl.targetZoom, 1, 'targetZoom NaN → 1');
  assert.equal(ctrl.panX, 0, 'panX NaN → 0');
  assert.equal(ctrl.panY, 0, 'panY Infinity → 0');
  assert.equal(ctrl.targetPanX, 0, 'targetPanX -Infinity → 0');
  assert.equal(ctrl.targetPanY, 0, 'targetPanY NaN → 0');
  assert.equal(ctrl.lookGx, 8.0, 'lookGx NaN → 8.0 (tengah)');
  assert.equal(ctrl.lookGy, 6.0, 'lookGy -Infinity → 6.0 (tengah)');
  assert.equal(ctrl.targetLookGx, 8.0, 'targetLookGx Infinity → 8.0');
  assert.equal(ctrl.targetLookGy, 6.0, 'targetLookGy NaN → 6.0');
  for (const v of [cam.ox, cam.oy, cam.z, cam.yaw, cam.pitch, cam.persp]) {
    assert.ok(Number.isFinite(v), 'currentTransform mengembalikan nilai finite (aktual ' + v + ')');
  }
  // setZoom menolak non-finite tanpa mengubah target.
  ctrl.setZoom(1.5);
  assert.equal(ctrl.targetZoom, 1.5, 'setZoom(1.5) jalan');
  ctrl.setZoom(NaN);
  assert.equal(ctrl.targetZoom, 1.5, 'setZoom(NaN) diabaikan');
  ctrl.setZoom(Infinity);
  assert.equal(ctrl.targetZoom, 1.5, 'setZoom(Infinity) diabaikan');
});

// ---- (b3) guard defensif drawCharacter (01 P3) — pertahanan berlapis ----
test('Hotfix (b3): drawCharacter lewati aktor berposisi non-finite; shirtTop fallback #1f7a5c', () => {
  const { sim } = syncedSim([3, 30]);
  const ctrl = new OfficeCanvasController(sim);
  ctrl._cam = { ox: 450, oy: 300, z: 1, yaw: 0.68, pitch: 0.44, persp: 0.62 };
  ctrl._z = 1;
  const actor = [...sim.actors.values()].find(a => !a.isOwner);
  actor.waypoints = [];
  actor.posture = 'sit';
  actor.typingFresh = false;
  actor.inMeeting = false;
  actor.speaking = false;
  // Posisi NaN → kembali diam-diam tanpa satu pun panggilan kanvas (tidak throw).
  const calls = [];
  const gradStops = [];
  const grad = { addColorStop: (o, c) => { gradStops.push(c); } };
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'measureText') return () => ({ width: 12 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      return (...a) => { calls.push(k); };
    },
    set(_t, k, v) { return true; },
  });
  ctrl.ctx = ctx;
  actor.x = NaN; actor.y = 6;
  assert.doesNotThrow(() => ctrl.drawCharacter(actor, false, 1.0), 'posisi NaN tidak melempar');
  assert.equal(calls.length, 0, 'aktor NaN dilewati tanpa menggambar apa pun');
  // Posisi valid + shirtTop hilang → addColorStop pakai fallback, tidak throw.
  actor.x = 6; actor.y = 6;
  actor.palette = { ...actor.palette, shirtTop: undefined };
  assert.doesNotThrow(() => ctrl.drawCharacter(actor, false, 1.0), 'shirtTop undefined tidak melempar');
  assert.ok(gradStops.includes('#1f7a5c'), 'addColorStop fallback #1f7a5c (aktual: ' + gradStops.join(',') + ')');
  assert.ok(calls.length > 0, 'aktor valid tetap digambar');
});

// ---- (c) mount jalan di lebar <760px ----
test('Hotfix (c): gate P-7 hilang — mount jalan di lebar <760px, fallback tombol tetap ada', () => {
  assert.doesNotMatch(uiSrc, /window\.innerWidth<760/, 'tidak ada lagi gate lebar di ui.js');
  assert.match(uiSrc, /function armIsoInteraction\(\)\{\s*if\(isoInteracted\)return;\s*isoInteracted=true;/, 'armIsoInteraction tanpa cek lebar');
  assert.match(uiSrc, /if\(view==='overview'&&showFloor\)ensureIso\(\)/, 'interaksi pertama tetap mount iso');
  assert.match(uiSrc, /loadIsoOffice/, 'tombol "Muat peta kantor" (loadIsoOffice) tetap sebagai fallback');
  assert.match(uiSrc, /key==='loadIsoOffice'/, 'op loadIsoOffice tetap ditangani');
});

// ---- (d) aktor bertugas aktif tidak pernah hidden ----
test('Hotfix (d/6a): aktor tier quiet TAPI punya tugas aktif tidak mulai exit / tidak hidden', () => {
  const s = fresh(4);
  const [m0] = s.members;
  m0.lastSeen = iso(now - 3 * 60000); // tier active
  s.tasks.push({ id: 't-aktif', room: 'studio', assignee: m0.id, title: 'Tugas berjalan', status: 'active', kind: 'umum', created: iso(now - 3600000) });
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  // lastSeen menua melewati ambang quiet, tugas aktif tetap jalan.
  m0.lastSeen = iso(now - 120 * 60000);
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m0.id);
  assert.equal(actor.tier, 'quiet', 'tier memang quiet (lastSeen 120 mnt)');
  assert.equal(actor.exiting, false, 'exit TIDAK dimulai saat ada tugas aktif');
  assert.equal(actor.hidden, false, 'tidak hidden saat ada tugas aktif');
  for (let i = 0; i < 200; i++) sim.step(0.05);
  assert.equal(actor.hidden, false, 'tetap tidak hidden sesudah 200 tick');
  assert.equal(actor.exiting, false, 'tetap tidak exiting sesudah 200 tick');
});

// ---- (e) aktor hidden dengan tier non-quiet di-unhide saat sync (alur alami) ----
test('Hotfix (e): aktor hidden lalu tier kembali active → di-unhide saat sync', () => {
  const { s, sim, m0 } = syncedSim([3, 30]);
  const actor = sim.actors.get(m0.id);
  // Sync 2: quiet → exit dimulai.
  resync(sim, s, [120, 30]);
  assert.equal(actor.tier, 'quiet', 'tier quiet');
  assert.equal(actor.exiting, true, 'exit dimulai');
  // Jalan + fade sampai hidden (alur lama yang sah: quiet tanpa tugas).
  const steps = stepUntil(sim, () => actor.hidden === true);
  assert.ok(steps > 0, 'fade menyelesaikan hidden (alur quiet normal)');
  assert.equal(actor.exiting, false, 'exiting selesai bersama hidden');
  // Sync 3: tier kembali active → unhide.
  resync(sim, s, [3, 30]);
  assert.equal(actor.tier, 'active', 'tier kembali active');
  assert.equal(actor.hidden, false, 'di-unhide saat sync');
  assert.equal(actor.exiting, false, 'tidak exiting sesudah unhide');
  assert.equal(actor.fadeAlpha, 1, 'fadeAlpha pulih');
});

// ---- (f) tier berbalik selama exit → tidak tersangkut hidden ----
test('Hotfix (f/6b-race): tier quiet→active SELAMA jalan-keluar → exit batal, tidak hidden', () => {
  const { s, sim, m0 } = syncedSim([3, 30]);
  const actor = sim.actors.get(m0.id);
  resync(sim, s, [120, 30]); // quiet → exit dimulai
  assert.equal(actor.exiting, true, 'exit dimulai saat quiet');
  assert.equal(actor.hidden, false, 'belum hidden (masih jalan-keluar)');
  // Tier berbalik SEBELUM fade selesai — inilah jendela race lama.
  resync(sim, s, [2, 30]);
  assert.equal(actor.tier, 'active', 'tier pulih active selama exit');
  assert.equal(actor.exiting, false, 'exit dibatalkan saat tier pulih');
  assert.equal(actor.hidden, false, 'belum hidden');
  // Fade lama akan menyelesaikan hidden bila exit tidak dibatalkan — buktikan tidak.
  for (let i = 0; i < 400; i++) sim.step(0.05);
  assert.equal(actor.hidden, false, 'tidak pernah hidden sesudah flip + 400 tick');
  assert.equal(actor.exiting, false, 'tetap tidak exiting');
});

// ---- (g) hidden macet (prevTier sudah active) dibebaskan sync ----
test('Hotfix (g/6b-race): aktor tersangkut hidden dengan prevTier active → dibebaskan sync', () => {
  const { s, sim, m0 } = syncedSim([3, 30]);
  const actor = sim.actors.get(m0.id);
  // Rekonstruksi keadaan macet persis seperti race lama: tier sudah 'active'
  // (penugasan :802 sebelum cek), hidden true, exiting false — tidak ada
  // cabang lama yang membebaskan (syarat prevTier === 'quiet' gagal).
  actor.hidden = true;
  actor.exiting = false;
  actor.tier = 'active';
  actor.fadeAlpha = 0;
  resync(sim, s, [3, 30]); // tier tetap active, prevTier 'active'
  assert.equal(actor.hidden, false, 'unhide tanpa syarat prevTier === quiet');
  assert.equal(actor.fadeAlpha, 1, 'fadeAlpha pulih');
  assert.equal(actor.exiting, false, 'tidak exiting');
});

// ---- (h) loop GL melewati aktor hidden ----
function fakeGL() {
  return new Proxy({}, {
    get(_t, k) {
      if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
      if (k === 'getShaderInfoLog' || k === 'getProgramInfoLog') return () => '';
      return () => ({});
    },
  });
}
test('Hotfix (h/7): loop karakter GL melewati aktor hidden seperti 2D', () => {
  assert.match(glSrc, /if \(actor\.hidden\) continue;/, 'GL memeriksa actor.hidden');
  assert.doesNotMatch(glSrc, /powerPreference: 'high-performance'/, 'powerPreference high-performance hilang');
  assert.match(glSrc, /powerPreference: 'default'/, 'powerPreference default (Chrome Android)');
  // Regresi akar GL (ditemukan tes ini, 7 Des 11:47 WIB): sejak Tahap 2
  // (S-T1-1) deklarasi `const anyWorking` tergabung dengan baris komentar
  // `// ===== 2B ...` sehingga ter-komen — tiap renderScene() melempar
  // ReferenceError di §2B (ruangan §1–§2 tergambar, semua sesudahnya hilang
  // + loop mati). Di merged/ (8ef9655d) + tahap-1/ deklarasi ada di baris
  // sendiri. Hotfix mengembalikannya ke baris sendiri; tes ini membuktikan
  // renderScene berjalan sampai §9 (karakter) tanpa throw.
  assert.match(glSrc, /^    const anyWorking = \[\.\.\.sim\.actors\.values\(\)\]\.some/m, 'const anyWorking di baris sendiri (tidak ter-komen)');
  const { s, sim, m0, m1 } = syncedSim([3, 30]);
  // Satu aktor hidden (quiet, fade selesai), satu tampil.
  const hiddenActor = sim.actors.get(m0.id);
  const shownActor = sim.actors.get(m1.id);
  hiddenActor.hidden = true;
  shownActor.hidden = false;
  const glCanvas = { getContext: () => fakeGL(), width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  assert.equal(renderer.ready, true, 'renderer siap dengan GL palsu');
  const drawn = [];
  renderer.drawPrim = () => {};
  renderer.drawBoxMin = () => {};
  renderer.drawChair3D = () => {};
  renderer.drawHumanoid3D = actor => { drawn.push(actor.id); };
  const cam = buildCamera3D({ targetGx: 8, targetGy: 6, yaw: 0.72, pitch: 0.48, dist: 19.5, fovDeg: 38, width: 920, height: 580 });
  renderer.renderScene({
    sim, cam, amb: officeThemeAmbiance(now, false, 'auto'), dark: false, t: 5,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  });
  assert.ok(!drawn.includes(m0.id), 'aktor hidden TIDAK digambar GL (aktual digambar: ' + drawn.join(',') + ')');
  assert.ok(drawn.includes(m1.id), 'aktor tampil tetap digambar GL');
  assert.ok(drawn.includes('owner'), 'pemilik tetap digambar GL');
});

// ---- (5) baris diagnostik ringan ----
test('Hotfix (5): baris diagnostik tampil sesudah 3 error — jalur/gl/loop/aktor/hidden/error', () => {
  const rafCalls = [];
  globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, innerWidth: 390 };
  globalThis.document = {
    hidden: false,
    createElement: () => ({ className: '', style: {}, textContent: '', remove() {} }),
  };
  globalThis.requestAnimationFrame = cb => { rafCalls.push(cb); return rafCalls.length; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const { sim } = syncedSim([3, 30]);
    const rec = { texts: [], draws: 0 };
    let diagEl = null;
    const parent = { appendChild: el => { diagEl = el; } };
    const ctrl = new OfficeCanvasController(sim);
    ctrl.canvas = stubCanvas(rec, parent);
    ctrl.ctx = stubCtx(rec);
    ctrl.width = 920; ctrl.height = 580; ctrl._z = 1; ctrl.zoom = 1; ctrl.targetZoom = 1;
    ctrl.dark = false; ctrl.now = now; ctrl.lastTs = 1000;
    ctrl.glRenderer = { ready: true, destroy() {} };
    ctrl.render = () => { throw new Error('gradient boom'); };
    ctrl.loop(1016); ctrl.loop(1032); ctrl.loop(1048);
    assert.ok(diagEl, 'elemen diagnostik dibuat di bawah kanvas');
    assert.match(diagEl.textContent, /jalur: 2D/, 'jalur: 2D sesudah GL dimatikan');
    assert.match(diagEl.textContent, /gl: gagal/, 'gl: gagal sesudah GL dimatikan');
    assert.match(diagEl.textContent, /loop: (hidup|mati|jeda)/, 'loop tercatat');
    assert.match(diagEl.textContent, /aktor: 5/, 'aktor: 5 (4 anggota + owner)');
    assert.match(diagEl.textContent, /hidden: —/, 'daftar hidden tercatat (kosong)');
    assert.match(diagEl.textContent, /error terakhir: gradient boom/, 'error terakhir tercatat');
  } finally {
    delete globalThis.window; delete globalThis.document;
    delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame;
  }
});

// ---- (7) verifikasi MEMBER_CHARACTERS: pemetaan per ID member ----
test('Hotfix (7): MEMBER_CHARACTERS terverifikasi benar per UUID member', () => {
  // ID tidak berubah saat nama berubah — pemetaan berbasis UUID tetap sah.
  // 'lead'/'guardian' adalah KONSEP karakter, bukan nama orang:
  // Asisten CEO = Orkestrator Dasbor (amber), Penjaga = Penjaga Perisai (biru).
  assert.equal(personCharacterKey({ id: LEAD_ID, name: 'Nara', nickname: 'Koordinator' }), 'lead');
  assert.equal(personCharacterKey({ id: GUARDIAN_ID, name: 'Raka', nickname: 'Raka' }), 'guardian');
  assert.equal(personCharacterKey({ id: CREATOR_ID, name: 'Alya' }), 'creator');
  assert.equal(personCharacterKey({ id: ARCHITECT_ID, name: 'Bima' }), 'architect');
  // Anggota lain tanpa entri → '' = palet generik (bukan hilang).
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-a000-000000000005', name: 'Sena' }), '');
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-a000-000000000006', name: 'Dara' }), '');
  const avatarsSrc = readFileSync(new URL('../dist/avatars.js', import.meta.url), 'utf8');
  assert.match(avatarsSrc, /'00000000-0000-4000-a000-000000000001': 'lead'/, 'entri lead utuh');
  assert.match(avatarsSrc, /'00000000-0000-4000-a000-000000000002': 'guardian'/, 'entri guardian utuh');
});
