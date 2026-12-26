import React,{useState} from "react";
import {Pressable,Share,Text,TextInput,View} from "react-native";
import type {JournalTrade} from "./storage.types";
import {buildMonthlyJournalSummary,buildTradesCsv} from "./reports";
function currentMonth(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}
export default function ReportExportPanel({trades}:{trades:JournalTrade[]}){
 const [month,setMonth]=useState(currentMonth()),[preview,setPreview]=useState(""),[message,setMessage]=useState("");
 function prepareCsv(){try{const value=buildTradesCsv(trades);setPreview(value);setMessage("CSV text prepared. You can select and copy it here or share it.");}catch(e){setMessage(e instanceof Error?e.message:"Could not prepare CSV.");}}
 function prepareMonth(){try{setPreview(buildMonthlyJournalSummary(trades,month));setMessage("Monthly summary prepared. This report uses count-based price-direction outcomes, not monetary P&L.");}catch(e){setMessage(e instanceof Error?e.message:"Could not prepare report.");}}
 async function share(){if(!preview){setMessage("Prepare an export or report first.");return;}try{await Share.share({title:"SamFXBook export",message:preview});setMessage("Share sheet opened.");}catch(e){setMessage(e instanceof Error?e.message:"Sharing is not available here. Select and copy the preview text.");}}
 const button=(label:string,fn:()=>void)=><Pressable accessibilityRole="button" onPress={fn} style={{backgroundColor:"#263b59",padding:11,borderRadius:8,marginTop:10}}><Text style={{color:"white",fontWeight:"700",textAlign:"center"}}>{label}</Text></Pressable>;
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:27}}>
  <Text style={{color:"#f4f7fb",fontSize:18,fontWeight:"800"}}>Reports & export</Text>
  <Text style={{color:"#8fa0b5",fontSize:11,lineHeight:17,marginTop:5}}>Export journal fields to CSV text or prepare a monthly summary. Review notes are included in the CSV; local import-source metadata is excluded.</Text>
  {button("Prepare full journal CSV",prepareCsv)}
  <Text style={{color:"#b8c5d5",fontSize:11,fontWeight:"700",marginTop:14}}>Monthly summary · trade creation month</Text>
  <TextInput value={month} onChangeText={setMonth} placeholder="YYYY-MM" placeholderTextColor="#7f8a9b" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:10,marginTop:7}}/>
  {button("Prepare monthly summary",prepareMonth)}
  {preview?<TextInput multiline editable={false} selectTextOnFocus value={preview} style={{color:"#c5d2e3",backgroundColor:"#0b1524",borderRadius:8,padding:10,marginTop:12,minHeight:100,maxHeight:180,textAlignVertical:"top"}}/>:null}
  {preview?button("Share prepared text",()=>void share()):null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:"#9fc9e9",fontSize:11,marginTop:10}}>{message}</Text>:null}
 </View>;
}
