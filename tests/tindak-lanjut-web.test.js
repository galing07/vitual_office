// Tes tindak lanjut Fase 2 web (Ruang Muse 3.9): paging web R-8 — muat awal
// capped, merge per id, muat halaman lama (hasMore/cursor), pulih celah,
// plus J-5 satu sumber versi.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeMessages, mergePagedState, walkOlderPages, selectOlderPage, needsGapFill} from '../dist/ux-helpers.js';
import {PAGE_LIMIT} from '../dist/auth.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const msg = id => ({id, room: 'studio', actor: 'owner', kind: 'chat', body: 'pesan ' + id, at: '2026-12-06T21:00:00.000Z'});

// Server tiruan: snapshot maju (after/cursor/limit) seperti backend/team.js.
function fakeServer(total) {
  const all = Array.from({length: total}, (_, i) => msg(i + 1));
  return async ({after = 0, limit = 100}) => {
    const rest = all.filter(m => m.id > after);
    const page = rest.slice(0, limit);
    return {messages: page, cursor: page.at(-1)?.id ?? after, hasMore: page.length < rest.length};
  };
}

test('R-8: PAGE_LIMIT = 100 (samakan default pegawai di server Fase 2)', () => {
  assert.equal(PAGE_LIMIT, 100);
});

test('R-8: mergeMessages gabung per id, incoming menang, urut naik', () => {
  const merged = mergeMessages([msg(1), msg(2), msg(3)], [{...msg(3), body: 'baru'}, msg(4)]);
  assert.deepEqual(merged.map(m => m.id), [1, 2, 3, 4]);
  assert.equal(merged[2].body, 'baru');
  assert.deepEqual(mergeMessages([msg(2)], [msg(1)]).map(m => m.id), [1, 2]);
  assert.deepEqual(mergeMessages(null, [msg(5)]).map(m => m.id), [5]);
});

test('R-8: mergePagedState — koleksi lain dari snapshot masuk, pesan union', () => {
  const local = {revision: 10, rooms: [{id: 'a'}], messages: [msg(1), msg(2)]};
  const incoming = {revision: 11, rooms: [{id: 'a'}, {id: 'b'}], messages: [msg(2), msg(3)]};
  const out = mergePagedState(local, incoming);
  assert.equal(out.revision, 11);
  assert.equal(out.rooms.length, 2);
  assert.deepEqual(out.messages.map(m => m.id), [1, 2, 3]);
});

test('R-8: walkOlderPages — satu halaman lama dari 250 pesan (beforeId=151)', async () => {
  const fetchPage = fakeServer(250);
  const {older, reached} = await walkOlderPages(fetchPage, {after: 0, beforeId: 151, limit: 100});
  assert.equal(reached, true);
  assert.deepEqual(older.map(m => m.id).slice(0, 3), [1, 2, 3]);
  assert.equal(older.at(-1).id, 150, 'halaman yang mengangkangi beforeId ikut disaring');
  assert.deepEqual(selectOlderPage(older, 100).map(m => m.id).slice(0, 3), [51, 52, 53]);
  assert.equal(selectOlderPage(older, 100).length, 100);
  assert.equal(selectOlderPage(older, 100).at(-1).id, 150);
});

test('R-8: walkOlderPages — halaman terakhir parsial + habis (beforeId=51, lalu 1)', async () => {
  const fetchPage = fakeServer(250);
  const second = await walkOlderPages(fetchPage, {after: 0, beforeId: 51, limit: 100});
  assert.equal(second.reached, true);
  assert.deepEqual(selectOlderPage(second.older, 100).map(m => m.id), Array.from({length: 50}, (_, i) => i + 1));
  const none = await walkOlderPages(fetchPage, {after: 0, beforeId: 1, limit: 100});
  assert.equal(none.reached, true);
  assert.deepEqual(none.older, [], 'tidak ada pesan lebih lama dari id 1');
});

test('R-8: walkOlderPages — berhenti di hasMore=false (dokumen kecil)', async () => {
  const fetchPage = fakeServer(30);
  const {older, reached} = await walkOlderPages(fetchPage, {after: 0, beforeId: 25, limit: 100});
  assert.equal(reached, true);
  assert.deepEqual(older.map(m => m.id), Array.from({length: 24}, (_, i) => i + 1));
});

test('R-8: walkOlderPages — batas langkah mencegah jalan tanpa ujung', async () => {
  let calls = 0;
  const endless = async () => { calls++; return {messages: [msg(calls)], cursor: calls, hasMore: true}; };
  const {reached} = await walkOlderPages(endless, {after: 0, beforeId: 99999, limit: 100, maxSteps: 5});
  assert.equal(reached, false);
  assert.equal(calls, 5);
});

test('R-8: needsGapFill — hanya bila halaman tail penuh dan lebih baru dari lokal', () => {
  const fullPage = Array.from({length: 100}, (_, i) => msg(151 + i));
  assert.equal(needsGapFill(150, fullPage, 100), true, '151..250 vs lokal maks 150');
  assert.equal(needsGapFill(160, fullPage, 100), false, 'tumpang tindih dengan lokal');
  assert.equal(needsGapFill(150, fullPage.slice(0, 50), 100), false, 'halaman tidak penuh');
  assert.equal(needsGapFill(null, fullPage, 100), false, 'tanpa lokal: tidak ada celah');
});

test('R-8: wiring ui.js — muat awal + poll + fast-sync + stream capped, merge per id', () => {
  const ui = read('../dist/ui.js');
  const auth = read('../dist/auth.js');
  // Muat awal capped.
  assert.match(ui, /await apiPage\(\{tail:true,limit:PAGE_LIMIT\}\)/, 'start(): ?tail=1&limit=100');
  // Poll + fast-sync capped + short-circuit sinceRevision dipertahankan.
  assert.match(ui, /apiPage\(\{tail:true,limit:PAGE_LIMIT,sinceRevision:s\.revision\}\)/, 'poll/fast-sync capped + sinceRevision');
  assert.doesNotMatch(ui, /api\(undefined,s\.revision\)/, 'tidak ada lagi GET /agent tanpa paging');
  // Stream capped.
  assert.match(ui, /connectStream\(\{\s*sinceRevision:s\.revision,\s*tail:true,limit:PAGE_LIMIT,/, 'stream: tail+limit');
  assert.match(auth, /if\(tail\)qs\.set\('tail','1'\)/, 'connectStream meneruskan tail ke /stream');
  assert.match(auth, /if\(Number\.isSafeInteger\(limit\)\)qs\.set\('limit',String\(limit\)\)/, 'connectStream meneruskan limit ke /stream');
  // Merge, bukan replace penuh.
  assert.match(ui, /function applyIncomingState\(next,\{merge=false\}=\{\}\)/, 'applyIncomingState punya opsi merge');
  assert.match(ui, /if\(merge&&s\)next=mergePagedState\(s,next\)/, 'merge per id saat merge=true');
  assert.match(ui, /applyIncomingState\(next,\{merge:true\}\)/, 'poll memanggil merge');
  assert.match(ui, /applyIncomingState\(data,\{merge:true\}\)/, 'stream memanggil merge');
  // Muat halaman lama.
  assert.match(ui, /walkOlderPages\(o=>apiPage\(o\),\{after:0,beforeId:oldest,limit:PAGE_LIMIT\}\)/, 'jalan maju after=0 + limit');
  assert.match(ui, /selectOlderPage\(older,PAGE_LIMIT\)/, 'satu halaman lama per klik');
  assert.match(ui, /olderExhausted=true/, 'flag habis saat jalan membuktikan tidak ada yang lebih lama');
  assert.match(ui, /needsGapFill\(prevMax,incomingMsgs,PAGE_LIMIT\)/, 'deteksi celah tail penuh');
  assert.match(ui, /void recoverGap\(\)/, 'celah dipulihkan');
});

test('R-8: wiring ui.js — tombol "Pesan sebelumnya" tampil selama server mungkin punya yang lebih lama', () => {
  const ui = read('../dist/ui.js');
  assert.match(ui, /moreLocal\|\|!olderExhausted/, 'tombol tampil bila lokal belum terungkap ATAU server mungkin punya lama');
  assert.match(ui, /olderLoading\?'Memuat…':'Pesan sebelumnya'/, 'label memuat saat fetch halaman lama');
  assert.match(ui, /if\(olderLoading\|\|olderExhausted\)return/, 'klik ganda / sesudah habis ditolak');
  assert.match(ui, /const p=loadOlderMessages\(\);draw\(\);/, 'draw menampilkan "Memuat…" sebelum await');
});

test('R-8: muat ulang penuh sesudah mutasi tetap menandai olderExhausted', () => {
  const ui = read('../dist/ui.js');
  assert.match(ui, /s=result;ownerId=result\.owner;olderExhausted=true;/, 'mutate: respons POST penuh');
  assert.match(ui, /s=await api\(\);olderExhausted=true;/, 'muat ulang penuh sesudah unggah/poster');
});

test('J-5: satu sumber versi — package.json 3.9, README 3.9 + ronde v13', () => {
  const pkg = JSON.parse(read('../package.json'));
  assert.equal(pkg.version, '3.9');
  const readme = read('../README.md');
  assert.match(readme, /# Ruang Muse \(v3\.9 · OpenAPI 1\.8\.1\)/);
  assert.match(readme, /v13/, 'ronde commit v13 tercatat di README');
  assert.doesNotMatch(readme, /v3\.0/, 'tidak ada lagi v3.0 basi');
});
