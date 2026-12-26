import type { ReplayCandle } from "./chart-replay";
import type { Side } from "./storage.types";

export type OhlcExcursionResult = {
  candlesUsed: number;
  maxFavorablePrice: string;
  maxAdversePrice: string;
  mfePercent: number;
  maePercent: number;
};

const EXPLICIT_TIMEZONE = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?(?:Z|[+-]\\d{2}:\\d{2})$/;

function timestamp(value: string, label: string): number {
  if (!EXPLICIT_TIMEZONE.test(value)) throw new Error(label + " must be an ISO timestamp with Z or an explicit UTC offset.");
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error(label + " is not a valid timestamp.");
  return parsed;
}

/**
 * Calculates bar-level excursions only when the user supplies exact bar-boundary
 * entry/exit times and the CSV covers that entire interval without gaps.
 * OHLC cannot reveal the order of high/low inside a bar.
 */
export function calculateOhlcExcursion(input: {
  candles: ReplayCandle[];
  side: Side;
  entryPrice: string;
  entryAt: string;
  exitAt: string;
  candleMinutes: number;
}): OhlcExcursionResult {
  const entryPrice = Number(input.entryPrice);
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) throw new Error("Trade entry price must be a positive number.");
  if (!Number.isInteger(input.candleMinutes) || input.candleMinutes < 1 || input.candleMinutes > 1440) {
    throw new Error("Candle interval must be a whole number of minutes between 1 and 1440.");
  }
  const entryAt = timestamp(input.entryAt, "Entry time");
  const exitAt = timestamp(input.exitAt, "Exit time");
  if (exitAt <= entryAt) throw new Error("Exit time must be later than entry time.");

  const intervalMs = input.candleMinutes * 60_000;
  const parsed = input.candles.map(candle => {
    const time = timestamp(candle.time, "Candle time");
    const open = Number(candle.open), high = Number(candle.high), low = Number(candle.low), close = Number(candle.close);
    if (![open, high, low, close].every(value => Number.isFinite(value) && value > 0) ||
        high < Math.max(open, low, close) || low > Math.min(open, high, close)) {
      throw new Error("CSV contains an invalid positive OHLC candle.");
    }
    return { time, high, low };
  });
  for (let index = 1; index < parsed.length; index++) {
    if (parsed[index]!.time <= parsed[index - 1]!.time) throw new Error("Candles must be strictly ordered by timestamp with no duplicates.");
  }

  const window = parsed.filter(candle => candle.time >= entryAt && candle.time < exitAt);
  if (!window.length || window[0]!.time !== entryAt) throw new Error("CSV must contain a candle starting exactly at the supplied entry time.");
  if (window[window.length - 1]!.time + intervalMs !== exitAt) throw new Error("CSV must contain a final complete candle ending exactly at the supplied exit time.");
  for (let index = 1; index < window.length; index++) {
    if (window[index]!.time - window[index - 1]!.time !== intervalMs) {
      throw new Error("OHLC data has a gap or interval mismatch inside the trade window. Import a complete, consistent candle series.");
    }
  }

  const highs = window.map(candle => candle.high);
  const lows = window.map(candle => candle.low);
  const maxFavorable = input.side === "Long" ? Math.max(...highs) : Math.min(...lows);
  const maxAdverse = input.side === "Long" ? Math.min(...lows) : Math.max(...highs);
  const mfe = input.side === "Long" ? (maxFavorable - entryPrice) / entryPrice : (entryPrice - maxFavorable) / entryPrice;
  const mae = input.side === "Long" ? (entryPrice - maxAdverse) / entryPrice : (maxAdverse - entryPrice) / entryPrice;
  return {
    candlesUsed: window.length,
    maxFavorablePrice: String(maxFavorable),
    maxAdversePrice: String(maxAdverse),
    mfePercent: Math.max(0, mfe * 100),
    maePercent: Math.max(0, mae * 100)
  };
}
