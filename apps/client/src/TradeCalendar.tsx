import React, { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { JournalTrade } from "./storage.types";

function dateKey(date: Date): string {
  return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
}
function tradeDate(trade: JournalTrade): string | null {
  const raw = trade.closedAt || trade.createdAt;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : dateKey(date);
}

export default function TradeCalendar({ trades }: { trades: JournalTrade[] }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const grouped = useMemo(() => {
    const result = new Map<string, JournalTrade[]>();
    for (const trade of trades) {
      const key = tradeDate(trade);
      if (!key) continue;
      const rows = result.get(key) ?? [];
      rows.push(trade);
      result.set(key, rows);
    }
    return result;
  }, [trades]);

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<{ day: number | null; key: string }> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push({ day: null, key: "blank-"+i });
  for (let day = 1; day <= daysInMonth; day++) {
    const key = dateKey(new Date(year, monthIndex, day));
    cells.push({ day, key });
  }
  const monthTrades = [...grouped.entries()].filter(([key]) => key.startsWith(year+"-"+String(monthIndex+1).padStart(2,"0"))).reduce((sum, [, rows]) => sum + rows.length, 0);
  const selectedTrades = selectedDay ? grouped.get(selectedDay) ?? [] : [];
  const monthLabel = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>Trading calendar</Text>
        <Text style={{ color: "#8fa0b5", fontSize: 10, marginTop: 4 }}>{monthTrades} journal entries · grouped by recorded close date, or entry date when close date is unavailable</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 7 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => { setMonth(new Date(year, monthIndex-1, 1)); setSelectedDay(null); }} style={{ padding: 9, backgroundColor: "#20344d", borderRadius: 8 }}><Text style={{ color: "#d6e1ed" }}>‹</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => { setMonth(new Date(year, monthIndex+1, 1)); setSelectedDay(null); }} style={{ padding: 9, backgroundColor: "#20344d", borderRadius: 8 }}><Text style={{ color: "#d6e1ed" }}>›</Text></Pressable>
      </View>
    </View>
    <Text style={{ color: "#d6e1ed", fontWeight: "800", marginTop: 16, marginBottom: 10 }}>{monthLabel}</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(label => <View key={label} style={{ width: "14.285%", paddingVertical: 7 }}><Text style={{ color: "#8295ad", fontSize: 9, textAlign: "center", fontWeight: "700" }}>{label}</Text></View>)}
      {cells.map(cell => {
        const rows = cell.day ? grouped.get(cell.key) ?? [] : [];
        const active = selectedDay === cell.key;
        return <View key={cell.key} style={{ width: "14.285%", padding: 2 }}>
          {cell.day ? <Pressable accessibilityRole="button" accessibilityLabel={cell.key+", "+rows.length+" trades"} onPress={() => setSelectedDay(active ? null : cell.key)} style={{ minHeight: 48, borderRadius: 8, paddingVertical: 5, alignItems: "center", justifyContent: "center", backgroundColor: active ? "#28547b" : rows.length ? "#192d44" : "#0d1928", borderWidth: active ? 1 : 0, borderColor: "#66b4ed" }}>
            <Text style={{ color: "#e7eef7", fontSize: 11, fontWeight: "700" }}>{cell.day}</Text>
            {rows.length ? <Text style={{ color: "#8fc7f3", fontSize: 9, marginTop: 3 }}>{rows.length} trade{rows.length===1?"":"s"}</Text> : null}
          </Pressable> : <View style={{ minHeight: 48 }} />}
        </View>;
      })}
    </View>
    {selectedDay ? <View style={{ borderTopWidth: 1, borderTopColor: "#26384e", marginTop: 12, paddingTop: 12 }}>
      <Text style={{ color: "#f4f7fb", fontWeight: "800", fontSize: 12 }}>{new Date(selectedDay+"T12:00:00").toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric",year:"numeric"})}</Text>
      {selectedTrades.length ? selectedTrades.map(trade => <View key={trade.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#26384e" }}>
        <Text style={{ color: "#e6edf6", fontSize: 11, fontWeight: "700" }}>{trade.symbol} · {trade.side} · {trade.exit ? "Closed" : "Open"}</Text>
        <Text style={{ color: "#8fa0b5", fontSize: 10, marginTop: 3 }}>Entry {trade.entry} · Exit {trade.exit || "—"} · Qty {trade.quantity}</Text>
      </View>) : <Text style={{ color: "#8fa0b5", fontSize: 10, marginTop: 6 }}>No journal entries recorded for this day.</Text>}
    </View> : null}
    <Text style={{ color: "#71849b", fontSize: 9, lineHeight: 14, marginTop: 10 }}>This calendar shows journal activity, not daily monetary profit. Historical close dates are not invented for older trades.</Text>
  </View>;
}
