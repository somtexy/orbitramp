# OrbitRamp

African Stellar on-ramp. **Stellar only: USDT0, USDC, XLM. No login.**

**Multi-currency (Flutterwave African countries):** NGN (Nigeria), GHS (Ghana),
KES (Kenya), ZAR (South Africa), UGX (Uganda), TZS (Tanzania), RWF (Rwanda),
ZMW (Zambia), XAF (Cameroon), XOF (Côte d'Ivoire) — see `shared/currencies.js`
for country, payment methods (bank transfer/card/USSD, mobile money, M-Pesa,
EFT), per-currency min/max/daily limits and minimum fees. The homepage buy
card, headline, steps, coverage list, rates table, checkout, receipt and
admin all follow the selected currency; quote/order carry `currency` end to
end and the Flutterwave webhook recheck enforces amount **and** currency.

Frontend rebuilt to the approved designs: light hero with dotted Africa map +
buy card, trust strip, three steps, dark supported-assets band, coverage with
looping country list, rates & fees table, dark CTA and footer; separate
screens for checkout/payment-confirmed, choose asset + wallet + trustline
guide, order status, receipt, track order, support and admin dashboard.
Dark/light toggle, morphing hamburger, scroll/float/route animations. No
invented stats, users, reviews or liquidity anywhere.

Flow: pay local money → Flutterwave payment confirmed by server webhook + API recheck → submit Stellar wallet → trustline checked → guide/recheck if inactive → crypto sent → receipt/track.

## Run
```bash
npm install
cp .env.example .env
npm test
npm run build
npm run server   # API :8787
npm run dev      # React frontend
```

## Security architecture
- **Secrets server-only:** Flutterwave secret, webhook hash, admin key and treasury hot-wallet secret live in a secret manager/environment, never frontend, GitHub, logs or chat. No `VITE_` secret variables.
- **Hot/cold liquidity:** hot wallet holds small working balance only; cold reserve offline/multisig. Daily/order limits and pause switch cap drain risk.
- **Payment trust:** browser success is never trusted. Webhook `verif-hash` is timing-safe compared, then transaction is rechecked through Flutterwave API; amount/currency must match order.
- **Idempotency:** order creation and webhook processing require/use idempotency keys; duplicate webhooks cannot double-confirm or double-send. Production store must be durable DB with unique constraints, not in-memory.
- **Order state machine:** created → payment_pending → payment_confirmed → wallet_submitted → trustline_required/ready_to_send → sending → sent; refund queue for failures. Invalid transitions throw.
- **Rates/fees (high-side pricing):** local BASE rate from `server/rates.js`, then `quote()` adds the selling spread — **default `SPREAD_BPS=200` (+2%) in every currency** (admin can change it within 0–1000 bps; frontend preview uses the same +2%). **NGN base:** Bybit P2P **sell ads only** (`side=1`, merchants selling USDT — the buyer-pay/high side; buy-side ads are refused), keyless/best-effort/undocumented, filtered to reputable merchants (≥100 orders, ≥90% completion, online) **who can actually serve the ₦5,000 minimum buy** (ad `minAmount ≤ 5000 ≤ maxAmount`, parsed across Bybit field spellings, plus enough remaining quantity at the ad price; unknown NGN limits are excluded, and the Bybit request itself carries `amount=5000`), >2% price outliers removed against the median, then priced at the **90th percentile of inliers** — never the lowest ad, not the median, and not the single highest/extreme ad. This avoids pricing from cheap vendors who are unavailable or cannot take a ₦5,000 order and then losing money replacing liquidity. Other currencies apply the same amount-capability check against their configured minimum order whenever Bybit limit data is present. TLT free API is the NGN backup and also uses its **high side** (max of buy/sell; mid only if neither side exists). 60-second cache, stale cache up to 15 minutes with a degraded alert, then pause + alert. **Every other currency:** admin-set base rate only (`RATE_USD_<CODE>` env or `/api/admin/rates`), with the same +2% spread added; with no admin base rate that currency is paused (503) instead of quoting an invented rate. **Admin guardrail:** the admin base rate is the band around the market base rate — a market base deviating more than `RATE_MAX_DEVIATION_PCT` (default 3%) from the admin base is rejected, the admin base is used (spread still added), and an alert is logged; market rates never overwrite admin rates, and admin rate changes clear that currency's cache immediately. Admin sets base rates per currency from liquidity replacement cost (admin dashboard has a rate field per currency). Transparent per-currency platform fee tiers/minimums are separate from the spread, 60-second quote lock, rate refresh countdown. Quote/order responses carry `currency`, `baseRate`, `sellingRate`, `spreadBps`, `rateSource` (`bybit-p2p-sell-p90` / `tlt-high-side` / `admin` / `admin-guardrail`), `rateStale`; `/api/currencies` lists supported currencies/methods/limits; admin overview exposes per-currency admin base rates, `spreadBps`, and `rateStatus` (cache incl. side/percentile/median diagnostic, paused currencies, alerts). Frontend shows a clearly-labelled *Preview rate* only when the backend quote is unreachable — real orders always price server-side.
- **Trustline:** Horizon account check for issued USDT0/USDC; XLM needs none. Verified issuer addresses must be pinned in production config; asset code alone is insufficient.
- **Treasury sender:** intentionally not auto-enabled in scaffold. Production sender checks pause/limits/liquidity/trustline, uses memo=order ID, submits once, stores tx hash, reconciles Horizon, alerts on mismatch.
- **Admin (owner only):** never linked in public nav/menu/footer; reachable only by direct route `#/admin`, which shows only a locked owner-login screen until the backend verifies **ADMIN_API_KEY + 6-digit Google Authenticator TOTP** (`ADMIN_TOTP_SECRET`, RFC 6238, ±1 step, single-use codes). Login returns a short-lived session token (default 15 min, `ADMIN_SESSION_MINUTES` 5–60) kept only in frontend memory; every other `/api/admin/*` endpoint (overview, rates, pause, refunds) requires `Authorization: Bearer <token>` — the raw key alone never authorizes. Login is rate-limited (5 failures → 15-minute lockout per IP), responses are `no-store`, and admin fails closed (503 login / 401 endpoints) until both env secrets are set on the backend (Render → orbitramp-backend → Environment). Setup: generate a long random `ADMIN_API_KEY` and a base32 `ADMIN_TOTP_SECRET` yourself, set both in Render env, add the same TOTP secret in Google Authenticator (＋ → Enter a setup key → account `OrbitRamp` → time-based), then log in at `#/admin`. Never commit/chat/share either secret. Production still needs RBAC, IP controls and immutable audit storage if more operators are added.
- **Refunds:** refund only to original payer/payment method after review; queue prevents ad-hoc payouts.
- **Abuse controls for production:** rate limiting, CAPTCHA/risk checks, velocity limits, sanctions/KYC thresholds per country, chargeback holds for card payments, monitoring/alerts, backups, incident pause runbook.

## Deployment
Frontend: build static `dist/` to GitHub Pages/Cloudflare Pages. Backend: deploy Node service to Render/Fly/Railway/VPS with HTTPS, secret manager, Postgres, Redis/queue, and Flutterwave webhook URL `https://api.yourdomain.com/api/webhooks/flutterwave`. Do not deploy backend secrets to GitHub Pages.

## Triple-check log
- Tests: fee tiers, quote math, Stellar-only guard, state transitions, webhook signature, idempotency, wallet validation, limits/pause, multi-currency fees/quote/limits, default +2% spread asserted in every currency and spread validation; rate provider with mocked ads — reputable sell-ad filtering, ₦5,000 amount-capability filtering (min/max/remaining-quantity/unknown-limit exclusion, alternate limit field spellings, equivalent-minimum check for other currencies), outlier removal/90th-percentile high-side pricing (not lowest/median/single extreme), insufficient ads, Bybit sell-side-only parsing with no secret sent and buy-side refusal, TLT high-side backup parsing, Bybit→TLT fallback, admin guardrail rejection + alert, cache TTL, degraded stale cache, failure pause + alert, non-NGN admin-rate-only (Bybit/TLT never called), unset-currency pause then admin-rate activation, admin rate change clearing cache; admin access (no Admin in public nav/menu/footer, `#/admin` locked login, all admin endpoints guarded) and admin auth (RFC 4226/6238 TOTP vectors, session expiry/tamper, login lockout).
- Build: Vite React production build.
- Security review: no real keys in repo, `.env` ignored, admin endpoints guarded, webhook recheck, no auto treasury send in scaffold.
- Remaining before real money: durable DB/queue, verified USDT0/USDC issuers, Flutterwave live account/KYC, treasury signer implementation + testnet/mainnet small-value rehearsal, legal/compliance review per country, monitoring and incident runbook.
