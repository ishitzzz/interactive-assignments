import { db, newId } from './db.js';

db.exec('CREATE TABLE IF NOT EXISTS collab(aid TEXT PRIMARY KEY, data TEXT NOT NULL)');

export const MAX_GROUP = 4;
const blank = () => ({ enabled: false, voice: false, video: false, groups: [] });

export function getCollab(aid) {
  const r = db.prepare('SELECT data FROM collab WHERE aid=?').get(aid);
  if (!r) return blank();
  try { return { ...blank(), ...JSON.parse(r.data) }; } catch { return blank(); }
}
const put = (aid, c) => db.prepare('INSERT OR REPLACE INTO collab(aid,data) VALUES(?,?)').run(aid, JSON.stringify(c));
const cleanN = (v) => String(v || '').replace(/<[^>]*>?/g, '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);

export function setFlags(aid, b) {
  const c = getCollab(aid);
  for (const k of ['enabled', 'voice', 'video']) if (typeof b[k] === 'boolean') c[k] = b[k];
  if (!c.enabled) { c.voice = false; c.video = false; }
  if (c.video && !c.voice) c.video = false;
  put(aid, c); return c;
}

export function setGroups(aid, groups) {
  const c = getCollab(aid);
  if (!Array.isArray(groups)) return { error: 'groups must be a list' };
  if (groups.length > 40) return { error: 'too many groups' };
  const seen = new Set(); const out = [];
  for (const g of groups) {
    const members = [...new Set((Array.isArray(g.members) ? g.members : []).map(cleanN).filter(Boolean))];
    if (members.length > MAX_GROUP) return { error: `A group can have at most ${MAX_GROUP} students` };
    for (const m of members) { if (seen.has(m.toLowerCase())) return { error: `${m} is in more than one group` }; seen.add(m.toLowerCase()); }
    const free = (x) => !out.some((o) => o.id === x.id);
    const gname = cleanN(g.name).toLowerCase();
    let old = (g.id && c.groups.find((x) => x.id === g.id && free(x))) || (gname && c.groups.find((x) => free(x) && cleanN(x.name).toLowerCase() === gname));
    if (!old) { let best = 0; for (const x of c.groups) { if (!free(x)) continue; const n = x.members.filter((m) => members.some((y) => y.toLowerCase() === m.toLowerCase())).length; if (n > best) { best = n; old = x; } } }
    out.push({ id: old ? old.id : newId(3), name: cleanN(g.name) || `Group ${out.length + 1}`, members });
  }
  c.groups = out; c.rev = (c.rev || 0) + 1; put(aid, c); return c;
}

export function inviteName(aid, name) {
  const c = getCollab(aid); const n = cleanN(name); if (!n) return { error: 'name needed' };
  c.invited = c.invited || [];
  if (!c.invited.some((x) => x.toLowerCase() === n.toLowerCase())) { if (c.invited.length >= 200) return { error: 'too many names' }; c.invited.push(n); }
  put(aid, c); return c;
}

export function uninviteName(aid, name, opened) {
  const c = getCollab(aid); const n = cleanN(name); if (!n) return { error: 'name needed' };
  if (opened.some((x) => x.toLowerCase() === n.toLowerCase())) return { error: n + ' has opened the lesson. Remove their results from the results page instead.' };
  const same = (x) => x.toLowerCase() === n.toLowerCase();
  c.invited = (c.invited || []).filter((x) => !same(x));
  c.groups = c.groups.map((g) => ({ ...g, members: g.members.filter((x) => !same(x)) }));
  c.rev = (c.rev || 0) + 1; put(aid, c); return c;
}

export function autoGroups(aid, names, n) {
  n = Math.max(2, Math.min(MAX_GROUP, Math.round(Number(n)) || 3));
  const list = [...new Set(names.map(cleanN).filter(Boolean))];
  const k = Math.max(1, Math.ceil(list.length / n)); const groups = Array.from({ length: k }, (_, i) => ({ name: `Group ${i + 1}`, members: [] }));
  list.forEach((nm, i) => groups[i % k].members.push(nm));
  return setGroups(aid, groups.filter((g) => g.members.length));
}

export function groupOf(aid, name) {
  const c = getCollab(aid); if (!c.enabled) return null;
  const g = c.groups.find((x) => x.members.some((m) => m.toLowerCase() === String(name).toLowerCase()));
  return g ? { ...g, voice: c.voice, video: c.video } : null;
}

export function canEnter(st, name) {
  if (!st.group) return true;
  const c = getCollab(st.aid); if (!c.enabled) return false;
  const g = c.groups.find((x) => x.id === st.group.id); if (!g) return false;
  if ((st.group.removed || {})[name]) return false;
  if (!g.members.includes(name)) return false;
  return Object.keys(st.members || {}).filter((m) => m !== name).length < MAX_GROUP;
}

export function groupView(st) {
  if (!st.group) return null;
  const c = getCollab(st.aid); const g = c.groups.find((x) => x.id === st.group.id);
  return { id: st.group.id, name: g?.name || st.group.name, enabled: c.enabled, voice: c.enabled && c.voice, video: c.enabled && c.voice && c.video, assigned: g?.members || [], muted: st.group.muted || {}, removed: st.group.removed || {}, prop: st.prop || {} };
}

export function findGroupRoom(aid, gid) {
  for (const x of db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(aid)) { try { const s = JSON.parse(x.state); if (s.group?.id === gid) return x.id; } catch {} }
  return null;
}

export function presentCount(st, online) {
  const o = online.get(st.id); return Math.max(1, Object.keys(st.members || {}).filter((n) => (o?.get(n) || 0) > 0).length);
}
