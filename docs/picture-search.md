# Real pictures for reteach cards: how the search works, and what it got wrong

The rule (owner, 1 Dec): visuals means real images, never drawn diagrams.
A reteach card that needs a picture fetches a real, freely licensed image and
explains on the image itself. Where no good image exists, the generated drawing
is still allowed, but the card has to say which path it took and why.

## The lesson topic is the search key, not the concept name

This was the first thing the pipeline got wrong, and it is worth not relearning.

Querying Wikimedia Commons with the concept name returns the wrong subject,
because the concept words appear in the titles of unrelated photographs:

| query tried | what came back |
| --- | --- |
| `Evaporation and condensation diagram` | "Urine evaporation and condensation tanks" (CC BY 2.0), "Installing condensation pipes for the HVAC system" (CC BY 2.0), "Condensation above wing and in flap end vortex" (CC BY-SA 2.0) |
| `Water cycle` | "The Water Cycle (SVS30580).png" (public domain, NASA/NOAA style), "Natural water cycle 1.jpg" (CC0), "Simplified-water-cycle.jpg" (CC0) |

Every one of the first query's results is a correct picture of condensation and
none of them is a picture of the water cycle. The words match; the subject does not.

So `findPicture(concept, language, misconception, topic)` takes the lesson topic
and searches it first: `"<topic> diagram"`, `"<topic>"`, then the concept name
as a fallback. A candidate is only kept when its own title names a topic word.
That single rule is what rejects the urine tanks: their title shares no word
with "Water Cycle".

## Filters, in order

1. Licence is CC0, public domain, CC BY or CC BY-SA. Anything else is dropped.
2. At least 600 px wide.
3. Aspect between 0.9 and 2.4.
4. The file title shares a word with the lesson topic. Concept words alone are not enough.
5. Score: topic word hits x3 + anchor hits + 2 for diagram/cycle/process/illustration/scheme
   in the title + 1 for CC0/public domain + 0.5 for 1200 px or wider.

The 900 px thumbnail is downloaded into `public/img/<sha1-12>.<ext>`. Nothing is
hotlinked and nothing is fetched while a student is waiting. The record keeps
file, licence, title, artist credit, source URL and the rejections with reasons.

## Rejections that were correct, and one that was not

Correct: "Hydrologic cycle.png" is 535 px wide. "The Water Cycle - Adapted
Version.png" is 556 px wide and 0.71 aspect. "Diagram of a continuous operation
cloud chamber" shares no title word with the topic.

Not correct, caught by eye and not by a filter: "Natural water cycle 1.jpg"
(CC0) is hand-drawn with hand-lettered labels that are unreadable at card size,
and "Simplified-water-cycle.jpg" (CC0) is an Indonesian-language sketch. Both
pass every filter above. Legibility and language are judged by looking at the
picture, so a human or vision check stays in the loop before a card ships.

## Paths, counted rather than rounded

Every concept gets a record with `path: image | drawing | none` and a reason.
`pathReport()` returns the counts and the list behind each count, so the split
reported to the teacher is traceable to records, not to an impression.

## Categories beat keywords; the crop comes after the marks

Browse the source's own categories rather than searching keywords:
`list=search&srnamespace=14` for categories naming the topic, then
`list=categorymembers&cmtype=file` inside the two or three that fit. For the
water cycle that returns 143 files across three categories and surfaces
"Diagram of the Water Cycle B.svg" (CC BY-SA 4.0, 2409 by 1524), a modern 3D
render whose labels are Welsh and sit outside the drawing.

Cropping to the region that shows the misconception is what makes a labelled
image usable: the same SVG cropped to x 0.20-0.69, y 0.30-0.85 has **0 OCR
words**, where a wider crop of the same file had 17 and 6. But the crop has to
be derived from the marks (union of the mark boxes plus a margin), not guessed:
two guessed crops leaked label text before the third, marks-first crop came out
clean.

Categories do not work for abstract topics. "Fractions" returns binary
decomposition fractals and a photograph of a puzzle; those concepts fall back to
the generated drawing, and the record says so.

Timings per concept, instrumented: search 97 to 208 ms per query, download 109
to 227 ms, OCR 115 to 373 ms, total 4.7 to 5.0 s, of which 3.3 s is the
deliberate gap between three queries (Wikimedia refuses rapid calls).
