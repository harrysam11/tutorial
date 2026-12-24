import type { SyncTransport, SyncTransportResult } from "./sync.engine";
import type { JournalTrade, LegacyTradeMapping, PendingChange, TradeExecution, RemoteExecution, TradeReviewMetadata } from "./storage.types";
import { reviewMetadataForSync } from "./trade-review-sync";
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
        const executionChange = change.operation === "execution.upsert" || change.operation === "execution.delete";
        const executionPayload = executionChange ? JSON.parse(change.payload) as Partial<TradeExecution> & { tradeId?: string } : null;
        const mapping = mappings.get(executionChange ? String(executionPayload?.tradeId ?? "") : change.entityId);
        if (!mapping || mapping.workspaceId !== workspaceId) {
          conflicts.push({ eventId: change.id, entityId: change.entityId, reason: "explicit_workspace_account_instrument_mapping_required" });
          continue;
        }

        let payload: Record<string, unknown>;
        if (change.operation === "execution.upsert" || change.operation === "execution.delete") {
          const execution = executionPayload as Partial<TradeExecution> & { tradeId?: string };
          if (!execution.tradeId) throw new Error("Execution sync payload has no parent trade ID.");
          const executionEvent = {
            event_id: eventUuid(change.id),
            workspace_id: workspaceId,
            entity_id: change.entityId,
            operation: change.operation === "execution.delete" ? "delete" : "upsert",
            payload: change.operation === "execution.delete" ? {} : {
              trade_id: execution.tradeId, action: execution.action, occurred_at: execution.occurredAt,
              quantity: execution.quantity, price: execution.price, fee_amount: execution.feeAmount,
              fee_currency: execution.feeCurrency, fee_to_account_rate: execution.feeToAccountRate,
              source: execution.source
            }
          };
          const { data, error } = await supabase.rpc("apply_trade_execution_sync_event", { p_event: executionEvent });
          if (error) throw new Error(error.message);
          const result = data as RpcResult | null;
          if (!result || result.event_id !== executionEvent.event_id || result.entity_id !== change.entityId) {
            throw new Error("Execution sync RPC returned a malformed response; local data remains queued.");
          }
          if (result.status === "accepted") acceptedEventIds.push(change.id);
          else if (result.status === "conflict") conflicts.push({
            eventId: change.id, entityId: change.entityId, reason: "execution_server_conflict",
            ...(typeof result.server_version === "number" ? {serverVersion:result.server_version} : {})
          });
          else throw new Error("Execution sync RPC returned an unknown status; local data remains queued.");
          continue;
        }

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
            closed_at: trade.exit.trim() ? (trade.closedAt ?? null) : null,
            entry_price: trade.entry,
            exit_price: trade.exit.trim() || null,
            quantity: trade.quantity,
            review_metadata: reviewMetadataForSync(trade)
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
          const nextMapping = {
            ...mapping,
            serverVersion: result.version ?? mapping.serverVersion ?? 0,
            updatedAt: new Date().toISOString()
          };
          await saveLegacyTradeMapping(nextMapping);
          // Keep the batch-local version current so later queued changes for this
          // trade use the version acknowledged by the immediately preceding event.
          mappings.set(change.entityId, nextMapping);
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

export async function pullSupabaseTrades(workspaceId: string) {
  if (!UUID.test(workspaceId)) throw new Error("Select a valid workspace before pulling.");
  const { data, error } = await getSupabase()
    .from("journal_trades")
    .select("id,workspace_id,account_id,instrument_id,side,status,opened_at,closed_at,entry_price,exit_price,quantity,version,deleted_at,review_metadata,instruments(symbol)")
    .eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<Record<string, unknown> & { instruments?: { symbol?: string } | null }>;
  const remote = rows.map(row => ({
    id: String(row.id),
    symbol: row.instruments?.symbol ?? "",
    workspace_id: String(row.workspace_id),
    account_id: String(row.account_id),
    instrument_id: String(row.instrument_id),
    side: row.side as "long" | "short",
    status: row.status as "open" | "closed" | "cancelled",
    opened_at: String(row.opened_at),
    closed_at: row.closed_at === null ? null : String(row.closed_at),
    entry_price: row.entry_price as string | number | null,
    exit_price: row.exit_price === null ? null : row.exit_price as string | number,
    quantity: row.quantity as string | number | null,
    version: Number(row.version),
    deleted_at: row.deleted_at === null ? null : String(row.deleted_at),
    review_metadata: row.review_metadata as TradeReviewMetadata | null
  }));
  const { mergeRemoteTrades } = await import("./storage");
  return mergeRemoteTrades(remote);
}

export async function fetchSupabaseTrade(workspaceId: string, tradeId: string) {
  if (!UUID.test(workspaceId) || !UUID.test(tradeId)) throw new Error("Invalid workspace or trade ID.");
  const { data, error } = await getSupabase().from("journal_trades")
    .select("id,workspace_id,account_id,instrument_id,side,status,opened_at,closed_at,entry_price,exit_price,quantity,version,deleted_at,review_metadata,instruments(symbol)")
    .eq("workspace_id", workspaceId).eq("id", tradeId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row=data as Record<string,unknown> & {instruments?:{symbol?:string}|null};
  return {
    id:String(row.id),symbol:row.instruments?.symbol??"",workspace_id:String(row.workspace_id),
    account_id:String(row.account_id),instrument_id:String(row.instrument_id),
    side:row.side as "long"|"short",status:row.status as "open"|"closed"|"cancelled",
    opened_at:String(row.opened_at),closed_at:row.closed_at===null?null:String(row.closed_at),
    entry_price:row.entry_price as string|number|null,exit_price:row.exit_price===null?null:row.exit_price as string|number,
    quantity:row.quantity as string|number|null,version:Number(row.version),
    deleted_at:row.deleted_at===null?null:String(row.deleted_at),
    review_metadata:row.review_metadata as TradeReviewMetadata|null
  };
}


export async function pullSupabaseExecutions(workspaceId: string) {
  if (!UUID.test(workspaceId)) throw new Error("Select a valid workspace before pulling executions.");
  const { data, error } = await getSupabase().from("trade_executions")
    .select("id,workspace_id,trade_id,action,occurred_at,quantity,price,fee_amount,fee_currency,fee_to_account_rate,source")
    .eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as RemoteExecution[];
  const { mergeRemoteExecutions } = await import("./storage");
  return mergeRemoteExecutions(rows);
}
