import type { JournalTrade } from "./storage.types";

export type JournalStats = {
  totalEntries: number;
  openEntries: number;
  closedEntries: number;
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
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  for (const trade of trades) {
    if (!trade.exit.trim()) continue;
    let comparison: -1 | 0 | 1;
    try {
      comparison = comparePositiveDecimals(trade.exit, trade.entry);
    } catch {
      // Malformed legacy/backup rows are excluded from outcome statistics.
      continue;
    }
    const outcome = trade.side === "Long" ? comparison : -comparison;
    if (outcome > 0) wins += 1;
    else if (outcome < 0) losses += 1;
    else breakeven += 1;
  }
  const closedEntries = wins + losses + breakeven;
  return {
    totalEntries: trades.length,
    openEntries: trades.length - closedEntries,
    closedEntries,
    wins,
    losses,
    breakeven,
    winRate: closedEntries === 0 ? null : Math.round((wins / closedEntries) * 100)
  };
}
