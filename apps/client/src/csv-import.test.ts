import { describe, expect, it } from "vitest";
import { parseTradeCsv } from "./csv-import";

describe("parseTradeCsv", () => {
  const ids = () => {
    let next = 0;
    return () => String(++next);
  };

  it("imports the documented headers and normalizes symbols and sides", () => {
    const result = parseTradeCsv(
      "symbol,side,entry,exit,quantity,createdAt\nxauusd,LONG,2000,2010,0.1,2026-01-02T10:00:00.000Z\nEURUSD,short,1.2,,2,",
      ids(), () => "2026-01-03T00:00:00.000Z"
    );
    expect(result).toEqual([
      { id: "trade-1", symbol: "XAUUSD", side: "Long", entry: "2000", exit: "2010", quantity: "0.1", createdAt: "2026-01-02T10:00:00.000Z", syncState: "pending" },
      { id: "trade-2", symbol: "EURUSD", side: "Short", entry: "1.2", exit: "", quantity: "2", createdAt: "2026-01-03T00:00:00.000Z", syncState: "pending" }
    ]);
  });

  it("supports quoted CSV fields", () => {
    const result = parseTradeCsv('symbol,side,entry,exit,quantity\n"XAU USD",long,1,2,1', ids());
    expect(result[0]?.symbol).toBe("XAU USD");
  });

  it("rejects malformed rows instead of silently importing partial data", () => {
    expect(() => parseTradeCsv("symbol,side,entry,exit,quantity\nXAUUSD,long,0,2,1", ids())).toThrow(/row 2/i);
    expect(() => parseTradeCsv("symbol,side,entry,exit,quantity\nXAUUSD,long,1,2", ids())).toThrow(/fields/i);
  });

  it("accepts a UTF-8 BOM and rejects invalid quote placement", () => {
    const result = parseTradeCsv("\uFEFFsymbol,side,entry,exit,quantity\\nXAUUSD,long,1,2,1", ids());
    expect(result).toHaveLength(1);
    expect(() => parseTradeCsv('symbol,side,entry,exit,quantity\\n"XAUUSD"x,long,1,2,1', ids())).toThrow(/after a closing quote/i);
    expect(() => parseTradeCsv('symbol,side,entry,exit,quantity\\nXAU"USD,long,1,2,1', ids())).toThrow(/quote in an invalid position/i);
  });

  it("rejects missing columns, duplicate headers and unclosed quotes", () => {
    expect(() => parseTradeCsv("symbol,side,entry\nXAUUSD,long,1", ids())).toThrow(/missing/i);
    expect(() => parseTradeCsv("symbol,side,entry,exit,quantity,quantity\nXAUUSD,long,1,2,1,1", ids())).toThrow(/duplicate/i);
    expect(() => parseTradeCsv('symbol,side,entry,exit,quantity\n"XAUUSD,long,1,2,1', ids())).toThrow(/unclosed/i);
  });
});
