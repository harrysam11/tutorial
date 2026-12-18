import React, { useEffect, useMemo, useState } from "react";
import {
  Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View
} from "react-native";
import { loadTrades, saveTrade } from "./src/storage";
import type { JournalTrade, Side } from "./src/storage.types";

function Field(props: {
  label: string; value: string; onChangeText: (value: string) => void;
  placeholder: string; keyboardType?: "default" | "decimal-pad";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput accessibilityLabel={props.label} value={props.value}
        onChangeText={props.onChangeText} placeholder={props.placeholder}
        placeholderTextColor="#7f8a9b" keyboardType={props.keyboardType ?? "default"}
        autoCapitalize="characters" style={styles.input} />
    </View>
  );
}

export default function App() {
  const [trades, setTrades] = useState<JournalTrade[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [symbol, setSymbol] = useState("XAUUSD");
  const [side, setSide] = useState<Side>("Long");
  const [entry, setEntry] = useState("");
  const [exit, setExit] = useState("");
  const [quantity, setQuantity] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    loadTrades().then(rows => {
      if (active) setTrades(rows);
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "Unable to load your local journal.");
    }).finally(() => {
      if (active) setReady(true);
    });

    if (Platform.OS === "web" && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/service-worker.js").catch(() => {
        if (active) setMessage("Journal storage is available, but offline app-shell caching could not be registered. Open this app online once and check hosting service-worker support.");
      });
    }
    return () => { active = false; };
  }, []);

  const totalTrades = useMemo(() => trades.length, [trades]);
  const pendingTrades = useMemo(() => trades.filter(trade => trade.syncState === "pending").length, [trades]);

  async function addTrade() {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol || !entry.trim() || !quantity.trim()) {
      setMessage("Enter a symbol, entry price and quantity. Exit price is optional.");
      return;
    }
    if (!/^\d+(\.\d+)?$/.test(entry.trim()) || !/^\d+(\.\d+)?$/.test(quantity.trim())) {
      setMessage("Entry and quantity must be positive decimal values.");
      return;
    }
    if (exit.trim() && !/^\d+(\.\d+)?$/.test(exit.trim())) {
      setMessage("Exit price must be a valid decimal value.");
      return;
    }
    const trade: JournalTrade = {
      id: "trade-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      symbol: cleanSymbol,
      side,
      entry: entry.trim(),
      exit: exit.trim() || "",
      quantity: quantity.trim(),
      createdAt: new Date().toISOString(),
      syncState: "pending"
    };
    setSaving(true);
    try {
      await saveTrade(trade);
      setTrades(current => [trade, ...current]);
      setEntry(""); setExit(""); setQuantity("");
      setMessage("Saved on this device. It will remain available offline; cloud sync will send it when connected.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this entry locally. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}>
          <View><Text style={styles.eyebrow}>TRADING JOURNAL & ANALYTICS</Text><Text style={styles.brand}>SamFXBook</Text></View>
          <View style={styles.localBadge}><Text style={styles.localBadgeText}>OFFLINE READY</Text></View>
        </View>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>YOUR TRADING WORKSPACE</Text>
          <Text style={styles.heroTitle}>Trade with clarity.</Text>
          <Text style={styles.heroCopy}>Record every decision. Review performance. Improve your process.</Text>
          <View style={styles.metrics}>
            <View style={styles.metric}><Text style={styles.metricValue}>{totalTrades}</Text><Text style={styles.metricLabel}>Journal entries</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>—</Text><Text style={styles.metricLabel}>Net P&L</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>—</Text><Text style={styles.metricLabel}>Win rate</Text></View>
          </View>
        </View>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>Quick journal</Text><Text style={styles.sectionSubtitle}>Entries save directly to this device.</Text></View></View>
        <View style={styles.panel}>
          <Field label="Instrument" value={symbol} onChangeText={setSymbol} placeholder="e.g. XAUUSD" />
          <Text style={styles.label}>Direction</Text>
          <View style={styles.segment}>
            {(["Long", "Short"] as const).map(value => (
              <Pressable key={value} onPress={() => setSide(value)} style={[styles.segmentButton, side === value && styles.segmentActive]}>
                <Text style={[styles.segmentText, side === value && styles.segmentTextActive]}>{value}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.twoColumns}>
            <View style={styles.column}><Field label="Entry price" value={entry} onChangeText={setEntry} placeholder="0.00" keyboardType="decimal-pad" /></View>
            <View style={styles.column}><Field label="Exit price (optional)" value={exit} onChangeText={setExit} placeholder="Open trade" keyboardType="decimal-pad" /></View>
          </View>
          <Field label="Quantity" value={quantity} onChangeText={setQuantity} placeholder="e.g. 0.10" keyboardType="decimal-pad" />
          <Pressable accessibilityRole="button" disabled={!ready || saving} onPress={addTrade} style={[styles.primaryButton, (!ready || saving) && styles.disabledButton]}>
            <Text style={styles.primaryButtonText}>{!ready ? "Loading local journal…" : saving ? "Saving…" : "Save journal entry"}</Text>
          </Pressable>
          {message ? <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text> : null}
        </View>
        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionTitle}>Recent journal</Text><Text style={styles.sectionSubtitle}>Stored locally, including while offline.</Text></View>
          <Text style={styles.count}>{totalTrades} entries</Text>
        </View>
        <View style={styles.panel}>
          {!ready ? <Text style={styles.empty}>Loading saved entries…</Text> : trades.length === 0 ? <Text style={styles.empty}>No trades yet. Your first entry will be saved on this device.</Text> :
            trades.map((trade, index) => (
              <View key={trade.id} style={[styles.tradeRow, index > 0 && styles.tradeBorder]}>
                <View style={styles.tradeMain}><Text style={styles.tradeSymbol}>{trade.symbol}</Text><Text style={styles.tradeMeta}>{trade.side} · Qty {trade.quantity}</Text></View>
                <View style={styles.tradePrices}><Text style={styles.tradePrice}>{trade.entry} → {trade.exit || "Open"}</Text><Text style={styles.draftLabel}>{trade.syncState === "synced" ? "SYNCED" : "SAVED ON DEVICE"}</Text></View>
              </View>
            ))
          }
        </View>
        <Text style={styles.footer}>SamFXBook 2.0 · Offline-first journal · No trade execution</Text>
        <Text style={styles.disclaimer}>Your journal is saved locally. {pendingTrades} entr{pendingTrades === 1 ? "y is" : "ies are"} waiting for cloud sync. Sync will be enabled after secure Supabase setup.</Text>
        {Platform.OS === "web" ? <Text style={styles.webHint}>Web offline support requires one successful online visit and browser storage enabled.</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b1220" },
  page: { width: "100%", maxWidth: 1040, alignSelf: "center", padding: 22, paddingBottom: 48 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24 },
  eyebrow: { color: "#8fa2bd", fontSize: 10, letterSpacing: 2, fontWeight: "700" },
  brand: { color: "#f4f7fb", fontSize: 25, fontWeight: "800", marginTop: 4 },
  localBadge: { borderWidth: 1, borderColor: "#34506f", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  localBadgeText: { color: "#9dc6f5", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  hero: { backgroundColor: "#14243a", borderRadius: 20, padding: 24, marginBottom: 28, borderWidth: 1, borderColor: "#263d5a" },
  heroEyebrow: { color: "#77b6e8", fontSize: 10, fontWeight: "800", letterSpacing: 1.8 },
  heroTitle: { color: "#ffffff", fontSize: 31, fontWeight: "800", marginTop: 10 },
  heroCopy: { color: "#a9b8ca", fontSize: 14, lineHeight: 21, marginTop: 7, maxWidth: 520 },
  metrics: { flexDirection: "row", marginTop: 26, gap: 26, flexWrap: "wrap" },
  metric: { minWidth: 90 },
  metricValue: { color: "#ffffff", fontSize: 23, fontWeight: "800" },
  metricLabel: { color: "#91a3b9", fontSize: 11, marginTop: 4 },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12, marginTop: 4 },
  sectionTitle: { color: "#f4f7fb", fontSize: 18, fontWeight: "800" },
  sectionSubtitle: { color: "#8fa0b5", fontSize: 12, marginTop: 4 },
  count: { color: "#9db2ca", fontSize: 11 },
  panel: { backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 },
  field: { marginBottom: 14 },
  label: { color: "#b8c5d5", fontSize: 11, fontWeight: "700", marginBottom: 7 },
  input: { color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 9, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 },
  segment: { flexDirection: "row", backgroundColor: "#0b1524", borderRadius: 10, padding: 4, marginBottom: 15 },
  segmentButton: { flex: 1, paddingVertical: 10, borderRadius: 7, alignItems: "center" },
  segmentActive: { backgroundColor: "#23476a" },
  segmentText: { color: "#91a3b9", fontWeight: "700", fontSize: 12 },
  segmentTextActive: { color: "#e5f3ff" },
  twoColumns: { flexDirection: "row", gap: 12 },
  column: { flex: 1 },
  primaryButton: { backgroundColor: "#3b91d1", borderRadius: 10, alignItems: "center", paddingVertical: 13, marginTop: 3 },
  disabledButton: { opacity: 0.55 },
  primaryButtonText: { color: "#ffffff", fontWeight: "800", fontSize: 13 },
  message: { color: "#9fc9e9", fontSize: 11, lineHeight: 16, marginTop: 11 },
  empty: { color: "#91a3b9", fontSize: 12, lineHeight: 18, paddingVertical: 8 },
  tradeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14, gap: 10 },
  tradeBorder: { borderTopWidth: 1, borderTopColor: "#26384e" },
  tradeMain: { flex: 1 },
  tradeSymbol: { color: "#f2f6fb", fontSize: 14, fontWeight: "800" },
  tradeMeta: { color: "#91a3b9", fontSize: 11, marginTop: 5 },
  tradePrices: { alignItems: "flex-end" },
  tradePrice: { color: "#d6e1ed", fontSize: 11, fontVariant: ["tabular-nums"] },
  draftLabel: { color: "#d8ad69", fontSize: 8, fontWeight: "800", letterSpacing: 1, marginTop: 5 },
  footer: { color: "#8fa2bd", textAlign: "center", fontSize: 11, fontWeight: "700", marginTop: 4 },
  disclaimer: { color: "#65778e", textAlign: "center", fontSize: 10, lineHeight: 15, marginTop: 7, maxWidth: 600, alignSelf: "center" },
  webHint: { color: "#53657b", textAlign: "center", fontSize: 9, marginTop: 10 }
});