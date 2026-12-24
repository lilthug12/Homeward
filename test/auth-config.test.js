const test = require("node:test");
const assert = require("node:assert/strict");
const { isDemoAuthEnabled } = require("../src/auth-config");

test("enables demo authentication by default in development", () => {
  assert.equal(
    isDemoAuthEnabled({ NODE_ENV: "development" }),
    true
  );
});

test("allows demo authentication to be disabled in development", () => {
  assert.equal(
    isDemoAuthEnabled({
      NODE_ENV: "development",
      DEMO_AUTH_ENABLED: "false",
    }),
    false
  );
});

test("disables demo authentication by default in production", () => {
  assert.equal(
    isDemoAuthEnabled({ NODE_ENV: "production" }),
    false
  );
});

test("allows demo authentication when explicitly enabled in production", () => {
  assert.equal(
    isDemoAuthEnabled({
      NODE_ENV: "production",
      DEMO_AUTH_ENABLED: "true",
    }),
    true
  );
});
