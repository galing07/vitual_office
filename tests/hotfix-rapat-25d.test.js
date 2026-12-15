import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';

const studioCss = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
const arenaSrc = readFileSync(new URL('../dist/meeting-arena.js', import.meta.url), 'utf8');

// Regresi: layout Ruang Rapat 2.5D berantakan di desktop (keluhan owner 7 Des
// 2026 14:26 WIB, "masih berantakan juga"). Akar: dua aturan transform kamera
// 2.5D — `.arena-viewport.cam-25d .arena-floor-plane{ transform: rotateX(24deg) }`
// (studio.css:121) dan `.arena-viewport.cam-25d .arena-seat{ transform:
// translate(-50%,-50%) rotateX(-22deg) }` (:167), spesifisitas 0,3,0 dan muncul
// belakangan — menang atas `transform:none` dock (:61/:82, 0,3,0). Chip flex
// in-flow digeser visual -50%/-50% (kiri 54–69 px, atas 23–27 px) sementara
// flex mencadangkan kotak tanpa transform: 7 pasangan bertumpuk di 1366×768
// (tombol "Mulai Rapat Sekarang" × chip "Anda Pemimpin" 598,8 px²; anggota lain
// × holo-core 1.686,4 px²), chip peserta terpotong 54 px di tepi kiri kartu.
// HP 390 px bersih karena media query ≤760 px (:722) menetralkan keduanya.
// Diagnosis + angka: diagnosis-rapat-25d/01-DIAGNOSIS-RAPAT-25D.md.
// Perbaikan: penetral dock 0,4,0 sesudah :167, HANYA di studio.css. Verifikasi
// visual (bukan tes node ini): harness CDP diagnosis-rapat-25d — overlaps []
// dan outsideStage [] di 1366/1600 standby+live, tetap 0 di 390.

const CAM_FLOOR = '.arena-viewport.cam-25d .arena-floor-plane{ transform: rotateX(24deg); }';
const CAM_SEAT = '.arena-viewport.cam-25d .arena-seat{ transform: translate(-50%, -50%) rotateX(-22deg); }';
const NEUTRAL = '.arena-viewport.arena-dock.cam-25d .arena-floor-plane, .arena-viewport.arena-dock.cam-25d .arena-seat{ transform: none; }';

test('Hotfix rapat-25d: penetral dock ada, mencakup floor-plane + seat, selektor 0,4,0', () => {
  assert.ok(studioCss.includes(NEUTRAL), 'aturan penetral dock (floor-plane + seat) ada di studio.css');
  assert.equal(studioCss.split(NEUTRAL).length - 1, 1, 'penetral dock tepat 1 kemunculan (tanpa duplikat)');
});

test('Hotfix rapat-25d: penetral dock sesudah KEDUA aturan kamera (menang urutan + spesifisitas)', () => {
  const iFloor = studioCss.indexOf(CAM_FLOOR);
  const iSeat = studioCss.indexOf(CAM_SEAT);
  const iNeutral = studioCss.indexOf(NEUTRAL);
  assert.ok(iFloor > -1, 'aturan kamera floor-plane (:121) masih ada');
  assert.ok(iSeat > -1, 'aturan kamera seat (:167) masih ada');
  assert.ok(iNeutral > iFloor, 'penetral sesudah aturan kamera floor-plane');
  assert.ok(iNeutral > iSeat, 'penetral sesudah aturan kamera seat');
});

test('Hotfix rapat-25d: aturan kamera 2.5D TIDAK dihapus (varian absolut non-dock membutuhkannya)', () => {
  assert.ok(studioCss.includes(CAM_FLOOR), 'rotateX(24deg) floor-plane non-dock tetap ada');
  assert.ok(studioCss.includes(CAM_SEAT), 'translate(-50%,-50%) rotateX(-22deg) seat non-dock tetap ada');
  assert.ok(studioCss.includes('.arena-viewport.arena-dock .arena-floor-plane'), 'aturan dock floor-plane (:61) tetap ada');
  assert.ok(studioCss.includes('.arena-viewport.arena-dock .arena-seat'), 'aturan dock seat (:82) tetap ada');
  assert.ok(
    studioCss.includes('.arena-viewport.cam-25d .arena-floor-plane, .arena-viewport.cam-25d .arena-seat{ transform: none; }'),
    'penetral HP ≤760 px (:722) tetap ada',
  );
});

test('Hotfix rapat-25d: bentuk minified penetral ada (yang benar-benar tayang)', () => {
  const min = minifyCss(studioCss);
  assert.ok(
    min.includes('.arena-viewport.arena-dock.cam-25d .arena-floor-plane,.arena-viewport.arena-dock.cam-25d .arena-seat{transform:none}'),
    'minified CSS memuat penetral dock',
  );
});

test('Hotfix rapat-25d: meeting-arena.js tidak diubah (markup dock + cam tetap 2 situs)', () => {
  const sites = arenaSrc.split('<div class="arena-viewport arena-dock cam-${cam}">').length - 1;
  assert.equal(sites, 2, 'markup arena-viewport arena-dock cam-${cam} tetap di standby + live');
});

// Cap 797.112 — re-baseline perbaikan visual B1+B2 Fase 2 "Profil Lebih Cerdas"
// (+511 dari 796.601: footer tombol di luar area scroll + reset scrollTop dialog).
// Keputusan owner 7 Des 2026 15:42 WIB: NAIKKAN CAP, deploy Fase 2 apa adanya.
// Total minified terukur sendiri 797.112; cap = total terukur, tanpa margin tambahan.
test('Hotfix rapat-25d: anggaran bundle tayang (minified total) tetap ≤ cap 797.112', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap bundle tayang)`);
});
