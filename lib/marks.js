// One vision call per image, at generation time. Returns callout marks or null.
// Latency rule: a card never waits on this. Caller passes a deadline and falls back.
import fs from 'node:fs';

// Gemini through AI Studio only, never Cloud Console. Key comes from the vault file
// (tools vault write-file) or IA_GEMINI_KEY in the environment. Free tier: 15 rpm,
// 500/day shared, so one call per image, cached, and no retry loop.
const VAULT = process.env.IA_GEMINI_KEY_FILE || '/home/sandbox/.vault/ia-gemini-aistudio-free-0bf4a4/password';
const MODEL = process.env.IA_VISION_MODEL || 'gemini-3.5-flash-lite';
const PARTS = 'evaporation, condensation, precipitation, runoff';
// The model is never asked whether the image shows the concept: it says yes to
// whatever it is handed. It is asked to describe the image with no hint of the
// concept, and the caller compares that description against the concept in code.
const prompt = () => 'Return JSON only, no prose, no reasoning: {"describes":"one short factual line saying what this image shows","parts":[{"part":"NAME","box":[x0,y0,x1,y1],"on":"short description"}]}. ' +
  'describes must name what is physically in the image, in your own words. ' +
  'box is normalised 0-1, tight around the visible thing that shows that part. Allowed part names, use only these: ' + PARTS + '. Omit a part you cannot see.';

const key = () => fs.readFileSync(VAULT, 'utf8').trim();
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

/** Ask the model whether the image shows the concept and, if so, for boxes.
 *  One call, AI Studio endpoint. Never throws. Returns {shows, reason, parts, ms} or {error, ms}. */
export async function askMarks(imagePath, opts = {}) {
  const timeoutMs = opts.timeoutMs || 9000;
  const concept = opts.concept || '';
  const t0 = Date.now();
  try {
    const b64 = fs.readFileSync(imagePath).toString('base64');
    const mime = /\.png$/i.test(imagePath) ? 'image/png' : 'image/jpeg';
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': key(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt() }, { inline_data: { mime_type: mime, data: b64 } }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 800, responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const j = await r.json();
    if (j.error) return { error: String(j.error.message || 'gemini error').slice(0, 120), ms: Date.now() - t0, status: r.status };
    const txt = String(j.candidates?.[0]?.content?.parts?.map((p2) => p2.text || '').join('') || '');
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return { error: 'no json', ms: Date.now() - t0, raw: txt.slice(0, 200) };
    const o = JSON.parse(m[0]);
    return { describes: String(o.describes || '').slice(0, 220), parts: o.parts || [], ms: Date.now() - t0, raw: txt };
  } catch (e) { return { error: e.message, ms: Date.now() - t0 }; }
}

/** Reject boxes that are not a mark: scale first (models often answer 0-1000), then filter. */
export function acceptMarks(parts, opts) {
  // Gemini answers [ymin,xmin,ymax,xmax] on 0-1000; other models answer [x0,y0,x1,y1]
  const out = [];
  for (const p of parts || []) {
    const raw = (p.box || []).map((n) => clamp01(Number(n) / (Math.max(...(p.box || [0]).map(Number)) > 1.5 ? 1000 : 1)));
    if (raw.length !== 4) continue;
    const [y0, x0, y1, x1] = raw;
    const b = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    const w0 = b[2] - b[0], h0 = b[3] - b[1];
    if (w0 < 0.05 || h0 < 0.05 || w0 * h0 > 0.35) continue;
    const part0 = String(p.part || '').toLowerCase();
    if (!['evaporation', 'condensation', 'precipitation', 'runoff'].includes(part0)) continue;
    if (out.some((o) => o.part === part0)) continue;
    out.push({ part: part0, box: b, on: String(p.on || '').slice(0, 120) });
    continue;
    const w = x1 - x0, h = y1 - y0;
    if (w < 0.05 || h < 0.05) continue;              // too small to be a part
    if (w * h > 0.35) continue;                       // a box over a third of the frame names nothing
    const part = String(p.part || '').toLowerCase();
    if (!['evaporation', 'condensation', 'precipitation', 'runoff'].includes(part)) continue;
    if (out.some((o) => o.part === part)) continue;
    out.push({ part, box: [x0, y0, x1, y1], on: String(p.on || '').slice(0, 120) });
  }
  return out.slice(0, 3);
}
