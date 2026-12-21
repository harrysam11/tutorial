export type ClosedTradePnl = { tradeId: string; closedAt: string; pnl: string };
export type EquityPoint = { tradeId: string; closedAt: string; pnl: string; equity: string; peakEquity: string; drawdown: string; drawdownPercent: string | null };
export type EquityCurve = { startingBalance: string; endingBalance: string; netPnl: string; maxDrawdown: string; maxDrawdownPercent: string | null; points: EquityPoint[] };
type Decimal = { coefficient: bigint; scale: number };
function parse(value: string, signed: boolean): Decimal {
 if(typeof value!=="string"||value.length===0||value.length>64||!(signed?/^-?(?:0|[1-9]\\d*)(?:\\.\\d+)?$/:/^(?:0|[1-9]\\d*)(?:\\.\\d+)?$/).test(value)) throw new Error("Equity values must be plain decimal strings.");
 const negative=value.startsWith("-"), unsigned=negative?value.slice(1):value, [whole="0",fraction=""]=unsigned.split(".");
 return {coefficient:BigInt(whole+fraction)*(negative?-1n:1n),scale:fraction.length};
}
function align(a:Decimal,b:Decimal):[bigint,bigint,number]{const s=Math.max(a.scale,b.scale);return[a.coefficient*10n**BigInt(s-a.scale),b.coefficient*10n**BigInt(s-b.scale),s];}
function add(a:Decimal,b:Decimal):Decimal{const[x,y,scale]=align(a,b);return{coefficient:x+y,scale};}
function subtract(a:Decimal,b:Decimal):Decimal{const[x,y,scale]=align(a,b);return{coefficient:x-y,scale};}
function compare(a:Decimal,b:Decimal):number{const[x,y]=align(a,b);return x<y?-1:x>y?1:0;}
function format(a:Decimal):string{const neg=a.coefficient<0n,d=(neg?-a.coefficient:a.coefficient).toString().padStart(a.scale+1,"0");if(!a.scale)return(neg?"-":"")+d;const f=d.slice(-a.scale).replace(/0+$/,"");return(neg?"-":"")+d.slice(0,-a.scale)+(f?"."+f:"");}
function percent(drawdown:Decimal,peak:Decimal):string|null{
 if(peak.coefficient<=0n)return null;
 const [d,p,scale]=align(drawdown,peak);
 const scaled=(d*10000n*2n+p)/(p*2n);
 const whole=scaled/100n,frac=(scaled%100n).toString().padStart(2,"0");
 return whole.toString()+"."+frac;
}
/** Builds a realized gross-P&L equity curve. Caller must supply one account currency and genuine close timestamps. */
export function calculateEquityCurve(rows:ClosedTradePnl[],startingBalance:string):EquityCurve{
 let equity=parse(startingBalance,false);
 const start=equity;
 const ids=new Set<string>();
 const sorted=rows.map(row=>{
  if(!row.tradeId.trim()||ids.has(row.tradeId))throw new Error("Trade IDs must be non-empty and unique.");
  ids.add(row.tradeId);
  const time=Date.parse(row.closedAt);
  if(!/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(row.closedAt)||!Number.isFinite(time))throw new Error("Every trade needs a valid ISO actual close timestamp.");
  return{...row,time,pnl:parse(row.pnl,true)};
 }).sort((a,b)=>a.time-b.time||a.tradeId.localeCompare(b.tradeId));
 let peak=equity,maxDrawdown:Decimal={coefficient:0n,scale:0},maxDrawdownPercent:string|null=null;
 const points:EquityPoint[]=[];
 for(const row of sorted){
  equity=add(equity,row.pnl);
  if(compare(equity,peak)>0)peak=equity;
  const drawdown=subtract(peak,equity);
  const drawdownPercent=percent(drawdown,peak);
  if(compare(drawdown,maxDrawdown)>0){maxDrawdown=drawdown;maxDrawdownPercent=drawdownPercent;}
  points.push({tradeId:row.tradeId,closedAt:row.closedAt,pnl:format(row.pnl),equity:format(equity),peakEquity:format(peak),drawdown:format(drawdown),drawdownPercent});
 }
 return{startingBalance:format(start),endingBalance:format(equity),netPnl:format(subtract(equity,start)),maxDrawdown:format(maxDrawdown),maxDrawdownPercent,points};
}
