// Frame-pump driver: the sim's animation clock only advances when the checker pumps a frame,
// so "nothing moved" is meaningful and a control's effect can be separated from background motion.
export const PUMP_SHIMS = `(() => {
  const q = [];
  let frame = 0;
  let tOffset = 0;
  const STEP = 1000 / 60;
  const T0 = 1765000000000;
  window.__q = q;
  window.__frame = 0;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  try { Object.defineProperty(performance, 'now', { configurable: true, value: () => tOffset + frame * STEP }); } catch (e) {}
  try { Object.defineProperty(Date, 'now', { configurable: true, value: () => T0 + tOffset + frame * STEP }); } catch (e) {}
  window.__tick = (ms) => { tOffset += ms; };
  window.__pump = (n) => {
    for (let i = 0; i < n; i++) {
      frame++;
      window.__frame = frame;
      const batch = q.splice(0, q.length);
      for (const cb of batch) { try { cb(frame * STEP); } catch (e) { window.__pumpError = String(e && e.message || e); } }
    }
  };
  window.axes = (o) => { window.__axes = o; };
  window.__reports = [];
  window.report = (k, v) => { window.__reports.push(String(k) + '=' + v); };
})()`;

export const DRIVE_SRC = `(async () => {
  const problems = [], notes = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pump = (n) => { try { window.__pump(n); } catch (e) {} };
  const tick = (ms) => { try { window.__tick(ms); } catch (e) {} };
  const cv = document.querySelector('canvas');
  const norm = (t) => String(t).replace(/-?\d+(\.\d+)?/g, (m) => { const n = Number(m); return isFinite(n) ? (n === 0 ? '0' : n.toExponential(2)) : m; });
  const tokenize = (t) => norm(t).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const rawText = () => String(document.body.innerText || document.body.textContent || '');
  const maskValue = (t, el) => {
    if (!el || (el.type !== 'range' && el.tagName !== 'SELECT')) return t;
    const v = Number(el.value);
    const forms = [...new Set([String(el.value), String(v), v.toFixed(1), v.toFixed(2)])].filter((f) => f && f !== 'NaN');
    let out = t;
    for (const f of forms) {
      const esc = f.split('.').join('\\\\.');
      const re = new RegExp('(?<![0-9.])' + esc + '(?![0-9])', 'g');
      out = out.replace(re, '#');
    }
    return out;
  };
  const cvFeat = () => {
    if (!cv) return null;
    let g; try { g = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); } catch (e) { return null; }
    const d = g.data, W = cv.width, H = cv.height, GX = 8, GY = 6;
    const cells = new Array(GX * GY).fill(0), tot = new Array(GX * GY).fill(0);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const c = Math.min(GY - 1, Math.floor(y / H * GY)) * GX + Math.min(GX - 1, Math.floor(x / W * GX));
      tot[c]++;
      if (d[i + 3] > 8 && !(d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245)) cells[c]++;
    }
    return cells.map((n, i) => (tot[i] ? n / tot[i] : 0));
  };
  const svgSig = () => { const s = document.querySelector('svg'); return s ? String(s.innerHTML).replace(/-?\d+(\.\d+)?/g, '#') : ''; };

  const cvDiff = (a, b) => { if (!a || !b) return 0; let w = 0; for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };
  const tokDiff = (a, b) => { const n = Math.max(a.length, b.length); if (!n) return 0; let same = 0; for (let i = 0; i < n; i++) if (a[i] === b[i]) same++; return 1 - same / n; };
  const modal = (arr) => { const n = Math.max(...arr.map((a) => a.length)); const m = []; for (let i = 0; i < n; i++) { const c = {}; let best = '', bn = 0; for (const a of arr) { const t = a[i]; if (t === undefined) continue; c[t] = (c[t] || 0) + 1; if (c[t] > bn) { bn = c[t]; best = t; } } m.push(best); } return m; };
  const envelope = (arr) => { const f = arr[0]; if (!f) return null; return f.map((_, i) => Math.max(...arr.map((a) => a[i]))); };
  const meanArr = (arrs) => { const f = arrs[0]; if (!f) return null; return f.map((_, i) => arrs.reduce((s, a) => s + a[i], 0) / arrs.length); };

  // What kind of sim is this? A plot draws a quantity against a control and declares axes; a state
  // machine shows which lock is held, who is waiting, what step you are on, and has no axes to
  // declare. Judging both by the plot rules rejected a correct locking sim for not being a graph.
  // The page shim counts reports in a number; the driver's own shim keeps them in an array. Read
  // whichever is there instead of assuming, which is what crashed the checker.
  const reportsNumeric = (Array.isArray(window.__reports) ? window.__reports : []).some((r) => {
    const v = String(r).split('=')[1];
    return v !== undefined && v !== '' && isFinite(Number(v));
  });
  // A plot is a quantity drawn against a quantitative control: sliders plus a numeric readout. A
  // state machine that reports numbers (how many locks are held) is not a plot and has no axes to
  // declare, so the axes rule must not fire on it.
  const hasRange = !!document.querySelector('input[type=range]');
  // A structure (a tree, a stack) is not a plot: it says so with shape('structure'), and then the
  // rule that applies is the visible labelled output, not axis titles it has no use for.
  const drawsPlot = (!!window.__shape && window.__shape !== 'plot') ? false : (!!window.__axes || (reportsNumeric && hasRange));

  const controls = [
    ...document.querySelectorAll('input[type=range],input[type=number],input[type=checkbox],input[type=radio],select'),
    ...document.querySelectorAll('button,input[type=button]'),
  ].filter((e) => !e.disabled);
  document.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
  const clickIt = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  const set = (el, phase) => {
    if (el.type === 'range') {
      const lo = Number(el.min || 0), hi = Number(el.max || 100);
      el.value = String(lo + (hi - lo) * (phase ? 0.85 : 0.2));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el.type === 'number') {
      // A number input is a cell the student types into (a payoff table). It usually has no min or
      // max, so the change has to be relative to what is there: up for one phase, down for the other.
      const cur = Number(el.value);
      const base = isFinite(cur) ? cur : 0;
      const lo = el.min !== '' ? Number(el.min) : null, hi = el.max !== '' ? Number(el.max) : null;
      let next;
      if (lo !== null && hi !== null && isFinite(lo) && isFinite(hi) && hi > lo) next = lo + (hi - lo) * (phase ? 0.85 : 0.2);
      else next = phase ? base + 1 : base - 1;
      el.value = String(next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (el.tagName === 'SELECT') {
      const other = [...el.options].find((o) => o.value !== el.value);
      if (other) { el.value = other.value; el.dispatchEvent(new Event('change', { bubbles: true })); }
    } else clickIt(el);
  };

  pump(4);
  const animated = !!(window.__q && window.__q.length);
  pump(60);
  if (animated && window.__q && !window.__q.length) problems.push('the animation loop stopped: it ran a few frames and never asked for another');
  await wait(60);
  if (!controls.length) problems.push('the simulation has no controls to use');

  const dead = [];
  for (const el of controls) {
    const tag = el.tagName.toLowerCase() + (el.type ? '[' + el.type + ']' : '') + (el.id ? '#' + el.id : '');
    const rounds = { 0: [], 1: [] };
    let threw = false;
    for (let r = 0; r < 2; r++) for (const phase of [0, 1]) {
      try { set(el, phase); } catch (e) { threw = true; break; }
      const tks = [], cvs = [], svgs = [];
      for (let i = 0; i < 10; i++) {
        tick(120); pump(10);
        tks.push(tokenize(maskValue(rawText(), el)));
        cvs.push(cvFeat());
        svgs.push(svgSig());
      }
      rounds[phase].push({ tks, cvs, svgs });
    }
    if (threw) { problems.push('using ' + tag + ' threw an error'); continue; }
    const m = (rs) => {
      const out = { tok: [], stable: [] };
      const len = Math.max(...rs.map((a) => a.length));
      for (let i = 0; i < len; i++) {
        const c = {}; let best = '', bn = 0, seen = 0;
        for (const a of rs) { const t = a[i]; if (t === undefined) continue; seen++; c[t] = (c[t] || 0) + 1; if (c[t] > bn) { bn = c[t]; best = t; } }
        out.tok.push(best); out.stable.push(seen > 0 && bn / seen >= 0.6);
      }
      return out;
    };
    const flat = (rs) => rs.flatMap((r) => r.tks);
    const mA = m(flat(rounds[0])), mB = m(flat(rounds[1]));
    let stableChanged = 0, unstable = 0;
    const len = Math.max(mA.tok.length, mB.tok.length);
    for (let i = 0; i < len; i++) {
      if (!mA.stable[i] || !mB.stable[i]) { unstable++; continue; }
      if (mA.tok[i] !== mB.tok[i]) stableChanged++;
    }
    const tokSig = stableChanged, tokNoise = unstable;
    const cvCells = (rs) => {
      const first = rs.map((r) => r.cvs[0]).filter(Boolean);
      if (first.length < 2) return null;
      return first[0].map((_, i) => {
        const vals = first.map((f) => f[i]);
        const lo = Math.min(...vals), hi = Math.max(...vals);
        return { stable: hi - lo < 0.005, v: vals.reduce((a, b) => a + b, 0) / vals.length };
      });
    };
    const cA = cvCells(rounds[0]), cB = cvCells(rounds[1]);
    let cvChanged = 0, cvUnstable = 0;
    if (cA && cB) {
      for (let i = 0; i < cA.length; i++) {
        if (!cA[i].stable || !cB[i].stable) { cvUnstable++; continue; }
        if (Math.abs(cA[i].v - cB[i].v) > 0.01) cvChanged++;
      }
    }
    const cvSig = cvChanged, cvNoise = cvUnstable;
    const svgSig2 = rounds[0][0].svgs[0] !== rounds[1][0].svgs[0];
    const resp = tokSig >= 1 || cvSig >= 1 || svgSig2;
    const quiet = tokNoise <= 6 && cvNoise <= 6;
    notes.push(tag + ' ' + (resp ? 'responds' : 'no response') + ' (text ' + tokSig.toFixed(2) + ' vs noise ' + tokNoise.toFixed(2) + ', canvas ' + cvSig.toFixed(2) + ' vs noise ' + cvNoise.toFixed(2) + ')');
    if (!resp && quiet) dead.push(tag);
    else if (!resp) notes.push(tag + ' could not be judged: the picture keeps changing on its own, so no control response can be proven');
  }
  // A plot has to answer every control: a slider that moves nothing is a broken plot. A state
  // machine needs one control that visibly changes the state, and the rest are noted, not failed.
  // The label-echo rule above is untouched, so a button whose only effect is to repeat itself still
  // counts as dead.
  // A plot is judged on the controls that set a value (sliders and selects): a Reset button that
  // changes nothing at the starting state is not a broken plot. A state machine is judged on having
  // one control that changes the state at all.
  const deadValueControls = dead.filter((t) => /^input\[range\]|^input\[number\]|^select/i.test(t));
  if (dead.length) {
    if (drawsPlot && deadValueControls.length) problems.push(deadValueControls[0] + ' changed nothing that the student can see (a label that only repeats the slider value does not count)');
    else if (dead.length === controls.length) problems.push('no control changes anything the student can see: every one of the ' + controls.length + ' controls leaves the state exactly as it was');
    else notes.push('state machine: ' + dead.length + ' of ' + controls.length + ' controls changed nothing, at least one does');
  }

  // A readout of NaN is a broken number, and it is what a duplicate element id produces: the sim
  // reads the canvas where it meant to read a slider. It changes on every control, so the
  // response test passes it, and a student is left reading "price NaN". Check the words on screen.
  let shown = document.body ? String(document.body.innerText || '') : '';
  if (!shown && document.body) { const cl = document.body.cloneNode(true); cl.querySelectorAll('script,style').forEach((x) => x.remove()); shown = String(cl.textContent || ''); }
  shown = shown.replace(/\s+/g, ' ');
  if (window.__pumpError) problems.push('JS error while running: ' + String(window.__pumpError).slice(0, 120));
  if (cv && cv.style.display !== 'none') { const f = cvFeat(); if (!f || f.every((x) => x < 0.001)) problems.push('the canvas has no visible drawing (blank simulation)'); }
  const frameH = window.innerHeight, pageH = document.documentElement.scrollHeight;
  if (pageH > frameH + 8) problems.push('the simulation is ' + pageH + 'px tall in a ' + frameH + 'px frame, so its lower part is cut off');
  if (!window.__axes && drawsPlot && (cv || document.querySelector('svg'))) problems.push('the simulation never called axes(), so its plot has no declared axis titles or tick values');
  return { problems, notes };
})()`;
