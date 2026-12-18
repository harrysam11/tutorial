import Decimal from "decimal.js";
import type { ClosedLinearTradeInput, TradePnl } from "./types";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });

function positive(value: string, field: string): Decimal {
  let parsed: Decimal;
  try {
    parsed = new Decimal(value);
  } catch {
    throw new Error(`${field} must be a valid decimal string`);
  }
  if (!parsed.isFinite() || parsed.lte(0)) {
    throw new Error(`${field} must be greater than zero`);
  }
  return parsed;
}

function nonNegative(value: string | undefined, field: string): Decimal {
  if (value === undefined) return new Decimal(0);
  let parsed: Decimal;
  try {
    parsed = new Decimal(value);
  } catch {
    throw new Error(`${field} must be a valid decimal string`);
  }
  if (!parsed.isFinite() || parsed.isNegative()) {
    throw new Error(`${field} cannot be negative`);
  }
  return parsed;
}

/**
 * P&L for instruments whose value changes linearly with price:
 * (exit - entry) × quantity × contract multiplier × side × FX conversion.
 *
 * The caller must provide the correct instrument multiplier and a conversion
 * rate into the account currency. This function deliberately does not guess
 * lot sizes, pip values, tick values, or broker-specific contract rules.
 */
export function calculateLinearTradePnl(input: ClosedLinearTradeInput): TradePnl {
  const entry = positive(input.entryPrice, "entryPrice");
  const exit = positive(input.exitPrice, "exitPrice");
  const quantity = positive(input.quantity, "quantity");
  const multiplier = positive(input.instrument.contractMultiplier, "contractMultiplier");
  const conversion = positive(input.quoteToAccountRate, "quoteToAccountRate");

  if (!/^[A-Z]{3}$/.test(input.instrument.quoteCurrency)) {
    throw new Error("quoteCurrency must be a three-letter uppercase currency code");
  }

  const direction = input.side === "long" ? new Decimal(1) : new Decimal(-1);
  const gross = exit.minus(entry).mul(quantity).mul(multiplier).mul(direction).mul(conversion);
  const costs = nonNegative(input.entryFees, "entryFees")
    .plus(nonNegative(input.exitFees, "exitFees"))
    .plus(nonNegative(input.otherCosts, "otherCosts"));

  return {
    grossPnl: gross.toFixed(),
    totalCosts: costs.toFixed(),
    netPnl: gross.minus(costs).toFixed(),
    quoteCurrency: input.instrument.quoteCurrency,
    accountCurrencyRate: conversion.toFixed()
  };
}