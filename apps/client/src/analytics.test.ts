import { toggleConfluenceSelection } from "./ict-taxonomy";
import { describe, expect, it } from "vitest";
import { calculateJournalStats, calculateOutcomeBreakdowns, calculateSetupBreakdowns, calculateConfluenceBreakdowns, comparePositiveDecimals } from "./analytics";
import type { JournalTrade } from "./storage.types";

function trade(id: string, side: "Long" | "Short", entry: string, exit: string, symbol = "TEST"): JournalTrade {
  return { id, symbol, side, entry, exit, quantity: "1", createdAt: "2026-01-01T00:00:00.000Z", syncState: "pending" };
}

describe("exact decimal comparison", () => {
  it("compares decimal strings without floating point rounding", () => {
    expect(comparePositiveDecimals("1.0000000000000000001", "1.0000000000000000000")).toBe(1);
    expect(comparePositiveDecimals("0002.50", "2.5")).toBe(0);
    expect(comparePositiveDecimals("0.009", "0.01")).toBe(-1);
  });

  it("rejects zero values, including zero with leading or fractional zeroes", () => {
    expect(() => comparePositiveDecimals("0", "1")).toThrow("greater than zero");
    expect(() => comparePositiveDecimals("000.000", "1")).toThrow("greater than zero");
    expect(() => comparePositiveDecimals("1", "0.000")).toThrow("greater than zero");
  });

  it("rejects malformed, signed, and exponent-form values", () => {
    for (const value of ["", " ", "-1", "+1", "1e2", ".5", "1.", "NaN"]) {
      expect(() => comparePositiveDecimals(value, "1")).toThrow();
    }
  });
});

describe("calculateJournalStats", () => {
  it("counts long, short, breakeven and open entries without assuming money values", () => {
    const stats = calculateJournalStats([
      trade("1", "Long", "100", "110"),
      trade("2", "Short", "100", "90"),
      trade("3", "Long", "100", "100.0"),
      trade("4", "Short", "100", "")
    ]);
    expect(stats).toEqual({
      totalEntries: 4, openEntries: 1, closedEntries: 3, unclassifiedEntries: 0,
      wins: 2, losses: 0, breakeven: 1, winRate: 67
    });
  });

  it("does not mislabel malformed closed rows as open trades", () => {
    const stats = calculateJournalStats([
      trade("1", "Long", "10", ""),
      trade("2", "Long", "bad", "11")
    ]);
    expect(stats).toEqual({
      totalEntries: 2, openEntries: 1, closedEntries: 1, unclassifiedEntries: 1,
      wins: 0, losses: 0, breakeven: 0, winRate: null
    });
  });

  it("does not classify zero-price closed rows as wins or losses", () => {
    const stats = calculateJournalStats([
      trade("1", "Long", "0", "10"),
      trade("2", "Short", "10", "0.000")
    ]);
    expect(stats).toEqual({
      totalEntries: 2, openEntries: 0, closedEntries: 2, unclassifiedEntries: 2,
      wins: 0, losses: 0, breakeven: 0, winRate: null
    });
  });
});

describe("calculateOutcomeBreakdowns", () => {
  it("groups valid closed outcomes by normalized instrument and direction", () => {
    const result = calculateOutcomeBreakdowns([
      trade("1", "Long", "100", "110", "xauusd"),
      trade("2", "Short", "100", "110", "XAUUSD"),
      trade("3", "Short", "100", "90", "EURUSD"),
      trade("4", "Long", "100", "", "EURUSD"),
      trade("5", "Long", "bad", "120", "GBPUSD")
    ]);
    expect(result.byInstrument).toEqual([
      { label: "XAUUSD", trades: 2, wins: 1, losses: 1, breakeven: 0, winRate: 50 },
      { label: "EURUSD", trades: 1, wins: 1, losses: 0, breakeven: 0, winRate: 100 }
    ]);
    expect(result.byDirection).toEqual([
      { label: "Short", trades: 2, wins: 2, losses: 0, breakeven: 0, winRate: 100 },
      { label: "Long", trades: 1, wins: 1, losses: 0, breakeven: 0, winRate: 100 }
    ]);
  });

  it("returns empty groups when there are no valid closed trades", () => {
    expect(calculateOutcomeBreakdowns([trade("1", "Long", "1", "")])).toEqual({
      byInstrument: [], byDirection: []
    });
  });
});


describe("calculateSetupBreakdowns", () => {
  it("groups only valid closed outcomes by the recorded setup name", () => {
    const rows = [
      { ...trade("1", "Long", "100", "110"), setup: "OTE" },
      { ...trade("2", "Short", "100", "110"), setup: "OTE" },
      { ...trade("3", "Long", "100", "90"), setup: "Liquidity Sweep" },
      { ...trade("4", "Long", "100", ""), setup: "OTE" },
      { ...trade("5", "Long", "bad", "110"), setup: "OTE" },
      trade("6", "Long", "100", "120")
    ];
    expect(calculateSetupBreakdowns(rows)).toEqual([
      { label: "OTE", trades: 2, wins: 1, losses: 1, breakeven: 0, winRate: 50 },
      { label: "Liquidity Sweep", trades: 1, wins: 0, losses: 1, breakeven: 0, winRate: 0 }
    ]);
  });
  it("ignores missing setup labels and open trades", () => {
    expect(calculateSetupBreakdowns([trade("1", "Long", "1", "2")])).toEqual([]);
  });
});

describe("recorded ICT confluence analytics",()=>{
 it("counts each trade once per normalized tag and groups recorded labels",()=>{
  const rows=[
   {id:"1",symbol:"XAUUSD",side:"Long" as const,entry:"2000",exit:"2010",quantity:"1",createdAt:"2026-01-01",syncState:"pending" as const,confluences:["FVG","fvg","Liquidity sweep"]},
   {id:"2",symbol:"XAUUSD",side:"Short" as const,entry:"2000",exit:"2010",quantity:"1",createdAt:"2026-01-02",syncState:"pending" as const,confluences:["FVG"]}
  ];
  expect(calculateConfluenceBreakdowns(rows)).toMatchObject([
   {label:"FVG",trades:2,wins:1,losses:1},
   {label:"Liquidity sweep",trades:1,wins:1,losses:0}
  ]);
 });
});

describe("ICT confluence tag selection",()=>{
 it("toggles tags case-insensitively and enforces the 20-tag limit",()=>{
  expect(toggleConfluenceSelection(["FVG"],"fvg")).toEqual([]);
  expect(toggleConfluenceSelection(["FVG"],"SMT")).toEqual(["FVG","SMT"]);
  expect(toggleConfluenceSelection(Array.from({length:20},(_,i)=>"tag"+i),"new")).toHaveLength(20);
 });
});
