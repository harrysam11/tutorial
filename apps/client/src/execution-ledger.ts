import type { TradeExecution } from "./storage.types";

const DECIMAL = /^(?=.*[1-9])\d+(\.\d+)?$/;
const FEE_DECIMAL = /^(?:0|(?:[1-9]\d*)(?:\.\d+)?)$/;
const CURRENCY = /^[A-Z]{3}$/;

export function validateTradeExecution(value: TradeExecution): void {
  if (!value.id.trim() || !value.tradeId.trim()) throw new Error("Execution and parent trade IDs are required.");
  if (!["open", "close", "adjustment"].includes(value.action)) throw new Error("Unsupported execution action.");
  if (!Number.isFinite(Date.parse(value.occurredAt))) throw new Error("Execution timestamp must be a valid date.");
  if (!DECIMAL.test(value.quantity) || !DECIMAL.test(value.price)) throw new Error("Execution quantity and price must be positive decimals.");
  if (!FEE_DECIMAL.test(value.feeAmount)) throw new Error("Fee amount must be zero or a positive decimal.");
  if (!CURRENCY.test(value.feeCurrency)) throw new Error("Fee currency must be a three-letter uppercase currency code.");
  if (value.feeToAccountRate !== null && !DECIMAL.test(value.feeToAccountRate)) {
    throw new Error("Fee conversion rate must be a positive decimal or left unset.");
  }
}

function addDecimals(left: string, right: string): string {
  const parse = (value: string) => {
    const [whole = "0", fraction = ""] = value.split(".");
    return { whole, fraction };
  };
  const a = parse(left), b = parse(right);
  const scale = Math.max(a.fraction.length, b.fraction.length);
  const av = BigInt(a.whole + a.fraction.padEnd(scale, "0"));
  const bv = BigInt(b.whole + b.fraction.padEnd(scale, "0"));
  const sum = (av + bv).toString().padStart(scale + 1, "0");
  if (scale === 0) return sum;
  const whole = sum.slice(0, -scale);
  const fraction = sum.slice(-scale).replace(/0+$/, "");
  return fraction ? whole + "." + fraction : whole;
}

export type ExecutionFeeSummary = { currency: string; totalFee: string; executions: number };

/** Keeps fee totals separated by currency and sums decimal strings exactly. */
export function summarizeExecutionFees(executions: TradeExecution[]): ExecutionFeeSummary[] {
  const totals = new Map<string, { value: string; executions: number }>();
  for (const execution of executions) {
    validateTradeExecution(execution);
    const current = totals.get(execution.feeCurrency) ?? { value: "0", executions: 0 };
    current.value = addDecimals(current.value, execution.feeAmount);
    current.executions += 1;
    totals.set(execution.feeCurrency, current);
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, total]) => ({
    currency,
    totalFee: total.value,
    executions: total.executions
  }));
}
