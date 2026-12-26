import React, { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, Text, TextInput, View } from "react-native";
import type { JournalTrade, LegacyTradeMapping, RemoteJournalTrade } from "./storage.types";
import { getLegacyTradeMappings, saveLegacyTradeMapping, getPendingChanges, rebasePendingTrade, resolveRemoteTrade } from "./storage";
import { createSupabaseTransport, pullSupabaseTrades, pullSupabaseExecutions, fetchSupabaseTrade } from "./sync.supabase";
import { syncPendingChanges } from "./sync.engine";
import { getSupabase } from "./supabase";
import { remoteTradeConflictReason } from "./remote-trade-validation";
import { syncConfirmedInstrumentSpecs } from "./instrument-spec-sync";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function CloudSyncPanel({ trades, workspaceId, onTradesChanged }: { trades: JournalTrade[]; workspaceId: string | null; onTradesChanged?: () => Promise<void> }) {
  const [mappings,setMappings]=useState<Record<string,LegacyTradeMapping>>({});
  const [accountIds,setAccountIds]=useState<Record<string,string>>({});
  const [instrumentIds,setInstrumentIds]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [conflicts,setConflicts]=useState<Array<{eventId:string;entityId:string;reason:string;serverVersion?:number;remote:RemoteJournalTrade|null}>>([]);
  const [confirmRemoteId,setConfirmRemoteId]=useState<string|null>(null);
  const [accountName,setAccountName]=useState("Manual Trading Account");
  const [baseCurrency,setBaseCurrency]=useState("");
  const [assetClasses,setAssetClasses]=useState<Record<string,string>>({});
  const [quoteCurrencies,setQuoteCurrencies]=useState<Record<string,string>>({});
  const syncInFlight = useRef(false);

  useEffect(()=>{
    let alive=true;
    getLegacyTradeMappings().then(rows=>{
      if(!alive)return;
      const next:Record<string,LegacyTradeMapping>={};
      for(const row of rows)next[row.tradeId]=row;
      setMappings(next);
      setAccountIds(Object.fromEntries(rows.map(row=>[row.tradeId,row.accountId])));
      setInstrumentIds(Object.fromEntries(rows.map(row=>[row.tradeId,row.instrumentId])));
    }).catch(error=>{if(alive)setNotice(error instanceof Error?error.message:"Unable to load saved cloud mappings.");});
    return()=>{alive=false;};
  },[]);

  async function saveMapping(trade:JournalTrade){
    const accountId=(accountIds[trade.id]??"").trim(),instrumentId=(instrumentIds[trade.id]??"").trim();
    if(!workspaceId||!uuidPattern.test(workspaceId)||!uuidPattern.test(accountId)||!uuidPattern.test(instrumentId)){
      setNotice("Enter valid workspace, account and instrument UUIDs. Account and instrument must belong to this workspace.");
      return;
    }
    setBusy(true);
    try{
      const previous=mappings[trade.id];
      if(!accountId||!instrumentId)throw new Error("Account/instrument mapping is incomplete.");
      const next:LegacyTradeMapping={tradeId:trade.id,workspaceId,accountId,instrumentId,updatedAt:new Date().toISOString(),serverVersion:previous?.serverVersion??0};
      await saveLegacyTradeMapping(next);
      setMappings(old=>({...old,[trade.id]:next}));
      setNotice("Explicit mapping saved locally for "+trade.symbol+".");
    }catch(error){setNotice(error instanceof Error?error.message:"Could not save this mapping.");}
    finally{setBusy(false);}
  }

  async function createAndMap(trade:JournalTrade){
    if(!workspaceId||!uuidPattern.test(workspaceId)){setNotice("Create a valid workspace first.");return;}
    const base=baseCurrency.trim().toUpperCase(),quote=(quoteCurrencies[trade.id]??"").trim().toUpperCase();
    const assetClass=assetClasses[trade.id]??"other";
    if(!/^[A-Z]{3}$/.test(base)||!/^[A-Z]{3}$/.test(quote)||!["forex","metal","equity","future","option","crypto","index","other"].includes(assetClass)){
      setNotice("Enter a valid 3-letter account base currency and quote currency, and choose a supported asset class.");
      return;
    }
    setBusy(true);
    try{
      const supabase=getSupabase();
      const existingAccount=Object.values(mappings).find(m=>m.workspaceId===workspaceId);
      let accountId: string = existingAccount?.accountId ?? "";
      if(!accountId){
        const {data,error}=await supabase.from("trading_accounts").insert({
          workspace_id:workspaceId,name:accountName.trim()||"Manual Trading Account",
          account_type:"manual",base_currency:base,timezone:"UTC"
        }).select("id").single();
        if(error)throw new Error(error.message);
        if(!data?.id)throw new Error("Account creation returned no ID.");
        accountId=data.id;
      }
      const sameSymbol=trades.find(t=>t.symbol===trade.symbol&&mappings[t.id]?.workspaceId===workspaceId);
      let instrumentId: string = (sameSymbol ? mappings[sameSymbol.id]?.instrumentId : undefined) ?? "";
      if(!instrumentId){
        const {data,error}=await supabase.from("instruments").insert({
          workspace_id:workspaceId,symbol:trade.symbol,asset_class:assetClass,
          quote_currency:quote,calculation_adapter:"manual_only",
          specification:{source:"user_declared",multiplier:null,fx_rate:null}
        }).select("id").single();
        if(error)throw new Error(error.message);
        if(!data?.id)throw new Error("Instrument creation returned no ID.");
        instrumentId=data.id;
      }
      const next:LegacyTradeMapping={
        tradeId:trade.id,workspaceId,accountId,instrumentId,
        updatedAt:new Date().toISOString(),serverVersion:mappings[trade.id]?.serverVersion??0
      };
      await saveLegacyTradeMapping(next);
      setMappings(old=>({...old,[trade.id]:next}));
      setAccountIds(old=>({...old,[trade.id]:accountId}));
      setInstrumentIds(old=>({...old,[trade.id]:instrumentId}));
      setNotice("Created/reused the declared manual account and instrument, then saved the mapping for "+trade.symbol+".");
    }catch(error){setNotice(error instanceof Error?error.message:"Could not create cloud mapping.");}
    finally{setBusy(false);}
  }

  async function syncNow(){
    if(!workspaceId){setNotice("Sign in and create/select a workspace first.");return;}
    if(syncInFlight.current)return;
    syncInFlight.current=true;
    setBusy(true);setNotice("");
    try{
      const result=await syncPendingChanges(
        {getPendingChanges,markChangesSynced:(await import("./storage")).markChangesSynced},
        createSupabaseTransport(workspaceId)
      );
      const pulled=await pullSupabaseTrades(workspaceId);
      const pulledExecutions=await pullSupabaseExecutions(workspaceId);
      let instrumentSummary="";
      try {
        const profileSync=await syncConfirmedInstrumentSpecs(workspaceId,trades);
        instrumentSummary="; instrument profiles uploaded "+profileSync.uploaded+", downloaded "+profileSync.downloaded+", updated instruments "+profileSync.updatedInstruments+", unmapped "+profileSync.unmapped;
      } catch(error) {
        instrumentSummary="; instrument profile sync issue: "+(error instanceof Error?error.message:"unknown error");
      }
      const versionConflicts=await Promise.all(result.conflicts.map(async conflict=>{
        if(conflict.reason!=="server_version_conflict")return {...conflict,remote:null};
        try{return {...conflict,remote:await fetchSupabaseTrade(workspaceId,conflict.entityId)};}
        catch{return {...conflict,remote:null};}
      }));
      setConflicts(versionConflicts);
      setNotice("Checked "+result.examined+" queued events; accepted "+result.acknowledged+"; conflicts/unmapped "+result.conflicts.length+"; pulled/updated "+pulled.applied+"; protected local conflicts "+pulled.conflicts.length+"; executions pulled/updated "+pulledExecutions.applied+"; execution conflicts "+pulledExecutions.conflicts.length+instrumentSummary+". Review version conflicts below.");
    }catch(error){setNotice(error instanceof Error?error.message:"Cloud sync failed. Local entries remain saved.");}
    finally{setBusy(false);syncInFlight.current=false;}
  }

  // Automatically drain the durable local outbox when a signed-in workspace is
  // available and connectivity returns. Native checks on app resume plus a
  // low-frequency retry; web also reacts immediately to the browser online event.
  useEffect(()=>{
    if(!workspaceId)return;
    let active=true;
    const attempt=async()=>{
      if(!active||syncInFlight.current)return;
      if(Platform.OS==="web"&&typeof navigator!=="undefined"&&!navigator.onLine)return;
      if(Platform.OS!=="web"&&AppState.currentState!=="active")return;
      try{
        const pending=await getPendingChanges(1);
        if(active&&pending.length&&!syncInFlight.current)await syncNow();
      }catch(error){
        if(active)setNotice(error instanceof Error?error.message:"Automatic cloud sync will retry when the connection is available.");
      }
    };
    const online=()=>{void attempt();};
    if(Platform.OS==="web"&&typeof window!=="undefined")window.addEventListener("online",online);
    const appState=Platform.OS==="web"?null:AppState.addEventListener("change",state=>{if(state==="active")void attempt();});
    void attempt();
    const retry=setInterval(()=>{void attempt();},30_000);
    return()=>{
      active=false;
      clearInterval(retry);
      if(Platform.OS==="web"&&typeof window!=="undefined")window.removeEventListener("online",online);
      appState?.remove();
    };
  },[workspaceId]);

  async function keepLocalAndRetry(item: typeof conflicts[number]){
    if(!workspaceId)return;
    setBusy(true);
    try{
      const mapping=mappings[item.entityId];
      if(!mapping)throw new Error("Map this trade to a workspace account and instrument before resolving it.");
      if(item.remote?.deleted_at)throw new Error("The server has a deletion tombstone. Use the remote version or restore this as a separate new journal entry.");
      const version=item.remote?.version??0;
      const accountId=item.remote?.account_id??mapping.accountId;
      const instrumentId=item.remote?.instrument_id??mapping.instrumentId;
      await rebasePendingTrade(item.entityId,workspaceId,accountId,instrumentId,version);
      const retry=await syncPendingChanges(
        {getPendingChanges,markChangesSynced:(await import("./storage")).markChangesSynced},
        createSupabaseTransport(workspaceId)
      );
      const latest=await fetchSupabaseTrade(workspaceId,item.entityId);
      if(retry.conflicts.some(conflict=>conflict.entityId===item.entityId)){
        setConflicts(old=>old.map(c=>c.entityId===item.entityId?(latest?{...c,remote:latest,serverVersion:latest.version}:{...c,remote:null}):c));
        setNotice("The server changed again before the retry completed. Review the refreshed conflict and choose again.");
      }else{
        setConflicts(old=>old.filter(c=>c.entityId!==item.entityId));
        await onTradesChanged?.();
        setNotice("Your local trade was retried against server version "+version+" and accepted.");
      }
      const rows=await getLegacyTradeMappings();
      setMappings(Object.fromEntries(rows.map(row=>[row.tradeId,row])));
    }catch(error){setNotice(error instanceof Error?error.message:"Could not safely retry the local trade.");}
    finally{setBusy(false);}
  }

  async function useRemoteVersion(item: typeof conflicts[number]){
    if(!item.remote||!workspaceId)return;
    setBusy(true);
    try{
      await resolveRemoteTrade(item.remote);
      setConflicts(old=>old.filter(c=>c.entityId!==item.entityId));
      setConfirmRemoteId(null);
      const rows=await getLegacyTradeMappings();
      setMappings(Object.fromEntries(rows.map(row=>[row.tradeId,row])));
      await onTradesChanged?.();
      setNotice(item.remote.deleted_at?"Accepted the server deletion and removed the pending local change.":"Accepted the server copy and discarded the pending local change.");
      // Parent owns the journal list; a subsequent app refresh/reload will reflect the resolved copy.
    }catch(error){setNotice(error instanceof Error?error.message:"Could not apply the server copy.");}
    finally{setBusy(false);}
  }

  const mappedCount=trades.filter(t=>mappings[t.id]?.workspaceId===workspaceId).length;
  return <View style={{backgroundColor:"#111d2e",borderColor:"#29405a",borderWidth:1,borderRadius:14,padding:16,marginBottom:24}}>
    <Text style={{color:"#f4f7fb",fontSize:16,fontWeight:"800"}}>Cloud mapping & sync</Text>
    <Text style={{color:"#9aacc1",fontSize:11,lineHeight:16,marginTop:5}}>Cloud sync requires an explicit workspace, trading-account and instrument association for each local trade. This screen never guesses IDs or financial metadata.</Text>
    {!workspaceId?<Text style={{color:"#e7bd7b",fontSize:11,marginTop:10}}>Sign in and create your personal workspace above to continue.</Text>:<>
      <Text selectable style={{color:"#a9c8e5",fontSize:10,marginTop:10}}>Workspace: {workspaceId}</Text>
      <TextInput value={accountName} onChangeText={setAccountName} placeholder="Trading account name" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:8,padding:9,marginTop:10,fontSize:11}}/>
      <TextInput value={baseCurrency} onChangeText={v=>setBaseCurrency(v.toUpperCase())} maxLength={3} autoCapitalize="characters" placeholder="Account base currency (e.g. USD) — choose explicitly" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:8,padding:9,marginTop:7,fontSize:11}}/>

      {trades.map(trade=><View key={trade.id} style={{borderTopWidth:1,borderTopColor:"#26384e",paddingTop:12,marginTop:12}}>
        <Text style={{color:"#e5edf6",fontSize:12,fontWeight:"800"}}>{trade.symbol} · {trade.side} · {trade.id}</Text>
        <TextInput value={accountIds[trade.id]??""} onChangeText={v=>setAccountIds(old=>({...old,[trade.id]:v}))} autoCapitalize="none" placeholder="Trading account UUID" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:8,padding:9,marginTop:8,fontSize:11}}/>
        <TextInput value={instrumentIds[trade.id]??""} onChangeText={v=>setInstrumentIds(old=>({...old,[trade.id]:v}))} autoCapitalize="none" placeholder="Instrument UUID (optional manual mapping)" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:8,padding:9,marginTop:7,fontSize:11}}/>
        <View style={{flexDirection:"row",gap:7,marginTop:8}}>
          <TextInput value={assetClasses[trade.id]??"other"} onChangeText={v=>setAssetClasses(old=>({...old,[trade.id]:v}))} placeholder="Asset class: forex/metal/..." placeholderTextColor="#7f8a9b" style={{flex:1,color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:8,padding:9,fontSize:10}}/>
          <TextInput value={quoteCurrencies[trade.id]??""} onChangeText={v=>setQuoteCurrencies(old=>({...old,[trade.id]:v.toUpperCase()}))} placeholder="Quote (USD)" placeholderTextColor="#7f8a9b" maxLength={3} autoCapitalize="characters" style={{width:90,color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:8,padding:9,fontSize:10}}/>
        </View>
        <View style={{flexDirection:"row",gap:8,marginTop:8}}>
          <Pressable disabled={busy} onPress={()=>createAndMap(trade)} style={{flex:1,backgroundColor:"#23476a",padding:9,borderRadius:8,alignItems:"center",opacity:busy?0.5:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Create account/instrument & map</Text></Pressable>
          <Pressable disabled={busy} onPress={()=>saveMapping(trade)} style={{flex:1,backgroundColor:"#182a40",padding:9,borderRadius:8,alignItems:"center",opacity:busy?0.5:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Save entered UUIDs</Text></Pressable>
        </View>
      </View>)}
      <Text style={{color:"#9aacc1",fontSize:10,marginTop:12}}>Mapped {mappedCount} of {trades.length} visible trades. Create accounts and instruments in Supabase first; copy their UUIDs from the table editor. Never reuse IDs from another workspace.</Text>

      {conflicts.length>0?<View style={{borderTopWidth:1,borderTopColor:"#9b6b35",marginTop:14,paddingTop:12}}>
        <Text style={{color:"#ffd28a",fontSize:13,fontWeight:"800"}}>Sync conflicts · {conflicts.length}</Text>
        <Text style={{color:"#c6b18e",fontSize:10,lineHeight:15,marginTop:4}}>Nothing is overwritten automatically. Choose which copy should win for each server-version conflict. “Keep local” retries your queued entry against the latest server version. “Use server” discards the pending local change after confirmation.</Text>
        {conflicts.map(item=><View key={item.entityId} style={{borderWidth:1,borderColor:"#6d5436",borderRadius:9,padding:10,marginTop:9}}>
          <Text style={{color:"#f5e7d2",fontSize:11,fontWeight:"800"}}>Trade {item.entityId}</Text>
          <Text style={{color:"#c6b18e",fontSize:10,marginTop:4}}>Reason: {item.reason}</Text>
          {item.remote?<Text style={{color:"#c6b18e",fontSize:10,marginTop:4}}>Server: v{item.remote.version} · {item.remote.status} · {item.remote.symbol||"symbol unavailable"} · {item.remote.entry_price??"entry missing"} → {item.remote.exit_price??"open/unknown"} · qty {item.remote.quantity??"missing"}{item.remote.deleted_at?" · deleted":""}</Text>:<Text style={{color:"#c6b18e",fontSize:10,marginTop:4}}>No current server row was loaded. Keep local will retry at version 0; server copy cannot be accepted without a row.</Text>}
          {item.reason==="server_version_conflict"?<View style={{flexDirection:"row",gap:8,marginTop:9}}>
            <Pressable disabled={busy||!!item.remote?.deleted_at} onPress={()=>keepLocalAndRetry(item)} style={{flex:1,backgroundColor:"#315c47",padding:9,borderRadius:7,alignItems:"center",opacity:busy||item.remote?.deleted_at?0.5:1}}><Text style={{color:"#e8fff0",fontSize:10,fontWeight:"800"}}>Keep local & retry</Text></Pressable>
            {item.remote&& !remoteTradeConflictReason(item.remote)?<Pressable disabled={busy} onPress={()=>setConfirmRemoteId(confirmRemoteId===item.entityId?null:item.entityId)} style={{flex:1,backgroundColor:"#6b3c38",padding:9,borderRadius:7,alignItems:"center",opacity:busy?0.5:1}}><Text style={{color:"#fff0ed",fontSize:10,fontWeight:"800"}}>{confirmRemoteId===item.entityId?"Cancel server choice":"Use server copy"}</Text></Pressable>:null}
          </View>:<Text style={{color:"#c6b18e",fontSize:10,marginTop:7}}>Resolve the workspace/account/instrument mapping first, then sync again.</Text>}
          {confirmRemoteId===item.entityId?<View style={{marginTop:8,padding:8,backgroundColor:"#2a2022",borderRadius:7}}>
            <Text style={{color:"#ffe2dc",fontSize:10,lineHeight:15}}>Confirm: discard this trade’s pending local change and replace it with the server version? This cannot be undone except by restoring from a backup.</Text>
            <Pressable disabled={busy} onPress={()=>useRemoteVersion(item)} style={{backgroundColor:"#8a3f39",padding:9,borderRadius:7,marginTop:7,alignItems:"center"}}><Text style={{color:"#fff",fontSize:10,fontWeight:"800"}}>Confirm and use server copy</Text></Pressable>
          </View>:null}
        </View>)}
      </View>:null}
      <Pressable disabled={busy||trades.length===0} onPress={syncNow} style={{backgroundColor:"#3b91d1",padding:12,borderRadius:9,alignItems:"center",marginTop:13,opacity:busy||trades.length===0?0.5:1}}><Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{busy?"Working…":"Sync pending trades & executions now"}</Text></Pressable>
    </>}
    {notice?<Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:11,lineHeight:16,marginTop:10}}>{notice}</Text>:null}
  </View>;
}
