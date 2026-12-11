// The chat intent end to end, without HTTP: a room on the demo fractions lesson, the exact sentence,
// and what the student then sees. Prints the reply, the seconds, the card and whether the gate serves it.
import { createRoom, helperMakeSim, asksForSim } from '../lib/room.js';
import { simIsUnavailable } from '../lib/simstate.js';
import { db } from '../lib/db.js';

const aid = process.argv[2] || 'fraci8kaq8';
const st = createRoom(aid);
if (!st) { console.log('no room'); process.exit(1); }
const sentence = '@helper create a simpler simulation';
console.log('asksForSim(' + sentence + ') =', asksForSim(sentence));
const bid = st.seq[st.idx];
const t0 = Date.now();
await helperMakeSim(st, 'Asha', bid, sentence, (a, w, ty, bl, d) => console.log('log', ty, JSON.stringify(d || {}).slice(0, 160)));
const secs = ((Date.now() - t0) / 1000).toFixed(1);
const bot = (st.chat || []).filter((m) => m.bot).pop();
console.log('seconds:', secs);
console.log('reply:', bot ? bot.text : 'NO REPLY');
const cardId = st.seq[st.idx + 1];
const card = cardId && st.rt ? st.rt[cardId] : null;
console.log('card after current step:', card ? JSON.stringify({ title: card.title, sim: card.sim }) : 'none');
if (card?.sim?.id) {
  const row = db.prepare('SELECT verdict, verdict_hash, length(html) n FROM sims WHERE aid=? AND sim_id=?').get(aid, card.sim.id);
  console.log('stored sim:', JSON.stringify(row));
  console.log('gate says unavailable:', simIsUnavailable(aid, card.sim.id));
}
process.exit(0);
