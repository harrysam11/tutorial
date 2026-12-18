import type { TradeSide, TradeStatus } from "./types";

/** A broker/import/manual execution event. Once accepted, it is immutable. */
export interface Execution {
  id: string;
  tradeId: string;
  occurredAt: string;
  action: "open" | "close";
  side: TradeSide;
  quantity: string;
  price: string;
  feeAmount: string;
  feeCurrency: string;
  /** Conversion rate from feeCurrency into the account currency at execution time. */
  feeToAccountRate: string;
  externalExecutionId?: string;
  source: "manual" | "csv_import" | "broker_read_only";
  sourceRecordHash?: string;
}

export interface TradingAccount {
  id: string;
  workspaceId: string;
  name: string;
  baseCurrency: string;
  timezone: string;
  createdAt: string;
}

export interface Instrument {
  id: string;
  symbol: string;
  assetClass: "forex" | "metal" | "equity" | "future" | "option" | "crypto" | "index" | "other";
  quoteCurrency: string;
  calculationAdapter: string;
  /** Versioned, verified market/broker contract metadata. */
  specification: Record<string, string>;
  specificationVersion: number;
}

export interface TradeRecord {
  id: string;
  workspaceId: string;
  accountId: string;
  instrumentId: string;
  side: TradeSide;
  status: TradeStatus;
  openedAt: string;
  closedAt?: string;
  strategyId?: string;
  setupName?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TradeTag {
  tradeId: string;
  tagId: string;
}

export interface ImportBatch {
  id: string;
  accountId: string;
  sourceName: string;
  status: "pending" | "validated" | "committed" | "failed";
  fileHash: string;
  createdAt: string;
  committedAt?: string;
}

export interface ImportRowResult {
  rowNumber: number;
  status: "accepted" | "duplicate" | "rejected";
  externalId?: string;
  reason?: string;
}
