import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fresh, change, snapshot, synthesizeMeetingConclusion } from '../dist/team.js';
import { renderMeetingArena } from '../dist/meeting-arena.js';
import { sha256Hex } from '../backend/security.js';

// Tahap 3 — Meeting (3.1 sintesis via /agent, 3.2 tujuan + lampiran rapat,
// 3.3 potong langsung Q8 = regresi, label templat lokal saat engine inert).
// Backend BOLEH disentuh hanya di lingkup ini; tanpa migrasi SQL (record
// meeting hidup di dokumen JSONB — field summary/goal baru tanpa kolom baru).

const uiSrc = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const arenaSrc = readFileSync(new URL('../dist/meeting-arena.js', import.meta.url), 'utf8');
const floorSrc = readFileSync(new URL('../dist/studio-floor.js', import.meta.url), 'utf8');
const isoSrc = readFileSync(new URL('../dist/office-iso.js', import.meta.url), 'utf8');
const tgSrc = readFileSync(new URL('../backend/telegram.js', import.meta.url), 'utf8');

function liveMeeting({ goal, summary } = {}) {
  const s = fresh(4);
  const [m0, m1] = s.members;
  change(s, { type: 'startMeeting', room: 'studio', topic: 'Strategi Promo Q4', agenda: 'Bahas kanal', goal, mode: 'simultaneous', participants: [m0.id, m1.id] });
  change(s, { type: 'message', room: 'studio', body: 'Kesimpulan: fokus ke video pendek, 3 kali seminggu.' }, m0.id);
  change(s, { type: 'message', room: 'studio', body: 'Setuju, tambah anggaran iklan 20%.' }, m1.id);
  change(s, { type: 'addMeetingNote', room: 'studio', text: 'Fokus 3 video pendek per minggu' });
  if (summary !== undefined) change(s, { type: 'endMeeting', room: 'studio', summary });
  return { s, m0, m1 };
}

test('3.1 endMeeting TANPA summary: sintesis otomatis tersimpan ke mt.summary (jalur /agent, bukan Telegram)', () => {
  const { s } = liveMeeting();
  change(s, { type: 'endMeeting', room: 'studio' });
  const mt = s.meetings[0];
  assert.equal(mt.active, false);
  assert.ok(mt.summary && mt.summary.length > 0, 'mt.summary wajib terisi dari sintesis');
  assert.match(mt.summary, /video pendek/i, 'sintesis wajib memakai isi pesan/catatan rapat nyata');
  const mem = s.rooms[0].memory.find(m => m.kind === 'meeting');
  assert.ok(mem && mem.text.includes(mt.summary.slice(0, 40)), 'memori rapat wajib memakai ringkasan tersintesis');
  const snap = snapshot(s, 'owner');
  assert.equal(snap.meetings[0].summary, mt.summary, 'snapshot wajib membawa mt.summary');
});

test('3.1 endMeeting DENGAN summary owner: summary owner menang, sintesis tidak menimpa (jalur Telegram tetap utuh)', () => {
  const { s } = liveMeeting();
  change(s, { type: 'endMeeting', room: 'studio', summary: 'Sepakat margin 55%' });
  assert.equal(s.meetings[0].summary, 'Sepakat margin 55%');
  // Jalur Telegram tetap memanggil sintesis sendiri (2 situs) — tidak dihapus/dipindah.
  assert.equal(tgSrc.match(/synthesizeMeetingConclusion\(doc, /g)?.length, 2, 'telegram.js wajib tetap punya 2 pemanggilan sintesis');
});

test('3.1 synthesizeMeetingConclusion: action items maks 4 dari rekomendasi peserta', () => {
  const { s } = liveMeeting();
  const syn = synthesizeMeetingConclusion(s, 'studio');
  assert.ok(syn);
  assert.equal(syn.meetingId, s.meetings[0].id);
  assert.equal(syn.topic, 'Strategi Promo Q4');
  assert.ok(syn.decisions.includes('Fokus 3 video pendek per minggu'));
  assert.ok(syn.actionItems.length <= 4);
  assert.equal(syn.participantTakeaways.length, 2);
});

// --- Harness Edge /agent (pola edge-handler.test.js, dipangkas) ---
const env = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
  SUPABASE_ANON_KEY: 'anon-key-test',
  APP_ORIGIN: 'https://studio.example.com',
  OWNER_EMAILS: 'owner@example.com',
};
let handler = null;
globalThis.Deno = { env: { get: k => env[k] ?? undefined }, serve: fn => { handler = fn; } };
await import('../backend/index.ts');
const ownerId = crypto.randomUUID();
const rows = new Map();
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.pathname === '/auth/v1/user') {
    const token = (init.headers?.Authorization || '').replace(/^Bearer /, '');
    if (token === 'google-jwt-owner') return Response.json({ id: ownerId, email: 'owner@example.com', app_metadata: { providers: ['google'] } });
    return new Response('unauthorized', { status: 401 });
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.split('/')[3], method = init.method || 'GET', params = url.searchParams;
    if (table === 'muse_drive_links') return Response.json([]);
    const owner = params.get('owner_id')?.replace(/^eq\./, '');
    if (method === 'GET') { const row = rows.get(owner); return Response.json(row ? [row] : []); }
    if (method === 'POST') {
      const body = JSON.parse(init.body), row = { owner_id: body.owner_id, document: body.document, revision: 1 };
      rows.set(body.owner_id, row); return Response.json([row]);
    }
    if (method === 'PATCH') {
      const rev = Number(params.get('revision')?.replace(/^eq\./, '')), row = rows.get(owner);
      if (!row || row.revision !== rev) return Response.json([]);
      Object.assign(row, JSON.parse(init.body)); return Response.json([row]);
    }
  }
  return new Response('not found', { status: 404 });
};
const base = 'https://test.supabase.co/functions/v1/muse-team';
const reqId = () => crypto.randomUUID();
async function call(leaf, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handler(new Request(base + '/' + leaf, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
async function issueToken(memberId) {
  const token = 'muse.' + ownerId + '.' + memberId + '.' + 'b'.repeat(64);
  const hash = await sha256Hex(token);
  const r = await call('', { method: 'POST', token: 'google-jwt-owner', body: { type: 'credential', id: memberId, hash, tokenIssuedAt: new Date(Date.now() - 86400000).toISOString(), tokenExpiresAt: new Date(Date.now() + 90 * 86400000).toISOString(), requestId: reqId() } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return token;
}

test('3.1 /agent meetingConclusion: sintesis diminta owner, berlabel template-local, TANPA bump revisi', async () => {
  rows.clear();
  const init = await call('', { method: 'POST', token: 'google-jwt-owner', body: { type: 'init', name: 'Studio Uji', count: 4, requestId: reqId() } });
  assert.equal(init.status, 200, JSON.stringify(init.data));
  const [m0, m1] = init.data.members;
  const start = await call('', { method: 'POST', token: 'google-jwt-owner', body: { type: 'startMeeting', room: 'studio', topic: 'Strategi Promo Q4', agenda: 'Bahas kanal', goal: 'Putuskan 3 prioritas', mode: 'simultaneous', participants: [m0.id, m1.id], requestId: reqId() } });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const empToken = await issueToken(m0.id);
  const msg = await call('', { method: 'POST', token: empToken, body: { type: 'message', room: 'studio', body: 'Kesimpulan: fokus ke video pendek, 3 kali seminggu.', requestId: reqId() } });
  assert.equal(msg.status, 200, JSON.stringify(msg.data));
  const note = await call('', { method: 'POST', token: 'google-jwt-owner', body: { type: 'addMeetingNote', room: 'studio', text: 'Fokus 3 video pendek per minggu', requestId: reqId() } });
  assert.equal(note.status, 200, JSON.stringify(note.data));
  const revBefore = rows.get(ownerId).revision;
  const res = await call('', { method: 'POST', token: 'google-jwt-owner', body: { type: 'meetingConclusion', room: 'studio', requestId: reqId() } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.ok(res.data.meetingConclusion, 'respons wajib membawa meetingConclusion');
  assert.equal(res.data.meetingConclusion.topic, 'Strategi Promo Q4');
  assert.match(res.data.meetingConclusion.summary, /video pendek/i);
  assert.equal(res.data.meetingConclusionSource, 'template-local', 'sintesis aturan wajib berlabel templat lokal, bukan model');
  assert.equal(rows.get(ownerId).revision, revBefore, 'query sintesis tidak boleh bump revisi/menulis dokumen');
  const denied = await call('', { method: 'POST', token: empToken, body: { type: 'meetingConclusion', room: 'studio', requestId: reqId() } });  assert.equal(denied.status, 403, 'pegawai tidak boleh meminta sintesis via /agent (khusus pemilik)');
});

test('3.2 field tujuan: tersimpan di record + tampil di proyektor arena; maks 140', () => {
  const { s } = liveMeeting({ goal: 'Putuskan 3 prioritas minggu ini' });
  const mt = s.meetings[0];
  assert.equal(mt.goal, 'Putuskan 3 prioritas minggu ini');
  assert.equal(snapshot(s, 'owner').meetings[0].goal, mt.goal);
  const html = renderMeetingArena(s, { activeCount: 2 }, Date.now(), { roomId: 'studio' });
  assert.match(html, /🎯 Tujuan: Putuskan 3 prioritas minggu ini/, 'tujuan wajib tampil di arena/proyektor');
  assert.match(html, /TEMPLAT LOKAL/, 'kartu sintesis arena wajib berlabel templat lokal');
  assert.match(html, /data-op="attachMeeting" data-id="studio"/, 'arena wajib punya tombol lampirkan ke ruangan rapat');
  assert.match(uiSrc, /name="goal" maxlength="140"/, 'form buat rapat wajib punya field Tujuan maks 140');
  assert.match(uiSrc, /goal:a\.goal\|\|''/, 'submit startMeeting wajib mengirim goal ke server');
  assert.match(uiSrc, /attachMeeting.*fileForm\(null,false,null,id\)/, 'op attachMeeting wajib membuka fileForm ke ruangan rapat itu');
  assert.match(uiSrc, /function fileForm\(task,compose=false,preFile=null,roomOnly=''\)/, 'fileForm wajib terima ruangan tujuan lampiran');
  const s2 = fresh(4);
  assert.throws(() => change(s2, { type: 'startMeeting', room: 'studio', topic: 'T', goal: 'x'.repeat(141), participants: [s2.members[0].id] }), /terlalu panjang/);
  const s3 = fresh(4);
  change(s3, { type: 'startMeeting', room: 'studio', topic: 'T', participants: [s3.members[0].id] });
  assert.equal(s3.meetings[0].goal, '', 'tanpa tujuan = string kosong (opsional)');
});

test('3.2/3.1 label templat lokal di semua permukaan notulen', () => {
  assert.match(arenaSrc, /TEMPLAT LOKAL/, 'arena: kartu sintesis berlabel templat lokal');
  assert.match(floorSrc, /Templat Lokal/, 'panel lantai: sintesis sementara berlabel templat lokal');
  assert.match(uiSrc, /sintesis templat lokal dari pesan rapat \(bukan model AI\)/, 'ekspor Notulen .md berlabel templat lokal');
  assert.match(uiSrc, /disintesis otomatis \(templat lokal\)/, 'modal tutup rapat berlabel templat lokal');
});

test('3.3 Q8 regresi: flyToMeeting tetap potong langsung, tanpa tween 600 ms', () => {
  const fn = isoSrc.slice(isoSrc.indexOf('flyToMeeting(done'));
  const body = fn.slice(0, fn.indexOf('\n  }\n'));
  assert.match(body, /Potong langsung/, 'komentar potong langsung wajib ada');
  assert.match(body, /done\?\.\(\)/, 'done() dipanggil sinkron (potong, bukan tween)');
  assert.doesNotMatch(body, /setTimeout|requestAnimationFrame|600/, 'tidak boleh ada tween/penundaan di transisi rapat');
  assert.doesNotMatch(arenaSrc, /terbang|600\s*ms/i, 'arena tidak boleh menyebut transisi terbang');
});
