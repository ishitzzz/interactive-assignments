export const KEY_DRIVE = `(async () => {
  const problems = [], notes = [], out = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pump = (n) => { try { window.__pump(n); } catch (e) {} };
  const K = window.__keyed || {};
  const reps = [];
  const orig = window.report;
  window.report = (k, v) => { reps.push([String(k), Number(v)]); try { if (orig) orig(k, v); } catch (e) {} };

  const num = (s) => { const m = String(s).match(/-?\\d+(?:\\.\\d+)?/); return m ? Number(m[0]) : null; };
  const textSeries = () => {
    const o = {};
    for (const el of document.querySelectorAll('[id]')) {
      const t = el.textContent || '';
      if (t.length > 40) continue;
      const v = num(t);
      if (v === null) continue;
      o['text:' + el.id] = v;
    }
    return o;
  };
  const labelOf = (el) => {
    const lab = el.id ? document.querySelector('label[for="' + el.id + '"]') : null;
    const box = el.closest('.row, .control, .field, div');
    return ((lab ? lab.innerText : '') + ' ' + (box ? box.innerText : '')).toLowerCase().replace(/\\s+/g, ' ');
  };
  const want = String(K.unit || '').toLowerCase();
  const matches = (lab, el) => {
    if (want === 'deg') return /angle|degrees|°|deg\\b/.test(lab);
    if (want === 'm') return /\\b(m|metre|meter|length|height|range|distance)\\b/.test(lab);
    if (want === 's') return /\\b(s|sec|second|time|period)\\b/.test(lab);
    return false;
  };
  const ranges = [...document.querySelectorAll('input[type=range]')].filter((e) => !e.disabled);
  if (!ranges.length) return { problems: ['the simulation has no slider to check against the answer'], notes: [] };
  const chosen = ranges.filter((e) => matches(labelOf(e), e));
  const sweepList = chosen.length ? chosen : ranges;

  pump(10);
  for (const el of sweepList) {
    const lo = Number(el.min || 0), hi = Number(el.max || 100), steps = 25;
    const rows = [];
    for (let i = 0; i < steps; i++) {
      const v = lo + (hi - lo) * (i / (steps - 1));
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      try { window.__tick(360); } catch (e) {}
      pump(3);
      reps.length = 0;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      try { window.__tick(360); } catch (e) {}
      pump(2);
      const series = textSeries();
      for (const [k, val] of reps) if (isFinite(val)) series['report:' + k] = val;
      rows.push({ ctrl: Number(el.value), series });
    }
    const keys = Object.keys(rows[0].series);
    const findings = [];
    for (const k of keys) {
      const vals = rows.map((r) => r.series[k]);
      if (vals.some((x) => x === undefined || x === null || !isFinite(x))) continue;
      if (new Set(vals).size < 4) continue;
      const up = vals.every((v, i) => i === 0 || v >= vals[i - 1]), down = vals.every((v, i) => i === 0 || v <= vals[i - 1]);
      if (up || down) continue;
      const maxI = vals.indexOf(Math.max(...vals)), minI = vals.indexOf(Math.min(...vals));
      const pick = K.dir === 'min' ? minI : maxI;
      const interior = pick > 0 && pick < rows.length - 1;
      findings.push({ key: k, ctrlAt: rows[pick].ctrl, peak: vals[pick], interior });
    }
    const interior = findings.filter((f) => f.interior);
    out[el.id || el.name || 'slider'] = { chosen: chosen.length > 0, findings };
    if (!interior.length) { notes.push('no quantity in the simulation peaks inside the slider range, so the answer cannot be checked against it'); continue; }
    const tol = Math.max((hi - lo) / (steps - 1) * 1.5, (hi - lo) * 0.04);
    const ok = interior.filter((f) => Math.abs(f.ctrlAt - K.value) <= tol);
    if (!ok.length) {
      const best = interior.sort((a, b) => Math.abs(a.ctrlAt - K.value) - Math.abs(b.ctrlAt - K.value))[0];
      problems.push('the simulation disagrees with the answer key: its ' + best.key + ' reaches its ' +
        (K.dir === 'min' ? 'lowest' : 'highest') + ' value at ' + best.ctrlAt.toFixed(1) +
        ', but the question says ' + K.value + ' (the sim also peaks at ' +
        interior.map((f) => f.ctrlAt.toFixed(0) + ' for ' + f.key).join(', ') + ')');
    } else {
      notes.push('agrees: ' + ok.map((f) => f.key + ' peaks at ' + f.ctrlAt.toFixed(1)).join(', ') + ' against a keyed ' + K.value);
    }
  }
  return { problems, notes, out };
})()`;

// Parses a question block into what the driver needs: the keyed value, its unit, and the direction asked.
export function keyedFromQuestion(q) {
  if (!q || !Array.isArray(q.options) || !q.options.length) return null;
  const opts = (q.options || []).map((o) => (typeof o === 'string' ? o : o.text));
  const idx = (q.options || []).findIndex((o) => (typeof o === 'string' ? false : o.correct));
  const text = idx >= 0 ? opts[idx] : '';
  const m = String(text).match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const unitRaw = String(text).replace(/-?\d+(?:\.\d+)?/, '').trim().toLowerCase();
  const unit = /°|deg/.test(unitRaw) ? 'deg' : /\bs\b|sec/.test(unitRaw) ? 's' : /\bm\b|metre|meter/.test(unitRaw) ? 'm' : '';
  if (!unit) return null;
  const stem = String(q.stem || q.prompt || q.text || '').toLowerCase();
  if (!/maximum|maxim|largest|greatest|longest|highest|fastest/.test(stem) && !/minimum|minim|smallest|shortest|lowest|slowest/.test(stem)) return null;
  return { value: Number(m[0]), unit, dir: /minimum|minim|smallest|shortest|lowest|slowest/.test(stem) ? 'min' : 'max', stem };
}
