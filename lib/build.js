import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { checkMode } from './simcheck-core.js';

const boot = randomBytes(4).toString('hex');
let info = null;

export function buildInfo() {
  if (info) return info;
  let b = {};
  try { b = JSON.parse(readFileSync(new URL('../data/build.json', import.meta.url).pathname, 'utf8')); } catch {}
  // simcheck is the running server's own answer to "does this box have a browser": one request
  // settles it, instead of inferring it from a Dockerfile two repos away.
  info = { build: String(b.build || 'dev'), sha: String(b.sha || 'nocommit'), at: String(b.at || ''), boot, simcheck: checkMode() };
  return info;
}

export const buildLine = () => { const b = buildInfo(); return `${b.build} ${b.sha}${b.at ? ' ' + b.at : ''} boot ${b.boot}`; };

export const injectBuild = (html) => {
  const b = buildInfo();
  // Some pages carry a template placeholder tag (data-build="__BUILD__"). Fill it too, or the html
  // element's data-build attribute keeps reading the literal placeholder and every QA panel reports
  // the wrong stamp. The real tag below still goes in for the panels that read it.
  const out = html
    .replaceAll('data-build="__BUILD__"', `data-build="${b.build}"`)
    .replaceAll('data-sha="__SHA__"', `data-sha="${b.sha}"`)
    .replaceAll('data-at="__AT__"', `data-at="${b.at}"`)
    // Inline page scripts carry the stamp as a JS string literal (a.html: const BUILD='__BUILD__').
    // Fill those too, or the browser console logs the literal placeholder instead of the build.
    .replaceAll("'__BUILD__'", `'${b.build}'`)
    .replaceAll("'__SHA__'", `'${b.sha}'`)
    .replaceAll("'__AT__'", `'${b.at}'`);
  const tag = `<meta name="ia-build" content="${b.build}" data-sha="${b.sha}" data-at="${b.at}" data-boot="${b.boot}">`;
  return out.includes('</head>') ? out.replace('</head>', tag + '</head>') : tag + out;
};
