import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { db, newId } from '../lib/db.js';
import { generateLesson, generateBank, buildSim, wrapSim, editSim, improveBlock } from '../lib/generate.js';
import { findResources } from '../lib/resources.js';
import { verifyKeys, review, questionsOf } from '../lib/keycheck.js';
import { canCheck, checkSim } from '../lib/simcheck.js';
import { topicDrift, topicChip } from '../lib/topic.js';
import { llmLog, gateway } from '../lib/llm.js';
import { seedDemo } from '../lib/seed.js';
import * as persist from '../lib/persist.js';
import { clientIp, overLimit } from '../lib/limits.js';
import { summarize } from '../lib/results.js';
import * as tokens from '../lib/token.js';
import { migrate, SCHEMA_V } from '../lib/migrate.js';
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from '../lib/room.js';
import { groupView } from '../lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from '../lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from '../lib/auth.js';
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log } from '../lib/shared.js';
import { buildTiming } from '../lib/stagetimes.js';

export default async function (req, res, u, p) {
  let m;
  if (req.method === 'POST' && (p === '/api/signup' || p === '/api/login')) {
    const b = await body(req);
    const ip = clientIp(req);
    if (throttled(p + '|' + String(b.email || '').toLowerCase() + '|' + ip)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes.' });
    if (p === '/api/signup') {
      if (overLimit('signup|' + ip, 5, 3600000) || overLimit('signup|all', 60, 3600000)) return json(res, 429, { error: 'Too many new accounts from here. Try again later.' });
      if (process.env.IA_SIGNUP_CODE && String(b.code || '') !== process.env.IA_SIGNUP_CODE) return json(res, 403, { error: 'Sign-up needs an invite code. Ask the person who shared this site.' });
    }
    try {
      const pw = String(b.password || '');
      const uid = p === '/api/signup' ? signup(b.email, b.name, pw.slice(0, 200), pw.length >= 8 ? await hashPwAsync(pw) : undefined) : await loginAsync(b.email, pw);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': cookieFor(startSession(uid), req.headers['x-forwarded-proto'] === 'https') });
      return res.end(JSON.stringify({ ok: true }));
    } catch (e) { return json(res, 400, { error: e.message }); }
  }
  if (req.method === 'POST' && p === '/api/logout') { endSession(req); res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': clearCookie }); return res.end('{}'); }
  if (p === '/api/me') { const me = userFrom(req); return json(res, me ? 200 : 401, me || { error: 'not logged in' }); }
  if (p === '/api/my/assignments') {
    const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
    const arch = u.searchParams.get('archived') === '1' ? 1 : 0;
    const rows = db.prepare("SELECT id,topic,level,board,status,created_at,lesson,archived,error,error_detail FROM assignments WHERE owner_id=? AND status!='cancelled' AND archived=? ORDER BY created_at DESC").all(me.id, arch);
    return json(res, 200, rows.map((r) => {
      let st = { n: 0, c: 0 }; let L = null; if (r.lesson) { try { st = statsFor(r); } catch {} try { L = JSON.parse(r.lesson); } catch {} }
      const la = db.prepare("SELECT MAX(ts) t FROM events WHERE aid=? AND student NOT IN ('Teacher','Helper')").get(r.id);
      // One deterministic check per row, no model call: does the lesson still
      // teach what its title says? A mismatch gets a chip, the lesson still serves.
      let topicFlag = '', topicChipLabel = ''; if (L) { try { const d = topicDrift(L, L.title || r.topic); if (d.drift) { topicFlag = d.message; topicChipLabel = topicChip(L); } } catch {} }
      const bt = buildTiming(db, r.id);
      const bj = db.prepare("SELECT status FROM jobs WHERE aid=? AND stage='bank'").get(r.id);
      const qFailed = !!(bj && bj.status === 'failed');
      const sj = db.prepare("SELECT status FROM jobs WHERE aid=? AND stage='sims'").get(r.id);
      const simFailed = !!(sj && sj.status === 'failed');
      // A sim can be built and still not work. The stage succeeds, the sim exists, and its own check
      // fails every round: that is a different fact from "no sim was built", and the row has to say
      // which one it is. Since the check stopped being a gate, a failed check no longer means the
      // student is spared it, so the teacher is the one who has to know.
      const sc = db.prepare("SELECT COUNT(*) n FROM sims WHERE aid=? AND verified=0 AND rounds>0").get(r.id);
      const simCheckFailed = !!(sc && sc.n > 0);
      // Freeform is the slow, unreliable lane. A row that used it says so, so the teacher knows which
      // lesson's simulation was written from scratch rather than filled into a tested shape.
      const ff = db.prepare("SELECT COUNT(*) n FROM sims WHERE aid=? AND vnote LIKE 'freeform%'").get(r.id);
      const simFreeform = !!(ff && ff.n > 0);
      return { questions_failed: qFailed, sim_failed: simFailed, sim_check_failed: simCheckFailed, sim_freeform: simFreeform, build: { link_ms: bt.link_ms, total_ms: bt.total_ms, stages: bt.stages.map((x) => ({ stage: x.stage, ms: x.ms })) }, last_active: la && la.t ? Number(la.t) : null, id: r.id, title: L ? (L.title || r.topic) : r.topic, topic: r.topic, level: r.level, status: r.status, created_at: r.created_at, students: st.n, completed: st.c, archived: !!r.archived, topic_flag: topicFlag, topic_chip: topicChipLabel, error: r.error || '', error_detail: r.error_detail || '' };
    }));
  }
  return false;
}
