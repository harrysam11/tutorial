# Offline-first, editing, sync, and backup

## Local ownership

Android uses SQLite through Expo SQLite. Web uses IndexedDB. The web app shell and same-origin assets are cached by a service worker after the first successful online visit. Local journal reads/writes do not require Supabase; a save is confirmed only after the local transaction completes.

## Editing and deletion

Edits update the local trade and replace its queued upsert transactionally. Deletion removes the local row and its local execution records, then replaces earlier queued events with tombstones. The parent tombstone is uploaded through the authenticated idempotent RPC after the trade has an explicit cloud mapping. The server keeps the parent trade tombstone for sync/version handling and removes child execution rows transactionally. Only exact events acknowledged by the server are removed from the outbox.

Execution upserts lock the parent trade row and reject stale events when the parent is missing or already tombstoned. This serializes execution upserts against parent deletion so an old device cannot recreate child rows after deletion.

## Cloud sync

Cloud sync requires sign-in, a selected workspace, and explicit workspace/account/instrument mapping for each trade. The local outbox is drained automatically when a workspace is active and connectivity is available: web reacts to the browser online event, and Android retries while the app is active and when it returns to the foreground. A low-frequency retry handles transient connection failures. Manual sync remains available. Automatic sync never bypasses explicit mapping or server acknowledgements. Account base currency, instrument asset class and quote currency are user-declared; contract multipliers, FX rates, pip/tick values and fees are never inferred. Push uses immutable event UUIDs and optimistic server versions. Pull is workspace-scoped through RLS. Remote data is not allowed to overwrite a local trade while that trade has pending outbox events.

Version conflicts have explicit **Keep local & retry** and **Use server copy** actions. Keeping local rebases against the latest server version and uses a fresh event ID; it cannot silently overwrite a server deletion. Using the server copy requires a second confirmation and discards pending local events for that trade. Unsupported remote records remain blocked rather than being coerced into incomplete local records. Multiple workspace memberships can be selected in the account panel.

## Encrypted backup

Backup v3 uses AES-256-GCM authenticated encryption and PBKDF2-HMAC-SHA256 with 600,000 iterations. Each export uses a fresh 128-bit salt and 96-bit nonce from the platform secure random generator. Authenticated additional data binds ciphertext to the SamFXBook format/version. Passphrases are never stored or sent. V3 includes journal trades, execution records and instrument specifications, validates execution parent references, and retains compatibility with v1/v2 backups. Restore validates the envelope and each record before merging. Imported records are queued for future sync and still require explicit cloud mapping. A lost passphrase cannot be recovered.

## Browser data safety

Web must be opened online once to install the service worker. Private browsing, storage eviction, clearing site data, or uninstalling browser data can remove local records. Export encrypted backups regularly and before clearing browser data. Android app uninstall can likewise remove local SQLite data.

The service worker caches only same-origin app navigation and static assets. It excludes authenticated requests, Supabase auth/database/functions/storage/realtime endpoints and /api/ routes. During an upgrade it deletes only old caches whose names begin with samfxbook-, preserving unrelated caches on the same origin. Vercel adds nosniff, a restrictive referrer policy, frame denial, disabled camera/microphone/location permissions, and HSTS response headers. These headers are not a substitute for a Content Security Policy; CSP remains deferred until the exported Expo bundle's script/style requirements are verified.

## Local database encryption boundary

The encrypted backup protects exported backup content. The current SQLite and IndexedDB working databases are **not** separately encrypted at rest by this implementation; they rely on operating-system/browser profile protections. Use a device screen lock, do not use shared browser profiles, and keep encrypted backups. Do not store highly sensitive financial records on shared or unmanaged devices until database-level encryption and key lifecycle are implemented and verified.

The planned native route is Expo SQLite with SQLCipher enabled in a custom Android build and a random database key stored by Expo SecureStore/Android Keystore. SQLCipher availability must be checked with PRAGMA cipher_version; a missing cipher must fail closed, not silently fall back to plaintext. Existing plaintext SQLite data must be migrated into a new encrypted database, validated (including trades, executions, mappings, instrument specs and outbox), and only then removed. A simple filename/config change is not a migration.

Web requires a separate browser-compatible encryption design. SQLCipher is not supported by Expo SQLite on web. A passphrase-derived WebCrypto key and authenticated record/database encryption need an explicit unlock, recovery and migration design; a key stored alongside ciphertext in IndexedDB must not be described as protection against same-origin script compromise.

## Automated offline adapter coverage

The client restore test suite exercises the web IndexedDB and native SQLite storage adapters across module restarts: local trade edits and execution rows remain available, repeated trade edits collapse to the latest queued upsert, network failures leave outbox events untouched, acknowledged events are removed, and parent deletion preserves a tombstone while removing local child executions. These tests use fake-indexeddb and an in-memory SQLite database in CI; they validate adapter persistence/queue semantics, not browser storage eviction, a physical Android device, or actual radio/network transitions.

## Release tests still needed

The automated suite covers deterministic logic but does not replace platform-level testing. Before calling the app release-ready, verify offline creation/edit/delete and reconnect on Android SQLite and browser IndexedDB; interrupted/retried sync and tombstone handling; authenticated cross-user/workspace isolation; encrypted backup/restore including wrong passphrase, tampering and ID collisions; and native encrypted-database migration on a physical Android build. Working-database encryption remains a release blocker for any claim that local journal data is encrypted at rest.
