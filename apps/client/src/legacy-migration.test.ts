import { describe, expect, it } from "vitest";
import { assessLegacyTrade } from "./legacy-migration";
import type { JournalTrade } from "./storage.types";

const trade: JournalTrade = {
  id: "legacy-1", symbol: "XAUUSD", side: "Long",
  entry: "2650.50", exit: "", quantity: "0.10",
  createdAt: "2026-12-18T10:00:00.000Z", syncState: "pending"
};

describe("legacy journal migration assessment", () => {
  it("keeps a legacy row unmapped until all cloud IDs are explicitly provided", () => {
    expect(assessLegacyTrade(trade)).toMatchObject({
      status: "unmapped", tradeId: "legacy-1", symbol: "XAUUSD"
    });
    expect(assessLegacyTrade(trade, {
      workspaceId: "workspace-1", accountId: "", instrumentId: "instrument-1"
    }).status).toBe("unmapped");
  });

  it("maps an open trade without inventing an exit price or contract metadata", () => {
    expect(assessLegacyTrade(trade, {
      workspaceId: "workspace-1", accountId: "account-1", instrumentId: "instrument-1"
    })).toEqual({
      status: "mapped", tradeId: "legacy-1", workspaceId: "workspace-1",
      accountId: "account-1", instrumentId: "instrument-1", side: "long",
      statusOnServer: "open", openedAt: trade.createdAt,
      entryPrice: "2650.50", quantity: "0.10"
    });
  });

  it("maps a closed trade while retaining the legacy record's available timestamps", () => {
    const closed = { ...trade, side: "Short" as const, exit: "2640.25" };
    expect(assessLegacyTrade(closed, {
      workspaceId: "workspace-1", accountId: "account-1", instrumentId: "instrument-1"
    })).toMatchObject({
      status: "mapped", side: "short", statusOnServer: "closed",
      openedAt: trade.createdAt, closedAt: trade.createdAt, exitPrice: "2640.25"
    });
  });
});
