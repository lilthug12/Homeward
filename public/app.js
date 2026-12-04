/* Homeward front end — talks to the backend API; Stripe handles card/bank entry. */
let CFG = null;            // /api/config
let ME = null;             // /api/me
let stripe = null;
let tab = "home";
let draft = newDraft();
let actFilter = "all";
let local = loadLocal();   // per-device conveniences only (rate alerts, notifications)

function newDraft() { return { amount: 200, country: "KE", method: null, recipient: null, pay: "card", step: 0, promo: "", quote: null, key: null }; }
function loadLocal() { try { return JSON.parse(localStorage.getItem("hw_local")) || { alerts: [], notif: true }; } catch { return { alerts: [], notif: true }; } }
function saveLocal() { try { localStorage.setItem("hw_local", JSON.stringify(local)); } catch {} }

const STATUSES = ["Payment received", "Compliance check", "Sent to partner", "Delivered"];

/* ---------------- API ---------------- */
async function api(method, path, body) {
  const res = await fetch(path, {
    method, credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || "Request failed"), { status: res.status });
  return json;
}
async function refreshMe() {
  const prev = ME;
  try { ME = await api("GET", "/api/me"); } catch (e) { if (e.status === 401) ME = null; else throw e; }
  if (prev && ME && local.notif) {
    ME.transfers.forEach((t) => {
      const old = prev.transfers.find((x) => x.id === t.id);
      if (old && old.state !== "delivered" && t.state === "delivered") toast(`✅ ${fmt(t.receive, t.cur)} delivered to ${t.recName.split(" ")[0]}`);
    });
  }
}

/* ---------------- Helpers ---------------- */
const $ = (s) => document.querySelector(s);
const fmt = (n, c = "USD") => { try { return new Intl.NumberFormat("en-US", { style: "currency", currency: c, maximumFractionDigits: c === "USD" ? 2 : n > 1000 ? 0 : 2 }).format(n); } catch { return c + " " + Number(n).toFixed(2); } };
const initials = (n) => n.split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const C = (code) => CFG.countries[code];
const rate = (code) => CFG.rates[code];
function estimate(d) { // display-only estimate; the server's quote is authoritative
  const m = CFG.methods[d.method || C(d.country).methods[0]];
  const amt = Math.max(0, +d.amount || 0);
  let fee = ME.user.firstFree ? 0 : (amt < 100 ? 2.99 : amt < 500 ? 3.99 : 4.99) + m.fee;
  if ((d.promo || "").toUpperCase() === "WELCOME10") fee = Math.max(0, fee - 10);
  return { amt, fee: +fee.toFixed(2), rate: rate(d.country), receive: +(amt * rate(d.country)).toFixed(2), cur: C(d.country).cur, eta: m.eta };
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2800); }
function openSheet(html) { $("#sheet").innerHTML = html; $("#overlay").classList.add("show"); }
function closeSheet() { $("#overlay").classList.remove("show"); }
$("#overlay").addEventListener("click", (e) => { if (e.target.id === "overlay") closeSheet(); });
function busy(btn, on) { if (!btn) return; if (on) { btn._t = btn.innerHTML; btn.innerHTML = '<div class="spinner"></div>'; btn.disabled = true; } else { btn.innerHTML = btn._t; btn.disabled = false; } }
async function guarded(btn, fn) { busy(btn, true); try { await fn(); } catch (e) { toast(e.message); busy(btn, false); } }
const isInFlight = (t) => ["processing", "payment_pending"].includes(t.state);

/* ---------------- Polling for status ---------------- */
setInterval(async () => {
  if (!ME) return;
  const watching = ME.transfers.some(isInFlight);
  const alerts = local.alerts.filter((a) => !a.hit);
  if (!watching && !alerts.length) return;
  if (watching) { await refreshMe().catch(() => {}); }
  if (alerts.length) {
    try { CFG.rates = (await api("GET", "/api/config")).rates; } catch {}
    alerts.forEach((a) => { if (rate(a.country) >= a.target) { a.hit = true; toast(`📈 ${C(a.country).cur} hit your target rate`); } });
    saveLocal();
  }
  if (!$("#overlay").classList.contains("show")) render();
  else if ($("#tx-timeline")) { const t = ME.transfers.find((x) => x.id === $("#tx-timeline").dataset.id); if (t) $("#tx-timeline").innerHTML = timeline(t); }
}, 3000);

/* ---------------- Icons ---------------- */
const IC = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>',
  act: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  ppl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18 9 12l6-6"/></svg>',
  logo: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 12 4l8 8"/><path d="M12 4v16"/></svg>',
  check: '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17l9-10"/></svg>',
};

/* ---------------- Render ---------------- */
function render() {
  const root = $("#root");
  if (!ME) { root.innerHTML = authView(); bindAuth(); return; }
  const views = { home: homeView, send: sendView, activity: activityView, people: peopleView, me: meView };
  const nav = [["home", "Home", IC.home], ["send", "Send", IC.send], ["activity", "Activity", IC.act], ["people", "Recipients", IC.ppl], ["me", "Account", IC.me]];
  root.innerHTML = `<main>${views[tab]()}</main><nav>${nav.map(([k, l, i]) => `<button class="${tab === k ? "on" : ""}" data-tab="${k}">${i}${l}</button>`).join("")}</nav>`;
  root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { tab = b.dataset.tab; if (tab === "send" && draft.step > 3) draft = newDraft(); render(); window.scrollTo(0, 0); }));
  bind();
}

/* ---------- Auth ---------- */
function authView() {
  return `<div class="auth">
  <div class="hero-art"><svg viewBox="0 0 300 160"><circle cx="60" cy="80" r="34" fill="#14896a"/><circle cx="240" cy="80" r="34" fill="#f2a93b"/><path d="M98 80 C150 20, 150 140, 202 80" stroke="#fff" stroke-width="3" fill="none" stroke-dasharray="6 7"/><text x="60" y="88" text-anchor="middle" font-size="24" fill="#fff">🇺🇸</text><text x="240" y="88" text-anchor="middle" font-size="24">🏡</text></svg></div>
  <h1>Send money home.<br>Fast, fair, no surprises.</h1>
  <p class="sub" style="margin:8px 0 24px">Great rates to 12 countries. Your first transfer is fee-free.</p>
  <div class="field"><label>Full legal name <span class="note">(new accounts)</span></label><input id="a-name" placeholder="As it appears on your ID" autocomplete="name"></div>
  <div class="field"><label>Email</label><input id="a-email" type="email" placeholder="you@example.com" autocomplete="email"></div>
  <div class="field"><label>Mobile number</label><input id="a-phone" type="tel" placeholder="(555) 123-4567" autocomplete="tel"></div>
  <button class="btn" id="a-go" style="margin-top:8px">Continue</button>
  <p class="note" style="margin-top:14px;text-align:center">Already have an account? Just enter your email.</p>
</div>`;
}
function bindAuth() {
  $("#a-go").onclick = () => guarded($("#a-go"), async () => {
    const email = $("#a-email").value.trim();
    const r = await api("POST", "/api/auth/start", { name: $("#a-name").value, email, phone: $("#a-phone").value });
    busy($("#a-go"), false);
    openSheet(`<h2 style="margin-top:0">Enter your code</h2><p class="sub" style="margin-bottom:16px">We sent a 6-digit code.${r.channel === "sms" ? ` It was sent to your phone.` : r.channel === "email" ? ` It was sent to ${esc(email)}.` : r.devCode ? ` <br><span class="pill warn" style="margin-top:8px">Dev mode code: ${r.devCode}</span>` : ""}</p>
      <div class="field"><input id="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="••••••" style="text-align:center;font-size:24px;letter-spacing:8px"></div>
      <button class="btn" id="otp-go">Verify</button>`);
    $("#otp").focus();
    $("#otp-go").onclick = () => guarded($("#otp-go"), async () => {
      ME = await api("POST", "/api/auth/verify", { email, code: $("#otp").value });
      closeSheet(); tab = "home"; render(); toast("Welcome, " + ME.user.name.split(" ")[0] + "!");
    });
  });
}

/* ---------- Home ---------- */
function homeView() {
  const q = estimate({ ...draft, method: null });
  const inflight = ME.transfers.find(isInFlight);
  return `
  <div class="top"><div class="logo"><i>${IC.logo}</i>Homeward</div><button class="avatar" data-tab2="me">${initials(ME.user.name)}</button></div>
  <p class="sub">Hi ${esc(ME.user.name.split(" ")[0])} 👋</p>
  <h1 style="margin-bottom:16px">Who are we sending to today?</h1>
  ${ME.user.kycLevel < 1 ? `<div class="card" style="margin-bottom:14px;border-color:#f3d39a;background:#fffaf0"><div class="row between"><div><div style="font-weight:700;font-size:14px">Verify your identity</div><div class="note">Required by law before your first transfer.</div></div><button class="btn sm" id="kyc-start">Verify</button></div></div>` : ""}
  <div class="card hero">
    <div class="row between"><span class="sub">Quick quote</span>${ME.user.firstFree ? '<span class="pill" style="background:#f2a93b;color:#3a2600">First transfer free</span>' : ""}</div>
    <div style="font-size:30px;font-weight:800;letter-spacing:-.6px;margin:6px 0 2px">${fmt(q.amt)} → ${fmt(q.receive, q.cur)}</div>
    <div class="sub">1 USD = ${q.rate.toLocaleString()} ${q.cur} · ${C(draft.country).flag} ${C(draft.country).name}</div>
    <button class="btn" style="background:#fff;color:var(--brand);margin-top:16px" data-go-send>Send money</button>
  </div>
  ${inflight ? `<h2>In progress</h2><button class="card li" data-tx="${inflight.id}"><div class="ic">${initials(inflight.recName)}</div><div><div class="t">${esc(inflight.recName)}</div><div class="d">${inflight.state === "payment_pending" ? "Waiting for your bank payment to clear" : STATUSES[inflight.stage] + "…"}</div></div><div class="r"><div class="t">${fmt(inflight.receive, inflight.cur)}</div><span class="pill warn">Tracking</span></div></button>` : ""}
  <h2>Send again</h2>
  <div class="chips">
    <button class="chip add" data-add-rec><div class="ic">+</div>New</button>
    ${ME.recipients.map((r) => `<button class="chip" data-quick="${r.id}"><div class="ic">${initials(r.name)}</div>${esc(r.name.split(" ")[0])} ${C(r.country).flag}</button>`).join("")}
  </div>
  <h2>Today's rates</h2>
  <div class="card list">${["KE", "NG", "PH", "MX", "GH"].map((c) => `<div class="li"><span class="flag">${C(c).flag}</span><div><div class="t">${C(c).name}</div><div class="d">${C(c).cur}</div></div><div class="r"><div class="t">${rate(c).toLocaleString()}</div><div class="d">per $1</div></div></div>`).join("")}</div>
  ${ME.transfers.length ? `<h2>Recent</h2><div class="card list">${ME.transfers.slice(0, 3).map(txRow).join("")}</div>` : ""}
  <div class="card" style="margin-top:20px;background:var(--brand-soft);border:none"><div class="row between"><div><div style="font-weight:700">Give $20, get $20</div><div class="note">Invite a friend with code <b>${ME.user.referral}</b></div></div><button class="btn sm" data-copy="${ME.user.referral}">Copy</button></div></div>`;
}
function statePill(t) {
  return { cancelled: '<span class="pill grey">Cancelled</span>', failed: '<span class="pill grey" style="color:var(--danger)">Failed</span>', delivered: '<span class="pill">Delivered</span>' }[t.state] || '<span class="pill warn">In progress</span>';
}
function txRow(t) {
  return `<button class="li" data-tx="${t.id}"><div class="ic">${initials(t.recName)}</div><div><div class="t">${esc(t.recName)} ${C(t.country).flag}</div><div class="d">${new Date(t.created).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${CFG.methods[t.method].t}</div></div><div class="r"><div class="t">${fmt(t.amount)}</div>${statePill(t)}</div></button>`;
}

/* ---------- Send flow ---------- */
function sendView() {
  const d = draft, c = C(d.country);
  if (!d.method || !c.methods.includes(d.method)) d.method = c.methods[0];
  const q = estimate(d);
  const stepsBar = `<div class="steps">${[0, 1, 2, 3].map((i) => `<span class="${i <= d.step ? "on" : ""}"></span>`).join("")}</div>`;
  const back = d.step > 0 && d.step < 4 ? `<button class="back" id="s-back">${IC.back}Back</button>` : "";
  if (d.step === 0) return `${stepsBar}<h1>How much?</h1><p class="sub" style="margin-bottom:16px">Your rate is locked when you confirm.</p>
    <div class="amt-box"><label>You send</label><div class="row"><input id="s-amt" inputmode="decimal" value="${d.amount}"><div class="cur"><span class="flag">🇺🇸</span>USD</div></div></div>
    <div class="rate-line"><span>Rate <b>1 USD = ${q.rate.toLocaleString()} ${q.cur}</b></span><span>Fee <b>${q.fee === 0 ? "Free" : fmt(q.fee)}</b></span></div>
    <div class="amt-box"><label>They receive</label><div class="row"><input id="s-rcv" inputmode="decimal" value="${q.receive.toFixed(2)}"><div class="cur"><span class="flag">${c.flag}</span><select id="s-country" aria-label="Destination">${Object.entries(CFG.countries).map(([k, v]) => `<option value="${k}" ${k === d.country ? "selected" : ""}>${v.cur}</option>`).join("")}</select></div></div></div>
    <h2>Delivery method</h2>
    <div class="opts">${c.methods.map((m) => `<button class="opt ${d.method === m ? "on" : ""}" data-method="${m}"><div class="ic">${CFG.methods[m].ic}</div><div><div class="t">${CFG.methods[m].t}</div><div class="d">${m === "mobile" ? c.mobile : m === "bank" ? "Any major bank in " + c.name : "Partner agents nationwide"}</div></div><div class="r">${CFG.methods[m].eta}${CFG.methods[m].fee && !ME.user.firstFree ? `<br>+${fmt(CFG.methods[m].fee)}` : ""}</div></button>`).join("")}</div>
    <div class="field" style="margin-top:16px"><label>Promo code</label><input id="s-promo" value="${esc(d.promo)}" placeholder="Try WELCOME10"></div>
    <button class="btn" id="s-next" ${q.amt < 1 ? "disabled" : ""}>Continue</button>`;
  if (d.step === 1) {
    const recs = ME.recipients.filter((r) => r.country === d.country);
    return `${back}${stepsBar}<h1>Who's receiving?</h1><p class="sub" style="margin-bottom:16px">${c.flag} ${c.name} · ${CFG.methods[d.method].t}</p>
    <div class="opts">${recs.map((r) => `<button class="opt ${d.recipient === r.id ? "on" : ""}" data-rec="${r.id}"><div class="ic" style="border-radius:50%;background:var(--brand-soft);color:var(--brand);font-weight:700;font-size:14px">${initials(r.name)}</div><div><div class="t">${esc(r.name)}</div><div class="d">${esc(r.relation)} · ${esc(r.account)}</div></div></button>`).join("")}
    <button class="opt" data-add-rec><div class="ic">＋</div><div><div class="t">Add a new recipient</div><div class="d">Name, phone or bank details</div></div></button></div>
    <button class="btn" id="s-next" style="margin-top:18px" ${d.recipient ? "" : "disabled"}>Continue</button>`;
  }
  if (d.step === 2) return `${back}${stepsBar}<h1>How will you pay?</h1><p class="sub" style="margin-bottom:16px">You'll enter details securely on the next screen.</p>
    <div class="opts">${Object.entries(CFG.pay).map(([k, p]) => `<button class="opt ${d.pay === k ? "on" : ""}" data-pay="${k}"><div class="ic">${p.ic}</div><div><div class="t">${p.t}</div><div class="d">${p.d}</div></div></button>`).join("")}</div>
    <div class="card" style="margin-top:14px"><p class="note">🔒 ${CFG.mode === "stripe" ? "Card and bank details are collected by Stripe. They never touch our servers." : "Demo mode: payment is simulated."}</p></div>
    <button class="btn" id="s-next" style="margin-top:18px">Review transfer</button>`;
  if (d.step === 3) {
    const r = ME.recipients.find((x) => x.id === d.recipient);
    const sq = d.quote;
    if (!sq) return `${back}${stepsBar}<div class="empty"><div class="spinner" style="border-color:#ccc;border-top-color:var(--brand)"></div><p style="margin-top:10px">Getting your locked quote…</p></div>`;
    return `${back}${stepsBar}<h1>Review</h1><p class="sub" style="margin-bottom:16px">Check everything before you send.</p>
    <div class="card sum">
      <div class="row"><span class="k">Recipient</span><span class="v">${esc(r.name)}<br><span class="note">${esc(r.account)}</span></span></div>
      <div class="row"><span class="k">Delivery</span><span class="v">${CFG.methods[d.method].t} · ${c.flag} ${c.name}</span></div>
      <div class="row"><span class="k">Arrives</span><span class="v">${sq.eta}${d.pay === "ach" ? "<br><span class='note'>after your bank payment clears</span>" : ""}</span></div>
      <div class="hr"></div>
      <div class="row"><span class="k">Amount</span><span class="v">${fmt(sq.amount)}</span></div>
      <div class="row"><span class="k">Transfer fee</span><span class="v">${sq.fee === 0 ? '<span class="pill">Free</span>' : fmt(sq.fee)}</span></div>
      ${sq.promo ? `<div class="row"><span class="k">Promo</span><span class="v">${esc(sq.promo)}</span></div>` : ""}
      <div class="row"><span class="k">Exchange rate</span><span class="v">1 USD = ${sq.rate.toLocaleString()} ${sq.cur}</span></div>
      <div class="hr"></div>
      <div class="row"><span class="k">You pay</span><span class="v big">${fmt(sq.total)}</span></div>
      <div class="row"><span class="k">${esc(r.name.split(" ")[0])} gets</span><span class="v big" style="color:var(--brand)">${fmt(sq.receive, sq.cur)}</span></div>
    </div>
    <p class="note" style="margin:14px 2px">You can cancel for a full refund until the money is sent to our partner.</p>
    <button class="btn" id="s-confirm">Continue to payment · ${fmt(sq.total)}</button>`;
  }
  if (d.step === 4) {
    const t = ME.transfers.find((x) => x.id === d.transferId);
    if (!t) return `<div class="empty">Transfer submitted.</div>`;
    return `<div class="success"><div class="check">${IC.check}</div><h1>${t.state === "payment_pending" ? "Payment submitted!" : "Money is on its way!"}</h1><p class="sub">${fmt(t.receive, t.cur)} to ${esc(t.recName)} · ${t.state === "payment_pending" ? "we'll send it once your bank payment clears" : CFG.methods[t.method].eta.toLowerCase()}</p></div>
    <div class="card" style="margin:16px 0">${timeline(t)}</div>
    ${t.pickup ? `<div class="card" style="margin-bottom:14px;text-align:center"><div class="note" style="margin-bottom:8px">Share this pickup code with ${esc(t.recName.split(" ")[0])}</div><span class="code">${t.pickup}</span></div>` : ""}
    <div class="grid2"><button class="btn ghost" data-tx="${t.id}">View receipt</button><button class="btn" id="s-again">Send another</button></div>`;
  }
}

function timeline(t) {
  const descs = ["We've received your payment", "Anti-fraud & compliance screening", `Handed to our payout partner in ${C(t.country).name}`, t.method === "cash" ? "Ready for pickup" : "Money is in their account"];
  let html = "";
  if (t.state === "payment_pending") html += `<div class="tl now"><div class="dot"></div><div><div class="t">Waiting for bank payment</div><div class="d">ACH payments usually clear in 1–4 business days</div></div></div>`;
  html += STATUSES.map((s, i) => {
    const reached = t.stage >= i && t.state !== "payment_pending";
    const cls = reached ? (t.stage === i && t.state === "processing" && i < 3 ? "now" : "done") : "";
    const time = t.times && t.times[i] ? new Date(t.times[i]).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    return `<div class="tl ${cls}"><div class="dot">${cls === "done" ? "✓" : ""}</div><div><div class="t">${s}${time ? ` <span class="note">· ${time}</span>` : ""}</div><div class="d">${descs[i]}</div></div></div>`;
  }).join("");
  if (t.state === "cancelled") html += `<div class="tl"><div class="dot" style="background:var(--danger);border-color:var(--danger)">✕</div><div><div class="t">Cancelled${t.stage >= 0 ? " & refunded" : ""}</div><div class="d">${t.stage >= 0 ? fmt(t.total) + " returned to your payment method" : "No money was taken"}</div></div></div>`;
  if (t.state === "failed") html += `<div class="tl"><div class="dot" style="background:var(--danger);border-color:var(--danger)">✕</div><div><div class="t">Payment failed</div><div class="d">Your bank declined the payment. Nothing was sent.</div></div></div>`;
  return `<div class="timeline">${html}</div>`;
}

/* ---------- Payment ---------- */
async function startPayment(btn) {
  const d = draft;
  d.key = d.key || crypto.randomUUID();
  const { transfer, clientSecret, mode } = await api("POST", "/api/transfers", {
    amount: d.amount, country: d.country, method: d.method, recipientId: d.recipient, pay: d.pay, promo: d.promo, idempotencyKey: d.key,
  });
  busy(btn, false);
  d.transferId = transfer.id;
  if (mode === "stripe") return stripeSheet(transfer, clientSecret);
  return mockSheet(transfer);
}

async function stripeSheet(t, clientSecret) {
  if (!stripe) { toast("Stripe failed to load. Check your connection."); return; }
  openSheet(`<div class="row between" style="margin-bottom:12px"><h2 style="margin:0">Pay ${fmt(t.total)}</h2><button class="btn sm ghost" id="pay-x">Cancel</button></div>
    <div id="pe" style="min-height:120px"></div>
    <p class="note" style="margin:12px 0">Test mode: use card 4242 4242 4242 4242, any future date, any CVC.</p>
    <button class="btn" id="pay-go">Pay ${fmt(t.total)}</button>`);
  const elements = stripe.elements({ clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#0f6b4f", borderRadius: "12px", fontFamily: "Plus Jakarta Sans, system-ui, sans-serif" } }, fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600&display=swap" }] });
  elements.create("payment", { layout: "tabs" }).mount("#pe");
  $("#pay-x").onclick = closeSheet;
  $("#pay-go").onclick = () => guarded($("#pay-go"), async () => {
    const { error } = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url: location.origin + "/?paid=" + t.id } });
    if (error) throw new Error(error.message);
    await finishPayment(t.id);
  });
}

function mockSheet(t) {
  openSheet(`<div class="row between" style="margin-bottom:12px"><h2 style="margin:0">Pay ${fmt(t.total)}</h2><button class="btn sm ghost" id="pay-x">Cancel</button></div>
    <div class="card"><p class="note">Demo mode: no Stripe keys are configured, so this payment is simulated. Add test keys to <b>.env</b> to use real Stripe test payments.</p></div>
    <button class="btn" id="pay-go" style="margin-top:14px">Simulate successful payment</button>`);
  $("#pay-x").onclick = closeSheet;
  $("#pay-go").onclick = () => guarded($("#pay-go"), async () => { await api("POST", `/api/transfers/${t.id}/mock-pay`); await finishPayment(t.id); });
}

async function finishPayment(id) {
  await api("POST", `/api/transfers/${id}/confirm-check`);
  await refreshMe();
  closeSheet();
  draft.step = 4; draft.transferId = id; tab = "send";
  render(); window.scrollTo(0, 0);
}

/* ---------- Activity ---------- */
function activityView() {
  let list = ME.transfers;
  if (actFilter === "progress") list = list.filter(isInFlight);
  if (actFilter === "done") list = list.filter((t) => !isInFlight(t));
  const total = ME.transfers.filter((t) => ["processing", "delivered"].includes(t.state)).reduce((a, t) => a + t.amount, 0);
  return `<h1>Activity</h1><p class="sub" style="margin-bottom:16px">${fmt(total)} sent home all time</p>
  <div class="tabs">${[["all", "All"], ["progress", "In progress"], ["done", "Completed"]].map(([k, l]) => `<button class="${actFilter === k ? "on" : ""}" data-filter="${k}">${l}</button>`).join("")}</div>
  ${list.length ? `<div class="card list">${list.map(txRow).join("")}</div>` : `<div class="empty">No transfers here yet.<br><br><button class="btn sm" data-go-send>Send money</button></div>`}`;
}
function showTx(id) {
  const t = ME.transfers.find((x) => x.id === id); if (!t) return;
  const canCancel = t.state === "payment_pending" || (t.state === "processing" && t.stage < 2);
  openSheet(`<div class="row between" style="margin-bottom:6px"><h2 style="margin:0">Transfer ${t.id}</h2><button class="btn sm ghost" id="sh-close">Close</button></div>
  <p class="sub" style="margin-bottom:14px">${new Date(t.created).toLocaleString()}</p>
  <div class="card" style="margin-bottom:12px" id="tx-timeline" data-id="${t.id}">${timeline(t)}</div>
  ${t.pickup && t.state !== "cancelled" ? `<div class="card" style="margin-bottom:12px;text-align:center"><div class="note" style="margin-bottom:8px">Pickup code</div><span class="code">${t.pickup}</span></div>` : ""}
  <div class="card sum">
    <div class="row"><span class="k">To</span><span class="v">${esc(t.recName)} ${C(t.country).flag}</span></div>
    <div class="row"><span class="k">Account</span><span class="v">${esc(t.recAccount)}</span></div>
    <div class="row"><span class="k">Method</span><span class="v">${CFG.methods[t.method].t}</span></div>
    <div class="row"><span class="k">Paid with</span><span class="v">${CFG.pay[t.pay].t}</span></div>
    <div class="hr"></div>
    <div class="row"><span class="k">Amount</span><span class="v">${fmt(t.amount)}</span></div>
    <div class="row"><span class="k">Fee</span><span class="v">${fmt(t.fee)}</span></div>
    <div class="row"><span class="k">Rate</span><span class="v">${t.rate.toLocaleString()} ${t.cur}</span></div>
    <div class="row"><span class="k">Total paid</span><span class="v big">${fmt(t.total)}</span></div>
    <div class="row"><span class="k">They get</span><span class="v big" style="color:var(--brand)">${fmt(t.receive, t.cur)}</span></div>
  </div>
  <div class="grid2" style="margin-top:14px">
    <button class="btn ghost" id="sh-repeat">Send again</button>
    ${canCancel ? `<button class="btn" style="background:var(--danger)" id="sh-cancel">Cancel transfer</button>` : `<button class="btn ghost" id="sh-help">Get help</button>`}
  </div>`);
  $("#sh-close").onclick = closeSheet;
  $("#sh-repeat").onclick = () => {
    closeSheet();
    const known = ME.recipients.some((r) => r.id === t.recipientId);
    draft = { ...newDraft(), amount: t.amount, country: t.country, method: t.method, recipient: known ? t.recipientId : null, step: known ? 2 : 0 };
    tab = "send"; render();
  };
  if (canCancel) $("#sh-cancel").onclick = () => guarded($("#sh-cancel"), async () => { await api("POST", `/api/transfers/${t.id}/cancel`); await refreshMe(); closeSheet(); render(); toast("Transfer cancelled"); });
  else $("#sh-help").onclick = () => toast("Connect your support tool (e.g. Intercom) here");
}

/* ---------- Recipients ---------- */
function peopleView() {
  return `<div class="row between"><h1>Recipients</h1><button class="btn sm" data-add-rec>+ Add</button></div>
  <p class="sub" style="margin-bottom:16px">The people you send to back home.</p>
  ${ME.recipients.length ? `<div class="card list">${ME.recipients.map((r) => `<div class="li"><div class="ic">${initials(r.name)}</div><div><div class="t">${esc(r.name)} ${C(r.country).flag}</div><div class="d">${esc(r.relation)} · ${CFG.methods[r.method].t} · ${esc(r.account)}</div></div><div class="r row" style="gap:6px"><button class="btn sm" data-quick="${r.id}">Send</button><button class="btn sm ghost" data-del-rec="${r.id}" aria-label="Remove">✕</button></div></div>`).join("")}</div>` : `<div class="empty">No recipients yet.</div>`}`;
}
function addRecipient(onDone) {
  openSheet(`<h2 style="margin-top:0">New recipient</h2>
  <div class="field"><label>Country</label><select id="r-country">${Object.entries(CFG.countries).map(([k, v]) => `<option value="${k}" ${k === draft.country ? "selected" : ""}>${v.flag} ${v.name}</option>`).join("")}</select></div>
  <div class="field"><label>Full name (must match their ID)</label><input id="r-name" placeholder="e.g. Amina Wanjiru"></div>
  <div class="field"><label>Relationship</label><select id="r-rel"><option>Parent</option><option>Sibling</option><option>Spouse</option><option>Child</option><option>Relative</option><option>Friend</option><option>Myself</option></select></div>
  <div class="field"><label>Receive by</label><select id="r-method"></select></div>
  <div id="r-extra"></div>
  <button class="btn" id="r-save">Save recipient</button>`);
  const fillMethods = () => { const cc = $("#r-country").value; $("#r-method").innerHTML = C(cc).methods.map((m) => `<option value="${m}">${CFG.methods[m].t}${m === "mobile" && C(cc).mobile ? " (" + C(cc).mobile + ")" : ""}</option>`).join(""); fillExtra(); };
  const fillExtra = () => { const m = $("#r-method").value; $("#r-extra").innerHTML = m === "mobile" ? `<div class="field"><label>Mobile number</label><input id="r-acc" type="tel" placeholder="+254 712 345 678"></div>` : m === "bank" ? `<div class="field"><label>Bank name</label><input id="r-bank" placeholder="e.g. Equity Bank"></div><div class="field"><label>Account number</label><input id="r-acc" inputmode="numeric" placeholder="0123456789"></div>` : `<div class="field"><label>Mobile number (for pickup alerts)</label><input id="r-acc" type="tel" placeholder="Optional"></div>`; };
  $("#r-country").onchange = fillMethods; $("#r-method").onchange = fillExtra; fillMethods();
  $("#r-save").onclick = () => guarded($("#r-save"), async () => {
    const r = await api("POST", "/api/recipients", {
      country: $("#r-country").value, name: $("#r-name").value, relation: $("#r-rel").value, method: $("#r-method").value,
      account: $("#r-acc") ? $("#r-acc").value : "", bank: $("#r-bank") ? $("#r-bank").value : "",
    });
    await refreshMe(); closeSheet(); toast(r.name.split(" ")[0] + " added");
    if (onDone) onDone(r); else render();
  });
}

/* ---------- Account ---------- */
function meView() {
  const lim = CFG.limits[Math.max(1, ME.user.kycLevel)];
  const { day, month } = ME.usage;
  return `<div class="row" style="gap:14px;margin-bottom:18px"><div class="avatar" style="width:56px;height:56px;font-size:20px">${initials(ME.user.name)}</div><div><h1 style="font-size:21px;margin:0">${esc(ME.user.name)}</h1><div class="sub">${esc(ME.user.email)}</div></div></div>
  <div class="card" style="margin-bottom:12px"><div class="row between"><div><div style="font-weight:700">Identity verification</div><div class="note">${["Not verified", "Level 1 · ID verified", "Level 2 · Enhanced"][ME.user.kycLevel]}</div></div>${ME.user.kycLevel < 2 ? `<button class="btn sm" id="kyc-start">${ME.user.kycLevel === 0 ? "Verify" : "Raise limits"}</button>` : '<span class="pill">✓ Verified</span>'}</div></div>
  <div class="card" style="margin-bottom:12px"><div style="font-weight:700;margin-bottom:10px">Sending limits</div>
    <div class="row between note"><span>Today</span><span>${fmt(day)} of ${fmt(lim.day)}</span></div><div class="bar" style="margin:6px 0 12px"><i style="width:${Math.min(100, (day / lim.day) * 100)}%"></i></div>
    <div class="row between note"><span>30 days</span><span>${fmt(month)} of ${fmt(lim.month)}</span></div><div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, (month / lim.month) * 100)}%"></i></div></div>
  <h2>Rate alerts</h2>
  <div class="card">${local.alerts.length ? `<div class="list">${local.alerts.map((a, i) => `<div class="li"><span class="flag">${C(a.country).flag}</span><div><div class="t">${C(a.country).cur} ≥ ${a.target}</div><div class="d">Now ${rate(a.country).toLocaleString()}</div></div><div class="r row" style="gap:6px">${a.hit ? '<span class="pill">Hit!</span>' : '<span class="pill grey">Watching</span>'}<button class="btn sm ghost" data-del-alert="${i}">✕</button></div></div>`).join("")}</div>` : '<div class="note" style="margin-bottom:10px">Get notified when the rate reaches your target.</div>'}
    <button class="btn ghost" id="alert-add" style="margin-top:8px">+ New rate alert</button></div>
  <h2>Settings</h2>
  <div class="card list">
    <div class="li"><div><div class="t">Delivery notifications</div><div class="d">Know the moment money arrives</div></div><div class="r"><button class="toggle ${local.notif ? "on" : ""}" id="t-notif" aria-label="Notifications"></button></div></div>
    <div class="li"><div><div class="t">Referral code</div><div class="d">${ME.user.referral}</div></div><div class="r"><button class="btn sm ghost" data-copy="${ME.user.referral}">Copy</button></div></div>
  </div>
  <button class="btn ghost" id="logout" style="margin-top:20px">Sign out</button>`;
}
function startKyc() {
  if (ME.user.kycLevel === 0) {
    openSheet(`<h2 style="margin-top:0">Verify your identity</h2><p class="sub" style="margin-bottom:14px">Money transfer services are required by law to verify customers.</p>
    <div class="field"><label>Date of birth</label><input id="k-dob" type="date"></div>
    <div class="field"><label>Home address</label><input id="k-addr" placeholder="Street, city, state, ZIP" autocomplete="street-address"></div>
    <div class="field"><label>Last 4 of SSN or ITIN</label><input id="k-ssn" inputmode="numeric" maxlength="4" placeholder="••••"></div>
    <button class="btn" id="k-go">Submit</button><p class="note" style="margin-top:10px">In production, ID document and selfie checks are handled by an identity provider.</p>`);
    $("#k-go").onclick = () => guarded($("#k-go"), async () => {
      ME = await api("POST", "/api/kyc", { dob: $("#k-dob").value, address: $("#k-addr").value, ssn4: $("#k-ssn").value });
      closeSheet(); render(); toast("✓ Identity verified");
    });
  } else {
    openSheet(`<h2 style="margin-top:0">Raise your limits</h2><p class="sub" style="margin-bottom:14px">Level 2 raises you to ${fmt(CFG.limits[2].day)}/day and ${fmt(CFG.limits[2].month)}/month.</p>
    <div class="field"><label>Occupation</label><input id="k-occ" placeholder="e.g. Nurse"></div>
    <div class="field"><label>Source of funds</label><select id="k-src"><option>Salary / wages</option><option>Business income</option><option>Savings</option><option>Other</option></select></div>
    <button class="btn" id="k-go">Submit</button>`);
    $("#k-go").onclick = () => guarded($("#k-go"), async () => {
      ME = await api("POST", "/api/kyc", { occupation: $("#k-occ").value, source: $("#k-src").value });
      closeSheet(); render(); toast("Limits raised");
    });
  }
}

/* ---------- Bindings ---------- */
function bind() {
  const on = (sel, fn) => document.querySelectorAll(sel).forEach((el) => el.addEventListener("click", (e) => fn(el, e)));
  on("[data-tab2]", (el) => { tab = el.dataset.tab2; render(); });
  on("[data-go-send]", () => { tab = "send"; draft.step = 0; render(); });
  on("[data-tx]", (el) => showTx(el.dataset.tx));
  on("[data-add-rec]", () => addRecipient(tab === "send" ? (r) => { draft.country = r.country; draft.method = r.method; draft.recipient = r.id; render(); } : null));
  on("[data-quick]", (el) => { const r = ME.recipients.find((x) => x.id === el.dataset.quick); draft = { ...newDraft(), country: r.country, method: r.method, recipient: r.id }; tab = "send"; render(); });
  on("[data-del-rec]", (el) => guarded(el, async () => { await api("DELETE", "/api/recipients/" + el.dataset.delRec); await refreshMe(); render(); }));
  on("[data-copy]", (el) => { navigator.clipboard?.writeText(el.dataset.copy).then(() => toast("Copied"), () => toast("Code: " + el.dataset.copy)); });
  on("[data-filter]", (el) => { actFilter = el.dataset.filter; render(); });
  on("[data-del-alert]", (el) => { local.alerts.splice(+el.dataset.delAlert, 1); saveLocal(); render(); });
  const k = $("#kyc-start"); if (k) k.onclick = startKyc;
  const lo = $("#logout"); if (lo) lo.onclick = async () => { await api("POST", "/api/auth/logout").catch(() => {}); ME = null; draft = newDraft(); render(); };
  const tn = $("#t-notif"); if (tn) tn.onclick = () => { local.notif = !local.notif; saveLocal(); render(); };
  const aa = $("#alert-add"); if (aa) aa.onclick = () => {
    openSheet(`<h2 style="margin-top:0">New rate alert</h2><div class="field"><label>Currency</label><select id="al-c">${Object.entries(CFG.countries).map(([k, v]) => `<option value="${k}">${v.flag} ${v.cur}: now ${rate(k).toLocaleString()}</option>`).join("")}</select></div><div class="field"><label>Alert me when 1 USD ≥</label><input id="al-t" inputmode="decimal"></div><button class="btn" id="al-go">Create alert</button>`);
    const upd = () => ($("#al-t").value = (rate($("#al-c").value) * 1.001).toFixed(2)); upd(); $("#al-c").onchange = upd;
    $("#al-go").onclick = () => { const t = +$("#al-t").value; if (!t) return toast("Enter a rate"); local.alerts.push({ country: $("#al-c").value, target: t, hit: false }); saveLocal(); closeSheet(); render(); };
  };
  if (tab === "send") bindSend();
}

function bindSend() {
  const d = draft;
  const b = $("#s-back"); if (b) b.onclick = () => { d.step--; d.quote = null; render(); };
  const amt = $("#s-amt"), rcv = $("#s-rcv");
  const refresh = () => { const q = estimate(d); $(".rate-line").innerHTML = `<span>Rate <b>1 USD = ${q.rate.toLocaleString()} ${q.cur}</b></span><span>Fee <b>${q.fee === 0 ? "Free" : fmt(q.fee)}</b></span>`; $("#s-next").disabled = q.amt < 1; };
  if (amt) {
    amt.oninput = () => { d.amount = parseFloat(amt.value.replace(/[^\d.]/g, "")) || 0; rcv.value = (d.amount * rate(d.country)).toFixed(2); refresh(); };
    rcv.oninput = () => { const v = parseFloat(rcv.value.replace(/[^\d.]/g, "")) || 0; d.amount = +(v / rate(d.country)).toFixed(2); amt.value = d.amount; refresh(); };
    $("#s-country").onchange = (e) => { d.country = e.target.value; d.method = C(d.country).methods[0]; d.recipient = null; render(); };
    $("#s-promo").onchange = (e) => { d.promo = e.target.value.trim(); render(); };
  }
  document.querySelectorAll("[data-method]").forEach((el) => (el.onclick = () => { d.method = el.dataset.method; render(); }));
  document.querySelectorAll("[data-rec]").forEach((el) => (el.onclick = () => { d.recipient = el.dataset.rec; render(); }));
  document.querySelectorAll("[data-pay]").forEach((el) => (el.onclick = () => { d.pay = el.dataset.pay; render(); }));

  const nx = $("#s-next"); if (nx) nx.onclick = () => guarded(nx, async () => {
    if (d.step === 0) {
      if (ME.user.kycLevel < 1) { busy(nx, false); toast("Verify your identity first"); return startKyc(); }
      const lim = CFG.limits[ME.user.kycLevel];
      if (d.amount + ME.usage.day > lim.day) throw new Error(`That exceeds your daily limit of ${fmt(lim.day)}`);
      const r = ME.recipients.find((x) => x.id === d.recipient); if (r && r.country !== d.country) d.recipient = null;
    }
    if (d.step === 2) {
      d.step = 3; d.quote = null; d.key = null; render();
      try { d.quote = await api("POST", "/api/quote", { amount: d.amount, country: d.country, method: d.method, promo: d.promo }); if (d.promo && !d.quote.promo) toast("That promo code isn't valid"); }
      catch (e) { d.step = 2; toast(e.message); }
      return render();
    }
    d.step++; render(); window.scrollTo(0, 0);
  });
  const cf = $("#s-confirm"); if (cf) cf.onclick = () => guarded(cf, () => startPayment(cf));
  const ag = $("#s-again"); if (ag) ag.onclick = () => { draft = newDraft(); render(); };
}

/* ---------------- Boot ---------------- */
(async function boot() {
  try {
    CFG = await api("GET", "/api/config");
  } catch {
    $("#root").innerHTML = `<div class="empty" style="padding:60px 20px">Can't reach the Homeward server.<br>Start it with <b>node server.js</b>.</div>`;
    return;
  }
  $("#mode-banner").innerHTML = CFG.mode === "stripe"
    ? "<b>TEST MODE</b> · Stripe test payments. Use card 4242 4242 4242 4242."
    : "<b>DEMO MODE</b> · Payments simulated. Add Stripe test keys to .env.";
  if (CFG.stripePublishableKey && window.Stripe) stripe = Stripe(CFG.stripePublishableKey);
  await refreshMe().catch(() => {});
  // Returning from a bank/3-D Secure redirect
  const paid = new URLSearchParams(location.search).get("paid");
  if (paid && ME) { history.replaceState(null, "", "/"); try { await finishPayment(paid); return; } catch {} }
  render();
})();