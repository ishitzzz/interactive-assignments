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
- [ ] 6 Design pass: landing, dashboard, student UI at 390px and desktop, screenshots
- [ ] 7 Tests: e2e in headless Chrome (teacher signup -> create -> two students in one room -> adaptive branch -> stats)
- [ ] 8 Hosting notes / deploy (free host, env vars), README
