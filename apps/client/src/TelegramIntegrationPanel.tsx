import React,{useEffect,useState} from "react";
import {Pressable,Text,View} from "react-native";
import {getSupabase} from "./supabase";
export default function TelegramIntegrationPanel({workspaceId}:{workspaceId:string|null}){
 const [configured,setConfigured]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("Telegram is optional. Bot credentials stay on the server.");
 async function invoke(action:"status"|"test"){
  if(!workspaceId){setNotice("Sign in and select your workspace first.");return;}
  setBusy(true);setNotice("");
  try{const {data,error}=await getSupabase().functions.invoke("telegram-notify",{body:{action,workspace_id:workspaceId}});if(error)throw new Error(error.message||"Telegram request failed.");if(data?.error)throw new Error(String(data.error));setConfigured(Boolean(data?.configured));setNotice(action==="test"?"Test message sent to the configured Telegram chat.":"Telegram configuration checked.");}
  catch(error){setNotice(error instanceof Error?error.message:"Telegram integration is unavailable.");}
  finally{setBusy(false);}
 }
 useEffect(()=>{if(workspaceId)invoke("status");},[workspaceId]);
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:24}}>
  <Text style={{color:"#f4f7fb",fontSize:17,fontWeight:"800"}}>Telegram notifications</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Server-side bot connection test. The bot token and destination chat are never entered into or stored in the app. This does not send journal details or enable automatic alerts.</Text>
  <Text style={{color:"#b8c5d5",fontSize:10,fontWeight:"800",marginTop:10}}>{configured===true?"SERVER CONFIGURED":configured===false?"NOT CONFIGURED":"CHECKING CONFIGURATION"}</Text>
  <Pressable disabled={busy||!workspaceId} onPress={()=>invoke("test")} style={{backgroundColor:"#23476a",borderRadius:8,padding:11,alignItems:"center",marginTop:9,opacity:busy||!workspaceId?0.55:1}}><Text style={{color:"#e5f3ff",fontSize:10,fontWeight:"800"}}>{busy?"Please wait…":"Send test message"}</Text></Pressable>
  <Text accessibilityLiveRegion="polite" style={{color:"#a9c8e5",fontSize:10,lineHeight:15,marginTop:9}}>{notice}</Text>
 </View>;
}
