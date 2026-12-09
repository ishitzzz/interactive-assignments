import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { db, newId } from '../lib/db.js';
import { generateLesson, generateBank, buildSim, wrapSim, editSim, improveBlock } from '../lib/generate.js';
import { findResources } from '../lib/resources.js';
import { verifyKeys, review, questionsOf } from '../lib/keycheck.js';
import { canCheck, checkSim } from '../lib/simcheck.js';
import { llmLog, gateway } from '../lib/llm.js';
import { seedDemo } from '../lib/seed.js';
import * as persist from '../lib/persist.js';
import { clientIp, overLimit } from '../lib/limits.js';
import { summarize } from '../lib/results.js';
import * as tokens from '../lib/token.js';
import { migrate, SCHEMA_V } from '../lib/migrate.js';
import { flushRooms, closeDeadGroupStreams, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from '../lib/room.js';
import { groupView } from '../lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from '../lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from '../lib/auth.js';
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log } from '../lib/shared.js';

export default async function (req, res, u, p) {
  let m;
  if (req.method === 'POST' && p === '/api/dev/seed' && process.env.IA_SEED && !req.headers['x-forwarded-for']) { const r = seedDemo(); const local = /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || ''); return json(res, 200, r ? (local ? { id: r.id, key: r.key, email: r.email, password: r.password } : { id: r.id }) : { error: 'no fixture' }); }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/collab$/))) {
    const b = req.method === 'POST' ? await body(req) : {};
    const a = authA(req, m[1], req.method === 'POST' ? b.key : u.searchParams.get('key')); if (!a) return json(res, 403, { error: 'wrong key' });
    let c = getCollab(m[1]);
    if (req.method === 'POST') {
      if ((b.groups !== undefined || b.auto) && b.rev !== undefined && Number(b.rev) !== (c.rev || 0)) return json(res, 409, { error: 'Another session changed the groups. The page was refreshed with the latest, so make your change again.' });
      if (b.uninvite !== undefined) { const r = uninviteName(m[1], b.uninvite, studentNames(m[1])); if (r.error) return json(res, 400, r); c = r; }
      if (b.invite !== undefined) { const r = inviteName(m[1], b.invite); if (r.error) return json(res, 400, r); c = r; }
      if (b.groups !== undefined) { const r = setGroups(m[1], b.groups); if (r.error) return json(res, 400, r); c = r; }
      if (b.auto) { const r = autoGroups(m[1], [...new Set([...studentNames(m[1]), ...(c.invited || [])])], b.auto.n); if (r.error) return json(res, 400, r); c = r; }
      c = setFlags(m[1], b);
      if (b.groups !== undefined || b.auto) closeDeadGroupStreams(m[1], new Set(c.groups.map((g) => g.id)));
    }
    const opened = studentNames(m[1]); const have = new Set(opened.map((x) => x.toLowerCase())); const extra = [...(c.invited || []), ...c.groups.flatMap((g) => g.members)].filter((x, i, a) => !have.has(x.toLowerCase()) && a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
    return json(res, 200, { ...c, students: [...opened, ...extra].sort(), opened, rooms: c.groups.map((g) => { const rid = findGroupRoom(m[1], g.id); const st = rid && getRoom(rid); return { gid: g.id, room: rid, online: st ? onlineNames(st) : [], muted: st?.group?.muted || {}, removed: st?.group?.removed || {} }; }) });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/collab\/mod$/))) {
    const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const c = getCollab(m[1]); const g = c.groups.find((x) => x.id === b.gid); const name = cleanName(b.name);
    if (!g || !g.members.includes(name)) return json(res, 400, { error: 'not in that group' });
    const rid = findGroupRoom(m[1], g.id); const st = rid && getRoom(rid); if (!st) return json(res, 404, { error: 'group has not started' });
    st.group.muted ??= {}; st.group.removed ??= {};
    if (b.action === 'mute') st.group.muted[name] = true; else if (b.action === 'unmute') delete st.group.muted[name];
    else if (b.action === 'remove') { st.group.removed[name] = true; delete st.members[name]; } else if (b.action === 'restore') delete st.group.removed[name];
    else return json(res, 400, { error: 'bad action' });
    log(m[1], name, 'teacher_' + b.action, null, { room: st.id, group_id: g.id }); persistRoom(st); broadcast(st);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'GET' && (m = p.match(/^\/api\/assignments\/(\w+)\/group$/))) {
    const g = groupOf(m[1], cleanStudent(u.searchParams.get('name')));
    return json(res, 200, { group: g ? { name: g.name, members: g.members, voice: g.voice, video: g.video } : null });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/group-room$/))) {
    const b = await body(req); const name = cleanStudent(b.name); const a = getA(m[1]);
    if (!name || !a || a.status !== 'ready') return json(res, 400, { error: 'name required / assignment not ready' });
    const g = groupOf(m[1], name); if (!g) return json(res, 403, { error: 'You are not in a group for this assignment.' });
    let rid = findGroupRoom(m[1], g.id); let st = rid ? getRoom(rid) : null;
    if (!st) st = createGroupRoom(m[1], g);
    if (!joinRoom(st, name)) return json(res, 403, { error: 'This group cannot take you right now.' });
    log(m[1], name, 'member_joined', null, { room: st.id, group_id: g.id });
    return json(res, 200, { room: st.id });
  }
  return false;
}
