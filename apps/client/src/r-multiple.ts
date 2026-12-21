type Decimal = { coefficient: bigint; scale: number };
function parse(value: string, label: string): Decimal {
  if (typeof value !== "string" || value.length === 0 || value.length > 64 ||
      !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) throw new Error(label + " must be a non-negative plain decimal string.");
  const [whole = "0", fraction = ""] = value.split(".");
  return { coefficient: BigInt(whole + fraction), scale: fraction.length };
}
function format(coefficient: bigint, scale: number): string {
  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient).toString().padStart(scale + 1, "0");
  if (!scale) return (negative ? "-" : "") + digits;
  const fraction = digits.slice(-scale).replace(/0+$/, "");
  return (negative ? "-" : "") + digits.slice(0, -scale) + (fraction ? "." + fraction : "");
}
function parseR(value: string): bigint {
  if (typeof value !== "string" || value.length > 64 ||
      !/^-?(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(value)) {
    throw new Error("R-multiples must be signed plain decimals with at most four decimal places.");
  }
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ""] = unsigned.split(".");
  const amount = BigInt(whole + fraction.padEnd(4, "0"));
  return negative ? -amount : amount;
}
function ratio(numerator: bigint, denominator: bigint, places: number): string {
  if (denominator <= 0n) throw new Error("Ratio denominator must be positive.");
  const scale = 10n ** BigInt(places);
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const rounded = (abs * scale + denominator / 2n) / denominator;
  return format(negative ? -rounded : rounded, places);
}
export function calculateRMultiple(grossPnl: string, initialRisk: string): string {
  if (typeof grossPnl !== "string" || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(grossPnl)) throw new Error("Gross P&L must be a signed plain decimal string.");
  const pnl = parse(grossPnl.startsWith("-") ? grossPnl.slice(1) : grossPnl, "Gross P&L");
  const risk = parse(initialRisk, "Initial risk");
  if (risk.coefficient <= 0n) throw new Error("Initial monetary risk must be greater than zero.");
  const signed = grossPnl.startsWith("-") ? -pnl.coefficient : pnl.coefficient;
  const places = 4, numerator = signed * 10n ** BigInt(risk.scale + places);
  const denominator = risk.coefficient * 10n ** BigInt(pnl.scale);
  const abs = numerator < 0n ? -numerator : numerator;
  const rounded = (abs + denominator / 2n) / denominator;
  return format(numerator < 0n ? -rounded : rounded, places);
}
export function averageRMultiple(values: string[]): string | null {
  if (!values.length) return null;
  const total = values.reduce((sum, value) => sum + parseR(value), 0n);
  return ratio(total, BigInt(values.length) * 10_000n, 4);
}
export type RPerformance = {
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRatePercent: string | null;
  expectancyR: string | null;
  averageWinR: string | null;
  averageLossR: string | null;
  profitFactor: string | null;
  profitFactorUnbounded: boolean;
};
/** Summarizes only supplied, already-verified R-multiples. No missing risk is treated as zero. */
export function calculateRPerformance(values: string[]): RPerformance {
  const parsed = values.map(parseR);
  const wins = parsed.filter(value => value > 0n);
  const losses = parsed.filter(value => value < 0n);
  const breakeven = parsed.length - wins.length - losses.length;
  const positiveTotal = wins.reduce((sum, value) => sum + value, 0n);
  const negativeTotal = losses.reduce((sum, value) => sum - value, 0n);
  return {
    trades: parsed.length,
    wins: wins.length,
    losses: losses.length,
    breakeven,
    winRatePercent: parsed.length ? ratio(BigInt(wins.length) * 100n, BigInt(parsed.length), 2) : null,
    expectancyR: parsed.length ? ratio(parsed.reduce((sum, value) => sum + value, 0n), BigInt(parsed.length) * 10_000n, 4) : null,
    averageWinR: wins.length ? ratio(positiveTotal, BigInt(wins.length) * 10_000n, 4) : null,
    averageLossR: losses.length ? ratio(-negativeTotal, BigInt(losses.length) * 10_000n, 4) : null,
    profitFactor: negativeTotal > 0n ? ratio(positiveTotal, negativeTotal, 2) : null,
    profitFactorUnbounded: positiveTotal > 0n && negativeTotal === 0n
  };
}
