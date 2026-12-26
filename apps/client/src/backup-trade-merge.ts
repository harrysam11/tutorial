import type { JournalTrade } from "./storage.types";

export type BackupTradeMerge = { trade: JournalTrade; changed: boolean };

/** Preserve local values while filling metadata absent from an otherwise identical backup trade. */
export function mergeBackupTrade(existing: JournalTrade, incoming: JournalTrade): BackupTradeMerge | null {
  const sameCore = existing.id === incoming.id && existing.symbol === incoming.symbol &&
    existing.side === incoming.side && existing.entry === incoming.entry &&
    existing.exit === incoming.exit && existing.quantity === incoming.quantity &&
    existing.createdAt === incoming.createdAt;
  if (!sameCore) return null;

  const merged: JournalTrade = { ...existing };
  let changed = false;
  const fill = <K extends keyof JournalTrade>(key: K) => {
    if (merged[key] === undefined && incoming[key] !== undefined) {
      (merged as JournalTrade)[key] = incoming[key] as never;
      changed = true;
    }
  };
  fill("closedAt");
  if (merged.initialRiskAmount === undefined && merged.initialRiskCurrency === undefined &&
      incoming.initialRiskAmount !== undefined && incoming.initialRiskCurrency !== undefined) {
    merged.initialRiskAmount = incoming.initialRiskAmount;
    merged.initialRiskCurrency = incoming.initialRiskCurrency;
    changed = true;
  }
  fill("setup");
  fill("confluences");
  fill("emotion");
  fill("notes");
  fill("lesson");
  fill("importMetadata");
  return { trade: changed ? { ...merged, syncState: "pending" } : existing, changed };
}
