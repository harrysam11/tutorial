# SamFXBook security posture

## Current controls

- The mobile/web client uses only a Supabase publishable/legacy anon key; service-role credentials must never be shipped to a client.
- Cloud access is optional. The journal stores data locally and sync requires an authenticated session and an explicitly selected workspace.
- Public application tables have row-level security policies based on workspace membership and role.
- Trade and execution sync RPCs are SECURITY INVOKER, use an empty function search path, and are executable by authenticated users only.
- The internal workspace-role predicate is the only private helper exposed for authenticated policy evaluation. Trigger helper functions are not directly executable by application roles.
- Migration `20261221040000_public_api_privilege_hardening.sql` revokes anonymous table/sequence/function grants and private helper execution. It is applied to the disposable integration project but **not yet applied to production**.
- Encrypted backups use AES-256-GCM with PBKDF2-HMAC-SHA256 (600,000 iterations) and authenticated metadata.

## Production project status (read-only inspection)

The production project has only the first four migrations recorded; the privilege-hardening migration above is not applied. Read-only catalog inspection found all 10 public application tables have RLS enabled, but **9 of 10 still grant table privileges to `anon`**. Two private trigger helpers (`bump_trade_version` and `set_updated_at`) are also executable by `anon`. No anonymous policies exist on the instruments table, no public functions are executable by `anon`, and `private.has_workspace_role` remains restricted to authenticated users. RLS therefore remains the row-level barrier, but the least-privilege grant hardening is incomplete. The production project has not been changed.

The existing privilege-hardening migration is ready in the repository. Applying it to production is a separate, approval-gated operation; until then, production security verification is not a pass.

## Verified in the disposable integration-test project

The privilege-hardening migration was applied to SamFXBook-Integration-Test in Mumbai. The post-migration SQL inspection confirmed:

- 10 public application tables, all with RLS enabled.
- 0 public tables granting any table privilege to anon.\n- 0 public sequences granting privileges to anon.\n- 0 private helper functions executable by anon.
- 0 public functions executable by anon.
- 36 public RLS policies.
- Private trigger helpers not executable by authenticated; private.has_workspace_role remains executable by authenticated for RLS evaluation.
- Supabase security issue checks returned no findings and the security advisor returned no lints.

This earlier project-level inspection was a privilege/RLS configuration check, not an authenticated two-user test. Subsequent CI now performs the missing local Auth-issued JWT and two-workspace integration checks described below; neither test establishes hosted production parity or replaces device-level E2E testing.

## Automated disposable-database verification (2026-12-24)

CI now starts a fresh local Supabase stack, applies all ten committed migrations, resets the database from those migrations, and runs both `supabase/tests/security_privileges.sql` and `supabase/tests/workspace_isolation_sync.sql`. The workspace fixture creates Auth user rows, switches to the `authenticated` database role, sets `request.jwt.claim.sub`, and verifies cross-workspace read isolation, viewer write/sync denial, owner sync, creator workspace creation/visibility, event idempotency, stale-version conflicts, and cross-workspace account/instrument rejection. The fixture rolls back all data.

CI also runs `supabase/tests/auth_http_sync.mjs` against the local Auth and Data APIs. It creates disposable users through the Auth admin endpoint, signs in through the password grant to obtain real locally issued access tokens, and uses those tokens to exercise workspace creation, owner membership, viewer read/write restrictions, cross-workspace isolation, trade sync, idempotent retries, stale-version conflicts, and cross-workspace account/instrument rejection over HTTP. This verifies Auth-issued JWT handling at the API boundary; it is not a real browser or Android app-device E2E test.

## Known limitations and release gates

- SQLite/IndexedDB journal data is not encrypted at rest by the application. Device encryption, OS account security and physical-device protection remain important.
- Browser storage is accessible to same-origin JavaScript; a successful XSS could expose browser-held session material. A strict CSP and an HttpOnly-cookie backend are not currently implemented.
- Android Supabase sessions now use Expo SecureStore, which encrypts values with the Android Keystore system. Existing AsyncStorage sessions migrate only after the protected write succeeds, and storage unavailability fails closed. This requires a rebuilt Android binary and physical-device verification. Web sessions remain in browser localStorage and are exposed to same-origin JavaScript.
- Password recovery, MFA, invitation UX, role-management UX and account deletion flows are not implemented.
- The disposable SQL fixture and HTTP Auth test verify two-workspace read isolation, viewer write/sync denial, creator onboarding, owner trade sync, idempotency, optimistic version conflicts, and cross-workspace account/instrument rejection. Still required: app-level browser/Android tests for execution rows, sync receipts, tombstoned trades, offline reconnect, and conflict-resolution flows.
- Apply the existing privilege-hardening migration to production only after explicit approval, then rerun the SQL assertions and verify 0 anonymous table/sequence grants and 0 anonymous private-helper execution.\n- A clean local Supabase bootstrap and both SQL assertion suites now pass in CI on 2026-12-24. Compare the resulting schema/policies/RPCs against the hosted production catalog before any production migration approval.
- No production migration was applied as part of this hardening pass. Do not treat a clean advisor report as proof of end-to-end security.

## Database assertion

Run supabase/tests/security_privileges.sql against a disposable/staging project after applying migrations. It raises an exception if anonymous access grants or RLS configuration drift from the expected posture.
## Dependency and CI patch status (2026-12-25)

- The client SDK declaration is updated to Expo SDK 58 patch `~58.1.5` and Supabase JS `2.121.0`; React Native remains on the SDK 58-compatible `0.88.2` line.
- CI now uses Node.js `24.24.0`, `actions/checkout@v5`, `actions/setup-node@v5`, and Supabase CLI `3.8.0`. Node.js 24.24.0 is the December 9, 2026 Node security release; Supabase CLI 3.8.0 is the December 22, 2026 stable CLI release.
- The latest fully green CI run on the patched branch reported **0 npm audit findings** and passed npm ci, TypeScript, Vitest, backup/restore validation, Rust tests, Expo web/Android exports, Expo Doctor (20/20), fresh local Supabase migration bootstrap, Auth-issued JWT HTTP integration, RLS privilege assertions and workspace-isolation/sync tests.
- A committed npm lockfile now pins the resolved workspace dependency graph; CI installs with `npm ci` and retains read-only repository permissions.
- The SheetJS dependency still uses a direct CDN tarball URL rather than a registry version. Its resolved integrity is recorded in package-lock.json, but provenance and update policy remain a supply-chain exception to review.

## Security claims that are not yet justified

- Do not claim the local working database is encrypted at rest: web IndexedDB and Android SQLite remain plaintext at the application layer.
- Do not claim protection from same-origin XSS: browser-held session material is accessible to same-origin JavaScript and CSP / HttpOnly-cookie session architecture has not been implemented.
- Android auth sessions use Expo SecureStore backed by Android Keystore APIs. Do not claim every device provides hardware-backed key isolation; that depends on the device's Keystore implementation. Web session storage remains accessible to same-origin JavaScript.
- Do not claim production database hardening is complete: the production Supabase project still needs the separately approved privilege migration and post-migration assertions.
- No automated dependency audit can prove that a particular deployed environment is patched. Verify the actual Node runtime, hosted Supabase configuration and signed Android build at release time.
