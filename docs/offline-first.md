# Offline-first behavior

## Local data ownership

The device is the immediate write target. Journal writes must complete in the local database before the UI reports success.

- Android: Expo SQLite database `samfxbook-local.db`, with WAL enabled.
- Web: IndexedDB database `samfxbook-local`.
- Web app shell: service worker caches the root application shell and same-origin static assets after the first successful online visit.
- The app never requires Supabase to create, read, or edit local journal entries.

## Durable outbox

Every local trade upsert and its outbox event are written in the same database transaction. The outbox event is idempotently keyed by the trade ID. A later sync worker will upload queued changes and only remove/acknowledge them after the server confirms persistence. Failed requests leave the queue untouched for retry.

The current implementation creates and reads the durable queue but deliberately does not send it anywhere until Supabase schema, authentication, RLS, idempotency, and conflict rules are implemented.

## Conflict policy (required before cloud sync)

- Every entity will have a stable ID, owner/workspace scope, version, and updated timestamp.
- Server writes must be idempotent.
- Concurrent edits must create a visible conflict or use an explicit field-level merge policy; never silently last-write-wins for journal facts.
- Immutable execution/fill records are corrected with adjustment records, not overwritten.
- Sync cursor and acknowledged outbox events are persisted locally.

## Web limitations and user responsibility

The web app must be opened online once so the browser can install the service worker and cache the app shell. Thereafter, offline launch depends on browser support and the user not clearing site data. Browser private/incognito sessions and clearing site data can remove the local journal; users must export/backup data and enable cloud sync when available. Browser storage can be evicted by the browser under storage pressure.

## Recovery and backup

Local storage is not a substitute for backups. Before cloud sync ships, implement an encrypted export/import format and recovery tests. Supabase sync must never delete local data merely because the user signs out or the network is unavailable.
