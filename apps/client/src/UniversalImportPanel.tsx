import React,{useEffect,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {randomUUID} from "expo-crypto";
import {mergeTrades} from "./storage";
import {analyzeTradeImport,mapImportedTrades,type ImportAnalysis,type ImportField,type ImportMapping} from "./universal-import";

const KEY="samfxbook.import-templates.v1";
type Template={name:string;headers:string[];mapping:ImportMapping};
const FIELDS:ImportField[]=["symbol","side","entry","exit","quantity","createdAt"];
export default function UniversalImportPanel({onImported}:{onImported:()=>Promise<void>}){
 const [source,setSource]=useState("");const [analysis,setAnalysis]=useState<ImportAnalysis|null>(null);
 const [mapping,setMapping]=useState<ImportMapping>({});const [preview,setPreview]=useState<ReturnType<typeof mapImportedTrades>|null>(null);
 const [templates,setTemplates]=useState<Template[]>([]);const [templateName,setTemplateName]=useState("");const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 useEffect(()=>{AsyncStorage.getItem(KEY).then(v=>{if(v){const parsed=JSON.parse(v) as Template[];if(Array.isArray(parsed))setTemplates(parsed);}}).catch(()=>setMessage("Saved templates could not be loaded on this device."));},[]);
 function inspect(){try{const a=analyzeTradeImport(source);setAnalysis(a);setMapping(a.suggested);setPreview(null);setMessage(`Found ${a.headers.length} columns and ${a.rows.length} rows. Review every mapping before importing.`);}catch(e){setAnalysis(null);setPreview(null);setMessage(e instanceof Error?e.message:"Could not inspect this file.");}}
 function change(field:ImportField,value:string){setMapping(old=>({...old,[field]:value===""?undefined:Number(value)}));setPreview(null);}
 function makePreview(){if(!analysis)return;try{const result=mapImportedTrades(analysis,mapping,()=>randomUUID());setPreview(result);setMessage(`Validated ${result.trades.length} rows. No data has been saved yet.`);}catch(e){setPreview(null);setMessage(e instanceof Error?e.message:"Mapping validation failed.");}}
 async function saveTemplate(){const name=templateName.trim();if(!name){setMessage("Enter a name for this mapping template.");return;}const next=[...templates.filter(t=>t.name!==name),{name,headers:analysis?.headers??[],mapping}].slice(-30);try{await AsyncStorage.setItem(KEY,JSON.stringify(next));setTemplates(next);setTemplateName("");setMessage("Reusable mapping template saved on this device.");}catch{setMessage("Could not save the mapping template.");}}
 async function importNow(){if(!preview)return;setBusy(true);try{const count=await mergeTrades(preview.trades);await onImported();setMessage(`Imported ${count} new trades locally. ${preview.warnings.join(" ")}`);setSource("");setAnalysis(null);setPreview(null);}catch(e){setMessage(e instanceof Error?e.message:"Import failed; review your source and try again.");}finally{setBusy(false);}}
 const button=(label:string,onPress:()=>void,disabled=false)=> <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{padding:12,marginTop:8,borderRadius:8,backgroundColor:disabled?"#777":"#263b59"}}><Text style={{color:"white",fontWeight:"600"}}>{label}</Text></Pressable>;
 return <View style={{backgroundColor:"#121c2b",padding:16,borderRadius:14,marginTop:12}}>
  <Text style={{color:"white",fontSize:18,fontWeight:"700"}}>Universal trade import</Text>
  <Text style={{color:"#b8c5d8",marginTop:6}}>Paste CSV from any source. Map its columns yourself; unknown columns are ignored, never guessed. Excel files and direct broker connections are not enabled in this version.</Text>
  <TextInput multiline value={source} onChangeText={v=>{setSource(v);setAnalysis(null);setPreview(null);}} placeholder="Paste CSV header and rows here…" placeholderTextColor="#8290a4" autoCapitalize="none" style={{backgroundColor:"#202d40",color:"white",padding:12,minHeight:120,marginTop:12,borderRadius:8,textAlignVertical:"top"}}/>
  {button("Inspect columns",inspect,!source.trim()||busy)}
  {analysis?<View style={{marginTop:12}}>
   <Text style={{color:"white",fontWeight:"700"}}>Map source columns</Text>
   {FIELDS.map(field=><View key={field} style={{marginTop:10}}>
    <Text style={{color:"#c5d2e3",marginBottom:4}}>{field}{["symbol","side","entry","quantity"].includes(field)?" *": " (optional)"}</Text>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
     <Pressable onPress={()=>change(field,"")} style={{padding:8,backgroundColor:mapping[field]===undefined?"#49617f":"#263b59",borderRadius:6}}><Text style={{color:"white"}}>Ignore</Text></Pressable>
     {analysis.headers.map((header,i)=><Pressable key={i} onPress={()=>change(field,String(i))} style={{padding:8,backgroundColor:mapping[field]===i?"#28735d":"#263b59",borderRadius:6}}><Text style={{color:"white"}}>{header}</Text></Pressable>)}
    </View>
   </View>)}
   <TextInput value={templateName} onChangeText={setTemplateName} placeholder="Template name (e.g. My platform export)" placeholderTextColor="#8290a4" style={{backgroundColor:"#202d40",color:"white",padding:10,marginTop:12,borderRadius:8}}/>
   {button("Save reusable mapping",saveTemplate)}
   {templates.length>0?<View style={{marginTop:10}}><Text style={{color:"white",fontWeight:"700"}}>Saved templates</Text>{templates.map(t=><Pressable key={t.name} onPress={()=>{if(!analysis)return;const remapped:ImportMapping={};for(const field of FIELDS){const oldIndex=t.mapping[field];if(oldIndex===undefined)continue;const oldHeader=t.headers[oldIndex];const newIndex=analysis.headers.findIndex(h=>h.trim().toLowerCase()===oldHeader?.trim().toLowerCase());if(newIndex>=0)remapped[field]=newIndex;}setMapping(remapped);setPreview(null);setMessage("Template matched by column name. Review the mapped fields before validating.");}} style={{padding:8,marginTop:4,backgroundColor:"#263b59",borderRadius:6}}><Text style={{color:"white"}}>{t.name}</Text></Pressable>)}</View>:null}
   {button("Validate mapped preview",makePreview)}
  </View>:null}
  {preview?<View style={{marginTop:10}}>
   <Text style={{color:"#a9ddc7"}}>{preview.trades.length} rows validated; import has not started.</Text>
   {preview.warnings.map(w=><Text key={w} style={{color:"#e5c98d",marginTop:4}}>{w}</Text>)}
   {button(busy?"Importing…":"Import validated trades",()=>void importNow(),busy)}
  </View>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:"#c5d2e3",marginTop:10}}>{message}</Text>:null}
 </View>;
}
