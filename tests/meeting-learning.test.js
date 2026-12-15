import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, change, snapshot, compileDirective, MAX_LESSONS_PER_MEMBER} from '../dist/team.js';
import {renderCharacterAvatar} from '../dist/avatars.js';
import {renderStudioFloor, officeAmbiance} from '../dist/studio-floor.js';
import {computeStudioPulse} from '../dist/ux-helpers.js';

test('Auto-Prompt Architect & Self-Learning Memory Loop (belajar mandiri + otomatis dari revisi Owner)', () => {
  const s = fresh(4);
  const [m0, m1] = s.members;

  // Atur level kemandirian Proaktif + gaya Analitis + avatar karakter
  change(s, {type: 'member', id: m0.id, name: m0.name, role: m0.role, brief: m0.brief, autonomy: 'proactive', workStyle: 'analytical', avatar: '3', address: 'Pak Direktur'});
  const directive = compileDirective(m0);
  assert.match(directive, /Level 3 \(Proaktif\)/);
  assert.match(directive, /Analitis mendalam/);
  assert.match(directive, /Pak Direktur/);

  // Pegawai belajar mandiri via aksi learn
  change(s, {type: 'learn', lesson: 'Selalu sertakan tabel harga 3 kompetitor utama', category: 'playbook'}, m0.id);
  const snap0 = snapshot(s, m0.id);
  assert.equal(snap0.workInstructions.learnedLessons.length, 1);
  assert.match(snap0.workInstructions.learnedLessons[0].text, /tabel harga/);
  // Tidak boleh bocor ke rekan lain!
  const snapPeer = snapshot(s, m1.id);
  assert.ok(!JSON.stringify(snapPeer).includes('tabel harga 3 kompetitor utama'));

  // Revisi Owner (reopen) otomatis tercatat sebagai pelajaran pegawai!
  change(s, {type: 'task', room: 'studio', title: 'Riset pasar', assignee: m0.id});
  const tid = s.tasks[0].id;
  change(s, {type: 'start', id: tid}, m0.id);
  change(s, {type: 'review', id: tid, note: 'Draf selesai'}, m0.id);
  change(s, {type: 'reopen', id: tid, note: 'Mulai selalu dengan ringkasan 3 poin', saveLesson: true});
  assert.equal(m0.lessons.length, 2);
  assert.equal(m0.lessons[1].source, 'owner');
  assert.equal(m0.lessons[1].category, 'mistake');

  // Owner bisa pin & hapus pelajaran, serta kapasitas maks (MAX_LESSONS_PER_MEMBER) tidak menggeser pelajaran yang di-pin!
  const pinnedId = m0.lessons[0].id;
  change(s, {type: 'pinLesson', memberId: m0.id, id: pinnedId});
  for (let i = 0; i < MAX_LESSONS_PER_MEMBER + 5; i++) {
    change(s, {type: 'learn', lesson: 'Pelajaran #' + i, category: 'domain'}, m0.id);
  }
  assert.equal(m0.lessons.length, MAX_LESSONS_PER_MEMBER);
  assert.ok(m0.lessons.some(l => l.id === pinnedId), 'Pelajaran yang dikunci tidak boleh tergeser');

  change(s, {type: 'deleteLesson', memberId: m0.id, id: pinnedId});
  assert.equal(m0.lessons.some(l => l.id === pinnedId), false);
});

test('Ruang Rapat Virtual (Mode Giliran & Serentak + Papan Tulis) & pendingForMe Briefing untuk banyak akun Muse', () => {
  const s = fresh(4);
  const [nara, raka, alya] = s.members.map(m => m.id);

  // Mulai Rapat Virtual mode Giliran (round-robin)
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Strategi Konten Q1', agenda: 'Beri 2 ide utama', mode: 'round-robin', participants: [nara, raka, alya]});
  assert.equal(s.meetings.length, 1);

  // Giliran 1 = Nara: pendingForMe langsung memberi tahu Nara needsMyResponse=true, sementara Raka false!
  const pNara = snapshot(s, nara).pendingForMe;
  const pRakaBefore = snapshot(s, raka).pendingForMe;
  assert.equal(pNara.urgent, true);
  assert.equal(pNara.activeMeeting.needsMyResponse, true);
  assert.equal(pNara.activeMeeting.myTurn, true);
  assert.equal(pRakaBefore.activeMeeting.needsMyResponse, false);
  assert.equal(pRakaBefore.activeMeeting.myTurn, false);

  // Nara menjawab di chat -> giliran otomatis pindah ke Raka!
  change(s, {type: 'message', room: 'studio', body: 'Usul saya fokus video pendek edukasi.'}, nara);
  const pRakaAfter = snapshot(s, raka).pendingForMe;
  assert.equal(pRakaAfter.activeMeeting.needsMyResponse, true);
  assert.equal(pRakaAfter.activeMeeting.myTurn, true);
  assert.deepEqual(pRakaAfter.activeMeeting.respondedBy, ['Nara']);

  // Catat keputusan di Papan Tulis Rapat
  change(s, {type: 'addMeetingNote', room: 'studio', text: 'Fokus 3 video pendek per minggu'});
  assert.equal(s.meetings[0].notes.length, 1);

  // Putaran berikut & tutup rapat
  change(s, {type: 'nextMeetingRound', room: 'studio', prompt: 'Berapa estimasi waktunya?'});
  assert.equal(s.meetings[0].round, 2);
  assert.equal(s.meetings[0].responded.length, 0);
  change(s, {type: 'endMeeting', room: 'studio', summary: 'Sepakat mulai Senin'});
  assert.equal(s.meetings[0].active, false);
});

test('Kantor Virtual 2D & Avatar Karakter SVG merender meja rapat aktif dan bilik pegawai secara bersih', () => {
  const s = fresh(4);
  const [nara, raka] = s.members.map(m => m.id);
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Review Mingguan', mode: 'simultaneous', participants: [nara, raka]});
  const pulse = computeStudioPulse(s);
  const floor = renderStudioFloor(s, pulse, Date.parse('2026-12-04T09:00:00+07:00'));
  assert.match(floor, /ambiance-morning/);
  assert.match(floor, /RAPAT BERLANGSUNG/);
  assert.match(floor, /Review Mingguan/);
  assert.match(floor, /vo-oval-table active/);
  assert.match(floor, /char-svg/);
  assert.match(renderCharacterAvatar(s.members[1]), /<svg/);
  assert.equal(officeAmbiance(Date.parse('2026-12-04T21:00:00+07:00')).key, 'night');
});
