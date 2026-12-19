import type { RemoteJournalTrade } from "./storage.types";

/**
 * Return a reason when a remote row cannot safely become a local journal trade.
 * Missing financial values are not coerced to strings or replaced with defaults.
 */
export function remoteTradeConflictReason(remote: RemoteJournalTrade): string | null {
  if (remote.deleted_at) return null;
  if (!remote.symbol.trim()) return "missing_instrument_symbol";
  if (remote.status === "cancelled") return "unsupported_cancelled_trade";
  if (remote.entry_price === null || !Number.isFinite(Number(remote.entry_price)) || Number(remote.entry_price) <= 0) {
    return "missing_or_invalid_entry_price";
  }
  if (remote.quantity === null || !Number.isFinite(Number(remote.quantity)) || Number(remote.quantity) <= 0) {
    return "missing_or_invalid_quantity";
  }
  if (remote.status === "closed" && (remote.exit_price === null || !Number.isFinite(Number(remote.exit_price)) || Number(remote.exit_price) <= 0)) {
    return "closed_trade_missing_or_invalid_exit_price";
  }
  return null;
}
