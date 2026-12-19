import type { JournalTrade } from "./storage.types";

export type JournalStats = {
  totalEntries: number;
  openEntries: number;
  closedEntries: number;
  unclassifiedEntries: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
};

function decimalParts(value: string): { whole: string; fraction: string } {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Invalid positive decimal value.");
  const [whole = "0", fraction = ""] = value.split(".");
  return { whole: whole.replace(/^0+(?=\d)/, ""), fraction };
}

/** Compare positive base-10 decimal strings exactly, without Number rounding. */
export function comparePositiveDecimals(left: string, right: string): -1 | 0 | 1 {
  const a = decimalParts(left);
  const b = decimalParts(right);
  const scale = Math.max(a.fraction.length, b.fraction.length);
  const av = BigInt(a.whole + a.fraction.padEnd(scale, "0"));
  const bv = BigInt(b.whole + b.fraction.padEnd(scale, "0"));
  return av < bv ? -1 : av > bv ? 1 : 0;
}

/**
 * Count-based journal analytics only. It intentionally does not calculate money,
 * ticks, pips, fees, swaps, contract multipliers, or FX conversion.
 */
export function calculateJournalStats(trades: JournalTrade[]): JournalStats {
  let openEntries = 0;
  let closedEntries = 0;
  let unclassifiedEntries = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  for (const trade of trades) {
    if (!trade.exit.trim()) {
      openEntries += 1;
      continue;
    }
    closedEntries += 1;
    let comparison: -1 | 0 | 1;
    try {
      comparison = comparePositiveDecimals(trade.exit, trade.entry);
    } catch {
      // Malformed closed rows are counted as closed but excluded from outcomes.
      unclassifiedEntries += 1;
      continue;
    }
    const outcome = trade.side === "Long" ? comparison : -comparison;
    if (outcome > 0) wins += 1;
    else if (outcome < 0) losses += 1;
    else breakeven += 1;
  }
  const classifiedClosedEntries = wins + losses + breakeven;
  return {
    totalEntries: trades.length,
    openEntries,
    closedEntries,
    unclassifiedEntries,
    wins,
    losses,
    breakeven,
    winRate: classifiedClosedEntries === 0 ? null : Math.round((wins / classifiedClosedEntries) * 100)
  };
}
