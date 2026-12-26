import React,{useEffect,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {calculateDailyLossStatus,calculatePositionSize,type PositionSizeResult} from "./risk-center";
const KEY="samfxbook.risk-center.v1";
type Settings={equity:string;riskPercent:string;entry:string;stop:string;valuePerPriceUnit:string;side:"Long"|"Short";currency:string;dailyLoss:string;dailyLossLimit:string};
const INITIAL:Settings={equity:"",riskPercent:"0.25",entry:"",stop:"",valuePerPriceUnit:"",side:"Long",currency:"USD",dailyLoss:"",dailyLossLimit:""};
function localDateKey(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function Input({label,value,onChangeText,placeholder,keyboardType="decimal-pad"}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder:string;keyboardType?:"default"|"decimal-pad"}){
 return <View style={{marginTop:10}}><Text style={{color:"#b8c5d5",fontSize:11,fontWeight:"700",marginBottom:6}}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#7f8a9b" keyboardType={keyboardType} style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:11,fontSize:14}}/></View>;
}
export default function RiskCenterPanel(){
 const [settings,setSettings]=useState<Settings>(INITIAL);const [result,setResult]=useState<PositionSizeResult|null>(null);
 const [daily,setDaily]=useState<ReturnType<typeof calculateDailyLossStatus>|null>(null);const [message,setMessage]=useState("");
 useEffect(()=>{let active=true;AsyncStorage.getItem(KEY).then(raw=>{if(!active||!raw)return;const {dailyLossDate,...value}=JSON.parse(raw) as Partial<Settings>&{dailyLossDate?:string};setSettings({...INITIAL,...value,dailyLoss:dailyLossDate===localDateKey()?(value.dailyLoss??""):"",side:value.side==="Short"?"Short":"Long"});}).catch(()=>{if(active)setMessage("Saved risk settings could not be loaded.");});return()=>{active=false;};},[]);
 function set<K extends keyof Settings>(key:K,value:Settings[K]){setSettings(old=>({...old,[key]:value}));setResult(null);setDaily(null);}
 function calculate(){try{if(!/^[A-Z]{3}$/.test(settings.currency.trim().toUpperCase()))throw new Error("Enter a three-letter account currency code.");const next=calculatePositionSize(settings);const loss=settings.dailyLoss.trim()&&settings.dailyLossLimit.trim()?calculateDailyLossStatus(settings.dailyLoss,settings.dailyLossLimit):null;setResult(next);setDaily(loss);setMessage("Position size calculated. The value-per-price-unit input is user-supplied; verify it against your instrument and account specifications.");}catch(e){setResult(null);setDaily(null);setMessage(e instanceof Error?e.message:"Could not calculate position size.");}}
 async function save(){try{await AsyncStorage.setItem(KEY,JSON.stringify({...settings,dailyLossDate:localDateKey()}));setMessage("Risk settings saved. Daily loss input clears on the next app launch after your local calendar day changes.");}catch{setMessage("Could not save risk settings.");}}
 const button=(label:string,fn:()=>void)=> <Pressable accessibilityRole="button" onPress={fn} style={{backgroundColor:"#263b59",padding:12,borderRadius:9,marginTop:12}}><Text style={{color:"white",fontWeight:"700",textAlign:"center"}}>{label}</Text></Pressable>;
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:27}}>
  <Text style={{color:"#f4f7fb",fontSize:18,fontWeight:"800"}}>Risk Center</Text>
  <Text style={{color:"#8fa0b5",fontSize:12,lineHeight:18,marginTop:5}}>Pre-trade position sizing and daily-loss tracking. No orders are sent and no instrument multiplier or FX rate is assumed.</Text>
  <Input label="Account equity / balance" value={settings.equity} onChangeText={v=>set("equity",v)} placeholder="e.g. 10000"/>
  <Input label="Risk per trade (%)" value={settings.riskPercent} onChangeText={v=>set("riskPercent",v)} placeholder="e.g. 0.25"/>
  <View style={{flexDirection:"row",gap:8,marginTop:12}}>
   {(["Long","Short"] as const).map(side=><Pressable key={side} onPress={()=>set("side",side)} style={{flex:1,padding:10,borderRadius:8,backgroundColor:settings.side===side?"#28735d":"#263b59"}}><Text style={{color:"white",textAlign:"center",fontWeight:"700"}}>{side}</Text></Pressable>)}
  </View>
  <View style={{flexDirection:"row",gap:10}}>
   <View style={{flex:1}}><Input label="Entry price" value={settings.entry} onChangeText={v=>set("entry",v)} placeholder="Entry"/></View>
   <View style={{flex:1}}><Input label="Stop price" value={settings.stop} onChangeText={v=>set("stop",v)} placeholder="Stop"/></View>
  </View>
  <Input label="Value per 1.0 price move × 1.0 unit (account currency)" value={settings.valuePerPriceUnit} onChangeText={v=>set("valuePerPriceUnit",v)} placeholder="Must be verified for this instrument"/>
  <Input label="Account currency label" value={settings.currency} onChangeText={v=>set("currency",v.toUpperCase())} placeholder="USD" keyboardType="default"/>
  {button("Calculate position size",calculate)}
  {result?<View style={{backgroundColor:"#0b1524",padding:12,borderRadius:9,marginTop:12}}>
   <Text style={{color:"#91a3b9",fontSize:10,fontWeight:"700"}}>MAXIMUM PLANNED RISK</Text><Text style={{color:"#a9ddc7",fontSize:22,fontWeight:"800"}}>{settings.currency} {result.riskAmount}</Text>
   <Text style={{color:"#c5d2e3",marginTop:8}}>Stop distance: {result.stopDistance}</Text>
   <Text style={{color:"#c5d2e3",marginTop:4}}>Risk per 1 unit: {settings.currency} {result.riskPerUnit}</Text>
   <Text style={{color:"white",fontSize:18,fontWeight:"800",marginTop:10}}>Position size: {result.quantity}</Text>
   <Text style={{color:"#8fa0b5",fontSize:10,marginTop:5}}>Quantity rounded down to 8 decimal places to avoid exceeding the calculated risk.</Text>
  </View>:null}
  <View style={{height:1,backgroundColor:"#26384e",marginVertical:16}}/>
  <Text style={{color:"#f4f7fb",fontWeight:"800"}}>Daily loss monitor</Text>
  <Text style={{color:"#8fa0b5",fontSize:11,marginTop:4}}>Enter today's net loss and your daily loss limit in the same account currency. This is manual tracking, not live account data.</Text>
  <View style={{flexDirection:"row",gap:10}}>
   <View style={{flex:1}}><Input label="Today's loss" value={settings.dailyLoss} onChangeText={v=>set("dailyLoss",v)} placeholder="0"/></View>
   <View style={{flex:1}}><Input label="Daily loss limit" value={settings.dailyLossLimit} onChangeText={v=>set("dailyLossLimit",v)} placeholder="e.g. 200"/></View>
  </View>
  {daily?<View style={{padding:10,backgroundColor:"#0b1524",borderRadius:8,marginTop:10}}><Text style={{color:daily.limitReached?"#ffb0a8":"#a9ddc7",fontWeight:"800"}}>{daily.limitReached?"Daily loss limit reached":"Remaining daily loss allowance: "+settings.currency+" "+daily.remaining}</Text><Text style={{color:"#9aaabd",fontSize:10,marginTop:4}}>Limit usage: {daily.usedPercent}% · Manual tracking only.</Text></View>:null}
  {button("Save settings on this device",()=>void save())}
  {message?<Text accessibilityLiveRegion="polite" style={{color:"#9fc9e9",fontSize:11,lineHeight:16,marginTop:10}}>{message}</Text>:null}
 </View>;
}
