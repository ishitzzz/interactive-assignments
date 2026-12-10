// One vision call per image, at generation time. Returns callout marks or null.
// Latency rule: a card never waits on this. Caller passes a deadline and falls back.
import fs from 'node:fs';

// Gemini through AI Studio only, never Cloud Console. Key comes from the vault file
// (tools vault write-file) or IA_GEMINI_KEY in the environment. Free tier: 15 rpm,
// 500/day shared, so one call per image, cached, and no retry loop.
const VAULT = process.env.IA_GEMINI_KEY_FILE || '/home/sandbox/.vault/ia-gemini-aistudio-free-0bf4a4/password';
const MODEL = process.env.IA_VISION_MODEL || 'gemini-3.5-flash-lite';
const PROMPT = 'Return JSON only, no prose, no reasoning: {"parts":[{"part":"evaporation","box":[x0,y0,x1,y1],"on":"short description"}]}. box is normalised 0-1, tight around the visible thing that shows that process. Allowed part names, use only these: evaporation, condensation, precipitation, runoff. Omit a part you cannot see.';

const key = () => fs.readFileSync(VAULT, 'utf8').trim();
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

/** Ask the model for boxes. Never throws. Returns {parts, ms} or {error, ms}. */
export async function askMarks(imagePath, timeoutMs = 9000) {
  const t0 = Date.now();
  try {
    const b64 = fs.readFileSync(imagePath).toString('base64');
    const ext = /\.png$/i.test(imagePath) ? 'png' : 'jpeg';
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, temperature: 0, max_tokens: 700, reasoning: { enabled: false },
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: 'data:image/' + ext + ';base64,' + b64 } }] }] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const j = await r.json();
    const txt = String(j.choices?.[0]?.message?.content || '');
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) return { error: 'no json', ms: Date.now() - t0 };
    return { parts: JSON.parse(m[0]).parts || [], ms: Date.now() - t0, raw: txt };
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
