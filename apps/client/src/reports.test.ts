import {describe,it,expect} from "vitest";
import {buildMonthlyJournalSummary,buildTradesCsv} from "./reports";
import type {JournalTrade} from "./storage.types";
const trade:JournalTrade={id:"t1",symbol:"XAUUSD",side:"Long",entry:"2000",exit:"2010",quantity:"1",createdAt:"2026-12-03T10:00:00Z",syncState:"pending",notes:'Waited, then "entered"',confluences:["FVG","SMT"]};
describe("journal reports",()=>{
 it("exports CSV with escaped review text and stable columns",()=>{
  const csv=buildTradesCsv([trade]);expect(csv.split("\r\n")[0]).toContain("closedAt,initialRiskAmount,initialRiskCurrency,setup,confluences,emotion,notes,lesson");
  expect(csv).toContain('"Waited, then ""entered"""');expect(csv).toContain("FVG | SMT");
  expect(csv).toContain(",2026-12-03T10:00:00Z,,");
 });
 it("protects spreadsheet formula cells and enforces export size",()=>{
  const formulaSafe=buildTradesCsv([{...trade,notes:'=HYPERLINK("https://bad.example")'}]);
  expect(formulaSafe).toContain("'=HYPERLINK");
  expect(()=>buildTradesCsv(Array.from({length:20000},(_,i)=>({...trade,id:String(i),notes:"x".repeat(150)})))).toThrow(/2 MB/);
 });
 it("builds monthly count-based reports and rejects invalid month keys",()=>{
  const report=buildMonthlyJournalSummary([trade],"2026-12");
  expect(report).toContain("Entries: 1");expect(report).toContain("Price-direction win rate: 100%");
  expect(()=>buildMonthlyJournalSummary([trade],"Dec 2026")).toThrow(/YYYY-MM/);
  expect(buildMonthlyJournalSummary([trade],"2026-11")).toContain("Entries: 0");
 });
});
