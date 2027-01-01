import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base32Decode, hotp, totpCode, verifyTotp,
  createSessionToken, verifySessionToken, LoginRateLimiter,
} from '../server/admin-auth.js';

// RFC 4226/6238 test secret: ASCII "12345678901234567890"
const SECRET_B32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('base32 decode matches RFC secret', () => {
  assert.equal(base32Decode(SECRET_B32).toString('ascii'), '12345678901234567890');
  assert.equal(base32Decode('gezd gnbv-gy3t qojq gezd gnbv gy3t qojq').toString('ascii'),
    '12345678901234567890');
  assert.throws(() => base32Decode('not!base32'));
});

test('HOTP RFC 4226 vectors', () => {
  const secret = base32Decode(SECRET_B32);
  const expected = ['755224', '287082', '359152', '969429', '338314',
    '254676', '287922', '162583', '399871', '520489'];
  expected.forEach((code, counter) => assert.equal(hotp(secret, counter), code));
});

test('TOTP RFC 6238 vectors (6-digit)', () => {
  // [unix seconds, 8-digit RFC value] -> compare last 6 digits
  const vectors = [
    [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
    [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
  ];
  for (const [seconds, eight] of vectors) {
    assert.equal(totpCode(SECRET_B32, seconds * 1000, 8), eight, `t=${seconds}`);
    assert.equal(totpCode(SECRET_B32, seconds * 1000), eight.slice(-6), `t=${seconds} 6-digit`);
  }
});

test('verifyTotp accepts current/±1 step, rejects wrong and malformed codes', () => {
  const now = 1234567890 * 1000;
  const code = totpCode(SECRET_B32, now);
  assert.equal(verifyTotp(SECRET_B32, code, now), Math.floor(1234567890 / 30));
  assert.ok(verifyTotp(SECRET_B32, totpCode(SECRET_B32, now - 30000), now) >= 0);
  assert.ok(verifyTotp(SECRET_B32, totpCode(SECRET_B32, now + 30000), now) >= 0);
  assert.equal(verifyTotp(SECRET_B32, totpCode(SECRET_B32, now + 90000), now), -1);
  assert.equal(verifyTotp(SECRET_B32, '000000', now) === -1 ||
    code === '000000', true);
  for (const bad of ['', '12345', '1234567', 'abcdef', null, undefined]) {
    assert.equal(verifyTotp(SECRET_B32, bad, now), -1);
  }
  assert.equal(verifyTotp('!!!invalid!!!', code, now), -1);
});

test('session token verifies, expires, and rejects tampering', () => {
  const key = 'test-signing-key';
  const now = 1_700_000_000_000;
  const { token, expiresAt } = createSessionToken(key, 15 * 60 * 1000, now);
  assert.equal(new Date(expiresAt).getTime(), now + 15 * 60 * 1000);
  assert.equal(verifySessionToken(key, token, now + 1000), true);
  assert.equal(verifySessionToken(key, token, now + 15 * 60 * 1000), false, 'expired at exp');
  assert.equal(verifySessionToken(key, token, now + 16 * 60 * 1000), false);
  assert.equal(verifySessionToken('other-key', token, now), false);
  const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');
  assert.equal(verifySessionToken(key, tampered, now), false);
  // Forged later expiry with old signature fails.
  const parts = token.split('.'); parts[1] = String(now + 999999999);
  assert.equal(verifySessionToken(key, parts.join('.'), now), false);
  for (const bad of ['', 'x', 'v1.2.3', null, undefined]) {
    assert.equal(verifySessionToken(key, bad, now), false);
  }
});

test('login rate limiter locks out after 5 failures, success resets', () => {
  const limiter = new LoginRateLimiter({ maxFailures: 5, lockoutMs: 15 * 60 * 1000 });
  const now = 1_700_000_000_000;
  for (let i = 1; i <= 4; i++) {
    assert.equal(limiter.recordFailure('1.2.3.4', now).lockedForMs, 0);
  }
  assert.ok(limiter.recordFailure('1.2.3.4', now).lockedForMs > 0, '5th failure locks');
  assert.ok(limiter.lockedForMs('1.2.3.4', now + 60 * 1000) > 0);
  assert.equal(limiter.lockedForMs('1.2.3.4', now + 15 * 60 * 1000 + 1), 0, 'lock expires');
  assert.equal(limiter.lockedForMs('5.6.7.8', now), 0, 'other IPs unaffected');
  limiter.recordFailure('9.9.9.9', now);
  limiter.recordSuccess('9.9.9.9');
  assert.equal(limiter.recordFailure('9.9.9.9', now).failures, 1, 'success resets count');
});
