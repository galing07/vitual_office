#!/usr/bin/env node
// Hybrid AI Employee Worker Ruang Muse (Zero npm dependencies, Node >= 22.15).
// Menghidupkan 1–7 pegawai AI langsung via API (Gemini / OpenAI / OpenRouter / Anthropic / Ollama)
// secara paralel menggunakan 1 koneksi shared /wait per studio (patuh 100% batas A-01).
//
// Penggunaan cepat:
//   node --env-file=worker.env scripts/ai-worker.mjs
//   node --env-file=worker.env scripts/ai-worker.mjs --check   (uji token & koneksi LLM tanpa kirim pesan)
//   node --env-file=worker.env scripts/ai-worker.mjs --once    (jalankan 1 putaran lalu keluar)

import { parseArgs } from 'node:util';
import { callLLM, resolveProviderConfig } from './lib/llm-providers.mjs';
import {
  parseEmployeeTokens,
  createDailyBudget,
  pickNextWorkItem,
  executeEmployeeTurn,
  DEFAULT_DAILY_LLM_LIMIT,
} from './lib/agent-brain.mjs';

const { values: flags } = parseArgs({
  options: {
    check: { type: 'boolean', default: false },
    once: { type: 'boolean', default: false },
  },
  strict: false,
});

const endpoint = String(
  process.env.MUSE_ENDPOINT ||
  'https://YOUR_PROJECT_REF.supabase.co/functions/v1/muse-team'
).trim().replace(/\/$/, '');

const rawTokens = process.env.MUSE_EMPLOYEE_TOKENS || process.env.MUSE_TOKEN || '';
const { entries, invalidCount } = parseEmployeeTokens(rawTokens);

if (invalidCount > 0) {
  console.warn(`[worker] ${invalidCount} token pada MUSE_EMPLOYEE_TOKENS tidak sesuai format muse.<owner>.<member>.<64hex> dan dilewati.`);
}
if (!entries.length) {
  console.error('[worker] MUSE_EMPLOYEE_TOKENS belum diisi. Salin token pegawai dari halaman Koneksi Muse ke file env Anda.');
  process.exit(1);
}

const defaultLlmCfg = resolveProviderConfig(process.env);
if (!defaultLlmCfg.ready) {
  console.error(`[worker] API key LLM (${defaultLlmCfg.provider}) belum disetel. Setel AI_API_KEY atau GEMINI_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY / ANTHROPIC_API_KEY.`);
  process.exit(1);
}

const timeoutSec = Math.max(5, Math.min(25, Number(process.env.WAIT_TIMEOUT || 20)));
const maxOutputTokens = Math.max(300, Math.min(4000, Number(process.env.MAX_OUTPUT_TOKENS || 2400)));
const budget = createDailyBudget(Number(process.env.MAX_DAILY_LLM_CALLS || DEFAULT_DAILY_LLM_LIMIT));
const onlyWhenUiHybrid = String(process.env.MUSE_ONLY_UI_HYBRID || '').toLowerCase() === 'true';

let stopping = false;
const stopController = new AbortController();
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] Menerima ${sig}, menutup worker dengan rapi...`);
    stopController.abort();
  });
}

function createApiClient(token) {
  const baseHeaders = {
    Authorization: `Bearer ${token}`,
    'X-Muse-Runtime': 'hybrid-worker',
  };
  return {
    async read(after = 0, { tail = true } = {}) {
      const qs = `after=${after}${tail && after === 0 ? '&tail=1' : ''}`;
      const res = await fetch(`${endpoint}/agent?${qs}`, {
        headers: baseHeaders,
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return data;
    },
    async post(payload) {
      const body = { ...payload, requestId: payload.requestId || crypto.randomUUID() };
      const res = await fetch(`${endpoint}/agent`, {
        method: 'POST',
        headers: { ...baseHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return data;
    },
    async wait({ after = 0, since = 0, sinceRevision = null }) {
      const qs = new URLSearchParams({ after: String(after), timeout: String(timeoutSec) });
      if (since > 0) qs.set('since', String(since));
      if (sinceRevision !== null) qs.set('sinceRevision', String(sinceRevision));
      const res = await fetch(`${endpoint}/wait?${qs}`, {
        headers: baseHeaders,
        signal: stopController.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `HTTP ${res.status}`);
        err.status = res.status;
        err.retryAfter = Number(res.headers.get('retry-after') || 0);
        throw err;
      }
      return data;
    },
    async uploadMarkdown({ room, task, name, content, caption }) {
      const bytes = new TextEncoder().encode(content);
      const prep = await this.post({
        type: 'prepareFile',
        room,
        ...(task ? { task } : {}),
        name,
        size: bytes.byteLength,
      });
      const putRes = await fetch(prep.uploadUrl, {
        method: prep.method || 'PUT',
        headers: { 'Content-Type': prep.contentType || 'text/markdown; charset=utf-8' },
        body: bytes,
        signal: AbortSignal.timeout(25000),
      });
      if (!putRes.ok) throw new Error(`Upload PUT HTTP ${putRes.status}`);
      return this.post({
        type: 'publishFile',
        fileId: prep.fileId,
        body: caption || `Lampiran hasil: ${name}`,
      });
    },
  };
}

async function processEmployee(emp, allHybridIds) {
  if (emp.inFlight || emp.disabled) return false;
  emp.inFlight = true;
  try {
    // Baca snapshot terbaru (gunakan after=0 agar konteks percakapan + tugas lengkap & tetap ringan).
    const snap = await emp.api.read(0);
    emp.name = snap.workInstructions?.name || emp.memberId;
    emp.cursor = Math.max(emp.cursor, Number(snap.cursor || 0));

    if (onlyWhenUiHybrid && snap.workInstructions?.runtimeConfig?.runtime !== 'hybrid') {
      return false;
    }

    const workItem = pickNextWorkItem(snap, emp.state, allHybridIds);
    if (!workItem) return false;

    const llmCfg = resolveProviderConfig(process.env, snap.workInstructions?.runtimeConfig || {});
    if (!llmCfg.ready) {
      console.warn(`[${emp.name}] Provider ${llmCfg.provider} belum punya API key.`);
      return false;
    }

    console.log(`[${new Date().toISOString()}] [${emp.name}] Memproses ${workItem.kind} (${llmCfg.provider}/${llmCfg.model})...`);
    const result = await executeEmployeeTurn({
      api: emp.api,
      llm: opts => callLLM({
        ...llmCfg,
        ...opts,
        maxOutputTokens: Math.min(maxOutputTokens, opts.maxOutputTokens || maxOutputTokens),
      }),
      snap,
      state: emp.state,
      workItem,
      budget,
    });
    if (result?.handled) {
      console.log(`[${new Date().toISOString()}] [${emp.name}] Selesai (${result.handled}${result.uploadedDoc ? ' + lampiran .md' : ''}) · budget harian ${budget.stats().used}/${budget.stats().limit}`);
      return true;
    }
    return false;
  } catch (err) {
    if (err.status === 401) {
      console.error(`[${emp.name || emp.memberId}] Token ditolak / kedaluwarsa (401). Pegawai ini dinonaktifkan sementara hingga token diperbarui.`);
      emp.disabled = true;
    } else if (!stopping) {
      console.error(`[${emp.name || emp.memberId}] Gagal memproses: ${err.message}`);
    }
    return false;
  } finally {
    emp.inFlight = false;
  }
}

async function runStudioGroup(studioKey, groupEntries) {
  const employees = groupEntries.map(entry => ({
    ...entry,
    name: entry.memberId.slice(0, 8),
    api: createApiClient(entry.token),
    cursor: 0,
    inFlight: false,
    disabled: false,
    state: {
      lastHandledMsgId: 0,
      lastMeetingKey: '',
      lastHandledTaskMsgId: new Map(),
      agentTurnsByRoom: new Map(),
    },
  }));

  const allHybridIds = new Set(employees.map(e => e.memberId));

  // Sinkronisasi awal semua pegawai di studio ini
  for (const emp of employees) {
    try {
      const snap = await emp.api.read(0);
      emp.name = snap.workInstructions?.name || emp.memberId;
      emp.cursor = Number(snap.cursor || 0);
      // Pada startup normal, tandai pesan lama sebelum worker menyala agar tidak membalas chat lawas berbulan-bulan lalu,
      // KECUALI bila sedang ada rapat aktif / tugas antrean yang memang menunggu!
      const latestChatId = (snap.messages || []).filter(m => m.kind === 'chat' && !m.task).at(-1)?.id || 0;
      emp.state.lastHandledMsgId = flags.once ? 0 : latestChatId;
      console.log(`[worker] Terhubung: ${emp.name} (${snap.workInstructions?.role || 'Pegawai'}) · mode UI: ${snap.workInstructions?.runtimeConfig?.runtime || 'muse'} · cursor=${emp.cursor}`);
    } catch (err) {
      console.error(`[worker] Gagal koneksi awal pegawai ${emp.memberId}: ${err.message}`);
      if (err.status === 401) emp.disabled = true;
    }
  }

  const alive = () => employees.filter(e => !e.disabled);
  if (!alive().length) {
    console.error(`[worker] Tidak ada token valid untuk studio ${studioKey}.`);
    return;
  }

  if (flags.check) {
    console.log(`[worker] --check selesai untuk studio ${studioKey}: ${alive().length}/${employees.length} pegawai siap, LLM default ${defaultLlmCfg.provider}/${defaultLlmCfg.model}.`);
    return;
  }

  // Putaran awal untuk menangkap rapat aktif / tugas antrean yang sudah menunggu saat startup
  await Promise.all(alive().map(emp => processEmployee(emp, allHybridIds)));
  if (flags.once) return;

  // Heartbeat berkala tiap 4 menit agar seluruh pegawai Hybrid tetap tampak hijau/aktif di Kantor Virtual
  const heartbeatTimer = setInterval(() => {
    if (stopping) return;
    for (const emp of alive()) {
      if (!emp.inFlight) {
        void emp.api.read(emp.cursor).catch(() => {});
      }
    }
  }, 240000);
  heartbeatTimer.unref?.();

  // 1 shared /wait watcher per studio (sangat hemat koneksi & patuh batas A-01!)
  let lastVersion = 0;
  let lastRevision = null;
  let backoffMs = 1000;

  while (!stopping) {
    const activeList = alive();
    if (!activeList.length) {
      console.error(`[worker] Semua token studio ${studioKey} tidak aktif. Menghentikan watcher studio.`);
      break;
    }
    const watcher = activeList[0];
    try {
      const waitRes = await watcher.api.wait({
        after: watcher.cursor,
        since: lastVersion,
        sinceRevision: lastRevision,
      });
      backoffMs = 1000;
      if (Number.isSafeInteger(waitRes.version)) lastVersion = waitRes.version;
      if (Number.isSafeInteger(waitRes.revision)) lastRevision = waitRes.revision;
      if (Number.isSafeInteger(waitRes.cursor) && waitRes.cursor > watcher.cursor) {
        watcher.cursor = waitRes.cursor;
      }

      if (waitRes.changed) {
        // Jalankan evaluasi seluruh pegawai aktif di studio ini secara paralel;
        // bila ada pegawai yang merespons (mis. giliran rapat Round-Robin atau estafet Playbook),
        // ulangi 1 putaran cepat agar peserta berikutnya langsung menangkap gilirannya.
        for (let pass = 0; pass < 7 && !stopping; pass++) {
          const results = await Promise.all(alive().map(emp => processEmployee(emp, allHybridIds)));
          if (!results.some(Boolean)) break;
        }
      }
    } catch (err) {
      if (stopping || err.name === 'AbortError') break;
      if (err.status === 401) {
        console.error(`[worker] Watcher ${watcher.name} ditolak (401), mengalihkan watcher ke pegawai lain.`);
        watcher.disabled = true;
        continue;
      }
      const waitMs = err.status === 429 && err.retryAfter ? err.retryAfter * 1000 : backoffMs;
      console.warn(`[worker] Watcher ${studioKey} terganggu (${err.message}), ulang dalam ${waitMs}ms...`);
      await new Promise(r => setTimeout(r, waitMs));
      backoffMs = Math.min(15000, backoffMs * 2);
    }
  }
  clearInterval(heartbeatTimer);
}

async function main() {
  console.log(`[worker] Ruang Muse Hybrid AI Worker aktif · ${entries.length} pegawai · LLM default: ${defaultLlmCfg.provider}/${defaultLlmCfg.model} · endpoint: ${endpoint}`);
  const byStudio = new Map();
  for (const e of entries) {
    const list = byStudio.get(e.studioKey) || [];
    list.push(e);
    byStudio.set(e.studioKey, list);
  }
  await Promise.all([...byStudio.entries()].map(([k, list]) => runStudioGroup(k, list)));
  console.log('[worker] Selesai.');
}

main().catch(err => {
  console.error('[worker] Error fatal:', err.message);
  process.exit(1);
});
