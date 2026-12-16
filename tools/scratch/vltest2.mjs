import fs from 'node:fs';
const key = fs.readFileSync((process.env.HOME || '.') + '/.vault/openrouter-api-key-droid-cli-free-models-only-e4e755/password', 'utf8').trim();
const b64 = fs.readFileSync('/tmp/shots/blank.jpg').toString('base64');
const prompt = 'Return JSON only: {"parts":[{"part":"evaporation","box":[x0,y0,x1,y1],"on":"what you see"}]} with box normalised 0-1 tight around the visible thing showing that process. Allowed part names: evaporation, condensation, precipitation, runoff. Omit any you cannot see.';
for (const model of ['meta/muse-ember-1.1:free', 'google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free']) {
  for (const reasoning of [{ enabled: false }, undefined]) {
    const body = { model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }] }], temperature: 0, max_tokens: 900 };
    if (reasoning) body.reasoning = reasoning;
    const t0 = Date.now();
    try {
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) });
      const j = await r.json();
      const c = String(j.choices?.[0]?.message?.content || '');
      console.log('==', model, reasoning ? 'reasoning-off' : 'default', (Date.now() - t0) + 'ms', 'finish', j.choices?.[0]?.finish_reason, 'chars', c.length, c.slice(0, 90).replace(/\n/g, ' '));
      if (c.includes('{')) break;
    } catch (e) { console.log('==', model, 'ERR', e.message); }
  }
}
