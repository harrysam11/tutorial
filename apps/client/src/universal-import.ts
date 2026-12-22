import type { JournalTrade, Side } from "./storage.types";
export type ImportField = "symbol" | "side" | "entry" | "exit" | "quantity" | "createdAt" | "closedAt" | "initialRiskAmount" | "initialRiskCurrency";
export type ImportMapping = Partial<Record<ImportField, number>>;
export type ImportDelimiter = "," | "\t" | ";";
export type ImportAnalysis = { headers:string[]; rows:string[][]; suggested:ImportMapping; ambiguous:ImportField[]; delimiter:ImportDelimiter; sourceFormat?:"xlsx"; sourceFileName?:string; worksheetName?:string; workbookWarnings?:string[] };
const MAX_CHARS=2*1024*1024,MAX_ROWS=10_000,MAX_COLUMNS=100;
const DECIMAL=/^(?=.*[1-9])\d+(\.\d+)?$/;
const ALIASES:Record<ImportField,string[]>={
 symbol:["symbol","instrument","market","pair","ticker","asset"],
 side:["side","direction","type","trade type","position","position side","buy sell"],
 entry:["entry","entry price","open price","price open","average entry price","open"],
 exit:["exit","exit price","close price","price close","average exit price","close"],
 quantity:["quantity","qty","volume","lots","size","contracts","units"],
 createdAt:["createdat","created at","date","time","open time","opened at","timestamp","datetime"],
 closedAt:["closedat","closed at","close time","closed time","exit time","closed timestamp"],
 initialRiskAmount:["initial risk","initial risk amount","risk amount","risk"],
 initialRiskCurrency:["initial risk currency","risk currency"]
};
function detectDelimiter(input:string):ImportDelimiter{
 const candidates:[ImportDelimiter,number][]=[["\t",0],[",",0],[";",0]];let quoted=false;
 for(let i=0;i<input.length;i++){const c=input[i]!;if(c==='"'){if(quoted&&input[i+1]==='"'){i++;continue;}quoted=!quoted;continue;}if(!quoted&&(c==="\n"||c==="\r"))break;if(!quoted){const index=candidates.findIndex(item=>item[0]===c);if(index>=0)candidates[index]![1]++;}}
 candidates.sort((a,b)=>b[1]-a[1]);if(candidates[0]![1]===0)throw new Error("Could not detect a comma, tab or semicolon delimiter.");return candidates[0]![0];
}
function parseRows(input:string,delimiter:ImportDelimiter):string[][]{
 if(input.length>MAX_CHARS)throw new Error("Import exceeds the 2 MB text limit.");
 const rows:string[][]=[];let row:string[]=[];let field="";let quoted=false;let closed=false;
 for(let i=0;i<input.length;i++){const c=input[i]!;
  if(quoted){if(c==='"'){if(input[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(closed&&c!==delimiter&&c!=="\n"&&c!=="\r")throw new Error("Unexpected characters after a closing quote.");
  if(c==='"'){if(field.length||closed)throw new Error("Quote in an invalid position.");quoted=true;}
  else if(c===delimiter){row.push(field);field="";closed=false;}
  else if(c==="\n"||c==="\r"){if(c==="\r"&&input[i+1]==="\n")i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field="";closed=false;}
  else field+=c;
 }
 if(quoted)throw new Error("Unclosed quoted field.");row.push(field);if(row.some(v=>v.trim()))rows.push(row);
 if(rows.length<2)throw new Error("Paste a header row and at least one data row.");
 if(rows.length-1>MAX_ROWS)throw new Error("Import exceeds the 10,000-row limit.");
 if(rows[0]!.length>MAX_COLUMNS)throw new Error("Import exceeds the 100-column limit.");return rows;
}
function normalize(value:string){return value.replace(/^\uFEFF/,"").trim().toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ");}
export function analyzeTradeImport(input:string):ImportAnalysis{
 const delimiter=detectDelimiter(input),rows=parseRows(input,delimiter),headers=rows[0]!.map(v=>v.replace(/^\uFEFF/,"").trim());
 if(new Set(headers.map(normalize)).size!==headers.length)throw new Error("Duplicate column names are not supported; rename the duplicate columns first.");
 const suggested:ImportMapping={},ambiguous:ImportField[]=[];
 for(const field of Object.keys(ALIASES) as ImportField[]){const hits=headers.map((h,i)=>ALIASES[field].includes(normalize(h))?i:-1).filter(i=>i>=0);if(hits.length===1)suggested[field]=hits[0]!;else if(hits.length>1)ambiguous.push(field);}
 return{headers,rows:rows.slice(1),suggested,ambiguous,delimiter};
}
function sourceFormat(delimiter:ImportDelimiter):"csv"|"tsv"|"semicolon-csv"{return delimiter==="\t"?"tsv":delimiter===";"?"semicolon-csv":"csv";}
export function mapImportedTrades(analysis:ImportAnalysis,mapping:ImportMapping,idFactory:()=>string,now:()=>string=()=>new Date().toISOString()):{trades:JournalTrade[];warnings:string[]}{
 for(const field of ["symbol","side","entry","quantity"] as const)if(!Number.isInteger(mapping[field])||mapping[field]!<0||mapping[field]!>=analysis.headers.length)throw new Error(`Choose a source column for ${field} before importing.`);
 const mappingSnapshot:Record<string,number|null>={};for(const field of Object.keys(ALIASES) as ImportField[])mappingSnapshot[field]=mapping[field]??null;
 const warnings:string[]=[];
 const trades=analysis.rows.map((cells,index)=>{
  if(cells.length!==analysis.headers.length)throw new Error(`Row ${index+2} has ${cells.length} fields; expected ${analysis.headers.length}.`);
  const get=(field:ImportField)=>mapping[field]===undefined?"":(cells[mapping[field]!]??"").trim();
  const symbol=get("symbol").toUpperCase(),rawSide=get("side").toLowerCase();
  const side:Side|null=["long","buy","b"].includes(rawSide)?"Long":["short","sell","s"].includes(rawSide)?"Short":null;
  const entry=get("entry"),exit=get("exit"),quantity=get("quantity"),rawDate=get("createdAt"),createdAt=rawDate||now();
  const rawClosedAt=get("closedAt"),initialRiskAmount=get("initialRiskAmount"),initialRiskCurrency=get("initialRiskCurrency").toUpperCase();
  if(!/^[A-Z0-9._:/ -]{1,32}$/.test(symbol)||!side||!DECIMAL.test(entry)||!DECIMAL.test(quantity)||(exit!==""&&!DECIMAL.test(exit)))throw new Error(`Row ${index+2} has an invalid symbol, side, price or quantity. Nothing was imported.`);
  if(rawDate&&(!/^\d{4}-\d{2}-\d{2}(?:[Tt ][0-2]\d:[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-][0-2]\d:[0-5]\d)?)?$/.test(rawDate)||!Number.isFinite(Date.parse(rawDate))))throw new Error(`Row ${index+2} has an unrecognized or ambiguous date. Use YYYY-MM-DD or ISO 8601 date/time, or ignore that column.`);
  if(rawClosedAt&&(!exit||!/^\d{4}-\d{2}-\d{2}(?:[Tt ][0-2]\d:[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-][0-2]\d:[0-5]\d)?)?$/.test(rawClosedAt)||!Number.isFinite(Date.parse(rawClosedAt))))throw new Error(`Row ${index+2} has a close timestamp without a valid closed trade or ISO date/time.`);
  if((initialRiskAmount!=="")!==(initialRiskCurrency!=="")||(initialRiskAmount!==""&&!DECIMAL.test(initialRiskAmount))||(initialRiskCurrency!==""&&!/^[A-Z]{3}$/.test(initialRiskCurrency)))throw new Error(`Row ${index+2} has incomplete or invalid initial risk amount/currency.`);
  const importMetadata={sourceFormat:analysis.sourceFormat??sourceFormat(analysis.delimiter),headers:[...analysis.headers],rawRow:[...cells],mapping:{...mappingSnapshot},...(analysis.sourceFileName?{sourceFileName:analysis.sourceFileName}:{}),...(analysis.worksheetName?{worksheetName:analysis.worksheetName}:{})};
  if(importMetadata.headers.reduce((n,v)=>n+v.length,0)+importMetadata.rawRow.reduce((n,v)=>n+v.length,0)>20_000)throw new Error(`Row ${index+2} is too large to retain as import source metadata.`);
  return{id:"trade-"+idFactory(),symbol,side,entry,exit,quantity,createdAt,...(rawClosedAt?{closedAt:rawClosedAt}:{}),...(initialRiskAmount?{initialRiskAmount,initialRiskCurrency}:{}),syncState:"pending" as const,importMetadata};
 });
 if(mapping.createdAt===undefined)warnings.push("No date column mapped: import time will be used for each trade.");
 const used=new Set(Object.values(mapping)),ignored=analysis.headers.filter((_,i)=>!used.has(i));if(ignored.length)warnings.push(`Ignored columns: ${ignored.join(", ")}.`);
 return{trades,warnings};
}
export type ImportRowDiagnostic={rowNumber:number;cells:string[];trade:JournalTrade|null;error:string|null};
export function diagnoseImportedRows(analysis:ImportAnalysis,mapping:ImportMapping,idFactory:()=>string,now:()=>string=()=>new Date().toISOString()):{rows:ImportRowDiagnostic[];warnings:string[]}{
 const rows:ImportRowDiagnostic[]=[];
 for(let index=0;index<analysis.rows.length;index++){const one={...analysis,rows:[analysis.rows[index]!]};try{const mapped=mapImportedTrades(one,mapping,idFactory,now);rows.push({rowNumber:index+2,cells:analysis.rows[index]!,trade:mapped.trades[0]??null,error:null});}catch(error){rows.push({rowNumber:index+2,cells:analysis.rows[index]!,trade:null,error:error instanceof Error?error.message:"Invalid row."});}}
 const warnings:string[]=[...(analysis.workbookWarnings??[])];if(mapping.createdAt===undefined)warnings.push("No date column mapped: import time will be used for each trade.");
 const used=new Set(Object.values(mapping)),ignored=analysis.headers.filter((_,i)=>!used.has(i));if(ignored.length)warnings.push(`Ignored columns: ${ignored.join(", ")}.`);
 return{rows,warnings};
}
function tradeFingerprint(trade:JournalTrade):string{return[trade.symbol.trim().toUpperCase(),trade.side,trade.entry,trade.exit,trade.quantity,trade.createdAt].join("\u001f");}
export function removeDuplicateImportedTrades<T extends JournalTrade>(incoming:T[],existing:JournalTrade[]):{trades:T[];duplicates:number}{
 const seen=new Set(existing.map(tradeFingerprint));const trades:T[]=[];let duplicates=0;for(const trade of incoming){const key=tradeFingerprint(trade);if(seen.has(key)){duplicates++;continue;}seen.add(key);trades.push(trade);}return{trades,duplicates};
}
