#!/usr/bin/env node
// Proves the image is actually attached, for each provider, with a picture whose answer
// cannot be guessed from text: a solid magenta square. A model that cannot say the colour
// is not seeing the image, whatever its status code says.
// Usage: node tools/vision-probe.mjs [path-to-image]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { askMarks } from '../lib/pictures.js';

const p = process.argv[2] || '/tmp/magenta.jpg';
if (!fs.existsSync(p)) { console.error('no such file:', p); process.exit(2); }
const buf = fs.readFileSync(p);
const sha = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
const mime = /\.png$/i.test(p) ? 'image/png' : 'image/jpeg';
const shape = (o) => JSON.stringify(o, (k, v) => (typeof v === 'string' && v.length > 200 ? '<' + v.length + ' chars, sha ' + sha + '>' : v));
const ask = 'Answer with JSON only: {"colour":"the colour that fills this image, as a single English word"}';
const home = process.env.HOME || '/home/sandbox';
const rd = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };

const real = await askMarks(p, { concept: 'solid colour probe', timeoutMs: 20000 });
console.log('askMarks ->', JSON.stringify({ model: real.model, describes: real.describes, error: real.error }));

const gKey = rd(home + '/.vault/ia-gemini-aistudio-free-0bf4a4/password');
if (gKey) {
  const b64 = buf.toString('base64');
  const body = { contents: [{ parts: [{ text: ask }, { inline_data: { mime_type: mime, data: b64 } }] }], generationConfig: { temperature: 0, maxOutputTokens: 100, responseMimeType: 'application/json' } };
  console.log('gemini body ->', shape(body));
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', { method: 'POST', headers: { 'x-goog-api-key': gKey, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    console.log('gemini ->', r.status, JSON.stringify(j.error ? String(j.error.message).slice(0, 90) : j.candidates?.[0]?.content?.parts?.map((x) => x.text).join('')).slice(0, 200));
  } catch (e) { console.log('gemini -> error', e.message); }
}

const cfDir = home + '/.vault/cloudflare-workers-ai-assignloop-vision-9d2e14';
const cTok = rd(cfDir + '/password'), cAcct = rd(cfDir + '/account');
if (cTok && cAcct) {
  const body = { messages: [{ role: 'user', content: [{ type: 'text', text: ask }, { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + buf.toString('base64') } }] }] };
  console.log('cloudflare body ->', shape(body));
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + cAcct + '/ai/run/@cf/meta/llama-3.2-11b-vision-instruct', { method: 'POST', headers: { Authorization: 'Bearer ' + cTok, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    const j = await r.json();
    console.log('cloudflare ->', r.status, JSON.stringify(j.result ? j.result.response : j.errors).slice(0, 200));
  } catch (e) { console.log('cloudflare -> error', e.message); }
}

const orKey = rd(home + '/.vault/openrouter-api-key-droid-cli-free-models-only-e4e755/password');
if (orKey) {
  const body = { model: 'google/gemma-4-26b-a4b-it:free', messages: [{ role: 'user', content: [{ type: 'text', text: ask }, { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + buf.toString('base64') } }] }], max_tokens: 100 };
  console.log('openrouter body ->', shape(body));
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + orKey, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
    const j = await r.json();
    console.log('openrouter ->', r.status, JSON.stringify(j.error ? String(j.error.message).slice(0, 90) : j.choices?.[0]?.message?.content).slice(0, 200));
  } catch (e) { console.log('openrouter -> error', e.message); }
}
