import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { db, newId } from '../lib/db.js';
import { generateLesson, pickLanguage, generateBank, buildSim, wrapSim, editSim, improveBlock, lessonLanguage, fitsLanguage, simBlockFor } from '../lib/generate.js';
import { fixSummaryLanguage, stringsFor } from '../lib/lang.js';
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
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from '../lib/room.js';
import { groupView } from '../lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from '../lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from '../lib/auth.js';
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log, authRead } from '../lib/shared.js';
import { buildTiming } from '../lib/stagetimes.js';
import { withInlineSvg } from '../lib/diagram.js';

export default async function (req, res, u, p) {
  let m;
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/key-review$/))) {
    if (req.method === 'GET') {
      if (!authRead(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
      const l = JSON.parse(getA(m[1]).lesson || '{"blocks":[]}');
      const qs = questionsOf(l);
      return json(res, 200, { checked: qs.filter((q) => q.keycheck).length, total: qs.length, disputed: qs.filter((q) => q.keycheck === 'disputed').map((q) => ({ id: q.id, stem: q.stem, options: q.options.map((o) => ({ text: o.text, correct: o.correct === true })), alt: q.keyalt })), simdisputed: qs.filter((q) => q.simcheck === 'disagrees').map((q) => ({ id: q.id, stem: q.stem, note: q.simcheckNote || '' })) });
    }
    const b = await body(req);
    if (!authA(req, m[1], b.key)) return json(res, 403, { error: 'wrong key' });
    if (!['keep', 'switch'].includes(b.action)) return json(res, 400, { error: 'bad action' });
    const l = JSON.parse(getA(m[1]).lesson);
    if (!review(l, String(b.qid), b.action)) return json(res, 404, { error: 'No such question or no alternative answer.' });
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    return json(res, 200, { ok: true });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/preview$/))) {
    const a = getA(m[1]); if (!a || !a.lesson) return json(res, 404, { error: 'no such lesson' });
    if (!authRead(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
    const l = JSON.parse(a.lesson);
    const lang = lessonLanguage(l);
    const names = Object.fromEntries(l.concepts.map((c) => [c.id, c.name]));
    const blocks = l.blocks.filter((b) => fitsLanguage(b, lang)).map((b, i) => {
      const bid = b.bid || b.id || 'b' + i;
      const base = { bid, type: b.type, concept: names[b.concept] || '' };
      if (b.type === 'question') return { ...base, stem: b.stem, hint: b.hint, explanation: b.explanation, options: (b.options || []).map((o) => ({ text: o.text, correct: !!o.correct, misconception: o.misconception || '' })) };
      if (b.type === 'sim') return { ...base, title: b.title, prompt: b.explore_prompt, sim: b.id };
      // A teacher previewing the lesson they are about to send must see the picture, drawn the same
      // way a student sees it: the block carries its own markup, so it goes through the same fill.
      if (b.type === 'image') { const ib = withInlineSvg(b); return { ...base, type: 'image', title: ib.title || ib.caption || '', caption: ib.caption || '', alt: ib.alt || '', svg: ib.svg || '', annotations: ib.annotations || [] }; }
      if (b.type === 'graph' || b.type === 'viz') return { ...base, title: b.title, caption: b.caption || b.explore_prompt || '' };
      return { ...base, heading: b.heading || b.title || '', body: b.body || b.text || '' };
    });
    return json(res, 200, { id: a.id, title: l.title, summary: fixSummaryLanguage(l.summary || '', lang), lang, strings: stringsFor(lang), level: a.level || '', topics: l.concepts.map((c) => c.name), blocks });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/jobs$/))) {
    if (!authRead(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
    const rows = db.prepare('SELECT stage, status, attempts, error, updated, started_at, finished_at FROM jobs WHERE aid=?').all(m[1])
      .map((r) => ({ ...r, ms: r.started_at && r.finished_at ? Number(r.finished_at) - Number(r.started_at) : null }));
    return json(res, 200, { stages: rows, timing: buildTiming(db, m[1]) });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/retry$/))) {
    const b = await body(req);
    if (!authA(req, m[1], b.key)) return json(res, 403, { error: 'wrong key' });
    const a = getA(m[1]);
    if (a.status !== 'ready' || !a.lesson) return json(res, 409, { error: 'Nothing to retry yet.' });
    if (throttled('retry|' + m[1], 10, 3600000)) return json(res, 429, { error: 'Too many retries this hour.' });
    if (runningJobs.has(m[1])) return json(res, 409, { error: 'A retry is already running.' });
    const failed = db.prepare("SELECT stage FROM jobs WHERE aid=? AND status IN ('failed','running')").all(m[1]).map((x) => x.stage).filter((x) => x !== 'lesson');
    if (b.stage === 'keys' && !failed.includes('keys')) failed.push('keys');
    // The teacher's Regenerate simulation button sits on a sim whose check never passed, and that sim
    // may be recorded as a finished job. Asking for the stage explicitly must still rebuild it.
    if (b.stage === 'sims' && !failed.includes('sims')) failed.push('sims');
    if (!failed.length) return json(res, 200, { ok: true, stages: [] });
    // Regenerate used to iterate the lesson's sim blocks. A sim that was refused is withdrawn from
    // the lesson, so there was no block to iterate: the stage finished in 12 ms, no model was asked,
    // and the page still said it was rebuilding. Put the block back from the topic first, so the
    // button does the work it claims, and if no shape fits say so instead of pretending.
    let note = '', lessonJson = a.lesson;
    if (b.stage === 'sims') {
      const l = JSON.parse(a.lesson);
      const existing = (l.blocks || []).find((x) => x && x.type === 'sim');
      // The brief is regenerated from the concept every time, not only when the block is missing: a
      // brief written by an older router can ask for buttons on a crossing concept, and that block
      // would be refused for the rest of its life. The concept decides the shape, so the brief is
      // rebuilt from the concept.
      const fresh = simBlockFor(l);
      if (fresh) {
        if (existing) { existing.goal = fresh.goal; existing.spec = fresh.spec; existing.explore_prompt = fresh.explore_prompt; existing.title = existing.title || fresh.title; }
        else l.blocks.push(fresh);
        lessonJson = JSON.stringify(l);
        db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(lessonJson, m[1]);
      } else if (!existing) note = 'No shape fits this lesson, so there is no simulation to rebuild.';
      if (note) return json(res, 200, { ok: true, stages: [], note });
    }
    runningJobs.add(m[1]);
    // The stage must run against the lesson as it is now: a sim block put back a moment ago lives in
    // lessonJson, and passing the row's older string ran the stage over a lesson with nothing in it.
    runStages(m[1], JSON.parse(lessonJson), { level: a.level, forceSims: b.stage === 'sims' }, failed).catch((e) => console.error('[retry]', e.message)).finally(() => runningJobs.delete(m[1]));
    return json(res, 200, { ok: true, stages: failed });
  }
  // A failed generation used to be a dead end: the stage retry below needs a lesson that already
  // exists, so the teacher had to start over and retype the topic. This re-runs the whole build from
  // the inputs already stored on the row.
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/regenerate$/))) {
    const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
    const a = getA(m[1]); if (!a || a.owner_id !== me.id) return json(res, 403, { error: 'not yours' });
    if (a.status === 'generating') return json(res, 409, { error: 'This one is still being built.' });
    if (a.status === 'ready') return json(res, 409, { error: 'This assignment is already built.' });
    if (!a.topic) return json(res, 409, { error: 'There is no topic stored for this assignment.' });
    if (overLimit('gen|all', Number(process.env.IA_GEN_DAILY) || 40, 86400000)) return json(res, 429, { error: 'The free daily limit for new assignments is used up. Try again tomorrow.' });
    if (db.prepare("SELECT count(*) n FROM assignments WHERE owner_id=? AND status='generating'").get(me.id).n >= 2) return json(res, 429, { error: 'Two assignments are already being built. Wait for one to finish.' });
    db.prepare("UPDATE assignments SET status='generating', error=NULL, progress='Starting', lesson=NULL, gen_started_at=? WHERE id=?").run(Date.now(), m[1]);
    for (const t of ['jobs', 'sims', 'resources']) db.prepare(`DELETE FROM ${t} WHERE aid=?`).run(m[1]);
    runGeneration(m[1], { topic: a.topic || '', level: a.level || '', board: a.board || '', language: a.language || '' });
    return json(res, 200, { ok: true, id: m[1] });
  }
  // Clear a lesson's activity: every event and every room, keeping the lesson itself. A teacher
  // showing a class what the dashboard looks like needs a way to start from nothing, and deleting
  // students one by one leaves rooms behind because a room only goes when its last member is removed.
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/clear-activity$/))) {
    const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
    const a = getA(m[1]); if (!a || a.owner_id !== me.id) return json(res, 403, { error: 'not yours' });
    const ev = db.prepare('DELETE FROM events WHERE aid=?').run(m[1]).changes;
    let rooms = 0;
    for (const x of db.prepare('SELECT id FROM rooms WHERE aid=?').all(m[1])) rooms += db.prepare('DELETE FROM rooms WHERE id=?').run(x.id).changes;
    return json(res, 200, { ok: true, events: ev, rooms });
  }
  // Withdraw a simulation: the block, the stored HTML and any verdict go, and the lesson says on its
  // own page that it has no simulation rather than leaving a gap where one used to be. A sim that is
  // wrong on a live lesson is worse than no sim, and until this existed the only way to remove one was
  // to edit the row by hand.
  // Remove one student from a lesson: their events, their place in every room of this lesson, and
  // nothing else. Clearing a lesson's whole activity would do it too, and would also wipe the rest of
  // the class, which is not what "remove this one name" means.
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/student-remove$/))) {
    const b = await body(req);
    const me = userFrom(req);
    const a = getA(m[1]);
    if (!(me && a && a.owner_id === me.id) && !authA(req, m[1], b.key)) return json(res, 403, { error: 'not yours' });
    if (!a) return json(res, 404, { error: 'no such lesson' });
    const name = String(b.name || '').trim().slice(0, 80);
    if (!name) return json(res, 400, { error: 'say which student' });
    const ev = db.prepare('DELETE FROM events WHERE aid=? AND lower(student)=lower(?)').run(m[1], name).changes;
    let rooms = 0;
    for (const x of db.prepare('SELECT id FROM rooms WHERE aid=?').all(m[1])) {
      const st = getRoom(x.id);
      const hit = Object.keys((st && st.members) || {}).find((n) => n.toLowerCase() === name.toLowerCase());
      if (hit && dropMember(x.id, hit)) rooms++;
    }
    return json(res, 200, { ok: true, student: name, events: ev, rooms });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/withdraw-sim$/))) {
    const b = await body(req);
    const me = userFrom(req);
    const a = getA(m[1]);
    // The teacher key is how every other edit to a lesson is made, and it is what a teacher actually
    // holds; requiring a browser session meant this one action could not be done from the link that
    // owns the lesson. Either credential is enough.
    if (!(me && a && a.owner_id === me.id) && !authA(req, m[1], b.key)) return json(res, 403, { error: 'not yours' });
    if (!a) return json(res, 404, { error: 'no such lesson' });
    const l = JSON.parse(a.lesson || '{"blocks":[]}');
    const before = (l.blocks || []).length;
    l.blocks = (l.blocks || []).filter((b) => !(b && b.type === 'sim'));
    l.noSimNote = 'No simulation for this topic yet.';
    const sims = db.prepare('DELETE FROM sims WHERE aid=?').run(m[1]).changes;
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    return json(res, 200, { ok: true, blocks_removed: before - l.blocks.length, sims_removed: sims, note: l.noSimNote });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/(cancel|archive|delete)$/))) {
    const me = userFrom(req); if (!me) return json(res, 401, { error: 'not logged in' });
    const a = getA(m[1]); if (!a || a.owner_id !== me.id) return json(res, 403, { error: 'not yours' });
    if (m[2] === 'cancel') { if (a.status === 'generating') db.prepare("UPDATE assignments SET status='cancelled', progress='Cancelled' WHERE id=?").run(m[1]); return json(res, 200, { ok: true, cancelled: a.status === 'generating' }); }
    if (m[2] === 'archive') { const b = await body(req); db.prepare('UPDATE assignments SET archived=? WHERE id=?').run(b.archived ? 1 : 0, m[1]); return json(res, 200, { ok: true }); }
    db.prepare('DELETE FROM assignments WHERE id=?').run(m[1]);
    for (const t of ['sims', 'sim_versions', 'resources', 'events', 'rooms', 'challenges', 'jobs']) db.prepare(`DELETE FROM ${t} WHERE aid=?`).run(m[1]);
    return json(res, 200, { ok: true });
  }
  if (req.method === 'POST' && p === '/api/assignments') {
    const b = await body(req);
    const me = userFrom(req); if (!me) return json(res, 401, { error: 'Log in to create assignments' });
    if (!(b.topic?.trim() || b.source?.trim()) || !b.level?.trim()) return json(res, 400, { error: 'topic and level are required' });
    if (throttled('gen|' + me.id, 12, 3600000)) return json(res, 429, { error: 'Too many assignments this hour. Try again later.' });
    if (overLimit('gen|ip|' + clientIp(req), 20, 3600000)) return json(res, 429, { error: 'Too many assignments from here this hour. Try again later.' });
    if (overLimit('gen|all', Number(process.env.IA_GEN_DAILY) || 40, 86400000)) return json(res, 429, { error: 'The free daily limit for new assignments is used up. Try again tomorrow.' });
    if (db.prepare("SELECT count(*) n FROM assignments WHERE owner_id=? AND status='generating'").get(me.id).n >= 2) return json(res, 429, { error: 'Two assignments are already being built. Wait for one to finish.' });
    const id = newId(4), key = newId(8);
    db.prepare("INSERT INTO assignments(id,teacher_key,topic,level,board,language,status,created_at,progress,owner_id) VALUES(?,?,?,?,?,?,'generating',?,?,?)")
      .run(id, key, (b.topic || '').trim() || String(b.source).trim().slice(0, 60), b.level.trim(), (b.board || '').trim(), pickLanguage(b.language, b.topic, b.level, b.notes, String(b.source || '').slice(0, 500)), Date.now(), 'Starting', me.id);
    db.prepare('UPDATE assignments SET gen_started_at=? WHERE id=?').run(Date.now(), id);
    runGeneration(id, { source: String(b.source || '').slice(0, 20000), topic: (b.topic || '').trim(), level: b.level.trim(), board: b.board, language: pickLanguage(b.language, b.topic, b.level, b.notes, String(b.source || '').slice(0, 500)), notes: b.notes });
    return json(res, 200, { id, teacher_key: key });
  }
  if (req.method === 'POST' && (m = p.match(/^\/api\/assignments\/(\w+)\/room$/))) {
    const b = await body(req); const name = cleanStudent(b.name);
    if (!name || !getA(m[1]) || getA(m[1]).status !== 'ready') return json(res, 400, { error: 'name required / assignment not ready' });
    let ch = null; if (b.c) { const c = getChallenge(String(b.c)); if (!c || c.aid !== m[1]) return json(res, 400, { error: 'bad challenge' }); ch = { code: c.code, minutes: c.minutes }; }
    if (overLimit('room|ip|' + clientIp(req), 300, 3600000)) return json(res, 429, { error: 'Too many lessons started from this network. Try again in a little while.' });
    const st = createRoom(m[1], ch); joinRoom(st, name); log(m[1], name, 'start', null, { room: st.id });
    return json(res, 200, { room: st.id });
  }
  return false;
}
