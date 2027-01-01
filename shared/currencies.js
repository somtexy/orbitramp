// Flutterwave-supported African currencies OrbitRamp can price.
// `previewRate` is ONLY a clearly-labelled frontend preview fallback when the
// backend is unreachable; real quotes always come from the backend
// (Bybit P2P for NGN, admin-set guardrail rate for every other currency).
// A currency with no admin rate on the backend is paused, never invented.
export const CURRENCIES = [
  { code:'NGN', country:'Nigeria', countryCode:'NG', name:'Naira', symbol:'₦', methods:'Bank transfer · Card · USSD', methodShort:'Bank transfer', city:'Lagos', min:5000, max:2000000, dailyLimit:5000000, minFee:200, defaultAmount:50000, tiers:[10000,50000,100000,500000,1000000], previewRate:1500 },
  { code:'GHS', country:'Ghana', countryCode:'GH', name:'Cedi', symbol:'GH₵', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Accra', min:50, max:20000, dailyLimit:50000, minFee:2, defaultAmount:750, tiers:[100,500,1000,5000,10000], previewRate:15 },
  { code:'KES', country:'Kenya', countryCode:'KE', name:'Shilling', symbol:'KSh', methods:'M-Pesa · Card', methodShort:'M-Pesa', city:'Nairobi', min:500, max:250000, dailyLimit:500000, minFee:20, defaultAmount:10000, tiers:[1000,5000,10000,50000,100000], previewRate:129 },
  { code:'ZAR', country:'South Africa', countryCode:'ZA', name:'Rand', symbol:'R', methods:'Card · EFT', methodShort:'Card / EFT', city:'Johannesburg', min:100, max:50000, dailyLimit:100000, minFee:5, defaultAmount:1000, tiers:[200,1000,5000,10000,25000], previewRate:18 },
  { code:'UGX', country:'Uganda', countryCode:'UG', name:'Shilling', symbol:'USh', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Kampala', min:10000, max:5000000, dailyLimit:10000000, minFee:500, defaultAmount:200000, tiers:[50000,100000,200000,1000000,2000000], previewRate:3700 },
  { code:'TZS', country:'Tanzania', countryCode:'TZ', name:'Shilling', symbol:'TSh', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Dar es Salaam', min:10000, max:5000000, dailyLimit:10000000, minFee:500, defaultAmount:150000, tiers:[25000,100000,250000,1000000,2000000], previewRate:2500 },
  { code:'RWF', country:'Rwanda', countryCode:'RW', name:'Franc', symbol:'RF', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Kigali', min:5000, max:2000000, dailyLimit:5000000, minFee:200, defaultAmount:75000, tiers:[10000,50000,100000,500000,1000000], previewRate:1300 },
  { code:'ZMW', country:'Zambia', countryCode:'ZM', name:'Kwacha', symbol:'K', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Lusaka', min:100, max:50000, dailyLimit:100000, minFee:5, defaultAmount:1500, tiers:[250,1000,2500,10000,25000], previewRate:25 },
  { code:'XAF', country:'Cameroon', countryCode:'CM', name:'CFA Franc', symbol:'FCFA', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Douala', min:3000, max:1000000, dailyLimit:2500000, minFee:100, defaultAmount:30000, tiers:[5000,25000,50000,250000,500000], previewRate:600 },
  { code:'XOF', country:"Côte d'Ivoire", countryCode:'CI', name:'CFA Franc', symbol:'CFA', methods:'Mobile money · Card', methodShort:'Mobile money', city:'Abidjan', min:3000, max:1000000, dailyLimit:2500000, minFee:100, defaultAmount:30000, tiers:[5000,25000,50000,250000,500000], previewRate:600 },
];
export const CURRENCY_CODES = CURRENCIES.map(c => c.code);
export const currencyByCode = (code) => CURRENCIES.find(c => c.code === String(code || '').toUpperCase()) || null;
export const isSupportedCurrency = (code) => !!currencyByCode(code);
