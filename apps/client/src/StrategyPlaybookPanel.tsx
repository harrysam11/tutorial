import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "samfxbook.strategy-playbook.v1";
const PLAYBOOKS: Record<string, string[]> = {
  "OTE continuation": ["Higher-timeframe directional bias is defined", "Liquidity target is identified", "Displacement confirms directional intent", "Price retraces into the 62–79% OTE zone", "Invalidation and planned risk are defined"],
  "Liquidity sweep reversal": ["External or equal-high/low liquidity is marked", "Price takes the planned liquidity level", "Displacement follows the sweep", "Market structure shift is confirmed", "Entry, invalidation and target are defined"],
  "CISD displacement": ["Relevant dealing range is marked", "Liquidity event or catalyst is identified", "Displacement closes through the selected level", "Retracement entry is planned", "Risk and invalidation are defined"],
  "FVG retracement": ["Directional bias and target are defined", "Displacement creates a clear fair value gap", "Gap boundaries are recorded", "Retracement reaches the planned entry zone", "Invalidation and risk are defined"],
  "Order Block mitigation": ["Structure shift or displacement is present", "Originating candle range is marked", "Zone is fresh or mitigation count is recorded", "Entry confirmation is defined", "Invalidation and target are defined"],
  "SMT divergence": ["Correlated instruments are selected", "Comparison uses the same timeframe", "One instrument takes liquidity while the other does not", "Directional structure confirms the idea", "Risk and invalidation are defined"]
};

export default function StrategyPlaybookPanel() {
  const names = Object.keys(PLAYBOOKS);
  const [selected, setSelected] = useState(names[0]!);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY).then(raw => {
      if (!active || !raw) return;
      const saved = JSON.parse(raw) as { selected?: string; checked?: Record<string, boolean> };
      if (saved.selected && PLAYBOOKS[saved.selected]) setSelected(saved.selected);
      if (saved.checked && typeof saved.checked === "object") setChecked(saved.checked);
    }).catch(() => { if (active) setNotice("Saved playbook checklist could not be loaded."); });
    return () => { active = false; };
  }, []);

  const criteria = PLAYBOOKS[selected] ?? [];
  const score = useMemo(() => criteria.filter((_, index) => checked[selected + ":" + index]).length, [criteria, checked, selected]);

  function choose(name: string) { setSelected(name); setNotice(""); }
  function toggle(index: number) {
    const key = selected + ":" + index;
    setChecked(old => ({ ...old, [key]: !old[key] }));
  }
  async function save() {
    try {
      await AsyncStorage.setItem(KEY, JSON.stringify({ selected, checked }));
      setNotice("Checklist saved locally on this device.");
    } catch {
      setNotice("Could not save this checklist.");
    }
  }

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>ICT strategy playbooks</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 5 }}>Structured pre-trade checklists for common setups. These help standardize manual review; they do not scan charts or generate trading signals.</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
      {names.map(name => <Pressable key={name} onPress={() => choose(name)}
        style={{ backgroundColor: selected === name ? "#28735d" : "#263b59", borderRadius: 7, padding: 8 }}>
        <Text style={{ color: "white", fontSize: 9, fontWeight: "700" }}>{name}</Text>
      </Pressable>)}
    </View>
    <View style={{ backgroundColor: "#0b1524", borderRadius: 9, padding: 12, marginTop: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: "#f4f7fb", fontSize: 12, fontWeight: "800" }}>{selected}</Text>
        <Text style={{ color: "#9fc9e9", fontSize: 11, fontWeight: "800" }}>{score}/{criteria.length} checked</Text>
      </View>
      {criteria.map((item, index) => {
        const active = Boolean(checked[selected + ":" + index]);
        return <Pressable key={item} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => toggle(index)}
          style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 10, borderBottomWidth: index === criteria.length - 1 ? 0 : 1, borderBottomColor: "#26384e" }}>
          <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: active ? "#70c6a0" : "#71849b", backgroundColor: active ? "#28735d" : "transparent", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "white", fontSize: 12 }}>{active ? "✓" : ""}</Text>
          </View>
          <Text style={{ color: active ? "#a9ddc7" : "#c5d2e3", fontSize: 10, flex: 1 }}>{item}</Text>
        </Pressable>;
      })}
      <Pressable accessibilityRole="button" onPress={() => void save()} style={{ backgroundColor: "#263b59", padding: 10, borderRadius: 8, marginTop: 10 }}>
        <Text style={{ color: "white", textAlign: "center", fontWeight: "700", fontSize: 11 }}>Save checklist</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => setChecked(old => {
        const next = { ...old };
        criteria.forEach((_, index) => { delete next[selected + ":" + index]; });
        return next;
      })} style={{ padding: 8, marginTop: 4 }}>
        <Text style={{ color: "#9fc9e9", textAlign: "center", fontSize: 10 }}>Reset this checklist</Text>
      </Pressable>
    </View>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: "#9fc9e9", fontSize: 10, marginTop: 8 }}>{notice}</Text> : null}
    <Text style={{ color: "#71849b", fontSize: 9, lineHeight: 14, marginTop: 9 }}>A checked item is a self-attestation, not a verified market condition. Always validate your own chart, timeframe, execution plan and risk.</Text>
  </View>;
}
