import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fresh, change, snapshot, synthesizeMeetingConclusion } from '../dist/team.js';
import { renderIsoSidePanel } from '../dist/studio-floor.js';
import { computeStudioPulse } from '../dist/ux-helpers.js';

// Tahap 4 — Panel (4.1 model AI + statistik tugas dari snapshot, 4.2
// Pause/Resume sebagai saklar autoRespond + Follow di panel rapat,
// 0. S-T3-2 fallback sintesis rapat hanya arahan owner).
// 4.3 DM 1-ke-1 dan 4.4 seksi biaya/log tool SENGAJA tidak dibangun
// (Q5/Q6 dikunci owner) — ditegaskan di sini sebagai regresi negatif.
// Keputusan S-T3-2: cara (a) — fallback lead dari arahan owner di record
// (latestOwnerDirective > goal > agenda, tanpa karangan); bila rapat
// benar-benar tanpa arahan, label eksplisit "Belum ada tanggapan peserta."
// — TIDAK PERNAH summary kosong tanpa penjelasan. Perilaku sintesis untuk
// rapat yang memang ada balasannya tidak berubah (ditegaskan regresi).

const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const teamSrc = readFileSync(new URL('../dist/team.js', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');
const arenaSrc = readFileSync(new URL('../dist/meeting-arena.js', import.meta.url), 'utf8');
const distTeamSrc = readFileSync(new URL('../dist/team.js', import.meta.url), 'utf8');

function ownerOnlyMeeting({ goal, agenda, ownerBody } = {}) {
  const s = fresh(4);
  const [m0, m1] = s.members;
  change(s, { type: 'startMeeting', room: 'studio', topic: 'Prioritas minggu ini', agenda, goal, mode: 'simultaneous', participants: [m0.id, m1.id] });
  if (ownerBody !== undefined) change(s, { type: 'message', room: 'studio', body: ownerBody }, 'owner');
  return { s, m0, m1 };
}

test('S-T3-2 rapat hanya arahan owner: fallback berisi arahan + label, bukan summary kosong', () => {
  const { s } = ownerOnlyMeeting({ goal: 'Putuskan 3 prioritas', ownerBody: 'Fokus ke video pendek dulu, 3 kali seminggu.' });
  const syn = synthesizeMeetingConclusion(s, 'studio');
  assert.ok(syn, 'sintesis wajib ada');
  assert.equal(syn.participantTakeaways.length, 0, 'tidak ada balasan peserta untuk dikarang');
  assert.match(syn.summary, /Fokus ke video pendek/, 'ringkasan wajib memakai arahan owner nyata');
  assert.match(syn.summary, /Belum ada tanggapan peserta/, 'label eksplisit wajib ada');
  assert.doesNotMatch(syn.summary, /\.\./, 'tidak boleh ada titik ganda');
  change(s, { type: 'endMeeting', room: 'studio' });
  assert.match(s.meetings[0].summary, /Fokus ke video pendek/, 'fallback wajib tersimpan ke mt.summary saat tutup rapat');
  assert.equal(snapshot(s, 'owner').meetings[0].summary, s.meetings[0].summary);
});

test('S-T3-2 rapat tanpa pesan: fallback dari tujuan rapat (goal)', () => {
  const { s } = ownerOnlyMeeting({ goal: 'Putuskan 3 prioritas minggu ini' });
  const syn = synthesizeMeetingConclusion(s, 'studio');
  assert.match(syn.summary, /Putuskan 3 prioritas minggu ini/);
  assert.match(syn.summary, /Belum ada tanggapan peserta/);
});

test('S-T3-2 rapat kosong tanpa arahan apa pun: label eksplisit, bukan summary kosong', () => {
  const { s } = ownerOnlyMeeting();
  const syn = synthesizeMeetingConclusion(s, 'studio');
  assert.equal(syn.summary, 'Belum ada tanggapan peserta.');
});

test('S-T3-2 regresi: rapat berisi balasan pegawai tetap disintesis dari peserta', () => {
  const s = fresh(4);
  const [m0, m1] = s.members;
  change(s, { type: 'startMeeting', room: 'studio', topic: 'Strategi Promo Q4', agenda: 'Bahas kanal', goal: 'Putuskan 3 prioritas', mode: 'simultaneous', participants: [m0.id, m1.id] });
  change(s, { type: 'message', room: 'studio', body: 'Kesimpulan: fokus ke video pendek, 3 kali seminggu.' }, m0.id);
  change(s, { type: 'message', room: 'studio', body: 'Setuju, tambah anggaran iklan 20%.' }, m1.id);
  const syn = synthesizeMeetingConclusion(s, 'studio');
  assert.match(syn.summary, /video pendek/i, 'sintesis wajib memakai isi balasan peserta');
  assert.doesNotMatch(syn.summary, /Belum ada tanggapan peserta/, 'label fallback tidak boleh muncul bila ada balasan');
  assert.equal(syn.participantTakeaways.length, 2);
});

test('S-T3-2 sumber: fallback dari record rapat + dist/team.js sinkron dengan backend', () => {
  assert.match(teamSrc, /latestOwnerDirective\|\|mt\.goal\|\|mt\.agenda/, 'fallback wajib baca arahan owner di record');
  assert.equal(distTeamSrc, teamSrc, 'dist/team.js wajib sinkron dengan backend/team.js (build-worker)');
});

test('4.1 statistik tugas dihitung jujur dari snapshot: selesai minggu ini, antrean, tinjauan', () => {
  const s = fresh(4);
  const [m0, m1] = s.members;
  change(s, { type: 'task', room: 'studio', title: 'Tugas antre', assignee: m0.id });
  change(s, { type: 'task', room: 'studio', title: 'Tugas tinjau', assignee: m0.id });
  change(s, { type: 'task', room: 'studio', title: 'Tugas selesai', assignee: m0.id });
  const [tQ, tR, tD] = s.tasks.slice(-3);
  change(s, { type: 'start', id: tR.id }, m0.id);
  change(s, { type: 'review', id: tR.id, note: 'hasil awal' }, m0.id);
  change(s, { type: 'start', id: tD.id }, m0.id);
  change(s, { type: 'review', id: tD.id, note: 'hasil akhir' }, m0.id);
  change(s, { type: 'approve', id: tD.id, note: 'oke' });
  // Rumus yang SAMA dengan employeeDesk (ui.js) — dihitung dari snapshot owner.
  const stats = snap => {
    const mine = snap.tasks.filter(t => t.assignee === m0.id);
    return {
      doneWeek: mine.filter(t => t.status === 'done' && Date.parse(t.statusChangedAt) > Date.now() - 6048e5).length,
      queued: mine.filter(t => t.status === 'queued').length,
      inReview: mine.filter(t => t.status === 'review').length,
    };
  };
  assert.deepEqual(stats(snapshot(s, 'owner')), { doneWeek: 1, queued: 1, inReview: 1 });
  assert.equal(snapshot(s, 'owner').tasks.filter(t => t.assignee === m1.id).length, 0, 'tugas pegawai lain tidak boleh bocor ke statistik');
  // Tugas selesai >7 hari lalu TIDAK dihitung sebagai "minggu ini".
  s.tasks.find(t => t.id === tD.id).statusChangedAt = new Date(Date.now() - 8 * 864e5).toISOString();
  assert.equal(stats(snapshot(s, 'owner')).doneWeek, 0);
  assert.equal(tQ.status, 'queued');
});

test('4.1 modal pegawai: baris Model AI + statistik tugas ada di sumber ui.js', () => {
  assert.match(uiSrc, /Model AI: '\+esc\(aiModel\)/, 'modal wajib menampilkan model AI');
  assert.match(uiSrc, /selesai minggu ini · '\+queued\+' antrean · '\+inReview\+' tinjauan/, 'modal wajib menampilkan ketiga angka statistik');
  // Profil Cerdas (7 Des 2026): rumus hitung pindah ke satu fungsi bersama
  // memberStats() di team.js; employeeDesk memakai hasilnya (fallback rumus
  // inline bila teamExpert null). Isi rumus tetap sama — dari statusChangedAt 7 hari.
  assert.match(uiSrc, /teamExpert\?teamExpert\.memberStats\(m,s\):null/, 'employeeDesk memakai memberStats bila teamExpert ada');
  assert.match(teamSrc, /doneWeek:tasks\.filter\(t=>t\.status==='done'&&Date\.parse\(t\.statusChangedAt\)>Date\.now\(\)-6048e5\)\.length/, 'selesai minggu ini wajib dari statusChangedAt 7 hari');
  assert.match(teamSrc, /queued:tasks\.filter\(t=>t\.status==='queued'\)\.length/, 'antrean wajib dari tugas queued');
  assert.match(teamSrc, /inReview:tasks\.filter\(t=>t\.status==='review'\)\.length/, 'tinjauan wajib dari tugas review');
  assert.match(uiSrc, /'Akun Muse\.ai'/, 'pegawai mode Muse wajib berlabel Akun Muse.ai (bukan model karangan)');
  // Snapshot owner membawa field yang dipakai modal — tanpa ini angkanya kosong.
  const s = fresh(4);
  const mem = snapshot(s, 'owner').members.find(m => m.id === s.members[0].id);
  assert.equal(mem.aiProvider, 'auto');
  assert.equal(mem.aiModel, '');
  assert.equal(mem.autoRespond, true);
});

test('4.2 setRuntime autoRespond: saklar Pause/Resume di backend (toggle tidak me-reset mode/model)', () => {
  const s = fresh(4);
  const m0 = s.members[0];
  change(s, { type: 'setRuntime', id: m0.id, runtime: 'hybrid', aiProvider: 'gemini', aiModel: 'gemini-2.5-flash', autoRespond: false });
  assert.equal(s.members[0].autoRespond, false, 'jeda = autoRespond false');
  assert.equal(s.members[0].runtime, 'hybrid', 'mode tidak boleh berubah saat dijeda');
  assert.equal(s.members[0].aiModel, 'gemini-2.5-flash', 'model tidak boleh berubah saat dijeda');
  assert.equal(snapshot(s, 'owner').members[0].autoRespond, false);
  change(s, { type: 'setRuntime', id: m0.id, runtime: 'hybrid', aiProvider: 'gemini', aiModel: 'gemini-2.5-flash', autoRespond: true });
  assert.equal(s.members[0].autoRespond, true, 'lanjutkan = autoRespond true');
});

test('4.2 panel pegawai: tombol Jeda/Lanjutkan memanggil setRuntime autoRespond', () => {
  assert.match(uiSrc, /'▶ Lanjutkan':'⏸ Jeda','togglePause','btn',id/, 'modal wajib punya tombol Jeda/Lanjutkan');
  assert.match(uiSrc, /if\(key==='togglePause'\)\{const m=member\(id\);if\(!m\)return;const on=m\.autoRespond===false;/, 'op togglePause wajib membalik autoRespond saat ini');
  assert.match(uiSrc, /type:'setRuntime',id,runtime:m\.runtime\|\|'muse',aiProvider:m\.aiProvider\|\|'auto',aiModel:m\.aiModel\|\|'',autoRespond:on/, 'toggle wajib kirim setRuntime lengkap (mode/model dipertahankan)');
  assert.match(uiSrc, /employeeDesk\(id\);flash\(on\?'Respon otomatis aktif\.'/, 'sesudah toggle wajib buka ulang modal pegawai');
});

test('4.2 Follow: label "👁 Ikuti di 3D" sama di tab Pegawai dan tab Rapat', () => {
  const s = fresh(4);
  const [m0, m1] = s.members;
  change(s, { type: 'startMeeting', room: 'studio', topic: 'Rapat uji', participants: [m0.id, m1.id] });
  const pulse = computeStudioPulse(s, Date.now());
  const memberHtml = renderIsoSidePanel(s, pulse, Date.now(), { sideTab: 'member', selectedMemberId: m0.id });
  const meetingHtml = renderIsoSidePanel(s, pulse, Date.now(), { sideTab: 'meeting', selectedMemberId: m1.id });
  assert.match(memberHtml, /data-op="isoFollowMember" data-id="[^"]+">👁 Ikuti di 3D</, 'tab Pegawai wajib punya tombol Ikuti');
  assert.match(meetingHtml, /data-op="isoFollowMember" data-id="[^"]+">👁 Ikuti di 3D</, 'tab Rapat wajib punya tombol Ikuti berlabel sama');
  assert.ok(meetingHtml.includes('data-id="' + m1.id + '">👁 Ikuti di 3D'), 'tombol rapat mengikuti peserta terpilih');
  assert.equal(floorSrc.match(/👁 Ikuti di 3D/g)?.length, 2, 'tepat 2 tombol "Ikuti di 3D" di panel lantai (pegawai + rapat)');
});

test('4.3/4.4 JANGAN dibangun: tanpa DM 1-ke-1, tanpa seksi biaya/log tool (Q5/Q6)', () => {
  for (const [name, src] of [['ui.js', uiSrc], ['studio-floor.js', floorSrc], ['meeting-arena.js', arenaSrc]]) {
    assert.doesNotMatch(src, /data-op="directMessage"|directMessage/, name + ': tidak boleh ada DM 1-ke-1');
    assert.doesNotMatch(src, /DM ·/, name + ': tidak boleh ada ruangan DM');
    assert.doesNotMatch(src, /Biaya API/, name + ': tidak boleh ada seksi biaya API (tidak ada datanya)');
    assert.doesNotMatch(src, /Log tool/, name + ': tidak boleh ada log tool (tidak ada datanya)');
  }
  assert.doesNotMatch(uiSrc, /tools per agent|Tools per agent/, 'ui.js: tidak boleh ada daftar tools per agent');
});
