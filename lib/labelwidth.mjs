// Measure a label's width in the font the page actually draws it in, once, and remember it.
//
// The figure gate needs the real width: a 24-character default is a guess, and a label that is 26
// characters of narrow letters fits where 20 characters of wide ones do not. Chrome is already a
// dependency of the build (the simulation check runs in it), so the measurement happens there and
// is cached by font and text, which makes the second lesson with the same label free.
import fs from 'node:fs';
import path from 'node:path';

const CACHE_FILE = path.join(process.cwd(), 'data', 'labelwidth.json');
let cache = null;
const load = () => {
  if (cache) return cache;
  try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { cache = {}; }
  return cache;
};
const save = () => { try { fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true }); fs.writeFileSync(CACHE_FILE, JSON.stringify(cache)); } catch {} };

let browserP = null;
const launch = async () => {
  if (browserP) return browserP;
  browserP = (async () => {
    const puppeteer = await import('puppeteer-core');
    const exe = process.env.IA_CHROME || '/usr/bin/google-chrome';
    return puppeteer.default.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'], headless: 'new' });
  })().catch((e) => { browserP = null; throw e; });
  return browserP;
};

export const LABEL_FONT = process.env.IA_FIG_FONT || '700 15px Lato, system-ui, sans-serif';

// Returns a Map text -> width in px, or null when no browser is available. Null means "not measured",
// which the caller must treat as a warning and not as a pass.
export async function measureLabels(texts, font = LABEL_FONT) {
  const c = load();
  const want = [...new Set((texts || []).map((t) => String(t == null ? '' : t)))].filter(Boolean);
  const missing = want.filter((t) => !(font + '|' + t in c));
  if (missing.length) {
    let br;
    try { br = await launch(); } catch { return null; }
    const page = await br.newPage();
    try {
      for (const t of missing) {
        const w = await page.evaluate(([txt, f]) => {
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.font = f;
          return ctx.measureText(txt).width;
        }, [t, font]);
        c[font + '|' + t] = Math.round(w * 100) / 100;
      }
      save();
    } finally { await page.close().catch(() => {}); }
  }
  const out = new Map();
  for (const t of want) out.set(t, c[font + '|' + t]);
  return out;
}

export async function closeLabelBrowser() { if (browserP) { try { const b = await browserP; await b.close(); } catch {} browserP = null; } }
