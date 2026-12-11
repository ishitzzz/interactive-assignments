// The sim check, run in the teacher's own browser.
//
// The server has no browser, and shipping one in the image does not fit a free instance's start
// window. So the check runs where a real Chrome already exists: the teacher's machine. This module
// builds the page that does it. It embeds the sim in a hidden frame, puts our shims and our driver
// in that frame, runs them, and posts the verdict back to the server with the nonce it was given.
//
// The driver and the shims are ours, served from our origin. The verdict is bound to the hash of the
// exact sim it ran and to a single-use nonce, so the server can refuse a verdict that is about a
// different sim. That does not make a forged client impossible, because the client holds the sim.
// It makes it useless: a forged verdict only serves a sim to the person who forged it.
import { PUMP_SHIMS } from './simcheck-core.js';
import { KEY_DRIVE } from './simkey.js';

// JSON that is safe inside a <script> block: a literal </script> in the sim would end the inline
// script early and the page would die with a syntax error before it ran the check.
const j = (x) => JSON.stringify(x).replace(/<\//g, '<\\/');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function checkPageHtml({ simHtml, hash, nonce, postTo, ms = 20000 }) {
  // The shims must be in the frame before the sim's own script runs, so they go at the top of the
  // frame document rather than after it.
  const framed = (() => {
    const shims = '<script>' + PUMP_SHIMS + '<\/script>';
    if (/<head[^>]*>/i.test(simHtml)) return simHtml.replace(/<head[^>]*>/i, (m) => m + shims);
    if (/<html[^>]*>/i.test(simHtml)) return simHtml.replace(/<html[^>]*>/i, (m) => m + '<head>' + shims + '</head>');
    return shims + simHtml;
  })();
  return `<!doctype html><meta charset="utf-8"><title>Checking this simulation</title>
<body style="font:15px system-ui;color:#21242c;padding:24px">
<p id="line">Checking the simulation in this browser…</p>
<iframe id="frame" style="position:fixed;left:-10000px;top:0;width:420px;height:700px;border:0"></iframe>
<script>
const DRIVE = ${j(KEY_DRIVE)};
const HASH = ${j(hash)};
const NONCE = ${j(nonce)};
const POST_TO = ${j(postTo)};
const MS = ${Number(ms) || 20000};
const line = document.getElementById('line');
const frame = document.getElementById('frame');
function done(problems, notes, why) {
  const body = { hash: HASH, nonce: NONCE, problems: problems || [], notes: notes || [] };
  if (why) body.notes = (body.notes || []).concat([why]);
  line.textContent = problems && problems.length ? 'This simulation has a problem.' : 'This simulation checks out.';
  fetch(POST_TO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().catch(() => ({})))
    .then((j) => { line.textContent += j && j.ok ? '' : ' (the result could not be recorded)'; if (parent !== window) parent.postMessage({ simCheck: true, ok: !!(j && j.ok), verdict: j && j.verdict, problems: body.problems }, '*'); })
    .catch(() => { line.textContent += ' (the result could not be sent)'; });
}
const wd = setTimeout(() => done(['the simulation never finished running in the browser; it was stopped'], [], 'timeout'), MS);
frame.onload = async () => {
  try {
    const w = frame.contentWindow;
    const r = await w.eval(DRIVE);
    clearTimeout(wd);
    done((r && r.problems) || [], (r && r.notes) || []);
  } catch (e) {
    clearTimeout(wd);
    done(['the check could not run in this browser: ' + String(e && e.message || e)], []);
  }
};
frame.srcdoc = ${j(framed)};
<\/script>`;
}

export { esc };
