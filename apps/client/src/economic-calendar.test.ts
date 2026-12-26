import {describe,it,expect} from "vitest";
import {parseEconomicCalendarCsv,normalizeFmpEconomicEvents,correlateClosedTradesToEvents} from "./economic-calendar";
import type {JournalTrade} from "./storage.types";
const trade=(symbol:string,closedAt?:string):JournalTrade=>({id:symbol,symbol,side:"Long",entry:"1",exit:"2",quantity:"1",createdAt:"2026-12-26T10:00:00.000Z",...(closedAt?{closedAt}:{}),syncState:"pending"});
describe("economic calendar normalization",()=>{
 it("parses quoted CSV and maps country codes to currencies",()=>{
  const rows=parseEconomicCalendarCsv('date,country,event,impact,actual,estimate,previous\n"2026-12-26T10:00:00Z",US,"Core CPI, monthly",High,3.1,3.0,2.9');
  expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({currency:"USD",title:"Core CPI, monthly",impact:"high",source:"csv"});
 });
 it("rejects malformed dates and unclosed quotes",()=>{
  expect(()=>parseEconomicCalendarCsv('date,event,currency\nnot-a-date,CPI,USD')).toThrow();
  expect(()=>parseEconomicCalendarCsv('date,event,currency\n2026-12-26T10:00:00,CPI,USD')).toThrow();
  expect(()=>parseEconomicCalendarCsv('date,event,currency\n"2026-12-26,CPI,USD')).toThrow();
 });
 it("normalizes provider JSON and de-duplicates events",()=>{
  const rows=normalizeFmpEconomicEvents([{date:"2026-12-26T10:00:00Z",country:"US",currency:"USD",event:"CPI",impact:"High"},{date:"2026-12-26T10:00:00Z",country:"US",currency:"USD",event:"CPI",impact:"High"}]);
  expect(rows).toHaveLength(1);expect(rows[0]?.source).toBe("fmp");
 });
 it("correlates only matching-symbol closed trades near the event time",()=>{
  const event=normalizeFmpEconomicEvents([{date:"2026-12-26T10:00:00Z",currency:"USD",event:"CPI"}])[0]!;
  const rows=correlateClosedTradesToEvents([trade("XAUUSD","2026-12-26T10:30:00Z"),trade("EURUSD","2026-12-26T11:10:00Z"),trade("EURGBP","2026-12-26T10:15:00Z"),trade("USDJPY")],[event]);
  expect(rows[0]?.trades.map(x=>x.symbol)).toEqual(["XAUUSD"]);
 });
});
