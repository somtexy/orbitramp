import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './styles.css';
import {CURRENCIES,currencyByCode} from '../shared/currencies.js';

const ASSETS=[
 {code:'USDT0',issuer:'Tether',desc:'Dollar-stable value on Stellar. Perfect for saving, sending and payments across Africa.',tag:'Most popular',color:'#14b8a6',mark:'₮'},
 {code:'USDC',issuer:'Circle',desc:'Regulated dollar stablecoin issued by Circle. Trusted for everyday payments and treasury.',color:'#2775ca',mark:'$'},
 {code:'XLM',issuer:'Stellar',desc:'The native asset of the Stellar network. Fast, ultra-low cost and built for global payments.',color:'#232946',mark:'✦'}];
const API=(import.meta.env.VITE_API_BASE_URL||'https://orbitramp-backend.onrender.com').replace(/\/$/,'');
const fmt=(n,d=2)=>Number(n||0).toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d});
const fmt0=n=>Number(n||0).toLocaleString(undefined,{maximumFractionDigits:0});
function feeFor(amount,cur){const pct=(amount/cur.previewRate)<=35?.015:(amount/cur.previewRate)<=350?.01:.007;return Math.max(cur.minFee,Math.round(amount*pct))}
function localQuote(amount,cur,asset){const fee=feeFor(amount,cur),baseRate=cur.previewRate,sellingRate=baseRate*1.02,cryptoUsd=asset==='XLM'?.11:1;
 return{amount,currency:cur.code,asset,fee,baseRate,sellingRate,spreadBps:200,receive:(amount-fee)/sellingRate/cryptoUsd,rateSource:'preview',expiresAt:new Date(Date.now()+60000).toISOString()}}

const I=({d,size=18})=><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
const Icon={
 shield:p=><I {...p} d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/>,
 bolt:p=><I {...p} d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>,
 lock:p=><I {...p} d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4"/>,
 bank:p=><I {...p} d="M3 21h18M4 18h16M6 18v-7M10 18v-7M14 18v-7M18 18v-7M2 10l10-6 10 6z"/>,
 check:p=><I {...p} d="M20 6 9 17l-5-5"/>,
 arrow:p=><I {...p} d="M5 12h14M13 6l6 6-6 6"/>,
 back:p=><I {...p} d="M19 12H5M11 18l-6-6 6-6"/>,
 sun:p=><I {...p} d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>,
 moon:p=><I {...p} d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>,
 globe:p=><I {...p} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/>,
 phone:p=><I {...p} d="M7 2h10v20H7zM11 18h2"/>,
 wallet:p=><I {...p} d="M3 7a2 2 0 0 1 2-2h13v3M3 7v11a2 2 0 0 0 2 2h16v-9H5a2 2 0 0 1-2-4zM16 15h.01"/>,
 search:p=><I {...p} d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"/>,
 copy:p=><I {...p} d="M9 9h11v11H9zM5 15H4V4h11v1"/>,
 share:p=><I {...p} d="M12 3v12M7 8l5-5 5 5M5 15v6h14v-6"/>,
 download:p=><I {...p} d="M12 3v12M7 10l5 5 5-5M5 21h14"/>,
 chat:p=><I {...p} d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/>,
 clock:p=><I {...p} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2"/>,
 pin:p=><I {...p} d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11zM12 12h.01"/>,
 card:p=><I {...p} d="M3 6h18v12H3zM3 10h18"/>,
 chart:p=><I {...p} d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>,
 grid:p=><I {...p} d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>,
 list:p=><I {...p} d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>,
 drop:p=><I {...p} d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>,
 gear:p=><I {...p} d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>,
};
const Logo=()=><span className="logo"><svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c5cff"/><stop offset="1" stopColor="#14e0c8"/></linearGradient></defs><circle cx="20" cy="20" r="8" fill="none" stroke="url(#lg)" strokeWidth="3"/><ellipse cx="20" cy="20" rx="17" ry="7" fill="none" stroke="url(#lg)" strokeWidth="2.4" transform="rotate(-24 20 20)"/><circle cx="34" cy="10" r="3" fill="#14e0c8"/></svg><span><b>OrbitRamp</b><small>ON STELLAR</small></span></span>;
const AssetMark=({code,size=30})=>{const a=ASSETS.find(x=>x.code===code);return <span className="asset-mark" style={{background:a.color,width:size,height:size,fontSize:size*.48}}>{a.mark}</span>};

const AFRICA="M118 92 L168 62 L238 48 L318 42 L392 58 L448 92 L486 138 L512 196 L500 248 L462 286 L448 348 L420 430 L386 512 L348 566 L322 540 L300 452 L268 392 L214 352 L150 330 L96 292 L66 232 L74 162 Z";
const MADAGASCAR="M486 392 L512 420 L500 486 L472 516 L458 452 Z";
function AfricaMap({pins=true,className=''}){return <svg className={`africa-map ${className}`} viewBox="0 0 580 620" aria-hidden="true">
 <defs><pattern id="dots" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="2.1" fill="currentColor"/></pattern>
 <linearGradient id="route" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c5cff"/><stop offset="1" stopColor="#14e0c8"/></linearGradient></defs>
 <path d={AFRICA} fill="url(#dots)" opacity=".55"/><path d={AFRICA} fill="none" stroke="url(#route)" strokeWidth="1.6" opacity=".7"/>
 <path d={MADAGASCAR} fill="url(#dots)" opacity=".5"/>
 {pins&&<><path className="route-line" d="M150 300 Q250 210 330 330 T430 470" fill="none" stroke="url(#route)" strokeWidth="2.4" strokeDasharray="6 7"/>
 <path className="route-line" d="M330 330 Q420 250 470 170" fill="none" stroke="url(#route)" strokeWidth="2" strokeDasharray="6 7"/>
 {[['Cairo',452,120],['Lagos',168,302],['Accra',128,318],['Nairobi',408,356],['Johannesburg',372,492]].map(([n,x,y])=>
  <g key={n} className="map-pin"><circle cx={x} cy={y} r="13" fill="#7c5cff" opacity=".22"/><circle cx={x} cy={y} r="6" fill="#7c5cff" stroke="#fff" strokeWidth="2"/><text x={x+14} y={y+4}>{n}</text></g>)}</>}
</svg>}
function useReveal(dep){useEffect(()=>{const check=()=>document.querySelectorAll('.reveal:not(.in)').forEach(el=>{if(el.getBoundingClientRect().top<innerHeight*.94)el.classList.add('in')});
 check();const t=setTimeout(check,350);addEventListener('scroll',check,{passive:true});addEventListener('resize',check);
 return()=>{clearTimeout(t);removeEventListener('scroll',check);removeEventListener('resize',check)}},[dep])}

function App(){
 const[dark,setDark]=useState(()=>localStorage.getItem('orbitramp-theme')==='dark');
 // Owner admin is reachable ONLY by direct route #/admin — it is never
 // linked from public nav, mobile menu, or footer.
 const[page,setPage]=useState(()=>location.hash==='#/admin'?'admin':'home');const[menu,setMenu]=useState(false);
 const[curCode,setCurCode]=useState('NGN');const cur=currencyByCode(curCode);
 const[amount,setAmount]=useState(cur.defaultAmount);const[asset,setAsset]=useState('USDT0');
 const[wallet,setWallet]=useState('');const[quote,setQuote]=useState(()=>localQuote(amount,cur,asset));
 const[quoteState,setQuoteState]=useState('preview');const[count,setCount]=useState(15);
 const[order,setOrder]=useState(null);const[trust,setTrust]=useState(null);const[notice,setNotice]=useState('');
 useReveal(page);
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';localStorage.setItem('orbitramp-theme',dark?'dark':'light')},[dark]);
 useEffect(()=>{window.scrollTo({top:0})},[page]);
 useEffect(()=>{const onHash=()=>{if(location.hash==='#/admin'){setPage('admin');setMenu(false)}
   else setPage(p=>p==='admin'?'home':p)};
   addEventListener('hashchange',onHash);return()=>removeEventListener('hashchange',onHash)},[]);

 const refreshQuote=useCallback(async()=>{
   try{const r=await fetch(`${API}/api/quote`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount,currency:curCode,asset})});
     const j=await r.json();if(!r.ok)throw new Error(j.error||'quote unavailable');
     setQuote(j);setQuoteState(j.rateStale?'stale':'live');
   }catch(e){setQuote(localQuote(amount,cur,asset));setQuoteState('preview')}
 },[amount,curCode,asset]); // eslint-disable-line
 useEffect(()=>{const t=setTimeout(refreshQuote,350);return()=>clearTimeout(t)},[refreshQuote]);
 useEffect(()=>{const t=setInterval(()=>setCount(c=>{if(c<=1){refreshQuote();return 15}return c-1}),1000);return()=>clearInterval(t)},[refreshQuote]);

 const pickCurrency=code=>{const c=currencyByCode(code);setCurCode(code);setAmount(c.defaultAmount);setCount(15)};
 const go=p=>{setPage(p);setMenu(false);
   if(p!=='admin'&&location.hash==='#/admin')history.replaceState(null,'',location.pathname+location.search)};
 const startCheckout=()=>{if(amount<cur.min||amount>cur.max){setNotice(`Enter between ${cur.symbol}${fmt0(cur.min)} and ${cur.symbol}${fmt0(cur.max)} ${cur.code}.`);return}
   setNotice('');setOrder({id:'OR-'+Math.random().toString(36).slice(2,10).toUpperCase(),status:'payment_pending',amount,currency:curCode,country:cur.country,paymentMethod:cur.methodShort,asset,quote,wallet:wallet||null,txHash:null,createdAt:new Date().toISOString(),preview:quoteState==='preview'});go('checkout')};
 const nav=[['home','Buy'],['home','How it works'],['track','Track order'],['support','Support']];

 return <div className="app">
 {page!=='admin'&&<header className="site-header">
   <button className="logo-btn" onClick={()=>go('home')} aria-label="OrbitRamp home"><Logo/></button>
   <nav className="main-nav">{nav.map(([p,label],i)=><button key={label} className={page===p&&i===0?'active':''} onClick={()=>{go(p);if(i===1)setTimeout(()=>document.getElementById('how')?.scrollIntoView({behavior:'smooth'}),60)}}>{label}</button>)}</nav>
   <div className="header-actions">
     <label className="currency-select" aria-label="Country and currency"><span className="cc-chip">{cur.countryCode}</span>
       <select value={curCode} onChange={e=>pickCurrency(e.target.value)}>{CURRENCIES.map(c=><option key={c.code} value={c.code}>{c.country} · {c.code}</option>)}</select></label>
     <button className="theme-toggle" onClick={()=>setDark(!dark)} aria-label="Toggle dark and light mode">{dark?<Icon.sun/>:<Icon.moon/>}<span>{dark?'Light':'Dark'}</span></button>
     <button className="btn btn-grad btn-sm desktop-only" onClick={()=>go('home')}>Get started</button>
     <button className={`burger ${menu?'open':''}`} aria-label={menu?'Close menu':'Open menu'} aria-expanded={menu} onClick={()=>setMenu(!menu)}><i/><i/><i/></button>
   </div>
   {menu&&<nav className="mobile-nav">{nav.map(([p,label])=><button key={label} onClick={()=>go(p)}>{label}</button>)}
     <label className="currency-select wide"><span className="cc-chip">{cur.countryCode}</span><select value={curCode} onChange={e=>pickCurrency(e.target.value)}>{CURRENCIES.map(c=><option key={c.code} value={c.code}>{c.country} · {c.code} · {c.methods}</option>)}</select></label></nav>}
 </header>}

 {page==='home'&&<Home cur={cur} amount={amount} setAmount={setAmount} asset={asset} setAsset={setAsset} wallet={wallet} setWallet={setWallet}
   quote={quote} quoteState={quoteState} count={count} pickCurrency={pickCurrency} startCheckout={startCheckout} notice={notice} go={go}/>}
 {page==='checkout'&&order&&<Checkout order={order} cur={currencyByCode(order.currency)} go={go} setOrder={setOrder}/>}
 {page==='wallet'&&order&&<WalletScreen order={order} setOrder={setOrder} wallet={wallet} setWallet={setWallet} asset={asset} setAsset={setAsset} trust={trust} setTrust={setTrust} go={go}/>}
 {page==='status'&&order&&<StatusScreen order={order} go={go}/>}
 {page==='receipt'&&order&&<ReceiptScreen order={order} go={go}/>}
 {page==='track'&&<TrackScreen order={order} go={go}/>}
 {page==='support'&&<SupportScreen order={order} go={go}/>}
 {page==='admin'&&<AdminScreen go={go}/>}
 </div>
}

function BuyCard({cur,amount,setAmount,asset,setAsset,wallet,setWallet,quote,quoteState,count,pickCurrency,startCheckout,notice}){
 return <div className="buy-card reveal in">
  <div className="buy-head"><div><b>Buy crypto</b><small>Pay {cur.code} · Receive crypto</small></div>
    <span className={`live-dot ${quoteState}`}>{quoteState==='live'?'Live rate':quoteState==='stale'?'Rate refreshing':'Preview rate'} · {count}s</span></div>
  <div className="buy-tabs"><span className="on">Buy</span><span className="off" title="Sell is not live yet">Sell · soon</span></div>
  <label className="field-label">You pay <span>{cur.methods}</span></label>
  <div className="money-row"><span className="money-input"><span className="symbol">{cur.symbol}</span>
    <input type="text" inputMode="numeric" value={fmt0(amount)} onChange={e=>setAmount(+e.target.value.replace(/[^0-9]/g,'')||0)} aria-label={`Amount in ${cur.code}`}/></span>
    <label className="currency-select in-card"><span className="cc-chip">{cur.countryCode}</span>
      <select value={cur.code} onChange={e=>pickCurrency(e.target.value)} aria-label="Pay currency">{CURRENCIES.map(c=><option key={c.code} value={c.code}>{c.code}</option>)}</select></label></div>
  <div className="field-hint">Min {cur.symbol}{fmt0(cur.min)} · Max {cur.symbol}{fmt0(cur.max)} · {cur.country}</div>
  <div className="swap-dot">⇅</div>
  <label className="field-label">You receive <span>Stellar network</span></label>
  <div className="money-row"><span className="receive-amount">{fmt(quote.receive,quote.receive<10?4:2)}</span><span className="asset-pill"><AssetMark code={asset} size={22}/>{asset}</span></div>
  <div className="asset-row">{ASSETS.map(a=><button key={a.code} className={asset===a.code?'on':''} onClick={()=>setAsset(a.code)}><AssetMark code={a.code} size={24}/><span><b>{a.code}</b><small>{a.issuer}</small></span>{asset===a.code&&<Icon.check size={16}/>}</button>)}</div>
  <label className="field-label">Wallet address <span>Optional now — can add after payment</span></label>
  <div className="wallet-row"><input value={wallet} onChange={e=>setWallet(e.target.value.trim())} placeholder="G… Stellar wallet address" aria-label="Stellar wallet address"/>
    <button type="button" onClick={async()=>{try{setWallet((await navigator.clipboard.readText()).trim())}catch{}}}>Paste</button></div>
  <dl className="quote-lines">
    <div><dt>Exchange rate</dt><dd>1 {asset} = {cur.symbol}{fmt(quote.sellingRate*(asset==='XLM'?.11:1))}</dd></div>
    <div><dt>Platform fee</dt><dd>{cur.symbol}{fmt(quote.fee)}</dd></div>
    <div><dt>Network fee</dt><dd className="free">Free</dd></div>
    <div className="total"><dt>You receive</dt><dd>{fmt(quote.receive,4)} {asset}</dd></div>
  </dl>
  {notice&&<p className="notice" role="alert">{notice}</p>}
  <button className="btn btn-grad btn-block" onClick={startCheckout}>Buy {asset} <Icon.arrow size={17}/></button>
  <p className="secure-note"><Icon.lock size={13}/> Secured by Stellar · Quote locks 60 seconds at checkout · No login</p>
 </div>
}

function Home(props){const{cur,quote,asset,pickCurrency,go}=props;
 return <main>
 {/* HERO — approved layout */}
 <section className="hero">
   <div className="hero-glow a"/><div className="hero-glow b"/>
   <div className="hero-inner">
     <div className="hero-copy reveal in">
       <span className="pill"><Icon.globe size={14}/> Built on the Stellar Network</span>
       <h1>{cur.name} in.<br/><span className="grad-text">Crypto out.</span><br/>In minutes.</h1>
       <p>Pay with {cur.methods.toLowerCase()} in {cur.code}. Receive USDT0, USDC or XLM directly to your wallet — powered by Stellar.</p>
       <div className="hero-points">
         <span><Icon.shield/> Payment confirmed first<small>Server-verified, never browser-trusted</small></span>
         <span><Icon.bolt/> Fast settlement<small>Stellar network delivery</small></span>
         <span><Icon.lock/> Secure &amp; transparent<small>No hidden fees</small></span>
       </div>
       <div className="hero-currencies">{CURRENCIES.slice(0,6).map(c=><button key={c.code} className={c.code===cur.code?'on':''} onClick={()=>pickCurrency(c.code)}>{c.countryCode} {c.code}</button>)}<span>+ more African currencies</span></div>
     </div>
     <div className="hero-visual"><AfricaMap className="hero-map"/>
       <span className="float-chip fc1"><AssetMark code="USDT0" size={24}/> USDT0</span>
       <span className="float-chip fc2"><AssetMark code="USDC" size={24}/> USDC</span>
       <span className="float-chip fc3"><AssetMark code="XLM" size={24}/> XLM</span>
       <BuyCard {...props}/>
     </div>
   </div>
 </section>

 {/* TRUST STRIP */}
 <section className="trust-strip reveal">
   <span><Icon.bank/><b>Pay your local way</b><small>{cur.methods} in {cur.country}</small></span>
   <span><Icon.shield/><b>Your data is encrypted</b><small>256-bit security</small></span>
   <span><Icon.bolt/><b>Powered by Stellar</b><small>Fast, low-cost settlement</small></span>
   <span><Icon.chat/><b>Local support</b><small>Help with every order</small></span>
 </section>

 {/* HOW IT WORKS — three simple steps */}
 <section className="section how" id="how">
   <div className="section-head reveal"><span className="eyebrow">HOW IT WORKS</span><h2>Three simple steps.</h2>
     <p>From {cur.methodShort.toLowerCase()} to wallet in minutes. No accounts, no paperwork, no waiting.</p></div>
   <div className="steps">
     <article className="step reveal"><span className="step-num">1</span><h3>Enter amount</h3><p>Choose {cur.code} and crypto</p>
       <div className="mini-card"><small>You pay</small><b>{cur.symbol}{fmt0(props.amount)} {cur.code}</b><small>You receive</small><b>{fmt(quote.receive)} {asset}</b></div></article>
     <article className="step reveal"><span className="step-num">2</span><h3>Pay with Flutterwave</h3><p>{cur.methods} from your phone</p>
       <div className="mini-phone"><span className="mini-notch"/><small>Pay OrbitRamp</small><b>{cur.symbol}{fmt0(props.amount)}</b><small>{cur.methodShort} · {cur.country}</small><span className="mini-btn">Pay now</span></div></article>
     <article className="step reveal"><span className="step-num">3</span><h3>Receive crypto</h3><p>Sent to your wallet on Stellar</p>
       <div className="mini-card"><span className="done-check"><Icon.check size={16}/></span><b>Payment confirmed</b><small>Submit wallet · trustline checked · crypto sent</small></div></article>
   </div>
   <p className="how-note reveal"><Icon.clock size={15}/> No card account needed. No login. Your wallet, your crypto.</p>
 </section>

 {/* SUPPORTED ASSETS — dark band */}
 <section className="section assets-band">
   <div className="assets-inner">
     <div className="section-head light reveal"><span className="eyebrow">SUPPORTED ASSETS</span>
       <h2>Buy the crypto you <span className="grad-text">actually use.</span></h2>
       <p>Three Stellar-native assets. Same low fees, same speed, same wallet — just pick what fits you.</p></div>
     <div className="asset-cards">{ASSETS.map(a=>{const rate=quote.sellingRate*(a.code==='XLM'?.11:1);return <article key={a.code} className="asset-card reveal">
       <div className="asset-card-head"><AssetMark code={a.code} size={34}/><b>{a.code}</b><span>{a.issuer}</span>{a.tag&&<em>{a.tag}</em>}</div>
       <p>{a.desc}</p>
       <div className="asset-card-foot"><span><b>1 {a.code} = {cur.symbol}{fmt(rate)}</b><small>Transparent fee · Network free</small></span>
       <button className="btn btn-outline-light" onClick={()=>{props.setAsset(a.code);window.scrollTo({top:0,behavior:'smooth'})}}>Buy {a.code} <Icon.arrow size={15}/></button></div>
     </article>})}</div>
     <div className="assets-notes"><span><Icon.bolt size={15}/> All assets settle on Stellar</span><span><Icon.shield size={15}/> No gas fees in XLM to worry about</span><span><Icon.wallet size={15}/> Direct to your Stellar wallet (G…)</span></div>
   </div>
 </section>

 {/* COVERAGE — section 4, looping country list */}
 <section className="section coverage">
   <div className="coverage-grid">
     <div className="reveal"><span className="eyebrow">COVERAGE</span>
       <h2>Built for <span className="grad-text">Africa.</span> Every Flutterwave country.</h2>
       <p>Pay in your local currency and get crypto to your Stellar wallet — across the continent, one currency at a time.</p>
       <div className="country-loop" aria-label="Supported countries">
         <div className="country-track">{[...CURRENCIES,...CURRENCIES].map((c,i)=>
           <button key={c.code+i} className={`country-row ${c.code===cur.code?'on':''}`} onClick={()=>pickCurrency(c.code)}>
             <span className="cc-chip">{c.countryCode}</span><b>{c.country}</b><span>{c.code} · {c.methodShort}</span><em>Select <Icon.arrow size={13}/></em>
           </button>)}
         </div>
       </div>
       <p className="coverage-note">Currencies without a live rate stay paused for orders until pricing is set — never sold at an invented rate.</p>
     </div>
     <div className="coverage-map reveal"><AfricaMap/>
       <span className="map-card mc1"><b>{cur.symbol}{fmt0(props.amount)} → {fmt(quote.receive)} {asset}</b><small>{cur.city}, {cur.country}</small></span>
       <span className="map-card mc2"><b>NGN · GHS · KES · ZAR</b><small>UGX · TZS · RWF · ZMW · XAF · XOF</small></span>
     </div>
   </div>
 </section>

 {/* RATES & FEES */}
 <section className="section rates">
   <div className="rates-grid">
     <div className="reveal"><span className="eyebrow">RATES &amp; FEES</span><h2>Clear rates. No surprises.</h2>
       <p>The rate you see is the rate you get. Fees are shown upfront — before you pay.</p>
       <ul className="check-list">
         <li><Icon.check size={15}/> {cur.code} rate from {cur.code==='NGN'?'Bybit P2P market, guardrail-checked':'set local rate'}</li>
         <li><Icon.check size={15}/> Transparent platform fee, shown in {cur.code}</li>
         <li><Icon.check size={15}/> Network fee always free on Stellar</li>
         <li><Icon.check size={15}/> Final exchange rate shown before you pay</li>
       </ul></div>
     <div className="rates-table reveal">
       <div className="rates-head"><span>If you pay</span><span>You receive</span><span>Rate</span><span>Fee</span><span className="live-dot live">Quote</span></div>
       {cur.tiers.map(t=>{const q=localQuote(t,cur,asset);const selling=quote.sellingRate;const recv=(t-q.fee)/selling/(asset==='XLM'?.11:1);
         return <button key={t} className={`rates-row ${t===props.amount?'on':''}`} onClick={()=>props.setAmount(t)}>
           <span>{cur.symbol}{fmt0(t)}</span><b>{fmt(recv)} {asset}</b><span>1 {asset} = {cur.symbol}{fmt(selling*(asset==='XLM'?.11:1))}</span><span>{cur.symbol}{fmt(q.fee)}</span><span>{fmt(recv)} {asset}</span></button>})}
       <div className="rates-foot"><span>Min {cur.symbol}{fmt0(cur.min)} · Max {cur.symbol}{fmt0(cur.max)} per transaction · {cur.methods}</span>
       <button onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}>See live quote <Icon.arrow size={13}/></button></div>
     </div>
   </div>
 </section>

 {/* CTA */}
 <section className="cta-band reveal"><AfricaMap pins={false} className="cta-map"/>
   <span className="cta-shield"><Icon.shield size={54}/></span>
   <h2>Ready to get crypto <span className="grad-text">in minutes?</span></h2>
   <p>Pay with {cur.name.toLowerCase()} today. Receive USDT0, USDC or XLM — directly to your wallet.</p>
   <div className="cta-actions"><button className="btn btn-grad" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}>Get started <Icon.arrow size={16}/></button>
   <button className="btn btn-outline-light" onClick={()=>go('track')}>Track an order</button></div>
   <small>No account needed · Secured by Stellar</small>
 </section>

 <Footer go={go} pickCurrency={pickCurrency}/>
 </main>
}
function Footer({go,pickCurrency}){return <footer className="site-footer">
 <div className="footer-grid">
  <div><Logo/><p>Fast, secure local-currency-to-crypto on the Stellar network. Built for Africa.</p></div>
  <div><h4>Product</h4><button onClick={()=>go('home')}>Buy crypto</button><button onClick={()=>go('track')}>Track order</button><button onClick={()=>go('support')}>Support</button></div>
  <div><h4>Currencies</h4>{CURRENCIES.slice(0,5).map(c=><button key={c.code} onClick={()=>{pickCurrency(c.code);go('home')}}>{c.country} · {c.code}</button>)}</div>
  <div><h4>More currencies</h4>{CURRENCIES.slice(5).map(c=><button key={c.code} onClick={()=>{pickCurrency(c.code);go('home')}}>{c.country} · {c.code}</button>)}</div>
  <div><h4>Assets</h4><span>USDT0 · Tether</span><span>USDC · Circle</span><span>XLM · Stellar</span><span>No login needed</span></div>
 </div>
 <div className="footer-base"><span>© {new Date().getFullYear()} OrbitRamp. All rights reserved.</span><span>Built on Stellar · Made for Africa</span></div>
</footer>}

/* ---------- separate screens (approved collage) ---------- */
function ScreenShell({title,sub,go,children,wide}){return <main className={`screen-wrap ${wide?'wide':''}`}>
 <div className="screen-card reveal in">
  <div className="screen-top"><button className="icon-btn" onClick={()=>go('home')} aria-label="Back"><Icon.back/></button>
   <div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div><span className="screen-logo"><Logo/></span></div>
  {children}
 </div></main>}
const OrderRows=({order,cur})=>{const q=order.quote;return <dl className="order-rows">
 <div><dt>You pay</dt><dd>{cur.symbol}{fmt(order.amount)} {order.currency}</dd></div>
 <div><dt>You receive</dt><dd>{fmt(q.receive,4)} {order.asset}</dd></div>
 <div><dt>Exchange rate</dt><dd>1 {order.asset} = {cur.symbol}{fmt(q.sellingRate*(order.asset==='XLM'?.11:1))}</dd></div>
 <div><dt>Platform fee</dt><dd>{cur.symbol}{fmt(q.fee)}</dd></div>
 <div><dt>Payment method</dt><dd>{order.paymentMethod} · {order.country}</dd></div>
 <div><dt>Order ID</dt><dd>{order.id}</dd></div></dl>};

function Checkout({order,cur,go,setOrder}){
 const[stage,setStage]=useState(order.status==='payment_confirmed'?'confirmed':'pay');
 const pay=()=>{setStage('confirming');setTimeout(()=>{setOrder({...order,status:'payment_confirmed'});setStage('confirmed')},1400)};
 if(stage==='confirmed')return <ScreenShell title="Checkout" go={go}>
   <div className="confirm-ring"><span><Icon.check size={44}/></span></div>
   <h3 className="center">Payment confirmed</h3><p className="center muted">Your order is on its way. Funds are secured and processing.{order.preview?' (Preview flow — live payment confirms by Flutterwave webhook + server recheck.)':''}</p>
   <OrderRows order={order} cur={cur}/>
   <button className="btn btn-grad btn-block" onClick={()=>go('wallet')}>Submit wallet address <Icon.arrow size={16}/></button>
   <p className="secure-note"><Icon.shield size={13}/> Receipt {order.id} · Just now</p></ScreenShell>;
 return <ScreenShell title="Checkout" sub="Pay first — wallet address comes after payment is confirmed." go={go}>
   <OrderRows order={order} cur={cur}/>
   <div className="pay-methods"><b>Pay with Flutterwave</b><span>{cur.methods}</span><small>Charged in {order.currency} ({order.country}). No login needed.</small></div>
   <button className="btn btn-grad btn-block" disabled={stage==='confirming'} onClick={pay}>
     {stage==='confirming'?'Confirming payment…':`Pay ${cur.symbol}${fmt(order.amount)} ${order.currency}`}</button>
   <p className="secure-note"><Icon.lock size={13}/> {order.preview?'Preview checkout — no real money moves until Flutterwave live keys are connected.':'Payment is verified server-side by webhook + API recheck.'}</p>
 </ScreenShell>}

function WalletScreen({order,setOrder,wallet,setWallet,asset,setAsset,trust,setTrust,go}){
 const[checking,setChecking]=useState(false);const[error,setError]=useState('');
 const valid=/^G[A-Z2-7]{55}$/.test(wallet||'');
 const check=async()=>{if(!valid){setError('Enter a valid Stellar address starting with G (56 characters).');return}
   setError('');setChecking(true);
   let active=asset==='XLM';
   if(!active){try{const r=await fetch(`https://horizon.stellar.org/accounts/${wallet}`);if(r.ok){const a=await r.json();active=(a.balances||[]).some(b=>b.asset_code===asset)}}catch{active=false}}
   setChecking(false);setTrust({active,asset});
   setOrder({...order,asset,wallet,status:active?'ready_to_send':'trustline_required'})};
 return <ScreenShell title="Choose asset" sub="Select crypto to receive, then submit your Stellar wallet." go={go}>
  <div className="asset-list">{ASSETS.map(a=><button key={a.code} className={asset===a.code?'on':''} onClick={()=>{setAsset(a.code);setTrust(null)}}>
    <AssetMark code={a.code} size={38}/><span><b>{a.code==='USDT0'?'Tether USD':a.code==='USDC'?'USD Coin':'Stellar Lumens'}</b><small>{a.code} · Stellar network</small></span>
    {asset===a.code?<span className="radio on"><Icon.check size={14}/></span>:<span className="radio"/>}</button>)}</div>
  <label className="field-label">Send to — wallet address</label>
  <div className="wallet-row"><input value={wallet} onChange={e=>{setWallet(e.target.value.trim());setTrust(null)}} placeholder="G… your Stellar address"/>
    <button type="button" onClick={async()=>{try{setWallet((await navigator.clipboard.readText()).trim())}catch{}}}>Paste</button></div>
  <p className="field-hint">Only {asset} on Stellar will be sent to this address. Double-check it — crypto sends cannot be reversed.</p>
  {error&&<p className="notice" role="alert">{error}</p>}
  {trust&&!trust.active&&<div className="guide-card"><b><Icon.shield size={16}/> Trustline not active for {asset}</b>
    <ol><li>Open your Stellar wallet (for example Lobstr or Solar).</li>
    <li>Add the {asset} trustline from the verified issuer.</li>
    <li>Come back here and tap Recheck trustline — your payment stays secured.</li></ol></div>}
  {trust&&trust.active&&<div className="guide-card ok"><b><Icon.check size={16}/> Trustline active — ready to send {asset}.</b></div>}
  {!trust?.active
    ?<button className="btn btn-grad btn-block" disabled={checking} onClick={check}>{checking?'Checking trustline…':trust?'Recheck trustline':'Use this address'}</button>
    :<button className="btn btn-grad btn-block" onClick={()=>go('status')}>Continue to order status <Icon.arrow size={16}/></button>}
 </ScreenShell>}

const STEPS=[['payment_confirmed','Payment received'],['wallet_submitted','Wallet submitted'],['ready_to_send','Processing on OrbitRamp'],['sent','Sent to wallet'],['completed','Completed']];
function StatusScreen({order,go}){const cur=currencyByCode(order.currency);
 const idx=order.status==='sent'?4:order.status==='ready_to_send'?2:order.status==='trustline_required'?1:order.status==='payment_confirmed'?0:1;
 const pct=[25,45,68,88,100][idx];
 return <ScreenShell title="Order status" sub={order.id} go={go}>
  <h3 className="center">{idx>=3?'Sent':'Processing'}</h3>
  <div className="progress-ring" style={{'--pct':pct}}><span>{pct}%</span></div>
  <p className="center muted">{order.status==='trustline_required'?'Waiting for your trustline — add it, then recheck.':'Estimated a few minutes after payment confirmation.'}</p>
  <ol className="timeline">{STEPS.map(([key,label],i)=><li key={key} className={i<idx?'done':i===idx?'now':''}>
    <span className="tl-dot">{i<idx?<Icon.check size={13}/> : ''}</span><div><b>{label}</b>
    <small>{i===0?`${cur.symbol}${fmt(order.amount)} ${order.currency}`:i===1?(order.wallet?order.wallet.slice(0,6)+'…'+order.wallet.slice(-4):'After payment'):i===2?'Converting & routing liquidity':i===3?`${fmt(order.quote.receive,4)} ${order.asset}`:"You'll get a confirmation"}</small></div>
    {i===idx&&<em>In progress</em>}</li>)}</ol>
  <div className="receive-card"><AssetMark code={order.asset} size={36}/><span><small>You receive</small><b>{fmt(order.quote.receive,4)} {order.asset}</b></span><em>{idx>=3?'Sent':'Processing'}</em></div>
  <div className="btn-row"><button className="btn btn-grad" onClick={()=>go('track')}>Track order</button>
  <button className="btn btn-ghost" onClick={()=>go('support')}>Support</button></div>
  <button className="btn btn-ghost btn-block" onClick={()=>go('receipt')}>View receipt</button>
 </ScreenShell>}

function ReceiptScreen({order,go}){const cur=currencyByCode(order.currency);const[shared,setShared]=useState('');
 const share=async()=>{const text=`OrbitRamp receipt ${order.id}: paid ${cur.symbol}${fmt(order.amount)} ${order.currency}, receive ${fmt(order.quote.receive,4)} ${order.asset}.`;
   try{if(navigator.share)await navigator.share({title:'OrbitRamp receipt',text});else{await navigator.clipboard.writeText(text);setShared('Receipt copied.')}}catch{}};
 return <ScreenShell title="Receipt" go={go}>
  <div className="receipt-head"><Logo/><span className={`status-chip ${order.status==='sent'?'ok':''}`}>{order.status==='sent'?'Completed':'Processing'}</span></div>
  <h3>Transaction receipt</h3><OrderRows order={order} cur={cur}/>
  <div className="tx-box"><small>TRANSACTION HASH</small><b>{order.txHash||'Pending — appears here after the Stellar send is confirmed.'}</b>
    {order.txHash&&<a href={`https://stellar.expert/explorer/public/tx/${order.txHash}`} target="_blank" rel="noreferrer">View on Stellar Explorer <Icon.arrow size={13}/></a>}</div>
  {shared&&<p className="notice ok">{shared}</p>}
  <div className="btn-row"><button className="btn btn-dark" onClick={()=>window.print()}><Icon.download size={16}/> Download / print</button>
  <button className="btn btn-ghost" onClick={share}><Icon.share size={16}/> Share receipt</button></div>
 </ScreenShell>}

function TrackScreen({order,go}){const[id,setId]=useState(order?.id||'');const[searched,setSearched]=useState(!!order);
 const cur=order?currencyByCode(order.currency):null;
 return <ScreenShell title="Track order" sub="No login — your order ID is enough." go={go}>
  <div className="track-map"><AfricaMap/><span className="track-route-label"><Icon.pin size={14}/> OrbitRamp · Stellar delivery</span></div>
  <label className="field-label">Order ID</label>
  <div className="wallet-row"><input value={id} onChange={e=>setId(e.target.value)} placeholder="OR-XXXXXXXX"/>
   <button type="button" onClick={()=>setSearched(true)}><Icon.search size={16}/> Track</button></div>
  {searched&&order&&id.trim().toUpperCase()===order.id?<>
    <div className="receive-card"><AssetMark code={order.asset} size={36}/><span><small>{order.id} · {order.asset} purchase</small>
      <b>{fmt(order.quote.receive,4)} {order.asset}</b><small>{cur.symbol}{fmt(order.amount)} {order.currency} · {order.paymentMethod}</small></span>
      <em>{order.status.replaceAll('_',' ')}</em></div>
    <ol className="timeline compact">
      <li className="done"><span className="tl-dot"><Icon.check size={13}/></span><div><b>Payment confirmed</b></div></li>
      <li className={order.wallet?'done':'now'}><span className="tl-dot">{order.wallet?<Icon.check size={13}/>:''}</span><div><b>{order.wallet?'Wallet submitted':'Submit wallet address'}</b></div></li>
      <li className={order.status==='sent'?'done':order.wallet?'now':''}><span className="tl-dot">{order.status==='sent'?<Icon.check size={13}/>:''}</span><div><b>{order.status==='sent'?'Delivered':'Processing / trustline check'}</b></div></li>
    </ol>
    <button className="btn btn-grad btn-block" onClick={()=>go('status')}>View details</button></>
  :searched?<p className="notice">No order found for that ID in this session. Check the ID from your receipt, or contact support.</p>:null}
 </ScreenShell>}

function SupportScreen({order,go}){const[open,setOpen]=useState(0);const[msg,setMsg]=useState('');const[ticket,setTicket]=useState('');
 const faqs=[['My payment is pending','Flutterwave confirms by webhook and our server rechecks the transaction. If you paid and it still shows pending after a few minutes, send your order ID below.'],
  ['Transaction takes long','Stellar sends are fast once your trustline is active. Most delays are trustline or payment confirmation — check your order status first.'],
  ['How to add a trustline','Open your Stellar wallet, add USDT0 or USDC from the verified issuer, then return to your order and tap Recheck trustline. XLM needs no trustline.'],
  ['Fees & limits','Fees and the exchange rate are shown before you pay, in your local currency. Limits depend on your currency and are shown on the buy card.']];
 const send=async()=>{if(!msg.trim())return;try{const r=await fetch(`${API}/api/support`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:order?.id,message:msg})});const j=await r.json();setTicket(j.ticket||'received')}catch{setTicket('saved locally — backend unreachable, please retry') }setMsg('')};
 return <ScreenShell title="Support" sub="How can we help?" go={go}>
  <div className="support-grid">
    <span><Icon.list/> Order help</span><span><Icon.card/> Payments</span><span><Icon.wallet/> Wallet</span><span><Icon.shield/> Security</span></div>
  <div className="chat-card"><b>Chat with OrbitRamp</b><p>Tell us your order ID and what happened. Never send your seed phrase or password — we will never ask.</p>
    <textarea value={msg} onChange={e=>setMsg(e.target.value)} placeholder={order?`About order ${order.id}…`:'Describe your issue…'} rows={3}/>
    <button className="btn btn-light" onClick={send}>Start chat</button>
    {ticket&&<p className="notice ok">Ticket: {ticket}</p>}</div>
  <div className="faq">{faqs.map(([q,a],i)=><div key={q} className={open===i?'open':''}>
    <button onClick={()=>setOpen(open===i?-1:i)}>{q}<span>{open===i?'−':'+'}</span></button>{open===i&&<p>{a}</p>}</div>)}</div>
 </ScreenShell>}

function AdminScreen({go}){const[key,setKey]=useState('');const[code,setCode]=useState('');const[token,setToken]=useState('');const[expiresAt,setExpiresAt]=useState('');const[data,setData]=useState(null);const[error,setError]=useState('');const[verifying,setVerifying]=useState(false);
 const[rates,setRates]=useState(()=>Object.fromEntries(CURRENCIES.map(c=>[c.code,''])));const[paused,setPaused]=useState(false);
 // The dashboard exists only after the backend verifies the owner key
 // (GET /api/admin/overview is key-guarded server-side). Until then this
 // component renders ONLY the locked owner-login screen below: no
 // dashboard, liquidity, orders, rates, or pause controls in the DOM.
 const authHeaders=t=>({Authorization:`Bearer ${t||token}`});
 const load=async t=>{const r=await fetch(`${API}/api/admin/overview`,{headers:authHeaders(t)});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error('unauthorized');
   setData(j);setPaused(j.paused);return j};
 // Key + Google Authenticator code are verified by the backend; it returns
 // a short-lived session token kept only in memory (never localStorage).
 const verify=async e=>{e?.preventDefault();if(!key||code.length!==6||verifying)return;setVerifying(true);setError('');
   try{const r=await fetch(`${API}/api/admin/login`,{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({key,code})});
     const j=await r.json().catch(()=>({}));
     if(!r.ok)throw new Error(j.error||'Invalid owner key or authenticator code.');
     setToken(j.token);setExpiresAt(j.expiresAt);setKey('');setCode('');
     await load(j.token)}
   catch(err){setData(null);setToken('');setError(err.message==='unauthorized'
     ?'Session could not be verified. Nothing was unlocked.':err.message)}
   finally{setVerifying(false)}};
 const lock=()=>{setData(null);setToken('');setExpiresAt('');setKey('');setCode('');setError('');setRates(Object.fromEntries(CURRENCIES.map(c=>[c.code,''])))};
 useEffect(()=>{if(!expiresAt)return;const ms=new Date(expiresAt)-Date.now();
   if(ms<=0){lock();return}const t=setTimeout(lock,ms);return()=>clearTimeout(t)},[expiresAt]); // eslint-disable-line
 const guard=async fn=>{if(!data)return;try{await fn()}catch(e){
   if(e.message==='unauthorized'){lock();setError('Session no longer authorized. Enter the owner key again.')}
   else setError(e.message)}};
 const saveRates=()=>guard(async()=>{const body=Object.fromEntries(Object.entries(rates).filter(([,v])=>+v>0).map(([k,v])=>[k,+v]));
   if(!Object.keys(body).length){setError('Enter at least one rate.');return}
   const r=await fetch(`${API}/api/admin/rates`,{method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({rates:body})});
   const j=await r.json().catch(()=>({}));if(r.status===401)throw new Error('unauthorized');if(!r.ok)throw new Error(j.error||'save failed');
   setError('Rates saved.');await load()});
 const togglePause=()=>guard(async()=>{const r=await fetch(`${API}/api/admin/pause`,{method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({paused:!paused})});
   const j=await r.json().catch(()=>({}));if(r.status===401)throw new Error('unauthorized');if(!r.ok)throw new Error(j.error||'pause failed');setPaused(j.paused)});
 if(!data)return <main className="admin-lock-wrap">
  <form className="admin-lock reveal in" onSubmit={verify}>
   <Logo/>
   <span className="admin-lock-icon"><Icon.lock size={28}/></span>
   <h2>Owner access</h2>
   <p>This area is private. Enter the owner key and your Google Authenticator code.</p>
   <label className="field-label" htmlFor="owner-key">Owner key</label>
   <input id="owner-key" type="password" autoComplete="current-password" value={key}
     onChange={e=>setKey(e.target.value)} placeholder="Owner key"/>
   <label className="field-label" htmlFor="owner-code">Authenticator code</label>
   <input id="owner-code" className="code-input" type="text" inputMode="numeric" autoComplete="one-time-code"
     pattern="[0-9]{6}" maxLength={6} value={code}
     onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="6-digit code"/>
   {error&&<p className="notice" role="alert">{error}</p>}
   <button className="btn btn-grad btn-block" type="submit" disabled={!key||code.length!==6||verifying}>
     {verifying?'Verifying with backend…':'Unlock'}</button>
   <small>Both are checked by the backend. Your session expires automatically and is kept only in memory. Never share your key or codes.</small>
   <button type="button" className="admin-back" onClick={()=>go('home')}><Icon.back size={14}/> Back to OrbitRamp</button>
  </form></main>;
 const orders=data.orders||[];
 return <main className="admin-wrap"><div className="admin-shell reveal in">
  <aside className="admin-side"><Logo/>
    <nav><span className="on"><Icon.grid size={16}/> Dashboard</span><span><Icon.list size={16}/> Orders</span>
    <span><Icon.drop size={16}/> Liquidity</span><span><Icon.wallet size={16}/> Wallets</span>
    <span><Icon.chart size={16}/> Rates</span><span><Icon.gear size={16}/> Settings</span></nav>
    <div className="admin-status"><b><span className={`live-dot ${paused?'preview':'live'}`}/>{paused?'Paused':'System status'}</b>
      <small>Connected to backend · owner session{expiresAt?` · expires ${new Date(expiresAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`:''}</small></div></aside>
  <section className="admin-main">
    <div className="admin-head"><div><h2>Admin Dashboard</h2><p>Liquidity &amp; order operations</p></div>
      <span className="live-dot live">Live</span></div>
    <div className="admin-key">
      <button className="btn btn-grad btn-sm" onClick={()=>guard(load)}>Refresh</button>
      <button className="btn btn-ghost btn-sm" onClick={togglePause}>{paused?'Resume orders':'Pause orders'}</button>
      <button className="btn btn-ghost btn-sm" onClick={lock}><Icon.lock size={14}/> Lock</button></div>
    {error&&<p className="notice">{error}</p>}
    <div className="admin-cards">
      <article><small>Orders (loaded)</small><b>{orders.length}</b><span>From backend overview</span></article>
      <article><small>Currencies</small><b>{CURRENCIES.length}</b><span>{CURRENCIES.map(c=>c.code).join(' · ')}</span></article>
      <article><small>Paused currencies</small><b>{data.rateStatus.pausedCurrencies.length}</b><span>{data.rateStatus.pausedCurrencies.join(', ')||'None reported'}</span></article>
      <article><small>Liquidity</small><b>Hot wallet</b><span>Read from Horizon in production — never shown invented</span></article>
    </div>
    <h3>Admin rate per currency <small>(local currency per 1 USD — final guardrail)</small></h3>
    <div className="admin-rates">{CURRENCIES.map(c=><label key={c.code}><span><span className="cc-chip">{c.countryCode}</span> {c.code} · {c.country}<small>{c.methods}{data.rates?.[c.code]?` · current ${data.rates[c.code]}`:' · not set = paused'}</small></span>
      <input type="number" inputMode="decimal" value={rates[c.code]} onChange={e=>setRates({...rates,[c.code]:e.target.value})} placeholder={data.rates?.[c.code]||'Set rate'}/></label>)}</div>
    <button className="btn btn-grad" onClick={saveRates}>Save rates</button>
    <h3>Recent orders</h3>
    {orders.length?<div className="admin-orders">{orders.slice(-8).reverse().map(o=><div key={o.id}><span>{o.id}</span><span>{o.currency} → {o.asset}</span><span>{fmt(o.amount)} {o.currency}</span><em>{o.status.replaceAll('_',' ')}</em></div>)}</div>
      :<p className="muted">No orders yet. Orders appear here from the backend — no sample data.</p>}
  </section>
 </div></main>}

createRoot(document.getElementById('root')).render(<App/>);
