import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fresh, change, snapshot, awardXp, upsertSkill, ageMemberStatus, STATUS_STALE_MS} from '../backend/team.js';
import {archiveOldMessages} from '../scripts/archive-lib.mjs';
import {LAST_SEEN_BEAT_MS, PING_HEARTBEAT_COOLDOWN_MS} from '../backend/realtime.js';
import {runSmartLocalWave} from '../backend/ai-engine.js';

// --- R-6: ambang tulis lastSeen jalur baca = 5 menit, sama seperti /ping ---
test('R-6: LAST_SEEN_BEAT_MS 5 menit, sama dengan cooldown heartbeat /ping', () => {
  assert.equal(LAST_SEEN_BEAT_MS, 300000);
  assert.equal(LAST_SEEN_BEAT_MS, PING_HEARTBEAT_COOLDOWN_MS);
  assert.equal(STATUS_STALE_MS, 300000);
});

// --- R-8: paging snapshot opt-in (limit/tail) ---
test('R-8: pemilik tanpa limit tetap tanpa batas; limit membatasi + hasMore + cursor jalan', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  for (let i = 0; i < 12; i++) change(s, {type: 'message', room: 'studio', body: 'Pesan ' + i}, a);
  const total = s.messages.length;
  assert.equal(snapshot(s, 'owner').messages.length, total); // default tidak berubah
  const p1 = snapshot(s, 'owner', 0, {limit: 5});
  assert.equal(p1.messages.length, 5);
  assert.equal(p1.hasMore, true);
  assert.equal(p1.cursor, p1.messages.at(-1).id);
  const p2 = snapshot(s, 'owner', p1.cursor, {limit: 5});
  assert.equal(p2.messages.length, 5);
  assert.equal(p2.messages[0].body, 'Pesan 5');
  const p3 = snapshot(s, 'owner', p2.cursor, {limit: 5});
  assert.equal(p3.hasMore, false);
  // tail: N pesan TERAKHIR, untuk pemilik juga
  const tail = snapshot(s, 'owner', 0, {tail: true, limit: 3});
  assert.equal(tail.messages.length, 3);
  assert.deepEqual(tail.messages.map(m => m.body), ['Pesan 9', 'Pesan 10', 'Pesan 11']);
  assert.equal(tail.hasMore, false);
});

test('R-8: pegawai default tetap 100; limit kecil berlaku; tail pegawai tetap 100 terakhir', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  for (let i = 0; i < 105; i++) change(s, {type: 'message', room: 'studio', body: 'Update ' + i}, a);
  assert.equal(snapshot(s, a).messages.length, 100);
  assert.equal(snapshot(s, a).hasMore, true);
  assert.equal(snapshot(s, a, 0, {limit: 5}).messages.length, 5);
  const tail = snapshot(s, a, 0, {tail: true});
  assert.equal(tail.messages.length, 100);
  assert.equal(tail.messages.at(-1).body, 'Update 104');
});

// --- J-3: penuaan statusState 'working' ---
test('J-3: working segar tetap working; working basi (>5 mnt) tampil idle; waiting/blocked tidak ditua-kan', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  const m = s.members[0];
  change(s, {type: 'presence', state: 'working', note: 'mengerjakan draf'}, a);
  assert.equal(m.statusState, 'working');
  assert.ok(m.statusUpdatedAt);
  const shown = () => snapshot(s, 'owner').members.find(x => x.id === a).statusState;
  assert.equal(shown(), 'working');
  assert.equal(ageMemberStatus(m), 'working');
  m.statusUpdatedAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  assert.equal(ageMemberStatus(m), 'idle');
  assert.equal(shown(), 'idle');
  assert.equal(m.statusState, 'working'); // dokumen TIDAK diubah — snapshot murni baca
  m.statusState = 'waiting';
  assert.equal(ageMemberStatus(m), 'waiting');
  m.statusState = 'blocked';
  assert.equal(ageMemberStatus(m), 'blocked');
  m.statusState = 'working';
  delete m.statusUpdatedAt; // tanpa stempel -> tidak bisa dibuktikan segar -> basi
  assert.equal(ageMemberStatus(m), 'idle');
});

// --- J-8: cap XP per panggilan (A-14) ---
test('J-8: awardXp dibatasi 30/panggilan; upsertSkill dibatasi 20/panggilan; pemberian sah tidak berubah', () => {
  const s = fresh(4), m = s.members[0];
  awardXp(m, 100);
  assert.equal(m.xp, 30);
  awardXp(m, 5);
  assert.equal(m.xp, 35);
  awardXp(m, -5);
  assert.equal(m.xp, 35);
  awardXp(m, 30);
  assert.equal(m.xp, 65); // 30 (self-upgrade mendalam) tetap lolos utuh
  const item = upsertSkill(m, 'Riset Cepat', {xpGain: 100});
  assert.equal(item.xp, 20);
  const bumped = upsertSkill(m, 'Riset Cepat', {xpGain: 100});
  assert.equal(bumped.xp, 40); // +20, bukan +100
  const normal = upsertSkill(m, 'Hal Baru', {xpGain: 12});
  assert.equal(normal.xp, 12); // pemberian sah (upgradeSkill) tidak berubah
});

// --- J-8: label asal smart-local (A-11) ---
test('J-8: change() memberi label source smart-local hanya lewat opts internal; body klien tidak bisa memalsukan', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  change(s, {type: 'message', room: 'studio', body: 'biasa'}, a);
  assert.equal(s.messages.at(-1).source, undefined);
  change(s, {type: 'message', room: 'studio', body: 'palsu', source: 'smart-local'}, a);
  assert.equal(s.messages.at(-1).source, undefined); // a.source dari klien diabaikan
  change(s, {type: 'message', room: 'studio', body: 'templat lokal'}, a, {source: 'smart-local'});
  assert.equal(s.messages.at(-1).source, 'smart-local');
  // review ikut berlabel
  change(s, {type: 'task', room: 'studio', title: 'Ringkas data', assignee: a});
  const t = s.tasks[0];
  change(s, {type: 'start', id: t.id}, a);
  change(s, {type: 'review', id: t.id, note: 'Diperiksa', conclusion: 'Bagus', recommendation: 'Lanjut', confidence: 8}, a, {source: 'smart-local'});
  assert.equal(t.conclusion.source, 'smart-local');
  assert.equal(t.status, 'review');
});

test('J-8: runSmartLocalWave melabeli pesan + tinjauan yang dibuatnya sebagai smart-local', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  change(s, {type: 'task', room: 'studio', title: 'Susun ringkasan', assignee: a});
  const t = s.tasks[0];
  const out = runSmartLocalWave({doc: s, jobs: [{kind: 'task', memberId: a, taskId: t.id}]});
  assert.equal(out.executed, 1);
  assert.equal(t.status, 'review');
  const created = s.messages.filter(m => m.task === t.id);
  assert.ok(created.length > 0);
  assert.ok(created.some(m => m.source === 'smart-local'));
  assert.equal(t.conclusion.source, 'smart-local');
});

// --- J-6: arsip riwayat ---
test('J-6: archiveOldMessages mengarsipkan chat polos lama; tugas/berkas/terbaru dipertahankan; asal tidak berubah', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  const old = '2025-01-01T00:00:00.000Z';
  for (let i = 0; i < 5; i++) change(s, {type: 'message', room: 'studio', body: 'lama ' + i}, a);
  change(s, {type: 'task', room: 'studio', title: 'Tugas lama', assignee: a});
  const taskMsg = s.messages.find(m => m.task === s.tasks[0].id);
  taskMsg.at = old;
  for (let i = 0; i < 3; i++) change(s, {type: 'message', room: 'studio', body: 'baru ' + i}, a);
  s.messages.push({id: ++s.seq, room: 'studio', actor: a, body: 'berkas lama', task: null, kind: 'chat', mentions: [], at: old, file: {id: 'f1'}});
  for (const m of s.messages.filter(m => String(m.body || '').startsWith('lama '))) m.at = old;
  const totalBefore = s.messages.length;
  const {archive, pruned, archivedIds} = archiveOldMessages(s, {beforeAt: '2025-06-01T00:00:00.000Z', keepLast: 2});
  assert.equal(archive.count, 5);
  assert.deepEqual(archive.messages.map(m => m.body), ['lama 0', 'lama 1', 'lama 2', 'lama 3', 'lama 4']);
  assert.equal(archivedIds.length, 5);
  assert.equal(pruned.messages.length, totalBefore - 5);
  assert.ok(pruned.messages.some(m => m.task === s.tasks[0].id)); // utas tugas dipertahankan
  assert.ok(pruned.messages.some(m => m.file && m.file.id === 'f1')); // berkas dipertahankan
  assert.equal(s.messages.length, totalBefore); // dokumen asal TIDAK berubah
  assert.equal(archive.cutoff.beforeAt, '2025-06-01T00:00:00.000Z');
});

test('J-6: archiveOldMessages butuh batas eksplisit; beforeId mengarsipkan id di bawah batas', () => {
  const s = fresh(4), [a] = s.members.map(x => x.id);
  for (let i = 0; i < 4; i++) change(s, {type: 'message', room: 'studio', body: 'm' + i}, a);
  assert.throws(() => archiveOldMessages(s, {}), /beforeId atau beforeAt/);
  assert.throws(() => archiveOldMessages(s, {beforeAt: 'bukan-tanggal'}), /bukan tanggal ISO/);
  const ids = s.messages.map(m => m.id);
  const {archive} = archiveOldMessages(s, {beforeId: ids[2], keepLast: 0});
  assert.deepEqual(archive.messages.map(m => m.body), ['m0', 'm1']);
});
