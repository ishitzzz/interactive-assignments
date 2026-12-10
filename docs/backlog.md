# Backlog

Work agreed with Ishit that is not being done yet. One line each, newest last.

- **Editor chrome around the Hindi topic-drift flag is still English.** "Edits are live right away. Students already in the lesson see them when they reload. Use the box under each block to ask for a change.", "Mark a weak spot", the ask placeholder ("Ask for a change, e.g. make it easier..."), the "Add a section" box, and the compare panel headings ("Before" / "Suggested") all stay English on a Hindi lesson. Same class of problem as the flag sentence, which now comes from the language table (`lib/lang.js`). Not to be done the night of 11 Dec; Ishit said put it in the backlog. The lesson chrome already has a phrase table, so the fix is to move these strings into `EN`/`HI` and render them with `stringsFor(lessonLang(lesson))`.
- **Revoked-credential proof after rotation.** Once the rotation goes ahead, prove the old demo and QA teacher logins fail, and that a saved teacher key link behaves the way we tell Ishit it will (an old key stops working, a rotated one opens the editor). Report actual results. Held until the rotation happens; not to be tested before it.
