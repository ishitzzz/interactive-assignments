// Packaging guard: a build that carries a database, an env file or a
// credential must fail, not warn. Each case plants one thing into a throwaway
// tarball and asserts the guard rejects it. The credential in the fixtures is
// assembled at run time so this test file does not itself look like a secret.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { inspectArchive, scanNames, scanText } from '../lib/packguard.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name); } };

const root = mkdtempSync(join(tmpdir(), 'packguard-'));
const pack = (name, files) => {
  const dir = join(root, name);
  for (const [rel, body] of Object.entries(files)) {
    const f = join(dir, rel);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, body);
  }
  const out = join(root, name + '.tgz');
  execFileSync('tar', ['czf', out, '-C', dir, '.']);
  return out;
};

// shaped like real ones, never real: assembled so this file stays clean
const GH = 'gh' + 'p_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4';
const PG = 'postgres' + '://app:' + 'S3cr3tPassw0rd' + '@db.internal:5432/app';
const AWS = 'AK' + 'IA' + 'Q7X2M9N4P1R6T3V8';

const clean = pack('clean', {
  'public/a.html': '<!doctype html><title>Lesson</title>',
  'lib/demo.js': "export const add = (a, b) => a + b;\n",
  'test/thing.mjs': "const password = 'topicpass123';\nconsole.log(password);\n",
});
const r0 = inspectArchive(clean);
ok(r0.ok === true, 'a clean build passes, including a short test password: ' + JSON.stringify(r0.problems));

const withDb = pack('db', { 'data/ia.sqlite': 'SQLite format 3\0binary-ish', 'lib/a.js': 'export const a = 1;\n' });
const r1 = inspectArchive(withDb);
ok(r1.ok === false && r1.problems.some((p) => p.kind === 'file' && /database file/.test(p.why)), 'a sqlite file fails the build: ' + JSON.stringify(r1.problems));

const withEnv = pack('env', { '.env': 'PORT=10000\nIA_SEED=1\n', 'lib/a.js': 'export const a = 1;\n' });
const r2 = inspectArchive(withEnv);
ok(r2.ok === false && r2.problems.some((p) => /env file/.test(p.why)), 'a .env file fails the build: ' + JSON.stringify(r2.problems));

const withEnvLike = pack('envlike', { 'config/production.env': 'PORT=10000\n', 'env': 'A=1\n' });
const r3 = inspectArchive(withEnvLike);
ok(r3.ok === false && r3.problems.filter((p) => /env file/.test(p.why)).length === 2, 'env-like files (production.env, env) fail the build: ' + JSON.stringify(r3.problems));

const withGh = pack('gh', { 'data/fixture.json': JSON.stringify({ teacher: { token: GH } }) });
const r4 = inspectArchive(withGh);
ok(r4.ok === false && r4.problems.some((p) => /GitHub token/.test(p.why)), 'a fixture holding a GitHub token fails the build: ' + JSON.stringify(r4.problems));

const withPg = pack('pg', { 'data/sources.json': JSON.stringify({ url: PG }) });
const r5 = inspectArchive(withPg);
ok(r5.ok === false && r5.problems.some((p) => /connection string/.test(p.why)), 'a fixture holding a database URL with a password fails the build: ' + JSON.stringify(r5.problems));

const withAws = pack('aws', { 'docs/notes.md': 'key ' + AWS + '\n' });
const r6 = inspectArchive(withAws);
ok(r6.ok === false && r6.problems.some((p) => /AWS/.test(p.why)), 'an AWS key id fails the build: ' + JSON.stringify(r6.problems));

const withAssigned = pack('assigned', { 'lib/config.js': "export const apiKey = '" + 'Zx8Qw2Er5Ty9Ui3Op7As1Df4' + "';\n" });
const r7 = inspectArchive(withAssigned);
ok(r7.ok === false && r7.problems.some((p) => /secret-sounding name/.test(p.why)), 'a long random value assigned to apiKey fails the build: ' + JSON.stringify(r7.problems));

// the report says where without repeating the value
const hit = r7.problems.find((p) => p.at);
ok(!!hit && !hit.at.includes('Zx8Qw2Er5Ty9Ui3Op7As1Df4'), 'the report never prints the secret itself: ' + (hit && hit.at));

// names alone are caught without reading a single byte
ok(scanNames(['./.env', 'data/x.db', 'public/img/a.png', 'lib/a.js']).length === 2, 'name check catches the env and the db, leaves the rest');

// a key-shaped name is caught even when empty
ok(scanNames(['secrets.json', 'id_rsa', 'certs/server.pem']).length === 3, 'secret file, private key and .pem are refused by name');

// short or ordinary values are not secrets: no crying wolf
ok(scanText('a.js', "const password = 'topicpass123';\n").length === 0, 'a short test password is not a credential');
ok(scanText('a.js', "const token = body.token;\n").length === 0, 'passing a token through is not a credential');
ok(scanText('a.js', "// api_key: set this in the dashboard\n").length === 0, 'a comment about a key is not a credential');

// the CLI exits non-zero, so a build step actually stops
const cli = (f) => { try { execFileSync('node', ['tools/packguard.mjs', f], { stdio: 'pipe' }); return 0; } catch (e) { return e.status; } };
ok(cli(withDb) === 1, 'the guard command exits 1 on a bad archive');
ok(cli(clean) === 0, 'the guard command exits 0 on a clean archive');

// and both build paths call it: the packager, and the image build
const pkg = readFileSync(new URL('../deploy/package.sh', import.meta.url), 'utf8');
const docker = readFileSync(new URL('../deploy/host-Dockerfile', import.meta.url), 'utf8');
ok(/packguard\.mjs/.test(pkg) && /exit 1/.test(pkg), 'deploy/package.sh runs the guard and stops the build');
ok(/node tools\/packguard\.mjs/.test(docker), 'the image build runs the guard before it starts the server');

rmSync(root, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
