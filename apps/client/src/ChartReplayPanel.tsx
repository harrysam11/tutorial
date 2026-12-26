import React, { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { parseReplayCandles, type ReplayCandle } from "./chart-replay";

const SAMPLE = "time,open,high,low,close\n2026-01-01T00:00:00Z,100,104,98,103\n2026-01-01T01:00:00Z,103,105,99,100\n2026-01-01T02:00:00Z,100,102,96,98";

export default function ChartReplayPanel() {
  const [source, setSource] = useState("");
  const [candles, setCandles] = useState<ReplayCandle[]>([]);
  const [index, setIndex] = useState(-1);
  const [notice, setNotice] = useState("");
  const visible = useMemo(() => candles.slice(0, index + 1).slice(-30), [candles, index]);

  function load() {
    try {
      const parsed = parseReplayCandles(source);
      setCandles(parsed); setIndex(0);
      setNotice(parsed.length + " candles loaded. Replay begins at the first candle.");
    } catch (error) {
      setCandles([]); setIndex(-1);
      setNotice(error instanceof Error ? error.message : "Could not parse OHLC data.");
    }
  }

  const button = (label: string, action: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
    style={{ backgroundColor: disabled ? "#405064" : "#263b59", padding: 10, borderRadius: 8, opacity: disabled ? 0.55 : 1 }}>
    <Text style={{ color: "white", fontWeight: "700", textAlign: "center", fontSize: 11 }}>{label}</Text>
  </Pressable>;

  const candle = candles[index];
  const last = candles.length - 1;
  const rising = candle ? Number(candle.close) >= Number(candle.open) : false;

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>Offline chart replay</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 5 }}>
      Paste historical OHLC CSV exported from your charting platform. Candles are revealed one at a time; no market feed or broker connection is used.
    </Text>
    <TextInput multiline value={source} onChangeText={setSource} placeholder={"time,open,high,low,close\n2026-01-01T00:00:00Z,100,104,98,103"} placeholderTextColor="#7f8a9b"
      autoCapitalize="none" style={{ color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 9, padding: 11, minHeight: 105, textAlignVertical: "top", marginTop: 12 }} />
    <View style={{ flexDirection: "row", gap: 8, marginTop: 9 }}>
      <View style={{ flex: 1 }}>{button("Load OHLC CSV", load)}</View>
      <View style={{ flex: 1 }}>{button("Use sample data", () => { setSource(SAMPLE); setCandles(parseReplayCandles(SAMPLE)); setIndex(0); setNotice("Sample candles loaded."); })}</View>
    </View>
    {candles.length ? <>
      <View style={{ backgroundColor: "#0b1524", borderRadius: 9, padding: 12, marginTop: 12 }}>
        <Text style={{ color: "#91a3b9", fontSize: 9, fontWeight: "800" }}>REPLAY PROGRESS · {index + 1} / {candles.length}</Text>
        <View style={{ height: 5, backgroundColor: "#26384e", borderRadius: 4, marginTop: 8, overflow: "hidden" }}>
          <View style={{ height: 5, width: ((index + 1) / candles.length * 100) + "%", backgroundColor: "#59a9df", borderRadius: 4 }} />
        </View>
        {candle ? <>
          <Text style={{ color: "#d6e1ed", fontSize: 11, fontWeight: "700", marginTop: 12 }}>{new Date(candle.time).toLocaleString()}</Text>
          <Text style={{ color: rising ? "#a9ddc7" : "#ffb0a8", fontSize: 18, fontWeight: "800", marginTop: 6 }}>{rising ? "Bullish" : "Bearish"} candle</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {[["Open", candle.open], ["High", candle.high], ["Low", candle.low], ["Close", candle.close]].map(([label, value]) =>
              <View key={label} style={{ flex: 1, minWidth: 70, backgroundColor: "#17263a", padding: 8, borderRadius: 7 }}>
                <Text style={{ color: "#8295ad", fontSize: 9 }}>{label}</Text><Text style={{ color: "#f4f7fb", fontWeight: "700", marginTop: 3 }}>{value}</Text>
              </View>)}
          </View>
        </> : null}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
          <View style={{ flex: 1 }}>{button("← Previous", () => setIndex(value => Math.max(0, value - 1)), index <= 0)}</View>
          <View style={{ flex: 1 }}>{button(index === last ? "Replay complete" : "Reveal next →", () => setIndex(value => Math.min(last, value + 1)), index >= last)}</View>
        </View>
        <Text style={{ color: "#d6e1ed", fontSize: 10, fontWeight: "700", marginTop: 14 }}>Revealed candles (latest 30)</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
          {visible.map((row, i) => <View key={row.time + "-" + i} style={{ width: 58, backgroundColor: Number(row.close) >= Number(row.open) ? "#173c36" : "#482c35", borderRadius: 6, padding: 6 }}>
            <Text style={{ color: "#c5d2e3", fontSize: 8 }}>{new Date(row.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
            <Text style={{ color: "#f4f7fb", fontSize: 9, fontWeight: "700", marginTop: 3 }}>{row.open} → {row.close}</Text>
          </View>)}
        </View>
      </View>
    </> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: "#9fc9e9", fontSize: 10, lineHeight: 15, marginTop: 9 }}>{notice}</Text> : null}
    <Text style={{ color: "#71849b", fontSize: 9, lineHeight: 14, marginTop: 10 }}>This is a sequential OHLC review tool, not a full chart renderer. It does not simulate spread, slippage, fills, indicators or intrabar price paths. Imported candle timestamps and values are not modified.</Text>
  </View>;
}
