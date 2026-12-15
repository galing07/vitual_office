import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fresh, change} from '../dist/team.js';
import {OfficeSimulation, OfficeCanvasController, buildMonitorLines, paletteForMember} from '../dist/office-iso.js';
import {computeStudioPulse} from '../dist/ux-helpers.js';

const now = Date.parse('2026-12-07T10:00:00+07:00');
const iso = ms => new Date(ms).toISOString();

function simWithWorkingMember(staleMs) {
  const s = fresh(4);
  const m = s.members[0];
  m.statusState = 'working';
  m.statusUpdatedAt = iso(now - staleMs);
  m.lastSeen = iso(now - staleMs);
  // Pesan terakhir + tugas aktif sebagai sumber teks monitor.
  const msg = {id: 101, room: 'studio', actor: m.id, kind: 'chat', body: 'Draf poster selesai, tinggal tinjau', at: iso(now - 60000)};
  s.messages.push(msg);
  return {s, m};
}

test('Gelombang A §3.3: status mengetik basi >5 mnt — typingFresh mati, monitor + pill sepakat', () => {
  const {s, m} = simWithWorkingMember(6 * 60000);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m.id);
  assert.equal(actor.typingFresh, false, 'statusUpdatedAt 6 mnt lalu harus basi');
  assert.equal(actor.statusState, 'working', 'statusState mentah tetap tercatat');
  // Monitor tetap menampilkan teks nyata (pesan terakhir), bukan karangan —
  // yang mati adalah ANIMASI ketiknya, bukan datanya.
  const lines = buildMonitorLines(actor, now);
  assert.equal(lines.title, 'Siap menerima arahan', 'tanpa tugas aktif judul netral');
  assert.ok(lines.msg.startsWith('Draf poster selesai'), 'baris 2 = potongan pesan nyata');
  // Pill aktivitas tidak boleh mengklaim 'Mengetik…' saat basi.
  const ctrl = new OfficeCanvasController(sim);
  assert.doesNotMatch(ctrl.actorActivityTag(actor), /Mengetik/, 'pill kanvas sepakat: tidak mengetik saat basi');
  // step() tidak memajukan jam ketik saat basi.
  actor.waypoints = []; actor.posture = 'sit';
  sim.step(0.5);
  assert.equal(actor.typeChars, 0, 'tidak ada karakter monitor saat basi');
});

test('Gelombang A §3.3: status mengetik segar — typingFresh hidup, karakter monitor maju', () => {
  const {s, m} = simWithWorkingMember(60000);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m.id);
  assert.equal(actor.typingFresh, true, 'statusUpdatedAt 1 mnt lalu harus segar');
  assert.ok(actor.screenText.includes('Draf poster selesai'), 'teks monitor dari pesan nyata');
  const before = actor.typeChars || 0;
  actor.waypoints = []; actor.posture = 'sit';
  sim.step(0.5);
  assert.ok((actor.typeChars || 0) > before, 'karakter monitor maju 30–45 kar/dtk saat mengetik');
  // Pill kanvas sepakat: 'Mengetik…' hanya saat segar.
  const ctrlFresh = new OfficeCanvasController(sim);
  assert.match(ctrlFresh.actorActivityTag(actor), /Mengetik/, 'pill kanvas menampilkan Mengetik saat segar');
  const lines = buildMonitorLines(actor, now);
  assert.equal(lines.title, 'Siap menerima arahan');
  assert.ok(lines.msg.startsWith('Draf poster selesai'), 'baris 2 = potongan pesan nyata');
});

test('Gelombang A §3.4: monitor 100% terlacak ke snapshot (judul tugas + pesan + status)', () => {
  const s = fresh(4);
  const m = s.members[1];
  m.statusState = 'working';
  m.statusUpdatedAt = iso(now - 30000);
  m.lastSeen = iso(now - 30000);
  m.statusNote = 'Menyusun draf';
  const task = {id: 't1', room: 'studio', assignee: m.id, title: 'Poster Peluncuran Revisi 2', status: 'active', kind: 'umum', created: iso(now - 3600000)};
  s.tasks.push(task);
  const msg = {id: 55, room: 'studio', actor: m.id, kind: 'chat', body: 'Saya kerjakan posternya dulu', at: iso(now - 120000)};
  s.messages.push(msg);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const actor = sim.actors.get(m.id);
  const lines = buildMonitorLines(actor, now);
  assert.ok(lines.title.startsWith('Poster Peluncuran Revisi 2'), 'baris 1 = judul tugas aktif');
  assert.ok(lines.title.length <= 28, 'baris 1 ≤28 karakter');
  assert.ok(lines.msg.startsWith('Saya kerjakan posternya'), 'baris 2 = potongan pesan terakhir');
  assert.ok(lines.msg.length <= 32, 'baris 2 ≤32 karakter');
  assert.equal(lines.status, 'Menyusun draf', 'baris 3 = statusNote nyata');
  // Tanpa tugas & tanpa pesan: tidak ada teks karangan.
  const s2 = fresh(4);
  const m2 = s2.members[2];
  const sim2 = new OfficeSimulation();
  sim2.syncState(s2, computeStudioPulse(s2, now), now);
  const lines2 = buildMonitorLines(sim2.actors.get(m2.id), now);
  assert.equal(lines2.title, 'Siap menerima arahan');
  assert.equal(lines2.msg, '', 'tanpa pesan & tanpa lastSeen: tidak ada teks karangan');
});

test('Gelombang A §2.2: teleport 0 — syncState tidak memindah posisi aktor, hanya waypoints', () => {
  const s = fresh(4);
  const sim = new OfficeSimulation();
  sim.syncState(s, computeStudioPulse(s, now), now);
  const before = new Map([...sim.actors.values()].map(a => [a.id, [a.x, a.y]]));
  // Ubah tier + status, sync ulang: posisi harus tetap, bukan teleport.
  for (const m of s.members) { m.statusState = 'working'; m.statusUpdatedAt = iso(now); }
  sim.syncState(s, computeStudioPulse(s, now), now);
  for (const [id, [x, y]] of before) {
    const a = sim.actors.get(id);
    assert.deepEqual([a.x, a.y], [x, y], 'posisi aktor ' + id + ' tidak boleh berubah oleh syncState');
  }
  // Pegawai baru masuk lewat pintu (waypoints terisi), bukan muncul di meja.
  const s2 = fresh(4);
  const sim2 = new OfficeSimulation();
  sim2.syncState(s2, computeStudioPulse(s2, now), now);
  const extra = {id: 'baru-1', name: 'Dara', role: 'Engineering', color: 3, avatar: '3', active: true, lastSeen: iso(now)};
  s2.members.push(extra);
  sim2.syncState(s2, computeStudioPulse(s2, now), now);
  const newcomer = sim2.actors.get('baru-1');
  assert.ok(newcomer, 'pegawai baru terdaftar');
  assert.ok(newcomer.waypoints.length > 0, 'pegawai baru berjalan dari pintu via waypoints');
});

test('Gelombang A §2: palet per pegawai sama dengan avatars.js (bukan indeks avatar)', () => {
  // Tahap 2 (S-2): ID member (bukan nama/indeks avatar) menentukan palet.
  assert.equal(paletteForMember({ id: '00000000-0000-4000-a000-000000000002' }, false, 0).shirtTop, '#2563EB');
  assert.equal(paletteForMember({ id: '00000000-0000-4000-a000-000000000003' }, false, 1).shirtTop, '#DB2777');
  assert.equal(paletteForMember({ id: '00000000-0000-4000-a000-000000000004' }, false, 2).shirtTop, '#059669');
  assert.equal(paletteForMember({ id: '00000000-0000-4000-a000-000000000001' }, false, 3).shirtTop, '#D97706');
  assert.equal(paletteForMember({ id: 'owner', name: 'Anda' }, true, 0).shirtTop, '#D97706');
  // Pegawai tanpa pemetaan karakter tetap dapat palet fallback (bukan crash).
  const s = fresh(4);
  assert.ok(paletteForMember(s.members[0], false, 0).shirtTop);
});

test('Gelombang A item 8: tombol ringkasan = draf manual, hanya owner/Asisten CEO, tanpa klaim simpan knowledge', () => {
  const ui = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /Buat ringkasan/, 'tombol ada di header chat');
  assert.match(ui, /summaryDraftModal/, 'tombol membuka modal draf manual');
  assert.match(ui, /tidak tersimpan sebagai entri knowledge/, 'modal menjelaskan draf tidak tersimpan sebagai knowledge');
  assert.match(ui, /berkas Markdown di repo/, 'penerbitan dijelaskan sebagai berkas repo (fallback B)');
  assert.match(ui, /Salin draf/, 'aksi salin draf tersedia');
  assert.match(ui, /hanya bisa meminta lewat mention/, 'gate pegawai lain dijelaskan');
  assert.doesNotMatch(ui, /mutate\(\{[^}]*type:\s*'knowledge'[^}]*summaryDraft/, 'draf ringkasan tidak memanggil jalur simpan knowledge');
  const draft = ui.match(/summaryDraftModal\(roomId\)\{[\s\S]*?\n\}/);
  assert.ok(draft, 'fungsi modal draf ditemukan');
  assert.match(draft[0], /Ringkasan diskusi — \[TOPIK\]/, 'template §2.1 terisi');
  assert.match(draft[0], /Cakupan:/, 'cakupan ruangan + rentang id pesan terisi');
});
