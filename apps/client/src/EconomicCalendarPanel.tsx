import React,{useEffect,useMemo,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type {JournalTrade} from "./storage.types";
import {dedupeEconomicEvents,parseEconomicCalendarCsv,normalizeFmpEconomicEvents,correlateClosedTradesToEvents,type EconomicEvent} from "./economic-calendar";
import {getSupabase} from "./supabase";

const STORAGE_KEY="samfxbook.economic-calendar.v1";
function buttonStyle(disabled:boolean){return {backgroundColor:"#23476a",borderRadius:8,paddingVertical:10,paddingHorizontal:12,opacity:disabled?0.55:1};}
export default function EconomicCalendarPanel({trades,workspaceId}:{trades:JournalTrade[];workspaceId:string|null}){
 const [events,setEvents]=useState<EconomicEvent[]>([]);
 const [csv,setCsv]=useState("");
 const [apiKey,setApiKey]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("Import a calendar CSV or enter your own optional FMP key. Event times are stored as UTC.");
 const [filter,setFilter]=useState<"all"|"high"|"medium"|"low">("all");
 useEffect(()=>{let active=true;AsyncStorage.getItem(STORAGE_KEY).then(raw=>{if(!active||!raw)return;try{const parsed=JSON.parse(raw);if(Array.isArray(parsed))setEvents(parsed as EconomicEvent[]);}catch{setNotice("Saved calendar cache could not be read. Import a fresh CSV to replace it.");}}).catch(()=>setNotice("Calendar cache is unavailable on this device."));return()=>{active=false;};},[]);
 async function persist(next:EconomicEvent[]){setEvents(next);try{await AsyncStorage.setItem(STORAGE_KEY,JSON.stringify(next));}catch{setNotice("Events loaded for this session, but the local cache could not be saved.");}}
 const correlations=useMemo(()=>correlateClosedTradesToEvents(trades,events),[trades,events]);
 const related=new Map(correlations.map(item=>[item.event.id,item.trades.length] as const));
 const visible=events.filter(event=>filter==="all"||event.impact===filter).slice(0,40);
 async function importCsv(){setBusy(true);setNotice("");try{const parsed=parseEconomicCalendarCsv(csv);await persist(dedupeEconomicEvents([...events,...parsed]));setCsv("");setNotice("Imported "+parsed.length+" event(s). Events stay on this device and are not cloud-synced.");}catch(error){setNotice(error instanceof Error?error.message:"Could not import calendar CSV.");}finally{setBusy(false);}}
 async function fetchProvider(){if(!workspaceId){setNotice("Sign in and select a workspace to fetch provider events. CSV import works without cloud access.");return;}if(!apiKey.trim()){setNotice("Enter your own FMP API key. It is used for this request only and is not saved.");return;}setBusy(true);setNotice("");try{const from=new Date().toISOString().slice(0,10);const to=new Date(Date.now()+30*86400000).toISOString().slice(0,10);const {data,error}=await getSupabase().functions.invoke("economic-calendar",{body:{action:"fetch",workspace_id:workspaceId,from,to,api_key:apiKey.trim()}});if(error)throw new Error(error.message||"Calendar provider request failed.");if(data?.error)throw new Error(String(data.error));const fetched=normalizeFmpEconomicEvents(data?.events);await persist(dedupeEconomicEvents([...events,...fetched]));setNotice("Fetched "+fetched.length+" event(s) from "+String(data?.provider??"provider")+". Times are UTC. Your key was not stored.");}catch(error){setNotice(error instanceof Error?error.message:"Could not fetch calendar data.");}finally{setBusy(false);}}
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:24}}>
  <Text style={{color:"#f4f7fb",fontSize:18,fontWeight:"800"}}>Economic calendar & event review</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Import CSV or use your own FMP API key. Keys remain in this screen's memory and are sent only when you request a fetch; they are not saved to the device or server. Closed-trade correlations use recorded close time within ±60 minutes and matching currency in the symbol; this is context, not proof of causation.</Text>
  <Text style={{color:"#b8c5d5",fontSize:10,fontWeight:"700",marginTop:12}}>Your FMP API key (optional)</Text>
  <TextInput value={apiKey} onChangeText={setApiKey} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Paste your own FMP key" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderColor:"#2b405a",borderWidth:1,borderRadius:8,padding:10,marginTop:7,fontSize:10}}/>
  <Text style={{color:"#b8c5d5",fontSize:10,fontWeight:"700",marginTop:12}}>Paste event CSV</Text>
  <TextInput multiline value={csv} onChangeText={setCsv} placeholder={"date,country,currency,event,impact,actual,estimate,previous\n2026-12-26T13:30:00Z,US,USD,Core CPI,High,,,"} placeholderTextColor="#7f8a9b" style={{minHeight:90,maxHeight:180,textAlignVertical:"top",color:"#f4f7fb",backgroundColor:"#0b1524",borderColor:"#2b405a",borderWidth:1,borderRadius:8,padding:10,marginTop:7,fontSize:10}}/>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:8}}>
   <Pressable disabled={busy||!csv.trim()} onPress={importCsv} style={buttonStyle(busy||!csv.trim())}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Import CSV</Text></Pressable>
   <Pressable disabled={busy||!workspaceId||!apiKey.trim()} onPress={fetchProvider} style={buttonStyle(busy||!workspaceId||!apiKey.trim())}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>{busy?"Working…":"Fetch next 30 days"}</Text></Pressable>
   <Pressable disabled={busy||!events.length} onPress={()=>persist([])} style={{backgroundColor:"#321f2a",borderRadius:8,paddingVertical:10,paddingHorizontal:12,opacity:busy||!events.length?0.55:1}}><Text style={{color:"#efaaaa",fontSize:10,fontWeight:"800"}}>Clear local cache</Text></Pressable>
  </View>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginTop:13}}>
   {(["all","high","medium","low"] as const).map(value=><Pressable key={value} onPress={()=>setFilter(value)} style={{backgroundColor:filter===value?"#28547b":"#0b1524",borderRadius:7,paddingVertical:6,paddingHorizontal:10}}><Text style={{color:filter===value?"#e5f3ff":"#91a3b9",fontSize:9,fontWeight:"700"}}>{value.toUpperCase()}</Text></Pressable>)}
  </View>
  <Text style={{color:"#9aacc1",fontSize:10,marginTop:10}}>{events.length} cached events · {correlations.length} event(s) near recorded trade closes</Text>
  {visible.map(event=><View key={event.id} style={{borderTopWidth:1,borderTopColor:"#26384e",paddingVertical:9}}>
   <View style={{flexDirection:"row",justifyContent:"space-between",gap:8}}>
    <Text style={{color:"#e5edf6",fontSize:11,fontWeight:"800",flex:1}}>{event.title}</Text>
    <Text style={{color:event.impact==="high"?"#f0a0a0":event.impact==="medium"?"#e7bd7b":"#9fc9e9",fontSize:9,fontWeight:"800"}}>{event.impact.toUpperCase()}</Text>
   </View>
   <Text style={{color:"#8fa0b5",fontSize:9,marginTop:4}}>{new Date(event.time).toLocaleString()} · {event.currency} · {event.source.toUpperCase()}{related.get(event.id)? " · "+related.get(event.id)+" nearby trade close(s)":""}</Text>
   <Text style={{color:"#a9b8ca",fontSize:9,marginTop:3}}>Actual {event.actual??"—"} · Forecast {event.forecast??"—"} · Previous {event.previous??"—"}</Text>
  </View>)}
  {visible.length===0?<Text style={{color:"#8fa0b5",fontSize:10,marginTop:10}}>No cached events for this filter. Import a CSV offline or enter an FMP key to fetch live data.</Text>:null}
  <Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:10,lineHeight:15,marginTop:10}}>{notice}</Text>
 </View>;
}
