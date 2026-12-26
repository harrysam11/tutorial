import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { parseReplayCandles } from "./chart-replay";
import { calculateOhlcExcursion, type OhlcExcursionResult } from "./ohlc-excursion";
import type { JournalTrade } from "./storage.types";

type Props = {
  trades: JournalTrade[];
  onApply: (tradeId: string, maxFavorablePrice: string, maxAdversePrice: string) => Promise<void>;
};

export default function OhlcExcursionPanel({ trades, onApply }: Props) {
  const closedTrades = useMemo(() => trades.filter(trade => trade.exit.trim()), [trades]);
  const [tradeId, setTradeId] = useState("");
  const [source, setSource] = useState("");
  const [entryAt, setEntryAt] = useState("");
  const [exitAt, setExitAt] = useState("");
  const [candleMinutes, setCandleMinutes] = useState("60");
  const [result, setResult] = useState<OhlcExcursionResult | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = closedTrades.find(trade => trade.id === tradeId) ?? null;

  function analyze() {
    try {
      if (!selected) throw new Error("Select a closed trade first.");
      const candles = parseReplayCandles(source);
      const calculated = calculateOhlcExcursion({
        candles, side: selected.side, entryPrice: selected.entry, entryAt, exitAt,
        candleMinutes: Number(candleMinutes)
      });
      setResult(calculated);
      setNotice("Preview ready. Existing manual extremes will be replaced only if you apply this result.");
    } catch (error) {
      setResult(null);
      setNotice(error instanceof Error ? error.message : "Could not calculate excursions.");
    }
  }

  async function apply() {
    if (!selected || !result || busy) return;
    setBusy(true);
    try {
      await onApply(selected.id, result.maxFavorablePrice, result.maxAdversePrice);
      setNotice("OHLC-derived extremes saved locally to the selected trade.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save excursion values.");
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string, onChangeText: (next: string) => void, placeholder: string) => (
    <View style={{ flex: 1, minWidth: 180, marginBottom: 9 }}>
      <Text style={{ color: "#b8c5d5", fontSize: 10, fontWeight: "700", marginBottom: 6 }}>{label}</Text>
      <TextInput value={value} onChangeText={next => { onChangeText(next); setResult(null); }} placeholder={placeholder}
        placeholderTextColor="#7f8a9b" autoCapitalize="none"
        style={{ color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 8, padding: 10, fontSize: 11 }} />
    </View>
  );
  const button = (label: string, action: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
      style={{ backgroundColor: disabled ? "#405064" : "#263b59", padding: 10, borderRadius: 8, opacity: disabled ? 0.55 : 1 }}>
      <Text style={{ color: "white", fontWeight: "700", textAlign: "center", fontSize: 11 }}>{label}</Text>
    </Pressable>
  );

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>OHLC excursion analysis</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 5 }}>
      Reconstruct MFE/MAE from your own chart-exported candles. Select a closed trade, provide exact bar-boundary timestamps and the candle interval, then preview before saving.
    </Text>
    {closedTrades.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
      {closedTrades.map(trade => <Pressable key={trade.id} onPress={() => { setTradeId(trade.id); setResult(null); setNotice(""); }}
        style={{ padding: 8, borderRadius: 7, backgroundColor: tradeId === trade.id ? "#28735d" : "#263b59" }}>
        <Text style={{ color: "white", fontSize: 10, fontWeight: "700" }}>{trade.symbol} · {trade.side} · {trade.entry} → {trade.exit}</Text>
      </Pressable>)}
    </View> : <Text style={{ color: "#91a3b9", fontSize: 11, marginTop: 10 }}>No closed journal trades available yet.</Text>}
    {selected ? <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9, marginTop: 12 }}>
        {field("Entry time (ISO 8601 + timezone)", entryAt, setEntryAt, "2026-01-01T00:00:00Z")}
        {field("Exit time (ISO 8601 + timezone)", exitAt, setExitAt, "2026-01-01T03:00:00Z")}
        {field("Candle interval · minutes", candleMinutes, setCandleMinutes, "60")}
      </View>
      <Text style={{ color: "#91a3b9", fontSize: 9, lineHeight: 14, marginBottom: 8 }}>
        Times must align exactly with candle starts; CSV must cover the complete interval with no gaps. Use timestamps in the same timezone basis as the CSV.
      </Text>
    </> : null}
    <TextInput multiline value={source} onChangeText={value => { setSource(value); setResult(null); }}
      placeholder={"time,open,high,low,close\n2026-01-01T00:00:00Z,100,104,98,103"}
      placeholderTextColor="#7f8a9b" autoCapitalize="none"
      style={{ color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 9, padding: 11, minHeight: 110, textAlignVertical: "top", marginTop: 8, fontSize: 10 }} />
    <View style={{ flexDirection: "row", gap: 8, marginTop: 9 }}>
      <View style={{ flex: 1 }}>{button("Calculate preview", analyze, !selected)}</View>
      <View style={{ flex: 1 }}>{button(busy ? "Saving…" : "Apply to trade", apply, !result || busy)}</View>
    </View>
    {result ? <View style={{ backgroundColor: "#0b1524", borderRadius: 9, padding: 12, marginTop: 12 }}>
      <Text style={{ color: "#a9ddc7", fontSize: 11, fontWeight: "800" }}>PREVIEW · {result.candlesUsed} candles</Text>
      <Text style={{ color: "#d6e1ed", fontSize: 11, marginTop: 8 }}>Maximum favorable price: {result.maxFavorablePrice} · MFE {result.mfePercent.toFixed(3)}%</Text>
      <Text style={{ color: "#d6e1ed", fontSize: 11, marginTop: 5 }}>Maximum adverse price: {result.maxAdversePrice} · MAE {result.maePercent.toFixed(3)}%</Text>
    </View> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: "#9fc9e9", fontSize: 10, lineHeight: 15, marginTop: 9 }}>{notice}</Text> : null}
    <Text style={{ color: "#71849b", fontSize: 9, lineHeight: 14, marginTop: 10 }}>
      OHLC bars do not reveal the order of highs and lows inside a candle. This is a bar-level estimate, not tick-accurate execution history. Missing bars, ambiguous local timestamps and partial boundary candles are rejected. Applying replaces the selected trade's existing favorable/adverse price fields; the original CSV is not retained.
    </Text>
  </View>;
}
