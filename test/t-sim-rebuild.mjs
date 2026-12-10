// A sim that shows the "unavailable" notice, or that never passed the browser check, must be picked
// up again when the teacher asks for a rebuild. Otherwise the Regenerate button finds nothing to do
// and the lesson keeps the notice forever.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.IA_DB = join(mkdtempSync(join(tmpdir(), 'ia-rebuild-')), 'db.sqlite');
const { db } = await import('../lib/db.js');
const { simsNeedingBuild } = await import('../lib/shared.js');

db.prepare("INSERT INTO assignments(id,teacher_key,status,created_at) VALUES('a1','k','ready',1)").run();
const lesson = { language: 'English', blocks: [
  { type: 'sim', id: 's1' }, { type: 'question', id: 'q1' }, { type: 'sim', id: 's2' },
  { type: 'sim', id: 's3' }, { type: 'sim', id: 's4' }, { type: 'sim', id: 's5' }, { type: 'sim', id: 's6' } ] };
const put = (sid, html, verified) => db.prepare('INSERT INTO sims(aid,sim_id,html,model,verified) VALUES(?,?,?,?,?)').run('a1', sid, html, 'm', verified);
put('s1', '<p>This simulation is being built. It appears here in about a minute.</p>', 0);
put('s2', '<p>Interactive part unavailable for this lesson.</p>', 0);
put('s3', '<p>इस पाठ के लिए यह चित्रण उपलब्ध नहीं है।</p>', 0);
put('s4', '<canvas id=c></canvas>', 1);
put('s5', '<canvas id=c></canvas>', 0);
// s6 has no row at all

const ids = simsNeedingBuild('a1', lesson).map((b) => b.id);
assert.deepEqual(ids, ['s1', 's2', 's3', 's5', 's6'], 'placeholder, both notices, an unverified sim and a missing row all need building; a verified sim does not: ' + ids);

// Once a rebuild lands real html that passed, the sim drops out of the list.
db.prepare("UPDATE sims SET html='<canvas id=c></canvas>', verified=1 WHERE aid='a1' AND sim_id='s2'").run();
const again = simsNeedingBuild('a1', lesson).map((b) => b.id);
assert.ok(!again.includes('s2'), 'a sim that has since passed is left alone: ' + again);
console.log('Sim rebuild selection: notices and unverified sims are rebuilt, passed sims are left alone');
