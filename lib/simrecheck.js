// The browser check is not on the build path. A sim is served the moment its HTML exists, and the
// check runs afterwards and records what it found. This is the one place that does it, so the build,
// the publish path and any later retry all write the same three fields.
import { db } from './db.js';
import { checkSim, canCheck } from './simcheck.js';
import { wrapSim } from './generate.js';

export function recordSimCheck(aid, simId, problems) {
  const row = db.prepare('SELECT rounds, vnote FROM sims WHERE aid=? AND sim_id=?').get(aid, simId) || {};
  // Keep the lane the sim was built in at the front of the note: it is the difference between a tested
  // shape (about a second) and HTML written from scratch (six or more), and the dashboard chip reads it.
  const lane = /^(shape [a-z]+|freeform)/.exec(String(row.vnote || ''));
  const note = (lane ? lane[1] + ' · ' : '') + (problems.length ? ('failed the check: ' + String(problems[0]).slice(0, 300)) : 'passed the check');
  db.prepare('UPDATE sims SET verified=?, rounds=?, vnote=? WHERE aid=? AND sim_id=?')
    .run(problems.length ? 0 : 1, (Number(row.rounds) || 0) + 1, note, aid, simId);
}

// Off the response path on purpose: nothing waits for a browser. A failure here is logged and
// leaves the row as it was, which reads as "not checked yet", not as a pass.
export function queueSimCheck(aid, simId, html) {
  if (!canCheck() || !html) return;
  checkSim(wrapSim(html)).then((problems) => {
    recordSimCheck(aid, simId, problems || []);
    console.log('[simcheck]', aid, simId, (problems || []).length ? 'fail: ' + String(problems[0]).slice(0, 120) : 'pass');
  }).catch((e) => console.warn('[simcheck] could not run', aid, simId, String((e && e.message) || e).slice(0, 160)));
}
