# Homeward

Homeward is a zero-dependency Node.js 18+ money-transfer demo with a JSON-file database, Stripe Payment Intents, and a simulated payout provider. It runs in demo mode without Stripe credentials.

## Run locally

```bash
cp .env.example .env
# Add your Stripe test keys to .env if you want to test Stripe payments.
node server.js
```

Open [http://localhost:3000](http://localhost:3000). Restart the server after changing `.env`.

## Stripe test mode

1. Create a Stripe account and open **Developers → API keys** with test mode enabled.
2. Set `STRIPE_SECRET_KEY` (`sk_test_…`) and `STRIPE_PUBLISHABLE_KEY` (`pk_test_…`) in `.env`. Keep secret keys private; do not put them in browser code or commit them.
3. Restart the server. The app will use Stripe when both the server secret key and frontend publishable key are configured.
4. Use Stripe's test card `4242 4242 4242 4242`, any future expiry date, and any CVC. For ACH, use the test bank details offered in Stripe's test payment flow.

Test transactions appear in the Stripe dashboard's test data. Without Stripe keys, the app uses demo payments and does not charge a card.

## Webhooks (recommended)

Webhooks let Stripe notify the server when a payment changes state, including if the customer leaves the app. For local development, install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the `whsec_…` signing secret printed by the CLI into `STRIPE_WEBHOOK_SECRET` in `.env`, then restart the server. For a deployment, configure a Stripe webhook endpoint at `https://yourdomain.com/api/webhooks/stripe` and subscribe to:

- `payment_intent.succeeded`
- `payment_intent.processing`
- `payment_intent.payment_failed`
- `charge.dispute.created`

## Sign-in codes

When a user signs in, the server generates a 6-digit code and delivers it:

- **SMS (Twilio)** — used when the user entered a valid phone number and `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, plus `TWILIO_FROM` (or `TWILIO_MESSAGING_SERVICE_SID`) are set.
- **Email (Resend)** — used otherwise, or as a fallback if SMS fails. Requires `RESEND_API_KEY` (and `EMAIL_FROM`, defaults to `Homeward <onboarding@resend.dev>`).
- **Development fallback** — if no provider is configured, the code is logged server-side and returned to the frontend so the flow can be tested end to end. Never enable this in production.

Secrets are never logged. Delivery failures fall back to the next channel; if every channel fails, sign-in returns an error in production.

## Project structure

```text
server.js         HTTP server, API routes, sessions, webhooks, static files
src/pricing.js    Destinations, fees, FX margin, limits, authoritative quotes
src/stripe.js     Stripe REST client and webhook signature verification
src/payouts.js    Mock payout provider adapter
src/db.js         JSON-file database
public/           Frontend (index.html and app.js)
```

## Included behavior

- One-time-code sign-in: SMS via Twilio with email via Resend as fallback (set `TWILIO_*` / `RESEND_API_KEY` / `EMAIL_FROM` in `.env`); with no provider configured, codes are shown on screen in development only. HttpOnly session cookies and request rate limits.
- Two-step identity verification and server-enforced daily and 30-day transfer limits. This demo flow is not a substitute for production identity verification or compliance screening.
- Server-calculated transfer quotes, fees, promotions, and exchange rates.
- Stripe Payment Intents for card and ACH payments. Card details are collected by Stripe Elements and are not posted to this server.
- Idempotency keys for transfer creation and Stripe payment/refund requests.
- Signed Stripe webhook verification with timestamp tolerance and duplicate-event handling.
- Transfer cancellation and refunds before the payout reaches the partner handoff stage.
- Origin checks, security headers, a Content Security Policy, and static-file path traversal protection.
- Startup guard that refuses `sk_live` keys unless `ALLOW_LIVE_PAYMENTS=true`.
- A timed mock payout lifecycle; no real funds are delivered to recipients.

## Before handling real money

Stripe test mode is for development only. Enabling live payments is not just a code change. Before going live, consult qualified legal counsel and obtain all required licenses, registrations, partner agreements, and Stripe approval for the business model.

| Area | Production requirement |
|---|---|
| Licensing and regulatory compliance | Determine applicable money-transmission and other requirements; in the US this may include state licensing and FinCEN registration. A licensed remittance partner may be an alternative to obtaining licenses directly. |
| Stripe approval | Confirm Stripe permits and approves the intended money-transfer model and payment flow. |
| Payout provider | Replace the mock implementation in `src/payouts.js` with an approved partner integration and verified status callbacks. |
| Identity and screening | Use appropriate identity verification, sanctions/OFAC, and other required compliance screening providers. |
| Authentication codes | Deliver one-time codes through a production email or SMS provider; development codes are not a production authentication method. |
| Database and sensitive data | Replace the JSON file with a production database, add access controls and backups, and encrypt recipient account data at rest. |
| Hosting | Use HTTPS, secure production secrets, and set `NODE_ENV=production`. |

`data/db.json` is created automatically and is gitignored. Set `DB_FILE` to change its location. Do not enable live payments until the legal, compliance, partner, and Stripe requirements are satisfied.
