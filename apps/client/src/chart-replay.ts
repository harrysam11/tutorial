export type ReplayCandle = { time: string; open: string; high: string; low: string; close: string };
const numeric = /^(?:0|[1-9]\\d*)(?:\\.\\d+)?$/;

export function parseReplayCandles(source: string): ReplayCandle[] {
  if (source.length > 5_000_000) throw new Error("Replay data is too large (maximum 5 MB).");
  const lines = source.replace(/^\\uFEFF/, "").split(/\\r?\\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error("Paste a CSV header and at least one OHLC candle.");
  const headers = lines[0]!.split(",").map(value => value.trim().toLowerCase());
  const index = (names: string[]) => headers.findIndex(value => names.includes(value));
  const columns = {
    time: index(["time", "timestamp", "date", "datetime"]),
    open: index(["open", "o"]), high: index(["high", "h"]),
    low: index(["low", "l"]), close: index(["close", "c"])
  };
  if (Object.values(columns).some(value => value < 0)) throw new Error("CSV needs time/date, open, high, low and close columns.");
  if (lines.length > 20_001) throw new Error("Replay is limited to 20,000 candles per paste.");
  const result: ReplayCandle[] = [];
  for (let row = 1; row < lines.length; row++) {
    const cells = lines[row]!.split(",").map(value => value.trim());
    const time = cells[columns.time] ?? "";
    const values = [cells[columns.open] ?? "", cells[columns.high] ?? "", cells[columns.low] ?? "", cells[columns.close] ?? ""];
    if (!time || values.some(value => !numeric.test(value))) throw new Error("Invalid timestamp or OHLC number on CSV row " + (row + 1) + ".");
    const [open, high, low, close] = values.map(Number);
    if (![open, high, low, close].every(Number.isFinite) || high! < Math.max(open!, close!, low!) || low! > Math.min(open!, close!, high!)) {
      throw new Error("OHLC range is inconsistent on CSV row " + (row + 1) + ".");
    }
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) throw new Error("Invalid timestamp on CSV row " + (row + 1) + ".");
    result.push({ time, open: values[0]!, high: values[1]!, low: values[2]!, close: values[3]! });
  }
  return result;
}
