import React, { useEffect, useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { createPersonalWorkspace, currentSession, getSupabase, onSessionChange, signInWithPassword, signOut } from "./supabase";

export default function AuthPanel({ onWorkspaceReady }: { onWorkspaceReady?: (workspaceId: string | null) => void }) {
  const [session,setSession]=useState<Session|null>(null);
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [workspaceName,setWorkspaceName]=useState("My Workspace");
  const [workspaceId,setWorkspaceId]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [configured,setConfigured]=useState(true);

  useEffect(()=>{
    let alive=true;
    try {
      const applySession = async (value: Session | null) => {
        if(!alive)return;
        setSession(value);
        if(!value){setWorkspaceId(null);onWorkspaceReady?.(null);return;}
        const {data,error}=await getSupabase().from("workspace_members")
          .select("workspace_id").eq("user_id",value.user.id).limit(1).maybeSingle();
        if(!alive)return;
        if(error){setNotice(error.message);return;}
        if(data?.workspace_id){setWorkspaceId(data.workspace_id);onWorkspaceReady?.(data.workspace_id);}
      };
      currentSession().then(applySession).catch(error=>{if(alive)setNotice(error instanceof Error?error.message:"Unable to load cloud session.");});
      const unsubscribe=onSessionChange(value=>{void applySession(value);});
      return ()=>{alive=false;unsubscribe();};
    } catch(error) {
      setConfigured(false);
      setNotice(error instanceof Error?error.message:"Cloud account is not configured.");
      return ()=>{alive=false;};
    }
  },[]);

  async function run(action:()=>Promise<void>) {
    setBusy(true);setNotice("");
    try{await action();}catch(error){setNotice(error instanceof Error?error.message:"Cloud account action failed.");}
    finally{setBusy(false);}
  }

  return <View style={{backgroundColor:"#111d2e",borderColor:"#29405a",borderWidth:1,borderRadius:14,padding:16,marginBottom:24}}>
    <Text style={{color:"#f4f7fb",fontSize:16,fontWeight:"800"}}>Cloud account (optional)</Text>
    <Text style={{color:"#9aacc1",fontSize:11,lineHeight:16,marginTop:5}}>Your journal continues to work locally when signed out or offline. Cloud sync is not active yet.</Text>
    {!configured ? <Text style={{color:"#e7bd7b",fontSize:11,lineHeight:16,marginTop:10}}>Configure the public Supabase URL and publishable key to enable account sign-in. No secret key belongs in this app.</Text> :
    session ? <>
      <Text style={{color:"#c5d5e6",fontSize:12,marginTop:12}}>Signed in as {session.user.email ?? session.user.id}</Text>
      <TextInput value={workspaceName} onChangeText={setWorkspaceName} placeholder="Workspace name" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:10,marginTop:10}}/>
      <Pressable disabled={busy||!!workspaceId} onPress={()=>run(async()=>{const id=await createPersonalWorkspace(workspaceName);setWorkspaceId(id);onWorkspaceReady?.(id);setNotice("Personal workspace created. Cloud trade sync is not connected yet.");})} style={{backgroundColor:"#23476a",padding:12,borderRadius:9,alignItems:"center",marginTop:10,opacity:busy||workspaceId?0.55:1}}>
        <Text style={{color:"#e5f3ff",fontWeight:"800",fontSize:12}}>{workspaceId?"Workspace created":"Create personal workspace"}</Text>
      </Pressable>
      {workspaceId?<Text selectable style={{color:"#a9c8e5",fontSize:10,marginTop:7}}>Workspace ID: {workspaceId}</Text>:null}
      <Pressable disabled={busy} onPress={()=>run(async()=>{await signOut();setSession(null);setWorkspaceId(null);})} style={{padding:10,alignItems:"center",marginTop:4}}><Text style={{color:"#efaaaa",fontSize:11,fontWeight:"700"}}>Sign out</Text></Pressable>
    </> : <>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="Email address" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:11,marginTop:12}}/>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" placeholder="Password" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:11,marginTop:9}}/>
      <Pressable disabled={busy} onPress={()=>run(async()=>{const next=await signInWithPassword(email,password);setSession(next);setPassword("");})} style={{backgroundColor:"#3b91d1",padding:12,borderRadius:9,alignItems:"center",marginTop:11,opacity:busy?0.55:1}}>
        <Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{busy?"Please wait…":"Sign in"}</Text>
      </Pressable>
      <Text style={{color:"#778ba3",fontSize:10,lineHeight:15,marginTop:8}}>Account creation is intentionally not offered in-app. An administrator must provision or invite users through the Supabase Auth dashboard.</Text>
    </>}
    {notice?<Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:11,lineHeight:16,marginTop:9}}>{notice}</Text>:null}
  </View>;
}
