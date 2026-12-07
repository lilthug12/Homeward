// Payout provider adapter.
//
// Demo-only payout simulator.
// It creates fictional IDs and advances fictional statuses on a timer.
// It does not connect to banks, mobile-money services, or payout providers.

const STAGES = ["Demo started", "Demo status check", "Demo processing", "Demo completed"];

class MockPayoutProvider {
  name = "mock";
  // Seconds after the demo starts when each fictional stage is reached.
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
