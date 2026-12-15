// Tes Fase 2 web (Ruang Muse 3.9): kejujuran label, karakter per pegawai,
// code-split, font self-host, iso hemat, minify.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {computeStudioPulse, waitingStatus, officeAmbiance, QUICK_MEETING_PRESETS, presenceTier, extractMentions, buildNudgeMessage, nudgeRoomId} from '../dist/ux-helpers.js';
import {renderCharacterAvatar, personCharacterKey, personCharacterSvg} from '../dist/avatars.js';
import {renderStudioFloor, officeAmbiance as officeAmbianceFloor} from '../dist/studio-floor.js';
import {QUICK_MEETING_PRESETS as quickFromArena} from '../dist/meeting-arena.js';
import {minifyJs, minifyCss} from '../scripts/minify.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T21:28:00+07:00');
const iso = mins => new Date(NOW - mins * 60000).toISOString();

function fixture() {
  return {
    name: 'Ruang Muse',
    members: [
      {id: 'raka', name: 'Raka', nickname: 'Raka', role: 'Security Engineer', active: true, lastSeen: iso(9)},
      {id: 'alya', name: 'Alya', nickname: 'Alya', role: 'Konten & Marketing', active: true, lastSeen: iso(30)},
      {id: 'bima', name: 'Bima', nickname: 'Bima', role: 'Website & Infrastruktur', active: true, lastSeen: iso(1)},
      {id: 'nara', name: 'Koordinator Nara', nickname: 'Koordinator Nara', role: 'Asisten CEO', active: true, lastSeen: iso(0)},
    ],
    rooms: [{id: 'rapat', name: 'Ruang Rapat Utama', members: ['raka', 'alya', 'bima']}],
    messages: [
      {id: 1, room: 'rapat', actor: 'owner', kind: 'chat', body: '@alya mana draf posternya?', at: iso(68)},
    ],
    tasks: [],
    meetings: [],
  };
}

test('J-4: activeCount hanya tier Aktif <10 mnt; connectedCount tetap <1 jam', () => {
  const pulse = computeStudioPulse(fixture(), NOW);
  assert.equal(pulse.activeCount, 3, 'Raka 9 mnt + Bima 1 mnt + Nara baru saja');
  assert.equal(pulse.connectedCount, 4, 'ditambah Alya 30 mnt (recent)');
});

test('R-5: status penantian jujur dari @mention yang belum dibalas', () => {
  const s = fixture();
  const w = waitingStatus(s, 'rapat', NOW);
  assert.equal(w.length, 1);
  assert.equal(w[0].id, 'alya');
  assert.equal(w[0].waitMs, 68 * 60000);
  assert.match(w[0].text, /^diterima server · menunggu Alya · /);
  // Sesudah Alya membalas di grup yang sama, penantian hilang.
  s.messages.push({id: 2, room: 'rapat', actor: 'alya', kind: 'chat', body: 'ini drafnya', at: iso(5)});
  assert.deepEqual(waitingStatus(s, 'rapat', NOW), []);
  // Ruangan lain / tanpa mention: tidak ada penantian.
  assert.deepEqual(waitingStatus(s, 'lain', NOW), []);
});

test('Karakter per pegawai: 4 konsep karakter SVG + fallback generik', () => {
  // Pemetaan berbasis ID member — nama saja tidak cukup.
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-a000-000000000002', name: 'Raka' }), 'guardian');
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-a000-000000000003', nickname: 'alya' }), 'creator');
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-a000-000000000004', name: 'Bima' }), 'architect');
  assert.equal(personCharacterKey({ id: '00000000-0000-4000-a000-000000000001', name: 'Nara', nickname: 'Koordinator' }), 'lead');
  assert.equal(personCharacterKey(null, true), 'lead');
  assert.equal(personCharacterKey({ name: 'Raka' }), '', 'nama tanpa ID tidak dapat warna');
  assert.equal(personCharacterKey({ name: 'Dara' }), '');
  assert.match(personCharacterSvg('guardian'), /#2563EB/);
  assert.match(personCharacterSvg('creator'), /#DB2777/);
  assert.match(personCharacterSvg('architect'), /#059669/);
  assert.match(personCharacterSvg('lead'), /#D97706/);
  const guardian = renderCharacterAvatar({ id: '00000000-0000-4000-a000-000000000002', name: 'Raka', nickname: 'Raka' }, {});
  assert.match(guardian, /#2563EB/);
  assert.match(guardian, /Penjaga Perisai/);
  const owner = renderCharacterAvatar(null, {owner: true});
  assert.match(owner, /#D97706/);
  assert.match(owner, /Orkestrator Dasbor/);
  const generic = renderCharacterAvatar({name: 'Raka', color: 2}, {});
  assert.match(generic, /viewBox="0 0 48 48"/);
  assert.doesNotMatch(generic, /#2563EB|#DB2777|#059669|#D97706/);
});

test('S-2: konstanta bersama pindah ke ux-helpers; re-ekspor tetap jalan', () => {
  assert.equal(QUICK_MEETING_PRESETS.length, 4);
  assert.equal(quickFromArena, QUICK_MEETING_PRESETS);
  assert.equal(officeAmbianceFloor, officeAmbiance);
  assert.equal(officeAmbiance(Date.parse('2026-12-04T21:00:00+07:00')).key, 'night');
});

test('J-2 + S-5: ticker jujur; placeholder iso muncul sebelum interaksi', () => {
  const s = fixture();
  const pulse = computeStudioPulse(s, NOW);
  const pending = renderStudioFloor(s, pulse, NOW, {isoReady: false});
  assert.match(pending, /Aktivitas terbaru/);
  assert.doesNotMatch(pending, /LIVE STUDIO/);
  assert.match(pending, /iso-canvas-placeholder/);
  assert.match(pending, /loadIsoOffice/);
  const ready = renderStudioFloor(s, pulse, NOW, {isoReady: true});
  assert.doesNotMatch(ready, /iso-canvas-placeholder/);
});

test('J-1/J-2/J-4: tidak ada lagi label palsu di sumber ui.js/index.html', () => {
  const ui = read('../dist/ui.js');
  assert.doesNotMatch(ui, /Beban komputasi|~1 dtk|Math\.min\(98,28\+/);
  assert.doesNotMatch(read('../dist/studio-floor.js'), /LIVE STUDIO/);
  assert.doesNotMatch(read('../dist/office-iso.js'), /BEBAN .*%/);
  assert.doesNotMatch(read('../dist/index.html'), /realtime/);
  assert.match(ui, /pulse\.activeCount/);
  assert.match(ui, /waitingStatus/);
  // S-2: impor statis modul rute hilang; import() dinamis literal ada.
  assert.doesNotMatch(ui, /from '\.\/(studio-floor|office-iso|meeting-arena|meeting-canvas)\.js'/);
  assert.match(ui, /import\('\.\/studio-floor\.js'\)/);
  assert.match(ui, /import\('\.\/office-iso\.js'\)/);
  assert.match(ui, /import\('\.\/meeting-arena\.js'\)/);
  assert.match(ui, /import\('\.\/meeting-canvas\.js'\)/);
  // S-5: jeda loop + batas DPR di office-iso.js.
  const isoSrc = read('../dist/office-iso.js');
  assert.match(isoSrc, /visibilitychange/);
  assert.match(isoSrc, /prefers-reduced-motion/);
  assert.match(isoSrc, /dprCap/);
});

test('S-4: font Plus Jakarta Sans di-self-host (woff2 + @font-face + preload)', () => {
  assert.match(read('../dist/style.css'), /@font-face/);
  assert.match(read('../dist/style.css'), /plus-jakarta-sans-latin\.woff2/);
  assert.match(read('../dist/index.html'), /preload" href="\/fonts\/plus-jakarta-sans-latin\.woff2"/);
});

test('S-3: minifier konservatif — komentar hilang, semantik selamat', () => {
  assert.equal(
    minifyJs('const a = 1; // komentar\nconst b = a + +2;\nconst t = `nilai ${1 + 2} ok`;\nconst r = /a\\/\\/b/.test("x");\n'),
    'const a=1;\nconst b=a+ +2;\nconst t=`nilai ${1 + 2} ok`;\nconst r=/a\\/\\/b/.test("x");'
  );
  assert.equal(
    minifyJs('const x = a / /re/.source.length;\nconst y = /re/ / 2;\n'),
    'const x=a/ /re/.source.length;\nconst y=/re/ /2;'
  );
  assert.equal(
    minifyJs('function f() {\n return {\n  a: 1\n };\n}\n'),
    'function f(){\nreturn{\na:1\n};\n}'
  );
  assert.equal(
    minifyCss('.a { color: red; margin: 0 auto; } /* c */\n.b .c { width: calc(100% - 20px); }'),
    '.a{color:red;margin:0 auto}.b .c{width:calc(100% - 20px)}'
  );
});

test('F-1: teks nudge persis "@nama mohon cek tugas ini" (contoh: @alya)', () => {
  assert.equal(buildNudgeMessage({id: 'alya', name: 'Alya', nickname: 'Alya'}), '@alya mohon cek tugas ini');
  assert.equal(buildNudgeMessage({id: 'nara', name: 'Koordinator Nara', nickname: 'Koordinator Nara'}), '@koordinator mohon cek tugas ini');
  assert.equal(buildNudgeMessage({id: 'x', name: 'Raka Pratama'}), '@raka mohon cek tugas ini');
});

test('F-1: teks nudge dikenali sebagai @mention pegawai itu (masuk waitingStatus)', () => {
  const alya = {id: 'alya', name: 'Alya', nickname: 'Alya', active: true};
  assert.deepEqual(extractMentions(buildNudgeMessage(alya), [alya]), ['alya']);
});

test('F-1: ruangan tujuan nudge = studio bila ada, sonst grup bersama pegawai itu', () => {
  const s = fixture();
  s.rooms = [
    {id: 'studio', name: 'Studio utama', members: ['raka', 'alya', 'bima', 'nara']},
    {id: 'rapat', name: 'Ruang Rapat Utama', members: ['raka', 'alya']},
  ];
  assert.equal(nudgeRoomId(s, 'alya'), 'studio');
  assert.equal(nudgeRoomId(fixture(), 'alya'), 'rapat', 'tanpa ruangan studio: grup bersama pegawai');
  assert.equal(nudgeRoomId({rooms: []}, 'alya'), null, 'tanpa ruangan: null, pengirim membatalkan');
});

test('F-1: tombol Ingatkan hanya untuk tier Hening (>=60 mnt, presenceTier)', () => {
  assert.equal(presenceTier({lastSeen: iso(59)}, NOW).tier, 'recent', '59 mnt: belum hening');
  assert.equal(presenceTier({lastSeen: iso(60)}, NOW).tier, 'quiet', '60 mnt: hening');
  assert.equal(presenceTier({lastSeen: null}, NOW).tier, 'quiet', 'belum pernah: hening');
  const ui = read('../dist/ui.js');
  assert.match(ui, /m\.tier==='quiet'\?`?<button[^>]*data-op="nudgeMember"/, 'strip kehadiran: tombol nudge digerakkan tier quiet');
  assert.match(ui, /'Mengirim…':'Ingatkan'/, 'teks tombol persis "Ingatkan" (saat tidak mengirim)');
  assert.match(ui, /const sending=nudgeSending\.has\(m\.id\);/, 'status kirim dibaca saat render strip');
  assert.match(ui, /sending\?' disabled':''/, 'tombol nonaktif selama pengiriman (cegah klik ganda)');
  assert.match(ui, /if\(nudgeSending\.has\(id\)\)return/, 'klik ganda ditolak di dispatcher sebelum await');
  assert.match(ui, /await mutate\(\{type:'message',requestId,room:roomId,body,mentions:\[id\]\}\)/, 'nudge memakai jalur kirim pesan biasa + mention pegawai');
  assert.match(read('../dist/studio.css'), /\.studio-desk-wrap/, 'pembungkus kartu + tombol ada di CSS');
});

test('F-1: tombol Ingatkan juga di panel Pegawai lantai kantor (tier Hening saja)', () => {
  const s = fixture();
  s.members.find(m => m.id === 'alya').lastSeen = iso(120);
  const pulse = computeStudioPulse(s, NOW);
  const quietPanel = renderStudioFloor(s, pulse, NOW, {isoReady: true, sideTab: 'member', selectedMemberId: 'alya'});
  assert.match(quietPanel, /data-op="nudgeMember" data-id="alya"/, 'Alya hening 120 mnt: tombol ada di panel Pegawai');
  assert.match(quietPanel, />Ingatkan</, 'teks tombol persis "Ingatkan"');
  const s2 = fixture();
  const pulse2 = computeStudioPulse(s2, NOW);
  const recentPanel = renderStudioFloor(s2, pulse2, NOW, {isoReady: true, sideTab: 'member', selectedMemberId: 'alya'});
  assert.doesNotMatch(recentPanel, /data-op="nudgeMember"/, 'Alya terlihat 30 mnt: tanpa tombol');
  const sendingPanel = renderStudioFloor(s, pulse, NOW, {isoReady: true, sideTab: 'member', selectedMemberId: 'alya', nudgeSending: ['alya']});
  assert.match(sendingPanel, /data-op="nudgeMember" data-id="alya" disabled/, 'saat mengirim: tombol nonaktif + "Mengirim…"');
  assert.match(sendingPanel, />Mengirim…</);
});
