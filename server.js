// Homeward backend — zero dependencies, Node 18+.
// Run: node server.js   (reads .env if present)
const fs = require("fs");
const path = require("path");

// ---- .env loader (must run before other modules read process.env) ----
try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

const http = require("http");
const crypto = require("crypto");
const { data, save } = require("./src/db");
const pricing = require("./src/pricing");
const stripe = require("./src/stripe");
const { provider: payouts } = require("./src/payouts");
const { sendCode } = require("./src/notify");

const PORT = Number(process.env.PORT || 3000);
const PROD = process.env.NODE_ENV === "production";
const PUBLISHABLE = process.env.STRIPE_PUBLISHABLE_KEY || "";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const MODE = stripe.enabled ? "stripe" : "mock";

// ---------------- helpers ----------------
const id = (p) => p + crypto.randomBytes(6).toString("hex");
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const httpErr = (status, message) => Object.assign(new Error(message), { status });

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 100_000) {
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(httpErr(413, "Body too large")); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").filter(Boolean).map((c) => {
    const i = c.indexOf("=");
    return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1).trim())];
  }));
}

function currentUser(req) {
  const token = cookies(req).hw_session;
  if (!token) return null;
  const s = data.sessions[sha(token)];
  if (!s || s.expires < Date.now()) return null;
  return data.users[s.userId] || null;
}

function requireUser(req) {
  const u = currentUser(req);
  if (!u) throw httpErr(401, "Please sign in");
  return u;
}

// Basic in-memory rate limiter (per IP + bucket)
const hits = new Map();
function rateLimit(req, bucket, max, windowMs) {
  const key = bucket + ":" + (req.socket.remoteAddress || "");
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  if (arr.length > max) throw httpErr(429, "Too many attempts. Try again shortly.");
}

const mask = (acc) => (acc ? "••" + String(acc).replace(/\D/g, "").slice(-4) : "");

function publicRecipient(r) {
  return {
    id: r.id, name: r.name, country: r.country, relation: r.relation, method: r.method,
    account: r.method === "cash" ? "Cash pickup" : (r.bank ? r.bank + " " : "") + mask(r.account),
  };
}

function publicTransfer(t) {
  const { userId, paymentIntentId, payout, idempotencyKey, ...rest } = t;
  return rest;
}

function activeTotal(user, days) {
  const since = Date.now() - days * 864e5;
  return Object.values(data.transfers)
    .filter((t) => t.userId === user.id && t.created > since)
    .filter((t) => ["processing", "delivered", "payment_pending"].includes(t.state) ||
      (t.state === "awaiting_payment" && Date.now() - t.created < 3600e3))
    .reduce((a, t) => a + t.amount, 0);
}

function refreshAll(user) {
  let changed = false;
  for (const t of Object.values(data.transfers)) {
    if (t.userId === user.id && payouts.refresh(t)) changed = true;
  }
  if (changed) save();
}

function me(user) {
  refreshAll(user);
  const transfers = Object.values(data.transfers)
    .filter((t) => t.userId === user.id && t.state !== "awaiting_payment")
    .sort((a, b) => b.created - a.created)
    .map(publicTransfer);
  const recipients = Object.values(data.recipients).filter((r) => r.userId === user.id).map(publicRecipient);
  return {
    user: { name: user.name, email: user.email, phone: user.phone, kycLevel: user.kycLevel, firstFree: user.firstFree, referral: user.referral },
    usage: { day: activeTotal(user, 1), month: activeTotal(user, 30) },
    recipients, transfers,
  };
}

async function markPaid(t) {
  if (!["awaiting_payment", "payment_pending"].includes(t.state)) return;
  t.state = "processing";
  t.stage = 0;
  t.times = { 0: Date.now() };
  const u = data.users[t.userId];
  if (u) u.firstFree = false;
  const r = data.recipients[t.recipientId];
  // Full recipient details go to the payout partner here.
  t.payout = await payouts.createPayout({ ...t, recipient: r });
  save();
}

// ---------------- routes ----------------
const routes = [];
const route = (method, pattern, handler) =>
  routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), handler });

route("GET", "/api/config", async () => ({
  mode: MODE,
  stripePublishableKey: MODE === "stripe" ? PUBLISHABLE : null,
  countries: pricing.COUNTRIES, methods: pricing.METHODS, pay: pricing.PAY, limits: pricing.LIMITS,
  rates: pricing.allRates(),
}));

route("POST", "/api/auth/start", async ({ req, body }) => {
  rateLimit(req, "otp", 5, 10 * 60e3);
  const name = String(body.name || "").trim().slice(0, 80);
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim().slice(0, 30);
  if (!/^\S+@\S+\.\S+$/.test(email)) throw httpErr(400, "Enter a valid email");
  let user = Object.values(data.users).find((u) => u.email === email);
  if (!user) {
    if (name.split(/\s+/).length < 2) throw httpErr(400, "Enter your first and last name");
    user = {
      id: id("u_"), name, email, phone, kycLevel: 0, firstFree: true, created: Date.now(),
      referral: "HOME-" + crypto.randomBytes(3).toString("hex").toUpperCase(),
    };
    data.users[user.id] = user;
  }
  const code = String(crypto.randomInt(100000, 1000000));
  data.otps[email] = { hash: sha(code + email), expires: Date.now() + 10 * 60e3, attempts: 0 };
  save();
  const sent = await sendCode({ email, phone, code });
  if (sent.ok) return { ok: true, channel: sent.channel };
  // No delivery provider available (none configured, or both SMS and email failed).
  if (PROD) throw httpErr(500, "Sign-in codes cannot be delivered right now. Try again later.");
  console.log(`[auth] code for ${email}: ${code} (no delivery provider configured)`);
  return { ok: true, devCode: code, channel: null };
});

route("POST", "/api/auth/verify", async ({ req, body, res }) => {
  rateLimit(req, "verify", 10, 10 * 60e3);
  const email = String(body.email || "").trim().toLowerCase();
  const otp = data.otps[email];
  if (!otp || otp.expires < Date.now()) throw httpErr(400, "Code expired. Request a new one.");
  if (++otp.attempts > 5) { delete data.otps[email]; save(); throw httpErr(429, "Too many attempts. Request a new code."); }
  if (sha(String(body.code || "") + email) !== otp.hash) { save(); throw httpErr(400, "Incorrect code"); }
  delete data.otps[email];
  const user = Object.values(data.users).find((u) => u.email === email);
  const token = crypto.randomBytes(32).toString("hex");
  data.sessions[sha(token)] = { userId: user.id, expires: Date.now() + 30 * 864e5 };
  save();
  res.setHeader("Set-Cookie", `hw_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 86400}${PROD ? "; Secure" : ""}`);
  return me(user);
});

route("POST", "/api/auth/logout", async ({ req, res }) => {
  const token = cookies(req).hw_session;
  if (token) { delete data.sessions[sha(token)]; save(); }
  res.setHeader("Set-Cookie", "hw_session=; HttpOnly; Path=/; Max-Age=0");
  return { ok: true };
});

route("GET", "/api/me", async ({ req }) => me(requireUser(req)));

route("POST", "/api/kyc", async ({ req, body }) => {
  const user = requireUser(req);
  if (user.kycLevel === 0) {
    const dob = new Date(body.dob);
    if (isNaN(dob)) throw httpErr(400, "Enter your date of birth");
    if ((Date.now() - dob) / 31557600000 < 18) throw httpErr(400, "You must be 18 or older");
    if (!String(body.address || "").trim()) throw httpErr(400, "Enter your address");
    if (!/^\d{4}$/.test(String(body.ssn4 || ""))) throw httpErr(400, "Enter the last 4 digits of your SSN/ITIN");
    user.kyc = { dob: body.dob, address: String(body.address).slice(0, 200), submitted: Date.now() };
    user.kycLevel = 1;
  } else if (user.kycLevel === 1) {
    if (!String(body.occupation || "").trim()) throw httpErr(400, "Enter your occupation");
    user.kyc = { ...user.kyc, occupation: String(body.occupation).slice(0, 80), source: String(body.source || "").slice(0, 80) };
    user.kycLevel = 2;
  }
  save();
  return me(user);
});

route("POST", "/api/quote", async ({ req, body }) => {
  const user = requireUser(req);
  return pricing.quote(body, { firstFree: user.firstFree });
});

route("POST", "/api/recipients", async ({ req, body }) => {
  const user = requireUser(req);
  const c = pricing.COUNTRIES[body.country];
  if (!c) throw httpErr(400, "Unsupported country");
  if (!c.methods.includes(body.method)) throw httpErr(400, "Method not available there");
  const name = String(body.name || "").trim().slice(0, 80);
  if (name.split(/\s+/).length < 2) throw httpErr(400, "Enter first and last name");
  const account = String(body.account || "").trim().slice(0, 40);
  if (body.method !== "cash" && account.replace(/\D/g, "").length < 6) throw httpErr(400, "Enter a valid account or mobile number");
  const r = {
    id: id("r_"), userId: user.id, name, country: body.country, method: body.method,
    relation: String(body.relation || "Relative").slice(0, 30), account,
    bank: String(body.bank || "").trim().slice(0, 60), created: Date.now(),
  };
  data.recipients[r.id] = r;
  save();
  return publicRecipient(r);
});

route("DELETE", "/api/recipients/:rid", async ({ req, params }) => {
  const user = requireUser(req);
  const r = data.recipients[params.rid];
  if (!r || r.userId !== user.id) throw httpErr(404, "Not found");
  delete data.recipients[r.id];
  save();
  return { ok: true };
});

route("POST", "/api/transfers", async ({ req, body }) => {
  const user = requireUser(req);
  rateLimit(req, "transfer", 20, 60 * 60e3);
  if (user.kycLevel < 1) throw httpErr(403, "Verify your identity first");

  const key = String(body.idempotencyKey || "");
  if (key) {
    const dup = Object.values(data.transfers).find((t) => t.userId === user.id && t.idempotencyKey === key);
    if (dup) return { transfer: publicTransfer(dup), clientSecret: dup.clientSecret, mode: MODE };
  }

  const r = data.recipients[body.recipientId];
  if (!r || r.userId !== user.id) throw httpErr(400, "Choose a recipient");
  if (r.country !== body.country) throw httpErr(400, "Recipient is in a different country");
  const method = body.method || r.method;
  const pay = pricing.PAY[body.pay] ? body.pay : "card";

  const q = pricing.quote({ amount: body.amount, country: body.country, method, promo: body.promo }, { firstFree: user.firstFree });

  const lim = pricing.LIMITS[user.kycLevel];
  if (q.amount + activeTotal(user, 1) > lim.day) throw httpErr(400, `That exceeds your daily limit of $${lim.day}`);
  if (q.amount + activeTotal(30) > lim.month) throw httpErr(400, `That exceeds your 30-day limit of $${lim.month}`);

  const t = {
    id: "HW" + crypto.randomInt(100000, 1000000), userId: user.id, idempotencyKey: key || undefined,
    created: Date.now(), state: "awaiting_payment", stage: -1, times: {},
    amount: q.amount, fee: q.fee, total: q.total, rate: q.rate, receive: q.receive, cur: q.cur,
    country: q.country, method, pay, promo: q.promo,
    recipientId: r.id, recName: r.name, recAccount: publicRecipient(r).account,
    pickup: method === "cash" ? `${crypto.randomInt(1000, 10000)}-${crypto.randomInt(1000, 10000)}` : undefined,
  };

  if (MODE === "stripe") {
    const pi = await stripe.createPaymentIntent({ amountCents: q.totalCents, email: user.email, transfer: t, payMethod: pay });
    t.paymentIntentId = pi.id;
    t.clientSecret = pi.client_secret;
  }
  data.transfers[t.id] = t;
  save();
  return { transfer: publicTransfer(t), clientSecret: t.clientSecret, mode: MODE };
});

function ownTransfer(req, tid) {
  const user = requireUser(req);
  const t = data.transfers[tid];
  if (!t || t.userId !== user.id) throw httpErr(404, "Transfer not found");
  return t;
}

route("GET", "/api/transfers/:tid", async ({ req, params }) => {
  const t = ownTransfer(req, params.tid);
  if (payouts.refresh(t)) save();
  return publicTransfer(t);
});

route("POST", "/api/transfers/:tid/confirm-check", async ({ req, params }) => {
  const t = ownTransfer(req, params.tid);
  if (MODE === "stripe" && t.paymentIntentId && ["awaiting_payment", "payment_pending"].includes(t.state)) {
    const pi = await stripe.retrievePaymentIntent(t.paymentIntentId);
    if (pi.status === "succeeded") await markPaid(t);
    else if (pi.status === "processing") { t.state = "payment_pending"; save(); }
  }
  return publicTransfer(t);
});

route("POST", "/api/transfers/:tid/mock-pay", async ({ req, params }) => {
  if (MODE !== "mock") throw httpErr(404, "Not found");
  const t = ownTransfer(req, params.tid);
  await markPaid(t);
  return publicTransfer(t);
});

route("POST", "/api/transfers/:tid/cancel", async ({ req, params }) => {
  const t = ownTransfer(req, params.tid);
  payouts.refresh(t);
  if (t.state === "awaiting_payment" || t.state === "payment_pending") {
    if (MODE === "stripe" && t.paymentIntentId) {
      try { await stripe.cancelPaymentIntent(t.paymentIntentId); } catch (e) { if (t.state === "payment_pending") throw e; }
    }
  } else if (t.state === "processing" && t.stage < 2) {
    if (MODE === "stripe" && t.paymentIntentId) await stripe.refund(t.paymentIntentId);
  } else {
    throw httpErr(400, "This transfer can no longer be cancelled");
  }
  t.state = "cancelled";
  t.cancelledAt = Date.now();
  save();
  return publicTransfer(t);
});

route("POST", "/api/webhooks/stripe", async ({ req, raw }) => {
  const event = stripe.verifyWebhook(raw, req.headers["stripe-signature"], WEBHOOK_SECRET);
  if (data.webhookEvents[event.id]) return { received: true, duplicate: true };
  data.webhookEvents[event.id] = Date.now();
  const obj = event.data?.object || {};
  const t = data.transfers[obj.metadata?.transfer_id];
  if (t) {
    if (event.type === "payment_intent.succeeded") await markPaid(t);
    else if (event.type === "payment_intent.processing" && t.state === "awaiting_payment") t.state = "payment_pending";
    else if (event.type === "payment_intent.payment_failed" && t.state === "payment_pending") t.state = "failed";
    else if (event.type === "charge.dispute.created") t.disputed = true;
  }
  save();
  return { received: true };
});

// ---------------- static files ----------------
const PUBLIC = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://js.stripe.com",
  "frame-src https://js.stripe.com https://hooks.stripe.com https://*.stripe.com",
  "connect-src 'self' https://api.stripe.com https://*.stripe.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: https://*.stripe.com",
].join("; ");

function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC, pathname === "/" ? "index.html" : pathname));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, "index.html");
  res.writeHead(200, {
    "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  fs.createReadStream(file).pipe(res);
}

// ---------------- server ----------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/")) return serveStatic(req, res, url.pathname);

  if (req.method !== "GET" && url.pathname !== "/api/webhooks/stripe") {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: "Bad origin" });
  }

  for (const r of routes) {
    const m = r.method === req.method && url.pathname.match(r.re);
    if (!m) continue;
    try {
      const raw = req.method === "GET" ? "" : await readBody(req);
      let body = {};
      if (raw && url.pathname !== "/api/webhooks/stripe") {
        try { body = JSON.parse(raw); } catch { throw httpErr(400, "Invalid JSON"); }
      }
      const out = await r.handler({ req, res, body, raw, params: m.groups || {}, query: url.searchParams });
      return send(res, 200, out);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      return send(res, status, { error: status >= 500 && !e.stripe ? "Something went wrong" : e.message });
    }
  }
  send(res, 404, { error: "Not found" });
});

server.listen(PORT, () => {
  console.log(`\n🏡 Homeward running on http://localhost:${PORT}`);
  console.log(MODE === "stripe"
    ? `   Payments: Stripe TEST mode${WEBHOOK_SECRET ? "" : " (no webhook secret set — relying on confirm-check)"}`
    : "   Payments: DEMO mode (simulated). Add Stripe test keys to .env to take test payments.");
});
