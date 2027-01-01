# OrbitRamp

African Stellar on-ramp. **Stellar only: USDT0, USDC, XLM. No login.**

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
- **Rates/fees:** local rate from `server/rates.js` — Bybit P2P public ads (keyless, best-effort/undocumented) filtered to reputable merchants (≥100 orders, ≥90% completion, online), >2% price outliers removed, median used (never one ad); TLT free API backup for NGN; 60-second cache, stale cache up to 15 minutes with a degraded alert; if no fresh rate and no usable cache, that currency pauses for new quotes/orders and alerts instead of quoting stale/invented rates. **Admin rate is the final guardrail:** a market rate deviating more than `RATE_MAX_DEVIATION_PCT` (default 3%) from the admin rate is rejected, the admin rate is used, and an alert is logged. Admin updates the guardrail rate via `/api/admin/rates` based on liquidity replacement cost. Spread in bps, transparent platform fee tiers, 60-second quote lock, rate refresh countdown. Quote/order responses carry `rateSource`/`rateStale`; admin overview exposes `rateStatus` (cache, paused currencies, alerts).
- **Trustline:** Horizon account check for issued USDT0/USDC; XLM needs none. Verified issuer addresses must be pinned in production config; asset code alone is insufficient.
- **Treasury sender:** intentionally not auto-enabled in scaffold. Production sender checks pause/limits/liquidity/trustline, uses memo=order ID, submits once, stores tx hash, reconciles Horizon, alerts on mismatch.
- **Admin:** API-key protected preview endpoints for rates, pause, refunds, overview/audit. Production needs strong auth, MFA, RBAC, IP controls and immutable audit storage.
- **Refunds:** refund only to original payer/payment method after review; queue prevents ad-hoc payouts.
- **Abuse controls for production:** rate limiting, CAPTCHA/risk checks, velocity limits, sanctions/KYC thresholds per country, chargeback holds for card payments, monitoring/alerts, backups, incident pause runbook.

## Deployment
Frontend: build static `dist/` to GitHub Pages/Cloudflare Pages. Backend: deploy Node service to Render/Fly/Railway/VPS with HTTPS, secret manager, Postgres, Redis/queue, and Flutterwave webhook URL `https://api.yourdomain.com/api/webhooks/flutterwave`. Do not deploy backend secrets to GitHub Pages.

## Triple-check log
- Tests: fee tiers, quote math, Stellar-only guard, state transitions, webhook signature, idempotency, wallet validation, limits/pause; rate provider with mocked ads — reputable filtering/outlier median, insufficient ads, Bybit parsing with no secret sent, TLT backup parsing, Bybit→TLT fallback, admin guardrail rejection + alert, cache TTL, degraded stale cache, failure pause + alert, non-NGN no-TLT fallback.
- Build: Vite React production build.
- Security review: no real keys in repo, `.env` ignored, admin endpoints guarded, webhook recheck, no auto treasury send in scaffold.
- Remaining before real money: durable DB/queue, verified USDT0/USDC issuers, Flutterwave live account/KYC, treasury signer implementation + testnet/mainnet small-value rehearsal, legal/compliance review per country, monitoring and incident runbook.
