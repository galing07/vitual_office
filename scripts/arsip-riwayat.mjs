#!/usr/bin/env node
// J-6 (Fase 2) — Ekspor riwayat lalu pangkas pesan lama dari dokumen aktif.
//
// CARA PAKAI (baca berkas, tulis 2 berkas arsip — TIDAK menyentuh live):
//   node scripts/arsip-riwayat.mjs --masukan <dokumen.json> \
//     [--sebelum-id <id-pesan> | --sebelum-tanggal <ISO>] \
//     [--simpan-terakhir <N, default 1000>] [--keluaran-dir <dir, default .>]
//
// MASUKAN: berkas JSON berisi dokumen studio mentah, atau pembungkus
//   {document: {...}} / {document: {...}, revision: N}.
//   Dokumen diperoleh dari Supabase Dashboard (Table Editor -> muse_workspaces
//   -> salin kolom document baris studio) atau SQL:
//     SELECT document FROM muse_workspaces WHERE owner_id = '<uuid>';
//
// KELUARAN (2 berkas, tidak ada yang ditimpa ke live):
//   <studio>-arsip-<cap-waktu>.json ......... arsip pesan lama (verifikasi dulu!)
//   <studio>-dokumen-pangkas-<cap-waktu>.json  salinan dokumen TANPA pesan arsip
// PEMANGKASAN LIVE (menerapkan dokumen pangkas ke DB) HANYA sesudah arsip
// terverifikasi + instruksi eksplisit owner — BUKAN di fase ini, BUKAN oleh
// skrip ini.
//
// ATURAN ARSIP (lihat archiveOldMessages di scripts/archive-lib.mjs): hanya pesan chat
// polos (kind chat, tanpa tugas, tanpa berkas) yang lebih tua dari batas yang
// diarsipkan; N pesan terbaru, utas tugas, pesan berberkas, dan pesan event
// SELALU dipertahankan di dokumen aktif.
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {archiveOldMessages} from './archive-lib.mjs';

const args = process.argv.slice(2);
const opt = (name, def = null) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};
const usage = () => {
  console.error('Pakai: node scripts/arsip-riwayat.mjs --masukan <dokumen.json> [--sebelum-id N | --sebelum-tanggal ISO] [--simpan-terakhir N] [--keluaran-dir dir]');
  process.exit(2);
};

const input = opt('--masukan');
if (!input) usage();
const beforeIdRaw = opt('--sebelum-id');
const beforeAt = opt('--sebelum-tanggal');
const keepLast = Number(opt('--simpan-terakhir', '1000'));
const outDir = opt('--keluaran-dir', '.');
if (beforeIdRaw === null && beforeAt === null) {
  console.error('Tentukan batas arsip: --sebelum-id <id-pesan> atau --sebelum-tanggal <ISO>.');
  usage();
}
const beforeId = beforeIdRaw === null ? null : Number(beforeIdRaw);
if (beforeId !== null && !Number.isSafeInteger(beforeId)) { console.error('--sebelum-id harus bilangan bulat.'); process.exit(2); }
if (!Number.isSafeInteger(keepLast) || keepLast < 0) { console.error('--simpan-terakhir harus bilangan bulat >= 0.'); process.exit(2); }

const raw = JSON.parse(await readFile(input, 'utf8'));
const doc = raw && typeof raw === 'object' && raw.document ? raw.document : raw;
if (!doc || !Array.isArray(doc.messages)) { console.error('Masukan bukan dokumen studio (tidak ada messages[]).'); process.exit(1); }

const {archive, pruned, archivedIds} = archiveOldMessages(doc, {beforeId, beforeAt, keepLast});
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const slug = String(doc.name || 'studio').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'studio';
await mkdir(outDir, {recursive: true});
const archivePath = `${outDir}/${slug}-arsip-${stamp}.json`;
const prunedPath = `${outDir}/${slug}-dokumen-pangkas-${stamp}.json`;
await writeFile(archivePath, JSON.stringify(archive, null, 2) + '\n');
await writeFile(prunedPath, JSON.stringify(pruned, null, 2) + '\n');
console.log(`Dokumen: ${doc.name || 'Ruang Muse'} (${doc.messages.length} pesan)`);
console.log(`Diarsipkan: ${archive.count} pesan (id ${archive.firstId ?? '-'}..${archive.lastId ?? '-'}) -> ${archivePath}`);
console.log(`Dokumen pangkas: ${pruned.messages.length} pesan tersisa -> ${prunedPath}`);
console.log('CATATAN: arsip WAJIB diverifikasi dulu; dokumen pangkas BELUM diterapkan ke live (butuh instruksi eksplisit owner).');
