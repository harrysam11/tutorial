import type { JournalTrade } from "./storage.types";
import { calculateJournalStats, calculateOutcomeBreakdowns } from "./analytics";
function csvCell(value:string|undefined):string{
 const original=value??"",text=/^[\t\r\n ]*[=+\-@]/.test(original)?"'"+original:original;
 return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;
}
export function buildTradesCsv(trades:JournalTrade[]):string{
 const headers=["id","symbol","side","entry","exit","quantity","createdAt","closedAt","initialRiskAmount","initialRiskCurrency","setup","confluences","emotion","notes","lesson"];
 const rows=trades.map(t=>[t.id,t.symbol,t.side,t.entry,t.exit,t.quantity,t.createdAt,t.closedAt??"",t.initialRiskAmount??"",t.initialRiskCurrency??"",t.setup??"",t.confluences?.join(" | ")??"",t.emotion??"",t.notes??"",t.lesson??""]);
 const csv=[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n");
 if(csv.length>2*1024*1024)throw new Error("CSV export exceeds the 2 MB text limit. Export a smaller set of trades.");
 return csv;
}
export function buildMonthlyJournalSummary(trades:JournalTrade[],month:string):string{
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error("Choose a month in YYYY-MM format.");
 const rows=trades.filter(t=>t.createdAt.slice(0,7)===month),stats=calculateJournalStats(rows),groups=calculateOutcomeBreakdowns(rows);
 const lines=[
  "SamFXBook monthly journal summary","Month: "+month+" (grouped by trade creation date)",
  "Entries: "+stats.totalEntries,"Open: "+stats.openEntries,"Closed: "+stats.closedEntries,
  "Wins: "+stats.wins+" · Losses: "+stats.losses+" · Breakeven: "+stats.breakeven,
  "Unclassified closed entries: "+stats.unclassifiedEntries,
  "Price-direction win rate: "+(stats.winRate===null?"not available":stats.winRate+"%"),
  "","By instrument (price-direction outcomes only):",
  ...groups.byInstrument.map(g=>g.label+": "+g.trades+" trades, "+g.wins+" wins, "+g.losses+" losses, "+(g.winRate===null?"—":g.winRate+"% win rate")),
  "","This report does not calculate monetary P&L, fees, swaps, FX conversion or risk-adjusted returns."
 ];
 return lines.join("\n");
}
