import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";

const harness = vi.hoisted(() => ({ db: null, raw: null, nextId: 1, asyncStorage: new Map() }));
vi.mock("expo-sqlite", () => ({ openDatabaseAsync: async () => harness.db }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async key => harness.asyncStorage.get(key) ?? null,
    setItem: async (key, value) => { harness.asyncStorage.set(key, value); }
  }
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "offline-test-" + harness.nextId++ }));

const trade = {
  id: "offline-native-trade", symbol: "EURUSD", side: "Long", entry: "1.1000",
  exit: "", quantity: "1", createdAt: "2026-12-24T00:00:00.000Z", syncState: "pending"
};
const execution = {
  id: "offline-native-execution", tradeId: trade.id, action: "open",
  occurredAt: "2026-12-24T00:01:00.000Z", quantity: "1", price: "1.1000",
  feeAmount: "0", feeCurrency: "USD", feeToAccountRate: null, source: "manual"
};

function createDatabase() {
  const raw = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const db = {
    execAsync: async sql => raw.exec(sql),
    getAllAsync: async (sql, ...args) => raw.prepare(sql).all(...args),
    getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args),
    runAsync: async (sql, ...args) => raw.prepare(sql).run(...args),
    withTransactionAsync: async callback => {
      raw.exec("BEGIN");
      try { await callback(); raw.exec("COMMIT"); }
      catch (error) { raw.exec("ROLLBACK"); throw error; }
    },
    withExclusiveTransactionAsync: async callback => {
      raw.exec("BEGIN IMMEDIATE");
      try { await callback(db); raw.exec("COMMIT"); }
      catch (error) { raw.exec("ROLLBACK"); throw error; }
    }
  };
  harness.db = db;
  harness.raw = raw;
}
async function loadStorage() {
  vi.resetModules();
  return import("./storage.native.ts");
}

describe("native SQLite offline persistence and reconnect queue", () => {
  beforeEach(() => {
    createDatabase();
    harness.nextId = 1;
    harness.asyncStorage = new Map([["samfxbook.instrument-specs.sqlite-migrated.v1", "1"]]);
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

    const result = await syncPendingChanges(storage, {
      pushChanges: async changes => ({ acceptedEventIds: changes.map(change => change.id), conflicts: [] })
    });
    expect(result).toMatchObject({ examined: 2, acknowledged: 2, remaining: 0 });
    expect(await storage.getPendingChanges()).toEqual([]);
    expect((await storage.loadTrades())[0].syncState).toBe("synced");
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
