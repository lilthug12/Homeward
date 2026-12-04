// Payout provider adapter.
//
// This is where money actually reaches the recipient. In production you plug in a
// licensed payout partner here (examples of the kind of company: Thunes, TerraPay,
// dLocal, Onafriq, or a direct M-Pesa/bank integration). Each exposes roughly:
//   createPayout(details) -> partner id
//   webhook or polling     -> status updates
//
// MockPayoutProvider simulates that lifecycle on a timer so the whole app works end to end.

const STAGES = ["Payment received", "Compliance check", "Sent to partner", "Delivered"];

class MockPayoutProvider {
  name = "mock";
  // seconds after payment when each stage is reached
  schedule = [0, 6, 16, 32];

  async createPayout(transfer) {
    return { provider: this.name, id: "po_" + transfer.id, startedAt: Date.now() };
  }

  /** Advance a transfer's stage based on elapsed time. Returns true if changed. */
  refresh(transfer) {
    if (transfer.state !== "processing" || !transfer.payout) return false;
    const elapsed = (Date.now() - transfer.payout.startedAt) / 1000;
    let stage = 0;
    this.schedule.forEach((s, i) => { if (elapsed >= s) stage = i; });
    if (stage <= transfer.stage) return false;
    for (let i = transfer.stage + 1; i <= stage; i++) {
      transfer.times[i] = transfer.payout.startedAt + this.schedule[i] * 1000;
    }
    transfer.stage = stage;
    if (stage === 3) transfer.state = "delivered";
    return true;
  }
}

const provider = new MockPayoutProvider();
module.exports = { provider, STAGES };
