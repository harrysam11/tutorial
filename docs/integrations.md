# SamFXBook integrations

All external providers are optional and individually controlled by the user. The local journal, analytics, CSV economic calendar, chart replay/backtesting and built-in rules-based coach continue working without any provider account or API key.

## Bring your own provider credentials

SamFXBook does not require the project owner to configure shared provider keys. Each user enters their own credentials in the relevant integration panel:

- FMP: the user's FMP API key.
- Telegram: the user's Telegram bot token and destination chat ID.
- External AI: the user's Vercel AI Gateway API key and model ID.

Credentials are held only in the mounted panel's in-memory React state and included in the HTTPS request when the user explicitly invokes that provider. They are not written to AsyncStorage, local databases, Supabase tables, encrypted journal backups, source control, or server environment variables. They are not retained by SamFXBook after the panel is unmounted or the app is reloaded. Users must re-enter them in a new session. Provider credentials are sent to the relevant provider through the Edge Function; the provider's own terms and logging practices apply. Do not use a key you are not comfortable submitting to that provider.

The Edge Functions validate the signed-in user, workspace membership and MFA assurance where applicable. They do not log request bodies. API keys are never returned in responses. Do not paste credentials into journal notes, screenshots or support messages. Revoke a key with its provider if you suspect it was exposed.

## Economic calendar

- Import a CSV directly in the app. Supported columns include `date` or `time`, `event` or `title`, and optional `currency`, `country`, `impact`, `actual`, `estimate` and `previous`. Include `Z` or an explicit UTC offset in CSV timestamps; ambiguous timezone-free CSV times are rejected.
- CSV events are cached on the current device with AsyncStorage. They are not uploaded to Supabase, included in trade sync, or added to encrypted journal backups.
- For live events, enter your own FMP API key and explicitly fetch the next 30 days. The Edge Function bounds the date range to 90 days, caps results at 5,000 and keeps the key server-side for that request only.
- FMP's economic calendar endpoint and account entitlements are subject to FMP's current plan, rate limits and terms: https://site.financialmodelingprep.com/developer/docs/stable/economics-calendar.
- Trade/event correlation uses only recorded `closedAt` timestamps, a ±60 minute window and currency text in the symbol. It is descriptive context, not evidence of causation.

## Telegram

- Enter your own BotFather-issued bot token and destination chat ID in the Telegram panel.
- The test action sends a static connection test with no journal data.
- The journal summary action sends aggregate counts only: total, closed, open, directional wins, losses and breakeven. It does not send trade identifiers, prices, notes, screenshots, account balances or monetary P&L.
- Delivery is user-triggered. Automatic background trade alerts and scheduled daily summaries are not enabled. Telegram Bot API documentation: https://core.telegram.org/bots/api.

## External AI coach

- The built-in rules-based coach remains the default and works offline.
- Enter your own Vercel AI Gateway API key and model ID. Model selection is user-provided and not hardcoded.
- The external coach sends only the typed question and selected model; no journal trades, notes, screenshots, balances or credentials are included in the prompt.
- Prompts are limited to 1,200 characters and responses to 450 tokens. Provider calls may incur charges. Set a provider budget and review provider retention terms before use.
- Vercel AI Gateway model/provider docs: https://vercel.com/docs/ai-gateway/models-and-providers and https://vercel.com/docs/ai-gateway.

## Market data and MAE/MFE

- Historical OHLC CSV replay/backtesting is available locally.
- Automatic MAE/MFE enrichment from imported candles is not enabled. The current trade schema does not establish a verified execution-entry timestamp for every legacy/imported trade, and a generic XAUUSD/CFD feed may not match a user's broker prices. Manually entered MAE/MFE remains labelled as an observed value.
- No broker, MT4 or MT5 integration is included.

## Operational requirements

- No FMP, Telegram or AI provider secrets need to be installed in the SamFXBook Supabase project for these user-supplied-key flows.
- Supabase still requires its normal project URL and publishable/anon key for authenticated app access; these are not provider credentials.
- A provider key is optional and user-specific. If omitted, that integration remains unavailable while the rest of SamFXBook works normally.
