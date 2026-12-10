import { existsSync } from 'node:fs';


// A sim is only accepted when it has been driven: every control is exercised and the observable
// output has to move. A blank canvas, a loop that stops, or a control that does nothing fails it.
export const DRIVE_SRC = `(async () => {
  const problems = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.querySelector('canvas');
  // The drawing fingerprint must be CONTENT, never a count: in the headless path a stubbed canvas
  // reports its draw-call count as its data URL, and a live animation loop makes that count grow
  // every frame, which would let a completely dead control look alive.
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
    if (!cv) return 0;
    try {
      const g = cv.getContext('2d'), W = cv.width, H = cv.height;
      // One readback for the whole canvas: a per-pixel getImageData on a software renderer costs
      // seconds and would make the check slow enough to time out on a healthy sim.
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
  const stateSig = () => {
    const attrs = [...document.querySelectorAll('[aria-pressed],[aria-valuenow],[class]')]
      .map((e) => (e.getAttribute('aria-pressed') || '') + '/' + (e.getAttribute('aria-valuenow') || '') + '/' + (e.getAttribute('class') || '')).join(',');
    return [String(document.body.innerText || document.body.textContent || '').replace(/\\s+/g, ' '), document.querySelector('svg') ? document.querySelector('svg').innerHTML : '', attrs].join('|');
  };
  const sig = () => {
    const attrs = [...document.querySelectorAll('[aria-pressed],[aria-valuenow],[class]')]
      .map((e) => (e.getAttribute('aria-pressed') || '') + '/' + (e.getAttribute('aria-valuenow') || '') + '/' + (e.getAttribute('class') || '')).join(',');
    return [String(document.body.innerText || document.body.textContent || '').replace(/\\s+/g, ' '), drawTail(), document.querySelector('svg') ? document.querySelector('svg').innerHTML : '', attrs].join('|');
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
  await wait(250);
  const frames0 = window.__frames || 0;
  if (cv && (window.__ops ? !window.__drawCalls : !(Number(drawTail().split('/')[0]) > 0))) problems.push('the canvas has no visible drawing (blank simulation)');
  await wait(400);
  const frames1 = window.__frames || 0;
  if (frames0 > 0 && frames1 <= frames0) problems.push('the animation loop stopped after ' + frames0 + ' frames');
  // If the drawing changes on its own with nobody touching a control, then the drawing cannot be
  // evidence that a control works: only the text and the aria/class state can be. Otherwise a sim
  // that animates a dead scene would pass on the animation alone.
  const idle0 = drawTail();
  await wait(300);
  const idle1 = drawTail();
  const animated = idle0 !== idle1;
  let dead = 0;
  for (const el of controls) {
    const before = animated ? stateSig() : sig();
    const tag = el.tagName.toLowerCase() + (el.type ? '[' + el.type + ']' : '') + (el.id ? '#' + el.id : '');
    try {
      if (el.type === 'range') {
        const lo = Number(el.min || 0), hi = Number(el.max || 100);
        el.value = String(lo + (hi - lo) * 0.85);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (el.tagName === 'SELECT') {
        const other = [...el.options].find((o) => o.value !== el.value);
        if (other) { el.value = other.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
      } else { clickIt(el); }
    } catch (e) { problems.push('using ' + tag + ' threw: ' + String(e.message).slice(0, 80)); continue; }
    await wait(250);
    if ((animated ? stateSig() : sig()) === before) {
      const other = controls.find((c) => c !== el && c.tagName === 'SELECT') || controls.find((c) => c !== el && c.type === 'range');
      let mid = before;
      if (other) {
        if (other.tagName === 'SELECT') { const o2 = [...other.options].find((o) => o.value !== other.value); if (o2) { other.value = o2.value; other.dispatchEvent(new Event('change', { bubbles: true })); } }
        else { const lo = Number(other.min || 0), hi = Number(other.max || 100); other.value = String(lo + (hi - lo) * 0.25); other.dispatchEvent(new Event('input', { bubbles: true })); other.dispatchEvent(new Event('change', { bubbles: true })); }
        await wait(200);
        mid = animated ? stateSig() : sig();
        try { clickIt(el); } catch (e) {}
        await wait(250);
      }
      if ((animated ? stateSig() : sig()) === mid) dead++;
    }
  }
  if (controls.length && dead) problems.push(dead + ' of ' + controls.length + ' controls changed nothing on screen (they do nothing)');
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
  return { problems };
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
    await page.evaluateOnNewDocument(() => {
      window.__frames = 0;
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = function (callback) {
        return raf.call(this, (time) => { window.__frames++; callback(time); });
      };
    });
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
  const problems = [];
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
  const snap = () => d.body.textContent.replace(/\s+/g, ' ') + '|' + log.length + ':' + log.slice(-40).join(';') + '|' + (d.querySelector('svg') ? d.querySelector('svg').innerHTML.length : 0);
  let moved = 0;
  for (const [k, x] of ranges.entries()) {
    const lo = Number(x.min || 0), hi = Number(x.max || 100);
    for (const frac of [k % 2 ? 0.85 : 0.2, k % 2 ? 0.3 : 0.75]) {
      const before = snap(), r0 = reports; log = [];
      x.value = String(lo + (hi - lo) * frac); x.dispatchEvent(new w.Event('input', { bubbles: true })); x.dispatchEvent(new w.Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
      if (snap() !== before || reports > r0) { moved++; break; }
    }
  }
  if (!ranges.length && !d.querySelector('button,select,input[type=checkbox]')) problems.push('the simulation has no controls to use');
  if (ranges.length && moved < ranges.length) problems.push(`${ranges.length - moved} of ${ranges.length} sliders changed nothing visible (readout, drawing or report)`);
  if (!hasCanvas && !hasSvg && !d.querySelector('[id]')) problems.push('no readout elements found');
  // Drive every control, not only the sliders: a control that does nothing is a broken sim.
  try {
    const drive = await w.eval(DRIVE_SRC);
    problems.push(...(drive.problems || []));
  } catch (e) { problems.push('the simulation could not be driven: ' + String(e.message).slice(0, 80)); }
  w.close();
  return [...new Set(problems)].slice(0, 6);
}
