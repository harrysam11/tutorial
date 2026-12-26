# Cloud authentication and workspace onboarding

## Client configuration

Copy `apps/client/.env.example` to `apps/client/.env` for local development and supply:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy anon JWT key)

These are public client configuration values. Never use an `sb_secret_*` or `service_role` key in a mobile/web build, repository, or Expo public environment variable. The app refuses secret-style keys and does not include a privileged server credential.

The client uses Supabase Auth password sign-in, persisted sessions (browser localStorage on web; Expo SecureStore backed by Android Keystore on Android, with one-way migration from legacy AsyncStorage only after a successful protected write), automatic token refresh and PKCE on web. The optional cloud panel does not block the local journal. Web localStorage remains accessible to same-origin JavaScript; this is not an HttpOnly-cookie architecture.

## User provisioning

The app intentionally exposes sign-in only; it does not offer public sign-up. Workspace owners and admins can invite new email accounts from the workspace member panel. Invitations use Supabase Auth Admin from a server-side Edge Function; no privileged key is shipped to the client. Existing confirmed accounts cannot yet be invited through this flow and must be provisioned through a separately verified process. The hosted project's public-signup setting still needs independent dashboard verification. Configure Supabase Auth Site URL and redirect allow-list to include the production SamFXBook domain before relying on recovery emails; ensure the email provider and templates are enabled. Password recovery email requests and authenticated password updates are now exposed in the client. Recovery delivery and redirect behavior still require a real inbox/browser verification.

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
- Password reset request and signed-in password update flows are implemented in the client; actual email delivery and redirect behavior remain unverified until tested with a real account. TOTP MFA enrollment/challenge/verification, new-account workspace invitations, role management, confirmed-member ownership transfer and guarded cloud account deletion are implemented. Owners alone can grant/revoke admin; admins can manage editor, analyst and viewer memberships. Account deletion is blocked until every owned workspace is transferred; verified-MFA accounts must satisfy AAL2. Deleting the cloud account removes workspace memberships and Auth sessions, preserves workspace/import audit records, and does not erase local journal data. Existing confirmed accounts cannot yet be invited through the current email invite flow.
- Local journal remains available while signed out/offline. Supabase session persistence does not make trade data sync automatically; the user must explicitly map records and initiate sync.
