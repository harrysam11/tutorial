import { describe, expect, it } from "vitest";
import { calculateGrossTradePnl, calculateExecutionGrossTradePnl, sumGrossPnl, type ConfirmedInstrumentSpec } from "./financial-analytics";
import type { TradeExecution } from "./storage.types";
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

describe("execution-aware FIFO gross P&L", () => {
 const fill=(id:string,action:"open"|"close"|"adjustment",quantity:string,price:string,occurredAt:string):TradeExecution=>({
  id,tradeId:"trade-1",action,quantity,price,occurredAt,feeAmount:"0",feeCurrency:"USD",feeToAccountRate:null,source:"manual"
 });
 it("matches partial opening and closing fills FIFO with exact decimals",()=>{
  const rows=[
   fill("o1","open","1","1.1000","2026-12-21T10:00:00Z"),
   fill("o2","open","1","1.1020","2026-12-21T10:01:00Z"),
   fill("c1","close","1","1.1050","2026-12-21T10:02:00Z"),
   fill("c2","close","1","1.1040","2026-12-21T10:03:00Z")
  ];
  expect(calculateExecutionGrossTradePnl(trade(),rows,spec())).toMatchObject({
   quotePnl:"700",grossPnl:"700",method:"FIFO execution fills × contract multiplier × FX"
  });
 });
 it("handles short trades and account-currency conversion",()=>{
  const short=trade({side:"Short"});
  const rows=[fill("o","open","2","1.1050","2026-12-21T10:00:00Z"),fill("c","close","2","1.1000","2026-12-21T10:01:00Z")];
  expect(calculateExecutionGrossTradePnl(short,rows,spec({quoteToAccountRate:"83"})).grossPnl).toBe("83000");
 });
 it("rejects over-closes, unmatched opening lots and adjustments",()=>{
  expect(()=>calculateExecutionGrossTradePnl(trade(),[fill("c","close","1","1.1050","2026-12-21T10:00:00Z")],spec())).toThrow(/more quantity/);
  expect(()=>calculateExecutionGrossTradePnl(trade(),[fill("o","open","2","1.1","2026-12-21T10:00:00Z"),fill("c","close","1","1.105","2026-12-21T10:01:00Z")],spec())).toThrow(/incomplete/);
  expect(()=>calculateExecutionGrossTradePnl(trade(),[fill("o","open","1","1.1","2026-12-21T10:00:00Z"),fill("a","adjustment","1","1.1","2026-12-21T10:01:00Z")],spec())).toThrow(/adjustment rows/);
 });
 it("rejects execution quantities that disagree with the trade header",()=>{
  const rows=[fill("o","open","1","1.1","2026-12-21T10:00:00Z"),fill("c","close","1","1.105","2026-12-21T10:01:00Z")];
  expect(()=>calculateExecutionGrossTradePnl(trade(),rows,spec())).toThrow(/does not match the trade-header quantity/);
 });
 it("rejects duplicate execution IDs and falls back to trade-header P&L when no ledger rows exist",()=>{
  const open=fill("same","open","1","1.1","2026-12-21T10:00:00Z");
  expect(()=>calculateExecutionGrossTradePnl(trade(),[open,{...open}],spec())).toThrow(/duplicate execution IDs/);
  expect(calculateExecutionGrossTradePnl(trade(),[],spec()).grossPnl).toBe("1000");
 });
});
