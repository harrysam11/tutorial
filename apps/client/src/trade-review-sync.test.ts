import {describe,it,expect} from "vitest";
import {reviewFieldsFromRemote,reviewMetadataForSync,validateReviewMetadata} from "./trade-review-sync";
import type {JournalTrade} from "./storage.types";
const base:JournalTrade={id:"t1",symbol:"XAUUSD",side:"Long",entry:"2000",exit:"2010",quantity:"1",createdAt:"2026-01-01T00:00:00Z",syncState:"pending"};
describe("trade review cloud metadata",()=>{
 it("serializes review fields without changing financial fields",()=>expect(reviewMetadataForSync({...base,setup:"OTE",confluences:["sweep","FVG"],emotion:"disciplined",notes:"Waited",lesson:"Avoid early entry"})).toEqual({setup:"OTE",confluences:["sweep","FVG"],emotion:"disciplined",notes:"Waited",lesson:"Avoid early entry"}));
 it("restores remote fields and handles legacy rows",()=>{expect(reviewFieldsFromRemote({setup:"OTE",confluences:["SMT"],emotion:"calm",notes:"note",lesson:"lesson"})).toEqual({setup:"OTE",confluences:["SMT"],emotion:"calm",notes:"note",lesson:"lesson"});expect(reviewFieldsFromRemote(null)).toEqual({});});
 it("rejects unsupported fields, emotions, limits and malformed confluences",()=>{expect(()=>validateReviewMetadata({unexpected:"x"})).toThrow(/unsupported field/);expect(()=>validateReviewMetadata({emotion:"rage"})).toThrow(/emotion/);expect(()=>validateReviewMetadata({setup:"x".repeat(81)})).toThrow(/setup/);expect(()=>validateReviewMetadata({confluences:Array(21).fill("FVG")})).toThrow(/confluences/);});
 it("rejects oversized metadata",()=>expect(()=>validateReviewMetadata({notes:"x".repeat(8192)})).toThrow(/too large/));
});
