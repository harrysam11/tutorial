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

const trade = {
  id: "offline-trade", symbol: "EURUSD", side: "Long", entry: "1.1000",
  exit: "", quantity: "1", createdAt: "2026-12-24T00:00:00.000Z", syncState: "pending"
};
const execution = {
  id: "offline-execution", tradeId: trade.id, action: "open",
  occurredAt: "2026-12-24T00:01:00.000Z", quantity: "1", price: "1.1000",
  feeAmount: "0", feeCurrency: "USD", feeToAccountRate: null, source: "manual"
};
async function loadStorage() {
  vi.resetModules();
  return import("./storage.web.ts");
}

describe("web offline persistence and reconnect queue", () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    legacyStorage.values = new Map([["samfxbook.instrument-specs.idb-migrated.v1", "1"]]);
  });

  it("persists local edits across adapter restart, retains events after network failure, and syncs only acknowledged events", async () => {
    let storage = await loadStorage();
    await storage.saveTrade(trade);
    await storage.saveExecution(execution);
    await storage.saveTrade({ ...trade, entry: "1.1010" });

    const queuedBeforeRestart = await storage.getPendingChanges();
    expect(queuedBeforeRestart).toHaveLength(2);
    expect(queuedBeforeRestart.filter(event => event.entityId === trade.id)).toHaveLength(1);
    expect(JSON.parse(queuedBeforeRestart.find(event => event.entityId === trade.id).payload).entry).toBe("1.1010");

    storage = await loadStorage();
    expect((await storage.loadTrades()).map(row => row.id)).toEqual([trade.id]);
    expect((await storage.loadExecutions()).map(row => row.id)).toEqual([execution.id]);
    const { syncPendingChanges } = await import("./sync.engine");

    await expect(syncPendingChanges(storage, {
      pushChanges: async () => { throw new Error("network unavailable"); }
    })).rejects.toThrow("network unavailable");
    expect(await storage.getPendingChanges()).toEqual(queuedBeforeRestart);

    const retryBatch = await storage.getPendingChanges();
    const result = await syncPendingChanges(storage, {
      pushChanges: async changes => ({ acceptedEventIds: changes.map(change => change.id), conflicts: [] })
    });
    expect(result).toMatchObject({ examined: 2, acknowledged: 2, remaining: 0 });
    expect(await storage.getPendingChanges()).toEqual([]);
    expect((await storage.loadTrades())[0].syncState).toBe("synced");
    expect(retryBatch).toHaveLength(2);
  });

  it("keeps a parent deletion tombstone while offline and removes child execution data", async () => {
    const storage = await loadStorage();
    await storage.saveTrade(trade);
    await storage.saveExecution(execution);
    await storage.deleteTrade(trade.id);

    expect(await storage.loadTrades()).toEqual([]);
    expect(await storage.loadExecutions()).toEqual([]);
    const pending = await storage.getPendingChanges();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ entityId: trade.id, operation: "trade.delete" });

    const { syncPendingChanges } = await import("./sync.engine");
    await expect(syncPendingChanges(storage, {
      pushChanges: async () => { throw new Error("offline"); }
    })).rejects.toThrow("offline");
    expect((await storage.getPendingChanges())[0].operation).toBe("trade.delete");

    await syncPendingChanges(storage, {
      pushChanges: async changes => ({ acceptedEventIds: changes.map(change => change.id), conflicts: [] })
    });
    expect(await storage.getPendingChanges()).toEqual([]);
  });
});
