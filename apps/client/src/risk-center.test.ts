import {describe,it,expect} from "vitest";
import {calculateDailyLossStatus,calculatePositionSize} from "./risk-center";
describe("risk center position sizing",()=>{
 it("calculates max risk and quantity using exact decimal inputs",()=>{
  expect(calculatePositionSize({equity:"10000",riskPercent:"0.25",entry:"2000",stop:"1995",valuePerPriceUnit:"1",side:"Long"})).toMatchObject({riskAmount:"25",stopDistance:"5",riskPerUnit:"5",quantity:"5"});
 });
 it("handles shorts and rounds quantity down so risk is not exceeded",()=>{
  expect(calculatePositionSize({equity:"10000",riskPercent:"1",entry:"100",stop:"100.1",valuePerPriceUnit:"3",side:"Short"}).quantity).toBe("333.33333333");
 });
 it("rejects wrong-side stops and unknown or invalid inputs",()=>{
  expect(()=>calculatePositionSize({equity:"10000",riskPercent:"1",entry:"100",stop:"101",valuePerPriceUnit:"1",side:"Long"})).toThrow(/below entry/);
  expect(()=>calculatePositionSize({equity:"10000",riskPercent:"101",entry:"100",stop:"99",valuePerPriceUnit:"1",side:"Long"})).toThrow(/exceed/);
  expect(()=>calculatePositionSize({equity:"10000",riskPercent:"1",entry:"100",stop:"100",valuePerPriceUnit:"1",side:"Long"})).toThrow(/below entry/);
  expect(()=>calculatePositionSize({equity:"10000",riskPercent:"1",entry:"100",stop:"99",valuePerPriceUnit:"0",side:"Long"})).toThrow(/greater than zero/);
 });
 it("keeps daily loss percentage accurate for very large decimal balances",()=>{
  expect(calculateDailyLossStatus("9".repeat(63),"1"+"0".repeat(63)).usedPercent).toBe(90);
 });
 it("tracks daily loss without mixing currency conversions",()=>{
  expect(calculateDailyLossStatus("25","100")).toEqual({remaining:"75",usedPercent:25,limitReached:false});
  expect(calculateDailyLossStatus("100","100")).toEqual({remaining:"0",usedPercent:100,limitReached:true});
  expect(calculateDailyLossStatus("120","100").limitReached).toBe(true);
 });
});
