import { readFileSync, existsSync } from 'node:fs';
import { issueNonce, readVerdict, consumeNonce, simHash } from '../lib/simverdict.js';
import { checkPageHtml } from '../lib/simcheck-page.js';
import { extname, join, normalize } from 'node:path';
import { db, newId } from '../lib/db.js';
import { generateLesson, generateBank, buildSim, wrapSim, editSim, improveBlock } from '../lib/generate.js';
import { findResources } from '../lib/resources.js';
import { verifyKeys, review, questionsOf } from '../lib/keycheck.js';
import { canCheck, checkSim } from '../lib/simcheck.js';
import { queueSimCheck } from '../lib/simrecheck.js';
import { renderSim } from '../lib/simspec.mjs';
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
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, authRead, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log } from '../lib/shared.js';

// New bytes make the old verdict meaningless, and nothing else re-runs the check: the editor page has
// no check page and never posts a verdict, so a published fix kept the previous version's failure and
// the dashboard kept its warning chip for a sim that now passes. Run the check here, off the response
// path, and write the result the row and the chip read.
export default async function (req, res, u, p) {
  let m;
  if ((m = p.match(/^\/api\/resources\/(\w+)\/(\w+)$/))) return json(res, 200, getRes(m[1], m[2]));
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/lesson$/))) {
    const r = authRead(req, m[1], u.searchParams.get('key')); if (!r) return json(res, 403, { error: 'wrong key' });
    const l = JSON.parse(r.lesson); let d2 = false; l.blocks.forEach((x, k) => { if (!x.id || typeof x.id !== 'string') { x.id = 'b' + (k + 1); d2 = true; } }); if (d2) db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    let topicFlag = '', topicChipLabel = ''; try { const d = topicDrift(l, l.title || r.title || r.topic); if (d.drift) { topicFlag = d.message; topicChipLabel = topicChip(l); } } catch {}
    return json(res, 200, { title: l.title || r.title || r.topic, level: l.level, concepts: l.concepts, blocks: l.blocks, topic_flag: topicFlag, topic_chip: topicChipLabel });
  }
  if ((m = p.match(/^\/api\/assignments\/([\w-]+)\/block-add$/)) && req.method === 'POST') {
    const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const ins = String(b.instruction || '').trim().slice(0, 800); if (!ins) return json(res, 400, { error: 'say what the new section should cover' });
    const l = JSON.parse(a.lesson); l.blocks.forEach((x, k) => { if (!x.id || typeof x.id !== 'string') x.id = 'b' + (k + 1); });
    let nb; try { nb = await improveBlock({ type: 'text', heading: 'New section', body: 'Write a short new section for students.' }, ins, null, l); } catch (e) { return (console.error('[block-add]', e.message), json(res, 502, { error: 'Could not write the section right now. Try again.' })); }
    if (!nb || nb.type !== 'text') return json(res, 502, { error: 'Could not write the section right now. Try again.' });
    let n = l.blocks.length + 1; while (l.blocks.some((x) => x.id === 'b' + n)) n++; nb.id = 'b' + n;
    const at = Math.max(0, Math.min(l.blocks.length, l.blocks.findIndex((x) => x.id === b.after) + 1 || l.blocks.length)); l.blocks.splice(at, 0, nb);
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    return json(res, 200, { ok: true, id: nb.id });
  }
  // Undo for a removed block. The delete used to be deferred eight seconds in the page so that Undo
  // could cancel it, which meant leaving the page silently kept the block: the control said it had
  // removed something it never removed. The delete is immediate now, and this puts the block back
  // where it was.
  if ((m = p.match(/^\/api\/assignments\/([\w-]+)\/block-restore$/)) && req.method === 'POST') {
    const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const nb = b.block; if (!nb || !nb.id || !nb.type) return json(res, 400, { error: 'no block to restore' });
    const l = JSON.parse(a.lesson);
    if ((l.blocks || []).some((x) => x && x.id === nb.id)) return json(res, 200, { ok: true, already: true });
    const at = Math.max(0, Math.min((l.blocks || []).length, Number.isFinite(+b.index) ? +b.index : (l.blocks || []).length));
    l.blocks.splice(at, 0, nb);
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    return json(res, 200, { ok: true });
  }
  if ((m = p.match(/^\/api\/assignments\/([\w-]+)\/block\/([\w-]+)\/(improve|save|delete)$/)) && req.method === 'POST') {
    const b = await body(req); const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const l = JSON.parse(a.lesson); let dirty = false; l.blocks.forEach((x, k) => { if (!x.id || typeof x.id !== 'string') { x.id = 'b' + (k + 1); dirty = true; } });
    if (dirty) db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    let i = l.blocks.findIndex((x) => x.id === m[2]);
    if (i < 0 && /^b(\d+)$/.test(m[2])) { const k = Number(m[2].slice(1)) - 1; if (l.blocks[k]) i = k; }
    if (i < 0) return json(res, 404, { error: 'That block is gone. Reload the editor and try again.' });
    if (m[3] === 'improve') {
      if (!String(b.instruction || '').trim()) return json(res, 400, { error: 'say what to change' });
      if (l.blocks[i].type === 'sim') return json(res, 400, { error: 'use the simulation route' });
      try { return json(res, 200, { block: await improveBlock(l.blocks[i], String(b.instruction).slice(0, 800), b.pin || null, l) }); } catch (e) { return (console.error('[improve]', e.message), json(res, 502, { error: 'Could not improve this block right now. Try again.' })); }
    }
    if (m[3] === 'delete') {
      if (l.blocks.length <= 3) return json(res, 400, { error: 'keep at least 3 blocks' });
      const rest = l.blocks.filter((_, k) => k !== i);
      if (rest.filter((x) => x.type === 'question').length < 3) return json(res, 400, { error: 'keep at least 3 questions' });
      l.blocks = rest;
    } else {
      const nb = b.block; if (!nb || nb.id !== l.blocks[i].id || nb.type !== l.blocks[i].type) return json(res, 400, { error: 'bad block' });
      l.blocks[i] = nb;
    }
    db.prepare('UPDATE assignments SET lesson=? WHERE id=?').run(JSON.stringify(l), m[1]);
    return json(res, 200, { ok: true });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/sims$/))) {
    if (!authRead(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
    const out = db.prepare('SELECT sim_id, html, verified, rounds, vnote, verdict, verdict_at FROM sims WHERE aid=?').all(m[1]).map((x) => ({
      sim_id: x.sim_id, verified: x.verified, rounds: x.rounds, vnote: x.vnote, verdict: x.verdict, verdict_at: x.verdict_at, title: JSON.parse(getA(m[1]).lesson).blocks.find((b) => b.id === x.sim_id)?.title,
      versions: db.prepare('SELECT v, note, ts, (html = ?) AS published FROM sim_versions WHERE aid=? AND sim_id=? ORDER BY v').all(x.html, m[1], x.sim_id),
    }));
    return json(res, 200, out);
  }
  // The sim check runs in the teacher's browser; this is where its verdict comes back. The nonce
  // endpoint hands the page one per sim, and a verdict is only stored when it is about the bytes
  // the server is holding (lib/simverdict.js).
  // The page a teacher's browser loads to check a sim. It carries our shims and our driver, embeds
  // the sim in a hidden frame, and posts the verdict to the route below.
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/sim\/(\w+)\/checkpage$/)) && req.method === 'GET') {
    if (!authA(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
    const s2 = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]); if (!s2) return json(res, 404, { error: 'no sim' });
    const nonce = issueNonce(m[1], m[2]);
    const postTo = '/api/assignments/' + m[1] + '/sim/' + m[2] + '/verdict?key=' + encodeURIComponent(String(u.searchParams.get('key') || ''));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(checkPageHtml({ simHtml: s2.html, hash: simHash(s2.html), nonce, postTo }));
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/sim\/(\w+)\/nonce$/)) && req.method === 'POST') {
    const b = await body(req); if (!authA(req, m[1], b.key)) return json(res, 403, { error: 'wrong key' });
    const s2 = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]); if (!s2) return json(res, 404, { error: 'no sim' });
    return json(res, 200, { nonce: issueNonce(m[1], m[2]), hash: simHash(s2.html) });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/sim\/(\w+)\/verdict$/)) && req.method === 'POST') {
    // The page carries the key in its post URL, so read it from there as well as from the body.
    const b = await body(req); if (!authA(req, m[1], b.key || u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
    const s2 = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]); if (!s2) return json(res, 404, { error: 'no sim' });
    const v = readVerdict(b, s2.html, m[1], m[2]);
    if (!v.ok) { console.warn('[simverdict] refused:', m[1], m[2], v.why); return json(res, 400, { error: v.why }); }
    consumeNonce(m[1], m[2]);
    db.prepare('UPDATE sims SET verdict=?, verdict_hash=?, verdict_at=? WHERE aid=? AND sim_id=?').run(v.verdict, v.hash, v.at, m[1], m[2]);
    console.log('[simverdict]', m[1], m[2], v.verdict, v.problems.length ? v.problems.slice(0, 2).join(' | ') : 'clean');
    return json(res, 200, { ok: true, verdict: v.verdict });
  }
  if ((m = p.match(/^\/api\/simver\/(\w+)\/(\w+)\/(\d+)$/))) {
    if (!authRead(req, m[1], u.searchParams.get('key'))) { res.writeHead(403); return res.end('wrong key'); }
    const v = db.prepare('SELECT html FROM sim_versions WHERE aid=? AND sim_id=? AND v=?').get(m[1], m[2], Number(m[3]));
    if (!v) { res.writeHead(404); return res.end('no version'); }
    if (u.searchParams.get('raw')) return json(res, 200, { html: v.html });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
    return res.end(wrapSim(v.html));
  }
  // Rebuild a sim from its own spec, with no model in the loop. A sim block that carries a
  // structured spec (a meet, a table, a graph) is arithmetic plus a renderer: the crossing, the
  // slopes and the readouts are derived, so re-rendering it is deterministic and costs nothing. The
  // only way to rebuild a sim used to be to ask a model to write it again, which is how a picture
  // and the prose above it ended up stating two different equilibria.
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/sim\/(\w+)\/rerender$/)) && req.method === 'POST') {
    const b = await body(req);
    const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const l = JSON.parse(a.lesson);
    const block = (l.blocks || []).find((x) => x && x.type === 'sim' && x.id === m[2]);
    if (!block) return json(res, 404, { error: 'no sim block' });
    const spec = block.spec;
    if (!spec || typeof spec !== 'object' || !spec.type) {
      return json(res, 400, { error: 'this simulation has no structured spec to rebuild from, so it can only be rebuilt by a model' });
    }
    const html = renderSim(spec);
    if (!html || html.length < 2000) return json(res, 500, { error: 'the renderer produced nothing usable' });
    db.prepare('UPDATE sims SET html=?, verdict=NULL, verdict_hash=NULL, verdict_at=NULL WHERE aid=? AND sim_id=?').run(html, m[1], m[2]);
    queueSimCheck(m[1], m[2], html);
    return json(res, 200, { ok: true, bytes: html.length });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/sim\/(\w+)\/(edit|save|publish)$/)) && req.method === 'POST') {
    const b = await body(req);
    const a = authA(req, m[1], b.key); if (!a) return json(res, 403, { error: 'wrong key' });
    const cur = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(m[1], m[2]); if (!cur) return json(res, 404, { error: 'no sim' });
    const nextV = () => (db.prepare('SELECT max(v) m FROM sim_versions WHERE aid=? AND sim_id=?').get(m[1], m[2]).m || 0) + 1;
    if (m[3] === 'publish') {
      const v = db.prepare('SELECT html FROM sim_versions WHERE aid=? AND sim_id=? AND v=?').get(m[1], m[2], Number(b.v)); if (!v) return json(res, 404, { error: 'no version' });
      // A new version is new bytes: the old verdict was about the old bytes, so it goes. The teacher
      // page re-runs the check for a sim with no verdict, which is the same path as a first check.
      db.prepare('UPDATE sims SET html=?, verdict=NULL, verdict_hash=NULL, verdict_at=NULL WHERE aid=? AND sim_id=?').run(v.html, m[1], m[2]);
      queueSimCheck(m[1], m[2], v.html);
      return json(res, 200, { ok: true });
    }
    let html, note, problems = [];
    if (m[3] === 'save') { html = String(b.html || ''); note = b.note || 'Edited by hand'; if (!/<html|<!doctype/i.test(html)) return json(res, 400, { error: 'not an HTML document' }); }
    else {
      if (!b.instruction?.trim()) return json(res, 400, { error: 'say what to change' });
      const base = db.prepare('SELECT html FROM sim_versions WHERE aid=? AND sim_id=? AND v=?').get(m[1], m[2], Number(b.base_v)) || cur;
      const r = await editSim(base.html, b.instruction.trim(), JSON.parse(a.lesson));
      html = r.html; note = 'Asked: ' + b.instruction.trim().slice(0, 140); problems = r.problems;
    }
    if (m[3] === 'save' && canCheck()) { try { problems = await checkSim(wrapSim(html)); } catch { problems = ['The check could not run right now, so this version was not tested.']; } }
    const v = nextV();
    db.prepare('INSERT INTO sim_versions(aid,sim_id,v,html,note,ts) VALUES(?,?,?,?,?,?)').run(m[1], m[2], v, html, note, Date.now());
    // A saved version is not the one students see until it is published, so this only records what
    // the check says about these bytes; the publish above is what makes them live and re-checked.
    return json(res, 200, { v, problems });
  }
  if ((m = p.match(/^\/api\/assignments\/(\w+)\/resources$/))) {
    // A read-only key may READ this list and may not change it. This POST used authRead, which
    // accepts the read-only key, so anyone holding a read-only link could remove or add resources on
    // the assignment: the page rendered the buttons, and the server took them. Reading and writing
    // are two different grants and the key that only reads must not reach the write path.
    if (req.method === 'POST') {
      const b = await body(req);
      if (!authA(req, m[1], b.key)) return json(res, 403, { error: 'wrong key' });
      const cur = db.prepare('SELECT data FROM resources WHERE aid=? AND qid=?').get(m[1], b.qid);
      if (!cur) return json(res, 404, { error: 'no such question' });
      const d = JSON.parse(cur.data);
      if (b.remove) d.items = d.items.filter((x) => x.url !== b.remove);
      if (b.add && /^https?:\/\//.test(b.add.url || '')) d.items.unshift({ kind: 'link', title: String(b.add.title || b.add.url).slice(0, 120), channel: 'Added by teacher', url: b.add.url });
      db.prepare('UPDATE resources SET data=? WHERE aid=? AND qid=?').run(JSON.stringify(d), m[1], b.qid);
      return json(res, 200, { ok: true });
    }
    if (!authRead(req, m[1], u.searchParams.get('key'))) return json(res, 403, { error: 'wrong key' });
    const lesson = JSON.parse(getA(m[1]).lesson);
    return json(res, 200, lesson.concepts.map((c) => ({ qid: 'c:' + c.id, stem: c.name, concept: c.name, items: getRes(m[1], 'c:' + c.id) })));
  }
  return false;
}
