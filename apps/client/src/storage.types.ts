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

export type LegacyTradeMapping = {\n  tradeId: string;\n  workspaceId: string;\n  accountId: string;\n  instrumentId: string;\n  updatedAt: string;\n};\n\nexport type PendingChange = {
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
  markChangesSynced(ids: string[]): Promise<void>;\n  getLegacyTradeMappings(): Promise<LegacyTradeMapping[]>;\n  saveLegacyTradeMapping(mapping: LegacyTradeMapping): Promise<void>;
};