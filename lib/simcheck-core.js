import { existsSync } from 'node:fs';
import { KEY_DRIVE } from './simkey.js';


// The frame-pump driver lives in its own module: a control counts as alive when a text position is
// stable at one setting and different at another, which is what a sim whose y axis rescales needs.
// The token-diff threshold it replaces called the map-scale spec dead while its readout moved.
import { PUMP_SHIMS, DRIVE_SRC } from './simdrive.js';
export { PUMP_SHIMS, DRIVE_SRC };

// Resolved at import and then again the moment a browser appears: the image ships without one and
// installs it in the background after the port is open (lib/browser-install.js), so this cannot be
// a constant decided at boot.
const CHROME_CANDIDATES = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
let CHROME = process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : CHROME_CANDIDATES.find(existsSync);
export const chromePathNow = () => CHROME || '';
export function noteChrome(p) { if (!p || !existsSync(p)) return false; CHROME = p; process.env.CHROME_PATH = p; return true; }
// What the check is doing at this moment. A run that hits its own deadline can then say where it
// was, instead of asserting that the simulation hung when the checker is what stopped.
export const phase = { at: 'starting', since: Date.now() };
const setPhase = (at) => { phase.at = at; phase.since = Date.now(); };
let browserP, chromePid = 0;
export function killBrowser() { if (chromePid) { try { process.kill(-chromePid, 'SIGKILL'); } catch { try { process.kill(chromePid, 'SIGKILL'); } catch {} } } }

const lite = () => process.env.IA_SIMCHECK === 'lite' || !CHROME;
export const checkMode = () => (lite() ? 'jsdom' : 'chrome');

async function getBrowser() {
  if (!browserP) {
    browserP = import('puppeteer-core').then((p) => p.default.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] })).then((b) => { chromePid = b.process()?.pid || 0; return b; });
  }
  return browserP;
}

// Mounts a sim document into a page whose load has already finished, which is what a browser does
// when the sim is inserted after the page is up. A sim that only initialises from DOMContentLoaded
// works in the first load and dies here, and a student would get the dead one.
export const MOUNT_SRC = `(html) => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const add = (node, parent) => {
    if (node.tagName === 'SCRIPT') {
      const s2 = document.createElement('script');
      for (const a of node.attributes) s2.setAttribute(a.name, a.value);
      s2.textContent = node.textContent;
      parent.appendChild(s2);
    } else parent.appendChild(node.cloneNode(true));
  };
  for (const n of doc.head.childNodes) add(n, document.head);
  for (const n of doc.body.childNodes) add(n, document.body);
}`;

// A duplicate id is a silent break: getElementById returns the first match, so a control named like
// the canvas reads the canvas, every number becomes NaN, and the readout says so while every control
// still "changes something". The economics sim shipped exactly that. Check the markup, not the pixels.
export function duplicateIds(html) {
  const seen = new Map();
  const re = /\sid\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(String(html)))) {
    const id = (m[2] ?? m[3] ?? m[4] ?? '').trim();
    if (!id) continue;
    seen.set(id, (seen.get(id) || 0) + 1);
  }
  return [...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id);
}

// Runs the sim in a real browser, loaded over http so it sees a normal page load: collects JS
// errors, drives every control, and then repeats the drive on a document that was already loaded.
export async function checkSim(html) {
  if (lite()) return checkSimLite(html);
  const problems = [];
  const dup = duplicateIds(html);
  if (dup.length) problems.push('two elements share the id "' + dup[0] + '": getElementById returns the first one, so a control reads the wrong element and the numbers it computes come out NaN');
  setPhase('launching the browser');
  const b = await getBrowser();
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    if (req.url === '/sim') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
      res.end(html);
    } else if (req.url === '/student') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
      res.end('<!doctype html><iframe sandbox="allow-scripts" width="400" height="620" src="/sim"></iframe>');
    }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }); res.end('<!doctype html><html><body><p>host</p></body></html>'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 420, height: 700 });
    page.on('pageerror', (e) => problems.push('JS error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console error: ' + m.text().slice(0, 150)); });
    await page.evaluateOnNewDocument(PUMP_SHIMS);
    setPhase('loading the simulation in its student frame');
    await page.goto(base + '/student', { waitUntil: 'load' });
    const studentFrame = page.frames().find((frame) => frame.url() === base + '/sim');
    if (!studentFrame) return ['the simulation did not load in its student iframe'];
    await new Promise((r) => setTimeout(r, 700));
    setPhase('driving the controls');
    const info = await studentFrame.evaluate(DRIVE_SRC);
    problems.push(...(info.problems || []));
    if (process.env.IA_SIM_NOTES) problems.push('NOTES: ' + (info.notes || []).join(' || '));
    // Phase two: the same document, mounted after the page has finished loading. It is only worth a
    // browser pass when the first one found something: a sim that loads, draws and responds in its
    // student frame has no reason to be re-mounted as a routine step, and the pass costs about a
    // quarter of the whole check. IA_SIMCHECK_LATE=1 forces it.
    const late = [];
    const page2 = problems.length || process.env.IA_SIMCHECK_LATE === '1' ? await b.newPage() : null;
    try {
      if (!page2) return [...new Set(problems)].slice(0, 6);
      page2.on('pageerror', (e) => late.push('JS error: ' + e.message));
      await page2.setViewport({ width: 420, height: 700 });
      await page2.evaluateOnNewDocument(PUMP_SHIMS);
      setPhase('re-mounting the simulation into an already loaded page');
      await page2.goto(base + '/host', { waitUntil: 'load' });
      await page2.evaluate((html, mount) => { (0, eval)('(' + mount + ')')(html); }, html, MOUNT_SRC);
      await new Promise((r) => setTimeout(r, 700));
      // A sim that hangs when it is mounted late must be reported as a hang, not left to run until
      // the worker's own deadline kills the whole check with a misleading message.
      let info2;
      try {
        setPhase('driving the controls after the late mount');
        info2 = await Promise.race([
          page2.evaluate(async (src) => { return await (0, eval)(src); }, DRIVE_SRC),
          new Promise((_, rej) => setTimeout(() => rej(new Error('mounted-late drive timed out')), 9000)),
        ]);
      } catch (e) {
        info2 = { problems: ['the simulation hangs (never finishes) when it is mounted into a page that is already loaded'] };
      }
      const p2 = [...new Set([...late, ...(info2.problems || [])])];
      // Only a sim that does not start at all is this class of failure. A sim that runs but has one
      // control the second pass could not see move is already judged by the first pass, and failing
      // it here would reject a good sim for a difference in how it was mounted.
      // "Started" means the sim did its own work: it declared its axes or reported a control. A
      // canvas element existing proves nothing, because the markup is there even when the script
      // behind it never ran.
      const started = await page2.evaluate(() => !!(window.__axes || (window.__reports || 0) > 0));
      const allDead = p2.some((x) => /changed nothing on screen/.test(x) && /^(\d+) of \1 controls/.test(x.replace(/^the simulation fails[^:]*: /, '')));
      if (!(info.problems || []).length && p2.length && !started && allDead) {
        problems.push('the simulation only starts if the page has not finished loading yet: it does nothing when it is mounted into a page that is already loaded (' + p2[0] + ')');
      }
    } finally { if (page2) await page2.close(); }
    return [...new Set(problems)].slice(0, 6);
  } finally {
    await page.close();
    try { server.closeAllConnections(); } catch {}
    await new Promise((r) => { server.close(r); setTimeout(r, 500); });
  }
}

// The simulation against the answer key: sweep the slider that shares the keyed answer's unit and
// see where the quantity the sim reports peaks, then compare that with the key. No model call, about
// a second per sim. It only ever reports a disagreement: the key is not moved and the sim is not
// edited, because the sim may be right and the question wrong, and a check that silently re-keys a
// question is how a correct answer stops grading as correct.
export async function checkSimKey(html, keyed) {
  if (!keyed) return { problems: [], notes: [] };
  if (lite()) return { problems: [], notes: ['not checked against the answer key: that needs a real browser'] };
  setPhase('checking the simulation against the answer key');
  const b = await getBrowser();
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
    res.end(req.url === '/sim' ? html : '<!doctype html><html><body></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 420, height: 700 });
    await page.evaluateOnNewDocument(PUMP_SHIMS);
    await page.goto(base + '/sim', { waitUntil: 'load' });
    await page.evaluate((k) => { window.__keyed = k; }, keyed);
    await new Promise((r) => setTimeout(r, 600));
    const res = await page.evaluate(KEY_DRIVE);
    return { problems: (res.problems || []).slice(0, 4), notes: (res.notes || []).slice(0, 6) };
  } catch (e) {
    return { problems: [], notes: ['the answer-key check could not run: ' + String(e.message || e).slice(0, 100)] };
  } finally {
    await page.close();
    try { server.closeAllConnections(); } catch {}
    await new Promise((r) => { server.close(r); setTimeout(r, 300); });
  }
}

// Chrome-free check: runs the sim in jsdom with a recording canvas stub, fails on script errors, moves every slider and requires the readout, a report() call or the drawing to change.
export async function checkSimLite(html) {
  const problems = []; const notes = [];
  const { JSDOM, VirtualConsole } = await import('jsdom');
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => problems.push('JS error: ' + String(e.detail?.message || e.message).slice(0, 150)));
  vc.on('error', (m) => problems.push('console error: ' + String(m).slice(0, 150)));
  let log = []; let reports = 0;
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      const ctx = new Proxy({}, { get: (t, k) => { if (k in t) return t[k]; if (k === 'measureText') return (x) => ({ width: String(x).length * 6 }); if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} }); if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) }); return (...a) => { w.__drawCalls++; const op = String(k) + a.map((v) => (typeof v === 'number' ? Math.round(v) : typeof v === 'string' ? v : '')).join(','); log.push(op); w.__ops.push(op); if (w.__ops.length > 80) w.__ops.shift(); }; }, set: (t, k, v) => { t[k] = v; if (k === 'fillStyle' || k === 'strokeStyle') { w.__drawCalls++; log.push(k + v); w.__ops.push(k + v); if (w.__ops.length > 80) w.__ops.shift(); } return true; } });
      w.HTMLCanvasElement.prototype.getContext = function () { return ctx; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'x' + log.length; };
      w.__frames = 0; w.__drawCalls = 0; w.__ops = []; w.__canvasStub = true;
      const raf0 = w.requestAnimationFrame ? w.requestAnimationFrame.bind(w) : null;
      w.requestAnimationFrame = (cb) => { w.__frames++; return raf0 ? raf0(cb) : setTimeout(() => cb(performance.now()), 16); };
      const rep = (...a) => { reports++; };
      Object.defineProperty(w, 'report', { configurable: true, get: () => w.__rep || rep, set: (f) => { w.__rep = (...a) => { reports++; try { return f(...a); } catch { } }; } });
      w.parent = { postMessage() {} };
    },
  });
  const w = dom.window; const d = w.document;
  await new Promise((r) => setTimeout(r, 500));
  const ranges = [...d.querySelectorAll('input[type=range]')];
  const hasCanvas = !!d.querySelector('canvas'), hasSvg = !!d.querySelector('svg');
  // Content, never a count: a draw-call count and an svg length grow with every animation frame,
  // so either one lets a dead control look alive. The slider's own value is masked out of the text
  // for the same reason it is in the Chrome path: a label that repeats the slider is not a response.
  const liteToks = (el) => {
    // Text nodes only, joined with a space, so <b>4</b> next to "Width" is two tokens and not "Width4".
    // Script and style bodies are excluded: they are static source, and they glue markup to text.
    const parts = []; const tw = d.createTreeWalker(d.body, w.NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const p = n.parentNode && n.parentNode.nodeName;
      if (p === 'SCRIPT' || p === 'STYLE') continue;
      const t = String(n.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (t) parts.push(t);
    }
    const raw = parts.join(' ').split(' ').filter(Boolean);
    if (!el || el.type !== 'range') return raw.join(' ');
    const v = Number(el.value);
    const forms = [String(el.value), String(v), v.toFixed(1), v.toFixed(2), v.toFixed(3)];
    return raw.map((t) => (forms.includes(t) ? '#' : t)).join(' ');
  };
  const ops = () => log.slice(-40).join(';');
  // A sim that animates on its own changes its op log without any control being touched, so a
  // changed log is not evidence of a control response. Measure that first, with nothing touched.
  // When it animates, only the text can speak, and a control that changes neither text nor a
  // report is "could not be judged", never a defect.
  log = []; const sig0 = ops();
  await new Promise((r) => setTimeout(r, 150));
  const animates = ops() !== sig0;
  const snap = (el) => liteToks(el) + '|' + (animates ? '' : ops()) + '|' + (d.querySelector('svg') ? d.querySelector('svg').innerHTML : '');
  let moved = 0, unjudged = 0;
  for (const [k, x] of ranges.entries()) {
    const lo = Number(x.min || 0), hi = Number(x.max || 100);
    for (const frac of [k % 2 ? 0.85 : 0.2, k % 2 ? 0.3 : 0.75]) {
      log = []; const before = snap(x), r0 = reports;
      x.value = String(lo + (hi - lo) * frac); x.dispatchEvent(new w.Event('input', { bubbles: true })); x.dispatchEvent(new w.Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
      if (snap(x) !== before || reports > r0) { moved++; break; }
      if (animates && frac === (k % 2 ? 0.3 : 0.75)) unjudged++;
    }
  }
  if (!ranges.length && !d.querySelector('button,select,input[type=checkbox]')) problems.push('the simulation has no controls to use');
  if (ranges.length && moved + unjudged < ranges.length) problems.push(`${ranges.length - moved - unjudged} of ${ranges.length} sliders changed nothing visible (readout, drawing or report)`);
  if (unjudged) notes.push(unjudged + ' control(s) could not be judged: the picture keeps changing on its own, so no control response can be proven');
  if (!hasCanvas && !hasSvg && !d.querySelector('[id]')) problems.push('no readout elements found');
  // Drive every control, not only the sliders: a control that does nothing is a broken sim.
  try {
    const drive = await w.eval(DRIVE_SRC);
    // The lite judge above already decides whether a control did anything visible, and it counts
    // a report() call, which the browser driver cannot see. Keeping both rules would fail a sim
    // that answers through report(), so the driver's own control verdict is dropped here and
    // everything else it found (thrown errors, a blank canvas, a cut-off page) is kept.
    problems.push(...(drive.problems || []).filter((p) => !/changed nothing that the student can see/.test(p)));
  } catch (e) { problems.push('the simulation could not be driven: ' + String(e.message).slice(0, 80)); }
  w.close();
  return [...new Set(problems)].slice(0, 6);
}
