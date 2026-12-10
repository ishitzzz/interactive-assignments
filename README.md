# AssignLoop: interactive assignments

A teacher types a topic and a level. The app builds one shareable link. The student opens it and gets a lesson that teaches (short text and live graphs), lets them play (a generated simulation), tests them (questions), and reacts to wrong answers (a targeted mini-lesson for the exact wrong idea, an easier follow-up, and a hint after a long pause). Every action is recorded, and the teacher sees per-student and per-question results.

- Live demo: https://ia-demo-host.onrender.com (demo lessons `/a/demo0001`, `/a/ratio001`)
- Stack: Node 22, built-in `node:sqlite`, vanilla ES modules in the browser. One runtime dependency (`jsdom`, for the lite sim check). No framework, no bundler, no build step.

## Contents

1. [Quick start](#quick-start)
2. [Product tour](#product-tour)
3. [Architecture](#architecture)
4. [Data model](#data-model)
5. [Lesson generation pipeline](#lesson-generation-pipeline)
6. [Simulations and the viz library](#simulations-and-the-viz-library)
7. [Rooms, sync, the sim gate and replay](#rooms-sync-the-sim-gate-and-replay)
8. [Adaptive engine](#adaptive-engine)
9. [Teacher tools](#teacher-tools)
10. [Group collaboration (spike)](#group-collaboration-spike)
11. [LLM layer](#llm-layer)
12. [Seed fixtures](#seed-fixtures)
13. [HTTP API](#http-api)
14. [Configuration](#configuration)
15. [Tests](#tests)
16. [Deployment](#deployment)
17. [Repository layout](#repository-layout)
18. [Conventions](#conventions)

## Quick start

    npm install
    export OPENROUTER_API_KEY=...        # free models only
    IA_SEED=1 npm start                  # http://localhost:3000
    curl -X POST localhost:3000/api/dev/seed   # loads the demo lessons; credentials are returned only to a direct local call

Node 22.5 or newer is required. Without `OPENROUTER_API_KEY` the server runs and serves the seeded lessons, but creating a new assignment fails.

Demo teacher: login `teacher@demo.test`, assignment `demo0001`. The key and password come from the `DEMO_TEACHER_KEY` and `DEMO_TEACHER_PASSWORD` env vars, or are random per boot when unset. Seeding re-applies them on every boot, so rotating means changing the env vars and restarting. `/api/dev/seed` (only when `IA_SEED` is set) returns the credentials only to a direct loopback call, never through a proxy.

## Product tour

| Page | Who | What |
| --- | --- | --- |
| `/` | anyone | Landing page. `/gallery` shows examples. |
| `/signup`, `/login` | teacher | Email and password. |
| `/dashboard` | teacher | Own assignments with student counts. |
| `/new` | teacher | Create from a topic or pasted/uploaded `.txt`/`.md` text. |
| `/a/<id>` | student | The lesson. No account. A name is enough. |
| `/a/<id>?r=<room>` | student | Join an existing room (invite link). |
| `/a/<id>?c=<code>` | student | Timed challenge race link. |
| `/t/<id>` | teacher | Results: mastery per concept, who got stuck where, common wrong ideas, attempts with replay. |
| `/e/<id>` | teacher | Edit simulations and resources. |
| `/ed/<id>` | teacher | Block editor: change any block with a prompt, quick buttons, or a marked weak spot. |

Teacher pages authorise with either the session cookie (owner) or `?key=<teacher_key>`.

## Architecture

    browser (vanilla ES modules)                      server.js (node:http, one process)
    ------------------------------                    ----------------------------------
    a.html  student room  --- SSE /stream  <---------- lib/room.js   room state, adaptive engine, helper bot
                          --- POST /act ------------>  lib/results.js  teacher summary from events
    t.html  results                                    lib/generate.js lesson, bank and sim generation
    ed.html / e.html editors                           lib/llm.js      model calls, fallback chain
    viz/*.js  step-through widgets                     lib/gateway.js  optional rate-limited LLM gateway
    board.js  whiteboard                               lib/simcheck.js headless check of generated sims
    graph.js  safe expression plotter                  lib/collab.js   groups, caps, flags
                                                       lib/persist.js  optional Redis persistence
                                                       lib/neon.js     optional Neon Postgres mirror
                                                       lib/db.js       SQLite schema

- One Node process serves static files from `public/`, the JSON API, and the SSE streams. State is SQLite (`node:sqlite`), plus an in-memory cache of live rooms.
- Real-time is Server-Sent Events down and `POST` up. There is no WebSocket. Presence is the count of open streams per name.
- Correct answers are only checked on the server. The student view of a lesson never carries the `correct` flags.
- Generated simulations run in a sandboxed `iframe` (`/api/sim/:aid/:id`) with a strict Content-Security-Policy.

## Data model

SQLite tables (`lib/db.js`, `lib/room.js`, `lib/collab.js`):

| Table | Holds |
| --- | --- |
| `users`, `sessions` | Teacher accounts (scrypt hashes) and cookie sessions. |
| `assignments` | One row per lesson: topic, level, status (`generating`, `ready`, `failed`, `cancelled`), `lesson` JSON, `teacher_key`, owner. |
| `sims`, `sim_versions` | Generated simulation HTML and its edit history. `sims` also stores `verified` (1 passed the check, 0 shipped unverified), `rounds` and `vnote` (why); the teacher editor shows a warning when `verified` is 0. |
| `resources` | Per-question and per-concept learning resources. |
| `events` | Append-only log of everything a student does (`start`, `block_view`, `answer`, `hint`, `sim`, `adapt`, `complete`, and group events). Teacher stats are computed from this. |
| `rooms` | Full room state as JSON (step, answers, mastery, board, chat, controls, group membership). |
| `challenges` | Timed race codes. |
| `collab` | Per-assignment collaboration flags and groups. |
| `meta` | Key/value, for example the fixture hash. |

Lesson JSON: `title`, `summary`, `concepts[]` (each with a re-explanation), `blocks[]` (`text`, `graph`, `sim`, `viz`, `question`), and `bank[]` of extra easier and harder questions. Block ids are stable, and a room refers to blocks by id.

## Lesson generation pipeline

`POST /api/assignments` starts `runGeneration` in `lib/shared.js`:

1. `generateLesson` writes concepts, blocks and questions from the topic, level, board and language.
2. The assignment flips to `ready` at once so the link can be shared. Simulation blocks get a placeholder.
3. `generateBank` builds the pool of easier and harder questions per concept.
4. `buildSim` generates each simulation, runs `checkSim`, and feeds any problems back to the model for one repair pass.
5. `findResources` attaches videos and articles (YouTube if a key is set, Wikipedia otherwise).

After the lesson, `runStages` runs four steps (`sims`, `bank`, `keys`, `resources`). The `keys` step (`lib/keycheck.js`) gives a second model every question without the answer, and flags questions where it picks a different option. The editor lists them with "My answer is right" and "Use the checker's answer"; `GET/POST /api/assignments/:id/key-review`. A flagged question still reaches students until the teacher decides. The checker is one free model and can be wrong, so it only flags. `POST .../retry` with `{stage:'keys'}` checks an older assignment. Each step is a row in the `jobs` table (stage, status, attempts, error). A failed or interrupted step shows on the editor page with a Retry button; retry runs only the failed steps (for sims, only the ones still on the placeholder). `GET /api/assignments/:id/jobs` lists them and `POST /api/assignments/:id/retry` re-runs them.

Teachers are limited to two builds at a time and twelve per hour. A build stuck for more than eight minutes is marked failed.

- Answer key check: `lib/keyfix.js` moves the correct flag when the explanation's final number matches exactly one other option, and rejects the question if it matches none. Boot migration v2 applies it to stored lessons. Wikipedia links are kept only when the title shares a topic word.

## Simulations and the viz library

Two kinds of interactive block:

- Generated sims: a model writes one self-contained HTML page for the block. `lib/simcheck.js` runs the check in a child process (the worker also kills its own Chrome on timeout, so no browser is left behind) (`lib/simcheck-worker.js`, stripped environment, hard kill after `IA_SIMCHECK_MS`, default 25 s, one check at a time), so an endless loop in a sim cannot freeze the server. The worker opens it in headless Chrome (or `jsdom` when Chrome is missing or `IA_SIMCHECK=lite`), collects JS errors, moves every slider, checks that `report()` fires and that the canvas is not blank. The sim never states the answer to a question, and its default control value is never the answer.
- Viz widgets: hand-written step-through components in `public/viz/` (`algo`, `structure`, `prob`, `geo`, `frac`, `scatter`, `games`), loaded lazily by `viz/index.js`. They share state with the room, so two students see the same step.

Sim library and generator: the standalone sim generation engine lives in a separate private repository, https://github.com/ishitzzz/proto-sim-engine (branch `lib-sim-gen`). It is not part of this repository.

Controls in a sim are relayed to the room through the parent page (`ctl` messages), so a partner sees the sliders move. Sims are re-checked at 420px width because students use phones. A plot of a height or an altitude stops at the ground: `public/graph.js` floors the curve and the y axis at 0 when the y axis or a series names a height, and the generation prompts ask for the same, so no curve is drawn below zero.

## Language inside a lesson

The lesson language reaches the text the app itself writes to a student, not only the generated content. `lib/lang.js` holds the string table (Hindi today, English fallback); the room puts it on the student payload as `strings`, and the retry prompt, the correct and not-quite feedback, the remediation card, the bonus label, the practice suffix, the source labels and the "Added for you" tag all read from it. Generated widgets and sims get the language in their prompt, so their titles, axis names, slider labels and instruction lines follow it too. A question is filtered where it enters a lesson (`fitsLanguage` in `lib/generate.js`, applied to the base blocks, the bank, and the harder and easier swap pickers in `lib/room.js`), so lessons generated before the filter existed are covered as well. App chrome (Skip, Check, Question 1 of 5, the finish screen headings) stays English.

## Rooms, sync, the sim gate and replay

- A room is created by `POST /api/assignments/:aid/room` and addressed by a 6-character id. The browser remembers its own room per assignment in `localStorage`. A viewer opening a link to someone else's room joins only through an explicit `join=1`.
- Members, step index, answers, mastery, controls, chat and whiteboard live in the room state, saved to `rooms` on every change and cached in memory.
- The sim gate: after a simulation block, Continue stays locked until the student actually moves a control. The unlock fires only on a real control message from the iframe, not on focus.
- Replay: the teacher results page marks an attempt as replayable when its room state still parses. Replay opens the room read-only with `?watch=1&key=...`. A missing lesson or corrupt state returns 404, and a removed block renders a "This block was removed" note.
- A dead room link (`?r=` pointing at nothing) shows a notice instead of silently starting solo.
- Ghost members (joined, never acted, in a room of two or more) are pruned on boot. Deleting a student from the roster cascades to multi-member rooms.

Room performance: the parsed lesson is cached per assignment (re-parsed only when the stored text changes), room state writes are debounced to at most one per room every 1.5 s (`IA_ROOM_SAVE_MS`, 0 disables) and flushed on SIGTERM, before leaderboard and teacher reads of the `rooms` table, and when a group room is created. A hard kill can lose up to 1.5 s of room actions. Rooms idle for 30 minutes with no open stream are dropped from memory and reload from SQLite on the next visit. Measured locally on one core with the load generator on the same machine (`test/load-rooms.mjs`, one student per room, one action per second): server CPU for 100 students fell from about 5.3 s to about 2.7 s per 18 s run; room saves went from 3.6 s to 0.5 s. Deltas instead of full views are not done.

## Adaptive engine

Per concept per student, mastery starts at 0.45 and moves with each answer (first-try correct raises it most, a wrong answer lowers it). In `lib/room.js`:

- Wrong first try: insert a different explanation of the concept, resources, and an easier question after the current block. If the model is free, a new visualization is generated on the fly (`IA_NO_OTF=1` disables this).
- Second wrong try on the same question: the question closes and a reteach card takes over. The card carries one sentence naming the wrong idea the student picked, two sentences of re-explanation, and one worked example as three lines (the case, the step, why it works). It is built at serve time from the language tables, so a Hindi lesson gets a Hindi card, and it carries no external links: the "learn it another way" material on a reteach card is our own simulation, never a link out. The first-wrong extra-help card carries no resource links either: no lesson renders an outbound link. Then a fresh question on the same topic is served as a practice question, and it counts as a retry, never a first try, so the first-try number stays honest. While the card's own simulation is still being built, Continue stays disabled with "The picture is on its way." under it, so a student cannot skip the part that teaches. One reteach per topic per run: a second failure on the practice question just moves the run on. If no fresh question exists for the topic, the card still shows and the run moves on.
- Right first try with high mastery: swap a later repeat question for a harder one.
- Partner practice: when one member answers correctly, the others may get a practice question on the same concept.
- Finish card: the first-try count is out of every main question in the lesson, so the denominator stays put when a student reopens a question. The skipped list comes from the server's skip state, so a question the adaptive rule skipped stays listed after a later repeat replaces it. Teacher Results counts answered questions instead, so a skipped question the student later answers shows up there as a first try.
- Helper bot: a chat helper answers questions and nudges after a stall. Replies are screened so they never leak an unanswered quiz answer.
- Race mode: timed challenges score points by first-try correctness and speed.

## Teacher tools

- Results (`/t`): per-concept understanding, pairs versus solo, stuck points, common wrong ideas ranked, resources opened, per-student drill-down, attempts with replay. Anonymous visitors only ever see aggregate stats.
- Block editor (`/ed`): every block has quick changes (easier, harder, different example, add a hint, fix wording), a free prompt, and "mark a weak spot" which draws a box on the preview. Changes go live for new students at once. A student already in the lesson keeps their progress and sees the edit on reload.
- Results mark a main question "skipped (already mastered)" when nobody saw it, show a bonus question that replaced it, and list bonus questions separately.
- A pair shows as one row named "A + B" carrying the pair's shared answers, so neither member reads as a student who did nothing and the pair's topic percentages are not counted twice. Joined and finished still count people.
- A topic's % is points per question the student actually answered (right first try 1, right after a retry half, not solved 0). Skipped and not-reached questions are coverage, not zeros: the topic line names how many of the topic's questions were answered and how many students answered them ("All 4 questions answered by 3 students"), and a topic with nothing answered reads "not started" rather than 0%. A question nobody was asked reads "not asked".
- A bonus question that replaced a main question is stated once, naming every student it applied to.
- A reteach shows per student in the attempts row ("Reteach: <topic>") and in the adapted count on the same page.
- Where the time went: seconds per card, averaged per student, from the gap between a student seeing a card and their next act (gaps capped at five minutes so a closed tab is not counted as thinking), with one line naming the card or simulation the class spent the longest on.
- The pairs-versus-solo lines name the students, and a note says a student who worked alone and then in a pair is named in both lines, so the two lines do not add up to the joined count.
- The finish card credits a question the student swapped for a harder one: a first-try right answer on the harder question counts in the numerator, over the full set of main questions.
- Roster: `student-delete` removes a student's events and drops them from rooms.

## Group collaboration (spike)

Status: built and deployed. Teacher Groups page (`/g/:id`), student group room and dock, shared-answer voting, voice and opt-in video, and TURN relay all run on the live demo. Teacher-made groups and voice/video are off until the teacher turns them on; a student can still invite a friend from the lesson page and work as a pair without any of it. Not tested on iPhone Safari.

- Per assignment: `Student collaboration` (default off), plus `Voice` and `Video` sub-switches (default off). Turning collaboration off turns the others off. Solo and the pair race are unchanged.
- Groups of 2 to 4, hard cap of 4 enforced on the server. A student can only enter a group room assigned to them. There are no public links to a group room.
- Shared answer: any member proposes an option, others agree or disagree, and the answer commits when strictly more than half of the present members agree. Wrong commits follow the normal retry flow. Events record the group and the individual contributions.
- Teacher can mute or remove a student live.
- Voice and video: WebRTC mesh, signalling relayed over the existing SSE and `POST` channel. The server never carries media and nothing is recorded. ICE servers come from `GET /api/room/:id/ice`: public STUN, plus TURN from environment variables (`TURN_JSON`, or `METERED_APP` and `METERED_API_KEY` for Metered Open Relay). TURN credentials are never in the repo or client source. Groups saves carry a revision, so a stale page gets a 409 instead of overwriting another session. Names a teacher adds by hand are stored with the collaboration settings and shown as not yet opened.
- Group events logged: `member_joined`, `member_left`, `member_reconnected`, `mic_on`, `mic_off`, `cam_on`, `cam_off`, `speaking_started`, `speaking_stopped`, `answer_proposed`, `answer_vote`, `answer_committed`, `hint_requested`, `sim_interaction`, `chat_sent` (length only), `conn_quality`, `media_failed`.

## LLM layer

`lib/llm.js` calls OpenRouter free models in order and logs every fallback. Reasoning models run with reasoning disabled. Only free models are used.

`lib/gateway.js` (enabled by `IA_GATEWAY=1`, off by default) adds a rate limiter that protects the free cap, priority lanes (helper, then lesson, bank, sim), response caching, in-flight de-duplication, a per-model health score, and optional overflow providers (Groq, Gemini) via `IA_OVERFLOW=1`. `GET /api/llm-stats` (admin header) reports its metrics.

## Seed fixtures

`data/fixture.json` holds the demo lesson, its sims, resources and sample events, plus `more[]` extra lessons (`ratio001`, and a binary-search-tree lesson). `lib/seed.js` upserts them and refreshes them when the fixture hash changes. Seeding runs when `IA_SEED=1` is set, or on demand with `POST /api/dev/seed` (only when `IA_SEED` is set).

## HTTP API

Student side: `GET /api/assignments/:id`, `POST /api/assignments/:id/room`, `GET /api/room/:id/stream` (SSE), `GET /api/room/:id/state`, `POST /api/room/:id/{act,chat,cursor,rtc,challenge}`, `POST /api/answer`, `POST /api/event`, `GET /api/sim/:aid/:sim`.

Teacher side (session or `key`): `POST /api/assignments`, `GET /api/assignments/:id/{status,results,events}`, `POST /api/assignments/:id/{student-delete,events-delete,challenge}`, block and sim edit routes under `/api/assignments/:id/`, and the collaboration routes `GET|POST /api/assignments/:id/collab` and `POST /api/assignments/:id/collab/mod`.

Ops: `GET /healthz` returns JSON (`ok`, `warming`, uptime and `persist` status: last good save, failure count, last error; 503 only if the database does not answer), `GET /api/llm-log` and `GET /api/llm-stats` (header `x-admin`).

## Configuration

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Required to generate. Free models only. |
| `YOUTUBE_API_KEY` | Optional. Wikipedia is the fallback for resources. |
| `PORT` | HTTP port. Default 3000. |
| `IA_ALERT_URL`, `IA_TEXT_LOGS` | Optional alert webhook; plain-text logs. |
| `IA_DB` | SQLite path. Put it on a persistent disk. |
| `IA_MODELS` | Comma list overriding the model order. |
| `IA_GATEWAY`, `IA_OVERFLOW`, `IA_OVERFLOW_MODELS`, `IA_DAILY_CAP`, `GROQ_API_KEY`, `GEMINI_API_KEY` | Gateway and overflow providers. |
| `IA_ADMIN_TOKEN` | Enables the admin endpoints. |
| `IA_SEED` | Enables seeding. |
| `IA_NO_OTF` | Skip on-the-fly visualization generation (tests). |
| `IA_SIMCHECK`, `IA_SIMCHECK_MS`, `CHROME_PATH` | Sim check mode, its time limit in ms, and the Chrome binary. |
| `IA_SIGNUP_CODE` | Optional. When set, sign-up needs this invite code (`code` field). |
| `IA_ROOM_SAVE_MS` | Room save debounce in ms (default 1500). |
| `IA_GEN_DAILY`, `IA_PROXY_HOPS` | Daily cap on new assignments across everyone (default 40); proxies in front of the app (default 1, 0 to ignore `X-Forwarded-For`). Client IP is `CF-Connecting-IP` when present, else the entry that many hops from the end of `X-Forwarded-For`. |
| `DEMO_TEACHER_KEY`, `DEMO_TEACHER_PASSWORD` | Demo teacher credentials, applied on every boot. Random when unset. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional persistence for hosts with an ephemeral disk. |
| `IA_NEON_URL` | Neon Postgres connection string. When set, every table is mirrored into Postgres every 30 s (changed rows only). SQLite and Redis keep working unchanged. |
| `IA_NEON_PRIMARY` | Set to `1` to restore from Neon at boot (when the local database is empty) before trying Redis. Leave unset until parity is proven. |
| `IA_NEON_SCHEMA` | Postgres schema for the mirror, default `public`. Tests use their own. |
| `IA_NEON_ALLOW_SHRINK` | Set to `1` to allow a sync that deletes more than half of a Neon table. |
| `METERED_APP`, `METERED_API_KEY` or `TURN_JSON` | TURN credentials for group voice. Never commit these. |

Design decisions and known limits are in `docs/adr/`. Room ids are 16 hex characters (older 6 character ids still work).

## Neon mirror

`lib/neon.js` copies SQLite into Neon through Neon's HTTPS SQL endpoint (no driver). Tables get the same columns plus `_h`, a hash of the row; only new, changed or deleted rows are sent. A failure is logged, counted and alerted, and never blocks the app. It refuses to sync when the local `users` or `assignments` table is empty while Neon has rows, or when a sync would delete over half of a table, so an empty local database cannot wipe Neon. `GET /healthz` reports `neon` (`ok`, last ping time, sync age, rows, failures); `?db=1` forces a live ping, otherwise it pings at most hourly. Neon's free plan has 100 compute hours a month and suspends after 5 minutes idle, so pinging it every 10 minutes would use most of that: the 10-minute uptime job does not force a database query, an hourly job does. External monitoring is UptimeRobot (free, no card, alerts to the spare Gmail): one HTTP monitor on `/healthz` and one keyword monitor on `/healthz` that alerts when `"neon":{"ok":true` is missing, both every 5 minutes. These reach the app, and the app pings Neon itself at most hourly, so the 5-minute checks do not keep Neon awake. GitHub Actions cron was tried and removed: scheduled runs never fired on the spare repository. `GET /api/neon-parity` (admin header) compares every row hash. Run `IA_NEON_URL=... IA_NEON_SCHEMA=ia_test node test/t-neon.mjs` to test against a real database.

## Student tokens

The first time a name joins a room (`GET /api/room/:id/state?join=1`), the server returns an HMAC token for that room and name (secret from `IA_TOKEN_SECRET`, or a random one kept in the `meta` table). The page stores it in localStorage and sends it as the `x-ia-token` header (POST) or `tok` query parameter (stream, state). Today a missing or wrong token is only counted (`/healthz` shows `tokens.ok`, `bad`, `issued`); nothing is refused. Set `IA_TOKEN_ENFORCE=1` to refuse a name that was already issued a token when the token is missing. Names that joined before the token existed are not affected. Known cost of enforcing: a student who clears browser storage or switches device cannot rejoin under the same name in that room. Graph and game scores are still sent by the browser; scores that arrive less than 2 seconds after the same student's previous action are logged with `too_fast` and not changed.

## Schema version and dashboard stats

Lessons carry `schema_v`. `lib/migrate.js` runs numbered migrations at boot (after restore, before serving) and records the version in the `meta` table; migration 1 backfills `schema_v`, `concepts` and `bank` on older lessons. Add a new object to `MIGRATIONS` for each shape change. The dashboard's student and completed counts are cached in memory per assignment and recomputed only when its event count, last event id or lesson size changes (measured locally with 100,000 events on one assignment: 823 ms cold, 8 to 10 ms after). This is a cache, not a stored rollup table; the results page still computes from all events.

## Prompt versions and the eval report

`lib/prompts.js` holds one version string per prompt (`PV`). Bump it when you edit a prompt. Each model call logs its `pv`, and each lesson stores `lesson.pv`, so quality can be compared across prompt and model changes. `node tools/eval.mjs [path/to/ia.sqlite]` reads the stored lessons and prints, per model and prompt version: structural checks passed (the golden checks), how often the answer-key checker agreed, was disputed or approved by a teacher, and how many sims passed the automatic check. It needs no API key. Model lists are still the constants in `lib/llm.js`; `IA_MODELS` overrides the default list. Not built: a judge-based eval of answer quality and a CI job.

## Logs and alerts

All logs are one JSON line each (`ts`, `level`, `msg`); set `IA_TEXT_LOGS=1` for plain text. Requests that return 5xx or take over 3 s are logged with path, status and ms. `IA_ALERT_URL` (optional, a Slack or Discord style webhook) gets a message when saving to Redis has failed 3, 6, 9... times, at most one per 30 minutes. `/healthz` shows the same state for an external uptime monitor.

## Abuse limits and headers

`lib/limits.js` holds in-memory sliding windows. Sign-up: 5 per hour per IP and 60 per hour overall. New assignments: 12 per hour per teacher, 20 per hour per IP, 40 per day overall (`IA_GEN_DAILY`). Starting lessons: 300 per hour per IP. Helper replies: 40 per room and 200 per hour per IP, after which the helper tells the student to use the hint or ask the teacher. Login attempts are limited per email and IP. Passwords are hashed with async scrypt and expired sessions are purged hourly. Every response carries `X-Content-Type-Options`, `Referrer-Policy: no-referrer` (so a `?key=` URL is not sent to other sites) and `X-Frame-Options: SAMEORIGIN`, plus HSTS over https. `/api/dev/seed` answers only direct loopback calls. The teacher key still travels in the URL for existing links; moving to cookie-only is not done yet.

## Persistence on an ephemeral disk

With the Upstash variables set, `lib/persist.js` copies every table (users, sessions, assignments, sims, versions, resources, events, meta, rooms, challenges, collab) to Redis every 30 s and on SIGTERM. Each table is cut into chunks of about 400 KB, gzipped, stored under `ia:v2:<table>:<n>`, and a manifest key lists the chunk counts. A chunk is written only when its hash changed, so an edit rewrites a chunk or two, and there is no total size cap. Failures are logged as JSON and shown in `/healthz`. On boot with an empty database it restores from the manifest (or from the old single `ia:snapshot` key once). If a restore fails, saving is switched off for that run so a broken restore cannot overwrite the stored copy. The server starts listening first and answers 503 "waking up" (HTML pages reload themselves) until the restore is done.

## Tests

    node test/three-state.mjs     # topic states: not started / skipped / first-try count, answered only
    node test/dedupe.mjs          # duplicate practice guard: exact and overlap, model band, fail open
    npm test                      # test/all.js
    node test/t-collab-api.js     # collaboration API, needs a running server on :3450
    node test/t-collab-vote.js
    node test/t-limits.mjs        # sign-up limits, headers, async login, dev seed gating (running server on :3450)
    node test/t-roomsave.mjs      # debounced room saves survive SIGTERM and a hard kill
    N=100 node test/load-rooms.mjs # latency and error count with N students (running server on :3450)
    node test/t-neon.mjs          # needs IA_NEON_URL: sync, drift detection, delete, restore, empty-local refusal
    node test/t-persist.mjs       # chunked persistence against a mock Upstash: no size cap, partial writes, restore, loud failure
    node test/t-log.mjs           # JSON log lines and the alert webhook (rate limited)
    BASE=http://localhost:3450 node test/t-keys.mjs  # answer-key flags, approve and switch, API auth
    node test/t-token.mjs         # token issued once, warn-only mode lets a missing token through, /healthz counters
    node test/t-migrate.mjs       # numbered migrations and idempotence
    node test/t-pv.mjs            # prompt version reaches the call log
    node test/t-jobs.mjs          # jobs list and retry auth, retry with nothing failed
    node test/t-simcheck.mjs      # sim checker child process: endless loop is killed, server loop keeps running

`test/all.js` runs the suites against a mock model server (`test/mock-or.js`) and headless Chrome. Chrome tests check desktop and 390px widths. Browser tests need `puppeteer-core` and a Chrome binary.

## Duplicate practice

A bonus question is dropped when it repeats an idea the student already met in the same topic. Two rules run in order: an exact normalized match or a content-word containment of 0.85 or more is dropped without asking anything, and pairs between 0.55 and 0.85 go to one batched model call per bank, which answers `dup` or `different` per pair. Anything the model cannot answer clearly is kept, and a failed or slow call keeps every question, so a model hiccup never makes a question vanish. Comparison covers core against bonus and bonus against bonus. The serve-time bank uses only the exact and 0.85 rules, so a room never waits on a model.

## Deployment

The `Dockerfile` runs `node server.js` with no build step. The live demo runs on Render (free plan) from a small public repository whose Dockerfile unpacks a pinned code archive. Render auto-deploy is off, so each release is a manual deploy. The free plan spins down when idle, so the first request after a pause is slow, and the SQLite file survives deploys but not a plan reset. Set `UPSTASH_*` to restore data after a reset.

Release checklist: run the regression tests, push to this repository, publish the archive, deploy, then fetch a changed file from the live URL to confirm the new build is serving.

## Repository layout

    server.js          HTTP server, startup gate, static pages, boot
    routes/            route files in match order: auth, assignments, collab, room, student, editor
    lib/shared.js      helpers the routes share (json, body, job runner, stats, event log)
    lib/               auth, db, room engine, generation, llm, gateway, simcheck, results, collab, persist, seed
    public/            pages (a, t, e, ed, new, dashboard, landing, alt, gallery), board.js, graph.js, chat.js, nav.js, viz/
    data/fixture.json  demo lessons
    test/              suites and screenshots scripts
    docs/              screenshots
    golden/            generation quality checks
    tools/             timing tools

## Conventions

- No framework and no build step. Plain ES modules.
- No comments or labels in code. Names carry the meaning.
- Free models and free infrastructure only.
- Everything must work on a phone at 390px and on Windows.
- Student-facing text never reveals an answer (sim defaults, graph markers, helper replies, reteach cards before the student advances).
