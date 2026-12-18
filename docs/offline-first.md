# Offline-first, editing, and backup

## Local ownership
Android uses SQLite through Expo SQLite. Web uses IndexedDB. The web app shell and same-origin assets are cached by a service worker after the first successful online visit. Local journal reads/writes do not require Supabase; a save is confirmed only after the local transaction completes.

## Editing and deletion
Edits update the local trade and replace its queued upsert transactionally. Deletion removes the local row and replaces earlier queued events with a tombstone. Tombstones must be uploaded before a remote record can be considered deleted. Cloud deletion is not active yet.

## Encrypted backup
Backup v1 uses AES-256-GCM authenticated encryption and PBKDF2-HMAC-SHA256 with 600,000 iterations. Each export uses a fresh 128-bit salt and 96-bit nonce from the platform secure random generator. Authenticated additional data binds ciphertext to the SamFXBook format/version. Passphrases are never stored or sent. Restore validates the envelope and each trade, then merges transactionally: identical IDs/data are skipped; ID collisions with different data abort rather than overwrite local records. Imported records are queued for future sync. A lost passphrase cannot be recovered.

## Sync requirements
A durable outbox is stored beside local trades. It is queued only; no cloud transport is enabled. Future sync must use stable IDs, idempotency, server versions, tenant authorization, and conflict handling. Never silently apply last-write-wins to financial records.

## Browser data safety
Web must be opened online once to install the service worker. Private browsing, storage eviction, clearing site data, or uninstalling browser data can remove local records. Export encrypted backups regularly until cloud sync and recovery are available.


## Local database encryption boundary
The encrypted backup protects exported backup content. The current SQLite and IndexedDB working databases are not separately encrypted at rest by this implementation; they rely on operating-system/browser profile protections. Use a device screen lock, do not use shared browser profiles, and keep encrypted backups. Database-level encryption and key lifecycle are a separate hardening task before storing highly sensitive financial records on shared or unmanaged devices.
