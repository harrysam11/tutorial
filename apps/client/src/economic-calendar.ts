import type { JournalTrade } from "./storage.types";

export type EconomicImpact = "high" | "medium" | "low" | "unknown";
export type EconomicEvent = {
  id: string;
  time: string;
  currency: string;
  country: string;
  title: string;
  impact: EconomicImpact;
  actual: string | null;
  forecast: string | null;
  previous: string | null;
  source: "csv" | "fmp";
};

const COUNTRY_CURRENCY: Record<string,string> = {
  US:"USD",GB:"GBP",UK:"GBP",EU:"EUR",EA:"EUR",JP:"JPY",AU:"AUD",
  CA:"CAD",NZ:"NZD",CH:"CHF",CN:"CNY",IN:"INR",DE:"EUR",FR:"EUR",
  IT:"EUR",ES:"EUR",BR:"BRL",MX:"MXN",ZA:"ZAR",KR:"KRW",SG:"SGD"
};
const IMPACT: Record<string,EconomicImpact> = {
  high:"high", red:"high", 3:"high", medium:"medium", moderate:"medium",
  orange:"medium", 2:"medium", low:"low", green:"low", 1:"low"
};
const text = (value: unknown, max = 240): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0,max) : "";
function normalizeImpact(value: unknown): EconomicImpact {
  return IMPACT[text(value,20).toLowerCase()] ?? "unknown";
}
function eventId(time:string,currency:string,title:string):string {
  return [time,currency,title].join("|").toLowerCase().replace(/[^a-z0-9|:+._-]/g,"").slice(0,300);
}
function normalizeEvent(row: Record<string,unknown>, source:"csv"|"fmp"): EconomicEvent | null {
  const rawTime = text(row.time ?? row.date ?? row.datetime,80);
  const providerUtcTime = source === "fmp" && /^\\d{4}-\\d{2}-\\d{2}[ T]\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?$/.test(rawTime)
    ? rawTime.replace(" ", "T") + "Z" : rawTime;
  const hasExplicitTimezone = /(?:[zZ]|[+-]\\d{2}:?\\d{2})$/.test(providerUtcTime);
  if (source === "csv" && !hasExplicitTimezone) return null;
  const parsed = new Date(providerUtcTime);
  const title = text(row.event ?? row.title ?? row.name,180);
  const country = text(row.country ?? row.region,8).toUpperCase();
  const currency = text(row.currency,8).toUpperCase() || COUNTRY_CURRENCY[country] || "";
  if (!rawTime || Number.isNaN(parsed.getTime()) || !title || !/^[A-Z]{3}$/.test(currency)) return null;
  const time = parsed.toISOString();
  return {
    id:eventId(time,currency,title),time,currency,country,title,
    impact:normalizeImpact(row.impact ?? row.importance),
    actual:text(row.actual,80)||null,
    forecast:text(row.estimate ?? row.forecast,80)||null,
    previous:text(row.previous ?? row.prev,80)||null,
    source
  };
}

/** Parse RFC-4180-style CSV with quoted cells and embedded commas/newlines. */
function csvRows(input:string):string[][] {
  if(input.length>2_000_000) throw new Error("Calendar CSV is too large (maximum 2 MB).");
  const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
  const source=input.replace(/^\uFEFF/,"");
  for(let i=0;i<source.length;i++){
    const ch=source[i]!;
    if(quoted){
      if(ch==='"'&&source[i+1]==='"'){cell+='"';i++;}
      else if(ch==='"')quoted=false;
      else cell+=ch;
    }else if(ch==='"'&&cell.length===0)quoted=true;
    else if(ch===","){row.push(cell.trim());cell="";}
    else if(ch==="\n"||ch==="\r"){
      if(ch==="\r"&&source[i+1]==="\n")i++;
      row.push(cell.trim());cell="";
      if(row.some(value=>value!==""))rows.push(row);
      row=[];
    }else cell+=ch;
  }
  if(quoted)throw new Error("Calendar CSV contains an unclosed quoted field.");
  row.push(cell.trim());if(row.some(value=>value!==""))rows.push(row);
  return rows;
}

export function parseEconomicCalendarCsv(input:string):EconomicEvent[]{
  const rows=csvRows(input);
  if(rows.length<2)throw new Error("Paste a CSV header and at least one economic event.");
  const headers=rows[0]!.map(value=>value.toLowerCase().replace(/[ _-]/g,""));
  const col=(...names:string[])=>headers.findIndex(value=>names.includes(value));
  const time=col("time","date","datetime","timestamp"),title=col("event","title","name");
  const currency=col("currency","ccy"),country=col("country","region"),impact=col("impact","importance");
  if(time<0||title<0)throw new Error("CSV needs date/time and event/title columns.");
  if(rows.length>5001)throw new Error("Calendar import is limited to 5,000 events.");
  const events=rows.slice(1).map(row=>normalizeEvent({
    time:row[time],event:row[title],currency:currency>=0?row[currency]:"",
    country:country>=0?row[country]:"",impact:impact>=0?row[impact]:"",
    actual:row[col("actual")]??"",estimate:row[col("estimate","forecast")]??"",
    previous:row[col("previous","prev")]??""
  },"csv")).filter((event):event is EconomicEvent=>!!event);
  if(!events.length)throw new Error("No valid events found. Check timestamps, event names and three-letter currency codes.");
  return dedupeEconomicEvents(events);
}

export function normalizeFmpEconomicEvents(value:unknown):EconomicEvent[]{
  if(!Array.isArray(value))throw new Error("Economic calendar provider returned an invalid response.");
  if(value.length>5000)throw new Error("Economic calendar response exceeded 5,000 events.");
  return dedupeEconomicEvents(value.map(item=>item&&typeof item==="object"?normalizeEvent(item as Record<string,unknown>,"fmp"):null).filter((event):event is EconomicEvent=>!!event));
}

export function dedupeEconomicEvents(events:EconomicEvent[]):EconomicEvent[]{
  const unique=new Map<string,EconomicEvent>();
  for(const event of events)unique.set(event.id,event);
  return [...unique.values()].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
}

export function correlateClosedTradesToEvents(trades:JournalTrade[],events:EconomicEvent[],windowMinutes=60):Array<{event:EconomicEvent;trades:JournalTrade[]}>{
  const windowMs=Math.max(0,Math.min(windowMinutes,240))*60_000;
  return events.map(event=>{
    const matched=trades.filter(trade=>{
      if(!trade.closedAt)return false;
      const timestamp=Date.parse(trade.closedAt),eventTime=Date.parse(event.time);
      if(!Number.isFinite(timestamp)||Math.abs(timestamp-eventTime)>windowMs)return false;
      return trade.symbol.toUpperCase().includes(event.currency);
    });
    return {event,trades:matched};
  }).filter(item=>item.trades.length>0);
}
