import { reviewFieldsFromRemote } from "./trade-review-sync";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";
import { instrumentSpecKey, validateInstrumentSpec, validateInstrumentSpecs } from "./instrument-spec-validation";
import { planBackupTradeMerge } from "./backup-trade-merge-plan";
import { planBackupExecutionMerge } from "./backup-execution-merge";

import type { JournalStorage, JournalTrade, LegacyTradeMapping, PendingChange, RemoteJournalTrade, RemoteExecution, RemoteMergeResult, TradeExecution } from "./storage.types";
import { remoteTradeConflictReason } from "./remote-trade-validation";
import { mergeBackupTrade } from "./backup-trade-merge";
const NAME="samfxbook-local"; const VERSION=5; let dbPromise:Promise<IDBDatabase>|undefined;
const LEGACY_SPECS_KEY="samfxbook.instrument-specs.v1"; const SPECS_MIGRATION_KEY="samfxbook.instrument-specs.idb-migrated.v1";

type StoredSpec={key:string;spec:ConfirmedInstrumentSpec};
async function migrateLegacySpecs(db:IDBDatabase):Promise<void>{
 if(await AsyncStorage.getItem(SPECS_MIGRATION_KEY))return;
 const raw=await AsyncStorage.getItem(LEGACY_SPECS_KEY);let legacy:ConfirmedInstrumentSpec[]=[];
 if(raw){try{legacy=validateInstrumentSpecs(JSON.parse(raw));}catch{throw new Error("Saved instrument specifications are corrupted. They were preserved; repair them before continuing.");}}
 if(legacy.length){
  const tx=db.transaction("confirmedInstrumentSpecs","readwrite"),finished=done(tx),store=tx.objectStore("confirmedInstrumentSpecs"),req=store.getAll();let failure:Error|undefined;
  req.onsuccess=()=>{try{const current=req.result as StoredSpec[],byKey=new Map(current.map(x=>[x.key,x.spec]));for(const spec of legacy){const key=instrumentSpecKey(spec),old=byKey.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(spec))throw new Error("Legacy instrument specification conflicts with local database data: "+spec.symbol+" / "+spec.accountCurrency+".");if(!old)store.add({key,spec} satisfies StoredSpec);}}catch(error){failure=error instanceof Error?error:new Error("Could not migrate saved instrument specifications.");try{tx.abort();}catch{}}};
  try{await finished;}catch(error){throw failure??error;}
 }
 await AsyncStorage.setItem(SPECS_MIGRATION_KEY,"1");
}

function newOutboxId(){if(typeof crypto==="undefined"||typeof crypto.randomUUID!=="function")throw new Error("Secure random IDs are unavailable in this browser.");return "outbox-"+crypto.randomUUID();}
function database():Promise<IDBDatabase>{
 if(typeof indexedDB==="undefined")return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
 if(!dbPromise)dbPromise=new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open(NAME,VERSION);
  request.onupgradeneeded=()=>{
   const db=request.result;
   if(!db.objectStoreNames.contains("legacyTradeMappings"))db.createObjectStore("legacyTradeMappings",{keyPath:"tradeId"});
   if(!db.objectStoreNames.contains("executions")){const s=db.createObjectStore("executions",{keyPath:"id"});s.createIndex("tradeId","tradeId");s.createIndex("occurredAt","occurredAt");}
   if(!db.objectStoreNames.contains("trades")){const s=db.createObjectStore("trades",{keyPath:"id"});s.createIndex("createdAt","createdAt");}
   if(!db.objectStoreNames.contains("outbox")){const s=db.createObjectStore("outbox",{keyPath:"id"});s.createIndex("createdAt","createdAt");s.createIndex("entityId","entityId");}
   if(!db.objectStoreNames.contains("confirmedInstrumentSpecs"))db.createObjectStore("confirmedInstrumentSpecs",{keyPath:"key"});
   else {const s=request.transaction!.objectStore("outbox");if(!s.indexNames.contains("entityId"))s.createIndex("entityId","entityId");}
  };
  request.onsuccess=()=>{const db=request.result;migrateLegacySpecs(db).then(()=>resolve(db),error=>{db.close();reject(error);});};request.onerror=()=>reject(request.error??new Error("Unable to open local journal."));request.onblocked=()=>reject(new Error("Close other SamFXBook tabs to upgrade local storage."));
 }).catch(error => {
  // Do not cache a rejected open/migration promise; callers may repair legacy data and retry.
  dbPromise=undefined;
  throw error;
 });
 return dbPromise!;
}
function done(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error??new Error("Local transaction failed."));tx.onabort=()=>reject(tx.error??new Error("Local transaction rolled back."));});}
function replaceOutbox(outbox:IDBObjectStore,id:string,event:PendingChange){
 const request=outbox.index("entityId").getAllKeys(id);
 request.onsuccess=()=>{for(const key of request.result)outbox.delete(key);outbox.put(event);};
}
export const loadTrades:JournalStorage["loadTrades"]=async()=>{
 const tx=(await database()).transaction("trades","readonly");const req=tx.objectStore("trades").getAll();
 const rows=await new Promise<JournalTrade[]>((resolve,reject)=>{req.onsuccess=()=>resolve(req.result as JournalTrade[]);req.onerror=()=>reject(req.error);});await done(tx);
 return rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
};
export const saveTrade:JournalStorage["saveTrade"]=async trade=>{
 const db=await database(),local={...trade,syncState:"pending" as const},tx=db.transaction(["trades","outbox"],"readwrite");
 tx.objectStore("trades").put(local);
 replaceOutbox(tx.objectStore("outbox"),local.id,{id:newOutboxId(),entityId:local.id,operation:"trade.upsert",payload:JSON.stringify(local),createdAt:new Date().toISOString()});
 await done(tx);
};
export const deleteTrade:JournalStorage["deleteTrade"]=async id=>{
 const db=await database(),tx=db.transaction(["trades","executions","outbox"],"readwrite");
 tx.objectStore("trades").delete(id);
 const executionReq=tx.objectStore("executions").index("tradeId").getAllKeys(id);
 executionReq.onsuccess=()=>{
  for(const key of executionReq.result){
   tx.objectStore("executions").delete(key);
   const queued=tx.objectStore("outbox").index("entityId").getAllKeys(String(key));
   queued.onsuccess=()=>{for(const eventKey of queued.result)tx.objectStore("outbox").delete(eventKey);};
  }
 };
 replaceOutbox(tx.objectStore("outbox"),id,{id:newOutboxId(),entityId:id,operation:"trade.delete",payload:JSON.stringify({id}),createdAt:new Date().toISOString()});
 await done(tx);
};
export const mergeTrades:JournalStorage["mergeTrades"]=async trades=>{
 const db=await database(),tx=db.transaction(["trades","outbox"],"readwrite"),store=tx.objectStore("trades"),outbox=tx.objectStore("outbox");
 let imported=0;let conflict:Error|undefined;
 for(const trade of trades){
  const req=store.get(trade.id);
  req.onsuccess=()=>{
   const old=req.result as JournalTrade|undefined;
   if(old){
    const merged=mergeBackupTrade(old,trade);
    if(!merged){conflict=new Error("Backup contains an ID that conflicts with a different local trade. No backup entries were imported.");tx.abort();return;}
    if(merged.changed){
     store.put(merged.trade);
     replaceOutbox(outbox,trade.id,{id:newOutboxId(),entityId:trade.id,operation:"trade.upsert",payload:JSON.stringify(merged.trade),createdAt:new Date().toISOString()});
    }
    return;
   }
   const local={...trade,syncState:"pending" as const};store.add(local);
   outbox.put({id:newOutboxId(),entityId:local.id,operation:"trade.upsert",payload:JSON.stringify(local),createdAt:new Date().toISOString()} satisfies PendingChange);
   imported++;
  };
 }
 try{await done(tx);}catch(error){throw conflict??error;}
 return imported;
};
export const getPendingChanges:JournalStorage["getPendingChanges"]=async(limit=100)=>{
 const tx=(await database()).transaction("outbox","readonly"),req=tx.objectStore("outbox").getAll();
 const rows=await new Promise<PendingChange[]>((resolve,reject)=>{req.onsuccess=()=>resolve(req.result as PendingChange[]);req.onerror=()=>reject(req.error);});await done(tx);
 return rows.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(0,Math.max(1,Math.min(limit,500)));
};
export const markChangesSynced:JournalStorage["markChangesSynced"]=async ids=>{
 if(!ids.length)return;const db=await database(),tx=db.transaction(["trades","outbox"],"readwrite"),trades=tx.objectStore("trades"),outbox=tx.objectStore("outbox");
 for(const id of ids){const req=outbox.get(id);req.onsuccess=()=>{
  const event=req.result as PendingChange|undefined;if(!event)return;
  if(event.operation==="trade.upsert"){const r=trades.get(event.entityId);r.onsuccess=()=>{const t=r.result as JournalTrade|undefined;if(t)trades.put({...t,syncState:"synced"});};}
  outbox.delete(id);
 };}
 await done(tx);
};
export const getLegacyTradeMappings: JournalStorage["getLegacyTradeMappings"] = async () => {
 const tx=(await database()).transaction("legacyTradeMappings","readonly"),req=tx.objectStore("legacyTradeMappings").getAll();
 const rows=await new Promise<LegacyTradeMapping[]>((resolve,reject)=>{req.onsuccess=()=>resolve(req.result as LegacyTradeMapping[]);req.onerror=()=>reject(req.error);});await done(tx);
 return rows.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
};

export const saveLegacyTradeMapping: JournalStorage["saveLegacyTradeMapping"] = async mapping => {
 const tx=(await database()).transaction("legacyTradeMappings","readwrite");tx.objectStore("legacyTradeMappings").put(mapping);await done(tx);
};

export const mergeRemoteTrades: JournalStorage["mergeRemoteTrades"] = async remoteTrades => {
 for (const remote of remoteTrades) reviewFieldsFromRemote(remote.review_metadata);
 const db=await database(),tx=db.transaction(["trades","outbox","legacyTradeMappings"],"readwrite");
 const trades=tx.objectStore("trades"),outbox=tx.objectStore("outbox"),mappings=tx.objectStore("legacyTradeMappings");
 let applied=0;const conflicts:string[]=[];
 for(const remote of remoteTrades){
  if(remoteTradeConflictReason(remote)){conflicts.push(remote.id);continue;}
  const req=outbox.index("entityId").count(remote.id);
  req.onsuccess=()=>{
   if(req.result>0){conflicts.push(remote.id);return;}
   if(remote.deleted_at){trades.delete(remote.id);}
   else{
    const get=trades.get(remote.id);
    get.onsuccess=()=>{
     const previous=get.result as JournalTrade|undefined;
     const local:JournalTrade={
      id:remote.id,symbol:previous?.symbol??remote.symbol,
      side:remote.side==="long"?"Long":"Short",
      entry:String(remote.entry_price),exit:remote.exit_price===null?"":String(remote.exit_price),
      quantity:String(remote.quantity),createdAt:remote.opened_at,...(remote.closed_at?{closedAt:remote.closed_at}:previous?.closedAt?{closedAt:previous.closedAt}:{}),syncState:"synced",...(previous?.initialRiskAmount&&previous.initialRiskCurrency?{initialRiskAmount:previous.initialRiskAmount,initialRiskCurrency:previous.initialRiskCurrency}:{}),...(previous?.importMetadata?{importMetadata:previous.importMetadata}:{}),...(previous?.screenshots?{screenshots:previous.screenshots}:{}),...reviewFieldsFromRemote(remote.review_metadata)
     };
     trades.put(local);
    };
   }
   mappings.put({tradeId:remote.id,workspaceId:remote.workspace_id,accountId:remote.account_id,instrumentId:remote.instrument_id,updatedAt:new Date().toISOString(),serverVersion:remote.version});
   applied++;
  };
 }
 await done(tx);
 return {applied,conflicts};
};

export const rebasePendingTrade: JournalStorage["rebasePendingTrade"] = async (tradeId, workspaceId, accountId, instrumentId, serverVersion) => {
 if (!Number.isSafeInteger(serverVersion) || serverVersion < 0) throw new Error("Invalid server version.");
 const db=await database(),tx=db.transaction(["legacyTradeMappings","outbox"],"readwrite");
 const mappings=tx.objectStore("legacyTradeMappings"),outbox=tx.objectStore("outbox");
 const mappingReq=mappings.get(tradeId);
 mappingReq.onsuccess=()=>{
  const mapping=mappingReq.result as LegacyTradeMapping|undefined;
  if(!mapping){tx.abort();return;}
  if(mapping.workspaceId!==workspaceId){tx.abort();return;}
  const eventsReq=outbox.index("entityId").getAll(tradeId);
  eventsReq.onsuccess=()=>{
   const events=(eventsReq.result as PendingChange[]).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
   if(!events.length){tx.abort();return;}
   for(const event of events)outbox.delete(event.id);
   const latest=events[0];
   outbox.put({...latest,id:newOutboxId(),createdAt:new Date().toISOString()});
   mappings.put({...mapping,accountId,instrumentId,serverVersion,updatedAt:new Date().toISOString()});
  };
 };
 try{await done(tx);}catch{throw new Error("Could not safely rebase the pending local trade. Its queued data was left unchanged.");}
};

export const resolveRemoteTrade: JournalStorage["resolveRemoteTrade"] = async remote => {
 const reason=remoteTradeConflictReason(remote);
 if(reason)throw new Error("Remote trade cannot safely replace the local entry: "+reason);
 const db=await database(),tx=db.transaction(["trades","outbox","legacyTradeMappings"],"readwrite");
 const trades=tx.objectStore("trades"),outbox=tx.objectStore("outbox"),mappings=tx.objectStore("legacyTradeMappings");
 const req=outbox.index("entityId").getAllKeys(remote.id);
 req.onsuccess=()=>{
  for(const key of req.result)outbox.delete(key);
  if(remote.deleted_at)trades.delete(remote.id);
  else{
   const previousReq=trades.get(remote.id);
   previousReq.onsuccess=()=>{
    const previous=previousReq.result as JournalTrade|undefined;
    trades.put({id:remote.id,symbol:remote.symbol,side:remote.side==="long"?"Long":"Short",entry:String(remote.entry_price),exit:remote.exit_price===null?"":String(remote.exit_price),quantity:String(remote.quantity),createdAt:remote.opened_at,...(remote.closed_at?{closedAt:remote.closed_at}:{}),syncState:"synced",...(previous?.initialRiskAmount&&previous.initialRiskCurrency?{initialRiskAmount:previous.initialRiskAmount,initialRiskCurrency:previous.initialRiskCurrency}:{}),...(previous?.screenshots?{screenshots:previous.screenshots}:{}),...reviewFieldsFromRemote(remote.review_metadata)} satisfies JournalTrade);
   };
  }
  mappings.put({tradeId:remote.id,workspaceId:remote.workspace_id,accountId:remote.account_id,instrumentId:remote.instrument_id,updatedAt:new Date().toISOString(),serverVersion:remote.version});
 };
 await done(tx);
};


export const loadExecutions: JournalStorage["loadExecutions"] = async tradeId => {
 const db=await database(),tx=db.transaction("executions","readonly"),store=tx.objectStore("executions");
 const req=tradeId?store.index("tradeId").getAll(tradeId):store.getAll();
 const rows=await new Promise<import("./storage.types").TradeExecution[]>((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result as import("./storage.types").TradeExecution[]);
  req.onerror=()=>reject(req.error??new Error("Could not load trade executions."));
 });
 await done(tx);
 return rows.sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)||a.id.localeCompare(b.id));
};

export const saveExecution: JournalStorage["saveExecution"] = async execution => {
 const db=await database(),tx=db.transaction(["trades","executions","outbox"],"readwrite");
 const parentReq=tx.objectStore("trades").get(execution.tradeId);
 parentReq.onsuccess=()=>{
  if(!parentReq.result){tx.abort();return;}
  tx.objectStore("executions").put(execution);
  replaceOutbox(tx.objectStore("outbox"),execution.id,{id:newOutboxId(),entityId:execution.id,operation:"execution.upsert",payload:JSON.stringify(execution),createdAt:new Date().toISOString()});
 };
 try{await done(tx);}catch{throw new Error("Save the parent journal trade before adding executions.");}
};

export const deleteExecution: JournalStorage["deleteExecution"] = async id => {
 const db=await database(),tx=db.transaction(["executions","outbox"],"readwrite");
 const store=tx.objectStore("executions"),req=store.get(id);
 req.onsuccess=()=>{
  const execution=req.result as TradeExecution|undefined;
  if(!execution)return;
  store.delete(id);
  replaceOutbox(tx.objectStore("outbox"),id,{id:newOutboxId(),entityId:id,operation:"execution.delete",payload:JSON.stringify({tradeId:execution.tradeId}),createdAt:new Date().toISOString()});
 };
 await done(tx);
};

export const mergeRemoteExecutions: JournalStorage["mergeRemoteExecutions"] = async remoteRows => {
 const db=await database(),tx=db.transaction(["trades","executions","outbox"],"readwrite");
 const trades=tx.objectStore("trades"),executions=tx.objectStore("executions"),outbox=tx.objectStore("outbox");
 let applied=0;const conflicts:string[]=[];
 for(const remote of remoteRows){
  const pending=outbox.index("entityId").count(remote.id);
  pending.onsuccess=()=>{
   if(pending.result>0){conflicts.push(remote.id);return;}
   const parent=trades.get(remote.trade_id);
   parent.onsuccess=()=>{
    if(!parent.result){conflicts.push(remote.id);return;}
    const execution:TradeExecution={
     id:remote.id,tradeId:remote.trade_id,action:remote.action,occurredAt:remote.occurred_at,
     quantity:String(remote.quantity),price:String(remote.price),feeAmount:String(remote.fee_amount),
     feeCurrency:remote.fee_currency.trim(),feeToAccountRate:remote.fee_to_account_rate===null?null:String(remote.fee_to_account_rate),
     source:remote.source
    };
    executions.put(execution);applied++;
   };
  };
 }
 await done(tx);
 return {applied,conflicts};
};


export const loadInstrumentSpecs:JournalStorage["loadInstrumentSpecs"]=async()=>{
 const tx=(await database()).transaction("confirmedInstrumentSpecs","readonly"),req=tx.objectStore("confirmedInstrumentSpecs").getAll();
 const rows=await new Promise<StoredSpec[]>((resolve,reject)=>{req.onsuccess=()=>resolve(req.result as StoredSpec[]);req.onerror=()=>reject(req.error);});await done(tx);
 return validateInstrumentSpecs(rows.map(r=>r.spec));
};
export const saveInstrumentSpec:JournalStorage["saveInstrumentSpec"]=async value=>{
 const spec=validateInstrumentSpec(value),key=instrumentSpecKey(spec),db=await database(),tx=db.transaction("confirmedInstrumentSpecs","readwrite"),store=tx.objectStore("confirmedInstrumentSpecs"),req=store.get(key);
 req.onsuccess=()=>{store.put({key,spec} satisfies StoredSpec);};
 await done(tx);
 return loadInstrumentSpecs();
};
export const restoreBackupData:JournalStorage["restoreBackupData"]=async(incomingTrades,incomingExecutions,incomingSpecs)=>{
 const db=await database(),tx=db.transaction(["trades","executions","outbox","confirmedInstrumentSpecs"],"readwrite"),finished=done(tx);
 const tradeStore=tx.objectStore("trades"),executionStore=tx.objectStore("executions"),outbox=tx.objectStore("outbox"),specStore=tx.objectStore("confirmedInstrumentSpecs");
 const reqs=[tradeStore.getAll(),executionStore.getAll(),specStore.getAll()];let remaining=reqs.length,failure:Error|undefined;
 const result={newTrades:0,newExecutions:0,identicalExecutions:0,newInstrumentSpecs:0};
 const abort=(error:unknown)=>{failure=error instanceof Error?error:new Error("Backup restore failed.");try{tx.abort();}catch{}};
 const apply=()=>{try{
  const localTrades=reqs[0]!.result as JournalTrade[],localExecutions=reqs[1]!.result as TradeExecution[],localSpecs=(reqs[2]!.result as StoredSpec[]).map(x=>x.spec),specs=validateInstrumentSpecs(incomingSpecs);
  const tradePlan=planBackupTradeMerge(localTrades,incomingTrades),executionPlan=planBackupExecutionMerge(localExecutions,incomingExecutions,tradePlan.availableTradeIds),specMap=new Map(localSpecs.map(s=>[instrumentSpecKey(s),s])),tradeMap=new Map(localTrades.map(t=>[t.id,t]));
  for(const spec of specs){const old=specMap.get(instrumentSpecKey(spec));if(old&&JSON.stringify(old)!==JSON.stringify(spec))throw new Error("Backup contains a different confirmed specification for "+spec.symbol+" / "+spec.accountCurrency+". Resolve that specification before restoring.");}
  for(const incoming of incomingTrades){const old=tradeMap.get(incoming.id);if(old){const merged=mergeBackupTrade(old,incoming);if(!merged)throw new Error("Backup contains an ID that conflicts with a different local trade. No backup entries were imported.");if(merged.changed){tradeStore.put(merged.trade);replaceOutbox(outbox,incoming.id,{id:newOutboxId(),entityId:incoming.id,operation:"trade.upsert",payload:JSON.stringify(merged.trade),createdAt:new Date().toISOString()});}}else{const local={...incoming,syncState:"pending" as const};tradeStore.add(local);outbox.put({id:newOutboxId(),entityId:local.id,operation:"trade.upsert",payload:JSON.stringify(local),createdAt:new Date().toISOString()} satisfies PendingChange);result.newTrades++;}}
  for(const execution of executionPlan.additions){executionStore.add(execution);result.newExecutions++;}
  for(const execution of incomingExecutions){replaceOutbox(outbox,execution.id,{id:newOutboxId(),entityId:execution.id,operation:"execution.upsert",payload:JSON.stringify(execution),createdAt:new Date().toISOString()});}
  for(const spec of specs){const key=instrumentSpecKey(spec);if(!specMap.has(key)){specStore.add({key,spec} satisfies StoredSpec);result.newInstrumentSpecs++;}}
  result.identicalExecutions=executionPlan.identical;
 }catch(error){abort(error);}};
 for(const req of reqs){req.onerror=()=>abort(req.error);req.onsuccess=()=>{remaining--;if(remaining===0)apply();};}
 try{await finished;}catch(error){throw failure??error;}
 return result;
};
