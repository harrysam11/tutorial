# Offline-first, editing, sync, and backup

## Local ownership
Android uses SQLite through Expo SQLite. Web uses IndexedDB. The web app shell and same-origin assets are cached by a service worker after the first successful online visit. Local journal reads/writes do not require Supabase; a save is confirmed only after the local transaction completes.

## Editing and deletion
Edits update the local trade and replace its queued upsert transactionally. Deletion removes the local row and replaces earlier queued events with a tombstone. The tombstone is uploaded through the authenticated idempotent RPC after the trade has an explicit cloud mapping. Only the exact event acknowledged by the server is removed from the outbox.

## Cloud sync
Cloud sync is user-triggered and requires sign-in, a workspace, and explicit workspace/account/instrument mapping for each trade. Account base currency, instrument asset class and quote currency are user-declared; contract multipliers, FX rates, pip/tick values and fees are never inferred. Push uses immutable event UUIDs and optimistic server versions. Pull is workspace-scoped through RLS. Remote data is not allowed to overwrite a local trade while that trade has pending outbox events. Version conflicts and unsupported remote states remain unresolved and are reported; the current UI does not yet provide a full compare-and-resolve workflow.

## Encrypted backup
Backup v1 uses AES-256-GCM authenticated encryption and PBKDF2-HMAC-SHA256 with 600,000 iterations. Each export uses a fresh 128-bit salt and 96-bit nonce from the platform secure random generator. Authenticated additional data binds ciphertext to the SamFXBook format/version. Passphrases are never stored or sent. Restore validates the envelope and each trade, then merges transactionally: identical IDs/data are skipped; ID collisions with different data abort rather than overwrite local records. Imported records are queued for future sync and still require explicit cloud mapping. The current backup format exports journal trades; it does not replace a database-level backup of cloud workspace/account/instrument records. A lost passphrase cannot be recovered.

## Browser data safety
Web must be opened online once to install the service worker. Private browsing, storage eviction, clearing site data, or uninstalling browser data can remove local records. Export encrypted backups regularly and before clearing browser data. Android app uninstall can likewise remove local SQLite data.

## Local database encryption boundary
The encrypted backup protects exported backup content. The current SQLite and IndexedDB working databases are not separately encrypted at rest by this implementation; they rely on operating-system/browser profile protections. Use a device screen lock, do not use shared browser profiles, and keep encrypted backups. Database-level encryption and key lifecycle are a separate hardening task before storing highly sensitive financial records on shared or unmanaged devices.
