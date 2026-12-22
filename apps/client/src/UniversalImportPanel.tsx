import React,{useEffect,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {randomUUID} from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import {File as ExpoFile} from "expo-file-system";
import {analyzeTradeWorkbook,MAX_WORKBOOK_BYTES} from "./xlsx-import";
import {loadTrades,mergeTrades} from "./storage";
import {analyzeTradeImport,diagnoseImportedRows,removeDuplicateImportedTrades,type ImportAnalysis,type ImportField,type ImportMapping} from "./universal-import";

const KEY="samfxbook.import-templates.v1";
type Template={name:string;headers:string[];mapping:ImportMapping};
const FIELDS:ImportField[]=["symbol","side","entry","exit","quantity","createdAt","closedAt","initialRiskAmount","initialRiskCurrency"];
export default function UniversalImportPanel({onImported}:{onImported:()=>Promise<void>}){
 const [source,setSource]=useState("");const [analysis,setAnalysis]=useState<ImportAnalysis|null>(null);
 const [mapping,setMapping]=useState<ImportMapping>({});const [preview,setPreview]=useState<{trades:import("./storage.types").JournalTrade[];warnings:string[];errors:{rowNumber:number;error:string}[];duplicates:number}|null>(null);
 const [templates,setTemplates]=useState<Template[]>([]);const [workbookBytes,setWorkbookBytes]=useState<Uint8Array|null>(null);const [sheetNames,setSheetNames]=useState<string[]>([]);const [selectedSheet,setSelectedSheet]=useState("");const [sourceFileName,setSourceFileName]=useState("");const [templateName,setTemplateName]=useState("");const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 useEffect(()=>{AsyncStorage.getItem(KEY).then(v=>{if(v){const parsed=JSON.parse(v) as Template[];if(Array.isArray(parsed))setTemplates(parsed);}}).catch(()=>setMessage("Saved templates could not be loaded on this device."));},[]);
 function inspect(){try{const a=analyzeTradeImport(source);setAnalysis(a);setMapping(a.suggested);setPreview(null);setWorkbookBytes(null);setSheetNames([]);setSourceFileName("");setMessage(`Found ${a.headers.length} columns and ${a.rows.length} rows. Review every mapping before importing.`);}catch(e){setAnalysis(null);setPreview(null);setMessage(e instanceof Error?e.message:"Could not inspect this file.");}}
 async function chooseWorkbook(){setBusy(true);try{const picked=await DocumentPicker.getDocumentAsync({type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",copyToCacheDirectory:true,multiple:false});if(picked.canceled)return;const asset=picked.assets[0];if(!asset)throw new Error("No Excel file was selected.");if(!asset.name.toLowerCase().endsWith(".xlsx"))throw new Error("Choose an .xlsx workbook. Legacy .xls files are not supported.");if((asset.size??0)>MAX_WORKBOOK_BYTES)throw new Error("Excel workbook exceeds the 10 MB import limit.");const bytes=asset.file?new Uint8Array(await asset.file.arrayBuffer()):await new ExpoFile(asset.uri).bytes();const result=analyzeTradeWorkbook(bytes);const enriched={...result.analysis,sourceFileName:asset.name};setWorkbookBytes(bytes);setSheetNames(result.sheetNames);setSelectedSheet(result.worksheetName);setSourceFileName(asset.name);setSource("");setAnalysis(enriched);setMapping(enriched.suggested);setPreview(null);setMessage(`Loaded ${asset.name}: ${result.sheetNames.length} worksheet(s), ${enriched.rows.length} data row(s). Choose the worksheet and review the mapping.`);}catch(e){setMessage(e instanceof Error?e.message:"Could not read the selected workbook.");}finally{setBusy(false);}}
 function chooseSheet(name:string){if(!workbookBytes)return;try{const result=analyzeTradeWorkbook(workbookBytes,name);const enriched={...result.analysis,sourceFileName};setSelectedSheet(name);setAnalysis(enriched);setMapping(enriched.suggested);setPreview(null);setMessage(`Worksheet ${name}: ${enriched.rows.length} data row(s). Review every mapping before importing.`);}catch(e){setMessage(e instanceof Error?e.message:"Could not inspect this worksheet.");}}
 function change(field:ImportField,value:string){setMapping(old=>({...old,[field]:value===""?undefined:Number(value)}));setPreview(null);}
 async function makePreview(){if(!analysis)return;try{const diagnostic=diagnoseImportedRows(analysis,mapping,()=>randomUUID());const errors=diagnostic.rows.filter(r=>r.error).map(r=>({rowNumber:r.rowNumber,error:r.error!}));const valid=diagnostic.rows.flatMap(r=>r.trade?[r.trade]:[]);const local=await loadTrades();const reconciled=removeDuplicateImportedTrades(valid,local);setPreview({trades:reconciled.trades,warnings:diagnostic.warnings,errors,duplicates:reconciled.duplicates});setMessage(errors.length?errors.length+" row(s) need correction. Nothing has been saved.":"Preview ready: "+reconciled.trades.length+" new trades, "+reconciled.duplicates+" duplicate(s).");}catch(e){setPreview(null);setMessage(e instanceof Error?e.message:"Mapping validation failed.");}}
 async function saveTemplate(){const name=templateName.trim();if(!name){setMessage("Enter a name for this mapping template.");return;}const next=[...templates.filter(t=>t.name!==name),{name,headers:analysis?.headers??[],mapping}].slice(-30);try{await AsyncStorage.setItem(KEY,JSON.stringify(next));setTemplates(next);setTemplateName("");setMessage("Reusable mapping template saved on this device.");}catch{setMessage("Could not save the mapping template.");}}
 async function importNow(){if(!preview)return;setBusy(true);try{if(preview.errors.length)throw new Error("Fix invalid rows before importing. No trades were saved.");const count=await mergeTrades(preview.trades);await onImported();setMessage("Imported "+count+" new trades locally; skipped "+preview.duplicates+" duplicate(s). "+preview.warnings.join(" "));setSource("");setAnalysis(null);setPreview(null);setWorkbookBytes(null);setSheetNames([]);setSourceFileName("");}catch(e){setMessage(e instanceof Error?e.message:"Import failed; review your source and try again.");}finally{setBusy(false);}}
 const button=(label:string,onPress:()=>void,disabled=false)=> <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{padding:12,marginTop:8,borderRadius:8,backgroundColor:disabled?"#777":"#263b59"}}><Text style={{color:"white",fontWeight:"600"}}>{label}</Text></Pressable>;
 return <View style={{backgroundColor:"#121c2b",padding:16,borderRadius:14,marginTop:12}}>
  <Text style={{color:"white",fontSize:18,fontWeight:"700"}}>Universal trade import</Text>
  <Text style={{color:"#b8c5d8",marginTop:6}}>Import CSV, tab-separated data or .xlsx workbooks. Files are parsed locally on this device; nothing is uploaded. Source rows, headers and mappings are retained in the journal and encrypted backups. Broker connections are not enabled.</Text>\n  {button(busy?"Reading workbook…":"Choose .xlsx workbook",()=>void chooseWorkbook(),busy)}\n  {sheetNames.length>1?<View style={{marginTop:10}}><Text style={{color:"white",fontWeight:"700"}}>Worksheets in {sourceFileName}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:6,marginTop:6}}>{sheetNames.map(name=><Pressable key={name} onPress={()=>chooseSheet(name)} style={{padding:8,borderRadius:6,backgroundColor:selectedSheet===name?"#28735d":"#263b59"}}><Text style={{color:"white"}}>{name}</Text></Pressable>)}</View></View>:null}
  <TextInput multiline value={source} onChangeText={v=>{setSource(v);setAnalysis(null);setPreview(null);setWorkbookBytes(null);setSheetNames([]);setSourceFileName("");}} placeholder="Paste CSV header and rows here…" placeholderTextColor="#8290a4" autoCapitalize="none" style={{backgroundColor:"#202d40",color:"white",padding:12,minHeight:120,marginTop:12,borderRadius:8,textAlignVertical:"top"}}/>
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
   <Text style={{color:"#a9ddc7"}}>{preview.trades.length} new trades ready; {preview.duplicates} exact duplicate(s) will be skipped. Import has not started.</Text>
   {preview.errors.length>0?<View style={{marginTop:8}}><Text style={{color:"#ffb0a8",fontWeight:"700"}}>Rows requiring correction</Text>{preview.errors.slice(0,8).map(e=><Text key={e.rowNumber} style={{color:"#ffb0a8",marginTop:4}}>Row {e.rowNumber}: {e.error}</Text>)}{preview.errors.length>8?<Text style={{color:"#ffb0a8"}}>And {preview.errors.length-8} more invalid rows.</Text>:null}</View>:null}
   <Text style={{color:"white",fontWeight:"700",marginTop:8}}>Row preview (first 8)</Text>
   {preview.trades.slice(0,8).map(t=><Text key={t.id} style={{color:"#c5d2e3",marginTop:3}}>{t.symbol} · {t.side} · {t.entry} → {t.exit||"Open"} · Qty {t.quantity}</Text>)}
   {preview.trades.length>8?<Text style={{color:"#c5d2e3"}}>And {preview.trades.length-8} more valid rows.</Text>:null}
   {preview.warnings.map(w=><Text key={w} style={{color:"#e5c98d",marginTop:4}}>{w}</Text>)}
   {button(busy?"Importing…":"Import validated trades",()=>void importNow(),busy||preview.errors.length>0||preview.trades.length===0)}
  </View>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:"#c5d2e3",marginTop:10}}>{message}</Text>:null}
 </View>;
}
