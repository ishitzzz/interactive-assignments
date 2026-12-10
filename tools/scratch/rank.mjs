import fs from 'node:fs';
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const topic = process.argv[2] || 'water cycle';
const OK = /^(cc0|public domain|cc by|cc by-sa)/i;
const queries = [topic + ' diagram', topic, topic + ' illustration'];
const cand = new Map();
for (const q of queries) {
  await new Promise((r) => setTimeout(r, 1100));
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent('filetype:bitmap ' + q) +
    '&gsrlimit=10&gsrnamespace=6&prop=imageinfo|categories&iiprop=url|extmetadata|size|mime&iiurlwidth=900&cllimit=100&format=json';
  const j = await fetch(url, { headers: { 'user-agent': UA } }).then((r) => r.json());
  for (const p of Object.values(j.query?.pages || {})) {
    const ii = (p.imageinfo || [])[0] || {}; const em = ii.extmetadata || {};
    const title = String(p.title).replace(/^File:/, '');
    const cats = (p.categories || []).map((c) => c.title).join(' ');
    const lic = String(em.LicenseShortName?.value || '');
    const w = +ii.width || 0, h = +ii.height || 0;
    if (!OK.test(lic) || w < 600) continue;
    const ratio = w / h; if (ratio < 0.9 || ratio > 2.4) continue;
    const tw = String(topic).toLowerCase().split(/\W+/).filter((x) => x.length >= 4);
    const tt = title.toLowerCase();
    if (!tw.some((x) => tt.includes(x))) continue;
    cand.set(title, { title, lic, w, h, mime: ii.mime || '', thumb: ii.thumburl, cats, em });
  }
}
const featured = (c) => /Featured pictures|Quality images/i.test(c.cats);
const rows = [...cand.values()].map((c) => {
  const minSide = Math.min(c.w, c.h);
  let s = 0; const why = [];
  const res = minSide >= 1600 ? 3 : minSide >= 1000 ? 2 : minSide >= 700 ? 1 : 0;
  s += res; if (res) why.push('res+' + res);
  if (featured(c)) { s += 3; why.push('featured+3'); }
  const photo = /jpeg/.test(c.mime) && !/diagram|drawing|illustration|cartoon|chart|scheme|graph|map/i.test(c.title);
  if (photo) { s += 2; why.push('photo+2'); }
  if (/cartoon|clip ?art|simple|basic|schematic/i.test(c.title)) { s -= 2; why.push('crude-2'); }
  if (/no text|blank|unlabell?ed/i.test(c.title)) { s += 1; why.push('unlabelled+1'); }
  return { ...c, s, why: why.join(' ') };
}).sort((a, b) => b.s - a.s);
const top = rows.slice(0, 3);
for (const [i, r] of top.entries()) {
  console.log([i + 1, r.title.slice(0, 70), r.lic, r.w + 'x' + r.h, 'score ' + r.s, r.why].join(' | '));
  const b = Buffer.from(await (await fetch(r.thumb, { headers: { 'user-agent': UA } })).arrayBuffer());
  fs.writeFileSync('/tmp/shots/top' + (i + 1) + '.jpg', b);
}
console.log('pool', rows.length);
