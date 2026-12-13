(function (root) {
'use strict';
// 0.15 clip speed. A speed is rendered into a new copy of the clip's source range (the original is kept), so
// every timeline calculation stays as it is. Constant speeds keep their sound (pitch preserved); speed
// curves drop it, as most editors do. Used by the editor (presets, caption mapping) and main.cjs (ffmpeg).
const CONSTANT = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
// Speed curves: speed multiplier at positions 0…1 through the source range, linear in between.
const CURVES = {
  'ramp-up': { name: 'Ramp up', points: [[0, .5], [1, 2.5]] },
  'ramp-down': { name: 'Ramp down', points: [[0, 2.5], [1, .5]] },
  bullet: { name: 'Bullet', points: [[0, 2.5], [.35, 2.5], [.45, .3], [.55, .3], [.65, 2.5], [1, 2.5]] },
  'flash-in': { name: 'Flash in', points: [[0, 4], [.25, 4], [.35, 1], [1, 1]] },
  'flash-out': { name: 'Flash out', points: [[0, 1], [.65, 1], [.75, 4], [1, 4]] },
};
const SEGMENTS = 40;
function speedAt(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (x <= points[i][0]) { const [x0, v0] = points[i - 1], [x1, v1] = points[i]; return v0 + (v1 - v0) * (x - x0) / ((x1 - x0) || 1); }
  return points.at(-1)[1];
}
// 0.20 speed ramps (set_speed_curve): preset {kind: 'keys', keys: [{t, v, ease}], smooth}. t is seconds from the start
// of the source range, v the speed there (0.1 to 8). ease is how the speed moves from the key before to this one:
// linear, in (slow start), out (slow end) or in-out (default). Before the first key and after the last the speed holds.
const EASES = { linear: u => u, in: u => u * u, out: u => 1 - (1 - u) * (1 - u), 'in-out': u => u * u * (3 - 2 * u) };
function keySpeed(keys, x) {
  if (x <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) if (x <= keys[i].t) { const a = keys[i - 1], b = keys[i], u = (x - a.t) / ((b.t - a.t) || 1); return a.v + (b.v - a.v) * (EASES[b.ease] || EASES['in-out'])(Math.max(0, Math.min(1, u))); }
  return keys.at(-1).v;
}
// Checks a keys preset for a source range D long: returns a message, or '' when it is fine.
function checkKeys(preset, D) {
  const k = preset && preset.keys;
  if (!Array.isArray(k) || !k.length || k.length > 60) return 'Give 1 to 60 keys.';
  for (const [i, x] of k.entries()) {
    if (!x || !Number.isFinite(x.t) || !Number.isFinite(x.v)) return 'Key ' + (i + 1) + ' needs a time and a speed.';
    if (x.t < -1e-6 || x.t > D + 1e-6) return 'Key ' + (i + 1) + ' is outside the footage the clip uses.';
    if (x.v < .1 - 1e-9 || x.v > 8 + 1e-9) return 'Key ' + (i + 1) + ': speed must be between 0.1 and 8.';
    if (x.ease != null && !EASES[x.ease]) return 'Key ' + (i + 1) + ': ease must be linear, in, out or in-out.';
    if (i && x.t <= k[i - 1].t + 1e-4) return 'Key times must increase.';
  }
  if (preset.smooth != null && typeof preset.smooth !== 'boolean') return 'smooth must be true or false.';
  return '';
}
// Constant stretches stay one segment; a change of speed is cut into short constant steps (at most 0.05 s of footage).
function keysPlan(keys, D) {
  const edges = [0, ...keys.map(k => Math.max(0, Math.min(D, k.t))), D].filter((x, i, a) => !i || x > a[i - 1] + 1e-9), segs = []; let o = 0;
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1], b = edges[i], va = keySpeed(keys, a + 1e-9), vb = keySpeed(keys, b - 1e-9), flat = Math.abs(va - vb) < 1e-6 && Math.abs(keySpeed(keys, (a + b) / 2) - va) < 1e-6;
    const n = flat ? 1 : Math.max(2, Math.min(24, Math.ceil((b - a) / .05)));
    for (let j = 0; j < n; j++) { const x0 = a + (b - a) * j / n, x1 = a + (b - a) * (j + 1) / n, v = keySpeed(keys, (x0 + x1) / 2); const prev = segs.at(-1); if (prev && Math.abs(prev.v - v) < 1e-9) { prev.x1 = x1; } else segs.push({ x0, x1, v, o0: o }); o += (x1 - x0) / v; }
  }
  return segs.length ? segs : [{ x0: 0, x1: D, v: keys[0].v, o0: 0 }];
}
// Source seconds (from the start of the range) for seconds in the re-timed copy: the inverse of mapTime.
function unmapTime(preset, D, o) { const p = plan(preset, D), s = p.find(s => o < s.o0 + (s.x1 - s.x0) / s.v) || p.at(-1); return Math.max(0, Math.min(D, s.x0 + (o - s.o0) * s.v)); }
// Piecewise-constant plan for a source duration D: segment k covers source [x_k, x_k+1) at speed v_k.
function plan(preset, D) {
  if (preset.kind === 'constant') return [{ x0: 0, x1: D, v: preset.value, o0: 0 }];
  if (preset.kind === 'keys') return keysPlan(preset.keys, D);
  const points = CURVES[preset.name]?.points; if (!points) throw Error('Unknown speed curve.');
  const segs = []; let o = 0;
  for (let k = 0; k < SEGMENTS; k++) { const x0 = D * k / SEGMENTS, x1 = D * (k + 1) / SEGMENTS, v = speedAt(points, (k + .5) / SEGMENTS); segs.push({ x0, x1, v, o0: o }); o += (x1 - x0) / v; }
  return segs;
}
const outputDuration = (preset, D) => { const p = plan(preset, D), s = p.at(-1); return s.o0 + (s.x1 - s.x0) / s.v; };
// Source seconds (from the start of the range) → seconds in the sped-up copy.
function mapTime(preset, D, t) { const p = plan(preset, D); t = Math.max(0, Math.min(D, t)); const s = p.find(s => t < s.x1) || p.at(-1); return s.o0 + (Math.min(t, s.x1) - s.x0) / s.v; }
// ffmpeg filters for the copy (video timing, frame rate, sound).
// size: {width, height} of the footage. With preset.smooth the copy is made with motion-interpolated frames
// (minterpolate) instead of repeated ones, at most 1920 pixels on the long side (interpolating 4K takes too long).
function filters(preset, D, fps, size) {
  const p = plan(preset, D), num = n => (+n.toFixed(6)).toString();
  let expr = '';
  for (let i = p.length - 1; i >= 0; i--) { const s = p[i], term = num(s.o0) + '+(T-' + num(s.x0) + ')/' + num(s.v); expr = i === p.length - 1 ? term : 'if(lt(T\\,' + num(s.x1) + ')\\,' + term + '\\,' + expr + ')'; }
  const rate = Math.max(1, Math.round(fps || 30)), big = size && Math.max(size.width || 0, size.height || 0) > 1920 ? (size.width >= size.height ? ',scale=1920:-2' : ',scale=-2:1920') : '';
  const video = 'setpts=(' + expr + ')/TB' + (preset.smooth ? big + ',minterpolate=fps=' + rate + ':mi_mode=mci:mc_mode=obmc:me_mode=bidir' : ',fps=' + rate);
  let audio = null;
  if (preset.kind === 'constant') { const parts = []; let v = preset.value; while (v > 2) { parts.push('atempo=2'); v /= 2; } while (v < .5) { parts.push('atempo=0.5'); v /= .5; } parts.push('atempo=' + num(v)); audio = parts.join(','); }
  return { video, audio };
}
const label = preset => preset.kind === 'constant' ? (preset.value === 1 ? 'Normal' : preset.value + '×') : preset.kind === 'keys' ? (preset.smooth ? 'Smooth speed ramp' : 'Speed ramp') : CURVES[preset.name]?.name || 'Speed curve';
// Small graph of speed over the clip, for the preset tiles (SVG path in a 60 × 28 box, fast at the top).
function graph(preset) {
  if (preset.kind === 'keys') return 'M2 14 L58 14';
  const pts = preset.kind === 'constant' ? [[0, preset.value], [1, preset.value]] : CURVES[preset.name].points, y = v => 26 - Math.min(1, Math.log2(v / .25) / Math.log2(16)) * 24;
  const xs = Array.from({ length: 31 }, (_, i) => i / 30);
  return 'M' + xs.map(x => (2 + x * 56).toFixed(1) + ' ' + y(speedAt(pts, x)).toFixed(1)).join(' L');
}
const api = { CONSTANT, CURVES, plan, outputDuration, mapTime, filters, label, graph, speedAt, EASES, keySpeed, checkKeys, keysPlan, unmapTime };
if (typeof module === 'object') module.exports = api; else root.speedModelV15 = api;
})(globalThis);
