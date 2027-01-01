# OrbitRamp

African Stellar on-ramp. Stellar only: USDT0, USDC, XLM. No login.

Flow: pay local money, Flutterwave payment confirmed by server webhook + API recheck, submit Stellar wallet, trustline checked, guide/recheck if inactive, crypto sent, receipt/track.

Source is in orbitramp-react.zip. React frontend + Express backend security scaffold. Secrets server-only, never GitHub/frontend. Treasury sender not auto-enabled until durable DB, verified issuers, Flutterwave live KYC, small-value rehearsal and compliance review.
