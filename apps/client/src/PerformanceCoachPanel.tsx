import React, { useMemo } from "react";
import { Text, View } from "react-native";
import { calculateJournalStats, calculateSetupBreakdowns } from "./analytics";
import type { JournalTrade } from "./storage.types";

export default function PerformanceCoachPanel({ trades }: { trades: JournalTrade[] }) {
  const insights = useMemo(() => {
    const closed = trades.filter(trade => trade.exit.trim());
    const setups = calculateSetupBreakdowns(closed).filter(item => item.trades >= 5);
    const byEmotion = new Map<string, JournalTrade[]>();
    for (const trade of closed) {
      const label = (trade.emotion || "unspecified").trim().toLowerCase();
      const rows = byEmotion.get(label) ?? [];
      rows.push(trade);
      byEmotion.set(label, rows);
    }
    const emotions = [...byEmotion.entries()]
      .filter(([, rows]) => rows.length >= 5)
      .map(([label, rows]) => ({ label, ...calculateJournalStats(rows) }))
      .sort((a, b) => (b.winRate ?? -1) - (a.winRate ?? -1));
    return { closedCount: closed.length, bestSetup: [...setups].sort((a,b)=>(b.winRate??-1)-(a.winRate??-1))[0], weakestSetup: [...setups].sort((a,b)=>(a.winRate??101)-(b.winRate??101))[0], emotions };
  }, [trades]);

  const card = (label: string, value: string, detail: string) => <View style={{ flex: 1, minWidth: 125, backgroundColor: "#0b1524", borderRadius: 9, padding: 11 }}>
    <Text style={{ color: "#8295ad", fontSize: 9, fontWeight: "800" }}>{label.toUpperCase()}</Text>
    <Text style={{ color: "#f4f7fb", fontSize: 15, fontWeight: "800", marginTop: 5 }}>{value}</Text>
    <Text style={{ color: "#91a3b9", fontSize: 9, lineHeight: 14, marginTop: 4 }}>{detail}</Text>
  </View>;

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>Performance review insights</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 5 }}>Rules-based observations from your own journal. A minimum of five closed trades is required for setup and emotion comparisons.</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 13 }}>
      {card("Closed entries", String(insights.closedCount), "Recorded trades with an exit price")}
      {card("Strongest setup", insights.bestSetup?.label ?? "Not enough data", insights.bestSetup ? insights.bestSetup.winRate+"% price-direction win rate · "+insights.bestSetup.trades+" trades" : "Record at least five closed trades for one setup")}
      {card("Weakest setup", insights.weakestSetup?.label ?? "Not enough data", insights.weakestSetup ? insights.weakestSetup.winRate+"% price-direction win rate · "+insights.weakestSetup.trades+" trades" : "Record at least five closed trades for one setup")}
    </View>
    <Text style={{ color: "#d6e1ed", fontSize: 12, fontWeight: "800", marginTop: 16 }}>Results by recorded emotional state</Text>
    {insights.emotions.length ? insights.emotions.map(item => <View key={item.label} style={{ paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#26384e" }}>
      <Text style={{ color: "#f4f7fb", fontSize: 11, fontWeight: "700" }}>{item.label} · {item.closedEntries} trades</Text>
      <Text style={{ color: "#9fc9e9", fontSize: 10, marginTop: 3 }}>{item.winRate ?? "—"}% price-direction win rate · {item.wins} wins · {item.losses} losses · {item.breakeven} breakeven</Text>
    </View>) : <Text style={{ color: "#8fa0b5", fontSize: 10, marginTop: 7 }}>Record an emotional state consistently and close at least five trades in a category to compare it.</Text>}
    <Text style={{ color: "#71849b", fontSize: 9, lineHeight: 14, marginTop: 11 }}>These are descriptive sample statistics, not AI-generated advice, a predictive signal, or monetary profitability. Outcomes compare entry and exit prices only; contract size, fees, swaps and FX conversion are not inferred.</Text>
  </View>;
}
