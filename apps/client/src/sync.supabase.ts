import type { SyncTransport, SyncTransportResult } from "./sync.engine";
import type { JournalTrade, LegacyTradeMapping, PendingChange } from "./storage.types";
import { getLegacyTradeMappings, saveLegacyTradeMapping } from "./storage";
import { getSupabase } from "./supabase";

type RpcResult = {
  event_id: string;
  status: "accepted" | "conflict";
  entity_id: string;
  version?: number;
  server_version?: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function eventUuid(id: string): string {
  const candidate = id.startsWith("outbox-") ? id.slice(7) : id;
  if (!UUID.test(candidate)) throw new Error("Outbox event ID is not a UUID; refusing to sync it.");
  return candidate;
}

function mappingIndex(rows: LegacyTradeMapping[]) {
  return new Map(rows.map(row => [row.tradeId, row]));
}

export function createSupabaseTransport(workspaceId: string): SyncTransport {
  if (!UUID.test(workspaceId)) throw new Error("Select a valid workspace before syncing.");
  return {
    async pushChanges(changes: PendingChange[]): Promise<SyncTransportResult> {
      const mappings = mappingIndex(await getLegacyTradeMappings());
      const acceptedEventIds: string[] = [];
      const conflicts: SyncTransportResult["conflicts"] = [];
      const supabase = getSupabase();

      for (const change of changes) {
        const mapping = mappings.get(change.entityId);
        if (!mapping || mapping.workspaceId !== workspaceId) {
          conflicts.push({ eventId: change.id, entityId: change.entityId, reason: "explicit_workspace_account_instrument_mapping_required" });
          continue;
        }

        let payload: Record<string, unknown>;
        if (change.operation === "trade.delete") {
          payload = { id: change.entityId };
        } else {
          const trade = JSON.parse(change.payload) as JournalTrade;
          if (trade.id !== change.entityId || !trade.createdAt || !trade.entry || !trade.quantity) {
            throw new Error("Local trade payload is incomplete or does not match its outbox entity.");
          }
          payload = {
            account_id: mapping.accountId,
            instrument_id: mapping.instrumentId,
            side: trade.side === "Long" ? "long" : "short",
            status: trade.exit.trim() ? "closed" : "open",
            opened_at: trade.createdAt,
            closed_at: null,
            entry_price: trade.entry,
            exit_price: trade.exit.trim() || null,
            quantity: trade.quantity
          };
        }

        const event = {
          event_id: eventUuid(change.id),
          workspace_id: workspaceId,
          entity_id: change.entityId,
          operation: change.operation === "trade.delete" ? "delete" : "upsert",
          expected_version: mapping.serverVersion ?? 0,
          payload
        };
        const { data, error } = await supabase.rpc("apply_trade_sync_event", { p_event: event });
        if (error) throw new Error(error.message);
        const result = data as RpcResult | null;
        if (!result || result.event_id !== event.event_id || result.entity_id !== change.entityId) {
          throw new Error("Sync RPC returned a malformed response; local data remains queued.");
        }
        if (result.status === "accepted") {
          acceptedEventIds.push(change.id);
          await saveLegacyTradeMapping({
            ...mapping,
            serverVersion: result.version ?? mapping.serverVersion ?? 0,
            updatedAt: new Date().toISOString()
          });
        } else if (result.status === "conflict") {
          conflicts.push({
            eventId: change.id,
            entityId: change.entityId,
            reason: "server_version_conflict",
            ...(typeof result.server_version === "number" ? { serverVersion: result.server_version } : {})
          });
        } else {
          throw new Error("Sync RPC returned an unknown status; local data remains queued.");
        }
      }
      return { acceptedEventIds, conflicts };
    }
  };
}
