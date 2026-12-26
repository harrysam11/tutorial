import { describe, expect, it } from "vitest";
import { calculateEquityCurve } from "./equity-curve";
describe("realized equity curve",()=>{
 it("orders by actual close time and calculates peak-to-trough drawdown",()=>{
  const result=calculateEquityCurve([
   {tradeId:"c",closedAt:"2026-12-03T10:00:00.000Z",pnl:"-50"},
   {tradeId:"a",closedAt:"2026-12-01T10:00:00.000Z",pnl:"100"},
   {tradeId:"b",closedAt:"2026-12-02T10:00:00.000Z",pnl:"-80"}
  ],"1000");
  expect(result.points.map(x=>x.tradeId)).toEqual(["a","b","c"]);
  expect(result.endingBalance).toBe("970");
  expect(result.netPnl).toBe("-30");
  expect(result.maxDrawdown).toBe("130");
  expect(result.maxDrawdownPercent).toBe("11.82");
 });
 it("uses deterministic ID ordering for equal close timestamps",()=>{
  const at="2026-12-01T10:00:00.000Z";
  const result=calculateEquityCurve([{tradeId:"b",closedAt:at,pnl:"-5"},{tradeId:"a",closedAt:at,pnl:"10"}],"100");
  expect(result.points.map(x=>x.tradeId)).toEqual(["a","b"]);
 });
 it("keeps exact decimal arithmetic",()=>{
  const result=calculateEquityCurve([{tradeId:"a",closedAt:"2026-12-01T10:00:00.000Z",pnl:"0.0000000000000000001"}],"1");
  expect(result.endingBalance).toBe("1.0000000000000000001");
 });
 it("rejects missing close timestamps, duplicate IDs and malformed amounts",()=>{
  expect(()=>calculateEquityCurve([{tradeId:"a",closedAt:"",pnl:"1"}],"100")).toThrow("actual close timestamp");
  expect(()=>calculateEquityCurve([{tradeId:"a",closedAt:"2026-12-01T00:00:00.000Z",pnl:"1"},{tradeId:"a",closedAt:"2026-12-02T00:00:00.000Z",pnl:"2"}],"100")).toThrow("unique");
  expect(()=>calculateEquityCurve([{tradeId:"a",closedAt:"2026-12-01T00:00:00.000Z",pnl:"NaN"}],"100")).toThrow("plain decimal");
 });
 it("reports no percentage drawdown when the peak equity is zero",()=>{
  const result=calculateEquityCurve([{tradeId:"a",closedAt:"2026-12-01T00:00:00.000Z",pnl:"-10"}],"0");
  expect(result.maxDrawdown).toBe("10");
  expect(result.points[0]?.drawdownPercent).toBeNull();
 });
});
