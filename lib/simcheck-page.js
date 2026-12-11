// The sim check, run in the teacher's own browser.
//
// The server has no browser, and shipping one in the image does not fit a free instance's start
// window. So the check runs where a real Chrome already exists: the teacher's machine. This module
// builds the page that does it.
//
// Two phases, the same two the server check runs: a normal page load, then the sim mounted into a
// page whose load has already finished. A sim that only initialises from DOMContentLoaded works in
// the first and dies in the second, and a student would get the dead one. JS errors and console
// errors are collected in both phases.
//
// The driver and the shims are ours, served from our origin. DRIVE_SRC is the same driver the
// server's own browser check runs (lib/simcheck-core.js), not the answer-key driver: those are two
// different rule sets, and running the wrong one is how a check passes everything.
//
// The verdict is bound to the hash of the exact sim it ran and to a single-use nonce, so the server
// can refuse a verdict that is about a different sim. That does not make a forged client impossible,
// because the client holds the sim. It makes it useless: a forged verdict only serves a sim to the
// person who forged it.
import { PUMP_SHIMS, DRIVE_SRC, MOUNT_SRC } from './simcheck-core.js';

// JSON that is safe inside a <script> block: a literal </script> in the sim would end the inline
// script early and the page would die with a syntax error before it ran the check.
const j = (x) => JSON.stringify(x).replace(/<\//g, '<\\/');

// Runs before the sim's own script: records JS errors and console errors so the check can report
// them the way the server check does.
const ERR_CAPTURE = `(() => {
  window.__errs = [];
  window.addEventListener('error', (e) => { try { window.__errs.push(String((e && e.message) || e)); } catch (x) {} });
  const ce = console.error;
  console.error = (...a) => { try { window.__errs.push(a.map((x) => String(x)).join(' ')); } catch (x) {} try { ce.apply(console, a); } catch (x) {} };
})();`;

export function checkPageHtml({ simHtml, hash, nonce, postTo, ms = 25000 }) {
  // The shims must be in the frame before the sim's own script runs, so they go at the top of the
  // frame document rather than after it.
  const framed = (() => {
    const head = '<script>' + ERR_CAPTURE + '<\/script><script>' + PUMP_SHIMS + '<\/script>';
    if (/<head[^>]*>/i.test(simHtml)) return simHtml.replace(/<head[^>]*>/i, (m) => m + head);
    if (/<html[^>]*>/i.test(simHtml)) return simHtml.replace(/<html[^>]*>/i, (m) => m + '<head>' + head + '</head>');
    return head + simHtml;
  })();
  return `<!doctype html><meta charset="utf-8"><title>Checking this simulation</title>
<body style="font:15px system-ui;color:#21242c;padding:24px">
<p id="line">Checking the simulation in this browser…</p>
<iframe id="frame" style="position:fixed;left:-10000px;top:0;width:420px;height:700px;border:0"></iframe>
<script>
const DRIVE = ${j(DRIVE_SRC)};
const MOUNT = ${j(MOUNT_SRC)};
// Injected into an already-loaded document by eval, so this is code, not script tags.
const SHIMS = ${j(ERR_CAPTURE + PUMP_SHIMS)};
const SIM = ${j(simHtml)};
const FRAMED = ${j(framed)};
const HASH = ${j(hash)};
const NONCE = ${j(nonce)};
const POST_TO = ${j(postTo)};
const MS = ${Number(ms) || 25000};
const line = document.getElementById('line');
const frame = document.getElementById('frame');

function frameWith(srcdoc) {
  return new Promise((resolve) => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;height:700px;border:0';
    f.onload = () => resolve(f);
    f.srcdoc = srcdoc;
    document.body.appendChild(f);
  });
}

function errsOf(w) { try { return (w.__errs || []).map((e) => 'JS error: ' + String(e).slice(0, 150)); } catch (e) { return []; } }

async function phaseLoad() {
  const f = await frameWith(FRAMED);
  const w = f.contentWindow;
  const r = await w.eval(DRIVE);
  return { problems: (r && r.problems) || [], notes: (r && r.notes) || [], errs: errsOf(w) };
}

async function phaseLate() {
  const f = await frameWith('<!doctype html><html><head></head><body></body></html>');
  const w = f.contentWindow;
  w.eval(SHIMS);
  w.eval('(' + MOUNT + ')(' + JSON.stringify(SIM) + ')');
  const r = await w.eval(DRIVE);
  return { problems: (r && r.problems) || [], notes: (r && r.notes) || [], errs: errsOf(w) };
}

function done(problems, notes, why, couldNotRun) {
  const body = { hash: HASH, nonce: NONCE, problems: problems || [], notes: notes || [], couldNotRun: !!couldNotRun };
  if (why) body.notes = (body.notes || []).concat([why]);
  line.textContent = (problems && problems.length) ? 'This simulation has a problem.' : 'This simulation checks out.';
  fetch(POST_TO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().catch(() => ({})))
    .then((res) => { line.textContent += res && res.ok ? '' : ' (the result could not be recorded)'; if (parent !== window) parent.postMessage({ simCheck: true, ok: !!(res && res.ok), verdict: res && res.verdict, problems: body.problems }, '*'); })
    .catch(() => { line.textContent += ' (the result could not be sent)'; });
}

const wd = setTimeout(() => done(['the check could not finish in this browser; it was stopped'], [], 'timeout', true), MS);
(async () => {
  try {
    const a = await phaseLoad();
    const b = await phaseLate();
    clearTimeout(wd);
    done([].concat(a.problems, a.errs, b.problems.map((p) => 'when the sim is added to a page that already loaded: ' + p), b.errs), [].concat(a.notes, b.notes));
  } catch (e) {
    clearTimeout(wd);
    done(['the check could not run in this browser: ' + String((e && e.message) || e)], [], '', true);
  }
})();
<\/script>`;
}
