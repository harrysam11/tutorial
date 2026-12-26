import { reviewFieldsFromRemote } from "./trade-review-sync";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ConfirmedInstrumentSpec } from "./financial-analytics";
import { instrumentSpecKey, validateInstrumentSpec, validateInstrumentSpecs } from "./instrument-spec-validation";
import { planBackupTradeMerge } from "./backup-trade-merge-plan";
import { planBackupExecutionMerge } from "./backup-execution-merge";

import * as SQLite from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import type { JournalStorage, JournalTrade, LegacyTradeMapping, PendingChange, RemoteJournalTrade, RemoteExecution, RemoteMergeResult, TradeExecution } from "./storage.types";
import { remoteTradeConflictReason } from "./remote-trade-validation";
import { mergeBackupTrade } from "./backup-trade-merge";
const DATABASE_NAME = "samfxbook-local.db";
const LEGACY_SPECS_KEY = "samfxbook.instrument-specs.v1";
const SPECS_MIGRATION_KEY = "samfxbook.instrument-specs.sqlite-migrated.v1";
let databasePromise: ReturnType<typeof SQLite.openDatabaseAsync> | undefined;
async function database() {
  if (!databasePromise) databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async db => {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS journal_trades (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL, sync_state TEXT NOT NULL CHECK(sync_state IN ('pending','synced')));
      CREATE INDEX IF NOT EXISTS journal_trades_created_at ON journal_trades(created_at DESC);
      CREATE TABLE IF NOT EXISTS trade_executions (
        id TEXT PRIMARY KEY NOT NULL,
        trade_id TEXT NOT NULL REFERENCES journal_trades(id) ON DELETE CASCADE,
        payload TEXT NOT NULL,
        occurred_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS trade_executions_trade_time ON trade_executions(trade_id, occurred_at);
      CREATE TABLE IF NOT EXISTS sync_outbox (id TEXT PRIMARY KEY NOT NULL, entity_id TEXT NOT NULL, operation TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS sync_outbox_created_at ON sync_outbox(created_at ASC);
      CREATE TABLE IF NOT EXISTS legacy_trade_mappings (trade_id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL, account_id TEXT NOT NULL, instrument_id TEXT NOT NULL, updated_at TEXT NOT NULL, server_version INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS confirmed_instrument_specs (spec_key TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL);
    `);
    const mappingColumns = await db.getAllAsync<{name:string}>("PRAGMA table_info(legacy_trade_mappings)");
    if (!mappingColumns.some(column => column.name === "server_version")) {
      await db.execAsync("ALTER TABLE legacy_trade_mappings ADD COLUMN server_version INTEGER NOT NULL DEFAULT 0");
    }
    if (!(await AsyncStorage.getItem(SPECS_MIGRATION_KEY))) {
      const raw = await AsyncStorage.getItem(LEGACY_SPECS_KEY);
      let legacy: ConfirmedInstrumentSpec[] = [];
      if (raw) { try { legacy = validateInstrumentSpecs(JSON.parse(raw)); } catch { throw new Error("Saved instrument specifications are corrupted. They were preserved; repair them before continuing."); } }
      await db.withTransactionAsync(async () => {
        for (const spec of legacy) {
          const key = instrumentSpecKey(spec), row = await db.getFirstAsync<{payload:string}>("SELECT payload FROM confirmed_instrument_specs WHERE spec_key=?", key);
          if (row && JSON.stringify(validateInstrumentSpec(JSON.parse(row.payload))) !== JSON.stringify(spec)) throw new Error("Legacy instrument specification conflicts with local database data: " + spec.symbol + " / " + spec.accountCurrency + ".");
          await db.runAsync("INSERT OR IGNORE INTO confirmed_instrument_specs(spec_key,payload) VALUES(?,?)", key, JSON.stringify(spec));
        }
      });
      await AsyncStorage.setItem(SPECS_MIGRATION_KEY, "1");
    }
    return db;
  }).catch(error => {
    // A repaired legacy value must be retryable without forcing an app restart.
    databasePromise = undefined;
    throw error;
  });
  return databasePromise;
}
export const loadTrades: JournalStorage["loadTrades"] = async () => {
  const rows = await (await database()).getAllAsync<{payload:string}>("SELECT payload FROM journal_trades ORDER BY created_at DESC");
  return rows.map(row => JSON.parse(row.payload) as JournalTrade);
};
export const saveTrade: JournalStorage["saveTrade"] = async trade => {
  const db = await database(); const local = {...trade,syncState:"pending" as const}; const payload=JSON.stringify(local);
  await db.withTransactionAsync(async()=>{
    await db.runAsync("INSERT INTO journal_trades(id,payload,created_at,sync_state) VALUES(?,?,?,'pending') ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,created_at=excluded.created_at,sync_state='pending'",local.id,payload,local.createdAt);
    await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",local.id);
    await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'trade.upsert',?,?)","outbox-"+randomUUID(),local.id,payload,new Date().toISOString());
  });
};
export const deleteTrade: JournalStorage["deleteTrade"] = async id => {
  const db=await database(); const now=new Date().toISOString();
  await db.withTransactionAsync(async()=>{
    const childRows=await db.getAllAsync<{id:string}>("SELECT id FROM trade_executions WHERE trade_id=?",id);
    for(const child of childRows) await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",child.id);
    await db.runAsync("DELETE FROM trade_executions WHERE trade_id=?",id);
    await db.runAsync("DELETE FROM journal_trades WHERE id=?",id);
    await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",id);
    await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'trade.delete',?,?)","outbox-"+randomUUID(),id,JSON.stringify({id}),now);
  });
};
export const mergeTrades: JournalStorage["mergeTrades"] = async trades => {
  const db=await database(); let imported=0;
  await db.withTransactionAsync(async()=>{
    for(const trade of trades){
      const existing=await db.getFirstAsync<{payload:string}>("SELECT payload FROM journal_trades WHERE id=?",trade.id);
      if(existing){
        const current=JSON.parse(existing.payload) as JournalTrade;
        const merged=mergeBackupTrade(current,trade);
        if(!merged) throw new Error("Backup contains an ID that conflicts with a different local trade. No backup entries were imported.");
        if(merged.changed){
          const payload=JSON.stringify(merged.trade);
          await db.runAsync("UPDATE journal_trades SET payload=?,sync_state='pending' WHERE id=?",payload,trade.id);
          await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",trade.id);
          await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'trade.upsert',?,?)","outbox-"+randomUUID(),trade.id,payload,new Date().toISOString());
        }
        continue;
      }
      const local={...trade,syncState:"pending" as const}; const payload=JSON.stringify(local);
      await db.runAsync("INSERT INTO journal_trades(id,payload,created_at,sync_state) VALUES(?,?,?,'pending')",local.id,payload,local.createdAt);
      await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'trade.upsert',?,?)","outbox-"+randomUUID(),local.id,payload,new Date().toISOString());
      imported++;
    }
  });
  return imported;
};
export const getPendingChanges: JournalStorage["getPendingChanges"] = async (limit=100) =>
  (await database()).getAllAsync<PendingChange>("SELECT id,entity_id AS entityId,operation,payload,created_at AS createdAt FROM sync_outbox ORDER BY created_at ASC LIMIT ?",Math.max(1,Math.min(limit,500)));
export const markChangesSynced: JournalStorage["markChangesSynced"] = async ids => {
  if(!ids.length)return; const db=await database();
  await db.withTransactionAsync(async()=>{
    for(const id of ids){
      const row=await db.getFirstAsync<{entity_id:string;operation:string}>("SELECT entity_id,operation FROM sync_outbox WHERE id=?",id);
      if(!row)continue;
      if(row.operation==="trade.upsert"){
        const item=await db.getFirstAsync<{payload:string}>("SELECT payload FROM journal_trades WHERE id=?",row.entity_id);
        if(item){const trade=JSON.parse(item.payload) as JournalTrade;trade.syncState="synced";await db.runAsync("UPDATE journal_trades SET payload=?,sync_state='synced' WHERE id=?",JSON.stringify(trade),row.entity_id);}
      }
      await db.runAsync("DELETE FROM sync_outbox WHERE id=?",id);
    }
  });
};
export const getLegacyTradeMappings: JournalStorage["getLegacyTradeMappings"] = async () =>
  (await database()).getAllAsync<LegacyTradeMapping>(
    "SELECT trade_id AS tradeId, workspace_id AS workspaceId, account_id AS accountId, instrument_id AS instrumentId, updated_at AS updatedAt, server_version AS serverVersion FROM legacy_trade_mappings ORDER BY updated_at DESC"
  );

export const saveLegacyTradeMapping: JournalStorage["saveLegacyTradeMapping"] = async mapping => {
  const db = await database();
  await db.runAsync(
    "INSERT INTO legacy_trade_mappings(trade_id, workspace_id, account_id, instrument_id, updated_at, server_version) VALUES(?,?,?,?,?,?) ON CONFLICT(trade_id) DO UPDATE SET workspace_id=excluded.workspace_id, account_id=excluded.account_id, instrument_id=excluded.instrument_id, updated_at=excluded.updated_at, server_version=excluded.server_version",
    mapping.tradeId, mapping.workspaceId, mapping.accountId, mapping.instrumentId, mapping.updatedAt, mapping.serverVersion ?? 0
  );
};

export const mergeRemoteTrades: JournalStorage["mergeRemoteTrades"] = async remoteTrades => {
  const db = await database();
  let applied = 0;
  const conflicts: string[] = [];
  await db.withTransactionAsync(async () => {
    for (const remote of remoteTrades) {
      if (remoteTradeConflictReason(remote)) {
        conflicts.push(remote.id);
        continue;
      }
      const pending = await db.getFirstAsync<{count:number}>(
        "SELECT COUNT(*) AS count FROM sync_outbox WHERE entity_id = ?", remote.id
      );
      if ((pending?.count ?? 0) > 0) {
        conflicts.push(remote.id);
        continue;
      }
      const previous = await db.getFirstAsync<{payload:string}>("SELECT payload FROM journal_trades WHERE id=?",remote.id);
      if (remote.deleted_at) {
        await db.runAsync("DELETE FROM journal_trades WHERE id = ?", remote.id);
      } else {
        const previousTrade = previous ? JSON.parse(previous.payload) as JournalTrade : undefined;
        const local: JournalTrade = {
          id: remote.id,
          symbol: previousTrade?.symbol ?? remote.symbol,
          side: remote.side === "long" ? "Long" : "Short",
          entry: String(remote.entry_price),
          exit: remote.exit_price === null ? "" : String(remote.exit_price),
          quantity: String(remote.quantity),
          createdAt: remote.opened_at,
          ...(remote.closed_at ? { closedAt: remote.closed_at } : previousTrade?.closedAt ? { closedAt: previousTrade.closedAt } : {}),
          syncState: "synced",
          ...(previousTrade?.initialRiskAmount && previousTrade.initialRiskCurrency ? { initialRiskAmount: previousTrade.initialRiskAmount, initialRiskCurrency: previousTrade.initialRiskCurrency } : {}),
          ...(previousTrade?.importMetadata ? { importMetadata: previousTrade.importMetadata } : {}),
          ...(previousTrade?.screenshots ? { screenshots: previousTrade.screenshots } : {}),
          ...reviewFieldsFromRemote(remote.review_metadata)
        };
        await db.runAsync(
          "INSERT INTO journal_trades(id,payload,created_at,sync_state) VALUES(?,?,?,'synced') ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,created_at=excluded.created_at,sync_state='synced'",
          local.id, JSON.stringify(local), local.createdAt
        );
      }
      await db.runAsync(
        "INSERT INTO legacy_trade_mappings(trade_id,workspace_id,account_id,instrument_id,updated_at,server_version) VALUES(?,?,?,?,?,?) ON CONFLICT(trade_id) DO UPDATE SET workspace_id=excluded.workspace_id,account_id=excluded.account_id,instrument_id=excluded.instrument_id,updated_at=excluded.updated_at,server_version=excluded.server_version",
        remote.id,remote.workspace_id,remote.account_id,remote.instrument_id,new Date().toISOString(),remote.version
      );
      applied++;
    }
  });
  return { applied, conflicts };
};

export const rebasePendingTrade: JournalStorage["rebasePendingTrade"] = async (tradeId, workspaceId, accountId, instrumentId, serverVersion) => {
  if (!Number.isSafeInteger(serverVersion) || serverVersion < 0) throw new Error("Invalid server version.");
  const db=await database();
  await db.withTransactionAsync(async()=>{
    const mapping=await db.getFirstAsync<LegacyTradeMapping>("SELECT trade_id AS tradeId,workspace_id AS workspaceId,account_id AS accountId,instrument_id AS instrumentId,updated_at AS updatedAt,server_version AS serverVersion FROM legacy_trade_mappings WHERE trade_id=?",tradeId);
    if(!mapping || mapping.workspaceId!==workspaceId) throw new Error("Saved workspace mapping was not found; local queue was not changed.");
    const latest=await db.getFirstAsync<PendingChange>("SELECT id,entity_id AS entityId,operation,payload,created_at AS createdAt FROM sync_outbox WHERE entity_id=? ORDER BY created_at DESC LIMIT 1",tradeId);
    if(!latest) throw new Error("No pending local change exists for this trade.");
    await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",tradeId);
    await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,?,?,?)","outbox-"+randomUUID(),tradeId,latest.operation,latest.payload,new Date().toISOString());
    await db.runAsync("UPDATE legacy_trade_mappings SET account_id=?,instrument_id=?,server_version=?,updated_at=? WHERE trade_id=?",accountId,instrumentId,serverVersion,new Date().toISOString(),tradeId);
  });
};

export const resolveRemoteTrade: JournalStorage["resolveRemoteTrade"] = async remote => {
  const reason=remoteTradeConflictReason(remote);
  if(reason) throw new Error("Remote trade cannot safely replace the local entry: "+reason);
  const db=await database();
  await db.withTransactionAsync(async()=>{
    const previousRow=await db.getFirstAsync<{payload:string}>("SELECT payload FROM journal_trades WHERE id=?",remote.id);
    const previousTrade=previousRow?JSON.parse(previousRow.payload) as JournalTrade:undefined;
    await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",remote.id);
    if(remote.deleted_at) await db.runAsync("DELETE FROM journal_trades WHERE id=?",remote.id);
    else {
      const local:JournalTrade={id:remote.id,symbol:remote.symbol,side:remote.side==="long"?"Long":"Short",entry:String(remote.entry_price),exit:remote.exit_price===null?"":String(remote.exit_price),quantity:String(remote.quantity),createdAt:remote.opened_at,...(remote.closed_at?{closedAt:remote.closed_at}:{}),syncState:"synced",...(previousTrade?.initialRiskAmount&&previousTrade.initialRiskCurrency?{initialRiskAmount:previousTrade.initialRiskAmount,initialRiskCurrency:previousTrade.initialRiskCurrency}:{}),...(previousTrade?.screenshots?{screenshots:previousTrade.screenshots}:{}),...reviewFieldsFromRemote(remote.review_metadata)};
      await db.runAsync("INSERT INTO journal_trades(id,payload,created_at,sync_state) VALUES(?,?,?,'synced') ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,created_at=excluded.created_at,sync_state='synced'",local.id,JSON.stringify(local),local.createdAt);
    }
    await db.runAsync("INSERT INTO legacy_trade_mappings(trade_id,workspace_id,account_id,instrument_id,updated_at,server_version) VALUES(?,?,?,?,?,?) ON CONFLICT(trade_id) DO UPDATE SET workspace_id=excluded.workspace_id,account_id=excluded.account_id,instrument_id=excluded.instrument_id,updated_at=excluded.updated_at,server_version=excluded.server_version",remote.id,remote.workspace_id,remote.account_id,remote.instrument_id,new Date().toISOString(),remote.version);
  });
};


export const loadExecutions: JournalStorage["loadExecutions"] = async tradeId => {
  const db = await database();
  const rows = tradeId
    ? await db.getAllAsync<{payload:string}>("SELECT payload FROM trade_executions WHERE trade_id=? ORDER BY occurred_at ASC, id ASC", tradeId)
    : await db.getAllAsync<{payload:string}>("SELECT payload FROM trade_executions ORDER BY occurred_at ASC, id ASC");
  return rows.map(row => JSON.parse(row.payload) as import("./storage.types").TradeExecution);
};

export const saveExecution: JournalStorage["saveExecution"] = async execution => {
  const db = await database();
  await db.withTransactionAsync(async () => {
    const parent = await db.getFirstAsync<{id:string}>("SELECT id FROM journal_trades WHERE id=?", execution.tradeId);
    if (!parent) throw new Error("Save the parent journal trade before adding executions.");
    await db.runAsync(
      "INSERT INTO trade_executions(id,trade_id,payload,occurred_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET trade_id=excluded.trade_id,payload=excluded.payload,occurred_at=excluded.occurred_at",
      execution.id, execution.tradeId, JSON.stringify(execution), execution.occurredAt
    );
    await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?", execution.id);
    await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'execution.upsert',?,?)",
      "outbox-"+randomUUID(), execution.id, JSON.stringify(execution), new Date().toISOString());
  });
};

export const deleteExecution: JournalStorage["deleteExecution"] = async id => {
  const db=await database();
  await db.withTransactionAsync(async()=>{
    const row=await db.getFirstAsync<{payload:string}>("SELECT payload FROM trade_executions WHERE id=?",id);
    if(!row)return;
    const execution=JSON.parse(row.payload) as TradeExecution;
    await db.runAsync("DELETE FROM trade_executions WHERE id=?",id);
    await db.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",id);
    await db.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'execution.delete',?,?)",
      "outbox-"+randomUUID(),id,JSON.stringify({tradeId:execution.tradeId}),new Date().toISOString());
  });
};

export const mergeRemoteExecutions: JournalStorage["mergeRemoteExecutions"] = async remoteRows => {
  const db=await database(); let applied=0; const conflicts:string[]=[];
  await db.withTransactionAsync(async()=>{
    for(const remote of remoteRows){
      const pending=await db.getFirstAsync<{count:number}>("SELECT COUNT(*) AS count FROM sync_outbox WHERE entity_id=?",remote.id);
      if((pending?.count??0)>0){conflicts.push(remote.id);continue;}
      const parent=await db.getFirstAsync<{id:string}>("SELECT id FROM journal_trades WHERE id=?",remote.trade_id);
      if(!parent){conflicts.push(remote.id);continue;}
      const execution:TradeExecution={
        id:remote.id,tradeId:remote.trade_id,action:remote.action,occurredAt:remote.occurred_at,
        quantity:String(remote.quantity),price:String(remote.price),feeAmount:String(remote.fee_amount),
        feeCurrency:remote.fee_currency.trim(),feeToAccountRate:remote.fee_to_account_rate===null?null:String(remote.fee_to_account_rate),
        source:remote.source
      };
      await db.runAsync("INSERT INTO trade_executions(id,trade_id,payload,occurred_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET trade_id=excluded.trade_id,payload=excluded.payload,occurred_at=excluded.occurred_at",
        execution.id,execution.tradeId,JSON.stringify(execution),execution.occurredAt);
      applied++;
    }
  });
  return {applied,conflicts};
};


export const loadInstrumentSpecs: JournalStorage["loadInstrumentSpecs"] = async () => {
 const rows=await (await database()).getAllAsync<{payload:string}>("SELECT payload FROM confirmed_instrument_specs ORDER BY spec_key");
 return validateInstrumentSpecs(rows.map(row=>JSON.parse(row.payload)));
};
export const saveInstrumentSpec: JournalStorage["saveInstrumentSpec"] = async value => {
 const spec=validateInstrumentSpec(value),key=instrumentSpecKey(spec),db=await database();
 await db.withTransactionAsync(async()=>{
  const row=await db.getFirstAsync<{payload:string}>("SELECT payload FROM confirmed_instrument_specs WHERE spec_key=?",key);
  await db.runAsync("INSERT INTO confirmed_instrument_specs(spec_key,payload) VALUES(?,?) ON CONFLICT(spec_key) DO UPDATE SET payload=excluded.payload",key,JSON.stringify(spec));
 });
 return loadInstrumentSpecs();
};
export const restoreBackupData: JournalStorage["restoreBackupData"] = async (incomingTrades,incomingExecutions,incomingSpecs) => {
 const db=await database(),specs=validateInstrumentSpecs(incomingSpecs);
 const result={newTrades:0,newExecutions:0,identicalExecutions:0,newInstrumentSpecs:0};
 await db.withExclusiveTransactionAsync(async txn=>{
  const localTrades=(await txn.getAllAsync<{payload:string}>("SELECT payload FROM journal_trades")).map(r=>JSON.parse(r.payload) as JournalTrade);
  const localExecutions=(await txn.getAllAsync<{payload:string}>("SELECT payload FROM trade_executions")).map(r=>JSON.parse(r.payload) as TradeExecution);
  const localSpecs=(await txn.getAllAsync<{payload:string}>("SELECT payload FROM confirmed_instrument_specs")).map(r=>validateInstrumentSpec(JSON.parse(r.payload)));
  const tradePlan=planBackupTradeMerge(localTrades,incomingTrades);
  const executionPlan=planBackupExecutionMerge(localExecutions,incomingExecutions,tradePlan.availableTradeIds);
  const specMap=new Map(localSpecs.map(s=>[instrumentSpecKey(s),s]));
  for(const spec of specs){const old=specMap.get(instrumentSpecKey(spec));if(old&&JSON.stringify(old)!==JSON.stringify(spec))throw new Error("Backup contains a different confirmed specification for "+spec.symbol+" / "+spec.accountCurrency+". Resolve that specification before restoring.");}
  const tradeMap=new Map(localTrades.map(t=>[t.id,t]));
  for(const incoming of incomingTrades){
   const old=tradeMap.get(incoming.id);
   if(old){const merged=mergeBackupTrade(old,incoming);if(!merged)throw new Error("Backup contains an ID that conflicts with a different local trade. No backup entries were imported.");if(merged.changed){const payload=JSON.stringify(merged.trade);await txn.runAsync("UPDATE journal_trades SET payload=?,sync_state='pending' WHERE id=?",payload,incoming.id);await txn.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",incoming.id);await txn.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'trade.upsert',?,?)","outbox-"+randomUUID(),incoming.id,payload,new Date().toISOString());}}
   else{const local={...incoming,syncState:"pending" as const},payload=JSON.stringify(local);await txn.runAsync("INSERT INTO journal_trades(id,payload,created_at,sync_state) VALUES(?,?,?,'pending')",local.id,payload,local.createdAt);await txn.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'trade.upsert',?,?)","outbox-"+randomUUID(),local.id,payload,new Date().toISOString());result.newTrades++;}
  }
  for(const execution of executionPlan.additions){const payload=JSON.stringify(execution);await txn.runAsync("INSERT INTO trade_executions(id,trade_id,payload,occurred_at) VALUES(?,?,?,?)",execution.id,execution.tradeId,payload,execution.occurredAt);result.newExecutions++;}
  for(const execution of incomingExecutions){const payload=JSON.stringify(execution);await txn.runAsync("DELETE FROM sync_outbox WHERE entity_id=?",execution.id);await txn.runAsync("INSERT INTO sync_outbox(id,entity_id,operation,payload,created_at) VALUES(?,?,'execution.upsert',?,?)","outbox-"+randomUUID(),execution.id,payload,new Date().toISOString());}
  for(const spec of specs){const key=instrumentSpecKey(spec);if(!specMap.has(key)){await txn.runAsync("INSERT INTO confirmed_instrument_specs(spec_key,payload) VALUES(?,?)",key,JSON.stringify(spec));result.newInstrumentSpecs++;}}
  result.identicalExecutions=executionPlan.identical;
 });
 return result;
};
