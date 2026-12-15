import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as isoNs from '../dist/office-iso.js';
import { OfficeSimulation, getSharedOfficeSimulation, ownerTypeBurst } from '../dist/office-iso.js';

const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');

// Regresi: ui.js:2377 memanggil isoMod?.ownerTypeBurst() seolah export modul,
// padahal ownerTypeBurst hanya metode class OfficeSimulation — TypeError tiap
// kirim pesan (iso termuat), drafts.delete + draw() akhir tidak jalan, draf
// tertinggal di composer + toast error. Hidup sejak Gelombang A deploy
// Tahap 2 (main 04500b8e, 7 Des 2026 10:47 WIB): di 8ef9655d 0 kemunculan,
// di 04500b8e metode class saja (office-iso.js:606) + call site (ui.js:2369),
// TIDAK PERNAH jadi export modul.

test('Hotfix owner-burst: export ownerTypeBurst ada dan mendelegasikan ke sim bersama', () => {
  assert.equal(typeof ownerTypeBurst, 'function', 'ownerTypeBurst adalah export modul office-iso.js');
  assert.equal(typeof isoNs.ownerTypeBurst, 'function', 'namespace import() memuat ownerTypeBurst');
  assert.equal(typeof OfficeSimulation.prototype.ownerTypeBurst, 'function', 'metode class tetap ada sebagai target delegasi');
  const sim = getSharedOfficeSimulation();
  sim.time = 5;
  ownerTypeBurst();
  const owner = sim.actors.get('owner');
  assert.equal(owner.typingFresh, true, 'burst menyalakan typingFresh direktur');
  assert.equal(owner.typeBurstUntil, 5.5, 'burst 0,5 dtk dari sim.time');
  assert.equal(owner.typeClock, 0, 'typeClock direset');
  assert.equal(owner.typeChars, 0, 'typeChars direset');
});

test('Hotfix owner-burst: no-op aman sebelum sim dibuat (modul segar, sharedSim null)', async () => {
  const fresh = await import('../dist/office-iso.js?hotfix-owner-burst-fresh=1');
  assert.equal(typeof fresh.ownerTypeBurst, 'function', 'modul segar tetap mengekspor ownerTypeBurst');
  assert.doesNotThrow(() => fresh.ownerTypeBurst(), 'burst sebelum mount tidak throw dan tidak membangun sim');
});

test('Hotfix owner-burst: alur kirim pesan — burst jalan, draf tetap terhapus, tanpa throw', () => {
  // Namespace modul nyata seperti hasil loadIso() di ui.js.
  const sim = getSharedOfficeSimulation();
  sim.time = 7;
  const drafts = new Map([['studio', { body: 'halo' }]]);
  // Baris yang sama dengan ui.js:2377, tepat sesudah mutate({type:'message'}) berhasil.
  isoNs?.ownerTypeBurst?.();
  assert.equal(sim.actors.get('owner').typeBurstUntil, 7.5, 'burst jalan pada namespace nyata');
  if (drafts.get('studio')) { drafts.delete('studio'); }
  assert.equal(drafts.has('studio'), false, 'draf terhapus sesudah burst');
  // Namespace lama tanpa export (keadaan sebelum perbaikan): tetap tidak
  // throw dan draf tetap terhapus berkat ?.() di call site.
  const legacyNs = {};
  const drafts2 = new Map([['studio', { body: 'halo' }]]);
  assert.doesNotThrow(() => { legacyNs?.ownerTypeBurst?.(); }, 'call site defensif: metode hilang pun tidak throw');
  if (drafts2.get('studio')) { drafts2.delete('studio'); }
  assert.equal(drafts2.has('studio'), false, 'draf tetap terhapus walau burst tidak ada');
});

test('Hotfix owner-burst: call site ui.js memakai ?.() defensif', () => {
  assert.match(uiSrc, /isoMod\?\.ownerTypeBurst\?\./, 'ui.js memanggil isoMod?.ownerTypeBurst?.()');
  assert.doesNotMatch(uiSrc, /isoMod\?\.ownerTypeBurst\(\);/, 'tidak ada lagi pemanggilan tanpa ?.() pada metodenya');
});

test('Hotfix owner-burst: kunci audit — semua pemanggilan isoMod/floorMod/arenaMod/boardroomMod di ui.js merujuk export modul yang ada', () => {
  function exportsOf(rel) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    return new Set([...src.matchAll(/export (?:function|const|class) ([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
  }
  const mods = {
    isoMod: exportsOf('../dist/office-iso.js'),
    floorMod: exportsOf('../dist/studio-floor.js'),
    arenaMod: exportsOf('../dist/meeting-arena.js'),
    boardroomMod: exportsOf('../dist/meeting-canvas.js'),
  };
  // Pola yang sama dengan pola bermasalah: metode class yang dipanggil seolah export.
  const calls = [...uiSrc.matchAll(/(isoMod|floorMod|arenaMod|boardroomMod)\?*\.\??([A-Za-z_$][\w$]*)(?:\?\.)?\(/g)];
  assert.ok(calls.length >= 10, `ditemukan ${calls.length} call site modul di ui.js`);
  const missing = calls.filter(([, mod, name]) => !mods[mod].has(name));
  assert.deepEqual(missing.map(m => `${m[1]}.${m[2]}`), [], 'tidak ada call site yang merujuk nama bukan-export');
  // Jalur isoCtl (ui.js:66) memakai variabel m — pastikan aksinya juga export.
  assert.ok(mods.isoMod.has('controlIsoOffice'), 'isoCtl meneruskan ke controlIsoOffice yang diekspor');
  // Daftar call site yang diperiksa (beku sebagai dokumentasi audit).
  const seen = [...new Set(calls.map(([, mod, name]) => `${mod}.${name}`))].sort();
  assert.deepEqual(seen, [
    'arenaMod.renderMeetingArena',
    'boardroomMod.mountMeetingBoardroom',
    'boardroomMod.syncMeetingBoardroom',
    'boardroomMod.unmountMeetingBoardroom',
    'floorMod.renderIsoSidePanel',
    'floorMod.renderLiveTicker',
    'floorMod.renderStudioFloor',
    'isoMod.controlIsoOffice',
    'isoMod.flyIsoFromMeeting',
    'isoMod.flyIsoToMeeting',
    'isoMod.mountIsoOffice',
    'isoMod.ownerTypeBurst',
    'isoMod.syncIsoOffice',
    'isoMod.unmountIsoOffice',
  ], 'daftar call site lengkap — tambah baris ini bila ada call site baru');
});

test('Hotfix owner-burst: getState mati dihapus — 0 pemanggil, controlIsoOffice tanpa cabang getState', () => {
  assert.doesNotMatch(isoSrc, /action === 'getState'/, 'cabang getState dihapus dari controlIsoOffice');
  assert.doesNotMatch(isoSrc, /getActivitySummary/, 'getActivitySummary() (satu-satunya pemanggil = getState) dihapus');
  assert.doesNotMatch(isoSrc, /activitySummary/, 'tidak ada sisa activitySummary di office-iso.js');
  // Semua aksi controlIsoOffice yang tersisa punya pemanggil via isoCtl di ui.js.
  for (const a of ['zoomIn', 'zoomOut', 'rotateLeft', 'rotateRight', 'toggleAutoOrbit', 'setCalm', 'setQuality', 'toggleFollow', 'toggleRoof', 'toggleDragOrbit', 'setAmbiance', 'setCamera', 'fitAll', 'reset', 'resize', 'focusZone', 'selectMember']) {
    assert.match(isoSrc, new RegExp(`action === '${a}'`), `aksi ${a} tetap ada`);
  }
});
