import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fresh, change, snapshot} from '../dist/team.js';
import {renderMarkdown, renderCsvTable, renderJsonPreview} from '../dist/markdown.js';
import {relativeTime, formatDuration, presenceTier, computeStudioPulse, extractMentions} from '../dist/ux-helpers.js';
import {renderStudioFloor} from '../dist/studio-floor.js';
import worker from '../dist/server/index.js';

test('Aksi hapus: deleteMessage, deleteTask, deleteRoom sesuai spesifikasi backend', () => {
  const s = fresh(4);
  const [a, b] = s.members.map(m => m.id);
  change(s, {type: 'room', name: 'Konten', members: [a, b]});
  const room = s.rooms.at(-1).id;
  change(s, {type: 'message', room, body: 'Pesan pertama'}, a);
  const m1 = s.seq;
  change(s, {type: 'message', room, replyTo: m1, body: 'Balasan'}, b);
  assert.throws(() => change(s, {type: 'deleteMessage', id: m1}, a), /Khusus pemilik/);
  change(s, {type: 'deleteMessage', id: m1});
  assert.equal(s.messages.some(m => m.id === m1), false);
  assert.equal(s.seq, 2, 'seq tidak boleh dipakai ulang');

  // deleteTask menghapus tugas + utasnya dan mencatat event di studio
  change(s, {type: 'task', room, title: 'Draf iklan', assignee: a});
  const tid = s.tasks[0].id;
  change(s, {type: 'message', room, task: tid, body: 'Catatan utas'}, a);
  assert.throws(() => change(s, {type: 'deleteTask', id: tid}, a), /Khusus pemilik/);
  // deleteRoom ditolak selama ada tugas terbuka
  assert.throws(() => change(s, {type: 'deleteRoom', id: room}), /tugas terbuka/);
  change(s, {type: 'deleteTask', id: tid});
  assert.equal(s.tasks.length, 0);
  assert.equal(s.messages.filter(m => m.task === tid).length, 0);
  assert.ok(s.messages.some(m => m.room === 'studio' && m.body.includes('Tugas dihapus')));

  // deleteRoom menolak studio, menerima grup tanpa tugas terbuka/jadwal aktif
  assert.throws(() => change(s, {type: 'deleteRoom', id: 'studio'}), /Grup utama/);
  change(s, {type: 'deleteRoom', id: room});
  assert.equal(s.rooms.some(r => r.id === room), false);
  assert.equal(s.messages.filter(m => m.room === room).length, 0);
});

test('Playbook multi-agen: runPlaybook + estafet otomatis hingga tahap akhir masuk tinjauan pemilik', () => {
  const s = fresh(5);
  const [nara, raka, alya, , sena] = s.members.map(m => m.id);
  change(s, {
    type: 'playbook',
    name: 'Produksi Artikel',
    description: 'Riset lalu draf lalu QA',
    room: 'studio',
    steps: [
      {title: 'Riset sumber', detail: 'Kumpulkan 3 data', output: 'Ringkasan MD', kind: 'analisis', assignee: raka, autoAdvance: true},
      {title: 'Tulis draf', detail: 'Susun naskah', output: 'Artikel MD', kind: 'konten', assignee: alya, autoAdvance: true},
      {title: 'Audit QA', detail: 'Cek fakta & ejaan', output: 'Final MD', kind: 'konten', assignee: sena, autoAdvance: true},
    ]
  });
  const pb = s.playbooks[0];
  change(s, {type: 'runPlaybook', id: pb.id, topic: 'Tren AI 2026', context: 'Target UMKM'});
  const t = s.tasks[0];
  assert.equal(t.assignee, raka);
  assert.equal(t.pipeline.stepIndex, 0);
  assert.ok(t.statusChangedAt);

  // Tahap 1 (Raka) mulai dan review -> otomatis estafet ke Tahap 2 (Alya)!
  change(s, {type: 'start', id: t.id}, raka);
  change(s, {type: 'review', id: t.id, note: 'Data riset siap'}, raka);
  assert.equal(t.assignee, alya);
  assert.equal(t.status, 'queued');
  assert.equal(t.pipeline.stepIndex, 1);

  // Tahap 2 (Alya) mulai dan review -> otomatis estafet ke Tahap 3 (Sena)!
  change(s, {type: 'start', id: t.id}, alya);
  change(s, {type: 'review', id: t.id, note: 'Draf selesai'}, alya);
  assert.equal(t.assignee, sena);
  assert.equal(t.pipeline.stepIndex, 2);

  // Tahap 3 (final) review -> masuk tinjauan pemilik!
  change(s, {type: 'start', id: t.id}, sena);
  change(s, {type: 'review', id: t.id, note: 'Lolos QA'}, sena);
  assert.equal(t.status, 'review');
  change(s, {type: 'approve', id: t.id});
  assert.equal(t.status, 'done');
  assert.ok(nara);
});

test('Shared Studio Brain: knowledge otomatis masuk workInstructions sesuai cakupan ruang', () => {
  const s = fresh(4);
  const [a, b] = s.members.map(m => m.id);
  change(s, {type: 'room', name: 'Privat A', members: [a]});
  const privRoom = s.rooms.at(-1).id;
  change(s, {type: 'knowledge', title: 'Panduan Merek', body: 'Gunakan bahasa ringkas.', room: null});
  change(s, {type: 'knowledge', title: 'SOP Privat', body: 'Rahasia ruang A.', room: privRoom});

  const snapA = snapshot(s, a);
  const snapB = snapshot(s, b);
  assert.equal(snapA.workInstructions.studioKnowledge.length, 2);
  assert.equal(snapB.workInstructions.studioKnowledge.length, 1);
  assert.equal(snapB.workInstructions.studioKnowledge[0].title, 'Panduan Merek');
  assert.ok(!JSON.stringify(snapB).includes('Rahasia ruang A'));
});

test('Renderer Markdown, CSV, dan JSON aman terhadap XSS serta memformat konten AI dengan rapi', () => {
  const unsafe = '# Judul **Penting**\n\n<script>alert(1)</script>\n\n[Bahaya](javascript:alert(1)) & [Aman](https://example.com)\n\n| Nama | Nilai |\n|---|---|\n| Raka | 95 |\n\n- [x] Selesai\n- Halo @Alya';
  const html = renderMarkdown(unsafe);
  assert.ok(!html.includes('<script>'), 'tag script harus di-escape');
  assert.ok(!html.includes('javascript:alert'), 'skema javascript: harus dibuang');
  assert.match(html, /<h2 class="md-h">Judul <strong>Penting<\/strong><\/h2>/);
  assert.match(html, /href="https:\/\/example\.com\/?"/);
  assert.match(html, /<table class="md-table">/);
  assert.match(html, /md-mention">@Alya/);

  const csvHtml = renderCsvTable('Nama,Catatan\n"Raka, Tim","<img src=x onerror=alert(1)>"');
  assert.ok(!csvHtml.includes('<img '));
  assert.match(csvHtml, /Raka, Tim/);

  const jsonHtml = renderJsonPreview('{"status":"ok"}');
  assert.match(jsonHtml, /&quot;status&quot;:\s*&quot;ok&quot;/);
});

test('UX Helpers & Studio Floor: kehadiran jujur, analitik pulse, multi-@mention, dan Denah Studio', () => {
  const now = Date.now();
  const s = fresh(4);
  s.members[0].lastSeen = new Date(now - 3 * 60000).toISOString();
  s.members[1].lastSeen = new Date(now - 25 * 60000).toISOString();
  change(s, {type: 'member', id: s.members[1].id, name: s.members[1].name, role: s.members[1].role, brief: 'Jobdesk baru'});
  assert.equal(presenceTier(s.members[0], now).tier, 'active');
  assert.equal(presenceTier(s.members[1], now).tier, 'recent');
  assert.equal(presenceTier(s.members[2], now).tier, 'quiet');
  assert.equal(relativeTime(now - 120000, now), '2 mnt lalu');
  assert.equal(formatDuration(90 * 60000), '1.5 jam');

  change(s, {type: 'task', room: 'studio', title: 'Analisis Q4', assignee: s.members[0].id});
  const tid = s.tasks[0].id;
  change(s, {type: 'start', id: tid}, s.members[0].id);
  change(s, {type: 'review', id: tid, note: 'Siap'}, s.members[0].id);
  change(s, {type: 'approve', id: tid});

  const pulse = computeStudioPulse(s, now);
  assert.equal(pulse.firstPassRate, 100);
  assert.equal(pulse.memberLoad[1].profileOutdated, true, 'profileUpdatedAt > lastSeen harus terdeteksi jujur');

  const mentions = extractMentions('Halo @Nara dan @Raka, cek hasil ini ya', s.members);
  assert.equal(mentions.length, 2);

  const floorHtml = renderStudioFloor(s, pulse);
  assert.match(floorHtml, /KANTOR VIRTUAL 2(?:\.5)?D/);
  assert.match(floorHtml, /vo-workstation/);
});

test('Build & Deploy: ETag 304, PWA manifest 200, dan prepare-deploy menyertakan migrasi ping-version & realtime', async () => {
  const manifest = await worker.fetch(new Request('https://studio.example.com/manifest.webmanifest'));
  assert.equal(manifest.status, 200);
  assert.match(manifest.headers.get('content-type'), /manifest\+json/);
  const etag = manifest.headers.get('etag');
  assert.ok(etag, 'ETag wajib dikirim');
  const notMod = await worker.fetch(new Request('https://studio.example.com/manifest.webmanifest', {headers: {'if-none-match': etag}}));
  assert.equal(notMod.status, 304);
  assert.equal(manifest.headers.get('x-frame-options'), 'SAMEORIGIN');

  const prepSrc = readFileSync(new URL('../scripts/prepare-deploy.mjs', import.meta.url), 'utf8');
  assert.match(prepSrc, /'ping-version'/);
  assert.match(prepSrc, /'realtime'/);

  // Kepatuhan CSP ketat (style-src 'self'): tidak ada atribut inline style="" di template UI.
  for (const file of ['../dist/ui.js', '../dist/studio-floor.js', '../dist/meeting-arena.js', '../dist/markdown.js', '../dist/avatars.js']) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\sstyle="/, file + ' tidak boleh memakai inline style="" agar lolos CSP style-src self');
  }
});
