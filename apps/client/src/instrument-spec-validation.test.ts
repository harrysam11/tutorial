import {describe,it,expect} from "vitest";
import {instrumentSpecKey,validateInstrumentSpec,validateInstrumentSpecs} from "./instrument-spec-validation";
const valid={symbol:"xauusd",contractMultiplier:"100",quoteCurrency:"usd",accountCurrency:"inr",quoteToAccountRate:"83.125",confirmedByUser:true,confirmationSource:"Official contract specification",confirmedAt:"2026-12-21T00:00:00.000Z"};
describe("confirmed instrument specifications",()=>{
 it("normalizes and validates explicit specifications",()=>{
  expect(validateInstrumentSpec(valid)).toMatchObject({symbol:"XAUUSD",quoteCurrency:"USD",accountCurrency:"INR"});
  expect(instrumentSpecKey(validateInstrumentSpec(valid))).toBe("XAUUSD::INR");
 });
 it("requires explicit confirmation, valid currencies and positive multiplier/FX",()=>{
  expect(()=>validateInstrumentSpec({...valid,confirmedByUser:false})).toThrow(/explicit user confirmation/);
  expect(()=>validateInstrumentSpec({...valid,quoteCurrency:"US"})).toThrow(/three-letter/);
  expect(()=>validateInstrumentSpec({...valid,contractMultiplier:"0"})).toThrow(/positive/);
  expect(()=>validateInstrumentSpec({...valid,quoteToAccountRate:"0"})).toThrow(/positive/);
 });
 it("requires a unit FX rate for same-currency conversion",()=>{
  expect(()=>validateInstrumentSpec({...valid,accountCurrency:"USD",quoteToAccountRate:"0.9"})).toThrow(/equal 1/);
 });
 it("rejects duplicate symbol and account-currency profiles",()=>{
  expect(()=>validateInstrumentSpecs([valid,{...valid,confirmationSource:"different source"}])).toThrow(/Duplicate/);
 });
});
