# SamFXBook integrations

All external providers are optional and individually controlled by the user. The local journal, analytics, CSV economic calendar, chart replay/backtesting and built-in rules-based coach continue working without any provider account or API key.

## Bring your own provider credentials

SamFXBook does not require the project owner to configure shared provider keys. Each user supplies their own credentials in the relevant integration panel:

- FMP: the user's FMP API key, used for an explicit calendar fetch.
- Telegram: the user's Telegram bot token and destination chat ID.
- External AI: the user's Vercel AI Gateway API key and model ID.

FMP and AI credentials remain request-scoped and are not persisted. Telegram is different because saved connections are needed for repeat sends and future opt-in scheduling: the bot token is stored as an encrypted Supabase Vault secret, while the ordinary connection table stores only its secret UUID, workspace/user ownership and destination chat ID. Vault's encrypted secret value is never exposed through a client table or returned to the app. Only the authenticated Edge Function can call the restricted service-role RPCs that read or mutate the secret. Replacing a token creates a new Vault secret and deletes the previous one; deleting the connection removes both metadata and the Vault secret.

The Telegram token is decrypted only within the server function immediately before sending to Telegram. It is not stored in browser/local app storage, journal backups, source control, ordinary database columns or logs. The destination chat ID is connection metadata and is not a credential. Telegram's own service receives the bot token in its API URL when a message is sent; Telegram's terms and logging practices apply.

## Economic calendar

- Import a CSV directly in the app. Supported columns include `date` or `time`, `event` or `title`, and optional `currency`, `country`, `impact`, `actual`, `estimate` and `previous`. Include `Z` or an explicit UTC offset in CSV timestamps; ambiguous timezone-free CSV times are rejected.
- CSV events are cached on the current device with AsyncStorage. They are not uploaded to Supabase, included in trade sync, or added to encrypted journal backups.
- For live events, enter your own FMP API key and explicitly fetch the next 30 days. The Edge Function bounds the date range to 90 days, caps results at 5,000 and keeps the key server-side for that request only.
- FMP's economic calendar endpoint and account entitlements are subject to FMP's current plan, rate limits and terms: https://site.financialmodelingprep.com/developer/docs/stable/economics-calendar.
- Trade/event correlation uses only recorded `closedAt` timestamps, a ±60 minute window and currency text in the symbol. It is descriptive context, not evidence of causation.

## Telegram

- Each user connects their own BotFather-issued bot token and destination chat ID.
- The bot token is stored encrypted in Supabase Vault, not in an ordinary table. Only server-side Edge Function code can read it through service-role-only RPCs.
- The connection can be checked, replaced or deleted from the app. The bot token is never returned to the client.
- The test action sends a static connection test with no journal data.
- The journal summary action sends aggregate counts only: total, closed, open, directional wins, losses and breakeven. It does not send trade identifiers, prices, notes, screenshots, account balances or monetary P&L.
- Scheduled summaries are available as an explicit opt-in: daily or weekly, with an IANA timezone and local send time. Schedules are off by default, can be paused or soft-deleted, and are automatically paused when the Telegram connection is deleted.
- The scheduler calculates counts from canonical server-side journal records. It sends only aggregate total/closed/open and directional outcome counts; no trade notes, identifiers, prices, screenshots, balances or monetary P&L are sent.
- A signed timestamped request with a one-use nonce invokes the worker. The pg_net queue contains only the HMAC signature and public publishable key—not the service-role key or Telegram bot token. The worker reads the bot token from Vault and sends directly to Telegram.
- Each schedule has at-most-once-per-local-date delivery records. If a worker crashes after sending but before recording the response, the delivery is marked unknown rather than automatically retried, avoiding duplicate messages. Failed and unknown outcomes are visible in delivery history.
- Telegram Bot API documentation: https://core.telegram.org/bots/api.

## External AI coach

- The built-in rules-based coach remains the default and works offline.
- Enter your own Vercel AI Gateway API key and model ID. Model selection is user-provided and not hardcoded.
- The external coach sends only the typed question and selected model; no journal trades, notes, screenshots, balances or credentials are included in the prompt.
- Prompts are limited to 1,200 characters and responses to 450 tokens. Provider calls may incur charges. Set a provider budget and review provider retention terms before use.
- Vercel AI Gateway model/provider docs: https://vercel.com/docs/ai-gateway/models-and-providers and https://vercel.com/docs/ai-gateway.

## Market data and MAE/MFE

- Historical OHLC CSV replay/backtesting is available locally.
- User-confirmed MAE/MFE enrichment is available from local chart CSVs. Entry/exit timestamps must align with complete candle boundaries; gaps and timezone-ambiguous timestamps are rejected. Results are previewed before replacing manual MFE/MAE fields, and remain estimates because OHLC bars do not reveal intrabar price order.
- No broker, MT4 or MT5 integration is included.

## Operational requirements

- No FMP, Telegram or AI provider API keys need to be installed in the SamFXBook Supabase project for these user-supplied-key flows.
- Supabase Vault uses the project's managed encryption key, separate from the encrypted secret values stored in Postgres. The app does not receive that key.
- Supabase still requires its normal project URL and publishable/anon key for authenticated app access; these are not provider credentials.
- A provider key is optional and user-specific. If omitted, that integration remains unavailable while the rest of SamFXBook works normally.
