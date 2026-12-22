import React,{useEffect,useMemo,useState} from "react";
import {Pressable,Text,TextInput,View} from "react-native";
import type {JournalTrade,TradeExecution} from "./storage.types";
import type {ConfirmedInstrumentSpec} from "./financial-analytics";
import {calculateExecutionGrossTradePnl,sumGrossPnl} from "./financial-analytics";
import {calculateMonetaryPerformance} from "./monetary-performance";
import {calculateEquityCurve} from "./equity-curve";
import {averageRMultiple,calculateRMultiple,calculateRPerformance} from "./r-multiple";
import {loadInstrumentSpecs,saveInstrumentSpec} from "./instrument-specs";
import {summarizeExecutionFees} from "./execution-ledger";
import {calculateTaggedRPerformance} from "./tagged-r-performance";
function Input({label,value,onChangeText,placeholder,keyboardType="default"}:{label:string;value:string;onChangeText:(v:string)=>void;placeholder:string;keyboardType?:"default"|"decimal-pad"}){
 return <View style={{marginTop:9,flex:1}}><Text style={{color:"#b8c5d5",fontSize:11,fontWeight:"700",marginBottom:6}}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#7f8a9b" keyboardType={keyboardType} autoCapitalize="characters" style={{color:"#f4f7fb",backgroundColor:"#0b1524",borderWidth:1,borderColor:"#2b405a",borderRadius:9,padding:10,fontSize:13}}/></View>;
}
export default function FinancialAnalyticsPanel({trades,executions}:{trades:JournalTrade[];executions:TradeExecution[]}){
 const [specs,setSpecs]=useState<ConfirmedInstrumentSpec[]>([]),[activeCurrency,setActiveCurrency]=useState("USD");
 const [symbol,setSymbol]=useState(""),[multiplier,setMultiplier]=useState(""),[quoteCurrency,setQuoteCurrency]=useState("USD");
 const [accountCurrency,setAccountCurrency]=useState("USD"),[fxRate,setFxRate]=useState("1"),[source,setSource]=useState("");
 const [message,setMessage]=useState("");
 const [startingBalance,setStartingBalance]=useState("");
 useEffect(()=>{let active=true;loadInstrumentSpecs().then(rows=>{if(active)setSpecs(rows);}).catch(e=>{if(active)setMessage(e instanceof Error?e.message:"Could not load instrument specifications.");});return()=>{active=false;};},[]);
 const calculations=useMemo(()=>trades.filter(t=>t.exit.trim()).map(trade=>{
  const spec=specs.find(s=>s.symbol===trade.symbol.toUpperCase()&&s.accountCurrency===activeCurrency.trim().toUpperCase());
  if(!spec)return{trade,pnl:null,error:"No confirmed specification for "+activeCurrency+"."};
  try{return{trade,pnl:calculateExecutionGrossTradePnl(trade,executions,spec).grossPnl,error:null};}
  catch(e){return{trade,pnl:null,error:e instanceof Error?e.message:"P&L unavailable."};}
 }),[trades,specs,activeCurrency]);
 const valid=calculations.filter(row=>row.pnl!==null),total=valid.length?sumGrossPnl(valid.map(row=>row.pnl!)):null;
 const performance=useMemo(()=>calculateMonetaryPerformance(valid.map(row=>({tradeId:row.trade.id,pnl:row.pnl!}))),[valid]);
 const rRows=useMemo(()=>valid.flatMap(row=>{
  if(!row.trade.initialRiskAmount||row.trade.initialRiskCurrency?.trim().toUpperCase()!==activeCurrency.trim().toUpperCase())return [];
  try{return [{tradeId:row.trade.id,r:calculateRMultiple(row.pnl!,row.trade.initialRiskAmount)}];}catch{return [];}
 }),[valid,activeCurrency]);
 const averageR=useMemo(()=>averageRMultiple(rRows.map(row=>row.r)),[rRows]);
 const rByTrade=useMemo(()=>new Map(rRows.map(row=>[row.tradeId,row.r])),[rRows]);
 const rExcluded=valid.length-rRows.length;
 const rPerformance=useMemo(()=>calculateRPerformance(rRows.map(row=>row.r)),[rRows]);
 const taggedRPerformance=useMemo(()=>{
  const byId=new Map(valid.map(row=>[row.trade.id,row.trade]));
  return calculateTaggedRPerformance(rRows.map(row=>{
   const trade=byId.get(row.tradeId)!;
   return{tradeId:row.tradeId,r:row.r,...(trade.setup!==undefined?{setup:trade.setup}:{}),...(trade.confluences!==undefined?{confluences:trade.confluences}:{})};
  }));
 },[rRows,valid]);
 const fees=useMemo(()=>{try{return summarizeExecutionFees(executions);}catch{return[];}},[executions]);
 const equity=useMemo(()=>{
  const rows=valid.filter(row=>row.trade.closedAt).map(row=>({tradeId:row.trade.id,closedAt:row.trade.closedAt!,pnl:row.pnl!}));
  if(!startingBalance.trim())return{result:null,error:"Enter an explicit starting balance to calculate the equity curve.",included:rows.length,missing:valid.length-rows.length};
  try{return{result:calculateEquityCurve(rows,startingBalance.trim()),error:"",included:rows.length,missing:valid.length-rows.length};}
  catch(e){return{result:null,error:e instanceof Error?e.message:"Equity curve unavailable.",included:rows.length,missing:valid.length-rows.length};}
 },[valid,startingBalance]);
 async function save(){
  try{
   const next:ConfirmedInstrumentSpec={symbol:symbol.trim().toUpperCase(),contractMultiplier:multiplier.trim(),quoteCurrency:quoteCurrency.trim().toUpperCase(),accountCurrency:accountCurrency.trim().toUpperCase(),quoteToAccountRate:fxRate.trim(),confirmedByUser:true,confirmationSource:source.trim(),confirmedAt:new Date().toISOString()};
   const rows=await saveInstrumentSpec(next);setSpecs(rows);setActiveCurrency(next.accountCurrency);setSymbol("");setMultiplier("");setSource("");setMessage("Confirmed specification saved locally and included in encrypted backups.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not save this specification.");}
 }
 const button=(label:string,fn:()=>void)=><Pressable accessibilityRole="button" onPress={fn} style={{backgroundColor:"#263b59",padding:11,borderRadius:8,marginTop:12}}><Text style={{color:"white",fontWeight:"700",textAlign:"center"}}>{label}</Text></Pressable>;
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:27}}>
  <Text style={{color:"#f4f7fb",fontSize:18,fontWeight:"800"}}>Financial analytics · gross P&L</Text>
  <Text style={{color:"#8fa0b5",fontSize:11,lineHeight:17,marginTop:5}}>Calculations require your confirmed contract multiplier and quote-to-account FX rate. No market specifications or conversions are guessed. When execution rows exist, P&L FIFO-matches opening and closing fills; incomplete histories and adjustment rows are excluded. Trades without execution rows use the trade-header entry, exit and quantity. Costs are excluded, and one confirmed quote-to-account rate is used rather than historical FX rates. Specifications are local to this device; encrypted backups preserve them.</Text>
  <Input label="Show account currency" value={activeCurrency} onChangeText={v=>setActiveCurrency(v.toUpperCase())} placeholder="USD"/>
  <View style={{backgroundColor:"#0b1524",padding:12,borderRadius:9,marginTop:12}}>
   <Text style={{color:"#91a3b9",fontSize:10,fontWeight:"700"}}>CONFIRMED GROSS P&L · {activeCurrency}</Text>
   <Text style={{color:"#a9ddc7",fontSize:23,fontWeight:"800",marginTop:4}}>{total===null?"—":total}</Text>
   <Text style={{color:"#8fa0b5",fontSize:10,marginTop:4}}>{valid.length} closed trade(s) calculated · {calculations.length-valid.length} require a matching specification or valid inputs.</Text>
  </View>
  <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:12}}>
   {[
    ["Win rate",performance.winRatePercent===null?"—":performance.winRatePercent+"%"],
    ["Profit factor",performance.profitFactor??(performance.profitFactorUnbounded?"∞":"—")],
    ["Expectancy / trade",performance.expectancyPerTrade??"—"],
    ["Average win",performance.averageWin??"—"],
    ["Average loss",performance.averageLoss??"—"],
    ["Average R",averageR===null?"—":averageR+"R"],
    ["Trades with verified risk",String(rRows.length)],
    ["Trades excluded from R",String(rExcluded)],
    ["R win rate",rPerformance.winRatePercent===null?"—":rPerformance.winRatePercent+"%"],
    ["Expectancy (R)",rPerformance.expectancyR===null?"—":rPerformance.expectancyR+"R"],
    ["R profit factor",rPerformance.profitFactor??(rPerformance.profitFactorUnbounded?"∞":"—")],
    ["Average win (R)",rPerformance.averageWinR===null?"—":rPerformance.averageWinR+"R"],
    ["Average loss (R)",rPerformance.averageLossR===null?"—":rPerformance.averageLossR+"R"]
   ].map(([label,value])=><View key={label} style={{backgroundColor:"#0b1524",padding:10,borderRadius:8,minWidth:"30%",flexGrow:1}}>
    <Text style={{color:"#8fa0b5",fontSize:10}}>{label}</Text><Text style={{color:"#f4f7fb",fontWeight:"800",fontSize:14,marginTop:4}}>{value}</Text>
   </View>)}
  </View>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:9}}>Metrics use only closed trades with a matching confirmed specification in the selected account currency. Expectancy is average gross P&L per included trade; profit factor is gross wins divided by absolute gross losses. Costs are not deducted. R-multiple is gross P&L divided by manually recorded initial monetary risk in the same currency; trades without matching risk amount and currency are excluded from R statistics. R expectancy, win rate and profit factor use only that verified-risk subset; they are not Sharpe/Sortino ratios and exclude costs.</Text>
  <View style={{height:1,backgroundColor:"#26384e",marginVertical:15}}/>
  <Text style={{color:"#f4f7fb",fontWeight:"800"}}>Performance by recorded setup</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Uses only trades with confirmed gross P&L and matching recorded initial risk. Labels are your own journal tags; this does not detect ICT setups or confluences.</Text>
  {taggedRPerformance.setups.length?taggedRPerformance.setups.slice(0,10).map(row=><View key={row.label} style={{paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#26384e"}}>
   <Text style={{color:"#f4f7fb",fontWeight:"700"}}>{row.label} · {row.trades} verified trade(s)</Text>
   <Text style={{color:"#9fc9e9",fontSize:10,marginTop:3}}>Win rate {row.winRatePercent??"—"}% · Expectancy {row.expectancyR??"—"}R · Profit factor {row.profitFactor??(row.profitFactorUnbounded?"∞":"—")}</Text>
  </View>):<Text style={{color:"#8fa0b5",fontSize:10,marginTop:6}}>No verified-risk trades have a setup label yet.</Text>}
  <Text style={{color:"#f4f7fb",fontWeight:"800",marginTop:12}}>Performance by recorded confluence</Text>
  {taggedRPerformance.confluences.length?taggedRPerformance.confluences.slice(0,10).map(row=><View key={row.label} style={{paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#26384e"}}>
   <Text style={{color:"#f4f7fb",fontWeight:"700"}}>{row.label} · {row.trades} verified trade(s)</Text>
   <Text style={{color:"#9fc9e9",fontSize:10,marginTop:3}}>Win rate {row.winRatePercent??"—"}% · Expectancy {row.expectancyR??"—"}R · Profit factor {row.profitFactor??(row.profitFactorUnbounded?"∞":"—")}</Text>
  </View>):<Text style={{color:"#8fa0b5",fontSize:10,marginTop:6}}>No verified-risk trades have confluence labels yet.</Text>}
  <View style={{height:1,backgroundColor:"#26384e",marginVertical:15}}/>
  <Text style={{color:"#f4f7fb",fontWeight:"800"}}>Realized equity curve & drawdown</Text>
  <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Enter your actual starting account balance. Only trades with confirmed gross P&L and a recorded ISO close timestamp are included. Trades with unknown close time are excluded; no timestamps are inferred. Values are in {activeCurrency} and exclude fees, swaps and funding.</Text>
  <Input label={"Starting balance ("+activeCurrency+")"} value={startingBalance} onChangeText={setStartingBalance} placeholder="Enter actual starting balance" keyboardType="decimal-pad"/>
  {equity.result?<View style={{backgroundColor:"#0b1524",padding:12,borderRadius:9,marginTop:10}}>
   <Text style={{color:"#a9ddc7",fontSize:19,fontWeight:"800"}}>{equity.result.endingBalance} {activeCurrency}</Text>
   <Text style={{color:"#8fa0b5",fontSize:10,marginTop:4}}>Ending equity · net gross P&L {equity.result.netPnl}</Text>
   <View style={{flexDirection:"row",gap:8,marginTop:10}}>
    <View style={{flex:1}}><Text style={{color:"#8fa0b5",fontSize:10}}>Max drawdown</Text><Text style={{color:"#f4f7fb",fontWeight:"800"}}>{equity.result.maxDrawdown} {activeCurrency}</Text></View>
    <View style={{flex:1}}><Text style={{color:"#8fa0b5",fontSize:10}}>Max drawdown %</Text><Text style={{color:"#f4f7fb",fontWeight:"800"}}>{equity.result.maxDrawdownPercent===null?"—":equity.result.maxDrawdownPercent+"%"}</Text></View>
   </View>
   <Text style={{color:"#8fa0b5",fontSize:10,marginTop:8}}>{equity.included} trades included · {equity.missing} closed trade(s) excluded because close time is unknown.</Text>
   {equity.result.points.slice(-20).map(point=><View key={point.tradeId} style={{paddingTop:7,marginTop:7,borderTopWidth:1,borderTopColor:"#26384e"}}>
    <Text style={{color:"#c5d2e3",fontSize:10}}>{new Date(point.closedAt).toLocaleString()} · {point.tradeId}</Text>
    <Text style={{color:"#f4f7fb",fontSize:11}}>Equity {point.equity} · Drawdown {point.drawdown} {activeCurrency} ({point.drawdownPercent===null?"—":point.drawdownPercent+"%"})</Text>
   </View>)}
  </View>:<Text style={{color:"#e5c98d",fontSize:10,lineHeight:15,marginTop:8}}>{equity.error} {equity.missing?equity.missing+" trade(s) have unknown close time.":""}</Text>}

  {calculations.slice(0,30).map(row=><View key={row.trade.id} style={{paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#26384e"}}>
   <Text style={{color:"#f2f6fb",fontWeight:"700"}}>{row.trade.symbol} · {row.trade.side}</Text>
   <Text style={{color:row.pnl===null?"#e5c98d":"#c5d2e3",fontSize:11,marginTop:3}}>{row.pnl===null?(row.error??"P&L unavailable"):activeCurrency+" "+row.pnl}</Text>
   {rByTrade.has(row.trade.id)?<Text style={{color:"#9fc9e9",fontSize:10,marginTop:3}}>R-multiple · {rByTrade.get(row.trade.id)}R</Text>:null}
  </View>)}
  {calculations.length>30?<Text style={{color:"#91a3b9",fontSize:10,marginTop:6}}>Showing first 30 closed trades.</Text>:null}
  <Text style={{color:"#91a3b9",fontSize:10,marginTop:10}}>Execution fees (not deducted from gross P&L): {fees.length?fees.map(f=>f.currency+" "+f.totalFee).join(" · "):"No valid fee totals recorded."}</Text>
  <View style={{height:1,backgroundColor:"#26384e",marginVertical:16}}/>
  <Text style={{color:"#f4f7fb",fontWeight:"800"}}>Add / update confirmed instrument specification</Text>
  <Input label="Instrument symbol" value={symbol} onChangeText={setSymbol} placeholder="e.g. XAUUSD"/>
  <View style={{flexDirection:"row",gap:9}}>
   <Input label="Contract multiplier" value={multiplier} onChangeText={setMultiplier} placeholder="Verified value" keyboardType="decimal-pad"/>
   <Input label="Quote currency" value={quoteCurrency} onChangeText={v=>setQuoteCurrency(v.toUpperCase())} placeholder="USD"/>
  </View>
  <View style={{flexDirection:"row",gap:9}}>
   <Input label="Account currency" value={accountCurrency} onChangeText={v=>setAccountCurrency(v.toUpperCase())} placeholder="USD"/>
   <Input label="Account currency per 1 quote unit" value={fxRate} onChangeText={setFxRate} placeholder="1.0" keyboardType="decimal-pad"/>
  </View>
  <Input label="Where did you verify this specification / FX rate?" value={source} onChangeText={setSource} placeholder="e.g. official contract specification or account statement"/>
  {button("I confirm and save this specification",()=>void save())}
  {specs.length?<View style={{marginTop:12}}><Text style={{color:"#b8c5d5",fontWeight:"700",fontSize:11}}>Saved local specifications</Text>{specs.map(s=><Text key={s.symbol+"::"+s.accountCurrency} style={{color:"#9fc9e9",fontSize:10,marginTop:5}}>{s.symbol} · {s.contractMultiplier} · {s.quoteCurrency} → {s.accountCurrency} @ {s.quoteToAccountRate}</Text>)}</View>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:"#9fc9e9",fontSize:11,lineHeight:16,marginTop:10}}>{message}</Text>:null}
 </View>;
}
