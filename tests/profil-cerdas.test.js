import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fresh, change, profileCompleteness, memberStats, compileDirective,
  directiveCore, DIRECTIVE_PROTOCOLS, ROLE_TEMPLATES_STUDIO,
  ROLE_SKILL_TREES, matchExpertFramework, skillRank,
} from '../backend/team.js';

// Profil Cerdas (Fase 2): P1 pratinjau + regroup + versi,
// P2 templat peran studio + skill awal, P3 meter kelengkapan, P4 hint,
// P5 info cerdas.

const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const cssSrc = readFileSync(new URL('../dist/style.css', import.meta.url), 'utf8');
const backendSrc = readFileSync(new URL('../backend/team.js', import.meta.url), 'utf8');
const distTeamSrc = readFileSync(new URL('../dist/team.js', import.meta.url), 'utf8');

const FULL = {
  name: 'Kirana', nickname: 'Kiki', role: 'Growth', address: 'Pak Direktur',
  avatar: '4', specialties: 'Eksperimen funnel, copywriting, analisis metrik',
  brief: 'Merancang dan menjalankan eksperimen pertumbuhan: funnel, copy, dan metrik — dengan laporan mingguan yang bisa dieksekusi tim.',
  deliverables: 'Laporan eksperimen tiap Jumat: hipotesis, angka, dan 3 aksi lanjut.',
  style: 'Singkat, berbasis angka.', instructions: 'Eksperimen di bawah Rp500 ribu jalan sendiri.',
  memory: 'Audiens utama: orang tua siswa SD.', autonomy: 'proactive',
  workStyle: 'analytical', cognitiveDepth: 'architect',
};

test('P2: templat 6 peran studio + default + pohon skill sah', () => {
  assert.equal(ROLE_TEMPLATES_STUDIO.length, 6, 'tepat 6 peran baku');
  const roles = ROLE_TEMPLATES_STUDIO.map(t => t[0]);
  assert.deepEqual(roles, ['Asisten CEO', 'Security Engineer', 'Konten & Marketing', 'Website & Infrastruktur', 'Engineering', 'Growth']);
  for (const t of ROLE_TEMPLATES_STUDIO) {
    assert.ok(Object.hasOwn(ROLE_SKILL_TREES, t[1]), `pohon ${t[1]} ada di ROLE_SKILL_TREES (${t[0]})`);
    assert.ok(['guided', 'autonomous', 'proactive'].includes(t[2]), `autonomy sah (${t[0]})`);
    assert.ok(['executive', 'analytical', 'creative', 'technical'].includes(t[3]), `workStyle sah (${t[0]})`);
    assert.ok(t[5].length >= 80, `contoh jobdesk ${t[0]} ≥80 karakter (bukan contoh tipis)`);
    assert.ok(t[6].trim() && t[7].trim() && t[8].trim() && t[9].trim(), `teks panjang ${t[0]} terisi semua`);
  }
  // D2: Asisten CEO satu-satunya L3 Proaktif + boardroom.
  const ceo = ROLE_TEMPLATES_STUDIO[0];
  assert.equal(ceo[2], 'proactive'); assert.equal(ceo[4], 'boardroom');
  assert.ok(ROLE_TEMPLATES_STUDIO.slice(1).every(t => t[2] === 'autonomous'), '5 peran lain mandiri (L2)');
  // D9: Security Engineer mendapat templat Security Engineer.
  assert.equal(ROLE_TEMPLATES_STUDIO[1][0], 'Security Engineer');
});

test('P3: meter kelengkapan — kosong 0%, seed 38%, penuh 100%, brief tipis 7 poin', () => {
  const empty = profileCompleteness({});
  assert.equal(empty.pct, 0, 'profil kosong = 0%');
  assert.equal(empty.missing.length, 11, '11 field kosong (10 isi + jobdesk)');
  assert.equal(empty.defaultsLeft, 3, 'ketiga pilihan cara kerja masih default');
  const seed = profileCompleteness(fresh(6).members[5]); // Kirana seed
  assert.equal(seed.pct, 38, 'seed Kirana = 38% (raw 32/85)');
  assert.equal(seed.missing.find(x => x.key === 'brief')?.label, 'Jobdesk (terlalu pendek)');
  assert.equal(seed.missing.find(x => x.key === 'brief')?.weight, 8, 'jobdesk tipis menyisakan 8 poin');
  const full = profileCompleteness(FULL);
  assert.equal(full.pct, 100, 'profil lengkap = 100%');
  assert.deepEqual(full.missing, [], 'tidak ada field kosong');
  assert.equal(full.defaultsLeft, 0, 'tidak ada default tersisa');
  // Bobot mentah total 85 (bukan 100 seperti klaim rencana §3) — dinormalisasi.
  const thin = profileCompleteness({ ...FULL, brief: 'Merancang eksperimen pertumbuhan.' });
  assert.equal(thin.pct, 91, 'brief 36 karakter: 77/85 = 91% (kehilangan 8 poin)');
});

test('P5: memberStats sama dengan hitungan tangan dari fixture', () => {
  const s = fresh(6);
  const m = s.members[5]; // Kirana
  m.xp = 230; m.profileUpdatedAt = '2026-12-07T05:00:00.000Z'; m.lastSeen = '2026-12-07T04:00:00.000Z';
  m.skills = [{ name: 'Analisis Metrik', level: 3, xp: 90 }, { name: 'Copywriting', level: 1, xp: 5 }];
  m.lessons = [{ title: 'Jangan janjikan angka', pinned: true }, { title: 'Cek live dulu' }];
  const now = Date.now();
  const mk = (id, status, daysAgo) => ({ id, assignee: m.id, status, statusChangedAt: new Date(now - daysAgo * 864e5).toISOString() });
  s.tasks = [mk('a', 'done', 2), mk('b', 'done', 9), mk('c', 'queued', 0), mk('d', 'review', 0), mk('e', 'active', 0)];
  s.messages = [{ id: 1, actor: m.id, body: 'Laporan funnel minggu ini sudah siap.' }];
  const st = memberStats(m, s);
  assert.deepEqual(st.rank, skillRank(230), 'rank = skillRank(xp)');
  assert.equal(st.doneWeek, 1, 'hanya done ≤7 hari (9 hari lalu tidak dihitung)');
  assert.equal(st.queued, 1); assert.equal(st.inReview, 1);
  assert.deepEqual(st.topSkills.map(x => x.name), ['Analisis Metrik', 'Copywriting']);
  assert.equal(st.pinned, 1, '1 pelajaran dikunci');
  assert.equal(st.lastMsg.body, 'Laporan funnel minggu ini sudah siap.');
  assert.equal(st.outdated, true, 'profileUpdatedAt sesudah lastSeen = outdated');
});

test('P1: compileDirective = directiveCore + 6 paragraf protokol (identik byte)', () => {
  assert.equal(DIRECTIVE_PROTOCOLS.length, 6, 'kode punya 6 paragraf protokol (rencana menyebut 5 — koreksi terhadap kode)');
  assert.ok(DIRECTIVE_PROTOCOLS.join('\n').includes('PRINSIP KETANGKASAN'), 'protokol memuat PRINSIP KETANGKASAN');
  assert.ok(!directiveCore(FULL).includes('PRINSIP KETANGKASAN'), 'core tidak memuat paragraf protokol');
  assert.equal(compileDirective(FULL), directiveCore(FULL) + '\n' + DIRECTIVE_PROTOCOLS.join('\n'), 'identitas compile = core + protokol');
  assert.match(compileDirective(FULL), /Standar hasil wajib/, 'standar hasil masuk directive bila terisi');
  assert.doesNotMatch(compileDirective({ ...FULL, deliverables: '' }), /Standar hasil wajib/, 'baris standar hasil hilang bila kosong');
});

test('P2: starterSkills — tambah 5, lewati duplikat, XP anggota tetap, tree salah + non-owner throw', () => {
  const s = fresh(6);
  const m = s.members[5]; // Kirana → Growth
  assert.equal(m.xp || 0, 0, 'XP awal 0');
  change(s, { type: 'starterSkills', id: m.id, tree: 'growth' }, 'owner');
  assert.equal(m.skills.length, 5, '5 skill pertama pohon growth');
  assert.ok(m.skills.every(sk => sk.level === 1), 'semua Lv 1');
  assert.equal(m.xp || 0, 0, 'XP anggota TIDAK berubah (tanpa awardXp)');
  assert.equal(m.skills[0].name, ROLE_SKILL_TREES.growth[0][0], 'skill pertama = awal pohon');
  change(s, { type: 'starterSkills', id: m.id, tree: 'growth' }, 'owner');
  assert.equal(m.skills.length, 5, 'panggilan kedua tidak menambah (duplikat dilewati)');
  assert.throws(() => change(s, { type: 'starterSkills', id: m.id, tree: 'tidak-ada' }, 'owner'), /Pohon skill tidak sah/);
  assert.throws(() => change(s, { type: 'starterSkills', id: m.id, tree: 'growth' }, m.id), /Khusus pemilik/);
});

test('P4: framework Website & Infrastruktur tercocok engineering (bukan default coordinator)', () => {
  const fw = matchExpertFramework({ role: 'Website & Infrastruktur', specialties: 'Deploy dan server', brief: 'Mengelola website' });
  assert.equal(fw.id, 'engineering', 'kata website/server/infrastruktur memetakan ke engineering');
});

test('Profil Cerdas: backend/team.js tetap sinkron dengan dist/team.js', () => {
  assert.equal(backendSrc, distTeamSrc, 'build menyalin backend→dist; edit hanya di backend');
});

test('Profil Cerdas: modal edit berisi meter, pratinjau, langkah, dan tombol templat (sumber ui.js)', () => {
  for (const frag of [
    'profile-meter', 'pc-pct', 'pc-missing', 'pc-bar', 'pc-defaults',
    'pc-preview', 'copyDirective', 'pc-preview-note',
    'Langkah 1', 'Langkah 2', 'Langkah 3', 'Gaya kerja dan konteks lanjutan',
    'applyStudioTemplate', 'applyTemplateRec', 'applyStarterSkills',
    'pc-hint-brief', 'pc-hint-deliv', 'pc-hint-avatar', 'pc-nickwarn', 'undoNickname',
    'focusProfileField', 'profileStatsHtml', 'refreshProfileSmart', 'updateProfilePreview',
    'Profil ', '% · Lengkapi', 'profileCompleteness(m)',
  ]) assert.ok(uiSrc.includes(frag), `ui.js memuat "${frag}"`);
  assert.ok(uiSrc.includes('ROLE_TEMPLATES_STUDIO'), 'ui.js memakai templat peran studio (bukan roles seed)');
  assert.doesNotMatch(uiSrc, /Mulai dari profil kosong/, 'select templat seed lama sudah diganti');
  assert.ok(uiSrc.includes("Profil terakhir diubah"), 'baris versi/terakhir diubah ada');
  for (const cls of ['.profile-meter', '.pc-bar', '.pc-missing', '.pc-count', '.pc-hint', '.pc-warn', '.pc-step', '.field-changed']) {
    assert.ok(cssSrc.includes(cls), `style.css memuat ${cls}`);
  }
});
