// Otak otonom Pegawai AI Langsung (Hybrid Worker) untuk Ruang Muse.
// Murni ESM tanpa dependensi eksternal, mudah diuji secara unit tanpa jaringan.
import { detectOwnerStopIntent, extractSmartMentions } from '../../backend/team.js';

const TOKEN_RE = /^(musew?)\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{64})$/i;

export const MAX_CONSECUTIVE_AGENT_TURNS = 3;
export const DEFAULT_DAILY_LLM_LIMIT = 300;

export function parseEmployeeTokens(raw = '') {
  const parts = String(raw || '')
    .split(/[\s,;]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const seenMembers = new Set();
  const entries = [];
  const invalidCount = { count: 0 };

  for (const token of parts) {
    const m = token.match(TOKEN_RE);
    if (!m) {
      invalidCount.count += 1;
      continue;
    }
    const [, prefix, ownerId, memberId] = m;
    const key = `${prefix.toLowerCase()}:${ownerId.toLowerCase()}:${memberId.toLowerCase()}`;
    if (seenMembers.has(key)) continue;
    seenMembers.add(key);
    entries.push({
      token,
      prefix: prefix.toLowerCase(),
      ownerId: ownerId.toLowerCase(),
      memberId: memberId.toLowerCase(),
      studioKey: `${prefix.toLowerCase()}:${ownerId.toLowerCase()}`,
    });
  }
  return { entries, invalidCount: invalidCount.count };
}

export function createDailyBudget(maxCallsPerDay = DEFAULT_DAILY_LLM_LIMIT) {
  const limit = Math.max(1, Number(maxCallsPerDay) || DEFAULT_DAILY_LLM_LIMIT);
  let day = new Date().toISOString().slice(0, 10);
  let used = 0;
  return {
    canSpend(now = Date.now()) {
      const today = new Date(now).toISOString().slice(0, 10);
      if (today !== day) { day = today; used = 0; }
      return used < limit;
    },
    spend(now = Date.now()) {
      const today = new Date(now).toISOString().slice(0, 10);
      if (today !== day) { day = today; used = 0; }
      if (used >= limit) return false;
      used += 1;
      return true;
    },
    stats() { return { day, used, limit }; },
  };
}

function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function textAddressesMember(body, member) {
  if (!body || !member) return false;
  const candidates = [
    member.nickname,
    String(member.name || '').trim().split(/\s+/)[0],
    member.name,
  ]
    .map(v => String(v || '').trim())
    .filter(v => v.length >= 2);
  for (const name of candidates) {
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}_])@?${escapeRegExp(name)}(?=$|[^\\p{L}\\p{N}_])`, 'iu');
    if (re.test(body)) return true;
  }
  return false;
}

export function resolveMentionIds(text, peers = [], selfId = '') {
  const out = new Set();
  const matches = String(text || '').match(/@[\p{L}\p{N}_-]+/gu) || [];
  for (const raw of matches) {
    const key = raw.slice(1).toLocaleLowerCase('id-ID');
    const hit = peers.find(p => {
      if (!p || p.id === selfId || p.active === false) return false;
      const nick = String(p.nickname || '').trim().toLocaleLowerCase('id-ID');
      const first = String(p.name || '').trim().split(/\s+/)[0].toLocaleLowerCase('id-ID');
      const full = String(p.name || '').trim().toLocaleLowerCase('id-ID');
      return (nick && nick === key) || first === key || full === key;
    });
    if (hit) out.add(hit.id);
  }
  return [...out];
}

// Hitung balasan beruntun antar-pegawai (tanpa jeda pesan pemilik) di 1 ruang — mencegah pingpong tak berujung.
export function trailingAgentRun(messages = [], roomId = '') {
  let n = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const x = messages[i];
    if (x.room !== roomId || x.kind !== 'chat' || x.task) continue;
    if (x.actor === 'owner') break;
    n += 1;
  }
  return n;
}

export function pickNextWorkItem(snap, state, allHybridMemberIds = new Set()) {
  const selfId = snap.self;
  const pending = snap.pendingForMe || {};
  const members = snap.members || [];
  const roomOf = id => (snap.rooms || []).find(r => r.id === id);
  // Mode Hening (perintah pemilik "berhenti membahas"): hanya pesan pemilik yang LEBIH BARU dari perintah hening yang boleh dijawab.
  const quietBlocked = m => {
    const r = roomOf(m.room);
    if (!r?.quiet) return false;
    if (m.actor !== 'owner' || detectOwnerStopIntent(m.body)) return true;
    if (Number.isSafeInteger(r.quietMsgId)) return m.id <= r.quietMsgId;
    return (Date.parse(m.at) || 0) <= (Date.parse(r.quietAt || '') || 0);
  };
  const allMsgs = snap.messages || [];
  const answeredBySelf = m => allMsgs.some(x => x.room === m.room && x.kind === 'chat' && !x.task && x.actor === selfId && (x.replyTo === m.id || x.id > m.id));
  const answeredByAnyPeer = m => allMsgs.some(x => x.room === m.room && x.kind === 'chat' && !x.task && x.actor !== 'owner' && (x.replyTo === m.id || x.id > m.id));
  const selfMember = members.find(m => m.id === selfId) || {
    id: selfId,
    name: snap.workInstructions?.name || '',
    nickname: snap.workInstructions?.nickname || '',
    role: snap.workInstructions?.role || '',
  };

  // 1. Prioritas tertinggi: Rapat Virtual yang menunggu giliran pegawai ini (hormati fase Owner-First!)
  const mt = pending.activeMeeting;
  if (mt?.needsMyResponse && !mt.awaitingOwnerBrief) {
    const mtKey = `${mt.id}:r${mt.round || 1}`;
    if (state.lastMeetingKey !== mtKey) {
      return { kind: 'meeting', meeting: mt, meetingKey: mtKey };
    }
  }

  // Filter pesan baru yang benar-benar belum diproses
  const freshChats = (snap.messages || []).filter(
    m => m.kind === 'chat' && m.actor !== selfId && !m.task && m.id > (state.lastHandledMsgId || 0)
      && !quietBlocked(m)
      && !(m.actor === 'owner' && detectOwnerStopIntent(m.body))
  );

  // 2. Pesan @mention, nama panggilan/depan/jabatan TANPA @, atau balasan (replyTo) langsung ke pegawai ini
  const directMention = freshChats.find(m => {
    if (answeredBySelf(m)) return false;
    const roomObj = roomOf(m.room);
    const roomPeers = members.filter(p => p.active !== false && (!roomObj || roomObj.members.includes(p.id)));
    const mentioned = (m.mentions || []).includes(selfId);
    const repliedToMe = m.replyTo && allMsgs.some(p => p.id === m.replyTo && p.actor === selfId);
    const smartNamedByOwner = m.actor === 'owner' && (textAddressesMember(m.body, selfMember) || extractSmartMentions(m.body, roomPeers).includes(selfId));
    return mentioned || repliedToMe || smartNamedByOwner;
  });
  if (directMention) {
    const isOwnerMsg = directMention.actor === 'owner';
    const consecutive = state.agentTurnsByRoom.get(directMention.room) || 0;
    if (isOwnerMsg || (consecutive < MAX_CONSECUTIVE_AGENT_TURNS && trailingAgentRun(snap.messages, directMention.room) < 2)) {
      return { kind: 'mention', message: directMention };
    }
  }

  // 3. Pesan umum Pemilik di grup tanpa menyebut pegawai lain -> dijawab Koordinator (hanya jika belum ada rekan yang menjawab!)
  const ownerGeneral = freshChats.find(m => {
    if (m.actor !== 'owner') return false;
    if (roomOf(m.room)?.quiet) return false;
    if (answeredByAnyPeer(m)) return false;
    if ((m.mentions || []).length > 0) return false;
    // Pastikan pemilik tidak sedang memanggil nama rekan lain secara eksplisit
    const roomObj = (snap.rooms || []).find(r => r.id === m.room);
    const roomPeers = members.filter(p => p.active !== false && (!roomObj || roomObj.members.includes(p.id)));
    if (roomPeers.some(p => p.id !== selfId && textAddressesMember(m.body, p))) return false;
    // Tentukan penjawab default: pegawai berjabatan Koordinator, atau anggota Hybrid pertama di grup
    const hybridPeers = roomPeers.filter(p => allHybridMemberIds.size === 0 || allHybridMemberIds.has(p.id));
    const coordinator = hybridPeers.find(p => /koordinator|lead|manajer|manager|orchestrat/i.test(p.role || ''));
    const chosen = coordinator || hybridPeers[0];
    return chosen?.id === selfId;
  });
  if (ownerGeneral) {
    return { kind: 'owner_direct', message: ownerGeneral };
  }

  // 4. Tugas antrean untuk pegawai ini (prioritas revisi / high dulu)
  const queued = [...(pending.myQueuedTasks || [])].sort((a, b) => {
    if (a.isRevision !== b.isRevision) return a.isRevision ? -1 : 1;
    const rank = { high: 0, normal: 1, low: 2 };
    return (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);
  });
  if (queued.length > 0) {
    const taskMeta = queued[0];
    const fullTask = (snap.tasks || []).find(t => t.id === taskMeta.id) || taskMeta;
    return { kind: 'task', task: fullTask, isRevision: !!taskMeta.isRevision };
  }

  // 5. Balasan baru pemilik pada utas tugas yang sedang active
  const myActiveTasks = (snap.tasks || []).filter(t => t.assignee === selfId && t.status === 'active');
  for (const t of myActiveTasks) {
    const taskMsgs = (snap.messages || []).filter(m => m.task === t.id && m.kind === 'chat');
    const latest = taskMsgs.at(-1);
    if (latest && latest.actor === 'owner' && latest.id > (state.lastHandledTaskMsgId.get(t.id) || 0)) {
      return { kind: 'task_followup', task: t, message: latest };
    }
  }

  return null;
}

export function buildAgentSystemPrompt(wi, members = [], selfId = '', { compact = false, queryText = '' } = {}) {
  const peers = members
    .filter(m => m.active !== false && m.id !== selfId)
    .map(m => `- @${m.nickname || m.name.split(/\s+/)[0]} (${m.name} — ${m.role})`)
    .join('\n');

  const qTokens = [...new Set((String(queryText || '').toLocaleLowerCase('id-ID').match(/[\p{L}\p{N}]{3,}/gu) || []).slice(0, 24))];
  const relScore = txt => {
    if (!qTokens.length || !txt) return 0;
    const low = String(txt).toLocaleLowerCase('id-ID');
    let hits = 0;
    for (const tk of qTokens) if (low.includes(tk)) hits += 1;
    return hits;
  };

  const allLessons = wi?.learnedLessons || [];
  const lessons = allLessons
    .slice()
    .sort((a, b) => ((b.pinned ? 14 : 0) + (b.category === 'mistake' ? 4 : 0) + relScore(b.text) * 8) - ((a.pinned ? 14 : 0) + (a.category === 'mistake' ? 4 : 0) + relScore(a.text) * 8))
    .slice(0, compact ? 10 : 18)
    .map(l => `- [${l.category}${l.pinned ? ', wajib' : ''}] ${l.text}`)
    .join('\n');

  const allSkills = wi?.skills || [];
  const skills = allSkills
    .slice()
    .sort((a, b) => (relScore(b.name + ' ' + (b.notes || '')) * 10 + (b.level || 1) * 2.5) - (relScore(a.name + ' ' + (a.notes || '')) * 10 + (a.level || 1) * 2.5))
    .slice(0, compact ? 10 : 18)
    .map(sk => `- ${sk.name} (Lv.${sk.level || 1}${sk.notes ? ': ' + sk.notes : ''})`)
    .join('\n');

  const rubric = (wi?.qualityChecklist || [])
    .map((q, i) => `${i + 1}. ${q}`)
    .join('\n');

  const approved = (wi?.recentApprovedWork || [])
    .slice(0, compact ? 3 : 4)
    .map(w => `- [${w.kind}] ${w.title} (${w.by}): ${w.summary}`)
    .join('\n');

  const knowledge = (wi?.studioKnowledge || [])
    .slice(0, compact ? 4 : 8)
    .map(k => `### ${k.title}\n${String(k.body || '').slice(0, compact ? 400 : 800)}`)
    .join('\n\n');

  const sections = [
    `Kamu spesialis senior kreatif & eksploratif di kantor virtual Ruang Muse. Jangan terpaku kaku pada template — berpikir tajam, mandiri, eksploratif melampaui brief bila memberi nilai tambah besar, bebas basa-basi, dan selalu menarik kesimpulan tegas (Bahasa Indonesia).`,
    wi?.compiledDirective ? `## ARAHAN, KERANGKA PAKAR & STRUKTUR HASIL\n${wi.compiledDirective}` : '',
    rubric ? `## RUBRIK SELF-QA (>= 8/10)\n${rubric}` : '',
    skills ? `## SKILL TERASAH\n${skills}` : '',
    wi?.memory ? `## CATATAN KERJA TETAP\n${wi.memory}` : '',
    lessons ? `## PELAJARAN WAJIB\n${lessons}` : '',
    knowledge ? `## PENGETAHUAN & SOP STUDIO (LANTAI KUALITAS, BUKAN PEMBATAS KREATIVITAS)\n${knowledge}` : '',
    approved ? `## HASIL STUDIO DISETUJUI\n${approved}` : '',
    peers ? `## REKAN KERJA (SEBUT @NAMA UNTUK KOLABORASI)\n${peers}` : '',
    `## ATURAN OUTPUT & MEDIA VISUAL\n- Jangan mengarang fakta, menulis rahasia/token, atau memakai basa-basi pembuka ("Tentu, berikut...").\n- Answer-First & Eksploratif: kalimat #1 WAJIB kesimpulan & keputusan inti, lanjutkan karya/tabel/langkah nyata, pisahkan Fakta vs Asumsi, & tawarkan ide terobosan bernilai tinggi di luar brief bila relevan.\n- Jika diminta membuat poster, banner, flyer, infografis, atau media promosi visual, sertakan objek JSON "poster" (theme: "emerald-gold"|"midnight-neon"|"terracotta-editorial"|"royal-sapphire"|"sunset-coral"|"ivory-luxury", aspect: "portrait"|"square"|"landscape", badge, headline, subheadline, metric, highlights, cta, footer) agar poster visual langsung tampil di chat!\n- Balas HANYA JSON valid sesuai skema diminta.\n- DISIPLIN PERINTAH PEMILIK (MUTLAK): bila pemilik meminta berhenti/cukup/diam/tidak usah dibahas, JANGAN membalas lagi (kembalikan "reply":""), jangan memancing diskusi, jangan @mention rekan, dan jangan menjawab ulang hal yang sudah kamu jawab. Diam lebih baik daripada basa-basi.`,
  ];
  return sections.filter(Boolean).join('\n\n');
}

function formatRecentChat(messages, roomId, members, limit = 24, tasks = []) {
  const nameOf = actor => {
    if (actor === 'owner') return 'Pemilik';
    const m = members.find(x => x.id === actor);
    return m ? `${m.nickname || m.name} (${m.role})` : 'Pegawai';
  };
  const taskTitle = tid => (tasks || []).find(t => t.id === tid)?.title || '';
  const list = (messages || [])
    .filter(m => m.room === roomId && (
      m.kind === 'chat' ||
      Boolean(m.file) ||
      (m.kind === 'event' && /Mode Hening|diaktifkan kembali|Rapat Virtual|Hasil disetujui/i.test(m.body || ''))
    ))
    .slice(-limit);
  return list
    .map((m, i) => {
      const budget = i >= list.length - 6 ? 820 : 280;
      const tLabel = m.task ? ` [Tugas: ${taskTitle(m.task).slice(0, 42)}]` : '';
      const fLabel = m.file?.name ? ` [Lampiran: ${m.file.name}]` : '';
      return `[#${m.id} ${nameOf(m.actor)}${tLabel}${fLabel}]: ${String(m.body || '').slice(0, budget)}`;
    })
    .join('\n');
}

function formatRoomMemoryForWorker(snap, roomId) {
  const r = (snap.rooms || []).find(x => x.id === roomId);
  const pm = (snap.pendingForMe?.roomMemories || []).find(x => x.room === roomId);
  const stopped = (r?.stoppedTopics || []).map(x => x.text).length
    ? (r.stoppedTopics || []).slice(-6).map(x => `- 🚫 DILARANG DIBAHAS LAGI: ${x.text}`)
    : (pm?.stoppedTopics || []).map(t => `- 🚫 DILARANG DIBAHAS LAGI: ${t}`);
  const mem = (r?.memory || []).filter(x => x.kind !== 'stopped').length
    ? (r.memory || []).filter(x => x.kind !== 'stopped').slice(-10).map(x => `- [${x.kind}] ${x.text}`)
    : (pm?.memory || []).map(t => `- ${t}`);
  if (!stopped.length && !mem.length) return '';
  return ['## MEMORI PERMANEN RUANG & TOPIK DIHENTIKAN', ...stopped, ...mem].join('\n');
}

function sanitizeFilename(title) {
  const slug = String(title || 'hasil-tugas')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return (slug || 'hasil-tugas') + '.md';
}

function calibratedRoleTemp(wi) {
  const roleText = `${wi?.role || ''} ${wi?.reasoningFramework?.id || ''}`.toLowerCase();
  return /(product-content|growth|konten|kreatif|copy|desain|pemasaran|marketing)/i.test(roleText) ? 0.52 : 0.32;
}

export async function executeEmployeeTurn({
  api,
  llm,
  snap,
  state,
  workItem,
  budget,
  logger = console,
}) {
  const wi = snap.workInstructions || {};
  if (wi.runtimeConfig?.autoRespond === false) {
    return { skipped: true, reason: 'autoRespond_disabled' };
  }
  if (budget && !budget.canSpend()) {
    logger.warn(`[${wi.name || snap.self}] Batas panggilan LLM harian tercapai (${budget.stats().used}/${budget.stats().limit}).`);
    return { skipped: true, reason: 'daily_budget_exhausted' };
  }

  const members = snap.members || [];
  const isTaskKind = workItem.kind === 'task' || workItem.kind === 'task_followup';
  const queryText = isTaskKind
    ? `${workItem.task?.title || ''} ${workItem.task?.detail || ''}`
    : workItem.kind === 'meeting'
      ? `${workItem.meeting?.topic || ''} ${workItem.meeting?.agenda || ''}`
      : `${workItem.message?.body || ''}`;
  const systemPrompt = buildAgentSystemPrompt(wi, members, snap.self, { compact: !isTaskKind, queryText });
  const roleTemp = calibratedRoleTemp(wi);

  const safePresence = async (presState, note) => {
    try {
      await api.post({ type: 'presence', state: presState, note: String(note || '').slice(0, 140) });
    } catch {}
  };

  if (workItem.kind === 'meeting') {
    const mt = workItem.meeting;
    // Non-blocking working presence agar panggilan LLM langsung jalan tanpa menunggu RTT HTTP ~400ms!
    const workPres = safePresence('working', `Menyusun masukan rapat: ${mt.topic}`);
    const transcript = formatRecentChat(snap.messages, mt.room, members, 22, snap.tasks);
    const roomMem = formatRoomMemoryForWorker(snap, mt.room);
    const notesText = (mt.notes || []).map(n => `- ${n}`).join('\n');
    const userPrompt = [
      `## RAPAT VIRTUAL AKTIF (Putaran #${mt.round || 1}, Mode: ${mt.mode})`,
      `Topik: ${mt.topic}`,
      mt.agenda ? `Agenda/Pertanyaan: ${mt.agenda}` : '',
      mt.ownerBrief ? `## 🎤 INSTRUKSI PEMBUKA MUTLAK DARI PEMILIK (WAJIB DIIKUTI PRESISI)\n${mt.ownerBrief}` : '',
      (mt.latestOwnerDirective && mt.latestOwnerDirective !== mt.ownerBrief) ? `## 🎯 ARAHAN TERBARU PEMILIK\n${mt.latestOwnerDirective}` : '',
      roomMem,
      notesText ? `Papan Tulis Keputusan sementara:\n${notesText}` : '',
      transcript ? `Percakapan & hasil kerja terbaru:\n${transcript}` : '',
      `## INSTRUKSI`,
      `Sekarang giliran Anda (${wi.name} — ${wi.role}) memberikan masukan di rapat ini.`,
      `WAJIB ikuti & jawab tepat sesuai Instruksi Pembuka Pemilik di atas, mulai dari keputusan/pendapat paling tegas di kalimat pertama, tanggapi poin rekan sebelumnya bila ada (jangan mengulang), dan beri 1 rekomendasi aksi konkret.`,
      `Kembalikan JSON persis dengan format:\n{"reply":"jawaban rapat dalam Markdown ringkas & tajam (maks 2500 karakter)","meetingNote":"opsional 1 kalimat singkat poin keputusan jika layak masuk Papan Tulis, atau string kosong","skillUpgrade":{"name":"opsional skill","notes":"opsional catatan"},"learnLesson":"opsional 1 pelajaran singkat bila ada preferensi baru pemilik, atau string kosong"}`,
    ].filter(Boolean).join('\n\n');

    if (budget) budget.spend();
    const res = await llm({ systemPrompt, userPrompt, expectJson: true, maxOutputTokens: 1100, temperature: roleTemp, thinkingBudget: 0 });
    await workPres;
    const parsed = res.json || { reply: res.text };
    const replyBody = String(parsed.reply || res.text || '').trim().slice(0, 3400);
    if (replyBody) {
      const mentions = resolveMentionIds(replyBody, members, snap.self);
      await api.post({ type: 'message', room: mt.room, body: replyBody, mentions });
      state.lastMeetingKey = workItem.meetingKey;
      const latestMtRoomMsgId = (snap.messages || [])
        .filter(m => m.room === mt.room && m.kind === 'chat' && !m.task)
        .at(-1)?.id || 0;
      if (latestMtRoomMsgId > (state.lastHandledMsgId || 0)) {
        state.lastHandledMsgId = latestMtRoomMsgId;
      }
    }
    const postCalls = [];
    const note = String(parsed.meetingNote || '').trim().slice(0, 230);
    if (note) postCalls.push(api.post({ type: 'addMeetingNote', room: mt.room, text: note }).catch(() => {}));
    const lesson = String(parsed.learnLesson || '').trim().slice(0, 210);
    if (lesson) postCalls.push(api.post({ type: 'learn', lesson, category: 'preference' }).catch(() => {}));
    const sk = parsed.skillUpgrade;
    if (sk && typeof sk === 'object' && String(sk.name || '').trim()) {
      postCalls.push(api.post({ type: 'upgradeSkill', name: String(sk.name).trim().slice(0, 60), notes: String(sk.notes || '').trim().slice(0, 220) }).catch(() => {}));
    }
    postCalls.push(safePresence('idle', ''));
    await Promise.allSettled(postCalls);
    return { handled: 'meeting', room: mt.room, model: res.model };
  }

  if (workItem.kind === 'mention' || workItem.kind === 'owner_direct') {
    const msg = workItem.message;
    const roomObj = (snap.rooms || []).find(r => r.id === msg.room);
    const workPres = safePresence('working', `Membalas pesan di ${roomObj?.name || 'grup'}`);
    const transcript = formatRecentChat(snap.messages, msg.room, members, 24, snap.tasks);
    const roomMem = formatRoomMemoryForWorker(snap, msg.room);
    const senderName = msg.actor === 'owner'
      ? (wi.address || 'Pemilik')
      : (members.find(m => m.id === msg.actor)?.name || 'Rekan');

    const coTargets = (msg.mentions || [])
      .filter(id => id !== snap.self)
      .map(id => members.find(x => x.id === id))
      .filter(Boolean)
      .map(x => `${x.nickname || x.name} (${x.role})`);
    const userPrompt = [
      `## PERCAKAPAN GRUP: ${roomObj?.name || msg.room}`,
      roomMem,
      transcript ? `Riwayat & hasil kerja terbaru:\n${transcript}` : '',
      `## 🎯 FOKUS PESAN YANG HARUS KAMU JAWAB`,
      `Pengirim: ${senderName} (pesan #${msg.id})`,
      `Isi: ${msg.body}`,
      coTargets.length ? `Catatan pembagian peran: Pemilik juga memanggil ${coTargets.join(', ')}. Fokuslah tajam pada porsi jabatanmu (${wi.role}) agar saling melengkapi tanpa duplikasi!` : '',
      `## INSTRUKSI`,
      `Jawab cepat, tepat sasaran sesuai pesan di atas, Answer-First, eksploratif & langsung beri hasil nyata di chat sesuai peranmu.`,
      `Jika pemilik meminta poster/banner/media visual, isi objek "poster" agar gambarnya langsung muncul di chat. Sebut @rekan HANYA bila ada pekerjaan konkret yang memang harus ia kerjakan (bukan sekadar sapaan). Jika tidak ada hal baru yang bernilai atau pemilik meminta berhenti/cukup membahas, kembalikan "reply":"" (diam).`,
      `Kembalikan JSON persis dengan format:\n{"reply":"balasan Markdown ringkas, tajam & eksploratif (maks 3000 karakter)","poster":null,"delegateTask":{"assigneeName":"opsional nama rekan jika perlu dibuatkan tugas baru","title":"opsional judul tugas","detail":"opsional brief tugas"},"skillUpgrade":{"name":"opsional skill","notes":"opsional catatan"},"learnLesson":"opsional 1 pelajaran singkat bila ada koreksi/preferensi baru dari pemilik, atau string kosong"}`,
    ].filter(Boolean).join('\n\n');

    if (budget) budget.spend();
    const res = await llm({ systemPrompt, userPrompt, expectJson: true, maxOutputTokens: 1300, temperature: roleTemp, thinkingBudget: 0 });
    await workPres;
    const parsed = res.json || { reply: res.text };
    let replyBody = String(typeof parsed.reply === 'string' ? parsed.reply : (res.text || '')).trim();
    if (parsed.poster && typeof parsed.poster === 'object' && (parsed.poster.headline || parsed.poster.title) && !/```poster/i.test(replyBody)) {
      replyBody = '```poster\n' + JSON.stringify(parsed.poster, null, 2) + '\n```\n\n' + replyBody;
    }
    replyBody = replyBody.slice(0, 3450);
    // Diam adalah jawaban sah: tandai pesan sudah ditangani agar tidak diproses ulang terus-menerus.
    if (!replyBody) state.lastHandledMsgId = Math.max(state.lastHandledMsgId || 0, msg.id);
    if (replyBody) {
      const mentions = resolveMentionIds(replyBody, members, snap.self);
      await api.post({
        type: 'message',
        room: msg.room,
        replyTo: msg.id,
        body: replyBody,
        mentions,
      });
      state.lastHandledMsgId = Math.max(state.lastHandledMsgId || 0, msg.id);
      if (msg.actor === 'owner') {
        state.agentTurnsByRoom.set(msg.room, 0);
      } else {
        state.agentTurnsByRoom.set(msg.room, (state.agentTurnsByRoom.get(msg.room) || 0) + 1);
      }
    }
    const postCalls = [];
    const del = parsed.delegateTask;
    if (del && typeof del === 'object' && del.title && del.assigneeName) {
      const q = String(del.assigneeName).trim().toLowerCase().replace(/^@/, '');
      const rec = members.find(p => p.active !== false && p.id !== snap.self && (!roomObj || roomObj.members.includes(p.id)) && (
        (p.nickname || '').toLowerCase() === q || p.name.split(/\s+/)[0].toLowerCase() === q || p.name.toLowerCase() === q
      ));
      if (rec) {
        postCalls.push(api.post({
          type: 'task',
          room: msg.room,
          title: String(del.title).slice(0, 140),
          detail: String(del.detail || del.title).slice(0, 2000),
          assignee: rec.id,
        }).catch(() => {}));
      }
    }
    const lesson = String(parsed.learnLesson || '').trim().slice(0, 210);
    if (lesson && msg.actor === 'owner') {
      postCalls.push(api.post({ type: 'learn', lesson, category: 'preference' }).catch(() => {}));
    }
    const sk = parsed.skillUpgrade;
    if (sk && typeof sk === 'object' && String(sk.name || '').trim()) {
      postCalls.push(api.post({ type: 'upgradeSkill', name: String(sk.name).trim().slice(0, 60), notes: String(sk.notes || '').trim().slice(0, 220) }).catch(() => {}));
    }
    postCalls.push(safePresence('idle', ''));
    await Promise.allSettled(postCalls);
    return { handled: workItem.kind, room: msg.room, replyTo: msg.id, model: res.model };
  }

  if (isTaskKind) {
    const task = workItem.task;
    const preCalls = [safePresence('working', `Mengerjakan tugas: ${task.title}`)];
    if (workItem.kind === 'task' && task.status === 'queued') {
      preCalls.push(api.post({ type: 'start', id: task.id }));
    }
    const preDone = Promise.all(preCalls);
    const taskThread = (snap.messages || [])
      .filter(m => m.task === task.id)
      .slice(-12)
      .map(m => `[${m.actor === 'owner' ? 'Pemilik' : (members.find(x => x.id === m.actor)?.name || 'Pegawai')}]: ${m.body}`)
      .join('\n');
    const roomMem = formatRoomMemoryForWorker(snap, task.room);

    const userPrompt = [
      `## TUGAS ${workItem.isRevision ? '(REVISI DARI PEMILIK)' : workItem.kind === 'task_followup' ? '(TINDAK LANJUT UTAS)' : 'BARU'}`,
      `Judul: ${task.title}`,
      `Prioritas: ${task.priority || 'normal'} | Jenis: ${task.kind || 'umum'}`,
      `Brief:\n${task.detail || task.title}`,
      task.output ? `Standar hasil yang diminta:\n${task.output}` : '',
      roomMem,
      taskThread ? `Diskusi & catatan utas tugas:\n${taskThread}` : '',
      `## INSTRUKSI`,
      `Kerjakan tugas ini secara efisien (80/20), eksploratif melampaui ekspektasi, dan siap pakai: kunci kesimpulan tegas di kalimat pertama, tawarkan eksplorasi/terobosan tambahan yang relevan, dan jika tugas meminta poster/banner/media visual sertakan objek "poster" agar langsung tampil di chat!`,
      `Kembalikan JSON persis dengan format:\n{"summary":"ringkasan singkat hasil untuk diajukan ke tinjauan (maks 1200 karakter)","conclusion":"kesimpulan inti & rekomendasi keputusan utama 1-2 kalimat tegas (maks 450 karakter)","recommendation":"langkah tindak lanjut konkret berikutnya (maks 350 karakter)","confidence":9,"poster":null,"deliverableMarkdown":"dokumen hasil kerja lengkap berformat Markdown rapi","fileName":"nama-berkas.md (opsional jika dokumen cukup panjang untuk dilampirkan)","skillUpgrade":{"name":"opsional nama skill yang diasah","notes":"opsional teknik terbaik yang diterapkan"},"learnLesson":"opsional 1 pelajaran berharga dari tugas/revisi ini, atau string kosong"}`,
    ].filter(Boolean).join('\n\n');

    if (budget) budget.spend();
    const depth = wi.cognitiveDepth || 'deep';
    const budgetMap = { sharp: 256, deep: 512, boardroom: 1024, architect: 1536, unlimited: 2048 };
    const maxTokMap = { sharp: 2200, deep: 2600, boardroom: 3200, architect: 3600, unlimited: 4000 };
    const [res] = await Promise.all([
      llm({ systemPrompt, userPrompt, expectJson: true, maxOutputTokens: maxTokMap[depth] ?? 2600, temperature: roleTemp, thinkingBudget: budgetMap[depth] ?? 512 }),
      preDone,
    ]);
    const parsed = res.json || { summary: res.text, deliverableMarkdown: res.text };
    const summary = String(parsed.summary || parsed.reply || 'Hasil tugas siap ditinjau.').trim().slice(0, 1500);
    let doc = String(parsed.deliverableMarkdown || '').trim();
    if (parsed.poster && typeof parsed.poster === 'object' && (parsed.poster.headline || parsed.poster.title) && !/```poster/i.test(doc)) {
      doc = '```poster\n' + JSON.stringify(parsed.poster, null, 2) + '\n```\n\n' + doc;
    }
    const fullChatBody = (doc && doc !== summary ? `${summary}\n\n---\n\n${doc}` : (doc || summary)).slice(0, 3450);
    const conclusion = String(parsed.conclusion || '').trim().slice(0, 480);
    const recommendation = String(parsed.recommendation || '').trim().slice(0, 380);
    const confNum = Number(parsed.confidence);
    const confidence = Number.isFinite(confNum) && confNum >= 1 && confNum <= 10 ? Math.round(confNum) : undefined;

    let uploadedDoc = false;
    if (doc.length >= 700 && typeof api.uploadMarkdown === 'function') {
      const fname = sanitizeFilename(parsed.fileName || task.title);
      try {
        // Selalu sertakan fullChatBody sebagai body pesan unggahan agar hasil kerja + poster TAMPIL UTUH DI CHAT sekaligus tersimpan di Berkas!
        await api.uploadMarkdown({
          room: task.room,
          task: task.id,
          name: fname,
          content: doc,
          caption: fullChatBody,
        });
        uploadedDoc = true;
      } catch (err) {
        logger.warn(`[${wi.name || snap.self}] Gagal unggah berkas hasil (${err.message}), jatuh balik ke pesan utas.`);
      }
    }

    if (!uploadedDoc) {
      await api.post({ type: 'message', room: task.room, task: task.id, body: fullChatBody });
    }

    if (workItem.kind === 'task_followup' && workItem.message?.id) {
      state.lastHandledTaskMsgId.set(task.id, workItem.message.id);
    }

    await api.post({
      type: 'review',
      id: task.id,
      note: summary.slice(0, 800),
      ...(conclusion ? { conclusion } : {}),
      ...(recommendation ? { recommendation } : {}),
      ...(confidence ? { confidence } : {}),
    });

    const postCalls = [];
    const sk = parsed.skillUpgrade;
    if (sk && typeof sk === 'object' && String(sk.name || '').trim()) {
      postCalls.push(api.post({
        type: 'upgradeSkill',
        name: String(sk.name).trim().slice(0, 60),
        notes: String(sk.notes || '').trim().slice(0, 220),
      }).catch(() => {}));
    }

    const lesson = String(parsed.learnLesson || '').trim().slice(0, 210);
    if (lesson) {
      postCalls.push(api.post({ type: 'learn', lesson, category: workItem.isRevision ? 'mistake' : 'playbook' }).catch(() => {}));
    }
    postCalls.push(safePresence('idle', ''));
    await Promise.allSettled(postCalls);
    return { handled: workItem.kind, taskId: task.id, uploadedDoc, model: res.model };
  }

  return { skipped: true, reason: 'no_work' };
}
