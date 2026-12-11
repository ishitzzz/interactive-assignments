# The client-side sim check: how it can be wrong in production

Written before pushing the next build, because a check that is trusted has to have its failure
modes on paper. Each case: what happens, what the current design does, and whether that is good
enough.

## 1. A teacher closes the tab mid-check

The check runs in the teacher's browser. If the tab closes before the verdict is posted, no verdict
is recorded, so the sim has none. The gate refuses it and a student sees "Interactive part
unavailable for this lesson".

What the design does today: the teacher page re-runs the check for every sim without a passing
verdict on each load, so opening the lesson again retries. Nothing is lost and nothing is corrupted.

The exposure: a lesson can be marked ready while its sim is unverified, and if the teacher never
comes back the sim is never served. That is the safe direction (nothing unverified is shown) but it
is silent: the teacher is not told that their sim is waiting on a check.

Decision: keep the behaviour, and make it visible. The teacher page must show, per sim, "checked and
passed" or "not checked yet", so a closed tab is a visible state rather than a mystery.

## 2. A teacher whose browser or extension blocks frames

The check page embeds the sim in an iframe. A frame blocker, a strict CSP extension, or an
in-page-iframe blocker stops the sim from loading, so the driver never runs.

What the design does today: the page's own timeout fires after 25s and posts problems
("the simulation never finished running in the browser; it was stopped"), which the server records
as a FAIL.

The exposure: this blames the sim for the teacher's browser. A sim that is perfectly good would be
recorded as failed and never served, and the teacher would be told their simulation has a problem
when it does not.

Decision: this is a real defect and it is fixed in the next build. A check that could not run is
recorded as `unknown`, never as `fail`. The gate refuses an unknown exactly as it refuses a missing
verdict, so nothing unverified is served, but the teacher is told "the check could not run in this
browser" instead of "your simulation failed".

## 3. A sim whose bytes change after a verdict

The verdict is stored with the sha256 of the bytes it was about. If the stored HTML changes after
the verdict, the hash no longer matches, and the gate refuses the sim.

What the design does today: the hash check catches it, so a changed sim is never served on an old
verdict. That is the correct outcome.

The exposure: editing a sim (the save or publish path) leaves the old verdict row in place. The sim
silently becomes unserved, and the teacher sees an unavailable sim with no explanation of why.

Decision: fixed in the next build. Saving or publishing a sim clears its verdict, so the state is
"not checked yet" rather than "checked, and now mismatched". The teacher page then re-runs the check
for it, which is the same path as a sim that was never checked.

## 4. Two tabs, or a retry after a nonce expired

Each check takes a single-use nonce, valid 30 minutes. Two tabs checking the same sim: the first
verdict is accepted, the second is refused with "no live nonce". A page left open past 30 minutes
posts a verdict that is refused.

What the design does today: the second post is refused and the page says the result could not be
recorded. The first verdict stands, which is correct, since both were about the same bytes.

The exposure: a refused second post looks like a failure to the teacher even though a good verdict
already exists.

Decision: acceptable for now; the sim ends up verified either way. Worth revisiting only if it is
seen in practice.

## 5. What the check does not prove

The browser path runs the same driver and the same two phases as the server check, but it is not a
copy of it: the server check also loads the sim over http with a CSP header and a student-style
iframe wrapper. A sim that only works when it is the top-level document would pass the browser path
and could still fail for a student.

Decision: the teacher-facing note must say what was checked, not imply parity. And the server check
stays the reference implementation; if the two ever disagree on a sim, that sim is not served.
