import { createHash } from 'node:crypto';
import { db } from './db.js';
import { alert } from './log.js';

const URL_ = process.env.IA_NEON_URL || '';
const HOST = URL_ ? (URL_.match(/@([^/?]+)/) || [])[1] : '';
const TABLES = ['users', 'sessions', 'assignments', 'sims', 'sim_versions', 'resources', 'events', 'meta', 'rooms', 'challenges', 'collab', 'jobs'];
const BATCH_CHARS = 1500000;
export const enabled = !!(URL_ && HOST);
const state = { lastSyncAt: 0, lastOkAt: 0, lastErrorAt: 0, lastError: '', failures: 0, lastWrites: 0, lastDeletes: 0, rows: 0, pingOk: null, pingMs: null, pingAt: 0 };
export const status = () => ({ enabled, ...state });

const known = new Map();
let saving = null;
let ddlDone = false;
const sha = (s) => createHash('sha1').update(s).digest('hex');
const tick = () => new Promise((r) => setImmediate(r));
const q = (n) => '"' + String(n).replace(/"/g, '""') + '"';
const SCHEMA = process.env.IA_NEON_SCHEMA || 'public';
const T = (t) => q(SCHEMA) + '.' + q(t);

async function sql(body, ms = 20000) {
  const r = await fetch(`https://${HOST}/sql`, { method: 'POST', headers: { 'Neon-Connection-String': URL_, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const j = await r.json();
  if (!r.ok) throw new Error(String(j.message || 'neon ' + r.status).slice(0, 200));
  return j;
}
const rowsOf = (j) => j.rows || [];

function shape(t) {
  const info = db.prepare(`PRAGMA table_info(${t})`).all();
  const cols = info.map((c) => ({ name: c.name, type: /INT/i.test(c.type) ? 'bigint' : 'text', pk: c.pk }));
  const pk = cols.filter((c) => info.find((i) => i.name === c.name).pk > 0).sort((a, b) => info.find((i) => i.name === a.name).pk - info.find((i) => i.name === b.name).pk);
  return { cols, pk };
}

async function ensureTables() {
  if (ddlDone) return;
  await sql({ query: `CREATE SCHEMA IF NOT EXISTS ${q(SCHEMA)}` });
  const queries = TABLES.map((t) => {
    const { cols, pk } = shape(t);
    return { query: `CREATE TABLE IF NOT EXISTS ${T(t)}(${cols.map((c) => `${q(c.name)} ${c.type}`).join(',')}, _h text${pk.length ? `, PRIMARY KEY(${pk.map((c) => q(c.name)).join(',')})` : ''})` };
  });
  await sql({ queries });
  for (const t of TABLES) {
    const { cols } = shape(t);
    const have = rowsOf(await sql({ query: 'SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2', params: [SCHEMA, t] })).map((r) => r.column_name);
    const add = cols.filter((c) => !have.includes(c.name));
    if (add.length) await sql({ queries: add.map((c) => ({ query: `ALTER TABLE ${T(t)} ADD COLUMN ${q(c.name)} ${c.type}` })) });
  }
  ddlDone = true;
}

const keyOf = (pk, row) => pk.map((c) => String(row[c.name])).join('\u0001');

async function syncTable(t) {
  const { cols, pk } = shape(t);
  if (!pk.length) return { writes: 0, deletes: 0, rows: 0 };
  const local = db.prepare(`SELECT * FROM ${t}`).all();
  if (!known.has(t)) {
    const m = new Map();
    const j = await sql({ query: `SELECT ${pk.map((c) => q(c.name) + '::text AS ' + q(c.name)).join(',')}, _h FROM ${T(t)}` });
    for (const r of rowsOf(j)) m.set(keyOf(pk, r), r._h);
    known.set(t, m);
  }
  const rem = known.get(t);
  if (!local.length && rem.size && (t === 'users' || t === 'assignments')) { known.delete(t); throw new Error(`refusing to sync: local ${t} is empty but Neon has ${rem.size} rows`); }
  const lk = new Set(local.map((r) => keyOf(pk, r)));
  const delCount = [...rem.keys()].filter((k) => !lk.has(k)).length;
  if (rem.size > 20 && delCount > rem.size / 2 && process.env.IA_NEON_ALLOW_SHRINK !== '1') { known.delete(t); throw new Error(`refusing to delete ${delCount} of ${rem.size} rows from ${t}`); }
  const seen = new Set(); const up = [];
  for (const row of local) {
    const k = keyOf(pk, row); seen.add(k);
    const h = sha(JSON.stringify(cols.map((c) => row[c.name])));
    if (rem.get(k) !== h) up.push({ k, h, row });
  }
  const del = [...rem.keys()].filter((k) => !seen.has(k));
  const names = cols.map((c) => q(c.name)).join(',');
  const set = cols.filter((c) => !pk.includes(c)).map((c) => `${q(c.name)}=EXCLUDED.${q(c.name)}`).concat(['_h=EXCLUDED._h']).join(',');
  const stmt = `INSERT INTO ${T(t)}(${names},_h) SELECT ${names},_h FROM json_populate_recordset(null::${T(t)}, $1::json) ON CONFLICT(${pk.map((c) => q(c.name)).join(',')}) DO UPDATE SET ${set}`;
  let batch = []; let size = 0; const batches = [];
  for (const u of up) {
    const s = JSON.stringify({ ...u.row, _h: u.h });
    if (batch.length && size + s.length > BATCH_CHARS) { batches.push(batch); batch = []; size = 0; }
    batch.push(u); size += s.length;
  }
  if (batch.length) batches.push(batch);
  for (const b of batches) {
    await sql({ queries: [{ query: stmt, params: [JSON.stringify(b.map((u) => ({ ...u.row, _h: u.h })))] }] }, 60000);
    for (const u of b) rem.set(u.k, u.h);
    await tick();
  }
  for (let i = 0; i < del.length; i += 200) {
    const part = del.slice(i, i + 200);
    await sql({ queries: part.map((k) => { const vals = k.split('\u0001'); return { query: `DELETE FROM ${T(t)} WHERE ${pk.map((c, n) => `${q(c.name)}::text=$${n + 1}`).join(' AND ')}`, params: vals }; }) });
    for (const k of part) rem.delete(k);
  }
  return { writes: up.length, deletes: del.length, rows: local.length };
}

async function doSync() {
  await ensureTables();
  let writes = 0; let deletes = 0; let rows = 0;
  for (const t of TABLES) { const r = await syncTable(t); writes += r.writes; deletes += r.deletes; rows += r.rows; }
  state.lastOkAt = Date.now(); state.lastWrites = writes; state.lastDeletes = deletes; state.rows = rows;
  // A successful sync means the mirror is healthy again, so the failure counter starts over.
  // Without this, one transient network error sat on the counter for the life of the process and
  // healthz showed a "fetch failed" hours after the mirror had recovered.
  if (state.failures) { state.failures = 0; state.lastError = ''; }
  return writes + deletes;
}

export function sync() {
  if (!enabled) return Promise.resolve(0);
  if (saving) return saving;
  state.lastSyncAt = Date.now();
  saving = doSync().catch((e) => {
    state.failures++; state.lastErrorAt = Date.now(); state.lastError = String(e.message).slice(0, 200);
    known.clear();
    console.error(JSON.stringify({ level: 'error', msg: 'neon sync failed', error: state.lastError, failures: state.failures }));
    if (state.failures >= 3 && state.failures % 3 === 0) alert('neon', `mirroring to Neon has failed ${state.failures} times: ${state.lastError}`);
    throw e;
  }).finally(() => { saving = null; });
  return saving;
}

export async function ping() {
  if (!enabled) return null;
  const t0 = Date.now();
  try { await sql({ query: 'SELECT 1 AS ok' }, 4000); state.pingOk = true; } catch (e) { state.pingOk = false; state.lastError = String(e.message).slice(0, 200); }
  state.pingMs = Date.now() - t0; state.pingAt = Date.now();
  return state.pingOk;
}

export async function parity() {
  if (!enabled) return null;
  await ensureTables();
  const out = {};
  for (const t of TABLES) {
    const { cols, pk } = shape(t);
    if (!pk.length) continue;
    const local = new Map(db.prepare(`SELECT * FROM ${t}`).all().map((r) => [keyOf(pk, r), sha(JSON.stringify(cols.map((c) => r[c.name])))]));
    const j = await sql({ query: `SELECT ${pk.map((c) => q(c.name) + '::text AS ' + q(c.name)).join(',')}, _h FROM ${T(t)}` });
    const rem = new Map(rowsOf(j).map((r) => [keyOf(pk, r), r._h]));
    let missing = 0; let differ = 0; let extra = 0;
    for (const [k, h] of local) { if (!rem.has(k)) missing++; else if (rem.get(k) !== h) differ++; }
    for (const k of rem.keys()) if (!local.has(k)) extra++;
    out[t] = { local: local.size, remote: rem.size, missing, differ, extra };
  }
  const bad = Object.values(out).some((v) => v.missing || v.differ || v.extra);
  return { inSync: !bad, tables: out };
}

export async function restore() {
  if (!enabled) return false;
  const have = db.prepare('SELECT COUNT(*) n FROM assignments').get().n + db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (have) return false;
  const data = {};
  let total = 0;
  for (const t of TABLES) {
    const { cols } = shape(t);
    const j = await sql({ query: `SELECT ${cols.map((c) => q(c.name)).join(',')} FROM ${T(t)}` }, 60000);
    data[t] = rowsOf(j); total += data[t].length;
  }
  if (!total) return false;
  db.exec('BEGIN');
  try {
    for (const t of TABLES) {
      const { cols } = shape(t);
      const ins = db.prepare(`INSERT OR REPLACE INTO ${t}(${cols.map((c) => c.name).join(',')}) VALUES(${cols.map(() => '?').join(',')})`);
      for (const row of data[t]) ins.run(...cols.map((c) => (row[c.name] === undefined ? null : c.type === 'bigint' && row[c.name] !== null ? Number(row[c.name]) : row[c.name])));
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return true;
}

export function start(ms = 30000) {
  if (!enabled) return;
  setInterval(() => { sync().catch(() => {}); }, ms).unref();
  sync().catch(() => {});
}
