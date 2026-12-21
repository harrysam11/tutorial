import type { JournalTrade } from "./storage.types";

export type ConfirmedInstrumentSpec = {
  symbol: string;
  contractMultiplier: string;
  quoteCurrency: string;
  accountCurrency: string;
  /** Account-currency units received for one quote-currency unit. */
  quoteToAccountRate: string;
  confirmedByUser: boolean;
  confirmationSource: string;
  confirmedAt: string;
};

export type GrossPnlResult = {
  symbol: string;
  accountCurrency: string;
  grossPnl: string;
  quoteCurrency: string;
  quotePnl: string;
  contractMultiplier: string;
  quoteToAccountRate: string;
  method: "price-difference × quantity × contract-multiplier × FX";
};

type Decimal = { coefficient: bigint; scale: number };
const MAX_DECIMAL_LENGTH = 64;
const CURRENCY = /^[A-Z]{3}$/;

function parseDecimal(value: string, label: string): Decimal {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_DECIMAL_LENGTH ||
      !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) {
    throw new Error(label + " must be a non-negative plain decimal string (maximum 64 characters).");
  }
  const [whole = "0", fraction = ""] = value.split(".");
  return { coefficient: BigInt(whole + fraction), scale: fraction.length };
}

function formatDecimal(value: Decimal): string {
  const negative = value.coefficient < 0n;
  const digits = (negative ? -value.coefficient : value.coefficient).toString().padStart(value.scale + 1, "0");
  if (value.scale === 0) return (negative ? "-" : "") + digits;
  const whole = digits.slice(0, -value.scale);
  const fraction = digits.slice(-value.scale).replace(/0+$/, "");
  return (negative ? "-" : "") + whole + (fraction ? "." + fraction : "");
}

function multiply(left: Decimal, right: Decimal): Decimal {
  return { coefficient: left.coefficient * right.coefficient, scale: left.scale + right.scale };
}

function subtract(left: Decimal, right: Decimal): Decimal {
  const scale = Math.max(left.scale, right.scale);
  const a = left.coefficient * 10n ** BigInt(scale - left.scale);
  const b = right.coefficient * 10n ** BigInt(scale - right.scale);
  return { coefficient: a - b, scale };
}

function requirePositive(value: string, label: string): Decimal {
  const parsed = parseDecimal(value, label);
  if (parsed.coefficient <= 0n) throw new Error(label + " must be greater than zero.");
  return parsed;
}

/**
 * Calculates gross P&L only when the user has explicitly confirmed the
 * instrument multiplier and quote-to-account FX rate. Fees, swaps and funding
 * are deliberately excluded and must be reconciled separately.
 */
export function calculateGrossTradePnl(
  trade: JournalTrade,
  spec: ConfirmedInstrumentSpec
): GrossPnlResult {
  if (!trade.exit.trim()) throw new Error("Close the trade before calculating realized P&L.");
  const symbol = trade.symbol.trim().toUpperCase();
  if (!symbol || symbol !== spec.symbol.trim().toUpperCase()) {
    throw new Error("Instrument specification does not match the trade symbol.");
  }
  if (!spec.confirmedByUser || !spec.confirmationSource.trim() ||
      !Number.isFinite(Date.parse(spec.confirmedAt))) {
    throw new Error("Confirm the instrument specification and FX rate before calculating P&L.");
  }
  const quoteCurrency = spec.quoteCurrency.trim().toUpperCase();
  const accountCurrency = spec.accountCurrency.trim().toUpperCase();
  if (!CURRENCY.test(quoteCurrency) || !CURRENCY.test(accountCurrency)) {
    throw new Error("Quote and account currencies must be three-letter currency codes.");
  }
  const entry = requirePositive(trade.entry, "Entry price");
  const exit = requirePositive(trade.exit, "Exit price");
  const quantity = requirePositive(trade.quantity, "Trade quantity");
  const multiplier = requirePositive(spec.contractMultiplier, "Contract multiplier");
  const fxRate = requirePositive(spec.quoteToAccountRate, "Quote-to-account FX rate");
  if (quoteCurrency === accountCurrency && formatDecimal(fxRate) !== "1") {
    throw new Error("FX rate must be exactly 1 when quote and account currencies are the same.");
  }
  const difference = subtract(exit, entry);
  const signedDifference = trade.side === "Long"
    ? difference
    : { coefficient: -difference.coefficient, scale: difference.scale };
  const quotePnl = multiply(multiply(signedDifference, quantity), multiplier);
  const accountPnl = multiply(quotePnl, fxRate);
  return {
    symbol,
    accountCurrency,
    grossPnl: formatDecimal(accountPnl),
    quoteCurrency,
    quotePnl: formatDecimal(quotePnl),
    contractMultiplier: formatDecimal(multiplier),
    quoteToAccountRate: formatDecimal(fxRate),
    method: "price-difference × quantity × contract-multiplier × FX"
  };
}

function parseSignedDecimal(value:string):Decimal{
 if(typeof value!=="string"||value.length===0||value.length>MAX_DECIMAL_LENGTH||! /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value))throw new Error("Gross P&L values must be signed plain decimal strings.");
 const negative=value.startsWith("-"),unsigned=negative?value.slice(1):value,parsed=parseDecimal(unsigned,"Gross P&L");
 return{coefficient:negative?-parsed.coefficient:parsed.coefficient,scale:parsed.scale};
}
/** Exact sum of signed gross P&L values in one account currency. */
export function sumGrossPnl(values:string[]):string{
 let total:Decimal={coefficient:0n,scale:0};
 for(const value of values){const next=parseSignedDecimal(value),scale=Math.max(total.scale,next.scale);const a=total.coefficient*10n**BigInt(scale-total.scale),b=next.coefficient*10n**BigInt(scale-next.scale);total={coefficient:a+b,scale};}
 return formatDecimal(total);
}
