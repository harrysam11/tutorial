import { beforeEach, describe, expect, it, vi } from "vitest";

const { getLegacyTradeMappings, saveLegacyTradeMapping, rpc } = vi.hoisted(() => ({
  getLegacyTradeMappings: vi.fn(),
  saveLegacyTradeMapping: vi.fn(),
  rpc: vi.fn()
}));

vi.mock("./storage", () => ({
  getLegacyTradeMappings,
  saveLegacyTradeMapping
}));

vi.mock("./supabase", () => ({
  getSupabase: () => ({ rpc })
}));

import { createSupabaseTransport } from "./sync.supabase";

const workspaceId = "a2000000-0000-4000-8000-000000000001";
const tradeId = "a3000000-0000-4000-8000-000000000001";
const accountId = "a4000000-0000-4000-8000-000000000001";
const instrumentId = "a5000000-0000-4000-8000-000000000001";
const eventOne = "b1000000-0000-4000-8000-000000000001";
const eventTwo = "b2000000-0000-4000-8000-000000000002";

function trade(entry: string) {
  return {
    id: tradeId,
    symbol: "EURUSD",
    side: "Long" as const,
    entry,
    exit: "",
    quantity: "1",
    createdAt: "2026-12-24T00:00:00.000Z",
    syncState: "pending" as const
  };
}

describe("Supabase sync batch version tracking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLegacyTradeMappings.mockResolvedValue([{
      tradeId, workspaceId, accountId, instrumentId, updatedAt: "2026-12-24T00:00:00.000Z", serverVersion: 0
    }]);
    saveLegacyTradeMapping.mockResolvedValue(undefined);
    rpc
      .mockResolvedValueOnce({
        data: { event_id: eventOne, status: "accepted", entity_id: tradeId, version: 1 },
        error: null
      })
      .mockResolvedValueOnce({
        data: { event_id: eventTwo, status: "accepted", entity_id: tradeId, version: 2 },
        error: null
      });
  });

  it("uses each accepted version for the next queued update to the same trade", async () => {
    const result = await createSupabaseTransport(workspaceId).pushChanges([
      { id: eventOne, entityId: tradeId, operation: "trade.upsert", payload: JSON.stringify(trade("1.1000")), createdAt: "2026-12-24T00:00:01.000Z" },
      { id: eventTwo, entityId: tradeId, operation: "trade.upsert", payload: JSON.stringify(trade("1.1010")), createdAt: "2026-12-24T00:00:02.000Z" }
    ]);

    expect(result.acceptedEventIds).toEqual([eventOne, eventTwo]);
    expect(result.conflicts).toEqual([]);
    expect(rpc.mock.calls.map(([, args]) => args.p_event.expected_version)).toEqual([0, 1]);
    expect(saveLegacyTradeMapping.mock.calls.map(([mapping]) => mapping.serverVersion)).toEqual([1, 2]);
  });
});
