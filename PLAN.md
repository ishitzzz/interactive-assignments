# Build plan (Ishit's 8 Dec voice note, 6-12 hours)

Flow he described: teacher writes a prompt or uploads an assignment -> one shareable link (not a PDF, not a Google Form) -> interactive assignment with graphs inserted dynamically -> questions change dynamically by whether the student understood the concept (resources, better questions, explanations when not) -> two students collaborate on one assignment, Miro-style, from one shared link -> teacher sees both and richer stats. Plus landing page, logins, teacher dashboard. Free OpenRouter models only. Push often.

Decisions (mine, no asks):
- Repo stays ishitzzz/interactive-assignments (private). His "IGI/DIG last name" could mean the spare GitHub dijlastname-svg; I only hold repo-scoped tokens there, so not moved. Reported to parent.
- No framework, no build step: Node 22 + node:sqlite + vanilla ES modules. Sync for collaboration via SSE + POST (no websocket dependency).
- Passwords: scrypt. Sessions: random token in HttpOnly cookie.

- [x] 1 Accounts: teacher signup/login/logout, sessions, ownership of assignments, landing page, teacher dashboard (list, create, stats link)
- [x] 2 Lesson v2: concepts list, graph blocks (safe expression plotter, sliders for params), generation from prompt or pasted/uploaded text (.txt/.md)
- [x] 3 Adaptive engine: per-concept mastery per student, follow-up easier question + targeted explanation + resources when mastery low, skip extras when high
- [x] 4 Collaboration: rooms, invite link, shared step/answers/sim controls/notes board, live cursors, presence; teacher sees pairs
- [x] 5 Teacher stats: mastery per concept, time per step, pair vs solo, misconception ranking, per-student drill-down
- [x] 6 Design pass: landing, dashboard, student UI at 390px and desktop, screenshots
- [x] 7 Tests: e2e in headless Chrome (teacher signup -> create -> two students in one room -> adaptive branch -> stats)
- [~] 8 Hosting notes / deploy (free host, env vars), README

## Round 2 (Ishit 8 Dec 11:58 PM voice): priorities in order
- [~] A Design overhaul: new design system (Inter, indigo accent, cards, option badges), landing, room header with progress. Remaining: dashboard, new, teacher results, editor.
- [ ] B Visualizations beyond physics: widget library (algorithm and data structure step-through, probability experiments, draggable geometry, fraction and number line, match and sort games) chosen by the model per concept, plus graph upgrades. Real runs on maths, CS, biology, chemistry, history.
- [ ] C Concept-based questioning: concept checks per concept, mastery shown to student and teacher, class strengths and stuck lists, both partners checked in a room.
- [ ] D Competition mode: timed attempts, share a challenge link, leaderboard.
- [x] Sim sync between two students (verified both ways, plus late joiner).
- [ ] E PDF upload (browser-side extraction), parked behind A-D.

Queue from 12:37 AM
- [ ] Verify teacher and student annotation (pen, sticky) in headless Chrome, screenshot new toolbar
- [ ] Chat dock: text and emoji (SSE room), GIF (free source feasibility), WebRTC voice (two browsers, STUN only), AI helper in chat
- [ ] Fix on-the-fly graph axis scaling
- [ ] Restyle dashboard and new pages
- [ ] Apply tester findings relayed by main

Queue from testers, 1:09 AM (done: box marks, chips, whiteboard, tabs on new)
- [ ] results.js: count people not rooms, merge rooms per student, hide rooms with 0 answers, fix finished status, min answers for pair stats
- [ ] student: sim blank after wrong answer, remove spoilers, sim default 20 deg, graph y auto-scale, lock after first wrong answer, Not started badge, copied toast, progress bar by concepts
- [ ] editor: sim iframe with marks overlay, publish gate and preview as student, reorder/add/duplicate, undo toast
- [ ] results: challenge card, tabs, heatmap, stuck concept cards, CSV
- [ ] Deploy: push, build tgz excluding node_modules/.git/sqlite, upload via github web (name gets number prefix), Render Manual Deploy (lease L-jo4d... may need reacquire); OpenRouter key env var needs vault approval for render.com
