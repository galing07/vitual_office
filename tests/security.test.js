import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOwnerEmails, ownerAllowed, allowedOrigin, corsHeaders, tokenExpiry, employeeTokenStatus, validISODate, messageLimitReached, sha256Hex, TOKEN_TTL_MS} from '../backend/security.js';
import {issueOwner, verifyOwner} from '../backend/bridge.js';
import {seal, unseal, serveFile, syncDrive} from '../backend/google-drive.js';
import {fresh} from '../dist/team.js';

const day = 86400000, now = Date.now();

// T-01: allowlist pendaftaran (logika yang dipakai backend/index.ts).
test('Allowlist pendaftaran: email terdaftar lolos, asing ditolak, tanpa secret = mode lama', () => {
  assert.deepEqual(parseOwnerEmails('Owner@Example.com , lain@example.com'), ['owner@example.com', 'lain@example.com']);
  assert.equal(parseOwnerEmails(''), null);
  assert.equal(parseOwnerEmails(undefined), null);
  const list = parseOwnerEmails('owner@example.com');
  assert.equal(ownerAllowed('owner@example.com', list), true);
  assert.equal(ownerAllowed('OWNER@EXAMPLE.COM', list), true);
  assert.equal(ownerAllowed('asing@example.com', list), false);
  assert.equal(ownerAllowed('asing@example.com', null), true); // mode lama
  assert.equal(ownerAllowed('', list), false);
});

// S-02: CORS allowlist.
test('CORS: origin diizinkan digema, origin asing dan tanpa origin tanpa header', () => {
  const allowed = ['https://studio.example.com', 'https://alt.studio.example.com'];
  assert.equal(corsHeaders('https://studio.example.com', allowed)['Access-Control-Allow-Origin'], 'https://studio.example.com');
  assert.equal(corsHeaders('https://studio.example.com', allowed).Vary, 'Origin');
  assert.equal(corsHeaders('https://evil.example', allowed)['Access-Control-Allow-Origin'], undefined);
  assert.equal(corsHeaders(null, allowed)['Access-Control-Allow-Origin'], undefined);
  assert.equal(allowedOrigin('https://studio.example.com/drive', allowed), null); // path bukan origin
});

// S-01: masa berlaku token pegawai + grandfather.
test('Token pegawai: berlaku 90 hari, kedaluwarsa ditolak, token lama tanpa tanggal diberi tenggat', () => {
  const freshMember = {id: 'm1', active: true, tokenHash: 'h', tokenIssuedAt: new Date(now).toISOString(), tokenExpiresAt: new Date(now + 90 * day).toISOString()};
  assert.deepEqual(tokenExpiry(freshMember, now), {expired: false, expiresAt: now + 90 * day, needsStamp: false});
  assert.equal(employeeTokenStatus(freshMember, 'h', now), 'ok');
  assert.equal(employeeTokenStatus(freshMember, 'salah', now), 'revoked');
  const expired = {...freshMember, tokenExpiresAt: new Date(now - 1000).toISOString()};
  assert.equal(tokenExpiry(expired, now).expired, true);
  assert.equal(employeeTokenStatus(expired, 'h', now), 'expired');
  assert.equal(employeeTokenStatus({...freshMember, active: false}, 'h', now), 'revoked');
  // Grandfather: tanpa tanggal apa pun -> tidak langsung dicabut, tenggat
  // 90 hari sejak pertama terlihat (needsStamp) agar konektor lama jalan.
  const legacy = {id: 'm2', active: true, tokenHash: 'h'};
  const grace = tokenExpiry(legacy, now);
  assert.equal(grace.expired, false);
  assert.equal(grace.needsStamp, true);
  assert.equal(grace.expiresAt, now + TOKEN_TTL_MS);
  // Hanya tokenIssuedAt: kedaluwarsa = issuedAt + 90 hari.
  const issuedOnly = {id: 'm3', active: true, tokenHash: 'h', tokenIssuedAt: new Date(now - 100 * day).toISOString()};
  assert.equal(tokenExpiry(issuedOnly, now).expired, true);
  assert.equal(validISODate('bukan-tanggal'), null);
  assert.equal(validISODate(new Date(now).toISOString()), new Date(now).toISOString());
});

// S-06: token studio — audiens salah / kedaluwarsa / tanda tangan salah -> null.
test('Token studio menolak audiens salah, kedaluwarsa, dan tanda tangan rusak', async () => {
  const keys = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const pub = await crypto.subtle.exportKey('jwk', keys.publicKey), priv = await crypto.subtle.exportKey('jwk', keys.privateKey);
  const t = await issueOwner('user-1', 'profile-1', priv, now);
  assert.equal(await verifyOwner(t, pub, now, 'ruang-muse-status-v1'), null); // audiens salah
  assert.equal(await verifyOwner(t, pub, now + 91000), null); // kedaluwarsa (90 dtk + toleransi)
  assert.equal(await verifyOwner(t.slice(0, -2) + '00', pub, now), null); // tanda tangan rusak
  assert.match(await verifyOwner(t, pub, now), /^[0-9a-f-]{36}$/); // token sah tetap lolos
});

// S-06: grant drive-file tanpa grant / kedaluwarsa -> serveFile menolak;
// drive-sync dengan lease salah -> false.
test('Grant drive-file kedaluwarsa ditolak dan drive-sync lease salah ditolak', async () => {
  const ctx = {studio: 'muse_workspaces/owner-1', secret: 'sample', read: async () => { throw Error('must not be called'); }, access: async () => { throw Error('must not be called'); }};
  const expiredGrant = await seal('sample', 'drive-read', {studio: 'muse_workspaces/owner-1', id: 'file123', name: 'a.txt', mime: 'text/plain', until: now - 1000});
  await assert.rejects(serveFile(ctx, new URLSearchParams({grant: expiredGrant}), new Request('https://x.test/')), /kedaluwarsa/);
  // Tanpa grant sama sekali unseal melempar sebelum memeriksa apa pun;
  // di handler ini ditangkap menjadi 403 (diuji ujung-ke-ujung di edge-handler).
  await assert.rejects(serveFile(ctx, new URLSearchParams(), new Request('https://x.test/')));
  const syncCtx = {studio: 'muse_workspaces/owner-1', patch: async () => [], access: async () => 't', db: async () => [], where: ''};
  assert.equal(await syncDrive(syncCtx, 'lease-salah', {}), false);
});

// S-05: batas pesan per studio.
test('Batas pesan: studio di bawah 10.000 lolos, tepat 10.000 ditolak', () => {
  const s = fresh(3);
  assert.equal(messageLimitReached(s), false);
  s.messages = Array.from({length: 10000}, (_, i) => ({id: i + 1, room: 'studio', actor: 'owner', body: 'x'}));
  assert.equal(messageLimitReached(s), true);
});

// R-01: helper hash konsisten dengan SHA-256.
test('SHA-256 hex sesuai nilai yang diketahui', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
