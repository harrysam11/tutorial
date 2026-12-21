import { describe, expect, it } from "vitest";
import { calculateGrossTradePnl, sumGrossPnl, type ConfirmedInstrumentSpec } from "./financial-analytics";
import type { JournalTrade } from "./storage.types";

const trade = (overrides: Partial<JournalTrade> = {}): JournalTrade => ({
  id: "trade-1", symbol: "EURUSD", side: "Long", entry: "1.1000", exit: "1.1050",
  quantity: "2", createdAt: "2026-12-21T00:00:00.000Z", syncState: "pending", ...overrides
});
const spec = (overrides: Partial<ConfirmedInstrumentSpec> = {}): ConfirmedInstrumentSpec => ({
  symbol: "EURUSD", contractMultiplier: "100000", quoteCurrency: "USD",
  accountCurrency: "USD", quoteToAccountRate: "1", confirmedByUser: true,
  confirmationSource: "User-confirmed instrument specification", confirmedAt: "2026-12-21T00:00:00.000Z",
  ...overrides
});

describe("explicit-spec gross P&L", () => {
  it("calculates a long position with exact decimal arithmetic", () => {
    expect(calculateGrossTradePnl(trade(), spec())).toMatchObject({
      grossPnl: "1000", quotePnl: "1000", accountCurrency: "USD", quoteCurrency: "USD"
    });
  });
  it("calculates short positions and negative outcomes exactly", () => {
    expect(calculateGrossTradePnl(
      trade({ side: "Short", entry: "2650.25", exit: "2649.75", quantity: "0.2", symbol: "XAUUSD" }),
      spec({ symbol: "XAUUSD", contractMultiplier: "100", quoteCurrency: "USD" })
    ).grossPnl).toBe("10");
    expect(calculateGrossTradePnl(
      trade({ side: "Long", entry: "2650.25", exit: "2649.75", quantity: "0.2", symbol: "XAUUSD" }),
      spec({ symbol: "XAUUSD", contractMultiplier: "100", quoteCurrency: "USD" })
    ).grossPnl).toBe("-10");
  });
  it("converts only with the explicitly supplied quote-to-account rate", () => {
    expect(calculateGrossTradePnl(trade(), spec({
      accountCurrency: "INR", quoteToAccountRate: "83.125"
    })).grossPnl).toBe("83062.5");
  });
  it("rejects an unconfirmed or mismatched specification", () => {
    expect(() => calculateGrossTradePnl(trade(), spec({ confirmedByUser: false }))).toThrow("Confirm");
    expect(() => calculateGrossTradePnl(trade(), spec({ symbol: "XAUUSD" }))).toThrow("does not match");
  });
  it("rejects missing FX, invalid currency and non-unit same-currency FX", () => {
    expect(() => calculateGrossTradePnl(trade(), spec({ quoteToAccountRate: "0" }))).toThrow("greater than zero");
    expect(() => calculateGrossTradePnl(trade(), spec({ accountCurrency: "US", quoteToAccountRate: "1" }))).toThrow("three-letter");
    expect(() => calculateGrossTradePnl(trade(), spec({ quoteToAccountRate: "0.9" }))).toThrow("exactly 1");
  });
  it("rejects open trades and malformed decimal inputs", () => {
    expect(() => calculateGrossTradePnl(trade({ exit: "" }), spec())).toThrow("Close the trade");
    expect(() => calculateGrossTradePnl(trade({ entry: "1e2" }), spec())).toThrow("plain decimal");
  });
  it("preserves precision beyond JavaScript floating point", () => {
    const result = calculateGrossTradePnl(
      trade({ entry: "1.0000000000000000001", exit: "1.0000000000000000002", quantity: "1" }),
      spec({ contractMultiplier: "1" })
    );
    expect(result.grossPnl).toBe("0.0000000000000000001");
  });
});

describe("gross P&L aggregation",()=>{
 it("sums positive and negative amounts exactly",()=>{
  expect(sumGrossPnl(["100.50","-25.25","0.75"])).toBe("76");
  expect(sumGrossPnl(["0.0000000000000000001","-0.0000000000000000002"])).toBe("-0.0000000000000000001");
 });
 it("rejects malformed signed values",()=>expect(()=>sumGrossPnl(["10","NaN"])).toThrow("signed plain decimal"));
});
