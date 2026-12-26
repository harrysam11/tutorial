import { describe, expect, it } from "vitest";
import { averageRMultiple, calculateRMultiple, calculateRPerformance } from "./r-multiple";
describe("R-multiple analytics", () => {
  it("calculates positive, negative and breakeven R exactly", () => {
    expect(calculateRMultiple("200", "100")).toBe("2");
    expect(calculateRMultiple("-50", "100")).toBe("-0.5");
    expect(calculateRMultiple("0", "100")).toBe("0");
  });
  it("preserves small decimal ratios and rounds to four places", () => {
    expect(calculateRMultiple("0.0000000000000000003", "0.0000000000000000002")).toBe("1.5");
    expect(calculateRMultiple("1", "3")).toBe("0.3333");
  });
  it("rejects zero, negative and malformed initial risk", () => {
    expect(() => calculateRMultiple("10", "0")).toThrow("greater than zero");
    expect(() => calculateRMultiple("10", "-1")).toThrow("non-negative");
    expect(() => calculateRMultiple("10", "1e2")).toThrow("plain decimal");
  });
  it("calculates exact average R", () => {
    expect(averageRMultiple(["2", "-0.5", "0"])).toBe("0.5");
    expect(averageRMultiple([])).toBeNull();
  });
  it("summarizes expectancy, win rate, average wins/losses and profit factor", () => {
    expect(calculateRPerformance(["2", "-0.5", "0", "1.5"])).toEqual({
      trades: 4, wins: 2, losses: 1, breakeven: 1,
      winRatePercent: "50", expectancyR: "0.75",
      averageWinR: "1.75", averageLossR: "-0.5",
      profitFactor: "7", profitFactorUnbounded: false
    });
  });
  it("does not invent a profit factor when there are no losses", () => {
    expect(calculateRPerformance(["1", "0"])).toMatchObject({
      profitFactor: null, profitFactorUnbounded: true, winRatePercent: "50"
    });
    expect(calculateRPerformance(["0", "0"])).toMatchObject({
      profitFactor: null, profitFactorUnbounded: false, expectancyR: "0"
    });
  });
  it("rejects malformed R values and excessive precision", () => {
    expect(() => calculateRPerformance(["1.00001"])).toThrow("four decimal");
  });
});
