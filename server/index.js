import express from 'express';
import crypto from 'node:crypto';
import {quote,transition,verifyFlutterwaveWebhook,IdempotencyStore,isStellarAddress,assertWithinLimits,ASSETS} from './core.js';
import {RateProvider} from './rates.js';
const app=express();const orders=new Map();const audit=[];const refunds=[];const idem=new IdempotencyStore();
let paused=process.env.PAUSED==='true';
let rates={NGN:+process.env.RATE_USD_NGN||1500,GHS:+process.env.RATE_USD_GHS||15,KES:+process.env.RATE_USD_KES||129};
let spreadBps=+process.env.SPREAD_BPS||170;
const log=(type,data)=>audit.push({id:crypto.randomUUID(),type,data,at:new Date().toISOString()});
// Local rate: Bybit P2P filtered median -> TLT backup (NGN) -> cache ->
// pause+alert. Admin rate is the final guardrail band (see server/rates.js).
const rateProvider=new RateProvider({adminRates:rates,maxDeviationPct:+process.env.RATE_MAX_DEVIATION_PCT||3,cacheTtlMs:(+process.env.RATE_CACHE_SECONDS||60)*1000,onAlert:(a)=>log(a.type,a.data)});
const liveRate=async(currency)=>{const r=await rateProvider.getRate(currency);rates[currency]=r.rate;return r};
app.use('/api/webhooks/flutterwave',express.json());
app.use(express.json({limit:'64kb'}));
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');next()});
const admin=(req,res,next)=>{if(!process.env.ADMIN_API_KEY||req.headers['x-admin-key']!==process.env.ADMIN_API_KEY)return res.status(401).json({error:'unauthorized'});next()};
app.get('/api/health',(req,res)=>res.json({ok:true,paused,assets:ASSETS,network:process.env.STELLAR_NETWORK||'mainnet'}));
app.get('/api/rates',async(req,res)=>{const currency=req.query.currency||'NGN';try{const r=await liveRate(currency);res.json({rates,spreadBps,assets:ASSETS,rate:r,updatedAt:new Date().toISOString(),refreshSeconds:15})}catch(e){res.status(503).json({error:e.message,paused:true,rateStatus:rateProvider.status()})}});
app.post('/api/quote',async(req,res)=>{try{const{amount=100000,currency='NGN',asset='USDC',cryptoUsd=asset==='XLM'?0.11:1}=req.body||{};assertWithinLimits({amount,paused,maxOrder:+process.env.MAX_ORDER_NGN||1000000});const r=await liveRate(currency);res.json({...quote({amount,currency,asset,baseRate:r.rate,spreadBps,cryptoUsd}),rateSource:r.source,rateStale:!!r.stale})}catch(e){res.status(e.code==='RATE_UNAVAILABLE'?503:400).json({error:e.message})}});
app.post('/api/orders',async(req,res)=>{try{const key=req.headers['idempotency-key'];const result=await idem.run(key,async()=>{const{amount,currency='NGN',asset='USDC',email}=req.body||{};assertWithinLimits({amount,paused});const r=await liveRate(currency);const q={...quote({amount,currency,asset,baseRate:r.rate,spreadBps,cryptoUsd:asset==='XLM'?0.11:1}),rateSource:r.source,rateStale:!!r.stale};const order={id:'OR-'+crypto.randomUUID().slice(0,8).toUpperCase(),status:'created',amount,currency,asset,email:email||null,quote:q,wallet:null,txHash:null,createdAt:new Date().toISOString()};transition(order,'payment_pending');orders.set(order.id,order);log('order.created',{id:order.id,amount,currency,asset});return{order,payment:{provider:'flutterwave',note:'Create Flutterwave checkout server-side; never trust browser payment success.'}}});res.status(201).json(result)}catch(e){res.status(400).json({error:e.message})}});
app.post('/api/webhooks/flutterwave',async(req,res)=>{const ok=verifyFlutterwaveWebhook({secretHash:process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH,header:req.headers['verif-hash']});if(!ok)return res.status(401).json({error:'invalid signature'});const event=req.body||{};const txId=event?.data?.id;const ref=event?.data?.tx_ref;try{await idem.run(`flw:${txId}:${event.event}`,async()=>{ // Mandatory API recheck before marking paid.
 if(!process.env.FLUTTERWAVE_SECRET_KEY)throw new Error('Flutterwave secret not configured');
 const r=await fetch(`https://api.flutterwave.com/v3/transactions/${txId}/verify`,{headers:{Authorization:`Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`}});const j=await r.json();if(j?.data?.status!=='successful')throw new Error('Payment not successful on recheck');
 const order=[...orders.values()].find(o=>o.id===ref);if(order&&order.status==='payment_pending'){if(j.data.amount<order.amount||j.data.currency!==order.currency)throw new Error('Amount/currency mismatch');transition(order,'payment_confirmed');log('payment.confirmed',{id:order.id,txId})}});res.json({ok:true})}catch(e){log('webhook.rejected',{error:e.message,txId});res.status(400).json({error:e.message})}});
app.post('/api/orders/:id/wallet',async(req,res)=>{const order=orders.get(req.params.id);if(!order)return res.status(404).json({error:'not found'});const{wallet,asset}=req.body||{};if(!isStellarAddress(wallet))return res.status(400).json({error:'Invalid Stellar wallet address'});if(asset&&!ASSETS.includes(asset))return res.status(400).json({error:'Stellar assets only'});try{if(order.status==='payment_confirmed')transition(order,'wallet_submitted');order.wallet=wallet;if(asset)order.asset=asset;
 // Horizon trustline check (issued assets only). Issuers must be configured/verified in production config.
 let hasTrustline=order.asset==='XLM';
 if(!hasTrustline){const horizon=process.env.STELLAR_HORIZON_URL||'https://horizon.stellar.org';const r=await fetch(`${horizon}/accounts/${wallet}`);if(r.ok){const acct=await r.json();hasTrustline=(acct.balances||[]).some(b=>b.asset_code===order.asset)}}
 if(!hasTrustline){if(order.status==='wallet_submitted')transition(order,'trustline_required');return res.json({order,trustline:{active:false,guide:[`Open your Stellar wallet`,`Add trustline for ${order.asset} from the verified issuer`,`Return here and tap Recheck trustline`]}})}
 if(order.status==='trustline_required')transition(order,'wallet_submitted');transition(order,'ready_to_send');log('wallet.ready',{id:order.id});res.json({order,trustline:{active:true}})}catch(e){res.status(400).json({error:e.message})}});
app.get('/api/orders/:id',(req,res)=>{const o=orders.get(req.params.id);o?res.json(o):res.status(404).json({error:'not found'})});
app.post('/api/support',(req,res)=>{const{id,message}=req.body||{};log('support',{id,message:String(message||'').slice(0,500)});res.json({ok:true,ticket:'SUP-'+crypto.randomUUID().slice(0,6).toUpperCase()})});
app.get('/api/admin/overview',admin,(req,res)=>res.json({paused,rates,spreadBps,rateStatus:rateProvider.status(),orders:[...orders.values()],refunds,audit:audit.slice(-100),liquidity:{note:'Read hot wallet balance from Horizon; cold reserve offline.'}}));
app.post('/api/admin/rates',admin,(req,res)=>{rates={...rates,...req.body.rates};rateProvider.setAdminRates(req.body.rates||{});if(req.body.spreadBps!=null)spreadBps=+req.body.spreadBps;log('admin.rates',{rates,spreadBps});res.json({rates,spreadBps,rateStatus:rateProvider.status()})});
app.post('/api/admin/pause',admin,(req,res)=>{paused=!!req.body.paused;log('admin.pause',{paused});res.json({paused})});
app.post('/api/admin/refunds',admin,(req,res)=>{const o=orders.get(req.body.orderId);if(!o)return res.status(404).json({error:'not found'});transition(o,'refund_queued');refunds.push({orderId:o.id,reason:req.body.reason,at:new Date().toISOString()});res.json({ok:true,refunds})});
// Treasury sending is intentionally not auto-enabled in this scaffold.
// Production sender must: load secret only from secret manager, check liquidity/limits/pause,
// build Stellar tx with memo=order id, submit once with idempotency, store tx hash, reconcile Horizon.
const port=+process.env.PORT||8787;app.listen(port,()=>console.log(`OrbitRamp API http://localhost:${port}`));
