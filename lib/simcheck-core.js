import { existsSync } from 'node:fs';


// A sim is only accepted when it has been driven: every control is exercised and the observable
// output has to move. A blank canvas, a loop that stops, or a control that does nothing fails it.
export const DRIVE_SRC = `(async () => {
  const problems = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.querySelector('canvas');
  const drawCount = () => (window.__drawCalls || 0);
  // The drawing fingerprint deliberately leaves out the frame count: a live loop redraws the same
  // scene every frame, so counting draws would make a dead control look alive.
  const drawTail = () => {
    let px = '';
    if (cv) { try { px = String(cv.toDataURL()).slice(-160); } catch { px = ''; } }
    return px + '|' + (window.__ops ? window.__ops.slice(-40).join(';') : '');
  };
  const sig = () => {
    const attrs = [...document.querySelectorAll('[aria-pressed],[aria-valuenow],[class]')]
      .map((e) => (e.getAttribute('aria-pressed') || '') + '/' + (e.getAttribute('aria-valuenow') || '') + '/' + (e.getAttribute('class') || '')).join(',');
    let px = '';
    if (cv) { try { px = String(cv.toDataURL().length) + ':' + String(cv.toDataURL().slice(-160)); } catch { px = 'x'; } }
    return [String(document.body.innerText || document.body.textContent || '').replace(/\\s+/g, ' '), drawTail(), document.querySelector('svg') ? document.querySelector('svg').innerHTML.length : 0, attrs].join('|');
  };
  const controls = [
    ...document.querySelectorAll('input[type=range],input[type=checkbox],input[type=radio],select'),
    ...document.querySelectorAll('button,input[type=button]')
  ].filter((e) => !e.disabled);
  if (!controls.length) problems.push('the simulation has no controls to use');
  await wait(250);
  const frames0 = window.__frames || 0;
  if (cv && drawCount() === 0) problems.push('the canvas was never drawn on (blank simulation)');
  await wait(400);
  const frames1 = window.__frames || 0;
  if (frames0 > 0 && frames1 <= frames0) problems.push('the animation loop stopped after ' + frames0 + ' frames');
  let dead = 0;
  for (const el of controls) {
    const before = sig();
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
      } else { el.click(); }
    } catch (e) { problems.push('using ' + tag + ' threw: ' + String(e.message).slice(0, 80)); continue; }
    await wait(250);
    if (sig() === before) {
      const other = controls.find((c) => c !== el && c.tagName === 'SELECT') || controls.find((c) => c !== el && c.type === 'range');
      let mid = before;
      if (other) {
        if (other.tagName === 'SELECT') { const o2 = [...other.options].find((o) => o.value !== other.value); if (o2) { other.value = o2.value; other.dispatchEvent(new Event('change', { bubbles: true })); } }
        else { const lo = Number(other.min || 0), hi = Number(other.max || 100); other.value = String(lo + (hi - lo) * 0.25); other.dispatchEvent(new Event('input', { bubbles: true })); other.dispatchEvent(new Event('change', { bubbles: true })); }
        await wait(200);
        mid = sig();
        try { el.click(); } catch (e) {}
        await wait(250);
      }
      if (sig() === mid) dead++;
    }
  }
  if (controls.length && dead) problems.push(dead + ' of ' + controls.length + ' controls changed nothing on screen (they do nothing)');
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

// Runs the sim in a real browser: collects JS errors, moves every slider, checks report() fires and the canvas is not blank.
export async function checkSim(html) {
  if (LITE) return checkSimLite(html);
  const problems = [];
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 420, height: 700 });
    page.on('pageerror', (e) => problems.push('JS error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console error: ' + m.text().slice(0, 150)); });
    await page.evaluateOnNewDocument(() => { window.__reports = 0; });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => { const o = window.report; window.report = (...a) => { window.__reports++; return o && o(...a); }; });
    await new Promise((r) => setTimeout(r, 700));
    const info = await page.evaluate(async (src) => { return await (0, eval)('(' + src + ')')(); }, DRIVE_SRC);
    problems.push(...(info.problems || []));
    return [...new Set(problems)].slice(0, 6);
  } finally { await page.close(); }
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
