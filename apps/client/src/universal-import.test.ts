import {describe,it,expect} from "vitest";
import {analyzeTradeImport,mapImportedTrades} from "./universal-import";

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
