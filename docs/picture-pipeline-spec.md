# Picture pipeline spec (v1, for approval)

One entry point per stage. The generation code calls `pictureForLesson()` in
`lib/pictures.js`; nothing else in the app touches discovery, verification or
marking. Every stage returns `{ok, value, why, ms}`; a stage that fails does not
degrade silently: the card takes the drawing path and the record says which
stage failed and why, with the rejected candidates listed.

| # | Stage | In | Must prove to pass | On failure |
|---|-------|----|--------------------|------------|
| 1 | Concept in | lesson question + concept id + misconception + lesson language | concept id is a slug we can translate to English query words (`data/concepts.json`: id -> English name, subject terms, quantitative flag); misconception present | no concept key -> `path: none`, reason `no english concept key` |
| 2 | Form decision | concept record | picture is the right form: `quantitative: false` and `schematic: false` in the concept record (derivative, integral, entropy, opportunity cost, work are quantitative; circuit and field-line concepts are schematic) | drawing path, stop. No discovery cost. |
| 3 | Discovery | English query (concept name + subject terms) | at least 3 candidates with a fetchable URL from Openverse (Wikimedia, Flickr, museum collections) plus Wikimedia Commons search; each candidate carries title, description, tags, size | fewer than 1 candidate -> `path: drawing`, rejected list says `no candidates` |
| 4 | Licence + fetch | candidate URL | licence string matches `cc0 / public domain / cc by / cc by-sa`; min side >= 600 px; aspect 0.9-2.4; bytes 8 KB-6 MB; image written under `public/img/<sha1>.jpg|png`; licence, artist, source URL stored on the asset | reject with the exact reason (`licence cc by-nc`, `too small 420`, `aspect 3.10`), next candidate |
| 5 | Subject verification | fetched image | one Gemini call asks **only** for a neutral one-line description (concept never named in the prompt); code compares that description plus the returned `on` strings against the concept's subject terms; no term present -> reject | reject with the description quoted (`described as "a payload bay", which does not name the concept`), next candidate; none left -> drawing path |
| 6 | Framing | marks + image | crop is the least crop that fits the card aspect (312x220) and contains every mark; a look at 390 is recorded per card (text fragment, stray leader, line that goes nowhere) | fail the look -> reject the candidate, next one; record `looked` with the note |
| 7 | Marking | verified image | same single Gemini call returns part boxes; `acceptMarks` rejection pass (out-of-range, tiny, off-image); overlap rule (no pill on a pill, no pill on another pill's leader); pills in the lesson language | marks rejected -> the card ships the image with no marks only if stage 6's look passed, and the record says `marks: rejected`; never a card with an image and no marks silently |
| 8 | Render | image + marks + caption | rendered only through `lib/card.js` (`cardCSS` + `cardHTML`); no other card markup anywhere | render throws -> drawing path, error recorded |
| 9 | Record | all of the above | `data/pictures.json` keyed `concept|language`: path, reason, licence, credit, source, marks, `looked`, rejected[] with reasons, `ms` per stage (search, download, ocr, vision, render) | record write fails -> the card still ships, warning logged |

## Rules that sit above the stages

- Free sources only. No key required for discovery (Openverse and Commons are keyless).
- One vision call per candidate, paced ~4.2 s apart (15 rpm ceiling), no retry loop;
  a single retry on HTTP 503 then reject.
- Cache per concept+language: a concept is discovered once and reused; the student
  path does zero network work.
- Charts, graphs, maps and tables are rejected unless the concept is quantitative
  (stage 2), and the rejection is recorded with that reason.
- The lesson language never enters the search: discovery and the description
  comparison run in English; callouts and caption stay in the lesson language.
- No fallback from the English concept key to the Hindi concept name. Missing key
  means drawing path, because that fallback is how "Urine evaporation and
  condensation tanks" came back.

## Cleanup that is part of the work

- One entry point per stage, called by the real generation code. The scratch
  harnesses at the repo root (`pickrun.mjs`, `gemcard.mjs`, `croptest*.mjs`,
  `drift*.mjs`, `catpick.mjs`, `catsearch.mjs`, `catpool.mjs`, `rank.mjs`,
  `textscan.mjs`, `annotbuild.mjs`, `vltest*.mjs`, `visiontest.mjs`, `gtest.mjs`,
  `gemtest.mjs`, `gemtest.mjs`, `drawcard.mjs`) move to `tools/scratch/` with a
  README line saying they are not on any shipping path; the two that stay
  (`run32.mjs`, `vtest.mjs`) become `tools/check-pictures.mjs` and are the only
  supported way to reproduce the acceptance numbers.
- `lib/marks.js` posts to `generativelanguage.googleapis.com` with `x-goog-api-key`
  (fixed; proven by calling the committed function, 1.2 s and 0.8 s on two images).

## Acceptance

Run `node tools/check-pictures.mjs` over the 32 concepts and report three numbers:
right subject, no picture, wrong subject. Wire into generation only when
**wrong subject is zero**. Secondary number: labelled-card pass rate (pass /
partial / weak / fail) judged by looking at 390 renders.

## Measured so far (not the acceptance run)

Description-check proven on the committed function: water cycle diagram ->
"An educational diagram illustrating the water cycle in Welsh"; projectile graph ->
"A graph showing projectile path height versus distance", rejected. Six concepts
through the new pipeline: stack frame right ("Nested call stack.png"), centripetal
right ("Breaking String.PNG"), osmosis / digestion / Doppler none, heat vs
temperature still picks a weather map (quantitative flag let a map through, which
stage 2 has to catch).

## 5. Credit rules

Two licence classes, recorded on every asset as `licence_class`:

- `free`: CC0, public domain (PD-old, PD-US, PD-self, PD-author, PD-art), CC BY, CC BY-SA, FAL. No visible credit required. Keep the record anyway.
- `credit_only`: everything else usable, including commercial education sites and CC BY-NC where the use is non-commercial. The image is allowed; the credit is mandatory.

The visible credit is the **site name only**: one line, 9 px, low contrast, right-aligned under the caption, tappable, linking to the source page. Never the author, never the licence text, never a paragraph. Author, exact licence and file page stay on the asset record for the audit trail.

Rejected outright, whatever the class: GFDL-only, ND, anything with an unclear licence, and anything whose licence page cannot be read.

### Baked-in text

The vision call returns the visible text, the natural language of any prose in it, and the writing system. The image is rejected only when the call names prose and that language is neither the lesson language nor English. Notation is neutral: a formula such as S = integral f(x) dx, Greek letters, chemical symbols and bare axis labels have no language and are never rejected for this. All three fields are stored on the asset record (`baked.text`, `baked.proseLang`, `baked.script`) so a wrong-language row can be audited later.

## 6. Free archive vs credit-only sources

`sources.json` holds ~150 education domains grouped by category (`free-archive`, `school`, `higher-ed`, `medical`, `code`), each with a default `licence_class`. Discovery searches the registry (site-filtered) plus one unrestricted search, and ranks `free-archive` results above `credit_only` so a free image wins ties. A `credit_only` hit is never rejected for being credit_only; it is used with its site credit and goes on the pre-ship list to replace or clear.

## 7. `public/img` hygiene

`public/img` is 22 MB of reference images used by local harnesses and the concept fixtures. It is gitignored and it is **excluded from the deploy tarball** (`rm -rf public/img` before packing) because the host caps uploads at 25 MB. Nothing in the running app may reference a file in `public/img`; served images live in the data directory, not the repo.
