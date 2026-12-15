// Integrasi Bot Telegram 2-Arah Pro untuk Ruang Muse (Zero-dependency ESM, Deno & Node 22).
// Fitur v12:
// - Inline Keyboard 1-Tap (/menu, Rapat Owner-First, Persetujuan/Revisi Tugas, Pilih Ruang, Upgrade Tim)
// - Auto-Register Menu Perintah Telegram (setMyCommands) + Indikator "typing..." (sendChatAction)
// - Swipe-to-Reply Threading (balas langsung pesan pegawai tanpa ketik ulang nama!)
// - Deduplikasi update_id anti-dobel, retry 429/5xx otomatis, & dukungan Forum Topics (message_thread_id)
// - Mode 0-API-Key tetap responsif (tombol Eksekusi Antrean Cepat Smart-Local langsung di Telegram)
// - Perintah Power-User: /proyek (MECE), /poster, /tinjau, /setujui, /revisi, /putaran, /catat, /memori, /upgrade

import {
  change,
  extractSmartMentions,
  detectOwnerStopIntent,
  detectOwnerResumeIntent,
  synthesizeMeetingConclusion,
  synthesizeTaskConclusion,
  recommendBestAssignee,
  buildAutoPosterSpec,
} from './team.js';
import { formats } from './file-types.js';
import { extractPosterSpecsServer, renderPosterSvgServer, posterSvgFilename } from './poster-svg.js';

export const TELEGRAM_TOKEN_RE = /^\d{6,15}:[A-Za-z0-9_-]{25,80}$/;
export const TELEGRAM_MIRROR_MODES = ['all', 'focused', 'compact'];
export const TELEGRAM_MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024; // 20 MiB batas standar Telegram Bot API

export const TELEGRAM_COMMANDS = [
  { command: 'menu', description: 'Dasbor tombol cepat 1-tap studio' },
  { command: 'rapat', description: 'Buka Rapat Owner-First (Anda bicara dulu)' },
  { command: 'mulai', description: 'Persilakan seluruh peserta rapat bicara' },
  { command: 'putaran', description: 'Mulai putaran rapat lanjutan' },
  { command: 'catat', description: 'Catat keputusan ke Papan Tulis Rapat' },
  { command: 'tutup', description: 'Tutup rapat & kirim kesimpulan eksekutif' },
  { command: 'tugas', description: 'Tugaskan pekerjaan ke spesialis (sebut nama)' },
  { command: 'tinjau', description: 'Lihat hasil siap review & setujui 1-tap' },
  { command: 'proyek', description: 'Pecah target besar lintas-tim (MECE)' },
  { command: 'poster', description: 'Buat & kirim file poster visual ke Telegram' },
  { command: 'berkas', description: 'Lihat & kirim ulang gambar/video/dokumen studio' },
  { command: 'upgrade', description: 'Upgrade kecerdasan diskusi & skill tim' },
  { command: 'memori', description: 'Lihat / tambah memori permanen ruang' },
  { command: 'stop', description: 'Aktifkan Mode Hening (hentikan diskusi)' },
  { command: 'lanjut', description: 'Aktifkan kembali diskusi ruang' },
  { command: 'ruang', description: 'Pilih / pindah grup kerja aktif' },
  { command: 'tim', description: 'Lihat daftar pegawai, level, & tugas' },
  { command: 'status', description: 'Ringkasan progres studio & rapat aktif' },
  { command: 'help', description: 'Panduan singkat & contoh pemakaian' },
];

export function validTelegramToken(token) {
  return TELEGRAM_TOKEN_RE.test(String(token || '').trim());
}

export function normalizeTelegramChatIds(input) {
  const arr = Array.isArray(input)
    ? input
    : String(input || '').split(/[\s,;]+/);
  const out = [];
  const seen = new Set();
  for (const raw of arr) {
    const clean = String(raw ?? '').trim();
    if (!/^-?\d{5,20}$/.test(clean)) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeTelegramMirrorMode(mode) {
  const clean = String(mode || '').trim().toLowerCase();
  return TELEGRAM_MIRROR_MODES.includes(clean) ? clean : 'all';
}

export function escapeTgHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function markdownToTgHtml(raw, { compact = false } = {}) {
  let text = String(raw || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return '';
  // Ubah blok ```poster JSON menjadi ringkasan visual rapi agar ramah dibaca di Telegram
  text = text.replace(/```poster\s*\n([\s\S]*?)```/gi, (_, jsonBody) => {
    try {
      const obj = JSON.parse(jsonBody.trim());
      const title = obj.headline || obj.title || 'Desain Visual';
      const sub = obj.subheadline || obj.subtitle || '';
      const bullets = Array.isArray(obj.highlights || obj.bullets)
        ? (obj.highlights || obj.bullets).slice(0, 4).map(b => '  • ' + String(b)).join('\n')
        : '';
      const cta = obj.cta ? `\n  👉 ${obj.cta}` : '';
      return `\n🎨 [POSTER VISUAL: ${title}]${sub ? '\n' + sub : ''}${bullets ? '\n' + bullets : ''}${cta}\n(Buka Web Ruang Muse untuk pratinjau HD & unduh PNG/SVG)\n`;
    } catch {
      return '\n🎨 [Poster Visual tersedia di Web Ruang Muse]\n';
    }
  });
  if (compact && text.length > 960) {
    text = text.slice(0, 940).trimEnd() + '…\n\n_(Ringkas · buka Web Ruang Muse untuk naskah penuh)_';
  }
  // Lindungi blok kode biasa
  const codeBlocks = [];
  text = text.replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, (_, code) => {
    const idx = codeBlocks.push('<pre>' + escapeTgHtml(code.trim().slice(0, 1400)) + '</pre>') - 1;
    return `\u0000CB${idx}\u0000`;
  });
  let esc = escapeTgHtml(text);
  // Inline code
  const inlineCodes = [];
  esc = esc.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.push('<code>' + code + '</code>') - 1;
    return `\u0000IC${idx}\u0000`;
  });
  // Markdown links [label](https://...)
  esc = esc.replace(/\[([^\]\n]{1,90})\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
  // Heading Markdown -> baris tebal rapi
  esc = esc.replace(/^#{1,4}\s+(.+)$/gm, '<b>$1</b>');
  // Bold & Italic
  esc = esc.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  esc = esc.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>');
  esc = esc.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?)])/g, '$1<i>$2</i>');
  esc = esc.replace(/\u0000IC(\d+)\u0000/g, (_, i) => inlineCodes[Number(i)] || '');
  esc = esc.replace(/\u0000CB(\d+)\u0000/g, (_, i) => codeBlocks[Number(i)] || '');
  return esc.trim();
}

export function splitTelegramChunks(text, maxLen = 3800) {
  const s = String(text || '').trim();
  if (!s) return [];
  if (s.length <= maxLen) return [s];
  const chunks = [];
  let rest = s;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf('\n\n', maxLen);
    if (cut < maxLen * 0.45) cut = rest.lastIndexOf('\n', maxLen);
    if (cut < maxLen * 0.45) cut = maxLen;
    // Hindari memotong tepat di tengah tag HTML (<...>)
    const lastLt = rest.lastIndexOf('<', cut);
    const lastGt = rest.lastIndexOf('>', cut);
    if (lastLt > lastGt && lastLt > maxLen * 0.35) cut = lastLt;
    const piece = rest.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export async function telegramApiCall(botToken, method, payload = {}, fetchImpl = fetch, { retries = 1 } = {}) {
  if (!validTelegramToken(botToken)) {
    return { ok: false, error: 'Token Bot Telegram tidak sah.' };
  }
  const url = `https://api.telegram.org/bot${botToken}/${method}`;
  let lastResult = { ok: false, status: 0, error: 'Jaringan Telegram tidak terjangkau' };

  for (let attempt = 0; attempt <= retries; attempt++) {
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    };
    if (typeof AbortSignal?.timeout === 'function') init.signal = AbortSignal.timeout(8500);
    try {
      const res = await fetchImpl(url, init);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        return { ok: true, status: res.status, result: data.result };
      }
      lastResult = {
        ok: false,
        status: res.status,
        error: data.description || `Telegram HTTP ${res.status}`,
        retryAfter: Number(data?.parameters?.retry_after || 0) || 0,
      };
      if (attempt < retries && (res.status === 429 || res.status >= 500)) {
        const waitMs = res.status === 429
          ? Math.min(2200, Math.max(250, (lastResult.retryAfter || 1) * 1000))
          : 450;
        await new Promise(r => setTimeout(r, waitMs));
        continue;
      }
      return lastResult;
    } catch (err) {
      lastResult = { ok: false, status: 0, error: err?.message || 'Jaringan Telegram tidak terjangkau' };
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 400));
        continue;
      }
    }
  }
  return lastResult;
}

export async function sendTelegramChatAction(botToken, chatId, action = 'typing', { messageThreadId = null, fetchImpl = fetch } = {}) {
  if (!validTelegramToken(botToken) || !chatId) return { ok: false };
  return telegramApiCall(botToken, 'sendChatAction', {
    chat_id: String(chatId),
    action,
    ...(messageThreadId ? { message_thread_id: Number(messageThreadId) } : {}),
  }, fetchImpl, { retries: 0 });
}

export async function answerTelegramCallback(botToken, callbackQueryId, text = '', { showAlert = false, fetchImpl = fetch } = {}) {
  if (!validTelegramToken(botToken) || !callbackQueryId) return { ok: false };
  return telegramApiCall(botToken, 'answerCallbackQuery', {
    callback_query_id: String(callbackQueryId),
    ...(text ? { text: String(text).slice(0, 190) } : {}),
    ...(showAlert ? { show_alert: true } : {}),
  }, fetchImpl, { retries: 0 });
}

export async function setTelegramCommands(botToken, fetchImpl = fetch) {
  return telegramApiCall(botToken, 'setMyCommands', {
    commands: TELEGRAM_COMMANDS,
  }, fetchImpl);
}

export async function getTelegramWebhookInfo(botToken, fetchImpl = fetch) {
  const res = await telegramApiCall(botToken, 'getWebhookInfo', {}, fetchImpl, { retries: 0 });
  if (!res.ok) return res;
  const info = res.result || {};
  return {
    ok: true,
    url: info.url || '',
    pendingCount: Number(info.pending_update_count || 0),
    lastError: info.last_error_message || '',
    lastErrorAt: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null,
    maxConnections: Number(info.max_connections || 40),
  };
}

export async function sendTelegramHtml(botToken, chatId, htmlText, { fetchImpl = fetch, replyToMessageId = null, messageThreadId = null, replyMarkup = null } = {}) {
  const chunks = splitTelegramChunks(htmlText, 3800);
  if (!chunks.length) return { ok: true, sent: 0, messageIds: [], lastMessageId: null };
  let sent = 0;
  let lastErr = '';
  const messageIds = [];
  for (let i = 0; i < chunks.length; i++) {
    const isFirst = i === 0;
    const isLast = i === chunks.length - 1;
    const payload = {
      chat_id: String(chatId),
      text: chunks[i],
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(isFirst && replyToMessageId ? { reply_to_message_id: Number(replyToMessageId) } : {}),
      ...(messageThreadId ? { message_thread_id: Number(messageThreadId) } : {}),
      ...(isLast && replyMarkup ? { reply_markup: replyMarkup } : {}),
    };
    let r = await telegramApiCall(botToken, 'sendMessage', payload, fetchImpl);
    // Fallback teks polos bila Telegram menolak tag HTML tak seimbang
    if (!r.ok && /parse entities/i.test(r.error || '')) {
      const plain = chunks[i].replace(/<[^>]+>/g, '');
      r = await telegramApiCall(botToken, 'sendMessage', {
        chat_id: String(chatId),
        text: plain,
        disable_web_page_preview: true,
        ...(isFirst && replyToMessageId ? { reply_to_message_id: Number(replyToMessageId) } : {}),
        ...(messageThreadId ? { message_thread_id: Number(messageThreadId) } : {}),
        ...(isLast && replyMarkup ? { reply_markup: replyMarkup } : {}),
      }, fetchImpl);
    }
    if (r.ok) {
      sent += 1;
      if (r.result?.message_id != null) messageIds.push(Number(r.result.message_id));
    } else {
      lastErr = r.error || 'send_failed';
    }
  }
  return { ok: sent > 0, sent, messageIds, lastMessageId: messageIds.at(-1) ?? null, error: lastErr };
}

// --- MEDIA 2-ARAH TELEGRAM (v13): Unduh Foto/Video/Suara/Dokumen & Kirim Media Asli ke Telegram ---
const MIME_TO_EXT = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/opus': 'ogg',
  'application/pdf': 'pdf', 'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv', 'application/json': 'json',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};

function sanitizeMediaName(raw, fallbackExt = 'bin', prefix = 'berkas') {
  const cleaned = String(raw || '')
    .replace(/[\\/\p{Cc}\p{Cf}]+/gu, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  if (cleaned && cleaned.includes('.')) {
    const ext = cleaned.split('.').at(-1).toLowerCase();
    if (Object.hasOwn(formats, ext)) return cleaned;
  }
  const safeBase = (cleaned || `${prefix}-${Date.now().toString(36)}`).replace(/\.+$/, '').slice(0, 120);
  return `${safeBase}.${fallbackExt}`;
}

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  if (!arr.length) return '';
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < arr.length; i += step) {
    bin += String.fromCharCode(...arr.subarray(i, i + step));
  }
  return btoa(bin);
}

export function mediaMethodForMime(mime = '', fileName = '') {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  const ext = String(fileName || '').split('.').at(-1).toLowerCase();
  if (m === 'image/svg+xml' || ext === 'svg') return { method: 'sendDocument', field: 'document', chatAction: 'upload_document' };
  if (m === 'image/gif' || ext === 'gif') return { method: 'sendAnimation', field: 'animation', chatAction: 'upload_video' };
  if (/^image\/(?:jpeg|jpg|png|webp)$/.test(m) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    return { method: 'sendPhoto', field: 'photo', chatAction: 'upload_photo' };
  }
  if (/^video\//.test(m) || ['mp4', 'webm', 'mov'].includes(ext)) {
    return { method: 'sendVideo', field: 'video', chatAction: 'upload_video' };
  }
  if (m === 'audio/ogg' || ext === 'ogg') {
    return { method: 'sendVoice', field: 'voice', chatAction: 'upload_voice' };
  }
  if (/^audio\//.test(m) || ['mp3', 'm4a', 'wav'].includes(ext)) {
    return { method: 'sendAudio', field: 'audio', chatAction: 'upload_voice' };
  }
  return { method: 'sendDocument', field: 'document', chatAction: 'upload_document' };
}

export function extractTelegramMediaDescriptor(msgObj) {
  if (!msgObj || typeof msgObj !== 'object') return null;
  const msgId = msgObj.message_id || Date.now().toString(36);

  if (Array.isArray(msgObj.photo) && msgObj.photo.length) {
    const largest = msgObj.photo[msgObj.photo.length - 1];
    const size = Number(largest?.file_size || 0);
    if (size > TELEGRAM_MAX_DOWNLOAD_BYTES) return { tooLarge: true, size, fileName: `foto-${msgId}.jpg`, kind: 'photo' };
    return { kind: 'photo', fileId: String(largest.file_id || ''), fileName: `foto-telegram-${msgId}.jpg`, mime: 'image/jpeg', size };
  }
  if (msgObj.video || msgObj.video_note) {
    const v = msgObj.video || msgObj.video_note;
    const size = Number(v?.file_size || 0);
    const mime = String(v?.mime_type || 'video/mp4').toLowerCase();
    const ext = MIME_TO_EXT[mime] || 'mp4';
    const fileName = sanitizeMediaName(v?.file_name, ext, `video-telegram-${msgId}`);
    if (size > TELEGRAM_MAX_DOWNLOAD_BYTES) return { tooLarge: true, size, fileName, kind: 'video' };
    return { kind: 'video', fileId: String(v.file_id || ''), fileName, mime: formats[fileName.split('.').at(-1).toLowerCase()] || 'video/mp4', size };
  }
  if (msgObj.animation) {
    const a = msgObj.animation;
    const size = Number(a?.file_size || 0);
    const mime = String(a?.mime_type || 'video/mp4').toLowerCase();
    const ext = MIME_TO_EXT[mime] || 'mp4';
    const fileName = sanitizeMediaName(a?.file_name, ext, `animasi-telegram-${msgId}`);
    if (size > TELEGRAM_MAX_DOWNLOAD_BYTES) return { tooLarge: true, size, fileName, kind: 'video' };
    return { kind: 'video', fileId: String(a.file_id || ''), fileName, mime: formats[fileName.split('.').at(-1).toLowerCase()] || 'video/mp4', size };
  }
  if (msgObj.voice) {
    const vc = msgObj.voice;
    const size = Number(vc?.file_size || 0);
    const fileName = `suara-telegram-${msgId}.ogg`;
    if (size > TELEGRAM_MAX_DOWNLOAD_BYTES) return { tooLarge: true, size, fileName, kind: 'voice' };
    return { kind: 'voice', fileId: String(vc.file_id || ''), fileName, mime: 'audio/ogg', size };
  }
  if (msgObj.audio) {
    const au = msgObj.audio;
    const size = Number(au?.file_size || 0);
    const mime = String(au?.mime_type || 'audio/mpeg').toLowerCase();
    const ext = MIME_TO_EXT[mime] || 'mp3';
    const fileName = sanitizeMediaName(au?.file_name || au?.title, ext, `audio-telegram-${msgId}`);
    if (size > TELEGRAM_MAX_DOWNLOAD_BYTES) return { tooLarge: true, size, fileName, kind: 'audio' };
    return { kind: 'audio', fileId: String(au.file_id || ''), fileName, mime: formats[fileName.split('.').at(-1).toLowerCase()] || 'audio/mpeg', size };
  }
  if (msgObj.document) {
    const d = msgObj.document;
    const size = Number(d?.file_size || 0);
    const rawName = String(d?.file_name || '').trim();
    const rawMime = String(d?.mime_type || '').toLowerCase().split(';')[0].trim();
    const extFromName = rawName.includes('.') ? rawName.split('.').at(-1).toLowerCase() : '';
    const ext = Object.hasOwn(formats, extFromName) ? extFromName : (MIME_TO_EXT[rawMime] || '');
    if (!ext || !Object.hasOwn(formats, ext)) {
      return { unsupported: true, kind: 'document', fileName: rawName || 'berkas', mime: rawMime };
    }
    const fileName = sanitizeMediaName(rawName, ext, `dokumen-telegram-${msgId}`);
    if (size > TELEGRAM_MAX_DOWNLOAD_BYTES) return { tooLarge: true, size, fileName, kind: 'document' };
    return { kind: 'document', fileId: String(d.file_id || ''), fileName, mime: formats[ext], size };
  }
  return null;
}

export async function downloadTelegramFile(botToken, fileId, { fetchImpl = fetch, maxBytes = TELEGRAM_MAX_DOWNLOAD_BYTES } = {}) {
  if (!validTelegramToken(botToken) || !fileId) return { ok: false, error: 'Parameter file Telegram tidak lengkap.' };
  const meta = await telegramApiCall(botToken, 'getFile', { file_id: String(fileId) }, fetchImpl);
  if (!meta.ok) return { ok: false, error: meta.error || 'getFile gagal.' };
  const filePath = String(meta.result?.file_path || '').trim();
  if (!filePath || filePath.startsWith('/') || filePath.includes('..') || !/^[A-Za-z0-9_./-]{1,260}$/.test(filePath)) {
    return { ok: false, error: 'Path berkas Telegram tidak sah.' };
  }
  const declaredSize = Number(meta.result?.file_size || 0);
  if (declaredSize > maxBytes) return { ok: false, error: `Ukuran berkas melebihi batas ${(maxBytes / 1048576).toFixed(0)} MB.` };
  const fileUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
  const init = { method: 'GET' };
  if (typeof AbortSignal?.timeout === 'function') init.signal = AbortSignal.timeout(20000);
  try {
    const res = await fetchImpl(fileUrl, init);
    if (!res.ok) return { ok: false, error: `Unduh berkas Telegram HTTP ${res.status}` };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.byteLength) return { ok: false, error: 'Berkas kosong.' };
    if (buf.byteLength > maxBytes) return { ok: false, error: `Ukuran berkas melebihi batas ${(maxBytes / 1048576).toFixed(0)} MB.` };
    return { ok: true, bytes: buf, size: buf.byteLength, filePath };
  } catch (err) {
    return { ok: false, error: err?.message || 'Gagal mengunduh berkas dari Telegram.' };
  }
}

export async function telegramApiMultipart(botToken, method, fields = {}, fileSpec = null, fetchImpl = fetch, { retries = 1 } = {}) {
  if (!validTelegramToken(botToken)) return { ok: false, error: 'Token Bot Telegram tidak sah.' };
  const url = `https://api.telegram.org/bot${botToken}/${method}`;
  let lastResult = { ok: false, status: 0, error: 'Jaringan Telegram tidak terjangkau' };

  for (let attempt = 0; attempt <= retries; attempt++) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields || {})) {
      if (v === undefined || v === null || v === '') continue;
      form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    }
    if (fileSpec?.bytes && fileSpec?.fieldName) {
      const blob = new Blob([fileSpec.bytes], { type: fileSpec.mime || 'application/octet-stream' });
      form.append(fileSpec.fieldName, blob, fileSpec.fileName || 'berkas');
    }
    const init = { method: 'POST', body: form };
    if (typeof AbortSignal?.timeout === 'function') init.signal = AbortSignal.timeout(20000);
    try {
      const res = await fetchImpl(url, init);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) return { ok: true, status: res.status, result: data.result };
      lastResult = {
        ok: false,
        status: res.status,
        error: data.description || `Telegram HTTP ${res.status}`,
        retryAfter: Number(data?.parameters?.retry_after || 0) || 0,
      };
      if (attempt < retries && (res.status === 429 || res.status >= 500)) {
        const waitMs = res.status === 429
          ? Math.min(2200, Math.max(250, (lastResult.retryAfter || 1) * 1000))
          : 450;
        await new Promise(r => setTimeout(r, waitMs));
        continue;
      }
      return lastResult;
    } catch (err) {
      lastResult = { ok: false, status: 0, error: err?.message || 'Jaringan Telegram tidak terjangkau' };
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 400));
        continue;
      }
    }
  }
  return lastResult;
}

function truncateCaptionHtml(html, maxLen = 980) {
  const s = String(html || '').trim();
  if (s.length <= maxLen) return s;
  let cut = s.lastIndexOf('\n', maxLen - 12);
  if (cut < maxLen * 0.4) cut = maxLen - 12;
  const lt = s.lastIndexOf('<', cut);
  const gt = s.lastIndexOf('>', cut);
  if (lt > gt) cut = lt;
  return s.slice(0, cut).trim() + '…';
}

export async function sendTelegramMedia(
  botToken,
  chatId,
  {
    bytes = null,
    url = '',
    fileName = 'berkas',
    mime = 'application/octet-stream',
    captionHtml = '',
    replyToMessageId = null,
    messageThreadId = null,
    replyMarkup = null,
    fetchImpl = fetch,
  } = {}
) {
  const { method, field } = mediaMethodForMime(mime, fileName);
  const caption = captionHtml ? truncateCaptionHtml(captionHtml, 980) : '';
  const baseFields = {
    chat_id: String(chatId),
    ...(caption ? { caption, parse_mode: 'HTML' } : {}),
    ...(method === 'sendVideo' ? { supports_streaming: true } : {}),
    ...(replyToMessageId ? { reply_to_message_id: Number(replyToMessageId) } : {}),
    ...(messageThreadId ? { message_thread_id: Number(messageThreadId) } : {}),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };

  let dataBytes = bytes instanceof Uint8Array ? bytes : (bytes ? new Uint8Array(bytes) : null);
  let res;

  if (dataBytes && dataBytes.byteLength > 0) {
    res = await telegramApiMultipart(botToken, method, baseFields, { fieldName: field, bytes: dataBytes, fileName, mime }, fetchImpl);
    if (!res.ok && /parse entities/i.test(res.error || '') && caption) {
      const plainFields = { ...baseFields, caption: caption.replace(/<[^>]+>/g, '') };
      delete plainFields.parse_mode;
      res = await telegramApiMultipart(botToken, method, plainFields, { fieldName: field, bytes: dataBytes, fileName, mime }, fetchImpl);
    }
  } else if (url) {
    res = await telegramApiCall(botToken, method, { ...baseFields, [field]: url }, fetchImpl);
    if (!res.ok && /parse entities/i.test(res.error || '') && caption) {
      const plainFields = { ...baseFields, caption: caption.replace(/<[^>]+>/g, '') };
      delete plainFields.parse_mode;
      res = await telegramApiCall(botToken, method, { ...plainFields, [field]: url }, fetchImpl);
    }
    // Jika Telegram gagal mengunduh URL (mis. signed URL privat/diblokir), unduh di server lalu kirim multipart!
    if (!res.ok) {
      try {
        const dl = await fetchImpl(url, { method: 'GET' });
        if (dl.ok) {
          const downloaded = new Uint8Array(await dl.arrayBuffer());
          if (downloaded.byteLength > 0 && downloaded.byteLength <= 45 * 1024 * 1024) {
            res = await telegramApiMultipart(botToken, method, baseFields, { fieldName: field, bytes: downloaded, fileName, mime }, fetchImpl);
          }
        }
      } catch {}
    }
  } else {
    return { ok: false, method, error: 'Tidak ada data atau URL berkas untuk dikirim.' };
  }

  return {
    ok: Boolean(res?.ok),
    method,
    messageId: res?.result?.message_id != null ? Number(res.result.message_id) : null,
    error: res?.ok ? '' : (res?.error || 'send_media_failed'),
  };
}

export async function sendTelegramPosterSvg(
  botToken,
  chatId,
  posterSpec,
  { captionHtml = '', replyToMessageId = null, messageThreadId = null, replyMarkup = null, fetchImpl = fetch } = {}
) {
  const svgStr = renderPosterSvgServer(posterSpec, 'tg' + Date.now().toString(36));
  const bytes = new TextEncoder().encode(svgStr);
  const fileName = posterSvgFilename(posterSpec);
  return sendTelegramMedia(botToken, chatId, {
    bytes,
    fileName,
    mime: 'image/svg+xml',
    captionHtml: captionHtml || `🎨 <b>${escapeTgHtml(posterSpec?.headline || posterSpec?.title || 'Poster Visual')}</b>`,
    replyToMessageId,
    messageThreadId,
    replyMarkup,
    fetchImpl,
  });
}

export async function getTelegramBotInfo(botToken, fetchImpl = fetch) {
  const res = await telegramApiCall(botToken, 'getMe', {}, fetchImpl);
  if (!res.ok) return res;
  return {
    ok: true,
    id: res.result?.id || null,
    username: res.result?.username || '',
    firstName: res.result?.first_name || '',
  };
}

export async function setTelegramWebhook(botToken, webhookUrl, secretToken, fetchImpl = fetch) {
  return telegramApiCall(botToken, 'setWebhook', {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: false,
  }, fetchImpl);
}

export async function deleteTelegramWebhook(botToken, fetchImpl = fetch) {
  return telegramApiCall(botToken, 'deleteWebhook', { drop_pending_updates: false }, fetchImpl);
}

function roleEmoji(role = '') {
  const r = String(role || '').toLowerCase();
  if (/koordinator|lead|manajer|strategi/.test(r)) return '🧭';
  if (/riset|analis|data/.test(r)) return '🔎';
  if (/produk|konten|kreatif|desain/.test(r)) return '🎨';
  if (/engineer|teknis|dev|sistem/.test(r)) return '💻';
  if (/editor|qa|audit/.test(r)) return '✅';
  if (/growth|marketing|sales/.test(r)) return '📈';
  if (/operasional|ops/.test(r)) return '⚙️';
  return '💼';
}

// --- BUILDER INLINE KEYBOARD (semua callback_data <= 64 byte!) ---
export function buildMenuKeyboard(doc, room) {
  const r = room || (doc.rooms || [])[0] || { id: 'studio', quiet: false };
  const activeMt = (doc.meetings || []).find(mt => mt.room === r.id && mt.active);
  const reviewCount = (doc.tasks || []).filter(t => t.status === 'review').length;
  const openQueued = (doc.tasks || []).filter(t => t.status === 'queued').length;
  const rows = [];
  if (activeMt) {
    rows.push(
      activeMt.awaitingOwnerBrief
        ? [
            { text: '▶ Persilakan Tim Bicara', callback_data: `mt:open:${r.id}` },
            { text: '✖ Tutup Rapat', callback_data: `mt:end:${r.id}` },
          ]
        : [
            { text: '✅ Tutup & Rangkum Rapat', callback_data: `mt:end:${r.id}` },
            { text: '📊 Status Rapat', callback_data: `st:view:${r.id}` },
          ]
    );
  } else {
    rows.push([
      { text: '🎙 Buka Rapat Owner-First', callback_data: `mt:quick:${r.id}` },
      { text: '📊 Status Studio', callback_data: `st:view:${r.id}` },
    ]);
  }
  rows.push([
    { text: reviewCount ? `📋 Tinjau Hasil (${reviewCount})` : '📋 Tugas & Review', callback_data: `rv:list:${r.id}` },
    { text: '📁 Berkas & Media', callback_data: `fl:list:${r.id}` },
  ]);
  rows.push([
    { text: '👥 Daftar Tim', callback_data: `tm:list:${r.id}` },
    { text: '💬 Ganti Ruang', callback_data: 'rm:list' },
  ]);
  rows.push([
    { text: '💬 Upgrade Diskusi', callback_data: 'up:disc' },
    { text: openQueued ? `⚡ Eksekusi Antrean (${openQueued})` : '⚡ Eksekusi Antrean', callback_data: `ai:assist:${r.id}` },
  ]);
  rows.push([
    r.quiet
      ? { text: '▶ Lanjutkan Diskusi', callback_data: `rm:unquiet:${r.id}` }
      : { text: '🤫 Mode Hening', callback_data: `rm:quiet:${r.id}` },
  ]);
  return { inline_keyboard: rows };
}

function fileIconEmoji(mime = '', name = '') {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/')) return '🖼';
  if (m.startsWith('video/')) return '🎬';
  if (m.startsWith('audio/')) return '🎵';
  if (m === 'application/pdf' || /\.pdf$/i.test(name)) return '📕';
  return '📄';
}

export function buildFilesKeyboard(doc, room) {
  const r = room || (doc.rooms || [])[0];
  const files = (doc.messages || [])
    .filter(m => m.file && (!r || m.room === r.id))
    .slice(-8)
    .reverse();
  const rows = [];
  for (const m of files) {
    const label = `${fileIconEmoji(m.file.mime, m.file.name)} ${m.file.name}`.slice(0, 44);
    rows.push([{ text: label, callback_data: `fl:get:${m.file.id}` }]);
  }
  return { inline_keyboard: rows };
}

export function buildMeetingKeyboard(roomId, awaitingOwner = true) {
  if (awaitingOwner) {
    return {
      inline_keyboard: [[
        { text: '▶ Persilakan Tim Bicara', callback_data: `mt:open:${roomId}` },
        { text: '✖ Tutup Rapat', callback_data: `mt:end:${roomId}` },
      ]],
    };
  }
  return {
    inline_keyboard: [[
      { text: '✅ Tutup & Rangkum', callback_data: `mt:end:${roomId}` },
      { text: '🤫 Heningkan Ruang', callback_data: `rm:quiet:${roomId}` },
    ]],
  };
}

export function buildTaskReviewKeyboard(taskId) {
  return {
    inline_keyboard: [[
      { text: '✅ Setujui Hasil', callback_data: `tk:ok:${taskId}` },
      { text: '↺ Minta Revisi', callback_data: `tk:rev:${taskId}` },
    ]],
  };
}

export function buildRoomsKeyboard(doc, activeRoomId) {
  const rows = [];
  const rooms = (doc.rooms || []).slice(0, 10);
  for (let i = 0; i < rooms.length; i += 2) {
    rows.push(
      rooms.slice(i, i + 2).map(r => ({
        text: `${r.id === activeRoomId ? '▶ ' : '#'}${r.name}${r.quiet ? ' 🤫' : ''}`.slice(0, 32),
        callback_data: `rm:set:${r.id}`,
      }))
    );
  }
  return { inline_keyboard: rows };
}

export function buildTeamKeyboard(doc, room) {
  const r = room || (doc.rooms || [])[0];
  const peers = (doc.members || []).filter(m => m.active && (!r || r.members.includes(m.id))).slice(0, 8);
  const rows = [];
  for (let i = 0; i < peers.length; i += 2) {
    rows.push(
      peers.slice(i, i + 2).map(m => ({
        text: `${roleEmoji(m.role)} ${m.nickname || m.name.split(/\s+/)[0]} (Lv.${m.skillLevel || 1})`.slice(0, 32),
        callback_data: `emp:info:${m.id}`,
      }))
    );
  }
  rows.push([
    { text: '💬 Upgrade Diskusi Tim', callback_data: 'up:disc' },
    { text: '🚀 Deep Upgrade Tim', callback_data: 'up:deep' },
  ]);
  return { inline_keyboard: rows };
}

export function formatEmployeeMessageForTelegram(doc, msg, { compact = false } = {}) {
  if (!msg || msg.actor === 'owner') return '';
  const m = (doc.members || []).find(x => x.id === msg.actor);
  const name = m?.nickname || m?.name || 'Pegawai';
  const role = m?.role || 'Tim';
  const roomObj = (doc.rooms || []).find(r => r.id === msg.room);
  const roomLabel = roomObj?.name || msg.room || 'Studio';
  const taskObj = msg.task ? (doc.tasks || []).find(t => t.id === msg.task) : null;
  const statusTag = taskObj?.status === 'review' ? ' · 🟡 Siap Tinjau' : taskObj?.status === 'done' ? ' · ✅ Selesai' : '';
  const header = `${roleEmoji(role)} <b>${escapeTgHtml(name)}</b> <i>(${escapeTgHtml(role)})</i> · <code>#${escapeTgHtml(roomLabel)}</code>`
    + (taskObj ? `\n📋 <i>Tugas: ${escapeTgHtml(taskObj.title)}${statusTag}</i>` : '');
  const bodyHtml = markdownToTgHtml(msg.body || '', { compact });
  const fileLine = msg.file?.name ? `\n📎 <code>${escapeTgHtml(msg.file.name)}</code>` : '';
  return `${header}\n\n${bodyHtml}${fileLine}`;
}

export function recordTelegramMessageLinks(doc, links = []) {
  if (!doc || !Array.isArray(links) || !links.length) return false;
  const tg = (doc.telegram ??= {});
  const map = (tg.msgMap && typeof tg.msgMap === 'object' && !Array.isArray(tg.msgMap)) ? tg.msgMap : {};
  for (const lk of links) {
    if (!lk?.chatId || !lk?.tgMessageId || !lk?.actor) continue;
    map[`${lk.chatId}:${lk.tgMessageId}`] = {
      msgId: Number(lk.msgId || 0),
      actor: String(lk.actor),
      room: String(lk.room || 'studio'),
      ...(lk.task ? { task: String(lk.task) } : {}),
    };
  }
  const keys = Object.keys(map);
  if (keys.length > 80) {
    for (const oldKey of keys.slice(0, keys.length - 80)) delete map[oldKey];
  }
  tg.msgMap = map;
  return true;
}

export function resolveTelegramReplyContext(doc, chatId, replyToMsgId) {
  if (!doc?.telegram?.msgMap || !chatId || !replyToMsgId) return null;
  const entry = doc.telegram.msgMap[`${chatId}:${replyToMsgId}`];
  return entry && typeof entry === 'object' ? entry : null;
}

export async function dispatchTelegramMessages(
  doc,
  messages,
  { fetchImpl = fetch, targetChatIds = null, replyToMessageId = null, messageThreadId = null, resolveFile = null } = {}
) {
  const tg = doc?.telegram;
  if (!tg || tg.enabled === false || !validTelegramToken(tg.botToken)) {
    return { dispatched: 0, sentLinks: [], skipped: 'not_configured' };
  }
  const chatIds = normalizeTelegramChatIds(targetChatIds || tg.allowedChatIds || []);
  if (!chatIds.length) return { dispatched: 0, sentLinks: [], skipped: 'no_chat_ids' };
  const mode = normalizeTelegramMirrorMode(tg.mirrorMode);
  const list = (messages || []).filter(m => {
    if (!m || m.actor === 'owner') return false;
    if (!(m.kind === 'chat' || m.file)) return false;
    if (mode === 'focused') {
      const taskObj = m.task ? (doc.tasks || []).find(t => t.id === m.task) : null;
      const activeMt = (doc.meetings || []).some(mt => mt.room === m.room && mt.active);
      const isDirectReply = Boolean(m.replyTo);
      if (!isDirectReply && !activeMt && !m.file && taskObj?.status !== 'review') return false;
    }
    return true;
  });
  if (!list.length) return { dispatched: 0, sentLinks: [], skipped: 'no_messages' };

  let dispatched = 0;
  const sentLinks = [];
  const pushLink = (cid, tgMsgId, m) => {
    if (!tgMsgId) return;
    sentLinks.push({
      chatId: cid,
      tgMessageId: tgMsgId,
      msgId: m.id,
      actor: m.actor,
      room: m.room,
      task: m.task || null,
    });
  };

  for (const m of list) {
    const html = formatEmployeeMessageForTelegram(doc, m, { compact: mode === 'compact' });
    if (!html && !m.file) continue;
    const taskObj = m.task ? (doc.tasks || []).find(t => t.id === m.task) : null;
    const activeMt = (doc.meetings || []).find(mt => mt.room === m.room && mt.active && !mt.awaitingOwnerBrief);
    const posterSpecs = extractPosterSpecsServer(m.body || '').slice(0, 2);
    let replyMarkup = null;
    if (taskObj && taskObj.status === 'review') {
      replyMarkup = buildTaskReviewKeyboard(taskObj.id);
    } else if (activeMt && m === list.at(-1)) {
      replyMarkup = buildMeetingKeyboard(m.room, false);
    }

    // 1. Jika pesan membawa berkas nyata (foto/video/suara/dokumen), resolve dari Storage lalu kirim langsung sebagai media Telegram!
    let resolvedMedia = null;
    if (m.file && typeof resolveFile === 'function') {
      try { resolvedMedia = await resolveFile(m); } catch {}
    }

    for (const cid of chatIds) {
      if (resolvedMedia && (resolvedMedia.bytes || resolvedMedia.url)) {
        const shortEnoughForCaption = html.length <= 920;
        if (shortEnoughForCaption) {
          const mr = await sendTelegramMedia(tg.botToken, cid, {
            bytes: resolvedMedia.bytes || null,
            url: resolvedMedia.url || '',
            fileName: resolvedMedia.fileName || m.file.name,
            mime: resolvedMedia.mime || m.file.mime,
            captionHtml: html,
            replyToMessageId,
            messageThreadId,
            replyMarkup,
            fetchImpl,
          });
          if (mr.ok) {
            dispatched += 1;
            pushLink(cid, mr.messageId, m);
            continue;
          }
        } else {
          const tr = await sendTelegramHtml(tg.botToken, cid, html, {
            fetchImpl,
            replyToMessageId,
            messageThreadId,
          });
          if (tr.ok) {
            dispatched += 1;
            for (const mid of (tr.messageIds || [])) pushLink(cid, mid, m);
          }
          const mr = await sendTelegramMedia(tg.botToken, cid, {
            bytes: resolvedMedia.bytes || null,
            url: resolvedMedia.url || '',
            fileName: resolvedMedia.fileName || m.file.name,
            mime: resolvedMedia.mime || m.file.mime,
            captionHtml: `📎 <b>${escapeTgHtml(m.file.name)}</b>`,
            replyToMessageId,
            messageThreadId,
            replyMarkup,
            fetchImpl,
          });
          if (mr.ok) {
            dispatched += 1;
            pushLink(cid, mr.messageId, m);
          }
          continue;
        }
      }

      // 2. Kirim pesan teks terformat lengkap
      const hasFollowUpAttachment = posterSpecs.length > 0 || (taskObj && ['review', 'done'].includes(taskObj.status) && !m.file && String(m.body || '').length >= 900);
      const r = await sendTelegramHtml(tg.botToken, cid, html, {
        fetchImpl,
        replyToMessageId,
        messageThreadId,
        replyMarkup: hasFollowUpAttachment ? null : replyMarkup,
      });
      if (r.ok) {
        dispatched += 1;
        for (const mid of (r.messageIds || [])) pushLink(cid, mid, m);
      }

      // 3. Jika balasan pegawai berisi blok ```poster, otomatis render & kirim berkas poster vektor (.svg) ke Telegram!
      for (let pi = 0; pi < posterSpecs.length; pi++) {
        const spec = posterSpecs[pi];
        const isLastAtt = pi === posterSpecs.length - 1;
        const pr = await sendTelegramPosterSvg(tg.botToken, cid, spec, {
          captionHtml: `🎨 <b>Poster Hasil Kerja: ${escapeTgHtml(spec.headline)}</b>\n<i>Vektor SVG siap buka/cetak · versi PNG HD 1080p tersedia di Web Ruang Muse</i>`,
          replyToMessageId,
          messageThreadId,
          replyMarkup: isLastAtt ? replyMarkup : null,
          fetchImpl,
        });
        if (pr.ok) {
          dispatched += 1;
          pushLink(cid, pr.messageId, m);
        }
      }

      // 4. Jika hasil tugas panjang selesai (>=900 kar) tanpa lampiran biner/poster, kirim juga berkas dokumen .md siap simpan/teruskan!
      if (!posterSpecs.length && !m.file && taskObj && ['review', 'done'].includes(taskObj.status) && String(m.body || '').length >= 900) {
        const slug = String(taskObj.title || 'hasil-kerja').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 38) || 'hasil-kerja';
        const mdHeader = `# ${taskObj.title}\n\n${m.body}`;
        const dr = await sendTelegramMedia(tg.botToken, cid, {
          bytes: new TextEncoder().encode(mdHeader),
          fileName: `hasil-${slug}.md`,
          mime: 'text/markdown',
          captionHtml: `📄 <b>Dokumen Hasil Lengkap · ${escapeTgHtml(taskObj.title)}</b>`,
          replyToMessageId,
          messageThreadId,
          replyMarkup,
          fetchImpl,
        });
        if (dr.ok) {
          dispatched += 1;
          pushLink(cid, dr.messageId, m);
        }
      }
    }
  }
  if (sentLinks.length) recordTelegramMessageLinks(doc, sentLinks);
  return { dispatched, sentLinks };
}

function chatScopeKey(chatId, threadId = null) {
  return threadId ? `${chatId}:${threadId}` : String(chatId);
}

function findRoomByQuery(doc, query, { chatId = '', threadId = null } = {}) {
  const rooms = doc.rooms || [];
  if (!query) {
    const key = chatId ? chatScopeKey(chatId, threadId) : '';
    const mapped = (key && doc.telegram?.chatRooms?.[key])
      || (chatId && doc.telegram?.chatRooms?.[String(chatId)])
      || doc.telegram?.defaultRoom
      || 'studio';
    return rooms.find(r => r.id === mapped) || rooms[0];
  }
  const q = String(query).trim().toLowerCase().replace(/^#/, '');
  return rooms.find(r => r.id.toLowerCase() === q || r.name.toLowerCase() === q)
    || rooms.find(r => r.name.toLowerCase().includes(q))
    || null;
}

function setRoomForChat(doc, chatId, threadId, roomId) {
  const tg = (doc.telegram ??= {});
  tg.chatRooms = (tg.chatRooms && typeof tg.chatRooms === 'object' && !Array.isArray(tg.chatRooms)) ? tg.chatRooms : {};
  const key = chatScopeKey(chatId, threadId);
  tg.chatRooms[key] = roomId;
  if (!threadId) tg.defaultRoom = roomId;
  const keys = Object.keys(tg.chatRooms);
  if (keys.length > 24) {
    for (const k of keys.slice(0, keys.length - 24)) delete tg.chatRooms[k];
  }
}

function rememberUpdateId(doc, updateId) {
  if (!Number.isSafeInteger(Number(updateId)) || Number(updateId) <= 0) return false;
  const uid = Number(updateId);
  const tg = (doc.telegram ??= {});
  const seen = Array.isArray(tg.seenUpdates) ? tg.seenUpdates : [];
  if (seen.includes(uid)) return true; // duplicate!
  seen.push(uid);
  tg.seenUpdates = seen.slice(-40);
  return false;
}

function renderReviewSummary(doc, nameOf) {
  const reviews = (doc.tasks || []).filter(t => t.status === 'review');
  if (!reviews.length) {
    const open = (doc.tasks || []).filter(t => t.status !== 'done');
    return {
      replyHtml: `✅ Tidak ada tugas yang menunggu tinjauan saat ini.\n<i>Tugas aktif/antrean: ${open.length}.</i>`,
      replyMarkup: buildMenuKeyboard(doc, findRoomByQuery(doc, '')),
    };
  }
  const latest = reviews[0];
  const conc = synthesizeTaskConclusion(doc, latest.id);
  const extra = reviews.length > 1
    ? `\n\n<i>+${reviews.length - 1} tugas lainnya juga menunggu tinjauan:</i>\n` +
      reviews.slice(1, 5).map(t => `• <b>${escapeTgHtml(t.title)}</b> (${escapeTgHtml(nameOf(t.assignee))})`).join('\n')
    : '';
  const summaryBlock = conc?.summary ? `\n\n🧠 <b>Kesimpulan:</b> ${escapeTgHtml(conc.summary.slice(0, 380))}` : '';
  const recBlock = conc?.recommendation ? `\n👉 <b>Rekomendasi:</b> ${escapeTgHtml(conc.recommendation.slice(0, 220))}` : '';
  return {
    replyHtml:
      `🟡 <b>Siap Ditinjau (${reviews.length})</b>\n` +
      `📋 <b>${escapeTgHtml(latest.title)}</b>\n` +
      `👤 Oleh: <b>${escapeTgHtml(nameOf(latest.assignee))}</b>${conc?.confidence ? ` · Self-QA ${conc.confidence}/10` : ''}` +
      `${summaryBlock}${recBlock}${extra}\n\n` +
      `<i>Tekan tombol di bawah untuk langsung menyetujui atau meminta revisi:</i>`,
    replyMarkup: buildTaskReviewKeyboard(latest.id),
  };
}

function renderStatusHtml(doc, activeRoom) {
  const open = (doc.tasks || []).filter(t => t.status !== 'done');
  const review = open.filter(t => t.status === 'review');
  const queued = open.filter(t => t.status === 'queued');
  const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
  const memCount = (activeRoom.memory || []).length;
  const stoppedCount = (activeRoom.stoppedTopics || []).length;
  return (
    `📊 <b>Status ${escapeTgHtml(doc.name)} · #${escapeTgHtml(activeRoom.name)}</b>\n` +
    `• Tugas terbuka: <b>${open.length}</b> (${review.length} siap tinjau · ${queued.length} antrean)\n` +
    `• Rapat aktif: ${activeMt ? `<b>${escapeTgHtml(activeMt.topic)}</b> (${activeMt.awaitingOwnerBrief ? '🎤 menunggu arahan pembuka Anda' : 'Putaran #' + (activeMt.round || 1)})` : 'Tidak ada'}\n` +
    `• Mode ruang: ${activeRoom.quiet ? '🤫 Hening' : '🟢 Aktif'}\n` +
    `• Memori ruang: ${memCount} catatan · ${stoppedCount} topik dihentikan`
  );
}

// Memproses 1 Update masuk dari Telegram Webhook (atau Long-Polling Bridge):
// Mendukung message + callback_query, update_id dedup, swipe-to-reply, Forum Topics, & perintah pro!
export function handleTelegramUpdate({ doc, update }) {
  if (!update || typeof update !== 'object') return { ok: true, ignored: true };
  if (rememberUpdateId(doc, update.update_id)) {
    return { ok: true, ignored: true, duplicate: true };
  }

  const tg = (doc.telegram ??= {});
  const allowed = normalizeTelegramChatIds(tg.allowedChatIds || []);
  const activeMembers = (doc.members || []).filter(m => m.active);
  const nameOf = id => {
    if (id === 'owner') return 'Anda';
    const m = activeMembers.find(x => x.id === id);
    return m?.nickname || m?.name || 'Pegawai';
  };

  // --- 1. CALLBACK QUERY (TOMBOL INLINE 1-TAP) ---
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat?.id != null ? String(cq.message.chat.id) : String(cq.from?.id || '');
    const threadId = cq.message?.message_thread_id || null;
    const cbId = String(cq.id || '');
    const data = String(cq.data || '').trim();
    if (!chatId || !data) return { ok: true, ignored: true };
    if (!allowed.includes(chatId)) {
      return {
        ok: true,
        mutated: false,
        unauthorized: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackAlert: true,
        callbackText: 'Chat ini belum terdaftar sebagai Pemilik studio.',
      };
    }

    tg.lastUpdateAt = new Date().toISOString();
    const parts = data.split(':');
    const [ns, cmd, arg = ''] = parts;
    const activeRoom = findRoomByQuery(doc, ns === 'rm' && cmd === 'set' ? arg : (arg && ['mt', 'st', 'rv', 'tm', 'rm', 'ai'].includes(ns) ? arg : ''), { chatId, threadId })
      || findRoomByQuery(doc, '', { chatId, threadId })
      || doc.rooms[0];
    const roomPeers = activeMembers.filter(m => activeRoom.members.includes(m.id));

    if (ns === 'mt' && cmd === 'quick') {
      const participants = roomPeers.map(m => m.id);
      if (!participants.length) {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Belum ada pegawai di grup ini.' };
      }
      const act = {
        type: 'startMeeting',
        room: activeRoom.id,
        topic: 'Rapat Koordinasi Cepat',
        agenda: '',
        mode: 'simultaneous',
        ownerFirst: true,
        participants,
      };
      change(doc, act, 'owner');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Ruang rapat dibuka (Owner-First)!',
        replyHtml:
          `🎙 <b>Ruang Rapat Dibuka (Owner-First) · #${escapeTgHtml(activeRoom.name)}</b>\n` +
          `Peserta menyimak (${participants.length}): ${escapeTgHtml(participants.map(nameOf).join(', '))}\n\n` +
          `🎤 <b>Kirim arahan pembuka Anda sekarang</b> atau tekan tombol di bawah untuk mempersilakan tim bicara.`,
        replyMarkup: buildMeetingKeyboard(activeRoom.id, true),
      };
    }

    if (ns === 'mt' && cmd === 'open') {
      const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
      if (!activeMt) {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Tidak ada rapat aktif.' };
      }
      const act = { type: 'openMeetingFloor', room: activeRoom.id };
      change(doc, act, 'owner');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Peserta dipersilakan bicara!',
        aiTriggerAction: act,
        replyHtml: `▶ Lantai rapat dibuka untuk <b>${escapeTgHtml(activeMt.topic)}</b>. Peserta sedang menyusun tanggapan…`,
      };
    }

    if (ns === 'mt' && cmd === 'end') {
      const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
      if (!activeMt) {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Rapat sudah selesai.' };
      }
      const syn = synthesizeMeetingConclusion(doc, activeRoom.id);
      const summary = (syn?.summary || 'Rapat ditutup melalui Telegram.').slice(0, 780);
      change(doc, { type: 'endMeeting', room: activeRoom.id, summary }, 'owner');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Rapat ditutup & dirangkum!',
        replyHtml: `✅ <b>Rapat Ditutup · ${escapeTgHtml(activeMt.topic)}</b>\n\n🧠 <b>Kesimpulan (tersimpan permanen):</b>\n${escapeTgHtml(summary)}`,
        replyMarkup: buildMenuKeyboard(doc, activeRoom),
      };
    }

    if (ns === 'rm' && (cmd === 'quiet' || cmd === 'unquiet')) {
      const quiet = cmd === 'quiet';
      change(doc, { type: 'setRoomQuiet', room: activeRoom.id, quiet }, 'owner');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: quiet ? 'Mode Hening aktif!' : 'Diskusi diaktifkan kembali!',
        replyHtml: quiet
          ? `🤫 <b>Mode Hening aktif di #${escapeTgHtml(activeRoom.name)}.</b> Seluruh pegawai berhenti membahas.`
          : `▶ <b>Diskusi di #${escapeTgHtml(activeRoom.name)} diaktifkan kembali.</b>`,
        replyMarkup: buildMenuKeyboard(doc, activeRoom),
      };
    }

    if (ns === 'rm' && cmd === 'list') {
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Pilih grup kerja',
        replyHtml: `💬 <b>Pilih Grup Kerja Aktif</b>\nSaat ini: <b>#${escapeTgHtml(activeRoom.name)}</b>`,
        replyMarkup: buildRoomsKeyboard(doc, activeRoom.id),
      };
    }

    if (ns === 'rm' && cmd === 'set') {
      const target = (doc.rooms || []).find(r => r.id === arg);
      if (!target) {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Grup tidak ditemukan.' };
      }
      setRoomForChat(doc, chatId, threadId, target.id);
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: `Pindah ke #${target.name}`,
        replyHtml: `✅ Ruang Telegram aktif sekarang: <b>#${escapeTgHtml(target.name)}</b> (${target.members.length} anggota).`,
        replyMarkup: buildMenuKeyboard(doc, target),
      };
    }

    if (ns === 'st' && cmd === 'view') {
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Status diperbarui',
        replyHtml: renderStatusHtml(doc, activeRoom),
        replyMarkup: buildMenuKeyboard(doc, activeRoom),
      };
    }

    if (ns === 'rv' && cmd === 'list') {
      const revView = renderReviewSummary(doc, nameOf);
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Daftar tinjauan dibuka',
        ...revView,
      };
    }

    if (ns === 'tk' && cmd === 'ok') {
      const t = (doc.tasks || []).find(x => x.id === arg);
      if (!t || t.status === 'done') {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Tugas sudah selesai atau tidak ditemukan.' };
      }
      change(doc, { type: 'approve', id: t.id }, 'owner');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Hasil disetujui (+20 XP)!',
        replyHtml: `✅ <b>Tugas Disetujui!</b>\n📋 <b>${escapeTgHtml(t.title)}</b>\n👤 ${escapeTgHtml(nameOf(t.assignee))} mendapat XP &amp; hasil dikunci ke Memori Ruang.`,
      };
    }

    if (ns === 'tk' && cmd === 'rev') {
      const t = (doc.tasks || []).find(x => x.id === arg);
      if (!t) {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Tugas tidak ditemukan.' };
      }
      tg.awaitingRevision = (tg.awaitingRevision && typeof tg.awaitingRevision === 'object') ? tg.awaitingRevision : {};
      tg.awaitingRevision[chatScopeKey(chatId, threadId)] = t.id;
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Ketik catatan revisi Anda',
        replyHtml: `↺ <b>Minta Revisi · ${escapeTgHtml(t.title)}</b>\nKetik langsung hal yang perlu diperbaiki oleh <b>${escapeTgHtml(nameOf(t.assignee))}</b> di chat ini (pesan berikutnya otomatis dicatat sebagai instruksi revisi + pelajaran tetap!).\n<i>Ketik /batal untuk membatalkan.</i>`,
      };
    }

    if (ns === 'tm' && cmd === 'list') {
      const lines = roomPeers.map(m => {
        const openCnt = (doc.tasks || []).filter(t => t.assignee === m.id && t.status !== 'done').length;
        return `${roleEmoji(m.role)} <b>${escapeTgHtml(m.name)}</b> (${escapeTgHtml(m.role)}) · Lv.${m.skillLevel || 1} · ${(m.skills || []).length} skill · ${openCnt} tugas`;
      }).join('\n');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: `${roomPeers.length} pegawai siap`,
        replyHtml: `👥 <b>Tim #${escapeTgHtml(activeRoom.name)} (${roomPeers.length})</b>\n\n${lines}\n\n<i>Ketuk pegawai untuk detail, atau langsung ketik namanya di chat tanpa @.</i>`,
        replyMarkup: buildTeamKeyboard(doc, activeRoom),
      };
    }

    if (ns === 'emp' && cmd === 'info') {
      const m = activeMembers.find(x => x.id === arg);
      if (!m) return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Pegawai tidak ditemukan.' };
      const topSkills = (m.skills || []).slice(0, 5).map(sk => `• ${escapeTgHtml(sk.name)} (Lv.${sk.level || 1})`).join('\n') || '• Belum ada skill tercatat';
      const openTasks = (doc.tasks || []).filter(t => t.assignee === m.id && t.status !== 'done');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: m.name,
        replyHtml:
          `${roleEmoji(m.role)} <b>${escapeTgHtml(m.name)}</b> — ${escapeTgHtml(m.role)}\n` +
          `🏅 Lv.${m.skillLevel || 1} (${m.xp || 0} XP) · ${(m.skills || []).length} skill · ${openTasks.length} tugas terbuka\n\n` +
          `<b>Skill Utama:</b>\n${topSkills}\n\n` +
          `<i>Panggil langsung cukup ketik:</i> <code>${escapeTgHtml(m.nickname || m.name.split(/\s+/)[0])} tolong ...</code>`,
      };
    }

    if (ns === 'up' && (cmd === 'disc' || cmd === 'deep')) {
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: cmd === 'disc' ? 'Meng-upgrade diskusi seluruh tim…' : 'Menjalankan Deep Upgrade tim…',
        specialAction: { type: 'selfUpgrade', intensity: cmd === 'disc' ? 'discussion' : 'deep' },
      };
    }

    if (ns === 'ai' && cmd === 'assist') {
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: 'Menjalankan antrean cepat…',
        specialAction: { type: 'smartAssist', roomId: activeRoom.id },
      };
    }

    if (ns === 'fl' && cmd === 'list') {
      const files = (doc.messages || []).filter(m => m.file && m.room === activeRoom.id);
      if (!files.length) {
        return {
          ok: true,
          mutated: true,
          chatId,
          threadId,
          callbackQueryId: cbId,
          callbackText: 'Belum ada berkas di ruang ini',
          replyHtml: `📁 Belum ada berkas terunggah di <b>#${escapeTgHtml(activeRoom.name)}</b>.\n<i>Anda bisa langsung kirim foto, video, suara, atau dokumen ke chat bot ini — otomatis masuk ke Berkas Studio!</i>`,
          replyMarkup: buildMenuKeyboard(doc, activeRoom),
        };
      }
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: `${files.length} berkas tersedia`,
        replyHtml: `📁 <b>Berkas &amp; Media di #${escapeTgHtml(activeRoom.name)} (${files.length})</b>\nKetuk salah satu berkas di bawah agar langsung dikirim ke chat Telegram Anda:`,
        replyMarkup: buildFilesKeyboard(doc, activeRoom),
      };
    }

    if (ns === 'fl' && cmd === 'get') {
      const fileMsg = (doc.messages || []).find(m => m.file?.id === arg);
      if (!fileMsg) {
        return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Berkas tidak ditemukan.' };
      }
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        callbackQueryId: cbId,
        callbackText: `Mengirim ${fileMsg.file.name}…`,
        specialAction: { type: 'sendStudioFile', fileId: arg, roomId: fileMsg.room },
      };
    }

    return { ok: true, mutated: false, chatId, threadId, callbackQueryId: cbId, callbackText: 'Aksi selesai.' };
  }

  // --- 2. PESAN TEKS / MEDIA 2-ARAH (FOTO, VIDEO, SUARA, DOKUMEN) ---
  const msgObj = update.message || update.edited_message || null;
  const chatId = msgObj?.chat?.id != null ? String(msgObj.chat.id) : '';
  const threadId = msgObj?.message_thread_id || null;
  const replyToMessageId = msgObj?.message_id || null;
  const mediaDesc = extractTelegramMediaDescriptor(msgObj);
  let rawText = String(msgObj?.text || msgObj?.caption || '').trim();
  if (!chatId) return { ok: true, ignored: true };
  if (!rawText && !mediaDesc) return { ok: true, ignored: true };

  const botUser = String(tg.botUsername || '').trim().toLowerCase();
  let cleanText = rawText;
  if (botUser && cleanText) {
    cleanText = cleanText.replace(new RegExp(`@${botUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'ig'), '').trim();
  }

  const isAllowed = allowed.includes(chatId);

  // Alur Pairing aman: /pair <6-digit> atau /start <6-digit>
  const pairMatch = cleanText.match(/^\/(?:pair|start)\s+(\d{6})\b/i);
  if (!isAllowed) {
    if (pairMatch && tg.pairingCode && pairMatch[1] === String(tg.pairingCode)) {
      tg.allowedChatIds = normalizeTelegramChatIds([...allowed, chatId]);
      tg.lastUpdateAt = new Date().toISOString();
      const defRoom = findRoomByQuery(doc, '', { chatId, threadId }) || doc.rooms[0];
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `✅ <b>Terhubung ke ${escapeTgHtml(doc.name)}!</b>\nChat ID <code>${escapeTgHtml(chatId)}</code> kini diizinkan mengendalikan seluruh pegawai AI.\n\nKetik nama pegawai langsung tanpa @ (mis. <i>"Raka tolong analisis kompetitor"</i>), kirim foto/video/suara/dokumen langsung, atau tekan tombol menu cepat di bawah:`,
        replyMarkup: buildMenuKeyboard(doc, defRoom),
      };
    }
    return {
      ok: true,
      mutated: false,
      unauthorized: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `🔒 Chat ID <code>${escapeTgHtml(chatId)}</code> belum terdaftar sebagai Pemilik <b>${escapeTgHtml(doc.name)}</b>.\n\nTambahkan ID ini di menu <b>Koneksi → Bot Telegram</b> pada Web Ruang Muse, atau kirim <code>/pair KODE_6_DIGIT</code>.`,
    };
  }

  tg.lastUpdateAt = new Date().toISOString();
  const scopeKey = chatScopeKey(chatId, threadId);

  // Deteksi Swipe-to-Reply ke pesan pegawai di Telegram!
  const repliedTgId = msgObj?.reply_to_message?.message_id || null;
  const replyCtx = repliedTgId ? resolveTelegramReplyContext(doc, chatId, repliedTgId) : null;
  const activeRoom = (replyCtx?.room && (doc.rooms || []).find(r => r.id === replyCtx.room))
    || findRoomByQuery(doc, '', { chatId, threadId })
    || doc.rooms[0];
  const roomPeers = activeMembers.filter(m => activeRoom.members.includes(m.id));

  // Jika pesan membawa lampiran media nyata (foto/video/voice/audio/dokumen) -> serahkan ke pipeline unggah media di index.ts!
  if (mediaDesc) {
    if (mediaDesc.tooLarge) {
      return {
        ok: true,
        mutated: false,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `⚠️ Berkas <b>${escapeTgHtml(mediaDesc.fileName)}</b> terlalu besar untuk diunduh lewat Bot API Telegram (maks. 20 MB). Silakan kompres atau unggah langsung lewat Web Ruang Muse (maks. 25 MB).`,
      };
    }
    if (mediaDesc.unsupported) {
      return {
        ok: true,
        mutated: false,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `⚠️ Format berkas <b>${escapeTgHtml(mediaDesc.fileName)}</b> belum didukung.\nFormat didukung: <code>jpg/png/gif/webp</code>, <code>mp4/webm/mov</code>, <code>mp3/m4a/wav/ogg</code>, <code>pdf/docx/xlsx/pptx/csv/md/txt/json</code>.`,
      };
    }
    let mentions = extractSmartMentions(cleanText, roomPeers);
    let replyToStudioMsgId = null;
    let routedTaskId = null;
    if (replyCtx) {
      if (replyCtx.msgId && (doc.messages || []).some(m => m.id === replyCtx.msgId && m.room === activeRoom.id)) {
        replyToStudioMsgId = replyCtx.msgId;
      }
      if (!mentions.length && replyCtx.actor && roomPeers.some(p => p.id === replyCtx.actor)) {
        mentions = [replyCtx.actor];
      }
      if (replyCtx.task && (doc.tasks || []).some(t => t.id === replyCtx.task && t.status !== 'done')) {
        routedTaskId = replyCtx.task;
      }
    }
    const defaultLabel = mediaDesc.kind === 'photo' ? 'Foto dari Telegram'
      : mediaDesc.kind === 'video' ? 'Video dari Telegram'
      : mediaDesc.kind === 'voice' ? 'Pesan suara dari Telegram — dengarkan dan tindak lanjuti instruksinya'
      : mediaDesc.kind === 'audio' ? 'Audio dari Telegram'
      : `Dokumen dari Telegram: ${mediaDesc.fileName}`;
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      inboundMedia: {
        ...mediaDesc,
        roomId: activeRoom.id,
        roomName: activeRoom.name,
        caption: (cleanText || defaultLabel).slice(0, 3500),
        mentions,
        addressedNames: mentions.map(nameOf),
        replyToStudioMsgId,
        routedTaskId,
      },
    };
  }

  if (!cleanText) return { ok: true, ignored: true };

  // Cek apakah Pemilik membatalkan mode revisi tertunda
  if (/^\/batal\b/i.test(cleanText) && tg.awaitingRevision?.[scopeKey]) {
    delete tg.awaitingRevision[scopeKey];
    return { ok: true, mutated: true, chatId, threadId, replyToMessageId, replyHtml: '✅ Permintaan revisi dibatalkan.' };
  }

  // Tangkap catatan revisi lanjutan setelah menekan tombol "↺ Minta Revisi"
  if (!cleanText.startsWith('/') && tg.awaitingRevision?.[scopeKey]) {
    const revTaskId = tg.awaitingRevision[scopeKey];
    delete tg.awaitingRevision[scopeKey];
    const t = (doc.tasks || []).find(x => x.id === revTaskId);
    if (t) {
      const act = { type: 'reopen', id: t.id, note: cleanText.slice(0, 1500), saveLesson: true };
      change(doc, act, 'owner');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        replyToMessageId,
        aiTriggerAction: act,
        replyHtml: `↺ <b>Catatan revisi dikirim ke ${escapeTgHtml(nameOf(t.assignee))}</b> untuk tugas <i>${escapeTgHtml(t.title)}</i> (+disimpan ke Buku Pelajaran). Sedang diperbaiki…`,
      };
    }
  }

  // --- PERINTAH SLASH TELEGRAM ---
  if (/^\/menu\b/i.test(cleanText)) {
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `🎛 <b>Dasbor Cepat · ${escapeTgHtml(doc.name)}</b>\nRuang aktif: <code>#${escapeTgHtml(activeRoom.name)}</code>${activeRoom.quiet ? ' (🤫 Hening)' : ''}\nPilih aksi 1-tap di bawah atau langsung ketik nama pegawai tanpa <code>@</code>:`,
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }

  if (/^\/(?:start|help)\b/i.test(cleanText)) {
    const roster = roomPeers.map(m => `• <b>${escapeTgHtml(m.nickname || m.name)}</b> — ${escapeTgHtml(m.role)} (Lv.${m.skillLevel || 1})`).join('\n');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml:
        `🏛 <b>${escapeTgHtml(doc.name)} · Bot Diskusi 2-Arah Pro</b>\n` +
        `Ruang aktif: <code>#${escapeTgHtml(activeRoom.name)}</code>${activeRoom.quiet ? ' (🤫 Hening)' : ''}\n` +
        `Chat ID: <code>${escapeTgHtml(chatId)}</code>\n\n` +
        `<b>Pegawai siap dihubungi (sebut nama tanpa @ atau swipe-reply pesan mereka):</b>\n${roster}\n\n` +
        `<b>Perintah Utama:</b>\n` +
        `• <code>/menu</code> — Dasbor tombol 1-tap\n` +
        `• <code>/rapat Topik</code> · <code>/mulai</code> · <code>/putaran</code> · <code>/catat</code> · <code>/tutup</code>\n` +
        `• <code>/tugas Raka Judul</code> · <code>/tinjau</code> · <code>/proyek Target besar</code>\n` +
        `• <code>/poster Konsep</code> · <code>/upgrade</code> · <code>/memori</code>\n` +
        `• <code>/stop</code> · <code>/lanjut</code> · <code>/ruang</code> · <code>/tim</code> · <code>/status</code>`,
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }

  if (/^\/tim\b/i.test(cleanText)) {
    const lines = activeMembers.map(m => {
      const openCnt = (doc.tasks || []).filter(t => t.assignee === m.id && t.status !== 'done').length;
      return `${roleEmoji(m.role)} <b>${escapeTgHtml(m.name)}</b> (${escapeTgHtml(m.role)}) · Lv.${m.skillLevel || 1} · ${(m.skills || []).length} skill · ${openCnt} tugas`;
    }).join('\n');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `👥 <b>Tim Aktif ${escapeTgHtml(doc.name)} (${activeMembers.length})</b>\n\n${lines}\n\n<i>Tip: Cukup sebut nama mereka tanpa @ atau ketuk tombol di bawah.</i>`,
      replyMarkup: buildTeamKeyboard(doc, activeRoom),
    };
  }

  if (/^\/ruang\b/i.test(cleanText)) {
    const q = cleanText.replace(/^\/ruang\s*/i, '').trim();
    if (!q) {
      const list = (doc.rooms || []).map(r => `${r.id === activeRoom.id ? '▶' : '•'} <b>#${escapeTgHtml(r.name)}</b> (${r.members.length} anggota)${r.quiet ? ' · 🤫 Hening' : ''}`).join('\n');
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `💬 <b>Daftar Grup Kerja</b>\n${list}\n\nKetuk grup di bawah atau ketik <code>/ruang NamaGrup</code>:`,
        replyMarkup: buildRoomsKeyboard(doc, activeRoom.id),
      };
    }
    const target = findRoomByQuery(doc, q);
    if (!target) {
      return {
        ok: true,
        mutated: false,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `⚠️ Grup "${escapeTgHtml(q)}" tidak ditemukan. Pilih dari daftar berikut:`,
        replyMarkup: buildRoomsKeyboard(doc, activeRoom.id),
      };
    }
    setRoomForChat(doc, chatId, threadId, target.id);
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `✅ Ruang Telegram dipindahkan ke <b>#${escapeTgHtml(target.name)}</b> (${target.members.length} anggota).`,
      replyMarkup: buildMenuKeyboard(doc, target),
    };
  }

  if (/^\/status\b/i.test(cleanText)) {
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: renderStatusHtml(doc, activeRoom),
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }

  if (/^\/(?:tinjau|review)\b/i.test(cleanText)) {
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      ...renderReviewSummary(doc, nameOf),
    };
  }

  if (/^\/setujui\b/i.test(cleanText)) {
    const targetTask = (replyCtx?.task && (doc.tasks || []).find(t => t.id === replyCtx.task && t.status !== 'done'))
      || (doc.tasks || []).find(t => t.status === 'review');
    if (!targetTask) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Tidak ada tugas berstatus siap tinjau untuk disetujui.' };
    }
    change(doc, { type: 'approve', id: targetTask.id }, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `✅ <b>Tugas Disetujui!</b>\n📋 <b>${escapeTgHtml(targetTask.title)}</b> (${escapeTgHtml(nameOf(targetTask.assignee))}) selesai &amp; tercatat di Memori Ruang.`,
    };
  }

  if (/^\/revisi\b/i.test(cleanText)) {
    const note = cleanText.replace(/^\/revisi\s*/i, '').trim();
    const targetTask = (replyCtx?.task && (doc.tasks || []).find(t => t.id === replyCtx.task))
      || (doc.tasks || []).find(t => t.status === 'review');
    if (!targetTask) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Tidak ada tugas siap tinjau. Swipe-reply pesan hasil tugas atau buka /tinjau.' };
    }
    if (!note) {
      tg.awaitingRevision = (tg.awaitingRevision && typeof tg.awaitingRevision === 'object') ? tg.awaitingRevision : {};
      tg.awaitingRevision[scopeKey] = targetTask.id;
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `↺ Kirim catatan revisi Anda untuk <b>${escapeTgHtml(targetTask.title)}</b> (pesan berikutnya otomatis dikirim ke ${escapeTgHtml(nameOf(targetTask.assignee))}).`,
      };
    }
    const act = { type: 'reopen', id: targetTask.id, note: note.slice(0, 1500), saveLesson: true };
    change(doc, act, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      aiTriggerAction: act,
      replyHtml: `↺ <b>Revisi diminta pada ${escapeTgHtml(nameOf(targetTask.assignee))}</b> untuk <i>${escapeTgHtml(targetTask.title)}</i> (+tersimpan di Buku Pelajaran).`,
    };
  }

  if (/^\/memori\b/i.test(cleanText)) {
    const note = cleanText.replace(/^\/memori\s*/i, '').trim();
    if (!note) {
      const mems = (activeRoom.memory || []).slice(-8).reverse();
      const stopped = (activeRoom.stoppedTopics || []).slice(-5).reverse();
      const memLines = mems.length ? mems.map(x => `• ${escapeTgHtml(x.text)}`).join('\n') : '<i>Belum ada memori tercatat.</i>';
      const stopLines = stopped.length ? `\n\n🚫 <b>Topik Dihentikan:</b>\n` + stopped.map(x => `• ${escapeTgHtml(x.text)}`).join('\n') : '';
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `🧠 <b>Memori Permanen #${escapeTgHtml(activeRoom.name)}</b>\n${memLines}${stopLines}\n\n<i>Tambah memori permanen:</i> <code>/memori Target margin minimal 55%</code>`,
      };
    }
    change(doc, { type: 'addRoomMemory', room: activeRoom.id, text: note.slice(0, 260), kind: 'decision' }, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `🧠 <b>Memori Permanen Tersimpan</b> di <b>#${escapeTgHtml(activeRoom.name)}</b>:\n<i>"${escapeTgHtml(note.slice(0, 260))}"</i>\nSemua pegawai otomatis mematuhinya di diskusi &amp; tugas mendatang.`,
    };
  }

  if (/^\/(?:stop|hening|diam)\b/i.test(cleanText)) {
    const reason = cleanText.replace(/^\/(?:stop|hening|diam)\s*/i, '').trim();
    const act = { type: 'setRoomQuiet', room: activeRoom.id, quiet: true, ...(reason ? { reason } : {}) };
    change(doc, act, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `🤫 <b>Mode Hening aktif di #${escapeTgHtml(activeRoom.name)}.</b>\nSeluruh pegawai berhenti membahas sampai Anda mengirim /lanjut, memanggil nama pegawai baru, atau memberi tugas.`,
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }

  if (/^\/lanjut\b/i.test(cleanText)) {
    change(doc, { type: 'setRoomQuiet', room: activeRoom.id, quiet: false }, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `▶ <b>Diskusi di #${escapeTgHtml(activeRoom.name)} diaktifkan kembali.</b> Tim siap merespons instruksi Anda.`,
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }

  if (/^\/rapat\b/i.test(cleanText)) {
    const topic = cleanText.replace(/^\/rapat\s*/i, '').trim().slice(0, 140) || 'Rapat Koordinasi Tim';
    const participants = roomPeers.map(m => m.id);
    if (!participants.length) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Belum ada pegawai aktif di grup ini.' };
    }
    const act = {
      type: 'startMeeting',
      room: activeRoom.id,
      topic,
      agenda: '',
      mode: 'simultaneous',
      ownerFirst: true,
      participants,
    };
    change(doc, act, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml:
        `🎙 <b>Ruang Rapat Dibuka (Owner-First)</b>\n` +
        `Topik: <b>${escapeTgHtml(topic)}</b>\n` +
        `Peserta siap menyimak (${participants.length}): ${escapeTgHtml(participants.map(nameOf).join(', '))}\n\n` +
        `🎤 <b>Silakan kirim arahan pembuka Anda sekarang</b> agar seluruh pegawai membaca &amp; mengikuti instruksi Anda dengan tepat (atau tekan tombol di bawah / ketik /mulai).`,
      replyMarkup: buildMeetingKeyboard(activeRoom.id, true),
    };
  }

  if (/^\/mulai\b/i.test(cleanText)) {
    const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
    if (!activeMt) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Belum ada rapat aktif di grup ini. Mulai dulu dengan <code>/rapat Topik rapat</code>.' };
    }
    const brief = cleanText.replace(/^\/mulai\s*/i, '').trim();
    const act = { type: 'openMeetingFloor', room: activeRoom.id, ...(brief ? { brief } : {}) };
    change(doc, act, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      aiTriggerAction: act,
      replyHtml: `▶ Lantai rapat dibuka untuk <b>${escapeTgHtml(activeMt.topic)}</b>. Peserta sedang menyusun masukan…`,
    };
  }

  if (/^\/putaran\b/i.test(cleanText)) {
    const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
    if (!activeMt) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Belum ada rapat aktif di grup ini.' };
    }
    const prompt = cleanText.replace(/^\/putaran\s*/i, '').trim() || 'Lanjutkan evaluasi solusi & tajamkan rekomendasi eksekusi.';
    const act = { type: 'nextMeetingRound', room: activeRoom.id, prompt: prompt.slice(0, 800) };
    change(doc, act, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      aiTriggerAction: act,
      replyHtml: `🔄 <b>Putaran #${activeMt.round} dimulai</b> · <i>${escapeTgHtml(prompt.slice(0, 180))}</i>\nPeserta sedang menyusun tanggapan…`,
    };
  }

  if (/^\/catat\b/i.test(cleanText)) {
    const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
    const noteText = cleanText.replace(/^\/catat\s*/i, '').trim();
    if (!activeMt) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Tidak ada rapat aktif. Gunakan <code>/memori catatan</code> untuk menyimpan catatan grup.' };
    }
    if (!noteText) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: 'Format: <code>/catat Margin promo dikunci minimal 55%</code>' };
    }
    change(doc, { type: 'addMeetingNote', room: activeRoom.id, text: noteText.slice(0, 240) }, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `📌 <b>Dicatat ke Papan Tulis Rapat:</b>\n• ${escapeTgHtml(noteText.slice(0, 240))}`,
    };
  }

  if (/^\/tutup\b/i.test(cleanText)) {
    const activeMt = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
    if (!activeMt) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Tidak ada rapat aktif di grup ini.' };
    }
    const manualSummary = cleanText.replace(/^\/tutup\s*/i, '').trim();
    const syn = synthesizeMeetingConclusion(doc, activeRoom.id);
    const summary = (manualSummary || syn?.summary || 'Rapat ditutup melalui Telegram.').slice(0, 780);
    change(doc, { type: 'endMeeting', room: activeRoom.id, summary }, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `✅ <b>Rapat Ditutup · ${escapeTgHtml(activeMt.topic)}</b>\n\n🧠 <b>Kesimpulan (tersimpan di Memori Grup):</b>\n${escapeTgHtml(summary)}`,
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }

  if (/^\/proyek\b/i.test(cleanText)) {
    const goal = cleanText.replace(/^\/proyek\s*/i, '').trim();
    if (!goal) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: 'Format: <code>/proyek Peluncuran kampanye kopi Ramadan target 500 order</code>' };
    }
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      specialAction: { type: 'orchestrateGoal', goal: goal.slice(0, 400), roomId: activeRoom.id },
    };
  }

  if (/^\/upgrade\b/i.test(cleanText)) {
    const arg = cleanText.replace(/^\/upgrade\s*/i, '').trim().toLowerCase();
    const intensity = /deep|penuh|master/.test(arg) ? 'deep' : 'discussion';
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      specialAction: { type: 'selfUpgrade', intensity },
    };
  }

  if (/^\/berkas\b/i.test(cleanText)) {
    const files = (doc.messages || []).filter(m => m.file && m.room === activeRoom.id);
    if (!files.length) {
      return {
        ok: true,
        mutated: true,
        chatId,
        threadId,
        replyToMessageId,
        replyHtml: `📁 Belum ada berkas di <b>#${escapeTgHtml(activeRoom.name)}</b>.\n<i>Kirim langsung foto, video, pesan suara, atau dokumen ke bot ini agar tersimpan otomatis di studio &amp; dibaca tim!</i>`,
        replyMarkup: buildMenuKeyboard(doc, activeRoom),
      };
    }
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `📁 <b>Berkas &amp; Media #${escapeTgHtml(activeRoom.name)} (${files.length})</b>\nKetuk berkas di bawah untuk mengirim ulang langsung ke Telegram:`,
      replyMarkup: buildFilesKeyboard(doc, activeRoom),
    };
  }

  if (/^\/poster\b/i.test(cleanText)) {
    const prompt = cleanText.replace(/^\/poster\s*/i, '').trim();
    if (!prompt) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: 'Format: <code>/poster Promo Kopi Gula Aren Diskon 35% akhir pekan</code>' };
    }
    const spec = buildAutoPosterSpec({ title: prompt, detail: prompt, studioName: doc.name });
    const md = `🎨 **Poster Visual: ${spec.title}**\n${spec.subtitle ? spec.subtitle + '\n\n' : '\n'}\`\`\`poster\n${JSON.stringify(spec, null, 2)}\n\`\`\``;
    const act = { type: 'message', room: activeRoom.id, body: md, mentions: [] };
    change(doc, act, 'owner');
    const bullets = (spec.bullets || []).map(b => `  • ${escapeTgHtml(b)}`).join('\n');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      posterSpec: spec,
      replyHtml:
        `🎨 <b>Poster Visual Diterbitkan ke #${escapeTgHtml(activeRoom.name)}!</b>\n\n` +
        `<b>${escapeTgHtml(spec.title)}</b>\n` +
        (spec.subtitle ? `<i>${escapeTgHtml(spec.subtitle)}</i>\n` : '') +
        (bullets ? `\n${bullets}\n` : '') +
        (spec.cta ? `\n👉 <b>CTA:</b> ${escapeTgHtml(spec.cta)}` : '') +
        `\n\n<i>Berkas poster vektor (.svg) dikirim langsung di bawah; versi PNG HD 1080p juga tampil di Web Ruang Muse.</i>`,
    };
  }

  if (/^\/tugas\b/i.test(cleanText)) {
    const rest = cleanText.replace(/^\/tugas\s*/i, '').trim();
    if (!rest) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: 'Format: <code>/tugas Raka Analisis 3 kompetitor kopi minggu ini</code>' };
    }
    const pickedIds = extractSmartMentions(rest, roomPeers);
    let assigneeId = pickedIds[0] || '';
    if (!assigneeId) {
      const rec = recommendBestAssignee(doc, { title: rest, room: activeRoom.id });
      assigneeId = rec?.memberId || roomPeers[0]?.id || '';
    }
    if (!assigneeId) {
      return { ok: true, mutated: false, chatId, threadId, replyToMessageId, replyHtml: '⚠️ Tidak ada pegawai aktif untuk diberi tugas.' };
    }
    const assigneeObj = roomPeers.find(m => m.id === assigneeId);
    const title = rest.slice(0, 140);
    const act = {
      type: 'task',
      room: activeRoom.id,
      title,
      detail: rest,
      assignee: assigneeId,
      priority: 'normal',
      kind: 'umum',
    };
    change(doc, act, 'owner');
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      aiTriggerAction: act,
      replyHtml: `📋 <b>Tugas dibuat untuk ${escapeTgHtml(assigneeObj?.name || 'Pegawai')}</b> (${escapeTgHtml(assigneeObj?.role || '')})\nJudul: <i>${escapeTgHtml(title)}</i>\n⏳ Sedang diproses — hasilnya akan langsung dikirim ke sini.`,
    };
  }

  // --- 3. PESAN DISKUSI / ARAHAN ALAMI (TANPA PERLU "@", MENDUKUNG SWIPE-REPLY!) ---
  const isStop = detectOwnerStopIntent(cleanText);
  const isResume = activeRoom.quiet && detectOwnerResumeIntent(cleanText);
  let mentions = isStop ? [] : extractSmartMentions(cleanText, roomPeers);
  let replyToStudioMsgId = null;
  let routedTaskId = null;

  if (!isStop && replyCtx) {
    if (replyCtx.msgId && (doc.messages || []).some(m => m.id === replyCtx.msgId && m.room === activeRoom.id)) {
      replyToStudioMsgId = replyCtx.msgId;
    }
    if (!mentions.length && replyCtx.actor && roomPeers.some(p => p.id === replyCtx.actor)) {
      mentions = [replyCtx.actor];
    }
    if (replyCtx.task && (doc.tasks || []).some(t => t.id === replyCtx.task && t.status !== 'done')) {
      routedTaskId = replyCtx.task;
    }
  }

  const activeMtBefore = (doc.meetings || []).find(mt => mt.room === activeRoom.id && mt.active);
  const wasAwaitingOwnerBrief = Boolean(activeMtBefore?.awaitingOwnerBrief && !routedTaskId && !isStop);

  const act = {
    type: 'message',
    room: activeRoom.id,
    body: cleanText.slice(0, 3500),
    mentions,
    ...(replyToStudioMsgId ? { replyTo: replyToStudioMsgId } : {}),
    ...(routedTaskId ? { task: routedTaskId } : {}),
  };
  change(doc, act, 'owner');

  if (isStop) {
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      replyHtml: `🤫 <b>Siap! Mode Hening aktif di #${escapeTgHtml(activeRoom.name)}.</b>\nSeluruh pegawai berhenti membahas dan topik ini sudah dicatat di larangan memori grup.`,
      replyMarkup: buildMenuKeyboard(doc, activeRoom),
    };
  }
  if (isResume) {
    return {
      ok: true,
      mutated: true,
      chatId,
      threadId,
      replyToMessageId,
      aiTriggerAction: act,
      replyHtml: `▶ Diskusi di <b>#${escapeTgHtml(activeRoom.name)}</b> diaktifkan kembali.`,
    };
  }

  return {
    ok: true,
    mutated: true,
    chatId,
    threadId,
    replyToMessageId,
    aiTriggerAction: act,
    addressedNames: mentions.map(nameOf),
    wasAwaitingOwnerBrief,
    roomId: activeRoom.id,
    roomName: activeRoom.name,
  };
}
