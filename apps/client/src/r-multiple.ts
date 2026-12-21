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
  let total = 0n;
  for (const value of values) {
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) throw new Error("R-multiples must be signed plain decimals.");
    const negative = value.startsWith("-"), [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
    if (fraction.length > 4) throw new Error("R-multiples support at most four decimal places.");
    total += BigInt(whole + fraction) * (negative ? -1n : 1n) * 10n ** BigInt(4 - fraction.length);
  }
  const divisor = BigInt(values.length), abs = total < 0n ? -total : total;
  const rounded = (abs + divisor / 2n) / divisor;
  return format(total < 0n ? -rounded : rounded, 4);
}
