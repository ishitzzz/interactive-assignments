// One vision call per image, at generation time. Returns callout marks or null.
// Latency rule: a card never waits on this. Caller passes a deadline and falls back.
import fs from 'node:fs';

const VAULT = process.env.IA_OPENROUTER_KEY_FILE || '/home/sandbox/.vault/openrouter-api-key-droid-cli-free-models-only-e4e755/password';
const MODEL = process.env.IA_VISION_MODEL || 'nvidia/nemotron-3.5-super-vl:free';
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
  const scale = (parts || []).some((p) => Array.isArray(p.box) && Math.max(...p.box.map(Number)) > 1.5) ? 1000 : 1;
  const out = [];
  for (const p of parts || []) {
    const b = (p.box || []).map((n) => clamp01(Number(n) / scale));
    if (b.length !== 4) continue;
    const [x0, y0, x1, y1] = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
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
