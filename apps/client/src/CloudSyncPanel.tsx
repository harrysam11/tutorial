import React, { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { JournalTrade, LegacyTradeMapping } from "./storage.types";
import { getLegacyTradeMappings, saveLegacyTradeMapping, getPendingChanges } from "./storage";
import { createSupabaseTransport, pullSupabaseTrades } from "./sync.supabase";
import { syncPendingChanges } from "./sync.engine";
import { getSupabase } from "./supabase";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function CloudSyncPanel({ trades, workspaceId }: { trades: JournalTrade[]; workspaceId: string | null }) {
  const [mappings,setMappings]=useState<Record<string,LegacyTradeMapping>>({});
  const [accountIds,setAccountIds]=useState<Record<string,string>>({});
  const [instrumentIds,setInstrumentIds]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [accountName,setAccountName]=useState("Manual Trading Account");
  const [baseCurrency,setBaseCurrency]=useState("");
  const [assetClasses,setAssetClasses]=useState<Record<string,string>>({});
  const [quoteCurrencies,setQuoteCurrencies]=useState<Record<string,string>>({});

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
    setBusy(true);setNotice("");
    try{
      const result=await syncPendingChanges(
        {getPendingChanges,markChangesSynced:(await import("./storage")).markChangesSynced},
        createSupabaseTransport(workspaceId)
      );
      const pulled=await pullSupabaseTrades(workspaceId);
      setNotice("Checked "+result.examined+" queued events; accepted "+result.acknowledged+"; conflicts/unmapped "+result.conflicts.length+"; pulled/updated "+pulled.applied+"; protected local conflicts "+pulled.conflicts.length+".");
    }catch(error){setNotice(error instanceof Error?error.message:"Cloud sync failed. Local entries remain saved.");}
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
      <Pressable disabled={busy||trades.length===0} onPress={syncNow} style={{backgroundColor:"#3b91d1",padding:12,borderRadius:9,alignItems:"center",marginTop:13,opacity:busy||trades.length===0?0.5:1}}><Text style={{color:"#fff",fontWeight:"800",fontSize:12}}>{busy?"Working…":"Sync pending trades now"}</Text></Pressable>
    </>}
    {notice?<Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:11,lineHeight:16,marginTop:10}}>{notice}</Text>:null}
  </View>;
}
