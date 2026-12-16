import fs from 'node:fs';
const KEY = fs.readFileSync((process.env.HOME || '.') + '/.vault/ia-gemini-aistudio-free-0bf4a4/password', 'utf8').trim();
const img = fs.readFileSync('/tmp/shots/wc-c1.jpg');
const prompt = 'Return JSON only: {"parts":[{"part":"evaporation","box":[ymin,xmin,ymax,xmax],"on":"what you see"}]} box on a 0-1000 scale tight around the visible thing showing that process. Allowed part names only: evaporation, condensation, precipitation, runoff. Omit a part you cannot see.';
const body = { contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: img.toString('base64') } }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } };
const t0 = Date.now();
const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + KEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
const ms = Date.now() - t0;
const j = await r.json();
if (r.status !== 200) { console.log('HTTP', r.status, JSON.stringify(j).slice(0, 200), ms + 'ms'); process.exit(0); }
const txt = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
console.log('ms', ms, 'chars', txt.length, 'usage', JSON.stringify(j.usageMetadata || {}));
console.log(txt.slice(0, 600));
fs.writeFileSync('/tmp/gem.json', txt);
