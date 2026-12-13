// One axis computation for every chart in the app, written once and used twice.
//
// Two faults were on the live projectile sim at once: a y range about four times the data maximum,
// so the curve lived in the bottom quarter of the frame, and ticks made by cutting the range into
// four equal parts, which produced 276, 551 and 1102. Neither is a renderer's opinion, so the
// arithmetic lives here and the renderer embeds the same source rather than keeping its own copy:
// AXIS_SRC is that source, evaluated once for Node and injected verbatim into the browser page.
//
// Ticks land on 1, 2, 2.5 or 5 times a power of ten, and the range grows to the nearest tick with a
// little headroom, so a curve fills the frame and the numbers on the axis are ones a person reads.

export const AXIS_SRC = `
  function niceStep(span, want) {
    want = want || 6;
    if (!(span > 0) || !isFinite(span)) return 1;
    var raw = span / Math.max(2, want);
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var NICE = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < NICE.length; i++) if (raw <= NICE[i] * mag + 1e-9) return NICE[i] * mag;
    return 10 * mag;
  }
  function niceAxis(lo, hi, opt) {
    opt = opt || {};
    var headroom = opt.headroom || 1.1, floorZero = !!opt.floorZero, want = opt.want || 6;
    var a = isFinite(lo) ? lo : 0, b = isFinite(hi) ? hi : 1;
    if (b < a) { var t = a; a = b; b = t; }
    if (b === a) b = a + (Math.abs(a) || 1);
    if (floorZero && a > 0) a = 0;
    var step = niceStep((b - a) * headroom, want);
    var min = Math.floor(a / step + 1e-9) * step;
    var max = Math.ceil((b + (b - a) * (headroom - 1)) / step - 1e-9) * step;
    var ticks = [];
    for (var v = min; v <= max + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : Number(v.toFixed(6)));
    return { min: min, max: max, step: step, ticks: ticks };
  }
  // No regex here. A lost backslash in a string turned /\\.0+$/ into /.0+$/, which stripped the last
  // digit and a zero from "50" and left an empty label: the axis drew its ticks as blanks.
  function tickLabel(v, step) {
    var dp = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log(step) / Math.LN10));
    return String(Number(Number(v).toFixed(dp)));
  }
`;

const api = new Function(AXIS_SRC + '\nreturn { niceStep: niceStep, niceAxis: niceAxis, tickLabel: tickLabel };')();
export const niceStep = api.niceStep;
export const niceAxis = api.niceAxis;
export const tickLabel = api.tickLabel;
