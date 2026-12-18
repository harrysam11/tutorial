import { describe, expect, it, vi } from "vitest";
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: async (length: number) => {
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
}));
import { createEncryptedBackup, openEncryptedBackup } from "./backup";
import type { JournalTrade } from "./storage.types";

const trades: JournalTrade[] = [{
  id: "trade-1", symbol: "XAUUSD", side: "Long", entry: "2650.50",
  exit: "2660.25", quantity: "0.10", createdAt: "2026-12-19T00:00:00.000Z",
  syncState: "pending"
}];

describe("encrypted local backups", () => {
  it("round trips trade data using a passphrase", async () => {
    const backup = await createEncryptedBackup(trades, "correct horse battery staple");
    const restored = await openEncryptedBackup(backup, "correct horse battery staple");
    expect(restored).toEqual(trades);
  });
  it("rejects a wrong passphrase", async () => {
    const backup = await createEncryptedBackup(trades, "correct horse battery staple");
    await expect(openEncryptedBackup(backup, "wrong passphrase")).rejects.toThrow("Could not decrypt");
  });
  it("rejects malformed backup data", async () => {
    await expect(openEncryptedBackup("{}", "anything")).rejects.toThrow("Unsupported or invalid backup");
  });
});