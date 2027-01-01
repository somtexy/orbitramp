import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');

test('Admin is not in public nav, mobile menu, or footer', () => {
  const navLine = main.split('\n').find(l => l.includes('const nav='));
  assert.ok(navLine, 'nav definition exists');
  assert.ok(!/admin/i.test(navLine), `public nav must not mention admin: ${navLine}`);
  // Mobile menu and desktop nav both render from the same public nav array.
  assert.ok(main.includes('className="mobile-nav">{nav.map'));
  assert.ok(main.includes('className="main-nav">{nav.map'));
  const footer = main.slice(main.indexOf('function Footer'), main.indexOf('/* ---------- separate screens'));
  assert.ok(!/admin/i.test(footer), 'footer must not mention admin');
  assert.ok(!main.includes("go('admin')"), 'no public control navigates to admin');
});

test('Admin is reachable only via direct route #/admin', () => {
  assert.ok(main.includes("location.hash==='#/admin'?'admin':'home'"));
  assert.ok(main.includes("addEventListener('hashchange'"));
});

test('locked owner login renders before any dashboard markup', () => {
  const screen = main.slice(main.indexOf('function AdminScreen'));
  const lockGate = screen.indexOf('if(!data)return');
  const lockUi = screen.indexOf('Owner access');
  const dashboard = screen.indexOf('Admin Dashboard');
  assert.ok(lockGate > -1 && lockUi > lockGate, 'locked login is the !data branch');
  assert.ok(dashboard > lockUi, 'dashboard markup comes after the locked branch');
  const lockedBranch = screen.slice(lockGate, screen.indexOf('const orders='));
  for (const forbidden of ['Liquidity', 'Recent orders', 'Pause orders', 'Save rates', 'admin-cards', 'admin-orders']) {
    assert.ok(!lockedBranch.includes(forbidden), `locked screen must not contain: ${forbidden}`);
  }
  // Locked login asks for owner key + 6-digit authenticator code.
  assert.ok(lockedBranch.includes('id="owner-key"'));
  assert.ok(lockedBranch.includes('id="owner-code"'));
  assert.ok(lockedBranch.includes('autoComplete="one-time-code"'));
  assert.ok(screen.includes("fetch(`${API}/api/admin/login`"));
  assert.ok(!screen.includes('X-Admin-Key'), 'frontend never sends raw-key header');
  assert.ok(!/(localStorage|sessionStorage)\./.test(screen), 'token/key never persisted in web storage');
  // Dashboard data comes only from the backend-verified overview response.
  assert.ok(screen.includes('const orders=data.orders||[]'));
  assert.ok(!screen.includes('order?[order]'), 'no local-order fallback into admin');
});

test('every backend /api/admin endpoint is key-guarded', () => {
  const routes = [...server.matchAll(/app\.(get|post)\('(\/api\/admin\/[^']+)'\s*,\s*([A-Za-z]+)/g)];
  assert.ok(routes.length >= 4, `expected >=4 admin routes, found ${routes.length}`);
  for (const [, method, path, guard] of routes) {
    assert.equal(guard, 'admin', `${method.toUpperCase()} ${path} must use admin guard`);
  }
  assert.ok(server.includes('timingSafeEqualStr(key,process.env.ADMIN_API_KEY)'), 'timing-safe key compare');
  assert.ok(server.includes("app.post('/api/admin/login'"), 'login endpoint exists');
  assert.ok(server.includes('verifyTotp(process.env.ADMIN_TOTP_SECRET'), 'TOTP verified server-side');
  assert.ok(server.includes('verifySessionToken(sessionSigningKey(),token)'), 'session token guard');
  assert.ok(server.includes('LoginRateLimiter'), 'login lockout');
  assert.ok(!server.includes("req.headers['x-admin-key']"), 'raw key header alone never authorizes');
  assert.ok(server.includes("res.setHeader('Cache-Control','no-store')"), 'admin responses not cached');
});
