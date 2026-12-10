import fs from 'node:fs';
const UA = 'AssignLoopBot/1.0 (https://ia-demo-host.onrender.com; classroom demo)';
const queries = process.argv.slice(2);
const out = [];
for (const q of queries) {
  await new Promise((r) => setTimeout(r, 1100));
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent('filetype:bitmap ' + q) +
    '&gsrlimit=8&gsrnamespace=6&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=900&format=json';
  const j = await fetch(url, { headers: { 'user-agent': UA } }).then((r) => r.json());
  for (const p of Object.values(j.query?.pages || {})) {
    const ii = (p.imageinfo || [])[0] || {}; const em = ii.extmetadata || {};
    const t = String(p.title).replace(/^File:/, '');
    out.push({ q, t, lic: String(em.LicenseShortName?.value || ''), w: ii.width, h: ii.height, thumb: ii.thumburl });
  }
}
fs.writeFileSync('/tmp/scan.json', JSON.stringify(out));
const seen = new Set();
for (const c of out) { if (seen.has(c.thumb)) continue; seen.add(c.thumb);
  console.log([c.q, c.t.slice(0, 62), c.lic.slice(0, 14), c.w + 'x' + c.h].join(' | ')); }
