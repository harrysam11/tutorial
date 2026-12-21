import { describe, expect, it } from "vitest";
import { calculateMonetaryPerformance } from "./monetary-performance";

describe("monetary performance metrics", () => {
  it("calculates profit factor, averages and expectancy using exact monetary sums", () => {
    const result = calculateMonetaryPerformance([
      { tradeId: "a", pnl: "100.10" },
      { tradeId: "b", pnl: "-50.05" },
      { tradeId: "c", pnl: "0" },
      { tradeId: "d", pnl: "25.20" }
    ]);
    expect(result).toEqual({
      trades: 4, wins: 2, losses: 1, breakeven: 1, winRatePercent: 50,
      grossProfit: "125.3", grossLoss: "50.05", netGrossPnl: "75.25",
      averageWin: "62.65", averageLoss: "-50.05",
      expectancyPerTrade: "18.8125", profitFactor: "2.50", profitFactorUnbounded: false
    });
  });
  it("preserves small decimal differences and negative expectancy", () => {
    const result = calculateMonetaryPerformance([
      { tradeId: "a", pnl: "-0.0000000000000000002" },
      { tradeId: "b", pnl: "0.0000000000000000001" }
    ]);
    expect(result.netGrossPnl).toBe("-0.0000000000000000001");
    expect(result.expectancyPerTrade).toBe("-0.00000000000000005");
    expect(result.profitFactor).toBe("0.50");
  });
  it("reports unbounded profit factor only when there are gains and no losses", () => {
    expect(calculateMonetaryPerformance([{ tradeId: "a", pnl: "10" }])).toMatchObject({
      profitFactor: null, profitFactorUnbounded: true
    });
    expect(calculateMonetaryPerformance([{ tradeId: "a", pnl: "0" }])).toMatchObject({
      profitFactor: null, profitFactorUnbounded: false
    });
  });
  it("rejects duplicate IDs and malformed amounts", () => {
    expect(() => calculateMonetaryPerformance([
      { tradeId: "a", pnl: "1" }, { tradeId: "a", pnl: "2" }
    ])).toThrow("unique");
    expect(() => calculateMonetaryPerformance([{ tradeId: "a", pnl: "1e3" }])).toThrow("signed plain decimal");
  });
  it("handles empty samples without inventing a win rate or expectancy", () => {
    expect(calculateMonetaryPerformance([])).toMatchObject({
      trades: 0, winRatePercent: null, expectancyPerTrade: null,
      grossProfit: "0", grossLoss: "0", netGrossPnl: "0", profitFactor: null
    });
  });
});
