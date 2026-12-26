import React,{useMemo} from "react";
import {Text,View} from "react-native";
import type {JournalTrade} from "./storage.types";
import {calculateExcursionSummary,calculatePsychologySummary,calculateStreaks} from "./advanced-analytics";
export default function AdvancedAnalyticsPanel({trades}:{trades:JournalTrade[]}){
 const psychology=useMemo(()=>calculatePsychologySummary(trades),[trades]);
 const streaks=useMemo(()=>calculateStreaks(trades),[trades]);
 const excursions=useMemo(()=>calculateExcursionSummary(trades),[trades]);
 const cards=[["Current streak",streaks.current.length?streaks.current.length+" "+streaks.current.kind:"—"],["Longest win streak",String(streaks.longestWin)],["Longest loss streak",String(streaks.longestLoss)],["Average discipline",psychology.averageDiscipline===null?"—":psychology.averageDiscipline+"/5"],["Rule violations",String(psychology.violations)],["Avg. observed MFE",excursions.averageMfePercent===null?"—":excursions.averageMfePercent+"%"],["Avg. observed MAE",excursions.averageMaePercent===null?"—":excursions.averageMaePercent+"%"]];
 return <View style={{backgroundColor:"#111d2e",borderColor:"#24354b",borderWidth:1,borderRadius:16,padding:17,marginBottom:24}}>
 <Text style={{color:"#f4f7fb",fontSize:18,fontWeight:"800"}}>Behavior & excursion analytics</Text>
 <Text style={{color:"#8fa0b5",fontSize:10,lineHeight:15,marginTop:5}}>Streaks are based on recorded entry/exit direction. Discipline and violations are self-reported. MAE/MFE use only manually entered intratrade extremes; missing market data is never inferred. Streak ordering uses close time where available, otherwise entry-time fallback.</Text>
 <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:12}}>{cards.map(([label,value])=><View key={label} style={{backgroundColor:"#0b1524",padding:10,borderRadius:8,minWidth:"30%",flexGrow:1}}><Text style={{color:"#8fa0b5",fontSize:9}}>{label}</Text><Text style={{color:"#f4f7fb",fontSize:14,fontWeight:"800",marginTop:4}}>{value}</Text></View>)}</View>
 <Text style={{color:"#9aacc1",fontSize:10,marginTop:10}}>Psychology records: {psychology.reviewed} · Excursion sample count: {excursions.samples} · Streak sample order: {streaks.orderedBy}</Text>
 {psychology.emotionCounts.length?<Text style={{color:"#c5d2e3",fontSize:10,marginTop:6}}>Recorded emotions: {psychology.emotionCounts.map(x=>x.emotion+" "+x.count).join(" · ")}</Text>:null}
 </View>;
}
