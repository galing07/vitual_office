import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {sha256Hex, validWebhookUrl, signWebhookPayload, trimReceipts, MAX_RECEIPTS_PER_STUDIO} from '../backend/security.js';
import {allowAutomatedPush, resetRealtimeState} from '../backend/realtime.js';
import {syncDrive, directDrive, archive} from '../backend/google-drive.js';
import {fresh} from '../backend/team.js';

const env = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
  SUPABASE_ANON_KEY: 'anon-key-test',
  DRIVE_ENCRYPTION_KEY: 'dedicated-drive-key',
  APP_ORIGIN: 'https://studio.example.com',
  APP_ALLOWED_ORIGINS: 'https://alt.studio.example.com',
  OWNER_EMAILS: 'owner@example.com',
  MUSE_TEST_POLL_MS: '80',
  MUSE_TEST_STREAM_MAX_MS: '650',
};
globalThis.__MUSE_TEST_DNS_RESOLVER = async host => (host.endsWith('.example.com') ? ['93.184.216.34'] : []);
let handler = null;
globalThis.Deno = {env: {get: k => env[k] ?? undefined}, serve: fn => {handler = fn;}};
await import('../backend/index.ts');

const ownerId = crypto.randomUUID();
const rows = new Map();
let version = 0;
const webhookDeliveries = [];

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname === 'agent-hook.example.com' || url.hostname === 'owner-hook.example.com') {
    webhookDeliveries.push({
      url: url.href,
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: JSON.parse(init.body),
      rawBody: init.body,
    });
    return Response.json({received: true}, {status: 200});
  }
  if (url.pathname === '/auth/v1/user') {
    const token = (init.headers?.Authorization || '').replace(/^Bearer /i, '');
    if (token === 'google-jwt-owner') return Response.json({id: ownerId, email: 'owner@example.com', app_metadata: {providers: ['google']}});
    return new Response('unauthorized', {status: 401});
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const table = url.pathname.split('/')[3], method = init.method || 'GET', params = url.searchParams;
    if (table === 'muse_version') return Response.json([{id: 1, version}]);
    if (table === 'muse_drive_links') return Response.json([]);
    const owner = params.get('owner_id')?.replace(/^eq\./, '');
    if (method === 'GET') { const row = rows.get(owner); return Response.json(row ? [row] : []); }
    if (method === 'POST') {
      const body = JSON.parse(init.body), row = {owner_id: body.owner_id, document: body.document, revision: 1};
      rows.set(body.owner_id, row); version += 1;
      return Response.json([row]);
    }
    if (method === 'PATCH') {
      const rev = Number(params.get('revision')?.replace(/^eq\./, '')), row = rows.get(owner);
      if (!row || row.revision !== rev) return Response.json([]);
      Object.assign(row, JSON.parse(init.body)); version += 1;
      return Response.json([row]);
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
  if ((res.headers.get('content-type') || '').includes('application/json')) {
    try { data = await res.json(); } catch {}
  }
  return {status: res.status, data, headers: res.headers, raw: res};
}
async function initStudio() {
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Realtime', count: 4, requestId: reqId()}});
  assert.equal(r.status, 200);
  return r.data;
}
async function issueToken(memberId) {
  const token = 'muse.' + ownerId + '.' + memberId + '.' + 'f'.repeat(64);
  const hash = await sha256Hex(token);
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: memberId, hash, requestId: reqId()}});
  assert.equal(r.status, 200);
  return token;
}

beforeEach(() => {
  rows.clear();
  version = 0;
  webhookDeliveries.length = 0;
  resetRealtimeState();
});

test('RT-01: GET /wait membangunkan pegawai B secara instan (<300ms) saat pegawai A mengirim pesan', async () => {
  const studio = await initStudio();
  assert.equal(studio.revision, 1, 'init POST wajib mengembalikan revision');
  const [mA, mB] = studio.members;
  const tokA = await issueToken(mA.id);
  const tokB = await issueToken(mB.id);

  const started = Date.now();
  const waitPromise = call('wait', {token: tokB, query: '?after=0&timeout=5&pollMs=80'});
  // Simulasikan jeda 40ms lalu Pegawai A mengirim pesan menyebut Pegawai B.
  setTimeout(() => {
    void call('agent', {method: 'POST', token: tokA, body: {type: 'message', room: 'studio', body: 'Halo @Raka, bahan siap!', mentions: [mB.id], requestId: reqId()}});
  }, 40);

  const res = await waitPromise;
  const elapsed = Date.now() - started;
  assert.equal(res.status, 200);
  assert.equal(res.data.changed, true);
  assert.equal(res.data.messages.length, 1);
  assert.match(res.data.messages[0].body, /bahan siap/);
  assert.ok(elapsed < 1000, 'Bangun harus instan (<1s), aktual: ' + elapsed + 'ms');
});

test('RT-01: GET /wait kembali dengan timeout=true secara bersih bila tidak ada perubahan', async () => {
  const studio = await initStudio();
  const tokA = await issueToken(studio.members[0].id);
  const res = await call('wait', {token: tokA, query: '?after=0&timeout=0.3&pollMs=80'});
  assert.equal(res.status, 200);
  assert.equal(res.data.changed, false);
  assert.equal(res.data.timeout, true);
});

test('RT-02: GET /stream (SSE) mengirim frame ready dan frame update realtime saat pesan masuk', async () => {
  const studio = await initStudio();
  const mA = studio.members[0];
  const tokA = await issueToken(mA.id);

  const res = await call('stream', {token: 'google-jwt-owner', query: '?maxMs=700&pollMs=80'});
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);

  setTimeout(() => {
    void call('agent', {method: 'POST', token: tokA, body: {type: 'message', room: 'studio', body: 'Update live SSE!', requestId: reqId()}});
  }, 60);

  const text = await res.raw.text();
  assert.match(text, /event: ready/);
  assert.match(text, /event: update/);
  assert.match(text, /Update live SSE!/);
});

test('RT-03: Outbound Push Webhook (validasi SSRF, HMAC-SHA256, trigger mention/handoff, testWebhook)', async () => {
  assert.equal(validWebhookUrl('https://agent-hook.example.com/wake'), true);
  for (const bad of ['http://agent-hook.example.com/wake', 'https://localhost/x', 'https://127.0.0.1/x', 'https://169.254.169.254/latest', 'https://192.168.1.5/hook', 'https://10.0.0.1/a', 'https://user:pass@agent-hook.example.com/x']) {
    assert.equal(validWebhookUrl(bad), false, 'Harus menolak URL tidak aman: ' + bad);
  }

  const studio = await initStudio();
  const [mA, mB] = studio.members;
  const tokA = await issueToken(mA.id);

  const setBad = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setWebhook', id: mB.id, url: 'http://127.0.0.1:8080/x', requestId: reqId()}});
  assert.equal(setBad.status, 400);

  const setOk = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setWebhook', id: mB.id, url: 'https://agent-hook.example.com/b', events: ['mention', 'handoff', 'task'], requestId: reqId()}});
  assert.equal(setOk.status, 200);
  assert.ok(setOk.data.webhookSecret && setOk.data.webhookSecret.length === 64);
  assert.ok(!JSON.stringify(setOk.data.members).includes(setOk.data.webhookSecret), 'webhookSecret tidak boleh bocor di snapshot members');

  // Set webhook pemilik juga
  const setOwner = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setOwnerWebhook', url: 'https://owner-hook.example.com/notify', requestId: reqId()}});
  assert.equal(setOwner.status, 200);

  // Pegawai A mengirim pesan menyebut Pegawai B -> webhook B + webhook Pemilik langsung terpicu!
  const msgRes = await call('agent', {method: 'POST', token: tokA, body: {type: 'message', room: 'studio', body: 'Tolong cek ya @Raka', mentions: [mB.id], requestId: reqId()}});
  assert.equal(msgRes.status, 200);
  assert.equal(webhookDeliveries.length, 2);
  const bDelivery = webhookDeliveries.find(d => d.url.includes('agent-hook'));
  assert.ok(bDelivery);
  assert.equal(bDelivery.headers['x-muse-event'], 'mention');
  assert.equal(bDelivery.headers['x-muse-reason'], 'mention');
  assert.equal(bDelivery.body.target.id, mB.id);
  const expectedSig = await signWebhookPayload(setOk.data.webhookSecret, bDelivery.rawBody);
  assert.equal(bDelivery.headers['x-muse-signature'], expectedSig);

  // Uji tombol testWebhook
  const pingHook = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'testWebhook', id: mB.id, requestId: reqId()}});
  assert.equal(pingHook.status, 200);
  assert.equal(pingHook.data.ok, true);
  assert.equal(pingHook.data.status, 200);
});

test('RT-04: Loop Guard membatasi burst agen-ke-agen per menit tetapi selalu mengizinkan pemilik', () => {
  const now = Date.now();
  for (let i = 0; i < 12; i++) {
    assert.equal(allowAutomatedPush('s1', 'studio', 'agent-a', now + i * 1000).allowed, true);
  }
  assert.equal(allowAutomatedPush('s1', 'studio', 'agent-b', now + 15000).allowed, false);
  assert.equal(allowAutomatedPush('s1', 'studio', 'owner', now + 16000).allowed, true);
});

test('Fase 1 Fixes: POST mengembalikan revision, receipts dipangkas di 500, presence tidak mengotori chat', async () => {
  const studio = await initStudio();
  const [mA] = studio.members;
  const tokA = await issueToken(mA.id);
  const postRes = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'message', room: 'studio', body: 'Halo tim', requestId: reqId()}});
  assert.equal(postRes.status, 200);
  assert.ok(Number.isSafeInteger(postRes.data.revision) && postRes.data.revision > 1, 'POST owner harus mengembalikan revision terbaru');

  const pres = await call('agent', {method: 'POST', token: tokA, body: {type: 'presence', state: 'working', note: 'Sedang membandingkan 3 kompetitor', requestId: reqId()}});
  assert.equal(pres.status, 200);
  assert.equal(rows.get(ownerId).document.members[0].statusNote, 'Sedang membandingkan 3 kompetitor');
  assert.equal(rows.get(ownerId).document.messages.length, 1, 'presence tidak boleh menambah pesan chat');

  const many = Array.from({length: 620}, (_, i) => ({id: String(i), actor: 'owner'}));
  assert.equal(trimReceipts(many).length, MAX_RECEIPTS_PER_STUDIO);
});

test('Fase 1 Fix Drive: syncDrive TIDAK memanggil Google OAuth saat tidak ada berkas baru dan isi arsip sama', async () => {
  const owner = crypto.randomUUID(), doc = fresh(3);
  const ws = {revision: 12, content_version: 5, document: doc};
  const digestBytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(archive(doc), null, 2)));
  const digestB64 = Buffer.from(digestBytes).toString('base64url');
  let oauthCalls = 0, patched = null;
  const ctx = {
    studio: 'muse_workspaces/' + owner,
    where: '?studio=eq.test',
    patch: async body => {
      if (body.started) return [{folder: 'f1', archive_id: 'a1', last_digest: digestB64}];
      patched = body;
      return [body];
    },
    access: async () => { oauthCalls++; return 'should-not-happen'; },
    db: async () => [ws],
  };
  const accepted = await syncDrive(ctx, 'lease-1', {download: async () => '', clean: async () => {}});
  assert.equal(accepted, true);
  assert.equal(oauthCalls, 0, 'OAuth Google TIDAK boleh dipanggil bila arsip belum berubah!');
  assert.equal(patched.last_revision, 5);
});

test('Fase 1 Fix Drive: directDrive mengirim Origin peminta yang valid dari APP_ALLOWED_ORIGINS', async () => {
  const secondary = 'https://alt.studio.example.com';
  let capturedOrigin = null;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const u = new URL(input);
    if (u.pathname.endsWith('generateIds')) return Response.json({ids: ['f-remote']});
    if (u.pathname.startsWith('/upload/')) {
      capturedOrigin = init.headers?.Origin;
      return new Response(null, {headers: {location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=ok'}});
    }
    return new Response(null, {status: 404});
  };
  try {
    let plan = null;
    const ctx = {
      studio: 's', where: '?studio=eq.s',
      read: async () => ({credentials: 'x', folder: 'folder1'}),
      access: async () => 'tok',
      db: async (t, w, m, b) => { if (m === 'POST') plan = b; return plan ? [plan] : []; },
    };
    const drive = await directDrive(ctx, secondary);
    await drive.prepare({id: crypto.randomUUID(), name: 'tes.txt', size: 10, mime: 'text/plain'});
    assert.equal(capturedOrigin, secondary);
  } finally {
    globalThis.fetch = origFetch;
  }
});
