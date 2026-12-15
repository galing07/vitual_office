import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fresh, change, snapshot, compileDirective, skillRank, buildSmartPlaybook, matchExpertFramework, buildQualityChecklist, buildDeliverableBlueprint, enhanceBriefText, extractExecutiveConclusion, synthesizeTaskConclusion, synthesizeMeetingConclusion, recommendBestAssignee, decomposeGoalToTeamTasks, buildSmartTaskSynthesis, MAX_SKILLS_PER_MEMBER, MAX_SKILL_LEVEL, MAX_LESSONS_PER_MEMBER, ROLE_SKILL_TREES, DISCUSSION_MASTERY_SKILLS, extractSmartMentions, selectRelevantContext, isVisualMediaRequest, buildAutoPosterSpec, detectOwnerStopIntent, detectOwnerResumeIntent, roomQuietBlocks} from '../backend/team.js';
import {pickNextWorkItem} from '../scripts/lib/agent-brain.mjs';
import {buildMuseRoutinePrompt, buildMuseWakePrompt} from '../dist/ux-helpers.js';
import {acquireAiBudget, resetAiEngineState, recentRoomHistory} from '../backend/ai-engine.js';
import {resetRealtimeState} from '../backend/realtime.js';

const env = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-test',
  SUPABASE_ANON_KEY: 'anon-key-test',
  APP_ORIGIN: 'https://studio.example.com',
  OWNER_EMAILS: 'owner@example.com',
  GEMINI_API_KEY: '',
};
let handler = null;
globalThis.Deno = {env: {get: k => env[k] ?? undefined}, serve: fn => {handler = fn;}};
await import('../backend/index.ts');

const ownerId = crypto.randomUUID();
const rows = new Map();
let version = 0;
let patchCalls = 0;
let llmCalls = 0;
let llmResponder = null;
let telegramCalls = [];
let tgMsgSeq = 1000;
const storageObjects = new Map();
const tgMockFiles = new Map();

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname === 'api.telegram.org') {
    if (url.pathname.startsWith('/file/bot')) {
      const fpath = url.pathname.replace(/^\/file\/bot[^/]+\//, '');
      const hit = tgMockFiles.get(fpath);
      if (!hit) return new Response('not found', {status: 404});
      return new Response(hit.bytes, {status: 200, headers: {'Content-Type': hit.mime || 'application/octet-stream'}});
    }
    const methodMatch = url.pathname.match(/\/bot[^/]+\/([^/]+)$/);
    const tgMethod = methodMatch ? methodMatch[1] : 'unknown';
    let payload = {};
    let fileMeta = null;
    if (init.body instanceof FormData) {
      for (const [k, v] of init.body.entries()) {
        if (typeof v === 'string') {
          try { payload[k] = k === 'reply_markup' ? JSON.parse(v) : v; } catch { payload[k] = v; }
        } else if (v && typeof v.arrayBuffer === 'function') {
          const ab = new Uint8Array(await v.arrayBuffer());
          const textPreview = /^(?:image\/svg|text\/|application\/json)/i.test(v.type || '')
            ? new TextDecoder().decode(ab).slice(0, 800)
            : '';
          fileMeta = {field: k, name: v.name || 'file', type: v.type || '', size: ab.byteLength, textPreview};
          payload[k] = fileMeta;
        }
      }
    } else if (init.body) {
      payload = JSON.parse(init.body);
    }
    const isSendMethod = /^send(?:Message|Photo|Video|Animation|Voice|Audio|Document)$/.test(tgMethod);
    const assignedMsgId = isSendMethod ? ++tgMsgSeq : 0;
    telegramCalls.push({method: tgMethod, payload, fileMeta, messageId: assignedMsgId});
    if (tgMethod === 'getMe') {
      return Response.json({ok: true, result: {id: 999111, is_bot: true, username: 'ruang_muse_test_bot', first_name: 'Ruang Muse Bot'}});
    }
    if (tgMethod === 'getWebhookInfo') {
      return Response.json({ok: true, result: {url: 'https://test.supabase.co/functions/v1/muse-team/telegram', pending_update_count: 0, last_error_message: ''}});
    }
    if (tgMethod === 'getFile') {
      const fid = String(payload.file_id || '');
      const hitEntry = [...tgMockFiles.entries()].find(([, v]) => v.fileId === fid);
      if (!hitEntry) return Response.json({ok: false, description: 'file not found'}, {status: 400});
      return Response.json({ok: true, result: {file_id: fid, file_path: hitEntry[0], file_size: hitEntry[1].bytes.byteLength}});
    }
    return Response.json({ok: true, result: {message_id: assignedMsgId || telegramCalls.length, ok: true}});
  }
  if (url.hostname === 'generativelanguage.googleapis.com') {
    llmCalls += 1;
    assert.ok(!url.search.includes('gem-live-secret'), 'API key tidak boleh di URL query');
    assert.equal(init.headers['x-goog-api-key'], env.GEMINI_API_KEY);
    const body = JSON.parse(init.body);
    const parts = body?.contents?.[0]?.parts || [];
    const userText = parts[0]?.text || '';
    const sysText = body?.systemInstruction?.parts?.[0]?.text || '';
    const genConfig = body?.generationConfig || {};
    const jsonOut = llmResponder ? llmResponder({userText, sysText, genConfig, parts, callIndex: llmCalls}) : {reply: 'Siap dilaksanakan!'};
    return Response.json({candidates: [{content: {parts: [{text: JSON.stringify(jsonOut)}]}}]});
  }
  if (url.pathname.startsWith('/storage/v1/')) {
    const method = init.method || 'GET';
    if (url.pathname === '/storage/v1/bucket/ruang-muse-media-v1' && method === 'GET') {
      return Response.json({id: 'ruang-muse-media-v1', public: false});
    }
    if (url.pathname === '/storage/v1/bucket' && method === 'POST') {
      return Response.json({name: 'ruang-muse-media-v1'});
    }
    const signUpMatch = url.pathname.match(/^\/storage\/v1\/object\/upload\/sign\/ruang-muse-media-v1\/(.+)$/);
    if (signUpMatch && method === 'POST') {
      return Response.json({url: '/storage/v1/mock-upload/' + signUpMatch[1]});
    }
    const mockPutMatch = url.pathname.match(/^\/storage\/v1\/mock-upload\/(.+)$/);
    if (mockPutMatch && method === 'PUT') {
      const key = mockPutMatch[1];
      const bytes = init.body instanceof Uint8Array ? init.body : new Uint8Array(await new Response(init.body).arrayBuffer());
      const ct = init.headers?.['Content-Type'] || init.headers?.['content-type'] || 'application/octet-stream';
      storageObjects.set(key, {bytes, mime: ct});
      return new Response('ok', {status: 200});
    }
    const authObjMatch = url.pathname.match(/^\/storage\/v1\/object\/authenticated\/ruang-muse-media-v1\/(.+)$/);
    if (authObjMatch && method === 'GET') {
      const obj = storageObjects.get(authObjMatch[1]);
      if (!obj) return new Response('not found', {status: 404});
      return new Response(obj.bytes.slice(0, 1), {
        status: 206,
        headers: {'Content-Type': obj.mime, 'Content-Range': `bytes 0-0/${obj.bytes.byteLength}`},
      });
    }
    const signDlMatch = url.pathname.match(/^\/storage\/v1\/object\/sign\/ruang-muse-media-v1\/(.+)$/);
    if (signDlMatch && method === 'POST') {
      return Response.json({signedURL: '/storage/v1/mock-download/' + signDlMatch[1]});
    }
    const mockDlMatch = url.pathname.match(/^\/storage\/v1\/mock-download\/(.+)$/);
    if (mockDlMatch && method === 'GET') {
      const obj = storageObjects.get(mockDlMatch[1]);
      if (!obj) return new Response('not found', {status: 404});
      return new Response(obj.bytes, {status: 200, headers: {'Content-Type': obj.mime}});
    }
    return Response.json({ok: true});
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
      patchCalls += 1;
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
async function call(leaf, {method = 'GET', token = 'google-jwt-owner', body} = {}) {
  const headers = {Authorization: 'Bearer ' + token};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await handler(new Request(base + '/' + leaf, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)}));
  const data = await res.json().catch(() => null);
  return {status: res.status, data};
}

beforeEach(() => {
  rows.clear();
  version = 0;
  patchCalls = 0;
  llmCalls = 0;
  llmResponder = null;
  telegramCalls = [];
  storageObjects.clear();
  tgMockFiles.clear();
  env.GEMINI_API_KEY = '';
  resetRealtimeState();
  resetAiEngineState();
});

test('Evolusi Skill (XP, peringkat, upgradeSkill, shared SOP) & Smart Auto-Playbook lokal tanpa API key', () => {
  const s = fresh(5);
  const [nara, raka] = s.members;

  // Upgrade skill mandiri + bagikan SOP ke Otak Studio
  change(s, {
    type: 'upgradeSkill',
    name: 'Riset Harga Kompetitor',
    notes: 'Selalu sertakan tabel 3 kompetitor + estimasi margin',
    shareTitle: 'SOP Riset Kompetitor',
    shareBody: 'Gunakan tabel 4 kolom: Nama, Harga, Keunggulan, Celah.',
  }, raka.id);
  assert.equal(raka.skills.length, 1);
  assert.equal(raka.skills[0].level, 1);
  assert.equal(raka.xp, 8);
  assert.equal(s.knowledge.length, 1);

  // Upgrade skill yang sama naik level -> otomatis masuk compiledDirective!
  change(s, {type: 'upgradeSkill', name: 'Riset Harga Kompetitor', notes: 'Tambahkan rekomendasi aksi'}, raka.id);
  assert.equal(raka.skills[0].level, 2);
  assert.match(compileDirective(raka), /Riset Harga Kompetitor \(Lv\.2/);

  // Tugas disetujui first-pass memberi +20 XP -> naik ke Lv.2 Praktisi (>=40 XP)
  change(s, {type: 'task', room: 'studio', title: 'Riset Q2', assignee: raka.id});
  const tid = s.tasks[0].id;
  change(s, {type: 'start', id: tid}, raka.id);
  change(s, {type: 'review', id: tid, note: 'Selesai'}, raka.id);
  change(s, {type: 'approve', id: tid});
  assert.equal(raka.xp, 36);
  change(s, {type: 'learn', lesson: 'Gunakan grafik ringkas'}, raka.id);
  assert.equal(skillRank(raka.xp).level, 2);
  assert.equal(skillRank(raka.xp).title, 'Praktisi');

  // Auto-Playbook lokal cerdas otomatis memetakan tahap ke anggota paling sesuai
  const built = buildSmartPlaybook(s, {goal: 'Buat artikel SEO mingguan siap terbit', roomId: 'studio'});
  assert.equal(built.steps.length, 3);
  assert.equal(built.steps[0].assignee, raka.id, 'Tahap riset otomatis dipetakan ke Raka (Riset)');
  assert.ok(nara);
  assert.equal(snapshot(s, raka.id).workInstructions.skills.length, 1);
});

test('Built-in AI Engine: komunikasi berantai antar-pegawai, Rapat Round-Robin otomatis, Auto-Playbook berantai tanpa Pending, & Self-Upgrade AI', async () => {
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Auto', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  assert.equal(init.data.aiEngine.configured, false);
  const [nara, raka, alya] = init.data.members;

  // Tanpa API key: selfUpgrade tetap bekerja (mode smart-local) & runAgentNow memberi petunjuk jelas
  const localUp = await call('', {method: 'POST', body: {type: 'selfUpgrade', requestId: reqId()}});
  assert.equal(localUp.status, 200);
  assert.equal(localUp.data.upgradedSummary.length, 4);
  assert.equal(localUp.data.upgradedSummary[0].mode, 'smart-local');

  const noKeyWake = await call('', {method: 'POST', body: {type: 'runAgentNow', requestId: reqId()}});
  assert.equal(noKeyWake.status, 400);
  assert.match(noKeyWake.data.error, /GEMINI_API_KEY/);

  // === AKTIFKAN BUILT-IN AI ENGINE ===
  env.GEMINI_API_KEY = 'gem-live-secret';

  // 1. Pemilik kirim pesan -> Nara langsung menjawab & menyebut @Raka -> Raka otomatis bangun dan membalas berantai!
  llmResponder = ({sysText}) => {
    if (sysText.includes('Nara')) {
      return {
        reply: 'Siap Bang! Saya bagi tugas awal, @Raka tolong bantu cek datanya ya.',
        skillUpgrade: {name: 'Koordinasi Cepat', notes: 'Langsung bagi ke divisi terkait'},
      };
    }
    return {
      reply: 'Siap @Nara, data tren minggu ini sudah saya rangkum dalam 3 poin utama!',
      learnLesson: 'Sajikan data tren dalam 3 poin padat',
    };
  };
  const chatRes = await call('', {method: 'POST', body: {type: 'message', room: 'studio', body: 'Halo tim, bagaimana tren minggu ini?', requestId: reqId()}});
  assert.equal(chatRes.status, 200);
  const afterChat = await call('');
  assert.equal(afterChat.data.aiEngine.configured, true);
  assert.ok(!JSON.stringify(afterChat.data).includes('gem-live-secret'), 'API key tidak boleh pernah bocor di snapshot!');
  const chatActors = afterChat.data.messages.filter(m => m.kind === 'chat').map(m => m.actor);
  assert.ok(chatActors.includes(nara.id), 'Nara wajib otomatis menjawab pesan pemilik');
  assert.ok(chatActors.includes(raka.id), 'Raka wajib otomatis terbangun saat disebut @Raka oleh Nara!');

  // 2. Rapat Virtual Round-Robin -> SEMUA peserta menjawab berurutan secara otomatis!
  llmResponder = ({sysText}) => ({
    reply: sysText.includes('Nara') ? 'Pendapat Nara: prioritaskan UX onboarding.' : 'Menanggapi Nara, Raka setuju dan siapkan survei 10 user.',
    meetingNote: sysText.includes('Nara') ? 'Prioritas: percepat onboarding' : '',
  });
  const mtRes = await call('', {
    method: 'POST',
    body: {type: 'startMeeting', room: 'studio', topic: 'Prioritas Bulan Ini', mode: 'round-robin', participants: [nara.id, raka.id], requestId: reqId()},
  });
  assert.equal(mtRes.status, 200);
  const afterMt = await call('');
  const mt = afterMt.data.meetings[0];
  assert.deepEqual(mt.responded, [nara.id, raka.id], 'Semua peserta Round-Robin wajib otomatis menjawab bergiliran!');
  assert.ok(mt.notes.length >= 1, 'Catatan papan tulis rapat tercatat otomatis');

  // 3. Auto-Playbook AI (generatePlaybook + runNow) -> Tahap 1 -> Estafet Otomatis -> Tahap 2 -> langsung masuk status review (ZERO PENDING!)
  llmResponder = ({userText}) => {
    if (userText.includes('Tujuan Playbook:')) {
      return {
        name: 'Auto Konten Kilat',
        description: 'Riset lalu draf konten otomatis',
        steps: [
          {title: 'Riset Bahan', detail: 'Kumpulkan 3 data', output: 'Ringkasan', kind: 'analisis', assignee: raka.id},
          {title: 'Tulis Naskah', detail: 'Susun artikel final', output: 'Artikel MD', kind: 'konten', assignee: alya.id},
        ],
      };
    }
    return {
      summary: 'Tahap selesai dengan self-QA lengkap.',
      resultMarkdown: '# Hasil Kerja Otomatis\n\n- Poin 1\n- Poin 2\n- Poin 3',
      skillUpgrade: {name: 'Eksekusi Estafet', notes: 'Sertakan ringkasan jelas untuk tahap berikutnya'},
    };
  };
  const pbRes = await call('', {
    method: 'POST',
    body: {type: 'generatePlaybook', goal: 'Buat konten mingguan dari riset sampai artikel final', room: 'studio', runNow: true, requestId: reqId()},
  });
  assert.equal(pbRes.status, 200);
  assert.equal(pbRes.data.generatedMode, 'ai');
  const afterPb = await call('');
  const task = afterPb.data.tasks.at(-1);
  assert.equal(task.status, 'review', 'Playbook 2 tahap wajib tuntas otomatis sampai status review — tidak macet di pending!');
  assert.equal(task.assignee, alya.id);
  assert.equal(task.hops, 1);

  // 4. Self-Upgrade berbasis AI meng-upgrade skill + pelajaran pegawai
  llmResponder = () => ({
    skills: [{name: 'Sintesis Strategis', notes: 'Bandingkan 3 opsi dengan risiko dan dampak'}],
    lesson: 'Selalu akhiri analisis dengan 1 rekomendasi tegas',
    sharedSop: {title: 'Standar Analisis Eksekutif', body: 'Mulai dari kesimpulan, lanjutkan tabel bukti.'},
  });
  const aiUp = await call('', {method: 'POST', body: {type: 'selfUpgrade', id: raka.id, requestId: reqId()}});
  assert.equal(aiUp.status, 200);
  assert.equal(aiUp.data.upgradedSummary[0].mode, 'ai');
  assert.ok(aiUp.data.members.find(m => m.id === raka.id).skills.some(sk => sk.name === 'Sintesis Strategis'));
  assert.ok(aiUp.data.knowledge.some(k => k.title === 'Standar Analisis Eksekutif'));

  // 5. Rate limit budget AI harian & per menit
  resetAiEngineState();
  const t0 = Date.now();
  for (let i = 0; i < 14; i++) assert.equal(acquireAiBudget('st-lim', 100, t0 + i * 100).ok, true);
  assert.equal(acquireAiBudget('st-lim', 100, t0 + 2000).reason, 'minute_rate_limit');
});

test('Mode Akun Login muse.ai (0 API Key): Single-Wake Complete, prompt Jadwal Rutin/Panggil/Upgrade, & UI bersih', () => {
  const s = fresh(4);
  const [nara, raka] = s.members;

  // 1. Directive, Kerangka Berpikir Pakar, Konteks Lintas Tim, & pendingForMe Single-Wake
  assert.match(compileDirective(raka), /PROTOKOL 1× BANGUN TUNTAS \/ SINGLE-WAKE/);
  assert.match(compileDirective(raka), /PROTOKOL BERPIKIR KRITIS 4-TAHAP/);
  assert.match(compileDirective(raka), /upgradeSkill/);
  assert.equal(matchExpertFramework(nara).id, 'coordinator');
  assert.equal(matchExpertFramework(raka).id, 'research');
  assert.ok(buildQualityChecklist(raka).length >= 4);
  assert.equal(buildDeliverableBlueprint(raka).length, 5);

  // Smart Brief Architect mempertajam kalimat singkat 4 kata menjadi brief profesional + kriteria hasil tanpa API key
  const enhanced = enhanceBriefText({
    title: 'Analisis kompetitor baru',
    rawDetail: 'cek 3 kompetitor parfum lokal',
    member: raka,
    studioKnowledge: [{title: 'SOP Riset Harga'}],
  });
  assert.equal(enhanced.kind, 'analisis');
  assert.match(enhanced.detail, /Triangulasi Bukti/);
  assert.match(enhanced.detail, /SOP Riset Harga/);
  assert.match(enhanced.output, /Ringkasan Eksekutif/);

  // Pengaturan cognitiveDepth (boardroom) tersimpan & masuk ke compiledDirective
  change(s, {type: 'member', id: raka.id, name: raka.name, role: raka.role, brief: raka.brief, cognitiveDepth: 'boardroom'});
  assert.match(compileDirective(raka), /Kelas Dewan Direksi/);

  // Tugas yang sudah disetujui masuk ke recentApprovedWork rekan satu ruang
  change(s, {type: 'task', room: 'studio', title: 'Audit Baseline Q1', detail: 'Ringkas temuan Q1', assignee: nara.id});
  const doneTid = s.tasks[0].id;
  change(s, {type: 'start', id: doneTid}, nara.id);
  change(s, {type: 'message', room: 'studio', task: doneTid, body: 'Baseline Q1: konversi naik 18% di segmen UMKM.'}, nara.id);
  change(s, {type: 'review', id: doneTid, note: 'Tuntas'}, nara.id);
  change(s, {type: 'approve', id: doneTid});

  change(s, {type: 'startMeeting', room: 'studio', topic: 'Evaluasi Mingguan', agenda: 'Bahas progres Q2', mode: 'simultaneous', participants: [nara.id, raka.id]});
  change(s, {type: 'message', room: 'studio', body: '@Raka tolong cek data terbaru', mentions: [raka.id]});
  change(s, {type: 'task', room: 'studio', title: 'Riset Pasar Q2', detail: 'Kumpulkan 3 tren utama + angka', output: 'Tabel Markdown', assignee: raka.id});
  const tid = s.tasks[1].id;
  change(s, {type: 'message', room: 'studio', task: tid, body: 'Utamakan data Indonesia terbaru ya.'});

  const snap = snapshot(s, raka.id, 0);
  const wi = snap.workInstructions;
  assert.equal(wi.reasoningFramework.id, 'research');
  assert.ok(wi.qualityChecklist.length >= 4);
  assert.ok(wi.teammateDirectory.some(p => p.id === nara.id), 'Direktori rekan satu ruang harus tersedia untuk kolaborasi');
  assert.ok(wi.recentApprovedWork.some(w => w.title === 'Audit Baseline Q1'), 'Hasil disetujui sebelumnya harus masuk konteks kecerdasan');

  const p = snap.pendingForMe;
  assert.equal(p.urgent, true);
  assert.match(p.singleWakeRule, /1 sesi bangun/i);
  assert.ok(p.recommendedSequence.length >= 3, 'recommendedSequence harus mengurutkan rapat, mention, & tugas');
  assert.match(p.recommendedSequence[0], /RAPAT AKTIF/);
  assert.equal(p.myQueuedTasks[0].detail, 'Kumpulkan 3 tren utama + angka');
  assert.equal(p.myQueuedTasks[0].latestOwnerNote, 'Utamakan data Indonesia terbaru ya.');
  assert.ok(p.myQueuedTasks[0].qualityRubric.length >= 4);

  // 2. Helper prompt Jadwal Rutin & 1-klik Panggil di Tab Muse (task, meeting, member, upgrade)
  const routine = buildMuseRoutinePrompt(raka, 'https://example.supabase.co/functions/v1/muse-team');
  assert.match(routine, /Scheduled Task/);
  assert.match(routine, /PROTOKOL 1× BANGUN TUNTAS/);
  assert.match(routine, /upgradeSkill/);

  const wakeTask = buildMuseWakePrompt(s, {taskId: tid});
  assert.match(wakeTask, /Riset Pasar Q2/);
  assert.match(wakeTask, /TUNTAS dalam 1 sesi/);

  const wakeMeeting = buildMuseWakePrompt(s, {roomId: 'studio'});
  assert.match(wakeMeeting, /Evaluasi Mingguan/);
  assert.match(wakeMeeting, /pendingForMe\.activeMeeting/);

  const wakeMember = buildMuseWakePrompt(s, {memberId: raka.id});
  assert.match(wakeMember, /pendingForMe\.recommendedSequence/);

  const wakeUpgrade = buildMuseWakePrompt(s, {memberId: raka.id, mode: 'upgrade'});
  assert.match(wakeUpgrade, /SELF-UPGRADE/);
  assert.match(wakeUpgrade, /upgradeSkill/);

  // 3. UI bersih tanpa peringatan kuning API key, tanpa inline style, tanpa frasa "Pegawai AI"
  const uiSrc = fs.readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
  const arenaSrc = fs.readFileSync(new URL('../dist/meeting-arena.js', import.meta.url), 'utf8');
  const helpersSrc = fs.readFileSync(new URL('../dist/ux-helpers.js', import.meta.url), 'utf8');
  assert.ok(!uiSrc.includes('Mesin AI Built-in Supabase Belum Diberi API Key'), 'Peringatan API key tidak boleh mengganggu mode akun login Muse');
  assert.ok(uiSrc.includes('Mode Akun Login muse.ai Aktif'));
  assert.ok(uiSrc.includes('wakeMuseTask') && uiSrc.includes('wakeMuseMeeting') && uiSrc.includes('wakeMuseMember') && uiSrc.includes('upgradeMuseMember') && uiSrc.includes('museRoutineModal'));
  assert.ok(arenaSrc.includes('wakeMuseMeeting'));
  for (const [name, src] of [['ui.js', uiSrc], ['meeting-arena.js', arenaSrc], ['ux-helpers.js', helpersSrc]]) {
    assert.ok(!/\bstyle\s*=\s*["']/.test(src), name + ' wajib bebas inline style (CSP)');
    assert.ok(!src.includes('Pegawai AI'), name + ' tidak boleh mengandung frasa Pegawai AI');
  }
});

test('Executive Conclusion Engine & Agile Specialist Triage: ekstraksi kesimpulan, estafet stageConclusions, kesimpulan rapat, & rute spesialis', () => {
  const s = fresh(6); // Nara, Raka, Alya, Bima, Sena, Kirana
  const [nara, raka, alya, bima, sena, kirana] = s.members;

  // 1. Agile Specialist Triage memilih spesialis paling relevan & menyeimbangkan beban antrean
  assert.equal(recommendBestAssignee(s, {title: 'Analisis 3 kompetitor pasar kopi'}).memberId, raka.id);
  assert.equal(recommendBestAssignee(s, {title: 'Perbaiki bug optimasi server dan keamanan API'}).memberId, bima.id);
  assert.equal(recommendBestAssignee(s, {title: 'Rancang eksperimen iklan Instagram & konversi funnel'}).memberId, kirana.id);
  assert.equal(recommendBestAssignee(s, {title: 'Audit kualitas dan sunting naskah final'}).memberId, sena.id);

  // Jika Raka penuh antrean (3 tugas terbuka), tugas umum dialihkan ke rekan yang bebas antrean
  for (let i = 0; i < 3; i++) {
    change(s, {type: 'task', room: 'studio', title: 'Antrean Raka #' + (i + 1), assignee: raka.id});
  }
  const balanced = recommendBestAssignee(s, {title: 'Koordinasi prioritas target kuartal'});
  assert.equal(balanced.memberId, nara.id);

  // 2. Executive Conclusion Engine mengekstrak kesimpulan, poin bukti, rekomendasi, & skor Self-QA tanpa API key
  const mdDeliverable = [
    '## 1. Kesimpulan & Ringkasan Eksekutif',
    'Paket langganan tahunan Rp 299rb terbukti paling menguntungkan karena meningkatkan retensi 34% dibanding bulanan.',
    '',
    '## 2. Analisis Inti',
    '- Margin bersih naik dari 42% menjadi 61% pada segmen UKM.',
    '- Kompetitor A dan B belum menyediakan fitur onboarding instan.',
    '- Risiko churn bulan pertama turun drastis dengan diskon tahunan.',
    '',
    '## 4. Rencana Tindak Lanjut Konkret',
    '- Luncurkan eksperimen harga Rp 299rb pada halaman landing utama minggu ini.',
    '',
    'Skor Self-QA: 9/10',
  ].join('\n');

  const ex = extractExecutiveConclusion(mdDeliverable, 'Siap ditinjau');
  assert.match(ex.summary, /Paket langganan tahunan Rp 299rb/);
  assert.equal(ex.confidence, 9);
  assert.ok(ex.keyPoints.length >= 2);
  assert.match(ex.recommendation, /Luncurkan eksperimen harga Rp 299rb/);

  // 3. Playbook 2 tahap: stageConclusions diwariskan ke previousStageSummary tahap ke-2, lalu conclusion akhir tersimpan saat review
  change(s, {
    type: 'playbook',
    name: 'Riset ke Produk',
    room: 'studio',
    steps: [
      {title: 'Riset Harga', detail: 'Cek kompetitor', assignee: raka.id},
      {title: 'Keputusan Paket', detail: 'Kunci fitur', assignee: alya.id},
    ],
  });
  change(s, {type: 'runPlaybook', id: s.playbooks[0].id, topic: 'Strategi Harga Q4'});
  const pbTask = s.tasks.at(-1);
  change(s, {type: 'start', id: pbTask.id}, raka.id);
  change(s, {type: 'message', room: 'studio', task: pbTask.id, body: mdDeliverable}, raka.id);
  change(s, {type: 'review', id: pbTask.id, note: 'Riset harga selesai'}, raka.id);

  // Otomatis estafet ke Alya + mewariskan kesimpulan tahap 1 di pendingForMe!
  assert.equal(pbTask.assignee, alya.id);
  assert.equal(pbTask.stageConclusions.length, 1);
  const alyaSnap = snapshot(s, alya.id, 0);
  const queuedForAlya = alyaSnap.pendingForMe.myQueuedTasks.find(x => x.id === pbTask.id);
  assert.match(queuedForAlya.previousStageSummary, /Kesimpulan Tahap Sebelumnya/);

  change(s, {type: 'start', id: pbTask.id}, alya.id);
  change(s, {
    type: 'review',
    id: pbTask.id,
    note: 'Spesifikasi paket siap diluncurkan.',
    conclusion: 'Kunci 2 tier harga (Starter & Tahunan Pro) dan rilis hari Senin.',
    recommendation: 'Aktifkan banner promo tahunan di halaman utama.',
    confidence: 9,
  }, alya.id);
  assert.equal(pbTask.status, 'review');
  const finalConc = synthesizeTaskConclusion(s, pbTask.id);
  assert.match(finalConc.summary, /Kunci 2 tier harga/);
  assert.match(finalConc.recommendation, /Aktifkan banner promo/);
  assert.equal(finalConc.confidence, 9);
  assert.equal(finalConc.stageConclusions.length, 1);

  // 4. Sintesis kesimpulan rapat otomatis
  change(s, {type: 'startMeeting', room: 'studio', topic: 'Go-To-Market Q4', participants: [nara.id, alya.id]});
  change(s, {type: 'message', room: 'studio', body: 'Kesimpulan: Fokus kanal organik B2B dulu.\nRekomendasi: Siapkan 3 studi kasus pelanggan.'}, nara.id);
  change(s, {type: 'addMeetingNote', room: 'studio', text: 'Fokus kanal organik B2B selama 2 minggu'});
  const mtSyn = synthesizeMeetingConclusion(s, 'studio');
  assert.match(mtSyn.summary, /Fokus kanal organik B2B/);
  assert.equal(mtSyn.decisions.length, 1);
});

test('Orkestrator Target Lintas-Tim (orchestrateGoal) & Eksekutor Cepat 0-API-Key (smartAssist) bekerja tuntas tanpa macet di Pending', async () => {
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Tangkas', count: 5, requestId: reqId()}});
  assert.equal(init.status, 200);
  assert.equal(init.data.aiEngine.configured, false);

  // 1. Unit decomposeGoalToTeamTasks memecah tujuan ke beberapa spesialis berbeda secara MECE
  const sLocal = fresh(5);
  const plan = decomposeGoalToTeamTasks(sLocal, {goal: 'Riset kompetitor parfum, susun copy landing page, dan buat SOP pengiriman'});
  assert.ok(plan.tasks.length >= 3);
  const uniqueAssignees = new Set(plan.tasks.map(t => t.assignee));
  assert.ok(uniqueAssignees.size >= 3, 'Tugas paralel harus disebar ke spesialis berbeda');
  const synDoc = buildSmartTaskSynthesis(sLocal, plan.tasks[0], sLocal.members[1]);
  assert.match(synDoc.resultMarkdown, /Kesimpulan & Ringkasan Eksekutif/);
  assert.equal(synDoc.confidence, 8);

  // 2. Endpoint orchestrateGoal (tanpa API key) membuat sub-tugas paralel + ringkasan Koordinator di chat
  const orch = await call('', {
    method: 'POST',
    body: {type: 'orchestrateGoal', goal: 'Riset pasar Q4, siapkan konten promosi, dan susun SOP operasional', room: 'studio', priority: 'high', requestId: reqId()},
  });
  assert.equal(orch.status, 200);
  assert.equal(orch.data.orchestratedMode, 'smart-local');
  assert.ok(orch.data.taskCount >= 3);
  assert.equal(orch.data.tasks.length, orch.data.taskCount);

  // 3. Endpoint smartAssist (tanpa API key) mengeksekusi tugas antrean langsung sampai status review lengkap dengan conclusion!
  const firstTaskId = orch.data.tasks[0].id;
  const assistTask = await call('', {
    method: 'POST',
    body: {type: 'smartAssist', taskId: firstTaskId, requestId: reqId()},
  });
  assert.equal(assistTask.status, 200);
  assert.equal(assistTask.data.mode, 'smart-local');
  assert.equal(assistTask.data.executed, 1);
  const updatedTask = assistTask.data.tasks.find(t => t.id === firstTaskId);
  assert.equal(updatedTask.status, 'review');
  assert.ok(updatedTask.conclusion?.summary?.length > 20, 'smartAssist wajib menyertakan kesimpulan tegas pada tugas review');

  // 4. Endpoint smartAssist pada Rapat Round-Robin menjawab seluruh peserta bergiliran sampai tuntas walau tanpa API key!
  const [m1, m2] = orch.data.members;
  await call('', {
    method: 'POST',
    body: {type: 'startMeeting', room: 'studio', topic: 'Evaluasi Eksekusi Q4', mode: 'round-robin', participants: [m1.id, m2.id], requestId: reqId()},
  });
  const assistMt = await call('', {
    method: 'POST',
    body: {type: 'smartAssist', roomId: 'studio', requestId: reqId()},
  });
  assert.equal(assistMt.status, 200);
  assert.equal(assistMt.data.executed, 2);
  assert.deepEqual(assistMt.data.meetings[0].responded, [m1.id, m2.id]);
});

test('v7 Akselerasi Mesin AI: thinkingBudget adaptif Gemini 2.5 & Batched runAutoWave (nol badai lock DB untuk rapat 4 peserta serentak)', async () => {
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Turbo', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka, alya, bima] = init.data.members;
  env.GEMINI_API_KEY = 'gem-live-secret';

  // 1. Rapat serentak 4 peserta: thinkingBudget=0 untuk kecepatan sub-detik & HANYA 3 PATCH total (1 startMeeting + 1 batched pre-write + 1 batched post-commit)!
  const seenBudgets = [];
  patchCalls = 0;
  llmResponder = ({sysText, genConfig}) => {
    seenBudgets.push(genConfig?.thinkingConfig?.thinkingBudget);
    const who = [nara, raka, alya, bima].find(m => sysText.includes(m.name))?.nickname || 'Tim';
    return {
      reply: `Kesimpulan ${who}: rilis mobile-first minggu ini dengan metrik LCP < 2 detik.`,
      meetingNote: who === 'Nara' ? 'Target mobile LCP < 2 detik' : '',
    };
  };
  const mtRes = await call('', {
    method: 'POST',
    body: {type: 'startMeeting', room: 'studio', topic: 'Sprint Mobile Turbo', mode: 'simultaneous', participants: [nara.id, raka.id, alya.id, bima.id], requestId: reqId()},
  });
  assert.equal(mtRes.status, 200);
  assert.deepEqual(seenBudgets, [0, 0, 0, 0], 'Semua giliran rapat Gemini 2.5 Flash wajib memakai thinkingBudget=0 agar respon instan');
  assert.equal(patchCalls, 3, 'Rapat serentak 4 peserta wajib tuntas dalam tepat 3 DB PATCH (startMeeting + 1 pre-batch + 1 post-batch) tanpa tabrakan lock!');
  const afterMt = await call('');
  assert.equal(afterMt.data.meetings[0].responded.length, 4);

  // 2. Tugas mendalam (cognitiveDepth default 'deep') memakai thinkingBudget terkendali > 0 (1024), sedangkan 'sharp' memakai 256
  await call('', {method: 'POST', body: {type: 'member', id: raka.id, name: raka.name, role: raka.role, brief: raka.brief, cognitiveDepth: 'sharp', requestId: reqId()}});
  const taskBudgets = [];
  llmResponder = ({genConfig}) => {
    taskBudgets.push(genConfig?.thinkingConfig?.thinkingBudget);
    return {
      summary: 'Analisis selesai cepat.',
      conclusion: 'Pilih opsi B karena ROI 2,4× lebih tinggi.',
      recommendation: 'Uji coba 10 pengguna minggu ini.',
      confidence: 9,
      resultMarkdown: '## Kesimpulan\nPilih opsi B.',
    };
  };
  await call('', {method: 'POST', body: {type: 'task', room: 'studio', title: 'Audit Cepat', detail: 'Bandingkan opsi A & B', assignee: raka.id, requestId: reqId()}});
  assert.equal(taskBudgets[0], 256, 'Tugas mode sharp wajib memakai thinkingBudget=256');
});

test('v8 Uncapped Mastery & Limitless Thinking: 60 skill/pegawai, Lv.1-10, 10+ peringkat tanpa batas XP, Deep Upgrade (+5 skill & pola pikir), & seleksi konteks relevan', async () => {
  assert.ok(MAX_SKILLS_PER_MEMBER >= 60);
  assert.equal(MAX_SKILL_LEVEL, 10);
  assert.ok(MAX_LESSONS_PER_MEMBER >= 100);
  assert.ok(Object.keys(ROLE_SKILL_TREES).length >= 12);
  assert.ok(skillRank(2200).level === 10 && skillRank(3500).level >= 12, 'Peringkat XP wajib terus bertumbuh tanpa plafon di atas Lv.10');

  // Peran kustom baru otomatis dikenali domain pakarnya (finance, legal, design, sales, data-ai)
  assert.equal(matchExpertFramework({role: 'CFO Keuangan'}).id, 'finance');
  assert.equal(matchExpertFramework({role: 'Legal Counsel'}).id, 'legal');
  assert.equal(matchExpertFramework({role: 'UI/UX Designer'}).id, 'design');
  assert.equal(matchExpertFramework({role: 'B2B Sales Lead'}).id, 'sales');
  assert.equal(matchExpertFramework({role: 'AI Engineer & Data Science'}).id, 'data-ai');

  // Deep Upgrade berulang (0 API key) terus membuka skill BARU (tidak mengulang 2 skill!) hingga >15 skill + menaikkan cognitiveDepth ke unlimited!
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Master', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const bima = init.data.members[3]; // Engineering

  for (let round = 0; round < 4; round++) {
    const up = await call('', {method: 'POST', body: {type: 'selfUpgrade', id: bima.id, intensity: 'deep', requestId: reqId()}});
    assert.equal(up.status, 200);
    assert.equal(up.data.upgradedSummary[0].upgraded.length, 5);
  }

  const after = await call('');
  const bimaNow = after.data.members.find(m => m.id === bima.id);
  assert.ok(bimaNow.skills.length >= 16, `Setelah 4× Deep Upgrade, Bima wajib menguasai >=16 skill unik (aktual: ${bimaNow.skills.length})`);
  assert.equal(bimaNow.cognitiveDepth, 'unlimited', 'Deep Upgrade berulang wajib menaikkan pola pikir ke tingkat Pemikir Tanpa Batas (unlimited)');
  assert.ok(bimaNow.xp >= 110);

  // Seleksi konteks relevan memilih skill terkait keamanan/API saat topik tentang keamanan!
  const rel = selectRelevantContext(bimaNow, 'Audit keamanan SSRF dan optimasi latensi API', {maxSkills: 4, maxLessons: 4});
  assert.equal(rel.skills.length, 4);
  assert.ok(rel.skills.some(sk => /Security|Latensi|Arsitektur/i.test(sk.name)), 'Seleksi relevan wajib mengangkat skill yang paling cocok dengan topik');

  // Skill individual bisa di-upgrade sampai Lv.10!
  const firstSk = bimaNow.skills[0];
  const lv10 = await call('', {method: 'POST', body: {type: 'upgradeSkill', id: bima.id, name: firstSk.name, level: 10, notes: 'Mastery penuh', requestId: reqId()}});
  assert.equal(lv10.status, 200);
  assert.equal(lv10.data.members.find(m => m.id === bima.id).skills.find(x => x.name === firstSk.name).level, 10);
});

test('v9 Kecerdasan Eksploratif & Hasil Media/Poster Langsung Tampil di Chat (Mode 0-API-Key & Mode AI)', async () => {
  assert.equal(isVisualMediaRequest('Buat poster promo Ramadan untuk Instagram'), true);
  assert.equal(isVisualMediaRequest('Perbaiki konfigurasi database PostgreSQL'), false);
  const autoSpec = buildAutoPosterSpec({title: 'Buat banner launching produk skincare'});
  assert.equal(autoSpec.aspect, 'landscape');
  assert.ok(autoSpec.bullets.length >= 2);

  const s0 = fresh(5);
  const directive = compileDirective(s0.members[2], s0.knowledge);
  assert.match(directive, /KEBEBASAN EKSPLORASI KREATIF & ADAPTASI KONTEKSTUAL/, 'Pegawai wajib memiliki mandat eksplorasi kreatif melampaui SOP kaku');

  // 1. Mode 0-API-Key (smartAssist): tugas poster menghasilkan blok ```poster langsung di chat grup!
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Kreatif', count: 5, requestId: reqId()}});
  assert.equal(init.status, 200);
  const kirana = init.data.members[4];
  const created = await call('', {
    method: 'POST',
    body: {type: 'task', room: 'studio', title: 'Buat poster promo kopi Ramadan diskon 35%', detail: 'Target pekerja muda, tonjolkan rasa creamy gula aren', kind: 'konten', assignee: kirana.id, requestId: reqId()},
  });
  const posterTask = created.data.tasks.at(-1);
  const assisted = await call('', {method: 'POST', body: {type: 'smartAssist', taskId: posterTask.id, requestId: reqId()}});
  assert.equal(assisted.status, 200);
  const chatDeliverable = assisted.data.messages.findLast(m => m.task === posterTask.id && m.kind === 'chat' && m.actor === kirana.id);
  assert.ok(chatDeliverable, 'Hasil kerja wajib dikirim langsung sebagai pesan chat di ruang kerja');
  assert.match(chatDeliverable.body, /```poster/, 'Hasil tugas poster wajib memuat blok desain visual ```poster langsung di chat');
  assert.match(chatDeliverable.body, /Eksplorasi Kreatif/, 'Hasil kerja wajib memuat eksplorasi kreatif di luar brief kaku');

  // 2. Mode AI (GEMINI_API_KEY aktif): JSON poster dari AI otomatis disematkan sebagai ```poster langsung di pesan chat!
  env.GEMINI_API_KEY = 'gem-live-secret';
  llmResponder = () => ({
    summary: 'Poster kampanye webinar keamanan siber siap tayang.',
    conclusion: 'Gunakan headline provokatif tentang kebocoran data untuk CTR 2,8× lebih tinggi.',
    recommendation: 'Tayangkan versi 4:5 di Instagram dan LinkedIn.',
    confidence: 9,
    poster: {
      palette: 'ocean',
      aspect: 'portrait',
      kicker: 'WEBINAR EKSEKUTIF',
      badge: 'GRATIS',
      title: 'Zero-Trust Cloud 2026',
      subtitle: 'Strategi praktis melindungi infrastruktur modern.',
      bullets: ['Live demo arsitektur anti-ransomware', 'Sertifikat resmi peserta'],
      cta: 'Daftar Kursi Gratis →',
    },
    resultMarkdown: '## Konsep Visual & Copywriting\nFokus pada urgensi keamanan cloud dan bukti studi kasus nyata.',
  });
  const aiTaskRes = await call('', {
    method: 'POST',
    body: {type: 'task', room: 'studio', title: 'Desain flyer webinar keamanan cloud', detail: 'Untuk audiens CTO & IT Manager', kind: 'konten', assignee: kirana.id, requestId: reqId()},
  });
  assert.equal(aiTaskRes.status, 200);
  const afterAi = await call('');
  const aiTask = afterAi.data.tasks.at(-1);
  assert.equal(aiTask.status, 'review');
  const aiChatMsg = afterAi.data.messages.findLast(m => m.task === aiTask.id && m.kind === 'chat' && m.actor === kirana.id);
  assert.ok(aiChatMsg);
  assert.match(aiChatMsg.body, /```poster/);
  assert.match(aiChatMsg.body, /Zero-Trust Cloud 2026/);
});

test('Disiplin Perintah Pemilik (Mode Hening), Anti-Pingpong Antar-Pegawai, & Refresh Idempotent Tanpa Balasan Ulang', async () => {
  // 1. Deteksi niat berhenti vs instruksi kerja biasa
  assert.equal(detectOwnerStopIntent('sudah berhenti membahas ini ya'), true);
  assert.equal(detectOwnerStopIntent('@Nara tolong stop bahas topik itu'), true);
  assert.equal(detectOwnerStopIntent('jangan dibalas lagi'), true);
  assert.equal(detectOwnerStopIntent('cukup'), true);
  assert.equal(detectOwnerStopIntent('jangan lupa lampirkan tabel harga kompetitor'), false);
  assert.equal(detectOwnerResumeIntent('silakan lanjutkan diskusi ini'), true);

  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Tertib', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka, alya] = init.data.members;
  env.GEMINI_API_KEY = 'gem-live-secret';

  // 2. Anti-pingpong: meskipun Nara men-@mention Raka, lalu Raka men-@mention Nara kembali, rantai otomatis berhenti (maks 1 estafet, tidak berputar 7 lapis)!
  llmCalls = 0;
  llmResponder = ({sysText}) => {
    if (sysText.includes(nara.name)) return {reply: 'Analisis awal selesai, mohon cek @Raka untuk data harga.'};
    return {reply: 'Data harga valid, kembali ke @Nara dan @Alya untuk catatan.'};
  };
  await call('', {method: 'POST', body: {type: 'message', room: 'studio', body: 'Bahas strategi harga Q4', requestId: reqId()}});
  const afterChat = await call('');
  assert.equal(llmCalls, 2, 'Obrolan bebas wajib dibatasi maksimal 1 sambutan rekan tanpa pingpong bolak-balik!');

  // 3. Saat rapat aktif pun, ketika Pemilik menginstruksikan "berhenti membahas", AI TIDAK membalas (0 panggilan LLM), rapat ditutup, & ruang terkunci hening!
  await call('', {method: 'POST', body: {type: 'startMeeting', room: 'studio', topic: 'Debat Panjang', participants: [nara.id, raka.id], requestId: reqId()}});
  await call('');
  const callsBeforeStop = llmCalls;
  const stopRes = await call('', {
    method: 'POST',
    body: {type: 'message', room: 'studio', body: '@Nara @Raka sudah cukup, berhenti membahas topik ini sekarang!', mentions: [nara.id, raka.id], requestId: reqId()},
  });
  assert.equal(stopRes.status, 200);
  const afterStop = await call('');
  assert.equal(llmCalls, callsBeforeStop, 'Instruksi berhenti dari pemilik DILARANG memicu balasan AI apa pun!');
  const studioRoom = afterStop.data.rooms.find(r => r.id === 'studio');
  assert.equal(studioRoom.quiet, true, 'Ruang wajib masuk Mode Hening');
  assert.equal(afterStop.data.meetings.some(mt => mt.active), false, 'Rapat aktif di ruang tersebut wajib otomatis dihentikan');

  // 4. Refresh berulang kali oleh pemilik TIDAK menambah pesan baru & worker/Muse eksternal tidak mengulang mention lama!
  const msgCountAtStop = afterStop.data.messages.length;
  const refresh1 = await call('');
  const refresh2 = await call('');
  assert.equal(refresh1.data.messages.length, msgCountAtStop);
  assert.equal(refresh2.data.messages.length, msgCountAtStop);

  // Terbitkan token pegawai untuk menguji penolakan keras di /agent & kekosongan pendingForMe.mentionsToMe
  const rawEmpTok = `muse.${ownerId}.${nara.id}.${'a'.repeat(64)}`;
  const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawEmpTok));
  const empHash = Array.from(new Uint8Array(hashBuf), b => b.toString(16).padStart(2, '0')).join('');
  await call('', {method: 'POST', body: {type: 'credential', id: nara.id, hash: empHash, requestId: reqId()}});

  const agentSnap = await call('/agent', {token: rawEmpTok});
  assert.equal(agentSnap.status, 200);
  assert.equal(agentSnap.data.pendingForMe.mentionsToMe.length, 0, 'mentionsToMe wajib kosong saat Mode Hening agar tab Muse tidak membalas ulang!');
  assert.equal(agentSnap.data.pendingForMe.quietRooms.length, 1);

  // Worker restart (lastHandledMsgId: 0) juga mengembalikan null (tidak menjawab ulang chat lama)
  const freshWorkerState = {lastHandledMsgId: 0, lastMeetingKey: '', lastHandledTaskMsgId: new Map(), agentTurnsByRoom: new Map()};
  assert.equal(pickNextWorkItem(agentSnap.data, freshWorkerState, new Set([nara.id, raka.id])), null);

  // Jika agen eksternal membandel mencoba kirim obrolan umum di ruang hening -> ditolak server 400!
  const roguePost = await call('/agent', {
    method: 'POST',
    token: rawEmpTok,
    body: {type: 'message', room: 'studio', body: 'Saya tetap mau membahas topik tadi!', requestId: reqId()},
  });
  assert.equal(roguePost.status, 400);
  assert.match(roguePost.data.error, /Mode Hening aktif/);

  // 5. Saat pemilik memanggil spesifik @Raka lewat pesan BARU di ruang hening, HANYA Raka yang boleh menjawab 1x (tanpa menyeret rekan lain)!
  llmResponder = () => ({reply: 'Siap, hanya saya yang menjawab singkat sesuai panggilan baru @Alya.'});
  const directNew = await call('', {
    method: 'POST',
    body: {type: 'message', room: 'studio', body: '@Raka berapa angka ringkasnya saja?', mentions: [raka.id], requestId: reqId()},
  });
  assert.equal(directNew.status, 200);
  const afterDirect = await call('');
  assert.equal(llmCalls, callsBeforeStop + 1, 'Hanya pegawai yang dipanggil baru oleh pemilik yang menjawab 1x tanpa estafet ke rekan lain');

  // 6. Tombol / aksi setRoomQuiet(false) mengaktifkan kembali diskusi secara normal
  const unquiet = await call('', {method: 'POST', body: {type: 'setRoomQuiet', room: 'studio', quiet: false, requestId: reqId()}});
  assert.equal(unquiet.status, 200);
  assert.equal(unquiet.data.rooms.find(r => r.id === 'studio').quiet, undefined);
});

test('v10 Memori Permanen Ruang, Topik Dihentikan, ?tail=1 (>100 pesan), & Riwayat Tugas/Lampiran Lengkap', async () => {
  // 1. Uji batas >100 pesan: snapshot default tetap paginasi maju (kompatibel lama), sedangkan {tail:true} selalu ambil 100 pesan TERBARU!
  const s = fresh(4);
  const [nara, raka] = s.members;
  for (let i = 1; i <= 135; i++) {
    change(s, {type: 'message', room: 'studio', body: 'Log pesan studio #' + i}, i % 2 === 0 ? nara.id : 'owner');
  }
  const fwd = snapshot(s, nara.id, 0);
  assert.equal(fwd.messages.length, 100);
  assert.equal(fwd.messages[0].id, 1);
  assert.equal(fwd.hasMore, true);

  const tailSnap = snapshot(s, nara.id, 0, {tail: true});
  assert.equal(tailSnap.messages.length, 100);
  assert.equal(tailSnap.messages[0].id, 36);
  assert.equal(tailSnap.messages.at(-1).id, 135);
  assert.equal(tailSnap.hasMore, false);
  assert.ok(tailSnap.pendingForMe.recentRoomContext.length >= 10, 'pendingForMe wajib menyertakan recentRoomContext mutakhir');
  assert.equal(tailSnap.pendingForMe.recentRoomContext.at(-1).id, 135);

  // 2. Memori permanen & topik dihentikan: perintah stop otomatis merekam stoppedTopics + room.memory, serta muncul di pendingForMe.roomMemories
  change(s, {type: 'message', room: 'studio', body: 'stop bahas kampanye diskon ramadhan ya'}, 'owner');
  const rStudio = s.rooms.find(r => r.id === 'studio');
  assert.equal(rStudio.quiet, true);
  assert.ok((rStudio.stoppedTopics || []).some(x => /kampanye diskon ramadhan/i.test(x.text)), 'Topik yang dihentikan pemilik wajib terekam permanen');
  assert.ok((rStudio.memory || []).some(x => x.kind === 'stopped' && /kampanye diskon ramadhan/i.test(x.text)));

  const snapAfterStop = snapshot(s, raka.id, 0, {tail: true});
  assert.ok((snapAfterStop.pendingForMe.roomMemories || []).some(rm => rm.room === 'studio' && rm.stoppedTopics.some(t => /kampanye diskon ramadhan/i.test(t))));

  // 3. Aksi addRoomMemory & clearRoomMemory hanya untuk pemilik
  assert.throws(() => change(s, {type: 'addRoomMemory', room: 'studio', text: 'Coba pegawai'}, nara.id), /Khusus pemilik/);
  change(s, {type: 'addRoomMemory', room: 'studio', text: 'Fokus B2B Q4: target margin 60%', kind: 'decision'}, 'owner');
  assert.ok(rStudio.memory.some(x => x.text.includes('target margin 60%')));

  // 4. recentRoomHistory menyertakan hasil utas tugas & nama lampiran (tidak lagi membuang m.task!)
  change(s, {type: 'task', room: 'studio', title: 'Poster Kopi Gayo', assignee: nara.id});
  const tid = s.tasks[0].id;
  change(s, {type: 'start', id: tid}, nara.id);
  change(s, {type: 'message', room: 'studio', task: tid, body: 'Poster final selesai dibuat dengan tema emerald-gold.'}, nara.id);
  s.messages.push({
    id: ++s.seq,
    room: 'studio',
    task: tid,
    actor: nara.id,
    kind: 'chat',
    body: 'File PNG HD terlampir',
    at: new Date().toISOString(),
    file: {id: 'f-1', name: 'poster-gayo-hd.png', mime: 'image/png', size: 84000},
  });
  const hist = recentRoomHistory(s, 'studio', 24);
  assert.match(hist, /\[Tugas: Poster Kopi Gayo\]/, 'recentRoomHistory wajib menyertakan pesan hasil utas tugas');
  assert.match(hist, /\[Lampiran: poster-gayo-hd\.png\]/, 'recentRoomHistory wajib menyertakan nama berkas lampiran');

  // 5. Uji endpoint /agent?after=0&tail=1 melalui HTTP handler
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Memori', count: 4, requestId: reqId()}});
  const emp = init.data.members[0];
  const rawTok = `muse.${ownerId}.${emp.id}.${'b'.repeat(64)}`;
  const hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawTok));
  const empHash = Array.from(new Uint8Array(hBuf), b => b.toString(16).padStart(2, '0')).join('');
  await call('', {method: 'POST', body: {type: 'credential', id: emp.id, hash: empHash, requestId: reqId()}});
  await call('', {method: 'POST', body: {type: 'addRoomMemory', room: 'studio', text: 'Gunakan bahasa ringkas & lugas', kind: 'note', requestId: reqId()}});
  const agTail = await call('/agent?after=0&tail=1', {token: rawTok});
  assert.equal(agTail.status, 200);
  assert.ok(agTail.data.pendingForMe.roomMemories.some(rm => rm.memory.some(m => m.includes('bahasa ringkas'))));
});

test('v11 Protokol Rapat Owner-First, Panggilan Nama Tanpa @, & Upgrade Diskusi Tim', async () => {
  assert.ok(MAX_SKILLS_PER_MEMBER >= 80);
  assert.ok(DISCUSSION_MASTERY_SKILLS.length >= 8);

  const s0 = fresh(4);
  const [m0, m1, m2, m3] = s0.members;
  assert.match(compileDirective(m0), /PROTOKOL DISKUSI PRESISI & RAPAT OWNER-FIRST/);

  // 1. Panggilan nama alami tanpa @, panggilan jabatan, & panggilan seluruh tim
  assert.deepEqual(
    extractSmartMentions('Raka dan Alya tolong cek laporan Q4 ini', s0.members),
    [m1.id, m2.id],
    'Menyebut nama tanpa @ wajib langsung mengarah ke pegawai yang dimaksud'
  );
  const byRole = extractSmartMentions('Bagian riset dan engineer tolong audit server', s0.members);
  assert.ok(byRole.includes(m1.id) && byRole.includes(m3.id), 'Menyebut jabatan (riset/engineer) wajib mengenai spesialis terkait');
  const byAll = extractSmartMentions('Halo semua tim, beri 1 masukan singkat ya', s0.members);
  assert.equal(byAll.length, 4, 'Frasa "semua tim" wajib menjangkau seluruh anggota aktif ruang');

  // 2. Rapat Owner-First: pegawai diam menyimak (0 panggilan AI & pendingForMe.needsMyResponse=false) sampai Pemilik berbicara dulu!
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Diskusi', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka, alya] = init.data.members;
  env.GEMINI_API_KEY = 'gem-live-secret';

  const rawEmpTok = `muse.${ownerId}.${raka.id}.${'c'.repeat(64)}`;
  const hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawEmpTok));
  const empHash = Array.from(new Uint8Array(hBuf), b => b.toString(16).padStart(2, '0')).join('');
  await call('', {method: 'POST', body: {type: 'credential', id: raka.id, hash: empHash, requestId: reqId()}});

  const seenPrompts = [];
  llmResponder = ({userText, sysText}) => {
    seenPrompts.push({userText, sysText});
    const who = [nara, raka, alya].find(x => sysText.includes(x.name))?.nickname || 'Tim';
    return {reply: `Siap ${who} menyimak arahan pembuka margin 55% dan mengeksekusi rencana sesuai peran.`};
  };

  const mtOpen = await call('', {
    method: 'POST',
    body: {type: 'startMeeting', room: 'studio', topic: 'Strategi Promo Q4', mode: 'simultaneous', participants: [nara.id, raka.id, alya.id], ownerFirst: true, requestId: reqId()},
  });
  assert.equal(mtOpen.status, 200);
  assert.equal(llmCalls, 0, 'Saat Rapat Owner-First baru dibuka, 0 pegawai boleh berbicara sebelum Pemilik memberi arahan!');
  assert.equal(mtOpen.data.meetings[0].awaitingOwnerBrief, true);

  const empSnapWait = await call('/agent?after=0&tail=1', {token: rawEmpTok});
  assert.equal(empSnapWait.data.pendingForMe.activeMeeting.awaitingOwnerBrief, true);
  assert.equal(empSnapWait.data.pendingForMe.activeMeeting.phase, 'awaiting_owner');
  assert.equal(empSnapWait.data.pendingForMe.activeMeeting.needsMyResponse, false);
  const workerState = {lastHandledMsgId: 0, lastMeetingKey: '', lastHandledTaskMsgId: new Map(), agentTurnsByRoom: new Map()};
  assert.equal(pickNextWorkItem(empSnapWait.data, workerState, new Set([raka.id])), null, 'Worker eksternal wajib menunggu selama awaitingOwnerBrief=true');

  // Pemilik menyampaikan arahan pembuka -> semua peserta rapat langsung menanggapi dengan prompt berisi arahan pembuka!
  const briefRes = await call('', {
    method: 'POST',
    body: {type: 'message', room: 'studio', body: 'Fokus strategi promo Q4 dan jaga target margin 55% tanpa bakar uang.', requestId: reqId()},
  });
  assert.equal(briefRes.status, 200);
  assert.equal(llmCalls, 3, 'Begitu Pemilik mengirim arahan pembuka, ketiga peserta rapat langsung menanggapi!');
  assert.ok(seenPrompts.every(p => p.userText.includes('INSTRUKSI PEMBUKA MUTLAK DARI PEMILIK') && p.userText.includes('target margin 55%')));
  const afterBrief = await call('');
  assert.equal(afterBrief.data.meetings[0].awaitingOwnerBrief, false);
  assert.match(afterBrief.data.meetings[0].ownerBrief, /target margin 55%/);
  assert.equal(afterBrief.data.meetings[0].responded.length, 3);

  // Tutup rapat 1, buka rapat 2 Owner-First, uji tombol openMeetingFloor ("Persilakan Tim Bicara")
  await call('', {method: 'POST', body: {type: 'endMeeting', room: 'studio', summary: 'Sepakat margin 55%', requestId: reqId()}});
  const callsBefore2 = llmCalls;
  await call('', {
    method: 'POST',
    body: {type: 'startMeeting', room: 'studio', topic: 'Evaluasi Mingguan', mode: 'simultaneous', participants: [nara.id, raka.id], ownerFirst: true, requestId: reqId()},
  });
  assert.equal(llmCalls, callsBefore2, 'Rapat kedua Owner-First juga wajib hening sampai dibuka');
  await call('', {method: 'POST', body: {type: 'openMeetingFloor', room: 'studio', requestId: reqId()}});
  assert.equal(llmCalls, callsBefore2 + 2, 'Aksi openMeetingFloor wajib mempersilakan seluruh peserta berbicara');
  await call('', {method: 'POST', body: {type: 'endMeeting', room: 'studio', summary: 'Selesai', requestId: reqId()}});

  // 3. Panggilan nama tanpa @ langsung di chat grup (mentions: []) -> hanya Raka yang otomatis ter-mention & menjawab!
  const callsBeforeBare = llmCalls;
  seenPrompts.length = 0;
  await call('', {
    method: 'POST',
    body: {type: 'message', room: 'studio', body: 'Raka tolong rangkum 3 kompetitor utama minggu ini', mentions: [], requestId: reqId()},
  });
  assert.equal(llmCalls, callsBeforeBare + 1, 'Menyebut "Raka" tanpa @ wajib memanggil HANYA Raka!');
  assert.ok(seenPrompts[0].sysText.includes(raka.name));
  assert.match(seenPrompts[0].userText, /FOKUS INSTRUKSI YANG HARUS KAMU JAWAB/);
  const afterBare = await call('');
  const ownerBareMsg = afterBare.data.messages.findLast(m => m.actor === 'owner' && m.body.includes('Raka tolong'));
  assert.deepEqual(ownerBareMsg.mentions, [raka.id]);

  // 4. Upgrade Diskusi (intensity: 'discussion') menambah 5 skill diskusi & meningkatkan kemampuan pegawai
  const upDisc = await call('', {method: 'POST', body: {type: 'selfUpgrade', id: raka.id, intensity: 'discussion', requestId: reqId()}});
  assert.equal(upDisc.status, 200);
  assert.equal(upDisc.data.upgradedSummary[0].upgraded.length, 5);
  const discNames = new Set(DISCUSSION_MASTERY_SKILLS.map(([name]) => name));
  const rakaUpdated = upDisc.data.members.find(x => x.id === raka.id);
  assert.ok(rakaUpdated.skills.some(sk => discNames.has(sk.name)), 'Upgrade Diskusi wajib menanamkan skill dari kurikulum DISCUSSION_MASTERY_SKILLS');
});

test('v11 Integrasi Bot Telegram 2-Arah: Setup Aman, Pairing /pair, Rapat Owner-First, Nama Tanpa @, /stop, & Cerminan Balasan Pegawai', async () => {
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Telegram', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka] = init.data.members;
  env.GEMINI_API_KEY = 'gem-live-secret';

  // Terbitkan token pegawai untuk cek isolasi keamanan & mirroring pesan /agent
  const rawEmpTok = `muse.${ownerId}.${nara.id}.${'d'.repeat(64)}`;
  const hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawEmpTok));
  const empHash = Array.from(new Uint8Array(hBuf), b => b.toString(16).padStart(2, '0')).join('');
  await call('', {method: 'POST', body: {type: 'credential', id: nara.id, hash: empHash, requestId: reqId()}});

  // 1. Setup Bot Telegram via owner action -> verifikasi getMe & setWebhook, rahasia tidak pernah bocor di snapshot!
  const fakeBotToken = '123456789:AAHtestTelegramTokenSecret1234567890';
  const setupRes = await call('', {
    method: 'POST',
    body: {type: 'setTelegramBot', botToken: fakeBotToken, defaultRoom: 'studio', registerWebhook: true, enabled: true, includeSecret: true, requestId: reqId()},
  });
  assert.equal(setupRes.status, 200);
  assert.equal(setupRes.data.telegramSetup.botUsername, 'ruang_muse_test_bot');
  assert.equal(setupRes.data.telegramSetup.webhookActive, true);
  assert.ok(telegramCalls.some(c => c.method === 'getMe'));
  assert.ok(telegramCalls.some(c => c.method === 'setWebhook'));
  const tgSecret = setupRes.data.telegramSetup.webhookSecret;
  const pairCode = setupRes.data.telegramSetup.pairingCode;
  assert.ok(tgSecret && /^\d{6}$/.test(pairCode));

  // Cek snapshot pemilik & pegawai: ZERO leakage token/secret!
  const ownerSnap = await call('');
  assert.equal(ownerSnap.data.telegram.configured, true);
  assert.equal(ownerSnap.data.telegram.botUsername, 'ruang_muse_test_bot');
  assert.equal(ownerSnap.data.telegram.botToken, undefined, 'botToken TIDAK BOLEH bocor di snapshot pemilik');
  assert.equal(ownerSnap.data.telegram.webhookSecret, undefined, 'webhookSecret TIDAK BOLEH bocor di snapshot pemilik');
  const empSnap = await call('/agent?after=0&tail=1', {token: rawEmpTok});
  assert.equal(empSnap.data.telegram, undefined, 'Info Telegram TIDAK BOLEH terlihat oleh pegawai');

  const sendTgWebhook = async (text, {chatId = 77889900, secret = tgSecret} = {}) => {
    const res = await handler(new Request(`${base}/telegram?studio=${ownerId}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret},
      body: JSON.stringify({update_id: Math.floor(Math.random() * 1e6), message: {message_id: 10, chat: {id: chatId, type: 'private'}, from: {id: chatId, first_name: 'Owner'}, text}}),
    }));
    return {status: res.status, data: await res.json().catch(() => null)};
  };

  // 2. Webhook dengan secret salah wajib ditolak 401
  const badAuth = await sendTgWebhook('/status', {secret: 'wrong-secret'});
  assert.equal(badAuth.status, 401);

  // 3. Pairing aman via /pair <kode6> mendaftarkan Chat ID otomatis
  telegramCalls = [];
  const paired = await sendTgWebhook('/pair ' + pairCode);
  assert.equal(paired.status, 200);
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && String(c.payload.chat_id) === '77889900' && /Terhubung ke/i.test(c.payload.text)));

  // 4. Mulai Rapat Owner-First langsung dari Telegram (/rapat) -> 0 panggilan AI prematur!
  telegramCalls = [];
  llmCalls = 0;
  llmResponder = ({sysText}) => {
    const who = [nara, raka].find(x => sysText.includes(x.name))?.nickname || 'Tim';
    return {reply: `Laporan ${who}: efisiensi biaya 20% siap dijalankan minggu ini.`};
  };
  const tgRapat = await sendTgWebhook('/rapat Evaluasi Efisiensi Q4');
  assert.equal(tgRapat.status, 200);
  assert.equal(llmCalls, 0, '/rapat dari Telegram wajib membuka Rapat Owner-First (0 jawaban AI sebelum Pemilik bicara)');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Ruang Rapat Dibuka \(Owner-First\)/i.test(c.payload.text)));

  // Kirim arahan pembuka dari Telegram -> tim langsung menjawab & seluruh balasan otomatis dicerminkan ke Telegram!
  telegramCalls = [];
  const tgBrief = await sendTgWebhook('Fokus efisiensi biaya cloud 20% bulan ini tanpa menurunkan kualitas.');
  assert.equal(tgBrief.status, 200);
  assert.ok(llmCalls >= 2, 'Arahan pembuka dari Telegram wajib memicu peserta rapat merespons');
  const mirroredReplies = telegramCalls.filter(c => c.method === 'sendMessage' && /efisiensi biaya 20%/i.test(c.payload.text || ''));
  assert.ok(mirroredReplies.length >= 2, 'Seluruh jawaban pegawai wajib langsung dikirim balik ke chat Telegram pemilik!');

  // 5. /stop dari Telegram langsung mengaktifkan Mode Hening (0 LLM calls)
  const callsBeforeStop = llmCalls;
  telegramCalls = [];
  const tgStop = await sendTgWebhook('/stop');
  assert.equal(tgStop.status, 200);
  assert.equal(llmCalls, callsBeforeStop);
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Mode Hening Aktif/i.test(c.payload.text)));

  // 6. Sebut nama tanpa @ dari Telegram ("Raka berapa margin?") -> memanggil HANYA Raka & jawabannya kembali ke Telegram!
  telegramCalls = [];
  llmResponder = () => ({reply: 'Margin rata-rata saat ini 58,4% dengan potensi naik ke 62%.'});
  const tgBare = await sendTgWebhook('Raka berapa margin rata-rata sekarang?');
  assert.equal(tgBare.status, 200);
  assert.equal(llmCalls, callsBeforeStop + 1);
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /58,4%/.test(c.payload.text || '')));

  // 7. Pegawai eksternal (Worker Hybrid / akun Muse) membalas lewat /agent -> otomatis dicerminkan ke Telegram!
  await call('', {method: 'POST', body: {type: 'setRoomQuiet', room: 'studio', quiet: false, requestId: reqId()}});
  telegramCalls = [];
  const empPost = await call('/agent', {
    method: 'POST',
    token: rawEmpTok,
    body: {type: 'message', room: 'studio', body: 'Update dari akun Muse: seluruh dokumen kontrak selesai diverifikasi.', requestId: reqId()},
  });
  assert.equal(empPost.status, 200);
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /dokumen kontrak selesai diverifikasi/i.test(c.payload.text || '')), 'Pesan pegawai via /agent wajib ikut dicerminkan ke Telegram!');
});

test('v12 Optimasi Bot Telegram Pro: Menu 1-Tap (callback_query), setMyCommands, Typing, Swipe-to-Reply, Dedup update_id, /tinjau Approve/Revisi, /proyek, /poster, /memori, /upgrade, Forum Topics, & Mode 0-API-Key', async () => {
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio TG Pro', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka, alya] = init.data.members;
  env.GEMINI_API_KEY = 'gem-live-secret';

  // 1. Setup Bot Telegram otomatis memanggil setWebhook (message + callback_query) & setMyCommands + cek telegramStatus
  const fakeBotToken = '987654321:AAHproTelegramTokenSecret9876543210';
  const setupRes = await call('', {
    method: 'POST',
    body: {type: 'setTelegramBot', botToken: fakeBotToken, allowedChatIds: '88990011', defaultRoom: 'studio', mirrorMode: 'all', registerWebhook: true, enabled: true, includeSecret: true, requestId: reqId()},
  });
  assert.equal(setupRes.status, 200);
  assert.equal(setupRes.data.telegramSetup.commandsSynced, true);
  const whCall = telegramCalls.find(c => c.method === 'setWebhook');
  assert.deepEqual(whCall.payload.allowed_updates, ['message', 'callback_query']);
  assert.ok(telegramCalls.some(c => c.method === 'setMyCommands' && Array.isArray(c.payload.commands) && c.payload.commands.length >= 12));
  const tgSecret = setupRes.data.telegramSetup.webhookSecret;

  const healthRes = await call('', {method: 'POST', body: {type: 'telegramStatus', requestId: reqId()}});
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.data.webhookInfo.ok, true);
  assert.equal(healthRes.data.webhookInfo.pendingCount, 0);

  let updSeq = 50000;
  const postTg = async (updateObj) => {
    const res = await handler(new Request(`${base}/telegram?studio=${ownerId}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': tgSecret},
      body: JSON.stringify(updateObj),
    }));
    return {status: res.status, data: await res.json().catch(() => null)};
  };
  const sendMsg = (text, extra = {}) => postTg({
    update_id: extra.update_id ?? ++updSeq,
    message: {
      message_id: extra.message_id ?? updSeq,
      chat: {id: extra.chatId ?? 88990011, type: extra.chatType ?? 'private'},
      from: {id: extra.chatId ?? 88990011, first_name: 'Owner'},
      ...(extra.threadId ? {message_thread_id: extra.threadId} : {}),
      ...(extra.replyTo ? {reply_to_message: {message_id: extra.replyTo}} : {}),
      text,
    },
  });
  const tapBtn = (callbackData, extra = {}) => postTg({
    update_id: ++updSeq,
    callback_query: {
      id: 'cb-' + updSeq,
      from: {id: extra.chatId ?? 88990011, first_name: 'Owner'},
      message: {message_id: 12, chat: {id: extra.chatId ?? 88990011, type: 'private'}, ...(extra.threadId ? {message_thread_id: extra.threadId} : {})},
      data: callbackData,
    },
  });

  // 2. Deduplikasi update_id: retry webhook dari Telegram dengan update_id sama tidak boleh memicu AI 2x!
  telegramCalls = [];
  llmCalls = 0;
  llmResponder = () => ({reply: 'Estimasi biaya cloud optimal sekitar Rp1,2 juta/bulan.'});
  const dupId = 777001;
  const firstHit = await sendMsg('Raka berapa estimasi biaya cloud?', {update_id: dupId});
  assert.equal(firstHit.status, 200);
  assert.equal(llmCalls, 1);
  assert.ok(telegramCalls.some(c => c.method === 'sendChatAction' && c.payload.action === 'typing'), 'Wajib kirim indikator typing sebelum memanggil LLM');
  const rakaTgSend = telegramCalls.find(c => c.method === 'sendMessage' && /Rp1,2 juta/.test(c.payload.text || ''));
  assert.ok(rakaTgSend && rakaTgSend.messageId > 0);

  const secondHit = await sendMsg('Raka berapa estimasi biaya cloud?', {update_id: dupId});
  assert.equal(secondHit.status, 200);
  assert.equal(secondHit.data.duplicate, true);
  assert.equal(llmCalls, 1, 'Duplicate update_id DILARANG memanggil AI ulang!');

  // 3. Swipe-to-Reply ke pesan Raka TANPA menulis nama "Raka" -> otomatis mengarah hanya ke Raka + replyTo terisi!
  telegramCalls = [];
  const seenSys = [];
  llmResponder = ({sysText}) => {
    seenSys.push(sysText);
    return {reply: 'Opsi hematnya memakai tier ARM hanya Rp650 ribu/bulan.'};
  };
  await sendMsg('Tolong tambahkan opsi lebih hemat lagi', {replyTo: rakaTgSend.messageId});
  assert.equal(llmCalls, 2, 'Swipe-reply ke pesan Raka wajib memanggil HANYA Raka meski nama tidak disebut!');
  assert.ok(seenSys[0].includes(raka.name));
  const afterSwipe = await call('');
  const swipeOwnerMsg = afterSwipe.data.messages.findLast(m => m.actor === 'owner' && m.body.includes('lebih hemat'));
  assert.deepEqual(swipeOwnerMsg.mentions, [raka.id]);
  assert.ok(swipeOwnerMsg.replyTo > 0);

  // 4. /menu & Inline Callback Query (mt:quick -> Owner-First 0 LLM, mt:open -> buka lantai, mt:end -> tutup rapat)
  telegramCalls = [];
  await sendMsg('/menu', {threadId: 42});
  const menuMsg = telegramCalls.find(c => c.method === 'sendMessage' && c.payload.reply_markup?.inline_keyboard);
  assert.ok(menuMsg, '/menu wajib menyertakan inline keyboard 1-tap');
  assert.equal(menuMsg.payload.message_thread_id, 42, 'Balasan Forum Topic wajib menjaga message_thread_id!');

  const callsBeforeMt = llmCalls;
  telegramCalls = [];
  await tapBtn('mt:quick:studio');
  assert.equal(llmCalls, callsBeforeMt, 'Tombol mt:quick wajib membuka rapat Owner-First (0 panggilan LLM prematur)');
  assert.ok(telegramCalls.some(c => c.method === 'answerCallbackQuery'));
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && c.payload.reply_markup?.inline_keyboard?.some(row => row.some(b => b.callback_data === 'mt:open:studio'))));

  telegramCalls = [];
  llmResponder = () => ({reply: 'Masukan rapat singkat: fokus konversi mobile Q4.'});
  await tapBtn('mt:open:studio');
  assert.ok(llmCalls > callsBeforeMt, 'Tombol mt:open wajib mempersilakan peserta bicara');
  await tapBtn('mt:end:studio');
  const afterEnd = await call('');
  assert.equal(afterEnd.data.meetings.some(m => m.active), false);

  // 5. /tinjau + Alur 1-Tap Revisi (tk:rev -> pesan teks biasa -> reopen + lesson) & Setujui (tk:ok -> done)
  llmResponder = () => ({
    summary: 'Audit vendor cloud selesai.',
    conclusion: 'Vendor A unggul 28% di biaya operasional.',
    recommendation: 'Migrasi bertahap mulai pekan depan.',
    confidence: 9,
    resultMarkdown: '## Kesimpulan\nVendor A paling efisien.',
  });
  await call('', {method: 'POST', body: {type: 'task', room: 'studio', title: 'Audit Vendor Cloud', detail: 'Bandingkan 3 vendor', assignee: raka.id, requestId: reqId()}});
  const reviewSnap = await call('');
  const revTask = reviewSnap.data.tasks.find(t => t.title === 'Audit Vendor Cloud');
  assert.equal(revTask.status, 'review');

  telegramCalls = [];
  await sendMsg('/tinjau');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && c.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === `tk:ok:${revTask.id}`));

  // Ketuk Revisi lalu kirim catatan polos -> otomatis memicu reopen + AI mengerjakan revisi -> lalu ketuk Setujui!
  telegramCalls = [];
  await tapBtn(`tk:rev:${revTask.id}`);
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Minta Revisi/i.test(c.payload.text)));
  await sendMsg('Tambahkan tabel SLA uptime dan dukungan 24/7');
  const afterRev = await call('');
  assert.equal(afterRev.data.tasks.find(t => t.id === revTask.id).reopenedCount, 1);

  telegramCalls = [];
  await tapBtn(`tk:ok:${revTask.id}`);
  const afterApprove = await call('');
  assert.equal(afterApprove.data.tasks.find(t => t.id === revTask.id).status, 'done');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Tugas Disetujui/i.test(c.payload.text)));

  // 6. Perintah Power-User: /memori, /poster, /proyek, & /upgrade
  telegramCalls = [];
  await sendMsg('/memori Target margin bersih minimum 58%');
  const afterMem = await call('');
  assert.ok(afterMem.data.rooms.find(r => r.id === 'studio').memory.some(x => x.text.includes('margin bersih minimum 58%')));

  telegramCalls = [];
  await sendMsg('/poster Promo Kopi Gula Aren Diskon 35%');
  const afterPoster = await call('');
  assert.ok(afterPoster.data.messages.some(m => /```poster/.test(m.body)));
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Poster Visual Diterbitkan/i.test(c.payload.text)));

  telegramCalls = [];
  await sendMsg('/proyek Kampanye peluncuran aplikasi mobile Q4');
  const afterProj = await call('');
  assert.ok(afterProj.data.tasks.length >= 3, '/proyek wajib memecah target menjadi beberapa tugas spesialis paralel');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Target Dipecah Menjadi/i.test(c.payload.text)));

  telegramCalls = [];
  await sendMsg('/upgrade');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Upgrade Kecerdasan Diskusi Selesai/i.test(c.payload.text)));

  // 7. Mode 0-API-Key: pesan chat tetap dibalas instan dengan tombol Eksekusi Antrean Cepat, & klik ai:assist langsung mengeksekusi Smart-Local!
  env.GEMINI_API_KEY = '';
  telegramCalls = [];
  await call('', {method: 'POST', body: {type: 'task', room: 'studio', title: 'Riset Paket Bundling', detail: 'Susun 3 opsi bundling hemat', assignee: alya.id, requestId: reqId()}});
  await sendMsg('Alya cek tugas bundling ya');
  const zeroKeyAck = telegramCalls.find(c => c.method === 'sendMessage' && c.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === 'ai:assist:studio');
  assert.ok(zeroKeyAck, 'Mode 0-API-Key wajib memberi umpan balik instan + tombol Eksekusi Antrean Cepat');

  telegramCalls = [];
  await tapBtn('ai:assist:studio');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Alya|Bundling/i.test(c.payload.text || '')), 'Tombol ai:assist pada mode 0-API-Key wajib menjalankan Smart-Local & mengirim hasilnya ke Telegram!');
});

test('v13 Media 2-Arah Telegram (Foto, Video, Suara/Voice, Poster SVG, Dokumen .md, /berkas) & Multimodal Vision/Audio', async () => {
  const init = await call('', {method: 'POST', body: {type: 'init', name: 'Studio Media TG', count: 4, requestId: reqId()}});
  assert.equal(init.status, 200);
  const [nara, raka] = init.data.members;
  env.GEMINI_API_KEY = 'gem-live-secret';

  // Terbitkan token pegawai untuk menguji upload media pegawai -> langsung terkirim ke Telegram!
  const rawEmpTok = `muse.${ownerId}.${raka.id}.${'e'.repeat(64)}`;
  const hBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawEmpTok));
  const empHash = Array.from(new Uint8Array(hBuf), b => b.toString(16).padStart(2, '0')).join('');
  await call('', {method: 'POST', body: {type: 'credential', id: raka.id, hash: empHash, requestId: reqId()}});

  // Setup Bot Telegram
  const setupRes = await call('', {
    method: 'POST',
    body: {type: 'setTelegramBot', botToken: '555666777:AAHmediaTelegramTokenSecret5556667770', allowedChatIds: '66778899', defaultRoom: 'studio', registerWebhook: true, enabled: true, includeSecret: true, requestId: reqId()},
  });
  assert.equal(setupRes.status, 200);
  const tgSecret = setupRes.data.telegramSetup.webhookSecret;

  let updSeq = 80000;
  const postTg = async (updateObj) => {
    const res = await handler(new Request(`${base}/telegram?studio=${ownerId}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': tgSecret},
      body: JSON.stringify(updateObj),
    }));
    return {status: res.status, data: await res.json().catch(() => null)};
  };

  // 1. Terima FOTO dari Telegram -> disimpan di Storage Ruang Muse & diteruskan ke Gemini Vision sebagai inlineData!
  const fakeJpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  tgMockFiles.set('photos/banner-demo.jpg', {fileId: 'tg-photo-1', bytes: fakeJpgBytes, mime: 'image/jpeg'});
  telegramCalls = [];
  const seenParts = [];
  llmResponder = ({parts}) => {
    seenParts.push(parts);
    return {reply: 'Saya sudah melihat desain bannernya: kontras judul bagus, sarankan perbesar tombol CTA 20%.'};
  };
  const photoRes = await postTg({
    update_id: ++updSeq,
    message: {
      message_id: 201,
      chat: {id: 66778899, type: 'private'},
      photo: [{file_id: 'tg-photo-small', file_size: 4}, {file_id: 'tg-photo-1', file_size: fakeJpgBytes.byteLength}],
      caption: 'Raka tolong review desain banner ini',
    },
  });
  assert.equal(photoRes.status, 200);
  assert.ok(seenParts.length >= 1 && seenParts[0].some(p => p.inlineData?.mimeType === 'image/jpeg' && p.inlineData?.data), 'Foto dari Telegram wajib masuk sebagai Gemini Vision inlineData!');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /perbesar tombol CTA/i.test(c.payload.text || '')));
  const snapAfterPhoto = await call('');
  assert.ok(snapAfterPhoto.data.messages.some(m => m.file?.mime === 'image/jpeg' && m.actor === 'owner'), 'Foto dari Telegram wajib tersimpan sebagai berkas nyata di Ruang Muse!');

  // 2. Terima VOICE NOTE (.ogg) dari Telegram TANPA caption -> disimpan di Storage & didengar langsung oleh Gemini Audio!
  const fakeOggBytes = new TextEncoder().encode('OggS-mock-voice-note-data');
  tgMockFiles.set('voice/note-202.ogg', {fileId: 'tg-voice-1', bytes: fakeOggBytes, mime: 'audio/ogg'});
  telegramCalls = [];
  seenParts.length = 0;
  llmResponder = ({parts}) => {
    seenParts.push(parts);
    return {reply: 'Siap, pesan suara Anda sudah saya dengarkan — jadwal rilis saya geser ke Jumat jam 10 WIB.'};
  };
  const voiceRes = await postTg({
    update_id: ++updSeq,
    message: {
      message_id: 202,
      chat: {id: 66778899, type: 'private'},
      voice: {file_id: 'tg-voice-1', mime_type: 'audio/ogg', file_size: fakeOggBytes.byteLength, duration: 5},
    },
  });
  assert.equal(voiceRes.status, 200);
  assert.ok(seenParts.length >= 1 && seenParts[0].some(p => p.inlineData?.mimeType === 'audio/ogg'), 'Voice note Telegram wajib dikirim ke Gemini sebagai audio/ogg inlineData!');
  assert.ok(telegramCalls.some(c => c.method === 'sendMessage' && /Jumat jam 10 WIB/i.test(c.payload.text || '')));

  // 3. Hasil tugas berupa POSTER (```poster) & perintah /poster -> otomatis mengirim berkas vektor poster-*.svg via sendDocument ke Telegram!
  telegramCalls = [];
  llmResponder = () => ({
    summary: 'Poster promo Ramadan selesai.',
    conclusion: 'Gunakan tema emerald-gold untuk konversi maksimal.',
    recommendation: 'Tayangkan di IG Story & WhatsApp.',
    confidence: 9,
    poster: {
      palette: 'emerald',
      aspect: 'portrait',
      kicker: 'PROMO RAMADAN',
      title: 'Kopi Gula Aren Diskon 35%',
      subtitle: 'Nikmati rasa otentik setiap sore.',
      bullets: ['Gratis ongkir minimal 2 cup', 'Berlaku hingga akhir bulan'],
      cta: 'Pesan Sekarang →',
    },
    resultMarkdown: '## Desain Poster\nSiap diterbitkan di semua kanal sosial.',
  });
  await call('', {method: 'POST', body: {type: 'task', room: 'studio', title: 'Buat poster promo kopi Ramadan', detail: 'Target pekerja muda', kind: 'konten', assignee: raka.id, requestId: reqId()}});
  const svgDocCall = telegramCalls.find(c => c.method === 'sendDocument' && c.fileMeta?.type === 'image/svg+xml' && /^poster-.*\.svg$/.test(c.fileMeta?.name || ''));
  assert.ok(svgDocCall, 'Hasil tugas poster pegawai wajib langsung dikirim ke Telegram sebagai berkas poster-*.svg!');
  assert.match(svgDocCall.fileMeta.textPreview, /<svg /);
  assert.ok(svgDocCall.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data?.startsWith('tk:ok:'), 'Berkas poster hasil tugas wajib menyertakan tombol 1-tap Setujui Hasil!');

  // 4. Hasil tugas teks panjang (>=900 karakter) tanpa gambar -> otomatis melampirkan dokumen hasil-*.md siap unduh di Telegram!
  telegramCalls = [];
  const longReport = '## Analisis Pasar Mendalam\n' + 'Data perbandingan kompetitor utama dan proyeksi margin bersih kuartal keempat menunjukkan efisiensi 28% dengan fokus kanal B2B langsung. '.repeat(12);
  llmResponder = () => ({
    summary: 'Laporan riset kompetitor lengkap siap tinjau.',
    conclusion: 'Fokus kanal B2B menghasilkan margin 28% lebih tinggi.',
    recommendation: 'Alokasikan 65% anggaran akuisisi ke B2B.',
    confidence: 9,
    resultMarkdown: longReport,
  });
  await call('', {method: 'POST', body: {type: 'task', room: 'studio', title: 'Riset Pasar B2B Lengkap', detail: 'Susun laporan lengkap', kind: 'analisis', assignee: raka.id, requestId: reqId()}});
  const mdDocCall = telegramCalls.find(c => c.method === 'sendDocument' && c.fileMeta?.type === 'text/markdown' && /^hasil-.*\.md$/.test(c.fileMeta?.name || ''));
  assert.ok(mdDocCall, 'Hasil tugas laporan panjang wajib ikut dikirim sebagai berkas hasil-*.md ke Telegram!');

  // 5. Pegawai mengunggah FOTO (.png), VIDEO (.mp4), & SUARA (.ogg) via /agent publishFile -> langsung terkirim ke Telegram via sendPhoto, sendVideo, & sendVoice!
  const uploadEmpMedia = async (name, mime, bytes, body) => {
    const pReq = reqId();
    const prep = await call('/agent', {method: 'POST', token: rawEmpTok, body: {type: 'prepareFile', room: 'studio', name, size: bytes.byteLength, requestId: pReq}});
    assert.equal(prep.status, 200);
    const put = await fetch(prep.data.uploadUrl, {method: 'PUT', headers: {'Content-Type': mime}, body: bytes});
    assert.equal(put.status, 200);
    const pub = await call('/agent', {method: 'POST', token: rawEmpTok, body: {type: 'publishFile', fileId: prep.data.fileId, body, requestId: reqId()}});
    assert.equal(pub.status, 200);
    return prep.data.fileId;
  };

  telegramCalls = [];
  await uploadEmpMedia('mockup-produk.png', 'image/png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1]), 'Ini hasil mockup visual terbaru.');
  assert.ok(telegramCalls.some(c => c.method === 'sendPhoto'), 'Gambar dari pegawai wajib langsung dikirim via sendPhoto ke Telegram!');

  telegramCalls = [];
  const videoFileId = await uploadEmpMedia('demo-aplikasi.mp4', 'video/mp4', new TextEncoder().encode('ftypmp42-mock-video-bytes'), 'Ini video demo produk 15 detik.');
  assert.ok(telegramCalls.some(c => c.method === 'sendVideo' && c.payload.supports_streaming === true), 'Video dari pegawai wajib langsung dikirim via sendVideo ke Telegram!');

  telegramCalls = [];
  await uploadEmpMedia('narasi-iklan.ogg', 'audio/ogg', new TextEncoder().encode('OggS-mock-audio-narasi'), 'Rekaman voice-over iklan siap cek.');
  assert.ok(telegramCalls.some(c => c.method === 'sendVoice'), 'Rekaman suara .ogg dari pegawai wajib langsung dikirim via sendVoice ke Telegram!');

  // 6. Perintah /berkas menampilkan tombol berkas & ketuk fl:get:<videoFileId> langsung mengirim ulang video ke Telegram!
  telegramCalls = [];
  await postTg({update_id: ++updSeq, message: {message_id: 210, chat: {id: 66778899, type: 'private'}, text: '/berkas'}});
  const berkasBtn = telegramCalls.find(c => c.method === 'sendMessage' && c.payload.reply_markup?.inline_keyboard?.some(r => r.some(b => b.callback_data === `fl:get:${videoFileId}`)));
  assert.ok(berkasBtn, '/berkas wajib menampilkan tombol 1-tap untuk mengirim ulang video/gambar/dokumen studio');

  telegramCalls = [];
  await postTg({
    update_id: ++updSeq,
    callback_query: {id: 'cb-file-1', from: {id: 66778899}, message: {message_id: 211, chat: {id: 66778899, type: 'private'}}, data: `fl:get:${videoFileId}`},
  });
  assert.ok(telegramCalls.some(c => c.method === 'sendChatAction' && c.payload.action === 'upload_video'));
  assert.ok(telegramCalls.some(c => c.method === 'sendVideo'), 'Mengetuk tombol berkas di /berkas wajib langsung mengirim video ke chat Telegram!');
});
