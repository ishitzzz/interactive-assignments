// Read-only timing for a build, computed from the stage rows the job runner writes.
// No guessing and no poll intervals: every number here is a difference between two timestamps the
// build itself wrote. A retry resets gen_started_at, so a finished stage older than the current
// start belongs to an earlier run and is ignored rather than allowed to produce a negative time.
export function buildTiming(db, aid) {
  const a = db.prepare('SELECT gen_started_at, created_at FROM assignments WHERE id=?').get(aid);
  const start = Number(a?.gen_started_at || a?.created_at || 0) || null;
  const rows = db.prepare('SELECT stage, status, started_at, finished_at FROM jobs WHERE aid=?').all(aid);
  const live = rows.filter((r) => Number(r.finished_at || 0) >= Number(start || 0));
  const finished = live.map((r) => Number(r.finished_at)).filter((n) => n > 0);
  // The lesson text is published the moment it exists, and that is when the student link works.
  const linkRow = live.find((r) => r.stage === 'lesson' && r.status === 'done');
  const link_at = linkRow ? Number(linkRow.finished_at) || null : null;
  const done_at = finished.length ? Math.max(...finished) : null;
  const ms = (from, to) => (from && to ? Number(to) - Number(from) : null);
  return {
    start,
    link_at,
    done_at,
    link_ms: ms(start, link_at),
    total_ms: ms(start, done_at),
    stages: live
      .map((r) => ({ stage: r.stage, status: r.status, ms: ms(r.started_at, r.finished_at) }))
      .sort((x, y) => (y.ms || 0) - (x.ms || 0)),
  };
}
