import { describe, expect, it } from "vitest";
import type { RemoteJournalTrade } from "./storage.types";
import { remoteTradeConflictReason } from "./remote-trade-validation";

const row: RemoteJournalTrade = {
  id: "legacy-1", symbol: "EURUSD", workspace_id: "workspace", account_id: "account",
  instrument_id: "instrument", side: "long", status: "open", opened_at: "2026-01-01T00:00:00Z",
  closed_at: null, entry_price: "1.0825", exit_price: null, quantity: "0.5",
  version: 1, deleted_at: null
};

describe("remote trade merge validation", () => {
  it("accepts complete open trades", () => {
    expect(remoteTradeConflictReason(row)).toBeNull();
  });
  it("holds rows with missing entry price", () => {
    expect(remoteTradeConflictReason({ ...row, entry_price: null })).toBe("missing_or_invalid_entry_price");
  });
  it("holds rows with missing quantity", () => {
    expect(remoteTradeConflictReason({ ...row, quantity: null })).toBe("missing_or_invalid_quantity");
  });
  it("holds closed rows without an exit price", () => {
    expect(remoteTradeConflictReason({ ...row, status: "closed" })).toBe("closed_trade_missing_or_invalid_exit_price");
  });
  it("holds cancelled rows and rows without an instrument symbol", () => {
    expect(remoteTradeConflictReason({ ...row, status: "cancelled" })).toBe("unsupported_cancelled_trade");
    expect(remoteTradeConflictReason({ ...row, symbol: "" })).toBe("missing_instrument_symbol");
  });
  it("allows deletion tombstones without requiring financial values", () => {
    expect(remoteTradeConflictReason({ ...row, deleted_at: "2026-12-19T00:00:00Z", entry_price: null, quantity: null, symbol: "" })).toBeNull();
  });
  it("rejects non-positive or non-finite financial values", () => {
    expect(remoteTradeConflictReason({ ...row, entry_price: "0" })).toBe("missing_or_invalid_entry_price");
    expect(remoteTradeConflictReason({ ...row, quantity: "NaN" })).toBe("missing_or_invalid_quantity");
  });
});
