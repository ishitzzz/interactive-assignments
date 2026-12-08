import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
const env = { ...process.env, IA_DB: '/tmp/ia-test.sqlite', PORT: '3400' };
rmSync('/tmp/ia-test.sqlite', { force: true });
const seed = execFileSync('node', ['test/seed.js'], { env, encoding: 'utf8', timeout: 300000 });
const aid = seed.match(/ID (\w+)/)[1];
const srv = spawn('node', ['server.js'], { env, stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 1500));
execFileSync('node', ['test/options.js'], { stdio: 'inherit' });
let code = 1;
try { execFileSync('node', ['test/room.js'], { env: { ...env, AID: aid }, stdio: 'inherit', timeout: 120000 }); code = 0; } catch {}
srv.kill(); process.exit(code);
