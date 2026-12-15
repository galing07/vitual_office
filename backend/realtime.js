import {validWebhookUrl, resolveAndVerifyWebhookHost, signWebhookPayload} from './security.js';

// Bus in-isolate untuk bangun cepat pada /wait dan /stream ketika pengirim & penerima
// berada di isolate Edge Function yang sama.
const listeners = new Map();
const autoBurst = new Map();
const activeByActor = new Map();
const activeByStudio = new Map();
const connectWindowByActor = new Map();
const revisionCache = new Map(); // studioKey -> { rev, at, inflight }
const connDiagnostics = new Map(); // `${studioKey}:${memberId}` -> diagnostic summary (bounded, zero DB writes)
const pingHeartbeatGate = new Map(); // `${studioKey}:${memberId}` -> lastDbHeartbeatMs
const webhookDeliveryLogs = new Map(); // studioKey -> latest 25 outbound deliveries (bounded, zero DB writes)
const inboundWindowByStudio = new Map(); // studioKey -> timestamps[] (rate limit POST /inbound)
let activeGlobal = 0;

export const MAX_AUTO_WAKEUPS_PER_MIN = 12;
export const MAX_DIAG_ENTRIES = 500;
export const MAX_WEBHOOK_LOGS_PER_STUDIO = 25;
export const MAX_WEBHOOK_LOG_STUDIOS = 100;
export const MAX_INBOUND_PER_MIN_PER_STUDIO = 30;
export const PING_HEARTBEAT_COOLDOWN_MS = 300000; // 5 menit antar heartbeat /ping agar hemat DB
// R-6 (Fase 2): ambang tulis lastSeen yang SAMA dipakai jalur baca (/agent GET,
// /wait) — disamakan ke 5 menit seperti /ping. GET yang "hanya baca" tidak lagi
// jatuh ke PATCH tulis dokumen penuh tiap >=60 detik; presence jadi presisi
// menit, bukan detik (keputusan owner yang sudah disetujui).
export const LAST_SEEN_BEAT_MS = PING_HEARTBEAT_COOLDOWN_MS;
export const WEBHOOK_FORMATS = ['standard', 'slack', 'discord'];
// A-01: Batas koneksi aktif & rate limit connect untuk /wait + /stream per isolate.
export const MAX_CONCURRENT_PER_ACTOR = 2;
export const MAX_CONCURRENT_PER_STUDIO = 12;
export const MAX_CONCURRENT_GLOBAL = 100;
export const MAX_CONNECTS_PER_MIN_PER_ACTOR = 20;

export function subscribeStudio(studioKey, fn) {
  let set = listeners.get(studioKey);
  if (!set) { set = new Set(); listeners.set(studioKey, set); }
  set.add(fn);
  return () => {
    set.delete(fn);
    if (!set.size) listeners.delete(studioKey);
  };
}

export function invalidateRevisionCache(studioKey) {
  revisionCache.delete(studioKey);
}

export function publishStudioEvent(studioKey, event) {
  invalidateRevisionCache(studioKey);
  const set = listeners.get(studioKey);
  if (!set) return 0;
  let notified = 0;
  for (const fn of [...set]) {
    try { fn(event); notified++; } catch {}
  }
  return notified;
}

export function resetRealtimeState() {
  listeners.clear();
  autoBurst.clear();
  activeByActor.clear();
  activeByStudio.clear();
  connectWindowByActor.clear();
  revisionCache.clear();
  connDiagnostics.clear();
  pingHeartbeatGate.clear();
  webhookDeliveryLogs.clear();
  inboundWindowByStudio.clear();
  activeGlobal = 0;
}

// Rate limit ketat untuk POST /inbound (maks 30/menit/studio per isolate).
export function acquireInboundSlot(studioKey, now = Date.now(), limit = MAX_INBOUND_PER_MIN_PER_STUDIO) {
  if (!studioKey) return { ok: false, status: 400, retryAfter: 5 };
  const cutoff = now - 60000;
  const recent = (inboundWindowByStudio.get(studioKey) || []).filter(t => t > cutoff);
  if (recent.length >= limit) {
    inboundWindowByStudio.set(studioKey, recent);
    const oldest = recent[0] || now;
    return { ok: false, status: 429, retryAfter: Math.max(1, Math.ceil((oldest + 60000 - now) / 1000)) };
  }
  recent.push(now);
  if (!inboundWindowByStudio.has(studioKey) && inboundWindowByStudio.size >= MAX_DIAG_ENTRIES) {
    const oldestKey = inboundWindowByStudio.keys().next().value;
    if (oldestKey) inboundWindowByStudio.delete(oldestKey);
  }
  inboundWindowByStudio.set(studioKey, recent);
  return { ok: true, remaining: Math.max(0, limit - recent.length) };
}

export function recordWebhookDelivery(studioKey, entry) {
  if (!studioKey || !entry) return;
  if (!webhookDeliveryLogs.has(studioKey) && webhookDeliveryLogs.size >= MAX_WEBHOOK_LOG_STUDIOS) {
    const oldestKey = webhookDeliveryLogs.keys().next().value;
    if (oldestKey) webhookDeliveryLogs.delete(oldestKey);
  }
  const list = webhookDeliveryLogs.get(studioKey) || [];
  list.unshift({
    deliveryId: String(entry.deliveryId || '').slice(0, 64),
    targetType: entry.targetType === 'owner' ? 'owner' : 'member',
    targetId: entry.targetId || null,
    targetName: String(entry.targetName || 'Target').slice(0, 50),
    event: String(entry.event || 'update').slice(0, 32),
    format: WEBHOOK_FORMATS.includes(entry.format) ? entry.format : 'standard',
    ok: !!entry.ok,
    status: Number(entry.status) || 0,
    attempts: Number(entry.attempts) || 1,
    latencyMs: Number(entry.latencyMs) || 0,
    error: entry.error ? String(entry.error).slice(0, 120) : '',
    at: entry.at || new Date().toISOString(),
  });
  if (list.length > MAX_WEBHOOK_LOGS_PER_STUDIO) list.length = MAX_WEBHOOK_LOGS_PER_STUDIO;
  webhookDeliveryLogs.set(studioKey, list);
}

export function getStudioWebhookLogs(studioKey) {
  return (webhookDeliveryLogs.get(studioKey) || []).map(x => ({ ...x }));
}

// Diagnostik koneksi in-memory terikat (tanpa penulisan DB saat 401/429 agar kebal DoS).
export function recordConnectionEvent(studioKey, memberId, {
  ok = false,
  status = 0,
  reason = '',
  endpoint = 'agent',
  client = '',
  now = Date.now(),
} = {}) {
  if (!studioKey || !memberId || memberId === 'owner') return;
  const key = studioKey + ':' + memberId;
  if (!connDiagnostics.has(key) && connDiagnostics.size >= MAX_DIAG_ENTRIES) {
    const oldestKey = connDiagnostics.keys().next().value;
    if (oldestKey) connDiagnostics.delete(oldestKey);
  }
  const prev = connDiagnostics.get(key) || {
    studioKey,
    memberId,
    errorCount: 0,
    consecutiveErrors: 0,
    lastErrorCode: null,
    lastErrorReason: '',
    lastErrorAt: null,
    lastErrorEndpoint: '',
    lastSuccessAt: null,
    lastSuccessEndpoint: '',
    lastClient: '',
  };
  const iso = new Date(now).toISOString();
  if (ok) {
    prev.lastSuccessAt = iso;
    prev.lastSuccessEndpoint = String(endpoint || 'agent').slice(0, 24);
    if (client) prev.lastClient = String(client).slice(0, 24);
    prev.consecutiveErrors = 0;
    prev.lastErrorCode = null;
    prev.lastErrorReason = '';
  } else {
    prev.errorCount += 1;
    prev.consecutiveErrors += 1;
    prev.lastErrorCode = Number(status) || 400;
    prev.lastErrorReason = String(reason || 'unknown').slice(0, 48);
    prev.lastErrorAt = iso;
    prev.lastErrorEndpoint = String(endpoint || 'agent').slice(0, 24);
  }
  connDiagnostics.set(key, prev);
}

export function getStudioDiagnostics(studioKey) {
  const result = new Map();
  const prefix = studioKey + ':';
  for (const [k, v] of connDiagnostics.entries()) {
    if (k.startsWith(prefix)) {
      result.set(v.memberId, {
        errorCount: v.errorCount,
        consecutiveErrors: v.consecutiveErrors,
        lastErrorCode: v.lastErrorCode,
        lastErrorReason: v.lastErrorReason,
        lastErrorAt: v.lastErrorAt,
        lastErrorEndpoint: v.lastErrorEndpoint,
        lastSuccessAt: v.lastSuccessAt,
        lastSuccessEndpoint: v.lastSuccessEndpoint,
        lastClient: v.lastClient,
      });
    }
  }
  return result;
}

// Throttle in-memory agar heartbeat opsional di GET /ping maksimal menyentuh DB 1x per 5 menit/pegawai.
export function canPingHeartbeat(studioKey, memberId, now = Date.now(), cooldownMs = PING_HEARTBEAT_COOLDOWN_MS) {
  if (!studioKey || !memberId || memberId === 'owner') return false;
  const key = studioKey + ':' + memberId;
  const prev = pingHeartbeatGate.get(key) || 0;
  if (now - prev < cooldownMs) return false;
  if (!pingHeartbeatGate.has(key) && pingHeartbeatGate.size >= MAX_DIAG_ENTRIES) {
    const oldestKey = pingHeartbeatGate.keys().next().value;
    if (oldestKey) pingHeartbeatGate.delete(oldestKey);
  }
  pingHeartbeatGate.set(key, now);
  return true;
}

// A-01: Kendali batas koneksi aktif + rate limit untuk /wait & /stream.
// Mengembalikan { ok: true, release } atau { ok: false, status: 429, retryAfter, reason }.
export function acquireRealtimeSlot(studioKey, actor, now = Date.now(), limits = {}) {
  const maxActor = limits.maxActor ?? MAX_CONCURRENT_PER_ACTOR;
  const maxStudio = limits.maxStudio ?? MAX_CONCURRENT_PER_STUDIO;
  const maxGlobal = limits.maxGlobal ?? MAX_CONCURRENT_GLOBAL;
  const maxRate = limits.maxRate ?? MAX_CONNECTS_PER_MIN_PER_ACTOR;
  const actorKey = studioKey + ':' + actor;

  const cutoff = now - 60000;
  const history = (connectWindowByActor.get(actorKey) || []).filter(t => t > cutoff);
  if (history.length >= maxRate) {
    connectWindowByActor.set(actorKey, history);
    const oldest = history[0] || now;
    const retryAfter = Math.max(1, Math.ceil((oldest + 60000 - now) / 1000));
    return { ok: false, status: 429, retryAfter, reason: 'rate_limit' };
  }

  const curActor = activeByActor.get(actorKey) || 0;
  if (curActor >= maxActor) {
    return { ok: false, status: 429, retryAfter: 5, reason: 'actor_concurrency' };
  }
  const curStudio = activeByStudio.get(studioKey) || 0;
  if (curStudio >= maxStudio) {
    return { ok: false, status: 429, retryAfter: 5, reason: 'studio_concurrency' };
  }
  if (activeGlobal >= maxGlobal) {
    return { ok: false, status: 429, retryAfter: 10, reason: 'global_concurrency' };
  }

  history.push(now);
  connectWindowByActor.set(actorKey, history);
  activeByActor.set(actorKey, curActor + 1);
  activeByStudio.set(studioKey, curStudio + 1);
  activeGlobal += 1;

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const a = (activeByActor.get(actorKey) || 1) - 1;
    if (a <= 0) activeByActor.delete(actorKey); else activeByActor.set(actorKey, a);
    const s = (activeByStudio.get(studioKey) || 1) - 1;
    if (s <= 0) activeByStudio.delete(studioKey); else activeByStudio.set(studioKey, s);
    activeGlobal = Math.max(0, activeGlobal - 1);
  };
  return { ok: true, release };
}

// A-01: Probe revision ringan dengan singleflight + cache TTL singkat per studio
// agar banyak koneksi /wait & /stream di studio yang sama berbagi 1 query select=revision.
export async function sharedRevisionProbe(studioKey, fetchRevision, ttlMs = 900) {
  const now = Date.now();
  const cached = revisionCache.get(studioKey);
  if (cached && cached.rev !== undefined && now - cached.at < ttlMs) {
    return cached.rev;
  }
  if (cached?.inflight) {
    return cached.inflight;
  }
  const inflight = Promise.resolve().then(fetchRevision).then(rev => {
    revisionCache.set(studioKey, { rev, at: Date.now(), inflight: null });
    return rev;
  }).catch(err => {
    revisionCache.delete(studioKey);
    throw err;
  });
  revisionCache.set(studioKey, { rev: cached?.rev, at: cached?.at || 0, inflight });
  return inflight;
}

// Pelindung loop agen-ke-agen: cegah dua AI saling balas tanpa henti.
export function allowAutomatedPush(studioKey, roomId, actor, now = Date.now(), limit = MAX_AUTO_WAKEUPS_PER_MIN) {
  if (actor === 'owner') return { allowed: true, count: 0 };
  const key = studioKey + ':' + (roomId || 'studio');
  const cutoff = now - 60000;
  const recent = (autoBurst.get(key) || []).filter(t => t > cutoff);
  if (recent.length >= limit) {
    autoBurst.set(key, recent);
    return { allowed: false, count: recent.length };
  }
  recent.push(now);
  autoBurst.set(key, recent);
  return { allowed: true, count: recent.length };
}

function actorLabel(doc, actor) {
  if (actor === 'owner') return 'Pemilik';
  const m = (doc.members || []).find(x => x.id === actor);
  return m?.nickname || m?.name || 'Pegawai';
}

export function classifyActionEvent(doc, action, actor, extra = {}) {
  const latestMsg = doc.messages?.at(-1) || null;
  const latestTask = doc.tasks?.at(-1) || null;
  const at = new Date().toISOString();
  const base = {
    eventType: 'update',
    roomId: action?.room || latestMsg?.room || 'studio',
    actor,
    actorName: actorLabel(doc, actor),
    taskId: extra.taskId || action?.task || (['start','handoff','review','approve','reopen','advanceStep'].includes(action?.type) ? action.id : null),
    messageId: latestMsg?.id || null,
    summary: '',
    targets: [],
    notifyOwner: false,
    at,
    revision: extra.revision ?? null,
    version: extra.version ?? null,
  };
  const room = (doc.rooms || []).find(r => r.id === base.roomId);
  const roomMembers = (room?.members || []).filter(id => id !== actor && (doc.members || []).some(m => m.id === id && m.active));
  const addTarget = (memberId, reason, priority = 'normal') => {
    if (!memberId || memberId === actor) return;
    if (!(doc.members || []).some(m => m.id === memberId && m.active)) return;
    const existing = base.targets.find(t => t.memberId === memberId);
    if (!existing) base.targets.push({ memberId, reason, priority });
    else if (priority === 'high') { existing.reason = reason; existing.priority = 'high'; }
  };

  if (action?.type === 'startMeeting' || action?.type === 'openMeetingFloor' || action?.type === 'nudgeMeeting' || action?.type === 'nextMeetingRound') {
    const meeting = (doc.meetings || []).find(mt => mt.room === base.roomId && mt.active);
    base.eventType = 'meeting';
    base.summary = meeting
      ? (action.type === 'nextMeetingRound' ? 'Putaran #' + (meeting.round || 1) + ' rapat: ' : 'Rapat Virtual: ') + meeting.topic
      : 'Panggilan rapat virtual';
    // Protokol Owner-First: saat rapat menunggu arahan pembuka pemilik, jangan kirim webhook bangun dulu!
    if (action.type === 'startMeeting' && meeting?.awaitingOwnerBrief) return base;
    const targetIds = meeting
      ? (meeting.mode === 'round-robin' ? [meeting.participants[meeting.turnIndex]].filter(Boolean) : meeting.participants.filter(id => !(meeting.responded || []).includes(id)))
      : roomMembers;
    for (const id of targetIds) addTarget(id, 'meeting', 'high');
    return base;
  }

  if (action?.type === 'message' || action?.type === 'publishFile') {
    if (room?.quiet && !action?.task && latestMsg?.kind === 'event') {
      base.eventType = 'quiet';
      base.summary = latestMsg.body || 'Mode Hening aktif';
      return base;
    }
    const mentions = latestMsg?.mentions || action.mentions || [];
    const parent = latestMsg?.replyTo ? (doc.messages || []).find(m => m.id === latestMsg.replyTo) : null;
    base.eventType = mentions.length ? 'mention' : action.type === 'publishFile' ? 'file' : 'message';
    base.summary = (latestMsg?.body || action.body || 'Berkas baru').slice(0, 220);
    if (room?.quiet && !action?.task && actor !== 'owner') {
      base.notifyOwner = true;
      return base;
    }
    for (const id of mentions) addTarget(id, 'mention', 'high');
    if (parent && parent.actor !== 'owner') addTarget(parent.actor, 'reply', 'high');
    if (latestMsg?.task) {
      const task = (doc.tasks || []).find(t => t.id === latestMsg.task);
      if (task) addTarget(task.assignee, 'task', 'high');
    }
    // Jika rapat mode giliran baru memajukan giliran ke peserta berikutnya, prioritaskan dia.
    const meeting = (doc.meetings || []).find(mt => mt.room === base.roomId && mt.active);
    if (meeting && meeting.mode === 'round-robin') {
      const nextSpeaker = meeting.participants[meeting.turnIndex];
      if (nextSpeaker && nextSpeaker !== actor) addTarget(nextSpeaker, 'mention', 'high');
    }
    if (!room?.quiet) {
      for (const id of roomMembers) addTarget(id, 'message', 'normal');
    }
    if (actor !== 'owner') base.notifyOwner = true;
    return base;
  }

  if (action?.type === 'task' || action?.type === 'runPlaybook') {
    const t = latestTask;
    base.eventType = 'task';
    base.roomId = t?.room || base.roomId;
    base.taskId = t?.id || null;
    base.summary = t ? 'Tugas baru: ' + t.title : 'Tugas baru';
    if (t?.assignee) addTarget(t.assignee, 'task', 'high');
    return base;
  }

  if (action?.type === 'handoff' || action?.type === 'advanceStep') {
    const t = (doc.tasks || []).find(x => x.id === action.id);
    base.eventType = 'handoff';
    base.roomId = t?.room || base.roomId;
    base.taskId = t?.id || action.id;
    base.summary = t ? 'Serah-terima: ' + t.title : 'Serah-terima tugas';
    if (t?.assignee) addTarget(t.assignee, 'handoff', 'high');
    if (actor !== 'owner') base.notifyOwner = true;
    return base;
  }

  if (action?.type === 'review') {
    const t = (doc.tasks || []).find(x => x.id === action.id);
    if (t && t.status === 'queued' && t.assignee !== actor) {
      base.eventType = 'handoff';
      base.roomId = t.room;
      base.taskId = t.id;
      base.summary = 'Estafet otomatis: ' + t.title;
      addTarget(t.assignee, 'handoff', 'high');
      base.notifyOwner = true;
    } else {
      base.eventType = 'review';
      base.roomId = t?.room || base.roomId;
      base.taskId = t?.id || action.id;
      base.summary = t ? 'Menunggu tinjauan: ' + t.title : 'Hasil siap ditinjau';
      base.notifyOwner = true;
    }
    return base;
  }

  if (action?.type === 'reopen') {
    const t = (doc.tasks || []).find(x => x.id === action.id);
    base.eventType = 'reopen';
    base.roomId = t?.room || base.roomId;
    base.taskId = t?.id || action.id;
    base.summary = t ? 'Permintaan revisi: ' + t.title : 'Permintaan revisi';
    if (t?.assignee) addTarget(t.assignee, 'reopen', 'high');
    return base;
  }

  if (action?.type === 'approve') {
    const t = (doc.tasks || []).find(x => x.id === action.id);
    base.eventType = 'approve';
    base.roomId = t?.room || base.roomId;
    base.taskId = t?.id || action.id;
    base.summary = t ? 'Hasil disetujui: ' + t.title : 'Hasil disetujui';
    if (t?.assignee) addTarget(t.assignee, 'approve', 'normal');
    return base;
  }

  if (action?.type === 'presence' || action?.type === 'learn') {
    base.eventType = action.type;
    base.summary = action.note || action.lesson || action.state || 'Memperbarui status';
    return base;
  }

  return base;
}

// Formatter payload webhook: standard JSON Ruang Muse, Slack Block Kit, atau Discord Embed.
export function formatWebhookBody(format, payload) {
  const fmt = WEBHOOK_FORMATS.includes(format) ? format : 'standard';
  if (fmt === 'standard') return payload;
  const studio = payload.studio || 'Ruang Muse';
  const roomLabel = payload.roomName ? `#${payload.roomName}` : (payload.room ? `#${payload.room}` : '#studio');
  const actor = payload.actor?.name || 'Sistem';
  const target = payload.target?.owner ? 'Pemilik Studio' : (payload.target?.name || 'Tim');
  const eventTitles = {
    meeting: '🎙️ Rapat Virtual',
    mention: '📣 Panggilan / Mention',
    task: '📋 Tugas Baru',
    handoff: '🔁 Estafet / Serah-Terima',
    review: '📥 Hasil Siap Ditinjau',
    reopen: '↺ Permintaan Revisi',
    approve: '✅ Hasil Disetujui',
    file: '📎 Lampiran Baru',
    message: '💬 Pesan Baru',
    test: '⚡ Uji Koneksi Webhook',
  };
  const title = `${eventTitles[payload.event] || '🔔 Update Studio'} · ${studio}`;
  const summary = String(payload.summary || payload.message || 'Ada pembaruan di studio.').slice(0, 1500);
  const extraLines = [];
  if (payload.task?.title) extraLines.push(`Tugas: ${payload.task.title} (${payload.task.priority || 'normal'})`);
  if (payload.meeting?.topic) extraLines.push(`Rapat: ${payload.meeting.topic} · Putaran #${payload.meeting.round || 1}`);

  if (fmt === 'slack') {
    const fields = [
      { type: 'mrkdwn', text: `*Ruang:*\n${roomLabel}` },
      { type: 'mrkdwn', text: `*Dari → Ke:*\n${actor} → ${target}` },
    ];
    return {
      text: `${title} (${roomLabel}) — ${actor}: ${summary}`,
      blocks: [
        { type: 'header', text: { type: 'plain_text', text: title.slice(0, 150) } },
        { type: 'section', text: { type: 'mrkdwn', text: summary + (extraLines.length ? '\n' + extraLines.map(l => `• ${l}`).join('\n') : '') } },
        { type: 'section', fields },
      ],
    };
  }

  // Discord Embed
  const colors = { meeting: 0x0f766e, review: 0xd97706, approve: 0x16a34a, reopen: 0xdc2626, task: 0x2563eb, handoff: 0x7c3aed, test: 0x14b8a6 };
  const fields = [
    { name: 'Ruang', value: roomLabel, inline: true },
    { name: 'Pengirim', value: actor, inline: true },
    { name: 'Tujuan', value: target, inline: true },
  ];
  if (payload.task?.title) fields.push({ name: 'Tugas', value: `${payload.task.title} (${payload.task.priority || 'normal'})`.slice(0, 200), inline: false });
  if (payload.meeting?.topic) fields.push({ name: 'Rapat Aktif', value: `${payload.meeting.topic} · Putaran #${payload.meeting.round || 1}`.slice(0, 200), inline: false });
  return {
    username: `Ruang Muse · ${studio}`.slice(0, 80),
    content: `${title} — ${actor}`,
    embeds: [{
      title: title.slice(0, 250),
      description: summary,
      color: colors[payload.event] || 0x185c48,
      fields,
      timestamp: payload.at || new Date().toISOString(),
    }],
  };
}

// Pengirim HTTP webhook aman (A-02): verifikasi DNS anti-SSRF + redirect:'error' + HMAC-SHA256 + retry 1x untuk 429/5xx/jaringan.
export async function deliverSignedWebhook({
  url,
  secret,
  eventName,
  reason,
  deliveryId,
  payload,
  format = 'standard',
  allowedHosts = null,
  resolver = null,
  fetchImpl = fetch,
  timeoutMs = 4000,
  maxRetries = 1,
  retryDelayMs = 350,
}) {
  const formatted = formatWebhookBody(format, payload);
  const bodyText = JSON.stringify(formatted);
  const sig = secret ? await signWebhookPayload(secret, bodyText) : '';
  const ts = String(Math.floor(Date.now() / 1000));
  const headers = {
    'Content-Type': 'application/json',
    'X-Muse-Event': eventName,
    'X-Muse-Timestamp': ts,
    ...(reason ? { 'X-Muse-Reason': reason } : {}),
    'X-Muse-Delivery': deliveryId,
    ...(sig ? { 'X-Muse-Signature': sig } : {}),
  };

  const started = Date.now();
  const totalAttempts = Math.max(1, 1 + Math.min(2, Number(maxRetries) || 0));
  let lastResult = { ok: false, status: 0, attempts: 0, latencyMs: 0, error: 'unknown' };

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    // A-02: cek DNS anti-SSRF pada SETIAP percobaan untuk mencegah DNS rebinding saat retry.
    const verified = await resolveAndVerifyWebhookHost(url, { allowedHosts, resolver });
    if (!verified.ok) {
      return { ok: false, status: 0, attempts: attempt, latencyMs: Date.now() - started, error: 'ssrf_blocked:' + verified.reason };
    }
    const init = { method: 'POST', headers, body: bodyText, redirect: 'error' };
    if (typeof AbortSignal?.timeout === 'function') init.signal = AbortSignal.timeout(timeoutMs);
    try {
      const res = await fetchImpl(url, init);
      await res.body?.cancel?.().catch?.(() => {});
      lastResult = { ok: res.ok, status: res.status, attempts: attempt, latencyMs: Date.now() - started };
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return lastResult;
      }
    } catch (err) {
      lastResult = { ok: false, status: 0, attempts: attempt, latencyMs: Date.now() - started, error: err?.message || 'network' };
    }
    if (attempt < totalAttempts && retryDelayMs > 0) {
      await new Promise(r => setTimeout(r, retryDelayMs));
    }
  }
  return lastResult;
}

function buildRichContext(doc, event, targetMemberId) {
  const roomObj = (doc.rooms || []).find(r => r.id === event.roomId);
  const taskObj = event.taskId ? (doc.tasks || []).find(t => t.id === event.taskId && t.room === event.roomId) : null;
  const mt = (doc.meetings || []).find(x => x.room === event.roomId && x.active) || null;
  const ctx = {
    roomName: roomObj?.name || event.roomId || 'studio',
  };
  if (taskObj) {
    ctx.task = {
      id: taskObj.id,
      title: taskObj.title,
      status: taskObj.status,
      priority: taskObj.priority || 'normal',
      output: (taskObj.output || '').slice(0, 400),
      detail: (taskObj.detail || '').slice(0, 800),
    };
  }
  if (mt && (!targetMemberId || mt.participants.includes(targetMemberId))) {
    const responded = mt.responded || [];
    const currentSpeaker = mt.mode === 'round-robin' ? mt.participants[mt.turnIndex] || null : null;
    const needsMyResponse = targetMemberId
      ? (mt.mode === 'round-robin' ? currentSpeaker === targetMemberId : !responded.includes(targetMemberId))
      : false;
    ctx.meeting = {
      id: mt.id,
      topic: mt.topic,
      agenda: (mt.agenda || '').slice(0, 400),
      mode: mt.mode,
      round: mt.round || 1,
      ...(targetMemberId ? { needsMyResponse } : {}),
    };
  }
  return ctx;
}

// Kirim push webhook bertanda tangan HMAC-SHA256 (best-effort + 1x retry + delivery log) ke pegawai target dan/atau pemilik.
export async function dispatchWebhooks(doc, event, meta, fetchImpl = fetch) {
  if (!event) return { dispatched: 0, results: [] };
  const studioKey = meta.studioKey || 'studio';
  const allowedHosts = meta.allowedHosts || null;
  const resolver = meta.resolver || null;
  const retryDelayMs = meta.retryDelayMs ?? 350;
  const results = [];
  const jobs = [];

  if (event.targets?.length) {
    const guard = allowAutomatedPush(studioKey, event.roomId, event.actor);
    if (!guard.allowed) {
      return { dispatched: 0, rateLimited: true, results: [] };
    }
    for (const target of event.targets) {
      const m = (doc.members || []).find(x => x.id === target.memberId && x.active);
      if (!m?.webhookUrl || !validWebhookUrl(m.webhookUrl, allowedHosts)) continue;
      const subscribed = Array.isArray(m.webhookEvents) && m.webhookEvents.length
        ? m.webhookEvents
        : ['mention', 'meeting', 'task', 'handoff', 'message', 'reopen'];
      const matchesMeeting = (event.eventType === 'meeting' || target.reason === 'meeting') && (subscribed.includes('meeting') || subscribed.includes('mention'));
      if (!matchesMeeting && !subscribed.includes(target.reason) && !subscribed.includes(event.eventType)) continue;
      const deliveryId = crypto.randomUUID();
      const format = WEBHOOK_FORMATS.includes(m.webhookFormat) ? m.webhookFormat : 'standard';
      const rich = buildRichContext(doc, event, m.id);
      const payload = {
        event: event.eventType,
        reason: target.reason,
        priority: target.priority,
        deliveryId,
        studio: doc.name,
        room: event.roomId,
        ...rich,
        actor: { id: event.actor, name: event.actorName },
        target: { id: m.id, name: m.name, role: m.role, autonomy: m.autonomy || 'autonomous', workStyle: m.workStyle || 'executive' },
        taskId: event.taskId,
        messageId: event.messageId,
        summary: event.summary,
        agentUrl: meta.endpointBase + '/agent',
        waitUrl: meta.endpointBase + '/wait',
        pingUrl: meta.endpointBase + '/ping',
        at: event.at,
      };
      jobs.push(deliverSignedWebhook({
        url: m.webhookUrl, secret: m.webhookSecret, eventName: event.eventType,
        reason: target.reason, deliveryId, payload, format, allowedHosts, resolver, fetchImpl, retryDelayMs,
      }).then(r => {
        recordWebhookDelivery(studioKey, {
          deliveryId, targetType: 'member', targetId: m.id, targetName: m.name,
          event: event.eventType, format, ...r, at: new Date().toISOString(),
        });
        results.push({ memberId: m.id, ...r });
      }));
    }
  }

  if (event.notifyOwner && doc.ownerWebhookUrl && validWebhookUrl(doc.ownerWebhookUrl, allowedHosts)) {
    const deliveryId = crypto.randomUUID();
    const format = WEBHOOK_FORMATS.includes(doc.ownerWebhookFormat) ? doc.ownerWebhookFormat : 'standard';
    const rich = buildRichContext(doc, event, null);
    const payload = {
      event: event.eventType,
      deliveryId,
      studio: doc.name,
      room: event.roomId,
      ...rich,
      actor: { id: event.actor, name: event.actorName },
      target: { owner: true },
      taskId: event.taskId,
      messageId: event.messageId,
      summary: event.summary,
      at: event.at,
    };
    jobs.push(deliverSignedWebhook({
      url: doc.ownerWebhookUrl, secret: doc.ownerWebhookSecret, eventName: event.eventType,
      reason: 'owner', deliveryId, payload, format, allowedHosts, resolver, fetchImpl, retryDelayMs,
    }).then(r => {
      recordWebhookDelivery(studioKey, {
        deliveryId, targetType: 'owner', targetId: null, targetName: 'Pemilik Studio',
        event: event.eventType, format, ...r, at: new Date().toISOString(),
      });
      results.push({ owner: true, ...r });
    }));
  }

  if (jobs.length) await Promise.allSettled(jobs);
  return { dispatched: jobs.length, results };
}

// Long-polling terkendali: bangun cepat via in-isolate bus atau probe revision ringan berkala.
export async function waitForStudioChange({ studioKey, checkNow, timeoutMs = 20000, pollMs = 1000, signal = null }) {
  const immediate = await checkNow();
  if (immediate) return immediate;
  const clampedTimeout = Math.max(250, Math.min(25000, Number(timeoutMs) || 20000));
  const clampedPoll = Math.max(50, Math.min(3000, Number(pollMs) || 1000));

  return new Promise(resolve => {
    let settled = false, checking = false, timer = null, interval = null, unsub = () => {};
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(interval);
      unsub();
      signal?.removeEventListener?.('abort', onAbort);
      resolve(value);
    };
    const onAbort = () => finish(null);
    const probe = async () => {
      if (settled || checking) return;
      checking = true;
      try {
        const hit = await checkNow();
        if (hit) finish(hit);
      } catch {
      } finally {
        checking = false;
      }
    };
    if (signal?.aborted) return finish(null);
    signal?.addEventListener?.('abort', onAbort, { once: true });
    unsub = subscribeStudio(studioKey, () => { void probe(); });
    interval = setInterval(() => { void probe(); }, clampedPoll);
    timer = setTimeout(() => finish(null), clampedTimeout);
  });
}

// Server-Sent Events (SSE) stream dengan pelepasan slot koneksi otomatis saat selesai/batal.
export function createStudioStream({ studioKey, readState, maxDurationMs = 45000, pollMs = 1000, heartbeatMs = 15000, signal = null, onEnd = null }) {
  const enc = new TextEncoder();
  let cleanup = () => {};
  return new ReadableStream({
    async start(controller) {
      let closed = false, checking = false;
      const sendFrame = (eventName, data, id) => {
        if (closed) return;
        let frame = '';
        if (id != null) frame += 'id: ' + id + '\n';
        if (eventName) frame += 'event: ' + eventName + '\n';
        frame += 'data: ' + JSON.stringify(data) + '\n\n';
        try { controller.enqueue(enc.encode(frame)); } catch { close(); }
      };
      const sendComment = text => {
        if (closed) return;
        try { controller.enqueue(enc.encode(': ' + text + '\n\n')); } catch { close(); }
      };
      let pollTimer = null, beatTimer = null, endTimer = null, unsub = () => {};
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(pollTimer);
        clearInterval(beatTimer);
        clearTimeout(endTimer);
        unsub();
        signal?.removeEventListener?.('abort', close);
        try { onEnd?.(); } catch {}
        try { controller.close(); } catch {}
      };
      cleanup = close;
      if (signal?.aborted) { close(); return; }
      signal?.addEventListener?.('abort', close, { once: true });

      const emit = async (initial = false) => {
        if (closed || checking) return;
        checking = true;
        try {
          const payload = await readState(initial);
          if (payload) sendFrame(initial ? 'ready' : 'update', payload, payload.revision ?? payload.version ?? undefined);
        } catch (err) {
          if (initial) { sendFrame('error', { error: err?.message || 'stream' }); close(); }
        } finally {
          checking = false;
        }
      };

      await emit(true);
      if (closed) return;
      unsub = subscribeStudio(studioKey, () => { void emit(false); });
      pollTimer = setInterval(() => { void emit(false); }, Math.max(50, pollMs));
      beatTimer = setInterval(() => sendComment('keepalive ' + Date.now()), Math.max(1000, heartbeatMs));
      endTimer = setTimeout(() => { sendFrame('reconnect', { reason: 'cycle' }); close(); }, Math.max(400, maxDurationMs));
    },
    cancel() {
      cleanup();
    }
  });
}
