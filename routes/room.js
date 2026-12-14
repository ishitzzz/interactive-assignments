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
import { flushRooms, attachChallenge, makeChallenge, getChallenge, leaderboard, createRoom, createGroupRoom, onlineNames, getRoom, viewOf, subscribe, join as joinRoom, act as roomAct, ephemeral, broadcast, persistRoom, dropMember, pruneGhostMembers, helperAnswer, helperSetOn, helperHuman, helperStep, startHelperWatch, looksStuck, asksForSim, helperMakeSim } from '../lib/room.js';
import { groupView } from '../lib/collab.js';
import { inviteName, uninviteName, getCollab, setFlags, setGroups, autoGroups, groupOf, canEnter, findGroupRoom } from '../lib/collab.js';
import { signup, loginAsync, hashPwAsync, purgeSessions, startSession, cookieFor, clearCookie, userFrom, endSession } from '../lib/auth.js';
import { cleanName, cleanStudent, PORT, PUB, MIME, tries, throttled, json, body, getRes, authA, CEV, iceCache, iceServers, studentNames, getA, setJob, runStages, statsCache, statsFor, runningJobs, runGeneration, studentView, log } from '../lib/shared.js';

export default async function (req, res, u, p) {
  let m;
  if ((m = p.match(/^\/api\/room\/(\w+)\/(state|stream|act|cursor|chat|rtc|challenge|ice|cev)$/))) {
    const st = getRoom(m[1]); if (!st) return json(res, 404, { error: 'no such room' });
    const name = cleanStudent(u.searchParams.get('name'));
    const tok = String(u.searchParams.get('tok') || req.headers['x-ia-token'] || '');
    if (name && !u.searchParams.get('watch') && (m[2] === 'state' || m[2] === 'stream')) { const g = tokens.gate(st, name, tok); if (g) return json(res, g.status, { error: g.error }); }
    if (m[2] === 'state') { if (name && !u.searchParams.get('watch') && u.searchParams.get('join') === '1' && !joinRoom(st, name)) return json(res, 403, { error: 'You are not part of this group room.' }); let v; try { v = viewOf(st, name); } catch (e) { console.error('[room] view failed for', m[1], e.message); return json(res, 404, { error: 'no such room' }); } if (name && !u.searchParams.get('watch') && u.searchParams.get('join') === '1') { const t = tokens.issue(st, name); if (t) v = { ...v, tok: t }; } return json(res, 200, v); }
    if (m[2] === 'stream') {
      const watch = u.searchParams.get('watch');
      if (watch && !authA(req, st.aid, u.searchParams.get('key'))) return json(res, 403, { error: 'only the teacher can watch' });
      if (!name && !watch) return json(res, 400, { error: 'name' });
      if (!watch) {
        if (!joinRoom(st, name)) return json(res, 403, { error: 'You are not part of this group room.' });
        if (st.group) { const was = (db.prepare("SELECT 1 FROM events WHERE aid=? AND student=? AND type='member_joined' AND data LIKE ?").get(st.aid, name, '%' + st.group.id + '%')); log(st.aid, name, was ? 'member_reconnected' : 'member_joined', null, { room: st.id, group_id: st.group.id }); res.on('close', () => log(st.aid, name, 'member_left', null, { room: st.id, group_id: st.group.id })); }
        else { log(st.aid, name, 'start', null, { room: st.id, joined: true }); log(st.aid, name, 'block_view', st.seq[st.idx], { room: st.id, first: true }); }
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 2000\n' + ': ' + ' '.repeat(2048) + '\n\n');
      subscribe(st, watch ? '\u0000teacher' : name, res);
      const ka = setInterval(() => res.write(': k\n\n'), 12000); res.on('close', () => clearInterval(ka));
      return;
    }
    const b = await body(req); let who = cleanName(b.name);
    const isT = (m[2] === 'chat' || m[2] === 'rtc') && b.key && authA(req, st.aid, String(b.key));
    if (isT) who = 'Teacher';
    if (!who || (!isT && !st.members[who])) return json(res, 403, { error: 'not in this room' });
    if (!isT) { const g = tokens.gate(st, who, tok); if (g) return json(res, g.status, { error: g.error }); }
    if (st.group && !isT && (!getCollab(st.aid).enabled || st.group.removed?.[who] || (!canEnter(st, who) && !st.members[who]))) return json(res, 403, { error: 'not in this group' });
    if (m[2] === 'ice') return json(res, 200, { iceServers: await iceServers() });
    if (m[2] === 'cev') {
      if (!st.group || isT) return json(res, 400, { error: 'group rooms only' });
      const t = String(b.type || ''); if (!CEV.has(t)) return json(res, 400, { error: 'bad type' });
      const d = { room: st.id, group_id: st.group.id }; if (b.data && typeof b.data === 'object') for (const [k, v] of Object.entries(b.data).slice(0, 12)) d[String(k).slice(0, 24)] = typeof v === 'number' ? v : String(v).slice(0, 60);
      if (t === 'chat_sent') d.len = Number(b.data?.len) || 0;
      log(st.aid, who, t, b.qid ? String(b.qid).slice(0, 40) : null, d); return json(res, 200, { ok: true });
    }
    if (m[2] === 'rtc' && st.group) { const gv = groupView(st); if (!gv.voice || st.group.removed?.[who]) return json(res, 403, { error: 'voice is off' }); }
    if (m[2] === 'cursor') { ephemeral(st, 'cur', { name: who, x: b.x, y: b.y, tab: b.tab }); return json(res, 200, {}); }
    if (m[2] === 'rtc') { ephemeral(st, 'rtc', { from: who, to: b.to ? String(b.to).slice(0, 40) : null, kind: String(b.kind || '').slice(0, 12), data: b.data ?? null }); return json(res, 200, {}); }
    if (m[2] === 'chat' && b.toggle) { if (isT) return json(res, 403, { error: 'students only' }); helperSetOn(st, !!b.on); return json(res, 200, { ok: true }); }
    if (m[2] === 'chat') {
      const text = String(b.text || '').trim().slice(0, 500); if (!text) return json(res, 400, { error: 'empty' });
      const msg = { id: newId(4), from: who, text, ts: Date.now() };
      (st.chat ??= []).push(msg); if (st.chat.length > 200) st.chat.shift(); persistRoom(st); ephemeral(st, 'chat', msg);
      const solo = !isT && Object.keys(st.members || {}).length === 1;
      const hm = (b.helper || solo) && !isT ? [text, text] : text.match(/^@helper\b\s*(.*)$/is);
      if (hm) {
        st.helperCalls = (st.helperCalls || 0) + 1;
        if (st.helperCalls > 40 || overLimit('helper|ip|' + clientIp(req), 200, 3600000)) { json(res, 200, { ok: true }); const r3 = { id: newId(4), from: 'Helper', text: 'I have answered a lot of questions in this lesson. Try the hint on the question, or ask your teacher.', ts: Date.now(), bot: true }; st.chat.push(r3); persistRoom(st); ephemeral(st, 'chat', r3); return; }
        json(res, 200, { ok: true });
        // A request for a simulation builds one through the same check as everything else, instead of
        // answering with prose about simulations. The reply says what it made in one line.
        if (asksForSim(hm[1])) { helperMakeSim(st, who, String(b.bid || st.seq[st.idx] || '').slice(0, 40), hm[1], log).catch((e) => console.warn('[helper sim route]', e.message)); return; }
        helperAnswer(st, who, String(b.bid || st.seq[st.idx] || '').slice(0, 40), hm[1] || 'Help me with this lesson.').then((t) => { const r2 = { id: newId(4), from: 'Helper', text: t, ts: Date.now(), bot: true }; st.chat.push(r2); if (st.chat.length > 200) st.chat.shift(); persistRoom(st); ephemeral(st, 'chat', r2); }).catch(() => { const r2 = { id: newId(4), from: 'Helper', text: 'I could not answer just now. Try again in a moment.', ts: Date.now(), bot: true }; st.chat.push(r2); ephemeral(st, 'chat', r2); });
        return;
      }
      if (!isT && !(b.helper)) { helperHuman(st); if (looksStuck(text)) setTimeout(() => helperStep(st, 'chat', log).catch(() => {}), 2500); }
      return json(res, 200, { ok: true });
    }
    if (m[2] === 'challenge') {
      if (isT) return json(res, 403, { error: 'students only' });
      const c = getChallenge(String(b.code || '')); if (!c || c.aid !== st.aid) return json(res, 400, { error: 'bad challenge' });
      if (st.ch) return json(res, 400, { error: 'challenge already running' });
      attachChallenge(st, c.code, c.minutes);
      return json(res, 200, { ok: true });
    }
    const r = roomAct(st, who, b, (type, block, data) => { const as = data && data.as; if (as) { data = { ...data }; delete data.as; } return log(st.aid, as || who, type, block, data); });
    return json(res, r.error ? 400 : 200, r);
  }
  return false;
}
