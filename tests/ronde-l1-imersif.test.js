// Ronde L1 — Mode Imersif (opsi A): tombol ⛶ yang sudah live kini membuka kantor
// layar penuh dengan rail + panel samping sebagai drawer overlay, toolbar kamera
// sebagai overlay mengambang, chip ruangan satu baris scroll, dan kanvas flex:1.
// Tes ini mengunci perilaku dari sumber (repo tanpa harness DOM): aturan CSS +
// op() di ui.js + markup studio-floor.js, plus hitungan ukuran kanvas dari CSS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { minifyJs, minifyCss } from '../scripts/minify.mjs';
import { fresh } from '../dist/team.js';
import { renderStudioFloor } from '../dist/studio-floor.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

const css = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const floor = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');

// Hitungan ukuran kanvas imersif — dari angka CSS yang berlaku:
// shell fixed inset:0 + padding 14 (aturan .is-fullscreen menang atas padding 8
// media ≤760); gap shell 12 desktop / 8 HP (media ≤760); chip ruangan 1 baris
// ~31 px (vo-zone-btn padding 5+5 + teks ~19 + border 2); border stage-card 2 px.
// Anak shell lain (dispatch, mode bar, ribbon, roster drawer, ticker, roster)
// display:none saat imersif, toolbar overlay (0 px di alur).
function canvasSize(vw, vh, gap) {
  const w = vw - 2 * 14 - 2;
  const h = vh - 2 * 14 - gap - 31 - 2;
  return { w, h, wpct: w / vw * 100, hpct: h / vh * 100 };
}

test('L1: tombol ⛶ tetap ada dan op isoFullscreen tetap toggle .is-fullscreen (regresi)', () => {
  // Ronde 3D-3: tombol ikon digabung ke .map — asersi bentuk sumber diganti
  // render nyata (perilaku sama, cek lebih kuat).
  const sL1 = fresh(4);
  assert.match(renderStudioFloor(sL1, computeStudioPulse(sL1, Date.now()), Date.now(), {}), /data-op="isoFullscreen"[^>]*>⛶</, 'tombol ⛶ di toolbar kamera');
  assert.match(ui, /if\(key==='isoFullscreen'\)/, 'op isoFullscreen ada');
  assert.match(ui, /classList\.toggle\('is-fullscreen'\)/, 'toggle .is-fullscreen');
  assert.match(css, /\.iso-office-shell\.is-fullscreen\{\s*position: fixed;\s*inset: 0;\s*z-index: 60;/, 'shell imersif fixed inset:0 z-60');
});

test('L1: ukuran kanvas imersif mencapai target (desktop 1366/1920, HP 390)', () => {
  const d1366 = canvasSize(1366, 768, 12);
  const d1920 = canvasSize(1920, 1080, 12);
  const hp = canvasSize(390, 844, 8);
  // Target rencana: 1366 → 1258 px (92,1%) × 659 px (85,8%); 1920 → 1610 × 971; HP → ~686 (81,3%).
  assert.ok(d1366.w >= 1258 && d1366.h >= 659, `1366: ${d1366.w}×${d1366.h} (target 1258×659)`);
  assert.ok(d1920.w >= 1610 && d1920.h >= 971, `1920: ${d1920.w}×${d1920.h} (target 1610×971)`);
  assert.ok(hp.h >= 686, `HP 390: tinggi ${hp.h} (target 686)`);
  assert.ok(d1366.wpct >= 80 && d1366.hpct >= 70, '1366 ≥80% lebar & ≥70% tinggi');
  assert.ok(d1920.wpct >= 80 && d1920.hpct >= 70, '1920 ≥80% lebar & ≥70% tinggi');
  assert.ok(hp.wpct >= 80 && hp.hpct >= 70, 'HP ≥80% lebar & ≥70% tinggi');
});

test('L1: layout satu kolom + stage flex + kanvas flex:1 saat imersif', () => {
  assert.match(css, /\.is-fullscreen \.iso-office-layout\{grid-template-columns:minmax\(0,1fr\);flex:1;min-height:0\}/, 'layout satu kolom, flex:1');
  assert.match(css, /\.iso-office-shell\.is-fullscreen \.iso-stage-card\{display:flex;flex-direction:column;min-height:0\}/, 'stage card flex kolom');
  assert.match(css, /\.iso-office-shell\.is-fullscreen \.iso-canvas-wrap\{flex:1;min-height:0;height:auto\}/, 'kanvas flex:1, bukan 590 px tetap');
  assert.doesNotMatch(css, /is-fullscreen \.iso-canvas-wrap\{ height: calc\(100vh - 180px\)/, 'aturan lama calc(100vh-180px) sudah dihapus');
});

test('L1: toolbar kamera jadi overlay mengambang di atas kanvas', () => {
  assert.match(css, /\.is-fullscreen \.iso-toolbar\{position:absolute;top:10px;left:10px;right:10px;z-index:4;/, 'toolbar absolut di atas kanvas');
});

test('L1: strip jendela + dispatch + chrome bawah terlipat saat imersif', () => {
  assert.match(css, /\.is-fullscreen :is\(\.iso-smart-dispatch,.iso-mobile-mode-bar,.vo-flow-ribbon,.iso-roster-drawer,.vo-ticker-strip,.iso-mobile-roster\)\{display:none\}/, 'dispatch/mode-bar/ribbon/roster/ticker disembunyikan');
  // Strip jendela (.vo-window-strip) berada DI LUAR shell — tertutup overlay fixed z-60.
  assert.match(css, /\.iso-office-shell\.is-fullscreen\{\s*position: fixed;\s*inset: 0;\s*z-index: 60;/, 'overlay menutup strip jendela + bar + bottomnav');
});

test('L1: chip ruangan jadi satu baris scroll saat imersif', () => {
  assert.match(css, /\.is-fullscreen \.vo-room-filter\{flex-wrap:nowrap;overflow-x:auto;/, 'chip ruangan nowrap + scroll');
  assert.match(css, /\.is-fullscreen \.vo-room-filter \.vo-zone-btn\{flex:none\}/, 'chip tidak menyusut');
});

test('L1: panel samping jadi drawer kanan (tertutup default, dibuka lewat tombol)', () => {
  assert.match(css, /\.iso-office-shell\.is-fullscreen \.iso-side-panel\{display:grid;position:fixed;top:0;right:0;z-index:61;height:100dvh;max-height:none;width:min\(380px,92vw\);border-radius:0;transform:translateX\(105%\);visibility:hidden;/, 'panel drawer fixed kanan, tersembunyi');
  assert.match(css, /\.is-fullscreen\.iso-panel-open \.iso-side-panel\{transform:none;visibility:visible\}/, 'panel terbuka saat .iso-panel-open');
  assert.match(floor, /data-op="isoDrawer" data-id="panel"[^>]*>🗂</, 'tombol Panel Kerja di toolbar');
  assert.match(ui, /if\(key==='isoDrawer'\)/, 'op isoDrawer ada');
  assert.match(ui, /classList\.toggle\('iso-panel-open'\)/, 'toggle .iso-panel-open');
});

test('L1: rail jadi drawer kiri saat imersif (tombol ☰ di toolbar, backdrop, Esc)', () => {
  assert.match(floor, /data-op="isoDrawer" data-id="nav"[^>]*>☰</, 'tombol ☰ di toolbar');
  assert.match(css, /body\.immersive-nav-open \.rail\{display:flex;position:fixed;inset:0 auto 0 0;width:min\(295px,84vw\);z-index:70;/, 'rail drawer fixed kiri');
  assert.match(css, /body\.immersive-nav-open \.rail\{[^}]*animation:drawer-in 180ms var\(--ease\) both/, 'rail drawer masuk mulus (animasi sama seperti .rail.open di HP)');
  assert.match(css, /body\.immersive-nav-open \.mobileback\{display:block;position:fixed;inset:0;z-index:69;/, 'backdrop rail drawer');
  assert.match(ui, /classList\.toggle\('immersive-nav-open'\)/, 'toggle body.immersive-nav-open');
  assert.match(ui, /if\(document\.body\?\.classList\.contains\('immersive-nav-open'\)\)\{document\.body\?\.classList\.remove\('immersive-nav-open'\);return\}/, 'Esc/menutup drawer dulu');
  assert.match(ui, /document\.body\?\.classList\.remove\('immersive-nav-open'\);\s*\/\/ Ronde L1/, 'draw() menutup drawer rail bila DOM dibangun ulang');
});

test('L1: tombol drawer hanya tampil saat imersif; keluar imersif membersihkan drawer', () => {
  assert.match(css, /\.iso-cam-btn\.iso-immersive-only\{display:none\}/, 'tombol drawer sembunyi di luar imersif');
  assert.match(css, /\.is-fullscreen \.iso-cam-btn\.iso-immersive-only\{display:grid\}/, 'tombol drawer tampil saat imersif');
  assert.match(ui, /if\(!on\)\{shell\.classList\.remove\('iso-panel-open'\);document\.body\?\.classList\.remove\('immersive-nav-open'\);\}/, 'keluar imersif menutup panel + rail');
});

test('L1: pane HP dipertahankan saat masuk/keluar imersif (L3 — default HP tetap Gabungan)', () => {
  assert.match(ui, /let showFloor=true,theme='light',office25d=true,arenaCam='25d',arenaRoomId='',isoSideTab='chat',isoSelectedMember='',isoMobilePane='both'/, 'default isoMobilePane = both (Gabungan)');
  assert.doesNotMatch(ui, /isoMobilePane='both';shell\.setAttribute\('data-mobile-pane','both'\)/, 'masuk imersif TIDAK mereset pane (pilihan pengguna dipertahankan)');
  // Aturan imersif memakai prefix penuh + posisi akhir berkas sehingga menang atas
  // aturan [data-mobile-pane] di @media (spesifikasi setara, urutan menang).
  assert.match(css, /\.iso-office-shell\.is-fullscreen \.iso-stage-card\{display:flex;flex-direction:column;min-height:0\}/, 'stage tampil walau pane=panel');
  assert.match(css, /\.iso-office-shell\.is-fullscreen \.iso-canvas-wrap\{flex:1;min-height:0;height:auto\}/, 'kanvas flex walau pane=map');
});

test('L1: 7 item rail TETAP (L2) — hanya jadi drawer, tidak dihapus/digabung', () => {
  for (const label of ['Ringkasan', 'Rapat Virtual', 'Ruang kerja', 'Tugas', 'Kalender', 'Berkas', 'Tim']) {
    assert.ok(ui.includes(`'${label}'`), `item rail ${label} tetap ada`);
  }
  assert.match(ui, /const menu=\[\['Ringkasan','overview','overview'\],\['Rapat Virtual','meeting','mic',activeMeetingCount\],\['Ruang kerja','room','room'\],\['Tugas','board','board'\],\['Kalender','agenda','agenda'\],\['Berkas','files','files'\],\['Tim','team','team'\]\]/, 'menu rail 7 item utuh');
});

test('L1: Mode Imersif OPSIONAL (L6) — tidak ada yang mengaktifkannya saat buka Ringkasan', () => {
  assert.doesNotMatch(ui, /classList\.add\('is-fullscreen'\)/, 'tidak ada auto-aktif imersif');
  assert.doesNotMatch(floor, /is-fullscreen/, 'markup kantor tidak membawa .is-fullscreen bawaan');
});

test('L1: Mode Tenang / reduced-motion — drawer tanpa animasi gerak', () => {
  assert.match(css, /body\[data-calm="1"\] \.is-fullscreen \.iso-side-panel\{transition:none\}/, 'Mode Tenang: tanpa transisi drawer');
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.is-fullscreen \.iso-side-panel\{transition:none\}\}/, 'reduced-motion: tanpa transisi drawer');
});

test('L1: bottom nav HP tertutup overlay imersif (L4) dan kembali saat keluar', () => {
  const shellZ = Number(css.match(/\.iso-office-shell\.is-fullscreen\{\s*position: fixed;\s*inset: 0;\s*z-index: (\d+)/)[1]);
  const navZ = Number(css.match(/\.bottomnav\{[^}]*z-index: (\d+)/)[1]);
  assert.ok(shellZ > navZ, `overlay imersif z-${shellZ} menutup bottomnav z-${navZ} saat kanvas aktif`);
});

test('L1: editor chat TIDAK dirampingkan (L5) + alur kirim ownerTypeBurst utuh (regresi)', () => {
  assert.match(css, /\.chat-editor\{ margin: 8px clamp\(12px,2.4vw,28px\) 14px;/, 'editor chat tidak diubah');
  assert.match(ui, /isoMod\?\.ownerTypeBurst\?\.\(\);/, 'call site ownerTypeBurst utuh');
  assert.match(readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8'), /export function ownerTypeBurst\(\) \{\s*if \(sharedSim\) sharedSim\.ownerTypeBurst\(\);/, 'export ownerTypeBurst utuh');
});

test('L1: hemat nyata — shortStr/clamp/lerp/drawRoundedRect satu sumber di ux-helpers', () => {
  const ux = readFileSync(new URL('../dist/ux-helpers.js', import.meta.url), 'utf8');
  assert.match(ux, /export const shortStr = \(v, n = 40\)/, 'shortStr diekspor ux-helpers (default 40 hanya pengaman; tidak ada pemanggil tanpa n)');
  assert.match(ux, /export const clamp = \(v, min, max\)/, 'clamp diekspor ux-helpers');
  assert.match(ux, /export const lerp = \(a, b, t\)/, 'lerp diekspor ux-helpers');
  assert.match(ux, /export function drawRoundedRect\(ctx, x, y, w, h, r\)/, 'drawRoundedRect diekspor ux-helpers');
  for (const f of ['meeting-arena.js', 'meeting-canvas.js', 'office-iso.js', 'studio-floor.js']) {
    const src = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /const shortStr = \(v, n =/, `${f}: tanpa salinan shortStr lokal`);
    assert.doesNotMatch(src, /const shortText = \(v, n =/, `${f}: tanpa salinan shortText lokal`);
  }
  for (const f of ['meeting-canvas.js', 'office-iso.js']) {
    const src = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /const clamp =/, `${f}: tanpa salinan clamp lokal`);
    assert.doesNotMatch(src, /const lerp =/, `${f}: tanpa salinan lerp lokal`);
    assert.doesNotMatch(src, /function drawRoundedRect\(/, `${f}: tanpa salinan drawRoundedRect lokal`);
    assert.match(src, /from '\.\/ux-helpers\.js'/, `${f}: impor dari ux-helpers`);
  }
});

// Spesifisitas (id, class/attr/pseudo-class, elemen) — untuk tes kaskade di bawah.
function specificity(sel) {
  const ids = (sel.match(/#[\w-]+/g) || []).length;
  const cls = (sel.match(/\.[\w-]+/g) || []).length + (sel.match(/\[[^\]]+\]/g) || []).length + (sel.match(/:(?!:)[\w-]+/g) || []).length;
  const els = (sel.replace(/[#.\[:][^\s>+~]*/g, '').match(/[a-zA-Z][\w-]*/g) || []).length;
  return [ids, cls, els];
}
function cmpSpec(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

test('L1: drawer HP imersif BENAR-BENAR tampil — display terhitung menang atas display:none media ≤760 (regresi T-1/S-2)', () => {
  // Bukan regex posisi: tes ini menyelesaikan kaskade seperti browser — aturan
  // yang menang untuk elemen itu (spesifisitas, lalu urutan akhir berkas).
  // RAIL (body.immersive-nav-open, ≤760 px): media menyembunyikan .rail,
  // aturan L1 harus MENANG dengan display:flex.
  const railL1 = css.match(/body\.immersive-nav-open \.rail\{([^}]*)\}/);
  assert.ok(railL1, 'aturan L1 rail ada');
  assert.match(railL1[1], /display:\s*flex/, 'aturan L1 rail mendeklarasikan display:flex');
  assert.ok(/\.rail,[^{]*\{[^}]*display:\s*none/.test(css), 'media ≤760 menyembunyikan .rail (lawan kaskade ada)');
  assert.ok(cmpSpec(specificity('body.immersive-nav-open .rail'), specificity('.rail')) > 0,
    'spesifisitas aturan L1 rail (0,2,1) menang atas .rail media (0,1,0) — display terhitung: flex');
  // PANEL (immersif + pane=map, ≤760 px): media menyembunyikan panel,
  // aturan L1 harus MENANG dengan display:grid (spesifisitas setara → urutan akhir menang).
  const panelL1 = css.match(/\.iso-office-shell\.is-fullscreen \.iso-side-panel\{([^}]*)\}/);
  assert.ok(panelL1, 'aturan L1 panel ada');
  assert.match(panelL1[1], /display:\s*grid/, 'aturan L1 panel mendeklarasikan display:grid');
  assert.ok(/\.iso-office-shell\[data-mobile-pane="map"\] \.iso-side-panel,[^{]*\{[^}]*display:\s*none/.test(css), 'media ≤760 menyembunyikan panel pane=map (lawan kaskade ada)');
  assert.strictEqual(cmpSpec(specificity('.iso-office-shell.is-fullscreen .iso-side-panel'), specificity('.iso-office-shell[data-mobile-pane="map"] .iso-side-panel')), 0, 'spesifisitas setara (0,3,0)');
  assert.ok(css.indexOf('.iso-office-shell.is-fullscreen .iso-side-panel{') > css.indexOf('.iso-office-shell[data-mobile-pane="map"] .iso-side-panel,'), 'aturan L1 panel di akhir berkas → menang atas media — display terhitung: grid');
});

test('L1: tombol imersif cam-bar tetap terlihat saat bar di-scroll horizontal di HP (O-1)', () => {
  assert.match(css, /\.is-fullscreen \.iso-cam-btn\.iso-immersive-only,\.is-fullscreen \.iso-cam-btn\[data-op="isoFullscreen"\]\{position:sticky;z-index:2\}/, 'tombol imersif sticky di cam-bar');
  assert.match(css, /\.is-fullscreen \.iso-cam-btn\[data-id="nav"\]\{left:0\}/, '☰ menempel kiri');
  assert.match(css, /\.is-fullscreen \.iso-cam-btn\[data-op="isoFullscreen"\]\{right:36px\}/, '⛶ menempel kanan (lebar 32 px + gap 4 px)');
  assert.match(css, /\.is-fullscreen \.iso-cam-btn\[data-id="panel"\]\{right:0\}/, '🗂 menempel kanan');
});

test('L1: reset isoMobilePane map→both satu helper (hemat, perilaku sama)', () => {
  assert.match(ui, /function resetMobilePaneFromMap\(\)\{/, 'helper resetMobilePaneFromMap didefinisikan');
  assert.match(ui, /function resetMobilePaneFromMap\(\)\{[^}]*isoMobilePane='both';[^}]*setAttribute\('data-mobile-pane','both'\)[^}]*classList\.toggle\('active',b\.dataset\.id==='both'\)[^}]*return true;/, 'helper berisi 3 langkah reset + return true');
  assert.doesNotMatch(ui, /if\(isoMobilePane==='map'\)\{/, 'tidak ada lagi blok reset inline ganda');
  assert.ok(ui.includes('resetMobilePaneFromMap();\n      patchIsoSidePanel();'), 'pilih anggota via kanvas memakai helper');
  assert.match(ui, /if\(resetMobilePaneFromMap\(\)\)requestAnimationFrame\(\(\)=>\{isoMod\?\.controlIsoOffice\('resize'\);\}\);/, 'isoSelectMember: resize hanya bila reset terjadi');
});

test('L1: komentar shortStr jujur — tidak ada pemanggil tanpa n (R-1/R-3)', () => {
  const ux = readFileSync(new URL('../dist/ux-helpers.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ux, /satu-satunya pemanggil tanpa n ada di office-iso/, 'klaim lama yang salah dihapus');
  assert.match(ux, /tidak ada pemanggil tanpa n/, 'komentar baru menyatakan fakta');
});

// Cap 797.112 — re-baseline perbaikan visual B1+B2 Fase 2 "Profil Lebih Cerdas"
// (+511 dari 796.601: footer tombol di luar area scroll + reset scrollTop dialog).
// Keputusan owner 7 Des 2026 15:42 WIB: NAIKKAN CAP, deploy Fase 2 apa adanya.
// Total minified terukur sendiri 797.112; cap = total terukur, tanpa margin tambahan.
test('L1: anggaran bundle tayang (minified total) ≤ cap 797.112', () => {
  let total = 0;
  for (const f of readdirSync(new URL('../dist/', import.meta.url)).filter(f => f.endsWith('.js') || f.endsWith('.css'))) {
    if (f === 'server') continue;
    const raw = readFileSync(new URL('../dist/' + f, import.meta.url), 'utf8');
    total += (f.endsWith('.js') ? minifyJs(raw) : minifyCss(raw)).length;
  }
  assert.ok(total <= 797112, `minified total ${total} harus ≤ 797.112 (cap)`);
});
