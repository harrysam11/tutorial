import React,{useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import type {JournalTrade} from "./storage.types";
import {getSupabase} from "./supabase";

type Action="save"|"status"|"delete"|"test"|"summary"|"schedule_get"|"schedule_save"|"schedule_pause"|"schedule_delete"|"schedule_history";
type Delivery={id:string;status:string;error_code:string|null;scheduled_at:string;sent_at:string|null;local_run_date:string;telegram_message_id:number|null};
const days=[["Mon",1],["Tue",2],["Wed",3],["Thu",4],["Fri",5],["Sat",6],["Sun",7]] as const;

export default function TelegramIntegrationPanel({workspaceId,trades}:{workspaceId:string|null;trades:JournalTrade[]}){
 const [botToken,setBotToken]=useState(""),[chatId,setChatId]=useState(""),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false);
 const [notice,setNotice]=useState("Telegram is optional. Save your own bot credentials to encrypted Supabase Vault. Scheduled summaries are off until you explicitly enable them.");
 const [frequency,setFrequency]=useState<"daily"|"weekly">("daily"),[weekday,setWeekday]=useState(1);
 const [sendTime,setSendTime]=useState("09:00");
 const [timezone,setTimezone]=useState(()=>Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC");
 const [scheduleEnabled,setScheduleEnabled]=useState(false),[scheduleConfigured,setScheduleConfigured]=useState(false),[history,setHistory]=useState<Delivery[]>([]);

 async function invoke(action:Action){
  if(!workspaceId){setNotice("Sign in and select a workspace first.");return;}
  if(action==="save"&&(!botToken.trim()||!chatId.trim())){setNotice("Enter both your Telegram bot token and destination chat ID.");return;}
  if(action==="schedule_save"&&!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(sendTime)){setNotice("Enter the schedule time in 24-hour HH:MM format.");return;}
  setBusy(true);setNotice("");
  try{
   const closed=trades.filter(t=>Boolean(t.closedAt||t.exit.trim()));
   const outcomes=closed.map(t=>{const entry=Number(t.entry),exit=Number(t.exit);if(!Number.isFinite(entry)||!Number.isFinite(exit))return "unknown";const up=exit>entry,down=exit<entry;return (t.side==="Long"?up:t.side==="Short"?down:up)?"win":(up||down)?"loss":"breakeven";});
   const summary={totalTrades:trades.length,closedTrades:closed.length,wins:outcomes.filter(x=>x==="win").length,losses:outcomes.filter(x=>x==="loss").length,breakeven:outcomes.filter(x=>x==="breakeven").length,openTrades:trades.length-closed.length};
   const scheduleBody=action==="schedule_save"?{frequency,weekday:frequency==="weekly"?weekday:null,send_time:sendTime,timezone,enabled:true}:{};
   const {data,error}=await getSupabase().functions.invoke("telegram-notify",{body:{
    action,workspace_id:workspaceId,
    ...(action==="save"?{bot_token:botToken.trim(),chat_id:chatId.trim()}:{}),
    ...(action==="summary"?{summary}:{}),...scheduleBody,
    ...(action==="schedule_pause"?{enabled:false}:{})
   }});
   if(error)throw new Error(error.message||"Telegram request failed.");if(data?.error)throw new Error(String(data.error));
   if(action==="save"){setConnected(true);setBotToken("");setNotice("Credentials saved in encrypted Supabase Vault. The bot token was cleared from this screen.");}
   else if(action==="status"){setConnected(data?.connected===true);if(data?.chat_id)setChatId(String(data.chat_id));setNotice(data?.connected?"Telegram credentials are saved. The bot token is never returned to this app.":"No saved Telegram credentials found.");}
   else if(action==="delete"){setConnected(false);setBotToken("");setChatId("");setScheduleEnabled(false);setScheduleConfigured(false);setNotice(data?.deleted?"Saved Telegram credentials deleted. Any scheduled summary was automatically paused.":"No saved credentials were found.");}
   else if(action==="test")setNotice("Telegram test message sent. No journal data was included.");
   else if(action==="summary")setNotice("Manual journal summary sent. Only aggregate counts and directional outcomes were shared.");
   else if(action==="schedule_get"){
    const s=data?.schedule;if(s){setFrequency(s.frequency==="weekly"?"weekly":"daily");if(s.weekday)setWeekday(Number(s.weekday));setSendTime(String(s.send_time||"09:00").slice(0,5));setTimezone(String(s.timezone||timezone));setScheduleEnabled(s.enabled===true);setScheduleConfigured(true);}
    else {setScheduleEnabled(false);setScheduleConfigured(false);}
    setNotice(s?"Saved schedule loaded.":"No scheduled summary is configured.");
   }else if(action==="schedule_save"){setScheduleEnabled(true);setScheduleConfigured(true);setNotice("Scheduled summary enabled. It will use your saved Telegram connection and database journal counts.");}
   else if(action==="schedule_pause"){setScheduleEnabled(false);setNotice("Scheduled summary paused. No future automatic messages will be queued.");}
   else if(action==="schedule_delete"){setScheduleEnabled(false);setScheduleConfigured(false);setNotice(data?.deleted?"Schedule deleted. Existing delivery history is retained.":"No active schedule was found.");}
   else if(action==="schedule_history"){setHistory(Array.isArray(data?.history)?data.history:[]);setNotice("Delivery history refreshed.");}
  }catch(error){setNotice(error instanceof Error?error.message:"Telegram integration is unavailable.");}
  finally{setBusy(false);}
 }
 const button=(label:string,action:Action,color:string,disabled=false)=><Pressable disabled={busy||!workspaceId||disabled} onPress={()=>invoke(action)} style={{backgroundColor:color,borderRadius:8,padding:10,opacity:busy||!workspaceId||disabled?0.5:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>{label}</Text></Pressable>;
 const inputStyle={color:"#f4f7fb",backgroundColor:"#0b1524",borderColor:"#2b405a",borderWidth:1,borderRadius:8,padding:10,marginTop:6,fontSize:10} as const;
 const labelStyle={color:"#b8c5d5",fontSize:10,fontWeight:"800" as const,marginTop:10};
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:24}}>
  <Text style={{color:"#f4f7fb",fontSize:17,fontWeight:"800"}}>Telegram notifications</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Your bot token is stored encrypted in Supabase Vault and decrypted only on the server. Scheduled summaries are opt-in, use database journal records, and share aggregate counts only—never trade notes or monetary P&L.</Text>
  <Text style={labelStyle}>Bot token</Text>
  <TextInput value={botToken} onChangeText={setBotToken} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="123456:your-bot-token" placeholderTextColor="#7f8a9b" style={inputStyle}/>
  <Text style={labelStyle}>Destination chat ID</Text>
  <TextInput value={chatId} onChangeText={setChatId} keyboardType="default" autoCapitalize="none" placeholder="Your Telegram chat ID" placeholderTextColor="#7f8a9b" style={inputStyle}/>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:10}}>
   {button("Save credentials","save","#23476a",!botToken.trim()||!chatId.trim())}
   {button("Check status","status","#35445a")}
   {button("Send test","test","#28533f",!connected)}
   {button("Send journal summary","summary","#28533f",!connected||!trades.length)}
   {button("Delete credentials","delete","#633b42",!connected)}
  </View>
  <View style={{height:1,backgroundColor:"#26384e",marginVertical:16}}/>
  <Text style={{color:"#f4f7fb",fontSize:13,fontWeight:"800"}}>Scheduled journal summary</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Off by default. Choose a local time and timezone. The scheduler checks every minute and sends at most one summary per local calendar day.</Text>
  <Text style={labelStyle}>Frequency</Text>
  <View style={{flexDirection:"row",gap:8,marginTop:7}}>
   {(["daily","weekly"] as const).map(v=><Pressable key={v} onPress={()=>setFrequency(v)} style={{backgroundColor:frequency===v?"#28533f":"#26364b",padding:9,borderRadius:8}}><Text style={{color:"#f4f7fb",fontSize:10,fontWeight:"800"}}>{v==="daily"?"Every day":"Weekly"}</Text></Pressable>)}
  </View>
  {frequency==="weekly"?<>
   <Text style={labelStyle}>Day of week</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginTop:7}}>
    {days.map(([name,value])=><Pressable key={value} onPress={()=>setWeekday(value)} style={{backgroundColor:weekday===value?"#28533f":"#26364b",padding:8,borderRadius:7}}><Text style={{color:"#f4f7fb",fontSize:9,fontWeight:"800"}}>{name}</Text></Pressable>)}
   </View>
  </>:null}
  <Text style={labelStyle}>Local send time (24-hour)</Text>
  <TextInput value={sendTime} onChangeText={setSendTime} placeholder="09:00" placeholderTextColor="#7f8a9b" style={inputStyle} autoCapitalize="none"/>
  <Text style={labelStyle}>IANA timezone</Text>
  <TextInput value={timezone} onChangeText={setTimezone} placeholder="Asia/Kolkata" placeholderTextColor="#7f8a9b" style={inputStyle} autoCapitalize="none" autoCorrect={false}/>
  <Text style={{color:scheduleEnabled?"#8fe0ad":"#c1cada",fontSize:10,marginTop:10,fontWeight:"800"}}>Schedule: {scheduleEnabled?"Enabled":"Off"}</Text>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:9}}>
   {button("Enable / save schedule","schedule_save","#28533f",!connected)}
   {button("Pause schedule","schedule_pause","#633b42",!scheduleEnabled)}
   {button("Delete schedule","schedule_delete","#633b42",!scheduleConfigured)}
   {button("Load schedule","schedule_get","#35445a")}
   {button("Delivery history","schedule_history","#35445a")}
  </View>
  {history.length>0?<View style={{marginTop:12}}>
   <Text style={{color:"#b8c5d5",fontSize:10,fontWeight:"800",marginBottom:6}}>Recent deliveries</Text>
   {history.slice(0,8).map(item=><View key={item.id} style={{paddingVertical:6,borderTopWidth:1,borderTopColor:"#26384e"}}>
    <Text style={{color:"#dce7f3",fontSize:10}}>{item.local_run_date} · {item.status.toUpperCase()}</Text>
    {item.error_code?<Text style={{color:"#e6a5a5",fontSize:9}}>{item.error_code}</Text>:null}
   </View>)}
  </View>:null}
  <Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:10,lineHeight:15,marginTop:10}}>{notice}</Text>
 </View>;
}
