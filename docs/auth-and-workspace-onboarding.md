# Cloud authentication and workspace onboarding

## Client configuration

Copy `apps/client/.env.example` to `apps/client/.env` for local development and supply:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy anon JWT key)

These are public client configuration values. Never use an `sb_secret_*` or `service_role` key in a mobile/web build, repository, or Expo public environment variable. The app refuses secret-style keys and does not include a privileged server credential.

The client uses Supabase Auth password sign-in, persisted sessions (browser localStorage on web; AsyncStorage on Android), automatic token refresh and PKCE on web. Sign-out clears the Supabase session. The optional cloud panel does not block the local journal.

## User provisioning

The app intentionally exposes sign-in only; it does not offer public sign-up. Provision users through the Supabase Auth dashboard/invitation process after reviewing the intended access policy. The project has not been represented as having public signups disabled unless that dashboard setting is explicitly verified.

## Workspace onboarding

After a user signs in, the panel calls `public.create_personal_workspace(workspace_name)`. The database function uses SECURITY INVOKER and authenticated user identity; it creates a workspace and an owner membership row. Workspace IDs are displayed for confirmation in this initial onboarding panel.

## Current limits

- This is authentication and workspace creation only. It does not yet connect journal records to cloud sync.
- The local journal model remains the older symbol/entry/exit/quantity shape. No automatic conversion to the deployed account/instrument/execution model is performed.
- No account or instrument seed data is created automatically.
- Workspace ID persistence/selection across devices is not implemented yet.
- Password reset, MFA, invite UX, role management and account deletion are not implemented.
- No real authenticated user or two-workspace integration test has been run as part of this change.
- Local journal remains available while signed out/offline. Supabase session persistence does not make trade data sync automatically.
