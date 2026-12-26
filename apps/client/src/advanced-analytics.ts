import type { JournalTrade } from "./storage.types";
import type { ReplayCandle } from "./chart-replay";

export type StreakSummary = { current: { kind: "win" | "loss" | "breakeven" | "none"; length: number }; longestWin: number; longestLoss: number; orderedBy: "close-time" | "entry-time-fallback" };
export function calculateStreaks(trades: JournalTrade[]): StreakSummary {
  const closed = trades.filter(t => t.exit.trim()).slice().sort((a,b) =>
    Date.parse(a.closedAt ?? a.createdAt) - Date.parse(b.closedAt ?? b.createdAt) || a.id.localeCompare(b.id));
  let longestWin=0,longestLoss=0,run=0,last:"win"|"loss"|"breakeven"|"none"="none";
  for (const t of closed) {
    const entry=Number(t.entry),exit=Number(t.exit);
    if (!Number.isFinite(entry)||!Number.isFinite(exit)||entry<=0||exit<=0) continue;
    const sign=(t.side==="Long"?exit-entry:entry-exit);
    const kind=sign>0?"win":sign<0?"loss":"breakeven";
    run=kind===last?run+1:1;last=kind;
    if(kind==="win")longestWin=Math.max(longestWin,run);
    if(kind==="loss")longestLoss=Math.max(longestLoss,run);
  }
  return {current:{kind:last,length:run},longestWin,longestLoss,orderedBy:closed.every(t=>!!t.closedAt)?"close-time":"entry-time-fallback"};
}

export type PsychologySummary = { reviewed: number; averageDiscipline: number|null; violations: number; emotionCounts: Array<{emotion:string;count:number}> };
export function calculatePsychologySummary(trades: JournalTrade[]): PsychologySummary {
  const reviewed=trades.filter(t=>t.disciplineScore!==undefined||!!t.emotion||!!t.ruleViolations?.length);
  const scores=reviewed.map(t=>t.disciplineScore).filter((v):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=1&&v<=5);
  const counts=new Map<string,number>();let violations=0;
  for(const t of trades){if(t.emotion)counts.set(t.emotion,(counts.get(t.emotion)??0)+1);violations+=(t.ruleViolations??[]).length;}
  return {reviewed:reviewed.length,averageDiscipline:scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length*100)/100:null,violations,emotionCounts:[...counts].map(([emotion,count])=>({emotion,count})).sort((a,b)=>b.count-a.count)};
}

export type BacktestTrade = { side:"long"|"short"; entryTime:string; exitTime:string; entryPrice:number; exitPrice:number; returnPercent:number; equity:number };
export type BacktestResult = { trades:BacktestTrade[]; endingEquity:number; netReturnPercent:number; winRatePercent:number|null; profitFactor:number|null; expectancyPercent:number|null; maxDrawdownPercent:number; fastPeriod:number; slowPeriod:number; feeBps:number; slippageBps:number };
function sma(values:number[],end:number,period:number):number { let total=0;for(let i=end-period+1;i<=end;i++)total+=values[i]!;return total/period; }
/** Close-confirmed SMA crossover. Signals execute at the next candle open; final open position closes at the final close. */
export function runSmaCrossoverBacktest(candles:ReplayCandle[],options:{fastPeriod:number;slowPeriod:number;initialCapital?:number;feeBps?:number;slippageBps?:number}):BacktestResult {
  const {fastPeriod,slowPeriod}=options,capital=options.initialCapital??10000,feeBps=options.feeBps??0,slippageBps=options.slippageBps??0;
  if(!Number.isInteger(fastPeriod)||!Number.isInteger(slowPeriod)||fastPeriod<2||slowPeriod<=fastPeriod||slowPeriod>500)throw new Error("Use periods where 2 ≤ fast < slow ≤ 500.");
  if(candles.length<slowPeriod+2)throw new Error("Import at least slow-period + 2 valid candles.");
  if(!Number.isFinite(capital)||capital<=0||!Number.isFinite(feeBps)||feeBps<0||feeBps>500||!Number.isFinite(slippageBps)||slippageBps<0||slippageBps>500)throw new Error("Capital must be positive and fees/slippage must be between 0 and 500 bps.");
  const closes=candles.map(c=>Number(c.close)),opens=candles.map(c=>Number(c.open));
  if(candles.some((c,i)=>!Number.isFinite(closes[i])||closes[i]!<=0||!Number.isFinite(opens[i])||opens[i]!<=0))throw new Error("Backtest candle prices must be positive finite numbers.");
  let position:"long"|"short"|null=null,entry=0,entryTime="",equity=capital,peak=capital,maxDd=0;const trades:BacktestTrade[]=[];
  const cost=(feeBps+slippageBps)*2/10000;
  const closePosition=(price:number,time:string)=>{if(!position)return;const gross=position==="long"?(price-entry)/entry:(entry-price)/entry;const net=gross-cost;equity*=1+net;peak=Math.max(peak,equity);maxDd=Math.max(maxDd,(peak-equity)/peak*100);trades.push({side:position,entryTime,exitTime:time,entryPrice:entry,exitPrice:price,returnPercent:net*100,equity});position=null;};
  for(let i=slowPeriod;i<candles.length-1;i++){
    const prevFast=sma(closes,i-1,fastPeriod),prevSlow=sma(closes,i-1,slowPeriod),nowFast=sma(closes,i,fastPeriod),nowSlow=sma(closes,i,slowPeriod);
    const signal=prevFast<=prevSlow&&nowFast>nowSlow?"long":prevFast>=prevSlow&&nowFast<nowSlow?"short":null;
    if(!signal)continue;
    const fill=opens[i+1]!,time=candles[i+1]!.time;
    if(position&&position!==signal)closePosition(fill,time);
    if(!position){position=signal;entry=fill;entryTime=time;}
  }
  if(position)closePosition(closes[closes.length-1]!,candles[candles.length-1]!.time);
  const wins=trades.filter(t=>t.returnPercent>0),losses=trades.filter(t=>t.returnPercent<0),grossWins=wins.reduce((s,t)=>s+t.returnPercent,0),grossLosses=-losses.reduce((s,t)=>s+t.returnPercent,0);
  return {trades,endingEquity:equity,netReturnPercent:(equity/capital-1)*100,winRatePercent:trades.length?wins.length/trades.length*100:null,profitFactor:grossLosses?grossWins/grossLosses:grossWins?null:0,expectancyPercent:trades.length?trades.reduce((s,t)=>s+t.returnPercent,0)/trades.length:null,maxDrawdownPercent:maxDd,fastPeriod,slowPeriod,feeBps,slippageBps};
}

export type ExcursionSummary = { samples: number; averageMfePercent: number|null; averageMaePercent: number|null };
/** Excursions use manually recorded price extremes only; missing extremes are excluded, never guessed. */
export function calculateExcursionSummary(trades: JournalTrade[]): ExcursionSummary {
  const mfe:number[]=[],mae:number[]=[];
  for(const t of trades){
    const entry=Number(t.entry);if(!Number.isFinite(entry)||entry<=0)continue;
    const favorable=t.maxFavorablePrice===undefined?null:Number(t.maxFavorablePrice);
    const adverse=t.maxAdversePrice===undefined?null:Number(t.maxAdversePrice);
    if(favorable!==null&&Number.isFinite(favorable)&&favorable>0){
      const move=t.side==="Long"?(favorable-entry)/entry:(entry-favorable)/entry;
      if(move>=0)mfe.push(move*100);
    }
    if(adverse!==null&&Number.isFinite(adverse)&&adverse>0){
      const move=t.side==="Long"?(entry-adverse)/entry:(adverse-entry)/entry;
      if(move>=0)mae.push(move*100);
    }
  }
  const avg=(values:number[])=>values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length*1000)/1000:null;
  return {samples:Math.max(mfe.length,mae.length),averageMfePercent:avg(mfe),averageMaePercent:avg(mae)};
}
