import { beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async key => key === "samfxbook.instrument-specs.idb-migrated.v1" ? "1" : null,
    setItem: async () => undefined
  }
}));

const existingTrade = {
  id: "existing-trade", symbol: "GBPUSD", side: "Long", entry: "1.2500",
  exit: "1.2600", quantity: "0.10", createdAt: "2026-12-18T10:00:00.000Z",
  syncState: "pending"
};
const incomingTrade = {
  id: "backup-trade", symbol: "XAUUSD", side: "Long", entry: "2650.50",
  exit: "2660.25", quantity: "0.10", createdAt: "2026-12-19T00:00:00.000Z",
  syncState: "pending"
};
const existingExecution = {
  id: "existing-exec", tradeId: "existing-trade", action: "close",
  occurredAt: "2026-12-18T11:00:00.000Z", quantity: "0.10", price: "1.2600",
  feeAmount: "0", feeCurrency: "USD", feeToAccountRate: null, source: "manual"
};
const incomingExecution = {
  id: "backup-exec", tradeId: "backup-trade", action: "close",
  occurredAt: "2026-12-19T01:00:00.000Z", quantity: "0.05", price: "2655.25",
  feeAmount: "1.25", feeCurrency: "USD", feeToAccountRate: null, source: "manual"
};
const existingSpec = {
  symbol: "GBPUSD", contractMultiplier: "100000", quoteCurrency: "USD",
  accountCurrency: "USD", quoteToAccountRate: "1", confirmedByUser: true,
  confirmationSource: "Existing verified contract", confirmedAt: "2026-12-18T00:00:00.000Z"
};
const incomingSpec = {
  symbol: "XAUUSD", contractMultiplier: "100", quoteCurrency: "USD",
  accountCurrency: "INR", quoteToAccountRate: "83.1", confirmedByUser: true,
  confirmationSource: "Backup verified contract", confirmedAt: "2026-12-19T00:00:00.000Z"
};

async function loadAdapter() {
  vi.resetModules();
  return import("./storage.web.ts");
}
async function seed(storage) {
  await storage.saveTrade(existingTrade);
  await storage.saveExecution(existingExecution);
  await storage.saveInstrumentSpec(existingSpec);
}
async function snapshot(storage) {
  return {
    trades: await storage.loadTrades(),
    executions: await storage.loadExecutions(),
    specs: await storage.loadInstrumentSpecs(),
    outbox: await storage.getPendingChanges(500)
  };
}

describe("web IndexedDB backup restore transaction", () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it("rolls back trades, executions, specifications and outbox after a late write failure", async () => {
    const storage = await loadAdapter();
    await storage.loadTrades(); // Initialize the adapter's actual IndexedDB schema.
    await seed(storage);
    const before = await snapshot(storage);

    const prototype = globalThis.IDBObjectStore.prototype;
    const originalAdd = prototype.add;
    prototype.add = function(value, ...args) {
      if (this.name === "confirmedInstrumentSpecs" && value?.key === "XAUUSD::INR") {
        throw new Error("injected IndexedDB write failure");
      }
      return originalAdd.call(this, value, ...args);
    };

    try {
      await expect(storage.restoreBackupData([incomingTrade], [incomingExecution], [incomingSpec]))
        .rejects.toThrow("injected IndexedDB write failure");
    } finally {
      prototype.add = originalAdd;
    }

    expect(await snapshot(storage)).toEqual(before);
  });

  it("commits trades, executions, specifications and outbox together", async () => {
    const storage = await loadAdapter();
    await storage.loadTrades();
    await seed(storage);

    const result = await storage.restoreBackupData([incomingTrade], [incomingExecution], [incomingSpec]);

    expect(result).toEqual({ newTrades: 1, newExecutions: 1, identicalExecutions: 0, newInstrumentSpecs: 1 });
    const after = await snapshot(storage);
    expect(after.trades).toHaveLength(2);
    expect(after.executions).toHaveLength(2);
    expect(after.specs).toHaveLength(2);
    expect(after.outbox).toHaveLength(4);
  });
});
