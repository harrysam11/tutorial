import type { JournalStorage, JournalTrade, PendingChange } from "./storage.types";

const DATABASE_NAME = "samfxbook-local";
const DATABASE_VERSION = 1;
let databasePromise: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not provide IndexedDB. Use a supported browser with site storage enabled."));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("trades")) {
          const trades = db.createObjectStore("trades", { keyPath: "id" });
          trades.createIndex("createdAt", "createdAt");
        }
        if (!db.objectStoreNames.contains("outbox")) {
          const outbox = db.createObjectStore("outbox", { keyPath: "id" });
          outbox.createIndex("createdAt", "createdAt");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Unable to open local journal database."));
      request.onblocked = () => reject(new Error("Close other SamFXBook tabs to finish the local database upgrade."));
    });
  }
  return databasePromise;
}

export const loadTrades: JournalStorage["loadTrades"] = async () => {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("trades", "readonly");
    const request = transaction.objectStore("trades").getAll();
    request.onsuccess = () => {
      const rows = request.result as JournalTrade[];
      resolve(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    };
    request.onerror = () => reject(request.error ?? new Error("Unable to read local journal."));
  });
};

export const saveTrade: JournalStorage["saveTrade"] = async trade => {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(["trades", "outbox"], "readwrite");
    transaction.objectStore("trades").put(trade);
    const change: PendingChange = {
      id: "outbox-" + trade.id,
      entityId: trade.id,
      operation: "trade.upsert",
      payload: JSON.stringify(trade),
      createdAt: trade.createdAt
    };
    transaction.objectStore("outbox").put(change);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save journal entry."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Local journal save was rolled back."));
  });
};

export const getPendingChanges: JournalStorage["getPendingChanges"] = async (limit = 100) => {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("outbox", "readonly");
    const request = transaction.objectStore("outbox").getAll();
    request.onsuccess = () => {
      const rows = request.result as PendingChange[];
      resolve(rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, Math.max(1, Math.min(limit, 500))));
    };
    request.onerror = () => reject(request.error ?? new Error("Unable to read sync queue."));
  });
};

export const markChangesSynced: JournalStorage["markChangesSynced"] = async ids => {
  if (ids.length === 0) return;
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(["trades", "outbox"], "readwrite");
    const trades = transaction.objectStore("trades");
    const outbox = transaction.objectStore("outbox");
    for (const id of ids) {
      const request = outbox.get(id);
      request.onsuccess = () => {
        const change = request.result as PendingChange | undefined;
        if (change) {
          const tradeRequest = trades.get(change.entityId);
          tradeRequest.onsuccess = () => {
            const trade = tradeRequest.result as JournalTrade | undefined;
            if (trade) trades.put({ ...trade, syncState: "synced" });
          };
          outbox.delete(id);
        }
      };
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Unable to update sync state."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Sync-state update was rolled back."));
  });
};