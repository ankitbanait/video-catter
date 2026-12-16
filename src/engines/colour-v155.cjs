'use strict';
// 0.15.5 (W4): a clip's colour (Adjustments, then its filter or LUT look) as one function of an sRGB pixel, written out
// as a 3D LUT so the fast export path can apply it with FFmpeg's lut3d. It follows the editor exactly: the CSS filter
// chain brightness, contrast, saturate, sepia, hue-rotate (Filter Effects formulas, clamped after each step), then the
// look's colour matrix and per-channel table (looks-h.js). The export still compares one frame made both ways and
// draws the clip in the export window when they differ, so a mismatch can never reach the file.
require('../looks-h.js');
const P20 = require('./picture-v20.js'); // 0.20: finer colour, between Adjustments and the look
const fineOf = (clip, state) => P20.fineOf(clip.adjustments || state.adjustments);
const L = globalThis.looksH, clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
const mul = (m, [r, g, b]) => [clamp(m[0] * r + m[1] * g + m[2] * b), clamp(m[3] * r + m[4] * g + m[5] * b), clamp(m[6] * r + m[7] * g + m[8] * b)];
const saturate = s => [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
const sepia = p => { const q = 1 - Math.min(1, p); return [0.393 + 0.607 * q, 0.769 - 0.769 * q, 0.189 - 0.189 * q, 0.349 - 0.349 * q, 0.686 + 0.314 * q, 0.168 - 0.168 * q, 0.272 - 0.272 * q, 0.534 - 0.534 * q, 0.131 + 0.869 * q]; };
const hue = deg => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072]; };
const table = (arr, x) => { const n = arr.length - 1, p = clamp(x) * n, i = Math.min(n - 1, Math.floor(p)); return arr[i] + (arr[i + 1] - arr[i]) * (p - i); };
// The same numbers the editor puts in the clip's CSS filter (editor.js paintV5).
function cssSteps(clip, state) {
  const a = clip.adjustments || state.adjustments || {};
  return { bright: (state.colour ? 1.08 : 1) * (1 + (a.exposure || 0) / 100), contrast: 1 + (a.contrast || 0) / 100, sat: (state.colour ? 1.06 : 1) * (1 + (a.saturation || 0) / 100), sepia: 0, hue: 0 }; // 0.20: warmth moved to picture-v20.js (white balance gains)
}
function lookOf(clip, state) {
  const v = clip.look; if (!v) return null;
  const base = v.lut ? state.lutsH?.[v.lut] : L.PRESETS.find(p => p.id === v.preset);
  if (!base || base.id === 'none' || !base.matrix) return null;
  return L.mix(base, v.strength);
}
function colourFn(clip, state) {
  const c = cssSteps(clip, state), look = lookOf(clip, state), fine = fineOf(clip, state), fineFn = fine ? P20.pixel(fine) : null;
  return ([r, g, b]) => {
    let p = [clamp(r * c.bright), clamp(g * c.bright), clamp(b * c.bright)];
    p = p.map(x => clamp(c.contrast * x + 0.5 - 0.5 * c.contrast));
    if (c.sat !== 1) p = mul(saturate(c.sat), p);
    if (c.sepia) p = mul(sepia(c.sepia), p);
    if (c.hue) p = mul(hue(c.hue), p);
    if (fineFn) p = fineFn(p);
    if (look) { const m = look.matrix; p = [0, 1, 2].map(i => clamp(m[i * 5] * p[0] + m[i * 5 + 1] * p[1] + m[i * 5 + 2] * p[2] + m[i * 5 + 4])); p = [table(look.tables.r, p[0]), table(look.tables.g, p[1]), table(look.tables.b, p[2])].map(clamp); }
    return p;
  };
}
// True when the clip's colour changes nothing.
function identity(clip, state) { const c = cssSteps(clip, state); return c.bright === 1 && c.contrast === 1 && c.sat === 1 && !c.sepia && !c.hue && !lookOf(clip, state) && !fineOf(clip, state); }
// FFmpeg cuts a table's result down to a whole level instead of rounding it, which made every pixel about half a level too
// dark. Half a level added here turns that into rounding (0 stays 0, and 255 is clipped back to 255).
const HALF = .4999 / 255;
// .cube text (red changes fastest), `size` points a side.
function cube(fn, size = 33) {
  const rows = ['LUT_3D_SIZE ' + size];
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) rows.push(fn([r / (size - 1), g / (size - 1), b / (size - 1)]).map(v => (v + HALF).toFixed(6)).join(' '));
  return rows.join('\n') + '\n';
}
// 0.22: when every channel of the result depends only on the same channel of the pixel (exposure, contrast, warmth, tint,
// highlights, shadows, with no saturation, vibrance, colour bands or look), the colour is three curves. FFmpeg applies them
// with one exact 256-entry table a channel (a 1D .cube), several times faster than a 3D table. Returns that text, or null.
function curves(fn) {
  const at = [0, .07, .2, .37, .5, .68, .83, 1];
  for (let c = 0; c < 3; c++) for (const v of at) {
    let first = null;
    for (const a of at) for (const b of at) { const p = [a, a, a]; p[c] = v; p[(c + 1) % 3] = a; p[(c + 2) % 3] = b; const r = fn(p)[c]; if (first === null) first = r; else if (Math.abs(r - first) > 1e-6) return null; }
  }
  const rows = ['LUT_1D_SIZE 256'];
  for (let i = 0; i < 256; i++) rows.push(fn([i / 255, i / 255, i / 255]).map(v => (clamp(v) + HALF).toFixed(6)).join(' '));
  return rows.join('\n') + '\n';
}
module.exports = { colourFn, identity, cube, curves, cssSteps, lookOf };
