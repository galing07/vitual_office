import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {
  formatWebhookBody,
  deliverSignedWebhook,
  acquireInboundSlot,
  resetRealtimeState,
} from '../backend/realtime.js';
import {fresh, change} from '../dist/team.js';
import {computeStudioPulse} from '../dist/ux-helpers.js';
import {renderStudioFloor} from '../dist/studio-floor.js';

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
const outboundHits = [];

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname === 'discord.example.com' || url.hostname === 'agent.example.com') {
    outboundHits.push({
      url: url.href,
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: JSON.parse(init.body),
    });
    return Response.json({ok: true}, {status: 200});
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
    if (method === 'GET') {
      const row = rows.get(owner);
      if (params.get('select') === 'revision') return Response.json(row ? [{revision: row.revision}] : []);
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
async function call(leaf, {method = 'GET', token, body} = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handler(new Request(base + '/' + leaf, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  let data = null;
  if ((res.headers.get('content-type') || '').includes('application/json')) {
    try { data = await res.json(); } catch {}
  }
  return {status: res.status, data, headers: res.headers};
}

beforeEach(() => {
  rows.clear();
  version = 0;
  outboundHits.length = 0;
  resetRealtimeState();
  globalThis.__MUSE_TEST_DNS_RESOLVER = async host => (host.endsWith('.example.com') ? ['93.184.216.34'] : []);
});

test('Webhook v2: preset Slack & Discord, retry otomatis 1x pada 503 dengan cek DNS tiap percobaan, tanpa retry pada 400', async () => {
  const sample = {
    event: 'meeting',
    studio: 'Studio Nawa',
    room: 'studio',
    roomName: 'Studio utama',
    actor: {id: 'owner', name: 'Pak Direktur'},
    target: {id: 'm1', name: 'Raka'},
    summary: 'Rapat Virtual: Strategi Q2',
    meeting: {topic: 'Strategi Q2', round: 1},
    at: new Date().toISOString(),
  };
  const slack = formatWebhookBody('slack', sample);
  assert.ok(slack.text.includes('Strategi Q2'));
  assert.ok(Array.isArray(slack.blocks) && slack.blocks.length >= 2);

  const discord = formatWebhookBody('discord', sample);
  assert.match(discord.username, /Studio Nawa/);
  assert.equal(discord.embeds[0].title.includes('Rapat Virtual'), true);

  // Uji retry 503 -> 200 dan pastikan DNS diverifikasi pada KEDUA percobaan!
  let dnsChecks = 0, fetchCalls = 0;
  const rRetry = await deliverSignedWebhook({
    url: 'https://agent.example.com/hook',
    secret: 'sec-123',
    eventName: 'meeting',
    deliveryId: 'd-retry',
    payload: sample,
    format: 'discord',
    retryDelayMs: 5,
    resolver: async () => { dnsChecks++; return ['93.184.216.34']; },
    fetchImpl: async (_u, init) => {
      fetchCalls++;
      assert.equal(init.redirect, 'error');
      assert.ok(init.headers['X-Muse-Timestamp']);
      return new Response('x', {status: fetchCalls === 1 ? 503 : 200});
    },
  });
  assert.equal(rRetry.ok, true);
  assert.equal(rRetry.attempts, 2);
  assert.equal(dnsChecks, 2, 'Anti-SSRF DNS wajib dicek ulang pada setiap retry');

  // HTTP 400 tidak boleh diulang
  let badCalls = 0;
  const rBad = await deliverSignedWebhook({
    url: 'https://agent.example.com/hook',
    secret: 'sec-123',
    eventName: 'test',
    deliveryId: 'd-bad',
    payload: sample,
    retryDelayMs: 5,
    resolver: async () => ['93.184.216.34'],
    fetchImpl: async () => { badCalls++; return new Response('bad', {status: 400}); },
  });
  assert.equal(rBad.ok, false);
  assert.equal(rBad.attempts, 1);
  assert.equal(badCalls, 1);
});

test('Full-Duplex Webhook Hub: Inbound POST /inbound (message, task by name, startMeeting, runPlaybook) + Outbound rich payload + delivery log + rate limit', async () => {
  const init = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Hub', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka] = init.data.members;

  // Atur Outbound Webhook Raka (standard) + Owner (discord)
  const whRaka = await call('', {
    method: 'POST',
    token: 'google-jwt-owner',
    body: {type: 'setWebhook', id: raka.id, url: 'https://agent.example.com/raka', format: 'standard', events: ['mention', 'meeting', 'task'], requestId: reqId()},
  });
  assert.equal(whRaka.status, 200);
  assert.equal(whRaka.data.members.find(m => m.id === raka.id).webhookFormat, 'standard');

  const whOwner = await call('', {
    method: 'POST',
    token: 'google-jwt-owner',
    body: {type: 'setOwnerWebhook', url: 'https://discord.example.com/owner', format: 'discord', requestId: reqId()},
  });
  assert.equal(whOwner.status, 200);
  assert.equal(whOwner.data.ownerWebhook.format, 'discord');

  // Aktifkan Inbound Webhook -> terima token sekali, hash tidak boleh bocor!
  const enableIn = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setInboundWebhook', enabled: true, requestId: reqId()}});
  assert.equal(enableIn.status, 200);
  const inToken = enableIn.data.inboundToken;
  assert.match(inToken, /^musein\.[0-9a-f-]{36}\.[0-9a-f]{64}$/);
  assert.equal(enableIn.data.inboundWebhook.configured, true);
  assert.ok(!JSON.stringify(enableIn.data).includes(rows.get(ownerId).document.inboundWebhookHash), 'Hash inbound tidak boleh bocor di snapshot');

  // 1. Inbound message dengan source + @Raka -> langsung membuat pesan & menembak Outbound Webhook Raka dengan rich context!
  const inMsg = await call('inbound', {
    method: 'POST',
    token: inToken,
    body: {type: 'message', room: 'studio', source: 'Telegram', body: '@Raka tolong cek kompetitor hari ini'},
  });
  assert.equal(inMsg.status, 200);
  assert.equal(inMsg.data.accepted, true);
  const rakaHit = outboundHits.find(h => h.url.includes('/raka'));
  assert.ok(rakaHit, 'Inbound message @Raka wajib langsung memicu Outbound Webhook Raka');
  assert.equal(rakaHit.body.roomName, 'Studio utama');
  assert.equal(rakaHit.body.target.role, 'Riset');
  assert.ok(rakaHit.body.pingUrl.endsWith('/ping'));

  // 2. Inbound task cukup menunjuk assignee dengan nama ("Raka")!
  const inTask = await call('inbound', {
    method: 'POST',
    token: inToken,
    body: {type: 'task', room: 'Studio utama', assignee: 'Raka', title: 'Riset Lead Web', detail: 'Analisis 5 prospek baru', priority: 'high'},
  });
  assert.equal(inTask.status, 200);
  assert.ok(inTask.data.taskId);
  const taskHit = outboundHits.find(h => h.body.event === 'task');
  assert.equal(taskHit.body.task.title, 'Riset Lead Web');
  assert.equal(taskHit.body.task.priority, 'high');

  // 3. Inbound startMeeting -> memicu event meeting + konteks rapat di payload!
  const inMt = await call('inbound', {
    method: 'POST',
    token: inToken,
    body: {type: 'startMeeting', room: 'studio', topic: 'Evaluasi Mingguan', mode: 'simultaneous', participants: ['Nara', 'Raka']},
  });
  assert.equal(inMt.status, 200);
  const mtHit = outboundHits.find(h => h.body.event === 'meeting');
  assert.ok(mtHit);
  assert.equal(mtHit.body.meeting.topic, 'Evaluasi Mingguan');
  assert.equal(mtHit.body.meeting.needsMyResponse, true);

  // 4. Inbound runPlaybook berdasarkan nama Playbook!
  await call('', {
    method: 'POST',
    token: 'google-jwt-owner',
    body: {
      type: 'playbook', name: 'Alur Konten', room: 'studio',
      steps: [
        {title: 'Riset', detail: 'Cari data', assignee: raka.id},
        {title: 'Susun', detail: 'Buat naskah', assignee: nara.id},
      ],
      requestId: reqId(),
    },
  });
  const inPb = await call('inbound', {
    method: 'POST',
    token: inToken,
    body: {type: 'runPlaybook', playbook: 'Alur Konten', topic: 'Promo Ramadhan'},
  });
  assert.equal(inPb.status, 200);

  // 5. Delivery logs muncul di owner snapshot
  const ownerSnap = await call('', {token: 'google-jwt-owner'});
  assert.ok(Array.isArray(ownerSnap.data.webhookLogs) && ownerSnap.data.webhookLogs.length >= 3);
  assert.equal(ownerSnap.data.members.find(m => m.id === raka.id).webhookLastStatus, 200);

  // 6. Cabut Inbound Webhook -> token lama langsung ditolak 401
  await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'setInboundWebhook', enabled: false, requestId: reqId()}});
  const afterRevoke = await call('inbound', {method: 'POST', token: inToken, body: {type: 'message', body: 'Harus ditolak'}});
  assert.equal(afterRevoke.status, 401);

  // 7. Rate limit inbound (30/mnt/studio)
  const now = Date.now();
  for (let i = 0; i < 30; i++) assert.equal(acquireInboundSlot('st-rate', now + i * 10).ok, true);
  const limited = acquireInboundSlot('st-rate', now + 500);
  assert.equal(limited.ok, false);
  assert.equal(limited.status, 429);
});

test('Kantor Virtual 2D v2: Interkom Direktur, filter zona grup, 3 tombol aksi meja, gelombang rapat, live ticker & 0 inline style', () => {
  const s = fresh(4);
  const [nara, raka] = s.members;
  change(s, {type: 'room', name: 'Riset Khusus', members: [raka.id]});
  const risetRoom = s.rooms.at(-1).id;
  change(s, {type: 'message', room: 'studio', body: 'Pagi tim, siap fokus hari ini!'});
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Sinkronisasi Pagi', mode: 'round-robin', participants: [nara.id, raka.id]});

  const pulse = computeStudioPulse(s);
  const fullHtml = renderStudioFloor(s, pulse, Date.parse('2026-12-04T09:00:00+07:00'));
  assert.match(fullHtml, /id="floorIntercom"/);
  assert.match(fullHtml, /data-op="floorRoom"/);
  assert.match(fullHtml, /data-op="quickCall"/);
  assert.match(fullHtml, /data-op="assignDesk"/);
  assert.match(fullHtml, /vo-wave/);
  // Fase 2 (J-2): label ticker jujur — bukan "LIVE STUDIO" lagi.
  assert.match(fullHtml, /Aktivitas terbaru/);
  assert.doesNotMatch(fullHtml, /LIVE STUDIO/);
  assert.doesNotMatch(fullHtml, /\sstyle="/i, 'Kantor Virtual 2D v2 wajib bebas inline style (CSP strict)');

  // Filter zona grup #Riset Khusus hanya menampilkan meja Raka (1 meja)
  const filteredHtml = renderStudioFloor(s, pulse, Date.parse('2026-12-04T09:00:00+07:00'), {floorRoom: risetRoom});
  assert.match(filteredHtml, /AREA BILIK TIM \(1 MEJA · #Riset Khusus\)/);
});
