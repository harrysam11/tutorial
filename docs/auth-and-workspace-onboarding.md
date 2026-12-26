# Cloud authentication and workspace onboarding

## Client configuration

Copy `apps/client/.env.example` to `apps/client/.env` for local development and supply:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy anon JWT key)

These are public client configuration values. Never use an `sb_secret_*` or `service_role` key in a mobile/web build, repository, or Expo public environment variable. The app refuses secret-style keys and does not include a privileged server credential.

The client uses Supabase Auth password sign-in, persisted sessions (browser localStorage on web; AsyncStorage on Android), automatic token refresh and PKCE on web. The optional cloud panel does not block the local journal.

## User provisioning

The app intentionally exposes sign-in only; it does not offer public sign-up. Provision users through the Supabase Auth dashboard/invitation process after reviewing the intended access policy. The project's public-signup setting has not been independently verified in the dashboard and must be checked before production launch.

## Workspace onboarding

After sign-in, the client queries the signed-in user's visible workspace memberships and restores the previously selected workspace for that user on the device. Users can select among visible workspace memberships or create another personal workspace through `public.create_personal_workspace(workspace_name)`. The database function uses SECURITY INVOKER and authenticated user identity to create a workspace and owner membership row.

## Account and instrument setup

For each local trade, the user can create/reuse a manual trading account and instrument by explicitly declaring:
- Account name and base currency.
- Instrument asset class and quote currency.

The client does not infer contract multipliers, lot sizes, pip/tick values or FX rates. Instruments use a manual-only calculation adapter until verified specifications are configured. Existing account/instrument UUIDs can also be entered explicitly.

## Current limits

- Cloud push and pull are implemented, but no real authenticated user or two-workspace integration test has been run as part of this change.
- Conflict counts are shown; a full record comparison and user-controlled resolution UI is still required.
- The simplified legacy trade model does not yet cover all fees, partial fills, full execution history, notes/strategies, or close timestamps.
- Password reset, MFA, invite UX, role management and account deletion are not implemented.
- Local journal remains available while signed out/offline. Supabase session persistence does not make trade data sync automatically; the user must explicitly map records and initiate sync.
