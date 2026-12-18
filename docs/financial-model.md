# Financial calculation contract

## Current implemented adapter

The first adapter is deliberately narrow: **linear-price instruments**. It supports products where value changes proportionally with price, quantity, and an explicitly supplied contract multiplier. Examples may include shares, spot units, and linear contracts, but only when the instrument's actual contract specification is supplied.

Formula:

`gross P&L = (exit price - entry price) × quantity × contract multiplier × direction × quote-to-account FX rate`

- `direction` is +1 for long and -1 for short.
- Entry, exit, quantity, multiplier, and FX rate must be positive decimal strings.
- Fees and other costs are non-negative and, in this initial API, are assumed to already be denominated in the account currency.
- Net P&L = gross P&L - total costs.
- Calculations use decimal arithmetic; database persistence must use PostgreSQL NUMERIC.

## Not implemented by this adapter

Do not use this calculation for inverse crypto contracts, options, bonds, swaps, products with nonlinear payoffs, or any instrument whose payoff cannot be represented by the linear formula. Forex, metals, futures, and CFDs must use verified broker/instrument contract metadata; never assume a universal lot size or multiplier.

## Next adapters

Add separate, fixture-backed adapters for:
1. FX and metals with explicit contract size, pip/tick value, quote currency, and broker specification.
2. Futures with exchange contract multiplier and tick size/value.
3. Options with premium/contract multiplier and lifecycle events.
4. Inverse and quanto crypto contracts.
5. Multi-currency account conversion with timestamped FX source and provenance.

Every adapter must include long/short, partial close, fees, rounding, currency conversion, and invalid-input tests before it is exposed in the UI.
