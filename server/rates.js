// OrbitRamp local-rate provider.
//
// Priority: Bybit P2P public SELL ads (keyless, best-effort/undocumented) ->
// TLT free API backup (NGN only) -> last good cache -> pause + alert.
// Pricing is deliberately high-side to avoid replacement-cost losses when
// cheaper vendors are unavailable: only reputable sell ads that can actually
// serve the currency minimum order (NGN 5,000) are used, outliers are
// removed, and the base is the 90th percentile of inliers (not the lowest,
// median, or single extreme ad); quote() then adds spread (default +2%).
// The admin rate is the final guardrail: a market rate that deviates from
// the admin rate by more than the configured band is never used for quotes;
// the admin rate is used instead and an alert is raised. No secrets here:
// both sources are keyless. Never use a single ad price directly.

import { currencyByCode } from '../shared/currencies.js';

export const BYBIT_P2P_ENDPOINT = 'https://api2.bybit.com/fiat/otc/item/online';
export const TLT_NAIRA_ENDPOINT = 'https://tlt.ng/api/v1/naira';

const num = (v) => {
  if (v == null || v === '') return NaN; // missing limit data stays missing
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return NaN;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Linear-interpolated percentile (p in 0..100). Used at p90 so the base
// rate sits near the high side of reputable, amount-capable sell ads
// without trusting the single highest (possibly manipulated/stale) ad.
export function percentile(values, p = 90) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return NaN;
  if (sorted.length === 1) return sorted[0];
  const rank = Math.min(100, Math.max(0, p)) / 100 * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

// Normalise one Bybit ad across the field-name variants the web UI returns.
export function normaliseAd(ad = {}) {
  const completionRaw = num(ad.recentExecuteRate ?? ad.finishRate ?? ad.completionRate);
  return {
    price: num(ad.price),
    orders: num(ad.recentOrderNum ?? ad.finishNum ?? ad.orderNum ?? ad.completedOrders),
    // Bybit returns completion as a percentage (e.g. 98.5); tolerate 0..1 too.
    completion: completionRaw <= 1 ? completionRaw * 100 : completionRaw,
    online: ad.isOnline !== false && ad.online !== false,
    // Bybit field names vary across web/API payloads; parse every known
    // spelling of the fiat order limits and remaining token quantity.
    minAmount: num(ad.minAmount ?? ad.minSingleAmount ?? ad.minTradeAmount ?? ad.minLimit ?? ad.lowerLimit),
    maxAmount: num(ad.maxAmount ?? ad.maxSingleAmount ?? ad.maxTradeAmount ?? ad.maxLimit ?? ad.upperLimit),
    availableQuantity: num(ad.lastQuantity ?? ad.availableQuantity ?? ad.remainingQuantity ?? ad.surplusQuantity),
  };
}

// Can this vendor actually serve an order of `targetAmount` fiat?
// Limits, when present, must bracket the amount, and any reported remaining
// quantity must be worth at least the amount at the ad price. For NGN the
// owner requires proof (requireLimits): unknown limits are excluded, so a
// cheap vendor who cannot take a 5,000 order never sets the rate. For other
// currencies the same check applies whenever limit data is present.
export function supportsAmount(ad, targetAmount, { requireLimits = false } = {}) {
  if (!(targetAmount > 0)) return true;
  const hasMin = Number.isFinite(ad.minAmount);
  const hasMax = Number.isFinite(ad.maxAmount);
  if (requireLimits && !(hasMin && hasMax)) return false;
  if (hasMin && ad.minAmount > targetAmount) return false;
  if (hasMax && ad.maxAmount < targetAmount) return false;
  if (Number.isFinite(ad.availableQuantity) && ad.availableQuantity * ad.price < targetAmount) return false;
  return true;
}

// Filter to reputable, online, amount-capable merchants, drop price
// outliers, return the high-side 90th percentile of inliers. The median is
// retained only as a diagnostic.
export function computeP2PRate(ads, {
  minOrders = 100,
  minCompletion = 90,
  outlierPct = 2,
  minAds = 5,
  targetAmount = 5000,
  requireAmountLimits = true,
  percentileValue = 90,
} = {}) {
  const normalised = (ads || []).map(normaliseAd);
  const reputableAll = normalised
    .filter((a) => a.price > 0 && a.online && a.orders >= minOrders && a.completion >= minCompletion);
  const reputable = reputableAll
    .filter((a) => supportsAmount(a, targetAmount, { requireLimits: requireAmountLimits }));
  if (reputable.length < minAds) {
    throw new Error(`Insufficient reputable amount-capable P2P ads for ${targetAmount}: ${reputable.length}/${minAds}`);
  }
  const firstMedian = median(reputable.map((a) => a.price));
  const inliers = reputable.filter(
    (a) => Math.abs(a.price - firstMedian) / firstMedian <= outlierPct / 100,
  );
  if (inliers.length < minAds) {
    throw new Error(`Insufficient inlier P2P ads after outlier removal: ${inliers.length}/${minAds}`);
  }
  const inlierPrices = inliers.map((a) => a.price);
  return {
    rate: +percentile(inlierPrices, percentileValue).toFixed(4),
    percentile: percentileValue,
    medianRate: +median(inlierPrices).toFixed(4),
    highestInlierRate: +Math.max(...inlierPrices).toFixed(4),
    targetAmount,
    adsUsed: inliers.length,
    adsSeen: (ads || []).length,
    adsReputable: reputableAll.length,
    adsAmountCapable: reputable.length,
    adsExcludedByAmount: reputableAll.length - reputable.length,
  };
}

async function fetchJson(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Keyless public ads behind Bybit's own P2P web UI. Undocumented and
// best-effort: it can break or block, so callers must have a backup.
// side "1" = sell ads (merchants selling USDT), i.e. what a buyer pays.
// Buy ads (side "0") are the low side and must never price OrbitRamp.
export async function fetchBybitAds({
  currency = 'NGN',
  token = 'USDT',
  side = '1',
  targetAmount = null,
  fetchImpl = fetch,
  endpoint = BYBIT_P2P_ENDPOINT,
  timeoutMs = 8000,
} = {}) {
  if (String(side) !== '1') throw new Error('Bybit pricing requires sell ads (side=1)');
  const body = {
    userId: '', tokenId: token, currencyId: currency, payment: [],
    side, size: '50', page: '1', amount: targetAmount > 0 ? String(targetAmount) : '', authMaker: false, canTrade: false,
  };
  const json = await fetchJson(fetchImpl, endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, timeoutMs);
  const items = json?.result?.items || json?.result?.list || json?.data?.items || [];
  if (!Array.isArray(items) || !items.length) throw new Error('Bybit P2P returned no ads');
  return items;
}

export async function fetchBybitRate({ currency = 'NGN', ...opts } = {}) {
  // Price from vendors who can serve the minimum order: NGN 5,000, or the
  // equivalent configured minimum for any other currency. NGN requires
  // explicit limit proof; other currencies enforce limits when present.
  const targetAmount = opts.targetAmount ?? currencyByCode(currency)?.min ?? 5000;
  const requireAmountLimits = opts.requireAmountLimits ?? (currency === 'NGN');
  const ads = await fetchBybitAds({ currency, targetAmount, ...opts });
  return {
    ...computeP2PRate(ads, { ...opts, targetAmount, requireAmountLimits }),
    source: 'bybit-p2p-sell-p90', side: 'sell', currency,
  };
}

// TLT free tier: NGN P2P buy/sell/mid, no key. Parse defensively and use
// the high side (max of buy/sell) to match the Bybit sell-side policy;
// mid is only a fallback when neither side is present.
export async function fetchTltRate({
  fetchImpl = fetch,
  endpoint = TLT_NAIRA_ENDPOINT,
  timeoutMs = 8000,
} = {}) {
  const json = await fetchJson(fetchImpl, endpoint, { method: 'GET' }, timeoutMs);
  const d = json?.data || json || {};
  const buy = num(d.buy ?? d.buy_rate ?? d.usdt_ngn_buy);
  const sell = num(d.sell ?? d.sell_rate ?? d.usdt_ngn_sell);
  const mid = num(d.mid ?? d.rate ?? d.usdt_ngn ?? d.p2p_rate);
  const sides = [buy, sell].filter((v) => v > 0);
  const rate = sides.length ? Math.max(...sides) : mid;
  if (!(rate > 0)) throw new Error('TLT returned no usable NGN rate');
  return {
    rate: +rate.toFixed(4), source: 'tlt-high-side', side: 'high',
    buyRate: buy > 0 ? buy : null, sellRate: sell > 0 ? sell : null,
    currency: 'NGN', adsUsed: 0,
  };
}

export class RateUnavailableError extends Error {
  constructor(currency) {
    super(`Local rate unavailable for ${currency}; new orders paused`);
    this.code = 'RATE_UNAVAILABLE';
    this.currency = currency;
  }
}

export class RateProvider {
  constructor({
    adminRates = {},
    maxDeviationPct = 3,
    cacheTtlMs = 60_000,
    staleMaxMs = 15 * 60_000,
    fetchImpl = fetch,
    bybitFetcher = null,
    tltFetcher = null,
    onAlert = () => {},
    now = () => Date.now(),
  } = {}) {
    this.adminRates = { ...adminRates };
    this.maxDeviationPct = maxDeviationPct;
    this.cacheTtlMs = cacheTtlMs;
    this.staleMaxMs = staleMaxMs;
    this.fetchImpl = fetchImpl;
    this.bybitFetcher = bybitFetcher || ((currency) => fetchBybitRate({ currency, fetchImpl: this.fetchImpl }));
    this.tltFetcher = tltFetcher || (() => fetchTltRate({ fetchImpl: this.fetchImpl }));
    this.onAlert = onAlert;
    this.now = now;
    this.cache = new Map(); // currency -> {rate, source, adsUsed, at}
    this.alerts = [];
    this.pausedCurrencies = new Set();
  }

  setAdminRates(rates = {}) {
    for (const [currency, value] of Object.entries(rates)) {
      const rate = num(value);
      if (rate > 0) {
        this.adminRates[currency] = rate;
        // Admin changes take effect immediately; never serve a cached
        // pre-change rate for that currency.
        this.cache.delete(currency);
        this.pausedCurrencies.delete(currency);
      }
    }
    return { ...this.adminRates };
  }

  alert(type, data) {
    const entry = { type, data, at: new Date(this.now()).toISOString() };
    this.alerts.push(entry);
    if (this.alerts.length > 100) this.alerts.shift();
    try { this.onAlert(entry); } catch { /* alerting must never break quoting */ }
    return entry;
  }

  // Admin guardrail: market rate outside the band around the admin rate is
  // rejected for quoting; admin rate wins and an alert is raised.
  applyGuardrail(currency, market) {
    const adminRate = num(this.adminRates[currency]);
    if (!(adminRate > 0)) return { ...market, guardrail: 'no-admin-rate' };
    const deviationPct = Math.abs(market.rate - adminRate) / adminRate * 100;
    if (deviationPct > this.maxDeviationPct) {
      this.alert('rate.guardrail', {
        currency, marketRate: market.rate, adminRate,
        deviationPct: +deviationPct.toFixed(2), source: market.source,
      });
      return {
        rate: adminRate, source: 'admin-guardrail', currency,
        marketRate: market.rate, marketSource: market.source,
        deviationPct: +deviationPct.toFixed(2), adsUsed: market.adsUsed || 0,
      };
    }
    return { ...market, adminRate, deviationPct: +deviationPct.toFixed(2) };
  }

  async fetchMarketRate(currency) {
    // Bybit P2P + TLT are NGN sources. Every other Flutterwave currency is
    // priced from the admin-set guardrail rate only; with no admin rate the
    // currency pauses instead of quoting an invented rate.
    if (currency !== 'NGN') {
      const adminRate = num(this.adminRates[currency]);
      if (adminRate > 0) return { rate: adminRate, source: 'admin', currency, adsUsed: 0 };
      throw new Error(`No admin rate set for ${currency}`);
    }
    const errors = [];
    try {
      return await this.bybitFetcher(currency);
    } catch (e) { errors.push(`bybit: ${e.message}`); }
    try {
      return await this.tltFetcher();
    } catch (e) { errors.push(`tlt: ${e.message}`); }
    throw new Error(errors.join('; ') || 'no rate source');
  }

  async getRate(currency = 'NGN', { forceRefresh = false } = {}) {
    const cached = this.cache.get(currency);
    const age = cached ? this.now() - cached.at : Infinity;
    if (cached && !forceRefresh && age <= this.cacheTtlMs) {
      return { ...cached, currency, cached: true, stale: false, paused: false };
    }
    try {
      const market = await this.fetchMarketRate(currency);
      const guarded = this.applyGuardrail(currency, market);
      const entry = { ...guarded, currency, at: this.now() };
      this.cache.set(currency, entry);
      this.pausedCurrencies.delete(currency);
      return { ...entry, cached: false, stale: false, paused: false };
    } catch (e) {
      if (cached && age <= this.staleMaxMs) {
        this.alert('rate.degraded', { currency, error: e.message, cacheAgeMs: age, source: cached.source });
        return { ...cached, currency, cached: true, stale: true, paused: false };
      }
      // No fresh market rate and no usable cache: pause this currency and
      // alert rather than quote from a stale or invented rate.
      this.pausedCurrencies.add(currency);
      this.alert('rate.unavailable', { currency, error: e.message });
      throw new RateUnavailableError(currency);
    }
  }

  status() {
    return {
      adminRates: { ...this.adminRates },
      maxDeviationPct: this.maxDeviationPct,
      pausedCurrencies: [...this.pausedCurrencies],
      cache: Object.fromEntries([...this.cache.entries()].map(([c, v]) => [c, {
        rate: v.rate, source: v.source, side: v.side || null,
        percentile: v.percentile ?? null, medianRate: v.medianRate ?? null, targetAmount: v.targetAmount ?? null, adsAmountCapable: v.adsAmountCapable ?? null, adsExcludedByAmount: v.adsExcludedByAmount ?? null,
        adsUsed: v.adsUsed || 0,
        ageSeconds: Math.round((this.now() - v.at) / 1000),
      }])),
      alerts: this.alerts.slice(-20),
    };
  }
}
