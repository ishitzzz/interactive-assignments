// How a stored simulation says what state it is in. Two places need this: the stage runner that
// decides what to (re)build, and the student page, which has to know that a sim has nothing to try
// so it does not hold the student at a gate that can never open.
import { db } from './db.js';
import { simHash } from './simverdict.js';

export const SIM_PLACEHOLDER = /This simulation is being built|यह चित्रण बन रहा है/;
export const SIM_UNAVAILABLE = /Interactive part unavailable for this lesson|इस पाठ के लिए यह चित्रण उपलब्ध नहीं है/;

// Unavailable means "there is nothing a student may be given": the notice itself, or a sim the gate
// would refuse. Reading only the notice text was a hole: a sim with no verdict, or a failed one, was
// still treated as servable as long as its HTML was not the notice.
export const simIsUnavailable = (aid, simId) => {
  const x = db.prepare('SELECT html, verdict, verdict_hash FROM sims WHERE aid=? AND sim_id=?').get(aid, simId);
  if (!x) return true;
  if (SIM_UNAVAILABLE.test(x.html)) return true;
  return !(x.verdict === 'pass' && x.verdict_hash === simHash(x.html));
};

// What a student sees when the gate refuses a sim: the same honest note the build path uses, never a
// blank frame and never an unverified sim.
export const simUnavailableHtml = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
body{margin:0;font:15px/1.5 system-ui;color:#21242c;display:flex;align-items:center;justify-content:center;height:100vh;background:#fff}
div{max-width:320px;text-align:center;padding:20px}b{display:block;margin-bottom:6px}
</style></head><body><div><b>Interactive part unavailable for this lesson</b>The simulation has not passed its check yet, so it is not being shown. The rest of the lesson works as normal.</div></body></html>`;
