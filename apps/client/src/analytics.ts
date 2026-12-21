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

export type OutcomeBreakdown = {
  label: string;
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
};

function decimalParts(value: string): { whole: string; fraction: string } {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Invalid positive decimal value.");
  const [whole = "0", fraction = ""] = value.split(".");
  const normalizedWhole = whole.replace(/^0+(?=\d)/, "");
  if (BigInt(normalizedWhole + fraction) === 0n) {
    throw new Error("Decimal value must be greater than zero.");
  }
  return { whole: normalizedWhole, fraction };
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

function outcomeFor(trade: JournalTrade): -1 | 0 | 1 | null {
  if (!trade.exit.trim()) return null;
  try {
    const comparison = comparePositiveDecimals(trade.exit, trade.entry);
    return (trade.side === "Long" ? comparison : -comparison) as -1 | 0 | 1;
  } catch {
    return null;
  }
}

function toBreakdown(label: string, outcomes: Array<-1 | 0 | 1>): OutcomeBreakdown {
  const wins = outcomes.filter(value => value > 0).length;
  const losses = outcomes.filter(value => value < 0).length;
  const breakeven = outcomes.length - wins - losses;
  return {
    label,
    trades: outcomes.length,
    wins,
    losses,
    breakeven,
    winRate: outcomes.length === 0 ? null : Math.round((wins / outcomes.length) * 100)
  };
}

/**
 * Group valid closed outcomes by instrument and direction. Open and malformed
 * records are excluded; no monetary P&L, dates, fees or contract metadata inferred.
 */
export function calculateOutcomeBreakdowns(trades: JournalTrade[]): {
  byInstrument: OutcomeBreakdown[];
  byDirection: OutcomeBreakdown[];
} {
  const instruments = new Map<string, Array<-1 | 0 | 1>>();
  const directions = new Map<string, Array<-1 | 0 | 1>>();
  for (const trade of trades) {
    const outcome = outcomeFor(trade);
    if (outcome === null) continue;
    const symbol = trade.symbol.trim().toUpperCase() || "UNSPECIFIED";
    const instrumentGroup = instruments.get(symbol) ?? [];
    instrumentGroup.push(outcome);
    instruments.set(symbol, instrumentGroup);
    const directionGroup = directions.get(trade.side) ?? [];
    directionGroup.push(outcome);
    directions.set(trade.side, directionGroup);
  }
  const sortGroups = (groups: Map<string, Array<-1 | 0 | 1>>) =>
    [...groups.entries()]
      .map(([label, outcomes]) => toBreakdown(label, outcomes))
      .sort((a, b) => b.trades - a.trades || a.label.localeCompare(b.label));
  return { byInstrument: sortGroups(instruments), byDirection: sortGroups(directions) };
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
    const outcome = outcomeFor(trade);
    if (outcome === null) {
      unclassifiedEntries += 1;
      continue;
    }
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


/** Closed-trade outcomes grouped by the explicitly recorded setup label. */
export function calculateSetupBreakdowns(trades: JournalTrade[]): OutcomeBreakdown[] {
  const groups = new Map<string, Array<-1 | 0 | 1>>();
  for (const trade of trades) {
    const setup = trade.setup?.trim();
    const outcome = outcomeFor(trade);
    if (!setup || outcome === null) continue;
    const values = groups.get(setup) ?? [];
    values.push(outcome);
    groups.set(setup, values);
  }
  return [...groups.entries()].map(([label, outcomes]) => toBreakdown(label, outcomes))
    .sort((left, right) => right.trades - left.trades || left.label.localeCompare(right.label));
}

/** Outcomes grouped by explicitly recorded confluence tags; each trade counts once per tag. */
export function calculateConfluenceBreakdowns(trades:JournalTrade[]):OutcomeBreakdown[]{
 const groups=new Map<string,{label:string;outcomes:Array<-1|0|1>}>();
 for(const trade of trades){
  const outcome=outcomeFor(trade);if(outcome===null)continue;
  const seen=new Set<string>();
  for(const raw of trade.confluences??[]){
   const label=raw.trim(),key=label.toLowerCase();if(!label||seen.has(key))continue;seen.add(key);
   const group=groups.get(key)??{label,outcomes:[]};group.outcomes.push(outcome);groups.set(key,group);
  }
 }
 return [...groups.values()].map(group=>toBreakdown(group.label,group.outcomes))
  .sort((left,right)=>right.trades-left.trades||left.label.localeCompare(right.label));
}
