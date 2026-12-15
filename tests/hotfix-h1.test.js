import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, change } from '../dist/team.js';
import { BoardroomSimulation, BoardroomCanvasController } from '../dist/meeting-canvas.js';
import worker from '../dist/server/index.js';

// Hotfix H-1 (7 Des 2026): kanvas arena rapat mode live melempar TypeError tiap
// frame — BoardroomCanvasController.render() memakai `this.seats`, padahal
// kursi rapat hidup di `this.sim.seats` (BoardroomSimulation). Controller
// TIDAK punya properti `seats` sendiri (hanya `this.sim`), jadi
// `[...this.seats.values()]` = "Cannot read properties of undefined
// (reading 'values')" pada baris giliran/responden layar 4K — dan karena
// render() dipanggil dari loop() via requestAnimationFrame SEBELUM rAF
// berikutnya dijadwalkan, loop animasi mati di frame live pertama: figur
// kanvas live tidak pernah tergambar. Mode standby aman karena blok itu
// dijaga `if (mt)` (mt = sim.activeMeeting, null saat tidak ada rapat).
// Perbaikan: 3 baris `this.seats` -> `this.sim.seats` (dist/meeting-canvas.js
// :544/:545/:548). Pola benar yang sama sudah dipakai di baris 607
// (`[...this.sim.seats.values()]`).

const now = Date.parse('2026-12-07T10:00:00+07:00');

// Stub kanvas 2D (pola gelombang-b / hotfix-karakter-hp): Proxy no-op +
// perekam fillText.
function stubCtx(rec) {
  return new Proxy({}, {
    get(t, k) {
      if (k === 'canvas') return { width: 760, height: 420 };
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

function liveState() {
  const s = fresh(5);
  const [nara, raka] = s.members;
  nara.lastSeen = new Date(now - 30000).toISOString();
  raka.lastSeen = new Date(now - 30000).toISOString();
  change(s, { type: 'startMeeting', room: 'studio', topic: 'Rapat Koordinasi Mingguan', mode: 'round-robin', participants: [nara.id, raka.id] });
  change(s, { type: 'message', room: 'studio', body: 'Saya usul kita fokus ke kecepatan onboarding dulu.' }, nara.id);
  return s;
}

function liveController() {
  const s = liveState();
  const sim = new BoardroomSimulation();
  sim.syncState(s, now, { camera: '25d', recentSpeakers: new Map([[s.members[0].id, now]]) });
  assert.equal(sim.seats.size, 3, 'sim wajib punya 3 kursi (owner + 2 peserta)');
  const ctrl = new BoardroomCanvasController(sim);
  const rec = { texts: [], draws: 0 };
  ctrl.ctx = stubCtx(rec);
  ctrl.width = 760;
  ctrl.height = 420;
  return { sim, ctrl, rec };
}

test('Hotfix H-1: render() mode LIVE (rapat aktif) tidak melempar TypeError + baris giliran/responden tergambar', () => {
  const { ctrl, rec } = liveController();
  assert.equal(ctrl.seats, undefined, 'controller TIDAK punya seats sendiri — kursi hidup di sim.seats');
  assert.doesNotThrow(() => ctrl.render(), 'render() live wajib tidak melempar (basis: TypeError this.seats undefined)');
  // Giliran maju ke peserta ke-2 sesudah peserta pertama menjawab (team.js:
  // pesan chat pemegang giliran -> turnIndex += 1); responden = owner
  // (hasSpoken) + peserta-1 (pesan) + peserta-2 (isTurn -> speaking) = 3/3.
  const turnLine = rec.texts.find(t => t.includes('sudah merespons'));
  assert.ok(turnLine, 'baris giliran/responden layar 4K wajib tergambar di mode live');
  assert.match(turnLine, /Giliran: \S+ · 3\/3 sudah merespons/);
  // Render berulang (tiap frame) tetap aman — loop rAF tidak mati di frame pertama.
  assert.doesNotThrow(() => { for (let i = 0; i < 5; i++) ctrl.render(); });
});

test('Hotfix H-1: render() mode STANDBY (tanpa rapat aktif) tetap aman + tanpa baris responden', () => {
  const s = fresh(5);
  const sim = new BoardroomSimulation();
  sim.syncState(s, now, { camera: '25d' });
  assert.equal(sim.activeMeeting, null);
  const ctrl = new BoardroomCanvasController(sim);
  const rec = { texts: [], draws: 0 };
  ctrl.ctx = stubCtx(rec);
  ctrl.width = 760;
  ctrl.height = 420;
  assert.doesNotThrow(() => ctrl.render());
  assert.equal(rec.texts.filter(t => t.includes('sudah merespons')).length, 0, 'standby tidak menampilkan baris responden');
});

test('Hotfix H-1: bundel tayang /meeting-canvas.js memuat perbaikan (this.sim.seats di blok giliran)', async () => {
  const res = await worker.fetch(new Request('https://studio.example.com/meeting-canvas.js'), {});
  assert.equal(res.status, 200);
  const src = await res.text();
  assert.match(src, /\[\.\.\.this\.sim\.seats\.values\(\)\]\.find\(s2=>s2\.isTurn\)/, 'blok giliran bundel wajib memakai this.sim.seats');
  assert.doesNotMatch(src, /\[\.\.\.this\.seats\.values\(\)\]\.find\(s2=>s2\.isTurn\)/, 'bundel tidak boleh lagi memuat pola buggy this.seats di blok giliran');
});
