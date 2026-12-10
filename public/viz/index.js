const loaders = { algo: () => import('./algo.js'), structure: () => import('./structure.js'), prob: () => import('./prob.js'), geo: () => import('./geo.js'), frac: () => import('./frac.js'), games: () => import('./games.js'), scatter: () => import('./scatter.js'), phenom: () => import('./phenom.js') };
export const kinds = Object.keys(loaders);
export async function mountViz(el, kind, data, ctx) { const m = await (loaders[kind] || loaders.algo)(); return m.mount(el, data || {}, ctx || { changed() {} }); }
