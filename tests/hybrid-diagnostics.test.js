import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {connectorSpec} from '../backend/connector.js';
import {sha256Hex} from '../backend/security.js';
import {resetRealtimeState} from '../backend/realtime.js';
import {fresh, change, snapshot} from '../backend/team.js';
import {connectionDiagnosis} from '../dist/ux-helpers.js';
import {callLLM, resolveProviderConfig, parseJsonReply} from '../scripts/lib/llm-providers.mjs';
import {
  parseEmployeeTokens,
  createDailyBudget,
  pickNextWorkItem,
  executeEmployeeTurn,
  MAX_CONSECUTIVE_AGENT_TURNS,
} from '../scripts/lib/agent-brain.mjs';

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
let patchCount = 0;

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
      if (params.get('select') === 'revision') return Response.json(row ? [{revision: row.revision}] : []);
      return Response.json(row ? [row] : []);
    }
    if (method === 'POST') {
      const body = JSON.parse(init.body), row = {owner_id: body.owner_id, document: body.document, revision: 1};
      rows.set(body.owner_id, row); version += 1;
      return Response.json([row]);
    }
    if (method === 'PATCH') {
      patchCount += 1;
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
async function call(leaf, {method = 'GET', token, body, query = '', extraHeaders = {}} = {}) {
  const headers = {...extraHeaders};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handler(new Request(base + '/' + leaf + query, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  let data = null;
  if ((res.headers.get('content-type') || '').includes('application/json')) {
    try { data = await res.json(); } catch {}
  }
  return {status: res.status, data, headers: res.headers};
}

beforeEach(() => {
  rows.clear();
  version = 0;
  patchCount = 0;
  resetRealtimeState();
});

test('OpenAPI 1.8.1 ramah-Muse: tidak mempublikasikan /stream (text/event-stream) agar impor Muse stabil', () => {
  const spec = connectorSpec('https://example.supabase.co/functions/v1/muse-team');
  assert.equal(spec.info.version, '1.8.1');
  assert.ok(spec.paths['/ping']);
  assert.ok(spec.paths['/agent']);
  assert.ok(spec.paths['/wait']);
  assert.equal(spec.paths['/stream'], undefined, '/stream tidak boleh ada di openapi.json agar Custom Connector Muse tidak error');
  assert.doesNotMatch(JSON.stringify(spec), /text\/event-stream/);
});

test('Diagnostik koneksi backend: catat 401 tanpa menulis DB, pulih saat 200, dan /ping dengan Bearer memperbarui lastSeen ter-throttle', async () => {
  const init = await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'init', name: 'Studio Diag', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const m0 = init.data.members[0];

  const goodToken = `muse.${ownerId}.${m0.id}.${'a'.repeat(64)}`;
  const wrongToken = `muse.${ownerId}.${m0.id}.${'b'.repeat(64)}`;
  const hash = await sha256Hex(goodToken);
  await call('', {method: 'POST', token: 'google-jwt-owner', body: {type: 'credential', id: m0.id, hash, requestId: reqId()}});

  // 1. Token salah -> 401, ZERO DB PATCH, tapi langsung terlihat di diagnostik owner snapshot!
  patchCount = 0;
  const bad = await call('agent', {token: wrongToken});
  assert.equal(bad.status, 401);
  assert.equal(patchCount, 0, '401 tidak boleh memicu penulisan database');

  const ownerSnap1 = await call('', {token: 'google-jwt-owner'});
  const m0Snap1 = ownerSnap1.data.members.find(x => x.id === m0.id);
  assert.equal(m0Snap1.diag?.lastErrorCode, 401);
  assert.equal(m0Snap1.diag?.lastErrorReason, 'token_mismatch');
  assert.equal(connectionDiagnosis(m0Snap1).severity, 'error');

  // 2. GET /ping dengan Bearer token valid -> memperbarui lastSeen + bersihkan error diagnostik (ter-throttle!)
  const ping1 = await call('ping', {token: goodToken, extraHeaders: {'X-Muse-Runtime': 'muse'}});
  assert.equal(ping1.status, 200);
  assert.equal(patchCount, 1, 'Heartbeat /ping pertama menyegarkan lastSeen');

  // /ping kedua langsung setelahnya -> ter-throttle in-memory (tidak menulis DB lagi!)
  const ping2 = await call('ping', {token: goodToken});
  assert.equal(ping2.status, 200);
  assert.equal(patchCount, 1, 'Heartbeat /ping kedua wajib ter-throttle tanpa menyentuh DB');

  const ownerSnap2 = await call('', {token: 'google-jwt-owner'});
  const m0Snap2 = ownerSnap2.data.members.find(x => x.id === m0.id);
  assert.equal(m0Snap2.diag?.consecutiveErrors, 0);
  assert.equal(m0Snap2.lastEndpoint, 'ping');
  assert.equal(connectionDiagnosis(m0Snap2).severity, 'ok');

  // 3. setRuntime oleh owner -> muncul di workInstructions.runtimeConfig pegawai
  const rt = await call('', {
    method: 'POST',
    token: 'google-jwt-owner',
    body: {type: 'setRuntime', id: m0.id, runtime: 'hybrid', aiProvider: 'gemini', aiModel: 'gemini-2.5-flash', autoRespond: true, requestId: reqId()},
  });
  assert.equal(rt.status, 200);
  const empSnap = await call('agent', {token: goodToken, extraHeaders: {'X-Muse-Runtime': 'hybrid-worker'}});
  assert.equal(empSnap.status, 200);
  assert.deepEqual(empSnap.data.workInstructions.runtimeConfig, {
    runtime: 'hybrid',
    aiProvider: 'gemini',
    aiModel: 'gemini-2.5-flash',
    autoRespond: true,
  });

  // Pegawai tidak boleh mengubah runtime dirinya sendiri
  const forbidden = await call('agent', {
    method: 'POST',
    token: goodToken,
    body: {type: 'setRuntime', id: m0.id, runtime: 'muse', requestId: reqId()},
  });
  assert.equal(forbidden.status, 400);
});

test('Multi-provider LLM client: Gemini memakai header x-goog-api-key (bukan query string), OpenAI/Anthropic/fallback berjalan bersih', async () => {
  const cfg = resolveProviderConfig(
    {AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'gem-secret', AI_MODEL: 'gemini-2.5-flash'},
    {aiProvider: 'openai', aiModel: 'custom-model'}
  );
  // Karena OPENAI_API_KEY tidak ada, jatuh balik aman ke gemini!
  assert.equal(cfg.provider, 'gemini');
  assert.equal(cfg.ready, true);

  let seenUrl = '';
  let seenHeaders = null;
  let seenBody = null;
  const gemRes = await callLLM({
    provider: 'gemini',
    apiKey: 'gem-secret-123',
    model: 'gemini-2.5-flash',
    systemPrompt: 'Kamu asisten.',
    userPrompt: 'Halo',
    thinkingBudget: 0,
    fetchImpl: async (url, init) => {
      seenUrl = String(url);
      seenHeaders = init.headers;
      seenBody = JSON.parse(init.body);
      return Response.json({candidates: [{content: {parts: [{text: '```json\n{"reply":"Siap Bang!"}\n```'}]}}]});
    },
  });
  assert.ok(!seenUrl.includes('gem-secret-123'), 'API key Gemini TIDAK boleh masuk query string URL');
  assert.equal(seenHeaders['x-goog-api-key'], 'gem-secret-123');
  assert.equal(seenBody?.generationConfig?.thinkingConfig?.thinkingBudget, 0, 'Gemini 2.5 Flash wajib menerima thinkingBudget=0 saat diminta');
  assert.equal(gemRes.json.reply, 'Siap Bang!');

  let proBody = null;
  await callLLM({
    provider: 'gemini',
    apiKey: 'gem-secret-123',
    model: 'gemini-2.5-pro',
    userPrompt: 'Halo',
    thinkingBudget: 0,
    fetchImpl: async (_url, init) => {
      proBody = JSON.parse(init.body);
      return Response.json({candidates: [{content: {parts: [{text: '{"reply":"Pro OK"}'}]}}]});
    },
  });
  assert.equal(proBody?.generationConfig?.thinkingConfig?.thinkingBudget, 128, 'Gemini 2.5 Pro wajib menjaga batas minimum thinkingBudget=128');

  const oaRes = await callLLM({
    provider: 'openai',
    apiKey: 'sk-test',
    model: 'gpt-4o-mini',
    userPrompt: 'Tes',
    fetchImpl: async () => Response.json({choices: [{message: {content: '{"reply":"Oke OpenAI"}'}}]}),
  });
  assert.equal(oaRes.json.reply, 'Oke OpenAI');

  const claudeRes = await callLLM({
    provider: 'anthropic',
    apiKey: 'ant-test',
    model: 'claude-3-5-haiku-latest',
    userPrompt: 'Tes',
    fetchImpl: async () => Response.json({content: [{type: 'text', text: '{"reply":"Oke Claude"}'}]}),
  });
  assert.equal(claudeRes.json.reply, 'Oke Claude');
  assert.deepEqual(parseJsonReply('teks polos biasa'), {reply: 'teks polos biasa'});
});

test('Hybrid Agent Brain: Rapat Virtual, panggilan nama tanpa @, tugas + lampiran .md, self-learning, loop guard & budget harian', async () => {
  const owner = crypto.randomUUID();
  const s = fresh(4);
  const [nara, raka, alya] = s.members;

  // Token parser: validasi, dedup, dan pengelompokan studio
  const tokNara = `muse.${owner}.${nara.id}.${'1'.repeat(64)}`;
  const tokRaka = `muse.${owner}.${raka.id}.${'2'.repeat(64)}`;
  const parsed = parseEmployeeTokens(`${tokNara}, invalid-token, ${tokRaka}\n${tokNara}`);
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.invalidCount, 1);
  assert.equal(parsed.entries[0].studioKey, parsed.entries[1].studioKey);

  // 1. Skenario Rapat Virtual (Mode Giliran) -> Nara langsung menjawab + catat papan tulis, tanpa dobel jawab!
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Rencana Produk', mode: 'round-robin', participants: [nara.id, raka.id]});
  const naraState = {lastHandledMsgId: 0, lastMeetingKey: '', lastHandledTaskMsgId: new Map(), agentTurnsByRoom: new Map()};
  const snapNara = {...snapshot(s, nara.id), self: nara.id};
  const work1 = pickNextWorkItem(snapNara, naraState, new Set([nara.id, raka.id]));
  assert.equal(work1?.kind, 'meeting');

  const posted = [];
  const uploaded = [];
  const fakeApi = {
    async post(payload) {
      posted.push(payload);
      change(s, payload, nara.id);
      return {...snapshot(s, nara.id), self: nara.id};
    },
    async uploadMarkdown(file) {
      uploaded.push(file);
      return {published: true};
    },
  };
  const budget = createDailyBudget(5);
  const res1 = await executeEmployeeTurn({
    api: fakeApi,
    llm: async () => ({
      model: 'mock-flash',
      text: '',
      json: {reply: 'Usul saya fokus fitur onboarding dulu, lanjut @Raka.', meetingNote: 'Prioritas Q1: perbaikan onboarding'},
    }),
    snap: snapNara,
    state: naraState,
    workItem: work1,
    budget,
  });
  assert.equal(res1.handled, 'meeting');
  assert.ok(posted.some(p => p.type === 'message' && p.mentions.includes(raka.id)));
  assert.ok(posted.some(p => p.type === 'addMeetingNote'));
  assert.equal(budget.stats().used, 1);

  // Putaran sama tidak boleh memicu Nara menjawab 2 kali
  const snapNaraAfter = {...snapshot(s, nara.id), self: nara.id};
  assert.equal(pickNextWorkItem(snapNaraAfter, naraState, new Set([nara.id, raka.id])), null);

  // Giliran otomatis berpindah ke Raka!
  const rakaState = {lastHandledMsgId: 0, lastMeetingKey: '', lastHandledTaskMsgId: new Map(), agentTurnsByRoom: new Map()};
  const snapRaka = {...snapshot(s, raka.id), self: raka.id};
  assert.equal(pickNextWorkItem(snapRaka, rakaState, new Set([nara.id, raka.id]))?.kind, 'meeting');

  // Tutup rapat agar bisa uji panggilan nama & tugas
  change(s, {type: 'endMeeting', room: 'studio'});

  // 2. Pemilik memanggil nama Raka dalam kalimat biasa (tanpa @) -> Raka tetap merespons!
  change(s, {type: 'message', room: 'studio', body: 'Raka tolong cek tren kompetitor minggu ini ya'});
  const snapRaka2 = {...snapshot(s, raka.id), self: raka.id};
  const snapAlya2 = {...snapshot(s, alya.id), self: alya.id};
  const alyaState = {lastHandledMsgId: 0, lastMeetingKey: '', lastHandledTaskMsgId: new Map(), agentTurnsByRoom: new Map()};
  assert.equal(pickNextWorkItem(snapRaka2, rakaState, new Set([nara.id, raka.id, alya.id]))?.kind, 'mention');
  assert.equal(pickNextWorkItem(snapAlya2, alyaState, new Set([nara.id, raka.id, alya.id])), null, 'Alya tidak boleh ikut menjawab saat pemilik memanggil Raka');

  // 3. Tugas revisi -> start, unggah dokumen Markdown panjang, ajukan review, & simpan pelajaran (learn)!
  change(s, {type: 'task', room: 'studio', title: 'Riset Harga Pasar', detail: 'Bandingkan 3 kompetitor', assignee: nara.id});
  const tid = s.tasks[0].id;
  change(s, {type: 'start', id: tid}, nara.id);
  change(s, {type: 'review', id: tid, note: 'Draf 1'}, nara.id);
  change(s, {type: 'reopen', id: tid, note: 'Tambahkan kolom margin keuntungan', saveLesson: false});

  const snapNaraTask = {...snapshot(s, nara.id), self: nara.id};
  const workTask = pickNextWorkItem(snapNaraTask, {...naraState, lastHandledMsgId: s.seq}, new Set([nara.id]));
  assert.equal(workTask?.kind, 'task');
  assert.equal(workTask?.isRevision, true);

  const longMd = '# Laporan Riset Harga Pasar\n\n' + 'Analisis perbandingan kompetitor dan margin keuntungan secara lengkap. '.repeat(20);
  const taskRes = await executeEmployeeTurn({
    api: fakeApi,
    llm: async () => ({
      model: 'mock-flash',
      text: '',
      json: {
        summary: 'Revisi selesai dengan tabel margin keuntungan.',
        deliverableMarkdown: longMd,
        fileName: 'riset-harga-pasar.md',
        learnLesson: 'Selalu sertakan kolom estimasi margin pada riset harga',
      },
    }),
    snap: snapNaraTask,
    state: naraState,
    workItem: workTask,
    budget,
  });
  assert.equal(taskRes.handled, 'task');
  assert.equal(taskRes.uploadedDoc, true);
  assert.equal(uploaded.length, 1);
  assert.equal(s.tasks[0].status, 'review');
  assert.ok(nara.lessons.some(l => l.text.includes('margin')));

  // 4. Loop guard: setelah MAX_CONSECUTIVE_AGENT_TURNS balasan antar-agen di 1 ruang, berhenti!
  const loopState = {lastHandledMsgId: 0, lastMeetingKey: '', lastHandledTaskMsgId: new Map(), agentTurnsByRoom: new Map([['studio', MAX_CONSECUTIVE_AGENT_TURNS]])};
  change(s, {type: 'message', room: 'studio', body: 'Halo @Alya cek lagi', mentions: [alya.id]}, raka.id);
  const snapLoop = {...snapshot(s, alya.id), self: alya.id};
  assert.equal(pickNextWorkItem(snapLoop, loopState, new Set([alya.id])), null, 'Loop guard wajib menahan burst agen-ke-agen');

  // 5. Mode autoRespond=false menjeda pegawai tanpa error
  change(s, {type: 'setRuntime', id: nara.id, runtime: 'hybrid', aiProvider: 'auto', aiModel: '', autoRespond: false});
  const pausedSnap = {...snapshot(s, nara.id), self: nara.id};
  const pausedOut = await executeEmployeeTurn({
    api: fakeApi,
    llm: async () => { throw new Error('tidak boleh memanggil LLM saat dijeda'); },
    snap: pausedSnap,
    state: naraState,
    workItem: {kind: 'mention', message: {id: 999, room: 'studio', actor: 'owner', body: 'Tes'}},
    budget,
  });
  assert.equal(pausedOut.skipped, true);
  assert.equal(pausedOut.reason, 'autoRespond_disabled');
});
