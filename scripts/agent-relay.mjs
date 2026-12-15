#!/usr/bin/env node
// Jembatan Sinkronisasi Pegawai Ruang Muse (tanpa dependensi eksternal).
// Menghubungkan pegawai ke endpoint long-polling /wait (~1 detik lintas isolate)
// agar jeda komunikasi antar-pegawai jauh lebih singkat daripada polling 10–60 detik.
//
// Penggunaan:
//   MUSE_ENDPOINT="https://<ref>.supabase.co/functions/v1/muse-team" \
//   MUSE_TOKEN="muse.<owner>.<member>.<secret>" \
//   AGENT_WEBHOOK="http://127.0.0.1:8787/wake" \
//   node scripts/agent-relay.mjs

const endpoint = (process.env.MUSE_ENDPOINT || '').replace(/\/$/, '');
const token = process.env.MUSE_TOKEN || '';
const targetWebhook = process.env.AGENT_WEBHOOK || '';
const timeoutSec = Math.max(5, Math.min(25, Number(process.env.WAIT_TIMEOUT || 20)));

if (!endpoint || !token) {
  console.error('Wajib setel MUSE_ENDPOINT dan MUSE_TOKEN.');
  process.exit(1);
}

let cursor = Number(process.env.INITIAL_CURSOR || 0);
let lastVersion = 0;
let lastRevision = null;
let backoffMs = 500;

async function wakeLocalAgent(snapshot) {
  const myId = snapshot.self;
  const freshMessages = (snapshot.messages || []).filter(m => m.actor !== myId);
  const myOpenTasks = (snapshot.tasks || []).filter(t => t.assignee === myId && t.status !== 'done');
  const mentioned = freshMessages.filter(m => (m.mentions || []).includes(myId));
  console.log(`[${new Date().toISOString()}] Update studio (v=${snapshot.version} rev=${snapshot.revision}) · ${freshMessages.length} pesan baru (${mentioned.length} mention), ${myOpenTasks.length} tugas terbuka.`);
  if (!targetWebhook) return;
  try {
    const res = await fetch(targetWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        self: myId,
        workInstructions: snapshot.workInstructions,
        freshMessages,
        mentioned,
        myOpenTasks,
        cursor: snapshot.cursor,
        version: snapshot.version,
      }),
      signal: AbortSignal.timeout(10000),
    });
    console.log(`  -> diteruskan ke AGENT_WEBHOOK (${res.status})`);
  } catch (err) {
    console.error('  -> gagal meneruskan ke AGENT_WEBHOOK:', err.message);
  }
}

async function run() {
  console.log(`Ruang Muse Realtime Relay aktif -> ${endpoint}/wait (timeout ${timeoutSec}s)`);
  // Sinkronisasi awal
  const initRes = await fetch(`${endpoint}/agent?after=${cursor}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!initRes.ok) {
    console.error('Gagal autentikasi awal:', initRes.status, await initRes.text());
    process.exit(1);
  }
  const initSnap = await initRes.json();
  cursor = initSnap.cursor || cursor;
  console.log(`Terhubung sebagai ${initSnap.workInstructions?.name || initSnap.self} · cursor=${cursor}`);

  while (true) {
    try {
      const qs = new URLSearchParams({ after: String(cursor), timeout: String(timeoutSec) });
      if (lastVersion > 0) qs.set('since', String(lastVersion));
      if (lastRevision !== null) qs.set('sinceRevision', String(lastRevision));
      const res = await fetch(`${endpoint}/wait?${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        console.error('Token ditolak atau kedaluwarsa (401). Relay dihentikan.');
        process.exit(2);
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      backoffMs = 500;
      if (Number.isSafeInteger(data.version)) lastVersion = data.version;
      if (Number.isSafeInteger(data.revision)) lastRevision = data.revision;
      if (data.changed) {
        if (Number.isSafeInteger(data.cursor) && data.cursor > cursor) cursor = data.cursor;
        await wakeLocalAgent(data);
      }
    } catch (err) {
      console.error(`Koneksi terganggu (${err.message}), ulang dalam ${backoffMs}ms...`);
      await new Promise(r => setTimeout(r, backoffMs));
      backoffMs = Math.min(10000, backoffMs * 2);
    }
  }
}

run();
