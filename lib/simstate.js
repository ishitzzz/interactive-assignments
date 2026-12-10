// How a stored simulation says what state it is in. Two places need this: the stage runner that
// decides what to (re)build, and the student page, which has to know that a sim has nothing to try
// so it does not hold the student at a gate that can never open.
import { db } from './db.js';

export const SIM_PLACEHOLDER = /This simulation is being built|यह चित्रण बन रहा है/;
export const SIM_UNAVAILABLE = /Interactive part unavailable for this lesson|इस पाठ के लिए यह चित्रण उपलब्ध नहीं है/;

export const simIsUnavailable = (aid, simId) => {
  const x = db.prepare('SELECT html FROM sims WHERE aid=? AND sim_id=?').get(aid, simId);
  return !!x && SIM_UNAVAILABLE.test(x.html);
};
