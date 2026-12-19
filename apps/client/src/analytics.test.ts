import { describe, expect, it } from "vitest";
import { calculateJournalStats, comparePositiveDecimals } from "./analytics";
import type { JournalTrade } from "./storage.types";

function trade(id: string, side: "Long" | "Short", entry: string, exit: string): JournalTrade {
  return { id, symbol: "TEST", side, entry, exit, quantity: "1", createdAt: "2026-01-01T00:00:00.000Z", syncState: "pending" };
}

describe("exact decimal comparison", () => {
  it("compares decimal strings without floating point rounding", () => {
    expect(comparePositiveDecimals("1.0000000000000000001", "1.0000000000000000000")).toBe(1);
    expect(comparePositiveDecimals("0002.50", "2.5")).toBe(0);
    expect(comparePositiveDecimals("0.009", "0.01")).toBe(-1);
  });
});

describe("calculateJournalStats", () => {
  it("counts long, short, breakeven and open entries without assuming money values", () => {
    const stats = calculateJournalStats([
      trade("1", "Long", "100", "110"),
      trade("2", "Short", "100", "90"),
      trade("3", "Long", "100", "100.0"),
      trade("4", "Short", "100", "")
    ]);
    expect(stats).toEqual({
      totalEntries: 4, openEntries: 1, closedEntries: 3, unclassifiedEntries: 0,
      wins: 2, losses: 0, breakeven: 1, winRate: 67
    });
  });

  it("does not mislabel malformed closed rows as open trades", () => {
    const stats = calculateJournalStats([
      trade("1", "Long", "10", ""),
      trade("2", "Long", "bad", "11")
    ]);
    expect(stats).toEqual({
      totalEntries: 2, openEntries: 1, closedEntries: 1, unclassifiedEntries: 1,
      wins: 0, losses: 0, breakeven: 0, winRate: null
    });
  });
});
