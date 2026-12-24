// Homeward backend — PostgreSQL-backed demo, Node 18+.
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
const db = require("./src/db");
const pricing = require("./src/pricing");
const { getClientIp } = require("./src/client-ip");

const { provider: payouts } = require("./src/payouts");

const PORT = Number(process.env.PORT || 3000);
const PROD = process.env.NODE_ENV === "production";
const { isDemoAuthEnabled } = require("./src/auth-config");
const DEMO_AUTH_ENABLED = isDemoAuthEnabled();
const MODE = "mock"; // Demo-only mode.

// ---------------- helpers ----------------
const id = (p) => p + crypto.randomBytes(6).toString("hex");
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const httpErr = (status, message) => Object.assign(new Error(message), { status });

function securityLog(event, status) {
  console.warn(JSON.stringify({
    type: "security_event",
    event,
    status,
    timestamp: new Date().toISOString(),
  }));
}

function isDuplicateEmailError(err) {
  return err.code === "23505" && err.constraint === "users_email_unique";
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    ...(PROD ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
    ...headers
  });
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
  const result = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;

    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (!key) continue;

    try {
      result[key] = decodeURIComponent(value);
    } catch {
      continue;
    }
  }
  return result;
}

async function currentUser(req) {
  if (!DEMO_AUTH_ENABLED) return null;
  const token = cookies(req).hw_session;
  if (!token) return null;
  const sessionId = sha(token);
  const session = await db.get("sessions", sessionId);
  if (!session || session.expires < Date.now()) {
    if (session) await db.remove("sessions", sessionId);
    return null;
  }
  return db.get("users", session.userId);
}

async function requireUser(req) {
  const user = await currentUser(req);
  if (!user) throw httpErr(401, "Please sign in");
  return user;
}

const hits = new Map();
function rateLimit(req, bucket, max, windowMs) {
  const key = bucket + ":" + getClientIp(req, PROD);
  const now = Date.now();

  for (const [storedKey, timestamps] of hits) {
    const active = timestamps.filter((t) => now - t < windowMs);
    if (active.length) hits.set(storedKey, active);
    else hits.delete(storedKey);
  }

  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);

  if (arr.length > max) {
    securityLog("rate_limit_exceeded", 429);
    throw httpErr(429, "Too many attempts. Try again shortly.");
  }
}

const mask = (acc) => (acc ? "••" + String(acc).replace(/\D/g, "").slice(-4) : "");

function publicRecipient(r) {
  return {
    id: r.id, name: r.name, country: r.country, relation: r.relation, method: r.method,
    account: r.method === "cash" ? "Cash pickup" : (r.bank ? r.bank + " " : "") + mask(r.account),
  };
}

function publicTransfer(t) {
  const { userId, payout, idempotencyKey, ...rest } = t;
  return rest;
}

async function activeTotal(user, days) {
  const since = Date.now() - days * 864e5;
  const transfers = await db.list("transfers");
  return transfers
    .filter((t) => t.userId === user.id && t.created > since)
    .filter((t) => ["processing", "delivered", "payment_pending"].includes(t.state) ||
      (t.state === "awaiting_payment" && Date.now() - t.created < 3600e3))
    .reduce((total, t) => total + t.amount, 0);
}

async function refreshAll(user) {
  const transfers = await db.list("transfers");
  for (const transfer of transfers) {
    if (transfer.userId === user.id && payouts.refresh(transfer)) {
      await db.put("transfers", transfer.id, transfer);
    }
  }
}

async function me(user) {
  await refreshAll(user);
  const [allTransfers, allRecipients] = await Promise.all([
    db.list("transfers"),
    db.list("recipients"),
  ]);
  const transfers = allTransfers
    .filter((t) => t.userId === user.id && t.state !== "awaiting_payment")
    .sort((a, b) => b.created - a.created)
    .map(publicTransfer);
  const recipients = allRecipients
    .filter((r) => r.userId === user.id)
    .map(publicRecipient);
  return {
    user: { name: user.name, email: user.email, phone: user.phone, kycLevel: user.kycLevel, firstFree: user.firstFree, referral: user.referral },
    usage: {
      day: await activeTotal(user, 1),
      month: await activeTotal(user, 30),
    },
    recipients, transfers,
  };
}

async function markPaid(transfer) {
  if (!["awaiting_payment", "payment_pending"].includes(transfer.state)) return;
  transfer.state = "processing";
  transfer.stage = 0;
  transfer.times = { 0: Date.now() };
  const user = await db.get("users", transfer.userId);
  if (user) {
    user.firstFree = false;
    await db.put("users", user.id, user);
  }
  const recipient = await db.get("recipients", transfer.recipientId);
  // Demo simulation only; no real payout or external transfer occurs.
  transfer.payout = await payouts.createPayout({
    ...transfer,
    recipient: recipient ? publicRecipient(recipient) : null,
  });
  await db.put("transfers", transfer.id, transfer);
}

// ---------------- routes ----------------
const routes = [];
const route = (method, pattern, handler) =>
  routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), handler });

route("GET", "/api/config", async () => ({
  mode: MODE,
  countries: pricing.COUNTRIES, methods: pricing.METHODS, pay: pricing.PAY, limits: pricing.LIMITS,
  rates: pricing.allRates(),
}));

route("POST", "/api/auth/start", async ({ req, body }) => {
  if (!DEMO_AUTH_ENABLED) throw httpErr(503, "Demo sign-in is disabled");
  rateLimit(req, "otp", 5, 10 * 60e3);
  if (body.name !== undefined && typeof body.name !== "string") {
    throw httpErr(400, "Name must be text");
  }
  if (typeof body.email !== "string") throw httpErr(400, "Enter a valid email");

  const name = (body.name || "").trim().slice(0, 80);
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
    throw httpErr(400, "Enter a valid email");
  }

  let user = await db.findByField("users", "email", email);
  if (!user) {
    if (name.split(/\s+/).length < 2) throw httpErr(400, "Enter your first and last name");
    user = {
      id: id("u_"), name, email, phone: "", kycLevel: 0, firstFree: true, created: Date.now(),
      referral: "HOME-" + crypto.randomBytes(3).toString("hex").toUpperCase(),
    };
    try {
      await db.put("users", user.id, user);
    } catch (err) {
      if (!isDuplicateEmailError(err)) throw err;
      user = await db.findByField("users", "email", email);
      if (!user) throw err;
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  await db.put("otps", email, {
    hash: sha(code + email),
    expires: Date.now() + 10 * 60e3,
    attempts: 0,
  });

  return { ok: true, devCode: code, channel: "demo" };
});

route("POST", "/api/auth/verify", async ({ req, body, res }) => {
  if (!DEMO_AUTH_ENABLED) throw httpErr(503, "Demo sign-in is disabled");
  rateLimit(req, "verify", 10, 10 * 60e3);
  if (typeof body.email !== "string" || body.email.trim().length > 254) {
    throw httpErr(400, "Enter a valid email");
  }
  if (typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) {
    throw httpErr(400, "Enter a valid six-digit code");
  }

  const email = body.email.trim().toLowerCase();
  const otp = await db.get("otps", email);

  if (!otp || otp.expires < Date.now()) {
    throw httpErr(400, "Code expired. Request a new one.");
  }

  otp.attempts += 1;
  if (otp.attempts > 5) {
    await db.remove("otps", email);
    securityLog("otp_attempt_limit_exceeded", 429);
    throw httpErr(429, "Too many attempts. Request a new code.");
  }

  if (sha(String(body.code || "") + email) !== otp.hash) {
    await db.put("otps", email, otp);
    securityLog("otp_verification_failed", 400);
    throw httpErr(400, "Incorrect code");
  }

  await db.remove("otps", email);
  const user = await db.findByField("users", "email", email);
  if (!user) throw httpErr(404, "Account not found. Please sign in again.");

  const token = crypto.randomBytes(32).toString("hex");
  await db.put("sessions", sha(token), {
    userId: user.id,
    expires: Date.now() + 30 * 864e5,
  });

  res.setHeader("Set-Cookie", `hw_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 86400}${PROD ? "; Secure" : ""}`);
  return me(user);
});

route("POST", "/api/auth/logout", async ({ req, res }) => {
  const token = cookies(req).hw_session;
  if (token) await db.remove("sessions", sha(token));
  res.setHeader("Set-Cookie", `hw_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${PROD ? "; Secure" : ""}`);
  return { ok: true };
});

route("GET", "/api/me", async ({ req }) => {
  const user = await requireUser(req);
  return me(user);
});

route("POST", "/api/kyc", async ({ req, body }) => {
  const user = await requireUser(req);

  if (body.demo !== true) {
    throw httpErr(400, "This application only supports demo verification.");
  }

  user.kycLevel = Math.min(2, (user.kycLevel || 0) + 1);
  user.demoVerification = true;
  await db.put("users", user.id, user);

  return me(user);
});

route("POST", "/api/quote", async ({ req, body }) => {
  const user = await requireUser(req);
  return pricing.quote(body, { firstFree: user.firstFree });
});

route("POST", "/api/recipients", async ({ req, body }) => {
  const user = await requireUser(req);

  if (typeof body.country !== "string" || typeof body.method !== "string") {
    throw httpErr(400, "Country and delivery method are required");
  }

  const c = pricing.COUNTRIES[body.country];

  if (!c) throw httpErr(400, "Unsupported country");
  if (!c.methods.includes(body.method)) {
    throw httpErr(400, "Method not available there");
  }

  const r = {
    id: id("r_"),
    userId: user.id,
    name: "Demo Recipient",
    country: body.country,
    method: body.method,
    relation: "Demo",
    account: "",
    bank: "",
    created: Date.now(),
  };

  await db.put("recipients", r.id, r);
  return publicRecipient(r);
});

route("DELETE", "/api/recipients/:rid", async ({ req, params }) => {
  const user = await requireUser(req);
  const r = await db.get("recipients", params.rid);

  if (!r || r.userId !== user.id) throw httpErr(404, "Not found");

  await db.remove("recipients", r.id);
  return { ok: true };
});

route("POST", "/api/transfers", async ({ req, body }) => {
  const user = await requireUser(req);
  rateLimit(req, "transfer", 20, 60 * 60e3);

  if (!user.demoVerification || user.kycLevel < 1) {
    throw httpErr(403, "Complete demo verification first");
  }

  if (body.idempotencyKey !== undefined &&
      (typeof body.idempotencyKey !== "string" ||
       body.idempotencyKey.length > 100 ||
       (body.idempotencyKey !== "" && !/^[A-Za-z0-9_-]+$/.test(body.idempotencyKey)))) {
    throw httpErr(400, "Invalid idempotency key");
  }

  const key = body.idempotencyKey || "";
  if (key) {
    const existing = (await db.list("transfers")).find(
      t => t.userId === user.id && t.idempotencyKey === key
    );
    if (existing) {
      return { transfer: publicTransfer(existing), mode: "mock" };
    }
  }

  const r = await db.get("recipients", body.recipientId);
  if (!r || r.userId !== user.id) throw httpErr(400, "Choose a demo recipient");
  if (r.country !== body.country) throw httpErr(400, "Recipient is in a different country");

  const method = body.method || r.method;
  const q = pricing.quote(
    { amount: body.amount, country: body.country, method, promo: body.promo },
    { firstFree: user.firstFree }
  );

  const lim = pricing.LIMITS[user.kycLevel];
  if (!lim) throw httpErr(400, "Demo limit is unavailable");

  if (q.amount + await activeTotal(user, 1) > lim.day) {
    throw httpErr(400, `That exceeds your daily demo limit of $${lim.day}`);
  }
  if (q.amount + await activeTotal(user, 30) > lim.month) {
    throw httpErr(400, `That exceeds your 30-day demo limit of $${lim.month}`);
  }

  const t = {
    id: "HW" + crypto.randomInt(100000, 1000000),
    userId: user.id,
    idempotencyKey: key || undefined,
    created: Date.now(),
    state: "awaiting_payment",
    stage: -1,
    times: {},
    amount: q.amount,
    fee: q.fee,
    total: q.total,
    rate: q.rate,
    receive: q.receive,
    cur: q.cur,
    country: q.country,
    method,
    pay: "demo",
    promo: q.promo,
    recipientId: r.id,
    recName: r.name,
    recAccount: "DEMO ONLY",
  };

  await db.put("transfers", t.id, t);
  return { transfer: publicTransfer(t), mode: "mock" };
});

async function ownTransfer(req, tid) {
  const user = await requireUser(req);
  const t = await db.get("transfers", tid);
  if (!t || t.userId !== user.id) throw httpErr(404, "Transfer not found");
  return t;
}

route("GET", "/api/transfers/:tid", async ({ req, params }) => {
  const t = await ownTransfer(req, params.tid);
  if (payouts.refresh(t)) {
    await db.put("transfers", t.id, t);
  }
  return publicTransfer(t);
});

route("POST", "/api/transfers/:tid/confirm-check", async ({ req, params }) => {
  const t = await ownTransfer(req, params.tid);
  return publicTransfer(t);
});

route("POST", "/api/transfers/:tid/mock-pay", async ({ req, params }) => {
  const t = await ownTransfer(req, params.tid);
  await markPaid(t);
  return publicTransfer(t);
});

route("POST", "/api/transfers/:tid/cancel", async ({ req, params }) => {
  const t = await ownTransfer(req, params.tid);
  payouts.refresh(t);

  if (t.state === "awaiting_payment" || t.state === "payment_pending") {
    t.state = "cancelled";
  } else if (t.state === "processing" && t.stage < 2) {
    t.state = "cancelled";
  } else {
    throw httpErr(400, "This demo transfer can no longer be cancelled");
  }

  t.cancelledAt = Date.now();
  await db.put("transfers", t.id, t);
  return publicTransfer(t);
});

// ---------------- static files ----------------
const PUBLIC = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "frame-src 'none'",
  "connect-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data:",
].join("; ");

function serveStatic(req, res, pathname) {
  const root = fs.realpathSync(PUBLIC);
  const requested = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
  const relative = path.relative(root, requested);

  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    res.writeHead(403);
    return res.end();
  }

  let file = requested;
  try {
    file = fs.realpathSync(requested);
    const resolvedRelative = path.relative(root, file);
    if (resolvedRelative === ".." || resolvedRelative.startsWith(".." + path.sep) || path.isAbsolute(resolvedRelative)) {
      res.writeHead(403);
      return res.end();
    }
    if (fs.statSync(file).isDirectory()) file = path.join(root, "index.html");
  } catch {
    file = path.join(root, "index.html");
  }

  res.writeHead(200, {
    "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    ...(PROD ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
  });
  fs.createReadStream(file).pipe(res);
}

// ---------------- server ----------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/")) return serveStatic(req, res, url.pathname);

  if (req.method !== "GET") {
    const origin = req.headers.origin;

    try {
      if (typeof origin !== "string") throw new Error("Missing origin");

      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host !== req.headers.host ||
          !["http:", "https:"].includes(parsedOrigin.protocol) ||
          parsedOrigin.origin !== origin) {
        throw new Error("Invalid origin");
      }
    } catch {
      securityLog("request_origin_rejected", 403);
      return send(res, 403, { error: "Bad origin" });
    }
  }

  for (const r of routes) {
    const m = r.method === req.method && url.pathname.match(r.re);
    if (!m) continue;
    try {
      const raw = req.method === "GET" ? "" : await readBody(req);
      let body = {};
      if (raw) {
        try { body = JSON.parse(raw); } catch { throw httpErr(400, "Invalid JSON"); }
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          throw httpErr(400, "JSON body must be an object");
        }
      }
      const out = await r.handler({ req, res, body, raw, params: m.groups || {}, query: url.searchParams });
      return send(res, 200, out);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500 && status !== 503) console.error(e);
      return send(res, status, {
        error: status === 503 ? e.message : status >= 500 ? "Something went wrong" : e.message
      });
    }
  }
  send(res, 404, { error: "Not found" });
});

async function start() {
  await db.init();
  console.log("PostgreSQL initialized successfully.");

  server.listen(PORT, () => {
    console.log(`\nHomeward running on port ${PORT}`);
    console.log("Payments: DEMO mode (simulated only).");
  });
}

start().catch(() => {
  console.error("Homeward startup failed. Check PostgreSQL configuration.");
  process.exit(1);
});

process.on("SIGTERM", () => {
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
});

process.on("SIGINT", () => {
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
});
