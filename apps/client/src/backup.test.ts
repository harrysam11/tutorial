import { describe, expect, it, vi } from "vitest";
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: async (length: number) => {
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
}));
import { createEncryptedBackup, openEncryptedBackup } from "./backup";
import type { JournalTrade, TradeExecution } from "./storage.types";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";

const trades: JournalTrade[] = [{
  id: "trade-1", symbol: "XAUUSD", side: "Long", entry: "2650.50",
  exit: "2660.25", quantity: "0.10", createdAt: "2026-12-19T00:00:00.000Z",
  syncState: "pending", setup: "OTE continuation", confluences: ["Liquidity sweep", "CISD", "FVG"],
  emotion: "disciplined", notes: "Waited for confirmation.", lesson: "Keep the invalidation beyond the sweep.", disciplineScore: 4, ruleViolations: ["early entry"], maxFavorablePrice: "2665.00", maxAdversePrice: "2648.00", screenshots: [{ id: "shot-1", name: "chart.png", mimeType: "image/png", base64: "aGVsbG8=", addedAt: "2026-12-19T00:00:00.000Z" }]
}];
const instrumentSpecs: ConfirmedInstrumentSpec[] = [{symbol:"XAUUSD",contractMultiplier:"100",quoteCurrency:"USD",accountCurrency:"USD",quoteToAccountRate:"1",confirmedByUser:true,confirmationSource:"Official contract specification",confirmedAt:"2026-12-19T00:00:00.000Z"}];
const executions: TradeExecution[] = [{
  id: "exec-1", tradeId: "trade-1", action: "close",
  occurredAt: "2026-12-19T01:00:00.000Z", quantity: "0.05", price: "2655.25",
  feeAmount: "1.25", feeCurrency: "USD", feeToAccountRate: null, source: "manual"
}];

describe("encrypted local backups", () => {
  it("round trips trades and execution records using a passphrase", async () => {
    const backup = await createEncryptedBackup(trades, "correct horse battery staple", executions, instrumentSpecs);
    const restored = await openEncryptedBackup(backup, "correct horse battery staple");
    expect(restored).toEqual({ trades, executions, instrumentSpecs });
  });
  it("preserves a known actual close timestamp", async () => {
    const closedAt = "2026-12-20T14:35:00.000Z";
    const backup = await createEncryptedBackup([{ ...trades[0]!, closedAt }], "correct horse battery staple");
    const restored = await openEncryptedBackup(backup, "correct horse battery staple");
    expect(restored.trades[0]?.closedAt).toBe(closedAt);
  });
  it("round trips a backup without executions", async () => {
    const backup = await createEncryptedBackup(trades, "correct horse battery staple");
    const restored = await openEncryptedBackup(backup, "correct horse battery staple");
    expect(restored).toEqual({ trades, executions: [], instrumentSpecs: [] });
  });
  it("rejects a wrong passphrase", async () => {
    const backup = await createEncryptedBackup(trades, "correct horse battery staple", executions);
    await expect(openEncryptedBackup(backup, "wrong passphrase")).rejects.toThrow("Could not decrypt");
  });
  it("rejects tampered ciphertext", async () => {
    const backup = JSON.parse(await createEncryptedBackup(trades, "correct horse battery staple")) as { ciphertext: string };
    const last = backup.ciphertext.at(-1);
    backup.ciphertext = backup.ciphertext.slice(0, -1) + (last === "0" ? "1" : "0");
    await expect(openEncryptedBackup(JSON.stringify(backup), "correct horse battery staple")).rejects.toThrow("Could not decrypt");
  });
  it("rejects malformed backup data", async () => {
    await expect(openEncryptedBackup("{}", "anything")).rejects.toThrow("Unsupported or invalid backup");
  });
  it("rejects invalid trade data before exporting", async () => {
    const invalid: JournalTrade[] = trades.map(trade => ({ ...trade, quantity: "0" }));
    await expect(createEncryptedBackup(invalid, "correct horse battery staple")).rejects.toThrow("Invalid or duplicate trade data");
  });
  it("rejects orphaned execution records before exporting", async () => {
    const orphan = { ...executions[0]!, tradeId: "missing-trade" };
    await expect(createEncryptedBackup(trades, "correct horse battery staple", [orphan]))
      .rejects.toThrow("orphaned execution");
  });
  it("rejects duplicate trade IDs before exporting", async () => {
    const sample = trades[0]!;
    await expect(createEncryptedBackup([sample, { ...sample }], "correct horse battery staple"))
      .rejects.toThrow("Invalid or duplicate trade data");
  });
});

describe("encrypted psychology and excursion backup",()=>{
 it("round trips discipline, violations and observed excursion prices",async()=>{const backup=await createEncryptedBackup(trades,"correct horse battery staple");const restored=await openEncryptedBackup(backup,"correct horse battery staple");expect(restored.trades[0]).toMatchObject({disciplineScore:4,ruleViolations:["early entry"],maxFavorablePrice:"2665.00",maxAdversePrice:"2648.00",screenshots:[{id:"shot-1",name:"chart.png",mimeType:"image/png",base64:"aGVsbG8="}]});});
 it("rejects an out-of-range discipline score",async()=>{await expect(createEncryptedBackup([{...trades[0]!,disciplineScore:8}],"correct horse battery staple")).rejects.toThrow("Discipline score");});
});
describe("encrypted instrument specification backup",()=>{
 it("round trips confirmed instrument specifications",async()=>{
  const backup=await createEncryptedBackup(trades,"correct horse battery staple",executions,instrumentSpecs);
  const restored=await openEncryptedBackup(backup,"correct horse battery staple");
  expect(restored.instrumentSpecs).toEqual(instrumentSpecs);
 });
 it("rejects unconfirmed instrument specifications",async()=>{
  await expect(createEncryptedBackup(trades,"correct horse battery staple",[],[{...instrumentSpecs[0]!,confirmedByUser:false}]))
   .rejects.toThrow("explicit user confirmation");
 });
});

describe("encrypted import-source preservation",()=>{
 it("round trips source headers, cell values and the mapping used",async()=>{
  const imported:JournalTrade={...trades[0]!,importMetadata:{sourceFormat:"tsv",headers:["Symbol","Side","Entry","Qty","Comment"],rawRow:["XAUUSD","buy","2650.50","0.10","manual source"],mapping:{symbol:0,side:1,entry:2,exit:null,quantity:3,createdAt:null}}};
  const backup=await createEncryptedBackup([imported],"correct horse battery staple");
  const restored=await openEncryptedBackup(backup,"correct horse battery staple");
  expect(restored.trades[0]?.importMetadata).toEqual(imported.importMetadata);
 });
 it("round trips XLSX source file and worksheet metadata",async()=>{
  const imported:JournalTrade={...trades[0]!,importMetadata:{sourceFormat:"xlsx",headers:["Instrument","Side","Entry","Qty"],rawRow:["XAUUSD","buy","2650.50","0.10"],mapping:{symbol:0,side:1,entry:2,quantity:3},sourceFileName:"broker-export.xlsx",worksheetName:"Closed Trades"}};
  const backup=await createEncryptedBackup([imported],"correct horse battery staple");
  const restored=await openEncryptedBackup(backup,"correct horse battery staple");
  expect(restored.trades[0]?.importMetadata).toEqual(imported.importMetadata);
 });
 it("rejects malformed preserved import source data",async()=>{
  const imported:JournalTrade={...trades[0]!,importMetadata:{sourceFormat:"csv",headers:["Symbol"],rawRow:["XAUUSD","extra"],mapping:{symbol:0}}};
  await expect(createEncryptedBackup([imported],"correct horse battery staple")).rejects.toThrow("Invalid preserved import source data");
 });
});
