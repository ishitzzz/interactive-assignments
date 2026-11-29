import { existsSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
let browserP;

export const canCheck = () => !!CHROME;

async function getBrowser() {
  if (!browserP) {
    browserP = import('puppeteer-core').then((p) => p.default.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] }));
  }
  return browserP;
}

// Runs the sim in a real browser: collects JS errors, moves every slider, checks report() fires and the canvas is not blank.
export async function checkSim(html) {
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
