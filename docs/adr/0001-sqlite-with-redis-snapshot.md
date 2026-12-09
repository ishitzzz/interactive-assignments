# 1. SQLite on the app disk, mirrored to Upstash Redis

Status: accepted for the demo and pilot.

Context. The app runs on a free host whose disk is wiped on every deploy and restart. It needs a database that works offline and in tests.

Decision. SQLite (`node:sqlite`) is the working store. `lib/persist.js` copies every table to Upstash Redis in chunks (hash-dirty chunks only) and restores them at boot. A failed restore blocks saving, so an empty database never overwrites a good snapshot.

Consequences. Saves are best effort: a crash can lose up to one save interval of writes. One app instance only. Redis free tier has a storage limit, so events and rooms are the first to outgrow it.

Alternatives. Managed Postgres (see 0002). A persistent disk (paid on the current host).
