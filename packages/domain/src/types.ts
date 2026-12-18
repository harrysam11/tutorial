export type TradeSide = "long" | "short";
export type TradeStatus = "open" | "closed" | "cancelled";

export interface LinearInstrumentSpec {
  /** Units represented by one quantity unit (e.g. shares, base units, or contract multiplier). */
  contractMultiplier: string;
  /** ISO 4217 currency in which the instrument is quoted. */
  quoteCurrency: string;
}

export interface ClosedLinearTradeInput {
  side: TradeSide;
  entryPrice: string;
  exitPrice: string;
  quantity: string;
  instrument: LinearInstrumentSpec;
  /** Quote-currency to account-currency conversion rate. Use "1" when currencies match. */
  quoteToAccountRate: string;
  entryFees?: string;
  exitFees?: string;
  otherCosts?: string;
}

export interface TradePnl {
  grossPnl: string;
  totalCosts: string;
  netPnl: string;
  quoteCurrency: string;
  accountCurrencyRate: string;
}

export interface DomainValidationIssue {
  field: string;
  message: string;
}