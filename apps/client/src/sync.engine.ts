import type { PendingChange } from "./storage.types";

export type SyncConflict = {
  eventId: string;
  entityId: string;
  reason: string;
  serverVersion?: number;
};

export type SyncTransportResult = {
  acceptedEventIds: string[];
  conflicts: SyncConflict[];
};

export type SyncStorage = {
  getPendingChanges(limit?: number): Promise<PendingChange[]>;
  markChangesSynced(ids: string[]): Promise<void>;
};

export type SyncTransport = {
  pushChanges(changes: PendingChange[]): Promise<SyncTransportResult>;
};

export type SyncRunResult = {
  examined: number;
  acknowledged: number;
  conflicts: SyncConflict[];
  remaining: number;
};

/**
 * Acknowledges only exact immutable outbox event IDs returned by the server.
 * Any network error or malformed response leaves local queue records untouched.
 */
export async function syncPendingChanges(
  storage: SyncStorage,
  transport: SyncTransport,
  limit = 100
): Promise<SyncRunResult> {
  const batch = await storage.getPendingChanges(limit);
  if (batch.length === 0) return { examined: 0, acknowledged: 0, conflicts: [], remaining: 0 };

  const knownIds = new Set(batch.map(change => change.id));
  if (knownIds.size !== batch.length) throw new Error("Local sync queue contains duplicate event IDs.");

  const response = await transport.pushChanges(batch);
  if (!response || !Array.isArray(response.acceptedEventIds) || !Array.isArray(response.conflicts)) {
    throw new Error("Sync server returned an invalid acknowledgement.");
  }

  const accepted = new Set<string>();
  for (const id of response.acceptedEventIds) {
    if (!knownIds.has(id) || accepted.has(id)) throw new Error("Sync server acknowledged an unknown or duplicate event.");
    accepted.add(id);
  }

  const conflicts = response.conflicts;
  for (const conflict of conflicts) {
    if (!knownIds.has(conflict.eventId) || accepted.has(conflict.eventId)) {
      throw new Error("Sync server returned a conflict for an unknown or acknowledged event.");
    }
  }

  const acceptedIds = [...accepted];
  await storage.markChangesSynced(acceptedIds);
  return {
    examined: batch.length,
    acknowledged: acceptedIds.length,
    conflicts,
    remaining: batch.length - acceptedIds.length
  };
}
