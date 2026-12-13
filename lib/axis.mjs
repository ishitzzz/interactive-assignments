// One axis computation for every chart in the app.
//
// Two faults were on the live projectile sim at once: a y range about four times the data maximum,
// so the curve lived in the bottom quarter of the frame, and ticks made by cutting the range into
// four equal parts, which produced 276, 551 and 1102 and 23, 68. Neither is a renderer's opinion;
// both are arithmetic, so they live here and every plot reads them instead of each drawing its own.
//
// Ticks land on 1, 2, 2.5 or 5 times a power of ten, and the range grows to the nearest tick with a
// little headroom, so a curve fills the frame and the numbers on the axis are ones a person reads.

const NICE = [1, 2, 2.5, 5, 10];

export function niceStep(span, want = 6) {
  if (!(span > 0) || !isFinite(span)) return 1;
  const raw = span / Math.max(2, want);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of NICE) if (raw <= m * mag + 1e-9) return m * mag;
  return 10 * mag;
}

// Fit an axis to data: [lo, hi] is what the curve actually reaches, `headroom` is how much air to
// leave above the top (1.1 = ten percent), and `floorZero` pins the bottom at zero for quantities
// that cannot be negative.
export function niceAxis(lo, hi, { headroom = 1.1, floorZero = false, want = 6 } = {}) {
  let a = Number.isFinite(lo) ? lo : 0, b = Number.isFinite(hi) ? hi : 1;
  if (b < a) { const t = a; a = b; b = t; }
  if (b === a) { b = a + (Math.abs(a) || 1); }
  if (floorZero && a > 0) a = 0;
  const step = niceStep((b - a) * headroom, want);
  const min = Math.floor(a / step + 1e-9) * step;
  const max = Math.ceil((b + (b - a) * (headroom - 1)) / step - 1e-9) * step;
  const ticks = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : Number(v.toFixed(6)));
  return { min, max, step, ticks };
}

// The label a tick gets: no trailing zeros, and enough decimals for a step below one.
export function tickLabel(v, step) {
  const dp = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  return Number(v).toFixed(dp).replace(/\.0+$/, '');
}
