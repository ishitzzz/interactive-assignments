import fs from 'node:fs';
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const topic = process.argv[2] || 'water cycle';
const api = async (params) => {
  const url = 'https://commons.wikimedia.org/w/api.php?format=json&' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  return r.json();
};
// 1. find categories that name the topic
const cats = await api({ action: 'query', list: 'search', srsearch: topic, srnamespace: 14, srlimit: 8 });
const catTitles = (cats.query?.search || []).map((s) => s.title).filter((t) => /diagram|illustration|cycle|scheme/i.test(t));
console.log('CATEGORIES', JSON.stringify(catTitles.slice(0, 6)));
// 2. list files in them, SVGs included
const files = new Map();
for (const c of catTitles.slice(0, 3)) {
  await new Promise((r) => setTimeout(r, 900));
  const m = await api({ action: 'query', list: 'categorymembers', cmtitle: c, cmtype: 'file', cmlimit: 40 });
  for (const f of m.query?.categorymembers || []) files.set(f.title, c);
}
console.log('files in categories', files.size, 'svg', [...files.keys()].filter((t) => /\.svg$/i.test(t)).length);
const svgs = [...files.keys()].filter((t) => /\.svg$/i.test(t)).slice(0, 10);
console.log('SVG SAMPLE', JSON.stringify(svgs));
// 3. metadata + thumbnails for the SVGs
if (svgs.length) {
  const info = await api({ action: 'query', titles: svgs.join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: 900 });
  const rows = [];
  for (const p of Object.values(info.query?.pages || {})) {
    const ii = (p.imageinfo || [])[0] || {}; const em = ii.extmetadata || {};
    rows.push({ t: p.title.replace(/^File:/, ''), lic: String(em.LicenseShortName?.value || ''), w: ii.width, h: ii.height, thumb: ii.thumburl });
  }
  rows.forEach((r) => console.log('SVG |', r.t.slice(0, 60), '|', r.lic, '|', r.w + 'x' + r.h));
  fs.writeFileSync('/tmp/svgpool.json', JSON.stringify(rows));
}
