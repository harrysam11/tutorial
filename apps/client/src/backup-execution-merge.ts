import type { TradeExecution } from "./storage.types";
import { validateTradeExecution } from "./execution-ledger";

const FIELDS = ["id","tradeId","action","occurredAt","quantity","price","feeAmount","feeCurrency","feeToAccountRate","source"] as const;

function sameExecution(a: TradeExecution, b: TradeExecution): boolean {
  return FIELDS.every(field => a[field] === b[field]);
}

/**
 * Preflight the complete execution restore before any local writes.
 * Identical IDs are idempotently skipped; reused IDs with different data fail closed.
 */
export function planBackupExecutionMerge(
  existing: TradeExecution[],
  incoming: TradeExecution[],
  availableTradeIds: ReadonlySet<string>
): { additions: TradeExecution[]; identical: number } {
  const existingById = new Map<string, TradeExecution>();
  for (const item of existing) {
    if (existingById.has(item.id)) throw new Error("Local journal contains duplicate execution IDs; restore was stopped.");
    existingById.set(item.id, item);
  }

  const incomingIds = new Set<string>();
  const additions: TradeExecution[] = [];
  let identical = 0;
  for (let index = 0; index < incoming.length; index++) {
    const item = incoming[index]!;
    try { validateTradeExecution(item); }
    catch (error) {
      throw new Error("Invalid backup execution at row " + (index + 1) + ": " +
        (error instanceof Error ? error.message : "validation failed"));
    }
    if (incomingIds.has(item.id)) throw new Error("Backup contains duplicate execution IDs; no entries were restored.");
    incomingIds.add(item.id);
    if (!availableTradeIds.has(item.tradeId)) {
      throw new Error("Backup execution " + item.id + " refers to a trade that is not available; restore was stopped.");
    }
    const local = existingById.get(item.id);
    if (local) {
      if (!sameExecution(local, item)) {
        throw new Error("Backup execution ID " + item.id + " conflicts with different local execution data. No backup entries were restored.");
      }
      identical++;
    } else {
      additions.push(item);
    }
  }
  return { additions, identical };
}
