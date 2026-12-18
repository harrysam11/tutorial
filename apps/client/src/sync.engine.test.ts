import { describe, expect, it, vi } from "vitest";
import { syncPendingChanges, type SyncStorage, type SyncTransport } from "./sync.engine";
import type { PendingChange } from "./storage.types";

const batch: PendingChange[] = [
  { id: "event-1", entityId: "trade-1", operation: "trade.upsert", payload: "{}", createdAt: "2026-12-19T00:00:00.000Z" },
  { id: "event-2", entityId: "trade-2", operation: "trade.delete", payload: "{}", createdAt: "2026-12-19T00:00:01.000Z" }
];

function fakeStorage() {
  const acknowledged: string[][] = [];
  const storage: SyncStorage & { acknowledged: string[][] } = {
    acknowledged,
    getPendingChanges: vi.fn(async () => batch),
    markChangesSynced: vi.fn(async (ids: string[]) => { acknowledged.push(ids); })
  };
  return storage;
}

describe("offline sync acknowledgement", () => {
  it("removes only event IDs accepted by the server", async () => {
    const storage = fakeStorage();
    const transport: SyncTransport = {
      pushChanges: vi.fn(async () => ({
        acceptedEventIds: ["event-1"],
        conflicts: [{ eventId: "event-2", entityId: "trade-2", reason: "version_conflict", serverVersion: 3 }]
      }))
    };
    const result = await syncPendingChanges(storage, transport);
    expect(result.acknowledged).toBe(1);
    expect(result.remaining).toBe(1);
    expect(result.conflicts).toHaveLength(1);
    expect(storage.acknowledged).toEqual([["event-1"]]);
  });

  it("does not acknowledge anything when transport fails", async () => {
    const storage = fakeStorage();
    const transport: SyncTransport = { pushChanges: vi.fn(async () => { throw new Error("offline"); }) };
    await expect(syncPendingChanges(storage, transport)).rejects.toThrow("offline");
    expect(storage.acknowledged).toEqual([]);
  });

  it("rejects acknowledgements for unknown event IDs", async () => {
    const storage = fakeStorage();
    const transport: SyncTransport = {
      pushChanges: vi.fn(async () => ({ acceptedEventIds: ["not-in-batch"], conflicts: [] }))
    };
    await expect(syncPendingChanges(storage, transport)).rejects.toThrow("unknown or duplicate");
    expect(storage.acknowledged).toEqual([]);
  });
});
