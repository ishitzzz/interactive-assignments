# 2. Move to Postgres when a real pilot starts

Status: proposed. Needs a decision from the owner.

Context. Audit change 2b. The snapshot design in 0001 has no transactions across tables, one writer, and a hard storage limit.

Options.
- Supabase free Postgres: no card needed, but a project is paused after 7 days without activity, and a paused project needs a manual restore. The uptime ping (GitHub Actions every 10 minutes) would hit the app, not the database, so it must also run a cheap query to keep the project awake.
- Neon free Postgres: scales to zero but wakes on the first query, no manual restore. Free storage is small.
- Stay on 0001 until the first pilot class (about 30 students).

Decision needed. Pick a provider, or defer. The work is about 2 to 3 days: schema for users, assignments, jobs, events, rooms; a migration from the snapshot; replace the synchronous `db.prepare` calls (about 150) with an async adapter.

Not started.
