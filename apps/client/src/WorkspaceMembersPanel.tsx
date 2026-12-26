import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { currentSession, getSupabase } from "./supabase";

type Role = "owner" | "admin" | "editor" | "analyst" | "viewer";
type Member = { user_id: string; role: Role; email: string | null; email_confirmed: boolean; created_at: string };
const assignable: Role[] = ["admin", "editor", "analyst", "viewer"];

async function callWorkspaceAdmin(body: Record<string, unknown>) {
  const { data, error } = await getSupabase().functions.invoke("workspace-admin", { body });
  if (error) throw new Error(error.message || "Workspace administration request failed.");
  if (data?.error) throw new Error(String(data.error));
  return data;
}

export default function WorkspaceMembersPanel({ workspaceId }: { workspaceId: string | null }) {
  const [actorRole, setActorRole] = useState<Role | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("editor");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [removeId, setRemoveId] = useState<string | null>(null);\n  const [transferId, setTransferId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!workspaceId) { setActorRole(null); setMembers([]); return; }
    const result = await callWorkspaceAdmin({ action: "list", workspace_id: workspaceId });
    setActorRole(result.actor_role as Role);
    setMembers(Array.isArray(result.members) ? result.members as Member[] : []);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    if (!workspaceId) { setActorRole(null); setMembers([]); return; }
    (async () => {
      try {
        const session = await currentSession();
        if (!session) { if (active) { setActorRole(null); setMembers([]); } return; }
        const { data: membership, error } = await getSupabase().from("workspace_members")
          .select("role").eq("workspace_id", workspaceId).eq("user_id", session.user.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (!active) return;
        const role = membership?.role as Role | undefined;
        setActorRole(role ?? null);
        if (role !== "owner" && role !== "admin") { setMembers([]); setNotice(""); return; }
        const result = await callWorkspaceAdmin({ action: "list", workspace_id: workspaceId });
        if (!active) return;
        setActorRole(result.actor_role as Role);
        setMembers(Array.isArray(result.members) ? result.members as Member[] : []);
        setNotice("");
      } catch (error) {
        if (active) { setActorRole(null); setMembers([]); setNotice(error instanceof Error ? error.message : "Unable to load workspace members."); }
      }
    })();
    return () => { active = false; };
  }, [workspaceId]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setNotice("");
    try { await action(); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Workspace action failed."); }
    finally { setBusy(false); }
  }

  if (!workspaceId) return null;
  if (actorRole !== "owner" && actorRole !== "admin") {
    return notice ? <Text style={{ color: "#e7bd7b", fontSize: 10, marginTop: 8 }}>{notice}</Text> : null;
  }

  const roleChoices = actorRole === "owner" ? assignable : assignable.filter(role => role !== "admin");
  return <View style={{ borderTopWidth: 1, borderTopColor: "#26384e", marginTop: 14, paddingTop: 13 }}>
    <Text style={{ color: "#b8c5d5", fontSize: 11, fontWeight: "800" }}>Workspace members & invitations</Text>
    <Text style={{ color: "#8fa0b5", fontSize: 10, lineHeight: 15, marginTop: 4 }}>
      Owners can manage all roles. Admins can manage editors, analysts and viewers, but cannot grant admin or change the owner.
    </Text>
    <Text style={{ color: "#b8c5d5", fontSize: 10, fontWeight: "700", marginTop: 12 }}>Invite a new account by email</Text>
    <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email"
      placeholder="person@example.com" placeholderTextColor="#7f8a9b"
      style={{ color: "#f4f7fb", backgroundColor: "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 9, padding: 10, marginTop: 7 }} />
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
      {roleChoices.map(role => <Pressable key={role} onPress={() => setInviteRole(role)}
        style={{ backgroundColor: inviteRole === role ? "#23476a" : "#0b1524", borderWidth: 1, borderColor: inviteRole === role ? "#5797c8" : "#2b405a", borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10 }}>
        <Text style={{ color: inviteRole === role ? "#e5f3ff" : "#91a3b9", fontSize: 10, fontWeight: "700" }}>{role}</Text>
      </Pressable>)}
    </View>
    <Pressable disabled={busy || !email.trim()} onPress={() => run(async () => {
      await callWorkspaceAdmin({ action: "invite", workspace_id: workspaceId, email, role: inviteRole });
      setEmail(""); setNotice("Invitation sent. The member will appear here while their account is pending.");
      await refresh();
    })} style={{ backgroundColor: "#28735d", padding: 11, borderRadius: 9, alignItems: "center", marginTop: 9, opacity: busy || !email.trim() ? 0.55 : 1 }}>
      <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{busy ? "Please wait…" : "Send invitation"}</Text>
    </Pressable>
    <View style={{ borderTopWidth: 1, borderTopColor: "#26384e", marginTop: 14, paddingTop: 10 }}>
      <Text style={{ color: "#b8c5d5", fontSize: 10, fontWeight: "800" }}>CURRENT MEMBERS ({members.length})</Text>
      {members.map(member => <View key={member.user_id} style={{ borderBottomWidth: 1, borderBottomColor: "#223249", paddingVertical: 10 }}>
        <Text style={{ color: "#e5edf6", fontSize: 11, fontWeight: "700" }}>{member.email ?? "Invited account"}</Text>
        <Text style={{ color: "#8fa0b5", fontSize: 9, marginTop: 3 }}>{member.role} · {member.user_id}</Text>
        {member.role !== "owner" && member.user_id !== undefined ? <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
            {roleChoices.map(role => <Pressable key={role} disabled={busy || (actorRole === "admin" && member.role === "admin")}
              onPress={() => run(async () => { await callWorkspaceAdmin({ action: "set-role", workspace_id: workspaceId, user_id: member.user_id, role }); await refresh(); })}
              style={{ backgroundColor: member.role === role ? "#23476a" : "#0b1524", borderWidth: 1, borderColor: "#2b405a", borderRadius: 7, paddingVertical: 5, paddingHorizontal: 8 }}>
              <Text style={{ color: "#a9c8e5", fontSize: 9 }}>{role}</Text>
            </Pressable>)}
            {!(actorRole === "admin" && member.role === "admin") ? <Pressable disabled={busy} onPress={() => setRemoveId(removeId === member.user_id ? null : member.user_id)}
              style={{ backgroundColor: "#321f2a", borderRadius: 7, paddingVertical: 5, paddingHorizontal: 8 }}>
              <Text style={{ color: "#efaaaa", fontSize: 9 }}>Remove</Text>
            </Pressable> : null}
          </View>
          {actorRole === "owner" && member.email_confirmed ? <Pressable disabled={busy} onPress={() => setTransferId(transferId === member.user_id ? null : member.user_id)}
            style={{ alignSelf: "flex-start", backgroundColor: "#27384b", borderRadius: 7, paddingVertical: 6, paddingHorizontal: 9, marginTop: 7 }}>
            <Text style={{ color: "#e5c98c", fontSize: 9, fontWeight: "800" }}>Transfer ownership</Text>
          </Pressable> : null}
          {transferId === member.user_id ? <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 7 }}>
            <Text style={{ color: "#e5c98c", fontSize: 9, flex: 1 }}>They become owner; you become admin. Continue?</Text>
            <Pressable disabled={busy} onPress={() => run(async () => {
              await callWorkspaceAdmin({ action: "transfer-ownership", workspace_id: workspaceId, user_id: member.user_id });
              setTransferId(null);
              await refresh();
              setNotice("Ownership transferred. You now have admin access.");
            })}>
              <Text style={{ color: "#e5c98c", fontSize: 10, fontWeight: "800" }}>Confirm transfer</Text>
            </Pressable>
            <Pressable onPress={() => setTransferId(null)}><Text style={{ color: "#9fc9e9", fontSize: 10 }}>Cancel</Text></Pressable>
          </View> : null}
          {removeId === member.user_id ? <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 7 }}>
            <Text style={{ color: "#efaaaa", fontSize: 9, flex: 1 }}>Remove this member from the workspace?</Text>
            <Pressable disabled={busy} onPress={() => run(async () => { await callWorkspaceAdmin({ action: "remove", workspace_id: workspaceId, user_id: member.user_id }); setRemoveId(null); await refresh(); })}>
              <Text style={{ color: "#efaaaa", fontSize: 10, fontWeight: "800" }}>Confirm</Text>
            </Pressable>
            <Pressable onPress={() => setRemoveId(null)}><Text style={{ color: "#9fc9e9", fontSize: 10 }}>Cancel</Text></Pressable>
          </View> : null}
        </> : null}
      </View>)}
    </View>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: "#a9c8e5", fontSize: 10, lineHeight: 15, marginTop: 9 }}>{notice}</Text> : null}
  </View>;
}
