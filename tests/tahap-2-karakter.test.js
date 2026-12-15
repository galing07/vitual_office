import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fresh, change } from '../dist/team.js';
import { personCharacterKey, renderCharacterAvatar } from '../dist/avatars.js';
import { BoardroomSimulation } from '../dist/meeting-canvas.js';
import { OfficeSimulation, OfficeCanvasController, paletteForMember, charStateOf, CHAR_STATE_RULES, isWalkable, computeOfficePath, MEETING_TABLE, DESK_SLOTS } from '../dist/office-iso.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const avatarsSrc = readFileSync(new URL('../dist/avatars.js', import.meta.url), 'utf8');

// ID member contoh (RFC-4122) untuk pengujian pemetaan karakter per UUID.
// Hanya 4 konsep karakter (lead/guardian/creator/architect); anggota tanpa entri
// mendapat palet avatar generik netral.
const LEAD_ID = '00000000-0000-4000-a000-000000000001';
const GUARDIAN_ID = '00000000-0000-4000-a000-000000000002';
const CREATOR_ID = '00000000-0000-4000-a000-000000000003';
const ARCHITECT_ID = '00000000-0000-4000-a000-000000000004';
const NEUTRAL1_ID = '00000000-0000-4000-a000-000000000005';
const NEUTRAL2_ID = '00000000-0000-4000-a000-000000000006';
const PERSON_SHIRTS = new Set(['#2563EB', '#DB2777', '#059669', '#D97706']);

const now = Date.parse('2026-12-07T10:15:00+07:00');
const iso = ms => new Date(ms).toISOString();

function sampleMembers() {
  const s = fresh(4);
  const [lead, guardian, sena, dara] = s.members;
  const remap = new Map();
  const rename = (m, id, name, nickname, avatar) => {
    remap.set(m.id, id);
    Object.assign(m, { id, name, nickname });
    if (avatar) m.avatar = avatar;
  };
  rename(lead, LEAD_ID, 'Nara', 'Koordinator');
  rename(guardian, GUARDIAN_ID, 'Raka', 'raka');
  rename(sena, NEUTRAL1_ID, 'Sena', 'sena', '4');
  rename(dara, NEUTRAL2_ID, 'Dara', 'dara', '5');
  // ID di rooms[].members wajib ikut berubah (change() memeriksa keanggotaan).
  for (const r of s.rooms || []) r.members = (r.members || []).map(id => remap.get(id) || id);
  for (const m of s.members) m.lastSeen = iso(now - 60000);
  return { s, lead, guardian, sena, dara };
}

test('Tahap 2 §1: pemetaan warna per ID member — bukan nama', () => {
  // Lead WAJIB amber (lead), bukan biru — tanpa flag owner sekalipun.
  assert.equal(personCharacterKey({ id: LEAD_ID, name: 'Nara', nickname: 'Koordinator' }), 'lead');
  assert.equal(personCharacterKey({ id: LEAD_ID, name: 'Nara' }, true), 'lead');
  // Guardian = biru Penjaga Perisai.
  assert.equal(personCharacterKey({ id: GUARDIAN_ID, name: 'Raka', nickname: 'raka' }), 'guardian');
  assert.equal(personCharacterKey({ id: CREATOR_ID, name: 'Alya' }), 'creator');
  assert.equal(personCharacterKey({ id: ARCHITECT_ID, name: 'Bima' }), 'architect');
  // Anggota lain tanpa entri → netral (palet generik), bukan warna karangan.
  assert.equal(personCharacterKey({ id: NEUTRAL1_ID, name: 'Sena' }), '');
  assert.equal(personCharacterKey({ id: NEUTRAL2_ID, name: 'Dara' }), '');
  // Nama saja tidak cukup: ID asing dengan nama sama tidak dapat warna.
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-8000-000000000001', name: 'Nara' }), '');
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-8000-000000000002', name: 'Alya' }), '');
  assert.equal(personCharacterKey(null), '');
  assert.equal(personCharacterKey({}), '');
  // Tidak ada lagi pencocokan nama di sumber.
  assert.doesNotMatch(avatarsSrc, /name\.includes\(/);
  assert.doesNotMatch(avatarsSrc, /toLocaleLowerCase\('id-ID'\)/);
});

test('Tahap 2 §1: palet kanvas iso + avatar SVG mengikuti ID yang sama', () => {
  assert.equal(paletteForMember({ id: GUARDIAN_ID }, false, 0).shirtTop, '#2563EB');
  assert.equal(paletteForMember({ id: LEAD_ID }, false, 0).shirtTop, '#D97706');
  assert.equal(paletteForMember({ id: CREATOR_ID }, false, 0).shirtTop, '#DB2777');
  assert.equal(paletteForMember({ id: ARCHITECT_ID }, false, 0).shirtTop, '#059669');
  // Anggota netral: palet generik (fallbackIdx) — bukan salah satu dari 4 warna konsep.
  assert.ok(!PERSON_SHIRTS.has(paletteForMember({ id: NEUTRAL1_ID }, false, 0).shirtTop));
  assert.ok(!PERSON_SHIRTS.has(paletteForMember({ id: NEUTRAL2_ID }, false, 3).shirtTop));
  // Label avatar = konsep karakter, bukan nama orang.
  const guardianHtml = renderCharacterAvatar({ id: GUARDIAN_ID, name: 'Raka' });
  assert.match(guardianHtml, /Penjaga Perisai/);
  assert.doesNotMatch(guardianHtml, /Raka/);
  const leadHtml = renderCharacterAvatar({ id: LEAD_ID, name: 'Nara', nickname: 'Koordinator' });
  assert.match(leadHtml, /Orkestrator Dasbor/);
});

test('Tahap 2 §1: arena rapat (meeting-canvas.js:205) — kursi lead tetap amber', () => {
  const { s } = sampleMembers();
  const sim = new BoardroomSimulation();
  sim.syncState(s, now, {});
  // Tanpa rapat aktif, peserta = semua anggota aktif; palet dari personCharacterKey(m).
  assert.equal(sim.seats.get(LEAD_ID).palette.shirt, '#D97706', 'kursi lead amber');
  assert.equal(sim.seats.get(GUARDIAN_ID).palette.shirt, '#2563EB', 'kursi guardian biru');
  assert.equal(sim.seats.get(NEUTRAL1_ID).palette.shirt, '#dc2626', 'kursi anggota netral 1 = palet generik');
  assert.equal(sim.seats.get(NEUTRAL2_ID).palette.shirt, '#ca8a04', 'kursi anggota netral 2 = palet generik');
  assert.equal(sim.seats.get('owner').palette.shirt, '#D97706', 'kursi pemilik tetap amber');
});

test('Tahap 2 §2: FSM bernama — 8 state eksplisit + satu tabel transisi', () => {
  // Ronde 3D-1: 'think' disisipkan antara 'talk' dan 'walk' (9 state).
  assert.deepEqual(CHAR_STATE_RULES.map(r => r[0]), ['offline', 'wait', 'meet', 'type', 'talk', 'think', 'walk', 'sit', 'idle']);
  const st = a => charStateOf(a);
  assert.equal(st({}), 'idle', 'tanpa sinyal = idle');
  assert.equal(st({ tier: 'quiet' }), 'offline', 'hening = offline');
  assert.equal(st({ hidden: true, inMeeting: true }), 'offline', 'offline menang atas semua');
  assert.equal(st({ statusState: 'blocked', inMeeting: true }), 'wait', 'blocked menang atas rapat');
  assert.equal(st({ statusState: 'waiting', posture: 'sit' }), 'wait', 'waiting menang atas duduk');
  assert.equal(st({ inMeeting: true, typingFresh: true }), 'meet', 'rapat menang atas mengetik');
  assert.equal(st({ typingFresh: true, speaking: true }), 'type', 'mengetik menang atas bicara');
  assert.equal(st({ speaking: true, waypoints: [{ x: 1, y: 1 }] }), 'talk', 'bicara menang atas jalan');
  assert.equal(st({ waypoints: [{ x: 1, y: 1 }], posture: 'sit' }), 'walk', 'jalan menang atas duduk');
  assert.equal(st({ posture: 'sofa' }), 'sit', 'sofa = sit');
  assert.equal(st({ statusState: 'working', posture: 'sit' }), 'sit', 'working tanpa typingFresh = sit');
  // Ronde 3D-1: think = tugas aktif + diam (tanpa mengetik/bicara/jalan).
  assert.equal(st({ hasActive: true, posture: 'sit' }), 'think', 'tugas aktif + diam = think');
  assert.equal(st({ hasActive: true }), 'think', 'think tanpa postur pun berlaku (waypoints kosong)');
  assert.equal(st({ hasActive: true, typingFresh: true }), 'type', 'mengetik menang atas think');
  assert.equal(st({ hasActive: true, speaking: true }), 'talk', 'bicara menang atas think');
  assert.equal(st({ hasActive: true, waypoints: [{ x: 1, y: 1 }] }), 'walk', 'jalan menang atas think');
  assert.equal(st({ hasActive: true, inMeeting: true }), 'meet', 'rapat menang atas think');
  assert.equal(st({ hasActive: true, statusState: 'blocked' }), 'wait', 'blocked menang atas think');
  assert.equal(st({ hasActive: false, posture: 'sit' }), 'sit', 'tanpa tugas aktif bukan think');
});

test('Tahap 2 §2+§5: step() mematerialisasi charState; mengetik tetap dari statusState', () => {
  const s = fresh(4);
  const m = s.members[0];
  m.statusState = 'working';
  m.statusUpdatedAt = iso(now - 60000);
  m.lastSeen = iso(now - 60000);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m.id);
  assert.equal(actor.typingFresh, true, 'statusState working segar = typingFresh');
  actor.waypoints = [];
  actor.posture = 'sit';
  sim.step(0.016);
  assert.equal(actor.charState, 'type', 'step() menulis charState dari FSM');
  assert.match(new OfficeCanvasController(sim).actorActivityTag(actor), /Mengetik/, 'pill = Mengetik saat segar');
  // Basi >5 mnt: typingFresh mati (regresi Gelombang A), state bukan type.
  const s2 = fresh(4);
  const m2 = s2.members[0];
  m2.statusState = 'working';
  m2.statusUpdatedAt = iso(now - 6 * 60000);
  m2.lastSeen = iso(now - 6 * 60000);
  const sim2 = new OfficeSimulation();
  sim2.syncState(s2, computeStudioPulse(s2, now), now);
  const actor2 = sim2.actors.get(m2.id);
  assert.equal(actor2.typingFresh, false, 'statusState basi = typingFresh mati');
  actor2.waypoints = [];
  actor2.posture = 'sit';
  sim2.step(0.016);
  assert.notEqual(actor2.charState, 'type', 'state basi bukan type');
  assert.doesNotMatch(new OfficeCanvasController(sim2).actorActivityTag(actor2), /Mengetik/);
});

test('Tahap 2 §3: done nyata → celebrate 2 dtk; tanpa event nyata tidak celebrate', () => {
  const { s, guardian } = sampleMembers();
  const m = guardian;
  // Tugas sudah done SEBELUM sync pertama → bukan event → tanpa celebrate.
  s.tasks.push({ id: 't-lama', room: 'studio', assignee: m.id, title: 'Sudah selesai dari dulu', status: 'done', kind: 'umum', created: iso(now - 3600000) });
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m.id);
  assert.equal(actor.celebrateUntil, undefined, 'done yang baru terlihat bukan event');
  // Alur nyata: queued → start → review → approve (owner) = done.
  change(s, { type: 'task', room: 'studio', title: 'Uji selebrasi', assignee: m.id });
  sim.syncState(s, computeStudioPulse(s, now), now);
  const tid = s.tasks.find(t => t.title === 'Uji selebrasi').id;
  change(s, { type: 'start', id: tid }, m.id);
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(actor.celebrateUntil, undefined, 'start bukan celebrate');
  change(s, { type: 'review', id: tid, note: 'Sudah tuntas' }, m.id);
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(actor.celebrateUntil, undefined, 'review bukan celebrate');
  change(s, { type: 'approve', id: tid });
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(actor.celebrateUntil, sim.time + 2, 'transisi → done = celebrate 2 dtk');
  assert.equal(new OfficeCanvasController(sim).actorActivityTag(actor), '🎉 Selesai!', 'pill celebrate');
  // Tidak dipicu ulang oleh sync berikutnya (prevSt sudah done).
  sim.step(1);
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(actor.celebrateUntil, 2, 'sync ulang tidak memperpanjang celebrate');
  // Kedaluwarsa sesudah 2 dtk (step() menjepit dt ≤0,05 — majukan via loop).
  for (let i = 0; i < 60; i++) sim.step(0.05);
  assert.ok(sim.time > 2, 'waktu sim sudah lewat 2 dtk');
  assert.doesNotMatch(new OfficeCanvasController(sim).actorActivityTag(actor), /Selesai/, 'celebrate mati sesudah 2 dtk');
});

test('Tahap 2 §3: waiting/blocked → indikator; TIDAK ada indikator gagal dari tugas', () => {
  const s = fresh(4);
  const [mw, mb] = s.members;
  mw.statusState = 'waiting';
  mw.statusUpdatedAt = iso(now - 60000);
  mw.lastSeen = iso(now - 60000);
  mb.statusState = 'blocked';
  mb.statusUpdatedAt = iso(now - 60000);
  mb.lastSeen = iso(now - 60000);
  // Tugas review (bukan gagal) pada anggota ketiga — tidak boleh Terblokir.
  const mr = s.members[2];
  mr.statusState = 'idle';
  mr.statusUpdatedAt = iso(now - 60000);
  mr.lastSeen = iso(now - 30 * 60000); // tier recent → working=false, tag jatuh ke hasReview
  s.tasks.push({ id: 't-r', room: 'studio', assignee: mr.id, title: 'Perlu tinjau', status: 'review', kind: 'umum', created: iso(now - 3600000) });
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  sim.step(0.016);
  const ctrl = new OfficeCanvasController(sim);
  assert.equal(sim.actors.get(mw.id).charState, 'wait');
  assert.equal(ctrl.actorActivityTag(sim.actors.get(mw.id)), '⏳ Menunggu');
  assert.equal(sim.actors.get(mb.id).charState, 'wait');
  assert.equal(ctrl.actorActivityTag(sim.actors.get(mb.id)), '⚠ Terblokir');
  assert.doesNotMatch(ctrl.actorActivityTag(sim.actors.get(mr.id)), /Terblokir|Menunggu/);
  assert.match(ctrl.actorActivityTag(sim.actors.get(mr.id)), /Siap Tinjau/);
  // Model tugas tidak mengenal 'failed' — tidak ada cabang indikator gagal.
  assert.doesNotMatch(isoSrc, /status === 'failed'/);
});

function fakeCtx() {
  const calls = [];
  const state = {};
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'measureText') return () => ({ width: 12 });
      if (k === 'createLinearGradient') return () => grad;
      if (k in state) return state[k];
      return (...a) => { calls.push([k, state.fillStyle ?? null, ...a]); };
    },
    set(_t, k, v) { state[k] = v; return true; },
  });
  return { ctx, calls };
}

test('Tahap 2 §4: mulut bicara SUDAH ada di kanvas iso — rekonsiliasi §2.2 vs §7.2.4', () => {
  // §2.2 benar (mulut openH sin(t*9) saat speaking); klaim §7.2.4 "mulut 0"
  // sudah kedaluwarsa — mulut ada di iso + arena rapat, hanya GL (karakter
  // kotak tanpa wajah) yang memang tidak punya mulut.
  assert.match(isoSrc, /if \(actor\.speaking\)[\s\S]{0,200}openH = \(1\.1 \+ Math\.abs\(Math\.sin\(t \* 9\)\)/);
  assert.doesNotMatch(glSrc, /openH/);
  const s = fresh(4);
  const m = s.members[0];
  m.lastSeen = iso(now - 60000);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m.id);
  const ctrl = new OfficeCanvasController(sim);
  ctrl._cam = { ox: 450, oy: 300, z: 1, yaw: 0.68, pitch: 0.44, persp: 0.62 };
  ctrl._z = 1;
  actor.waypoints = [];
  actor.posture = 'sit';
  actor.typingFresh = false;
  actor.inMeeting = false;
  actor.speaking = true;
  const f1 = fakeCtx();
  ctrl.ctx = f1.ctx;
  ctrl.drawCharacter(actor, false, 1.0);
  assert.ok(f1.calls.some(c => c[0] === 'ellipse' && c[1] === '#9f2d2d'), 'mulut terbuka (elips #9f2d2d) saat speaking');
  actor.speaking = false;
  const f2 = fakeCtx();
  ctrl.ctx = f2.ctx;
  ctrl.drawCharacter(actor, false, 1.0);
  assert.ok(!f2.calls.some(c => c[0] === 'ellipse' && c[1] === '#9f2d2d'), 'tanpa speaking tidak ada mulut terbuka');
});

test('Tahap 2 §6: guard atap GL dipersempit (S-T1-1) — rak §2B + telemetri + layar 85" tampil', () => {
  assert.equal((glSrc.match(/if \(!hideRoof\)/g) || []).length, 1, 'satu guard atap di GL');
  const guardClose = glSrc.indexOf('} // Guard atap hanya');
  const rackIdx = glSrc.indexOf('===== 2B');
  const section3Idx = glSrc.indexOf('===== 3.');
  assert.ok(guardClose > 0 && guardClose < rackIdx, 'guard ditutup SEBELUM §2B');
  const sec2B = glSrc.slice(rackIdx, section3Idx);
  assert.doesNotMatch(sec2B, /hideRoof/, '§2B tidak lagi di dalam guard');
  assert.match(sec2B, /RAK SERVER AI ISTIMEWA/);
  assert.match(sec2B, /Panel Holografik Telemetri/);
  assert.match(sec2B, /Layar Konferensi 85/);
  assert.match(sec2B, /Menara 3D Skyline/, 'skyline (eksterior, bukan atap) ikut tampil');
});

test('Tahap 2 §7: collision — A* tidak menembus halangan, separasi antar-karakter', () => {
  // Halangan solid + pintu terbuka (pola uji arena yang sudah lolos).
  assert.equal(isWalkable(MEETING_TABLE.cx, MEETING_TABLE.cy), false, 'meja konferensi = halangan');
  assert.equal(isWalkable(DESK_SLOTS[0].deskX, DESK_SLOTS[0].deskY), false, 'meja kerja = halangan');
  assert.equal(isWalkable(3.1, 4.6), true, 'pintu direktur terbuka');
  assert.equal(isWalkable(10.2, 4.95), true, 'pintu rapat terbuka');
  const path = computeOfficePath({ x: 2.5, y: 2.6 }, { x: 10.5, y: 1.45 });
  assert.ok(path.length >= 2, 'jalur A* antar-ruangan ada');
  for (const wp of path) {
    assert.equal(isWalkable(wp.x, wp.y), true, `waypoint A* (${wp.x},${wp.y}) tidak boleh menembus halangan`);
  }
  // Separasi: dua karakter berdiri 0,1 apart → didorong ke ≥0,79 (minSep 0,8).
  const { s } = sampleMembers();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const [a, b] = [...sim.actors.values()].filter(x => !x.isOwner);
  assert.equal(isWalkable(6.0, 7.6), true, 'titik uji separasi wajib lantai terbuka');
  for (const x of [a, b]) {
    x.x = 6.0;
    x.y = 7.6;
    x.waypoints = [];
    x.posture = 'stand';
    x.departDelay = 0;
    x.isIdle = false;
    x.working = true;
    x.roamState = 'home';
    x.hidden = false;
    x.exiting = false;
  }
  b.x = 6.1;
  for (let i = 0; i < 40; i++) sim.step(0.05);
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(d >= 0.79, `separasi mendorong ke ≥0,79 (aktual ${d.toFixed(3)})`);
  assert.equal(isWalkable(a.x, a.y), true, 'karakter A tetap di lantai terbuka');
  assert.equal(isWalkable(b.x, b.y), true, 'karakter B tetap di lantai terbuka');
  // Karakter yang sedang berjalan tidak pernah keluar dari sel walkable.
  const sim2 = new OfficeSimulation();
  sim2.syncState(s, computeStudioPulse(s, now), now);
  for (let i = 0; i < 160; i++) sim2.step(0.05);
  for (const actor of sim2.actors.values()) {
    if (actor.waypoints.length) {
      assert.equal(isWalkable(actor.x, actor.y), true, `aktor berjalan di (${actor.x.toFixed(2)},${actor.y.toFixed(2)}) wajib walkable`);
    }
  }
});
