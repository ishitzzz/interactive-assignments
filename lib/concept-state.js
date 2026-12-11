// Per-student, per-concept state. The fields exist so that a decision about rechecking a concept
// later has real history to work from; nothing reads them for scheduling yet, and nothing shows
// them to a teacher. Kept deliberately small: when the concept was last answered correctly on the
// first try, how many first-try successes in a row, how long the knowledge has to last, and when
// the concept is next due (null until something sets it).
export const emptyConceptState = () => ({ lastSuccess: null, streak: 0, horizon: null, nextDue: null });

export function conceptState(st, name, c) {
  const byName = ((st.cs ??= {})[name] ??= {});
  const rec = (byName[c] ??= emptyConceptState());
  // A record written by an older room may be missing keys; fill them rather than reading undefined.
  for (const [k, v] of Object.entries(emptyConceptState())) if (rec[k] === undefined) rec[k] = v;
  return rec;
}

// A streak counts first-try successes only: a right answer after a wrong try or a hint is progress
// but it is not evidence the idea was already there, so it ends the streak instead of extending it.
export function markAnswer(st, name, c, { correct, first, horizon, now = Date.now() } = {}) {
  const rec = conceptState(st, name, c);
  if (correct && first) { rec.lastSuccess = now; rec.streak = (rec.streak || 0) + 1; }
  else rec.streak = 0;
  if (rec.horizon == null && horizon != null) rec.horizon = horizon;
  return rec;
}
