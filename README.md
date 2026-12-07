# Homeward

Homeward is a PostgreSQL-backed Node.js demo application.

It demonstrates fictional accounts, transfer quotes, simulated transactions, and demo payout statuses.

**DEMO ONLY:** No real payments are collected, no money is transferred, and no real identity verification takes place. Never enter real personal, banking, or payment information.

## Requirements

- Node.js 18 or newer
- npm
- PostgreSQL

## Configuration

Copy the example environment file:

```bash
cp .env.example .env
```

Set `DATABASE_URL` in your private `.env` file to your PostgreSQL connection string.

Never commit or share database credentials.

## Run locally

Install dependencies:

```bash
npm install
```

Start the application:

```bash
npm start
```

Open http://localhost:3000.

The application initializes its PostgreSQL tables when it starts.

## Demo sign-in

Enter a fictional email address to start the demo sign-in process.

A temporary demonstration code is generated for testing. This is not a real authentication or account-verification service.

## Automated tests

Run:

```bash
npm test
```

The automated tests cover:

- Transfer quote calculations
- Fees and first-transfer fee behavior
- Promotion handling
- Invalid destinations and delivery methods
- Minimum and maximum transfer amounts
- Simulated payout creation and status progression

The tests do not require a live payment provider.

## Project structure

```text
server.js             HTTP server and API routes
src/db.js             PostgreSQL database access
src/pricing.js        Demo pricing and quote calculations
src/payouts.js        Fictional payout simulator
public/index.html     Application page
public/app.js         Frontend application
test/pricing.test.js  Pricing tests
test/payouts.test.js  Payout simulator tests
```

## Demo safety

- Payments are simulated.
- Payout IDs and statuses are fictional.
- Demo verification does not verify anyone's identity.
- No real bank, card, or mobile-money provider is connected.
- Do not use real customer information.

## Deployment

The application requires a PostgreSQL database.

Configure `DATABASE_URL` as a private environment variable on your hosting platform.

Never put database credentials in source code or browser code.

Homeward is a demonstration project, not a production money-transfer service.
