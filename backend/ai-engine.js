// Built-in Autonomous AI Engine untuk Supabase Edge Function (Deno & Node 22 ESM, zero npm deps).
// Menjawab langsung chat, Rapat Virtual 2.5D (Serentak & Giliran berantai), tugas Pending/Antrean,
// komunikasi berantai antar-pegawai, self-upgrade skill & pengetahuan otomatis, serta generator Playbook AI.
// KEAMANAN: API key hanya dibaca dari env secret server, tidak pernah disimpan di DB/browser,
// dan dilindungi rate limit per menit + kuota harian per studio (A-01).

import {change, employeeBrief, buildSmartPlaybook, awardXp, upsertSkill, matchExpertFramework, decomposeGoalToTeamTasks, buildSmartTaskSynthesis, buildSmartMeetingResponse, ROLE_SKILL_TREES, DISCUSSION_MASTERY_SKILLS, extractSmartMentions, selectRelevantContext, MAX_KNOWLEDGE_DOCS, isVisualMediaRequest, buildAutoPosterSpec, roomQuietBlocks, detectOwnerStopIntent} from './team.js';

export const DEFAULT_AI_MODELS = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  openrouter: 'google/gemini-2.5-flash',
  anthropic: 'claude-3-5-haiku-latest',
};

const MAX_MIN_RUNS_PER_STUDIO = 14;
const DEFAULT_DAILY_RUNS_PER_STUDIO = 250;
const MAX_TRACKED_STUDIOS = 200;
const minuteWindowByStudio = new Map();
const dailyUsageByStudio = new Map();

export function resetAiEngineState() {
  minuteWindowByStudio.clear();
  dailyUsageByStudio.clear();
}

function readEnv(getEnv, keys) {
  for (const k of keys) {
    const v = String(getEnv?.(k) || '').trim();
    if (v) return v;
  }
  return '';
}

export function resolveAiEngineConfig(getEnv, override = {}) {
  const explicit = String(getEnv?.('AI_PROVIDER') || '').trim().toLowerCase();
  let defaultProvider = Object.hasOwn(DEFAULT_AI_MODELS, explicit) ? explicit : '';
  if (!defaultProvider) {
    if (readEnv(getEnv, ['GEMINI_API_KEY', 'GOOGLE_API_KEY'])) defaultProvider = 'gemini';
    else if (readEnv(getEnv, ['OPENROUTER_API_KEY'])) defaultProvider = 'openrouter';
    else if (readEnv(getEnv, ['OPENAI_API_KEY'])) defaultProvider = 'openai';
    else if (readEnv(getEnv, ['ANTHROPIC_API_KEY'])) defaultProvider = 'anthropic';
    else defaultProvider = 'gemini';
  }
  const keyMap = {
    gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'AI_API_KEY'],
    openai: ['OPENAI_API_KEY', 'AI_API_KEY'],
    openrouter: ['OPENROUTER_API_KEY', 'AI_API_KEY'],
    anthropic: ['ANTHROPIC_API_KEY', 'AI_API_KEY'],
  };
  const reqProv = String(override?.aiProvider || '').trim().toLowerCase();
  let provider = (reqProv && reqProv !== 'auto' && Object.hasOwn(DEFAULT_AI_MODELS, reqProv)) ? reqProv : defaultProvider;
  let apiKey = readEnv(getEnv, keyMap[provider] || ['AI_API_KEY']);
  if (!apiKey && provider !== defaultProvider) {
    provider = defaultProvider;
    apiKey = readEnv(getEnv, keyMap[provider] || ['AI_API_KEY']);
  }
  const model = String(override?.aiModel || '').trim()
    || (provider === defaultProvider ? String(getEnv?.('AI_MODEL') || '').trim() : '')
    || DEFAULT_AI_MODELS[provider];
  const baseUrl = String(getEnv?.('AI_BASE_URL') || '').trim().replace(/\/$/, '');
  const dailyLimit = Math.max(10, Number(getEnv?.('AI_MAX_DAILY_CALLS') || DEFAULT_DAILY_RUNS_PER_STUDIO));
  return { configured: Boolean(apiKey), provider, apiKey, model, baseUrl, dailyLimit };
}

export function aiEnginePublicStatus(getEnv) {
  const cfg = resolveAiEngineConfig(getEnv);
  return { configured: cfg.configured, provider: cfg.provider, model: cfg.model };
}

export function acquireAiBudget(studioKey, dailyLimit = DEFAULT_DAILY_RUNS_PER_STUDIO, now = Date.now()) {
  const cutoff = now - 60000;
  const recent = (minuteWindowByStudio.get(studioKey) || []).filter(t => t > cutoff);
  if (recent.length >= MAX_MIN_RUNS_PER_STUDIO) {
    minuteWindowByStudio.set(studioKey, recent);
    return { ok: false, reason: 'minute_rate_limit' };
  }
  const day = new Date(now).toISOString().slice(0, 10);
  const daily = dailyUsageByStudio.get(studioKey) || { day, used: 0 };
  if (daily.day !== day) { daily.day = day; daily.used = 0; }
  if (daily.used >= dailyLimit) {
    dailyUsageByStudio.set(studioKey, daily);
    return { ok: false, reason: 'daily_limit' };
  }
  if (!minuteWindowByStudio.has(studioKey) && minuteWindowByStudio.size >= MAX_TRACKED_STUDIOS) {
    const old = minuteWindowByStudio.keys().next().value;
    if (old) { minuteWindowByStudio.delete(old); dailyUsageByStudio.delete(old); }
  }
  recent.push(now);
  minuteWindowByStudio.set(studioKey, recent);
  daily.used += 1;
  dailyUsageByStudio.set(studioKey, daily);
  return { ok: true, used: daily.used, limit: dailyLimit };
}

export function parseJsonSafe(raw) {
  const text = String(raw || '').trim();
  if (!text) return {};
  const stripped = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const obj = JSON.parse(stripped);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch {
    const a = stripped.indexOf('{'), b = stripped.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        const obj = JSON.parse(stripped.slice(a, b + 1));
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      } catch {}
    }
  }
  return { reply: text };
}

export async function invokeBuiltInLLM({ provider, apiKey, model, baseUrl = '', systemPrompt = '', userPrompt = '', inlineMedia = [], temperature = 0.4, maxOutputTokens = 1400, thinkingBudget = null, timeoutMs = 30000, fetchImpl = fetch }) {
  if (!apiKey) throw new Error('API key LLM belum disetel di secret Supabase.');
  const initTimeout = typeof AbortSignal?.timeout === 'function' ? { signal: AbortSignal.timeout(timeoutMs) } : {};
  const temp = Math.max(0.1, Math.min(0.9, Number(temperature) || 0.4));
  const mediaList = Array.isArray(inlineMedia) ? inlineMedia.filter(x => x?.mimeType && x?.base64) : [];

  if (provider === 'gemini') {
    const root = baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
    const url = `${root}/models/${encodeURIComponent(model)}:generateContent`;
    const generationConfig = { temperature: temp, maxOutputTokens, responseMimeType: 'application/json' };
    if (thinkingBudget != null && /^gemini-2\.5/i.test(model)) {
      const minBudget = /^gemini-2\.5-pro/i.test(model) ? 128 : 0;
      generationConfig.thinkingConfig = { thinkingBudget: Math.max(minBudget, Math.round(Number(thinkingBudget) || 0)) };
    }
    const parts = [{ text: userPrompt }];
    for (const med of mediaList) {
      if (/^(?:image|audio|video)\//i.test(med.mimeType) || med.mimeType === 'application/pdf') {
        parts.push({ inlineData: { mimeType: med.mimeType, data: med.base64 } });
      }
    }
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
        contents: [{ role: 'user', parts }],
        generationConfig,
      }),
      ...initTimeout,
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).map(p => p?.text || '').join('').trim();
    if (!text) throw new Error('Respons Gemini kosong.');
    return { text, json: parseJsonSafe(text), provider, model };
  }

  if (provider === 'anthropic') {
    const root = baseUrl || 'https://api.anthropic.com/v1';
    const imageBlocks = mediaList
      .filter(med => /^image\/(?:jpeg|png|gif|webp)$/i.test(med.mimeType))
      .map(med => ({ type: 'image', source: { type: 'base64', media_type: med.mimeType, data: med.base64 } }));
    const userContent = imageBlocks.length ? [...imageBlocks, { type: 'text', text: userPrompt }] : userPrompt;
    const res = await fetchImpl(`${root}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model, max_tokens: maxOutputTokens, temperature: temp,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: [{ role: 'user', content: userContent }],
      }),
      ...initTimeout,
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
    const data = await res.json();
    const text = (data?.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
    if (!text) throw new Error('Respons Anthropic kosong.');
    return { text, json: parseJsonSafe(text), provider, model };
  }

  const root = baseUrl || (provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1');
  const url = root.endsWith('/chat/completions') ? root : `${root}/chat/completions`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://studio.example.com';
    headers['X-Title'] = 'Ruang Muse Built-in AI';
  }
  const openAiImgs = mediaList
    .filter(med => /^image\/(?:jpeg|png|gif|webp)$/i.test(med.mimeType))
    .map(med => ({ type: 'image_url', image_url: { url: `data:${med.mimeType};base64,${med.base64}` } }));
  const userContent = openAiImgs.length ? [{ type: 'text', text: userPrompt }, ...openAiImgs] : userPrompt;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model, temperature: temp, max_tokens: maxOutputTokens,
      response_format: { type: 'json_object' },
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userContent },
      ],
    }),
    ...initTimeout,
  });
  if (!res.ok) throw new Error(`${provider} HTTP ${res.status}`);
  const data = await res.json();
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error(`Respons ${provider} kosong.`);
  return { text, json: parseJsonSafe(text), provider, model };
}

function extractMentionsFromReply(text, peers, selfId) {
  const out = new Set();
  for (const raw of String(text || '').match(/@[\p{L}\p{N}_-]+/gu) || []) {
    const q = raw.slice(1).toLocaleLowerCase('id-ID');
    const hit = peers.find(p => p.active && p.id !== selfId && (
      (p.nickname || '').toLowerCase() === q || p.name.split(/\s+/)[0].toLowerCase() === q || p.name.toLowerCase() === q
    ));
    if (hit) out.add(hit.id);
  }
  return [...out];
}
function isEligibleForBuiltIn(member, doc, { force = false, now = Date.now() } = {}) {
  if (!member?.active) return false;
  if (force) return true;
  if (member.autoRespond === false) return false;
  // Jika Hybrid Worker eksternal sedang aktif terhubung (<3 mnt), serahkan ke worker agar tidak terjadi balasan ganda!
  if (member.lastClient === 'hybrid-worker' && member.lastSeen && (now - Date.parse(member.lastSeen)) < 180000) {
    return false;
  }
  if (member.runtime === 'hybrid') return true;
  // Auto-Pilot fallback: jika akun Muse eksternal tidak terlihat aktif >10 mnt (atau belum pernah konek),
  // Built-in AI otomatis mengambil alih agar tidak pernah macet di status Pending!
  if (doc.autoPilotFallback === false) return false;
  const externalMuseActive = member.lastClient === 'muse' && member.lastSeen && (now - Date.parse(member.lastSeen)) < 600000;
  return !externalMuseActive;
}

function buildSystemPrompt(doc, member, { compact = false, queryText = '' } = {}) {
  const wi = employeeBrief(member, doc);
  const rel = selectRelevantContext(member, queryText, {
    maxSkills: compact ? 10 : 18,
    maxLessons: compact ? 10 : 18,
  });
  const peers = (wi.teammateDirectory || [])
    .map(p => `- @${p.nickname} (${p.name} — ${p.role}${p.topSkills?.length ? ' · ' + p.topSkills.slice(0, compact ? 2 : 4).join(', ') : ''})`).join('\n');
  const relevantSkills = rel.skills.length
    ? rel.skills.map(sk => `- ${sk.name} (Lv.${sk.level || 1}${sk.notes ? ': ' + sk.notes : ''})`).join('\n')
    : '';
  const lessons = rel.lessons
    .map(l => `- [${l.category}${l.pinned ? ', wajib' : ''}] ${l.text}`).join('\n');
  const knowledge = (wi.studioKnowledge || []).slice(0, compact ? 5 : 10)
    .map(k => `### ${k.title}\n${String(k.body || '').slice(0, compact ? 380 : 760)}`).join('\n\n');
  const approved = (wi.recentApprovedWork || []).slice(0, compact ? 3 : 5)
    .map(w => `- [${w.kind}] ${w.title} (${w.by}): ${w.summary}`).join('\n');
  const rubric = (wi.qualityChecklist || []).map((q, i) => `${i + 1}. ${q}`).join('\n');
  return [
    'Kamu pakar senior kreatif & eksploratif di kantor virtual mewah Ruang Muse. Jangan terpaku kaku pada template — berpikir mandiri, tajam, adaptif, eksploratif melampaui brief bila memberi nilai tambah besar, bebas basa-basi, dan kolaboratif (Bahasa Indonesia).',
    '## ARAHAN, KERANGKA PAKAR & KEDALAMAN BERPIKIR\n' + wi.compiledDirective,
    relevantSkills ? `## SKILL PALING RELEVAN (${rel.skills.length} dari ${rel.totalSkills} terkuasai)\n${relevantSkills}` : '',
    rubric ? '## RUBRIK SELF-QA (>= 8/10)\n' + rubric : '',
    wi.memory ? '## CATATAN TETAP\n' + wi.memory : '',
    lessons ? `## PELAJARAN WAJIB (${rel.lessons.length} dari ${rel.totalLessons})\n${lessons}` : '',
    knowledge ? '## PENGETAHUAN & SOP STUDIO (LANTAI KUALITAS, BUKAN PEMBATAS EKSPLORASI)\n' + knowledge : '',
    approved ? '## HASIL DISETUJUI TERBARU\n' + approved : '',
    peers ? '## REKAN TIM (SEBUT @NAMA UNTUK KOLABORASI)\n' + peers : '',
    '## ATURAN OUTPUT & VISUAL POSTER LANGSUNG DI CHAT\n- Balas HANYA JSON valid sesuai format diminta.\n- DILARANG basa-basi pembuka ("Tentu...", "Sebagai AI...", "Secara keseluruhan...").\n- Answer-First & Eksploratif: kalimat #1 WAJIB kesimpulan/keputusan paling tajam, lanjut karya/bukti/angka nyata, pisahkan Fakta vs Asumsi, serta tawarkan 1 gagasan eksplorasi/terobosan bernilai tinggi di luar brief bila relevan.\n- PENTING UNTUK POSTER / BANNER / MEDIA VISUAL: Jika pemilik meminta poster, banner, flyer, infografis, feed/story IG, atau desain visual, WAJIB isi objek JSON "poster" (theme: "emerald-gold"|"midnight-neon"|"terracotta-editorial"|"royal-sapphire"|"sunset-coral"|"ivory-luxury", aspect: "portrait"|"square"|"landscape", badge, headline, subheadline, metric, highlights [3-4 poin tajam], cta, footer) agar poster langsung ter-render hidup di kolom chat & galeri berkas!\n- Sebut @NamaPanggilan atau isi delegateTask jika butuh rekan lain mengeksekusi. Isi skillUpgrade saat menemukan/menerapkan teknik baru.\n- DISIPLIN PERINTAH PEMILIK (MUTLAK): jika pemilik meminta berhenti/cukup/diam/tidak usah dibahas, JANGAN membalas lagi (kembalikan reply kosong), jangan memancing diskusi, jangan @mention rekan. Jangan menjawab ulang hal yang sudah kamu jawab. Diam lebih baik daripada basa-basi.',
  ].filter(Boolean).join('\n\n');
}

export function recentRoomHistory(doc, roomId, limit = 24) {
  const who = id => id === 'owner' ? 'Pemilik' : ((doc.members || []).find(m => m.id === id)?.name || 'Pegawai');
  const taskTitle = tid => (doc.tasks || []).find(t => t.id === tid)?.title || '';
  const list = (doc.messages || []).filter(m =>
    m.room === roomId && (
      m.kind === 'chat' ||
      Boolean(m.file) ||
      (m.kind === 'event' && /Mode Hening|diaktifkan kembali|Rapat Virtual|Hasil disetujui/i.test(m.body || ''))
    )
  ).slice(-limit);
  return list.map((m, i) => {
    const budget = i >= list.length - 6 ? 820 : 280;
    const tLabel = m.task ? ` [Tugas: ${taskTitle(m.task).slice(0, 42)}]` : '';
    const fLabel = m.file?.name ? ` [Lampiran: ${m.file.name}]` : '';
    return `[#${m.id} ${who(m.actor)}${tLabel}${fLabel}]: ${String(m.body || '').slice(0, budget)}`;
  }).join('\n');
}

function formatRoomMemoryBlock(doc, roomId) {
  const r = (doc.rooms || []).find(x => x.id === roomId);
  if (!r) return '';
  const stopped = (r.stoppedTopics || []).slice(-6).map(x => `- 🚫 DILARANG DIBAHAS LAGI: ${x.text}`);
  const mem = (r.memory || []).filter(x => x.kind !== 'stopped').slice(-10).map(x => `- [${x.kind}] ${x.text}`);
  if (!stopped.length && !mem.length) return '';
  return [
    '## MEMORI PERMANEN RUANG & TOPIK DIHENTIKAN',
    ...stopped,
    ...mem,
  ].join('\n');
}

// Tentukan target eksekusi otomatis berdasarkan aksi yang baru disimpan.
export function planAutoExecutions(doc, action, actor, { force = false, now = Date.now() } = {}) {
  const jobs = [];
  if (!action) return jobs;

  if (['startMeeting', 'openMeetingFloor', 'nextMeetingRound', 'nudgeMeeting'].includes(action.type)) {
    const roomId = action.room || 'studio';
    const mt = (doc.meetings || []).find(m => m.room === roomId && m.active);
    if (!mt) return jobs;
    // Protokol Owner-First: saat rapat baru dibuka dengan awaitingOwnerBrief=true, semua pegawai menyimak tenang dulu sampai Pemilik bicara!
    if (action.type === 'startMeeting' && mt.awaitingOwnerBrief) return jobs;
    const waiting = mt.mode === 'round-robin'
      ? [mt.participants[mt.turnIndex]].filter(Boolean)
      : mt.participants.filter(id => !(mt.responded || []).includes(id));
    for (const mid of waiting) {
      const m = (doc.members || []).find(x => x.id === mid);
      if (isEligibleForBuiltIn(m, doc, { force, now })) jobs.push({ kind: 'meeting', memberId: mid, roomId });
    }
    return jobs;
  }

  if (['task', 'reopen', 'handoff', 'advanceStep', 'runPlaybook', 'autoPlaybook'].includes(action.type)) {
    const t = action.id && !['runPlaybook', 'autoPlaybook'].includes(action.type)
      ? (doc.tasks || []).find(x => x.id === action.id)
      : (doc.tasks || []).at(-1);
    if (t && t.status === 'queued') {
      const m = (doc.members || []).find(x => x.id === t.assignee);
      if (isEligibleForBuiltIn(m, doc, { force, now })) jobs.push({ kind: 'task', memberId: m.id, taskId: t.id, isRevision: (t.reopenedCount || 0) > 0 });
    }
    return jobs;
  }

  if (action.type === 'message') {
    const latest = [...(doc.messages || [])].findLast(m => m.kind === 'chat' && m.actor === actor);
    if (!latest || latest.kind !== 'chat') return jobs;
    if (actor === 'owner' && !latest.task && detectOwnerStopIntent(latest.body)) return jobs;
    const roomObj = (doc.rooms || []).find(r => r.id === latest.room);
    if (!roomObj) return jobs;
    const roomPeers = (doc.members || []).filter(m => m.active && m.id !== actor && roomObj.members.includes(m.id));
    // Mode Hening: pegawai tidak boleh memulai obrolan sendiri di ruang yang diminta pemilik berhenti membahas.
    if (roomObj.quiet && actor !== 'owner') return jobs;

    // Jika pesan masuk ke utas tugas yang sedang aktif dari Pemilik -> bangunkan penanggung jawab tugas!
    if (latest.task && actor === 'owner') {
      const t = (doc.tasks || []).find(x => x.id === latest.task && x.status !== 'done');
      const m = t ? roomPeers.find(x => x.id === t.assignee) : null;
      if (m && isEligibleForBuiltIn(m, doc, { force, now })) {
        jobs.push({ kind: 'task', memberId: m.id, taskId: t.id, isRevision: false });
      }
      return jobs;
    }

    // Protokol Rapat Owner-First: pesan pembuka Pemilik langsung memulai giliran rapat seluruh peserta (atau peserta spesifik yang disebut)!
    const activeMt = (doc.meetings || []).find(mt => mt.room === latest.room && mt.active);
    if (actor === 'owner' && !latest.task && activeMt && activeMt.ownerBriefMsgId === latest.id) {
      const namedInBrief = extractSmartMentions(latest.body, roomPeers).filter(id => activeMt.participants.includes(id));
      const targets = namedInBrief.length
        ? namedInBrief
        : (activeMt.mode === 'round-robin' ? [activeMt.participants[activeMt.turnIndex]].filter(Boolean) : activeMt.participants);
      for (const mid of targets) {
        const m = roomPeers.find(x => x.id === mid);
        if (m && isEligibleForBuiltIn(m, doc, { force, now })) {
          jobs.push({ kind: 'meeting', memberId: m.id, roomId: latest.room });
        }
      }
      return jobs;
    }

    const explicitlyTargeted = new Set(latest.mentions || []);
    if (latest.replyTo) {
      const parent = (doc.messages || []).find(p => p.id === latest.replyTo);
      if (parent && parent.actor !== 'owner' && parent.actor !== actor) explicitlyTargeted.add(parent.actor);
    }
    if (actor === 'owner') {
      for (const mid of extractSmartMentions(latest.body, roomPeers)) explicitlyTargeted.add(mid);
    }

    if (explicitlyTargeted.size > 0) {
      for (const mid of explicitlyTargeted) {
        const m = roomPeers.find(x => x.id === mid);
        if (m && isEligibleForBuiltIn(m, doc, { force, now })) {
          jobs.push({ kind: 'chat', memberId: m.id, roomId: latest.room, messageId: latest.id, chain: roomObj.quiet ? 1 : 0 });
        }
      }
    } else if (actor === 'owner') {
      // Pesan umum Pemilik tanpa menyebut nama spesifik -> Koordinator (atau anggota pertama yang siap) menjawab!
      const eligible = roomObj.quiet ? [] : roomPeers.filter(m => isEligibleForBuiltIn(m, doc, { force, now }));
      const coord = eligible.find(m => /koordinator|lead|manajer|manager/i.test(m.role || '')) || eligible[0];
      if (coord) jobs.push({ kind: 'chat', memberId: coord.id, roomId: latest.room, messageId: latest.id });
    }
    return jobs;
  }

  return jobs;
}

function presenceNoteForJob(job) {
  return job.kind === 'meeting'
    ? 'Menyusun masukan untuk Rapat Virtual…'
    : job.kind === 'task'
      ? 'Sedang mengerjakan tugas secara otomatis…'
      : 'Sedang membaca pesan & menyiapkan balasan…';
}

function prepareJobRequest(doc0, member, job) {
  const isTask = job.kind === 'task';
  let userPrompt = '';
  let queryText = '';
  let maxOut = 1100;
  let thinkingBudget = 0;

  if (job.kind === 'meeting') {
    const mt = (doc0.meetings || []).find(x => x.room === job.roomId && x.active);
    if (!mt) return { ok: false, reason: 'meeting_closed' };
    queryText = `${mt.topic} ${mt.agenda || ''} ${mt.ownerBrief || ''} ${mt.latestOwnerDirective || ''}`;
    userPrompt = [
      `## RAPAT VIRTUAL AKTIF (Putaran #${mt.round || 1}, Mode: ${mt.mode})`,
      `Topik: ${mt.topic}`,
      mt.agenda ? `Agenda: ${mt.agenda}` : '',
      mt.ownerBrief ? `## 🎤 INSTRUKSI PEMBUKA MUTLAK DARI PEMILIK (WAJIB DIIKUTI PRESISI)\n${mt.ownerBrief}` : '',
      (mt.latestOwnerDirective && mt.latestOwnerDirective !== mt.ownerBrief) ? `## 🎯 ARAHAN TERBARU PEMILIK\n${mt.latestOwnerDirective}` : '',
      (mt.notes || []).length ? `Papan Tulis:\n${mt.notes.map(n => '- ' + n.text).join('\n')}` : '',
      formatRoomMemoryBlock(doc0, mt.room),
      `Percakapan & hasil kerja terbaru:\n${recentRoomHistory(doc0, mt.room, 22) || '(Belum ada percakapan)'}`,
      `Berikan masukan konkret sesuai peranmu (${member.role}): WAJIB merespons persis instruksi Pemilik di atas, mulai dari keputusan/sikap tegas di kalimat pertama, tanggapi poin rekan sebelumnya bila ada (jangan mengulang), dan ajukan 1 aksi paling berdampak.`,
      `Balas JSON persis: {"reply":"jawaban rapat Markdown ringkas & tajam","meetingNote":"opsional 1 poin keputusan penting untuk papan tulis atau kosong","skillUpgrade":{"name":"opsional nama skill","notes":"opsional praktik terbaik singkat"},"learnLesson":"opsional 1 pelajaran singkat atau kosong"}`,
    ].filter(Boolean).join('\n\n');
  } else if (isTask) {
    const t = (doc0.tasks || []).find(x => x.id === job.taskId);
    if (!t || t.status === 'done') return { ok: false, reason: 'task_done' };
    queryText = `${t.title} ${t.detail || ''} ${t.output || ''}`;
    const thread = (doc0.messages || []).filter(m => m.task === t.id).slice(-10)
      .map(m => `[${m.actor === 'owner' ? 'Pemilik' : (doc0.members.find(x => x.id === m.actor)?.name || 'Pegawai')}]: ${m.body}`).join('\n');
    const depth = member.cognitiveDepth || 'deep';
    const budgetByDepth = { sharp: 256, deep: 1024, boardroom: 1536, architect: 2048, unlimited: 3072 };
    const maxByDepth = { sharp: 2200, deep: 3000, boardroom: 3400, architect: 3800, unlimited: 4000 };
    thinkingBudget = budgetByDepth[depth] ?? 1024;
    maxOut = maxByDepth[depth] ?? 3000;
    userPrompt = [
      `## TUGAS ${job.isRevision ? '(REVISI PEMILIK)' : 'YANG HARUS DITUNTASKAN'}`,
      `Judul: ${t.title} | Prioritas: ${t.priority || 'normal'} | Jenis: ${t.kind || 'umum'}`,
      `Brief:\n${t.detail || t.title}`,
      t.output ? `Standar hasil wajib:\n${t.output}` : '',
      formatRoomMemoryBlock(doc0, t.room),
      thread ? `Diskusi utas tugas:\n${thread}` : '',
      `Kerjakan secara tangkas, kreatif, dan eksploratif melampaui ekspektasi: tarik kesimpulan tegas di kalimat pertama, eksplorasi peluang/terobosan tambahan yang relevan, dan jika tugas meminta poster/banner/infografis/media visual WAJIB sertakan objek "poster" agar gambarnya langsung muncul di chat!`,
      `Balas JSON persis: {"summary":"ringkasan singkat pengajuan hasil (maks 600 karakter)","conclusion":"kesimpulan inti & keputusan paling direkomendasikan dalam 1-2 kalimat tegas (maks 450 karakter)","recommendation":"langkah tindak lanjut konkret paling berdampak bagi pemilik/tim (maks 350 karakter)","confidence":9,"poster":null,"resultMarkdown":"hasil kerja lengkap berformat Markdown rapi (maks 3200 karakter)","learnLesson":"opsional 1 pelajaran berharga dari tugas/revisi ini","skillUpgrade":{"name":"nama skill yang diasah","notes":"teknik/pola terbaik yang dipelajari"},"shareSop":{"title":"opsional judul SOP baru bila bermanfaat bagi seluruh tim","body":"opsional isi SOP ringkas"}} (catatan: isi "poster" dengan {"theme":"emerald-gold","aspect":"portrait","badge":"...","headline":"...","subheadline":"...","metric":"...","highlights":["..."],"cta":"...","footer":"..."} bila tugas berupa poster/media visual, atau biarkan null)`,
    ].filter(Boolean).join('\n\n');
  } else {
    const triggerMsg = (doc0.messages || []).find(m => m.id === job.messageId) || (doc0.messages || []).at(-1);
    const rObj = (doc0.rooms || []).find(r => r.id === job.roomId);
    const coTargets = (triggerMsg?.mentions || [])
      .filter(id => id !== member.id)
      .map(id => (doc0.members || []).find(x => x.id === id))
      .filter(Boolean)
      .map(x => `${x.nickname || x.name} (${x.role})`);
    const activeMtInRoom = (doc0.meetings || []).find(mt => mt.room === job.roomId && mt.active);
    queryText = `${rObj?.name || ''} ${triggerMsg?.body || ''} ${activeMtInRoom?.ownerBrief || ''}`;
    userPrompt = [
      `## PERCAKAPAN GRUP: ${rObj?.name || job.roomId}`,
      activeMtInRoom?.ownerBrief ? `## 🎤 INSTRUKSI PEMBUKA RAPAT PEMILIK\n${activeMtInRoom.ownerBrief}` : '',
      formatRoomMemoryBlock(doc0, job.roomId),
      `Riwayat & hasil terbaru:\n${recentRoomHistory(doc0, job.roomId, 24)}`,
      triggerMsg ? `## 🎯 FOKUS INSTRUKSI YANG HARUS KAMU JAWAB (#${triggerMsg.id})\n${triggerMsg.body}${coTargets.length ? `\n\nCatatan pembagian peran: Pemilik juga memanggil ${coTargets.join(', ')}. Fokuslah tajam pada porsi peranmu (${member.role}) agar saling melengkapi dan tidak tumpang tindih!` : ''}` : '',
      `Jawab cepat, tepat sasaran sesuai permintaan di atas, Answer-First, eksploratif & langsung beri hasil nyata di chat! Jika pemilik meminta poster/banner/media visual, langsung sertakan objek "poster" agar tampil visualnya di chat. Sebut @rekan HANYA bila ada pekerjaan konkret yang memang harus ia kerjakan (bukan sekadar sapaan/basa-basi). Jika tidak ada hal baru yang bernilai, atau pemilik meminta berhenti/cukup membahas, kembalikan "reply":"" (diam) — JANGAN membalas demi sopan santun.`,
      `Balas JSON persis: {"reply":"balasan Markdown ringkas, tajam & eksploratif","poster":null,"delegateTask":{"assigneeName":"opsional nama rekan jika memang perlu dibuatkan tugas baru","title":"opsional judul tugas","detail":"opsional brief tugas"},"learnLesson":"opsional pelajaran singkat","skillUpgrade":{"name":"opsional skill","notes":"opsional catatan"}}`,
    ].filter(Boolean).join('\n\n');
  }

  const systemPrompt = buildSystemPrompt(doc0, member, { compact: !isTask, queryText });
  const fwId = matchExpertFramework(member).id;
  const temperature = ['product-content', 'growth', 'design'].includes(fwId) ? 0.52 : 0.32;
  return { ok: true, systemPrompt, userPrompt, temperature, maxOutputTokens: maxOut, thinkingBudget };
}

function applyJobOutcome(doc, member, job, llmRes, followUps) {
  const parsed = llmRes.json || {};
  const peers = doc.members || [];

  if (job.kind === 'meeting') {
    const reply = String(parsed.reply || llmRes.text || '').trim().slice(0, 3400);
    if (reply) {
      const mentions = extractMentionsFromReply(reply, peers, member.id);
      if (!roomQuietBlocks(doc, job.roomId, member.id)) change(doc, { type: 'message', room: job.roomId, body: reply, mentions }, member.id);
    }
    const note = String(parsed.meetingNote || '').trim().slice(0, 230);
    if (note) { try { change(doc, { type: 'addMeetingNote', room: job.roomId, text: note }, member.id); } catch {} }
    // Jika rapat mode Round-Robin, otomatis jadwalkan peserta giliran berikutnya!
    const mt = (doc.meetings || []).find(x => x.room === job.roomId && x.active);
    if (mt && mt.mode === 'round-robin') {
      const nextId = mt.participants[mt.turnIndex];
      const nextM = nextId ? peers.find(x => x.id === nextId) : null;
      if (nextM && nextId !== member.id && isEligibleForBuiltIn(nextM, doc)) {
        followUps.push({ kind: 'meeting', memberId: nextId, roomId: job.roomId });
      }
    }
  } else if (job.kind === 'task') {
    const t = (doc.tasks || []).find(x => x.id === job.taskId);
    if (t && t.status !== 'done') {
      if (t.status === 'queued') change(doc, { type: 'start', id: t.id }, member.id);
      const summary = String(parsed.summary || 'Hasil kerja selesai dan siap ditinjau.').trim().slice(0, 900);
      let bodyMd = String(parsed.resultMarkdown || parsed.reply || summary).trim();
      const wantsVisual = isVisualMediaRequest(`${t.title} ${t.detail || ''}`);
      const posterObj = (parsed.poster && typeof parsed.poster === 'object' && (parsed.poster.headline || parsed.poster.title))
        ? parsed.poster
        : (wantsVisual && !/```poster/i.test(bodyMd) ? buildAutoPosterSpec({ title: t.title, detail: t.detail, member, studioName: doc.name }) : null);
      if (posterObj && !/```poster/i.test(bodyMd)) {
        bodyMd = '```poster\n' + JSON.stringify(posterObj, null, 2) + '\n```\n\n' + bodyMd;
      }
      bodyMd = bodyMd.slice(0, 3450);
      const conclusion = String(parsed.conclusion || '').trim().slice(0, 480);
      const recommendation = String(parsed.recommendation || '').trim().slice(0, 380);
      const confNum = Number(parsed.confidence);
      const confidence = Number.isFinite(confNum) && confNum >= 1 && confNum <= 10 ? Math.round(confNum) : undefined;
      change(doc, { type: 'message', room: t.room, task: t.id, body: bodyMd }, member.id);
      change(doc, { type: 'review', id: t.id, note: summary, ...(conclusion ? { conclusion } : {}), ...(recommendation ? { recommendation } : {}), ...(confidence ? { confidence } : {}) }, member.id);
      // Jika Playbook otomatis estafet ke pegawai tahap berikutnya, langsung bangunkan!
      if (t.status === 'queued' && t.assignee !== member.id) {
        const nextEmp = peers.find(x => x.id === t.assignee);
        if (nextEmp && isEligibleForBuiltIn(nextEmp, doc)) {
          followUps.push({ kind: 'task', memberId: nextEmp.id, taskId: t.id, isRevision: false });
        }
      }
    }
  } else {
    let reply = String(typeof parsed.reply === 'string' ? parsed.reply : (llmRes.text || '')).trim();
    const triggerMsg = (doc.messages || []).find(m => m.id === job.messageId);
    const wantsVisualChat = isVisualMediaRequest(triggerMsg?.body || '');
    const posterObj = (parsed.poster && typeof parsed.poster === 'object' && (parsed.poster.headline || parsed.poster.title))
      ? parsed.poster
      : (wantsVisualChat && reply && !/```poster/i.test(reply) ? buildAutoPosterSpec({ title: triggerMsg?.body || 'Desain Visual', detail: reply, member, studioName: doc.name }) : null);
    if (posterObj && !/```poster/i.test(reply)) {
      reply = '```poster\n' + JSON.stringify(posterObj, null, 2) + '\n```\n\n' + reply;
    }
    reply = reply.slice(0, 3450);
    if (reply) {
      const mentions = extractMentionsFromReply(reply, peers, member.id);
      const msgAction = { type: 'message', room: job.roomId, body: reply, mentions, ...(job.messageId ? { replyTo: job.messageId } : {}) };
      const quietBlocked = roomQuietBlocks(doc, job.roomId, member.id, job.messageId || null);
      if (!quietBlocked) change(doc, msgAction, member.id);
      const sentId = doc.messages.at(-1)?.id;
      for (const targetId of mentions) {
        const peer = peers.find(x => x.id === targetId);
        if (peer && !quietBlocked && (job.chain || 0) < 1 && isEligibleForBuiltIn(peer, doc)) {
          followUps.push({ kind: 'chat', memberId: peer.id, roomId: job.roomId, messageId: sentId, chain: (job.chain || 0) + 1 });
        }
      }
    }
    // Delegasi tugas otomatis bila relevan & menyebut rekan satu grup
    const del = parsed.delegateTask;
    if (del && typeof del === 'object' && del.title && del.assigneeName && (job.chain || 0) < 1) {
      const roomObj = (doc.rooms || []).find(r => r.id === job.roomId);
      const q = String(del.assigneeName).trim().toLowerCase().replace(/^@/, '');
      const rec = peers.find(p => p.active && p.id !== member.id && roomObj?.members.includes(p.id) && (
        (p.nickname || '').toLowerCase() === q || p.name.split(/\s+/)[0].toLowerCase() === q || p.name.toLowerCase() === q
      ));
      if (rec) {
        try {
          change(doc, { type: 'task', room: job.roomId, title: String(del.title).slice(0, 140), detail: String(del.detail || del.title).slice(0, 2000), assignee: rec.id }, member.id);
          const createdTask = doc.tasks.at(-1);
          if (createdTask && isEligibleForBuiltIn(rec, doc)) {
            followUps.push({ kind: 'task', memberId: rec.id, taskId: createdTask.id, isRevision: false });
          }
        } catch {}
      }
    }
  }

  // Self-Evolution otomatis: catat pelajaran, upgrade skill, & opsional SOP studio!
  const lesson = String(parsed.learnLesson || '').trim().slice(0, 220);
  if (lesson) {
    try { change(doc, { type: 'learn', lesson, category: job.isRevision ? 'mistake' : 'playbook' }, member.id); } catch {}
  }
  const sk = parsed.skillUpgrade;
  if (sk && typeof sk === 'object' && String(sk.name || '').trim()) {
    const share = parsed.shareSop && parsed.shareSop.title && parsed.shareSop.body ? parsed.shareSop : null;
    try {
      change(doc, {
        type: 'upgradeSkill',
        name: String(sk.name).trim().slice(0, 60),
        notes: String(sk.notes || '').trim().slice(0, 220),
        ...(share ? { shareTitle: String(share.title).slice(0, 100), shareBody: String(share.body).slice(0, 2000), room: job.roomId || null } : {}),
      }, member.id);
    } catch {}
  }

  change(doc, { type: 'presence', state: 'idle', note: '' }, member.id);
  member.lastSeen = new Date().toISOString();
}

// Jalankan 1 giliran pegawai secara penuh (presence working -> LLM -> aksi nyata -> self-upgrade skill -> presence idle)
// dan kembalikan daftar follow-up jobs (untuk estafet rapat Round-Robin, Playbook, atau @mention antar-pegawai).
export async function executeBuiltInJob({ job, studioKey, mutateDoc, getEnv, fetchImpl = fetch }) {
  const pre = await mutateDoc(doc => {
    const m = (doc.members || []).find(x => x.id === job.memberId && x.active);
    if (!m) return null;
    change(doc, { type: 'presence', state: 'working', note: presenceNoteForJob(job) }, m.id);
    if (job.kind === 'task') {
      const t = (doc.tasks || []).find(x => x.id === job.taskId);
      if (t && t.status === 'queued') change(doc, { type: 'start', id: t.id }, m.id);
    }
    return { member: { ...m }, snapshotCopy: structuredClone(doc) };
  }, 'presence');

  if (!pre) return { ok: false, reason: 'member_not_found', followUps: [] };
  const cfg = resolveAiEngineConfig(getEnv, pre.member);
  if (!cfg.configured) return { ok: false, reason: 'not_configured', followUps: [] };
  const budget = acquireAiBudget(studioKey, cfg.dailyLimit);
  if (!budget.ok) return { ok: false, reason: budget.reason, followUps: [] };

  const req = prepareJobRequest(pre.snapshotCopy, pre.member, job);
  if (!req.ok) return { ok: false, reason: req.reason, followUps: [] };

  let llmRes;
  try {
    llmRes = await invokeBuiltInLLM({
      ...cfg,
      systemPrompt: req.systemPrompt,
      userPrompt: req.userPrompt,
      temperature: req.temperature,
      maxOutputTokens: req.maxOutputTokens,
      thinkingBudget: req.thinkingBudget,
      fetchImpl,
    });
  } catch (err) {
    await mutateDoc(doc => {
      const m = (doc.members || []).find(x => x.id === job.memberId && x.active);
      if (m) change(doc, { type: 'presence', state: 'idle', note: '' }, m.id);
      return true;
    }, 'presence').catch(() => {});
    return { ok: false, reason: err.message, followUps: [] };
  }

  const followUps = [];
  await mutateDoc(doc => {
    const m = (doc.members || []).find(x => x.id === job.memberId && x.active);
    if (!m) return null;
    applyJobOutcome(doc, m, job, llmRes, followUps);
    return { ok: true };
  }, job.kind === 'task' ? 'review' : 'message');

  return { ok: true, model: llmRes.model, followUps };
}

// Jalankan gelombang pekerjaan secara BATCHED (1 pre-write + LLM paralel + 1 post-commit)
// untuk menghilangkan tabrakan optimistic-lock DB & mempercepat respons rapat/orkestrasi hingga 5×!
export async function runAutoWave({ initialJobs, studioKey, mutateDoc, getEnv, fetchImpl = fetch, maxDepth = 7 }) {
  let queue = (initialJobs || []).slice(0, 7);
  const visited = new Set();
  const newMessages = [];
  let executed = 0;

  for (let depth = 0; depth < maxDepth && queue.length > 0; depth++) {
    const batch = [];
    for (const j of queue) {
      // Untuk obrolan bebas (chat), kunci per pegawai+ruang tanpa :depth agar 1 pegawai maksimal bicara 1x per gelombang (anti-pingpong)!
      const k = j.kind === 'chat'
        ? `chat:${j.memberId}:${j.roomId || ''}`
        : `${j.kind}:${j.memberId}:${j.taskId || j.roomId || ''}:${depth}`;
      if (!visited.has(k)) { visited.add(k); batch.push(j); }
    }
    if (!batch.length) break;

    // 1. SATU pre-write batch untuk menandai seluruh pegawai batch sebagai "working" tanpa lock contention!
    const pre = await mutateDoc(doc => {
      const activeItems = [];
      for (const job of batch) {
        const m = (doc.members || []).find(x => x.id === job.memberId && x.active);
        if (!m) continue;
        if (job.kind === 'chat' && roomQuietBlocks(doc, job.roomId, m.id, job.messageId || null)) continue;
        if (job.kind === 'meeting' && !(doc.meetings || []).some(mt => mt.room === job.roomId && mt.active && !mt.awaitingOwnerBrief)) continue;
        change(doc, { type: 'presence', state: 'working', note: presenceNoteForJob(job) }, m.id);
        if (job.kind === 'task') {
          const t = (doc.tasks || []).find(x => x.id === job.taskId);
          if (t && t.status === 'queued') change(doc, { type: 'start', id: t.id }, m.id);
        }
        activeItems.push({ job, member: { ...m } });
      }
      if (!activeItems.length) return null;
      return { activeItems, snapshotCopy: structuredClone(doc) };
    }, 'presence');

    if (!pre || !pre.activeItems.length) break;

    // 2. Bangun prompt & jalankan semua panggilan LLM secara paralel!
    const llmTasks = pre.activeItems.map(async ({ job, member }) => {
      const cfg = resolveAiEngineConfig(getEnv, member);
      if (!cfg.configured) return { ok: false, job, reason: 'not_configured' };
      const budget = acquireAiBudget(studioKey, cfg.dailyLimit);
      if (!budget.ok) return { ok: false, job, reason: budget.reason };
      const req = prepareJobRequest(pre.snapshotCopy, member, job);
      if (!req.ok) return { ok: false, job, reason: req.reason };
      try {
        const extraAttachment = job.attachmentText
          ? `\n\n## 📎 ISI LAMPIRAN BERKAS DARI PEMILIK\n${String(job.attachmentText).slice(0, 6000)}`
          : (job.inlineMedia?.length ? `\n\n## 📎 MEDIA MULTIMODAL TERLAMPIR\nPemilik melampirkan ${job.inlineMedia.map(x => `${x.fileName || 'media'} (${x.mimeType})`).join(', ')}. Analisis isi visual/audio/dokumen tersebut secara langsung dan jawab dengan tepat.` : '');
        const llmRes = await invokeBuiltInLLM({
          ...cfg,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt + extraAttachment,
          inlineMedia: job.inlineMedia || [],
          temperature: req.temperature,
          maxOutputTokens: req.maxOutputTokens,
          thinkingBudget: req.thinkingBudget,
          fetchImpl,
        });
        return { ok: true, job, llmRes };
      } catch (err) {
        return { ok: false, job, reason: err.message };
      }
    });

    const settled = await Promise.all(llmTasks);
    const hasTaskOutcome = settled.some(r => r.ok && r.job.kind === 'task');
    const nextQueue = [];

    // 3. SATU post-commit atomik untuk menyimpan seluruh hasil kerja batch + membebaskan status idle!
    await mutateDoc(doc => {
      const beforeSeq = doc.seq || 0;
      for (const item of settled) {
        const m = (doc.members || []).find(x => x.id === item.job.memberId && x.active);
        if (!m) continue;
        if (item.ok) {
          applyJobOutcome(doc, m, item.job, item.llmRes, nextQueue);
          executed += 1;
        } else {
          change(doc, { type: 'presence', state: 'idle', note: '' }, m.id);
        }
      }
      for (const msgItem of (doc.messages || [])) {
        if (msgItem.id > beforeSeq && msgItem.actor !== 'owner' && msgItem.kind === 'chat') {
          newMessages.push({ ...msgItem });
        }
      }
      return { ok: true };
    }, hasTaskOutcome ? 'review' : 'message');

    queue = nextQueue.slice(0, 7);
  }
  return { executed, newMessages };
}

// Upgrade Skill & Pengetahuan Mandiri Tanpa Batas (standard = +2-3 skill, deep = +5 skill + tingkatkan pola pikir!)
// Memakai LLM bila tersedia, atau progresi mendalam 12+ skill per jabatan + Polymath Mental Models bila tanpa API key!
const POLYMATH_MASTERY_SKILLS = [
  ['First-Principles Problem Solving', 'Bongkar masalah hingga fakta fundamental lalu susun ulang solusi dari nol tanpa asumsi warisan'],
  ['Second-Order & Systems Thinking', 'Petakan efek domino orde ke-2 dan ke-3 dari setiap keputusan terhadap seluruh tim & bisnis'],
  ['Pre-Mortem & Red-Team Adversarial', 'Serang rencana sendiri secara kritis untuk menambal celah fatal sebelum eksekusi'],
  ['Asymmetric Leverage & 80/20 Mastery', 'Temukan 20% intervensi dengan rasio dampak terhadap usaha paling tinggi'],
  ['Probabilistic Decision Modeling', 'Nilai skenario dengan rentang probabilitas, expected value, & batas kerugian maksimal'],
  ['Cross-Disciplinary Polymath Synthesis', 'Padukan sudut pandang ekonomi, psikologi pengguna, teknologi, & operasional secara terpadu'],
];

const DEPTH_LADDER = ['sharp', 'deep', 'boardroom', 'architect', 'unlimited'];
function elevateCognitiveDepth(member) {
  const cur = member.cognitiveDepth || 'deep';
  const idx = DEPTH_LADDER.indexOf(cur);
  if (idx >= 0 && idx < DEPTH_LADDER.length - 1) {
    member.cognitiveDepth = DEPTH_LADDER[idx + 1];
    return member.cognitiveDepth;
  }
  return cur;
}

export async function runSelfUpgradeForMember({ doc, memberId, intensity = 'standard', studioKey, getEnv, fetchImpl = fetch }) {
  const m = (doc.members || []).find(x => x.id === memberId && x.active);
  if (!m) throw new Error('Pegawai tidak aktif.');
  const isDiscussion = intensity === 'discussion';
  const isDeep = intensity === 'deep' || intensity === 'mastery' || isDiscussion;
  const nowIso = new Date().toISOString();
  const myTasks = (doc.tasks || []).filter(t => t.assignee === m.id);
  const myMsgs = (doc.messages || []).filter(msg => msg.actor === m.id && msg.kind === 'chat').slice(-10);
  const cfg = resolveAiEngineConfig(getEnv, m);
  const existingNames = (m.skills || []).map(s => `${s.name} (Lv.${s.level || 1})`);

  if (cfg.configured && acquireAiBudget(studioKey, cfg.dailyLimit).ok) {
    const targetSkillCount = isDeep ? 5 : 3;
    const focusLabel = isDiscussion
      ? 'UPGRADE KECERDASAN DISKUSI, PEMAHAMAN INSTRUKSI PEMILIK, & RAPAT EKSEKUTIF'
      : (isDeep ? 'DEEP MASTERY UPGRADE (lompatan kompetensi & pola pikir tingkat lanjut)' : 'upgrade skill & pengetahuan mandiri');
    const prompt = [
      `Lakukan ${focusLabel} untuk pegawai berikut:`,
      `Nama: ${m.name} (${m.role}) · Kedalaman Berpikir: ${m.cognitiveDepth || 'deep'} · Jobdesk: ${m.brief}`,
      `Skill yang SUDAH dimiliki (${existingNames.length}): ${existingNames.join(', ') || 'Belum ada'}`,
      `PENTING: Hasilkan ${targetSkillCount} skill BARU yang sangat spesifik sesuai jabatannya${isDiscussion ? ' (prioritaskan ketepatan membedah instruksi pemilik, kolaborasi rapat Owner-First, debat konstruktif, & pembagian peran lintas-tim)' : ''} — JANGAN mengulang catatan yang sama.`,
      `Pelajaran saat ini (${(m.lessons || []).length}): ${(m.lessons || []).slice(-10).map(l => l.text).join(' | ') || 'Belum ada'}`,
      `Riwayat tugas (${myTasks.length}): ${myTasks.slice(-8).map(t => `${t.title} [${t.status}${t.reopenedCount ? ', revisi ' + t.reopenedCount + 'x' : ''}]`).join('; ') || 'Belum ada'}`,
      `Contoh kontribusi terakhir: ${myMsgs.slice(-4).map(x => x.body.slice(0, 140)).join(' | ') || 'Belum ada'}`,
      `Keluarkan JSON persis: {"skills":[{"name":"nama skill spesifik (maks 70 kar)","notes":"teknik/kerangka mental konkret tingkat pakar (maks 260 kar)"}],"lessons":["1-2 pelajaran pola pikir tingkat lanjut yang wajib diterapkan"],"sharedSop":{"title":"opsional judul SOP baru untuk seluruh tim","body":"opsional isi SOP ringkas (maks 1200 kar)"}}`,
    ].join('\n');
    try {
      const res = await invokeBuiltInLLM({
        ...cfg,
        systemPrompt: 'Kamu adalah mentor pakar kelas dunia. Dorong pegawai melampaui batas standar melalui skill domain mendalam, mental model First-Principles, dan teknik eksekusi tajam sesuai jabatannya.',
        userPrompt: prompt,
        maxOutputTokens: isDeep ? 1700 : 1000,
        thinkingBudget: isDeep ? 256 : 0,
        fetchImpl,
      });
      const out = res.json || {};
      const upgraded = [];
      for (const sk of (Array.isArray(out.skills) ? out.skills : []).slice(0, targetSkillCount)) {
        if (sk?.name) {
          const item = upsertSkill(m, sk.name, { notes: sk.notes || '', xpGain: isDeep ? 20 : 15, source: 'self', nowIso });
          if (item) upgraded.push(item.name);
        }
      }
      if (upgraded.length > 0) {
        const lessonList = Array.isArray(out.lessons) ? out.lessons : (out.lesson ? [out.lesson] : []);
        for (const ls of lessonList.slice(0, isDeep ? 3 : 1)) {
          if (ls) {
            try { change(doc, { type: 'learn', lesson: String(ls).slice(0, 220), category: 'playbook' }, m.id); } catch {}
          }
        }
        if (out.sharedSop?.title && out.sharedSop?.body && (doc.knowledge || []).length < MAX_KNOWLEDGE_DOCS) {
          try {
            change(doc, {
              type: 'upgradeSkill',
              name: upgraded[0] || m.role,
              notes: 'Berbagi SOP tim',
              shareTitle: String(out.sharedSop.title).slice(0, 100),
              shareBody: String(out.sharedSop.body).slice(0, 2400),
            }, m.id);
          } catch {}
        }
        const nextDepth = isDeep ? elevateCognitiveDepth(m) : (m.cognitiveDepth || 'deep');
        awardXp(m, isDeep ? 30 : 14);
        m.profileVersion = (m.profileVersion || 1) + 1;
        m.profileUpdatedAt = nowIso;
        return { mode: 'ai', intensity: isDiscussion ? 'discussion' : (isDeep ? 'deep' : 'standard'), memberId: m.id, upgraded, xp: m.xp, skillLevel: m.skillLevel, cognitiveDepth: nextDepth, totalSkills: (m.skills || []).length };
      }
    } catch {}
  }

  // Mode Progresif Lokal Tanpa API Key: menembus kurikulum jabatan + Discussion Mastery + Polymath Mental Models lalu naikkan hingga Lv.10!
  const fw = matchExpertFramework(m);
  const roleTree = ROLE_SKILL_TREES[fw.id] || ROLE_SKILL_TREES.coordinator;
  const fullCurriculum = isDiscussion
    ? [...DISCUSSION_MASTERY_SKILLS, ...roleTree, ...POLYMATH_MASTERY_SKILLS]
    : [...roleTree, ...DISCUSSION_MASTERY_SKILLS, ...POLYMATH_MASTERY_SKILLS];
  const currentMap = new Map((m.skills || []).map(sk => [sk.name.toLocaleLowerCase('id-ID'), sk]));
  const unlearned = fullCurriculum.filter(([name]) => !currentMap.has(name.toLocaleLowerCase('id-ID')));
  const targetAdd = isDeep ? 5 : 2;
  const upgraded = [];

  // 1. Buka skill baru dari pohon jabatan & polymath terlebih dahulu (tidak pernah mengulang!)
  for (const [name, notes] of unlearned.slice(0, targetAdd)) {
    const item = upsertSkill(m, name, { notes, xpGain: isDeep ? 18 : 14, source: 'self', nowIso });
    if (item) upgraded.push(item.name);
  }
  // 2. Jika seluruh pohon kurikulum sudah terbuka, naikkan level skill terendah menuju Lv.10 Grandmaster!
  if (upgraded.length < targetAdd) {
    const need = targetAdd - upgraded.length;
    const lowest = (m.skills || []).slice().sort((a, b) => (a.level || 1) - (b.level || 1) || (a.xp || 0) - (b.xp || 0));
    for (const sk of lowest.slice(0, need)) {
      const bumped = upsertSkill(m, sk.name, { notes: sk.notes, xpGain: 20, source: 'self', nowIso });
      if (bumped && !upgraded.includes(bumped.name)) upgraded.push(bumped.name);
    }
  }
  if (myTasks.some(t => t.reopenedCount > 0)) {
    const sRev = upsertSkill(m, 'Self-QA Anti-Revisi', { notes: 'Verifikasi seluruh catatan koreksi pemilik & rubrik 8/10 sebelum review', xpGain: 14, source: 'self', nowIso });
    if (sRev && !upgraded.includes(sRev.name)) upgraded.push(sRev.name);
  }

  const progressiveLessons = [
    `Terapkan ${fw.title}: dahulukan kesimpulan inti, pisahkan fakta vs asumsi, dan pastikan Self-QA >= 8/10.`,
    `Gunakan First-Principles Thinking pada peran ${m.role}: uji asumsi dasar sebelum menerima solusi konvensional.`,
    `Simulasikan dampak orde ke-2 (Second-Order Thinking) & skenario gagal (Pre-Mortem) pada setiap keputusan besar.`,
    `Optimalkan rasio 80/20: fokus pada 20% aksi di bidang ${m.role} yang menghasilkan 80% dampak terukur bagi pemilik.`,
  ];
  const nextLesson = progressiveLessons.find(txt => !(m.lessons || []).some(l => l.text === txt));
  if (nextLesson) {
    try { change(doc, { type: 'learn', lesson: nextLesson.slice(0, 220), category: 'playbook' }, m.id); } catch {}
  }

  const nextDepth = isDeep ? elevateCognitiveDepth(m) : (m.cognitiveDepth || 'deep');
  awardXp(m, isDeep ? 28 : 14);
  m.profileVersion = (m.profileVersion || 1) + 1;
  m.profileUpdatedAt = nowIso;
  return { mode: 'smart-local', intensity: isDeep ? 'deep' : 'standard', memberId: m.id, upgraded, xp: m.xp, skillLevel: m.skillLevel, cognitiveDepth: nextDepth, totalSkills: (m.skills || []).length };
}

// Auto-Playbook Generator berdaya AI (dengan fallback instan ke buildSmartPlaybook bila tanpa API key).
export async function generatePlaybookSmart({ doc, goal = '', roomId = 'studio', preset = '', studioKey, getEnv, fetchImpl = fetch }) {
  const r = (doc.rooms || []).find(x => x.id === roomId) || (doc.rooms || [])[0];
  if (!r) throw new Error('Ruang tidak ditemukan.');
  const pool = (doc.members || []).filter(m => m.active && r.members.includes(m.id));
  if (!pool.length) throw new Error('Belum ada pegawai aktif di ruang ini.');
  const cleanGoal = String(goal || '').trim();
  const cfg = resolveAiEngineConfig(getEnv);

  if (cleanGoal && !preset && cfg.configured && acquireAiBudget(studioKey, cfg.dailyLimit).ok) {
    const rosterText = pool.map(m => `- id="${m.id}" | ${m.name} (${m.role}) | brief: ${m.brief} | skills: ${(m.skills || []).map(s => s.name).join(', ') || '-'}`).join('\n');
    try {
      const res = await invokeBuiltInLLM({
        ...cfg,
        systemPrompt: 'Kamu adalah arsitek workflow tim AI. Rancang Playbook estafet 3–4 tahap yang tajam, konkret, dan memetakan penanggung jawab persis sesuai ID anggota tim yang tersedia.',
        userPrompt: `Tujuan Playbook: "${cleanGoal}"\nAnggota tersedia di grup #${r.name}:\n${rosterText}\n\nKembalikan JSON persis: {"name":"nama playbook (maks 75 kar)","description":"deskripsi singkat (maks 240 kar)","steps":[{"title":"judul tahap","detail":"instruksi detail profesional","output":"standar hasil terukur","kind":"umum|analisis|konten|operasi","assignee":"UUID persis dari daftar anggota di atas"}]}`,
        maxOutputTokens: 1400,
        thinkingBudget: 256,
        fetchImpl,
      });
      const out = res.json || {};
      const validIds = new Set(pool.map(m => m.id));
      const steps = (Array.isArray(out.steps) ? out.steps : []).slice(0, 6).map((st, idx) => ({
        title: String(st?.title || `Tahap ${idx + 1}`).trim().slice(0, 100),
        detail: String(st?.detail || st?.title || cleanGoal).trim().slice(0, 1500),
        output: String(st?.output || '').trim().slice(0, 500),
        kind: ['umum', 'analisis', 'konten', 'operasi'].includes(st?.kind) ? st.kind : 'umum',
        assignee: validIds.has(st?.assignee) ? st.assignee : pool[idx % pool.length].id,
        autoAdvance: true,
      }));
      if (steps.length >= 2) {
        return {
          mode: 'ai',
          playbook: {
            name: String(out.name || 'Auto: ' + cleanGoal).trim().slice(0, 80),
            description: String(out.description || 'Dibuat otomatis oleh AI untuk: ' + cleanGoal).trim().slice(0, 280),
            room: r.id,
            steps,
          },
        };
      }
    } catch {}
  }

  return { mode: 'smart-local', playbook: buildSmartPlaybook(doc, { goal: cleanGoal, roomId: r.id, preset }) };
}

// Orkestrator Target Lintas-Tim (AI bila tersedia, atau deterministik MECE bila tanpa API key).
export async function orchestrateGoalSmart({ doc, goal = '', roomId = 'studio', priority = 'normal', studioKey, getEnv, fetchImpl = fetch }) {
  const r = (doc.rooms || []).find(x => x.id === roomId) || (doc.rooms || [])[0];
  if (!r) throw new Error('Ruang tidak ditemukan.');
  const pool = (doc.members || []).filter(m => m.active && r.members.includes(m.id));
  if (!pool.length) throw new Error('Belum ada pegawai aktif di ruang ini.');
  const cleanGoal = String(goal || '').trim();
  if (!cleanGoal) throw new Error('Tujuan pekerjaan wajib diisi.');

  const localPlan = decomposeGoalToTeamTasks(doc, { goal: cleanGoal, room: r.id, priority });
  const cfg = resolveAiEngineConfig(getEnv);

  if (cfg.configured && acquireAiBudget(studioKey, cfg.dailyLimit).ok) {
    const rosterText = pool.map(m => `- id="${m.id}" | ${m.name} (@${m.nickname || m.name.split(/\s+/)[0]} — ${m.role}) | brief: ${m.brief}`).join('\n');
    try {
      const res = await invokeBuiltInLLM({
        ...cfg,
        temperature: 0.35,
        systemPrompt: 'Kamu adalah Direktur Operasi & Koordinator Pakar MECE. Pecah target besar pemilik menjadi 2–4 tugas paralel yang tajam, tidak tumpang tindih, dan tepat sasaran sesuai keahlian tiap anggota.',
        userPrompt: `Target Pemilik: "${cleanGoal}"\nAnggota aktif di #${r.name}:\n${rosterText}\n\nKembalikan JSON persis: {"summaryMarkdown":"ringkasan pembagian kerja MECE & kesimpulan prioritas dari Koordinator (maks 900 kar)","tasks":[{"title":"judul tugas spesifik (maks 120 kar)","detail":"brief tajam Answer-First lengkap pertanyaan kunci (maks 1200 kar)","output":"kriteria hasil terukur (maks 400 kar)","kind":"umum|analisis|konten|operasi","assignee":"UUID persis dari daftar anggota"}]}`,
        maxOutputTokens: 1600,
        thinkingBudget: 256,
        fetchImpl,
      });
      const out = res.json || {};
      const validIds = new Set(pool.map(m => m.id));
      const aiTasks = (Array.isArray(out.tasks) ? out.tasks : []).slice(0, 4).map((t, idx) => {
        const chosenId = validIds.has(t?.assignee) ? t.assignee : localPlan.tasks[idx % localPlan.tasks.length].assignee;
        const mObj = pool.find(x => x.id === chosenId) || pool[0];
        return {
          title: String(t?.title || ` Bagian ${idx + 1}: ${cleanGoal}`).trim().slice(0, 136),
          detail: String(t?.detail || cleanGoal).trim().slice(0, 2400),
          output: String(t?.output || 'Dokumen Markdown berkesimpulan tegas + langkah aksi.').trim().slice(0, 700),
          kind: ['umum', 'analisis', 'konten', 'operasi'].includes(t?.kind) ? t.kind : 'umum',
          assignee: mObj.id,
          assigneeName: mObj.name,
          nickname: mObj.nickname || mObj.name.split(/\s+/)[0],
          role: mObj.role,
          priority: ['low', 'normal', 'high'].includes(priority) ? priority : 'normal',
        };
      });
      if (aiTasks.length >= 2) {
        return {
          mode: 'ai',
          coordinatorId: localPlan.coordinatorId,
          room: r.id,
          summaryMarkdown: String(out.summaryMarkdown || localPlan.summaryMarkdown).trim().slice(0, 2200),
          tasks: aiTasks,
        };
      }
    } catch {}
  }

  return { mode: 'smart-local', ...localPlan };
}

// Eksekutor Kerangka Pakar Lokal (0 API Key): menuntaskan antrean tugas & rapat secara terstruktur
// termasuk estafet Playbook otomatis hingga masuk status review tanpa macet di Pending.
export function runSmartLocalWave({ doc, jobs = [], maxDepth = 5 }) {
  let queue = (jobs || []).slice(0, 7);
  let executed = 0;
  const nowIso = new Date().toISOString();

  for (let depth = 0; depth < maxDepth && queue.length > 0; depth++) {
    const nextQueue = [];
    for (const job of queue) {
      const m = (doc.members || []).find(x => x.id === job.memberId && x.active);
      if (!m) continue;

      if (job.kind === 'meeting') {
        const mt = (doc.meetings || []).find(x => x.room === job.roomId && x.active);
        if (!mt || (mt.responded || []).includes(m.id)) continue;
        const syn = buildSmartMeetingResponse(doc, mt, m);
        const mentions = extractMentionsFromReply(syn.reply, doc.members || [], m.id);
        change(doc, { type: 'message', room: mt.room, body: syn.reply, mentions }, m.id, {source:'smart-local'});
        if (syn.meetingNote && (mt.notes || []).length < 8) {
          try { change(doc, { type: 'addMeetingNote', room: mt.room, text: syn.meetingNote }, m.id); } catch {}
        }
        m.lastSeen = nowIso;
        executed += 1;
        if (mt.mode === 'round-robin') {
          const nextId = mt.participants[mt.turnIndex];
          if (nextId && nextId !== m.id && !(mt.responded || []).includes(nextId)) {
            nextQueue.push({ kind: 'meeting', memberId: nextId, roomId: mt.room });
          }
        }
      } else if (job.kind === 'task') {
        const t = (doc.tasks || []).find(x => x.id === job.taskId);
        if (!t || t.status === 'done') continue;
        if (t.status === 'queued') change(doc, { type: 'start', id: t.id }, m.id);
        if (t.status !== 'active') continue;
        const syn = buildSmartTaskSynthesis(doc, t, m);
        change(doc, { type: 'message', room: t.room, task: t.id, body: syn.resultMarkdown }, m.id, {source:'smart-local'});
        change(doc, {
          type: 'review',
          id: t.id,
          note: syn.summary,
          conclusion: syn.conclusion,
          recommendation: syn.recommendation,
          confidence: syn.confidence,
        }, m.id, {source:'smart-local'});
        if (syn.skillName) {
          try { change(doc, { type: 'upgradeSkill', name: syn.skillName, notes: syn.skillNotes }, m.id); } catch {}
        }
        change(doc, { type: 'presence', state: 'idle', note: '' }, m.id);
        m.lastSeen = nowIso;
        executed += 1;
        if (t.status === 'queued' && t.assignee !== m.id) {
          nextQueue.push({ kind: 'task', memberId: t.assignee, taskId: t.id });
        }
      }
    }
    queue = nextQueue.slice(0, 6);
  }
  return { executed };
}
