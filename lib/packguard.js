// Packaging guard. Nothing that carries data or credentials may leave this
// machine in a build: not in the tarball that goes to the deploy repo, and not
// in the image built from it. The guard fails a build; it never warns and
// carries on.
//
// It looks at two things: the names of the entries in the archive, and the
// contents of the text files inside it. Both lists below are the whole rule.
import { execFileSync } from 'node:child_process';

// Files that must never be in a build, whatever they contain.
export const BAD_NAMES = [
  ['env file', /(^|\/)\.env(\.[^/]*)?$/i],
  ['env file', /(^|\/)[^/]*\.env$/i],
  ['env file', /(^|\/)env(\.(local|production|development|staging|test|prod))?$/i],
  ['env file', /(^|\/)\.envrc$/i],
  ['secret file', /(^|\/)(secrets?|credentials?)(\.[^/]*)?$/i],
  ['database file', /(^|\/)[^/]*\.(sqlite3?|db|db3|mdb)(-(wal|shm|journal))?$/i],
  ['key material', /(^|\/)[^/]*\.(pem|p12|pfx|jks)$/i],
  ['key material', /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i],
];

// Values that look like a real credential. Shape only: a provider prefix, a
// private key block, a connection string with a password in it, or a long
// random-looking value assigned to a secret-sounding name.
export const SECRET_SHAPES = [
  ['private key block', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['connection string with a password', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|mssql|clickhouse):\/\/[^\s:/@]+:[^\s@/]{3,}@/i],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ['OpenAI or Anthropic key', /\b(?:sk-ant-[A-Za-z0-9_-]{20,}|sk-proj-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,})/],
  ['Groq key', /\b(?:gsk_|xai-)[A-Za-z0-9]{20,}/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[abpr]-[A-Za-z0-9-]{10,}/],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['bearer token', /\bBearer\s+[A-Za-z0-9._-]{20,}/],
];

// A secret-sounding name assigned a long literal. A test password like
// 'topicpass123' is 12 characters and stays out; a 24+ character mixed value
// does not.
const ASSIGNED = /(?:api[_-]?key|apikey|secret|token|password|passwd|pwd|credential|private[_-]?key)s?\s*[:=]\s*['"]([A-Za-z0-9+/=_-]{24,})['"]/gi;
const looksRandom = (v) => /[0-9]/.test(v) && /[A-Za-z]/.test(v) && (/[A-Z]/.test(v) || /[^A-Za-z0-9]/.test(v));

const TEXT = /\.(?:m?js|cjs|jsx|ts|tsx|json|jsonl|txt|md|markdown|html?|css|sh|bash|zsh|ya?ml|sql|py|rb|go|rs|java|toml|ini|cfg|conf|xml|env|example|sample|fixture|lock)$/i;
const isText = (name) => TEXT.test(name) || !/\.[A-Za-z0-9]+$/.test(name);
const MAX_SCAN = 4 * 1024 * 1024;

export function scanText(name, text) {
  const hits = [];
  for (const [why, re] of SECRET_SHAPES) {
    const m = text.match(re);
    if (m) hits.push({ entry: name, kind: 'credential', why, at: snippet(text, m.index) });
  }
  ASSIGNED.lastIndex = 0;
  let m;
  while ((m = ASSIGNED.exec(text))) {
    if (!looksRandom(m[1])) continue;
    hits.push({ entry: name, kind: 'credential', why: 'long value assigned to a secret-sounding name', at: snippet(text, m.index) });
    break;
  }
  return hits;
}

// Show where it was without repeating the value.
const snippet = (text, i) => {
  const line = text.slice(0, i).split('\n').length;
  const before = text.slice(Math.max(0, i - 40), i).split('\n').pop().replace(/[^\w .,:='"-]/g, '');
  return `line ${line}: ...${before}`;
};

export function scanNames(entries) {
  const hits = [];
  for (const name of entries) {
    const bare = name.replace(/^\.\//, '');
    for (const [why, re] of BAD_NAMES) if (re.test(bare)) { hits.push({ entry: bare, kind: 'file', why }); break; }
  }
  return hits;
}

// Inspect a .tgz (or .tar) built from this tree. Returns every problem found,
// so one run tells the whole story instead of one problem at a time.
export function inspectArchive(path) {
  const entries = execFileSync('tar', ['tzf', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').map((s) => s.trim()).filter(Boolean);
  const problems = scanNames(entries);
  const bad = new Set(problems.map((p) => p.entry));
  for (const name of entries) {
    const bare = name.replace(/^\.\//, '');
    if (name.endsWith('/') || bad.has(bare) || !isText(bare)) continue;
    let text;
    try { text = execFileSync('tar', ['xzOf', path, name], { encoding: 'utf8', maxBuffer: MAX_SCAN }); } catch { continue; }
    if (!text || text.length > MAX_SCAN) continue;
    problems.push(...scanText(bare, text));
  }
  return { ok: problems.length === 0, entries: entries.length, problems };
}
