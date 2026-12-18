import * as SQLite from "expo-sqlite";
import type { JournalStorage, JournalTrade, PendingChange } from "./storage.types";

const DATABASE_NAME = "samfxbook-local.db";
let databasePromise: ReturnType<typeof SQLite.openDatabaseAsync> | undefined;

async function database() {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async db => {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS journal_trades (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL,
          sync_state TEXT NOT NULL CHECK(sync_state IN ('pending','synced'))
        );
        CREATE INDEX IF NOT EXISTS journal_trades_created_at
          ON journal_trades(created_at DESC);
        CREATE TABLE IF NOT EXISTS sync_outbox (
          id TEXT PRIMARY KEY NOT NULL,
          entity_id TEXT NOT NULL,
          operation TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sync_outbox_created_at
          ON sync_outbox(created_at ASC);
      `);
      return db;
    });
  }
  return databasePromise;
}

export const loadTrades: JournalStorage["loadTrades"] = async () => {
  const db = await database();
  const rows = await db.getAllAsync<{ payload: string }>(
    "SELECT payload FROM journal_trades ORDER BY created_at DESC"
  );
  return rows.map(row => JSON.parse(row.payload) as JournalTrade);
};

export const saveTrade: JournalStorage["saveTrade"] = async trade => {
  const db = await database();
  const payload = JSON.stringify(trade);
  const outboxId = "outbox-" + trade.id;
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT INTO journal_trades (id, payload, created_at, sync_state) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, created_at=excluded.created_at, sync_state=excluded.sync_state",
      trade.id, payload, trade.createdAt, trade.syncState
    );
    await db.runAsync(
      "INSERT INTO sync_outbox (id, entity_id, operation, payload, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, created_at=excluded.created_at",
      outboxId, trade.id, "trade.upsert", payload, trade.createdAt
    );
  });
};

export const getPendingChanges: JournalStorage["getPendingChanges"] = async (limit = 100) => {
  const db = await database();
  return db.getAllAsync<PendingChange>(
    "SELECT id, entity_id AS entityId, operation, payload, created_at AS createdAt FROM sync_outbox ORDER BY created_at ASC LIMIT ?",
    Math.max(1, Math.min(limit, 500))
  );
};

export const markChangesSynced: JournalStorage["markChangesSynced"] = async ids => {
  if (ids.length === 0) return;
  const db = await database();
  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      const row = await db.getFirstAsync<{ entity_id: string }>(
        "SELECT entity_id FROM sync_outbox WHERE id = ?", id
      );
      if (row) {
        await db.runAsync("UPDATE journal_trades SET sync_state = 'synced' WHERE id = ?", row.entity_id);
        await db.runAsync("DELETE FROM sync_outbox WHERE id = ?", id);
      }
    }
  });
};