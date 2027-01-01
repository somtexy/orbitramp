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
- **Rates/fees:** local rate from `server/rates.js`. **NGN:** Bybit P2P public ads (keyless, best-effort/undocumented) filtered to reputable merchants (≥100 orders, ≥90% completion, online), >2% price outliers removed, median used (never one ad); TLT free API backup; 60-second cache, stale cache up to 15 minutes with a degraded alert. **Every other currency:** admin-set guardrail rate only (`RATE_USD_<CODE>` env or `/api/admin/rates`); with no admin rate that currency is paused (503) instead of quoting an invented rate. **Admin rate is the final guardrail:** a market rate deviating more than `RATE_MAX_DEVIATION_PCT` (default 3%) from the admin rate is rejected, the admin rate is used, and an alert is logged. Admin sets rates per currency from liquidity replacement cost (admin dashboard has a rate field per currency). Spread in bps, transparent per-currency platform fee tiers/minimums, 60-second quote lock, rate refresh countdown. Quote/order responses carry `currency`, `rateSource`, `rateStale`; `/api/currencies` lists supported currencies/methods/limits; admin overview exposes per-currency rates and `rateStatus` (cache, paused currencies, alerts). Frontend shows a clearly-labelled *Preview rate* only when the backend quote is unreachable — real orders always price server-side.
- **Trustline:** Horizon account check for issued USDT0/USDC; XLM needs none. Verified issuer addresses must be pinned in production config; asset code alone is insufficient.
- **Treasury sender:** intentionally not auto-enabled in scaffold. Production sender checks pause/limits/liquidity/trustline, uses memo=order ID, submits once, stores tx hash, reconciles Horizon, alerts on mismatch.
- **Admin (owner only):** never linked in public nav/menu/footer; reachable only by direct route `#/admin`, which shows only a locked owner-login screen until the backend verifies **ADMIN_API_KEY + 6-digit Google Authenticator TOTP** (`ADMIN_TOTP_SECRET`, RFC 6238, ±1 step, single-use codes). Login returns a short-lived session token (default 15 min, `ADMIN_SESSION_MINUTES` 5–60) kept only in frontend memory; every other `/api/admin/*` endpoint (overview, rates, pause, refunds) requires `Authorization: Bearer <token>` — the raw key alone never authorizes. Login is rate-limited (5 failures → 15-minute lockout per IP), responses are `no-store`, and admin fails closed (503 login / 401 endpoints) until both env secrets are set on the backend (Render → orbitramp-backend → Environment). Setup: generate a long random `ADMIN_API_KEY` and a base32 `ADMIN_TOTP_SECRET` yourself, set both in Render env, add the same TOTP secret in Google Authenticator (＋ → Enter a setup key → account `OrbitRamp` → time-based), then log in at `#/admin`. Never commit/chat/share either secret. Production still needs RBAC, IP controls and immutable audit storage if more operators are added.
- **Refunds:** refund only to original payer/payment method after review; queue prevents ad-hoc payouts.
- **Abuse controls for production:** rate limiting, CAPTCHA/risk checks, velocity limits, sanctions/KYC thresholds per country, chargeback holds for card payments, monitoring/alerts, backups, incident pause runbook.

## Deployment
Frontend: build static `dist/` to GitHub Pages/Cloudflare Pages. Backend: deploy Node service to Render/Fly/Railway/VPS with HTTPS, secret manager, Postgres, Redis/queue, and Flutterwave webhook URL `https://api.yourdomain.com/api/webhooks/flutterwave`. Do not deploy backend secrets to GitHub Pages.

## Triple-check log
- Tests: fee tiers, quote math, Stellar-only guard, state transitions, webhook signature, idempotency, wallet validation, limits/pause, multi-currency fees/quote/limits; rate provider with mocked ads — reputable filtering/outlier median, insufficient ads, Bybit parsing with no secret sent, TLT backup parsing, Bybit→TLT fallback, admin guardrail rejection + alert, cache TTL, degraded stale cache, failure pause + alert, non-NGN admin-rate-only (Bybit/TLT never called), unset-currency pause then admin-rate activation; admin access (no Admin in public nav/menu/footer, `#/admin` locked login, all admin endpoints guarded) and admin auth (RFC 4226/6238 TOTP vectors, session expiry/tamper, login lockout).
- Build: Vite React production build.
- Security review: no real keys in repo, `.env` ignored, admin endpoints guarded, webhook recheck, no auto treasury send in scaffold.
- Remaining before real money: durable DB/queue, verified USDT0/USDC issuers, Flutterwave live account/KYC, treasury signer implementation + testnet/mainnet small-value rehearsal, legal/compliance review per country, monitoring and incident runbook.
