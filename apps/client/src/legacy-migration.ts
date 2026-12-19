import type { JournalTrade } from "./storage.types";

/**
 * Legacy journal rows predate workspace/account/instrument IDs. They remain
 * valid local records, but cannot be serialized to the cloud ledger until an
 * explicit mapping is supplied by the user.
 */
export type LegacyTradeMapping = {
  workspaceId: string;
  accountId: string;
  instrumentId: string;
};

export type LegacyTradeMigration =
  | { status: "unmapped"; tradeId: string; symbol: string; reason: string }
  | {
      status: "mapped";
      tradeId: string;
      workspaceId: string;
      accountId: string;
      instrumentId: string;
      side: "long" | "short";
      statusOnServer: "open" | "closed";
      openedAt: string;
      closedAt?: string;
      entryPrice: string;
      exitPrice?: string;
      quantity: string;
    };

const nonEmpty = (value: string | undefined): value is string =>
  typeof value === "string" && value.trim().length > 0;

/**
 * Pure, non-destructive assessment. This function never writes local storage,
 * invents contract multipliers/FX rates, or silently assigns cloud IDs.
 */
export function assessLegacyTrade(
  trade: JournalTrade,
  mapping?: LegacyTradeMapping
): LegacyTradeMigration {
  if (!mapping || !nonEmpty(mapping.workspaceId) ||
      !nonEmpty(mapping.accountId) || !nonEmpty(mapping.instrumentId)) {
    return {
      status: "unmapped",
      tradeId: trade.id,
      symbol: trade.symbol,
      reason: "Choose a workspace, trading account and instrument before cloud sync."
    };
  }

  return {
    status: "mapped",
    tradeId: trade.id,
    workspaceId: mapping.workspaceId,
    accountId: mapping.accountId,
    instrumentId: mapping.instrumentId,
    side: trade.side === "Long" ? "long" : "short",
    statusOnServer: trade.exit.trim() ? "closed" : "open",
    openedAt: trade.createdAt,
    ...(trade.exit.trim() ? { closedAt: trade.createdAt } : {}),
    entryPrice: trade.entry,
    ...(trade.exit.trim() ? { exitPrice: trade.exit } : {}),
    quantity: trade.quantity
  };
}
