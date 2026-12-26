import React, { useEffect, useMemo, useState } from "react";
import {
  Image, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View
} from "react-native";
import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { loadTrades, saveTrade, deleteTrade, loadExecutions, saveExecution, deleteExecution, restoreBackupData } from "./src/storage";
import { createEncryptedBackup, openEncryptedBackup } from "./src/backup";
import AuthPanel from "./src/AuthPanel";
import CloudSyncPanel from "./src/CloudSyncPanel";
import TradingAccountsPanel from "./src/TradingAccountsPanel";
import ChartReplayPanel from "./src/ChartReplayPanel";
import OhlcExcursionPanel from "./src/OhlcExcursionPanel";
import BacktestingPanel from "./src/BacktestingPanel";
import StrategyPlaybookPanel from "./src/StrategyPlaybookPanel";
import { calculateJournalStats, calculateOutcomeBreakdowns, calculateSetupBreakdowns, calculateConfluenceBreakdowns } from "./src/analytics";
import { ICT_SETUP_PRESETS, ICT_CONFLUENCE_PRESETS, toggleConfluenceSelection } from "./src/ict-taxonomy";
import UniversalImportPanel from "./src/UniversalImportPanel";
import RiskCenterPanel from "./src/RiskCenterPanel";
import PropFirmTrackerPanel from "./src/PropFirmTrackerPanel";
import type { JournalTrade, Side, TradeExecution, ScreenshotAttachment } from "./src/storage.types";
import { validateTradeExecution, summarizeExecutionFees } from "./src/execution-ledger";
import { loadInstrumentSpecs } from "./src/instrument-specs";
import FinancialAnalyticsPanel from "./src/FinancialAnalyticsPanel";
import ReportExportPanel from "./src/ReportExportPanel";
import TradeCalendar from "./src/TradeCalendar";
import PerformanceCoachPanel from "./src/PerformanceCoachPanel";
import AdvancedAnalyticsPanel from "./src/AdvancedAnalyticsPanel";
import EconomicCalendarPanel from "./src/EconomicCalendarPanel";
import TelegramIntegrationPanel from "./src/TelegramIntegrationPanel";
import ExternalAICoachPanel from "./src/ExternalAICoachPanel";

function isPositiveDecimal(value: string) { return /^(?=.*[1-9])\d+(\.\d+)?$/.test(value); }

function Field(props: {
  label: string; value: string; onChangeText: (value: string) => void;
  placeholder: string; keyboardType?: "default" | "decimal-pad"; secureTextEntry?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput accessibilityLabel={props.label} value={props.value}
        onChangeText={props.onChangeText} placeholder={props.placeholder}
        placeholderTextColor="#7f8a9b" keyboardType={props.keyboardType ?? "default"}
        autoCapitalize={props.secureTextEntry ? "none" : "characters"} secureTextEntry={props.secureTextEntry}
        style={styles.input} />
    </View>
  );
}

export default function App() {
  const [trades, setTrades] = useState<JournalTrade[]>([]);
  const [executions, setExecutions] = useState<TradeExecution[]>([]);
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);
  const [tradeSearch, setTradeSearch] = useState("");
  const [tradeStatusFilter, setTradeStatusFilter] = useState<"all" | "open" | "closed">("all");
  const [executionAction, setExecutionAction] = useState<TradeExecution["action"]>("close");
  const [executionQuantity, setExecutionQuantity] = useState("");
  const [executionPrice, setExecutionPrice] = useState("");
  const [executionFee, setExecutionFee] = useState("0");
  const [executionCurrency, setExecutionCurrency] = useState("USD");
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "journal" | "analytics" | "tools" | "settings">("overview");
  const [saving, setSaving] = useState(false);
  const [symbol, setSymbol] = useState("XAUUSD");
  const [side, setSide] = useState<Side>("Long");
  const [entry, setEntry] = useState("");
  const [exit, setExit] = useState("");
  const [quantity, setQuantity] = useState("");
  const [initialRiskAmount, setInitialRiskAmount] = useState("");
  const [initialRiskCurrency, setInitialRiskCurrency] = useState("USD");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [backupText, setBackupText] = useState("");
  const [restoreText, setRestoreText] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [reviewSetup, setReviewSetup] = useState("");
  const [reviewConfluences, setReviewConfluences] = useState("");
  const [reviewEmotion, setReviewEmotion] = useState("neutral");
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewLesson, setReviewLesson] = useState("");
  const [disciplineScore, setDisciplineScore] = useState("3");
  const [ruleViolations, setRuleViolations] = useState("");
  const [maxFavorablePrice, setMaxFavorablePrice] = useState("");
  const [maxAdversePrice, setMaxAdversePrice] = useState("");
  const [reviewScreenshots, setReviewScreenshots] = useState<import("./src/storage.types").ScreenshotAttachment[]>([]);

  async function refreshTrades() {
    const [rows, fills] = await Promise.all([loadTrades(), loadExecutions()]);
    setTrades(rows);
    setExecutions(fills);
  }

  useEffect(() => {
    let active = true;
    Promise.all([loadTrades(), loadExecutions()]).then(([rows, fills]) => {
      if (active) { setTrades(rows); setExecutions(fills); }
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : "Unable to load your local journal.");
    }).finally(() => {
      if (active) setReady(true);
    });

    if (Platform.OS === "web" && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/service-worker.js").catch(() => {
        if (active) setMessage("Local journal storage is available, but offline app-shell caching could not be registered. Check that the app is served over HTTPS or localhost.");
      });
    }
    return () => { active = false; };
  }, []);

  const totalTrades = useMemo(() => trades.length, [trades]);
  const pendingTrades = useMemo(() => trades.filter(trade => trade.syncState === "pending").length, [trades]);
  const filteredTrades = useMemo(() => {
    const query = tradeSearch.trim().toLowerCase();
    return trades.filter(trade => {
      const isOpen = !trade.exit.trim();
      if (tradeStatusFilter === "open" && !isOpen) return false;
      if (tradeStatusFilter === "closed" && isOpen) return false;
      if (!query) return true;
      return [trade.symbol, trade.setup ?? "", ...(trade.confluences ?? []), trade.notes ?? "", trade.lesson ?? ""]
        .some(value => value.toLowerCase().includes(query));
    });
  }, [trades, tradeSearch, tradeStatusFilter]);
  // Count-based analytics only; monetary P&L requires instrument specifications and fees.
  const journalStats = useMemo(() => calculateJournalStats(trades), [trades]);
  const outcomeBreakdowns = useMemo(() => calculateOutcomeBreakdowns(trades), [trades]);
  const setupBreakdowns = useMemo(() => calculateSetupBreakdowns(trades), [trades]);
  const confluenceBreakdowns = useMemo(() => calculateConfluenceBreakdowns(trades), [trades]);
  const winRate = journalStats.winRate === null ? "—" : journalStats.winRate + "%";

  function toggleReviewConfluence(label: string) {
    const current = reviewConfluences.split(",").map(value => value.trim()).filter(Boolean);
    setReviewConfluences(toggleConfluenceSelection(current, label).join(", "));
  }

  async function addOrUpdateTrade() {
    const cleanSymbol = symbol.trim().toUpperCase();
    if (!cleanSymbol || !entry.trim() || !quantity.trim()) {
      setMessage("Enter a symbol, entry price and quantity. Exit price is optional.");
      return;
    }
    if (!isPositiveDecimal(entry.trim()) || !isPositiveDecimal(quantity.trim()) ||
        (exit.trim() && !isPositiveDecimal(exit.trim())) ||
        (maxFavorablePrice.trim() && !isPositiveDecimal(maxFavorablePrice.trim())) ||
        (maxAdversePrice.trim() && !isPositiveDecimal(maxAdversePrice.trim())) ||
        (disciplineScore.trim() && (!/^\d$/.test(disciplineScore.trim()) || Number(disciplineScore) < 1 || Number(disciplineScore) > 5)) ||
        ruleViolations.split(",").some(value => value.trim().length > 80) ||
        (initialRiskAmount.trim() && (!isPositiveDecimal(initialRiskAmount.trim()) || !/^[A-Z]{3}$/.test(initialRiskCurrency.trim().toUpperCase())))) {
      setMessage("Prices and quantity must be valid positive decimal values.");
      return;
    }
    const existing = editingId ? trades.find(trade => trade.id === editingId) : undefined;
    const trade: JournalTrade = {
      id: editingId ?? "trade-" + randomUUID(),
      symbol: cleanSymbol, side, entry: entry.trim(), exit: exit.trim(),
      quantity: quantity.trim(), createdAt: existing?.createdAt ?? new Date().toISOString(),
      ...(exit.trim() ? (existing?.exit.trim() ? (existing.closedAt ? { closedAt: existing.closedAt } : {}) : { closedAt: new Date().toISOString() }) : {}),
      syncState: "pending",
      ...(initialRiskAmount.trim() ? { initialRiskAmount: initialRiskAmount.trim(), initialRiskCurrency: initialRiskCurrency.trim().toUpperCase() } : {}),
      setup: reviewSetup.trim(),
      confluences: reviewConfluences.split(",").map(value => value.trim()).filter(Boolean).slice(0, 20),
      emotion: reviewEmotion, notes: reviewNotes.trim(), lesson: reviewLesson.trim(),
      ...(disciplineScore.trim() ? { disciplineScore: Number(disciplineScore) } : {}),
      ruleViolations: ruleViolations.split(",").map(value => value.trim()).filter(Boolean).slice(0, 20),
      ...(maxFavorablePrice.trim() ? { maxFavorablePrice: maxFavorablePrice.trim() } : {}),
      ...(maxAdversePrice.trim() ? { maxAdversePrice: maxAdversePrice.trim() } : {}),
      ...(reviewScreenshots.length ? { screenshots: reviewScreenshots } : {})
    };
    setSaving(true);
    try {
      await saveTrade(trade);
      await refreshTrades();
      setEntry(""); setExit(""); setQuantity(""); setInitialRiskAmount(""); setInitialRiskCurrency("USD"); setEditingId(null);
      setReviewSetup(""); setReviewConfluences(""); setReviewEmotion("neutral"); setReviewNotes(""); setReviewLesson("");
      setDisciplineScore("3"); setRuleViolations(""); setMaxFavorablePrice(""); setMaxAdversePrice(""); setReviewScreenshots([]);
      setMessage("Saved locally on this device. Your entry remains available offline.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this entry locally. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function beginEdit(trade: JournalTrade) {
    setEditingId(trade.id);
    setSymbol(trade.symbol);
    setSide(trade.side);
    setEntry(trade.entry);
    setExit(trade.exit);
    setQuantity(trade.quantity);
    setInitialRiskAmount(trade.initialRiskAmount ?? ""); setInitialRiskCurrency(trade.initialRiskCurrency ?? "USD");
    setReviewSetup(trade.setup ?? ""); setReviewConfluences((trade.confluences ?? []).join(", "));
    setReviewEmotion(trade.emotion ?? "neutral"); setReviewNotes(trade.notes ?? ""); setReviewLesson(trade.lesson ?? "");
    setDisciplineScore(trade.disciplineScore === undefined ? "" : String(trade.disciplineScore));
    setRuleViolations((trade.ruleViolations ?? []).join(", "));
    setMaxFavorablePrice(trade.maxFavorablePrice ?? ""); setMaxAdversePrice(trade.maxAdversePrice ?? ""); setReviewScreenshots(trade.screenshots ?? []);
    setMessage("Editing a local copy. Save changes to update the journal.");
  }

  async function confirmDelete(id: string) {
    try {
      await deleteTrade(id);
      await refreshTrades();
      if (editingId === id) {
        setEditingId(null); setEntry(""); setExit(""); setQuantity("");
      }
      setDeleteConfirmId(null);
      setMessage("Entry removed from this device and a deletion was queued for future sync.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete this entry.");
    }
  }

  async function addReviewScreenshots() {
    try {
      const remaining = 5 - reviewScreenshots.length;
      if (remaining <= 0) { setMessage("A trade can contain up to five screenshots."); return; }
      const picked = await DocumentPicker.getDocumentAsync({ type: "image/*", multiple: true, copyToCacheDirectory: true, base64: true });
      if (picked.canceled) return;
      const attachments: ScreenshotAttachment[] = [];
      for (const asset of picked.assets.slice(0, remaining)) {
        const mimeType = asset.mimeType;
        if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
          throw new Error("Use JPG, PNG or WebP screenshots. HEIC and other formats are not supported yet.");
        }
        if (asset.size !== undefined && asset.size > 1_000_000) throw new Error("Each screenshot must be 1 MB or smaller.");
        const base64 = Platform.OS === "web" ? asset.base64 : await new File(asset.uri).base64();
        if (!base64 || base64.length > 1_400_000) throw new Error("Screenshot is empty or exceeds the 1 MB limit.");
        attachments.push({ id: "shot-" + randomUUID(), name: asset.name.slice(0, 180), mimeType, base64, addedAt: new Date().toISOString() } as const);
      }
      setReviewScreenshots(old => [...old, ...attachments].slice(0, 5));
      setMessage(attachments.length + " screenshot(s) added locally. They will be included only in your encrypted backup, not cloud sync.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not attach screenshot.");
    }
  }

  async function addExecution() {
    if (!selectedTradeId) return;
    const execution: TradeExecution = {
      id: "execution-" + randomUUID(), tradeId: selectedTradeId,
      action: executionAction, occurredAt: new Date().toISOString(),
      quantity: executionQuantity.trim(), price: executionPrice.trim(),
      feeAmount: executionFee.trim(), feeCurrency: executionCurrency.trim().toUpperCase(),
      feeToAccountRate: null, source: "manual"
    };
    try {
      validateTradeExecution(execution);
      await saveExecution(execution);
      await refreshTrades();
      setExecutionQuantity(""); setExecutionPrice(""); setExecutionFee("0");
      setMessage("Execution saved locally. It is included in encrypted backups; queued for optional cloud sync.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save execution.");
    }
  }

  async function removeExecution(id: string) {
    try { await deleteExecution(id); await refreshTrades(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not delete execution."); }
  }

  async function applyOhlcExcursion(tradeId: string, maxFavorablePrice: string, maxAdversePrice: string) {
    const existing = trades.find(trade => trade.id === tradeId);
    if (!existing || !existing.exit.trim()) throw new Error("Select an existing closed trade before applying excursion values.");
    await saveTrade({ ...existing, maxFavorablePrice, maxAdversePrice, syncState: "pending" });
    await refreshTrades();
    setMessage("OHLC excursion values saved locally. They will be included in your encrypted backup and optional sync.");
  }

  async function exportBackup() {
    setBackupBusy(true);
    try {
      const specs = await loadInstrumentSpecs();
      const result = await createEncryptedBackup(trades, backupPassphrase, executions, specs);
      setBackupText(result);
      setMessage("Encrypted backup created. Copy and store it safely with your backup passphrase.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create encrypted backup.");
    } finally {
      setBackupBusy(false);
    }
  }

  async function importBackup() {
    setBackupBusy(true);
    try {
      const restored = await openEncryptedBackup(restoreText, backupPassphrase);
      // The platform adapter revalidates conflicts and commits trades, executions, specs and outbox events together.
      const restoredCounts = await restoreBackupData(restored.trades, restored.executions, restored.instrumentSpecs);
      await refreshTrades();
      setRestoreText("");
      setMessage(`Backup restored atomically. ${restoredCounts.newTrades} new trades, ${restoredCounts.newExecutions} new executions (${restoredCounts.identicalExecutions} identical skipped), and ${restoredCounts.newInstrumentSpecs} instrument specifications added.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not restore this backup.");
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}>
          <View><Text style={styles.eyebrow}>TRADING JOURNAL & ANALYTICS</Text><Text style={styles.brand}>SamFXBook</Text></View>
          <View style={styles.localBadge}><Text style={styles.localBadgeText}>OFFLINE READY</Text></View>
        </View>
        <View style={styles.navShell}>
          <View style={styles.navBrand}><Text style={styles.navBrandTitle}>WORKSPACE</Text><Text style={styles.navBrandSub}>Your trading command centre</Text></View>
          <View style={styles.navTabs}>
            {([
              ["overview", "Overview"], ["journal", "Journal"], ["analytics", "Analytics"], ["tools", "Tools"], ["settings", "Settings"]
            ] as const).map(([key, label]) => (
              <Pressable key={key} accessibilityRole="button" accessibilityState={{selected:activeTab===key}}
                onPress={()=>setActiveTab(key)} style={[styles.navTab, activeTab===key && styles.navTabActive]}>
                <Text style={[styles.navTabText, activeTab===key && styles.navTabTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {activeTab === "settings" ? <>
          <AuthPanel onWorkspaceReady={setWorkspaceId} />
          <CloudSyncPanel trades={trades} workspaceId={workspaceId} onTradesChanged={refreshTrades} />
          <TradingAccountsPanel workspaceId={workspaceId} />
        </> : null}
        {activeTab === "overview" ? <>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>YOUR TRADING WORKSPACE</Text>
          <Text style={styles.heroTitle}>Trade with clarity.</Text>
          <Text style={styles.heroCopy}>Record every decision. Review performance. Improve your process.</Text>
          <View style={styles.metrics}>
            <View style={styles.metric}><Text style={styles.metricValue}>{totalTrades}</Text><Text style={styles.metricLabel}>Journal entries</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{journalStats.closedEntries}</Text><Text style={styles.metricLabel}>Closed entries</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{journalStats.openEntries}</Text><Text style={styles.metricLabel}>Open entries</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{journalStats.unclassifiedEntries}</Text><Text style={styles.metricLabel}>Needs review</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{winRate}</Text><Text style={styles.metricLabel}>Win rate</Text></View>
          </View>
        </View>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>Performance breakdown</Text><Text style={styles.sectionSubtitle}>Closed-trade outcomes by instrument and direction.</Text></View></View>
        <View style={styles.panel}>
          <Text style={styles.label}>BY INSTRUMENT</Text>
          {outcomeBreakdowns.byInstrument.length === 0 ? <Text style={styles.empty}>Add valid closed trades to see instrument statistics.</Text> :
            outcomeBreakdowns.byInstrument.map(item => (
              <View key={item.label} style={styles.tradeRow}>
                <View style={styles.tradeMain}>
                  <Text style={styles.tradeSymbol}>{item.label}</Text>
                  <Text style={styles.tradeMeta}>{item.trades} closed · {item.wins} wins · {item.losses} losses · {item.breakeven} breakeven</Text>
                </View>
                <Text style={styles.tradePrice}>{item.winRate === null ? "—" : item.winRate + "%"}</Text>
              </View>
            ))}
          <View style={styles.backupDivider} />
          <Text style={styles.label}>BY DIRECTION</Text>
          {outcomeBreakdowns.byDirection.length === 0 ? <Text style={styles.empty}>No classified closed trades yet.</Text> :
            outcomeBreakdowns.byDirection.map(item => (
              <View key={item.label} style={styles.tradeRow}>
                <View style={styles.tradeMain}>
                  <Text style={styles.tradeSymbol}>{item.label}</Text>
                  <Text style={styles.tradeMeta}>{item.trades} closed · {item.wins} wins · {item.losses} losses · {item.breakeven} breakeven</Text>
                </View>
                <Text style={styles.tradePrice}>{item.winRate === null ? "—" : item.winRate + "%"}</Text>
              </View>
            ))}
          <Text style={styles.message}>Win rate is based on entry/exit price direction only. It is not monetary profitability or risk-adjusted performance.</Text>
        </View>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>Setup performance</Text><Text style={styles.sectionSubtitle}>Outcomes grouped by your recorded setup labels.</Text></View></View>
        <View style={styles.panel}>
          {setupBreakdowns.length === 0 ? <Text style={styles.empty}>Add a setup label to closed trades to compare your setups.</Text> :
            setupBreakdowns.map(item => (
              <View key={item.label} style={styles.tradeRow}>
                <View style={styles.tradeMain}>
                  <Text style={styles.tradeSymbol}>{item.label}</Text>
                  <Text style={styles.tradeMeta}>{item.trades} classified · {item.wins} wins · {item.losses} losses · {item.breakeven} breakeven</Text>
                </View>
                <Text style={styles.tradePrice}>{item.winRate === null ? "—" : item.winRate + "%"}</Text>
              </View>
            ))}
          <Text style={styles.message}>Price-direction outcomes only, not monetary P&L. Use consistent setup names for useful comparisons.</Text>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>ICT confluence performance</Text><Text style={styles.sectionSubtitle}>Compare only the confluence tags you recorded.</Text></View></View>
        <View style={styles.panel}>
          {confluenceBreakdowns.length === 0 ? <Text style={styles.empty}>Add confluence tags to closed trades to compare them.</Text> :
            confluenceBreakdowns.map(item => (
              <View key={item.label} style={styles.tradeRow}>
                <View style={styles.tradeMain}>
                  <Text style={styles.tradeSymbol}>{item.label}</Text>
                  <Text style={styles.tradeMeta}>{item.trades} tagged · {item.wins} wins · {item.losses} losses · {item.breakeven} breakeven</Text>
                </View>
                <Text style={styles.tradePrice}>{item.winRate === null ? "—" : item.winRate + "%"}</Text>
              </View>
            ))}
          <Text style={styles.message}>This is tag-based journaling analytics, not automated ICT pattern detection or a trading signal.</Text>
        </View>
        </View>
        </> : null}
        {activeTab === "analytics" ? <EconomicCalendarPanel trades={trades} workspaceId={workspaceId} /> : null}
        {activeTab === "overview" ? <><TradeCalendar trades={trades} /><PerformanceCoachPanel trades={trades} /></> : null}
        {activeTab === "analytics" ? <>
          <AdvancedAnalyticsPanel trades={trades} />
          <FinancialAnalyticsPanel trades={trades} executions={executions} />
          <ReportExportPanel trades={trades} />
        </> : null}
        {activeTab === "tools" ? <>
          <TelegramIntegrationPanel workspaceId={workspaceId} trades={trades} />
          <ExternalAICoachPanel workspaceId={workspaceId} />
          <RiskCenterPanel />
          <PropFirmTrackerPanel />
          <ChartReplayPanel />
          <OhlcExcursionPanel trades={trades} onApply={applyOhlcExcursion} />
          <BacktestingPanel />
          <StrategyPlaybookPanel />
        </> : null}
        {activeTab === "journal" ? <>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>{editingId ? "Edit journal entry" : "Quick journal"}</Text><Text style={styles.sectionSubtitle}>Entries save directly to this device.</Text></View></View>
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
          <Text style={styles.backupWarning}>Optional R-multiple input: record actual initial monetary risk, not a guessed stop distance.</Text>
          <View style={styles.twoColumns}>
            <View style={styles.column}><Field label="Initial risk amount (optional)" value={initialRiskAmount} onChangeText={setInitialRiskAmount} placeholder="Verified risk" keyboardType="decimal-pad" /></View>
            <View style={styles.column}><Field label="Risk currency" value={initialRiskCurrency} onChangeText={v=>setInitialRiskCurrency(v.toUpperCase())} placeholder="USD" /></View>
          </View>
          <View style={styles.reviewDivider} />
          <Text style={styles.sectionTitle}>Trade review</Text>
          <Text style={styles.backupWarning}>Optional process notes. Stored locally and in encrypted backups. Cloud review sync requires the review-metadata migration on the selected workspace.</Text>
          <Field label="Setup / strategy" value={reviewSetup} onChangeText={setReviewSetup} placeholder="e.g. OTE continuation" />
          <Text style={styles.label}>Quick setup presets</Text>
          <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginBottom:10}}>
            {ICT_SETUP_PRESETS.map(value => <Pressable key={value} onPress={() => setReviewSetup(value)} style={{padding:7,borderRadius:7,backgroundColor:reviewSetup===value?"#28735d":"#263b59"}}><Text style={{color:"white",fontSize:10}}>{value}</Text></Pressable>)}
          </View>
          <Field label="Confluences (comma-separated)" value={reviewConfluences} onChangeText={setReviewConfluences} placeholder="Liquidity sweep, CISD, FVG, SMT" />
          <Text style={styles.label}>Common ICT confluence tags</Text>
          <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginBottom:10}}>
            {ICT_CONFLUENCE_PRESETS.map(value => {
              const selected = reviewConfluences.split(",").some(item => item.trim().toLowerCase() === value.toLowerCase());
              return <Pressable key={value} onPress={() => toggleReviewConfluence(value)} style={{padding:7,borderRadius:7,backgroundColor:selected?"#28735d":"#263b59"}}><Text style={{color:"white",fontSize:10}}>{value}</Text></Pressable>;
            })}
          </View>
          <Text style={styles.label}>Emotional state</Text>
          <View style={styles.segment}>
            {(["neutral","calm","confident","anxious","impulsive","frustrated","disciplined"] as const).map(value => (
              <Pressable key={value} onPress={() => setReviewEmotion(value)} style={[styles.segmentButton, reviewEmotion === value && styles.segmentActive]}>
                <Text style={[styles.segmentText, reviewEmotion === value && styles.segmentTextActive]}>{value}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Discipline score (1–5)</Text>
          <View style={styles.segment}>
            {(["1","2","3","4","5"] as const).map(value => <Pressable key={value} onPress={() => setDisciplineScore(value)} style={[styles.segmentButton, disciplineScore === value && styles.segmentActive]}><Text style={[styles.segmentText, disciplineScore === value && styles.segmentTextActive]}>{value}</Text></Pressable>)}
          </View>
          <Field label="Rule violations (comma-separated)" value={ruleViolations} onChangeText={setRuleViolations} placeholder="e.g. overtrading, early entry, moved stop" />
          <Text style={styles.label}>Observed intratrade extremes (optional)</Text>
          <Text style={styles.backupWarning}>Record actual highest favorable and lowest adverse traded prices from your chart. These are manual observations, not reconstructed market data.</Text>
          <View style={styles.twoColumns}>
            <View style={styles.column}><Field label="Maximum favorable price" value={maxFavorablePrice} onChangeText={setMaxFavorablePrice} placeholder="Observed high / low" keyboardType="decimal-pad" /></View>
            <View style={styles.column}><Field label="Maximum adverse price" value={maxAdversePrice} onChangeText={setMaxAdversePrice} placeholder="Observed low / high" keyboardType="decimal-pad" /></View>
          </View>
          <Text style={styles.label}>Trade screenshots (up to 5 · 1 MB each)</Text>
          <Text style={styles.backupWarning}>Screenshots are stored on this device and included in encrypted backups. They are intentionally excluded from cloud sync.</Text>
          <Pressable accessibilityRole="button" onPress={() => void addReviewScreenshots()} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Add screenshot(s)</Text></Pressable>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {reviewScreenshots.map(shot => <View key={shot.id} style={{ width: 92 }}>
              <Image source={{ uri: "data:" + shot.mimeType + ";base64," + shot.base64 }} style={{ width: 88, height: 72, borderRadius: 7, backgroundColor: "#0b1524" }} />
              <Text numberOfLines={1} style={{ color: "#9aacc1", fontSize: 9, marginTop: 3 }}>{shot.name}</Text>
              <Pressable accessibilityRole="button" onPress={() => setReviewScreenshots(old => old.filter(item => item.id !== shot.id))}><Text style={{ color: "#efaaaa", fontSize: 9, marginTop: 3 }}>Remove</Text></Pressable>
            </View>)}
          </View>
          <Text style={styles.label}>Trade notes</Text>
          <TextInput multiline value={reviewNotes} onChangeText={setReviewNotes} placeholder="What did you see? Why did you take this trade?" placeholderTextColor="#7f8a9b" style={[styles.input, styles.reviewInput]} />
          <Text style={styles.label}>Lesson / next action</Text>
          <TextInput multiline value={reviewLesson} onChangeText={setReviewLesson} placeholder="What will you repeat or change next time?" placeholderTextColor="#7f8a9b" style={[styles.input, styles.reviewInput]} />
          <Pressable accessibilityRole="button" disabled={!ready || saving} onPress={addOrUpdateTrade} style={[styles.primaryButton, (!ready || saving) && styles.disabledButton]}>
            <Text style={styles.primaryButtonText}>{!ready ? "Loading local journal…" : saving ? "Saving…" : editingId ? "Save changes" : "Save journal entry"}</Text>
          </Pressable>
          {editingId ? <Pressable onPress={() => { setEditingId(null); setEntry(""); setExit(""); setQuantity(""); setInitialRiskAmount(""); setInitialRiskCurrency("USD"); }} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Cancel editing</Text></Pressable> : null}
          {message ? <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text> : null}
        </View>
        <View style={styles.sectionHeading}>
          <View><Text style={styles.sectionTitle}>Recent journal</Text><Text style={styles.sectionSubtitle}>Stored locally, including while offline.</Text></View>
          <Text style={styles.count}>{filteredTrades.length} / {totalTrades} entries</Text>
        </View>
        <View style={styles.panel}>
          <Field label="Search symbol, setup, confluence or notes" value={tradeSearch} onChangeText={setTradeSearch} placeholder="e.g. XAUUSD, liquidity sweep" />
          <Text style={styles.label}>FILTER BY STATUS</Text>
          <View style={styles.segment}>
            {(["all", "open", "closed"] as const).map(value => <Pressable key={value} onPress={() => setTradeStatusFilter(value)} style={[styles.segmentButton, tradeStatusFilter === value && styles.segmentActive]}><Text style={[styles.segmentText, tradeStatusFilter === value && styles.segmentTextActive]}>{value === "all" ? "All" : value === "open" ? "Open" : "Closed"}</Text></Pressable>)}
          </View>
          {!ready ? <Text style={styles.empty}>Loading saved entries…</Text> : trades.length === 0 ? <Text style={styles.empty}>No trades yet. Your first entry will be saved on this device.</Text> : filteredTrades.length === 0 ? <Text style={styles.empty}>No entries match these filters. Clear the search or choose All.</Text> :
            filteredTrades.map((trade, index) => (
              <View key={trade.id} style={[styles.tradeRow, index > 0 && styles.tradeBorder]}>
                <View style={styles.tradeMain}>
                  <Text style={styles.tradeSymbol}>{trade.symbol}</Text>
                  <Text style={styles.tradeMeta}>{trade.side} · Qty {trade.quantity}</Text>
                  {trade.closedAt ? <Text style={styles.tradeMeta}>Closed · {new Date(trade.closedAt).toLocaleString()}</Text> : trade.exit ? <Text style={styles.tradeMeta}>Close time not recorded</Text> : null}
                  {trade.setup ? <Text style={styles.reviewMeta}>SETUP · {trade.setup}</Text> : null}
                  {trade.confluences?.length ? <Text style={styles.tradeMeta}>{trade.confluences.join(" · ")}</Text> : null}
                  {trade.emotion && trade.emotion !== "neutral" ? <Text style={styles.tradeMeta}>State · {trade.emotion}</Text> : null}
                  {trade.notes ? <Text style={styles.tradeMeta} numberOfLines={2}>{trade.notes}</Text> : null}
                  {trade.lesson ? <Text style={styles.tradeMeta} numberOfLines={2}>Lesson · {trade.lesson}</Text> : null}
                  {trade.screenshots?.length ? <View style={{ flexDirection: "row", gap: 6, marginTop: 7 }}>{trade.screenshots.map(shot => <Image key={shot.id} source={{ uri: "data:" + shot.mimeType + ";base64," + shot.base64 }} style={{ width: 54, height: 44, borderRadius: 5 }} />)}</View> : null}
                  <Text style={styles.draftLabel}>{trade.syncState === "synced" ? "SYNCED" : "SAVED ON DEVICE"}</Text>
                  {deleteConfirmId === trade.id ? <View style={styles.confirmRow}>
                    <Text style={styles.confirmText}>Delete this entry?</Text>
                    <Pressable onPress={() => confirmDelete(trade.id)}><Text style={styles.deleteText}>Confirm</Text></Pressable>
                    <Pressable onPress={() => setDeleteConfirmId(null)}><Text style={styles.secondaryText}>Cancel</Text></Pressable>
                  </View> : <View style={styles.actionRow}>
                    <Pressable onPress={() => beginEdit(trade)}><Text style={styles.actionText}>Edit</Text></Pressable>
                    <Pressable onPress={() => setSelectedTradeId(trade.id)}><Text style={styles.actionText}>Executions ({executions.filter(item => item.tradeId === trade.id).length})</Text></Pressable>
                    <Pressable onPress={() => setDeleteConfirmId(trade.id)}><Text style={styles.deleteText}>Delete</Text></Pressable>
                  </View>}
                </View>
                <View style={styles.tradePrices}><Text style={styles.tradePrice}>{trade.entry} → {trade.exit || "Open"}</Text></View>
              </View>
            ))
          }
        </View>
        {selectedTradeId ? <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Execution ledger · {trades.find(item => item.id === selectedTradeId)?.symbol ?? "Trade"}</Text>
          <Text style={styles.backupWarning}>Record partial opens/closes and adjustments as separate fills. Fees remain grouped by their entered currency; no FX conversion or monetary P&L is inferred.</Text>
          <Text style={styles.label}>Execution type</Text>
          <View style={styles.segment}>
            {(["open", "close", "adjustment"] as const).map(value => (
              <Pressable key={value} onPress={() => setExecutionAction(value)} style={[styles.segmentButton, executionAction === value && styles.segmentActive]}>
                <Text style={[styles.segmentText, executionAction === value && styles.segmentTextActive]}>{value}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.twoColumns}>
            <View style={styles.column}><Field label="Fill quantity" value={executionQuantity} onChangeText={setExecutionQuantity} placeholder="0.05" keyboardType="decimal-pad" /></View>
            <View style={styles.column}><Field label="Fill price" value={executionPrice} onChangeText={setExecutionPrice} placeholder="2655.25" keyboardType="decimal-pad" /></View>
          </View>
          <View style={styles.twoColumns}>
            <View style={styles.column}><Field label="Fee amount" value={executionFee} onChangeText={setExecutionFee} placeholder="0" keyboardType="decimal-pad" /></View>
            <View style={styles.column}><Field label="Fee currency" value={executionCurrency} onChangeText={setExecutionCurrency} placeholder="USD" /></View>
          </View>
          <Pressable accessibilityRole="button" onPress={addExecution} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Save execution</Text></Pressable>
          {executions.filter(item => item.tradeId === selectedTradeId).map(item => (
            <View key={item.id} style={styles.tradeRow}>
              <View style={styles.tradeMain}>
                <Text style={styles.tradeSymbol}>{item.action.toUpperCase()} · {item.quantity} @ {item.price}</Text>
                <Text style={styles.tradeMeta}>Fee {item.feeAmount} {item.feeCurrency} · {new Date(item.occurredAt).toLocaleString()}</Text>
              </View>
              <Pressable onPress={() => removeExecution(item.id)}><Text style={styles.deleteText}>Delete</Text></Pressable>
            </View>
          ))}
          {summarizeExecutionFees(executions.filter(item => item.tradeId === selectedTradeId)).map(item => (
            <Text key={item.currency} style={styles.tradeMeta}>Total recorded fees: {item.totalFee} {item.currency} ({item.executions} fills)</Text>
          ))}
          <Pressable onPress={() => setSelectedTradeId(null)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Close execution ledger</Text></Pressable>
        </View> : null}
        </> : null}
        {activeTab === "journal" ? <UniversalImportPanel onImported={refreshTrades} /> : null}
        {activeTab === "settings" ? <>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>Encrypted backup & restore</Text><Text style={styles.sectionSubtitle}>Protect local journal data independently of cloud sync.</Text></View></View>
        <View style={styles.panel}>
          <Field label="Backup passphrase (minimum 12 characters)" value={backupPassphrase} onChangeText={setBackupPassphrase} placeholder="Create or enter a strong passphrase" secureTextEntry />
          <Pressable accessibilityRole="button" disabled={backupBusy || trades.length === 0} onPress={exportBackup} style={[styles.primaryButton, (backupBusy || trades.length === 0) && styles.disabledButton]}>
            <Text style={styles.primaryButtonText}>{backupBusy ? "Working…" : "Create encrypted backup"}</Text>
          </Pressable>
          {backupText ? <>
            <Text style={styles.label}>Encrypted backup data — copy and store this safely</Text>
            <TextInput multiline value={backupText} onChangeText={setBackupText} selectTextOnFocus style={[styles.input, styles.backupText]} />
          </> : null}
          <View style={styles.backupDivider}/>
          <Text style={styles.label}>Restore from encrypted backup</Text>
          <TextInput multiline value={restoreText} onChangeText={setRestoreText} placeholder="Paste your SamFXBook encrypted backup here" placeholderTextColor="#7f8a9b" style={[styles.input, styles.backupText]} />
          <Pressable accessibilityRole="button" disabled={backupBusy || !restoreText.trim()} onPress={importBackup} style={[styles.secondaryButton, (backupBusy || !restoreText.trim()) && styles.disabledButton]}>
            <Text style={styles.secondaryButtonText}>Verify and restore backup</Text>
          </Pressable>
          <Text style={styles.backupWarning}>The backup is encrypted; the live local database is not separately encrypted at rest and relies on device/browser storage protections. Your passphrase is never stored or sent. If you lose it, this backup cannot be decrypted. Keep a separate copy of the passphrase.</Text>
        </View>
        </> : null}
        <Text style={styles.footer}>SamFXBook 2.0 · Offline-first journal · No trade execution</Text>
        <Text style={styles.disclaimer}>Your journal is saved locally. {pendingTrades} entr{pendingTrades === 1 ? "y is" : "ies are"} waiting for cloud sync. Cloud sync is optional; sign in and map trades to a workspace to enable it.</Text>
        {Platform.OS === "web" ? <Text style={styles.webHint}>Web offline support requires one successful online visit and browser storage enabled. Do not clear site data before exporting a backup.</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b1220" },
  page: { width: "100%", maxWidth: 1320, alignSelf: "center", padding: 22, paddingBottom: 48 },
  navShell: { backgroundColor: "#101c2d", borderColor: "#263b55", borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 22 },
  navBrand: { marginBottom: 10, paddingHorizontal: 4 },
  navBrandTitle: { color: "#8fbce8", fontSize: 9, fontWeight: "900", letterSpacing: 1.7 },
  navBrandSub: { color: "#dce7f3", fontSize: 13, fontWeight: "800", marginTop: 4 },
  navTabs: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  navTab: { borderRadius: 9, borderWidth: 1, borderColor: "#2a405b", backgroundColor: "#0b1524", paddingVertical: 10, paddingHorizontal: 16 },
  navTabActive: { backgroundColor: "#1e4163", borderColor: "#4b8fc4" },
  navTabText: { color: "#91a3b9", fontSize: 12, fontWeight: "700" },
  navTabTextActive: { color: "#f2f8ff" },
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
  secondaryButton: { borderColor: "#36516e", borderWidth: 1, borderRadius: 10, alignItems: "center", paddingVertical: 11, marginTop: 9 },
  secondaryButtonText: { color: "#b9d7f1", fontWeight: "800", fontSize: 12 },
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
  actionRow: { flexDirection: "row", gap: 18, marginTop: 8 },
  actionText: { color: "#8fc7f3", fontSize: 11, fontWeight: "700" },
  deleteText: { color: "#ef9a9a", fontSize: 11, fontWeight: "700" },
  secondaryText: { color: "#9aaabd", fontSize: 11, fontWeight: "700" },
  confirmRow: { flexDirection: "row", gap: 12, alignItems: "center", marginTop: 8, flexWrap: "wrap" },
  confirmText: { color: "#d6e1ed", fontSize: 11 },
  backupText: { minHeight: 100, maxHeight: 190, textAlignVertical: "top", fontSize: 10, marginBottom: 12 },
  backupDivider: { height: 1, backgroundColor: "#26384e", marginVertical: 18 },
  reviewDivider: { height: 1, backgroundColor: "#26384e", marginVertical: 16 },
  reviewInput: { minHeight: 76, maxHeight: 180, textAlignVertical: "top", marginBottom: 12 },
  reviewMeta: { color: "#9bc6eb", fontSize: 10, fontWeight: "800", marginTop: 5 },
  backupWarning: { color: "#8d9caf", fontSize: 10, lineHeight: 15, marginTop: 12 },
  footer: { color: "#8fa2bd", textAlign: "center", fontSize: 11, fontWeight: "700", marginTop: 4 },
  disclaimer: { color: "#65778e", textAlign: "center", fontSize: 10, lineHeight: 15, marginTop: 7, maxWidth: 600, alignSelf: "center" },
  webHint: { color: "#53657b", textAlign: "center", fontSize: 9, marginTop: 10 }
});
