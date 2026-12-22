import { describe, expect, it } from "vitest";
import { calculateTaggedRPerformance } from "./tagged-r-performance";

describe("tagged R performance", () => {
  it("groups only verified R values by manually recorded setup and confluence", () => {
    const result = calculateTaggedRPerformance([
      { tradeId: "a", r: "2", setup: "FVG", confluences: ["Sweep", "BOS"] },
      { tradeId: "b", r: "-1", setup: "FVG", confluences: ["Sweep"] },
      { tradeId: "c", r: "1", setup: "Breaker", confluences: ["BOS"] },
      { tradeId: "d", r: "0" }
    ]);
    expect(result.setups.map(row => [row.label, row.trades, row.expectancyR])).toEqual([
      ["FVG", 2, "0.5"], ["Breaker", 1, "1"]
    ]);
    expect(result.confluences.map(row => [row.label, row.trades, row.expectancyR])).toEqual([
      ["BOS", 2, "1.5"], ["Sweep", 2, "0.5"]
    ]);
  });
  it("deduplicates repeated labels per trade and normalizes case/spacing", () => {
    const result = calculateTaggedRPerformance([
      { tradeId: "a", r: "1", setup: "  FVG ", confluences: ["Sweep", " sweep ", "SWEEP"] }
    ]);
    expect(result.setups[0]?.label).toBe("FVG");
    expect(result.confluences).toHaveLength(1);
    expect(result.confluences[0]?.trades).toBe(1);
  });
  it("rejects duplicate or empty trade IDs", () => {
    expect(() => calculateTaggedRPerformance([
      { tradeId: "a", r: "1" }, { tradeId: "a", r: "2" }
    ])).toThrow("unique");
  });
  it("does not create empty or unlabelled groups", () => {
    expect(calculateTaggedRPerformance([{ tradeId: "a", r: "1", setup: " ", confluences: [] }])).toEqual({
      setups: [], confluences: []
    });
  });
});
