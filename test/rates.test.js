import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeP2PRate, fetchBybitRate, fetchTltRate, RateProvider, RateUnavailableError,
} from '../server/rates.js';

const ad = (price, orders = 500, completion = 98, extra = {}) => ({
  price: String(price), recentOrderNum: orders, recentExecuteRate: completion,
  isOnline: true, minAmount: '10000', maxAmount: '5000000', ...extra,
});
const goodAds = [1470, 1475, 1478, 1480, 1482, 1485, 1490].map((p) => ad(p));

test('filtered median removes unreputable and outlier ads', () => {
  const ads = [
    ...goodAds,
    ad(1200, 5, 50),            // unreputable: few orders, low completion
    ad(2000, 900, 99),          // reputable but price outlier (>2% from median)
    ad(1479, 800, 99, { isOnline: false }), // offline
  ];
  const r = computeP2PRate(ads);
  assert.equal(r.rate, 1480);
  assert.equal(r.adsUsed, 7);
  assert.equal(r.adsSeen, 10);
});

test('insufficient reputable ads throws', () => {
  assert.throws(() => computeP2PRate([ad(1480), ad(1481)]), /Insufficient reputable/);
});

test('bybit fetch parses mocked public ads, sends no secret', async () => {
  let seen;
  const fetchImpl = async (url, options) => {
    seen = { url, options };
    return { ok: true, json: async () => ({ result: { items: goodAds } }) };
  };
  const r = await fetchBybitRate({ currency: 'NGN', fetchImpl });
  assert.equal(r.source, 'bybit-p2p');
  assert.equal(r.rate, 1480);
  const body = JSON.parse(seen.options.body);
  assert.equal(body.tokenId, 'USDT');
  assert.equal(body.currencyId, 'NGN');
  assert.equal(seen.options.headers.Authorization, undefined);
});

test('tlt backup parses buy/sell mid', async () => {
  const fetchImpl = async () => ({
    ok: true, json: async () => ({ data: { buy: 1480, sell: 1470 } }),
  });
  const r = await fetchTltRate({ fetchImpl });
  assert.equal(r.source, 'tlt');
  assert.equal(r.rate, 1475);
});

test('provider falls back bybit -> tlt for NGN', async () => {
  const provider = new RateProvider({
    adminRates: { NGN: 1480 },
    bybitFetcher: async () => { throw new Error('blocked'); },
    tltFetcher: async () => ({ rate: 1475, source: 'tlt', currency: 'NGN' }),
  });
  const r = await provider.getRate('NGN');
  assert.equal(r.source, 'tlt');
  assert.equal(r.rate, 1475);
});

test('admin guardrail rejects market rate outside band and alerts', async () => {
  const alerts = [];
  const provider = new RateProvider({
    adminRates: { NGN: 1500 },
    maxDeviationPct: 3,
    bybitFetcher: async () => ({ rate: 1700, source: 'bybit-p2p', currency: 'NGN', adsUsed: 9 }),
    onAlert: (a) => alerts.push(a),
  });
  const r = await provider.getRate('NGN');
  assert.equal(r.source, 'admin-guardrail');
  assert.equal(r.rate, 1500);
  assert.equal(r.marketRate, 1700);
  assert.equal(alerts[0].type, 'rate.guardrail');
});

test('cache serves within TTL without refetching', async () => {
  let calls = 0;
  let now = 1_000_000;
  const provider = new RateProvider({
    adminRates: { NGN: 1480 },
    now: () => now,
    bybitFetcher: async () => { calls += 1; return { rate: 1480, source: 'bybit-p2p', currency: 'NGN' }; },
  });
  await provider.getRate('NGN');
  now += 30_000;
  const r = await provider.getRate('NGN');
  assert.equal(calls, 1);
  assert.equal(r.cached, true);
});

test('failure with usable cache degrades, without cache pauses and alerts', async () => {
  let now = 1_000_000;
  let fail = false;
  const alerts = [];
  const provider = new RateProvider({
    adminRates: { NGN: 1480 },
    now: () => now,
    onAlert: (a) => alerts.push(a.type),
    bybitFetcher: async () => {
      if (fail) throw new Error('down');
      return { rate: 1480, source: 'bybit-p2p', currency: 'NGN' };
    },
    tltFetcher: async () => { throw new Error('down'); },
  });
  await provider.getRate('NGN');
  fail = true;
  now += 5 * 60_000; // past TTL, within stale window
  const degraded = await provider.getRate('NGN');
  assert.equal(degraded.stale, true);
  assert.equal(degraded.rate, 1480);
  now += 20 * 60_000; // beyond stale window
  await assert.rejects(() => provider.getRate('NGN'), RateUnavailableError);
  assert.deepEqual(provider.status().pausedCurrencies, ['NGN']);
  assert.ok(alerts.includes('rate.degraded'));
  assert.ok(alerts.includes('rate.unavailable'));
});

test('non-NGN uses admin rate only, never Bybit/TLT', async () => {
  let bybitCalled=false;
  const provider = new RateProvider({
    adminRates: { GHS: 15.2, KES: 129 },
    bybitFetcher: async () => { bybitCalled=true; throw new Error('down'); },
    tltFetcher: async () => ({ rate: 1475, source: 'tlt', currency: 'NGN' }),
  });
  const ghs = await provider.getRate('GHS');
  assert.equal(ghs.source, 'admin'); assert.equal(ghs.rate, 15.2);
  const kes = await provider.getRate('KES');
  assert.equal(kes.source, 'admin'); assert.equal(bybitCalled, false);
});

test('currency with no admin rate pauses instead of inventing a rate', async () => {
  const provider = new RateProvider({ adminRates: { NGN: 1500 } });
  await assert.rejects(() => provider.getRate('ZAR'), RateUnavailableError);
  assert.deepEqual(provider.status().pausedCurrencies, ['ZAR']);
  provider.setAdminRates({ ZAR: 18.1 });
  const zar = await provider.getRate('ZAR');
  assert.equal(zar.rate, 18.1); assert.equal(zar.source, 'admin');
});
