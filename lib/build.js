import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const boot = randomBytes(4).toString('hex');
let info = null;

export function buildInfo() {
  if (info) return info;
  let b = {};
  try { b = JSON.parse(readFileSync(new URL('../data/build.json', import.meta.url).pathname, 'utf8')); } catch {}
  info = { build: String(b.build || 'dev'), sha: String(b.sha || 'nocommit'), at: String(b.at || ''), boot };
  return info;
}

export const buildLine = () => { const b = buildInfo(); return `${b.build} ${b.sha}${b.at ? ' ' + b.at : ''} boot ${b.boot}`; };

export const injectBuild = (html) => {
  const b = buildInfo();
  const tag = `<meta name="ia-build" content="${b.build}" data-sha="${b.sha}" data-at="${b.at}" data-boot="${b.boot}">`;
  return html.includes('</head>') ? html.replace('</head>', tag + '</head>') : tag + html;
};
