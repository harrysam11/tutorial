export type Side = "Long" | "Short";

export type JournalTrade = {
  id: string;
  symbol: string;
  side: Side;
  entry: string;
  exit: string;
  quantity: string;
  createdAt: string;
  syncState: "pending" | "synced";
};

export type TradeExecution = {
  id: string;
  tradeId: string;
  action: "open" | "close" | "adjustment";
  occurredAt: string;
  quantity: string;
  price: string;
  feeAmount: string;
  feeCurrency: string;
  feeToAccountRate: string | null;
  source: "manual" | "csv_import" | "broker_read_only";
};

export type LegacyTradeMapping = {
  tradeId: string;
  workspaceId: string;
  accountId: string;
  instrumentId: string;
  updatedAt: string;
  serverVersion?: number;
};

export type RemoteJournalTrade = {
  id: string; symbol: string; workspace_id: string; account_id: string; instrument_id: string;
  side: "long" | "short"; status: "open" | "closed" | "cancelled";
  opened_at: string; closed_at: string | null; entry_price: string | number | null;
  exit_price: string | number | null; quantity: string | number | null; version: number;
  deleted_at: string | null;
};

export type RemoteMergeResult = { applied: number; conflicts: string[] };

export type PendingChange = {
  id: string;
  entityId: string;
  operation: "trade.upsert" | "trade.delete";
  payload: string;
  createdAt: string;
};

export type JournalStorage = {
  loadTrades(): Promise<JournalTrade[]>;
  loadExecutions(tradeId?: string): Promise<TradeExecution[]>;
  saveExecution(execution: TradeExecution): Promise<void>;
  deleteExecution(id: string): Promise<void>;
  saveTrade(trade: JournalTrade): Promise<void>;
  deleteTrade(id: string): Promise<void>;
  mergeTrades(trades: JournalTrade[]): Promise<number>;
  getPendingChanges(limit?: number): Promise<PendingChange[]>;
  markChangesSynced(ids: string[]): Promise<void>;
  getLegacyTradeMappings(): Promise<LegacyTradeMapping[]>;
  saveLegacyTradeMapping(mapping: LegacyTradeMapping): Promise<void>;
  mergeRemoteTrades(trades: RemoteJournalTrade[]): Promise<RemoteMergeResult>;
  rebasePendingTrade(tradeId: string, workspaceId: string, accountId: string, instrumentId: string, serverVersion: number): Promise<void>;
  resolveRemoteTrade(trade: RemoteJournalTrade): Promise<void>;
};