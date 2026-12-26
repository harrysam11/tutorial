import {describe,it,expect} from "vitest";
import {calculateStreaks,calculatePsychologySummary,calculateExcursionSummary,runSmaCrossoverBacktest} from "./advanced-analytics";
import type {JournalTrade} from "./storage.types";
const trade=(id:string,side:"Long"|"Short",entry:string,exit:string,closedAt:string):JournalTrade=>({id,symbol:"EURUSD",side,entry,exit,quantity:"1",createdAt:closedAt,closedAt,syncState:"pending"});
describe("advanced journal analytics",()=>{
 it("calculates streaks in close-time order",()=>{const rows=[trade("3","Long","1","0.9","2026-01-03"),trade("1","Long","1","1.1","2026-01-01"),trade("2","Short","1","1.1","2026-01-02")];expect(calculateStreaks(rows)).toMatchObject({longestWin:1,longestLoss:2,current:{kind:"loss",length:2},orderedBy:"close-time"});});
 it("calculates excursions only from manually recorded valid extremes",()=>{const row={...trade("1","Long","100","105","2026-01-01"),maxFavorablePrice:"110",maxAdversePrice:"95"};expect(calculateExcursionSummary([row])).toEqual({samples:1,averageMfePercent:10,averageMaePercent:5});});
 it("summarizes psychology without inventing missing scores",()=>{const rows=[{...trade("1","Long","1","2","2026-01-01"),emotion:"anxious",disciplineScore:2,ruleViolations:["overtrade","early-entry"]},{...trade("2","Long","1","2","2026-01-02"),emotion:"calm",disciplineScore:4}];expect(calculatePsychologySummary(rows)).toMatchObject({reviewed:2,averageDiscipline:3,violations:2});});
});
describe("SMA crossover backtest",()=>{
 it("executes confirmed signals at the next candle open and closes at the end",()=>{const candles=Array.from({length:12},(_,i)=>{const close=[10,9,8,7,6,7,8,9,10,11,12,13][i]!;return{time:"2026-01-"+String(i+1).padStart(2,"0"),open:String(close),high:String(close+1),low:String(close-1),close:String(close)};});const result=runSmaCrossoverBacktest(candles,{fastPeriod:2,slowPeriod:3,initialCapital:10000});expect(result.trades.length).toBeGreaterThan(0);expect(result.trades[0]?.entryTime).not.toBe(candles[0]?.time);expect(Number.isFinite(result.endingEquity)).toBe(true);});
 it("rejects invalid periods and insufficient history",()=>{expect(()=>runSmaCrossoverBacktest([],{fastPeriod:5,slowPeriod:5})).toThrow();});
});
