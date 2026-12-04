// Sends sign-in codes.
//  - SMS via Twilio       (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM or TWILIO_MESSAGING_SERVICE_SID)
//  - Email via Resend     (RESEND_API_KEY, EMAIL_FROM)
// SMS is used when the user has a valid phone number and Twilio is configured; otherwise email.
// If SMS fails, it falls back to email. Secrets are never logged.

const env = (k) => (process.env[k] || "").trim();
const smsReady = () => env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && (env("TWILIO_FROM") || env("TWILIO_MESSAGING_SERVICE_SID"));
const emailReady = () => !!env("RESEND_API_KEY");

/** US-friendly: "(555) 123-4567" -> "+15551234567". Anything else must already start with "+". */
function toE164(raw) {
  const s = String(raw || "").trim();
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+") && digits.length >= 8 && digits.length <= 15) return "+" + digits;
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits[0] === "1") return "+" + digits;
  return null;
}

async function sendSms(to, code) {
  const sid = env("TWILIO_ACCOUNT_SID");
  const body = new URLSearchParams({ To: to, Body: `Your Homeward code is ${code}. It expires in 10 minutes.` });
  if (env("TWILIO_MESSAGING_SERVICE_SID")) body.set("MessagingServiceSid", env("TWILIO_MESSAGING_SERVICE_SID"));
  else body.set("From", env("TWILIO_FROM"));
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${sid}:${env("TWILIO_AUTH_TOKEN")}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
}

async function sendEmail(to, code) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + env("RESEND_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("EMAIL_FROM") || "Homeward <onboarding@resend.dev>",
      to: [to],
      subject: `Your Homeward code: ${code}`,
      text: `Your Homeward sign-in code is ${code}.\n\nIt expires in 10 minutes. If you didn't request it, you can ignore this email.`,
    }),
  });
  if (!res.ok) throw new Error(`Resend responded ${res.status}`);
}

/** Returns { ok, channel } and never throws. */
async function sendCode({ email, phone, code }) {
  const e164 = toE164(phone);
  if (smsReady() && e164) {
    try { await sendSms(e164, code); return { ok: true, channel: "sms" }; }
    catch (e) { console.error("[notify] SMS failed:", e.message); }
  }
  if (emailReady()) {
    try { await sendEmail(email, code); return { ok: true, channel: "email" }; }
    catch (e) { console.error("[notify] Email failed:", e.message); }
  }
  return { ok: false, channel: null };
}

function describe() {
  const ch = [smsReady() && "SMS (Twilio)", emailReady() && "email (Resend)"].filter(Boolean);
  return ch.length ? ch.join(" + ") : "none configured (codes shown on screen in development only)";
}

module.exports = { sendCode, describe, toE164, enabled: () => smsReady() || emailReady() };
