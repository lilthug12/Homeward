const test = require("node:test");
const assert = require("node:assert/strict");

const { provider, STAGES } = require("../src/payouts");

test("creates a fictional payout ID", async () => {
  const payout = await provider.createPayout({ id: "HW123456" });

  assert.equal(payout.provider, "mock");
  assert.equal(payout.id, "po_HW123456");
  assert.ok(Number.isFinite(payout.startedAt));
});

test("advances through all four demo stages", async () => {
  const payout = await provider.createPayout({ id: "HW654321" });

  const transfer = {
    state: "processing",
    stage: -1,
    times: {},
    payout,
  };

  assert.equal(provider.refresh(transfer), true);
  assert.equal(transfer.stage, 0);
  assert.equal(transfer.times[0], payout.startedAt);

  payout.startedAt = Date.now() - 7000;
  assert.equal(provider.refresh(transfer), true);
  assert.equal(transfer.stage, 1);

  payout.startedAt = Date.now() - 17000;
  assert.equal(provider.refresh(transfer), true);
  assert.equal(transfer.stage, 2);

  payout.startedAt = Date.now() - 33000;
  assert.equal(provider.refresh(transfer), true);
  assert.equal(transfer.stage, 3);
  assert.equal(transfer.state, "delivered");
  assert.deepEqual(STAGES, [
    "Demo started",
    "Demo status check",
    "Demo processing",
    "Demo completed",
  ]);
});

test("does not refresh a transfer that is not processing", () => {
  const transfer = {
    state: "cancelled",
    stage: 0,
    payout: { startedAt: Date.now() - 50000 },
    times: {},
  };

  assert.equal(provider.refresh(transfer), false);
});
