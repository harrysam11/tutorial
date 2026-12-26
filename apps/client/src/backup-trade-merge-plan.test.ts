import { describe, expect, it } from "vitest";
import { planBackupTradeMerge } from "./backup-trade-merge-plan";
import type { JournalTrade } from "./storage.types";

const trade: JournalTrade = {
  id: "trade-1", symbol: "XAUUSD", side: "Long", entry: "2650", exit: "2660",
  quantity: "0.1", createdAt: "2026-12-20T00:00:00.000Z", syncState: "synced"
};

describe("backup trade restore preflight", () => {
  it("collects all available parent IDs and counts new versus existing trades", () => {
    const result = planBackupTradeMerge([trade], [
      trade,
      { ...trade, id: "trade-2", entry: "2640" }
    ]);
    expect([...result.availableTradeIds].sort()).toEqual(["trade-1", "trade-2"]);
    expect(result.newTrades).toBe(1);
    expect(result.identicalOrMetadataMerges).toBe(1);
  });

  it("rejects duplicate IDs in the incoming backup", () => {
    expect(() => planBackupTradeMerge([], [trade, { ...trade }]))
      .toThrow("Backup contains duplicate trade IDs");
  });

  it("rejects duplicate IDs already in local storage", () => {
    expect(() => planBackupTradeMerge([trade, { ...trade }], []))
      .toThrow("Local journal contains duplicate trade IDs");
  });

  it("rejects a reused ID with different trade data", () => {
    expect(() => planBackupTradeMerge([trade], [{ ...trade, entry: "999" }]))
      .toThrow("conflicts with a different local trade");
  });

  it("includes newly restored trade IDs for execution parent validation", () => {
    const result = planBackupTradeMerge([], [trade]);
    expect(result.availableTradeIds.has("trade-1")).toBe(true);
  });
});
