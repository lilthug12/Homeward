// Minimal Stripe client using the REST API directly (no npm dependency).
const crypto = require("crypto");

const SECRET = process.env.STRIPE_SECRET_KEY || "";
const enabled = SECRET.length > 0;

if (SECRET.startsWith("sk_live") && process.env.ALLOW_LIVE_PAYMENTS !== "true") {
  console.error(
    "\n✋ Refusing to start with a LIVE Stripe key.\n" +
      "   Taking real money for remittances requires money transmitter licensing\n" +
      "   (or a licensed partner) and Stripe's approval for your business model.\n" +
      "   Set ALLOW_LIVE_PAYMENTS=true only once that is in place.\n"
  );
  process.exit(1);
}

// Stripe expects form encoding with bracket notation for nested fields.
function encode(obj, prefix = "", out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") encode(v, key, out);
    else out.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(v)));
  }
  return out.join("&");
}

async function call(method, path, params, idempotencyKey) {
  const res = await fetch("https://api.stripe.com/v1" + path, {
    method,
    headers: {
      Authorization: "Bearer " + SECRET,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "GET" ? undefined : encode(params || {}),
  });
  const json = await res.json();
  if (!res.ok) {
    const err = new Error(json.error?.message || "Stripe request failed");
    err.status = 502;
    err.stripe = json.error;
    throw err;
  }
  return json;
}

function createPaymentIntent({ amountCents, email, transfer, payMethod }) {
  const types = payMethod === "ach" ? { 0: "us_bank_account" } : { 0: "card" };
  return call(
    "POST",
    "/payment_intents",
    {
      amount: amountCents,
      currency: "usd",
      payment_method_types: types,
      receipt_email: email,
      description: `Homeward transfer ${transfer.id} to ${transfer.country}`,
      metadata: { transfer_id: transfer.id, user_id: transfer.userId },
      ...(payMethod === "ach"
        ? { payment_method_options: { us_bank_account: { verification_method: "automatic" } } }
        : {}),
    },
    "pi_" + transfer.id
  );
}

const retrievePaymentIntent = (id) => call("GET", "/payment_intents/" + id);
const cancelPaymentIntent = (id) => call("POST", `/payment_intents/${id}/cancel`, {}, "cancel_" + id);
const refund = (piId) => call("POST", "/refunds", { payment_intent: piId }, "refund_" + piId);

/** Verifies the Stripe-Signature header. Returns the parsed event or throws. */
function verifyWebhook(rawBody, header, secret, toleranceSec = 300) {
  if (!secret) throw Object.assign(new Error("STRIPE_WEBHOOK_SECRET not set"), { status: 500 });
  const parts = Object.fromEntries(
    String(header || "").split(",").map((p) => p.split("=").map((s) => s.trim()))
  );
  const sigs = String(header || "").split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) throw Object.assign(new Error("Bad signature header"), { status: 400 });
  if (Math.abs(Date.now() / 1000 - t) > toleranceSec) throw Object.assign(new Error("Signature too old"), { status: 400 });
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const ok = sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  if (!ok) throw Object.assign(new Error("Invalid signature"), { status: 400 });
  return JSON.parse(rawBody);
}

module.exports = { enabled, createPaymentIntent, retrievePaymentIntent, cancelPaymentIntent, refund, verifyWebhook };
