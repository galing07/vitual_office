import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fresh } from '../dist/team.js';
import { OfficeSimulation, OfficeCanvasController } from '../dist/office-iso.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';
import { renderLiveTicker } from '../dist/studio-floor.js';

const now = Date.parse('2026-12-07T10:00:00+07:00');
const iso = ms => new Date(ms).toISOString();
const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const cssSrc = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');

function snapshot() {
  const s = fresh(4);
  s.revision = 42;
  const [m0, m1, m2] = s.members;
  m0.lastSeen = iso(now - 3 * 60000);
  m1.lastSeen = iso(now - 30 * 60000);
  m2.lastSeen = iso(now - 120 * 60000);
  m0.statusNote = 'Sedang audit';
  m1.statusNote = 'Fokus audit';
  s.tasks.push(
    { id: 't1', room: 'studio', assignee: m0.id, title: 'Audit keamanan', status: 'active', kind: 'umum', created: iso(now - 3600000) },
    { id: 't2', room: 'studio', assignee: m1.id, title: 'Poster Peluncuran', status: 'review', kind: 'umum', created: iso(now - 3600000), conclusion: { summary: 'Poster siap' } },
  );
  s.messages.push(
    { id: 201, room: 'studio', actor: m0.id, kind: 'chat', body: 'Audit selesai: 7 temuan medium, patch A/B/C siap deploy, menunggu persetujuan owner.', at: iso(now - 2000) },
    { id: 202, room: 'studio', actor: m1.id, kind: 'chat', body: 'Poster dikirim', at: iso(now - 120000) },
    { id: 203, room: 'studio', actor: 'owner', kind: 'event', body: 'Tugas baru untuk ' + m0.name + ' · Audit keamanan', task: 't1', at: iso(now - 5000) },
    { id: 204, room: 'studio', actor: m1.id, kind: 'event', body: 'Hasil untuk ditinjau · Poster Peluncuran', task: 't2', at: iso(now - 4000) },
    { id: 205, room: 'studio', actor: 'owner', kind: 'event', body: 'Rapat Virtual selesai · Standup pagi', at: iso(now - 3000) },
    { id: 206, room: 'studio', actor: m0.id, kind: 'event', body: 'Playbook "Audit" (Tahap 1/3) untuk ' + m0.name + ' · Audit keamanan', task: 't1', at: iso(now - 1000) },
  );
  return { s, members: [m0, m1, m2] };
}

test('Gelombang C §6.1: ticker 5 item, ikon per jenis event, animasi hanya item baru', () => {
  const { s } = snapshot();
  const h1 = renderLiveTicker(s, now);
  assert.equal((h1.match(/vo-ticker-item/g) || []).length, 5, 'ticker menampilkan 5 item');
  assert.equal((h1.match(/is-new/g) || []).length, 5, 'render pertama: semua item baru');
  assert.match(h1, /📋/, 'ikon tugas baru');
  assert.match(h1, /✓/, 'ikon hasil tinjau');
  assert.match(h1, /🎙/, 'ikon rapat');
  assert.match(h1, /🔁/, 'ikon playbook');
  assert.match(h1, /data-mid="206"/, 'id pesan dipakai untuk deteksi item baru');
  const h2 = renderLiveTicker(s, now);
  assert.equal((h2.match(/is-new/g) || []).length, 0, 'render ulang tanpa pesan baru: 0 animasi (tanpa kedip)');
  s.messages.push({ id: 207, room: 'studio', actor: s.members[0].id, kind: 'chat', body: 'Satu lagi', at: iso(now) });
  const h3 = renderLiveTicker(s, now);
  assert.equal((h3.match(/is-new/g) || []).length, 1, 'hanya 1 item baru yang beranimasi');
  assert.match(h3, /data-mid="207"/, 'item baru = pesan terbaru');
  assert.match(h3, /💬/, 'ikon pesan chat');
  assert.doesNotMatch(h3, /data-mid="201"/, 'pesan tertua keluar dari 5 item');
});

test('Gelombang C §6.6: bubble hanya dari pesan chat nyata, maks 6 dtk, tidak di-refresh', () => {
  const { s, members: [m0, m1] } = snapshot();
  const sim = new OfficeSimulation();
  sim.time = 10;
  sim.syncState(s, computeStudioPulse(s, now), now);
  const a0 = sim.actors.get(m0.id);
  assert.ok(a0.bubbleText.startsWith('Audit selesai'), 'bubble = isi pesan chat nyata, bukan statusNote');
  assert.ok(a0.bubbleText.length <= 60, 'bubble ≤60 karakter (aktual ' + a0.bubbleText.length + ')');
  assert.equal(a0.bubbleUntil, 14, 'bubble mati 6 dtk sesudah pesan masuk (pesan 2 dtk lalu → sisa 4 dtk)');
  const a1 = sim.actors.get(m1.id);
  assert.equal(a1.bubbleText, '', 'statusNote + kesimpulan review TANPA pesan segar = tanpa bubble');
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(sim.actors.get(m0.id).bubbleUntil, 14, 'sync ulang tidak memperpanjang bubble');
  // Pesan owner baru → bubble owner maks 6 dtk.
  s.messages.push({ id: 207, room: 'studio', actor: 'owner', kind: 'chat', body: 'Baik, lanjut.', at: iso(now - 1000) });
  sim.syncState(s, computeStudioPulse(s, now), now);
  const owner = sim.actors.get('owner');
  assert.equal(owner.bubbleText, 'Baik, lanjut.', 'bubble owner = pesan owner nyata');
  assert.equal(owner.bubbleUntil, 15, 'bubble owner mati 6 dtk sesudah pesan (1 dtk lalu → sisa 5 dtk)');
});

test('Gelombang C §6.7: kurir hanya dari event nyata, label = nama tugas singkat; pemicu timer HAPUS', () => {
  assert.doesNotMatch(isoSrc, /packetCooldown/, 'pemicu timer kurir (packetCooldown) sudah dihapus');
  assert.doesNotMatch(isoSrc, /_activePipelines|_reviewTasks/, 'sumber pemicu timer sudah dihapus');
  const { s, members: [m0, m1] } = snapshot();
  const sim = new OfficeSimulation();
  sim.time = 10;
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(sim.packets.length, 0, 'sync pertama: tanpa paket (belum ada event)');
  s.tasks.push({ id: 't4', room: 'studio', assignee: m1.id, title: 'Poster Peluncuran', status: 'queued', kind: 'umum', created: iso(now) });
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.equal(sim.packets.length, 1, 'tugas antre baru → 1 paket kurir');
  assert.equal(sim.packets[0].label, 'Poster Peluncuran', 'label paket = nama tugas singkat');
  s.tasks.find(t => t.id === 't1').assignee = m1.id;
  sim.syncState(s, computeStudioPulse(s, now), now);
  assert.ok(sim.packets.some(p => p.label === 'Audit keamanan'), 'serah-terima tugas → paket berlabel nama tugas');
  // Timer mati: step 24 dtk tanpa event = 0 paket baru.
  sim.packets = [];
  sim.step(12, false); sim.step(12, false);
  assert.equal(sim.packets.length, 0, 'step 24 dtk tanpa event nyata = 0 paket kurir');
});

test('Gelombang C §6.5: mode Tenang mematikan rAF + tersimpan; degradasi FPS <30', () => {
  const { s } = snapshot();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const ctrl = new OfficeCanvasController(sim);
  assert.equal(ctrl.calm, false, 'default mode Hidup (tanpa localStorage di Node)');
  assert.equal(ctrl.setCalm(true), true, 'setCalm(true) mengembalikan true');
  assert.equal(ctrl.calm, true, 'flag Tenang aktif');
  assert.equal(ctrl.rafId, 0, 'rAF dimatikan saat Tenang');
  assert.equal(ctrl._loopPaused, true, 'loop dijeda saat Tenang');
  assert.equal(ctrl.setCalm(false), false, 'setCalm(false) kembali Hidup');
  assert.match(isoSrc, /ruang-muse\.calm-motion/, 'pilihan Tenang tersimpan di localStorage');
  assert.match(isoSrc, /if \(document\.hidden \|\| this\._reducedMotion\(\) \|\| this\.calm\)/, 'loop tidak jalan saat Tenang');
  assert.match(isoSrc, /fps < 30 \? true : fps > 50 \? false/, 'degradasi: FPS <30 mati, pulih >50');
  assert.match(isoSrc, /!this\.degraded && Math\.random\(\) < dt \* 3\.8/, 'partikel ketik mati saat degraded');
  assert.match(isoSrc, /if \(this\.sim\?\.degraded\) return;/, 'awan mati saat degraded');
  assert.match(uiSrc, /isoCalmToggle/, 'tombol Gerakan Hidup/Tenang ada di header kantor');
  assert.match(isoSrc, /action === 'setCalm'/, 'op setCalm diteruskan ke controller');
  assert.match(uiSrc, /document\.body\.dataset\.calm/, 'mode Tenang menonaktifkan transisi rute (0 ms)');
});

test('Gelombang C §6.3: transisi rapat potong langsung (Q8); tanpa terbang 600 ms', () => {
  const { s } = snapshot();
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const ctrl = new OfficeCanvasController(sim);
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  try {
    let done = 0;
    ctrl.flyToMeeting(() => { done++; });
    assert.equal(done, 1, 'reduced-motion: potong langsung, done sinkron');
    // Tahap 1: _flyToTargets() + field _fly dihapus total — tidak ada lagi tween untuk dicek.
    assert.equal(typeof ctrl._flyToTargets, 'undefined', 'reduced-motion: tanpa tween (_flyToTargets dihapus)');
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    ctrl.flyToMeeting(() => { done++; });
    assert.equal(done, 2, 'mode normal: potong langsung, done sinkron tanpa tunggu 600 ms');
    assert.equal(typeof ctrl._flyToTargets, 'undefined', 'mode normal: tanpa tween terbang (_flyToTargets dihapus)');
    assert.equal(ctrl.lookGx, 11.15, 'masuk rapat: langsung di tengah ruang rapat (pintu)');
    assert.equal(ctrl.lookGy, 2.5, 'masuk rapat: y langsung di tengah ruang rapat');
    assert.equal(ctrl.zoom, 1.3, 'masuk rapat: zoom langsung 1.30');
    ctrl.flyToMeeting(null, true);
    assert.equal(typeof ctrl._flyToTargets, 'undefined', 'keluar rapat: tanpa tween terbang (_flyToTargets dihapus)');
    assert.equal(ctrl.lookGx, 8.0, 'keluar rapat: langsung kembali ke tampilan semua');
    assert.equal(ctrl.lookGy, 6.0, 'keluar rapat: y langsung tampilan semua');
  } finally {
    delete globalThis.window;
  }
  assert.match(uiSrc, /flyIsoToMeeting/, 'masuk rapat lewat flyIsoToMeeting');
  assert.match(uiSrc, /flyIsoFromMeeting/, 'keluar rapat lewat flyIsoFromMeeting');
  assert.match(cssSrc, /\.main\.entering\{ animation: surface-in 200ms/, 'transisi rute 200 ms (180–250 ms)');
  assert.match(cssSrc, /body\[data-calm="1"\] \.main\.entering/, 'mode Tenang: transisi rute 0 ms');
});

test('Gelombang C §6.3/§6.8/§6.2: FLIP papan, aria kanvas tiap sync, strip kehadiran sudah benar', () => {
  assert.match(uiSrc, /transform 300ms ease/, 'FLIP kartu tugas 300 ms');
  assert.match(uiSrc, /recentlyMoved/, 'FLIP hanya kartu yang statusnya berubah antar polling');
  assert.match(floorSrc, /role="img"/, 'kanvas role="img"');
  assert.match(isoSrc, /Kantor virtual: /, 'aria-label kanvas ringkas diperbarui tiap sync');
  assert.match(isoSrc, /canvas\.setAttribute\('aria-label'/, 'aria-label ditulis dari syncIsoOffice');
  // §6.2 sudah dipenuhi Gelombang A: avatar karakter + label waktu selalu tampil.
  assert.match(uiSrc, /av\(m\.id\)/, 'strip kehadiran memakai avatar karakter orang');
  assert.match(uiSrc, /Terakhir aktif '\+esc\(time\(member\(m\.id\)\.lastSeen\)\)/, 'strip menampilkan jam terakhir aktif');
  // §6.4: tidak ada suara baru — hanya chime yang sudah ada.
  assert.doesNotMatch(isoSrc, /new Audio|AudioContext/, 'tidak ada suara baru di kanvas');
});
