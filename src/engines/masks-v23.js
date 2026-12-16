/* 0.23: custom masks on a clip or a video layer. Pure rules shared by the editor, the export window and the assistant.
   item.masks = [{ id, shape, points, feather, opacity, expansion, invert, keys, follow }]
   - points are { x, y, in, out } as fractions of the item's own box (a clip's box is the frame, a layer's box is the layer),
     so a mask moves, scales, turns and flips with its picture. An ellipse and a rectangle are four points as well.
   - keys = [{ t, points }]: the outline over time. follow = { cx, cy, frames: [{ t, x, y, s }], lostAt }: a tracked move laid on
     top. All times are the item's source time, the clock its keyframes use, so trims and splits keep them in place.
   - Normal masks add up; inverted ones cut their area out of what the normal ones show.
   - effect = { type, amount } (0.24): the mask hides nothing; the effect shows on the picture inside it (outside when inverted).
   Every change returns new masks and never edits one in place, so the two halves of a split never share an edit. */
(root => {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), r5 = n => Math.round(n * 1e5) / 1e5, f = n => String(Math.round(n * 100) / 100), clone = x => JSON.parse(JSON.stringify(x));
  const SHAPES = ['ellipse', 'rectangle', 'path'], MAX = 10, SAME = 1 / 60, K = 0.5522847498;
  const shapeModel = () => root.shapeModelV22 || (typeof require === 'function' ? require('./shapes-v22.js') : null);
  const fail = m => { throw Object.assign(Error(m), { plain: true }); };
  const num = (v, lo, hi, name) => { const n = Number(v); if (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(n) || n < lo || n > hi) fail(`${name} must be a number from ${lo} to ${hi}.`); return n; };
  const EFFECTS = ['blur', 'pixelate', 'greyscale', 'darken', 'brighten', 'colour'], AMOUNT = { blur: 40, pixelate: 40, greyscale: 100, darken: 60, brighten: 40, colour: 60 };
  const LIMITS = { feather: [0, 100], opacity: [0, 100], expansion: [-100, 100] };

  // ---------------------------------------------------------------- outlines
  const pt = p => ({ x: r5(p.x), y: r5(p.y), ...(p.in && (p.in[0] || p.in[1]) ? { in: p.in.map(r5) } : {}), ...(p.out && (p.out[0] || p.out[1]) ? { out: p.out.map(r5) } : {}) });
  // x, y is the centre; everything in fractions of the box
  function preset(shape, x, y, w, h) {
    const a = w / 2, b = h / 2;
    if (shape === 'rectangle') return [{ x: x - a, y: y - b }, { x: x + a, y: y - b }, { x: x + a, y: y + b }, { x: x - a, y: y + b }].map(pt);
    return [{ x, y: y - b, in: [-a * K, 0], out: [a * K, 0] }, { x: x + a, y, in: [0, -b * K], out: [0, b * K] }, { x, y: y + b, in: [a * K, 0], out: [-a * K, 0] }, { x: x - a, y, in: [0, b * K], out: [0, -b * K] }].map(pt);
  }
  const make = (id, shape, points) => ({ id, shape, points: points.map(pt), feather: 0, opacity: 100, expansion: 0, invert: false });
  const cubic = (a, b, u) => { const v = 1 - u, o = a.out || [0, 0], n = b.in || [0, 0], m = (p, q, c1, c2) => v * v * v * p + 3 * v * v * u * (p + c1) + 3 * v * u * u * (q + c2) + u * u * u * q; return { x: m(a.x, b.x, o[0], n[0]), y: m(a.y, b.y, o[1], n[1]) }; };
  function bounds(points) {
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9; points.forEach((p, i) => { const q = points[(i + 1) % points.length]; for (let k = 0; k <= 16; k++) { const c = cubic(p, q, k / 16); l = Math.min(l, c.x); r = Math.max(r, c.x); t = Math.min(t, c.y); b = Math.max(b, c.y); } });
    return { x: l, y: t, width: r - l, height: b - t };
  }
  // A new corner on the stretch after point i, at u of its length; the outline keeps its exact shape.
  function split(points, i, u) {
    const a = points[i], j = (i + 1) % points.length, b = points[j]; const out = points.map(p => ({ ...p }));
    if (!a.out && !b.in) { out.splice(i + 1, 0, cubic(a, b, u)); return out.map(pt); }
    const mix = (p, q) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], o = a.out || [0, 0], n = b.in || [0, 0], P0 = [a.x, a.y], P1 = [a.x + o[0], a.y + o[1]], P2 = [b.x + n[0], b.y + n[1]], P3 = [b.x, b.y];
    const A = mix(P0, P1), B = mix(P1, P2), C = mix(P2, P3), D = mix(A, B), E = mix(B, C), F = mix(D, E), rel = (p, q) => [p[0] - q[0], p[1] - q[1]];
    out[i].out = rel(A, P0); out[j].in = rel(C, P3); out.splice(i + 1, 0, { x: F[0], y: F[1], in: rel(D, F), out: rel(E, F) }); return out.map(pt);
  }

  // ---------------------------------------------------------------- time
  const lerp = (a, b, p) => a + (b - a) * p, pair = (a, b, p) => [lerp(a?.[0] || 0, b?.[0] || 0, p), lerp(a?.[1] || 0, b?.[1] || 0, p)];
  const between = (a, b, p) => a.map((q, i) => ({ x: lerp(q.x, b[i].x, p), y: lerp(q.y, b[i].y, p), in: pair(q.in, b[i].in, p), out: pair(q.out, b[i].out, p) }));
  function base(mask, t) {
    const k = mask.keys; if (!k?.length) return mask.points; if (t <= k[0].t) return k[0].points; const z = k[k.length - 1]; if (t >= z.t) return z.points;
    let i = 0; while (i < k.length - 2 && t >= k[i + 1].t) i++; const a = k[i], b = k[i + 1], p = clamp((t - a.t) / ((b.t - a.t) || 1)); if (a.points.length !== b.points.length) return a.points;
    return between(a.points, b.points, p * p * (3 - 2 * p));
  }
  function moveAt(mask, t) {
    const fr = mask.follow?.frames; if (!fr?.length) return null; if (t <= fr[0].t) return fr[0]; const z = fr[fr.length - 1]; if (t >= z.t) return z;
    let lo = 0, hi = fr.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (fr[m].t <= t) lo = m; else hi = m; } const a = fr[lo], b = fr[hi], p = clamp((t - a.t) / ((b.t - a.t) || 1)); return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), s: lerp(a.s, b.s, p) };
  }
  const scaled = (v, s) => v && [v[0] * s, v[1] * s];
  function pointsAt(mask, t) { const pts = base(mask, t), m = moveAt(mask, t); if (!m) return pts; const { cx, cy } = mask.follow; return pts.map(p => ({ x: cx + m.s * (p.x - cx) + m.x, y: cy + m.s * (p.y - cy) + m.y, in: scaled(p.in, m.s), out: scaled(p.out, m.s) })); }
  const keyAt = (mask, t) => (mask.keys || []).find(k => Math.abs(k.t - t) < SAME) || null;
  // Writes the outline as it should look at t: into the keyframe there (made when the mask is animated), under the tracked move.
  function setPoints(mask, t, points) {
    const m = moveAt(mask, t); let pts = points; if (m) { const { cx, cy } = mask.follow, s = m.s || 1; pts = points.map(p => ({ x: (p.x - m.x - cx) / s + cx, y: (p.y - m.y - cy) / s + cy, in: scaled(p.in, 1 / s), out: scaled(p.out, 1 / s) })); }
    pts = pts.map(pt); if (!mask.keys?.length) return { ...mask, points: pts };
    return { ...mask, points: pts, keys: [...mask.keys.filter(k => Math.abs(k.t - t) >= SAME), { t: r5(t), points: pts }].sort((a, b) => a.t - b.t) };
  }
  const startKeys = (mask, t) => mask.keys?.length ? mask : { ...mask, keys: [{ t: r5(t), points: clone(mask.points) }] };
  const stopKeys = (mask, t) => { const m = { ...mask, points: base(mask, t).map(pt) }; delete m.keys; return m; };
  function dropKey(mask, t) { const keys = (mask.keys || []).filter(k => Math.abs(k.t - t) >= SAME); if (keys.length) return { ...mask, keys }; return stopKeys(mask, t); }
  // The number of points is the same in every keyframe, so a point is added to or taken from all of them.
  const everywhere = (mask, change) => ({ ...mask, shape: 'path', points: change(mask.points), ...(mask.keys ? { keys: mask.keys.map(k => ({ ...k, points: change(k.points) })) } : {}) });
  const addPoint = (mask, i, u) => mask.points.length >= 80 ? mask : everywhere(mask, p => split(p, i, u));
  const removePoint = (mask, i) => mask.points.length <= 3 ? mask : everywhere(mask, p => p.filter((_, n) => n !== i));
  // Every time in a mask through fn (another speed, a reversed or re-cut file). Opposite order is put right.
  function mapTimes(masks, fn) {
    if (!masks) return masks; const list = l => l.map(k => ({ ...k, t: r5(fn(k.t)) })).sort((a, b) => a.t - b.t);
    return masks.map(m => ({ ...m, ...(m.keys ? { keys: list(m.keys) } : {}), ...(m.follow ? { follow: { ...m.follow, frames: list(m.follow.frames) } } : {}) }));
  }
  const still = (masks, t) => masks && masks.map(m => { const o = { ...m, points: pointsAt(m, t).map(pt) }; delete o.keys; delete o.follow; return o; });
  const moves = m => !!(m.keys?.length > 1 || m.follow);

  // ---------------------------------------------------------------- tracking
  // What the tracker found ({ frames: [{ t, x, y, width, height }], lostAt }, fractions of the picture) as a move of the mask.
  // pic is where the picture lies in the item's box. An earlier track stays in force before `from` and is carried on from there.
  function followFrom(mask, result, pic, from) {
    const good = (result?.frames || []).filter(q => result.lostAt == null || q.t <= result.lostAt); if (good.length < 2) return null;
    const box = q => ({ t: q.t, x: pic.x + (q.x + q.width / 2) * pic.w, y: pic.y + (q.y + q.height / 2) * pic.h, s: Math.sqrt(Math.max(1e-6, q.width * q.height)) }), all = good.map(box), soft = all.map((q, i) => { const n = all.slice(Math.max(0, i - 1), i + 2), m = k => n.reduce((s, v) => s + v[k], 0) / n.length; return i && i < all.length - 1 ? { t: q.t, x: m('x'), y: m('y'), s: m('s') } : q; });
    const r = soft[0], old = mask.follow, o = old ? moveAt(mask, from) : { x: 0, y: 0, s: 1 }, cx = old ? old.cx : r.x, cy = old ? old.cy : r.y;
    const frames = soft.map(q => { const s = clamp(q.s / r.s, .05, 20); return { t: r5(q.t), x: r5(r.x + s * (cx + o.x - r.x) + (q.x - r.x) - cx), y: r5(r.y + s * (cy + o.y - r.y) + (q.y - r.y) - cy), s: r5(o.s * s) }; });
    return { ...mask, follow: { cx: r5(cx), cy: r5(cy), frames: [...(old ? old.frames.filter(q => q.t < frames[0].t - SAME) : []), ...frames], ...(result.lostAt != null ? { lostAt: r5(result.lostAt) } : {}) } };
  }
  // Where a w by h picture lies in a box of the given shape (fractions of the box).
  function picture(aspect, boxAspect, fit, focusX = 50, focusY = 50) {
    if (!(aspect > 0) || !(boxAspect > 0)) return { x: 0, y: 0, w: 1, h: 1 }; const wide = aspect > boxAspect, k = fit === 'cover' ? (wide ? { w: aspect / boxAspect, h: 1 } : { w: 1, h: boxAspect / aspect }) : (wide ? { w: 1, h: boxAspect / aspect } : { w: aspect / boxAspect, h: 1 });
    return { x: (1 - k.w) * focusX / 100, y: (1 - k.h) * focusY / 100, ...k };
  }
  // The box to track: the mask's own bounds at t, in fractions of the picture. Null when it lies outside the picture.
  function region(mask, t, pic) {
    const b = bounds(pointsAt(mask, t)), x0 = clamp((b.x - pic.x) / pic.w), y0 = clamp((b.y - pic.y) / pic.h), x1 = clamp((b.x + b.width - pic.x) / pic.w), y1 = clamp((b.y + b.height - pic.y) / pic.h);
    return x1 - x0 > .01 && y1 - y0 > .01 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
  }

  // ---------------------------------------------------------------- drawing
  const path = (points, w, h) => shapeModel().outline({ type: 'path', points, closed: true }, w, h).d;
  // The inside of an SVG <mask> for a box of w by h pixels: white shows, black hides. Sizes follow the box, so the small
  // preview and a 4K export look the same.
  function draw(masks, w, h, t, id) {
    const min = Math.min(w, h), on = masks.filter(m => m.points?.length > 2), adds = on.filter(m => !m.invert), cuts = on.filter(m => m.invert); let out = `<rect width="${f(w)}" height="${f(h)}" fill="${adds.length ? '#000' : '#fff'}"/>`;
    [...adds, ...cuts].forEach((m, i) => {
      const ink = m.invert ? '#000' : '#fff', d = path(pointsAt(m, t), w, h), grow = (m.expansion || 0) / 100 * min / 2, blur = (m.feather || 0) / 100 * min * .12, q = `${id}-${i}`;
      const line = Math.abs(grow) > .05; let g;
      if (!line) g = `<path d="${d}" fill="${ink}"/>`;
      else if (grow > 0) g = `<path d="${d}" fill="${ink}" stroke="${ink}" stroke-width="${f(grow * 2)}" stroke-linejoin="round"/>`;
      // smaller: the edge is taken off in a mask of its own, so what lies around it is left alone
      else { out += `<mask id="${q}-c" maskUnits="userSpaceOnUse" x="${f(-w)}" y="${f(-h)}" width="${f(w * 3)}" height="${f(h * 3)}"><path d="${d}" fill="#fff" stroke="#000" stroke-width="${f(-grow * 2)}" stroke-linejoin="round"/></mask>`; g = `<path d="${d}" fill="${ink}" mask="url(#${q}-c)"/>`; }
      if (blur > .05) { const p = blur * 3 + 2; out += `<filter id="${q}-f" filterUnits="userSpaceOnUse" x="${f(-p)}" y="${f(-p)}" width="${f(w + p * 2)}" height="${f(h + p * 2)}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${f(blur)}"/></filter>`; g = `<g filter="url(#${q}-f)">${g}</g>`; }
      out += `<g opacity="${f((m.opacity ?? 100) / 100)}">${g}</g>`;
    });
    return out;
  }

  // The CSS filter of an effect on a box whose shorter side is `min` pixels. Pixelate is an SVG filter: its block in pixels comes back.
  function effectOf(fx, min) {
    const a = clamp((fx.amount ?? AMOUNT[fx.type]) / 100);
    switch (fx.type) { case 'blur': return { css: `blur(${f(Math.max(.2, a * min * .05))}px)` }; case 'pixelate': return { block: Math.max(2, Math.round((.008 + a * .09) * min)) }; case 'greyscale': return { css: `grayscale(${f(a)})` }; case 'darken': return { css: `brightness(${f(1 - a * .92)})` }; case 'brighten': return { css: `brightness(${f(1 + a * 1.2)})` }; default: return { css: `saturate(${f(1 + a * 2)})` }; }
  }

  // ---------------------------------------------------------------- what an assistant sends
  const has = (a, k) => a[k] !== undefined && a[k] !== null;
  // percent of the item's box; the outline it describes, or the old one with some of its numbers changed
  function outlineOf(a, shape, old, name = '') {
    if (has(a, 'points')) { if (!Array.isArray(a.points) || a.points.length < 3 || a.points.length > 80) fail(`${name}points: give 3 to 80 points, in percent.`); const P = shapeModel().point; return a.points.map(P).map(p => pt({ x: p.x / 100, y: p.y / 100, in: scaled(p.in, .01), out: scaled(p.out, .01) })); }
    const any = ['x', 'y', 'width', 'height'].some(k => has(a, k)); if (old && !any) return old;
    if (shape === 'path' && !old) fail('A path mask needs points: 3 or more, in percent.');
    const b = old ? bounds(old) : { x: .25, y: .25, width: .5, height: .5 }, x = has(a, 'x') ? num(a.x, -50, 150, name + 'x') / 100 : b.x + b.width / 2, y = has(a, 'y') ? num(a.y, -50, 150, name + 'y') / 100 : b.y + b.height / 2, w = has(a, 'width') ? num(a.width, 1, 200, name + 'width') / 100 : b.width, h = has(a, 'height') ? num(a.height, 1, 200, name + 'height') / 100 : b.height;
    if (!old || shape !== 'path') return preset(shape, x, y, w, h);
    const sx = w / (b.width || 1), sy = h / (b.height || 1), cx = b.x + b.width / 2, cy = b.y + b.height / 2; return old.map(p => pt({ x: x + (p.x - cx) * sx, y: y + (p.y - cy) * sy, in: p.in && [p.in[0] * sx, p.in[1] * sy], out: p.out && [p.out[0] * sx, p.out[1] * sy] }));
  }
  // toSource turns seconds from the item's start on the timeline into its source time.
  function set(mask, a, toSource) {
    const shape = a.shape || (has(a, 'points') ? 'path' : mask?.shape || 'ellipse'); if (!SHAPES.includes(shape)) fail('shape must be ellipse, rectangle or path.');
    const old = mask && (mask.shape === shape || shape === 'path') ? mask.points : null; let m = { ...(mask || make(a.id, shape, preset('ellipse', .5, .5, .5, .5))), shape };
    if (!mask || old === null || has(a, 'points') || ['x', 'y', 'width', 'height'].some(k => has(a, k))) { if (mask?.keys?.length && !has(a, 'keys')) fail('This mask is animated. Send keys to change where it is, or keys: [] to stop the animation first.'); const b = mask && !old ? bounds(mask.points) : null; m.points = b ? outlineOf({ x: (b.x + b.width / 2) * 100, y: (b.y + b.height / 2) * 100, width: b.width * 100, height: b.height * 100, ...Object.fromEntries(Object.entries(a).filter(([k, v]) => ['x', 'y', 'width', 'height', 'points'].includes(k) && v != null)) }, shape, null) : outlineOf(a, shape, old); }
    for (const k of ['feather', 'opacity', 'expansion']) if (has(a, k)) m[k] = num(a[k], ...LIMITS[k], k); if (has(a, 'invert')) m.invert = !!a.invert;
    if (a.effect === null || a.effect === 'none') delete m.effect; else if (a.effect !== undefined) { if (!EFFECTS.includes(a.effect)) fail('effect must be one of: none, ' + EFFECTS.join(', ') + '.'); m.effect = { type: a.effect, amount: has(a, 'effect_amount') ? num(a.effect_amount, 1, 100, 'effect_amount') : m.effect?.type === a.effect ? m.effect.amount : AMOUNT[a.effect] }; }
    else if (has(a, 'effect_amount')) { if (!m.effect) fail('effect_amount needs an effect.'); m.effect = { ...m.effect, amount: num(a.effect_amount, 1, 100, 'effect_amount') }; }
    if (has(a, 'keys')) {
      if (!Array.isArray(a.keys) || a.keys.length > 120) fail('keys must be a list of up to 120 moments.'); delete m.keys;
      if (a.keys.length) { let last = m.points; const keys = a.keys.slice().sort((p, q) => p.time - q.time).map((k, i) => { last = outlineOf(k, m.shape, last, `keys[${i}].`); return { t: r5(toSource(num(k.time, 0, 14400, `keys[${i}].time`))), points: last }; }); if (keys.some(k => k.points.length !== keys[0].points.length)) fail('Every key must have the same number of points.'); m.keys = keys; m.points = keys[0].points; }
    }
    return m;
  }
  const r1 = n => Math.round(n * 10) / 10;
  const describe = m => { const b = bounds(m.points); return { mask_id: m.id, shape: m.shape, x: r1((b.x + b.width / 2) * 100), y: r1((b.y + b.height / 2) * 100), width: r1(b.width * 100), height: r1(b.height * 100), ...(m.shape === 'path' ? { points: m.points.length } : {}), feather: m.feather || 0, opacity: m.opacity ?? 100, expansion: m.expansion || 0, invert: !!m.invert, ...(m.effect ? { effect: m.effect.type, effect_amount: m.effect.amount } : {}), ...(m.keys?.length ? { keys: m.keys.length } : {}), ...(m.follow ? { follows: true } : {}) }; };

  const api = { EFFECTS, AMOUNT, effectOf, SHAPES, MAX, LIMITS, preset, make, bounds, split, cubic, base, moveAt, pointsAt, keyAt, setPoints, startKeys, stopKeys, dropKey, addPoint, removePoint, mapTimes, still, moves, followFrom, picture, region, draw, set, describe };
  root.maskModelV23 = api; if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
