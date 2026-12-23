import { beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";

const legacyStorage = vi.hoisted(() => ({ values: new Map() }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async key => legacyStorage.values.get(key) ?? null,
    setItem: async (key, value) => { legacyStorage.values.set(key, value); }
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
    legacyStorage.values = new Map([["samfxbook.instrument-specs.idb-migrated.v1", "1"]]);
  });


  it("migrates valid legacy AsyncStorage specifications into IndexedDB without deleting the legacy copy", async () => {
    legacyStorage.values.delete("samfxbook.instrument-specs.idb-migrated.v1");
    legacyStorage.values.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec]));
    const storage = await loadAdapter();

    expect(await storage.loadInstrumentSpecs()).toEqual([incomingSpec]);
    expect(legacyStorage.values.get("samfxbook.instrument-specs.v1")).toBe(JSON.stringify([incomingSpec]));
    expect(legacyStorage.values.get("samfxbook.instrument-specs.idb-migrated.v1")).toBe("1");
  });

  it("preserves a conflicting IndexedDB specification and leaves migration retryable", async () => {
    const conflicting = { ...incomingSpec, contractMultiplier: "999" };
    const open = indexedDB.open("samfxbook-local", 4);
    const db = await new Promise((resolve, reject) => {
      open.onupgradeneeded = () => {
        const s = open.result.createObjectStore("confirmedInstrumentSpecs", { keyPath: "key" });
        s.put({ key: "XAUUSD::INR", spec: conflicting });
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    db.close();
    legacyStorage.values.delete("samfxbook.instrument-specs.idb-migrated.v1");
    legacyStorage.values.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec]));
    const storage = await loadAdapter();

    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Legacy instrument specification conflicts");
    expect(legacyStorage.values.get("samfxbook.instrument-specs.v1")).toBe(JSON.stringify([incomingSpec]));
    expect(legacyStorage.values.has("samfxbook.instrument-specs.idb-migrated.v1")).toBe(false);
    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Legacy instrument specification conflicts");
  });

  it("rolls back earlier legacy inserts when a later IndexedDB spec conflicts", async () => {
    const conflicting = { ...existingSpec, contractMultiplier: "999" };
    const open = indexedDB.open("samfxbook-local", 4);
    const db = await new Promise((resolve, reject) => {
      open.onupgradeneeded = () => {
        const s = open.result.createObjectStore("confirmedInstrumentSpecs", { keyPath: "key" });
        s.put({ key: "GBPUSD::USD", spec: conflicting });
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    db.close();
    legacyStorage.values.delete("samfxbook.instrument-specs.idb-migrated.v1");
    legacyStorage.values.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec, existingSpec]));
    const storage = await loadAdapter();

    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Legacy instrument specification conflicts");
    const checkDb = await new Promise((resolve, reject) => {
      const request = indexedDB.open("samfxbook-local", 5);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const request = checkDb.transaction("confirmedInstrumentSpecs").objectStore("confirmedInstrumentSpecs").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    checkDb.close();
    expect(rows.map(row => row.key)).toEqual(["GBPUSD::USD"]);
    expect(rows[0].spec).toEqual(conflicting);
    expect(legacyStorage.values.has("samfxbook.instrument-specs.idb-migrated.v1")).toBe(false);
  });

  it("keeps corrupt legacy data intact and allows retry after the value is repaired", async () => {
    legacyStorage.values.delete("samfxbook.instrument-specs.idb-migrated.v1");
    const corrupt = "{not-json";
    legacyStorage.values.set("samfxbook.instrument-specs.v1", corrupt);
    const storage = await loadAdapter();

    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Saved instrument specifications are corrupted");
    expect(legacyStorage.values.get("samfxbook.instrument-specs.v1")).toBe(corrupt);
    expect(legacyStorage.values.has("samfxbook.instrument-specs.idb-migrated.v1")).toBe(false);

    legacyStorage.values.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec]));
    expect(await storage.loadInstrumentSpecs()).toEqual([incomingSpec]);
    expect(legacyStorage.values.get("samfxbook.instrument-specs.idb-migrated.v1")).toBe("1");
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

  it("replaces a stale delete event when restoring an identical existing execution", async () => {
    const storage = await loadAdapter();
    await storage.loadTrades();
    await seed(storage);
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("samfxbook-local", 5);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").put({
      id: "stale-existing-execution-delete", entityId: existingExecution.id,
      operation: "execution.delete", payload: JSON.stringify({ id: existingExecution.id, tradeId: existingExecution.tradeId }),
      createdAt: "2026-12-18T00:00:00.000Z"
    });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();

    const result = await storage.restoreBackupData([existingTrade], [existingExecution], []);

    expect(result).toEqual({ newTrades: 0, newExecutions: 0, identicalExecutions: 1, newInstrumentSpecs: 0 });
    const events = (await storage.getPendingChanges(500)).filter(event => event.entityId === existingExecution.id);
    expect(events).toHaveLength(1);
    expect(events[0].operation).toBe("execution.upsert");
  });

  it("commits trades, executions, specifications and outbox together", async () => {
    const storage = await loadAdapter();
    await storage.loadTrades();
    await seed(storage);

    const open = indexedDB.open("samfxbook-local", 5);
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const staleTx = db.transaction("outbox", "readwrite");
    staleTx.objectStore("outbox").put({
      id: "stale-execution-delete", entityId: incomingExecution.id,
      operation: "execution.delete", payload: JSON.stringify({ id: incomingExecution.id, tradeId: incomingExecution.tradeId }),
      createdAt: "2026-12-18T00:00:00.000Z"
    });
    await new Promise((resolve, reject) => {
      staleTx.oncomplete = resolve;
      staleTx.onerror = () => reject(staleTx.error);
      staleTx.onabort = () => reject(staleTx.error);
    });
    db.close();

    const result = await storage.restoreBackupData([incomingTrade], [incomingExecution], [incomingSpec]);

    expect(result).toEqual({ newTrades: 1, newExecutions: 1, identicalExecutions: 0, newInstrumentSpecs: 1 });
    const after = await snapshot(storage);
    expect(after.trades).toHaveLength(2);
    expect(after.executions).toHaveLength(2);
    expect(after.specs).toHaveLength(2);
    expect(after.outbox).toHaveLength(4);
    const executionEvents = after.outbox.filter(event => event.entityId === incomingExecution.id);
    expect(executionEvents).toHaveLength(1);
    expect(executionEvents[0].operation).toBe("execution.upsert");
  });
});
