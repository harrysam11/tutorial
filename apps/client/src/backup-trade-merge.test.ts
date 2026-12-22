import { describe, expect, it } from "vitest";
import { mergeBackupTrade } from "./backup-trade-merge";
import type { JournalTrade } from "./storage.types";

const base: JournalTrade = { id:"t1",symbol:"XAUUSD",side:"Long",entry:"2650",exit:"2660",quantity:"0.1",createdAt:"2026-12-20T00:00:00.000Z",syncState:"synced" };

describe("backup trade merge", () => {
  it("fills missing risk, review, close-time and source metadata", () => {
    const incoming: JournalTrade = { ...base, closedAt:"2026-12-20T01:00:00.000Z", initialRiskAmount:"25", initialRiskCurrency:"USD", setup:"OTE", confluences:["Sweep","CISD"], emotion:"disciplined", notes:"Waited", lesson:"Be patient", importMetadata:{sourceFormat:"csv",headers:["Symbol"],rawRow:["XAUUSD"],mapping:{symbol:0}} };
    const result = mergeBackupTrade(base, incoming);
    expect(result?.changed).toBe(true);
    expect(result?.trade).toMatchObject({ closedAt:incoming.closedAt,initialRiskAmount:"25",initialRiskCurrency:"USD",setup:"OTE",confluences:["Sweep","CISD"],emotion:"disciplined",notes:"Waited",lesson:"Be patient",importMetadata:incoming.importMetadata,syncState:"pending" });
  });
  it("does not overwrite local metadata already present", () => {
    const local = { ...base, setup:"Local setup", notes:"Local notes", syncState:"synced" as const };
    const result = mergeBackupTrade(local, { ...base, setup:"Backup setup", notes:"Backup notes" });
    expect(result).toEqual({ trade:local, changed:false });
  });
  it("does not merge a different trade that reuses the same ID", () => {
    expect(mergeBackupTrade(base, { ...base, entry:"999" })).toBeNull();
  });
  it("does not restore only half of an initial-risk pair", () => {
    const result = mergeBackupTrade(base, { ...base, initialRiskAmount:"20" });
    expect(result?.changed).toBe(false);
    expect(result?.trade.initialRiskAmount).toBeUndefined();
  });
});
