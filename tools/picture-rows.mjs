// The rule for one acceptance row: the candidates it reports must be the ones fetched for its
// own concept, in this run. The runner keeps that true by clearing the shared candidate list
// before each row; this is the check that refuses to let a row onto disk when it is not true.
// A row that fails here is not evidence and must never be written.
export function rowProblems(row, conceptName) {
  const bad = [];
  const checked = row && row.checked;
  if (!Array.isArray(checked)) { bad.push('checked is not a list'); return bad; }
  const foreign = checked.filter((x) => !x || x.for !== conceptName);
  if (foreign.length) bad.push(foreign.length + ' candidate(s) were not fetched for this concept: ' + foreign.slice(0, 3).map((x) => (x && x.title) || '?').join(' | '));
  if (row.shipped && row.pickSource !== 'cache') {
    if (!checked.length) bad.push('shipped a picture but checked no candidates in this run');
    else if (!checked.some((x) => x.title === row.shipped)) bad.push('shipped a picture that is not among this row\'s own candidates: ' + row.shipped);
  }
  if (row.shipped && row.shippedPos != null && row.pickSource !== 'cache' && row.shippedPos < 1) bad.push('position ' + row.shippedPos + ' is outside the checked list');
  return bad;
}
