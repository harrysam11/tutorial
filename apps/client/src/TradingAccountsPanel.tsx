import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { getSupabase } from "./supabase";

type Account = { id: string; name: string; broker_label: string | null; account_type: string; base_currency: string; timezone: string };

export default function TradingAccountsPanel({ workspaceId }: { workspaceId: string | null }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [name, setName] = useState("Manual Trading Account");
  const [broker, setBroker] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [kind, setKind] = useState<"manual" | "demo" | "live" | "funded">("manual");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    if (!workspaceId) { setAccounts([]); return; }
    const { data, error } = await getSupabase().from("trading_accounts")
      .select("id,name,broker_label,account_type,base_currency,timezone")
      .eq("workspace_id", workspaceId).order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    setAccounts((data ?? []) as Account[]);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    if (!workspaceId) { setAccounts([]); return; }
    void (async () => {
      try {
        const { data, error } = await getSupabase().from("trading_accounts")
          .select("id,name,broker_label,account_type,base_currency,timezone")
          .eq("workspace_id", workspaceId).order("created_at", { ascending: true });
        if (!active) return;
        if (error) setNotice(error.message);
        else setAccounts((data ?? []) as Account[]);
      } catch (error) {
        if (active) setNotice(error instanceof Error ? error.message : "Could not load accounts.");
      }
    })();
    return () => { active = false; };
  }, [workspaceId]);

  async function create() {
    const cleanName = name.trim();
    const base = currency.trim().toUpperCase();
    if (!workspaceId) { setNotice("Sign in and select a workspace to manage cloud accounts."); return; }
    if (!cleanName || cleanName.length > 100 || !/^[A-Z]{3}$/.test(base)) {
      setNotice("Enter an account name and a valid three-letter base currency."); return;
    }
    setBusy(true); setNotice("");
    try {
      const { error } = await getSupabase().from("trading_accounts").insert({
        workspace_id: workspaceId, name: cleanName,
        broker_label: broker.trim() || null, account_type: kind,
        base_currency: base, timezone: "UTC"
      });
      if (error) throw new Error(error.message);
      await refresh();
      setName("Manual Trading Account"); setBroker(""); setCurrency("USD"); setKind("manual");
      setNotice("Trading account created in the selected workspace.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create trading account.");
    } finally { setBusy(false); }
  }

  const button = (label: string, action: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
    style={{ backgroundColor: disabled ? "#405064" : "#263b59", padding: 11, borderRadius: 8, marginTop: 10, opacity: disabled ? 0.6 : 1 }}>
    <Text style={{ color: "white", fontWeight: "700", textAlign: "center" }}>{label}</Text>
  </Pressable>;
  const field = (label: string, value: string, change: (v: string) => void, placeholder: string) => <View style={{ flex: 1, minWidth: 130, marginTop: 9 }}>
    <Text style={{ color: "#b8c5d5", fontSize: 10, fontWeight: "700", marginBottom: 5 }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={change} placeholder={placeholder} placeholderTextColor="#7f8a9b"
      style={{ color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 8, padding: 10 }} />
  </View>;

  return <View style={{ backgroundColor: "#111d2e", borderColor: "#24354b", borderWidth: 1, borderRadius: 16, padding: 17, marginBottom: 27 }}>
    <Text style={{ color: "#f4f7fb", fontSize: 18, fontWeight: "800" }}>Trading accounts</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 5 }}>
      Create and view manual, demo, live or funded account profiles inside the active cloud workspace. Account creation requires a signed-in role with permission.
    </Text>
    {!workspaceId ? <Text style={{ color: "#e5c98d", fontSize: 11, marginTop: 10 }}>Sign in and select a workspace to manage synced account profiles. Local journaling remains available.</Text> : <>
      {accounts.map(account => <View key={account.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#26384e" }}>
        <Text style={{ color: "#f4f7fb", fontWeight: "700", fontSize: 12 }}>{account.name}</Text>
        <Text style={{ color: "#9fc9e9", fontSize: 10, marginTop: 3 }}>{account.account_type.toUpperCase()} · {account.base_currency}{account.broker_label ? " · " + account.broker_label : ""}</Text>
        <Text selectable style={{ color: "#71849b", fontSize: 9, marginTop: 3 }}>{account.id}</Text>
      </View>)}
      {!accounts.length ? <Text style={{ color: "#8fa0b5", fontSize: 10, marginTop: 8 }}>No cloud accounts in this workspace yet.</Text> : null}
      <Text style={{ color: "#d6e1ed", fontSize: 12, fontWeight: "800", marginTop: 14 }}>Add account</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {field("Account name", name, setName, "My funded account")}
        {field("Broker / firm (optional)", broker, setBroker, "Broker or prop firm")}
        {field("Base currency", currency, v => setCurrency(v.toUpperCase()), "USD")}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
        {(["manual", "demo", "live", "funded"] as const).map(value => <Pressable key={value} onPress={() => setKind(value)}
          style={{ backgroundColor: kind === value ? "#28735d" : "#263b59", padding: 9, borderRadius: 7 }}>
          <Text style={{ color: "white", fontSize: 10, fontWeight: "700" }}>{value.toUpperCase()}</Text>
        </Pressable>)}
      </View>
      {button(busy ? "Creating…" : "Create trading account", () => void create(), busy)}
    </>}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: "#9fc9e9", fontSize: 10, lineHeight: 15, marginTop: 9 }}>{notice}</Text> : null}
  </View>;
}
