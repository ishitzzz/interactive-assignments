import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { db } from './db.js';

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'ia:snapshot';
const TABLES = ['users', 'sessions', 'assignments', 'sims', 'sim_versions', 'resources', 'events', 'meta', 'rooms', 'challenges', 'collab'];
export const enabled = !!(URL_ && TOKEN);
let lastHash = '';

async function cmd(args) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(args) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

function dump() {
  const out = {};
  for (const t of TABLES) out[t] = db.prepare(`SELECT * FROM ${t}`).all();
  return JSON.stringify(out);
}

export async function restore() {
  if (!enabled) return false;
  const have = db.prepare('SELECT COUNT(*) n FROM assignments').get().n + db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (have) return false;
  const v = await cmd(['GET', KEY]);
  if (!v) return false;
  const data = JSON.parse(gunzipSync(Buffer.from(v, 'base64')).toString());
  db.exec('BEGIN');
  try {
    for (const t of TABLES) {
      for (const row of data[t] || []) {
        const cols = Object.keys(row);
        db.prepare(`INSERT OR REPLACE INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`).run(...cols.map(c => row[c]));
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  lastHash = createHash('sha1').update(dump()).digest('hex');
  return true;
}

export async function save() {
  if (!enabled) return false;
  const d = dump();
  const h = createHash('sha1').update(d).digest('hex');
  if (h === lastHash) return false;
  const z = gzipSync(d).toString('base64');
  if (z.length > 900000) { console.error('[persist] snapshot too large', z.length); return false; }
  await cmd(['SET', KEY, z]);
  lastHash = h;
  return true;
}

export function start(ms = 30000) {
  if (!enabled) return;
  setInterval(() => { save().catch(e => console.error('[persist]', e.message)); }, ms).unref();
  const flush = () => { save().finally(() => process.exit(0)); };
  process.once('SIGTERM', flush);
}
