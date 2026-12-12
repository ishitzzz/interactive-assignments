// How a stored simulation says what state it is in. Two places need this: the stage runner that
// decides what to (re)build, and the student page, which has to know that a sim has nothing to try
// so it does not hold the student at a gate that can never open.
import { db } from './db.js';
import { simHash } from './simverdict.js';

export const SIM_PLACEHOLDER = /This simulation is being built|यह चित्रण बन रहा है/;
export const SIM_UNAVAILABLE = /Interactive part unavailable for this lesson|इस पाठ के लिए यह चित्रण उपलब्ध नहीं है/;

// Unavailable now means one thing only: there is nothing to show, because the sim is still being
// built or could not be built at all. The verdict is still recorded on every sim and is still worth
// reading, but it no longer decides what a student gets: a sim that a check judged bad is served,
// because a bad interactive part beats no interactive part and the generator gets fixed from the
// verdicts, not by hiding the work.
export const simIsUnavailable = (aid, simId) => {
  const x = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(aid, simId);
  if (!x || !x.html) return true;
  return SIM_PLACEHOLDER.test(x.html) || SIM_UNAVAILABLE.test(x.html);
};

// What a student sees when the gate refuses a sim: the same honest note the build path uses, never a
// blank frame and never an unverified sim.
export const simUnavailableHtml = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
body{margin:0;font:15px/1.5 system-ui;color:#21242c;display:flex;align-items:center;justify-content:center;height:100vh;background:#fff}
div{max-width:320px;text-align:center;padding:20px}b{display:block;margin-bottom:6px}
</style></head><body><div><b>Interactive part unavailable for this lesson</b>The simulation has not passed its check yet, so it is not being shown. The rest of the lesson works as normal.</div></body></html>`;
