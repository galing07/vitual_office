import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, DESK_SLOTS, MEETING_TABLE, MEETING_SEATS, MEETING_OWNER_SEAT, DIRECTOR_HOME } from '../dist/office-iso.js';
import { WebGLOfficeRenderer, buildCamera3D } from '../dist/office-3d-gl.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const now = Date.parse('2026-12-07T15:15:00+07:00');
const iso = ms => new Date(ms).toISOString();

// ---- fakeGL yang merekam lokasi uniform + pemanggilan uniform3f ----
function recGL() {
  const locs = new Map();
  const u3f = [];
  return {
    locs, u3f,
    gl: new Proxy({}, {
      get(_t, k) {
        if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
        if (k === 'getShaderInfoLog' || k === 'getProgramInfoLog') return () => '';
        if (k === 'getUniformLocation') return (_prog, name) => {
          if (!locs.has(name)) locs.set(name, {});
          return locs.get(name);
        };
        if (k === 'uniform3f') return (...a) => { u3f.push(a); };
        return () => ({}); // getAttribLocation, uniform*, buffer*, enable, clear, ...
      },
    }),
  };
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
function seatActor(sim, actor) {
  actor.waypoints = [];
  actor.posture = 'sit';
  sim.step(0.016);
  return actor;
}
function renderArgs(sim, t, drawCalls) {
  const rec = recGL();
  const glCanvas = { getContext: () => rec.gl, width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  assert.equal(renderer.ready, true, 'renderer siap (shader terkompilasi)');
  renderer.drawPrim = (...a) => { drawCalls.push(a); };
  const cam = buildCamera3D({ targetGx: 8, targetGy: 6, yaw: 0.72, pitch: 0.48, dist: 19.5, fovDeg: 38, width: 920, height: 580 });
  renderer.renderScene({
    sim, cam, amb: { key: 'day' }, dark: false, t,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  });
  return { renderer, rec };
}
const tone = v => v / (v + 0.82) * 1.48; // rumus tone-mapping FRAG_SRC

// ================= 1. Fog: shader =================
test('3D-2 §1: fog di shader — jarak kamera-fragmen, halus, maks 50%, warna kabut = latar', () => {
  assert.match(glSrc, /uniform vec3 uFogCol;/, 'uniform warna kabut ada');
  assert.match(glSrc, /distance\(uEyePos, vWorldPos\)/, 'fog factor dari jarak kamera-fragmen');
  // Kabut diterapkan SESUDAH tone-mapping (baris mix sesudah baris tone-map),
  // supaya warna kabut = latar yang sudah di-tone-map, bukan mentahnya.
  const tm = glSrc.indexOf('finalCol / (finalCol + vec3(0.82)) * 1.48');
  const fog = glSrc.indexOf('mix(finalCol, uFogCol');
  assert.ok(tm > 0 && fog > tm, 'fog mix sesudah tone-mapping');
  const m = glSrc.match(/mix\(finalCol, uFogCol, clamp\(\(distance\(uEyePos, vWorldPos\) - ([\d.]+)\) \/ ([\d.]+), ([\d.]+), ([\d.]+)\)\)/);
  assert.ok(m, 'rumus fog lengkap: clamp((jarak - near) / span, min, maks)');
  assert.equal(Number(m[1]), 16, 'fog mulai 16 unit dari kamera');
  assert.equal(Number(m[2]), 24, 'fog penuh di 16+24 = 40 unit');
  assert.equal(Number(m[4]), 0.5, 'fog maks 50% — ruangan tidak tenggelam');
});

test('3D-2 §1: fog — uniform uFogCol disetel = latar siang sesudah tone-mapping', () => {
  const s = baseStudio();
  const sim = newSim(s);
  const calls = [];
  const { rec } = renderArgs(sim, 1.0, calls);
  assert.ok(rec.locs.has('uFogCol'), 'lokasi uFogCol diminta saat init');
  const fog = rec.u3f.find(a => a[0] === rec.locs.get('uFogCol'));
  assert.ok(fog, 'uniform3f uFogCol dipanggil tiap renderScene');
  // Latar siang '#c6ddd5' -> tone-map per kanal.
  const bg = [0xc6 / 255, 0xdd / 255, 0xd5 / 255];
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(fog[1 + i] - tone(bg[i])) < 0.01,
    `kanal ${i} fog = ${fog[1 + i].toFixed(3)}, harap ${tone(bg[i]).toFixed(3)}`);
});

test('3D-2 §1: fog — mode gelap memakai latar gelap (bukan kabut siang)', () => {
  const s = baseStudio();
  const sim = newSim(s);
  const rec = recGL();
  const glCanvas = { getContext: () => rec.gl, width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  renderer.drawPrim = () => {};
  const cam = buildCamera3D({ width: 920, height: 580 });
  assert.doesNotThrow(() => renderer.renderScene({
    sim, cam, amb: { key: 'night' }, dark: true, t: 1.0,
    hideRoof: false, deskSlots: DESK_SLOTS, meetingTable: MEETING_TABLE,
    meetingSeats: MEETING_SEATS, meetingOwnerSeat: MEETING_OWNER_SEAT, directorHome: DIRECTOR_HOME,
  }), 'renderScene gelap tidak melempar');
  const fog = rec.u3f.find(a => a[0] === rec.locs.get('uFogCol'));
  assert.ok(fog && fog[1] < 0.2 && fog[2] < 0.2 && fog[3] < 0.2,
    'fog gelap redup (<0,2), bukan kabut siang: ' + (fog || []).slice(1).join(','));
});

// ================= 2. Bayangan lembut =================
test('3D-2 §2: bayangan = 3 elips alpha berlapis per karakter, tanpa silinder kontak padat', () => {
  const s = baseStudio();
  const sim = newSim(s);
  const actors = [...sim.actors.values()].filter(a => !a.hidden && a.visible !== false);
  const calls = [];
  renderArgs(sim, 1.0, calls);
  const shadow = calls.filter(c => c[7] === '#0c1814');
  // Silinder kontak lama (tanpa alpha) TIDAK boleh ada lagi.
  assert.ok(shadow.every(c => c[8] && typeof c[8].alpha === 'number'),
    'semua bayangan memakai alpha (bukan padat)');
  assert.equal(shadow.length, actors.length * 3,
    `3 elips x ${actors.length} aktor = ${actors.length * 3}, dapat ${shadow.length}`);
  // Per aktor: jari-jari membesar + alpha mengecil (dalam -> luar).
  for (const a of actors) {
    const mine = shadow.filter(c => Math.abs(c[1] - a.x) < 1e-9 && Math.abs(c[2] - a.y) < 1e-9);
    assert.equal(mine.length, 3, `aktor ${a.id}: 3 elips di posisinya`);
    const rs = mine.map(c => c[4]);
    const as = mine.map(c => c[8].alpha);
    assert.deepEqual(rs, [0.38, 0.54, 0.70], `aktor ${a.id}: jari-jari dalam->luar membesar`);
    assert.deepEqual(as, [0.26, 0.16, 0.10], `aktor ${a.id}: alpha dalam->luar mengecil`);
    assert.ok(mine.every(c => c[3] === 0.034 && Math.abs(c[6] / c[4] - 0.78) < 1e-9),
      `aktor ${a.id}: elips (sz = 0,78 x sx) di y 0,034, di atas lantai`);
  }
});

// ================= 3. Mulut GL =================
test('3D-2 §3: mulut bergerak sin(t*9) saat bicara, diam (garis tipis) saat tidak bicara', () => {
  const s = baseStudio();
  const sim = newSim(s);
  const member = [...sim.actors.values()].find(a => !a.isOwner);
  seatActor(sim, member);
  // Sembunyikan aktor lain supaya 1 panggilan mulut = 1 aktor yang diuji.
  for (const a of sim.actors.values()) if (a !== member) a.hidden = true;
  const mouthAt = t => {
    const calls = [];
    renderArgs(sim, t, calls);
    const mouth = calls.filter(c => c[7] === '#4a1f1a');
    assert.equal(mouth.length, 1, `t=${t}: tepat 1 mulut (aktor tunggal)`);
    return mouth[0];
  };
  // Diam: tinggi konstan 0,014 di dua waktu berbeda.
  member.speaking = false;
  const s1 = mouthAt(1.0), s2 = mouthAt(1.35);
  assert.equal(s1[5], 0.014, 'diam: mulut garis tipis 0,014');
  assert.equal(s2[5], 0.014, 'diam: mulut tetap 0,014 (tanpa gerak)');
  // Bicara: tinggi = 0,014 + |sin(t*9)| * 0,05 — berubah antar waktu.
  // (t=1,0 -> |sin 9|=0,41; t=1,2 -> |sin 10,8|=0,98: beda jelas.)
  member.speaking = true;
  const b1 = mouthAt(1.0), b2 = mouthAt(1.2);
  const exp = t => 0.014 + Math.abs(Math.sin(t * 9)) * 0.05;
  assert.ok(Math.abs(b1[5] - exp(1.0)) < 1e-9, `bicara t=1,0: tinggi ${b1[5]}, harap ${exp(1.0)}`);
  assert.ok(Math.abs(b2[5] - exp(1.2)) < 1e-9, `bicara t=1,2: tinggi ${b2[5]}, harap ${exp(1.2)}`);
  assert.ok(Math.abs(b1[5] - b2[5]) > 0.005, 'bicara: mulut membuka-menutup antar frame');
  // Posisi: kotak di depan wajah (lebar 0,09, dalam 0,03), setinggi kepala duduk.
  assert.equal(b1[0], 'box', 'mulut = kotak kecil');
  assert.equal(b1[4], 0.09, 'lebar mulut 0,09');
  assert.equal(b1[6], 0.03, 'dalam mulut 0,03');
  assert.ok(b1[3] > 1.0 && b1[3] < 1.3, `mulut setinggi wajah duduk, gz=${b1[3]}`);
  // Sinyal bicara yang dipakai = actor.speaking (bukan timer/acak).
  assert.match(glSrc, /const mo = actor\.speaking \? Math\.abs\(Math\.sin\(t \* 9\)\) : 0;/,
    'mulut hanya membaca actor.speaking — sinyal yang sama dengan cincin 3D-1');
});

// ================= 4. Hemat lokasi shader (bukti penghematan) =================
test('3D-2 §4: loop lokasi shader menghasilkan 21 lokasi (20 lama + uFogCol)', () => {
  const rec = recGL();
  const glCanvas = { getContext: () => rec.gl, width: 920, height: 580 };
  const renderer = new WebGLOfficeRenderer(glCanvas);
  assert.equal(renderer.ready, true);
  assert.equal(Object.keys(renderer.loc).length, 21, '21 lokasi shader');
  for (const k of ['aPos', 'aNorm', 'uVP', 'uModel', 'uColor', 'uFogCol', 'uLamp3Col']) {
    assert.ok(renderer.loc[k], 'lokasi ' + k + ' ada');
  }
});

// ================= Anggaran: cap bundle tayang =================
test('3D-2: anggaran bundle tayang (minified total) ≤ cap 797.112', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap)`);
});
