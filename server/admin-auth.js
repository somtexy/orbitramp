// Owner admin authentication: ADMIN_API_KEY + TOTP (Google Authenticator,
// RFC 6238) -> short-lived HMAC session token. Secrets come only from
// server environment variables; nothing secret lives in code or frontend.
import crypto from 'node:crypto';

export const timingSafeEqualStr = (a, b) => {
  const ba = Buffer.from(String(a ?? '')), bb = Buffer.from(String(b ?? ''));
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

// --- Base32 (RFC 4648), as used by authenticator setup keys ---
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s=-]/g, '');
  if (!clean || /[^A-Z2-7]/.test(clean)) throw new Error('Invalid base32 secret');
  let bits = 0, value = 0; const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

// --- HOTP (RFC 4226) / TOTP (RFC 6238, SHA-1, 30s step, 6 digits) ---
export function hotp(secretBytes, counter, digits = 6) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hash = crypto.createHmac('sha1', secretBytes).update(msg).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const code = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) |
    (hash[offset + 2] << 8) | hash[offset + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}
export const totpCounter = (nowMs = Date.now(), stepSeconds = 30) =>
  Math.floor(nowMs / 1000 / stepSeconds);
export function totpCode(base32Secret, nowMs = Date.now(), digits = 6) {
  return hotp(base32Decode(base32Secret), totpCounter(nowMs), digits);
}
// Returns the matched counter (for replay protection) or -1. Window ±1 step
// tolerates small clock drift between phone and server.
export function verifyTotp(base32Secret, code, nowMs = Date.now(), window = 1) {
  const given = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(given)) return -1;
  let secret;
  try { secret = base32Decode(base32Secret); } catch { return -1; }
  const counter = totpCounter(nowMs);
  for (let drift = -window; drift <= window; drift++) {
    if (timingSafeEqualStr(hotp(secret, counter + drift), given)) return counter + drift;
  }
  return -1;
}

// --- Short-lived session token: v1.<expMs>.<nonce>.<hmac> (base64url) ---
const b64u = buf => Buffer.from(buf).toString('base64url');
export function createSessionToken(signingKey, ttlMs, nowMs = Date.now()) {
  const exp = nowMs + ttlMs;
  const payload = `v1.${exp}.${b64u(crypto.randomBytes(12))}`;
  const sig = crypto.createHmac('sha256', signingKey).update(payload).digest();
  return { token: `${payload}.${b64u(sig)}`, expiresAt: new Date(exp).toISOString() };
}
export function verifySessionToken(signingKey, token, nowMs = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp <= nowMs) return false;
  const payload = parts.slice(0, 3).join('.');
  const expected = b64u(crypto.createHmac('sha256', signingKey).update(payload).digest());
  return timingSafeEqualStr(parts[3], expected);
}
// Signing key: dedicated env if set, else derived from the two owner
// secrets so rotating either one invalidates all live sessions.
export function sessionSigningKey(env = process.env) {
  if (env.ADMIN_SESSION_SECRET) return env.ADMIN_SESSION_SECRET;
  return crypto.createHash('sha256')
    .update(`orbitramp-admin-session:${env.ADMIN_API_KEY || ''}:${env.ADMIN_TOTP_SECRET || ''}`)
    .digest();
}

// --- Login rate limit / lockout (in-memory; single owner, single instance) ---
export class LoginRateLimiter {
  constructor({ maxFailures = 5, lockoutMs = 15 * 60 * 1000, windowMs = 15 * 60 * 1000 } = {}) {
    this.maxFailures = maxFailures; this.lockoutMs = lockoutMs; this.windowMs = windowMs;
    this.byKey = new Map();
  }
  #entry(key, nowMs) {
    let e = this.byKey.get(key);
    if (!e || (nowMs - e.firstAt > this.windowMs && nowMs >= e.lockedUntil)) {
      e = { failures: 0, firstAt: nowMs, lockedUntil: 0 }; this.byKey.set(key, e);
    }
    return e;
  }
  lockedForMs(key, nowMs = Date.now()) {
    const e = this.byKey.get(key);
    return e ? Math.max(0, e.lockedUntil - nowMs) : 0;
  }
  recordFailure(key, nowMs = Date.now()) {
    const e = this.#entry(key, nowMs);
    e.failures += 1;
    if (e.failures >= this.maxFailures) e.lockedUntil = nowMs + this.lockoutMs;
    return { failures: e.failures, lockedForMs: this.lockedForMs(key, nowMs) };
  }
  recordSuccess(key) { this.byKey.delete(key); }
}
