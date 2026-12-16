/* 0.22: custom shapes in the page. Drawing (hooked on window.textV20, which the editor preview, the thumbnails and the
   export window all call), the assistant's add_shape and set_shape, the side panel with its gradient editor, and the pen.
   The rules are in engines/shapes-v22.js. */
(() => {
  'use strict';
  const M = window.shapeModelV22, A = window.titleModelV11, T = window.textV20; if (!M || !A || !T) return;
  const NS = 'http://www.w3.org/2000/svg', clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), r2 = n => Math.round(n * 100) / 100;
  const rgba = (hex, o) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${clamp(o)})`; };
  const el = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  let uid = 0;

  // ---------------------------------------------------------------- drawing
  function paintNode(defs, paint, id) {
    if (!paint || paint.type === 'none') return { css: 'none', place() {} };
    const list = M.stops(paint); if (paint.type === 'solid') return { css: rgba(list[0].color, list[0].opacity / 100), place() {} };
    const radial = paint.type === 'radial', g = el(radial ? 'radialGradient' : 'linearGradient', { id, gradientUnits: 'userSpaceOnUse' });
    for (const s of list) { const n = el('stop', { offset: s.at + '%' }); n.style.stopColor = s.color; n.style.stopOpacity = String(s.opacity / 100); g.append(n); }
    defs.append(g);
    return { css: `url(#${id})`, place(shape, w, h) { const set = radial ? { cx: w / 2, cy: h / 2, r: M.reach(shape, w, h) } : M.vector(paint.angle, w, h); for (const [k, v] of Object.entries(set)) g.setAttribute(k, r2(v)); } };
  }
  function build(layer, e) {
    const d = layer._v11; if (!d) return; layer.dataset.s22 = '1';
    const id = 's22-' + (++uid), svg = el('svg', { class: 's22' }), defs = el('defs'), fill = el('path'), line = el('path'), head = el('path'), mask = el('mask', { id: id + '-m', maskUnits: 'userSpaceOnUse' }), pen = el('path', { fill: 'none', stroke: '#fff', pathLength: '1' });
    mask.append(pen); defs.append(mask); line.setAttribute('fill', 'none'); for (const p of [line, pen]) { p.setAttribute('stroke-linejoin', 'round'); }
    const g = el('g'); g.append(fill, line, head); svg.append(defs, g); d.box.replaceChildren(svg);
    d.s22 = { id, svg, defs, g, fill, line, head, mask, pen, paints: [paintNode(defs, e.shape22.fill, id + '-f'), paintNode(defs, e.shape22.stroke, id + '-s')], key: '' };
  }
  function frame(layer, e, time, ctx) {
    const g = layer._v11?.s22, own = e.shape22; if (!g) return; const lw = layer.offsetWidth, lh = layer.offsetHeight; if (!lw || !lh) return;
    const since = Math.max(0, time - e.start + (+e.t0 || 0)) / (ctx?.speed || 1), s = M.at(own, since), moves = !!own.keys?.length, w = Math.max(.5, lw * (s.kw ?? 1)), h = Math.max(.5, lh * (s.kh ?? 1));
    const W = layer.offsetParent?.clientWidth || lw / ((e.width || 30) / 100), H = layer.offsetParent?.clientHeight || lh / ((e.h || 30) / 100), u = W / 1000, has = s.stroke.type !== 'none', sw = has ? Math.max(.5, s.stroke.width * u) : 0, key = w + 'x' + h + 'x' + r2(sw) + (moves ? JSON.stringify([s.type, s.morph?.p, s.points, s.fill, s.stroke, s.radius, s.sides, s.inner, s.shadow]) : '');
    if (g.key !== key) {
      if (moves) { for (const n of g.defs.querySelectorAll('linearGradient,radialGradient')) n.remove(); g.paints = [paintNode(g.defs, s.fill, g.id + '-f'), paintNode(g.defs, s.stroke, g.id + '-s')]; }
      g.key = key; const o = M.outline(s, w, h, sw), pad = sw * 4 + 4; g.svg.setAttribute('viewBox', `0 0 ${lw} ${lh}`);
      g.paints[0].place(s, w, h); g.paints[1].place(s, w, h);
      g.fill.setAttribute('d', M.OPEN(s) && s.type !== 'path' ? '' : o.d); g.fill.style.fill = g.paints[0].css;
      const dash = s.stroke.dash; g.line.setAttribute('d', has ? o.d : ''); g.line.style.stroke = g.paints[1].css; g.line.style.strokeWidth = sw + 'px';
      g.line.style.strokeLinecap = dash === 'dot' || (M.OPEN(s) && dash !== 'dash' && s.type !== 'arrow') ? 'round' : 'butt'; g.line.style.strokeDasharray = dash === 'dash' ? `${r2(sw * 3)} ${r2(sw * 2)}` : dash === 'dot' ? `0 ${r2(sw * 2)}` : 'none';
      g.head.setAttribute('d', o.head || ''); g.head.style.fill = g.paints[1].css;
      for (const [k, v] of Object.entries({ x: -pad, y: -pad, width: w + pad * 2, height: h + pad * 2 })) g.mask.setAttribute(k, v);
      g.pen.setAttribute('d', o.d); g.pen.style.strokeWidth = sw * 1.6 + 1 + 'px';
      const sh = s.shadow; g.svg.style.filter = sh ? `drop-shadow(${r2(sh.x * u)}px ${r2(sh.y * u)}px ${r2(sh.blur * u)}px ${rgba(sh.color, sh.opacity / 100)})` : '';
    }
    const speed = ctx?.speed || 1, rate = e.animationSpeed || 1, l = M.look({ ...s, motion: own.motion, motionS: own.motionS }, since * rate, Math.max(0, e.end - time) / speed * rate, e.animateOut !== false);
    layer.style.opacity = l.opacity * (s.opacity != null && moves ? s.opacity / 100 : 1);
    // the box of a moving shape: its middle is moved, its size is in the drawing already
    if (moves) g.g.setAttribute('transform', `translate(${r2((lw - w) / 2)} ${r2((lh - h) / 2)})`); layer.style.translate = moves && (s.dx || s.dy) ? `${r2((s.dx || 0) / 100 * W)}px ${r2((s.dy || 0) / 100 * H)}px` : ''; g.fill.style.opacity = l.fill;
    const drawing = l.draw < 1; g.line.style.mask = drawing ? `url(#${g.id}-m)` : ''; if (drawing) { g.pen.style.strokeDasharray = '1 1'; g.pen.style.strokeDashoffset = String(1 - l.draw); }
    const headAt = clamp((l.draw - .82) / .18); g.head.style.opacity = headAt; g.line.style.visibility = l.draw > 0 ? '' : 'hidden';
    g.svg.style.transform = (s.rotation ? `rotate(${s.rotation}deg) ` : '') + (l.scale !== 1 ? `scale(${l.scale.toFixed(4)})` : ''); g.svg.style.clipPath = l.wipe < 1 ? `inset(-50% ${((1 - l.wipe) * 150 - 50).toFixed(2)}% -50% -50%)` : '';
  }
  const build0 = T.build, frame0 = T.frame;
  T.build = (layer, e, ctx) => { build0(layer, e, ctx); if (e.shape22) build(layer, e); };
  T.frame = (layer, e, time, ctx) => { frame0(layer, e, time, ctx); if (e.shape22) frame(layer, e, time, ctx); };

  // ---------------------------------------------------------------- commands
  const C = window.cmdV17, D = window.draftModelV13;
  const ratioOf = s => { const [w, h] = String(s.ratio || '16/9').split('/').map(Number); return w / h || 16 / 9; };
  const numIn = (v, lo, hi, name) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) D.fail(`${name} must be a number from ${lo} to ${hi}.`); return n; };
  // Where the shape sits: a line or arrow from its two ends, a drawn shape from its points, the rest from x, y, width, height.
  function place(s, e, a, fresh) {
    const t = e.shape22.type, ar = ratioOf(s);
    if (t === 'line' || t === 'arrow') {
      const sh = e.shape22, abs = p => [e.x - e.width / 2 + p[0] * e.width, e.y - e.h / 2 + p[1] * e.h], given = ['from_x', 'from_y', 'to_x', 'to_y'].some(k => a[k] !== undefined);
      if (fresh && !given) D.fail(`A ${t} needs from_x, from_y, to_x and to_y.`); if (!given) { if (a.x !== undefined) e.x = numIn(a.x, 0, 100, 'x'); if (a.y !== undefined) e.y = numIn(a.y, 0, 100, 'y'); return; }
      const A0 = fresh ? [20, 50] : abs(sh.a || [0, .5]), B0 = fresh ? [80, 50] : abs(sh.b || [1, .5]), p = [a.from_x ?? A0[0], a.from_y ?? A0[1]].map((v, i) => numIn(v, 0, 100, i ? 'from_y' : 'from_x')), q = [a.to_x ?? B0[0], a.to_y ?? B0[1]].map((v, i) => numIn(v, 0, 100, i ? 'to_y' : 'to_x'));
      if (Math.hypot((p[0] - q[0]) * ar, p[1] - q[1]) < 1) D.fail('The two ends are too close together.');
      const pad = Math.max(1, sh.stroke.width / 10 * 2), l = Math.min(p[0], q[0]) - pad, r = Math.max(p[0], q[0]) + pad, top = Math.min(p[1], q[1]) - pad * ar, b = Math.max(p[1], q[1]) + pad * ar;
      Object.assign(e, { x: r2((l + r) / 2), y: r2((top + b) / 2), width: r2(r - l), h: r2(b - top) }); sh.a = [(p[0] - l) / (r - l), (p[1] - top) / (b - top)]; sh.b = [(q[0] - l) / (r - l), (q[1] - top) / (b - top)]; return;
    }
    if (t === 'path' && (a.points !== undefined || fresh)) { if (!Array.isArray(a.points) || a.points.length < 2) D.fail('A drawn shape needs points: at least 2, in percent of the frame.'); if (a.closed !== undefined || fresh) e.shape22.closed = a.closed !== false; const f = M.fit(a.points.map(M.point), e.shape22.closed !== false); Object.assign(e, { x: r2(f.x), y: r2(f.y), width: r2(f.width), h: r2(f.h) }); e.shape22.points = f.points; if (fresh) return; }
    if (a.width !== undefined) e.width = numIn(a.width, .5, 150, 'width'); if (a.height !== undefined) e.h = numIn(a.height, .5, 150, 'height');
    if (fresh) { if (a.width === undefined) e.width = a.height !== undefined ? r2(e.h / ar) : ar < 1 ? 36 : 20; if (a.height === undefined) e.h = r2(Math.min(100, e.width * ar * (t === 'rectangle' ? .6 : 1))); }
    if (a.x !== undefined) e.x = numIn(a.x, 0, 100, 'x'); if (a.y !== undefined) e.y = numIn(a.y, 0, 100, 'y');
  }
  function times(s, e, a, fresh) {
    const sp = Number(s.speed) || 1, total = D.duration(s), st = a.start !== undefined ? numIn(a.start, 0, total, 'start') : fresh ? 0 : e.start / sp, en = a.end !== undefined ? Math.min(total, numIn(a.end, 0, total + .05, 'end')) : fresh ? Math.min(total, st + 4) : e.end / sp;
    if (en - st < .1) D.fail('A shape needs at least 0.1 s on screen.'); e.start = st * sp; e.end = en * sp;
  }
  const order = (s, e, layer) => { if (layer === undefined) return; if (!['front', 'back'].includes(layer)) D.fail('layer must be front or back.'); s.elements = s.elements.filter(x => x !== e); if (layer === 'back') { s.elements.unshift(e); delete e.over; } else { s.elements.push(e); e.over = true; } };
  const rest = (e, a) => { if (a.opacity !== undefined) e.opacity = numIn(a.opacity, 0, 100, 'opacity'); if (a.animate_out !== undefined) e.animateOut = !!a.animate_out; };
  const answer = e => ({ element_id: e.id, start: r2(e.start), end: r2(e.end), ...M.describe(e) });
  function keyed(s, e, list) { const len = (e.end - e.start) / (Number(s.speed) || 1), late = (list || []).find(k => +k?.time > len + .05); if (late) D.fail(`A key at ${late.time} s is past the end of the shape (${r2(len)} s long). Key times count from the start of the shape.`); M.setKeys(e, list); }
  // 0.24: shapes kept for later videos, on this computer
  const SAVED = 'vc-shapes', savedShapes = () => { try { const l = JSON.parse(localStorage.getItem(SAVED) || '[]'); return Array.isArray(l) ? l.filter(x => x && typeof x.name === 'string' && M.TYPES.includes(x.shape22?.type)) : []; } catch { return []; } };
  function keepShape(e, name) { const n = String(name || '').trim().slice(0, 60); if (!n) D.fail('A saved shape needs a name.'); if (!e?.shape22) D.fail('That element is not a shape.'); const list = savedShapes().filter(x => x.name.toLowerCase() !== n.toLowerCase()); if (list.length >= 100) D.fail('100 saved shapes at most. Remove one in the editor first.'); list.push({ name: n, x: e.x, y: e.y, width: e.width, h: e.h, ...(e.opacity != null ? { opacity: e.opacity } : {}), ...(e.animateOut === false ? { animateOut: false } : {}), seconds: r2(e.end - e.start), shape22: M.clone(e.shape22) }); localStorage.setItem(SAVED, JSON.stringify(list)); return n; }
  const fromSaved = (e, k) => { const { name, seconds, ...more } = M.clone(k); return Object.assign(e, more); };
  function addSaved(s, a) {
    const k = savedShapes().find(x => x.name.toLowerCase() === String(a.saved).toLowerCase()); if (!k) D.fail(`There is no saved shape "${a.saved}". Saved: ${savedShapes().map(x => x.name).join(', ') || 'none yet'}.`);
    s.elements = s.elements || []; if (s.elements.length >= D.MAX_ELEMENTS) D.fail('A project can hold 500 titles and graphics at most.'); const e = fromSaved(A.create('s22-path', 0, 1, s.ratio, {}), k), sp = Number(s.speed) || 1; times(s, e, a.end === undefined ? { ...a, end: Math.min(D.duration(s), a.start + k.seconds / sp) } : a, true);
    M.set(e.shape22, a); place(s, e, a); rest(e, a); if (a.keys !== undefined) keyed(s, e, a.keys); s.elements.push(e); order(s, e, a.layer); return answer(e);
  }
  function addShape(s, a) {
    if (!(s.clips || []).some(c => c.asset !== 'blank')) D.fail('This project has no footage yet. Add media first.');
    if (a.saved !== undefined) return addSaved(s, a); if (!M.TYPES.includes(a.type)) D.fail('type must be one of: ' + M.TYPES.join(', ') + '.'); s.elements = s.elements || []; if (s.elements.length >= D.MAX_ELEMENTS) D.fail('A project can hold 500 titles and graphics at most.');
    const e = A.create('s22-path', 0, 1, s.ratio, {}); e.shape22 = M.base(a.type); M.set(e.shape22, a); times(s, e, a, true); place(s, e, a, true); rest(e, a); if (a.keys !== undefined) keyed(s, e, a.keys); s.elements.push(e); order(s, e, a.layer); return answer(e);
  }
  function setShape(s, a) {
    const e = (s.elements || []).find(x => x.id === a.element_id); if (!e) D.fail(`There is no element with id "${a.element_id}". get_project lists them.`); if (!e.shape22) D.fail('That element is not a shape. Use update_elements for text.');
    if (a.type !== undefined && a.type !== e.shape22.type) { const now = e.shape22; if (M.OPEN({ type: a.type }) || M.OPEN(now) || a.type === 'path' || !M.TYPES.includes(a.type)) D.fail('type can change between rectangle, ellipse, triangle, polygon and star.'); Object.assign(now, { type: a.type }, a.type === 'polygon' ? { sides: now.sides || 6 } : a.type === 'star' ? { sides: now.sides || 5, inner: now.inner || 45 } : {}); delete now.points; }
    M.set(e.shape22, a); if (a.start !== undefined || a.end !== undefined) times(s, e, a); place(s, e, a); rest(e, a); if (a.keys !== undefined) keyed(s, e, a.keys); order(s, e, a.layer); return answer(e);
  }
  if (C && D) {
    C.commands.add_shape = a => C.edit(a.project_id, 'Shape added', s => addShape(s, a)); C.commands.set_shape = a => C.edit(a.project_id, 'Shape changed', s => setShape(s, a));
    C.commands.save_shape = a => ({ saved: keepShape((C.stateOf(C.project(a.project_id)).elements || []).find(x => x.id === a.element_id), a.name) }); C.commands.list_saved_shapes = () => ({ shapes: savedShapes().map(k => ({ name: k.name, ...M.describe(k) })) });
    if (C.changes) Object.assign(C.changes, { add_shape: addShape, set_shape: setShape });
  }

  // ---------------------------------------------------------------- side panel
  const NAMES = { rectangle: 'rectangle', ellipse: 'ellipse', triangle: 'triangle', polygon: 'polygon', star: 'star', line: 'line', arrow: 'arrow', path: 'drawn shape' };
  let pick = { fill: 0, stroke: 0 };
  const cssOf = paint => { const l = M.stops(paint).map(s => `${rgba(s.color, s.opacity / 100)} ${s.at}%`); return `linear-gradient(90deg, ${l.length > 1 ? l.join(', ') : l[0] + ', ' + l[0]})`; };
  function paintHtml(kit, key, paint, label, required) {
    const opts = [...(required ? [] : [['none', 'None']]), ['solid', 'Solid'], ['linear', 'Linear gradient'], ['radial', 'Radial gradient']]; let html = kit.select(`s22-${key}-type`, label, opts, paint.type); if (paint.type === 'none') return html;
    const list = paint.colors, i = pick[key] = clamp(pick[key], 0, list.length - 1), grad = paint.type !== 'solid';
    if (grad) html += `<div class="s22-grad" id="s22-${key}-bar" role="group" aria-label="${label} colours"><span class="s22-track"></span></div>`;
    html += `<div class="v10-colours"><label>Colour <input id="s22-${key}-colour" type="color" value="${list[i].color}"></label>${grad && list.length > 2 ? `<button type="button" id="s22-${key}-drop">Remove colour</button>` : ''}</div>` + kit.range(`s22-${key}-alpha`, 'Colour opacity %', list[i].opacity ?? 100, 0, 100);
    if (paint.type === 'linear') html += kit.range(`s22-${key}-angle`, 'Angle', paint.angle ?? 90, 0, 360);
    return html;
  }
  function wirePaint(kit, id, key) {
    const P = () => edits(kit, id)[key], seen = () => seenNow(kit, id)[key], type = kit.q(`#s22-${key}-type`);
    type.onchange = () => kit.transaction(() => { const p = P(), t = type.value, keep = key === 'stroke' ? { width: p.width || 6, dash: p.dash || 'solid' } : {}, old = M.stops(p); let colors = old.map(c => ({ color: c.color, opacity: c.opacity, at: c.at })); if (!colors.length) colors = [{ color: key === 'stroke' ? '#ffffff' : '#2b4bd3', opacity: 100, at: 0 }]; if (t === 'solid') colors = [colors[0]]; else if (t !== 'none' && colors.length < 2) colors = [{ ...colors[0], at: 0 }, { color: '#f72f8e', opacity: 100, at: 100 }]; pick[key] = 0; edits(kit, id)[key] = { type: t, colors: t === 'none' ? [] : colors, ...(t === 'linear' ? { angle: p.angle ?? 135 } : {}), ...keep }; });
    const bar = kit.q(`#s22-${key}-bar`);
    if (bar) {
      const track = bar.querySelector('.s22-track'), show = () => { track.style.backgroundImage = cssOf(seen()); }; if (keyAt === null) { const p = P(); p.colors = M.stops(p).map(c => ({ color: c.color, opacity: c.opacity, at: c.at })); } show();
      M.stops(seen()).forEach((c, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 's22-stop' + (i === pick[key] ? ' on' : ''); b.style.left = c.at + '%'; b.style.setProperty('--c', c.color); b.setAttribute('aria-label', `Colour ${i + 1} at ${Math.round(c.at)}%`); b.setAttribute('aria-pressed', String(i === pick[key])); bar.append(b);
        b.onpointerdown = ev => { ev.preventDefault(); ev.stopPropagation(); kit.stop(); const box = bar.getBoundingClientRect(), x0 = ev.clientX; let moved = false; b.setPointerCapture(ev.pointerId);
          b.onpointermove = v => { if (!moved && Math.abs(v.clientX - x0) < 3) return; if (!moved) { moved = true; kit.snapshot(); } const l = P().colors, lo = i ? l[i - 1].at : 0, hi = i < l.length - 1 ? l[i + 1].at : 100; l[i].at = Math.round(clamp((v.clientX - box.left) / box.width * 100, lo, hi)); b.style.left = l[i].at + '%'; show(); kit.redraw(); };
          b.onpointerup = b.onpointercancel = () => { b.onpointermove = b.onpointerup = b.onpointercancel = null; pick[key] = i; if (moved) kit.commit(); kit.panel(); }; };
        b.onkeydown = ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); ev.stopPropagation(); pick[key] = i; kit.transaction(() => { const l = P().colors; l[i].at = clamp(l[i].at + d * (ev.shiftKey ? 10 : 1), i ? l[i - 1].at : 0, i < l.length - 1 ? l[i + 1].at : 100); }); kit.q(`#s22-${key}-bar`)?.querySelectorAll('.s22-stop')[i]?.focus(); } else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); pick[key] = i; kit.panel(); } };
      });
      track.onclick = ev => { const p = seen(); if (p.colors.length >= 5) return kit.notice('A gradient takes up to 5 colours.'); const box = bar.getBoundingClientRect(), at = Math.round(clamp((ev.clientX - box.left) / box.width * 100, 0, 100)); kit.transaction(() => { const l = P().colors, k = l.findIndex(c => c.at > at), i = k < 0 ? l.length : k, a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i)], t = b.at > a.at ? clamp((at - a.at) / (b.at - a.at)) : 0, mix = (x, y) => Math.round(x + (y - x) * t), ch = (c, n) => parseInt(c.slice(1 + n * 2, 3 + n * 2), 16); l.splice(i, 0, { color: '#' + [0, 1, 2].map(n => mix(ch(a.color, n), ch(b.color, n)).toString(16).padStart(2, '0')).join(''), opacity: mix(a.opacity ?? 100, b.opacity ?? 100), at }); pick[key] = i; }); };
    }
    kit.bind(`s22-${key}-colour`, v => { P().colors[pick[key]].color = v; if (bar) { bar.querySelectorAll('.s22-stop')[pick[key]]?.style.setProperty('--c', v); bar.querySelector('.s22-track').style.backgroundImage = cssOf(P()); } });
    kit.bind(`s22-${key}-alpha`, v => { P().colors[pick[key]].opacity = +v; if (bar) bar.querySelector('.s22-track').style.backgroundImage = cssOf(P()); }); kit.bind(`s22-${key}-angle`, v => { P().angle = +v; });
    const drop = kit.q(`#s22-${key}-drop`); if (drop) drop.onclick = () => kit.transaction(() => { P().colors.splice(pick[key], 1); pick[key] = 0; });
  }
  // A key picked in the panel: every control then shows and changes the shape at that key. What was not changed there stays as in the key before.
  let lastId = null, keyAt = null;
  const picked = sh => keyAt !== null && sh.keys?.[keyAt] || null;
  const seenNow = (kit, id) => { const sh = kit.element(id).shape22; return picked(sh) ? M.looks(sh)[keyAt + 1].look : sh; };
  const edits = (kit, id) => { const sh = kit.element(id).shape22, k = picked(sh); if (!k) return sh; return new Proxy(k, { get(o, n) { const now = M.looks(sh)[keyAt + 1].look; if (['fill', 'stroke', 'shadow'].includes(n) && o[n] === undefined && now[n]) { o[n] = M.clone(now[n]); if (n !== 'shadow') o[n].colors = M.stops(o[n]).map(c => ({ color: c.color, opacity: c.opacity, at: c.at })); } return o[n] ?? now[n]; } }); };
  function panel(p, e, kit) {
    if (lastId !== e.id) { lastId = e.id; pick = { fill: 0, stroke: 0 }; keyAt = null; } if (keyAt !== null && !e.shape22.keys?.[keyAt]) keyAt = null;
    const K = picked(e.shape22), s = K ? { ...e.shape22, ...seenNow(kit, e.id) } : e.shape22, size = K ? { x: e.x + (s.dx || 0), y: e.y + (s.dy || 0), width: e.width * s.kw, h: e.h * s.kh, opacity: s.opacity } : e, id = e.id, open = M.OPEN(s), straight = s.type === 'line' || s.type === 'arrow', num = (i, label, v) => `<label>${label}<input id="${i}" type="number" min="0" step=".1" value="${Number((v / kit.speed()).toFixed(3))}"></label>`;
    p.innerHTML = '<button id="v11-back" class="ed-wide">← Browse shapes</button><h3>Edit ' + NAMES[s.type] + '</h3>'
      + keysHtml(e, kit)
      + (open || s.type === 'path' ? '' : kit.select('s22-kind', 'Shape', ['rectangle', 'ellipse', 'triangle', 'polygon', 'star'].map(t => [t, t[0].toUpperCase() + t.slice(1)]), s.type))
      + (s.type === 'path' ? '<button id="s22-points" class="ed-wide" type="button">Edit points</button>' : K && !open ? '<button id="s22-points" class="ed-wide" type="button">Draw the new outline</button>' : '')
      + (straight ? '' : paintHtml(kit, 'fill', s.fill, 'Fill'))
      + paintHtml(kit, 'stroke', s.stroke, straight ? 'Line' : 'Outline', straight)
      + (s.stroke.type === 'none' ? '' : kit.range('s22-width', 'Thickness', s.stroke.width, 1, 60) + kit.select('s22-dash', 'Style', [['solid', 'Solid'], ['dash', 'Dashes'], ['dot', 'Dots']], s.stroke.dash || 'solid'))
      + (['polygon', 'star'].includes(s.type) ? kit.range('s22-sides', s.type === 'star' ? 'Points' : 'Sides', s.sides, 3, 12) : '') + (s.type === 'star' ? kit.range('s22-inner', 'Depth %', s.inner ?? 45, 10, 95) : '')
      + (['rectangle', 'triangle', 'polygon', 'star'].includes(s.type) ? kit.range('s22-radius', 'Rounded corners %', s.radius || 0, 0, 100) : '')
      + kit.range('s22-w', 'Width %', r2(size.width), 1, 100) + kit.range('s22-h', 'Height %', r2(size.h), 1, 100) + (K ? kit.range('s22-x', 'Horizontal %', r2(size.x), -50, 150) + kit.range('s22-y', 'Vertical %', r2(size.y), -50, 150) : '') + kit.range('s22-rot', 'Rotation', s.rotation || 0, -180, 180) + kit.range('s22-opacity', 'Opacity %', size.opacity ?? 100, 0, 100)
      + `<label class="ed-check">Shadow<input id="s22-shadow" type="checkbox" ${s.shadow ? 'checked' : ''}></label>` + (s.shadow ? `<div class="v10-colours"><label>Shadow colour <input id="s22-sh-colour" type="color" value="${s.shadow.color}"></label></div>` + kit.range('s22-sh-alpha', 'Shadow opacity %', s.shadow.opacity, 0, 100) + kit.range('s22-sh-blur', 'Softness', s.shadow.blur, 0, 100) + kit.range('s22-sh-y', 'Distance', s.shadow.y, 0, 60) : '')
      + (K ? '' : kit.select('s22-motion', 'Animation', [['none', 'None'], ['fade', 'Fade in'], ['pop', 'Pop in'], ['wipe', 'Wipe in'], ['draw', 'Draw on']], s.motion) + (s.motion === 'none' ? '' : kit.range('s22-motion-s', 'Animation length (s)', s.motionS, .1, 3) + `<label class="ed-check">Animate out<input id="s22-out" type="checkbox" ${e.animateOut !== false ? 'checked' : ''}></label>`))
      + '<button id="s22-save" class="ed-wide" type="button">Save shape</button><div class="ed-row"><button id="s22-front">Bring to front</button><button id="s22-back">Send to back</button></div><div class="ed-row"><button id="ed-center">Centre</button><button id="ed-remove" class="v10-danger">Remove</button></div>'
      + '<details><summary>Position & timing</summary>' + (K ? '' : kit.range('s22-x', 'Horizontal %', r2(e.x), 0, 100) + kit.range('s22-y', 'Vertical %', r2(e.y), 0, 100)) + num('ed-elstart', 'Start (s)', e.start) + num('ed-elend', 'End (s)', e.end) + '</details>';
    const E = () => kit.element(id), S = () => edits(kit, id), key = () => picked(E().shape22), q = kit.q, click = (i, fn) => { const b = q('#' + i); if (b) b.onclick = fn; };
    if (!straight) wirePaint(kit, id, 'fill'); wirePaint(kit, id, 'stroke');
    if (q('#s22-motion-s')) { q('#s22-motion-s').step = '.1'; q('#s22-motion-s').value = s.motionS; }
    const live = { 's22-width': v => { S().stroke.width = +v; }, 's22-sides': v => { S().sides = +v; }, 's22-inner': v => { S().inner = +v; }, 's22-radius': v => { S().radius = +v; }, 's22-w': v => { if (key()) S().kw = +v / E().width; else E().width = +v; }, 's22-h': v => { if (key()) S().kh = +v / E().h; else E().h = +v; }, 's22-rot': v => { S().rotation = +v; }, 's22-opacity': v => { (key() || E()).opacity = +v; }, 's22-sh-colour': v => { S().shadow.color = v; }, 's22-sh-alpha': v => { S().shadow.opacity = +v; }, 's22-sh-blur': v => { S().shadow.blur = +v; }, 's22-sh-y': v => { S().shadow.y = +v; }, 's22-motion-s': v => { S().motionS = +v; }, 's22-x': v => { if (key()) S().dx = +v - E().x; else E().x = +v; }, 's22-y': v => { if (key()) S().dy = +v - E().y; else E().y = +v; } };
    for (const [i, fn] of Object.entries(live)) if (q('#' + i)) kit.bind(i, fn);
    const pickOne = (i, fn) => { const n = q('#' + i); if (n) n.onchange = () => kit.transaction(() => fn(n.type === 'checkbox' ? n.checked : n.value)); };
    pickOne('s22-kind', v => { const x = S(); x.type = v; if (v === 'polygon') x.sides = x.sides || 6; if (v === 'star') { x.sides = x.sides || 5; x.inner = x.inner || 45; } }); pickOne('s22-dash', v => { S().stroke.dash = v; }); pickOne('s22-motion', v => { S().motion = v; }); pickOne('s22-out', v => { E().animateOut = v; });
    pickOne('s22-shadow', v => { S().shadow = v ? { color: '#000000', opacity: 45, blur: 24, x: 0, y: 8 } : null; });
    click('v11-back', () => kit.open('shapes')); click('ed-center', () => kit.transaction(() => { const k = key(); if (k) { k.dx = 50 - E().x; k.dy = 50 - E().y; } else { E().x = 50; E().y = 50; } })); wireKeys(kit, id); click('ed-remove', () => kit.remove(id)); click('s22-front', () => kit.reorder(id, true)); click('s22-back', () => kit.reorder(id, false)); click('s22-save', () => askName(kit, 'Save shape', M.nameOf(e.shape22), n => { try { keepShape(E(), n); kit.notice('Shape "' + n + '" saved.'); } catch (x) { kit.notice(x.message); } }));
    click('s22-points', () => { if (!key()) return pen(kit, id); const now = seenNow(kit, id), b = { w: E().width * now.kw, h: E().h * now.kh, x: E().x + now.dx, y: E().y + now.dy }, S2 = v => v && [v[0] * b.w, v[1] * b.h], was = now.type === 'path' ? now.points.map(o => ({ x: b.x - b.w / 2 + o.x * b.w, y: b.y - b.h / 2 + o.y * b.h, ...(o.in ? { in: S2(o.in) } : {}), ...(o.out ? { out: S2(o.out) } : {}) })) : null;
      pen(kit, null, pts => kit.transaction(() => { const k = key(); if (!k) return; const f = M.fit(pts, !M.OPEN(now)); Object.assign(k, { type: 'path', points: f.points, closed: !M.OPEN(now), rotation: 0, dx: f.x - E().x, dy: f.y - E().y, kw: f.width / E().width, kh: f.h / E().h }); }), 'Draw the outline', was && { pts: was, closed: !M.OPEN(now) }); });
    for (const i of ['ed-elstart', 'ed-elend']) q('#' + i).onchange = () => { const a = +q('#ed-elstart').value * kit.speed(), b = +q('#ed-elend').value * kit.speed(); if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b > kit.total() + .001 || b <= a) { kit.notice('Timing must fit inside your video.'); kit.panel(); return; } kit.transaction(() => { E().start = a; E().end = Math.min(kit.total(), b); }); };
  }
  // ---------------------------------------------------------------- the keys in the panel (0.24)
  const keyTime = t => (Math.round(t * 10) / 10) + ' s';
  function keysHtml(e, kit) {
    const keys = e.shape22.keys || [], k = picked(e.shape22), chip = (i, label) => `<button type="button" class="s22-key" data-key="${i}" aria-pressed="${String(keyAt === (i < 0 ? null : i))}">${label}</button>`;
    return `<div class="s22-keys" role="group" aria-label="Keyframes">${keys.length ? chip(-1, 'Start') + keys.map((x, i) => chip(i, keyTime(x.t))).join('') : ''}<button type="button" class="s22-key add" id="s22-keyadd">${kit.icon('diamond-plus')} Keyframe</button></div>`
      + (k ? kit.select('s22-ease', 'Change', [['smooth', 'Smooth'], ['linear', 'Even'], ['hold', 'Jump']], k.ease || 'smooth') + '<button type="button" class="ed-wide" id="s22-keydel">Remove keyframe</button>' : '');
  }
  function wireKeys(kit, id) {
    const E = () => kit.element(id), q = kit.q, go = () => { const k = picked(E().shape22); kit.jump?.(E().start - (+E().t0 || 0) + (k ? k.t : 0) * kit.speed() + (k ? 0 : Math.min(E().shape22.motion === 'none' ? 0 : (E().shape22.motionS || .5) * kit.speed(), (E().end - E().start) / 2))); };
    for (const b of document.querySelectorAll('#ed-panel .s22-key[data-key]')) b.onclick = () => { const i = +b.dataset.key; keyAt = i < 0 ? null : i; pick = { fill: 0, stroke: 0 }; go(); kit.panel(); };
    q('#s22-keyadd').onclick = () => { const e = E(), t = Math.round((kit.now() - e.start + (+e.t0 || 0)) / kit.speed() * 1000) / 1000, keys = e.shape22.keys || []; if (t < .02 || kit.now() > e.end) return kit.notice('Move the playhead over the shape, after its start.'); const near = keys.findIndex(k => Math.abs(k.t - t) < .02); if (near >= 0) { keyAt = near; return kit.panel(); } if (keys.length >= M.MAX_KEYS) return kit.notice(M.MAX_KEYS + ' keyframes at most.');
      kit.transaction(() => { const sh = E().shape22, now = M.clone(M.at(sh, t)), next = (sh.keys || []).some(k => k.t > t), k = { t }; if (next && !now.morph) for (const n of ['fill', 'stroke', 'shadow', 'radius', 'inner', 'rotation', 'dx', 'dy', 'kw', 'kh', 'opacity']) if (now[n] !== undefined) k[n] = now[n]; sh.keys = [...(sh.keys || []), k].sort((a, b) => a.t - b.t); keyAt = sh.keys.indexOf(k); }); };
    if (q('#s22-ease')) q('#s22-ease').onchange = ev => kit.transaction(() => { const k = picked(E().shape22); if (ev.target.value === 'smooth') delete k.ease; else k.ease = ev.target.value; });
    if (q('#s22-keydel')) q('#s22-keydel').onclick = () => kit.transaction(() => { const sh = E().shape22; sh.keys.splice(keyAt, 1); if (!sh.keys.length) delete sh.keys; keyAt = null; });
  }
  function askName(kit, title, value, give) { const S = window.nativeShell; if (!S?.modal) return; S.modal(title, '<label>Name<input class="v-input" id="s22-name" maxlength="60"></label><div class="v-row" style="margin-top:14px"><button class="v-button primary" id="s22-name-ok">Save</button><button class="v-button quiet" id="s22-name-no">Cancel</button></div>'); const i = document.getElementById('s22-name'), ok = document.getElementById('s22-name-ok'); i.value = value; i.select(); document.getElementById('s22-name-no').onclick = () => S.closeModal(); i.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); ok.click(); } }; ok.onclick = () => { const n = i.value.trim(); if (!n) return; S.closeModal(); give(n); }; }
  function savedList(p, kit) {
    const list = savedShapes(); if (!list.length) return; const box = document.createElement('section'); box.className = 's22-saved'; box.innerHTML = '<h4>Saved</h4><div class="v161-kitlist"></div>'; const row = box.lastChild;
    list.forEach((k, i) => { const item = document.createElement('span'), b = document.createElement('button'), x = document.createElement('button'), svg = el('svg', { viewBox: '-1 -1 20 20', width: 18, height: 18, 'aria-hidden': 'true' }), o = M.outline(k.shape22, 18, 18, 2), tint = c => c?.type && c.type !== 'none' ? rgba(c.colors[0].color, Math.max(.35, (c.colors[0].opacity ?? 100) / 100)) : 'none', path = el('path', { d: o.d + (o.head || '') }); path.style.fill = M.OPEN(k.shape22) ? 'none' : tint(k.shape22.fill); path.style.stroke = tint(k.shape22.stroke); path.style.strokeWidth = 2; svg.append(path);
      item.className = 'v161-kit'; b.type = x.type = 'button'; b.append(svg, ' ' + k.name); x.className = 'v161-kitdel'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove the saved shape ' + k.name); item.append(b, x); row.append(item);
      b.onclick = () => kit.add('s22-path', e => { fromSaved(e, k); if (k.seconds) e.end = Math.min(kit.total(), e.start + k.seconds); }); x.onclick = () => { const l = savedShapes().filter(y => y.name !== k.name); localStorage.setItem(SAVED, JSON.stringify(l)); kit.panel(); }; });
    p.querySelector('.v11-tiles')?.before(box);
  }
  function library(p, kit) { savedList(p, kit); const b = document.createElement('button'); b.type = 'button'; b.className = 'ed-wide s22-pen'; b.innerHTML = kit.icon('pen-tool') + ' Draw your own'; b.onclick = () => pen(kit); p.querySelector('.v11-tiles')?.before(b); }

  // ---------------------------------------------------------------- the pen
  // Click for a corner, drag for a curve, click the first point to close, Enter to finish an open line, Escape to leave.
  let stopPen = null;
  function pen(kit, id, give, label, from) { // give: the points go there (a mask) instead of becoming a shape
    stopPen?.(); const canvas = kit.q('#ed-canvas'); if (!canvas) return; if (!id && !kit.total()) return kit.notice('Add footage first.'); kit.stop();
    const host = document.createElement('div'); host.className = 's22-penlayer'; host.tabIndex = 0; host.setAttribute('role', 'application'); host.setAttribute('aria-label', label || 'Draw a shape'); const svg = el('svg', { preserveAspectRatio: 'none' }); host.append(svg);
    const bar = document.createElement('div'); bar.className = 's22-penbar'; bar.innerHTML = '<button type="button" data-a="undo">Remove last point</button><button type="button" data-a="cancel">Cancel</button><button type="button" class="primary" data-a="done">Done</button>'; host.append(bar); canvas.append(host);
    let pts = [], closed = false, drag = null, hover = null; const e0 = id && kit.element(id);
    if (e0) { const L = e0.x - e0.width / 2, Tp = e0.y - e0.h / 2, S = (v, k) => v && [v[0] * e0.width, v[1] * e0.h]; pts = e0.shape22.points.map(p => ({ x: L + p.x * e0.width, y: Tp + p.y * e0.h, ...(p.in ? { in: S(p.in) } : {}), ...(p.out ? { out: S(p.out) } : {}) })); closed = e0.shape22.closed !== false; }
    if (from) { pts = from.pts; closed = from.closed; }
    const at = ev => { const b = canvas.getBoundingClientRect(); return [clamp((ev.clientX - b.left) / b.width * 100, 0, 100), clamp((ev.clientY - b.top) / b.height * 100, 0, 100)]; }, size = () => canvas.getBoundingClientRect(), near = (a, b) => { const s = size(); return Math.hypot((a[0] - b[0]) / 100 * s.width, (a[1] - b[1]) / 100 * s.height) < 9; };
    function draw() {
      const s = size(), X = x => x / 100 * s.width, Y = y => y / 100 * s.height; svg.setAttribute('viewBox', `0 0 ${s.width} ${s.height}`); svg.replaceChildren();
      const frac = pts.map(p => ({ x: p.x / 100, y: p.y / 100, in: p.in && [p.in[0] / 100, p.in[1] / 100], out: p.out && [p.out[0] / 100, p.out[1] / 100] })), ghost = !closed && hover && !drag && pts.length ? [...frac, { x: hover[0] / 100, y: hover[1] / 100 }] : frac;
      if (ghost.length > 1) svg.append(el('path', { d: M.outline({ type: 'path', points: ghost, closed }, s.width, s.height).d, class: 's22-ghost' }));
      pts.forEach((p, i) => { for (const k of ['in', 'out']) if (p[k] && (p[k][0] || p[k][1])) { svg.append(el('line', { x1: X(p.x), y1: Y(p.y), x2: X(p.x + p[k][0]), y2: Y(p.y + p[k][1]), class: 's22-arm' }), el('circle', { cx: X(p.x + p[k][0]), cy: Y(p.y + p[k][1]), r: 4, class: 's22-grip' })); } svg.append(el('circle', { cx: X(p.x), cy: Y(p.y), r: i ? 5 : 6, class: 's22-node' + (i ? '' : ' first') })); });
    }
    const hit = m => { for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; for (const k of ['out', 'in']) if (p[k] && (p[k][0] || p[k][1]) && near(m, [p.x + p[k][0], p.y + p[k][1]])) return { i, k }; } for (let i = pts.length - 1; i >= 0; i--) if (near(m, [pts[i].x, pts[i].y])) return { i, k: 'node' }; return null; };
    const end = () => { host.remove(); window.removeEventListener('keydown', keys, true); stopPen = null; };
    function done() {
      if (give) { if (pts.length < 3) { kit.notice('Click at least 3 points.'); return; } end(); give(pts); return; }
      if (pts.length < 2) { kit.notice('Click at least 2 points.'); return; } const f = M.fit(pts, closed), box = { x: r2(f.x), y: r2(f.y), width: r2(f.width), h: r2(f.h) };
      if (id) kit.transaction(() => { const e = kit.element(id); Object.assign(e, box); Object.assign(e.shape22, { points: f.points, closed }); });
      else { const s = M.base('path'); s.points = f.points; s.closed = closed; if (closed) s.fill = M.solid('#f72f8e'); else { s.fill = { type: 'none', colors: [] }; s.stroke = { ...M.solid('#ffffff'), width: 6, dash: 'solid' }; s.motion = 'draw'; s.motionS = .8; } kit.add('s22-path', e => { Object.assign(e, box); e.shape22 = s; }); }
      end();
    }
    host.onpointerdown = ev => {
      if (ev.button !== 0 || ev.target.closest('.s22-penbar')) return; ev.preventDefault(); ev.stopPropagation(); host.focus({ preventScroll: true }); const m = at(ev), h = hit(m); try { host.setPointerCapture(ev.pointerId); } catch { }
      if (h && h.k === 'node' && h.i === 0 && !closed && pts.length > 2) { closed = true; drag = { i: 0, k: 'close' }; }
      else if (h) drag = h; else if (!closed) { pts.push({ x: r2(m[0]), y: r2(m[1]) }); drag = { i: pts.length - 1, k: 'new' }; } draw();
    };
    host.onpointermove = ev => {
      const m = at(ev); hover = m; if (drag) { const p = pts[drag.i], v = [m[0] - p.x, m[1] - p.y]; if (drag.k === 'node') { p.x = m[0]; p.y = m[1]; } else if (drag.k === 'in' || drag.k === 'out') { p[drag.k] = v; if (!ev.altKey) p[drag.k === 'in' ? 'out' : 'in'] = [-v[0], -v[1]]; } else if (!near(m, [p.x, p.y])) { if (drag.k === 'new') p.out = v; else if (!p.out) p.out = v; p.in = [-v[0], -v[1]]; } } draw();
    };
    host.onpointerup = host.onpointercancel = () => { const was = drag; drag = null; if (was?.k === 'close' && !id && !from) return done(); draw(); };
    host.ondblclick = ev => { if (!ev.target.closest('.s22-penbar')) ev.preventDefault(); };
    bar.onclick = ev => { const a = ev.target.closest('button')?.dataset.a; if (a === 'cancel') end(); else if (a === 'done') done(); else if (a === 'undo') { pts.pop(); closed = false; draw(); } };
    function keys(ev) { if (/INPUT|TEXTAREA|SELECT/.test(ev.target?.tagName || '')) return; const k = ev.key; if (k === 'Escape') end(); else if (k === 'Enter' && ev.target?.closest?.('.s22-penbar')) return; else if (k === 'Enter') done(); else if (k === 'Backspace' || k === 'Delete') { pts.pop(); closed = false; draw(); } else return; ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation(); }
    window.addEventListener('keydown', keys, true); stopPen = end; host.focus({ preventScroll: true }); draw();
  }
  window.shapesV22 = { panel, library, pen: kit => pen(kit), penFor: (kit, label, give) => pen(kit, null, give, label), addShape, setShape, savedShapes };
})();
