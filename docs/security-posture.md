# SamFXBook security posture

## Current controls

- The mobile/web client uses only a Supabase publishable/legacy anon key; service-role credentials must never be shipped to a client.
- Cloud access is optional. The journal stores data locally and sync requires an authenticated session and an explicitly selected workspace.
- Public application tables have row-level security policies based on workspace membership and role.
- Trade and execution sync RPCs are SECURITY INVOKER, use an empty function search path, and are executable by authenticated users only.
- The internal workspace-role predicate is the only private helper exposed for authenticated policy evaluation. Trigger helper functions are not directly executable by application roles.
- Anonymous table, sequence and public-function grants are revoked by migration 20261221040000_public_api_privilege_hardening.sql. Default privileges are also restricted for objects created by the migration owner.
- Encrypted backups use AES-256-GCM with PBKDF2-HMAC-SHA256 (600,000 iterations) and authenticated metadata.

## Verified in the disposable integration-test project

The privilege-hardening migration was applied to SamFXBook-Integration-Test in Mumbai. The post-migration SQL inspection confirmed:

- 10 public application tables, all with RLS enabled.
- 0 public tables granting SELECT to anon.
- 0 public functions executable by anon.
- 36 public RLS policies.
- Private trigger helpers not executable by authenticated; private.has_workspace_role remains executable by authenticated for RLS evaluation.
- Supabase security issue checks returned no findings and the security advisor returned no lints.

This is a database privilege/RLS configuration check, not an authenticated two-user penetration test. The disposable project has no Auth users, memberships or trade data, so cross-user isolation and real JWT flows remain unverified.

## Known limitations and release gates

- SQLite/IndexedDB journal data is not encrypted at rest by the application. Device encryption, OS account security and physical-device protection remain important.
- Browser storage is accessible to same-origin JavaScript; a successful XSS could expose browser-held session material. A strict CSP and an HttpOnly-cookie backend are not currently implemented.
- Native Supabase session storage currently uses AsyncStorage; it is not a hardware-backed secure credential store.
- Password recovery, MFA, invitation UX, role-management UX and account deletion flows are not implemented.
- Authenticated two-user tests must verify that one workspace member cannot read or mutate another workspace's data, including execution rows, sync receipts and tombstoned trades.
- Clean migration bootstrap and the SQL assertion file must be run in a fresh disposable project before production migration approval.
- No production migration was applied as part of this hardening pass. Do not treat a clean advisor report as proof of end-to-end security.

## Database assertion

Run supabase/tests/security_privileges.sql against a disposable/staging project after applying migrations. It raises an exception if anonymous access grants or RLS configuration drift from the expected posture.
