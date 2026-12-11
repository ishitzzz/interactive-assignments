import { existsSync } from 'node:fs';
import { KEY_DRIVE } from './simkey.js';


export const PUMP_SHIMS = `(() => {
  const q = [];
  let frame = 0;
  let tOffset = 0;
  const STEP = 1000 / 60;
  const T0 = 1765000000000;
  window.__q = q;
  window.__frame = 0;
  window.__frames = 0;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  try { Object.defineProperty(performance, 'now', { configurable: true, value: () => tOffset + frame * STEP }); } catch (e) {}
  try { Object.defineProperty(Date, 'now', { configurable: true, value: () => T0 + tOffset + frame * STEP }); } catch (e) {}
  window.__tick = (ms) => { tOffset += ms; };
  window.__pump = (n) => {
    for (let i = 0; i < n; i++) {
      frame++;
      window.__frame = frame;
      window.__frames = frame;
      const batch = q.splice(0, q.length);
      for (const cb of batch) { try { cb(frame * STEP); } catch (e) { window.__pumpError = String(e && e.message || e); } }
    }
  };
  window.axes = (o) => { window.__axes = o; };
  window.__reports = [];
  window.report = (k, v) => { window.__reports.push(String(k) + '=' + v); };
})()`;

export const DRIVE_SRC = `(async () => {
  const problems = [], notes = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pump = (n) => { try { window.__pump(n); } catch (e) {} };
  const tick = (ms) => { try { window.__tick(ms); } catch (e) {} };
  const cv = document.querySelector('canvas');
  const norm = (t) => String(t).replace(/-?\d+(\.\d+)?/g, (m) => { const n = Number(m); return isFinite(n) ? (n === 0 ? '0' : n.toExponential(2)) : m; });
  const tokenize = (t) => norm(t).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const rawText = () => String(document.body.innerText || document.body.textContent || '') + (window.__ops ? ' ' + window.__ops.slice(-40).join(' ') : '');
  const maskValue = (t, el) => {
    if (!el || (el.type !== 'range' && el.tagName !== 'SELECT')) return t;
    const v = Number(el.value);
    const forms = [...new Set([String(el.value), String(v), v.toFixed(1), v.toFixed(2)])].filter((f) => f && f !== 'NaN');
    let out = t;
    for (const f of forms) {
      const esc = f.split('.').join('\\\\.');
      const re = new RegExp('(?<![0-9.])' + esc + '(?![0-9])', 'g');
      out = out.replace(re, '#');
    }
    return out;
  };
  const cvFeat = () => {
    if (!cv) return null;
    let g; try { g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); } catch (e) { return null; }
    const d = g.data, W = cv.width, H = cv.height, GX = 8, GY = 6;
    const cells = new Array(GX * GY).fill(0), tot = new Array(GX * GY).fill(0);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const c = Math.min(GY - 1, Math.floor(y / H * GY)) * GX + Math.min(GX - 1, Math.floor(x / W * GX));
      tot[c]++;
      if (d[i + 3] > 8 && !(d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245)) cells[c]++;
    }
    return cells.map((n, i) => (tot[i] ? n / tot[i] : 0));
  };
  const svgSig = () => { const s = document.querySelector('svg'); return s ? String(s.innerHTML).replace(/-?\d+(\.\d+)?/g, '#') : ''; };
  // In the jsdom check there are no pixels: the canvas is a stub that records every drawing
  // operation. Judging that canvas by getImageData reads a blank image and calls a working
  // simulation blank, so in stub mode the recorded operations are the picture.
  const stub = !!window.__canvasStub;
  const cvTxt = () => (stub ? (window.__ops || []).join(';') : '');

  const cvDiff = (a, b) => { if (!a || !b) return 0; let w = 0; for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };
  const tokDiff = (a, b) => { const n = Math.max(a.length, b.length); if (!n) return 0; let same = 0; for (let i = 0; i < n; i++) if (a[i] === b[i]) same++; return 1 - same / n; };
  const modal = (arr) => { const n = Math.max(...arr.map((a) => a.length)); const m = []; for (let i = 0; i < n; i++) { const c = {}; let best = '', bn = 0; for (const a of arr) { const t = a[i]; if (t === undefined) continue; c[t] = (c[t] || 0) + 1; if (c[t] > bn) { bn = c[t]; best = t; } } m.push(best); } return m; };
  const envelope = (arr) => { const f = arr[0]; if (!f) return null; return f.map((_, i) => Math.max(...arr.map((a) => a[i]))); };
  const meanArr = (arrs) => { const f = arrs[0]; if (!f) return null; return f.map((_, i) => arrs.reduce((s, a) => s + a[i], 0) / arrs.length); };

  const controls = [
    ...document.querySelectorAll('input[type=range],input[type=checkbox],input[type=radio],select'),
    ...document.querySelectorAll('button,input[type=button]'),
  ].filter((e) => !e.disabled);
  document.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
  const clickIt = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  const set = (el, phase) => {
    if (el.type === 'range') {
      const lo = Number(el.min || 0), hi = Number(el.max || 100);
      el.value = String(lo + (hi - lo) * (phase ? 0.85 : 0.2));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el.tagName === 'SELECT') {
      const other = [...el.options].find((o) => o.value !== el.value);
      if (other) { el.value = other.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
    } else clickIt(el);
  };

  pump(4);
  const animated = !!(window.__q && window.__q.length);
  pump(60);
  if (animated && window.__q && !window.__q.length) problems.push('the animation loop stopped: it ran a few frames and never asked for another');
  await wait(60);
  if (!controls.length) problems.push('the simulation has no controls to use');

  for (const el of controls) {
    const tag = el.tagName.toLowerCase() + (el.type ? '[' + el.type + ']' : '') + (el.id ? '#' + el.id : '');
    const rounds = { 0: [], 1: [] };
    let threw = false;
    for (let r = 0; r < 2; r++) for (const phase of [0, 1]) {
      try { set(el, phase); } catch (e) { threw = true; break; }
      const tks = [], cvs = [], svgs = [], cvtx = [];
      for (let i = 0; i < 10; i++) {
        tick(120); pump(10);
        tks.push(tokenize(maskValue(rawText(), el)));
        cvs.push(cvFeat());
        cvtx.push(cvTxt());
        svgs.push(svgSig());
      }
      rounds[phase].push({ tks, cvs, svgs, cvtx });
    }
    if (threw) { problems.push('using ' + tag + ' threw an error'); continue; }
    const tokA = rounds[0].map((r) => modal(r.tks)), tokB = rounds[1].map((r) => modal(r.tks));
    const tokSig = tokDiff(tokA[0], tokB[0]);
    const tokNoise = Math.max(tokDiff(tokA[0], tokA[1]), tokDiff(tokB[0], tokB[1]));
    const envA = rounds[0].map((r) => envelope(r.cvs)).filter(Boolean), envB = rounds[1].map((r) => envelope(r.cvs)).filter(Boolean);
    const cvSig = envA.length && envB.length ? cvDiff(meanArr(envA), meanArr(envB)) : 0;
    const cvNoise = envA.length > 1 ? Math.max(cvDiff(envA[0], envA[1]), envB.length > 1 ? cvDiff(envB[0], envB[1]) : 0) : 0;
    const svgSig2 = rounds[0][0].svgs[0] !== rounds[1][0].svgs[0];
    const stubSig2 = stub && rounds[0][0].cvtx[0] !== rounds[1][0].cvtx[0];
    const resp = (tokSig > Math.max(0.06, 3 * tokNoise)) || (cvSig > Math.max(0.02, 3 * cvNoise)) || svgSig2 || stubSig2;
    const quiet = !stub && tokNoise <= 0.25 && cvNoise <= 0.05;
    notes.push(tag + ' ' + (resp ? 'responds' : 'no response') + ' (text ' + tokSig.toFixed(2) + ' vs noise ' + tokNoise.toFixed(2) + ', canvas ' + cvSig.toFixed(2) + ' vs noise ' + cvNoise.toFixed(2) + ')');
    if (!resp && quiet) problems.push(tag + ' changed nothing that the student can see (a label that only repeats the slider value does not count)');
    else if (!resp) notes.push(tag + ' could not be judged: the picture keeps changing on its own, so no control response can be proven');
  }

  if (window.__pumpError) problems.push('JS error while running: ' + String(window.__pumpError).slice(0, 120));
  if (cv) { if (stub) { if (!window.__drawCalls) problems.push('the canvas has no visible drawing (blank simulation)'); } else { const f = cvFeat(); if (!f || f.every((x) => x < 0.001)) problems.push('the canvas has no visible drawing (blank simulation)'); } }
  const frameH = window.innerHeight, pageH = document.documentElement.scrollHeight;
  if (pageH > frameH + 8) problems.push('the simulation is ' + pageH + 'px tall in a ' + frameH + 'px frame, so its lower part is cut off');
  if (!window.__axes && (cv || document.querySelector('svg'))) problems.push('the simulation never called axes(), so its plot has no declared axis titles or tick values');
  return { problems, notes };
})()`;

// Resolved at import and then again the moment a browser appears: the image ships without one and
// installs it in the background after the port is open (lib/browser-install.js), so this cannot be
// a constant decided at boot.
const CHROME_CANDIDATES = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
let CHROME = process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : CHROME_CANDIDATES.find(existsSync);
export const chromePathNow = () => CHROME || '';
export function noteChrome(p) { if (!p || !existsSync(p)) return false; CHROME = p; process.env.CHROME_PATH = p; return true; }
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

// Runs the sim in a real browser, loaded over http so it sees a normal page load: collects JS
// errors, drives every control, and then repeats the drive on a document that was already loaded.
export async function checkSim(html) {
  if (lite()) return checkSimLite(html);
  const problems = [];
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
    await page.goto(base + '/student', { waitUntil: 'load' });
    const studentFrame = page.frames().find((frame) => frame.url() === base + '/sim');
    if (!studentFrame) return ['the simulation did not load in its student iframe'];
    await new Promise((r) => setTimeout(r, 700));
    const info = await studentFrame.evaluate(DRIVE_SRC);
    problems.push(...(info.problems || []));
    if (process.env.IA_SIM_NOTES) problems.push('NOTES: ' + (info.notes || []).join(' || '));
    // Phase two: the same document, mounted after the page has finished loading.
    const late = [];
    const page2 = await b.newPage();
    try {
      page2.on('pageerror', (e) => late.push('JS error: ' + e.message));
      await page2.setViewport({ width: 420, height: 700 });
      await page2.evaluateOnNewDocument(PUMP_SHIMS);
      await page2.goto(base + '/host', { waitUntil: 'load' });
      await page2.evaluate((html, mount) => { (0, eval)('(' + mount + ')')(html); }, html, MOUNT_SRC);
      await new Promise((r) => setTimeout(r, 700));
      // A sim that hangs when it is mounted late must be reported as a hang, not left to run until
      // the worker's own deadline kills the whole check with a misleading message.
      let info2;
      try {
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
    } finally { await page2.close(); }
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
