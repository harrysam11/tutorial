import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { beginTotpEnrollment, createPersonalWorkspace, currentSession, getMfaAssurance, getSupabase, getTotpFactors, onSessionChange, removeTotpFactor, requestPasswordReset, signInWithPassword, signOut, updateAccountPassword, verifyTotpChallenge, verifyTotpEnrollment } from "./supabase";
import WorkspaceMembersPanel from "./WorkspaceMembersPanel";

type WorkspaceOption = { id: string; name: string };
const ACTIVE_WORKSPACE_KEY = "samfxbook.active-workspace:";

async function loadUserWorkspaces(userId: string): Promise<WorkspaceOption[]> {
  const supabase = getSupabase();
  const { data: memberships, error: membershipError } = await supabase
    .from("workspace_members").select("workspace_id").eq("user_id", userId);
  if (membershipError) throw new Error(membershipError.message);
  const ids = (memberships ?? []).map((row: { workspace_id: string }) => row.workspace_id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("workspaces").select("id,name").in("id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: { id: string; name: string }) => ({ id: row.id, name: row.name }))
    .sort((a: WorkspaceOption, b: WorkspaceOption) => a.name.localeCompare(b.name));
}

async function chooseWorkspace(userId: string, rows: WorkspaceOption[]): Promise<string | null> {
  try {
    const saved = await AsyncStorage.getItem(ACTIVE_WORKSPACE_KEY + userId);
    if (saved && rows.some(row => row.id === saved)) return saved;
  } catch {
    // Workspace selection remains usable when optional preference storage is unavailable.
  }
  return rows[0]?.id ?? null;
}

export default function AuthPanel({ onWorkspaceReady }: { onWorkspaceReady?: (workspaceId: string | null) => void }) {
  const [session,setSession]=useState<Session|null>(null);
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [resetMode,setResetMode]=useState(false);
  const [newPassword,setNewPassword]=useState("");
  const [changePasswordMode,setChangePasswordMode]=useState(false);
  const [workspaceName,setWorkspaceName]=useState("My Workspace");\n  const [deleteAccountMode,setDeleteAccountMode]=useState(false);\n  const [deleteAccountEmail,setDeleteAccountEmail]=useState("");\n  const [deleteAccountConfirmation,setDeleteAccountConfirmation]=useState("");
  const [workspaces,setWorkspaces]=useState<WorkspaceOption[]>([]);
  const [workspaceId,setWorkspaceId]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [configured,setConfigured]=useState(true);
  const [mfaRequired,setMfaRequired]=useState(false);
  const [mfaFactorId,setMfaFactorId]=useState("");
  const [mfaChallengeId,setMfaChallengeId]=useState("");
  const [mfaCode,setMfaCode]=useState("");
  const [mfaEnrollId,setMfaEnrollId]=useState("");
  const [mfaEnrollSecret,setMfaEnrollSecret]=useState("");
  const [mfaEnrollUri,setMfaEnrollUri]=useState("");
  const [mfaFactors,setMfaFactors]=useState<Array<{id:string;status:"verified"|"unverified";friendly_name?:string|null}>>([]);

  const mfaGateRef = useRef<Promise<boolean> | null>(null);

  async function refreshMfaFactors() {
    const factors = await getTotpFactors();
    setMfaFactors(factors);
  }

  async function enforceMfa(): Promise<boolean> {
    if (mfaGateRef.current) return mfaGateRef.current;
    const pending = (async () => {
      const assurance = await getMfaAssurance();
      if (assurance.currentLevel === "aal2" || assurance.nextLevel !== "aal2") {
        setMfaRequired(false);
        setMfaFactorId("");
        setMfaChallengeId("");
        return false;
      }
      const factor = (await getTotpFactors()).find(item => item.status === "verified");
      if (!factor) throw new Error("Your account requires two-factor verification, but no verified authenticator is available. Contact the workspace administrator.");
      const { data, error } = await getSupabase().auth.mfa.challenge({ factorId: factor.id });
      if (error) throw new Error(error.message);
      setMfaFactorId(factor.id);
      setMfaChallengeId(data.id);
      setMfaCode("");
      setMfaRequired(true);
      setWorkspaces([]);
      setWorkspaceId(null);
      onWorkspaceReady?.(null);
      return true;
    })();
    mfaGateRef.current = pending;
    try { return await pending; }
    catch (error) { mfaGateRef.current = null; throw error; }
  }

  async function applySession(value: Session | null) {
    setSession(value);
    if (!value) {
      mfaGateRef.current = null;
      setDeleteAccountMode(false); setDeleteAccountEmail(""); setDeleteAccountConfirmation("");
      setMfaRequired(false); setMfaFactorId(""); setMfaChallengeId("");
      setMfaEnrollId(""); setMfaEnrollSecret(""); setMfaEnrollUri(""); setMfaFactors([]);
      setWorkspaces([]); setWorkspaceId(null); onWorkspaceReady?.(null);
      return;
    }
    if (await enforceMfa()) return;
    const rows = await loadUserWorkspaces(value.user.id);
    const selected = await chooseWorkspace(value.user.id, rows);
    setWorkspaces(rows); setWorkspaceId(selected); onWorkspaceReady?.(selected);
    await refreshMfaFactors();
  }

  useEffect(() => {
    let alive = true;
    const syncSession = async (value: Session | null) => {
      try {
        if (!alive) return;
        setSession(value);
        if (!value) {
          mfaGateRef.current = null;
          setMfaRequired(false); setMfaFactorId(""); setMfaChallengeId("");
          setWorkspaces([]); setWorkspaceId(null); onWorkspaceReady?.(null);
          return;
        }
        if (await enforceMfa()) return;
        const rows = await loadUserWorkspaces(value.user.id);
        const selected = await chooseWorkspace(value.user.id, rows);
        if (!alive) return;
        setWorkspaces(rows); setWorkspaceId(selected); onWorkspaceReady?.(selected);
        await refreshMfaFactors();
      } catch (error) {
        if (alive) {
          setWorkspaces([]); setWorkspaceId(null); onWorkspaceReady?.(null);
          setNotice(error instanceof Error ? error.message : "Unable to load secure workspace session.");
        }
      }
    };
    try {
      currentSession().then(syncSession).catch(error => { if (alive) setNotice(error instanceof Error ? error.message : "Unable to load cloud session."); });
      const unsubscribe = onSessionChange(value => { void syncSession(value); });
      return () => { alive = false; unsubscribe(); };
    } catch (error) {
      setConfigured(false); setNotice(error instanceof Error ? error.message : "Cloud account is not configured.");
      return () => { alive = false; };
    }
  }, []);

  async function run(action:()=>Promise<void>) {
    setBusy(true);setNotice("");
    try{await action();}catch(error){setNotice(error instanceof Error?error.message:"Cloud account action failed.");}
    finally{setBusy(false);}
  }

  return <View style={{backgroundColor:"#111d2e",borderColor:"#29405a",borderWidth:1,borderRadius:14,padding:16,marginBottom:24}}>
    <Text style={{color:"#f4f7fb",fontSize:16,fontWeight:"800"}}>Cloud account (optional)</Text>
    <Text style={{color:"#9aacc1",fontSize:11,lineHeight:16,marginTop:5}}>Your journal stays local-first. Sign in only when you want to sync across devices.</Text>
    {!configured ? <Text style={{color:"#e7bd7b",fontSize:11,lineHeight:16,marginTop:10}}>Configure the public Supabase URL and publishable key to enable account sign-in. No secret key belongs in this app.</Text> :
    mfaRequired ? <>
      <Text style={{color:"#f4f7fb",fontSize:14,fontWeight:"800",marginTop:14}}>Two-factor verification required</Text>
      <Text style={{color:"#9aacc1",fontSize:11,lineHeight:16,marginTop:6}}>Enter the current six-digit code from your authenticator app. Your workspace and cloud sync remain locked until verification succeeds.</Text>
      <TextInput value={mfaCode} onChangeText={setMfaCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" placeholder="123456" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:12,marginTop:12,letterSpacing:5}}/>
      <Pressable disabled={busy||mfaCode.replace(/\s/g,"").length!==6} onPress={()=>run(async()=>{
        await verifyTotpChallenge(mfaFactorId,mfaChallengeId,mfaCode);
        mfaGateRef.current = null;
        setMfaRequired(false);setMfaCode("");
        const latest=await currentSession();if(!latest)throw new Error("Your session expired. Sign in again.");
        await applySession(latest);
      })} style={{backgroundColor:"#3b91d1",padding:12,borderRadius:9,alignItems:"center",marginTop:10,opacity:busy||mfaCode.replace(/\s/g,"").length!==6?0.55:1}}>
        <Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{busy?"Verifying…":"Verify and unlock workspace"}</Text>
      </Pressable>
      <Pressable disabled={busy} onPress={()=>run(async()=>{await signOut();setSession(null);setMfaRequired(false);setMfaCode("");})} style={{padding:10,alignItems:"center"}}><Text style={{color:"#efaaaa",fontSize:11,fontWeight:"700"}}>Cancel and sign out</Text></Pressable>
    </> : session ? <>
      <Text style={{color:"#c5d5e6",fontSize:12,marginTop:12}}>Signed in as {session.user.email ?? session.user.id}</Text>
      <Text style={{color:"#b8c5d5",fontSize:11,fontWeight:"700",marginTop:13,marginBottom:7}}>Select active workspace</Text>
      {workspaces.length===0 ? <Text style={{color:"#e7bd7b",fontSize:11}}>No workspace yet. Create one below.</Text> : workspaces.map(row=>
        <Pressable key={row.id} accessibilityRole="button" accessibilityState={{selected:workspaceId===row.id}}
          onPress={()=>{
            setWorkspaceId(row.id);onWorkspaceReady?.(row.id);setNotice("Active workspace changed to "+row.name+".");
            void AsyncStorage.setItem(ACTIVE_WORKSPACE_KEY + session.user.id,row.id)
              .catch(()=>setNotice("Workspace changed for this session, but the preference could not be saved on this device."));
          }}
          style={{backgroundColor:workspaceId===row.id?"#23476a":"#0b1524",borderWidth:1,borderColor:workspaceId===row.id?"#5797c8":"#2b405a",borderRadius:9,padding:11,marginTop:6}}>
          <Text style={{color:"#f4f7fb",fontWeight:"700",fontSize:12}}>{workspaceId===row.id?"✓ ":""}{row.name}</Text>
          <Text selectable style={{color:"#8fa7c1",fontSize:9,marginTop:3}}>{row.id}</Text>
        </Pressable>
      )}
      <WorkspaceMembersPanel workspaceId={workspaceId} />
      <View style={{borderTopWidth:1,borderTopColor:"#26384e",marginTop:12,paddingTop:12}}>
        <Text style={{color:"#b8c5d5",fontSize:11,fontWeight:"800"}}>Authenticator-based two-factor authentication</Text>
        <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:4}}>TOTP is enforced at sign-in whenever a verified factor is registered. Keep recovery options for your authenticator account.</Text>
        {mfaFactors.filter(item=>item.status==="verified").map(item=><View key={item.id} style={{marginTop:8}}>
          <Text style={{color:"#a9d4b5",fontSize:10}}>Verified authenticator · {item.friendly_name||"TOTP"}</Text>
          <Pressable disabled={busy} onPress={()=>run(async()=>{await removeTotpFactor(item.id);await refreshMfaFactors();setNotice("Authenticator removed. Future sign-ins will no longer require this factor.");})} style={{padding:8,alignItems:"flex-start"}}><Text style={{color:"#efaaaa",fontSize:10}}>Remove authenticator</Text></Pressable>
        </View>)}
        {!mfaEnrollId ? <Pressable disabled={busy||mfaFactors.some(item=>item.status==="verified")} onPress={()=>run(async()=>{const setup=await beginTotpEnrollment();setMfaEnrollId(setup.id);setMfaEnrollSecret(setup.secret);setMfaEnrollUri(setup.uri);})} style={{backgroundColor:"#23476a",padding:10,borderRadius:9,alignItems:"center",marginTop:9,opacity:busy||mfaFactors.some(item=>item.status==="verified")?0.55:1}}>
          <Text style={{color:"#e5f3ff",fontWeight:"800",fontSize:11}}>Set up authenticator app</Text>
        </Pressable> : <>
          <Text style={{color:"#d5e4f2",fontSize:10,lineHeight:15,marginTop:10}}>Add this account manually in your authenticator app using the secret below. The QR provisioning URI is available for compatible apps.</Text>
          <Text selectable style={{color:"#f4f7fb",fontSize:12,letterSpacing:1,backgroundColor:"#0b1524",padding:10,borderRadius:8,marginTop:7}}>{mfaEnrollSecret}</Text>
          <Text selectable style={{color:"#8fa0b5",fontSize:9,marginTop:5}}>{mfaEnrollUri}</Text>
          <TextInput value={mfaCode} onChangeText={setMfaCode} keyboardType="number-pad" maxLength={6} placeholder="Enter authenticator code" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:10,marginTop:8}}/>
          <Pressable disabled={busy||mfaCode.replace(/\s/g,"").length!==6} onPress={()=>run(async()=>{await verifyTotpEnrollment(mfaEnrollId,mfaCode);setMfaEnrollId("");setMfaEnrollSecret("");setMfaEnrollUri("");setMfaCode("");await refreshMfaFactors();setNotice("Authenticator verified and enabled. Future sign-ins require its code.");})} style={{backgroundColor:"#28735d",padding:10,borderRadius:9,alignItems:"center",marginTop:8,opacity:busy||mfaCode.replace(/\s/g,"").length!==6?0.55:1}}>
            <Text style={{color:"#fff",fontWeight:"800",fontSize:11}}>Verify and enable MFA</Text>
          </Pressable>
          <Pressable onPress={()=>{setMfaEnrollId("");setMfaEnrollSecret("");setMfaEnrollUri("");setMfaCode("");}} style={{padding:8,alignItems:"center"}}><Text style={{color:"#9fc9e9",fontSize:10}}>Cancel setup</Text></Pressable>
        </>}
      </View>
      {changePasswordMode ? <>
        <Text style={{color:"#b8c5d5",fontSize:11,fontWeight:"700",marginTop:13,marginBottom:7}}>New password · minimum 12 characters</Text>
        <TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry autoComplete="new-password" placeholder="New password" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:10,marginTop:5}}/>
        <Pressable disabled={busy||newPassword.length<12} onPress={()=>run(async()=>{await updateAccountPassword(newPassword);setNewPassword("");setChangePasswordMode(false);setNotice("Password updated successfully.");})} style={{backgroundColor:"#23476a",padding:11,borderRadius:9,alignItems:"center",marginTop:9,opacity:busy||newPassword.length<12?0.55:1}}>
          <Text style={{color:"#e5f3ff",fontWeight:"800",fontSize:12}}>{busy?"Please wait…":"Update password"}</Text>
        </Pressable>
        <Pressable onPress={()=>{setChangePasswordMode(false);setNewPassword("");}} style={{padding:8,alignItems:"center"}}><Text style={{color:"#9fc9e9",fontSize:11}}>Cancel password change</Text></Pressable>
      </> : <Pressable onPress={()=>setChangePasswordMode(true)} style={{padding:10,alignItems:"center",marginTop:5}}><Text style={{color:"#9fc9e9",fontSize:11,fontWeight:"700"}}>Change password</Text></Pressable>}
      <TextInput value={workspaceName} onChangeText={setWorkspaceName} placeholder="New workspace name" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:10,marginTop:12}}/>
      <Pressable disabled={busy||!workspaceName.trim()} onPress={()=>run(async()=>{
        const id=await createPersonalWorkspace(workspaceName);
        const rows=await loadUserWorkspaces(session.user.id);
        setWorkspaces(rows);setWorkspaceId(id);onWorkspaceReady?.(id);
        await AsyncStorage.setItem(ACTIVE_WORKSPACE_KEY + session.user.id,id).catch(()=>undefined);
        setWorkspaceName("My Workspace");setNotice("Workspace created and selected.");
      })} style={{backgroundColor:"#23476a",padding:12,borderRadius:9,alignItems:"center",marginTop:9,opacity:busy||!workspaceName.trim()?0.55:1}}>
        <Text style={{color:"#e5f3ff",fontWeight:"800",fontSize:12}}>{busy?"Please wait…":"Create another workspace"}</Text>
      </Pressable>
      <View style={{borderTopWidth:1,borderTopColor:"#26384e",marginTop:14,paddingTop:12}}>
        <Text style={{color:"#efaaaa",fontSize:11,fontWeight:"800"}}>Delete cloud account</Text>
        <Text style={{color:"#9aacc1",fontSize:10,lineHeight:15,marginTop:5}}>
          This permanently removes your Supabase account and workspace memberships. Transfer every workspace you own first. Your local journal and encrypted backups on this device are not deleted.
        </Text>
        {!deleteAccountMode ? <Pressable disabled={busy} onPress={()=>{setDeleteAccountEmail(session.user.email??"");setDeleteAccountConfirmation("");setDeleteAccountMode(true);}}
          style={{borderWidth:1,borderColor:"#8b4852",padding:10,borderRadius:9,alignItems:"center",marginTop:9}}>
          <Text style={{color:"#efaaaa",fontSize:11,fontWeight:"800"}}>Continue to account deletion</Text>
        </Pressable> : <>
          <TextInput value={deleteAccountEmail} onChangeText={setDeleteAccountEmail} autoCapitalize="none" keyboardType="email-address"
            placeholder={session.user.email??"Account email"} placeholderTextColor="#7f8a9b"
            style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#8b4852",borderRadius:9,padding:10,marginTop:9}}/>
          <TextInput value={deleteAccountConfirmation} onChangeText={setDeleteAccountConfirmation} autoCapitalize="characters"
            placeholder="Type DELETE to confirm" placeholderTextColor="#7f8a9b"
            style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#8b4852",borderRadius:9,padding:10,marginTop:7}}/>
          <Pressable disabled={busy || !session.user.email || deleteAccountEmail.trim().toLowerCase()!==session.user.email.toLowerCase() || deleteAccountConfirmation!=="DELETE"}
            onPress={()=>run(async()=>{
              const {data,error}=await getSupabase().functions.invoke("account-admin",{body:{action:"delete-account",email:deleteAccountEmail,confirmation:deleteAccountConfirmation}});
              if(error){
                const response=(error as unknown as {context?:Response}).context;
                if(response){const payload=await response.json().catch(()=>null);throw new Error(payload?.error??error.message);}
                throw new Error(error.message);
              }
              if(data?.deleted!==true)throw new Error(String(data?.error??"Account deletion was not confirmed by the server."));
              await getSupabase().auth.signOut({scope:"local"}).catch(()=>undefined);
              await applySession(null);
              setDeleteAccountMode(false);setDeleteAccountEmail("");setDeleteAccountConfirmation("");
              setNotice("Cloud account deleted. Your local journal remains on this device.");
            })}
            style={{backgroundColor:"#7a3442",padding:11,borderRadius:9,alignItems:"center",marginTop:9,opacity:busy||!session.user.email||deleteAccountEmail.trim().toLowerCase()!==session.user.email.toLowerCase()||deleteAccountConfirmation!=="DELETE"?0.5:1}}>
            <Text style={{color:"#fff",fontSize:11,fontWeight:"800"}}>{busy?"Deleting…":"Permanently delete cloud account"}</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={()=>{setDeleteAccountMode(false);setDeleteAccountEmail("");setDeleteAccountConfirmation("");}} style={{padding:8,alignItems:"center"}}>
            <Text style={{color:"#9fc9e9",fontSize:10}}>Cancel</Text>
          </Pressable>
        </>}
      </View>
      <Pressable disabled={busy} onPress={()=>run(async()=>{await signOut();setSession(null);setWorkspaces([]);setWorkspaceId(null);onWorkspaceReady?.(null);})} style={{padding:10,alignItems:"center",marginTop:4}}><Text style={{color:"#efaaaa",fontSize:11,fontWeight:"700"}}>Sign out</Text></Pressable>
    </> : <>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="Email address" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:11,marginTop:12}}/>
      {resetMode ? <>
        <Text style={{color:"#9aacc1",fontSize:11,lineHeight:16,marginTop:9}}>We'll send a password recovery link to this address. The destination is controlled by the Supabase Auth URL configuration.</Text>
        <Pressable disabled={busy} onPress={()=>run(async()=>{await requestPasswordReset(email);setNotice("If the account exists, a recovery email has been requested. Check your inbox and follow its link.");setResetMode(false);})} style={{backgroundColor:"#3b91d1",padding:12,borderRadius:9,alignItems:"center",marginTop:11,opacity:busy?0.55:1}}>
          <Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{busy?"Please wait…":"Send recovery email"}</Text>
        </Pressable>
        <Pressable onPress={()=>setResetMode(false)} style={{padding:9,alignItems:"center"}}><Text style={{color:"#9fc9e9",fontSize:11}}>Back to sign in</Text></Pressable>
      </> : <>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="Password" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:11,marginTop:9}}/>
        <Pressable disabled={busy} onPress={()=>run(async()=>{const next=await signInWithPassword(email,password);setPassword("");await applySession(next);})} style={{backgroundColor:"#3b91d1",padding:12,borderRadius:9,alignItems:"center",marginTop:11,opacity:busy?0.55:1}}>
          <Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{busy?"Please wait…":"Sign in"}</Text>
        </Pressable>
        <Pressable onPress={()=>setResetMode(true)} style={{padding:9,alignItems:"center"}}><Text style={{color:"#9fc9e9",fontSize:11,fontWeight:"700"}}>Forgot password?</Text></Pressable>
      </>}
      <Text style={{color:"#778ba3",fontSize:10,lineHeight:15,marginTop:8}}>Account creation is intentionally not offered in-app. An administrator must provision or invite users through the Supabase Auth dashboard.</Text>
    </>}
    {notice?<Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:11,lineHeight:16,marginTop:9}}>{notice}</Text>:null}
  </View>;
}
