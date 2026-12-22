import type { JournalTrade } from "./storage.types";
import { mergeBackupTrade } from "./backup-trade-merge";

/**
 * Validate the complete trade portion of a backup before restore performs any writes.
 * Duplicate IDs are rejected even when the duplicate payloads appear identical: a
 * backup must have one canonical record per trade ID.
 */
export function planBackupTradeMerge(
  existing: JournalTrade[],
  incoming: JournalTrade[]
): { availableTradeIds: ReadonlySet<string>; newTrades: number; identicalOrMetadataMerges: number } {
  const localById = new Map<string, JournalTrade>();
  for (const trade of existing) {
    if (localById.has(trade.id)) {
      throw new Error("Local journal contains duplicate trade IDs; restore was stopped.");
    }
    localById.set(trade.id, trade);
  }

  const incomingIds = new Set<string>();
  let newTrades = 0;
  let identicalOrMetadataMerges = 0;
  for (const trade of incoming) {
    if (incomingIds.has(trade.id)) {
      throw new Error("Backup contains duplicate trade IDs; no entries were restored.");
    }
    incomingIds.add(trade.id);
    const local = localById.get(trade.id);
    if (local) {
      if (!mergeBackupTrade(local, trade)) {
        throw new Error("Backup contains an ID that conflicts with a different local trade. No backup entries were restored.");
      }
      identicalOrMetadataMerges++;
    } else {
      localById.set(trade.id, trade);
      newTrades++;
    }
  }

  return { availableTradeIds: new Set(localById.keys()), newTrades, identicalOrMetadataMerges };
}
