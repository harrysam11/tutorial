# SamFXBook integrations

Integrations are optional. The journal, analytics, calendar CSV import and rules-based coach continue to work without external credentials.

## Economic calendar

- Import a CSV directly in the app. Supported columns include `date` or `time`, `event` or `title`, and optional `currency`, `country`, `impact`, `actual`, `estimate` and `previous`. Include `Z` or an explicit UTC offset in CSV timestamps; ambiguous timezone-free CSV times are rejected. FMP timestamps are interpreted as UTC as documented by FMP.
- CSV events are cached on the current device with AsyncStorage. They are not uploaded to Supabase, included in trade sync, or added to encrypted journal backups.
- An optional FMP adapter fetches up to 90 days through the `economic-calendar` Edge Function. It returns event times in UTC and limits responses to 5,000 rows.
- Configure `FMP_API_KEY` as a Supabase Edge Function secret to enable the provider. FMP documents the endpoint at https://site.financialmodelingprep.com/developer/docs/stable/economics-calendar. Its free plan documentation does not clearly guarantee this endpoint for every account; provider entitlement errors are surfaced without exposing the key. The app never calls FMP directly from the browser.
- Trade/event correlation uses only recorded `closedAt` timestamps, a ±60 minute window and currency text in the symbol. It is descriptive context, not evidence of causation. Events with no currency mapping are omitted.

## Telegram

- The `telegram-notify` Edge Function supports an owner-only status check and a test message. It does not yet send automatic trade alerts or daily summaries.
- Configure `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` as Supabase Edge Function secrets. Do not put either value in Vite/Expo variables, source control, browser storage, or a client settings screen.
- The function verifies the signed-in user, workspace ownership and MFA assurance when the account has an enrolled factor. The test message contains no journal data.
- Telegram Bot API: https://core.telegram.org/bots/api. Bot tokens are credentials and must be kept secret.

## External AI coach

- The built-in rules-based coach remains the default and works offline.
- The optional external coach sends only the question typed into the panel. It does not automatically send trades, notes, screenshots, account balances or credentials.
- Configure `AI_GATEWAY_API_KEY` and `AI_GATEWAY_MODEL` as Supabase Edge Function secrets. The model identifier is deliberately an environment setting, not a code constant; choose any model identifier enabled for the Vercel AI Gateway account.
- The Edge Function limits prompts to 1,200 characters and responses to 450 tokens, and checks owner membership plus MFA assurance when applicable. Provider calls may incur charges. Configure a provider budget before enabling it.
- Vercel AI Gateway supports multiple providers and model IDs; see https://vercel.com/docs/ai-gateway/models-and-providers and https://vercel.com/docs/ai-gateway.

## Market data and MAE/MFE

- Historical OHLC CSV replay/backtesting is available locally.
- Automatic MAE/MFE enrichment from imported candles is intentionally not enabled yet. The current trade schema does not have a verified execution-entry timestamp for all legacy/imported trades, and a generic XAUUSD/CFD feed would not necessarily match the user's broker's prices. Manually entered MAE/MFE remains clearly labelled as observed values.
- No broker, MT4 or MT5 integration is included.

## Secret setup and deployment

Supabase Edge Function secrets are configured outside source control. Use the Supabase Dashboard's Edge Function Secrets page or the Supabase CLI `supabase secrets set` workflow; never commit a populated `.env` file. See https://supabase.com/docs/guides/functions/secrets.

Required variable names (values intentionally absent):

```dotenv
FMP_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
AI_GATEWAY_API_KEY=
AI_GATEWAY_MODEL=
```

No production secrets are set by this repository change. Each external integration remains disabled until its required secret(s) are configured. FMP, Telegram and AI provider usage is subject to each provider's current plan, rate limits and terms.
