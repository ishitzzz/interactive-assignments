// Real pictures for reteach cards, from Wikimedia Commons.
// Rule from the owner: visuals means real images, never drawn diagrams.
// The lesson topic is the search key. The concept name alone finds the wrong thing
// ("Evaporation and condensation" returns urine-treatment tanks, not the water cycle).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { askMarks } from './marks.js';

const DATA_DIR = process.env.IA_DATA_DIR || path.join(process.cwd(), 'data');
const PUB = path.join(process.cwd(), 'public');
const IMG_DIR = path.join(PUB, 'img');
const STORE = path.join(DATA_DIR, 'pictures.json');
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
// Public-domain family counts: "No restrictions" is Commons' tag for PD-old works,
// and the antique anatomy plates are exactly the pictures a student learns from.
// GFDL 1.2 (invariant sections), NC and ND do not count.
const OK_LICENCE = /^(cc0|public domain|cc by|cc by-sa|fal|no restrictions|pd-old|pd-us|pd-self|pd-author|pd-art|pd)/i;
const BAD_LICENCE = /(^|\b)(nc|nd)\b|gfdl/i;

// Printed words baked into the picture. On a Hindi card English text inside the
// image is untranslated content; on an English card it competes with our callouts.
// Measured with OCR at ingest, not guessed from the title. null when OCR is absent.
function bakedWords(buf, ext) {
  const tmp = path.join(os.tmpdir(), 'pw-' + Date.now() + (ext || '.jpg'));
  try {
    fs.writeFileSync(tmp, buf);
    const out = execFileSync('tesseract', [tmp, '-'], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }).toString();
    return out.split(/\s+/).filter((w) => /[a-z]{2,}/i.test(w)).length;
  } catch { return null; }
  finally { try { fs.unlinkSync(tmp); } catch {} }
}

// Form flags: hand-labelled data first, keyword rule second, "unknown" third.
// Unknown is not false: it allows discovery, and stage 5 then has to pass on a
// subject term with a description that names no chart, graph, map, table or diagram.
const CONCEPTS_FILE = process.env.IA_CONCEPTS_FILE || path.join(process.cwd(), 'data', 'concepts.json');
const readConcepts = () => { try { return JSON.parse(fs.readFileSync(CONCEPTS_FILE, 'utf8')) || {}; } catch { return {}; } };
const QUANT_RULE = /derivative|integral|entropy|opportunity cost|work|heat|temperature|probability|efficiency|rate of change|velocity|acceleration|force|energy|current|voltage/i;
// A structure concept is drawn, not photographed. "Cell membrane" and "parts of a flower" are
// exactly the topics whose best picture is a labelled diagram, and the rule below used to leave
// them with no declared form, which made the diagram filter refuse every candidate they had. The
// structure words are the ones a diagram is the right answer for, and nothing else.
const SCHEM_RULE = /circuit|field lines|induction|digestive|digestion|tectonic|osmosis|atom|cell membrane|membrane|organelle|nucleus|chloroplast|mitochondri|parts of|part of|structure of|anatomy|anatomical|layers of|the parts|diagram of/i;
export function conceptRecord(conceptId, conceptName, en) {
  const all = readConcepts();
  const id = String(conceptId || '').trim();
  if (id && all[id]) return { ...all[id], flagsFrom: 'hand', id };
  const name = String(en || conceptName || '').trim().toLowerCase();
  for (const [k, v] of Object.entries(all)) if (v && String(v.en || '').toLowerCase() === name) return { ...v, flagsFrom: 'hand', id: k };
  const probe = name || String(conceptName || '');
  const q = probe.match(QUANT_RULE);
  if (q) return { en: probe, subject: words(probe), quantitative: true, schematic: false, flagsFrom: 'rule', ruleWord: q[0], id: id || slug(probe) };
  const sc = probe.match(SCHEM_RULE);
  if (sc) return { en: probe, subject: words(probe), quantitative: false, schematic: true, flagsFrom: 'rule', ruleWord: sc[0], id: id || slug(probe) };
  return { en: probe, subject: words(probe), quantitative: false, schematic: false, flagsFrom: 'unknown', id: id || slug(probe) };
}

const readStore = () => { try { return JSON.parse(fs.readFileSync(STORE, 'utf8')) || {}; } catch { return {}; } };
const writeStore = (o) => { try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(STORE, JSON.stringify(o)); } catch (e) { console.warn('[pictures] store', e.message); } };
export const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9\u0900-\u097f]+/).filter((w) => w.length >= 4);
// The store key is the full concept name, not a truncated slug: two long concepts that share
// their first 60 characters must never share a record, or one concept ships the other's picture.
export const storeKey = (conceptName, language) => String(conceptName || '').trim().toLowerCase().replace(/\s+/g, ' ') + '|' + String(language || 'English');
const key = (conceptName, language) => storeKey(conceptName, language);

export function pathOf(conceptName, language) {
  const r = readStore()[key(conceptName, language)];
  return r ? { path: r.path, reason: r.reason, rejected: (r.rejected || []).length } : null;
}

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

// The shipping gate is a look at 390 by a person or an agent, recorded per card:
// OCR cannot see a letter fragment or a leader line that goes nowhere.
export function recordLook(conceptName, language, notes) {
  const store = readStore();
  const k = key(conceptName, language);
  store[k] = { ...(store[k] || {}), looked: { at: new Date().toISOString(), notes: String(notes || '').slice(0, 400) } };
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

// Web discovery, not one library's titles: Openverse aggregates Wikimedia, Flickr
// and museum collections and returns a stated licence per file.
function openverse(query, limit) {
  const url = 'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(query) +
    '&page_size=' + (limit || 10) + '&license_type=all-cc,commercial,modification&mature=false';
  return fetch(url, { headers: { 'user-agent': UA } })
    .then((r) => r.json())
    .then((j) => (j.results || []).map((x) => ({
      title: String(x.title || x.id || '').replace(/^File:/, ''),
      thumb: String(x.thumbnail || x.url || ''),
      full: String(x.url || ''),
      w: Number(x.width) || 0, h: Number(x.height) || 0,
      licence: String(x.license || '').toLowerCase() === 'cc0' ? 'CC0' : 'CC ' + String(x.license || '').toUpperCase() + ' ' + String(x.license_version || ''),
      artist: String(x.creator || ''), source: String(x.foreign_landing_url || x.source || ''),
      cats: String(x.tags || '') + ' ' + String(x.category || ''), via: 'openverse',
    })))
    .catch((e) => { console.warn('[pictures] openverse', e.message); return []; });
}

// Wikipedia's lead image is usually the textbook picture for exactly these concepts,
// and it is Commons-licensed, so the licence filter below works on it unchanged.
async function wikiImages(article) {
  if (!article) return [];
  const base = 'https://en.wikipedia.org/w/api.php?format=json&redirects=1&action=query&prop=pageimages|images&piprop=original&imlimit=40&titles=';
  try {
    const j = await fetch(base + encodeURIComponent(article), { headers: { 'user-agent': UA } }).then((r) => r.json());
    const pages = Object.values((j.query || {}).pages || {});
    const out = [];
    for (const p of pages) {
      const lead = String(p.original && p.original.source || '');
      if (lead) out.push({ file: lead, via: 'wikipedia-lead', title: String(p.title || article) });
      for (const im of (p.images || [])) {
        const t = String(im.title || '').replace(/^File:/, '');
        if (!/\.(jpe?g|png|gif)$/i.test(t)) continue;
        out.push({ file: 'File:' + t, via: 'wikipedia-article', title: t });
      }
    }
    return out;
  } catch (e) { console.warn('[pictures] wiki', e.message); return []; }
}

function commonsInfo(fileTitles) {
  if (!fileTitles.length) return Promise.resolve([]);
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo|categories&cllimit=100' +
    '&iiprop=url|extmetadata|size&iiurlwidth=900&titles=' + encodeURIComponent(fileTitles.slice(0, 20).join('|'));
  return fetch(url, { headers: { 'user-agent': UA } }).then((r) => r.json())
    .then((j) => Object.values((j.query || {}).pages || {})).catch(() => []);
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

export const LAST_RANKED = [];
const SENSE_GUARD = new Set(['fulcrum', 'base', 'displacement', 'arrangement']);
const OLD_DOC = /\((1[5-9]\d\d|20\d\d)\)|treatise|report of|journal|proceedings|transactions|in relation to|an account of|scan of/i;
const DENY_TITLE = /\b(aircraft|airplane|aeroplane|helicopter|glider|jet|fighter|missile|rocket|satellite|spacecraft|vehicle|automobile|car|truck|bus|locomotive|steam engine|railway|mural|fresco|painting|oil on canvas|landscape|dune|desert|portrait|self-portrait|bust|statue|sculpture)\b/i;

/**
 * findPicture(conceptName, language, misconception, topic)
 * topic = the lesson topic/title. It is the search key and the word-overlap anchor.
 * Returns a stored record { file, credit, licence, source, title } or null. Never throws.
 */
export async function findPicture(conceptName, language, misconception, topic, enKey, opts) {
  // Scored candidate pool. Two rules from the owner:
  //  - score against the misconception, not the topic ("stack frame" scored on "stack" buys a chimney)
  //  - reject charts, graphs and tables unless the concept is itself quantitative
  const O = opts || {};
  // Commons titles are English: search in English even when the lesson is Hindi.
  // The callouts and caption stay in the lesson language.
  const latin = (x) => /[a-z]{3,}/i.test(String(x || '')) ? String(x).trim() : '';
  const conceptRec = conceptRecord(O.conceptId, conceptName, enKey || O.en);
  const quantitative = O.quantitative != null ? !!O.quantitative : !!conceptRec.quantitative;
  const isProcess = !!conceptRec.process;
  const flagsFrom = conceptRec.flagsFrom, ruleWord = conceptRec.ruleWord || '';
  // The English query comes from the concept table or the caller. There is no
  // fallback to the concept name: that fallback is how "urine evaporation tanks"
  // passed for the water cycle.
  const en = latin(String(enKey || conceptRec.en || '').replace(/[-_]+/g, ' '));
  if (!en) { recordPath(conceptName, language, 'drawing', 'no english concept key'); return null; }
  if ((conceptRec.flagsFrom === 'hand' || conceptRec.flagsFrom === 'rule') && conceptRec.schematic && O.allowSchematic !== true) {
    // discovery stops for concepts whose right form is not a picture
    recordPath(conceptName, language, 'drawing', 'form decision: schematic concept, drawing path');
    return null;
  }
  // Subject terms come from the concept, never from the misconception: the
  // misconception is the wrong idea, so its words are exactly the ones a wrong
  // picture will contain ("water" is in the refraction misconception).
  const subject = [...new Set([...(O.subject || []), ...(conceptRec.subject || []), ...words(en)])].filter((w) => w.length >= 4);
  const tStart = Date.now();
  const tSearch = { ms: 0 }, tDl = { ms: 0 }, tOcr = { ms: 0 }, tVision = { ms: 0 };
  const cached = pictureFor(conceptName, language);
  if (cached) return cached;
  const qBase = en || conceptName;
  const topicWords = words(qBase);
  // A five-word concept phrase is a bad Commons query: "moment of force lever
  // fulcrum photograph" finds nothing, while "lever" finds Archimedes' Lever.
  // So the pool is fed by the full phrase and by the shortest subject terms.
  // Query variants, never the full concept sentence: head noun, synonym pairs, form
  // words. "moment of force lever fulcrum photograph" found nothing; "lever" found
  // Archimedes' Lever immediately.
  const FORM = ['diagram', 'illustration', 'labelled', 'cross-section', 'stages', 'photograph'];
  const heads = (subject || []).slice(0, 4);
  const queries = [...new Set([
    ...heads,
    heads.slice(0, 2).join(' '),
    heads.slice(0, 3).join(' '),
    ...heads.slice(0, 2).map((h) => h + ' ' + FORM[0]),
    ...heads.slice(0, 2).map((h) => h + ' ' + FORM[1]),
  ])].filter(Boolean);
  const seen = new Set();
  const cand = new Map();
  const rejected = [];
  let sawUnverified = false, quotaSeen = false;
  for (const q of queries) {
    if (!q || seen.has(q)) continue;
    const first = seen.size === 0;
    seen.add(q);
    if (!first) await new Promise((res) => setTimeout(res, 250)); // only between calls to the same host
    const qStart = Date.now();
    const pages = await search(q, 8);
    tSearch.ms += Date.now() - qStart;
    for (const p of pages) {
      const ii = (p.imageinfo || [])[0] || {};
      const em = ii.extmetadata || {};
      const title = String(p.title || '').replace(/^File:/, '');
      const licence = String((em.LicenseShortName || {}).value || '');
      const artist = String((em.Artist || {}).value || '').replace(/<[^>]+>/g, '').trim();
      const w = Number(ii.width) || 0, h = Number(ii.height) || 0;
      const ratio = w && h ? w / h : 0;
      const thumb = String(ii.thumburl || '');
      if (!thumb || !OK_LICENCE.test(licence) || BAD_LICENCE.test(licence)) { rejected.push({ title, why: 'licence ' + (licence || 'unknown') }); continue; }
      if (w < 600) { rejected.push({ title, why: 'too small ' + w }); continue; }
      if (ratio < 0.6 || ratio > 2.4) { rejected.push({ title, why: 'aspect ' + ratio.toFixed(2) }); continue; }
      // Everything the file says about itself, not only the title: the description
      // and categories carry the subject on Commons far more often than the filename.
      const desc = String((em.ImageDescription || {}).value || '').replace(/<[^>]+>/g, ' ');
      const cats = String((p.categories || []).map((c) => c.title).join(' '));
      const hay = words(title + ' ' + desc);
      const hit = (t) => subject.some((q2) => q2 === t || q2.includes(t) || t.includes(q2));
      const subjectHits = [...new Set(hay.filter(hit))].length;
      // Sense guard. Four head words are used in senses that have nothing to do with
      // the concept ("base" of a statue, "displacement" of a ship, "arrangement" of
      // flowers, "fulcrum" in a photograph of a pump). A head word counts as a title
      // match only when the title also names the concept's own domain.
      const tWords = words(title);
      const domainTerms = subject.filter((w) => !SENSE_GUARD.has(w));
      const hasDomain = tWords.some((w) => domainTerms.some((d) => w === d || w.includes(d) || d.includes(w)));
      const titleSubjectHits = [...new Set(tWords.filter((t) => hit(t) && !(SENSE_GUARD.has(t) && !hasDomain)))].length;
      // A title that names the domain outranks a title that only contains the word.
      const domainBonus = hasDomain ? 3 : 0;
      // Distractor titles are dropped before any download: an aircraft, a vehicle, a
      // mural, a dune, a portrait or a named place is a picture of something else.
      // A word that is part of the concept itself never triggers this.
      const denyT = title.match(DENY_TITLE);
      if (denyT && !hit(String(denyT[1]).toLowerCase())) { rejected.push({ title, why: 'distractor title "' + denyT[1].toLowerCase() + '", dropped before download' }); continue; }
      // An old book or report scan is a page of a document, not a teaching picture:
      // it arrives with OCR noise and page furniture, and it is titled by its subject
      // matter ("Dry farming in relation to rainfall and evaporation (1910)").
      const oldDoc = title.match(OLD_DOC);
      if (oldDoc) { rejected.push({ title, why: 'old document scan ("' + String(oldDoc[1] || oldDoc[0]).toLowerCase() + '"), dropped before download' }); continue; }
      const topicHits = words(title).filter((t) => topicWords.some((q2) => q2 === t || q2.includes(t) || t.includes(q2))).length;
      // A chart, graph, table or poster is a picture of numbers, not of the thing.
      const chartLike = /chart|graph|plot|histogram|table|spectroscop|spectrum|infographic|schematic|poster|slide|screenshot|logo|map|anomal|figure \d|data/i.test(title + ' ' + desc + ' ' + cats);
      // A picture of the place the concept is used in, or of a printed sheet, is not
      // the concept: a purification plant is not osmosis in a cell.
      const DISTRACT = /purification|treatment|waste|sewage|facility|factory|plant\b|navy|naval|ship|museum|monument|formula|montage|collage|memorial|building/i;
      const distractor = (title + ' ' + desc).match(DISTRACT);
      if (chartLike && !quantitative) { rejected.push({ title, why: 'chart or diagram, concept is not quantitative' }); continue; }
      // Hard gate: the picture must be about the misconception's subject, not just the topic word.
      if (!subjectHits && subject.length) { rejected.push({ title, why: 'no subject word from the misconception' }); continue; }
      if (subject.length && !titleSubjectHits) { rejected.push({ title, why: 'subject is not in the file title' }); continue; }
      if (distractor && !hit(String(distractor[0]).toLowerCase())) { rejected.push({ title, why: 'picture of a ' + distractor[0].toLowerCase() + ', not of the concept' }); continue; }
      const kindWords = /diagram|cycle|process|illustration|scheme/i.test(title) ? 1 : 0;
      // A process concept is taught by a titled process picture: "The Water Cycle.png"
      // beats any photograph on its title alone.
      const processTitle = isProcess && /cycle|diagram|illustration|process|stages|cross-?section|labelled|labeled/i.test(title) ? 3 : 0;
      const cleanTitle = /no text|unlabell?ed|blank/i.test(title) ? 2 : 0;
      const minSide = Math.min(w, h);
      const res = minSide >= 1600 ? 3 : minSide >= 1000 ? 2 : minSide >= 700 ? 1 : 0;
      const featured = /Featured pictures|Quality images/i.test(cats) ? 3 : 0;
      const drawn = /diagram|drawing|illustration|vector|cartoon/i.test(cats + ' ' + title) ? 1 : 0;
      const crude = /cartoon|clip ?art|simple|basic|schematic/i.test(title) ? -2 : 0;
      const surgery = /diagram|labell?ed|scheme|chart/i.test(title) ? -1 : 0;
      // Title beats description: a file whose own name says the subject is the one that
      // shows it. Description-only matches now add 1, not 4.
      const score = titleSubjectHits * 6 + (subjectHits - titleSubjectHits) * 1 + domainBonus + processTitle + topicHits + kindWords + cleanTitle + res + featured + drawn + crude + surgery + (/^(cc0|public domain)/i.test(licence) ? 1 : 0);
      if (!cand.has(thumb)) cand.set(thumb, { score, thumb, title, licence, artist, subjectHits, query: q });
    }
  }
  // second pass: web discovery through Openverse, scored by the same rules
  for (const q of [qBase, qBase + ' diagram', qBase + ' photograph']) {
    if (!q) continue;
    const items = await openverse(q, 10);
    for (const it of items) {
      if (!it.thumb || !it.w || !it.h) { rejected.push({ title: it.title, why: 'no image url or size' }); continue; }
      const ratio = it.w / it.h;
      if (!OK_LICENCE.test(it.licence) || BAD_LICENCE.test(it.licence)) { rejected.push({ title: it.title, why: 'licence ' + it.licence }); continue; }
      if (it.w < 600) { rejected.push({ title: it.title, why: 'too small ' + it.w }); continue; }
      if (ratio < 0.6 || ratio > 2.4) { rejected.push({ title: it.title, why: 'aspect ' + ratio.toFixed(2) }); continue; }
      const hay = words(it.title + ' ' + it.cats);
      const hit = (t) => subject.some((q2) => q2 === t || q2.includes(t) || t.includes(q2));
      const subjectHits = [...new Set(hay.filter(hit))].length;
      const chartLike = /chart|graph|plot|histogram|table|spectroscop|spectrum|infographic|schematic|poster|slide|screenshot|logo|map|anomal|data/i.test(it.title + ' ' + it.cats);
      if (chartLike && !quantitative) { rejected.push({ title: it.title, why: 'chart or diagram, concept is not quantitative' }); continue; }
      if (!cand.has(it.thumb)) cand.set(it.thumb, { score: subjectHits * 4 + (Math.min(it.w, it.h) >= 1000 ? 2 : 1), thumb: it.thumb, title: it.title, licence: it.licence, artist: it.artist, subjectHits, query: q, via: 'openverse', source: it.source });
    }
  }
  // pass 3: the concept's Wikipedia article, lead image and image list. This is where
  // the textbook picture usually lives, and it is Commons-licensed like the rest.
  const wikiHits = await wikiImages(conceptRec.wiki);
  const wikiTitles = wikiHits.filter((x) => x.file.startsWith('File:')).map((x) => x.file);
  const wikiInfos = await commonsInfo(wikiTitles);
  const disc = { queries: queries.length, perQuery: {}, wiki: wikiHits.length, wikiInfos: wikiInfos.length };
  for (const p of wikiInfos) {
    const ii = (p.imageinfo || [])[0] || {};
    const em = ii.extmetadata || {};
    const title = String(p.title || '').replace(/^File:/, '');
    const licence = String((em.LicenseShortName || {}).value || '');
    const artist = String((em.Artist || {}).value || '').replace(/<[^>]+>/g, '').trim();
    const w = Number(ii.width) || 0, h = Number(ii.height) || 0;
    const thumb = String(ii.thumburl || '');
    const ratio = w && h ? w / h : 0;
    if (!thumb || !OK_LICENCE.test(licence) || BAD_LICENCE.test(licence)) { rejected.push({ title, why: 'licence ' + (licence || 'unknown') }); continue; }
    if (w < 600) { rejected.push({ title, why: 'too small ' + w }); continue; }
    if (ratio < 0.6 || ratio > 2.4) { rejected.push({ title, why: 'aspect ' + ratio.toFixed(2) }); continue; }
    const hay = words(title + ' ' + String((em.ImageDescription || {}).value || ''));
    const hit2 = (t) => subject.some((q2) => q2 === t || q2.includes(t) || t.includes(q2));
    const subjectHits2 = [...new Set(hay.filter(hit2))].length;
    if (!subjectHits2) { rejected.push({ title, why: 'wikipedia image names nothing from the concept' }); continue; }
    if (!cand.has(thumb)) cand.set(thumb, { score: subjectHits2 * 5 + (Math.min(w, h) >= 1000 ? 2 : 1) + 2, thumb, title, licence, artist, subjectHits: subjectHits2, query: 'wikipedia', via: 'wikipedia', source: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(conceptRec.wiki || '') });
  }
  const ranked = [...cand.values()].sort((a, b) => b.score - a.score).slice(0, 10);
  LAST_RANKED.length = 0;
  for (const r of ranked) LAST_RANKED.push({ for: conceptName, title: r.title, score: r.score, licence: r.licence, via: r.via || 'commons' });
  const seenBuf = new Map();
  for (const p of ranked) {
    const { thumb, title, licence, artist } = p;
    let buf;
    const dStart = Date.now();
    try { const r2 = await fetch(thumb, { headers: { 'user-agent': UA } }); if (!r2.ok) continue; buf = Buffer.from(await r2.arrayBuffer()); } catch { continue; }
    tDl.ms += Date.now() - dStart;
    if (buf.length < 8000 || buf.length > 6e6) continue;
    // Same picture from two sources is one picture: hash the bytes and keep the first,
    // which ranking has already preferred toward the free-archive copy.
    const bufHash = crypto.createHash('sha1').update(buf).digest('hex');
    if (seenBuf.has(bufHash)) { rejected.push({ title, why: 'duplicate of ' + seenBuf.get(bufHash) }); continue; }
    const ext = thumb.toLowerCase().includes('.png') ? '.png' : '.jpg';
    const file = 'img/' + crypto.createHash('sha1').update(thumb).digest('hex').slice(0, 12) + ext;
    fs.mkdirSync(IMG_DIR, { recursive: true });
    fs.writeFileSync(path.join(PUB, file), buf);
    const oStart = Date.now();
    const textWords = bakedWords(buf, ext);
    tOcr.ms += Date.now() - oStart;
    // One vision call decides the subject. A chimney for a stack frame is worse than
    // no picture, so a "no" or a hedge moves to the next candidate.
    if (O.verify !== false) {
      // 15 rpm ceiling on the free tier: pace the calls, do not retry in a loop.
      const wait = 4200 - (Date.now() - (globalThis.__lastVision || 0));
      if (wait > 0) await new Promise((res2) => setTimeout(res2, wait));
      globalThis.__lastVision = Date.now();
      const vStart = Date.now();
      // The bytes we are asking about are the bytes we just wrote. Passing their hash means a
      // description that comes back for any other image is thrown away instead of being judged
      // against this candidate's concept.
      const expectHash = crypto.createHash('sha1').update(buf.toString('base64')).digest('hex');
      const v = quotaSeen
        ? { error: 'skipped: provider already returned quota this row', unverified: true, allDown: true }
        : await askMarks(path.join(PUB, file), { concept: O.concept || qBase, expectHash, // A real candidate is a multi-megabyte photograph, not a small screenshot: at 12 seconds the
          // vision call was aborted on images the model answers in a few seconds once it has them, and
          // the card was refused as "UNVERIFIED vision error ... timeout". The budget now matches the
          // images the pipeline actually fetches, and the message names it when it runs out.
          timeoutMs: O.visionMs || 30000 });
      if (!v.error && v.hash && v.hash !== expectHash) v.error = 'description came back for different bytes';
      // Fail fast: one quota answer ends the row's spend instead of pacing through
      // every remaining candidate at 4.2 s each.
      // Only a provider outage stops the row. One provider answering badly is a rejection.
      if (v.allDown || (v.error && !v.allDown && /^openrouter chain failed/i.test(v.error) && /quota|429/i.test(v.error))) quotaSeen = true;
      tVision.ms += Date.now() - vStart;
      if (!v.error && !String(v.describes || '').trim()) v.error = 'vision answered with no description';
      if (v.error) {
        // A vision error is never a rejection: the row is unverified and says so.
        sawUnverified = true;
        rejected.push({ title, why: (v.allDown ? 'VISION-DOWN ' : 'UNVERIFIED vision error ') + v.error, unverified: true, allDown: !!v.allDown });
        continue;
      }
      // Compare the model's neutral description against the concept, in code.
      // Compare v2: whole words only (plural tolerant), the concept's head term must
      // appear, and it must appear where the description says what is depicted.
      const conceptWords = [...new Set([...subject])];
      // Baked-in text has to be readable by the student. A Welsh diagram, a Korean
      // micrograph or a German chart is a wrong picture however good the subject match.
      // Reject only when the call can name natural-language prose and that language is a
      // third one. Notation is neutral: S = integral f(x) dx, Greek letters, chemical
      // symbols and bare axis labels have no language and are correct pictures.
      const bakedLang = String(v.proseLang || 'none').toLowerCase();
      const bakedScript = String(v.script || 'none').toLowerCase();
      const bakedText = String(v.text || '').trim();
      const neutral = /^(none|no prose|notation|symbols|symbol|numbers|maths?|mathematical|n\/a|)$/;
      const wantsLang = [String(language || 'english').toLowerCase(), 'english'];
      const proseIsThird = bakedText && !neutral.test(bakedLang) && !wantsLang.some((w) => w && (bakedLang === w || bakedLang.includes(w)));
      if (proseIsThird) {
        rejected.push({ title, why: 'visible prose is ' + bakedLang + ' (' + bakedScript + ': "' + bakedText.slice(0, 40) + '"), lesson is ' + (language || 'English') + ': unreadable labels' });
        continue;
      }
      seenBuf.set(bufHash, file);
      const seenDesc = words(v.describes + ' ' + (v.parts || []).map((x) => x.on || '').join(' '));
      const same = (a, b) => a === b || a === b + 's' || b === a + 's' || a === b + 'es' || b === a + 'es';
      const has = (word, list) => list.some((d) => same(d, word));
      const dl = String(v.describes || '').toLowerCase();
      const head = words(en)[0] || '';
      const firstClause = words(dl.split(/[,;:]|\. /)[0] || dl).slice(0, 14);
      const headOk = head ? has(head, seenDesc) : true;
      const clauseOk = conceptWords.some((c) => has(c, firstClause));
      const matched = conceptWords.filter((c) => has(c, seenDesc));
      // The head term of the concept must be named where the description says what
      // is depicted. No fallback on term count: two generic words ("condensation
      // cloud" on a fighter jet) are not the concept.
      // A process concept needs the process named, not one of its ingredients: a
      // close-up of droplets is not the water cycle. Pass on a process word, or on
      // two of the concept's own terms appearing together.
      // Process rule v2: the test is whether a student could learn the concept from
      // this picture. A labelled cross-section or an organ, or two of the concept's
      // terms, passes. A single substance in close-up with no structure fails.
      const structureOrLabel = /\b(labelled|labeled|labels?|diagram|cross-?section|stages?|cycle|process|overview|steps?|sequence|anatomy|anatomical|structure|organ|intestine|duodenum|stomach|villus|chromosome|spindle|membrane|circuit|coil|layers?|zones?|field lines|apparatus|schematic|flow)\b/.test(dl);
      const substanceOnly = /\b(droplets?|close-?up|macro|surface|texture|background|pattern)\b/.test(dl) && !structureOrLabel;
      const procOk = !isProcess ? true : ((structureOrLabel || matched.length >= 2) && !substanceOnly);
      const okDesc = headOk && clauseOk && procOk;
      if (!procOk) { rejected.push({ title, why: 'described as "' + v.describes + '": a still of one part, not the process' }); continue; }
      // A picture of numbers or of a page is not the thing itself. This test sits
      // above the subject-word test so "a weather map of temperatures" cannot be
      // rescued by containing the word temperature.
      // A picture of the technique is not a picture of the concept: a fluorescence
      // micrograph of a leaf shows the method, not chlorophyll catching light.
      // "diagram" is deliberately absent: a labelled diagram is exactly the right
      // picture for a process or a structure, and Cloudflare names it in the
      // description where Gemini did not. Charts and data pictures are still denied.
      const DENY = /\b(fluorescence|fluorescent|under uv|ultraviolet|wavelength|nanomet|\d+\s?nm|demonstration|demonstrator|calculation|calculated|distribution|graph|chart|map|slide|infographic|apparatus|instrument|spectrometer|microscope|micrograph|microscopy|screenshot|poster|table|plot)\b/;
      const deny = dl.match(DENY);
      if (deny) { rejected.push({ title, why: 'described as containing "' + deny[1] + '": the technique or artefact, not the concept' }); continue; }
      const techWord = dl.match(/\b(fluorescence|fluorescent|micrograph|microscopy|microscope|spectroscop\w*|spectrum|laser|ultraviolet|uv|x-ray|stained|immunoassay|chromatograph\w*|apparatus|instrument|scan|tomograph\w*)\b/);
      if (techWord) { rejected.push({ title, why: 'described as a ' + techWord[1] + ' image, which shows the technique not the concept' }); continue; }
      const dataWord = dl.match(/\b(map|chart|graph|table|plot|infographic|screenshot|poster|slide)\b/);
      if (dataWord && !quantitative) { rejected.push({ title, why: 'described as a ' + dataWord[1] + ', concept is not quantitative' }); continue; }
      if (flagsFrom === 'unknown' && /\bdiagram\b/.test(dl)) { rejected.push({ title, why: 'described as a diagram and the concept form is unknown' }); continue; }
      if (!okDesc) { rejected.push({ title, why: 'described as "' + v.describes + '" (' + matched.length + ' of the concept terms: ' + (matched.join(', ') || 'none') + ')' }); continue; }
      var visionMarks = v.parts || [], visionReason = v.describes || '', visionModel = v.model || '';
    }
    if (textWords != null && textWords > 6 && ranked.length > 1) {
      // a text-heavy image waits behind any clean one in the same pool
      const alt = ranked.filter((r) => r !== p);
      const penalty = Math.min(3, textWords / 8);
      if (p.score - penalty < Math.max(...alt.map((r) => r.score))) continue;
    }
    const rec = {
      path: 'image', file, licence, title, textWords,
      licenceClass: (OK_LICENCE.test(licence) && !BAD_LICENCE.test(licence)) ? 'free' : 'credit_only',
      credit: (artist ? artist + ', ' : '') + licence + ', Wikimedia Commons',
      source: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(title),
      query: p.query, discovery: disc, rejected,
      visionModel: (typeof visionModel !== 'undefined' ? visionModel : ''),
      baked: { text: (typeof bakedText !== 'undefined' ? bakedText : ''), proseLang: (typeof bakedLang !== 'undefined' ? bakedLang : 'none'), script: (typeof bakedScript !== 'undefined' ? bakedScript : 'none') },
      marks: (typeof visionMarks !== 'undefined' ? visionMarks : null), visionReason: (typeof visionReason !== 'undefined' ? visionReason : ''),
      flags: { quantitative, process: isProcess, flagsFrom, ruleWord, subject }, conceptId: conceptRec.id,
      ms: { search: tSearch.ms, download: tDl.ms, ocr: tOcr.ms, vision: tVision.ms, total: Date.now() - tStart },
    };
    const store = readStore();
    rec.conceptName = conceptName;
    store[key(conceptName, language)] = rec;
    writeStore(store);
    return rec;
  }
  // Empty result still records why, with the per-stage timings, so a timeout is
  // visible as a timeout rather than as an absence.
  // A row is unverified only when no real judgement happened: every candidate that got
  // as far as vision failed to answer. One provider error followed by a real rejection
  // is a rejection, and the reason says which.
  const down = rejected.length > 0 && rejected.every((r) => r.unverified);
  const sawUnverified2 = down;
  const why = rejected.length ? (down ? 'VISION-DOWN no provider answered: ' : 'no candidate passed: ') + rejected.slice(-1)[0].why : 'no candidates from discovery';
  recordPath(conceptName, language, sawUnverified2 ? 'unverified' : 'none', why, { discovery: disc, rejected, ms: { search: tSearch.ms, download: tDl.ms, ocr: tOcr.ms, vision: tVision.ms, total: Date.now() - tStart }, flags: { quantitative, flagsFrom, ruleWord, subject }, conceptId: conceptRec.id });
  return null;
}
