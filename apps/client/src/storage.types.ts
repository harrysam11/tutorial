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

export type LegacyTradeMapping = {
  tradeId: string;
  workspaceId: string;
  accountId: string;
  instrumentId: string;
  updatedAt: string;
  serverVersion?: number;
};

export type PendingChange = {
  id: string;
  entityId: string;
  operation: "trade.upsert" | "trade.delete";
  payload: string;
  createdAt: string;
};

export type JournalStorage = {
  loadTrades(): Promise<JournalTrade[]>;
  saveTrade(trade: JournalTrade): Promise<void>;
  deleteTrade(id: string): Promise<void>;
  mergeTrades(trades: JournalTrade[]): Promise<number>;
  getPendingChanges(limit?: number): Promise<PendingChange[]>;
  markChangesSynced(ids: string[]): Promise<void>;
  getLegacyTradeMappings(): Promise<LegacyTradeMapping[]>;
  saveLegacyTradeMapping(mapping: LegacyTradeMapping): Promise<void>;
};