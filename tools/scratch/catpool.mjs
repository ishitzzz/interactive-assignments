import fs from 'node:fs';
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const api = async (params) => (await fetch('https://commons.wikimedia.org/w/api.php?format=json&' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'), { headers: { 'user-agent': UA } })).json();
const cats = ['Category:United States Geological Survey water cycle diagrams', 'Category:Hydrological diagrams', 'Category:Water cycle'];
const files = new Map();
for (const c of cats) {
  await new Promise((r) => setTimeout(r, 900));
  const m = await api({ action: 'query', list: 'categorymembers', cmtitle: c, cmtype: 'file', cmlimit: 50 });
  for (const f of m.query?.categorymembers || []) files.set(f.title, c);
}
const titles = [...files.keys()].slice(0, 50);
const out = [];
for (let i = 0; i < titles.length; i += 25) {
  await new Promise((r) => setTimeout(r, 900));
  const info = await api({ action: 'query', titles: titles.slice(i, i + 25).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: 900 });
  for (const p of Object.values(info.query?.pages || {})) {
    const ii = (p.imageinfo || [])[0] || {}; const em = ii.extmetadata || {};
    out.push({ t: p.title.replace(/^File:/, ''), lic: String(em.LicenseShortName?.value || ''), w: ii.width, h: ii.height, mime: ii.mime, thumb: ii.thumburl });
  }
}
const OK = /^(cc0|public domain|cc by|cc by-sa)/i;
const good = out.filter((r) => OK.test(r.lic) && r.w >= 600 && r.h >= 400);
console.log('pool', out.length, 'usable', good.length, 'svg', good.filter((r) => /svg/.test(r.mime)).length);
good.sort((a, b) => (b.w * b.h) - (a.w * a.h));
for (const r of good.slice(0, 8)) console.log('|', r.t.slice(0, 62), '|', r.lic.slice(0, 12), '|', r.w + 'x' + r.h, '|', /svg/.test(r.mime) ? 'SVG' : 'raster');
fs.writeFileSync('/tmp/catpool.json', JSON.stringify(good));
