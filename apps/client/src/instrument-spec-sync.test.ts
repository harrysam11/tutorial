import { describe, expect, it } from "vitest";
import { mergeConfirmedInstrumentSpecs } from "./instrument-spec-sync";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";

const spec=(overrides:Partial<ConfirmedInstrumentSpec>={}):ConfirmedInstrumentSpec=>({
 symbol:"XAUUSD",contractMultiplier:"100",quoteCurrency:"USD",accountCurrency:"INR",
 quoteToAccountRate:"83.25",confirmedByUser:true,confirmationSource:"Official broker contract specification",
 confirmedAt:"2026-12-20T00:00:00.000Z",...overrides
});

describe("workspace instrument profile merge",()=>{
 it("adds new currency profiles and is idempotent",()=>{
  const usd=spec({accountCurrency:"USD",quoteToAccountRate:"1"});
  const inr=spec();
  expect(mergeConfirmedInstrumentSpecs([usd],[inr,usd])).toEqual([inr,usd].sort((a,b)=>(a.symbol+"::"+a.accountCurrency).localeCompare(b.symbol+"::"+b.accountCurrency)));
 });
 it("rejects a different confirmation for an existing symbol and account currency",()=>{
  expect(()=>mergeConfirmedInstrumentSpecs([spec()],[spec({contractMultiplier:"10"})]))
   .toThrow(/Conflicting confirmed instrument profile/);
 });
 it("rejects unconfirmed or malformed profiles",()=>{
  expect(()=>mergeConfirmedInstrumentSpecs([],[spec({confirmedByUser:false})])).toThrow(/explicit user confirmation/);
  expect(()=>mergeConfirmedInstrumentSpecs([],[spec({quoteCurrency:"US"})])).toThrow(/three-letter/);
 });
});
