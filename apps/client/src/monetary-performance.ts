import { sumGrossPnl } from "./financial-analytics";

type Decimal = { coefficient: bigint; scale: number };
export type MonetaryOutcome = { tradeId: string; pnl: string };
export type MonetaryPerformance = {
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRatePercent: number | null;
  grossProfit: string;
  grossLoss: string;
  netGrossPnl: string;
  averageWin: string | null;
  averageLoss: string | null;
  expectancyPerTrade: string | null;
  profitFactor: string | null;
  profitFactorUnbounded: boolean;
};

function parse(value: string): Decimal {
  if (typeof value !== "string" || value.length === 0 || value.length > 64 ||
      !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) {
    throw new Error("P&L must be a signed plain decimal string.");
  }
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  const coefficient = BigInt(whole + fraction) * (negative ? -1n : 1n);
  return { coefficient, scale: fraction.length };
}
function align(a: Decimal, b: Decimal): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  return [a.coefficient * 10n ** BigInt(scale - a.scale), b.coefficient * 10n ** BigInt(scale - b.scale), scale];
}
function add(a: Decimal, b: Decimal): Decimal {
  const [left, right, scale] = align(a, b);
  return { coefficient: left + right, scale };
}
function negate(a: Decimal): Decimal { return { coefficient: -a.coefficient, scale: a.scale }; }
function format(a: Decimal): string {
  const negative = a.coefficient < 0n;
  const digits = (negative ? -a.coefficient : a.coefficient).toString().padStart(a.scale + 1, "0");
  if (!a.scale) return (negative ? "-" : "") + digits;
  const fraction = digits.slice(-a.scale).replace(/0+$/, "");
  return (negative ? "-" : "") + digits.slice(0, -a.scale) + (fraction ? "." + fraction : "");
}
function average(total: Decimal, count: number, places = Math.max(8, total.scale + 4)): string {
  if (!count) return "0";
  const negative = total.coefficient < 0n;
  const scaled = (negative ? -total.coefficient : total.coefficient) * 10n ** BigInt(places);
  const denominator = 10n ** BigInt(total.scale) * BigInt(count);
  const quotient = (scaled * 2n + denominator) / (denominator * 2n);
  return format({ coefficient: negative ? -quotient : quotient, scale: places });
}
function ratio(numerator: Decimal, denominator: Decimal): string {
  const [n, d] = align(numerator, denominator);
  if (d <= 0n) throw new Error("Ratio denominator must be positive.");
  const scaled = (n * 100n + d / 2n) / d;
  const whole = scaled / 100n;
  const fraction = (scaled % 100n).toString().padStart(2, "0");
  return whole.toString() + "." + fraction;
}

/**
 * Count and monetary statistics over already-calculated gross P&L outcomes
 * in a single account currency. It never converts currencies or infers costs.
 */
export function calculateMonetaryPerformance(rows: MonetaryOutcome[]): MonetaryPerformance {
  const ids = new Set<string>();
  let wins = 0, losses = 0, breakeven = 0;
  let grossProfit: Decimal = { coefficient: 0n, scale: 0 };
  let grossLoss: Decimal = { coefficient: 0n, scale: 0 };
  for (const row of rows) {
    if (!row.tradeId.trim() || ids.has(row.tradeId)) throw new Error("Trade IDs must be non-empty and unique.");
    ids.add(row.tradeId);
    const pnl = parse(row.pnl);
    if (pnl.coefficient > 0n) { wins++; grossProfit = add(grossProfit, pnl); }
    else if (pnl.coefficient < 0n) { losses++; grossLoss = add(grossLoss, negate(pnl)); }
    else breakeven++;
  }
  const net = add(grossProfit, negate(grossLoss));
  const classified = wins + losses + breakeven;
  return {
    trades: rows.length, wins, losses, breakeven,
    winRatePercent: classified ? Math.round(wins / classified * 10000) / 100 : null,
    grossProfit: format(grossProfit), grossLoss: format(grossLoss), netGrossPnl: format(net),
    averageWin: wins ? average(grossProfit, wins) : null,
    averageLoss: losses ? "-" + average(grossLoss, losses) : null,
    expectancyPerTrade: classified ? average(net, classified) : null,
    profitFactor: grossLoss.coefficient === 0n ? null : ratio(grossProfit, grossLoss),
    profitFactorUnbounded: grossLoss.coefficient === 0n && grossProfit.coefficient > 0n
  };
}
