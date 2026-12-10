import fs from 'node:fs';
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const api = async (params) => (await fetch('https://commons.wikimedia.org/w/api.php?format=json&' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'), { headers: { 'user-agent': UA } })).json();
const OK = /^(cc0|public domain|cc by|cc by-sa)/i;
const topic = process.argv[2];
const tag = process.argv[3] || 'x';
const tw = topic.toLowerCase().split(/\W+/).filter((x) => x.length >= 4);
// query 1: categories naming the topic
const cs = await api({ action: 'query', list: 'search', srsearch: topic, srnamespace: 14, srlimit: 8 });
const cats = (cs.query?.search || []).map((s) => s.title)
  .filter((t) => tw.some((w) => t.toLowerCase().includes(w)))
  .filter((t) => !/bridge|construction|people|company|building/i.test(t))
  .slice(0, 3);
console.log('cats', JSON.stringify(cats));
const files = new Map();
for (const c of cats) {
  await new Promise((r) => setTimeout(r, 900));
  const m = await api({ action: 'query', list: 'categorymembers', cmtitle: c, cmtype: 'file', cmlimit: 60 });
  for (const f of m.query?.categorymembers || []) files.set(f.title, c);
}
const titles = [...files.keys()];
console.log('files', titles.length);
const rows = [];
for (let i = 0; i < Math.min(titles.length, 60); i += 25) {
  await new Promise((r) => setTimeout(r, 900));
  const info = await api({ action: 'query', titles: titles.slice(i, i + 25).join('|'), prop: 'imageinfo|categories', iiprop: 'url|extmetadata|size|mime', iiurlwidth: 900, cllimit: 100 });
  for (const p of Object.values(info.query?.pages || {})) {
    const ii = (p.imageinfo || [])[0] || {}; const em = ii.extmetadata || {};
    const title = p.title.replace(/^File:/, '');
    const lic = String(em.LicenseShortName?.value || '');
    const w = +ii.width || 0, h = +ii.height || 0;
    if (!OK.test(lic) || w < 600 || !h) continue;
    const ratio = w / h; if (ratio < 0.9 || ratio > 2.4) continue;
    const cats2 = (p.categories || []).map((c) => c.title).join(' ');
    const minSide = Math.min(w, h);
    let s = minSide >= 1600 ? 3 : minSide >= 1000 ? 2 : minSide >= 700 ? 1 : 0;
    if (/Featured pictures|Quality images/i.test(cats2)) s += 3;
    if (/svg/i.test(ii.mime || '')) s += 2;                       // modern vector art
    if (/unlabell?ed|blank|no text|no labels/i.test(title)) s += 3;
    if (/cartoon|clip ?art|simple|basic|schematic/i.test(title)) s -= 2;
    if (/\b(arabic|french|spanish|chinese|portuguese|turkish|russian|german|italian|dutch|japanese|korean)\b/i.test(title)) s -= 2;
    rows.push({ title, lic, w, h, mime: ii.mime, thumb: ii.thumburl, s, cat: files.get(p.title) });
  }
}
rows.sort((a, b) => b.s - a.s);
for (const r of rows.slice(0, 5)) console.log('|', r.s, '|', r.title.slice(0, 58), '|', r.lic.slice(0, 12), '|', r.w + 'x' + r.h, '|', /svg/.test(r.mime) ? 'SVG' : 'raster');
fs.writeFileSync('/tmp/pool-' + tag + '.json', JSON.stringify(rows));
for (const [i, r] of rows.slice(0, 3).entries()) {
  const b = Buffer.from(await (await fetch(r.thumb, { headers: { 'user-agent': UA } })).arrayBuffer());
  fs.writeFileSync('/tmp/shots/' + tag + '-c' + (i + 1) + '.jpg', b);
}
console.log('pool', rows.length);
