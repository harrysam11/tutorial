import { describe, expect, it } from "vitest";
import { parseReplayCandles } from "./chart-replay";

describe("parseReplayCandles", () => {
  it("parses valid OHLC rows and flexible headers", () => {
    const rows = parseReplayCandles("DateTime,O,H,L,C\n2026-01-01T00:00:00Z,10,12,9,11\n2026-01-01T01:00:00Z,11,13,10,12");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.open).toBe("10");
  });
  it("rejects missing columns, invalid dates and inconsistent ranges", () => {
    expect(() => parseReplayCandles("time,open,close\n2026-01-01,1,2")).toThrow();
    expect(() => parseReplayCandles("time,open,high,low,close\nno-date,1,2,0,1")).toThrow();
    expect(() => parseReplayCandles("time,open,high,low,close\n2026-01-01,1,0,0,1")).toThrow();
  });
  it("enforces size and row limits", () => {
    expect(() => parseReplayCandles("time,open,high,low,close\n" + "x".repeat(5_000_001))).toThrow();
  });
});
