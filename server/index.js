import express from 'express';
import crypto from 'node:crypto';
import {quote,transition,verifyFlutterwaveWebhook,IdempotencyStore,isStellarAddress,assertWithinLimits,ASSETS} from './core.js';
import {RateProvider} from './rates.js';
import {timingSafeEqualStr,verifyTotp,createSessionToken,verifySessionToken,sessionSigningKey,LoginRateLimiter} from './admin-auth.js';
import {CURRENCIES,CURRENCY_CODES,currencyByCode} from '../shared/currencies.js';

const app=express();const orders=new Map();const audit=[];const refunds=[];const idem=new IdempotencyStore();
let paused=process.env.PAUSED==='true';
// Admin guardrail rate per currency (local currency per 1 USD), set from
// liquidity replacement cost. NGN/GHS/KES keep scaffold defaults; every other
// currency stays paused until its RATE_USD_<CODE> env / admin rate is set.
let rates={};
for(const code of CURRENCY_CODES){const v=+process.env[`RATE_USD_${code}`];if(v>0)rates[code]=v}
if(!rates.NGN)rates.NGN=1500; if(!rates.GHS)rates.GHS=15; if(!rates.KES)rates.KES=129;
let spreadBps=process.env.SPREAD_BPS==null?200:+process.env.SPREAD_BPS;if(!(spreadBps>=0&&spreadBps<=1000))spreadBps=200; // default +2% on every currency
const log=(type,data)=>audit.push({id:crypto.randomUUID(),type,data,at:new Date().toISOString()});
// NGN: Bybit P2P reputable SELL ads, outlier-filtered, 90th percentile of vendors who can serve a 5,000 NGN order
// (high side, not lowest/median/single extreme) -> TLT high-side backup -> cache ->
// pause+alert. Other currencies: admin base rate only, paused when unset.
// Admin rate is the guardrail band for the market BASE rate; quote() then
// adds spreadBps (default 200 = +2%) in every currency (see server/rates.js).
const rateProvider=new RateProvider({adminRates:rates,maxDeviationPct:+process.env.RATE_MAX_DEVIATION_PCT||3,cacheTtlMs:(+process.env.RATE_CACHE_SECONDS||60)*1000,onAlert:(a)=>log(a.type,a.data)});
const liveRate=async(currency)=>rateProvider.getRate(currency); // never overwrite admin guardrail rates with market rates
const dailyTotalFor=(currency)=>[...orders.values()].filter(o=>o.currency===currency&&o.createdAt.slice(0,10)===new Date().toISOString().slice(0,10)&&!['expired','refunded'].includes(o.status)).reduce((s,o)=>s+o.amount,0);

app.use((req,res,next)=>{ // CORS for the separately-hosted static frontend
  const origin=req.headers.origin;const allowed=(process.env.CORS_ORIGINS||'https://orbitramp.onrender.com,http://localhost:5173').split(',');
  if(origin&&allowed.includes(origin))res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Headers','Content-Type,Idempotency-Key,Authorization');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  if(req.method==='OPTIONS')return res.sendStatus(204);next()});
app.use('/api/webhooks/flutterwave',express.json());
app.use(express.json({limit:'64kb'}));
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');next()});
// Owner-only admin auth: POST /api/admin/login verifies ADMIN_API_KEY +
// 6-digit TOTP (ADMIN_TOTP_SECRET, Google Authenticator) and returns a
// short-lived session token. Every other /api/admin/* endpoint requires
// that token (Authorization: Bearer …) — the raw key alone never works.
// Fails closed when either env secret is unset; login is rate-limited
// with lockout; a TOTP code can be used only once (replay protection).
const ADMIN_SESSION_TTL_MS=Math.min(60,Math.max(5,+process.env.ADMIN_SESSION_MINUTES||15))*60*1000;
const loginLimiter=new LoginRateLimiter({maxFailures:5,lockoutMs:15*60*1000});
const usedTotpCounters=new Map(); // counter -> expiry ms
const adminConfigured=()=>!!(process.env.ADMIN_API_KEY&&process.env.ADMIN_TOTP_SECRET);
const admin=(req,res,next)=>{res.setHeader('Cache-Control','no-store');
  const token=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  if(!adminConfigured()||!verifySessionToken(sessionSigningKey(),token))
    return res.status(401).json({error:'unauthorized'});next()};
app.post('/api/admin/login',(req,res)=>{res.setHeader('Cache-Control','no-store');
  if(!adminConfigured())return res.status(503).json({error:'Owner access is not configured on the server.'});
  const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim();
  const lockedMs=loginLimiter.lockedForMs(ip);
  if(lockedMs>0)return res.status(429).json({error:`Too many failed attempts. Try again in ${Math.ceil(lockedMs/60000)} minute(s).`});
  const{key,code}=req.body||{};const now=Date.now();
  for(const[c,exp]of usedTotpCounters)if(exp<=now)usedTotpCounters.delete(c);
  const counter=verifyTotp(process.env.ADMIN_TOTP_SECRET,code,now);
  const ok=timingSafeEqualStr(key,process.env.ADMIN_API_KEY)&&counter>=0&&!usedTotpCounters.has(counter);
  if(!ok){const{lockedForMs}=loginLimiter.recordFailure(ip,now);log('admin.login_failed',{ip});
    return res.status(lockedForMs>0?429:401).json({error:lockedForMs>0
      ?`Too many failed attempts. Try again in ${Math.ceil(lockedForMs/60000)} minute(s).`
      :'Invalid owner key or authenticator code.'})}
  usedTotpCounters.set(counter,now+120000);loginLimiter.recordSuccess(ip);log('admin.login',{ip});
  const{token,expiresAt}=createSessionToken(sessionSigningKey(),ADMIN_SESSION_TTL_MS,now);
  res.json({token,expiresAt,sessionMinutes:ADMIN_SESSION_TTL_MS/60000})});
const badCurrency=(res,currency)=>res.status(400).json({error:`Unsupported currency ${currency}. Supported: ${CURRENCY_CODES.join(', ')}`});

app.get('/api/health',(req,res)=>res.json({ok:true,service:'orbitramp-api',mode:process.env.FLUTTERWAVE_SECRET_KEY?'live-configured':'demo',paused,assets:ASSETS,currencies:CURRENCY_CODES,pausedCurrencies:rateProvider.status().pausedCurrencies,network:process.env.STELLAR_NETWORK||'mainnet',timestamp:new Date().toISOString()}));
app.get('/api/currencies',(req,res)=>res.json({currencies:CURRENCIES.map(({previewRate,...c})=>({...c,rateConfigured:!!rates[c.code]||c.code==='NGN'})),assets:ASSETS}));
app.get('/api/rates',async(req,res)=>{const currency=String(req.query.currency||'NGN').toUpperCase();if(!currencyByCode(currency))return badCurrency(res,currency);
  try{const r=await liveRate(currency);res.json({currency,rates,spreadBps,assets:ASSETS,rate:r,updatedAt:new Date().toISOString(),refreshSeconds:15})}
  catch(e){res.status(503).json({error:e.message,currency,paused:true,rates,rateStatus:rateProvider.status()})}});
app.post('/api/quote',async(req,res)=>{try{const{amount,currency:raw='NGN',asset='USDC',cryptoUsd=asset==='XLM'?0.11:1}=req.body||{};const currency=String(raw).toUpperCase();if(!currencyByCode(currency))return badCurrency(res,currency);
  assertWithinLimits({amount,currency,dailyTotal:dailyTotalFor(currency),paused});const r=await liveRate(currency);
  res.json({...quote({amount,currency,asset,baseRate:r.rate,spreadBps,cryptoUsd}),rateSource:r.source,rateStale:!!r.stale})}
  catch(e){res.status(e.code==='RATE_UNAVAILABLE'?503:400).json({error:e.message,paused:e.code==='RATE_UNAVAILABLE'})}});
app.post('/api/orders',async(req,res)=>{try{const key=req.headers['idempotency-key'];const result=await idem.run(key,async()=>{const{amount,currency:raw='NGN',asset='USDC',email,paymentMethod}=req.body||{};const currency=String(raw).toUpperCase();const cur=currencyByCode(currency);if(!cur)throw new Error(`Unsupported currency ${currency}`);
  assertWithinLimits({amount,currency,dailyTotal:dailyTotalFor(currency),paused});const r=await liveRate(currency);
  const q={...quote({amount,currency,asset,baseRate:r.rate,spreadBps,cryptoUsd:asset==='XLM'?0.11:1}),rateSource:r.source,rateStale:!!r.stale};
  const order={id:'OR-'+crypto.randomUUID().slice(0,8).toUpperCase(),status:'created',amount,currency,country:cur.country,paymentMethod:paymentMethod||cur.methodShort,asset,email:email||null,quote:q,wallet:null,txHash:null,createdAt:new Date().toISOString()};
  transition(order,'payment_pending');orders.set(order.id,order);log('order.created',{id:order.id,amount,currency,asset});
  return{order,payment:{provider:'flutterwave',currency,methods:cur.methods,note:'Create Flutterwave checkout server-side in order currency; never trust browser payment success.'}}});
  res.status(201).json(result)}catch(e){res.status(e.code==='RATE_UNAVAILABLE'?503:400).json({error:e.message})}});
app.post('/api/webhooks/flutterwave',async(req,res)=>{const ok=verifyFlutterwaveWebhook({secretHash:process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH,header:req.headers['verif-hash']});if(!ok)return res.status(401).json({error:'invalid signature'});const event=req.body||{};const txId=event?.data?.id;const ref=event?.data?.tx_ref;try{await idem.run(`flw:${txId}:${event.event}`,async()=>{ // Mandatory API recheck before marking paid.
 if(!process.env.FLUTTERWAVE_SECRET_KEY)throw new Error('Flutterwave secret not configured');
 const r=await fetch(`https://api.flutterwave.com/v3/transactions/${txId}/verify`,{headers:{Authorization:`Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`}});const j=await r.json();if(j?.data?.status!=='successful')throw new Error('Payment not successful on recheck');
 const order=[...orders.values()].find(o=>o.id===ref);if(order&&order.status==='payment_pending'){if(j.data.amount<order.amount||j.data.currency!==order.currency)throw new Error('Amount/currency mismatch');transition(order,'payment_confirmed');log('payment.confirmed',{id:order.id,txId,currency:order.currency})}});res.json({ok:true})}catch(e){log('webhook.rejected',{error:e.message,txId});res.status(400).json({error:e.message})}});
app.post('/api/orders/:id/wallet',async(req,res)=>{const order=orders.get(req.params.id);if(!order)return res.status(404).json({error:'not found'});const{wallet,asset}=req.body||{};if(!isStellarAddress(wallet))return res.status(400).json({error:'Invalid Stellar wallet address'});if(asset&&!ASSETS.includes(asset))return res.status(400).json({error:'Stellar assets only'});try{if(order.status==='payment_confirmed')transition(order,'wallet_submitted');order.wallet=wallet;if(asset)order.asset=asset;
 // Horizon trustline check (issued assets only). Issuers must be configured/verified in production config.
 let hasTrustline=order.asset==='XLM';
 if(!hasTrustline){const horizon=process.env.STELLAR_HORIZON_URL||'https://horizon.stellar.org';const r=await fetch(`${horizon}/accounts/${wallet}`);if(r.ok){const acct=await r.json();hasTrustline=(acct.balances||[]).some(b=>b.asset_code===order.asset)}}
 if(!hasTrustline){if(order.status==='wallet_submitted')transition(order,'trustline_required');return res.json({order,trustline:{active:false,guide:[`Open your Stellar wallet`,`Add trustline for ${order.asset} from the verified issuer`,`Return here and tap Recheck trustline`]}})}
 if(order.status==='trustline_required')transition(order,'wallet_submitted');transition(order,'ready_to_send');log('wallet.ready',{id:order.id});res.json({order,trustline:{active:true}})}catch(e){res.status(400).json({error:e.message})}});
app.get('/api/orders/:id',(req,res)=>{const o=orders.get(req.params.id);o?res.json(o):res.status(404).json({error:'not found'})});
app.post('/api/support',(req,res)=>{const{id,message}=req.body||{};log('support',{id,message:String(message||'').slice(0,500)});res.json({ok:true,ticket:'SUP-'+crypto.randomUUID().slice(0,6).toUpperCase()})});
app.get('/api/admin/overview',admin,(req,res)=>res.json({paused,rates,spreadBps,currencies:CURRENCIES.map(c=>({code:c.code,country:c.country,methods:c.methods,adminRate:rates[c.code]||null,min:c.min,max:c.max})),rateStatus:rateProvider.status(),orders:[...orders.values()],refunds,audit:audit.slice(-100),liquidity:{note:'Read hot wallet balance from Horizon; cold reserve offline.'}}));
app.post('/api/admin/rates',admin,(req,res)=>{const incoming=req.body.rates||{};for(const[code,value]of Object.entries(incoming)){if(!currencyByCode(code))return badCurrency(res,code);if(!(Number(value)>0))return res.status(400).json({error:`Rate for ${code} must be positive`})}
  rates={...rates,...Object.fromEntries(Object.entries(incoming).map(([k,v])=>[k,Number(v)]))};rateProvider.setAdminRates(incoming);
  if(req.body.spreadBps!=null){const nextSpread=+req.body.spreadBps;if(!(nextSpread>=0&&nextSpread<=1000))return res.status(400).json({error:'spreadBps must be between 0 and 1000'});spreadBps=nextSpread}log('admin.rates',{rates,spreadBps});res.json({rates,spreadBps,rateStatus:rateProvider.status()})});
app.post('/api/admin/pause',admin,(req,res)=>{paused=!!req.body.paused;log('admin.pause',{paused});res.json({paused})});
app.post('/api/admin/refunds',admin,(req,res)=>{const o=orders.get(req.body.orderId);if(!o)return res.status(404).json({error:'not found'});transition(o,'refund_queued');refunds.push({orderId:o.id,reason:req.body.reason,at:new Date().toISOString()});res.json({ok:true,refunds})});
// Treasury sending is intentionally not auto-enabled in this scaffold.
// Production sender must: load secret only from secret manager, check liquidity/limits/pause,
// build Stellar tx with memo=order id, submit once with idempotency, store tx hash, reconcile Horizon.
const port=+process.env.PORT||8787;app.listen(port,()=>console.log(`OrbitRamp API http://localhost:${port}`));
