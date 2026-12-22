import type { JournalTrade, LegacyTradeMapping } from "./storage.types";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";
import { getLegacyTradeMappings } from "./storage";
import { getSupabase } from "./supabase";
import { loadInstrumentSpecs, assertInstrumentSpecMerge, mergeInstrumentSpecs } from "./instrument-specs";
import { validateInstrumentSpec } from "./instrument-spec-validation";

const PROFILE_KEY = "samfxbook_confirmed_specs";
type InstrumentRow = {
  id: string;
  symbol: string;
  quote_currency: string;
  specification: unknown;
  specification_version: number;
};

function specKey(value: Pick<ConfirmedInstrumentSpec, "symbol" | "accountCurrency">): string {
  return value.symbol.trim().toUpperCase() + "::" + value.accountCurrency.trim().toUpperCase();
}
function sameSpec(a: ConfirmedInstrumentSpec, b: ConfirmedInstrumentSpec): boolean {
  return a.symbol === b.symbol && a.contractMultiplier === b.contractMultiplier &&
    a.quoteCurrency === b.quoteCurrency && a.accountCurrency === b.accountCurrency &&
    a.quoteToAccountRate === b.quoteToAccountRate && a.confirmedByUser === b.confirmedByUser &&
    a.confirmationSource === b.confirmationSource && a.confirmedAt === b.confirmedAt;
}

/** Merge confirmed profiles idempotently; never silently replace a different confirmation. */
export function mergeConfirmedInstrumentSpecs(
  existing: ConfirmedInstrumentSpec[],
  incoming: ConfirmedInstrumentSpec[]
): ConfirmedInstrumentSpec[] {
  const merged = new Map<string, ConfirmedInstrumentSpec>();
  for (const raw of [...existing, ...incoming]) {
    const spec = validateInstrumentSpec(raw);
    const key = specKey(spec);
    const previous = merged.get(key);
    if (previous && !sameSpec(previous, spec)) {
      throw new Error("Conflicting confirmed instrument profile for " + spec.symbol + " / " + spec.accountCurrency + ".");
    }
    merged.set(key, spec);
  }
  return [...merged.values()].sort((a, b) => specKey(a).localeCompare(specKey(b)));
}

function readProfiles(row: InstrumentRow): ConfirmedInstrumentSpec[] {
  if (!row.specification || typeof row.specification !== "object" || Array.isArray(row.specification)) {
    throw new Error("Instrument " + row.symbol + " has invalid specification metadata.");
  }
  const specification = row.specification as Record<string, unknown>;
  const raw = specification[PROFILE_KEY];
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error("Instrument " + row.symbol + " has malformed confirmed profiles.");
  const profiles = raw.map((value, index) => {
    const spec = validateInstrumentSpec(value);
    if (spec.symbol !== row.symbol.trim().toUpperCase() ||
        spec.quoteCurrency !== row.quote_currency.trim().toUpperCase()) {
      throw new Error("Confirmed profile " + (index + 1) + " does not match instrument " + row.symbol + ".");
    }
    return spec;
  });
  return mergeConfirmedInstrumentSpecs([], profiles);
}

function mappingsBySymbol(
  trades: JournalTrade[],
  mappings: LegacyTradeMapping[],
  workspaceId: string
): Map<string, { instrumentIds: Set<string>; accountIds: Set<string> }> {
  const tradeById = new Map(trades.map(trade => [trade.id, trade]));
  const result = new Map<string, { instrumentIds: Set<string>; accountIds: Set<string> }>();
  for (const mapping of mappings) {
    if (mapping.workspaceId !== workspaceId) continue;
    const trade = tradeById.get(mapping.tradeId);
    if (!trade) continue;
    const symbol = trade.symbol.trim().toUpperCase();
    const ids = result.get(symbol) ?? { instrumentIds: new Set<string>(), accountIds: new Set<string>() };
    ids.instrumentIds.add(mapping.instrumentId);
    ids.accountIds.add(mapping.accountId);
    result.set(symbol, ids);
  }
  return result;
}

/**
 * Syncs confirmed local calculation profiles through the workspace-owned
 * instruments.specification JSONB field. Uses specification_version as a
 * compare-and-swap guard. This runs only when the user manually syncs.
 */
export async function syncConfirmedInstrumentSpecs(
  workspaceId: string,
  trades: JournalTrade[]
): Promise<{ uploaded: number; downloaded: number; unmapped: number; updatedInstruments: number }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) throw new Error("Select a valid workspace before syncing instrument profiles.");
  const [localSpecs, mappings] = await Promise.all([loadInstrumentSpecs(), getLegacyTradeMappings()]);
  const { data, error } = await getSupabase().from("instruments")
    .select("id,symbol,quote_currency,specification,specification_version")
    .eq("workspace_id", workspaceId);
  if (error) throw new Error("Could not read workspace instrument profiles: " + error.message);
  const rows = (data ?? []) as InstrumentRow[];
  const remoteSpecs = mergeConfirmedInstrumentSpecs([], rows.flatMap(readProfiles));
  await assertInstrumentSpecMerge(remoteSpecs);

  const idsBySymbol = mappingsBySymbol(trades, mappings, workspaceId);
  const rowById = new Map(rows.map(row => [row.id, row]));
  const grouped = new Map<string, ConfirmedInstrumentSpec[]>();
  let unmapped = 0;
  for (const spec of localSpecs) {
    const ids = idsBySymbol.get(spec.symbol.trim().toUpperCase());
    if (!ids || ids.instrumentIds.size === 0) { unmapped++; continue; }
    if (ids.instrumentIds.size > 1) throw new Error("Multiple workspace instruments are mapped to " + spec.symbol + "; resolve the mapping before syncing its profile.");
    if (ids.accountIds.size > 1) { unmapped++; continue; }
    const id = [...ids.instrumentIds][0]!;
    const row = rowById.get(id);
    if (!row) { unmapped++; continue; }
    if (row.symbol.trim().toUpperCase() !== spec.symbol.trim().toUpperCase() ||
        row.quote_currency.trim().toUpperCase() !== spec.quoteCurrency.trim().toUpperCase()) {
      throw new Error("Local confirmed profile does not match the mapped workspace instrument " + row.symbol + ".");
    }
    const list = grouped.get(id) ?? [];
    list.push(spec);
    grouped.set(id, list);
  }

  const plans: Array<{ row: InstrumentRow; merged: ConfirmedInstrumentSpec[]; specification: Record<string, unknown> }> = [];
  let uploaded = 0;
  for (const [id, incoming] of grouped) {
    const row = rowById.get(id)!;
    const specification = row.specification as Record<string, unknown>;
    const current = readProfiles(row);
    const merged = mergeConfirmedInstrumentSpecs(current, incoming);
    uploaded += merged.length - current.length;
    if (merged.length !== current.length) {
      plans.push({ row, merged, specification });
    }
  }

  let updatedInstruments = 0;
  for (const plan of plans) {
    const version = Number(plan.row.specification_version);
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new Error("Instrument " + plan.row.symbol + " has an invalid specification version.");
    }
    const { data: updated, error: updateError } = await getSupabase().from("instruments")
      .update({
        specification: { ...plan.specification, [PROFILE_KEY]: plan.merged },
        specification_version: version + 1
      })
      .eq("workspace_id", workspaceId)
      .eq("id", plan.row.id)
      .eq("specification_version", version)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error("Could not sync confirmed profile for " + plan.row.symbol + ": " + updateError.message);
    if (!updated?.id) throw new Error("Instrument " + plan.row.symbol + " changed during sync. Retry to avoid overwriting another update.");
    updatedInstruments++;
  }

  const downloaded = await mergeInstrumentSpecs(remoteSpecs);
  return { uploaded, downloaded, unmapped, updatedInstruments };
}
