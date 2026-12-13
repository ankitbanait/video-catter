/* 0.20 (wishlist, picture): finer colour for a clip: tint, highlights, shadows, vibrance and saturation per colour
   (hsl: red, orange, yellow, green, aqua, blue, purple, magenta, each -100 to 100).
   One description, two forms: svg() writes SVG filter primitives that looks-h.js puts in the clip's filter (the preview
   and the export window draw that same page), and pixel() is the same steps as a function of one sRGB pixel, which
   colour-v155.cjs folds into the clip's 3D LUT for the fast export path. Every primitive clamps to 0..1 and pixel()
   clamps at the same places, so the two agree to a level or two of 255 (the export still checks a frame of each clip).
   Steps, after Adjustments (exposure, contrast, saturation, warmth) and before the clip's look or LUT:
   1 warmth (Adjustments temperature) and tint: gains on red, green and blue (tint plus is magenta, minus is green)
   2 highlights and shadows: one tone curve on each channel
   3 vibrance: plus mixes towards double saturation where colour is weak; minus mixes towards grey where it is strong
   4 per colour: a mask from the pixel's hue (a triangle window around the colour) and its chroma, mixing towards grey
     (minus) or double saturation (plus). Masks follow the HSV hexagon, so they are made of sums and min / max only. */
(() => {
  'use strict';
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const BANDS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];
  // vertex bands: L = a linear form that is the chroma at the colour and falls by 1/120 per degree away from it
  // edge bands (orange, purple): u = rising channel minus the lowest, g = 2 x (top channel - rising channel) guards the sector
  const BAND = {
    red: { L: [1, -.5, -.5], hw: 25 }, yellow: { L: [.5, .5, -1], hw: 25 }, green: { L: [-.5, 1, -.5], hw: 45 },
    aqua: { L: [-1, .5, .5], hw: 45 }, blue: { L: [-.5, -.5, 1], hw: 45 }, magenta: { L: [.5, -1, .5], hw: 35 },
    orange: { u: [0, 1, -1], g: [2, -2, 0], hw: 20 }, purple: { u: [1, -1, 0], g: [-2, 0, 2], hw: 20 }
  };
  const GAIN = 2.5; // a mask is full where chroma is 0.4 or more at the middle of its colour
  const KEYS = ['tint', 'highlights', 'shadows', 'vibrance'];
  const n = v => { v = Number(v); return Number.isFinite(v) ? Math.max(-100, Math.min(100, v)) : 0; };
  // The fine settings of an adjustments object, or null when there are none.
  function fineOf(adj) {
    if (!adj || typeof adj !== 'object') return null;
    const f = { warmth: Math.max(-50, Math.min(50, Number(adj.temperature) || 0)), tint: n(adj.tint), highlights: n(adj.highlights), shadows: n(adj.shadows), vibrance: n(adj.vibrance), hsl: {} };
    let any = f.warmth || KEYS.some(k => f[k]);
    if (adj.hsl && typeof adj.hsl === 'object') for (const b of BANDS) { const v = n(adj.hsl[b]); if (v) { f.hsl[b] = v; any = true; } }
    return any ? f : null;
  }
  const tintGains = t => [1 + .06 * t / 100, 1 - .12 * t / 100, 1 + .06 * t / 100];
  // warmth (Adjustments temperature, -50 to 50) and tint as one set of gains: warm raises red and lowers blue
  const gainsOf = f => { const T = (f.warmth || 0) / 50, g = tintGains(f.tint || 0); return [g[0] * (1 + .1 * T), g[1] * (1 + .01 * T), g[2] * (1 - .14 * T)]; };
  const TABLE_N = 33;
  function toneTable(hi, sh) {
    const H = hi / 100, S = sh / 100;
    return Array.from({ length: TABLE_N }, (_, i) => { const x = i / (TABLE_N - 1); return clamp(x + S * x * (1 - x) * (1 - x) + H * x * x * (1 - x)); });
  }
  const table = (arr, x) => { const k = arr.length - 1, p = clamp(x) * k, i = Math.min(k - 1, Math.floor(p)); return arr[i] + (arr[i + 1] - arr[i]) * (p - i); };
  const satM = s => [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
  const mul = (m, p) => [clamp(m[0] * p[0] + m[1] * p[1] + m[2] * p[2]), clamp(m[3] * p[0] + m[4] * p[1] + m[5] * p[2]), clamp(m[6] * p[0] + m[7] * p[1] + m[8] * p[2])];
  // A band's mask as weights: vertex bands give [k on L, k on C]; edge bands give the three sides of the window.
  function bandPlan(name) {
    const B = BAND[name];
    if (B.L) { const c0 = 1 - B.hw / 120, G = GAIN / (1 - c0); return { vertex: true, L: B.L, kL: G, kC: -G * c0 }; }
    const a = 60 / B.hw, c = 30 / B.hw;
    return { vertex: false, u: B.u, g: B.g, lo: [GAIN * a, GAIN * (1 - c)], up: [-GAIN * a, GAIN * (1 + c)], kg: GAIN };
  }
  // ---- the pixel form
  function pixel(fine) {
    if (!fine) return p => p;
    const gains = fine.tint || fine.warmth ? gainsOf(fine) : null, tone = fine.highlights || fine.shadows ? toneTable(fine.highlights, fine.shadows) : null;
    const bands = BANDS.filter(b => fine.hsl[b]).map(b => ({ s: fine.hsl[b], ...bandPlan(b) })), V = fine.vibrance / 100;
    const S2 = satM(2), S0 = satM(0);
    return ([r, g, b]) => {
      let p = [r, g, b];
      if (gains) p = [clamp(p[0] * gains[0]), clamp(p[1] * gains[1]), clamp(p[2] * gains[2])];
      if (tone) p = [clamp(table(tone, p[0])), clamp(table(tone, p[1])), clamp(table(tone, p[2]))];
      if (!V && !bands.length) return p;
      const base = p, C = clamp(Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])), sat2 = mul(S2, base), grey = mul(S0, base);
      const over = (t, m) => { p = [t[0] * m + p[0] * (1 - m), t[1] * m + p[1] * (1 - m), t[2] * m + p[2] * (1 - m)]; };
      if (V > 0) over(sat2, clamp(V - V * C)); else if (V < 0) over(grey, clamp(-V * C));
      for (const k of bands) {
        let m;
        if (k.vertex) { const L = clamp(k.L[0] * base[0] + k.L[1] * base[1] + k.L[2] * base[2]); m = clamp(k.kL * L + k.kC * C); }
        else {
          const u = clamp(k.u[0] * base[0] + k.u[1] * base[1] + k.u[2] * base[2]), gd = clamp(k.kg * (k.g[0] * base[0] + k.g[1] * base[1] + k.g[2] * base[2]));
          const lo = clamp(k.lo[0] * u + k.lo[1] * C), d1 = clamp((k.lo[0] - k.up[0]) * u + (k.lo[1] - k.up[1]) * C), m1 = clamp(lo - d1), d2 = clamp(m1 - gd); m = clamp(m1 - d2);
        }
        m = clamp(m * Math.abs(k.s) / 100);
        if (m) over(k.s > 0 ? sat2 : grey, m);
      }
      return p.map(clamp);
    };
  }
  // ---- the SVG form: primitives that start from the filter's input and end with the result.
  const f5 = v => String(+(+v).toFixed(5));
  function svg(fine, id) {
    if (!fine) return '';
    const R = s => id + s;
    let out = '', cur = null;
    const prim = (tag, attrs, inner) => '<' + tag + Object.entries(attrs).filter(([, v]) => v != null).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + (inner ? '>' + inner + '</' + tag + '>' : '/>');
    const matrix = (input, rows, result) => prim('feColorMatrix', { in: input, type: 'matrix', values: rows.map(f5).join(' '), result });
    const alphaOf = (input, w, result, k = 1) => matrix(input, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, w[0] * k, w[1] * k, w[2] * k, 0, 0], result);
    const arith = (a, b, k2, k3, result) => prim('feComposite', { in: a, in2: b, operator: 'arithmetic', k1: 0, k2: f5(k2), k3: f5(k3), k4: 0, result });
    const scaleA = (input, k, result) => prim('feComponentTransfer', { in: input, result }, '<feFuncA type="linear" slope="' + f5(k) + '" intercept="0"/>');
    if (fine.tint || fine.warmth) { const g = gainsOf(fine); out += matrix('SourceGraphic', [g[0], 0, 0, 0, 0, 0, g[1], 0, 0, 0, 0, 0, g[2], 0, 0, 0, 0, 0, 1, 0], R('t')); cur = R('t'); }
    if (fine.highlights || fine.shadows) { const t = toneTable(fine.highlights, fine.shadows).map(v => f5(v)).join(' '); out += prim('feComponentTransfer', { in: cur || 'SourceGraphic', result: R('o') }, ['R', 'G', 'B'].map(c => '<feFunc' + c + ' type="table" tableValues="' + t + '"/>').join('')); cur = R('o'); }
    const V = fine.vibrance / 100, bands = BANDS.filter(b => fine.hsl[b]);
    if (V || bands.length) {
      const base = cur || 'SourceGraphic';
      if (!cur) { out += matrix(base, [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0], R('b')); cur = R('b'); }
      const B = cur;
      const one = c => [c === 0 ? 1 : 0, c === 1 ? 1 : 0, c === 2 ? 1 : 0];
      for (const [c, nm] of [[0, 'r'], [1, 'g'], [2, 'b']]) { const w = one(c); out += matrix(B, [...w, 0, 0, ...w, 0, 0, ...w, 0, 0, 0, 0, 0, 1, 0], R('c' + nm)); }
      out += prim('feBlend', { in: R('cr'), in2: R('cg'), mode: 'lighten', result: R('x1') }) + prim('feBlend', { in: R('x1'), in2: R('cb'), mode: 'lighten', result: R('mx') });
      out += prim('feBlend', { in: R('cr'), in2: R('cg'), mode: 'darken', result: R('n1') }) + prim('feBlend', { in: R('n1'), in2: R('cb'), mode: 'darken', result: R('mn') });
      out += alphaOf(R('mx'), [1, 0, 0], R('amx')) + alphaOf(R('mn'), [1, 0, 0], R('amn')) + arith(R('amx'), R('amn'), 1, -1, R('C'));
      const S2 = satM(2), S0 = satM(0), m3 = m => [m[0], m[1], m[2], 0, 0, m[3], m[4], m[5], 0, 0, m[6], m[7], m[8], 0, 0, 0, 0, 0, 1, 0];
      out += matrix(B, m3(S2), R('s2')) + matrix(B, m3(S0), R('s0'));
      let step = 0;
      const mixIn = (target, mask) => { step++; out += prim('feComposite', { in: target, in2: mask, operator: 'in', result: R('i' + step) }) + prim('feComposite', { in: R('i' + step), in2: cur, operator: 'over', result: R('p' + step) }); cur = R('p' + step); };
      if (V > 0) { out += prim('feComponentTransfer', { in: R('C'), result: R('vm') }, '<feFuncA type="linear" slope="' + f5(-V) + '" intercept="' + f5(V) + '"/>'); mixIn(R('s2'), R('vm')); }
      else if (V < 0) { out += scaleA(R('C'), -V, R('vm')); mixIn(R('s0'), R('vm')); }
      for (const b of bands) {
        const k = bandPlan(b), s = fine.hsl[b], q = s2 => R(b + s2);
        if (k.vertex) { out += alphaOf(B, k.L, q('L')) + arith(q('L'), R('C'), k.kL, k.kC, q('m0')); }
        else {
          out += alphaOf(B, k.u, q('u')) + alphaOf(B, k.g, q('g'), k.kg);
          out += arith(q('u'), R('C'), k.lo[0], k.lo[1], q('lo')) + arith(q('u'), R('C'), k.lo[0] - k.up[0], k.lo[1] - k.up[1], q('d1'));
          out += arith(q('lo'), q('d1'), 1, -1, q('m1')) + arith(q('m1'), q('g'), 1, -1, q('d2')) + arith(q('m1'), q('d2'), 1, -1, q('m0'));
        }
        out += scaleA(q('m0'), Math.abs(s) / 100, q('m'));
        mixIn(s > 0 ? R('s2') : R('s0'), q('m'));
      }
    }
    // the look, key and edge steps that follow take the previous result as their input
    if (cur) out += matrix(cur, [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0], R('end'));
    return out;
  }
  // A clean copy for A/B posting: no titles, text, captions, icons or stickers. Blur and cover masks stay.
  const KEEP = ['blur', 'cover', 'tracking-blur'];
  function withoutText(state) { return { ...state, elements: (state.elements || []).filter(e => KEEP.includes(e.kind)), captions: false }; }
  const api = { BANDS, KEYS, fineOf, pixel, svg, toneTable, tintGains, withoutText };
  globalThis.pictureV20 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
