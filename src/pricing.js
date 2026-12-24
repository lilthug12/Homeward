// Pricing, corridors, limits. The SERVER is the source of truth for every number
// a customer pays — the browser only displays estimates.

const COUNTRIES = {
  KE: { name: "Kenya", flag: "🇰🇪", cur: "KES", mid: 129.35, methods: ["mobile", "bank", "cash"], mobile: "M-Pesa, Airtel Money" },
  NG: { name: "Nigeria", flag: "🇳🇬", cur: "NGN", mid: 1542.1, methods: ["bank", "mobile", "cash"], mobile: "OPay, MTN MoMo" },
  GH: { name: "Ghana", flag: "🇬🇭", cur: "GHS", mid: 15.62, methods: ["mobile", "bank", "cash"], mobile: "MTN MoMo, Telecel Cash" },
  UG: { name: "Uganda", flag: "🇺🇬", cur: "UGX", mid: 3684.0, methods: ["mobile", "bank"], mobile: "MTN MoMo, Airtel Money" },
  SN: { name: "Senegal", flag: "🇸🇳", cur: "XOF", mid: 604.8, methods: ["mobile", "cash"], mobile: "Wave, Orange Money" },
  ET: { name: "Ethiopia", flag: "🇪🇹", cur: "ETB", mid: 128.4, methods: ["bank", "mobile", "cash"], mobile: "telebirr" },
  PH: { name: "Philippines", flag: "🇵🇭", cur: "PHP", mid: 58.12, methods: ["mobile", "bank", "cash"], mobile: "GCash, Maya" },
  IN: { name: "India", flag: "🇮🇳", cur: "INR", mid: 84.27, methods: ["bank", "mobile"], mobile: "UPI" },
  MX: { name: "Mexico", flag: "🇲🇽", cur: "MXN", mid: 19.84, methods: ["bank", "cash", "mobile"], mobile: "Mercado Pago" },
  GT: { name: "Guatemala", flag: "🇬🇹", cur: "GTQ", mid: 7.71, methods: ["cash", "bank"], mobile: "" },
  HT: { name: "Haiti", flag: "🇭🇹", cur: "HTG", mid: 131.2, methods: ["cash", "mobile"], mobile: "MonCash" },
  PK: { name: "Pakistan", flag: "🇵🇰", cur: "PKR", mid: 278.6, methods: ["bank", "mobile", "cash"], mobile: "JazzCash, Easypaisa" },
  CD: { name: "Democratic Republic of the Congo", flag: "🇨🇩", cur: "CDF", mid: 2200, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
  CG: { name: "Republic of the Congo", flag: "🇨🇬", cur: "XAF", mid: 600, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
  TZ: { name: "Tanzania", flag: "🇹🇿", cur: "TZS", mid: 2500, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
  RW: { name: "Rwanda", flag: "🇷🇼", cur: "RWF", mid: 1450, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
  ZM: { name: "Zambia", flag: "🇿🇲", cur: "ZMW", mid: 27, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
  ZA: { name: "South Africa", flag: "🇿🇦", cur: "ZAR", mid: 17, methods: ["bank", "cash"], mobile: "" },
  CM: { name: "Cameroon", flag: "🇨🇲", cur: "XAF", mid: 600, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
  CI: { name: "Côte d'Ivoire", flag: "🇨🇮", cur: "XOF", mid: 600, methods: ["mobile", "bank", "cash"], mobile: "Mobile money (demo)" },
};

const METHODS = {
  mobile: { t: "Mobile money", ic: "📱", eta: "Within minutes", fee: 0 },
  bank: { t: "Bank deposit", ic: "🏦", eta: "Within 1 business day", fee: 1.99 },
  cash: { t: "Cash pickup", ic: "💵", eta: "Within 1 hour", fee: 2.99 },
};

const PAY = {
  card: { t: "Debit or credit card", ic: "💳", d: "Instant" },
  ach: { t: "Bank account (ACH)", ic: "🏛️", d: "No card fees · funds clear in 1–4 days" },
};

const LIMITS = { 1: { day: 999, month: 2999 }, 2: { day: 2999, month: 10000 } };
const MIN_SEND = 1;
const PROMOS = { WELCOME10: 10 };

// Your FX margin: the customer rate is the mid-market rate minus this spread.
// This (plus fees) is how remittance companies make money.
const rawFxMargin = process.env.FX_MARGIN;
const FX_MARGIN = rawFxMargin === undefined || rawFxMargin === ""
  ? 0.005
  : Number(rawFxMargin);

if (!Number.isFinite(FX_MARGIN) || FX_MARGIN < 0 || FX_MARGIN >= 1) {
  throw new Error("FX_MARGIN must be a number greater than or equal to 0 and less than 1");
}

// Swap this for a real FX feed (e.g. your payout partner's rate API) in production.
function midRate(code) {
  const base = COUNTRIES[code].mid;
  const t = Date.now() / 60000;
  return base * (1 + Math.sin(t + code.charCodeAt(0)) * 0.002);
}
function customerRate(code) {
  return +(midRate(code) * (1 - FX_MARGIN)).toFixed(4);
}
function allRates() {
  return Object.fromEntries(Object.keys(COUNTRIES).map((c) => [c, customerRate(c)]));
}

function transferFee(amount, method, firstFree) {
  if (firstFree) return 0;
  const tier = amount < 100 ? 2.99 : amount < 500 ? 3.99 : 4.99;
  return tier + METHODS[method].fee;
}

/** Authoritative quote. Throws Error with .status=400 on bad input. */
function quote({ amount, country, method, promo }, { firstFree }) {
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const c = COUNTRIES[country];
  if (!c) throw bad("Unsupported destination country");
  if (!c.methods.includes(method)) throw bad("That delivery method isn't available for " + c.name);
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw bad("Amount must be a valid number");
  }
  const amt = Math.round(amount * 100) / 100;
  if (amt < MIN_SEND) throw bad(`Minimum send is $${MIN_SEND}`);
  if (amt > LIMITS[2].day) throw bad("Amount exceeds the maximum single transfer");

  let fee = transferFee(amt, method, firstFree);
  if (promo !== undefined && promo !== null && typeof promo !== "string") {
    throw bad("Invalid promo code");
  }
  const promoCode = (promo || "").trim().toUpperCase();
  const promoValue = PROMOS[promoCode] || 0;
  fee = Math.max(0, fee - promoValue);
  fee = Math.round(fee * 100) / 100;

  const rate = customerRate(country);
  const total = Math.round((amt + fee) * 100) / 100;
  return {
    amount: amt, fee, total, rate, cur: c.cur, country, method,
    receive: Math.round(amt * rate * 100) / 100,
    eta: METHODS[method].eta,
    promo: promoValue ? promoCode : null,
    totalCents: Math.round(total * 100),
  };
}

module.exports = { COUNTRIES, METHODS, PAY, LIMITS, PROMOS, quote, allRates, customerRate };