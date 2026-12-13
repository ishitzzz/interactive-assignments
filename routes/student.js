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
import { simUnavailableHtml } from '../lib/simstate.js';
import * as tokens from '../lib/token.js';
import { migrate, SCHEMA_V } from '../lib/migrate.js';
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from '../lib/room.js';
import { groupView } from '../lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from '../lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from '../lib/auth.js';
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log, authRead, readKey } from '../lib/shared.js';

export default async function (req, res, u, p) {
  let m;
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/challenge$/))) {
    const b = await body(req); const a = getA(m[1]); if (!a || a.status !== 'ready') return json(res, 404, { error: 'not found' });
    const c = makeChallenge(m[1], Number(b.minutes), String(b.name || '')); return json(res, 200, { code: c.code, minutes: c.minutes });
  }
  if ((m = p.match(/^\/api\/challenge\/(\w+)$/))) { const lb = leaderboard(m[1]); if (!lb) return json(res, 404, { error: 'no such challenge' }); const a = getA(lb.aid); return json(res, 200, { ...lb, title: a?.topic || '' }); }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/status$/))) {
    const r = getA(m[1]); if (!r) return json(res, 404, { error: 'not found' });
    // Measured from when THIS build started, not when the assignment was first created: a retry on
    // an old assignment would otherwise be failed on its first status poll while it was working.
    // A stage that is still running and still reporting keeps the row alive, so the message and the
    // row cannot disagree: only a build with nothing running behind it is failed at eight minutes.
    const runningNow = db.prepare("SELECT max(updated) u FROM jobs WHERE aid=? AND status='running'").get(m[1]);
    const stageAlive = !!(runningNow && runningNow.u && Date.now() - Number(runningNow.u) < 120000);
    if (r.status === 'generating' && !stageAlive && Date.now() - Number(r.gen_started_at || r.created_at || 0) > 8 * 60000) { const why = 'This build ran past 8 minutes and stopped. Nothing you typed is lost, and Retry on the assignment will run it again.'; db.prepare("UPDATE assignments SET status='failed', error=? WHERE id=? AND status='generating'").run(why, m[1]); return json(res, 200, { status: 'failed', progress: r.progress, error: why }); }
    // What the build is doing, stage by stage, and which model is answering right now. The page shows
    // this instead of a spinner: a minute is fine to watch, a minute behind a spinner is not.
    const stages = db.prepare('SELECT stage, status, attempts, error, updated FROM jobs WHERE aid=?').all(m[1]);
    const sims = db.prepare('SELECT sim_id, verdict FROM sims WHERE aid=?').all(m[1]);
    const last = llmLog.length ? llmLog[llmLog.length - 1] : null;
    // Only say a model is answering now if a call finished in the last 90 seconds.
    const fresh = last && Date.now() - Number(last.at || 0) < 90000 ? last : null;
    return json(res, 200, {
      status: r.status, progress: r.progress, error: r.error,
      has_lesson: !!r.lesson, stages, sims,
      llm: fresh ? { model: fresh.model, ok: !!fresh.ok, ms: fresh.ms || 0, at: fresh.at || null } : null,
    });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)$/)) && req.method === 'GET') {
    const r = getA(m[1]); if (!r) return json(res, 404, { error: 'not ready' });
    // A build that stopped is failed here too, not only on the progress poll. A teacher opening the
    // lesson, or any page asking whether it is ready, used to get "not ready" forever while nothing
    // was running behind it: a lesson that hangs is worse than one that fails, because the teacher
    // waits and nothing tells them.
    if (r.status === 'generating') {
      const runningNow = db.prepare("SELECT max(updated) u FROM jobs WHERE aid=? AND status='running'").get(m[1]);
      const stageAlive = !!(runningNow && runningNow.u && Date.now() - Number(runningNow.u) < 120000);
      if (!stageAlive && Date.now() - Number(r.gen_started_at || r.created_at || 0) > 8 * 60000) {
        const why = 'This build ran past 8 minutes and stopped. Nothing you typed is lost, and Retry on the assignment will run it again.';
        db.prepare("UPDATE assignments SET status='failed', error=? WHERE id=? AND status='generating'").run(why, m[1]);
        return json(res, 409, { error: 'not ready', status: 'failed', error_message: why });
      }
    }
    // A failed build must not look like one that is still working. This endpoint said "not ready"
    // for both, so a teacher watching a lesson that had already stopped saw the same answer as one
    // still being written, and the reason it stopped was only on the progress poll.
    if (r.status === 'failed') return json(res, 409, { error: 'not ready', status: 'failed', error_message: r.error || 'This build stopped.' });
    if (r.status !== 'ready') return json(res, 404, { error: 'not ready', status: r.status });
    return json(res, 200, studentView(r));
  }
  if ((m = p.match(/^\/api\/sim\/(\w+)\/(\w+)$/))) {
    const s = db.prepare('SELECT html, verdict, verdict_hash FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]);
    if (!s) { res.writeHead(404); return res.end('no sim'); }
    // The sim is served. The check still runs and its verdict is still recorded against these exact
    // bytes, but it does not decide this: only a sim that has nothing to show (still being built, or
    // never built) gets the notice instead. A verdict of fail is information for us, not a veto.
    {
      const { SIM_PLACEHOLDER, SIM_UNAVAILABLE } = await import('../lib/simstate.js');
      if (!s.html || SIM_PLACEHOLDER.test(s.html) || SIM_UNAVAILABLE.test(s.html)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(simUnavailableHtml());
      }
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
    const lab = `<script>(function(){function f(){document.querySelectorAll('canvas,svg').forEach(function(e){if(e.getAttribute('role')||e.getAttribute('aria-label')||e.closest('button'))return;e.setAttribute('role','img');e.setAttribute('aria-label',(document.title||'Simulation')+': drawing that changes as you move the controls')})}f();addEventListener('load',f);try{new MutationObserver(f).observe(document.documentElement,{childList:true,subtree:true})}catch(x){}})()</script>`;
    const out = wrapSim(s.html);
    return res.end(/<\/body>/i.test(out) ? out.replace(/<\/body>/i, lab + '</body>') : out + lab);
  }
  if (req.method === 'POST' && p === '/api/event') {
    const b = await body(req);
    const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad event' });
    if (!['start', 'block_view', 'sim', 'simerror', 'hint', 'complete', 'remedial_read', 'resource_click', 'adapt'].includes(b.type)) return json(res, 400, { error: 'bad type' });
    log(b.aid, String(b.student).slice(0, 60), b.type, b.block, b.data);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/answer') {
    const b = await body(req);
    const r = getA(b.aid); if (!r || !b.student) return json(res, 400, { error: 'bad answer' });
    const q = JSON.parse(r.lesson).blocks.find((x) => x.type === 'question' && x.id === b.qid);
    const o = q?.options[b.option]; if (!o) return json(res, 400, { error: 'bad option' });
    // The room rides on the answer, the same as it does on every other event the student page sends.
    // Without it an answer is filed under no room at all, and the teacher's "worked together vs alone"
    // line then counts people who answered in a pair as if they had no room.
    log(b.aid, String(b.student).slice(0, 60), 'answer', q.id, { option: b.option, correct: !!o.correct, ms: b.ms, misconception: o.misconception || '', room: typeof b.room === 'string' ? b.room.slice(0, 64) : null });
    return json(res, 200, o.correct ? { correct: true, explanation: q.explanation } : { correct: false, remedial: o.remedial, resources: getRes(b.aid, q.id) });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/student-delete$/))) {
    const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const name = String(b.name || '').slice(0, 60); if (!name) return json(res, 400, { error: 'name needed' });
    const n = db.prepare('DELETE FROM events WHERE aid=? AND student=?').run(m[1], name).changes;
    let rooms = 0;
    for (const x of (flushRooms(), db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(m[1]))) {
      let st; try { st = JSON.parse(x.state); } catch { continue; }
      const ms = Object.keys(st.members || {});
      if (ms.length === 1 && ms[0] === name) rooms += db.prepare('DELETE FROM rooms WHERE id=?').run(x.id).changes;
      else if (ms.includes(name)) dropMember(x.id, name);
    }
    persist.save().catch((e) => console.error('[persist] flush after delete', e.message));
    return json(res, 200, { ok: true, removed: n, rooms });
  }
  if (req.method === 'GET' && (m = p.match(/^\/api\/assignments\/(\w+)\/events$/))) {
    const a = authA(req, m[1], u.searchParams.get('key')); if (!a) return json(res, 403, { error: 'wrong key' });
    const st = u.searchParams.get('student');
    const events = st
      ? db.prepare('SELECT id, student, ts, type, block, data FROM events WHERE aid=? AND student=? ORDER BY id').all(m[1], String(st).slice(0, 60))
      : db.prepare('SELECT id, student, ts, type, block, data FROM events WHERE aid=? ORDER BY id LIMIT 5000').all(m[1]);
    return json(res, 200, { events });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/events-delete$/))) {
    const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger).slice(0, 500); if (!ids.length) return json(res, 400, { error: 'ids needed' });
    let n = 0; for (const id of ids) n += db.prepare('DELETE FROM events WHERE aid=? AND id=?').run(m[1], id).changes;
    persist.save().catch((e) => console.error('[persist] flush after delete', e.message));
    return json(res, 200, { ok: true, removed: n });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/results$/))) {
    const r = authRead(req, m[1], u.searchParams.get('key')); if (!r) return json(res, 403, { error: 'wrong key' });
    // The owner gets the read-only address of this lesson, so a teacher link can be handed to
    // someone who is not signed in. Without it the only teacher link is the owner's own page, which
    // tells anyone else "this link is not valid".
    const readUrl = '/t/' + m[1] + '?key=' + readKey(r);
    const ev = db.prepare('SELECT * FROM events WHERE aid=? ORDER BY id').all(m[1]);
    const sims = db.prepare('SELECT sim_id, model FROM sims WHERE aid=?').all(m[1]);
    const races = [];
    for (const c of db.prepare('SELECT code, minutes, created_at FROM challenges WHERE aid=? ORDER BY created_at DESC').all(m[1])) {
      const lb = leaderboard(c.code);
      if (lb && lb.rows.length) races.push({ kind: 'link', code: c.code, minutes: c.minutes, rows: lb.rows.map((x) => ({ name: x.name, points: x.points, prog: x.prog || 0, total: x.total, seconds: x.seconds, done: x.done })) });
    }
    for (const x of (flushRooms(), db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(m[1]))) {
      let st; try { st = JSON.parse(x.state); } catch { continue; }
      const qz = st.quiz; if (!qz || !qz.players) continue;
      const rows = qz.players.map((n) => { const ans = Object.values((qz.by && qz.by[n]) || {}); return { name: n, points: ans.reduce((t, y) => t + (y.pts || 0), 0), prog: ans.length, total: qz.qs.length, seconds: Math.round(((qz.fin || Date.now()) - qz.t0) / 1000), done: !!qz.fin }; }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
      races.push({ kind: 'pair', minutes: qz.minutes, rows });
    }
    const roomRows = (flushRooms(), db.prepare('SELECT id, state FROM rooms WHERE aid=?').all(m[1]));
    const roomStates = []; const have = new Set();
    for (const x of roomRows) { try { const st = JSON.parse(x.state); roomStates.push(st); have.add(x.id); } catch {} }
    const out = summarize(JSON.parse(r.lesson), ev, roomStates);
    for (const x of out.rooms) x.replay = have.has(x.room);
    return json(res, 200, { ...out, topic: r.topic, level: r.level, sims, races, read_url: readUrl });
  }
  return false;
}
