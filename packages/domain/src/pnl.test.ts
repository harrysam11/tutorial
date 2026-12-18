import { describe, expect, it } from "vitest";
import { calculateLinearTradePnl } from "./pnl";

const base = {
  side: "long" as const,
  entryPrice: "100",
  exitPrice: "110",
  quantity: "2",
  instrument: { contractMultiplier: "1", quoteCurrency: "USD" },
  quoteToAccountRate: "1",
  entryFees: "1",
  exitFees: "1"
};

describe("calculateLinearTradePnl", () => {
  it("calculates long net P&L after costs", () => {
    expect(calculateLinearTradePnl(base)).toMatchObject({
      grossPnl: "20",
      totalCosts: "2",
      netPnl: "18",
      quoteCurrency: "USD"
    });
  });

  it("calculates short P&L", () => {
    expect(calculateLinearTradePnl({ ...base, side: "short", entryPrice: "110", exitPrice: "100" })).toMatchObject({
      grossPnl: "20",
      netPnl: "18"
    });
  });

  it("applies an explicit currency conversion rate", () => {
    expect(calculateLinearTradePnl({ ...base, quoteToAccountRate: "80" }).netPnl).toBe("1438");
  });

  it("rejects invalid quantity rather than silently coercing it", () => {
    expect(() => calculateLinearTradePnl({ ...base, quantity: "0" })).toThrow(/quantity/);
  });

  it("rejects negative costs", () => {
    expect(() => calculateLinearTradePnl({ ...base, entryFees: "-1" })).toThrow(/entryFees/);
  });
});