# 3. Answer keys are checked by a second model and approved by the teacher

Status: accepted.

Context. A model writes both the question and its answer key. A wrong key marks correct students wrong.

Decision. After generation, a second call solves each question without seeing the key. A different pick flags the question. The teacher keeps the key or switches to the checker's answer in the editor. Flagged questions still reach students until the teacher decides.

Consequences. One free model is a weak judge, so flags are hints, not verdicts. Agreement rates per model and prompt version are in `tools/eval.mjs`.
