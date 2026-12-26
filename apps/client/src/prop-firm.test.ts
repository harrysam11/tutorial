import { describe, expect, it } from "vitest";
import { calculatePropFirmRules } from "./prop-firm";

describe("calculatePropFirmRules", () => {
  const base = {
    initialBalance: "10000", dailyStartBalance: "10000", currentEquity: "9850",
    maxDailyLossPercent: "5", maxOverallLossPercent: "10", profitTargetPercent: "8"
  };
  it("calculates daily and overall headroom and target", () => {
    const result = calculatePropFirmRules(base);
    expect(result.dailyLossAmount).toBe("150.00");
    expect(result.dailyLossLimit).toBe("500.00");
    expect(result.dailyLossRemaining).toBe("350.00");
    expect(result.overallLossRemaining).toBe("850.00");
    expect(result.profitTargetRemaining).toBe("950.00");
    expect(result.dailyLimitReached).toBe(false);
    expect(result.overallLimitReached).toBe(false);
    expect(result.targetReached).toBe(false);
  });
  it("flags reached thresholds", () => {
    const result = calculatePropFirmRules({ ...base, currentEquity: "9000" });
    expect(result.dailyLimitReached).toBe(true);
    expect(result.overallLimitReached).toBe(true);
  });
  it("rejects invalid or impossible balance inputs", () => {
    expect(() => calculatePropFirmRules({ ...base, initialBalance: "0" })).toThrow();
    expect(() => calculatePropFirmRules({ ...base, currentEquity: "-1" })).toThrow();
    expect(() => calculatePropFirmRules({ ...base, maxDailyLossPercent: "101" })).toThrow();
  });
});
