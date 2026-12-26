import { calculateRPerformance, type RPerformance } from "./r-multiple";

export type TaggedRTrade = {
  tradeId: string;
  r: string;
  setup?: string;
  confluences?: string[];
};
export type TagPerformance = { label: string; trades: number } & RPerformance;
export type TaggedRPerformance = { setups: TagPerformance[]; confluences: TagPerformance[] };

function summarize(rows: TaggedRTrade[], tags: (row: TaggedRTrade) => string[]): TagPerformance[] {
  const groups = new Map<string, { label: string; values: Map<string, string> }>();
  for (const row of rows) {
    const unique = new Set(tags(row).map(value => value.trim()).filter(Boolean).map(value => value.toLowerCase()));
    for (const key of unique) {
      const label = tags(row).map(value => value.trim()).find(value => value && value.toLowerCase() === key)!;
      const group = groups.get(key) ?? { label, values: new Map<string, string>() };
      if (!group.values.has(row.tradeId)) group.values.set(row.tradeId, row.r);
      groups.set(key, group);
    }
  }
  return [...groups.values()].map(group => {
    const values = [...group.values.values()];
    const { trades: _tradeCount, ...metrics } = calculateRPerformance(values);
    return { label: group.label, trades: values.length, ...metrics };
  }).sort((a, b) => b.trades - a.trades || a.label.localeCompare(b.label));
}

/** Groups verified R-multiples by manually recorded setup and confluence labels. */
export function calculateTaggedRPerformance(rows: TaggedRTrade[]): TaggedRPerformance {
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.tradeId.trim() || ids.has(row.tradeId)) throw new Error("Trade IDs must be non-empty and unique.");
    ids.add(row.tradeId);
  }
  return {
    setups: summarize(rows, row => row.setup ? [row.setup] : []),
    confluences: summarize(rows, row => row.confluences ?? [])
  };
}
