import React,{useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import type {JournalTrade} from "./storage.types";
import {getSupabase} from "./supabase";
export default function TelegramIntegrationPanel({workspaceId,trades}:{workspaceId:string|null;trades:JournalTrade[]}){
 const [botToken,setBotToken]=useState(""),[chatId,setChatId]=useState(""),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false),[notice,setNotice]=useState("Telegram is optional. Save your own bot credentials to SamFXBook's encrypted Supabase Vault, then send messages on demand.");
 async function invoke(action:"save"|"status"|"delete"|"test"|"summary"){
  if(!workspaceId){setNotice("Sign in and select a workspace first.");return;}
  if(action==="save"&&(!botToken.trim()||!chatId.trim())){setNotice("Enter both your Telegram bot token and destination chat ID.");return;}
  setBusy(true);setNotice("");
  try{
   const closed=trades.filter(t=>Boolean(t.closedAt||t.exit.trim()));
   const outcomes=closed.map(t=>{const entry=Number(t.entry),exit=Number(t.exit);if(!Number.isFinite(entry)||!Number.isFinite(exit))return "unknown";const up=exit>entry,down=exit<entry;return (t.side==="Long"?up:t.side==="Short"?down:up)?"win":(up||down)?"loss":"breakeven";});
   const summary={totalTrades:trades.length,closedTrades:closed.length,wins:outcomes.filter(x=>x==="win").length,losses:outcomes.filter(x=>x==="loss").length,breakeven:outcomes.filter(x=>x==="breakeven").length,openTrades:trades.length-closed.length};
   const {data,error}=await getSupabase().functions.invoke("telegram-notify",{body:{action,workspace_id:workspaceId,...(action==="save"?{bot_token:botToken.trim(),chat_id:chatId.trim()}:{}),...(action==="summary"?{summary}:{})}});
   if(error)throw new Error(error.message||"Telegram request failed.");if(data?.error)throw new Error(String(data.error));
   if(action==="save"){setConnected(true);setBotToken("");setNotice("Credentials saved in encrypted Supabase Vault. The bot token was cleared from this screen.");}
   else if(action==="status"){setConnected(data?.connected===true);if(data?.chat_id)setChatId(String(data.chat_id));setNotice(data?.connected?"Telegram credentials are saved. The bot token is never returned to this app.":"No saved Telegram credentials found.");}
   else if(action==="delete"){setConnected(false);setBotToken("");setChatId("");setNotice(data?.deleted?"Saved Telegram credentials deleted from Vault.":"No saved credentials were found.");}
   else setNotice(action==="test"?"Telegram test message sent. No journal data was included.":"Journal summary sent. Only aggregate trade counts and directional outcomes were shared.");
  }catch(error){setNotice(error instanceof Error?error.message:"Telegram integration is unavailable.");}
  finally{setBusy(false);}
 }
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:24}}>
  <Text style={{color:"#f4f7fb",fontSize:17,fontWeight:"800"}}>Telegram notifications</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Your bot token is stored encrypted in Supabase Vault and is only decrypted inside the server function when you request delivery. It is never returned to the app or written to ordinary journal tables. Your chat ID is stored as connection metadata. Messages are user-triggered; no automatic alerts are enabled yet.</Text>
  <Text style={{color:"#b8c5d5",fontSize:10,fontWeight:"800",marginTop:10}}>Bot token</Text>
  <TextInput value={botToken} onChangeText={setBotToken} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="123456:your-bot-token" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderColor:"#2b405a",borderWidth:1,borderRadius:8,padding:10,marginTop:6,fontSize:10}}/>
  <Text style={{color:"#b8c5d5",fontSize:10,fontWeight:"800",marginTop:10}}>Destination chat ID</Text>
  <TextInput value={chatId} onChangeText={setChatId} keyboardType="default" autoCapitalize="none" placeholder="Your Telegram chat ID" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderColor:"#2b405a",borderWidth:1,borderRadius:8,padding:10,marginTop:6,fontSize:10}}/>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:10}}>
   <Pressable disabled={busy||!workspaceId||!botToken.trim()||!chatId.trim()} onPress={()=>invoke("save")} style={{backgroundColor:"#23476a",borderRadius:8,padding:11,opacity:busy||!workspaceId||!botToken.trim()||!chatId.trim()?0.55:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Save credentials</Text></Pressable>
   <Pressable disabled={busy||!workspaceId} onPress={()=>invoke("status")} style={{backgroundColor:"#35445a",borderRadius:8,padding:11,opacity:busy||!workspaceId?0.55:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Check status</Text></Pressable>
   <Pressable disabled={busy||!workspaceId||!connected} onPress={()=>invoke("test")} style={{backgroundColor:"#28533f",borderRadius:8,padding:11,opacity:busy||!workspaceId||!connected?0.55:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Send test</Text></Pressable>
   <Pressable disabled={busy||!workspaceId||!connected||!trades.length} onPress={()=>invoke("summary")} style={{backgroundColor:"#28533f",borderRadius:8,padding:11,opacity:busy||!workspaceId||!connected||!trades.length?0.55:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>Send journal summary</Text></Pressable>
   <Pressable disabled={busy||!workspaceId||!connected} onPress={()=>invoke("delete")} style={{backgroundColor:"#633b42",borderRadius:8,padding:11,opacity:busy||!workspaceId||!connected?0.55:1}}><Text style={{color:"#ffe7e7",fontSize:10,fontWeight:"800"}}>Delete saved credentials</Text></Pressable>
  </View>
  <Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:10,lineHeight:15,marginTop:9}}>{notice}</Text>
 </View>;
}
