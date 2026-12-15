import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sha256Hex, isPrivateIp, validWebhookUrl, parseWebhookAllowedHosts, resolveAndVerifyWebhookHost} from '../backend/security.js';
import {acquireRealtimeSlot, sharedRevisionProbe, deliverSignedWebhook, resetRealtimeState} from '../backend/realtime.js';

const env = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
  SUPABASE_ANON_KEY: 'anon-key-test',
  APP_ORIGIN: 'https://studio.example.com',
  OWNER_EMAILS: 'owner@example.com',
  MUSE_TEST_POLL_MS: '60',
  MUSE_TEST_STREAM_MAX_MS: '450',
};
let handler = null;
globalThis.Deno = {env: {get: k => env[k] ?? undefined}, serve: fn => {handler = fn;}};
await import('../backend/index.ts');

const ownerId = crypto.randomUUID();
const rows = new Map();
let version = 0;
let fullDocGets = 0;
let revOnlyGets = 0;

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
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
    if (method === 'GET') {
      const row = rows.get(owner);
      if (params.get('select') === 'revision') {
        revOnlyGets++;
        return Response.json(row ? [{revision: row.revision}] : []);
      }
      fullDocGets++;
      return Response.json(row ? [row] : []);
    }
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
async function call(leaf, {method = 'GET', token, body, query = ''} = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handler(new Request(base + '/' + leaf + query, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  let data = null;
  if ((res.headers.get('content-type') || '').includes('application/json')) {
    try { data = await res.json(); } catch {}
  }
  return {status: res.status, data, headers: res.headers, raw: res};
}
async function initStudio() {
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Audit', count: 4, requestId: reqId()}});
  assert.equal(r.status, 200);
  return r.data;
}
async function issueToken(memberId) {
  const token = 'muse.' + ownerId + '.' + memberId + '.' + 'e'.repeat(64);
  const hash = await sha256Hex(token);
  const r = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: memberId, hash, requestId: reqId()}});
  assert.equal(r.status, 200);
  return token;
}

beforeEach(() => {
  rows.clear();
  version = 0;
  fullDocGets = 0;
  revOnlyGets = 0;
  resetRealtimeState();
  env.WEBHOOK_ALLOWED_HOSTS = '';
  globalThis.__MUSE_TEST_DNS_RESOLVER = async host => (host === 'safe.example.com' ? ['93.184.216.34'] : host === 'rebind.example.com' ? ['169.254.169.254'] : ['127.0.0.1']);
});

// --- A-01: Batas koneksi, rate limit, dan probe revision ringan ---------------
test('A-01: batas koneksi aktif (maks 2/aktor) & rate limit (maks 20/menit) menjawab 429 + Retry-After', async () => {
  const studio = await initStudio();
  const tokA = await issueToken(studio.members[0].id);

  // Buka 2 koneksi /wait paralel (batas maksimum per aktor = 2) -> koneksi ke-3 wajib ditolak 429!
  const p1 = call('wait', {token: tokA, query: '?after=0&timeout=0.35'});
  const p2 = call('wait', {token: tokA, query: '?after=0&timeout=0.35'});
  const p3 = call('wait', {token: tokA, query: '?after=0&timeout=0.35'});
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 429);
  assert.ok(Number(r3.headers.get('retry-after')) >= 1);

  // Uji langsung rate limit 20 koneksi/menit per aktor
  resetRealtimeState();
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) {
    const s = acquireRealtimeSlot('st1', 'a1', t0 + i * 100);
    assert.equal(s.ok, true);
    s.release();
  }
  const blocked = acquireRealtimeSlot('st1', 'a1', t0 + 3000);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.reason, 'rate_limit');
});

test('A-01: loop /wait hanya membaca select=revision (bukan JSONB penuh) dan sharedRevisionProbe menggabungkan probe paralel', async () => {
  const studio = await initStudio();
  const tokA = await issueToken(studio.members[0].id);
  // Pemanasan agar lastSeen tidak null
  await call('agent', {token: tokA});
  fullDocGets = 0;
  revOnlyGets = 0;

  // Klien mencoba memaksa pollMs=5 -> tetap diabaikan, dan hanya select=revision yang dipanggil di loop!
  const res = await call('wait', {token: tokA, query: '?after=0&timeout=0.25&pollMs=5'});
  assert.equal(res.status, 200);
  assert.equal(res.data.timeout, true);
  assert.equal(fullDocGets, 1, 'Dokumen penuh hanya boleh dibaca 1× di awal /wait, BUKAN di setiap tick loop');
  assert.ok(revOnlyGets >= 1, 'Loop wajib memakai probe ringan select=revision');

  // Uji singleflight coalescing: 5 pemanggil paralel hanya memicu 1 query DB
  let dbHits = 0;
  const results = await Promise.all(Array.from({length: 5}, () =>
    sharedRevisionProbe('sf-studio', async () => {
      dbHits++;
      await new Promise(r => setTimeout(r, 20));
      return 42;
    }, 500)
  ));
  assert.deepEqual(results, [42, 42, 42, 42, 42]);
  assert.equal(dbHits, 1, 'Singleflight wajib menyatukan 5 probe bersamaan menjadi 1 query');
});

// --- A-02: Perlindungan SSRF berlapis ----------------------------------------
test('A-02: SSRF ditolak pada IP privat/mapped, port non-443, IP desimal/hex, wildcard rebinding, DNS privat, dan HTTP 302 redirect', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) {
    assert.equal(isPrivateIp(ip), true, 'Harus mendeteksi IP privat: ' + ip);
  }
  assert.equal(isPrivateIp('93.184.216.34'), false);

  for (const bad of [
    'https://safe.example.com:8443/hook',
    'https://2130706433/hook',
    'https://0x7f000001/hook',
    'https://0177.0.0.1/hook',
    'https://127.0.0.1.nip.io/hook',
    'https://my.sslip.io/hook',
    'https://localtest.me/hook',
    'https://[2001:db8::1]/hook',
  ]) {
    assert.equal(validWebhookUrl(bad), false, 'URL bypass harus ditolak: ' + bad);
  }

  // Allowlist host opsional (WEBHOOK_ALLOWED_HOSTS)
  const allow = parseWebhookAllowedHosts('hooks.example.com, safe.example.com');
  assert.equal(validWebhookUrl('https://safe.example.com/x', allow), true);
  assert.equal(validWebhookUrl('https://other.example.com/x', allow), false);

  // DNS resolution menolak domain publik yang mengarah ke metadata cloud 169.254.169.254
  const rebind = await resolveAndVerifyWebhookHost('https://rebind.example.com/hook', {resolver: globalThis.__MUSE_TEST_DNS_RESOLVER});
  assert.equal(rebind.ok, false);
  assert.equal(rebind.reason, 'private_ip');

  // setWebhook menolak domain yang DNS-nya mengarah ke IP privat
  const studio = await initStudio();
  const saveBadDns = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setWebhook', id: studio.members[0].id, url: 'https://rebind.example.com/hook', requestId: reqId()}});
  assert.equal(saveBadDns.status, 400);
  assert.match(saveBadDns.data.error, /private_ip/);

  // deliverSignedWebhook wajib memakai redirect: 'error'
  let seenRedirect = null;
  const delivered = await deliverSignedWebhook({
    url: 'https://safe.example.com/hook',
    secret: 'sec',
    eventName: 'test',
    deliveryId: 'd1',
    payload: {ok: true},
    resolver: globalThis.__MUSE_TEST_DNS_RESOLVER,
    fetchImpl: async (_u, init) => {
      seenRedirect = init.redirect;
      return new Response('ok', {status: 200});
    },
  });
  assert.equal(delivered.ok, true);
  assert.equal(seenRedirect, 'error', 'Outbound webhook fetch WAJIB redirect: error');
});

// --- A-03: Sesi Google eksklusif di sessionStorage ---------------------------
test('A-03: dist/auth.js tidak menyentuh localStorage untuk token sesi Google', () => {
  const src = readFileSync(new URL('../dist/auth.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /localStorage/, 'auth.js wajib menggunakan sessionStorage saja sesuai audit A-03');
});

// --- A-04: Perbaikan bug setWebhook keepSecret -------------------------------
test('A-04: setWebhook & setOwnerWebhook menjaga secret saat keepSecret=true, tetap menampilkan secret saat baru dibuat atau dirotasi', async () => {
  const studio = await initStudio();
  const mid = studio.members[0].id;

  // Kasus 1: webhook BARU meski klien mengirim keepSecret:true -> tetap wajib buat & kembalikan webhookSecret!
  const created = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setWebhook', id: mid, url: 'https://safe.example.com/v1', keepSecret: true, requestId: reqId()}});
  assert.equal(created.status, 200);
  const firstSecret = created.data.webhookSecret;
  assert.ok(firstSecret && firstSecret.length === 64, 'Webhook baru WAJIB mengembalikan webhookSecret');
  assert.equal(created.data.secretRotated, false);

  // Kasus 2: edit URL/events dengan keepSecret:true -> secret di DB TIDAK berubah & TIDAK dikembalikan lagi!
  const edited = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setWebhook', id: mid, url: 'https://safe.example.com/v2', events: ['mention'], keepSecret: true, requestId: reqId()}});
  assert.equal(edited.status, 200);
  assert.equal(edited.data.webhookSecret, undefined, 'keepSecret=true tidak boleh mengembalikan/membocorkan secret lama');
  assert.equal(rows.get(ownerId).document.members[0].webhookSecret, firstSecret, 'Secret lama harus tetap utuh');

  // Kasus 3: rotasi eksplisit (keepSecret:false) -> secret baru berbeda & dikembalikan!
  const rotated = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setWebhook', id: mid, url: 'https://safe.example.com/v2', keepSecret: false, requestId: reqId()}});
  assert.equal(rotated.status, 200);
  assert.ok(rotated.data.webhookSecret && rotated.data.webhookSecret !== firstSecret);
  assert.equal(rotated.data.secretRotated, true);

  // Sama untuk setOwnerWebhook
  const o1 = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setOwnerWebhook', url: 'https://safe.example.com/owner', keepSecret: true, requestId: reqId()}});
  assert.ok(o1.data.ownerWebhookSecret);
  const o2 = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setOwnerWebhook', url: 'https://safe.example.com/owner2', keepSecret: true, requestId: reqId()}});
  assert.equal(o2.data.ownerWebhookSecret, undefined);
  assert.equal(rows.get(ownerId).document.ownerWebhookSecret, o1.data.ownerWebhookSecret);
});

// --- Kejujuran SQL: tanpa pg_notify yatim ------------------------------------
test('Kejujuran SQL: backend/realtime.sql tidak lagi memancarkan pg_notify tanpa konsumen', () => {
  const sql = readFileSync(new URL('../backend/realtime.sql', import.meta.url), 'utf8');
  assert.doesNotMatch(sql, /perform\s+pg_notify/i);
  assert.match(sql, /content_version/);
});
