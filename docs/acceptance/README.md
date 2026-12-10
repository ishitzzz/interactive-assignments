# Picture acceptance run, 10 Dec 2026 (evidence, not a baseline)

- Started 4:38 PM IST, 32 concepts, one row per concept. 31 rows kept; one was removed, see the last section.
- Chain at the time: gemini-3.5-flash-lite, then Cloudflare llama-3.2-11b-vision-instruct, then OpenRouter free.
- Rows: 31. Shipped a picture: 3. Rejected on a visual ground: 13. Died on provider exhaustion: 15.

## This is not a baseline

15 of the 32 rows never got a vision answer at all. Their reason string is the provider errors themselves: Gemini over quota, Cloudflare out of its 10,000 daily neurons, OpenRouter free-models-per-day-high-balance. Those rows measure the free tier running out, not picture quality, so 4-of-32 must not be quoted as a result and this run must not be compared against another.

## Finding: one day of work exhausts the free vision tier

Cloudflare Workers AI gives 10,000 neurons a day and Gemini's image quota is small; both were gone inside a single 32-concept run, which is one teacher's afternoon. The text chain had the same shape before the fallback work. Free vision at this volume needs either more providers in the chain or a per-day ceiling the app enforces before it starts a run.

## Next

A paired run, both chains, back to back, same fixture and judge, reporting right / weak / wrong / none and the position distribution. It needs fresh quotas: Cloudflare and OpenRouter reset at 5:30 AM IST, Gemini at midnight Pacific. Scheduled for the morning.

Raw rows with every candidate and its score: run.json.

One row was removed from this artifact: the `jal` row. It reported another concept's candidates and a picture that was not among its own, which is the runner leaking state between rows, not a result. The runner now clears its per-row state, refuses to write a row whose candidates are not its own, and a test covers both. The row is recorded in `run.json` under `dropped` so the removal is visible rather than silent.
