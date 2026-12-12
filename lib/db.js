import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
export const db = new DatabaseSync(process.env.IA_DB || new URL('../data/ia.sqlite', import.meta.url).pathname);
db.exec(`
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pw TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS assignments(
  id TEXT PRIMARY KEY, teacher_key TEXT NOT NULL, topic TEXT, level TEXT, board TEXT, language TEXT,
  status TEXT NOT NULL, error TEXT, lesson TEXT, created_at INTEGER NOT NULL, progress TEXT);
CREATE TABLE IF NOT EXISTS jobs(aid TEXT, stage TEXT, status TEXT, attempts INTEGER, error TEXT, updated INTEGER, PRIMARY KEY(aid, stage));
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS sims(aid TEXT, sim_id TEXT, html TEXT, model TEXT, PRIMARY KEY(aid, sim_id));
CREATE TABLE IF NOT EXISTS sim_versions(aid TEXT, sim_id TEXT, v INTEGER, html TEXT, note TEXT, ts INTEGER, PRIMARY KEY(aid, sim_id, v));
CREATE TABLE IF NOT EXISTS resources(aid TEXT, qid TEXT, data TEXT, PRIMARY KEY(aid, qid));
-- Practice questions for one topic and one concept, kept so a second lesson on the same topic does
-- not pay a model call for a bank it already has. Keyed by topic, level, language and concept name,
-- never by assignment: the point is to share across builds.
CREATE TABLE IF NOT EXISTS bank_cache(k TEXT PRIMARY KEY, topic TEXT, concept TEXT, questions TEXT, model TEXT, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, aid TEXT NOT NULL, student TEXT NOT NULL, ts INTEGER NOT NULL,
  type TEXT NOT NULL, block TEXT, data TEXT);
CREATE INDEX IF NOT EXISTS ev_aid ON events(aid, student);
`);
try { db.exec('ALTER TABLE assignments ADD COLUMN owner_id TEXT'); } catch {}
try { db.exec('ALTER TABLE assignments ADD COLUMN title TEXT'); } catch {}
try { db.exec('ALTER TABLE assignments ADD COLUMN archived INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE assignments ADD COLUMN error_detail TEXT'); } catch {}
// When the current build actually started. A retry must not inherit the original row's age, or the
// status poll fails a build that is running fine.
try { db.exec('ALTER TABLE assignments ADD COLUMN gen_started_at INTEGER'); } catch {}
try { db.exec('ALTER TABLE jobs ADD COLUMN started_at INTEGER'); } catch {}
try { db.exec('ALTER TABLE jobs ADD COLUMN finished_at INTEGER'); } catch {}
try { db.exec('ALTER TABLE sims ADD COLUMN verified INTEGER'); } catch {}
try { db.exec('ALTER TABLE sims ADD COLUMN rounds INTEGER'); } catch {}
try { db.exec('ALTER TABLE sims ADD COLUMN vnote TEXT'); } catch {}
// The verdict a teacher's browser sent back about this exact sim, and the hash it was about.
try { db.exec('ALTER TABLE sims ADD COLUMN verdict TEXT'); } catch {}
try { db.exec('ALTER TABLE sims ADD COLUMN verdict_hash TEXT'); } catch {}
try { db.exec('ALTER TABLE sims ADD COLUMN verdict_at INTEGER'); } catch {}
export const newId = (n = 5) => randomBytes(n).toString('hex');
