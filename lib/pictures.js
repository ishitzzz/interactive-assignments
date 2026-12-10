// Real pictures for reteach cards, from Wikimedia Commons.
// Rule from the owner: visuals means real images, never drawn diagrams.
// The lesson topic is the search key. The concept name alone finds the wrong thing
// ("Evaporation and condensation" returns urine-treatment tanks, not the water cycle).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.IA_DATA_DIR || path.join(process.cwd(), 'data');
const PUB = path.join(process.cwd(), 'public');
const IMG_DIR = path.join(PUB, 'img');
const STORE = path.join(DATA_DIR, 'pictures.json');
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const OK_LICENCE = /^(cc0|public domain|cc by|cc by-sa)/i;

const readStore = () => { try { return JSON.parse(fs.readFileSync(STORE, 'utf8')) || {}; } catch { return {}; } };
const writeStore = (o) => { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(STORE, JSON.stringify(o)); } catch (e) { console.warn('[pictures] store', e.message); } };
export const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9\u0900-\u097f]+/).filter((w) => w.length >= 4);
const key = (conceptName, language) => slug(conceptName) + '|' + String(language || 'English');

export function pictureFor(conceptName, language) {
  const rec = readStore()[key(conceptName, language)];
  if (rec && rec.file && fs.existsSync(path.join(PUB, rec.file))) return rec;
  return null;
}

// Which path was taken for a concept, and why. Counted and reported, not rounded.
export function recordPath(conceptName, language, chosen, reason, extra) {
  const store = readStore();
  const k = key(conceptName, language);
  store[k] = { ...(store[k] || {}), path: chosen, reason, at: new Date().toISOString(), ...(extra || {}) };
  writeStore(store);
  return store[k];
}

export function pathReport() {
  const store = readStore();
  const out = { image: [], drawing: [], none: [] };
  for (const [k, v] of Object.entries(store)) {
    if (!v || !v.path) continue;
    const concept = k.split('|')[0];
    if (out[v.path]) out[v.path].push({ concept, language: k.split('|')[1], reason: v.reason || '' });
  }
  return { counts: { image: out.image.length, drawing: out.drawing.length, none: out.none.length }, ...out };
}

function search(query, limit) {
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
    encodeURIComponent('filetype:bitmap ' + query) + '&gsrlimit=' + (limit || 8) +
    '&gsrnamespace=6&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=900&format=json';
  return fetch(url, { headers: { 'user-agent': UA } })
    .then((r) => r.json())
    .then((j) => Object.values((j.query || {}).pages || {}))
    .catch((e) => { console.warn('[pictures] search', e.message); return []; });
}

/**
 * findPicture(conceptName, language, misconception, topic)
 * topic = the lesson topic/title. It is the search key and the word-overlap anchor.
 * Returns a stored record { file, credit, licence, source, title } or null. Never throws.
 */
export async function findPicture(conceptName, language, misconception, topic) {
  const cached = pictureFor(conceptName, language);
  if (cached) return cached;
  const anchor = [...new Set([...words(topic), ...words(conceptName)])];
  if (!anchor.length) return null;
  const topicWords = words(topic).length ? words(topic) : words(conceptName);
  const queries = [];
  if (topic) queries.push(topic + ' diagram', topic);
  queries.push(conceptName + ' diagram', conceptName);
  const seen = new Set();
  const cand = new Map();
  const rejected = [];
  for (const q of queries) {
    if (!q || seen.has(q)) continue;
    seen.add(q);
    await new Promise((res) => setTimeout(res, 1100));
    const pages = await search(q, 8);
    for (const p of pages) {
      const ii = (p.imageinfo || [])[0] || {};
      const em = ii.extmetadata || {};
      const title = String(p.title || '').replace(/^File:/, '');
      const licence = String((em.LicenseShortName || {}).value || '');
      const artist = String((em.Artist || {}).value || '').replace(/<[^>]+>/g, '').trim();
      const w = Number(ii.width) || 0, h = Number(ii.height) || 0;
      const ratio = w && h ? w / h : 0;
      const thumb = String(ii.thumburl || '');
      if (!thumb || !OK_LICENCE.test(licence)) { rejected.push({ title, why: 'licence ' + (licence || 'unknown') }); continue; }
      if (w < 600) { rejected.push({ title, why: 'too small ' + w }); continue; }
      if (ratio < 0.9 || ratio > 2.4) { rejected.push({ title, why: 'aspect ' + ratio.toFixed(2) }); continue; }
      // The title must name the lesson topic. A photo whose title only shares the
      // concept words ("urine evaporation and condensation tanks") is the wrong subject.
      const topicHits = words(title).filter((t) => topicWords.some((q2) => q2 === t || q2.includes(t) || t.includes(q2))).length;
      if (!topicHits) { rejected.push({ title, why: 'title does not name the topic' }); continue; }
      const hits = words(title).filter((t) => anchor.some((q2) => q2 === t || q2.includes(t) || t.includes(q2))).length;
      const kindWords = /diagram|cycle|process|illustration|scheme/i.test(title) ? 2 : 0;
      const score = topicHits * 3 + hits + kindWords + (/^(cc0|public domain)/i.test(licence) ? 1 : 0) + (w >= 1200 ? 0.5 : 0);
      if (!cand.has(thumb)) cand.set(thumb, { score, thumb, title, licence, artist, hits, query: q });
    }
  }
  const ranked = [...cand.values()].sort((a, b) => b.score - a.score).slice(0, 6);
  for (const p of ranked) {
    const { thumb, title, licence, artist } = p;
    let buf;
    try { const r2 = await fetch(thumb, { headers: { 'user-agent': UA } }); if (!r2.ok) continue; buf = Buffer.from(await r2.arrayBuffer()); } catch { continue; }
    if (buf.length < 8000 || buf.length > 6e6) continue;
    const ext = thumb.toLowerCase().includes('.png') ? '.png' : '.jpg';
    const file = 'img/' + crypto.createHash('sha1').update(thumb).digest('hex').slice(0, 12) + ext;
    fs.mkdirSync(IMG_DIR, { recursive: true });
    fs.writeFileSync(path.join(PUB, file), buf);
    const rec = {
      file, licence, title,
      credit: (artist ? artist + ', ' : '') + licence + ', Wikimedia Commons',
      source: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(title),
      query: p.query, rejected,
    };
    const store = readStore();
    store[key(conceptName, language)] = rec;
    writeStore(store);
    return rec;
  }
  return null;
}
