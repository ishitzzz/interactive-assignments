import fs from 'node:fs';
const key = fs.readFileSync('/home/sandbox/.vault/openrouter-api-key-droid-cli-free-models-only-e4e755/password', 'utf8').trim();
const b64 = fs.readFileSync('/tmp/shots/blank.jpg').toString('base64');
const prompt = `Return JSON only, no prose, no reasoning: {"parts":[{"part":"evaporation","box":[x0,y0,x1,y1],"on":"short description"}]}. box is normalised 0-1, tight around the visible thing that shows that process. Allowed part names, use only these: evaporation, condensation, precipitation, runoff. Omit a part you cannot see.`;
for (const model of ['nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b-it:free']) {
  const body = { model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }] }], temperature: 0, max_tokens: 900, reasoning: { enabled: false } };
  const t0 = Date.now();
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const j = await r.json();
    const msg = j.choices?.[0]?.message || {};
    const txt = String(msg.content || '');
    console.log('==', model, (Date.now() - t0) + 'ms', 'finish', j.choices?.[0]?.finish_reason, 'contentChars', txt.length);
    const m = txt.match(/\{[\s\S]*\}/);
    if (m) { const parsed = JSON.parse(m[0]); console.log(JSON.stringify(parsed.parts)); fs.writeFileSync('/tmp/boxes-' + model.split('/')[1].replace(/[:.]/g, '') + '.json', JSON.stringify(parsed.parts)); }
    else console.log('NOJSON', txt.slice(0, 200));
  } catch (e) { console.log('==', model, 'ERR', e.message); }
}
