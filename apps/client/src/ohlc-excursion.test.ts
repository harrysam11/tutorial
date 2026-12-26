import { describe, expect, it } from "vitest";
import { calculateOhlcExcursion } from "./ohlc-excursion";
import type { ReplayCandle } from "./chart-replay";

const candles: ReplayCandle[] = [
  { time: "2026-01-01T00:00:00Z", open: "100", high: "106", low: "98", close: "104" },
  { time: "2026-01-01T01:00:00Z", open: "104", high: "110", low: "96", close: "101" },
  { time: "2026-01-01T02:00:00Z", open: "101", high: "105", low: "99", close: "103" }
];

describe("OHLC excursion analysis", () => {
  it("calculates long MFE and MAE across complete aligned candles", () => {
    expect(calculateOhlcExcursion({ candles, side: "Long", entryPrice: "100", entryAt: "2026-01-01T00:00:00Z", exitAt: "2026-01-01T03:00:00Z", candleMinutes: 60 }))
      .toMatchObject({ candlesUsed: 3, maxFavorablePrice: "110", maxAdversePrice: "96", mfePercent: 10, maePercent: 4 });
  });
  it("reverses favorable/adverse extremes for shorts", () => {
    expect(calculateOhlcExcursion({ candles, side: "Short", entryPrice: "100", entryAt: "2026-01-01T00:00:00Z", exitAt: "2026-01-01T03:00:00Z", candleMinutes: 60 }))
      .toMatchObject({ maxFavorablePrice: "96", maxAdversePrice: "110", mfePercent: 4, maePercent: 10 });
  });
  it("rejects ambiguous timestamps, missing bars and interval mismatches", () => {
    expect(() => calculateOhlcExcursion({ candles, side: "Long", entryPrice: "100", entryAt: "2026-01-01T00:00:00", exitAt: "2026-01-01T03:00:00Z", candleMinutes: 60 })).toThrow(/UTC offset/);
    expect(() => calculateOhlcExcursion({ candles: candles.slice(0, 2), side: "Long", entryPrice: "100", entryAt: "2026-01-01T00:00:00Z", exitAt: "2026-01-01T03:00:00Z", candleMinutes: 60 })).toThrow(/final complete candle/);
    expect(() => calculateOhlcExcursion({ candles, side: "Long", entryPrice: "100", entryAt: "2026-01-01T00:00:00Z", exitAt: "2026-01-01T03:00:00Z", candleMinutes: 15 })).toThrow(/final complete candle/);
  });
  it("rejects unordered or duplicate candles", () => {
    expect(() => calculateOhlcExcursion({ candles: [...candles].reverse(), side: "Long", entryPrice: "100", entryAt: "2026-01-01T00:00:00Z", exitAt: "2026-01-01T03:00:00Z", candleMinutes: 60 })).toThrow(/strictly ordered/);
  });
});
