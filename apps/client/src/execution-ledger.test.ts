import { describe, expect, it } from "vitest";
import { summarizeExecutionFees, validateTradeExecution } from "./execution-ledger";
import type { TradeExecution } from "./storage.types";

const execution = (overrides: Partial<TradeExecution> = {}): TradeExecution => ({
  id: "exec-1", tradeId: "trade-1", action: "close",
  occurredAt: "2026-12-20T00:00:00.000Z", quantity: "0.05", price: "2655.25",
  feeAmount: "1.25", feeCurrency: "USD", feeToAccountRate: null, source: "manual",
  ...overrides
});

describe("trade execution validation", () => {
  it("accepts a valid partial close with an explicitly unconverted fee", () => {
    expect(() => validateTradeExecution(execution())).not.toThrow();
  });
  it("rejects zero quantity and invalid currency", () => {
    expect(() => validateTradeExecution(execution({ quantity: "0" }))).toThrow("positive decimals");
    expect(() => validateTradeExecution(execution({ feeCurrency: "US" }))).toThrow("three-letter");
  });
  it("rejects negative fees and invalid conversion rates", () => {
    expect(() => validateTradeExecution(execution({ feeAmount: "-1" }))).toThrow("Fee amount");
    expect(() => validateTradeExecution(execution({ feeToAccountRate: "0" }))).toThrow("conversion rate");
  });
});

describe("execution fee summaries", () => {
  it("keeps fee currencies separate and does not convert them", () => {
    expect(summarizeExecutionFees([
      execution({ feeAmount: "1.25", feeCurrency: "USD" }),
      execution({ id: "exec-2", feeAmount: "0.75", feeCurrency: "USD" }),
      execution({ id: "exec-3", feeAmount: "2", feeCurrency: "EUR" })
    ])).toEqual([
      { currency: "EUR", totalFee: "2", executions: 1 },
      { currency: "USD", totalFee: "2", executions: 2 }
    ]);
  });
});
