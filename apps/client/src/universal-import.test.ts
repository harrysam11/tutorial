import {describe,it,expect} from "vitest";
import {analyzeTradeImport,mapImportedTrades,diagnoseImportedRows,removeDuplicateImportedTrades} from "./universal-import";

describe("universal import mapping",()=>{
 const ids=()=>{let n=0;return()=>String(++n);};
 it("suggests common aliases without guessing when multiple columns match",()=>{
  const a=analyzeTradeImport("Instrument,Direction,Open Price,Close Price,Volume,Open Time,Comment\nXAUUSD,buy,2000,2010,0.1,2026-01-02T10:00:00Z,note");
  expect(a.suggested).toMatchObject({symbol:0,side:1,entry:2,exit:3,quantity:4,createdAt:5});
  expect(a.headers[6]).toBe("Comment");
 });
 it("allows custom mapping, ignores unrelated columns and normalizes buy/sell",()=>{
  const a=analyzeTradeImport("Market,Position,Start,Finish,Size,Ref\nEURUSD,sell,1.2,1.1,2,abc");
  const result=mapImportedTrades(a,{symbol:0,side:1,entry:2,exit:3,quantity:4},ids(),()=>"2026-01-03T00:00:00Z");
  expect(result.trades[0]).toMatchObject({symbol:"EURUSD",side:"Short",entry:"1.2",exit:"1.1",quantity:"2"});
  expect(result.warnings.join(" ")).toContain("Ignored columns: Ref");
 });
 it("does not silently choose ambiguous columns or invalid dates",()=>{
  const a=analyzeTradeImport("Symbol,Pair,Side,Entry,Qty\nXAUUSD,XAUUSD,long,1,1");
  expect(a.ambiguous).toContain("symbol");
  expect(()=>mapImportedTrades(a,a.suggested,ids())).toThrow(/symbol/);
  const b=analyzeTradeImport("Symbol,Side,Entry,Qty,Date\nXAUUSD,long,1,1,03/04/26");
  expect(()=>mapImportedTrades(b,{symbol:0,side:1,entry:2,quantity:3,createdAt:4},ids())).toThrow(/unrecognized date/);
 });
 it("rejects malformed quoting and inconsistent row widths",()=>{
  expect(()=>analyzeTradeImport('Symbol,Side,Entry,Qty\n"XAUUSD,long,1,1')).toThrow(/Unclosed/);
  const a=analyzeTradeImport("Symbol,Side,Entry,Qty\nXAUUSD,long,1,1");
  expect(()=>mapImportedTrades({...a,rows:[["XAUUSD","long","1"]]},a.suggested,ids())).toThrow(/fields/);
 });
});

describe("import row diagnostics and duplicate reconciliation",()=>{
 const ids=()=>{let n=0;return()=>String(++n);};
 it("shows row-specific validation errors without losing valid row previews",()=>{
  const a=analyzeTradeImport("Symbol,Side,Entry,Qty\nXAUUSD,long,2000,1\nEURUSD,unknown,1.1,2");
  const result=diagnoseImportedRows(a,a.suggested,ids(),()=>"2026-02-01T00:00:00Z");
  expect(result.rows[0]?.trade?.symbol).toBe("XAUUSD");
  expect(result.rows[0]?.error).toBeNull();
  expect(result.rows[1]?.trade).toBeNull();
  expect(result.rows[1]?.error).toContain("invalid symbol, side");
 });
 it("removes exact duplicates against local data and within the import batch",()=>{
  const a=analyzeTradeImport("Symbol,Side,Entry,Exit,Qty,Date\nXAUUSD,long,2000,2010,1,2026-02-01T00:00:00Z\nXAUUSD,long,2000,2010,1,2026-02-01T00:00:00Z\nEURUSD,short,1.2,1.1,2,2026-02-02T00:00:00Z");
  const mapped=mapImportedTrades(a,a.suggested,ids());
  const result=removeDuplicateImportedTrades(mapped.trades,[mapped.trades[0]!]);
  expect(result.trades).toHaveLength(1);
  expect(result.duplicates).toBe(2);
 });
});

describe("CSV, TSV and semicolon import",()=>{
 const ids=()=>{let n=0;return()=>String(++n);};
 it("detects tab-separated cells copied from a spreadsheet and preserves source values",()=>{
  const a=analyzeTradeImport("Symbol\tSide\tEntry\tExit\tQty\tComment\nXAUUSD\tbuy\t2000\t2010\t1\tCopied from Excel");
  expect(a.delimiter).toBe("\t");
  const result=mapImportedTrades(a,a.suggested,ids(),()=>"2026-12-21T00:00:00Z");
  expect(result.trades[0]?.importMetadata).toMatchObject({sourceFormat:"tsv",headers:a.headers,rawRow:a.rows[0],mapping:{symbol:0,side:1,entry:2,exit:3,quantity:4,createdAt:null}});
 });
 it("preserves verified close timestamps and explicit initial risk fields",()=>{
  const a=analyzeTradeImport("Symbol,Side,Entry,Exit,Qty,Open Time,Close Time,Risk Amount,Risk Currency\nXAUUSD,long,2000,2010,1,2026-12-01T10:00:00Z,2026-12-01T11:00:00Z,25,USD");
  expect(a.suggested).toMatchObject({createdAt:5,closedAt:6,initialRiskAmount:7,initialRiskCurrency:8});
  const result=mapImportedTrades(a,a.suggested,ids());
  expect(result.trades[0]).toMatchObject({closedAt:"2026-12-01T11:00:00Z",initialRiskAmount:"25",initialRiskCurrency:"USD"});
 });
 it("rejects incomplete risk pairs and close timestamps on open trades",()=>{
  const a=analyzeTradeImport("Symbol,Side,Entry,Exit,Qty,Close Time,Risk Amount,Risk Currency\nXAUUSD,long,2000,,1,2026-12-01T11:00:00Z,25,USD");
  expect(()=>mapImportedTrades(a,a.suggested,ids())).toThrow(/close timestamp/);
  const b=analyzeTradeImport("Symbol,Side,Entry,Exit,Qty,Risk Amount\nXAUUSD,long,2000,2010,1,25");
  expect(()=>mapImportedTrades(b,b.suggested,ids())).toThrow(/risk amount\/currency/);
 });
 it("detects semicolon-delimited CSV without splitting quoted separators",()=>{
  const a=analyzeTradeImport('Symbol;Side;Entry;Qty;Comment\nEURUSD;sell;1.2;2;"fees; rollover"');
  expect(a.delimiter).toBe(";");
  expect(a.rows[0]?.[4]).toBe("fees; rollover");
 });
});
