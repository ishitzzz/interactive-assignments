import { existsSync } from 'node:fs';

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
    const info = await page.evaluate(async () => {
      const ranges = [...document.querySelectorAll('input[type=range]')];
      const px = () => { const c = document.querySelector('canvas'); if (!c) return null; try { return c.toDataURL().length + ':' + c.toDataURL().slice(-200); } catch { return 'x'; } };
      const before = px();
      ranges.forEach((x, k) => { const lo = Number(x.min || 0), hi = Number(x.max || 100); x.value = String(lo + (hi - lo) * (k % 2 ? 0.85 : 0.2)); x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); });
      await new Promise((r) => setTimeout(r, 600));
      return { ranges: ranges.length, canvas: !!document.querySelector('canvas'), changed: before !== px(), reports: window.__reports, svg: !!document.querySelector('svg') };
    });
    if (info.ranges === 0) problems.push('no range sliders found');
    if (info.ranges && info.reports === 0) problems.push('moving a slider never called report()');
    if (info.canvas && !info.changed && !info.svg) problems.push('canvas did not change after moving sliders (static or blank drawing)');
    return [...new Set(problems)].slice(0, 5);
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
      const ctx = new Proxy({}, { get: (t, k) => { if (k in t) return t[k]; if (k === 'measureText') return (x) => ({ width: String(x).length * 6 }); if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} }); if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) }); return (...a) => { log.push(String(k) + a.map((v) => (typeof v === 'number' ? Math.round(v) : typeof v === 'string' ? v : '')).join(',')); }; }, set: (t, k, v) => { t[k] = v; if (k === 'fillStyle' || k === 'strokeStyle') log.push(k + v); return true; } });
      w.HTMLCanvasElement.prototype.getContext = function () { return ctx; };
      w.HTMLCanvasElement.prototype.toDataURL = function () { return 'x' + log.length; };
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
  if (ranges.length === 0) problems.push('no range sliders found');
  else if (reports === 0) problems.push('moving a slider never called report()');
  if (ranges.length && moved < ranges.length) problems.push(`${ranges.length - moved} of ${ranges.length} sliders changed nothing visible (readout, drawing or report)`);
  if (!hasCanvas && !hasSvg && !d.querySelector('[id]')) problems.push('no readout elements found');
  w.close();
  return [...new Set(problems)].slice(0, 5);
}
