import assert from 'node:assert';
const B = process.env.BASE || 'http://localhost:3450';
const sd = await (await fetch(B + '/api/dev/seed', { method: 'POST' })).json();
const get = async (p) => (await fetch(B + p)).json();
let r = await fetch(B + `/api/assignments/${sd.id}/jobs?key=wrong`); assert.equal(r.status, 403);
r = await fetch(B + `/api/assignments/${sd.id}/jobs?key=${sd.key}`); assert.equal(r.status, 200); assert(Array.isArray(await r.json()));
r = await fetch(B + `/api/assignments/${sd.id}/retry`, { method: 'POST', body: JSON.stringify({ key: 'wrong' }) }); assert.equal(r.status, 403);
r = await fetch(B + `/api/assignments/${sd.id}/retry`, { method: 'POST', body: JSON.stringify({ key: sd.key }) }); const j = await r.json(); assert.equal(r.status, 200); assert.deepEqual(j.stages, []);
console.log('jobs ok');
