import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {sha256Hex} from '../backend/security.js';

// Tes GET /muse-team/ping (spec 1.6.0) + counter versi durable.
// Harness sama seperti tests/edge-handler.test.js (Deno di-stub, fetch
// Supabase dipalsukan in-memory), ditambah EMULASI TRIGGER
// backend/ping-version.sql di mock: setiap INSERT workspace menaikkan
// versi 1; setiap PATCH menaikkan versi 1 HANYA bila isi dokumen berubah
// di luar field volatil (lastSeen, tokenExpiresAt, tokenIssuedAt).
// Emulasi ini membuktikan perilaku handler + kontrak trigger; SQL trigger
// itu sendiri TIDAK bisa diuji di sini (butuh Postgres live) — verifikasi
// SQL wajib dilakukan owner sesudah migrasi diterapkan di Supabase.
// TIDAK menyentuh server / Supabase live.
const env = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
  SUPABASE_ANON_KEY: 'anon-key-test',
  APP_ORIGIN: 'https://studio.example.com',
  APP_ALLOWED_ORIGINS: 'https://alt.studio.example.com',
  OWNER_EMAILS: 'owner@example.com',
};
let handler = null;
globalThis.Deno = {env: {get: k => env[k] ?? undefined}, serve: fn => {handler = fn;}};
await import('../backend/index.ts');

const ownerId = crypto.randomUUID();
let currentGoogle = {id: ownerId, email: 'owner@example.com'};
const rows = new Map(); // owner_id -> {owner_id, document, revision}
let version = 0; // emulasi public.muse_version (id=1)
let versionTableBroken = false; // simulasi migrasi belum diterapkan

// Proyeksi isi dokumen seperti public.muse_version_content(): buang field
// volatil anggota sebelum membandingkan.
function contentOf(doc) {
  const copy = JSON.parse(JSON.stringify(doc));
  if (Array.isArray(copy.members)) {
    for (const m of copy.members) {
      delete m.lastSeen; delete m.tokenExpiresAt; delete m.tokenIssuedAt;
    }
  }
  return JSON.stringify(copy);
}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.pathname === '/auth/v1/user') {
    const token = (init.headers?.Authorization || '').replace(/^Bearer /i, '');
    if (token === 'google-jwt-owner') return Response.json({id: currentGoogle.id, email: currentGoogle.email, app_metadata: {providers: ['google']}});
    return new Response('unauthorized', {status: 401});
  }
  if (url.pathname.startsWith('/storage/v1/')) {
    if (url.pathname.includes('/bucket/ruang-muse-media-v1') && (init.method || 'GET') === 'GET') return new Response('no bucket', {status: 404});
    if (url.pathname.endsWith('/bucket') && init.method === 'POST') return Response.json({});
    if (url.pathname.includes('/object/upload/sign/')) return Response.json({url: '/storage/v1/object/sign/x'});
    if (url.pathname.includes('/object/authenticated/')) {
      // Berkas uji: brief.pdf, 25 byte, application/pdf.
      return new Response(null, {status: 206, headers: {'content-range': 'bytes 0-0/25', 'content-type': 'application/pdf'}});
    }
    return new Response('not found', {status: 404});
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.split('/')[3], method = init.method || 'GET', params = url.searchParams;
    if (table === 'muse_version') {
      if (versionTableBroken) return new Response('not found', {status: 404});
      return Response.json([{id: 1, version}]);
    }
    if (table === 'muse_drive_links') return Response.json([]);
    const owner = params.get('owner_id')?.replace(/^eq\./, '');
    if (method === 'GET') {const row = rows.get(owner); return Response.json(row ? [row] : []);}
    if (method === 'POST') {
      const body = JSON.parse(init.body), row = {owner_id: body.owner_id, document: body.document, revision: 1};
      rows.set(body.owner_id, row); version += 1; // trigger: INSERT
      return Response.json([row]);
    }
    if (method === 'PATCH') {
      const rev = Number(params.get('revision')?.replace(/^eq\./, '')), row = rows.get(owner);
      if (!row || row.revision !== rev) return Response.json([]);
      const body = JSON.parse(init.body);
      if (contentOf(row.document) !== contentOf(body.document)) version += 1; // trigger: UPDATE isi berubah
      Object.assign(row, body); return Response.json([row]);
    }
  }
  return new Response('not found', {status: 404});
};

const base = 'https://test.supabase.co/functions/v1/muse-team';
const reqId = () => crypto.randomUUID();
async function call(leaf, {method = 'GET', token, body, origin, query = ''} = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (origin) headers.Origin = origin;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handler(new Request(base + '/' + leaf + query, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  let data = null;
  try {data = await res.json();} catch {}
  return {status: res.status, data, headers: res.headers};
}
async function ping() {
  const r = await call('ping', {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
async function versionNow() { return (await ping()).version; }
async function initStudio() {
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Uji', count: 5, requestId: reqId()}});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
async function issueToken(memberId) {
  const token = 'muse.' + ownerId + '.' + memberId + '.' + 'b'.repeat(64);
  const hash = await sha256Hex(token);
  const issuedAt = new Date(Date.now() - 86400000).toISOString();
  const expiresAt = new Date(Date.now() + 90 * 86400000).toISOString();
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: memberId, hash, tokenIssuedAt: issuedAt, tokenExpiresAt: expiresAt, requestId: reqId()}});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return token;
}
async function post(body, token = 'google-jwt-owner') {
  const r = await call('', {method: 'POST', token, body: {requestId: reqId(), ...body}});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}

beforeEach(() => {
  rows.clear();
  version = 0;
  versionTableBroken = false;
  currentGoogle = {id: ownerId, email: 'owner@example.com'};
});

// --- (a) ping tanpa token ----------------------------------------------------
test('P-01a: ping tanpa token 200 dengan HANYA version + serverTime', async () => {
  const before = Date.now();
  const data = await ping();
  assert.deepEqual(Object.keys(data).sort(), ['serverTime', 'version']);
  assert.equal(typeof data.version, 'number');
  assert.ok(Number.isSafeInteger(data.version) && data.version >= 0);
  const t = Date.parse(data.serverTime);
  assert.ok(Number.isFinite(t), 'serverTime harus ISO-8601');
  assert.ok(Math.abs(t - before) < 10000, 'serverTime harus waktu server saat ini');
  assert.equal(data.version, 0, 'belum ada penulisan -> versi 0');
});

test('P-01a: ping mengabaikan auth — token sampah tetap 200; POST ping 405', async () => {
  const bad = await call('ping', {token: 'token-acak'});
  assert.equal(bad.status, 200);
  assert.deepEqual(Object.keys(bad.data).sort(), ['serverTime', 'version']);
  assert.equal((await call('ping', {method: 'POST', body: {}})).status, 405);
});

// --- (b) version naik tepat 1 per jenis penulisan ---------------------------
test('P-01b: version naik tepat 1 sesudah init, message, task, schedule, prepareFile, publishFile, cancelSchedule, credential', async () => {
  assert.equal(await versionNow(), 0);
  const studio = await initStudio();
  assert.equal(await versionNow(), 1, 'init (INSERT) +1');
  const memberId = studio.members[1].id;

  await post({type: 'message', room: 'studio', body: 'halo'});
  assert.equal(await versionNow(), 2, 'message +1');

  const taskRes = await post({type: 'task', room: 'studio', title: 'Riset A', assignee: memberId});
  assert.equal(await versionNow(), 3, 'task +1');

  const schedRes = await post({type: 'schedule', room: 'studio', title: 'Jadwal B', assignee: memberId, nextAt: Date.now() + 3600000, repeat: 'once'});
  assert.equal(await versionNow(), 4, 'schedule +1');
  const scheduleId = schedRes.schedules[0].id;
  assert.ok(scheduleId, 'jadwal harus ada di snapshot');

  const prep = await post({type: 'prepareFile', room: 'studio', name: 'brief.pdf', size: 25});
  assert.equal(await versionNow(), 5, 'prepareFile +1');
  assert.ok(prep.fileId && prep.uploadUrl, 'prepareFile harus mengembalikan fileId + uploadUrl');

  const pub = await post({type: 'publishFile', fileId: prep.fileId, body: 'Cek halaman 2.'});
  assert.equal(await versionNow(), 6, 'publishFile +1');
  assert.equal(pub.published, true);

  await post({type: 'cancelSchedule', id: scheduleId});
  assert.equal(await versionNow(), 7, 'cancelSchedule +1');

  await post({type: 'credential', id: memberId, hash: 'a'.repeat(64)});
  assert.equal(await versionNow(), 8, 'credential +1');
  assert.equal(taskRes.tasks.length, 1);
});

// --- (b-negatif) baca saja tidak menaikkan ----------------------------------
test('P-01b: baca saja tidak menaikkan versi — termasuk heartbeat lastSeen', async () => {
  const studio = await initStudio();
  assert.equal(await versionNow(), 1);
  const memberId = studio.members[1].id;
  const token = await issueToken(memberId); // credential +1
  assert.equal(await versionNow(), 2);

  const read = await call('agent', {token});
  assert.equal(read.status, 200);
  assert.equal(await versionNow(), 2, 'GET segar tidak menaikkan');

  // LastSeen basi >60 detik: GET memicu PATCH heartbeat di handler.
  rows.get(ownerId).document.members[1].lastSeen = new Date(Date.now() - 120000).toISOString();
  const read2 = await call('agent', {token});
  assert.equal(read2.status, 200);
  assert.ok(rows.get(ownerId).document.members[1].lastSeen, 'heartbeat harus tersimpan');
  assert.equal(await versionNow(), 2, 'PATCH heartbeat lastSeen saja TIDAK menaikkan versi');

  // Ulangan requestId sama (retry idempotent) tidak menulis ulang.
  const rid = reqId();
  const first = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'sekali', requestId: rid}});
  assert.equal(first.status, 200);
  const v = await versionNow();
  const retry = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'sekali', requestId: rid}});
  assert.equal(retry.status, 200);
  assert.equal(await versionNow(), v, 'ulangan requestId sama tidak menaikkan lagi');
});

// --- (c) penulisan bersamaan -------------------------------------------------
test('P-01c: dua penulisan bersamaan tidak menghilangkan kenaikan (+2 tepat)', async () => {
  await initStudio();
  assert.equal(await versionNow(), 1);
  const [r1, r2] = await Promise.all([
    call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'satu', requestId: reqId()}}),
    call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'dua', requestId: reqId()}}),
  ]);
  assert.equal(r1.status, 200, JSON.stringify(r1.data));
  assert.equal(r2.status, 200, JSON.stringify(r2.data));
  assert.equal(await versionNow(), 3, 'dua message bersamaan = +2, bukan +1');
  assert.equal(rows.get(ownerId).document.messages.length, 2);
});

// --- (d) tidak ada kebocoran data --------------------------------------------
test('P-01d: respons ping tidak membocorkan isi studio apa pun', async () => {
  const studio = await initStudio();
  await post({type: 'message', room: 'studio', body: 'RAHASIA-12345'});
  await post({type: 'task', room: 'studio', title: 'Tugas Rahasia', assignee: studio.members[1].id});
  const data = await ping();
  const raw = JSON.stringify(data);
  assert.equal(Object.keys(data).length, 2);
  for (const leak of ['RAHASIA-12345', 'Tugas Rahasia', 'Studio Uji', 'members', 'tasks', 'messages', 'schedules', 'owner', 'self', ownerId]) {
    assert.ok(!raw.includes(leak), 'ping membocorkan: ' + leak);
  }
});

// --- degradasi + spek ---------------------------------------------------------
test('P-01e: tabel versi belum ada -> ping 503 yang jujur, bukan versi palsu', async () => {
  versionTableBroken = true;
  const r = await call('ping', {});
  assert.equal(r.status, 503);
  assert.match(r.data.error, /belum dapat dijangkau/);
});

test('P-01e: openapi.json versi 1.8.1 memuat /ping publik tanpa security serta /wait & /agent (tanpa /stream agar ramah-Muse)', async () => {
  const spec = await call('openapi.json', {});
  assert.equal(spec.status, 200);
  assert.equal(spec.data.info.version, '1.8.1');
  const pingOp = spec.data.paths['/ping']?.get;
  assert.ok(pingOp, '/ping harus ada di spec');
  assert.equal(pingOp.operationId, 'getVersion');
  assert.deepEqual(pingOp.security, []);
  assert.deepEqual(Object.keys(pingOp.responses['200'].content['application/json'].schema.properties).sort(), ['serverTime', 'version']);
  assert.deepEqual(pingOp.responses['200'].content['application/json'].schema.required.sort(), ['serverTime', 'version']);
  assert.ok(spec.data.paths['/agent'], '/agent tetap ada');
  assert.ok(spec.data.paths['/wait']?.get, '/wait long-polling harus ada di spec');
  assert.equal(spec.data.paths['/stream'], undefined, '/stream SSE tidak dipublikasikan di openapi.json agar parser Muse stabil');
});
