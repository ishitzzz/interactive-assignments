# Disputed answer keys: detection, never rewriting

A question whose explanation's own number lands on a different option (or on no
option) is kept as generated. The key is never rewritten.

## Generation (`lib/generate.js`)
- `checkQuestion` runs the explanation against the key. If the number matches no
  option, the question is marked `keycheck: 'disputed'` with a `keycheckNote`.
- One targeted `repairQuestion` attempt is made for that single question. If the
  repair still disagrees, the question is served anyway, still disputed.
- `validateLesson` hard-fails only on structural breakage, for example a graph
  series that goes below zero for a quantity that starts at or above zero.

## Second pass (`lib/keycheck.js`)
- `applyPicks` folds the second-pass picks back into the lesson. It cannot clear
  a dispute: once `keycheck === 'disputed'`, a later pass may add its own note but
  the mark stays.

## Teacher surface
- `GET /api/assignments/:id/key-review` returns `{checked, total, disputed}`.
- `/e/:id` renders the red "N answers to check" card, one block per disputed
  question, with "Your answer" and "Checker picked" and the two buttons. A
  flagged question still grades against the teacher's own key.

## Live evidence (build 169, sha af9a89e)
- Lesson 7c6fd233, generated on build 169: `checked: 9, total: 9, disputed: 5`
  (q2, q4, b11, b12, b22). The card renders "5 answers to check" on `/e/7c6fd233`.
- Render log, same generation:
  - `[llm] groq ok openai/gpt-oss-120b 2260 ms` (the intended primary model)
  - `[llm] groq failed: openai/gpt-oss-120b ... Rate limit reached ... tokens per minute`
  - `[llm] groq ok openai/gpt-oss-20b 1799 ms` (fallback only, after the cap)
  - `[generate] answer key disputed, key kept as generated q2 ...` and the same for
    q4, b1, b12.
