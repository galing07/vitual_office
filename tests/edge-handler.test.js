import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {sha256Hex} from '../backend/security.js';
import {issueOwner} from '../backend/bridge.js';

// Tes handler Edge Function backend/index.ts secara langsung (Node 26 bisa
// membaca .ts via type-stripping). Deno di-stub; fetch Supabase dipalsukan
// in-memory. Ini membuktikan perilaku ujung-ke-ujung tiap daun, bukan
// hanya helper-nya (S-06). TIDAK menyentuh server / Supabase live.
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

const ownerId = crypto.randomUUID(), strangerId = crypto.randomUUID();
let currentGoogle = {id: ownerId, email: 'owner@example.com'};
const rows = new Map(); // owner_id -> {owner_id, document, revision}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.pathname === '/auth/v1/user') {
    const token = (init.headers?.Authorization || '').replace(/^Bearer /i, '');
    if (token === 'google-jwt-owner') return Response.json({id: currentGoogle.id, email: currentGoogle.email, app_metadata: {providers: ['google']}});
    if (token === 'google-jwt-stranger') return Response.json({id: strangerId, email: 'asing@example.com', app_metadata: {providers: ['google']}});
    return new Response('unauthorized', {status: 401});
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.split('/')[3], method = init.method || 'GET', params = url.searchParams;
    if (table === 'muse_drive_links') return Response.json([]);
    const owner = params.get('owner_id')?.replace(/^eq\./, '');
    if (method === 'GET') {const row = rows.get(owner); return Response.json(row ? [row] : []);}
    if (method === 'POST') {
      const body = JSON.parse(init.body), row = {owner_id: body.owner_id, document: body.document, revision: 1};
      rows.set(body.owner_id, row); return Response.json([row]);
    }
    if (method === 'PATCH') {
      const rev = Number(params.get('revision')?.replace(/^eq\./, '')), row = rows.get(owner);
      if (!row || row.revision !== rev) return Response.json([]);
      Object.assign(row, JSON.parse(init.body)); return Response.json([row]);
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
async function initStudio() {
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Uji', count: 5, requestId: reqId()}});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
async function issueToken(memberId, {expired = false} = {}) {
  const token = 'muse.' + ownerId + '.' + memberId + '.' + 'b'.repeat(64);
  const hash = await sha256Hex(token);
  const issuedAt = new Date(Date.now() - 86400000).toISOString();
  const expiresAt = new Date(Date.now() + (expired ? -1000 : 90 * 86400000)).toISOString();
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: memberId, hash, tokenIssuedAt: issuedAt, tokenExpiresAt: expiresAt, requestId: reqId()}});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return token;
}

beforeEach(() => {
  rows.clear();
  currentGoogle = {id: ownerId, email: 'owner@example.com'};
  env.OWNER_EMAILS = 'owner@example.com';
});

// --- T-01 -------------------------------------------------------------------
test('T-01: email tak terdaftar ditolak 403 di GET onboarding dan POST init; terdaftar lolos', async () => {
  const strangerGet = await call('', {token: 'google-jwt-stranger'});
  assert.equal(strangerGet.status, 403);
  assert.match(strangerGet.data.error, /hanya untuk pengguna yang diizinkan/);
  const strangerInit = await call('', {method: 'POST', token: 'google-jwt-stranger', body: {type: 'init', name: 'Studio Asing', count: 5, requestId: reqId()}});
  assert.equal(strangerInit.status, 403);
  const ownerGet = await call('', {token: 'google-jwt-owner'});
  assert.equal(ownerGet.status, 200);
  assert.equal(ownerGet.data.onboarding, true);
  const studio = await initStudio();
  assert.equal(studio.members.length, 5);
  assert.equal(rows.has(ownerId), true);
  assert.equal(rows.has(strangerId), false);
});

test('T-01: pemilik yang sudah punya studio tetap diizinkan walau tak ada di allowlist (grandfather)', async () => {
  env.OWNER_EMAILS = ''; // mode lama: init tanpa allowlist
  await initStudio();
  env.OWNER_EMAILS = 'lain@example.com'; // owner kini tak terdaftar
  const r = await call('', {token: 'google-jwt-owner'});
  assert.equal(r.status, 200);
  assert.equal(r.data.name, 'Studio Uji');
});

test('T-01: tanpa OWNER_EMAILS berlaku perilaku lama (email asing bisa onboarding)', async () => {
  env.OWNER_EMAILS = '';
  const r = await call('', {token: 'google-jwt-stranger'});
  assert.equal(r.status, 200);
  assert.equal(r.data.onboarding, true);
});

test('T-01: init kedua dengan requestId baru ditolak 409; ulangan requestId sama tetap 200', async () => {
  const first = reqId();
  const r1 = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Uji', count: 5, requestId: first}});
  assert.equal(r1.status, 200);
  const retry = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Uji', count: 5, requestId: first}});
  assert.equal(retry.status, 200); // idempotent
  const second = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Uji', count: 5, requestId: reqId()}});
  assert.equal(second.status, 409);
});

// --- S-02 -------------------------------------------------------------------
test('S-02: CORS menggema hanya untuk origin di allowlist, termasuk OPTIONS', async () => {
  const ok = 'https://studio.example.com', evil = 'https://evil.example';
  const a = await call('agent', {origin: ok});
  assert.equal(a.headers.get('access-control-allow-origin'), ok);
  assert.equal(a.headers.get('vary'), 'Origin');
  const b = await call('agent', {origin: evil});
  assert.equal(b.headers.get('access-control-allow-origin'), null);
  const c = await call('agent', {});
  assert.equal(c.headers.get('access-control-allow-origin'), null); // klien non-browser
  const preOk = await call('agent', {method: 'OPTIONS', origin: ok});
  assert.equal(preOk.status, 204);
  assert.equal(preOk.headers.get('access-control-allow-origin'), ok);
  const preEvil = await call('agent', {method: 'OPTIONS', origin: evil});
  assert.equal(preEvil.status, 204);
  assert.equal(preEvil.headers.get('access-control-allow-origin'), null);
});

// --- S-01 -------------------------------------------------------------------
test('S-01: token pegawai kedaluwarsa ditolak 401; token berlaku lolos', async () => {
  const studio = await initStudio();
  const memberId = studio.members[1].id;
  const expiredToken = await issueToken(memberId, {expired: true});
  const denied = await call('agent', {method: 'POST', token: expiredToken, body: {type: 'message', room: 'studio', body: 'halo', requestId: reqId()}});
  assert.equal(denied.status, 401);
  assert.match(denied.data.error, /Token kedaluwarsa/);
  const freshToken = await issueToken(memberId);
  const ok = await call('agent', {method: 'POST', token: freshToken, body: {type: 'message', room: 'studio', body: 'halo', requestId: reqId()}});
  assert.equal(ok.status, 200);
});

test('S-01: aksi credential menyimpan tokenIssuedAt/tokenExpiresAt; tanpa tanggal diberi default 90 hari', async () => {
  const studio = await initStudio();
  const [m1, m2] = studio.members;
  const issuedAt = new Date(Date.now() - 1000).toISOString(), expiresAt = new Date(Date.now() + 80 * 86400000).toISOString();
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: m1.id, hash: 'a'.repeat(64), tokenIssuedAt: issuedAt, tokenExpiresAt: expiresAt, requestId: reqId()}});
  assert.equal(r.status, 200);
  const saved = r.data.members.find(m => m.id === m1.id);
  assert.equal(saved.tokenIssuedAt, issuedAt);
  assert.equal(saved.tokenExpiresAt, expiresAt);
  const r2 = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: m2.id, hash: 'b'.repeat(64), requestId: reqId()}});
  assert.equal(r2.status, 200);
  const def = r2.data.members.find(m => m.id === m2.id);
  assert.ok(Date.parse(def.tokenExpiresAt) - Date.now() > 89 * 86400000);
  assert.ok(Date.parse(def.tokenExpiresAt) - Date.now() <= 90 * 86400000);
  // Cabut: tanggal ikut terhapus.
  const r3 = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: m2.id, hash: null, requestId: reqId()}});
  assert.equal(r3.data.members.find(m => m.id === m2.id).linked, false);
});

test('S-01: token lama tanpa tanggal tidak langsung dicabut; tenggat 90 hari dicap saat dipakai', async () => {
  const studio = await initStudio();
  const memberId = studio.members[1].id;
  const token = 'muse.' + ownerId + '.' + memberId + '.' + 'c'.repeat(64);
  rows.get(ownerId).document.members[1].tokenHash = await sha256Hex(token); // simulasi member pra-S-01
  const r = await call('agent', {token});
  assert.equal(r.status, 200);
  const stamped = rows.get(ownerId).document.members[1].tokenExpiresAt;
  assert.ok(stamped, 'tokenExpiresAt harus dicap');
  assert.ok(Date.parse(stamped) - Date.now() > 89 * 86400000);
});

// --- S-06: negatif tiap daun --------------------------------------------------
test('S-06: tanpa token 401; token Google salah 401; token muse. format salah 401', async () => {
  assert.equal((await call('agent', {})).status, 401);
  assert.equal((await call('agent', {token: 'token-acak'})).status, 401);
  assert.equal((await call('agent', {token: 'muse.bukan-uuid'})).status, 401);
});

test('S-06: token muse. dengan hash salah 401; daun /agent menolak token studio.', async () => {
  const studio = await initStudio();
  const memberId = studio.members[1].id;
  const wrong = 'muse.' + ownerId + '.' + memberId + '.' + 'd'.repeat(64); // hash belum diterbitkan
  const r = await call('agent', {method: 'POST', token: wrong, body: {type: 'message', room: 'studio', body: 'x', requestId: reqId()}});
  assert.equal(r.status, 401);
  assert.match(r.data.error, /dicabut atau token salah/);
  const keys = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const priv = await crypto.subtle.exportKey('jwk', keys.privateKey);
  const studioToken = await issueOwner(ownerId, ownerId, priv, Date.now());
  assert.equal((await call('agent', {token: studioToken})).status, 401);
});

test('S-06: daun status menolak token studio. berkunci salah; drive-file tanpa grant 403; drive-sync lease salah 403', async () => {
  const keys = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const priv = await crypto.subtle.exportKey('jwk', keys.privateKey);
  const bad = await issueOwner(ownerId, ownerId, priv, Date.now());
  assert.equal((await call('status', {token: bad})).status, 401);
  const noGrant = await call('drive-file', {query: '?studio=muse_workspaces/' + ownerId});
  assert.equal(noGrant.status, 403);
  const wrongLease = await call('drive-sync', {method: 'POST', token: crypto.randomUUID(), body: {studio: 'muse_workspaces/' + ownerId}});
  assert.equal(wrongLease.status, 403);
  const notUuid = await call('drive-sync', {method: 'POST', token: 'bukan-uuid', body: {studio: 'muse_workspaces/' + ownerId}});
  assert.equal(notUuid.status, 403);
});

// --- S-05 -------------------------------------------------------------------
test('S-05: pesan ke-10.001 ditolak 413', async () => {
  await initStudio();
  const row = rows.get(ownerId);
  row.document.messages = Array.from({length: 10000}, (_, i) => ({id: i + 1, room: 'studio', actor: 'owner', body: 'x'}));
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'satu lagi', requestId: reqId()}});
  assert.equal(r.status, 413);
  assert.match(r.data.error, /10\.000/);
});

// --- regresi ------------------------------------------------------------------
test('Regresi: openapi.json publik tetap 200; snapshot owner tetap memuat anggota', async () => {
  const spec = await call('openapi.json', {});
  assert.equal(spec.status, 200);
  assert.equal(spec.data.info.title, 'Ruang Muse');
  const studio = await initStudio();
  assert.equal(studio.name, 'Studio Uji');
});

// --- Fase 2 server (R-3/R-6/R-8) --------------------------------------------
// R-3: short-circuit sinceRevision berlaku untuk pegawai (dulu hanya pemilik).
test('Fase2 R-3: GET /agent?after=0&sinceRevision=<rev> pegawai jawab unchanged tanpa snapshot', async () => {
  const studio = await initStudio();
  const memberId = studio.members[0].id;
  const token = await issueToken(memberId);
  const snap = await call('agent', {token});
  assert.equal(snap.status, 200);
  const rev = snap.data.revision;
  const same = await call('agent', {token, query: '?after=0&sinceRevision=' + rev});
  assert.equal(same.status, 200);
  assert.equal(same.data.unchanged, true);
  assert.equal(same.data.self, memberId);
  assert.equal(same.data.revision, rev);
  assert.equal(same.data.messages, undefined);
  const stale = await call('agent', {token, query: '?after=0&sinceRevision=' + (rev - 1)});
  assert.equal(stale.status, 200);
  assert.equal(stale.data.unchanged, undefined);
  assert.ok(Array.isArray(stale.data.messages));
  const ownerSame = await call('', {token: 'google-jwt-owner', query: '?after=0&sinceRevision=' + rev});
  assert.equal(ownerSame.data.unchanged, true);
  assert.equal(ownerSame.data.owner, ownerId);
});

// R1 (tindak lanjut Fase 2): short-circuit sinceRevision TIDAK BOLEH jalan
// sebelum cek employeeTokenStatus. Token kedaluwarsa/dicabut yang menebak
// revisi saat ini harus 401, bukan 200 {unchanged:true} (oracle 1-bit).
test('R1: GET /agent?sinceRevision=<rev> token pegawai kedaluwarsa/dicabut jawab 401; token valid tetap 200 unchanged', async () => {
  const studio = await initStudio();
  const memberId = studio.members[1].id;
  const token = await issueToken(memberId);
  const snap = await call('agent', {token});
  assert.equal(snap.status, 200);
  const rev = snap.data.revision;
  const valid = await call('agent', {token, query: '?after=0&sinceRevision=' + rev});
  assert.equal(valid.status, 200);
  assert.equal(valid.data.unchanged, true);
  // Token yang sama, kini diterbitkan ulang sebagai kedaluwarsa.
  // PENTING: penerbitan ulang menaikkan revisi dokumen — baca revisi
  // SAAT INI sesudahnya; bila memakai rev lama, short-circuit tak
  // terpicu dan tes lolos vakum (401 lewat jalur biasa).
  await issueToken(memberId, {expired: true});
  const rev2 = rows.get(ownerId).revision;
  const expired = await call('agent', {token, query: '?after=0&sinceRevision=' + rev2});
  assert.equal(expired.status, 401);
  assert.match(expired.data.error, /Token kedaluwarsa/);
  assert.equal(expired.data.unchanged, undefined);
  // Token dengan hash yang tidak pernah diterbitkan (dicabut/salah).
  const revoked = 'muse.' + ownerId + '.' + memberId + '.' + 'd'.repeat(64);
  const denied = await call('agent', {token: revoked, query: '?after=0&sinceRevision=' + rev2});
  assert.equal(denied.status, 401);
  assert.match(denied.data.error, /dicabut atau token salah/);
  assert.equal(denied.data.unchanged, undefined);
});

// R1: /wait dan /stream sudah cek token dulu (penjaga regresi) — token
// kedaluwarsa + sinceRevision benar tetap 401, bukan menunggu/mengalir.
test('R1: GET /wait dan /stream token pegawai kedaluwarsa + sinceRevision benar jawab 401', async () => {
  const studio = await initStudio();
  const memberId = studio.members[1].id;
  const token = await issueToken(memberId, {expired: true});
  const rev = rows.get(ownerId).revision;
  const w = await call('wait', {token, query: '?after=0&sinceRevision=' + rev + '&timeout=1'});
  assert.equal(w.status, 401);
  assert.match(w.data.error, /Token kedaluwarsa/);
  const s = await call('stream', {token, query: '?after=0&sinceRevision=' + rev});
  assert.equal(s.status, 401);
  assert.match(s.data.error, /Token kedaluwarsa/);
});

// R-6: GET baca hanya menambal lastSeen bila sudah >5 menit (bukan >=60 dtk).
test('Fase2 R-6: GET /agent pegawai tidak PATCH bila lastSeen 61 dtk lalu; PATCH bila 301 dtk lalu', async () => {
  const studio = await initStudio();
  const memberId = studio.members[0].id;
  const token = await issueToken(memberId);
  const m = () => rows.get(ownerId).document.members.find(x => x.id === memberId);
  await call('agent', {token}); // GET pertama: lastSeen null -> PATCH sekali, lastSeen=now
  m().lastSeen = new Date(Date.now() - 61_000).toISOString();
  const rev61 = rows.get(ownerId).revision;
  const r61 = await call('agent', {token});
  assert.equal(r61.status, 200);
  assert.equal(rows.get(ownerId).revision, rev61, '61 dtk: tidak boleh PATCH');
  m().lastSeen = new Date(Date.now() - 301_000).toISOString();
  const r301 = await call('agent', {token});
  assert.equal(r301.status, 200);
  assert.equal(rows.get(ownerId).revision, rev61 + 1, '301 dtk: harus PATCH sekali');
  assert.ok(Date.now() - Date.parse(m().lastSeen) < 5000);
});

// R-6: beat lastSeen di /wait ikut ambang 5 menit.
test('Fase2 R-6: GET /wait pegawai tidak PATCH bila lastSeen 61 dtk lalu', async () => {
  const studio = await initStudio();
  const memberId = studio.members[0].id;
  const token = await issueToken(memberId);
  const m = () => rows.get(ownerId).document.members.find(x => x.id === memberId);
  await call('agent', {token});
  m().lastSeen = new Date(Date.now() - 61_000).toISOString();
  const revBefore = rows.get(ownerId).revision;
  const r = await call('wait', {token, query: '?after=0&timeout=1'});
  assert.equal(r.status, 200);
  assert.equal(rows.get(ownerId).revision, revBefore, '61 dtk: /wait tidak boleh PATCH');
});

// R-8: limit/tail opt-in di GET /agent; limit tidak sah ditolak 400.
test('Fase2 R-8: GET /agent?limit paging + tail pesan terakhir; default pemilik tetap tanpa batas', async () => {
  await initStudio();
  for (let i = 1; i <= 5; i++) {
    const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'Pesan ' + i, requestId: reqId()}});
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  const all = await call('', {token: 'google-jwt-owner'});
  assert.equal(all.data.messages.length, 5); // default tidak berubah
  const p1 = await call('', {token: 'google-jwt-owner', query: '?after=0&limit=2'});
  assert.equal(p1.data.messages.length, 2);
  assert.equal(p1.data.hasMore, true);
  assert.deepEqual(p1.data.messages.map(m => m.body), ['Pesan 1', 'Pesan 2']);
  const p2 = await call('', {token: 'google-jwt-owner', query: '?after=' + p1.data.cursor + '&limit=2'});
  assert.deepEqual(p2.data.messages.map(m => m.body), ['Pesan 3', 'Pesan 4']);
  const tail = await call('', {token: 'google-jwt-owner', query: '?after=0&tail=1&limit=2'});
  assert.deepEqual(tail.data.messages.map(m => m.body), ['Pesan 4', 'Pesan 5']);
  assert.equal(tail.data.hasMore, false);
  assert.equal((await call('', {token: 'google-jwt-owner', query: '?after=0&limit=0'})).status, 400);
  assert.equal((await call('', {token: 'google-jwt-owner', query: '?after=0&limit=1001'})).status, 400);
  assert.equal((await call('', {token: 'google-jwt-owner', query: '?after=0&limit=abc'})).status, 400);
});
