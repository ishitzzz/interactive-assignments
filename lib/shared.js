import { fixSummaryLanguage, stringsFor, phrasesFor, lessonLang } from './lang.js';
import * as budget from './budget.js';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { simHash } from './simverdict.js';
import { extname, join, normalize } from 'node:path';
import { db, newId } from './db.js';
import { SIM_PLACEHOLDER, SIM_UNAVAILABLE, simIsUnavailable } from './simstate.js';
import { generateLesson, generateLessonText, generateQuestionsFor, generateBank, buildSim, wrapSim, editSim, improveBlock, reconcileEquilibrium, regenerateQuestion, lessonLanguage, needsSim, simBlockFor, dropRepeatedHeadings } from './generate.js';
import { queueSimCheck } from './simrecheck.js';
import { partsFromConcept, renderPartsDiagram, partsMapSvgFromBoxes, withInlineSvg } from './diagram.js';
import { drawFor } from './draw.js';
import { findResources } from './resources.js';
import { verifyKeys, review, questionsOf } from './keycheck.js';
import { checkAnswer } from './numcheck.js';
import { canCheck, checkSim } from './simcheck.js';
import { llmLog, gateway } from './llm.js';
import { seedDemo } from './seed.js';
import * as persist from './persist.js';
import { clientIp, overLimit } from './limits.js';
import { summarize } from './results.js';
import * as tokens from './token.js';
import { migrate, SCHEMA_V } from './migrate.js';
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck } from './room.js';
import { groupView } from './collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from './collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from './auth.js';

const cleanName = (v) => String(v || '').replace(/<[^>]*>?/g, '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
const cleanStudent = (v) => { const n = cleanName(v); return n.toLowerCase() === 'teacher' ? '' : n; };

const PORT = Number(process.env.PORT || 3000);
const PUB = new URL('../public/', import.meta.url).pathname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png' };

const tries = new Map();
const throttled = (k, max = 8, win = 600000) => { const n = Date.now(); const a = (tries.get(k) || []).filter((t) => n - t < win); a.push(n); tries.set(k, a); return a.length > max; };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((ok, no) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); });
const getRes = (aid, qid) => { const r = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(aid, qid); return r ? JSON.parse(r.data).items : []; };
const authA = (req, id, key) => { const r = getA(id); if (!r) return null; const u = userFrom(req); return (u && r.owner_id === u.id) || (key && r.teacher_key === key) ? r : null; };
// A read-only key is derived from the teacher key, so it needs no column and no migration, and it
// cannot be turned into the write key. The landing page publishes this one: a stranger opening the
// demo can read the results and the lesson, and cannot edit the demo or remove a student.
export const readKey = (r) => 'ro-' + createHash('sha256').update(String(r.teacher_key) + ':read-only').digest('hex').slice(0, 28);
export const authRead = (req, id, key) => { const r = getA(id); if (!r) return null; const u = userFrom(req); if (u && r.owner_id === u.id) return r; if (!key) return null; return key === r.teacher_key || key === readKey(r) ? r : null; };
const CEV = new Set(['mic_on', 'mic_off', 'cam_on', 'cam_off', 'speaking_started', 'speaking_stopped', 'hint_requested', 'sim_interaction', 'chat_sent', 'conn_quality', 'media_failed', 'link_state']);
let iceCache = { t: 0, v: null };
async function iceServers() {
  const base = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  if (process.env.TURN_JSON) { try { return [...base, ...JSON.parse(process.env.TURN_JSON)]; } catch { return base; } }
  const app = process.env.METERED_APP, key = process.env.METERED_API_KEY; if (!app || !key) return base;
  if (iceCache.v && Date.now() - iceCache.t < 600000) return iceCache.v;
  try { const r = await fetch(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`); const j = await r.json(); if (Array.isArray(j) && j.length) { iceCache = { t: Date.now(), v: j }; return j; } } catch (e) { console.error('[ice]', e.message); }
  return iceCache.v || base;
}
const studentNames = (aid) => db.prepare("SELECT DISTINCT student FROM events WHERE aid=? AND type='start' ORDER BY student").all(aid).map((r) => r.student);
const getA = (id) => db.prepare('SELECT * FROM assignments WHERE id=?').get(id);

// Every stage transition writes its own start and finish, and logs one line. Without them a build
// time can only be guessed from a poll interval, which is not a measurement.
function setJob(aid, stage, status, error) {
  const now = Date.now();
  const r = db.prepare('SELECT attempts, started_at FROM jobs WHERE aid=? AND stage=?').get(aid, stage);
  const att = (r?.attempts || 0) + (status === 'running' ? 1 : 0);
  const started = status === 'running' ? now : Number(r?.started_at || now);
  const finished = status === 'running' ? null : now;
  db.prepare('INSERT OR REPLACE INTO jobs(aid,stage,status,attempts,error,updated,started_at,finished_at) VALUES(?,?,?,?,?,?,?,?)').run(aid, stage, status, att, String(error || '').slice(0, 300), now, started, finished);
  console.log(`[stage] ${aid} ${stage} ${status} ${finished ? finished - started : 0}ms`);
}

// A sim needs building when there is no row, when it still shows the "being built" placeholder,
// when it shows the "unavailable" notice, or when the browser check never passed it. The teacher's
// Regenerate button relies on the last two: without them a rebuild would find nothing to do and the
// lesson would keep the notice forever.
// A picture for a lesson, drawn from the concept's own parts. This runs AFTER the lesson is
// servable, never on the build path: a picture that takes seconds must not hold up a lesson that is
// ready. When the concept names no parts there is no drawing, and the lesson says so on the row, so a
// missing picture reads as a miss and not as a bug.
export function addDrawnImage(id, lesson) {
  try {
    if (!lesson || !Array.isArray(lesson.blocks)) return lesson;
    if (lesson.blocks.some((b) => b && b.type === 'image')) return lesson;
    const concepts = Array.isArray(lesson.concepts) ? lesson.concepts : [];
    // Say what the drawing step actually saw. The last build attached two parts per concept and then
    // produced no image and no warning at all, which leaves three different causes looking identical.
    console.log('[image] concepts ' + concepts.length + ' with parts: ' + concepts.map((c) => c.name + '=' + ((c.parts || []).length)).join(', '));
    for (const c of concepts) {
      const parts = partsFromConcept(c);
      console.log('[image] ' + c.name + ': ' + parts.length + ' usable part(s)');
      // A drawing of the thing first: a cell, a circuit, a plot. Those look like the thing a student
      // is asked to picture. The parts map is the fallback, and it says so on the block.
      const drawn = drawFor(c.name, parts);
      const d = (drawn && drawn.boxes && drawn.boxes.length >= 2) ? drawn : (parts.length >= 2 ? renderPartsDiagram(c.name, parts) : null);
      const isMap = !(drawn && d === drawn);
      // A parts map with fewer than three nodes is not a map: two blank circles joined by a line teach
      // nothing, and they cost the student's trust in every other figure on the page. Below three, no
      // image block at all - the lesson reads as text, which is honest.
      const need = isMap ? 3 : 2;
      if (!d || !d.boxes || d.boxes.length < need) { console.log('[image] ' + c.name + ': nothing to draw (map=' + isMap + ', boxes=' + (d && d.boxes ? d.boxes.length : 0) + ', need=' + need + ')'); continue; }
      // A template returns a file, not markup: the drawing was written to public/img and the block kept
      // only its path. Every reader that had no markup rebuilt a generic parts map from the boxes, so a
      // real drawing of a cell arrived at the page as two blank circles joined by a line. Read the file
      // here, at the only place the block is made, and carry the markup with the block.
      let svg = String(d.svg || '');
      if (!svg && d.file) {
        try { svg = readFileSync(new URL('../public/' + String(d.file).replace(/^\/+/, ''), import.meta.url), 'utf8'); }
        catch (e) { console.warn('[image] could not read ' + d.file + ': ' + e.message); }
      }
      const host = lesson.blocks.findIndex((b) => b && b.concept === c.id && b.type === 'text');
      const block = {
        id: 'img_' + c.id,
        type: 'image',
        concept: c.id,
        // The heading names what the drawing actually shows. A lesson whose concept was called
        // "Battery" once captioned a whole circuit loop "Battery", which is the same fault as a
        // placeholder heading: it tells a teacher nothing about the picture in front of them.
        // Never a sentence: a heading is a name for the picture, not a description of it. The drawing's
        // own sentence once became the heading over a map of two blank circles, promising five structures
        // it did not contain.
        title: isMap ? `${c.name}: a parts map` : `${c.name}: what it looks like`,
        drawn: !isMap,
        partsMap: isMap,
        src: '/' + d.file,
        alt: `A diagram of ${c.name} showing ${d.boxes.map((b) => b.label).join(', ')}`,
        caption: drawn ? '' : c.name,
        annotations: d.boxes,
        svg,
      };
      lesson.blocks.splice(host >= 0 ? host + 1 : lesson.blocks.length, 0, block);
      delete lesson.imageNote;
      return lesson;
    }
    console.warn('[image] no drawing on this lesson');
    lesson.imageNote = 'No picture: this concept names no parts to draw.';
    return lesson;
  } catch (e) {
    console.warn('[image block]', e.message);
    lesson.imageNote = 'No picture: the diagram could not be drawn.';
    return lesson;
  }
}

export function queueImageBlock(id, lesson) {
  const withImage = addDrawnImage(id, lesson);
  try { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(withImage), id); }
  catch (e) { console.warn('[image block save]', e.message); }
  return withImage;
}

export function simsNeedingBuild(id, lesson, force = false) {
  return (lesson.blocks || []).filter((b) => {
    if (b.type !== 'sim') return false;
    // Asked for explicitly (the teacher pressed Regenerate), every sim block is rebuilt even though a
    // sim already exists. Without this the button did nothing: the stage finished in 41 ms and the
    // broken sim it was pressed to replace stayed exactly where it was.
    if (force) return true;
    const x = db.prepare('SELECT html, verdict, verdict_hash FROM sims WHERE aid=? AND sim_id=?').get(id, b.id);
    if (!x) return true;
    if (SIM_PLACEHOLDER.test(x.html) || SIM_UNAVAILABLE.test(x.html)) return true;
    return false;
    // The verdict does not decide this any more. A failing sim is served, so it must not be rebuilt
    // on every pass through the stage either: only a sim with nothing to show is rebuilt.
  });
}

// The teacher sees a sim that disagrees with the key exactly the way a disputed key is shown: named,
// explained, and left alone. Nothing here changes an option or a sim. Exported so a test can write
// the flag through the same function production uses.
export function applySimKeyFlag(lesson, simKey) {
  if (!simKey || !simKey.note) return null;
  const q = (lesson.blocks || []).find((x) => x.type === 'question' && x.id === simKey.qid);
  if (!q) return null;
  q.simcheck = 'disagrees';
  q.simcheckNote = String(simKey.note).slice(0, 300);
  console.warn('[simkey] flagged', q.id);
  return q;
}

// What each stage is called on the page. A stage name is not a sentence, and the teacher watching the
// build needs to know which piece is being worked on right now.
const STAGE_LABEL = {
  sims: 'Building the simulation',
  reconcile: 'Making the text and the diagram agree',
  bank: 'Writing the questions',
  practice: 'Writing extra practice questions',
  keys: 'Checking the answer key',
  resources: 'Finding reading links',
};

// The practice bank is off unless IA_BANK_ON=1. On 12-13 Dec the free models returned an empty bank
// on every build, live and local, so the stage cost 16 to 40 seconds and produced nothing. The path
// stays built and one env var away; it goes on the first time a bank call actually returns questions.
const stagesFor = () => ['sims', 'reconcile', ...(process.env.IA_BANK_ON === '1' ? ['practice'] : []), 'keys', 'resources'];

async function runStages(id, lesson, input, which) {
  const setP = (p) => db.prepare('UPDATE assignments SET progress=? WHERE id=?').run(p, id);
  const aborted = () => { const r = db.prepare('SELECT status FROM assignments WHERE id=?').get(id); return !r || r.status === 'cancelled'; };
  const stage = async (name, fn) => {
    if (!which.includes(name)) return;
    setP((STAGE_LABEL[name] || name) + '...');
    setJob(id, name, 'running', '');
    try { const note = await fn(); setJob(id, name, aborted() ? 'cancelled' : 'done', note || ''); }
    catch (e) {
      console.error('[stage failed]', id, name, e.message);
      setJob(id, name, 'failed', e.message);
      // The line a teacher reads while a build runs must match the stage that just stopped, or the
      // page says "Building the simulation..." for a simulation that already failed.
      setP((STAGE_LABEL[name] || name) + ' did not finish');
    }
  };
  // The simulation stage shares nothing with the question bank, and both are model calls: running
  // them one after the other added the shorter one to the wait for no reason. They run together now.
  const simsStage = stage('sims', async () => {
    const todo = simsNeedingBuild(id, lesson, !!(input && input.forceSims));
    let done = 0, failed = 0, refusedN = 0, last = '';
    await Promise.all(todo.map(async (b) => {
      try {
        if (aborted()) return;
        const { html, model, verified, rounds, note, simKey, path, shape, refused } = await buildSim(b, lesson);
        if (aborted()) return;
        // The shape lane refused this topic. Take the block out and say so on the lesson: a gap with
        // no explanation reads as a bug, and a wrong picture reads as the truth.
        if (refused) {
          // The block stays, with its id, carrying the unavailable notice. Removing it left the student
          // with a lesson that looked as if it had never had an interactive part, which is worse than a
          // line saying this one could not be built. Same shape as the graph notice: the place is kept.
          b.unavailable = true;
          b.refusedReason = String(note || '').slice(0, 200);
          try {
            db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model,verified,rounds,vnote) VALUES(?,?,?,?,0,0,?)')
              .run(id, b.id, unavailableNoticeHtml(lesson), '', ('could not be built: ' + String(note || '')).slice(0, 160));
          } catch (e) { console.error('[sim notice]', id, b.id, e.message); }
          console.warn('[sim] no sim for', id, b.id, String(note || ''));
          refusedN++;
          setP(`Built ${++done} of ${todo.length} simulations`);
          return;
        }
        applySimKeyFlag(lesson, simKey);
        // Which lane built this sim goes on the row, first: a shape fills a tested template and costs
        // about a second, freeform writes HTML from scratch and costs six or more, and the teacher is
        // the one who needs to know which one they got.
        const lane = path === 'spec' ? ('shape ' + (shape || 'plot')) : 'freeform';
        const vnote = lane + (note ? ' · ' + note : '');
        db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model,verified,rounds,vnote) VALUES(?,?,?,?,?,?,?)').run(id, b.id, html, model, verified ? 1 : 0, rounds || 0, vnote);
        db.prepare('INSERT OR REPLACE INTO sim_versions(aid,sim_id,v,html,note,ts) VALUES(?,?,1,?,?,?)').run(id, b.id, html, 'Generated', Date.now());
        // Served now, checked afterwards: the student's sim does not wait on a browser, and the row
        // gets its verdict when the check finishes.
        queueSimCheck(id, b.id, html);
      } catch (e) { failed++; last = e.message; console.error('[sim build failed]', id, b.id, e.message); }
      setP(`Built ${++done} of ${todo.length} simulations`);
    }));
    // A sim that never passed must be said out loud on the lesson itself, the same way a missing
    // question bank is: the block is still there, the page says it is not being shown, and the
    // teacher's row says why.
    if (failed) { lesson.simFailed = `${failed} of ${todo.length} simulations could not be built: ${last}`.slice(0, 200); }
    else { delete lesson.simFailed; }
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
    if (failed) throw new Error(`${failed} of ${todo.length} simulations could not be built: ${last}`);
    // A sim built on a server without a browser is stored unverified and says so. The browser check
    // in the teacher's page is what turns it into a pass, and the gate keeps it from students until then.
    const waiting = todo.length ? db.prepare("SELECT count(*) n FROM sims WHERE aid=? AND (verdict IS NULL OR verdict!='pass')").get(id).n : 0;
    return waiting ? waiting + ' simulation(s) waiting for the browser check' : '';
  });
  if (aborted()) return;
  if (simsJobFailed(id)) markUnbuiltSims(id, JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id).lesson));
  if (aborted()) return;
  // The prose follows the picture. The simulation's spec derives the equilibrium, and any teaching
  // text that states a different one is rewritten here, after the sim exists, so a lesson cannot end
  // up with two answers one above the other. The picture is never the thing that changes.
  await stage('reconcile', async () => {
    setP('Making the teaching text agree with the diagram');
    const cur = JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id).lesson);
    let r;
    try { r = await reconcileEquilibrium(cur); } catch (e) { return 'the text could not be checked against the diagram: ' + e.message.slice(0, 120); }
    if (r.refused) {
      // The rewrite changed more than the numbers, so it was thrown away rather than shipped. The
      // lesson keeps its own words and fails the equilibrium check, which is the honest outcome.
      db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(cur), id);
      throw new Error('the teaching text states an equilibrium the diagram contradicts, and the repair tried to change more than the numbers, so it was refused');
    }
    if (!r.changed) return r.why === 'prose already agrees' ? '' : (r.why || '');
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(cur), id);
    return r.changed + ' block(s) rewritten around the diagram\'s equilibrium (' + r.facts.equilibriumPrice + ', ' + r.facts.equilibriumQuantity + ')';
  });
  if (aborted()) return;
  // Does the lesson's own arithmetic support its key? Pure text and arithmetic, no model, no key:
  // it runs even when the free quota is gone. A disagreement is recorded for the teacher and the
  // key is never touched, because the explanation may be the thing that is wrong.
  await stage('numeric', async () => {
    setP('Checking the numbers in each explanation');
    const qs = [...(lesson.blocks || []).filter((b) => b.type === 'question'), ...(lesson.bank || [])];
    let agree = 0, dis = 0, unchecked = 0;
    for (const q of qs) {
      try {
        const r = checkAnswer(q);
        if (r.status === 'disagrees') { q.numcheck = 'disagrees'; q.numcheckNote = String(r.detail || '').slice(0, 300); dis++; }
        else if (r.status === 'agrees') { q.numcheck = 'agrees'; delete q.numcheckNote; agree++; }
        else { q.numcheck = 'unchecked'; unchecked++; }
      } catch (e) { q.numcheck = 'unchecked'; unchecked++; }
    }
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
    return `${agree} agree with the lesson's own arithmetic, ${dis} disagree, ${unchecked} not checkable`;
  });
  if (aborted()) return;
  // The bank and the simulation run at the same time: neither reads the other, and both wait on a
  // model, so the shorter one used to be added to the wait for nothing.
  // Its own row. The lesson's own questions stage already writes a job called 'bank' on the staged
  // path, and two stages sharing one row made the build record unreadable: each overwrote the other's
  // timing, so a slow practice bank looked like a slow questions stage.
  const bankStage = stage('practice', async () => {
    setP('Writing extra practice questions for students who need them');
    lesson.bank = await generateBank(lesson, { cache: bankCacheFor({ ...lesson, topicKey: input.topic || '' }) });
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
  });
  await Promise.all([bankStage, simsStage]);
  if (aborted()) return;
  await stage('keys', async () => {
    setP('Checking the answer keys');
    // A question with no correct option, or one the two passes read differently, is replaced here
    // rather than shown to the teacher as a flag.
    const r = await verifyKeys(lesson, { regen: (l, q, why) => regenerateQuestion(l, q, why) });
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
    return `${r.agree} agree, ${r.disputed} disputed, ${r.unchecked} not checked, ${r.regenerated} regenerated`;
  });
  if (aborted()) return;
  // A key that was never checked must not look checked. If the check could not run (for example
  // every free provider is out of allowance), every question is marked unchecked so the teacher
  // sees it, instead of shipping a lesson whose answers nobody verified.
  {
    const j = db.prepare("SELECT status FROM jobs WHERE aid=? AND stage='keys'").get(id);
    if (j && j.status !== 'done') {
      const l = JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id).lesson);
      let n = 0;
      for (const q of [...l.blocks.filter((b) => b.type === 'question'), ...(l.bank || [])]) { if (q.keycheck !== 'agree') { q.keycheck = 'unchecked'; q.keycheckNote = 'the answer check could not run, so this key is unverified'; n++; } }
      db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), id);
      console.warn('[keys] check did not run: marked', n, 'questions unchecked');
    }
  }
  await stage('resources', async () => {
    setP('Finding resources for each concept');
    let failed = 0;
    await Promise.all(lesson.concepts.map(async (c) => {
      try {
        if (aborted()) return;
        const r = await findResources(c.name, { title: lesson.title, level: input.level });
        if (aborted()) return;
        db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(id, 'c:' + c.id, JSON.stringify(r));
        for (const q of lesson.blocks.filter((b) => b.type === 'question' && b.concept === c.id)) db.prepare('INSERT OR REPLACE INTO resources(aid,qid,data) VALUES(?,?,?)').run(id, q.id, JSON.stringify(r));
      } catch (e) { failed++; console.error('[resources failed]', id, c.id, e.message); }
    }));
    if (failed) throw new Error(`${failed} of ${lesson.concepts.length} concepts have no resources`);
  });
  // Settle the progress line once every stage has run: a build with a failed step says so here,
  // instead of leaving the last stage's "building..." line on the page.
  if (!aborted()) {
    const failedStages = db.prepare("SELECT stage FROM jobs WHERE aid=? AND status='failed'").all(id).map((r) => r.stage);
    setP(failedStages.length ? 'Ready, but some steps failed' : 'Ready');
  }
  if (aborted()) return;
  const bad = db.prepare("SELECT count(*) n FROM jobs WHERE aid=? AND status='failed'").get(id).n;
  db.prepare("UPDATE assignments SET progress=? WHERE id=?").run(bad ? 'Ready, but some steps failed' : 'Ready', id);
}

// The practice-question cache: one row per topic + concept, shared across builds and teachers, so a
// second lesson on a topic that has been built once costs no model call for its bank.
// Keyed by what the teacher asked for, not by the title the model wrote: two builds of the same topic
// come back with slightly different titles, and a cache keyed on the title would never hit twice.
// Topic and level only. The lesson's own language is chosen by the model and comes back as 'English'
// on one build and 'English (India)' on the next, which made the key differ every time.
const bankKey = (lesson) => createHash('sha1')
  .update([String(lesson.topicKey || lesson.title || '').toLowerCase().trim(), String(lesson.level || '').toLowerCase().trim()].join('|'))
  .digest('hex').slice(0, 32);
const bankCacheFor = (lesson) => ({
  get() {
    try {
      const row = db.prepare('SELECT questions FROM bank_cache WHERE k=?').get(bankKey(lesson));
      const rows = row ? JSON.parse(row.questions) : null;
      return Array.isArray(rows) && rows.length ? rows : null;
    } catch (e) { console.warn('[bank cache] read failed:', e.message); return null; }
  },
  put(rows) {
    try {
      db.prepare('INSERT OR REPLACE INTO bank_cache(k, topic, concept, questions, model, ts) VALUES(?,?,?,?,?,?)')
        .run(bankKey(lesson), String(lesson.topicKey || lesson.title || '').slice(0, 200), '', JSON.stringify(rows), '', Date.now());
    } catch (e) { console.warn('[bank cache] write failed:', e.message); }
  },
});

const statsCache = new Map();
function statsFor(r) {
  const f = db.prepare('SELECT count(*) n, coalesce(max(id),0) m FROM events WHERE aid=?').get(r.id);
  const key = `${f.n}:${f.m}:${r.lesson.length}`;
  const hit = statsCache.get(r.id);
  if (hit && hit.key === key) return hit.st;
  const rooms = [];
  for (const x of db.prepare('SELECT state FROM rooms WHERE aid=?').all(r.id)) { try { rooms.push(JSON.parse(x.state)); } catch {} }
  const sm = summarize(JSON.parse(r.lesson), db.prepare('SELECT * FROM events WHERE aid=? ORDER BY id').all(r.id), rooms);
  const st = { n: sm.total_students, c: sm.completed };
  statsCache.set(r.id, { key, st });
  return st;
}


// A sim that could not be built must not leave the student page reloading itself forever. The
// lesson still serves its explanation and questions, and the page says plainly that the
// interactive part is not available. The teacher gets a button to try building it again.
export const simsJobFailed = (id) => {
  const j = db.prepare("SELECT status FROM jobs WHERE aid=? AND stage='sims'").get(id);
  return !!(j && j.status !== 'done');
};
// The one page a student sees in place of a sim that could not be built. It is used by the failed-build
// path and by the refused-spec path, so a refused shape never leaves a gap with no line in it.
export function unavailableNoticeHtml(lesson) {
  const hindi = lessonLanguage(lesson) === 'Hindi';
  return '<!doctype html><html><body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:70vh;margin:0;color:#626569;font-size:15px;text-align:center;padding:0 20px"><p>' + (hindi ? 'इस पाठ के लिए यह चित्रण उपलब्ध नहीं है।' : 'Interactive part unavailable for this lesson.') + '</p><script>try{parent.postMessage({ia:"unavailable"},"*")}catch(e){}</script></body></html>';
}
export function markUnbuiltSims(id, lesson) {
  const off = unavailableNoticeHtml(lesson);
  let n = 0;
  for (const b of (lesson.blocks || []).filter((x) => x.type === 'sim')) {
    const cur = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(id, b.id);
    if (!cur || SIM_PLACEHOLDER.test(cur.html)) {
      db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model,verified,rounds,vnote) VALUES(?,?,?,?,0,0,?)').run(id, b.id, off, '', 'the simulation could not be built');
      n++;
    }
  }
  if (n) console.warn('[sim] replaced', n, 'unbuilt simulation(s) with the unavailable notice');
  return n;
}

// What one build costs in tokens: the lesson call at its 12000 cap, two bank calls, the dedupe and
// key-check calls. Measured from today's usage log rather than guessed: 224 calls cost about 98k
// tokens, and a two-concept build is a few dozen calls.
const BUILD_TOKEN_ESTIMATE = Number(process.env.IA_BUILD_TOKENS || 24000);

const runningJobs = new Set();
async function runGeneration(id, input) {
  const setP = (p) => db.prepare('UPDATE assignments SET progress=? WHERE id=?').run(p, id);
  const aborted = () => { const r = db.prepare('SELECT status FROM assignments WHERE id=?').get(id); return !r || r.status === 'cancelled'; };
  // Before a build spends anything: sum what the chain has left. Under 1.5x the estimate the build
  // is refused before it starts rather than half-built on fumes. Refusing up front is the whole
  // point: a build that dies at the third stage leaves a lesson with no bank and no answer keys,
  // which costs a teacher more than a clear "not now".
  const chain = [
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'groq', model: 'qwen/qwen3.8-27b' },
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'gemini', model: 'gemini' },
    { provider: 'cloudflare', model: 'cloudflare' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free' },
    { provider: 'openrouter', model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free' },
  ];
  const gate = budget.preBuild(BUILD_TOKEN_ESTIMATE, chain);
  if (!gate.ok) {
    console.warn('[budget] build refused before it started:', gate.why);
    db.prepare('UPDATE assignments SET status=?, error=? WHERE id=?').run('failed', `Free model capacity is short right now (${gate.why}). Nothing was started, so nothing is half-built. Try again shortly.`, id);
    return;
  }
  try {
    // Staged build: the text first, published the moment it exists, then the questions, then the sim
    // from the text that already exists. Each stage is its own call with its own budget and its own
    // failure, and a finished stage is never regenerated to fix a later one.
    if (process.env.IA_STAGED !== '0') {   // staged unless switched off: text, then questions, then the sim from the text
      setP('Writing the lesson text');
      setJob(id, 'lesson', 'running', '');
      setJob(id, 'firstconcept', 'running', '');
      // Serve each concept the moment it is written. A student who opens the link while the second
      // concept is still being written reads the first one instead of a spinner, and the page keeps
      // saying that the rest is on its way.
      let conceptsLive = 0;
      const onConcept = (partial) => {
        const n = (partial.concepts || []).length;
        conceptsLive = (partial.blocks || []).filter((b) => b.type === 'text').length ? (partial.concepts || []).filter((c) => (partial.blocks || []).some((b) => b.concept === c.id)).length : conceptsLive;
        dropRepeatedHeadings(lesson);
    db.prepare("UPDATE assignments SET status='ready', lesson=?, progress=? WHERE id=?")
          .run(JSON.stringify({ ...partial, pv: { ...PV }, schema_v: 1, level: input.level, language: input.language, board: input.board }), `Concept ${conceptsLive} of ${n} is ready to read. Writing the rest...`, id);
        if (conceptsLive === 1) setJob(id, 'firstconcept', 'done', 'first concept published');
      };
      const lesson = await generateLessonText({ ...input, onConcept, onRetry: (n, of, why) => setP(`The lesson came back incomplete (${plainCheck(why)}). Trying again, ${n} of ${of}.`) });
      if (aborted()) return;
      const by1 = lesson.model ? ` (${lesson.model})` : '';
      delete lesson.partial;
      db.prepare("UPDATE assignments SET status='ready', lesson=?, progress=? WHERE id=?").run(JSON.stringify(lesson), `Lesson text written${by1}. Writing the questions...`, id);
      if (conceptsLive) setJob(id, 'firstconcept', 'done', 'first concept published');
      setJob(id, 'lesson', 'done', '');
      setJob(id, 'bank', 'running', '');
      setP('Writing the questions');
      try {
        const qs = await generateQuestionsFor(lesson, { deadline: Date.now() + 95000 });
        delete lesson.questionsFailed;
        lesson.blocks = [...(lesson.blocks || []), ...qs.blocks];
        db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id);
        setJob(id, 'bank', 'done', `${qs.blocks.length} questions by ${qs.model || 'a free model'}`);
      } catch (e) {
        // The text is already saved and readable; the questions failing is this stage's failure.
        console.error('[stage failed]', id, 'bank', e.message);
        setJob(id, 'bank', 'failed', plainCheck(e.message));
        // A lesson with no questions must not look finished. The flag rides on the lesson itself so
        // every page that serves it says the same thing, and a retry clears it.
        lesson.questionsFailed = plainCheck(e.message) || 'The questions did not finish.';
        try { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id); } catch {}
      }
      // The text is already published, so nothing after this point may fail the build: a problem
      // here belongs to this step and is recorded against it.
      try {
        if (needsSim(lesson) && !(lesson.blocks || []).some((b) => b && b.type === 'sim')) {
          const simb = simBlockFor(lesson);
          if (simb) { lesson.blocks.push(simb); db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id); }
        }
      } catch (e) {
        console.error('[stage failed]', id, 'simblock', e.message);
        // A process topic with no sim must say so on the page, not serve silently without one.
        lesson.noSimNote = 'No simulation for this topic yet.';
        try { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id); } catch {}
      }
      // Every lesson that ends up without a simulation says so on its own page. Before this, a lesson
      // that simply needed no sim said nothing at all, so a student saw a lesson with a gap in it and
      // no explanation, and the teacher's page showed an empty note.
      if (!(lesson.blocks || []).some((b) => b && b.type === 'sim') && !lesson.noSimNote) {
        lesson.noSimNote = needsSim(lesson)
          ? 'No simulation for this topic yet.'
          : 'No simulation on this lesson: it is taught with text and questions.';
        try { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id); } catch {}
      }
      // The practice bank runs on this path too. It is what a student gets after a wrong answer, and
      // until now the staged path never built one. Served from the topic cache when the topic has been
      // built in this boot, written when it has not, so a repeat topic costs no model call for it.
      await runStages(id, lesson, input, stagesFor());
      try { queueImageBlock(id, JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id).lesson || '{}')); }
      catch (e) { console.warn('[image block after build]', e.message); }
      return;
    }
    setP('Writing the lesson and questions');
    const lesson = await generateLesson(input);
    if (aborted()) return;
    const sims = lesson.blocks.filter((b) => b.type === 'sim');
    const hindi = lessonLanguage(lesson) === 'Hindi';
    const placeholder = '<!doctype html><html><body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:70vh;margin:0;color:#626569;font-size:15px;text-align:center;padding:0 20px"><p>' + (hindi ? 'यह चित्रण बन रहा है। यह लगभग एक मिनट में यहाँ दिखेगा।' : 'This simulation is being built. It appears here in about a minute.') + '</p><script>setTimeout(function(){location.reload()},10000)</script></body></html>';
    for (const b of sims) db.prepare('INSERT OR REPLACE INTO sims(aid,sim_id,html,model) VALUES(?,?,?,?)').run(id, b.id, placeholder, '');
    if (aborted()) return;
    // The lesson exists now, so the link is usable before the sim and the questions finish: the page
    // says what is still being built instead of holding the whole lesson back behind a spinner.
    const by = lesson.model ? ` (${lesson.model})` : '';
    db.prepare("UPDATE assignments SET status='ready', lesson=?, progress=? WHERE id=?").run(JSON.stringify(lesson), sims.length ? `Lesson written${by}. Building ${sims.length} simulation${sims.length === 1 ? '' : 's'}...` : `Lesson written${by}. Finishing touches...`, id);
    setJob(id, 'lesson', 'done', '');
    await runStages(id, lesson, input, stagesFor());
    // The same rule on the single-call path: a lesson with no simulation says so on its page.
    if (!(lesson.blocks || []).some((b) => b && b.type === 'sim') && !lesson.noSimNote) {
      lesson.noSimNote = needsSim(lesson)
        ? 'No simulation for this topic yet.'
        : 'No simulation on this lesson: it is taught with text and questions.';
      try { db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(lesson), id); } catch {}
    }
    // The picture arrives after the lesson is already usable: it is drawn from the concept, so it is
    // fast, but it is still not worth making a teacher wait for. A lesson with no picture says why.
    try { queueImageBlock(id, JSON.parse(db.prepare('SELECT lesson FROM assignments WHERE id=?').get(id).lesson || '{}')); }
    catch (e) { console.warn('[image block after build]', e.message); }
  } catch (e) {
    console.error('[generation failed]', id, e.message);
    const raw = String(e.message || '').slice(0, 400);
    console.error('[generation failed detail]', id, raw);
    db.prepare("UPDATE assignments SET status='failed', error=?, error_detail=? WHERE id=?").run(failureSentence(raw), raw, id);
  }
}

// What the teacher is told when a build fails, built from the reasons that actually happened and
// joined, so two rejections read as two rejections. The allowance wording appears only when a lane
// really refused on allowance, because that sentence carries a time and nothing else can make one.
// The lesson checks speak in ids and field names ("c1: classify the concept as visual, dynamic, or
// abstract"). That is fine for the retry prompt and the logs, and it is not fine on a teacher's
// screen: it reads as the product breaking. Every reason a teacher can read goes through here.
const CHECK_PLAIN = [
  [/classify the concept as visual, dynamic, or abstract/i, 'a concept that was never marked as visual, interactive or abstract'],
  [/concept missing reteach/i, 'a concept with no second explanation for students who miss it'],
  [/include one teaching text block with a structured worked_example/i, 'a concept with no worked example'],
  [/teach the idea in at least three distinct explanatory paragraphs/i, 'a concept explained in fewer than three paragraphs'],
  [/worked_example needs a heading/i, 'a worked example missing its setup, steps or result'],
  [/teach and work an example before asking questions/i, 'questions asked before the idea was taught'],
  [/add a relevant visual before the questions/i, 'a concept with no visual before its questions'],
  [/add an interaction that shows what changes/i, 'a concept with no interaction that shows what changes'],
  [/explain why a visual would not teach this abstract concept/i, 'an abstract concept with no reason given for having no visual'],
  [/Teach at most \d+ concepts/i, 'more concepts in one lesson than we allow'],
  [/Use at most one custom simulation/i, 'more than one simulation in one lesson'],
  [/Each concept needs a distinct id/i, 'two concepts sharing one id'],
];
export function plainCheck(s) {
  let t = String(s || '').trim().replace(/^lesson text failed:\s*/i, '');
  for (const [re, plain] of CHECK_PLAIN) if (re.test(t)) return plain;
  t = t.replace(/\bc\d+\s*:\s*/gi, '').replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (m) => m.replace(/_/g, ' '));
  // Cut at a word, not mid-word: a reason that ends "a seco" reads as broken text.
  if (t.length > 160) { const cut = t.slice(0, 160); t = cut.slice(0, cut.lastIndexOf(' ')) + '…'; }
  return t;
}
const PLAIN_REASON = (s) => {
  if (/out of allowance/i.test(s)) return s;
  if (/no sim block/i.test(s)) return 'a lesson with no simulation for a topic that needs one';
  if (/too few questions/i.test(s)) return 'a lesson with too few questions';
  if (/time budget expired/i.test(s)) return 'a build that ran out of time before a lesson passed our checks';
  return plainCheck(s.replace(/^lesson generation failed:\s*/i, ''));
};
export function failureSentence(raw) {
  const body = String(raw || '').replace(/^lesson generation failed:\s*/i, '');
  const uniq = [...new Set(body.split(/\s*\|\s*/).filter(Boolean).map(PLAIN_REASON))];
  if (!uniq.length) return 'We could not build this one right now. Your inputs are saved.';
  if (uniq.length === 1 && /out of allowance/i.test(uniq[0])) return uniq[0];
  const clause = uniq.length === 1 ? uniq[0] : uniq.slice(0, -1).join(', ') + ' and ' + uniq[uniq.length - 1];
  return 'The free models answered and the lessons they returned failed our checks: ' + clause + '. Nothing ran out of allowance, and your inputs are saved.';
}

function studentView(row) {
  const l = JSON.parse(row.lesson);
  return {
    id: row.id, title: l.title, summary: fixSummaryLanguage(l.summary, l.language),
    // The concept list, ids and names only: a figure block names the concept it belongs to, and a
    // reader checking that the picture is about the idea it claims had no way to look the id up.
    concepts: (l.concepts || []).map((c) => ({ id: c.id, name: c.name })),
    // A process topic that came back without a sim says so on the page, instead of leaving the
    // student to wonder why every other lesson has something to move.
    noSimNote: l.noSimNote || '',
    // True while the lesson is still being written concept by concept, so the page knows to look again.
    partial: !!l.partial,
    // A stage that failed is said out loud on the page, so a lesson without questions never reads
    // as a finished lesson.
    questionsFailed: l.questionsFailed || '',
    simFailed: l.simFailed || '',
    lang: lessonLang(l), strings: stringsFor(lessonLang(l)), phrases: phrasesFor(lessonLang(l)),
    blocks: l.blocks.map((b) => b.type === 'question'
      ? { type: 'question', id: b.id, concept: b.concept, stem: b.stem, hint_after_seconds: b.hint_after_seconds, options: b.options.map((o) => ({ text: o.text })) }
      : b.type === 'sim' ? { ...b, unavailable: simIsUnavailable(row.id, b.id) }
      // A picture written before the markup was stored still has its boxes, so the diagram is rebuilt
      // here from the block itself. Its file was on a disk that a redeploy wiped, and the lesson kept
      // pointing at it: the legend rendered under nothing.
      : withInlineSvg(b)),
  };
}

const log = (aid, student, type, block, data) =>
  db.prepare('INSERT INTO events(aid,student,ts,type,block,data) VALUES(?,?,?,?,?,?)').run(aid, student, Date.now(), type, block || null, data ? JSON.stringify(data) : null);


export { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log };
