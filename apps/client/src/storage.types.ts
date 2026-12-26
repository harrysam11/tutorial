import type { ConfirmedInstrumentSpec } from "./financial-analytics";

export type Side = "Long" | "Short";

export type TradeImportMetadata = { sourceFormat: "csv" | "tsv" | "semicolon-csv" | "xlsx"; headers: string[]; rawRow: string[]; mapping: Record<string, number | null>; sourceFileName?: string; worksheetName?: string };

export type ScreenshotAttachment = { id: string; name: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string; addedAt: string };

export type JournalTrade = {
  /** Manual process-quality review (1–5); local-first and backup-preserved. */
  disciplineScore?: number;
  ruleViolations?: string[];
  /** Manually observed intratrade extremes; never inferred from entry/exit candles. */
  maxFavorablePrice?: string;
  maxAdversePrice?: string;
  /** Small, local-first image evidence; encrypted backups include the binary payload. */
  screenshots?: ScreenshotAttachment[];

  id: string;
  symbol: string;
  side: Side;
  entry: string;
  exit: string;
  quantity: string;
  createdAt: string;
  /** Actual close time; absent for legacy/imported closed trades with unknown timing. */
  closedAt?: string;
  syncState: "pending" | "synced";
  /** Explicit initial monetary risk and currency; local-only and retained in encrypted backups. */
  initialRiskAmount?: string;
  initialRiskCurrency?: string;
  /** Local-first review fields, retained in encrypted backups. */
  setup?: string;
  confluences?: string[];
  emotion?: string;
  notes?: string;
  lesson?: string;
  /** Parsed original source row and field mapping; local-only and included in encrypted backups. */
  importMetadata?: TradeImportMetadata;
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

export type TradeReviewMetadata = { setup?: string | null; confluences?: string[]; emotion?: string | null; notes?: string | null; lesson?: string | null; disciplineScore?: number; ruleViolations?: string[]; maxFavorablePrice?: string; maxAdversePrice?: string };

export type RemoteJournalTrade = {
  id: string; symbol: string; workspace_id: string; account_id: string; instrument_id: string;
  side: "long" | "short"; status: "open" | "closed" | "cancelled";
  opened_at: string; closed_at: string | null; entry_price: string | number | null;
  exit_price: string | number | null; quantity: string | number | null; version: number;
  deleted_at: string | null;
  review_metadata?: TradeReviewMetadata | null;
};

export type RemoteExecution = {
  id: string; workspace_id: string; trade_id: string;
  action: "open" | "close" | "adjustment"; occurred_at: string;
  quantity: string | number; price: string | number;
  fee_amount: string | number; fee_currency: string;
  fee_to_account_rate: string | number | null;
  source: "manual" | "csv_import" | "broker_read_only";
};
export type RemoteMergeResult = { applied: number; conflicts: string[] };

export type PendingChange = {
  id: string;
  entityId: string;
  operation: "trade.upsert" | "trade.delete" | "execution.upsert" | "execution.delete";
  payload: string;
  createdAt: string;
};

export type BackupRestoreResult = { newTrades: number; newExecutions: number; identicalExecutions: number; newInstrumentSpecs: number };

export type JournalStorage = {
  loadInstrumentSpecs(): Promise<ConfirmedInstrumentSpec[]>;
  saveInstrumentSpec(spec: ConfirmedInstrumentSpec): Promise<ConfirmedInstrumentSpec[]>;
  restoreBackupData(trades: JournalTrade[], executions: TradeExecution[], specs: ConfirmedInstrumentSpec[]): Promise<BackupRestoreResult>;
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
  mergeRemoteExecutions(executions: RemoteExecution[]): Promise<RemoteMergeResult>;
  rebasePendingTrade(tradeId: string, workspaceId: string, accountId: string, instrumentId: string, serverVersion: number): Promise<void>;
  resolveRemoteTrade(trade: RemoteJournalTrade): Promise<void>;
};