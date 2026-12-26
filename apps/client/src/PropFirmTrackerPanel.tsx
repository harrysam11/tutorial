import React, { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { calculatePropFirmRules, type PropFirmRuleInput, type PropFirmRuleResult } from "./prop-firm";

const KEY = "samfxbook.prop-firm-rules.v1";
const INITIAL: PropFirmRuleInput = {
  initialBalance: "", dailyStartBalance: "", currentEquity: "",
  maxDailyLossPercent: "5", maxOverallLossPercent: "10", profitTargetPercent: "8"
};

function Input({ label, value, onChangeText, placeholder }: {
  label: string; value: string; onChangeText: (value: string) => void; placeholder: string;
}) {
  return <View style={{ flex: 1, minWidth: 130, marginTop: 10 }}>
    <Text style={{ color: "#b8c5d5", fontSize: 10, fontWeight: "700", marginBottom: 5 }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText}
      keyboardType="decimal-pad" placeholder={placeholder} placeholderTextColor="#7f8a9b"
      style={{ color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 8, padding: 10 }} />
  </View>;
}

export default function PropFirmTrackerPanel() {
  const [input, setInput] = useState<PropFirmRuleInput>(INITIAL);
  const [result, setResult] = useState<PropFirmRuleResult | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY).then(raw => {
      if (!active || !raw) return;
      const saved = JSON.parse(raw) as Partial<PropFirmRuleInput>;
      setInput({ ...INITIAL, ...saved });
    }).catch(() => { if (active) setMessage("Saved rule settings could not be loaded."); });
    return () => { active = false; };
  }, []);

  function update<K extends keyof PropFirmRuleInput>(key: K, value: string) {
    setInput(old => ({ ...old, [key]: value }));
    setResult(null);
  }

  function calculate() {
    try {
      setResult(calculatePropFirmRules(input));
      setMessage("Rule estimate calculated from the balances and percentages you entered.");
    } catch (error) {
      setResult(null);
      setMessage(error instanceof Error ? error.message : "Could not calculate prop-firm rules.");
    }
  }

  async function save() {
    try {
      await AsyncStorage.setItem(KEY, JSON.stringify(input));
      setMessage("Prop-firm rule settings saved locally on this device.");
    } catch {
      setMessage("Could not save rule settings on this device.");
    }
  }

  const button = (label: string, action: () => void) => <Pressable accessibilityRole="button" onPress={action}
    style={{ backgroundColor: "#263b59", padding: 11, borderRadius: 8, marginTop: 10 }}>
    <Text style={{ color: "white", fontWeight: "700", textAlign: "center" }}>{label}</Text>
  </Pressable>;

  const metric = (label: string, value: string, danger = false) => <View style={{ flex: 1, minWidth: 125, backgroundColor: "#0b1524", borderRadius: 8, padding: 10 }}>
    <Text style={{ color: "#91a3b9", fontSize: 9 }}>{label}</Text>
    <Text style={{ color: danger ? "#ffb0a8" : "#f4f7fb", fontSize: 14, fontWeight: "800", marginTop: 4 }}>{value}</Text>
  </View>;

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>Prop-firm rule tracker</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 5 }}>
      Manual account-rule calculator. Enter the exact firm's balance/equity basis and reset rules before relying on the estimate.
    </Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Input label="Initial account balance" value={input.initialBalance} onChangeText={v => update("initialBalance", v)} placeholder="e.g. 10000" />
      <Input label="Today's starting balance" value={input.dailyStartBalance} onChangeText={v => update("dailyStartBalance", v)} placeholder="e.g. 10000" />
      <Input label="Current equity / balance" value={input.currentEquity} onChangeText={v => update("currentEquity", v)} placeholder="e.g. 9850" />
      <Input label="Maximum daily loss (%)" value={input.maxDailyLossPercent} onChangeText={v => update("maxDailyLossPercent", v)} placeholder="5" />
      <Input label="Maximum overall loss (%)" value={input.maxOverallLossPercent} onChangeText={v => update("maxOverallLossPercent", v)} placeholder="10" />
      <Input label="Profit target (%)" value={input.profitTargetPercent} onChangeText={v => update("profitTargetPercent", v)} placeholder="8" />
    </View>
    {button("Calculate rule limits", calculate)}
    {result ? <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {metric("Daily loss used", result.dailyLossAmount, result.dailyLimitReached)}
        {metric("Daily loss remaining", result.dailyLossRemaining, result.dailyLimitReached)}
        {metric("Daily loss limit", result.dailyLossLimit)}
        {metric("Overall drawdown", result.overallDrawdownAmount, result.overallLimitReached)}
        {metric("Overall loss remaining", result.overallLossRemaining, result.overallLimitReached)}
        {metric("Overall loss limit", result.overallLossLimit)}
        {metric("Profit target", result.profitTargetAmount)}
        {metric("Profit target remaining", result.profitTargetRemaining, result.targetReached)}
      </View>
      <Text style={{ color: result.dailyLimitReached || result.overallLimitReached ? "#ffb0a8" : result.targetReached ? "#a9ddc7" : "#e5c98d", fontWeight: "800", fontSize: 11, marginTop: 12 }}>
        {result.dailyLimitReached ? "Daily loss threshold reached" : result.overallLimitReached ? "Overall loss threshold reached" : result.targetReached ? "Profit target reached" : "Within the entered balance-based limits"}
      </Text>
    </> : null}
    {button("Save rule settings locally", () => void save())}
    {message ? <Text accessibilityLiveRegion="polite" style={{ color: "#9fc9e9", fontSize: 10, lineHeight: 15, marginTop: 9 }}>{message}</Text> : null}
    <Text style={{ color: "#71849b", fontSize: 9, lineHeight: 14, marginTop: 10 }}>
      This is not a live broker connection or a certified breach detector. It does not include floating P&L, commissions, swaps, trailing/high-water-mark drawdown, news restrictions, consistency rules, minimum trading days or firm-specific reset times. Use the firm's official rulebook.
    </Text>
  </View>;
}
