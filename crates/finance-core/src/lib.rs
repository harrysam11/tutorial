use rust_decimal::Decimal;
use std::str::FromStr;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Side { Long, Short }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinearTradeInput<'a> {
    pub side: Side,
    pub entry_price: &'a str,
    pub exit_price: &'a str,
    pub quantity: &'a str,
    pub contract_multiplier: &'a str,
    pub quote_to_account_rate: &'a str,
    pub entry_fees: &'a str,
    pub exit_fees: &'a str,
    pub other_costs: &'a str,
    pub quote_currency: &'a str,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TradePnl {
    pub gross_pnl: String,
    pub total_costs: String,
    pub net_pnl: String,
    pub quote_currency: String,
    pub quote_to_account_rate: String,
}

fn parse_positive(value: &str, field: &'static str) -> Result<Decimal, &'static str> {
    let parsed = Decimal::from_str(value).map_err(|_| field)?;
    if parsed <= Decimal::ZERO { return Err(field); }
    Ok(parsed)
}

fn parse_non_negative(value: &str, field: &'static str) -> Result<Decimal, &'static str> {
    let parsed = Decimal::from_str(value).map_err(|_| field)?;
    if parsed < Decimal::ZERO { return Err(field); }
    Ok(parsed)
}

/// Linear payoff only: (exit - entry) × quantity × multiplier × side × FX rate.
/// Verified instrument specifications and conversion are supplied by the caller.
pub fn calculate_linear_trade_pnl(input: &LinearTradeInput<'_>) -> Result<TradePnl, &'static str> {
    if input.quote_currency.len() != 3
        || !input.quote_currency.bytes().all(|byte| byte.is_ascii_uppercase()) {
        return Err("quote_currency");
    }
    let entry = parse_positive(input.entry_price, "entry_price")?;
    let exit = parse_positive(input.exit_price, "exit_price")?;
    let quantity = parse_positive(input.quantity, "quantity")?;
    let multiplier = parse_positive(input.contract_multiplier, "contract_multiplier")?;
    let conversion = parse_positive(input.quote_to_account_rate, "quote_to_account_rate")?;

    let delta = exit.checked_sub(entry).ok_or("arithmetic_overflow")?;
    let gross_abs = delta.checked_mul(quantity)
        .and_then(|v| v.checked_mul(multiplier))
        .and_then(|v| v.checked_mul(conversion))
        .ok_or("arithmetic_overflow")?;
    let gross = match input.side {
        Side::Long => gross_abs,
        Side::Short => Decimal::ZERO.checked_sub(gross_abs).ok_or("arithmetic_overflow")?,
    };

    let entry_fees = parse_non_negative(input.entry_fees, "entry_fees")?;
    let exit_fees = parse_non_negative(input.exit_fees, "exit_fees")?;
    let other_costs = parse_non_negative(input.other_costs, "other_costs")?;
    let costs = entry_fees.checked_add(exit_fees)
        .and_then(|v| v.checked_add(other_costs))
        .ok_or("arithmetic_overflow")?;
    let net = gross.checked_sub(costs).ok_or("arithmetic_overflow")?;

    Ok(TradePnl {
        gross_pnl: gross.normalize().to_string(),
        total_costs: costs.normalize().to_string(),
        net_pnl: net.normalize().to_string(),
        quote_currency: input.quote_currency.to_owned(),
        quote_to_account_rate: conversion.normalize().to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn base() -> LinearTradeInput<'static> {
        LinearTradeInput {
            side: Side::Long, entry_price: "100", exit_price: "110",
            quantity: "2", contract_multiplier: "1", quote_to_account_rate: "1",
            entry_fees: "1", exit_fees: "1", other_costs: "0", quote_currency: "USD",
        }
    }
    #[test]
    fn calculates_long_net_pnl() {
        let result = calculate_linear_trade_pnl(&base()).unwrap();
        assert_eq!(result.gross_pnl, "20");
        assert_eq!(result.total_costs, "2");
        assert_eq!(result.net_pnl, "18");
    }
    #[test]
    fn calculates_short_net_pnl() {
        let mut input = base();
        input.side = Side::Short; input.entry_price = "110"; input.exit_price = "100";
        let result = calculate_linear_trade_pnl(&input).unwrap();
        assert_eq!(result.gross_pnl, "20");
        assert_eq!(result.net_pnl, "18");
    }
    #[test]
    fn applies_explicit_currency_conversion() {
        let mut input = base(); input.quote_to_account_rate = "80";
        let result = calculate_linear_trade_pnl(&input).unwrap();
        assert_eq!(result.net_pnl, "1598");
    }
    #[test]
    fn rejects_zero_quantity() {
        let mut input = base(); input.quantity = "0";
        assert_eq!(calculate_linear_trade_pnl(&input), Err("quantity"));
    }
    #[test]
    fn rejects_negative_fees() {
        let mut input = base(); input.entry_fees = "-1";
        assert_eq!(calculate_linear_trade_pnl(&input), Err("entry_fees"));
    }
}
