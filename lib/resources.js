// Finds real online resources for a concept. YouTube Data API first (same approach as playlist-forge:
// API search, then videos.list for duration and views, rotate across YOUTUBE_API_KEY, _2.._N),
// Wikipedia as the keyless fallback. Every fallback is logged.
const keys = () => Object.entries(process.env).filter(([k]) => /^YOUTUBE_API_KEY(_\d+)?$/.test(k)).sort().map(([, v]) => v).filter(Boolean);
const dead = new Map();

const unesc = (s) => String(s).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const iso = (d) => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d || ''); return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + +(m[3] || 0) : 0; };
const fmt = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

export async function youtube(query, { max = 8, minSec = 120, maxSec = 1500 } = {}) {
  const ks = keys();
  if (!ks.length) { console.warn('[resources] no YOUTUBE_API_KEY set, skipping videos'); return null; }
  for (const key of ks) {
    if (dead.get(key) > Date.now()) continue;
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=strict&relevanceLanguage=en&maxResults=${max}&q=${encodeURIComponent(query)}&key=${key}`);
      if (!r.ok) {
        const t = await r.text();
        console.warn('[resources] youtube key failed', r.status, t.slice(0, 120));
        if (r.status === 403 || r.status === 429) dead.set(key, Date.now() + (/quota/i.test(t) ? 6 * 3600e3 : 24 * 3600e3));
        if (r.status === 400) return null;
        continue;
      }
      const items = (await r.json()).items || [];
      const ids = items.map((i) => i.id.videoId).join(',');
      const v = ids ? await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails,statistics&id=${ids}&key=${key}`)).json() : { items: [] };
      const by = new Map((v.items || []).map((x) => [x.id, x]));
      return items.map((i) => {
        const x = by.get(i.id.videoId); const sec = iso(x?.contentDetails?.duration);
        return { kind: 'video', title: unesc(i.snippet.title), channel: unesc(i.snippet.channelTitle), url: `https://www.youtube.com/watch?v=${i.id.videoId}`, seconds: sec, duration: sec ? fmt(sec) : '', views: Number(x?.statistics?.viewCount || 0) };
      }).filter((x) => x.seconds >= minSec && x.seconds <= maxSec).sort((a, b) => b.views - a.views).slice(0, 3);
    } catch (e) { console.warn('[resources] youtube network error', e.message); }
  }
  return null;
}

const GENERIC = new Set(['equation', 'equations', 'lesson', 'basic', 'basics', 'introduction', 'using', 'solving', 'understanding', 'class', 'grade', 'level', 'problems', 'concept', 'theory', 'function', 'functions', 'number', 'numbers', 'with', 'their', 'about', 'between', 'principle', 'rules', 'method', 'methods']);
const stemsOf = (t) => [...new Set(String(t).toLowerCase().match(/[a-z]{5,}/g) || [])].filter((w) => !GENERIC.has(w)).map((w) => w.slice(0, 5));
export function relevant(items, topic) {
  const want = stemsOf(topic); if (!want.length) return items;
  return items.filter((x) => { const have = stemsOf(x.title); return have.some((h) => want.includes(h)); });
}

export async function wikipedia(query) {
  try {
    const r = await (await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=2&format=json&origin=*&srsearch=${encodeURIComponent(query)}`)).json();
    return (r.query?.search || []).map((s) => ({ kind: 'article', title: unesc(s.title), channel: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(s.title.replace(/ /g, '_')), snippet: unesc(s.snippet.replace(/<[^>]+>/g, '')) }));
  } catch (e) { console.warn('[resources] wikipedia failed', e.message); return []; }
}

export async function findResources(concept, lesson) {
  const q = `${concept} ${lesson.title} ${lesson.level || ''} explained`.replace(/\s+/g, ' ').trim();
  const vids = await youtube(q);
  const arts = relevant(await wikipedia(`${concept} ${lesson.title}`), `${concept} ${lesson.title}`);
  return { query: q, items: [...(vids || []), ...arts.slice(0, 1)], videos_available: vids !== null };
}
