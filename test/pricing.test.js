const test = require("node:test");
const assert = require("node:assert/strict");

const { quote } = require("../src/pricing");

test("calculates a normal mobile transfer quote", () => {
  const result = quote(
    { amount: 50, country: "KE", method: "mobile" },
    { firstFree: false }
  );

  assert.equal(result.amount, 50);
  assert.equal(result.fee, 2.99);
  assert.equal(result.total, 52.99);
  assert.equal(result.cur, "KES");
  assert.ok(result.rate > 0);
  assert.ok(result.receive > 0);
});

test("makes the first transfer fee-free", () => {
  const result = quote(
    { amount: 50, country: "KE", method: "mobile" },
    { firstFree: true }
  );

  assert.equal(result.fee, 0);
  assert.equal(result.total, 50);
});

test("applies a promotion without allowing a negative fee", () => {
  const result = quote(
    { amount: 50, country: "KE", method: "bank", promo: "welcome10" },
    { firstFree: false }
  );

  assert.equal(result.fee, 0);
  assert.equal(result.promo, "WELCOME10");
});

test("rejects an unsupported destination", () => {
  assert.throws(
    () => quote(
      { amount: 50, country: "XX", method: "mobile" },
      { firstFree: false }
    ),
    { status: 400 }
  );
});

test("rejects a delivery method unavailable in the destination", () => {
  assert.throws(
    () => quote(
      { amount: 50, country: "IN", method: "cash" },
      { firstFree: false }
    ),
    { status: 400 }
  );
});

test("rejects amounts below the minimum or that are not numbers", () => {
  for (const amount of [0, 0.5, "not-a-number", "50", true, false, [], {}]) {
    assert.throws(
      () => quote(
        { amount, country: "KE", method: "mobile" },
        { firstFree: false }
      ),
      { status: 400 }
    );
  }
});

test("rejects an amount above the maximum single transfer", () => {
  assert.throws(
    () => quote(
      { amount: 3000, country: "KE", method: "mobile" },
      { firstFree: false }
    ),
    { status: 400 }
  );
});

test("rejects promo codes that are not strings", () => {
  for (const promo of [123, {}, [], true]) {
    assert.throws(
      () => quote(
        { amount: 50, country: "KE", method: "mobile", promo },
        { firstFree: false }
      ),
      { status: 400, message: "Invalid promo code" }
    );
  }
});
