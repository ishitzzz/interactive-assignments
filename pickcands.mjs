import fs from 'node:fs';
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const concept = process.argv[2] || 'Evaporation and condensation';
const OUT = process.argv[3] || '/tmp/shots';
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
const topic = words(concept);
const queries = [concept + ' diagram', concept + ' water cycle diagram', concept];
const seen = new Map();
for (const q of queries) {
  await new Promise((r) => setTimeout(r, 1100));
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent('filetype:bitmap ' + q) +
    '&gsrlimit=10&gsrnamespace=6&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=900&format=json';
  let pages = [];
  try { const r = await fetch(url, { headers: { 'user-agent': UA } }); const j = await r.json(); pages = Object.values((j.query || {}).pages || {}); }
  catch (e) { console.log('search failed for', q, e.message); continue; }
  for (const p of pages) {
    const ii = (p.imageinfo || [])[0] || {}; const em = ii.extmetadata || {};
    const title = String(p.title || '').replace(/^File:/, '');
    const licence = String((em.LicenseShortName || {}).value || '');
    const artist = String((em.Artist || {}).value || '').replace(/<[^>]+>/g, '').trim();
    const w = Number(ii.width) || 0, h = Number(ii.height) || 0;
    const ratio = w && h ? +(w / h).toFixed(2) : 0;
    const thumb = String(ii.thumburl || '');
    const hits = words(title).filter((t) => topic.some((q2) => q2 === t || q2.includes(t) || t.includes(q2)));
    const reasons = [];
    if (!thumb) reasons.push('no image url');
    if (!/^(cc0|public domain|cc by)/i.test(licence)) reasons.push('licence ' + (licence || 'unknown'));
    if (w < 600) reasons.push('too small ' + w);
    if (ratio && (ratio < 0.9 || ratio > 2.4)) reasons.push('aspect ' + ratio);
    if (!hits.length) reasons.push('title shares no word with the concept');
    if (seen.has(thumb)) continue;
    seen.set(thumb, { title, licence, artist, w, h, ratio, thumb, hits, reasons, q });
  }
}
const all = [...seen.values()];
const rank = (c) => c.hits.length * 2 + (/diagram|cycle|process|illustration/i.test(c.title) ? 2 : 0) + (/^(cc0|public domain)/i.test(c.licence) ? 1 : 0) + (c.w >= 1200 ? 0.5 : 0);
all.sort((a, b) => rank(b) - rank(a));
const keep = all.filter((c) => !c.reasons.length).slice(0, 6);
const drop = all.filter((c) => c.reasons.length).slice(0, 10);
fs.mkdirSync(OUT, { recursive: true });
const rows = [];
for (const [i, c] of keep.entries()) {
  let ok = false;
  try { const r = await fetch(c.thumb, { headers: { 'user-agent': UA } }); if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); const f = OUT + '/cand-' + (i + 1) + '.jpg'; fs.writeFileSync(f, b); c.file = f; c.bytes = b.length; ok = true; } } catch (e) { c.file = 'download failed: ' + e.message; }
  rows.push({ n: i + 1, title: c.title, licence: c.licence, size: c.w + 'x' + c.h, hits: c.hits.length, score: +rank(c).toFixed(1), file: c.file || 'none', bytes: c.bytes || 0, query: c.q });
}
console.log('CANDIDATES'); console.table(rows);
console.log('REJECTED'); console.table(drop.map((c) => ({ title: c.title.slice(0, 60), licence: c.licence, size: c.w + 'x' + c.h, why: c.reasons.join('; ') })));
fs.writeFileSync('/tmp/picklog.json', JSON.stringify({ concept, keep: rows, drop }, null, 1));
