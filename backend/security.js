// Helper keamanan murni (tanpa I/O kecuali cek DNS opsional) untuk Edge Function muse-team.
// Dipakai backend/index.ts + backend/google-drive.js + backend/realtime.js; diuji di tests/security.test.js & tests/audit-hardening.test.js.
// JANGAN hardcode alamat email atau secret apa pun di sini — nilai allowlist
// hanya lewat env secret (OWNER_EMAILS / APP_ORIGIN / APP_ALLOWED_ORIGINS / WEBHOOK_ALLOWED_HOSTS).

// Masa berlaku default token pegawai (S-01): 90 hari sejak diterbitkan.
export const TOKEN_TTL_DAYS = 90;
export const TOKEN_TTL_MS = TOKEN_TTL_DAYS * 86400000;
// Batas keras jumlah pesan per studio (S-05, mitigasi volume minimal).
export const MAX_MESSAGES_PER_STUDIO = 10000;
// Batas jendela idempotency receipt agar dokumen JSONB tidak tumbuh tanpa batas.
export const MAX_RECEIPTS_PER_STUDIO = 500;

// --- T-01: allowlist pendaftaran -------------------------------------------
export function parseOwnerEmails(raw) {
  if (typeof raw !== "string") return null;
  const list = raw.split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  return list.length ? list : null;
}
export function ownerAllowed(email, allowlist) {
  if (!allowlist) return true;
  return typeof email === "string" && allowlist.includes(email.trim().toLowerCase());
}

// Allowlist opsional host webhook keluar (WEBHOOK_ALLOWED_HOSTS: koma-pisah).
export function parseWebhookAllowedHosts(raw) {
  if (typeof raw !== "string") return null;
  const list = raw.split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  return list.length ? list : null;
}

// --- S-02: CORS allowlist ---------------------------------------------------
export function allowedOrigin(origin, allowed) {
  if (typeof origin !== "string" || !origin) return null;
  return (allowed || []).includes(origin) ? origin : null;
}
export function corsHeaders(origin, allowed) {
  const ok = allowedOrigin(origin, allowed);
  return ok ? { "Access-Control-Allow-Origin": ok, "Vary": "Origin" } : { "Vary": "Origin" };
}

// --- S-01: masa berlaku token pegawai ---------------------------------------
export function tokenExpiry(member, now = Date.now()) {
  const issued = Date.parse(member?.tokenIssuedAt || "");
  const expires = Date.parse(member?.tokenExpiresAt || "");
  if (Number.isFinite(expires)) return { expired: now > expires, expiresAt: expires, needsStamp: false };
  if (Number.isFinite(issued)) return { expired: now > issued + TOKEN_TTL_MS, expiresAt: issued + TOKEN_TTL_MS, needsStamp: true };
  return { expired: false, expiresAt: now + TOKEN_TTL_MS, needsStamp: true };
}

// Perbandingan string waktu-konstan untuk hash/tanda tangan.
export function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// 'ok' | 'revoked' (hash tidak cocok / pegawai nonaktif) | 'expired'
export function employeeTokenStatus(member, tokenHash, now = Date.now()) {
  if (!member?.active || !constantTimeEqual(member.tokenHash || "", tokenHash)) return "revoked";
  return tokenExpiry(member, now).expired ? "expired" : "ok";
}

// Validasi tanggal ISO yang dikirim aksi credential; null bila tidak sah.
export function validISODate(value) {
  if (typeof value !== "string") return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// --- S-05: batas volume pesan ------------------------------------------------
export function messageLimitReached(document, limit = MAX_MESSAGES_PER_STUDIO) {
  return Array.isArray(document?.messages) && document.messages.length >= limit;
}

// SHA-256 hex (dipakai untuk tokenHash pegawai).
export async function sha256Hex(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), v => v.toString(16).padStart(2, "0")).join("");
}

// Pangkas jendela receipts agar ukuran dokumen tetap terkendali.
export function trimReceipts(receipts, max = MAX_RECEIPTS_PER_STUDIO) {
  if (!Array.isArray(receipts)) return [];
  return receipts.length > max ? receipts.slice(-max) : receipts;
}

// --- A-02: Perlindungan SSRF berlapis untuk URL webhook keluar ---------------
const REBINDING_DOMAINS = [
  "localhost", "local", "internal", "home.arpa", "lan",
  "nip.io", "sslip.io", "xip.io", "localtest.me", "lvh.me", "vcap.me", "traefik.me",
];

// Cek apakah alamat IPv4 / IPv6 termasuk rentang privat, loopback, metadata, atau reserved.
export function isPrivateIp(rawIp) {
  if (typeof rawIp !== "string") return true;
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true;

  // IPv4-mapped IPv6 dalam bentuk dotted (::ffff:127.0.0.1) atau hex (::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (tail.includes(".")) return isPrivateIp(tail);
    const hexParts = tail.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16), lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        return isPrivateIp(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
    }
    return true;
  }

  // IPv4 standar
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    if ([a, b, c, d].some(n => n < 0 || n > 255)) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // Link-local & cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // Multicast & reserved 224.0.0.0/4+
    return false;
  }

  // IPv6
  if (ip.includes(":")) {
    if (ip === "::" || ip === "::1") return true;
    const first = ip.split(":")[0];
    if (/^(fc|fd|fe[89ab]|ff)/i.test(first)) return true; // ULA, link-local, multicast
    if (ip.startsWith("64:ff9b:") || ip.startsWith("100::") || ip.startsWith("2001:db8:")) return true;
    return false;
  }

  return true;
}

function isIpLiteralHost(host) {
  if (host.includes(":")) return true; // IPv6 literal
  if (/^\d+$/.test(host)) return true; // IPv4 desimal bulat (mis. 2130706433)
  if (/^0x[0-9a-f]+$/i.test(host)) return true; // IPv4 heksadesimal
  // IPv4 dotted dalam desimal / oktal / hex (mis. 127.0.0.1, 0177.0.0.1, 0x7f.1)
  if (/^((0x[0-9a-f]+|0[0-7]*|\d+)\.){1,3}(0x[0-9a-f]+|0[0-7]*|\d+)$/i.test(host)) return true;
  return false;
}

// Validasi sintaksis ketat URL webhook keluar (A-02):
// - Wajib HTTPS, port default 443 saja, tanpa kredensial URL
// - Wajib nama domain publik (tolak IP literal, desimal/oktal/hex, IPv6, localhost, wildcard rebinding)
// - Jika WEBHOOK_ALLOWED_HOSTS disetel, host wajib ada di allowlist tersebut.
export function validWebhookUrl(raw, allowedHosts = null) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  let u;
  try { u = new URL(trimmed); } catch { return false; }
  if (u.protocol !== "https:") return false;
  if (u.port && u.port !== "443") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host === "localhost" || host === "metadata.google.internal") return false;
  if (isIpLiteralHost(host)) return false;
  if (REBINDING_DOMAINS.some(d => host === d || host.endsWith("." + d))) return false;
  if (!host.includes(".") || !/^[a-z0-9.-]+$/.test(host)) return false;
  if (Array.isArray(allowedHosts) && allowedHosts.length && !allowedHosts.includes(host)) return false;
  return true;
}

// Resolusi DNS runtime sebelum pengiriman webhook (menutup celah DNS -> IP privat/metadata).
export async function resolveAndVerifyWebhookHost(rawUrl, { allowedHosts = null, resolver = null } = {}) {
  if (!validWebhookUrl(rawUrl, allowedHosts)) return { ok: false, reason: "invalid_url" };
  const host = new URL(rawUrl.trim()).hostname.toLowerCase().replace(/\.$/, "");
  let ips = [];
  try {
    if (typeof resolver === "function") {
      ips = await resolver(host);
    } else if (typeof globalThis.Deno?.resolveDns === "function") {
      const [a, aaaa] = await Promise.allSettled([
        globalThis.Deno.resolveDns(host, "A"),
        globalThis.Deno.resolveDns(host, "AAAA"),
      ]);
      if (a.status === "fulfilled" && Array.isArray(a.value)) ips.push(...a.value);
      if (aaaa.status === "fulfilled" && Array.isArray(aaaa.value)) ips.push(...aaaa.value);
    } else {
      const dns = await import("node:dns/promises");
      const records = await dns.lookup(host, { all: true });
      ips = records.map(r => r.address);
    }
  } catch {
    return { ok: false, reason: "dns_failed" };
  }
  if (!Array.isArray(ips) || !ips.length) return { ok: false, reason: "no_dns_records" };
  for (const ip of ips) {
    if (isPrivateIp(ip)) return { ok: false, reason: "private_ip" };
  }
  return { ok: true, host, ips };
}

// Tanda tangan HMAC-SHA256 untuk push webhook keluar.
export async function signWebhookPayload(secret, bodyText) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(bodyText));
  return "sha256=" + Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, "0")).join("");
}
