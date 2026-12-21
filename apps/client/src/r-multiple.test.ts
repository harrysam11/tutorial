import { describe, expect, it } from "vitest";
import { averageRMultiple, calculateRMultiple } from "./r-multiple";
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
  it("calculates an exact average R", () => {
    expect(averageRMultiple(["2", "-0.5", "0"])).toBe("0.5");
    expect(averageRMultiple([])).toBeNull();
  });
});
