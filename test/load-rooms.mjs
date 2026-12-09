const B = process.env.BASE || 'http://localhost:3450';
const N = Number(process.env.N || 40), SECS = Number(process.env.SECS || 20);
const j = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return [r.status, await r.json().catch(() => null)]; };
const sd = (await j('POST', '/api/dev/seed'))[1];
const students = [];
for (let i = 0; i < N; i++) {
  const name = 'L' + i;
  const [, r] = await j('POST', `/api/assignments/${sd.id}/room`, { name });
  const ctl = new AbortController();
  fetch(`${B}/api/room/${r.room || r.id}/stream?name=${name}`, { signal: ctl.signal }).then(async (resp) => { const rd = resp.body.getReader(); for (;;) { const { done } = await rd.read(); if (done) break; } }).catch(() => {});
  students.push({ name, room: r.room || r.id, ctl });
}
await new Promise((r) => setTimeout(r, 1500));
const lat = []; let errs = 0; const t0 = Date.now();
await Promise.all(students.map(async (s, k) => {
  let v = 0;
  while (Date.now() - t0 < SECS * 1000) {
    const a = Date.now();
    const [st] = await j('POST', `/api/room/${s.room}/act?name=${s.name}`, { name: s.name, type: 'simctl', sim: 'sim1', kind: 'ctl', i: 0, v: (v++ % 100) });
    if (st !== 200) errs++; lat.push(Date.now() - a);
    await new Promise((r) => setTimeout(r, 1000 - (k % 10) * 20));
  }
}));
lat.sort((a, b) => a - b); const q = (p) => lat[Math.min(lat.length - 1, Math.floor(lat.length * p))];
console.log(JSON.stringify({ students: N, acts: lat.length, errs, p50: q(0.5), p95: q(0.95), max: lat.at(-1) }));
students.forEach((s) => s.ctl.abort()); process.exit(0);
