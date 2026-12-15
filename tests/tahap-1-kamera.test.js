import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAMERA_PRESETS, OfficeSimulation, OfficeCanvasController } from '../dist/office-iso.js';
import { fresh } from '../dist/team.js';
import { renderStudioFloor } from '../dist/studio-floor.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const glSrc = readFileSync(new URL('../dist/office-3d-gl.js', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');

// Kanvas palsu: cukup untuk pointer/wheel (tanpa DOM/browser).
function fakeCanvas() {
  return {
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture() {},
    closest: () => null,
    classList: { toggle() {}, add() {}, remove() {} },
    isConnected: true,
  };
}
function makeCtrl() {
  const sim = new OfficeSimulation();
  const ctrl = new OfficeCanvasController(sim);
  ctrl.canvas = fakeCanvas();
  return ctrl;
}

test('Tahap 1 §1.1: yaw 2D bebas 360° — rotateYaw + seret melewati batas lama 0.18/1.38', () => {
  const ctrl = makeCtrl();
  ctrl.rotateYaw(-2.0);
  assert.ok(ctrl.targetYaw < 0.18, 'rotateYaw kiri melewati 0.18 (aktual ' + ctrl.targetYaw.toFixed(3) + ')');
  ctrl.rotateYaw(4.0);
  assert.ok(ctrl.targetYaw > 1.38, 'rotateYaw kanan melewati 1.38 (aktual ' + ctrl.targetYaw.toFixed(3) + ')');
  // Seret orbit 2D (klik-kanan, tanpa GL): yaw tanpa clamp.
  const down = { pointerType: 'mouse', button: 2, pointerId: 1, clientX: 100, clientY: 100 };
  ctrl.onPointerDown(down);
  assert.equal(ctrl.orbiting, true, 'klik-kanan = mode orbit');
  ctrl.onPointerMove({ pointerType: 'mouse', pointerId: 1, clientX: 600, clientY: 100 });
  assert.ok(ctrl.yaw < 0.18, 'seret +500px: yaw ' + ctrl.yaw.toFixed(3) + ' < 0.18 (dulu di-clamp)');
  assert.equal(ctrl.targetYaw, ctrl.yaw, 'targetYaw mengikuti yaw seret');
  ctrl.onPointerUp({ pointerType: 'mouse', pointerId: 1, clientX: 600, clientY: 100 });
  ctrl.onPointerDown({ pointerType: 'mouse', button: 2, pointerId: 2, clientX: 100, clientY: 100 });
  ctrl.onPointerMove({ pointerType: 'mouse', pointerId: 2, clientX: -600, clientY: 100 });
  assert.ok(ctrl.yaw > 1.38, 'seret -700px: yaw ' + ctrl.yaw.toFixed(3) + ' > 1.38 (dulu di-clamp)');
  // Auto-orbit 2D: osilasi lama hilang (putar kontinu seperti GL).
  assert.doesNotMatch(isoSrc, /0\.76 \+ Math\.sin/, 'osilasi yaw 0.76±0.28 tidak ada lagi');
  assert.match(isoSrc, /targetYaw \+= dt \* 0\.24/, 'auto-orbit memakai putar kontinu');
});

test('Tahap 1 §1.2: preset top = 90° (pitch 1.5708) dan tidak ada clamp pitch ≤1.38', () => {
  assert.equal(CAMERA_PRESETS.top.pitch, 1.5708, 'preset top pitch = 1.5708 rad (90°)');
  const ctrl = makeCtrl();
  ctrl.setCameraMode('top');
  assert.equal(ctrl.targetPitch, 1.5708, 'setCameraMode(top) → targetPitch 1.5708');
  ctrl.pitch = 1.5708;
  assert.equal(ctrl.currentWebGLCamera().pitch, 1.5708, 'kamera GL tidak lagi menjepit pitch ke 1.38');
  // Seret vertikal 2D bisa mencapai 1.5708 (clamp lama maks 1.28).
  ctrl.onPointerDown({ pointerType: 'mouse', button: 2, pointerId: 1, clientX: 100, clientY: 100 });
  ctrl.onPointerMove({ pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 500 });
  assert.equal(ctrl.pitch, 1.5708, 'seret vertikal 2D mencapai pitch 1.5708');
  assert.doesNotMatch(isoSrc, /clamp\(this\.pitch, 0\.22, 1\.38\)/, 'clamp pitch GL 1.38 hilang');
  assert.doesNotMatch(isoSrc, /0\.18, 1\.38/, 'clamp yaw 2D 0.18–1.38 hilang');
});

test('Tahap 1 §1.3: wheel zoom tanpa Ctrl, dalam clamp 0.62–2.25, preventDefault', () => {
  const ctrl = makeCtrl();
  let prevented = 0;
  const wheel = deltaY => ctrl.onWheel({ deltaY, preventDefault: () => { prevented++; } });
  const approx = (a, b) => Math.abs(a - b) < 1e-9;
  assert.equal(ctrl.targetZoom, 1.08, 'zoom awal preset cinematic3d');
  wheel(120);
  assert.ok(approx(ctrl.targetZoom, 0.96), 'wheel bawah tanpa Ctrl: zoom 1.08 → 0.96 (aktual ' + ctrl.targetZoom + ')');
  wheel(-120);
  assert.ok(approx(ctrl.targetZoom, 1.08), 'wheel atas tanpa Ctrl: zoom kembali 1.08 (aktual ' + ctrl.targetZoom + ')');
  assert.equal(prevented, 2, 'preventDefault dipanggil (halaman tidak ikut scroll)');
  ctrl.setZoom(2.25);
  wheel(-120);
  assert.equal(ctrl.targetZoom, 2.25, 'zoom tidak melewati maks 2.25');
  ctrl.setZoom(0.62);
  wheel(120);
  assert.equal(ctrl.targetZoom, 0.62, 'zoom tidak melewati min 0.62');
  assert.doesNotMatch(isoSrc, /if \(!e\.ctrlKey && !e\.metaKey\) return/, 'gerbang Ctrl/Cmd di onWheel hilang');
});

test('Tahap 1 §1.4: toggle atap/dinding — flag + guard render 2D & GL + tombol', () => {
  const ctrl = makeCtrl();
  assert.equal(ctrl.hideRoof, false, 'default: atap/dinding TAMPIL (perilaku lama)');
  assert.equal(ctrl.toggleRoof(), true, 'toggle → sembunyi');
  assert.equal(ctrl.hideRoof, true, 'flag hideRoof true');
  assert.equal(ctrl._staticKey, '', 'cache statis diinvalidasi agar render bangun ulang tanpa dinding');
  assert.equal(ctrl.toggleRoof(), false, 'toggle lagi → tampil');
  assert.equal(ctrl.toggleRoof(true), true, 'toggleRoof(true) paksa sembunyi');
  assert.equal(ctrl.toggleRoof(false), false, 'toggleRoof(false) paksa tampil');
  assert.match(isoSrc, /if \(!this\.hideRoof\) \{\s*this\.drawBackWalls/, 'render 2D melewati drawBackWalls bila hideRoof');
  assert.match(isoSrc, /this\.drawCeilingArchitecture\(dark, amb, t\);/, 'drawCeilingArchitecture tetap dipanggil bila tampil');
  assert.match(isoSrc, /hideRoof: this\.hideRoof,/, 'flag diteruskan ke renderScene GL');
  assert.match(glSrc, /renderScene\(\{[^}]*hideRoof/, 'renderScene GL menerima hideRoof');
  assert.match(glSrc, /if \(!hideRoof\) \{/, 'seksi dinding/atap GL dilewati bila hideRoof');
  // Ronde 3D-3: tombol orbit digabung ke .map — asersi bentuk sumber diganti
  // render nyata (perilaku sama, cek lebih kuat).
  const sRoof = fresh(4);
  assert.match(renderStudioFloor(sRoof, computeStudioPulse(sRoof, Date.now()), Date.now(), {}), /data-op="isoToggleRoof"/, 'tombol toggle ada di bilah kontrol kamera');
  assert.match(floorSrc, /opts\.hideRoof \? 'active' : ''/, 'tombol menandai keadaan aktif');
  assert.match(uiSrc, /isoToggleRoof/, 'ui.js menangani op isoToggleRoof');
  assert.match(uiSrc, /hideRoof:isoRoofHidden/, 'ui.js meneruskan state ke renderStudioFloor');
  assert.match(uiSrc, /isoCtl\('toggleRoof'\)/, 'ui.js memanggil controlIsoOffice toggleRoof');
  assert.match(isoSrc, /'toggleRoof'\) out = sharedCtrl\.toggleRoof/, 'controlIsoOffice meneruskan toggleRoof');
});

test('Tahap 1 §1.6: _flyToTargets() mati sudah dihapus total', () => {
  const ctrl = makeCtrl();
  assert.equal(typeof ctrl._flyToTargets, 'undefined', 'metode _flyToTargets tidak ada lagi');
  assert.doesNotMatch(isoSrc, /_flyToTargets/, 'tidak ada definisi/pemanggil _flyToTargets di office-iso.js');
  assert.doesNotMatch(isoSrc, /this\._fly\b/, 'tidak ada this._fly tersisa di office-iso.js');
  assert.equal(typeof ctrl.flyToMeeting, 'function', 'flyToMeeting (potong langsung, Q8) tetap ada');
});

test('Tahap 1 §1.7: gesture mobile tetap jalan — pinch, seret 1-jari, swipe vertikal', () => {
  const ctrl = makeCtrl();
  // Handler pointer/wheel tetap terdaftar.
  for (const ev of ["on(canvas, 'pointerdown'", "on(canvas, 'pointermove'", "on(canvas, 'pointerup'", "on(canvas, 'wheel'"]) {
    assert.ok(isoSrc.includes(ev), 'handler terdaftar: ' + ev);
  }
  // Pinch 2-jari: buka → zoom naik; tutup → zoom turun sampai clamp.
  ctrl.onPointerDown({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 100 });
  ctrl.onPointerDown({ pointerType: 'touch', pointerId: 2, clientX: 200, clientY: 100 });
  ctrl.onPointerMove({ pointerType: 'touch', pointerId: 2, clientX: 300, clientY: 100 });
  assert.ok(Math.abs(ctrl.targetZoom - 2.16) < 1e-9, 'pinch buka 100→200px: zoom 1.08 → 2.16 (aktual ' + ctrl.targetZoom + ')');
  ctrl.onPointerMove({ pointerType: 'touch', pointerId: 2, clientX: 150, clientY: 100 });
  assert.equal(ctrl.targetZoom, 0.62, 'pinch tutup 100→50px: zoom dijepit min 0.62');
  ctrl.onPointerUp({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 100 });
  ctrl.onPointerUp({ pointerType: 'touch', pointerId: 2, clientX: 150, clientY: 100 });
  // Swipe vertikal HP non-fullscreen → lepas seret, halaman boleh scroll.
  const ctrl2 = makeCtrl();
  ctrl2.onPointerDown({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 100 });
  assert.equal(ctrl2.dragging, true, 'sentuh 1-jari mulai seret');
  ctrl2.onPointerMove({ pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 130 });
  assert.equal(ctrl2.dragging, false, 'swipe vertikal non-fullscreen melepas seret (scroll halaman)');
});
