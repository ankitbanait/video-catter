/* 0.22: custom shapes. Pure rules shared by the editor, the export window and the assistant tools: the outline of each
   shape as an SVG path, gradients, the checks on what an assistant sends, and the look at a moment in time.
   A shape is a v11 element (engines/titles-v11.js) with templateId 's22-…' and a `shape22` record:
   { type, sides, inner, radius, points, closed, a, b, fill, stroke, shadow, rotation, motion, motionS }
   Points are fractions of the element's box, so moving or resizing the element moves the shape. Pure: no DOM. */
(root => {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), f = n => String(Math.round(n * 100) / 100), clone = x => JSON.parse(JSON.stringify(x));
  const TYPES = ['rectangle', 'ellipse', 'triangle', 'polygon', 'star', 'line', 'arrow', 'path'], MOTIONS = ['none', 'fade', 'pop', 'wipe', 'draw'], DASHES = ['solid', 'dash', 'dot'], PAINTS = ['none', 'solid', 'linear', 'radial'];
  const HEX = /^#[0-9a-f]{6}$/i, OPEN = s => s.type === 'line' || s.type === 'arrow' || (s.type === 'path' && s.closed === false);
  const fail = m => { throw Object.assign(Error(m), { plain: true }); };
  const num = (v, lo, hi, name) => { const n = Number(v); if (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(n) || n < lo || n > hi) fail(`${name} must be a number from ${lo} to ${hi}.`); return n; };
  const one = (v, list, name) => list.includes(v) ? v : fail(`${name} must be one of: ${list.join(', ')}.`);

  // ---------------------------------------------------------------- outline
  // A polygon with its corners rounded by r pixels (never more than half of the shorter side next to the corner).
  function rounded(pts, r) {
    const n = pts.length; if (!(r > .01)) return 'M' + pts.map(p => f(p[0]) + ' ' + f(p[1])).join(' L') + ' Z';
    let d = '';
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, k = Math.min(r, la / 2, lb / 2);
      const s = [p[0] + (a[0] - p[0]) * k / la, p[1] + (a[1] - p[1]) * k / la], e = [p[0] + (b[0] - p[0]) * k / lb, p[1] + (b[1] - p[1]) * k / lb];
      d += (i ? ' L' : 'M') + f(s[0]) + ' ' + f(s[1]) + ' Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f(e[0]) + ' ' + f(e[1]);
    }
    return d + ' Z';
  }
  // Corners of a regular polygon or star, stretched to touch every side of the box.
  function ring(count, inner) {
    const raw = [], total = inner ? count * 2 : count;
    for (let i = 0; i < total; i++) { const a = -Math.PI / 2 + Math.PI * 2 * i / total, k = inner && i % 2 ? inner : 1; raw.push([Math.cos(a) * k, Math.sin(a) * k]); }
    const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return raw.map(([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)]);
  }
  // The drawn outline for a box of w by h pixels; s is the outline width, kept inside the box. Returns { d, head }.
  function outline(shape, w, h, s = 0) {
    if (shape.morph) return { d: morph(shape.morph.a, shape.morph.b, shape.morph.p, w, h, s) };
    const i = OPEN(shape) || shape.type === 'path' ? 0 : Math.min(s / 2, w / 2 - .1, h / 2 - .1), W = w - 2 * i, H = h - 2 * i, at = ([x, y]) => [i + x * W, i + y * H], r = clamp((+shape.radius || 0) / 100) * Math.min(W, H) / 2;
    switch (shape.type) {
      case 'rectangle': {
        if (r < .01) return { d: `M${f(i)} ${f(i)} H${f(i + W)} V${f(i + H)} H${f(i)} Z` };
        const x0 = i, y0 = i, x1 = i + W, y1 = i + H, arc = (x, y) => ` A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
        return { d: `M${f(x0 + r)} ${f(y0)} H${f(x1 - r)}${arc(x1, y0 + r)} V${f(y1 - r)}${arc(x1 - r, y1)} H${f(x0 + r)}${arc(x0, y1 - r)} V${f(y0 + r)}${arc(x0 + r, y0)} Z` };
      }
      case 'ellipse': { const rx = W / 2, ry = H / 2, cx = w / 2, cy = h / 2; return { d: `M${f(cx)} ${f(cy - ry)} A${f(rx)} ${f(ry)} 0 0 1 ${f(cx)} ${f(cy + ry)} A${f(rx)} ${f(ry)} 0 0 1 ${f(cx)} ${f(cy - ry)} Z` }; }
      case 'triangle': return { d: rounded([[.5, 0], [1, 1], [0, 1]].map(at), r) };
      case 'polygon': return { d: rounded(ring(Math.round(clamp(+shape.sides || 6, 3, 12))).map(at), r) };
      case 'star': return { d: rounded(ring(Math.round(clamp(+shape.sides || 5, 3, 12)), clamp((shape.inner ?? 45) / 100, .1, .95)).map(at), r) };
      case 'line': { const a = shape.a || [0, .5], b = shape.b || [1, .5]; return { d: `M${f(a[0] * w)} ${f(a[1] * h)} L${f(b[0] * w)} ${f(b[1] * h)}` }; }
      case 'arrow': {
        const a = shape.a || [0, .5], b = shape.b || [1, .5], x0 = a[0] * w, y0 = a[1] * h, x1 = b[0] * w, y1 = b[1] * h, L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, size = Math.min(L * .5, Math.max(s * 4, 8)), half = size * .5;
        const bx = x1 - ux * size, by = y1 - uy * size; // the line stops inside the head, so its end never shows past the tip
        return { d: `M${f(x0)} ${f(y0)} L${f(x1 - ux * size * .8)} ${f(y1 - uy * size * .8)}`, head: `M${f(x1)} ${f(y1)} L${f(bx - uy * half)} ${f(by + ux * half)} L${f(bx + uy * half)} ${f(by - ux * half)} Z` };
      }
      default: return { d: freeform(shape.points || [], shape.closed !== false, w, h) };
    }
  }
  // The pen's outline: [{ x, y, in: [dx, dy], out: [dx, dy] }], handles relative to their corner, all fractions of the box.
  function freeform(points, closed, w, h) {
    if (points.length < 2) return ''; const X = p => p[0] * w, Y = p => p[1] * h;
    let d = `M${f(points[0].x * w)} ${f(points[0].y * h)}`;
    const to = (a, b) => { const o = a.out || [0, 0], n = b.in || [0, 0]; d += o[0] || o[1] || n[0] || n[1] ? ` C${f(X([a.x + o[0]]))} ${f(Y([0, a.y + o[1]]))} ${f(X([b.x + n[0]]))} ${f(Y([0, b.y + n[1]]))} ${f(b.x * w)} ${f(b.y * h)}` : ` L${f(b.x * w)} ${f(b.y * h)}`; };
    for (let i = 1; i < points.length; i++) to(points[i - 1], points[i]);
    if (closed) { to(points[points.length - 1], points[0]); d += ' Z'; }
    return d;
  }
  // Points drawn in percent of the frame become a box and fractions of it. Curves are followed, so they stay inside.
  function fit(points, closed, pad = 0) {
    if (!Array.isArray(points) || points.length < 2) fail('A drawn shape needs at least 2 points.');
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9; const see = (x, y) => { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }, n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p = points[i], q = points[(i + 1) % n], o = p.out || [0, 0], m = q.in || [0, 0];
      for (let k = 0; k <= 24; k++) { const u = k / 24, v = 1 - u, mix = (a, c1, c2, d) => v * v * v * a + 3 * v * v * u * c1 + 3 * v * u * u * c2 + u * u * u * d; see(mix(p.x, p.x + o[0], q.x + m[0], q.x), mix(p.y, p.y + o[1], q.y + m[1], q.y)); }
    }
    l -= pad; t -= pad; r += pad; b += pad; const W = Math.max(1, r - l), H = Math.max(1, b - t), k4 = v => Math.round(v * 1e4) / 1e4;
    return { x: (l + r) / 2, y: (t + b) / 2, width: W, h: H, points: points.map(p => ({ x: k4((p.x - ((l + r) / 2 - W / 2)) / W), y: k4((p.y - ((t + b) / 2 - H / 2)) / H), ...(p.in && (p.in[0] || p.in[1]) ? { in: [k4(p.in[0] / W), k4(p.in[1] / H)] } : {}), ...(p.out && (p.out[0] || p.out[1]) ? { out: [k4(p.out[0] / W), k4(p.out[1] / H)] } : {}) })) };
  }

  // ---------------------------------------------------------------- paint
  // Where a linear gradient starts and ends on a box, as CSS does it: 0 goes up, 90 to the right, the corners get the end colours.
  function vector(angle, w, h) { const a = (+angle || 0) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), L = Math.abs(w * dx) + Math.abs(h * dy); return { x1: w / 2 - dx * L / 2, y1: h / 2 - dy * L / 2, x2: w / 2 + dx * L / 2, y2: h / 2 + dy * L / 2 }; }
  const reach = (shape, w, h) => shape.type === 'ellipse' ? Math.max(w, h) / 2 : Math.hypot(w, h) / 2;
  const stops = paint => (paint?.colors || []).map((c, i, all) => ({ color: c.color, opacity: c.opacity ?? 100, at: c.at ?? (all.length > 1 ? i / (all.length - 1) * 100 : 0) })).sort((a, b) => a.at - b.at);
  const solid = (color, opacity = 100) => ({ type: 'solid', colors: [{ color, opacity }] });

  // What an assistant or the panel sends, checked. A colour is '#rrggbb' or { color, opacity, at }.
  function paint(v, name) {
    if (v === 'none' || v === null || v === false) return { type: 'none', colors: [] };
    if (typeof v === 'string') { if (!HEX.test(v)) fail(`${name} must be "none", a colour like #2f8cff, or { type, angle, colors }.`); return solid(v.toLowerCase()); }
    if (typeof v !== 'object' || Array.isArray(v)) fail(`${name} must be "none", a colour like #2f8cff, or { type, angle, colors }.`);
    const list = Array.isArray(v.colors) ? v.colors : v.color ? [{ color: v.color, opacity: v.opacity }] : [], type = one(v.type || (list.length > 1 ? 'linear' : 'solid'), PAINTS, name + ' type'); if (type === 'none') return { type, colors: [] };
    const colors = list.map((c, i) => { const x = typeof c === 'string' ? { color: c } : c || {}; if (!HEX.test(x.color || '')) fail(`${name} colour ${i + 1} must look like #2f8cff.`); return { color: x.color.toLowerCase(), opacity: x.opacity == null ? 100 : num(x.opacity, 0, 100, `${name} colour ${i + 1} opacity`), ...(x.at != null ? { at: num(x.at, 0, 100, `${name} colour ${i + 1} at`) } : {}) }; });
    if (type === 'solid') { if (!colors.length) fail(`${name} needs a colour.`); return { type, colors: [colors[0]] }; }
    if (colors.length < 2 || colors.length > 5) fail(`${name}: a gradient takes 2 to 5 colours.`);
    return { type, ...(type === 'linear' ? { angle: v.angle == null ? 90 : num(v.angle, 0, 360, name + ' angle') } : {}), colors };
  }
  function point(p, i) { const x = Array.isArray(p) ? { x: p[0], y: p[1] } : p || {}, pair = (v, n) => { if (v == null) return; if (!Array.isArray(v) || v.length !== 2) fail(`points[${i}].${n} must be two numbers.`); return [num(v[0], -200, 200, `points[${i}].${n}`), num(v[1], -200, 200, `points[${i}].${n}`)]; }, o = { x: num(x.x, -50, 150, `points[${i}].x`), y: num(x.y, -50, 150, `points[${i}].y`) }, a = pair(x.in, 'in'), b = pair(x.out, 'out'); if (a) o.in = a; if (b) o.out = b; return o; }

  const PRESETS = [
    ['s22-rect', 'Rectangle', 'rectangle', 34, 24, { fill: solid('#2b4bd3') }],
    ['s22-round', 'Rounded panel', 'rectangle', 36, 24, { radius: 36, fill: { type: 'linear', angle: 135, colors: [{ color: '#2b4bd3', opacity: 100 }, { color: '#f72f8e', opacity: 100 }] } }],
    ['s22-circle', 'Circle', 'ellipse', 18, 32, { fill: solid('#f72f8e') }],
    ['s22-glow', 'Soft glow', 'ellipse', 34, 60, { fill: { type: 'radial', colors: [{ color: '#ffe14d', opacity: 90 }, { color: '#ffe14d', opacity: 0 }] } }],
    ['s22-ring', 'Ring', 'ellipse', 18, 32, { fill: { type: 'none', colors: [] }, stroke: { ...solid('#ffffff'), width: 10 }, motion: 'draw' }],
    ['s22-triangle', 'Triangle', 'triangle', 20, 32, { radius: 10, fill: solid('#ffc233') }],
    ['s22-polygon', 'Hexagon', 'polygon', 20, 32, { sides: 6, radius: 8, fill: { type: 'linear', angle: 180, colors: [{ color: '#31c48d', opacity: 100 }, { color: '#0e7490', opacity: 100 }] } }],
    ['s22-star', 'Star', 'star', 20, 34, { sides: 5, inner: 45, radius: 12, fill: solid('#ffe14d') }],
    ['s22-line', 'Straight line', 'line', 40, 4, { stroke: { ...solid('#ffffff'), width: 6 }, motion: 'draw' }],
    ['s22-arrow', 'Straight arrow', 'arrow', 34, 6, { stroke: { ...solid('#ffffff'), width: 8 }, motion: 'draw' }],
    ['s22-fade', 'Lower shade', 'rectangle', 100, 50, { y: 75, fill: { type: 'linear', angle: 180, colors: [{ color: '#000000', opacity: 0 }, { color: '#000000', opacity: 80 }] } }],
    ['s22-back', 'Gradient background', 'rectangle', 100, 100, { fill: { type: 'linear', angle: 135, colors: [{ color: '#12153a', opacity: 100 }, { color: '#2b4bd3', opacity: 100 }, { color: '#f72f8e', opacity: 100 }] } }],
    ['s22-path', 'Drawn shape', 'path', 30, 30, { hidden: true, points: [{ x: .5, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], closed: true, fill: solid('#f72f8e') }]
  ];
  const base = type => ({ type, fill: OPEN({ type }) ? { type: 'none', colors: [] } : solid('#2b4bd3'), stroke: { ...(OPEN({ type }) ? solid('#ffffff') : { type: 'none', colors: [] }), width: 6, dash: 'solid' }, shadow: null, rotation: 0, motion: 'fade', motionS: .5, ...(type === 'polygon' ? { sides: 6 } : type === 'star' ? { sides: 5, inner: 45 } : {}) });
  function fromPreset(id) { const p = PRESETS.find(x => x[0] === id); if (!p) return null; const { y, hidden, ...more } = clone(p[5]), b = base(p[2]); return { ...b, ...more, stroke: { ...b.stroke, ...(more.stroke || {}) } }; }

  // Changes in an assistant's words onto a shape22 record (in place).
  const KEYS = ['fill', 'outline', 'corner_radius', 'sides', 'star_depth', 'shadow', 'rotation', 'motion', 'motion_s'];
  function set(s, a) {
    const has = k => a[k] !== undefined;
    if (has('fill')) { if (OPEN(s) && a.fill !== 'none' && s.type !== 'path') fail('A ' + s.type + ' has no fill; colour it with outline.'); s.fill = paint(a.fill, 'fill'); }
    if (has('outline')) {
      const v = a.outline; if (v === 'none' || v === false || v === null) { if (OPEN(s)) fail('A ' + s.type + ' is drawn by its outline, so it needs one.'); s.stroke = { type: 'none', colors: [], width: s.stroke?.width || 6, dash: s.stroke?.dash || 'solid' }; }
      else { const o = typeof v === 'object' ? v : { color: v }, keep = s.stroke || {}, given = typeof v === 'string' || o.color || o.colors || o.type; const p = given ? paint(typeof v === 'string' ? v : { type: o.type, angle: o.angle, colors: o.colors, color: o.color, opacity: o.opacity }, 'outline') : keep.type && keep.type !== 'none' ? { type: keep.type, colors: keep.colors, ...(keep.angle != null ? { angle: keep.angle } : {}) } : solid('#ffffff');
        s.stroke = { ...p, width: o.width != null ? num(o.width, .5, 100, 'outline width') : keep.width || 6, dash: o.dash != null ? one(o.dash, DASHES, 'outline dash') : keep.dash || 'solid' }; }
    }
    if (has('corner_radius')) s.radius = num(a.corner_radius, 0, 100, 'corner_radius');
    if (has('sides')) { if (!['polygon', 'star'].includes(s.type)) fail('sides is for a polygon or a star.'); s.sides = Math.round(num(a.sides, 3, 12, 'sides')); }
    if (has('star_depth')) { if (s.type !== 'star') fail('star_depth is for a star.'); s.inner = num(a.star_depth, 10, 95, 'star_depth'); }
    if (has('shadow')) { const v = a.shadow; if (!v) s.shadow = null; else { const o = v === true ? {} : v; if (o.color != null && !HEX.test(o.color)) fail('shadow color must look like #000000.'); s.shadow = { color: (o.color || '#000000').toLowerCase(), opacity: o.opacity == null ? 45 : num(o.opacity, 0, 100, 'shadow opacity'), blur: o.blur == null ? 24 : num(o.blur, 0, 100, 'shadow blur'), x: o.x == null ? 0 : num(o.x, -100, 100, 'shadow x'), y: o.y == null ? 8 : num(o.y, -100, 100, 'shadow y') }; } }
    if (has('rotation')) s.rotation = num(a.rotation, -360, 360, 'rotation');
    if (has('motion')) s.motion = one(a.motion, MOTIONS, 'motion');
    if (has('motion_s')) s.motionS = num(a.motion_s, .1, 10, 'motion_s');
    if (s.fill.type === 'none' && s.stroke.type === 'none') fail('The shape would be invisible: give it a fill or an outline.');
    return s;
  }

  // ---------------------------------------------------------------- changes over time (0.24)
  // shape22.keys = [{ t, ease, ...what is different from the key before }], t in seconds on screen from the start of the shape. The shape
  // starts as it is and arrives at each key at its time. dx, dy are percent of the frame from the shape's own place and kw, kh times its own
  // size, so dragging or resizing the shape takes the whole movement along.
  const CARRY = ['type', 'points', 'closed', 'sides', 'inner', 'radius', 'fill', 'stroke', 'shadow', 'rotation', 'dx', 'dy', 'kw', 'kh', 'opacity'], EASES = ['smooth', 'linear', 'hold'], MAX_KEYS = 60;
  const NONE = { type: 'none', colors: [] }, mix = (a, b, p) => a + (b - a) * p, r4 = v => Math.round(v * 1e4) / 1e4;
  function looks(s) {
    const start = { dx: 0, dy: 0, kw: 1, kh: 1, opacity: 100 }; for (const k of CARRY) if (s[k] !== undefined) start[k] = s[k];
    const list = [{ t: 0, look: start }]; for (const k of s.keys || []) { const look = { ...list[list.length - 1].look }; for (const n of CARRY) if (k[n] !== undefined) look[n] = k[n]; list.push({ t: k.t, ease: k.ease, look }); }
    return list;
  }
  const hexMix = (a, b, p) => '#' + [1, 3, 5].map(i => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), p)).toString(16).padStart(2, '0')).join('');
  function mixPaint(a, b, p) {
    a = a || NONE; b = b || NONE; if (a.type === 'none' && b.type === 'none') return a; const clear = x => ({ ...x, colors: stops(x).map(c => ({ ...c, opacity: 0 })) }); if (a.type === 'none') a = clear(b); else if (b.type === 'none') b = clear(a);
    const A = stops(a), B = stops(b); if (a.type === 'solid' && b.type === 'solid') return { type: 'solid', colors: [{ color: hexMix(A[0].color, B[0].color, p), opacity: mix(A[0].opacity, B[0].opacity, p) }] };
    if (a.type !== b.type && a.type !== 'solid' && b.type !== 'solid') return p < .5 ? a : b; // a linear and a radial gradient have nothing in between
    const read = (l, at) => { let i = l.findIndex(c => c.at >= at); if (i < 0) return l[l.length - 1]; if (!i) return l[0]; const x = l[i - 1], y = l[i], q = y.at > x.at ? (at - x.at) / (y.at - x.at) : 1; return { color: hexMix(x.color, y.color, q), opacity: mix(x.opacity, y.opacity, q) }; };
    const solidA = a.type === 'solid', solidB = b.type === 'solid', same = !solidA && !solidB && A.length === B.length, type = solidA ? b.type : a.type;
    const colors = same ? A.map((c, i) => ({ color: hexMix(c.color, B[i].color, p), opacity: mix(c.opacity, B[i].opacity, p), at: mix(c.at, B[i].at, p) })) : [...new Set([...(solidA ? [] : A), ...(solidB ? [] : B)].map(c => c.at))].sort((x, y) => x - y).map(at => { const x = read(A, at), y = read(B, at); return { color: hexMix(x.color, y.color, p), opacity: mix(x.opacity, y.opacity, p), at }; });
    return { type, ...(type === 'linear' ? { angle: mix(a.angle ?? b.angle ?? 90, b.angle ?? a.angle ?? 90, p) } : {}), colors };
  }
  const geometry = l => ({ type: l.type, points: l.points, closed: l.closed, sides: l.sides, inner: l.inner, radius: l.radius });
  function between(a, b, p) {
    const n = (k, d) => mix(a[k] ?? d, b[k] ?? d, p), out = { ...a, dx: n('dx', 0), dy: n('dy', 0), kw: n('kw', 1), kh: n('kh', 1), opacity: n('opacity', 100), rotation: n('rotation', 0), radius: n('radius', 0), inner: n('inner', 45), fill: mixPaint(a.fill, b.fill, p) };
    const s = a.stroke || { ...NONE, width: 0 }, z = b.stroke || { ...NONE, width: 0 }; out.stroke = { ...mixPaint(s, z, p), width: mix(s.type === 'none' ? z.width : s.width, z.type === 'none' ? s.width : z.width, p), dash: (p < .5 ? s : z).dash || 'solid' };
    if (a.shadow || b.shadow) { const x = a.shadow || { ...b.shadow, opacity: 0 }, y = b.shadow || { ...a.shadow, opacity: 0 }; out.shadow = { color: hexMix(x.color, y.color, p), opacity: mix(x.opacity, y.opacity, p), blur: mix(x.blur, y.blur, p), x: mix(x.x, y.x, p), y: mix(x.y, y.y, p) }; }
    const pa = a.points || [], pb = b.points || [], count = l => Math.round(l.sides || (l.type === 'star' ? 5 : 6));
    if (OPEN(a) !== OPEN(b)) return p < .5 ? out : { ...out, ...geometry(b) };
    if (a.type === b.type && (a.type === 'path' ? pa.length === pb.length : !['polygon', 'star'].includes(a.type) || count(a) === count(b))) { if (a.type === 'path' && pa !== pb) { const h = (x, y, k) => [0, 1].map(i => mix(x[k]?.[i] || 0, y[k]?.[i] || 0, p)); out.points = pa.map((x, i) => ({ x: mix(x.x, pb[i].x, p), y: mix(x.y, pb[i].y, p), in: h(x, pb[i], 'in'), out: h(x, pb[i], 'out') })); } return out; }
    out.morph = { a: geometry(a), b: geometry(b), p }; return out;
  }
  // The whole look `t` seconds after the shape appears. Without keys, the shape itself.
  function at(s, t) {
    if (!s.keys?.length) return s; const list = looks(s); let i = 0; while (i < list.length - 1 && list[i + 1].t <= t + 1e-6) i++; const a = list[i], b = list[i + 1]; if (!b || b.ease === 'hold') return a.look;
    const q = clamp((t - a.t) / Math.max(1e-6, b.t - a.t)); return q <= 0 ? a.look : between(a.look, b.look, b.ease === 'linear' ? q : q * q * (3 - 2 * q));
  }
  // One outline turning into another: both are walked at the same pace from the points that lie closest, keeping every corner of either.
  function walk(d, closed) {
    const pts = [], tok = d.match(/[MLHVQCAZ]|-?[\d.]+(?:e-?\d+)?/g) || []; let i = 0, x = 0, y = 0, c = ''; const n = () => +tok[i++], to = (a, b) => { if (!pts.length || Math.hypot(a - x, b - y) > .01) pts.push([a, b]); x = a; y = b; };
    while (i < tok.length) { if (/[A-Z]/.test(tok[i])) c = tok[i++]; if (c === 'Z') continue; if (c === 'M' || c === 'L') to(n(), n()); else if (c === 'H') to(n(), y); else if (c === 'V') to(x, n());
      else if (c === 'Q' || c === 'C') { const x0 = x, y0 = y, k = c === 'Q' ? 2 : 3, p = Array.from({ length: k }, () => [n(), n()]); for (let j = 1; j <= 24; j++) { const u = j / 24, v = 1 - u, f2 = a => k === 2 ? v * v * [x0, y0][a] + 2 * v * u * p[0][a] + u * u * p[1][a] : v * v * v * [x0, y0][a] + 3 * v * v * u * p[0][a] + 3 * v * u * u * p[1][a] + u * u * u * p[2][a]; to(f2(0), f2(1)); } }
      else if (c === 'A') { const x0 = x, y0 = y; let rx = n(), ry = n(); n(); n(); n(); const x1 = n(), y1 = n(), hx = (x0 - x1) / 2, hy = (y0 - y1) / 2, l = hx * hx / (rx * rx) + hy * hy / (ry * ry), up = Math.sqrt(Math.max(1, l)); rx *= up; ry *= up; const q = Math.sqrt(Math.max(0, (1 - Math.min(1, l)) / Math.max(1e-9, Math.min(1, l)))), ox = q * rx * hy / ry, oy = -q * ry * hx / rx, cx = ox + (x0 + x1) / 2, cy = oy + (y0 + y1) / 2, a0 = Math.atan2((hy - oy) / ry, (hx - ox) / rx); let a1 = Math.atan2((-hy - oy) / ry, (-hx - ox) / rx); while (a1 <= a0 + 1e-6) a1 += Math.PI * 2; for (let j = 1; j <= 48; j++) { const g = a0 + (a1 - a0) * j / 48; to(j === 48 ? x1 : cx + rx * Math.cos(g), j === 48 ? y1 : cy + ry * Math.sin(g)); } }
      else break; }
    if (closed && pts.length > 1 && Math.hypot(pts[0][0] - x, pts[0][1] - y) < .02) pts.pop(); return pts;
  }
  function track(pts, closed) {
    const loop = closed ? [...pts, pts[0]] : pts, len = [0]; for (let i = 1; i < loop.length; i++) len.push(len[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1])); const L = len[len.length - 1] || 1, corners = [], n = pts.length;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > .3) corners.push(len[i] / L); }
    return { corners, at: u => { const v = (closed ? ((u % 1) + 1) % 1 : clamp(u)) * L; let lo = 0, hi = len.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; if (len[m] <= v) lo = m; else hi = m; } const q = (v - len[lo]) / Math.max(1e-9, len[hi] - len[lo]); return [mix(loop[lo][0], loop[hi][0], q), mix(loop[lo][1], loop[hi][1], q)]; } };
  }
  function morph(a, b, p, w, h, s) {
    const closed = !OPEN(a), A = walk(outline(a, w, h, s).d, closed), area = l => l.reduce((v, q, i) => { const z = l[(i + 1) % l.length]; return v + q[0] * z[1] - z[0] * q[1]; }, 0); let B = walk(outline(b, w, h, s).d, closed); if (A.length < 2 || B.length < 2) return outline(p < .5 ? a : b, w, h, s).d;
    if (closed ? area(A) * area(B) < 0 : Math.hypot(A[0][0] - B[0][0], A[0][1] - B[0][1]) > Math.hypot(A[0][0] - B[B.length - 1][0], A[0][1] - B[B.length - 1][1])) B = B.slice().reverse();
    const X = track(A, closed), Y = track(B, closed), N = 72; let shift = 0; if (closed) { const x = Array.from({ length: N }, (_, i) => X.at(i / N)), y = Array.from({ length: N }, (_, i) => Y.at(i / N)); let best = 1e18; for (let k = 0; k < N; k++) { let d = 0; for (let i = 0; i < N; i++) { const q = y[(i + k) % N]; d += (x[i][0] - q[0]) ** 2 + (x[i][1] - q[1]) ** 2; } if (d < best - 1e-6) { best = d; shift = k / N; } } }
    const us = [...new Set([...Array.from({ length: closed ? 240 : 241 }, (_, i) => i / 240), ...X.corners, ...Y.corners.map(u => closed ? ((u - shift) % 1 + 1) % 1 : u)].map(r4))].sort((x, y) => x - y);
    return 'M' + us.map(u => { const x = X.at(u), y = Y.at(u + shift); return f(mix(x[0], y[0], p)) + ' ' + f(mix(x[1], y[1], p)); }).join(' L') + (closed ? ' Z' : '');
  }
  // Keys in an assistant's words ({ time, ease, type, points, x, y, width, height, opacity, fill, outline, … }) for the shape of element e.
  function setKeys(e, list) {
    const s = e.shape22; if (!Array.isArray(list)) fail('keys must be a list.'); if (list.length > MAX_KEYS) fail(`A shape takes ${MAX_KEYS} keys at most.`); const own = { ...s }; delete own.keys; const out = [];
    for (const [i, a] of list.map(x => x || {}).sort((x, y) => (+x.time || 0) - (+y.time || 0)).entries()) {
      const k = { t: r4(num(a.time, 0, 14400, `keys[${i}].time`)) }; if (out.length && k.t - out[out.length - 1].t < .02) fail(`keys: two keys at ${k.t} s.`); if (a.ease !== undefined && one(a.ease, EASES, 'ease') !== 'smooth') k.ease = a.ease;
      const ls = looks({ ...own, keys: out }), now = clone(ls[ls.length - 1].look); now.fill = now.fill || NONE; now.stroke = now.stroke || { ...NONE, width: 6, dash: 'solid' };
      if (a.type !== undefined && a.type !== now.type) { if (OPEN({ type: a.type }) || OPEN(now) || !TYPES.includes(a.type)) fail('A key can change the type between rectangle, ellipse, triangle, polygon, star and path.'); if (a.type === 'path' && !a.points) fail('A key of type path needs points.'); k.type = now.type = a.type; if (a.type === 'polygon' || a.type === 'star') { k.sides = now.sides = now.sides && a.type !== 'star' ? now.sides : a.type === 'star' ? 5 : 6; } }
      if (a.points !== undefined) { if (now.type !== 'path') fail('points are for type path.'); const g = fit(a.points.map(point), !OPEN(now)); Object.assign(k, { points: g.points, dx: r4(g.x - e.x), dy: r4(g.y - e.y), kw: r4(g.width / e.width), kh: r4(g.h / e.h) }); if (now.closed === undefined || k.type) k.closed = true; if (a.rotation === undefined && now.rotation) k.rotation = now.rotation = 0; /* the points are where it should be */ }
      const given = {}; for (const n of KEYS) if (n !== 'motion' && n !== 'motion_s' && a[n] !== undefined) given[n] = a[n]; set(now, given); for (const [word, field] of [['fill', 'fill'], ['outline', 'stroke'], ['corner_radius', 'radius'], ['sides', 'sides'], ['star_depth', 'inner'], ['shadow', 'shadow'], ['rotation', 'rotation']]) if (given[word] !== undefined) k[field] = now[field];
      if (a.x !== undefined) k.dx = r4(num(a.x, -100, 200, 'x') - e.x); if (a.y !== undefined) k.dy = r4(num(a.y, -100, 200, 'y') - e.y); if (a.width !== undefined) k.kw = r4(num(a.width, 0, 300, 'width') / e.width); if (a.height !== undefined) k.kh = r4(num(a.height, 0, 300, 'height') / e.h); if (a.opacity !== undefined) k.opacity = num(a.opacity, 0, 100, 'opacity');
      out.push(k);
    }
    if (out.length) s.keys = out; else delete s.keys; return s;
  }

  // ---------------------------------------------------------------- time
  const inOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, outCubic = t => 1 - Math.pow(1 - t, 3), back = t => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  // The state of a shape `t` seconds (on screen) after it appears, with `left` seconds to go.
  function look(s, t, left, animateOut = true) {
    const len = Math.max(.05, s.motionS || .5), p = s.motion === 'none' ? 1 : clamp(t / len), out = animateOut === false || s.motion === 'none' ? 1 : inOut(clamp(left / Math.min(.4, Math.max(.05, (t + left) * .25))));
    const r = { opacity: out, scale: 1, wipe: 1, draw: 1, fill: 1 };
    if (s.motion === 'fade') r.opacity *= outCubic(p);
    else if (s.motion === 'pop') { r.scale = .5 + .5 * back(p); r.opacity *= clamp(p * 3); }
    else if (s.motion === 'wipe') r.wipe = inOut(p);
    else if (s.motion === 'draw') { const line = s.stroke?.type !== 'none'; r.draw = inOut(line ? clamp(p / (s.fill?.type !== 'none' ? .75 : 1)) : 1); r.fill = line ? clamp((p - .6) / .4) : outCubic(p); }
    return r;
  }
  const describe = e => { const s = e.shape22, p = x => x.type === 'none' ? 'none' : x.type === 'solid' ? x.colors[0].color : { type: x.type, ...(x.angle != null ? { angle: x.angle } : {}), colors: x.colors.map(c => c.color) }; return { shape: s.type, x: e.x, y: e.y, width: e.width, height: e.h, fill: p(s.fill), ...(s.stroke.type !== 'none' ? { outline: p(s.stroke), outline_width: s.stroke.width } : {}), motion: s.motion, ...(s.keys?.length ? { keys: s.keys.map(k => ({ time: k.t, ...(k.ease ? { ease: k.ease } : {}), ...(k.type ? { type: k.type } : {}), ...(k.dx !== undefined ? { x: r2(e.x + k.dx) } : {}), ...(k.dy !== undefined ? { y: r2(e.y + k.dy) } : {}), ...(k.kw !== undefined ? { width: r2(e.width * k.kw) } : {}), ...(k.kh !== undefined ? { height: r2(e.h * k.kh) } : {}), ...(k.opacity !== undefined ? { opacity: k.opacity } : {}), ...(k.fill ? { fill: p(k.fill) } : {}), ...(k.stroke ? { outline: p(k.stroke), outline_width: k.stroke.width } : {}), ...(k.radius !== undefined ? { corner_radius: k.radius } : {}), ...(k.sides ? { sides: k.sides } : {}), ...(k.inner !== undefined ? { star_depth: k.inner } : {}), ...(k.rotation !== undefined ? { rotation: k.rotation } : {}), ...(k.points ? { points: k.points.length + ' points' } : {}) })) } : {}) }; };
  const r2 = v => Math.round(v * 100) / 100;

  const nameOf = s => ({ rectangle: s.radius > 0 ? 'Rounded rectangle' : 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', polygon: s.sides + '-sided shape', star: 'Star', line: 'Line', arrow: 'Arrow', path: 'Drawn shape' })[s.type] || 'Shape';

  const api = { nameOf, TYPES, MOTIONS, DASHES, PAINTS, KEYS, PRESETS, OPEN, outline, fit, vector, reach, stops, solid, paint, point, base, fromPreset, set, look, describe, clone, at, looks, setKeys, between, EASES, MAX_KEYS };
  root.shapeModelV22 = api; if (typeof module !== 'undefined') module.exports = api;

  // The presets join the editor's catalogue, so adding, dragging, copying and the timeline work as for every title.
  const A = root.titleModelV11 || (typeof module !== 'undefined' ? require('./titles-v11.js') : null); if (!A || A.preset('s22-rect')) return;
  for (const [id, name, , width, h, more] of PRESETS) { A.catalog.push({ id, category: more.hidden ? 'v22' : 'shapes', name, layout: id, motion: 'none', text: '', subtitle: '', kicker: '', font: 'DM Sans', weight: 600, size: 20, align: 'center', colour: '#ffffff', accent: '#ffffff', background: 'transparent', width, h, legibility: 'none', upper: false, x: 50, y: more.y || 50 }); A.shapes.push(id); }
  A.categories.splice(5, 0, ['shapes', 'Shapes']);
  const create = A.create; A.create = (id, start, end, ratio, context) => { const e = create(id, start, end, ratio, context), s = e && fromPreset(id); if (!s) return e; const p = PRESETS.find(x => x[0] === id); e.width = p[3]; e.shape22 = s; e.animation = 'none';
    // circles, stars and polygons keep their proportions in every frame shape
    const [rw, rh] = String(ratio || '16/9').split('/').map(Number), ar = (rw / rh) || 16 / 9; if (p[3] < 100 && !OPEN(s)) { if (ar < 1) e.width = Math.min(90, p[3] * 1.8); e.h = Math.min(96, Math.round(p[4] * (e.width / p[3]) * ar / (16 / 9) * 100) / 100); } return e; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
