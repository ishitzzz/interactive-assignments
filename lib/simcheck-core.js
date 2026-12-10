import { existsSync } from 'node:fs';


export const PUMP_SHIMS = `(() => {
  // The sim's animation clock only advances when the checker pumps a frame, so "nothing moved"
  // is meaningful: background motion cannot be mistaken for a control's response, and a control
  // that only rewrites its own label has nothing else to show.
  const q = [];
  let frame = 0;
  const STEP = 1000 / 60;
  const T0 = 1765000000000;
  window.__q = q;
  window.__frame = 0;
  window.__frames = 0;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  try { Object.defineProperty(performance, 'now', { configurable: true, value: () => frame * STEP }); } catch (e) {}
  try { Object.defineProperty(Date, 'now', { configurable: true, value: () => T0 + frame * STEP }); } catch (e) {}
  window.__pump = (n) => {
    for (let i = 0; i < n; i++) {
      frame++;
      window.__frame = frame;
      window.__frames = frame;
      const batch = q.splice(0, q.length);
      for (const cb of batch) { try { cb(frame * STEP); } catch (e) { window.__pumpError = String((e && e.message) || e); } }
    }
  };
  window.axes = (o) => { window.__axes = o; };
  window.__reports = [];
  window.report = (k, v) => { window.__reports.push(String(k) + '=' + v); };
})()`;

export const DRIVE_SRC = `(async () => {
  const problems = [];
  const notes = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pumped = typeof window.__pump === 'function';
  const pump = (n) => { try { if (pumped) window.__pump(n); } catch (e) {} };
  const cv = document.querySelector('canvas');
  // Numbers are normalised before comparing, so a readout that only differs in digits the slider
  // did not cause is not evidence.
  const digits = (t) => String(t).replace(/-?\\d+(\\.\\d+)?/g, (m) => {
    const n = Number(m); if (!isFinite(n)) return m;
    return n === 0 ? '0' : n.toExponential(2);
  });
  const tokens = () => digits(String(document.body.innerText || document.body.textContent || '').replace(/\\s+/g, ' ').trim()).split(' ').filter(Boolean);
  // A slider that prints its own value is not responding, it is echoing. Mask every display form
  // of the control's own value before comparing text.
  const echoMask = (toks, el) => {
    if (!el || (el.type !== 'range' && el.tagName !== 'SELECT')) return toks;
    const v = Number(el.value);
    const forms = [String(el.value), String(v), v.toFixed(1), v.toFixed(2), v.toFixed(3)].map((x) => digits(x));
    return toks.map((t) => (forms.includes(t) ? '#' : t));
  };
  // Canvas channel. In the headless path the stubbed canvas reports its draw ops, so the channel
  // is the ops themselves (content, never a count). In a real browser it is an 8x6 ink grid.
  const cvFeat = () => {
    if (window.__ops) return window.__ops.slice(-40).join(';');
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
  const svgSig = () => { const s = document.querySelector('svg'); return s ? String(s.innerHTML) : ''; };
  const sample = () => ({ toks: tokens(), cvf: cvFeat(), svg: svgSig() });
  const series = async (k) => {
    const out = [];
    for (let i = 0; i < k; i++) { if (pumped) pump(2); else await wait(90); out.push(sample()); }
    return out;
  };
  const tokDiff = (a, b) => {
    const n = Math.max(a.length, b.length); if (!n) return 0;
    let same = 0; for (let i = 0; i < n; i++) if (a[i] === b[i]) same++;
    return 1 - same / n;
  };
  const cvDiff = (a, b) => {
    if (typeof a === 'string' || typeof b === 'string') return a === b ? 0 : 1;
    if (!a || !b) return 0;
    let worst = 0;
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - (b[i] || 0)));
    return worst;
  };
  const noiseOf = (arr, fn) => { let s = 0, c = 0; for (let i = 1; i < arr.length; i++) { s += fn(arr[i - 1], arr[i]); c++; } return c ? s / c : 0; };
  const meanOf = (arr, pick) => { let s = 0; for (const a of arr) s += pick(a); return arr.length ? s / arr.length : 0; };
  function meanToks(arr) { const m = []; for (let i = 0; i < 12; i++) { const c = {}; let best = '', bn = 0; for (const a of arr) { const t = a.toks[i]; if (t === undefined) continue; c[t] = (c[t] || 0) + 1; if (c[t] > bn) { bn = c[t]; best = t; } } m.push(best); } return m; }
  function meanCv(arr) { const f = arr[0] && arr[0].cvf; if (!f) return f; if (typeof f === 'string') return f; return f.map((_, i) => meanOf(arr, (a) => (a.cvf && typeof a.cvf !== 'string' ? a.cvf[i] : 0))); }
  // The drawing fingerprint must be CONTENT, never a count: a live animation loop makes a count
  // grow every frame, which would let a completely dead control look alive.
  const drawTail = () => {
    if (window.__ops) return window.__ops.slice(-40).join(';');
    if (!cv) return '';
    try {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let n = 0, h = 0;
      for (let i = 0; i < d.length; i += 4 * 53) {
        if (d[i + 3] > 8 && (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245)) n++;
        h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0;
      }
      return n + '/' + h;
    } catch { return ''; }
  };
  // Nothing may touch or cross the canvas edge: a clipped axis label or a curve running off the
  // frame is a broken picture even when the control works. Background colour is sampled at the
  // canvas corner, so a white page is not flagged for being white.
  const edgeTouch = () => {
    if (!cv || window.__ops) return 0;
    try {
      const g = cv.getContext('2d'), W = cv.width, H = cv.height;
      const d = g.getImageData(0, 0, W, H).data;
      const at = (x, y) => (y * W + x) * 4;
      const c0 = at(1, 1);
      const bg = [d[c0], d[c0 + 1], d[c0 + 2]];
      const isBg = (i) => Math.abs(d[i] - bg[0]) < 12 && Math.abs(d[i + 1] - bg[1]) < 12 && Math.abs(d[i + 2] - bg[2]) < 12;
      let n = 0, total = 0;
      const ring = (x, y) => { total++; if (!isBg(at(x, y))) n++; };
      for (let x = 0; x < W; x += 2) { ring(x, H - 1); ring(x, H - 2); ring(x, 0); }
      for (let y = 0; y < H; y += 2) { ring(W - 1, y); ring(0, y); }
      return total ? n / total : 0;
    } catch { return 0; }
  };
  // A button inside a form submits by default, and in the headless path that submit shows up as a
  // document change, which would make a dead button look alive. Block submits for the whole drive
  // and click through a plain event, so the only thing that can move is the sim's own code.
  document.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
  const clickIt = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  const controls = [
    ...document.querySelectorAll('input[type=range],input[type=checkbox],input[type=radio],select'),
    ...document.querySelectorAll('button,input[type=button]')
  ].filter((e) => !e.disabled);
  if (!controls.length) problems.push('the simulation has no controls to use');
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
  // Warm up: let the sim do its first draw, then check the picture exists and the loop keeps going.
  if (pumped) { pump(4); await wait(60); }
  else { await wait(250); }
  if (cv && !window.__ops) {
    const f = cvFeat();
    const ink = Array.isArray(f) ? f.reduce((a, b) => a + b, 0) : 0;
    if (!(ink > 0.001)) problems.push('the canvas has no visible drawing (blank simulation)');
  } else if (cv && window.__ops && !window.__ops.length) {
    problems.push('the canvas has no visible drawing (blank simulation)');
  }
  if (pumped) {
    const asked = window.__q ? window.__q.length : 0;
    pump(60);
    if (asked > 0 && window.__q && !window.__q.length) problems.push('the animation loop stopped after a few frames: it never asked for another');
  } else {
    const frames0 = window.__frames || 0;
    await wait(400);
    const frames1 = window.__frames || 0;
    if (frames0 > 0 && frames1 <= frames0) problems.push('the animation loop stopped after ' + frames0 + ' frames');
  }
  // Every control is driven four times, A then B then A then B. A channel counts as evidence only
  // when it changes with the value AND comes back when the value comes back, and only when that
  // change is bigger than the noise the same value shows on its own.
  let dead = 0, unjudged = 0;
  for (const el of controls) {
    const tag = el.tagName.toLowerCase() + (el.type ? '[' + el.type + ']' : '') + (el.id ? '#' + el.id : '');
    const level = async (phase) => {
      try { set(el, phase); } catch (e) { return null; }
      const s = await series(6);
      return s.map((x) => ({ toks: echoMask(x.toks, el), cvf: x.cvf, svg: x.svg }));
    };
    const A = await level(0), B = await level(1), A2 = await level(0);
    if (!A || !B || !A2) { problems.push('using ' + tag + ' threw an error'); continue; }
    const tokNoise = noiseOf(A, (x, y) => tokDiff(x.toks, y.toks));
    const tokSig = tokDiff(meanToks(A), meanToks(B));
    const cvNoise = noiseOf(A, (x, y) => cvDiff(x.cvf, y.cvf));
    const cvSig = cvDiff(meanCv(A), meanCv(B));
    const svgChange = A[0].svg !== B[0].svg;
    const responds = (tokSig > Math.max(0.06, 3 * tokNoise)) || (cvSig > Math.max(0.02, 3 * cvNoise)) || svgChange;
    const returns = tokDiff(meanToks(A), meanToks(A2)) <= Math.max(0.06, 3 * tokNoise) && cvDiff(meanCv(A), meanCv(A2)) <= Math.max(0.02, 3 * cvNoise);
    notes.push(tag + ' ' + (responds ? 'responds' : 'no response') + ' (text ' + tokSig.toFixed(2) + ' vs noise ' + tokNoise.toFixed(2) + ', canvas ' + cvSig.toFixed(2) + ' vs noise ' + cvNoise.toFixed(2) + ', returns ' + returns + ')');
    // Dead is only claimed when the picture is quiet at a fixed value. A sim that keeps moving on
    // its own (a timer, a long animation) cannot be judged this way, and "could not be judged" must
    // never reach the repair prompt as a defect.
    const quiet = tokNoise <= 0.25 && cvNoise <= 0.05;
    if (!responds && quiet) dead++;
    else if (!responds) unjudged++;
  }
  if (dead) problems.push(dead + ' of ' + controls.length + ' controls changed nothing that the student can see (a label that only repeats the slider value does not count)');
  if (unjudged) notes.push(unjudged + ' control(s) could not be judged: the picture keeps changing on its own, so no control response can be proven');
  // The page is shown in a fixed frame on the student page, so content taller than the frame is
  // content the student never sees: a clipped axis, a hidden readout. That is a failed sim.
  {
    const frameH = window.innerHeight, pageH = document.documentElement.scrollHeight;
    if (pageH > frameH + 8) problems.push('the simulation is ' + pageH + 'px tall in a ' + frameH + 'px frame, so its lower part (often the axis labels) is cut off: it must fit the frame without scrolling');
  }
  // Every plotted sim must declare its axes: titles with units and the tick values it draws.
  {
    const a = window.__axes;
    const arr = (v) => Array.isArray(v) && v.filter((x) => x !== null && x !== undefined && String(x).trim() !== '').length >= 2;
    if (!cv && !document.querySelector('svg')) { /* no plot to label */ }
    else if (!a || typeof a !== 'object') problems.push('the simulation never called the provided axes() function, so its plot has no declared axis titles or tick values');
    else {
      if (!String(a.xlabel || '').trim() || !String(a.ylabel || '').trim()) problems.push('axes() was called without both axis titles');
      else if (String(a.xlabel).trim() === String(a.ylabel).trim()) problems.push('axes() gave the same title to both axes');
      if (!arr(a.xticks) || !arr(a.yticks)) problems.push('axes() must list at least two tick values on each axis');
    }
    if (/your task/i.test(document.body.innerText || '')) problems.push('the simulation repeats the student task, which the page already prints above it');
  }
  const edge = edgeTouch();
  if (edge > 0.02) problems.push('the drawing touches the canvas edge (' + Math.round(edge * 100) + '% of the border), so a label or the curve is clipped: keep at least 40px clear inside every edge');
  if (window.__pumpError) problems.push('JS error while running: ' + String(window.__pumpError).slice(0, 120));
  return { problems, notes };
})()`;

const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
let browserP, chromePid = 0;
export function killBrowser() { if (chromePid) { try { process.kill(-chromePid, 'SIGKILL'); } catch { try { process.kill(chromePid, 'SIGKILL'); } catch {} } } }

const LITE = process.env.IA_SIMCHECK === 'lite' || !CHROME;
export const checkMode = () => (LITE ? 'jsdom' : 'chrome');

async function getBrowser() {
  if (!browserP) {
    browserP = import('puppeteer-core').then((p) => p.default.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] })).then((b) => { chromePid = b.process()?.pid || 0; return b; });
  }
  return browserP;
}

// Mounts a sim document into a page whose load has already finished, which is what a browser does
// when the sim is inserted after the page is up. A sim that only initialises from DOMContentLoaded
// works in the first load and dies here, and a student would get the dead one.
const MOUNT_SRC = `(html) => {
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
  if (LITE) return checkSimLite(html);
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
      w.__frames = 0; w.__drawCalls = 0; w.__ops = [];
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
    problems.push(...(drive.problems || []));
  } catch (e) { problems.push('the simulation could not be driven: ' + String(e.message).slice(0, 80)); }
  w.close();
  return [...new Set(problems)].slice(0, 6);
}
