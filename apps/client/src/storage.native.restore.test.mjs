import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";

const harness = vi.hoisted(() => ({ db: null, raw: null, failOn: null, nextId: 1, exclusiveCalls: 0, regularCalls: 0, asyncStorage: new Map() }));

vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: async () => harness.db
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async key => harness.asyncStorage.get(key) ?? null, setItem: async (key, value) => { harness.asyncStorage.set(key, value); } }
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "restore-test-" + harness.nextId++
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

function createHarness() {
  const raw = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  const db = {
    execAsync: async sql => raw.exec(sql),
    getAllAsync: async (sql, ...args) => raw.prepare(sql).all(...args),
    getFirstAsync: async (sql, ...args) => raw.prepare(sql).get(...args),
    runAsync: async (sql, ...args) => {
      if (harness.failOn && sql.startsWith(harness.failOn)) throw new Error("injected SQLite write failure");
      return raw.prepare(sql).run(...args);
    },
    withTransactionAsync: async callback => {
      harness.regularCalls++;
      raw.exec("BEGIN");
      try { await callback(); raw.exec("COMMIT"); }
      catch (error) { raw.exec("ROLLBACK"); throw error; }
    },
    withExclusiveTransactionAsync: async callback => {
      harness.exclusiveCalls++;
      raw.exec("BEGIN IMMEDIATE");
      try { await callback(db); raw.exec("COMMIT"); }
      catch (error) { raw.exec("ROLLBACK"); throw error; }
    }
  };
  harness.db = db;
  harness.raw = raw;
  return raw;
}

async function loadAdapter() {
  vi.resetModules();
  return import("./storage.native.ts");
}
function seed(raw) {
  raw.prepare("INSERT INTO journal_trades(id,payload,created_at,sync_state) VALUES(?,?,?,'pending')")
    .run(existingTrade.id, JSON.stringify(existingTrade), existingTrade.createdAt);
  raw.prepare("INSERT INTO trade_executions(id,trade_id,payload,occurred_at) VALUES(?,?,?,?)")
    .run(existingExecution.id, existingExecution.tradeId, JSON.stringify(existingExecution), existingExecution.occurredAt);
  raw.prepare("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,?,?,?)")
    .run("existing-outbox", existingTrade.id, "trade.upsert", JSON.stringify(existingTrade), "2026-12-18T10:00:00.000Z");
  raw.prepare("INSERT INTO confirmed_instrument_specs(spec_key,payload) VALUES(?,?)")
    .run("GBPUSD::USD", JSON.stringify(existingSpec));
}
function snapshot(raw) {
  const tables = ["journal_trades", "trade_executions", "sync_outbox", "confirmed_instrument_specs"];
  return Object.fromEntries(tables.map(table => [table, raw.prepare("SELECT * FROM " + table + " ORDER BY 1").all()]));
}

describe("native SQLite backup restore transaction", () => {
  beforeEach(() => {
    harness.db = null;
    harness.raw = null;
    harness.failOn = null;
    harness.nextId = 1;
    harness.exclusiveCalls = 0;
    harness.regularCalls = 0;
    harness.asyncStorage = new Map([["samfxbook.instrument-specs.sqlite-migrated.v1", "1"]]);
  });


  it("migrates valid legacy AsyncStorage specifications into SQLite without deleting the legacy copy", async () => {
    const raw = createHarness();
    harness.asyncStorage.delete("samfxbook.instrument-specs.sqlite-migrated.v1");
    harness.asyncStorage.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec]));
    const storage = await loadAdapter();

    expect(await storage.loadInstrumentSpecs()).toEqual([incomingSpec]);
    expect(harness.asyncStorage.get("samfxbook.instrument-specs.v1")).toBe(JSON.stringify([incomingSpec]));
    expect(harness.asyncStorage.get("samfxbook.instrument-specs.sqlite-migrated.v1")).toBe("1");
    expect(raw.prepare("SELECT COUNT(*) AS count FROM confirmed_instrument_specs").get().count).toBe(1);
  });

  it("preserves a conflicting SQLite specification and leaves migration retryable", async () => {
    const raw = createHarness();
    const conflicting = { ...incomingSpec, contractMultiplier: "999" };
    raw.exec("CREATE TABLE confirmed_instrument_specs (spec_key TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)");
    raw.prepare("INSERT INTO confirmed_instrument_specs(spec_key,payload) VALUES(?,?)")
      .run("XAUUSD::INR", JSON.stringify(conflicting));
    harness.asyncStorage.delete("samfxbook.instrument-specs.sqlite-migrated.v1");
    harness.asyncStorage.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec]));
    const storage = await loadAdapter();

    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Legacy instrument specification conflicts");
    expect(harness.asyncStorage.get("samfxbook.instrument-specs.v1")).toBe(JSON.stringify([incomingSpec]));
    expect(harness.asyncStorage.has("samfxbook.instrument-specs.sqlite-migrated.v1")).toBe(false);
    expect(raw.prepare("SELECT payload FROM confirmed_instrument_specs WHERE spec_key=?").get("XAUUSD::INR").payload)
      .toBe(JSON.stringify(conflicting));
  });

  it("rolls back earlier legacy inserts when a later SQLite spec conflicts", async () => {
    const raw = createHarness();
    const conflicting = { ...existingSpec, contractMultiplier: "999" };
    raw.exec("CREATE TABLE confirmed_instrument_specs (spec_key TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)");
    raw.prepare("INSERT INTO confirmed_instrument_specs(spec_key,payload) VALUES(?,?)")
      .run("GBPUSD::USD", JSON.stringify(conflicting));
    harness.asyncStorage.delete("samfxbook.instrument-specs.sqlite-migrated.v1");
    harness.asyncStorage.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec, existingSpec]));
    const storage = await loadAdapter();

    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Legacy instrument specification conflicts");
    expect(raw.prepare("SELECT COUNT(*) AS count FROM confirmed_instrument_specs WHERE spec_key=?").get("XAUUSD::INR").count).toBe(0);
    expect(raw.prepare("SELECT payload FROM confirmed_instrument_specs WHERE spec_key=?").get("GBPUSD::USD").payload)
      .toBe(JSON.stringify(conflicting));
    expect(harness.asyncStorage.has("samfxbook.instrument-specs.sqlite-migrated.v1")).toBe(false);
  });

  it("keeps corrupt legacy data intact and allows retry after the value is repaired", async () => {
    createHarness();
    const corrupt = "{not-json";
    harness.asyncStorage.delete("samfxbook.instrument-specs.sqlite-migrated.v1");
    harness.asyncStorage.set("samfxbook.instrument-specs.v1", corrupt);
    const storage = await loadAdapter();

    await expect(storage.loadInstrumentSpecs()).rejects.toThrow("Saved instrument specifications are corrupted");
    expect(harness.asyncStorage.get("samfxbook.instrument-specs.v1")).toBe(corrupt);
    expect(harness.asyncStorage.has("samfxbook.instrument-specs.sqlite-migrated.v1")).toBe(false);

    harness.asyncStorage.set("samfxbook.instrument-specs.v1", JSON.stringify([incomingSpec]));
    expect(await storage.loadInstrumentSpecs()).toEqual([incomingSpec]);
    expect(harness.asyncStorage.get("samfxbook.instrument-specs.sqlite-migrated.v1")).toBe("1");
  });

  it("rolls back trades, executions, specifications and outbox after a late write failure", async () => {
    const raw = createHarness();
    const storage = await loadAdapter();
    await storage.loadTrades(); // Initialize the adapter's actual schema.
    seed(raw);
    const before = snapshot(raw);
    harness.failOn = "INSERT INTO confirmed_instrument_specs";

    await expect(storage.restoreBackupData([incomingTrade], [incomingExecution], [incomingSpec]))
      .rejects.toThrow("injected SQLite write failure");

    expect(snapshot(raw)).toEqual(before);
    expect(harness.exclusiveCalls).toBe(1);
    expect(harness.regularCalls).toBe(0);
  });

  it("replaces a stale delete event when restoring an identical existing execution", async () => {
    const raw = createHarness();
    const storage = await loadAdapter();
    await storage.loadTrades();
    seed(raw);
    raw.prepare("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,?,?,?)")
      .run("stale-existing-execution-delete", existingExecution.id, "execution.delete",
        JSON.stringify({ id: existingExecution.id, tradeId: existingExecution.tradeId }), "2026-12-18T00:00:00.000Z");

    const result = await storage.restoreBackupData([existingTrade], [existingExecution], []);

    expect(result).toEqual({ newTrades: 0, newExecutions: 0, identicalExecutions: 1, newInstrumentSpecs: 0 });
    expect(raw.prepare("SELECT operation FROM sync_outbox WHERE entity_id=?").all(existingExecution.id))
      .toEqual([{ operation: "execution.upsert" }]);
  });

  it("commits the complete restore through the exclusive transaction connection", async () => {
    const raw = createHarness();
    const storage = await loadAdapter();
    await storage.loadTrades();
    seed(raw);
    raw.prepare("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,?,?,?)")
      .run("stale-execution-delete", incomingExecution.id, "execution.delete",
        JSON.stringify({ id: incomingExecution.id, tradeId: incomingExecution.tradeId }), "2026-12-18T00:00:00.000Z");

    const result = await storage.restoreBackupData([incomingTrade], [incomingExecution], [incomingSpec]);

    expect(result).toEqual({ newTrades: 1, newExecutions: 1, identicalExecutions: 0, newInstrumentSpecs: 1 });
    expect(raw.prepare("SELECT COUNT(*) AS count FROM journal_trades").get().count).toBe(2);
    expect(raw.prepare("SELECT COUNT(*) AS count FROM trade_executions").get().count).toBe(2);
    expect(raw.prepare("SELECT COUNT(*) AS count FROM confirmed_instrument_specs").get().count).toBe(2);
    expect(raw.prepare("SELECT COUNT(*) AS count FROM sync_outbox").get().count).toBe(3);
    const executionEvents = raw.prepare("SELECT operation FROM sync_outbox WHERE entity_id=?").all(incomingExecution.id);
    expect(executionEvents).toEqual([{ operation: "execution.upsert" }]);
    expect(harness.exclusiveCalls).toBe(1);
    expect(harness.regularCalls).toBe(0);
  });
});
