# 2. Move to Postgres when a real pilot starts

Status: accepted, in progress. Provider: Neon (chosen by the owner on 9 Dec).

Context. The snapshot design in 0001 has no transactions across tables, one writer, and a hard storage limit.

Decision. Neon free Postgres, in stages.
1. Mirror: `lib/neon.js` copies every SQLite table into Neon every 30 s. SQLite and Redis stay in use. Done.
2. Parity: `/api/neon-parity` compares a hash of every row. Cutover waits until it holds.
3. Cutover: `IA_NEON_PRIMARY=1` restores from Neon at boot, Redis stays as fallback.
4. Optional, not approved: replace live SQLite reads with Postgres queries (about 130 synchronous call sites).

Why not Supabase: a free project pauses after 7 days idle and needs a manual restore. Neon wakes on the first query.

Neon limits that matter: 100 compute hours per project per month, suspends after 5 minutes idle (cannot be turned off), 1 GB storage. If the compute hours run out, the database is suspended until the next month. Keeping it awake all day would use about 180 hours at the smallest size, so we do not. The 10-minute uptime job checks the app only; the database is pinged at most hourly. The mirror writes only when rows change.

Deferred: moving the teacher key out of the URL (audit F20). The owner said keep it for now and decide later.
