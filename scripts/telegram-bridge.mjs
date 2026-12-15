#!/usr/bin/env node
// Jembatan Long-Polling Bot Telegram Pro Opsional (Zero-dependency Node 22+ ESM).
// Cocok bila ingin menjalankan Bot Telegram lewat VPS lokal tanpa mendaftarkan webhook publik,
// meneruskan message & callback_query ke endpoint /telegram Ruang Muse dengan secret token yang sama!
//
// Contoh env:
//   TELEGRAM_BOT_TOKEN=123456:ABC...
//   MUSE_TELEGRAM_WEBHOOK_URL=https://YOUR_PROJECT_REF.supabase.co/functions/v1/muse-team/telegram?studio=<OWNER_ID>
//   MUSE_TELEGRAM_SECRET=<webhookSecret>
//
// Jalankan:
//   node --env-file=/etc/ruang-kerja-virtual/telegram.env scripts/telegram-bridge.mjs

import { TELEGRAM_COMMANDS } from '../backend/telegram.js';

const BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const WEBHOOK_URL = String(process.env.MUSE_TELEGRAM_WEBHOOK_URL || '').trim();
const SECRET = String(process.env.MUSE_TELEGRAM_SECRET || '').trim();

if (!BOT_TOKEN || !WEBHOOK_URL || !SECRET) {
  console.error('[telegram-bridge] Wajib setel TELEGRAM_BOT_TOKEN, MUSE_TELEGRAM_WEBHOOK_URL, dan MUSE_TELEGRAM_SECRET.');
  process.exit(1);
}

let offset = 0;
let stopping = false;
let backoffMs = 2000;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });

async function tgCall(method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(35000),
  });
  return res.json().catch(() => ({ ok: false }));
}

async function pollLoop() {
  const me = await tgCall('getMe').catch(() => ({ ok: false }));
  if (!me.ok) {
    console.error('[telegram-bridge] Token Bot Telegram ditolak oleh Telegram API.');
    process.exit(1);
  }
  // Matikan webhook agar tidak bentrok 409 dengan getUpdates, & sinkronkan menu perintah "/"
  await tgCall('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
  await tgCall('setMyCommands', { commands: TELEGRAM_COMMANDS }).catch(() => {});
  console.log(`[telegram-bridge] Aktif (@${me.result?.username || 'bot'}) dalam mode long-polling 2-arah (message + callback_query)...`);

  while (!stopping) {
    try {
      const data = await tgCall('getUpdates', {
        offset,
        timeout: 25,
        allowed_updates: ['message', 'callback_query'],
      });
      if (!data.ok || !Array.isArray(data.result)) {
        await new Promise(r => setTimeout(r, backoffMs));
        backoffMs = Math.min(15000, Math.round(backoffMs * 1.5));
        continue;
      }
      backoffMs = 2000;
      for (const upd of data.result) {
        offset = Math.max(offset, Number(upd.update_id || 0) + 1);
        const fwd = await fetch(WEBHOOK_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Bot-Api-Secret-Token': SECRET,
          },
          body: JSON.stringify(upd),
          signal: AbortSignal.timeout(30000),
        });
        if (!fwd.ok) {
          console.warn(`[telegram-bridge] Forward update #${upd.update_id} gagal HTTP ${fwd.status}`);
        }
      }
    } catch (err) {
      if (!stopping) {
        console.warn(`[telegram-bridge] Gangguan koneksi, mencoba lagi ${Math.round(backoffMs / 1000)} dtk:`, err?.message || err);
        await new Promise(r => setTimeout(r, backoffMs));
        backoffMs = Math.min(15000, Math.round(backoffMs * 1.5));
      }
    }
  }
  console.log('[telegram-bridge] Berhenti dengan rapi.');
}

void pollLoop();
