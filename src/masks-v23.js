/* 0.23: custom masks in the page. paint() lays an item's masks over its picture after every paint, in the editor and in the
   export window alike, so both show the same. panel() is the Masks part of the Shapes tab; the outline on the picture is
   edited here too. add_picture_mask and set_picture_mask are the assistant's. The rules are in engines/masks-v23.js. */
(() => {
  'use strict';
  const M = window.maskModelV23; if (!M) return; const NS = 'http://www.w3.org/2000/svg', clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const el = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const lookOf = (s, o) => (o?.linkId && (s.cameraLinks || []).find(l => l.id === o.linkId)) || o;
  const layerTime = (o, time) => (+o.sourceIn || 0) + time - o.start;

  // ---------------------------------------------------------------- drawing
  let host = null, last = null, watch = null; const drawn = new Map();
  function lay(node, key, item, t) {
    if (!node) return; layEffects(node, key, item, t); const list = item?.masks?.filter(m => !m.effect), id = 'm23-' + String(key).replace(/[^\w-]/g, '_');
    if (!list?.length || node.hidden) { if (node.dataset.m23) { if (!/gradient|url\("(?!#)/.test(node.style.maskImage)) node.style.maskImage = ''; node.style.maskMode = node.style.maskComposite = ''; delete node.dataset.m23; } return; }
    const w = node.offsetWidth, h = node.offsetHeight; if (!(w > 0 && h > 0)) return;
    if (!host?.isConnected) { host = el('svg', { 'aria-hidden': 'true' }); host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'; document.body.append(host); drawn.clear(); }
    let d = drawn.get(id); if (!d) { d = { node: el('mask', { id, maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse', x: 0, y: 0 }), html: '' }; d.node.style.maskType = 'luminance'; host.append(d.node); drawn.set(id, d); }
    const html = M.draw(list, w, h, t, id); if (d.html !== html) { d.node.setAttribute('width', w); d.node.setAttribute('height', h); d.node.innerHTML = html; d.html = html; } d.used = true;
    // a wipe between two clips is a mask as well: the picture shows where both let it through
    const own = `url("#${id}")`, wipe = (node.style.maskImage || '').replace(/,?\s*url\("?#m23-[^)]*\)/g, '').trim(), other = wipe && wipe !== 'none' ? wipe : '';
    const image = other ? other + ', ' + own : own; if (node.style.maskImage !== image) node.style.maskImage = image; node.style.maskMode = other ? 'alpha, luminance' : 'luminance'; node.style.maskComposite = other ? 'intersect' : ''; node.dataset.m23 = id;
  }
  // 0.24: effect masks. A pane lies right over the picture, with the same place, turn, scale and layer, and filters what is under it;
  // the mask's outline cuts the pane. The export window paints the same way.
  const panes = new Map();
  function pixels(d, block) { // one dot in the middle of each block, spread over the block
    if (d.block === block) return; d.block = block; d.filter?.remove(); const b = block, half = Math.floor(b / 2); d.filter = el('filter', { id: d.id + '-px', x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
    d.filter.innerHTML = `<feGaussianBlur in="SourceGraphic" stdDeviation="${b / 4}" result="s"/><feFlood x="${half}" y="${half}" width="1" height="1" flood-color="#fff"/><feComposite width="${b}" height="${b}"/><feTile result="t"/><feComposite in="s" in2="t" operator="in"/><feMorphology operator="dilate" radius="${half}"/>`; host.append(d.filter);
  }
  function layEffects(node, key, item, t) {
    const list = node.hidden ? [] : (item?.masks || []).filter(m => m.effect), w = node.offsetWidth, h = node.offsetHeight; if (!list.length || !(w > 0 && h > 0)) return; const c = getComputedStyle(node); if (c.display === 'none' || c.visibility === 'hidden') return; let after = node;
    if (!host?.isConnected) { host = el('svg', { 'aria-hidden': 'true' }); host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'; document.body.append(host); drawn.clear(); panes.clear(); }
    for (const m of list) {
      const id = 'm23-fx-' + String(key + '-' + m.id).replace(/[^\w-]/g, '_'); let d = panes.get(id); if (!d) { d = { id, node: document.createElement('div'), mask: el('mask', { id, maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse', x: 0, y: 0 }), html: '', css: '' }; d.node.className = 'm23-pane'; d.mask.style.maskType = 'luminance'; host.append(d.mask); panes.set(id, d); } d.used = true;
      const html = M.draw([m], w, h, t, id); if (d.html !== html) { d.mask.setAttribute('width', w); d.mask.setAttribute('height', h); d.mask.innerHTML = html; d.html = html; } const fx = M.effectOf(m.effect, Math.min(w, h)); if (fx.block) pixels(d, fx.block);
      const filter = fx.css || `url("#${id}-px")`, css = `position:absolute;margin:0;padding:0;border:0;background:none;pointer-events:none;box-sizing:border-box;max-width:none;max-height:none;min-width:0;min-height:0;right:auto;bottom:auto;left:${node.offsetLeft}px;top:${node.offsetTop}px;width:${w}px;height:${h}px;z-index:${c.zIndex};opacity:${c.opacity};transform:${c.transform};scale:${c.scale};rotate:${c.rotate};translate:${c.translate};transform-origin:${c.transformOrigin};clip-path:${c.clipPath};border-radius:${c.borderRadius};backdrop-filter:${filter};mask-image:url("#${id}");mask-mode:luminance`;
      if (d.css !== css) { d.css = css; d.node.style.cssText = css; for (const k of [...d.node.style]) d.node.style.setProperty(k, d.node.style.getPropertyValue(k), 'important'); } if (after.nextSibling !== d.node) after.after(d.node); after = d.node;
    }
  }
  function paint(state, src, original) {
    last = [state, src, original]; const q = s => document.querySelector(s), off = original ? () => null : x => x, clip = src?.clip && src.clip.asset !== 'blank' ? src.clip : null; for (const d of [...drawn.values(), ...panes.values()]) d.used = false;
    const tr = window.editorModelV5?.transition(state, state.time), mixing = !!tr && !['black', 'white', 'cut'].includes(tr.type);
    lay(q('#native-video'), 'main', off(clip), src?.t); lay(q('#native-image'), 'main-i', off(clip), src?.t);
    for (const kind of ['video', 'image']) { lay(q(`#native-${kind}-previous`), 'prev-' + kind, mixing ? off(tr.prev) : null, tr?.prevTime); lay(q(`#native-${kind}-next`), 'next-' + kind, mixing ? off(tr.next) : null, tr?.nextTime); }
    for (const n of document.querySelectorAll('.v6-overlay')) { const o = (state.overlays || []).find(x => x.id === n.dataset.track); lay(n, 'o-' + n.dataset.track, o ? off(lookOf(state, o)) : null, o ? layerTime(o, state.time) : 0); }
    for (const [k, d] of drawn) if (!d.used) { d.node.remove(); drawn.delete(k); } for (const [k, d] of panes) if (!d.used) { d.node.remove(); d.mask.remove(); d.filter?.remove(); panes.delete(k); }
    if (!watch && !window.exporting) { const c = q('#ed-canvas'); if (c && window.ResizeObserver) { watch = new ResizeObserver(() => { if (last && (drawn.size || panes.size || edit)) paint(...last); }); watch.observe(c); } }
    if (!window.exporting && kit) { if (kit.open23() && !kit.playing() && !drag && !busy && !sliding && sign() !== shown) kit.panel(); else outline(); }
  }

  // ---------------------------------------------------------------- what the masks go on
  let kit = null, target = null, lastPick = '', current = null, point = null, edit = null, drag = null, busy = false, sliding = false, shown = '';
  // what the panel shows that depends on the playhead
  const sign = () => { const x = T(), m = mask(x), t = (m?.keys || []).map(k => k.t); return JSON.stringify([choices().map(c => c.id), kit.selected()?.id, !!x, m && [!!M.keyAt(m, x.t), t.some(v => v < x.t - 1 / 60), t.some(v => v > x.t + 1 / 60)]]); };
  const S = () => kit.state(), same = (a, b) => !!a && !!b && a.kind === b.kind && a.id === b.id;
  function choices() {
    const s = S(), src = kit.source(), out = [], c = src?.clip, a = c && s.assets.find(x => x.id === c.asset);
    if (c && !c.gap && c.asset !== 'blank' && a?.kind !== 'audio') out.push({ kind: 'clip', id: c.id, name: c.name || a?.name || 'Clip' });
    for (const o of s.overlays || []) if (s.time >= o.start && s.time < o.end && !o.muted) out.push({ kind: 'layer', id: o.id, name: o.name || 'Layer' }); return out;
  }
  function pickTarget() {
    const list = choices(), sel = kit.selected(), key = sel ? sel.kind + sel.id : ''; if (sel && key !== lastPick && list.some(x => same(x, sel))) target = sel; lastPick = key;
    if (!list.some(x => same(x, target))) target = list[0] || null; return list;
  }
  // The item the masks belong to (a linked camera keeps its look on the link), its time, its element on screen and its media.
  function T() {
    if (!target) return null; const s = S();
    if (target.kind === 'clip') { const src = kit.source(), c = s.clips.find(x => x.id === target.id); if (!c || src?.clip?.id !== c.id) return null; const a = s.assets.find(x => x.id === c.asset); return { item: c, own: c, t: src.t, asset: a, node: document.querySelector(a?.kind === 'image' ? '#native-image' : '#native-video'), end: c.end, from: c.start }; }
    const o = (s.overlays || []).find(x => x.id === target.id); if (!o || s.time < o.start || s.time >= o.end) return null; const t = layerTime(o, s.time);
    return { item: lookOf(s, o), own: o, t, asset: s.assets.find(x => x.id === o.asset), node: document.querySelector('.v6-overlay[data-track="' + CSS.escape(o.id) + '"]'), end: (+o.sourceIn || 0) + o.end - o.start, from: +o.sourceIn || 0 };
  }
  const mask = x => (x?.item.masks || []).find(m => m.id === current) || null;
  const write = fn => { const x = T(); if (!x) return; x.item.masks = (x.item.masks || []).map(m => m.id === current ? fn(m, x) : m); };
  const change = fn => kit.transaction(() => write(fn));
  const free = () => { const x = T(); if (!x) { kit.notice('Put the playhead over a clip or a video layer.'); return null; } if (kit.locked(target)) { kit.notice('Unlock this track first.'); return null; } return x; };

  // ---------------------------------------------------------------- places on screen
  // How a point of the item's box lands on screen, with every move, turn, flip and zoom the picture has.
  function measure(node) {
    const g = el('svg'), c = getComputedStyle(node), w = node.offsetWidth, h = node.offsetHeight; if (!(w > 0 && h > 0)) return null;
    g.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;margin:0;padding:0;border:0;max-width:none;max-height:none;left:${node.offsetLeft}px;top:${node.offsetTop}px;width:${w}px;height:${h}px;right:auto;bottom:auto`; g.style.transform = c.transform; g.style.scale = c.scale; g.style.rotate = c.rotate; g.style.translate = c.translate; g.style.transformOrigin = c.transformOrigin;
    for (const k of [...g.style]) g.style.setProperty(k, g.style.getPropertyValue(k), 'important'); node.parentNode.append(g); const m = g.getScreenCTM(); g.remove(); if (!m) return null; const i = m.inverse();
    return { w, h, out: (x, y) => { const p = new DOMPoint(x * w, y * h).matrixTransform(m); return [p.x, p.y]; }, in: (x, y) => { const p = new DOMPoint(x, y).matrixTransform(i); return [p.x / w, p.y / h]; } };
  }
  const canvas = () => kit.q('#ed-canvas');

  // ---------------------------------------------------------------- the outline on the picture
  function closeOutline() { edit?.remove(); edit = null; drag = null; point = null; }
  function outline() {
    if (!kit) return; const x = kit.open23() ? T() : null, m = mask(x); if (!x || !m || !x.node || x.node.hidden || busy) return closeOutline(); const at = measure(x.node), c = canvas(); if (!at || !c) return closeOutline();
    if (!edit?.isConnected) { edit = el('svg', { class: 's23-edit', tabindex: 0, role: 'application', 'aria-label': 'Mask outline', preserveAspectRatio: 'none' }); c.append(edit); wire(); }
    const b = c.getBoundingClientRect(), pts = M.pointsAt(m, x.t), P = (px, py) => { const [sx, sy] = at.out(px, py); return [sx - b.left, sy - b.top]; }; edit.setAttribute('viewBox', `0 0 ${b.width} ${b.height}`); edit.replaceChildren(); edit._at = at;
    const scr = pts.map(p => { const o = P(p.x, p.y), h = v => { const q = P(p.x + v[0], p.y + v[1]); return [q[0] - o[0], q[1] - o[1]]; }; return { o, in: p.in && (p.in[0] || p.in[1]) ? h(p.in) : null, out: p.out && (p.out[0] || p.out[1]) ? h(p.out) : null }; });
    const seg = i => { const a = scr[i], q = scr[(i + 1) % scr.length], u = a.out || [0, 0], v = q.in || [0, 0]; return `C${a.o[0] + u[0]} ${a.o[1] + u[1]} ${q.o[0] + v[0]} ${q.o[1] + v[1]} ${q.o[0]} ${q.o[1]}`; }, start = i => `M${scr[i].o[0]} ${scr[i].o[1]} `, all = start(0) + scr.map((_, i) => seg(i)).join(' ') + 'Z';
    edit.append(el('path', { d: all, class: 's23-area', 'data-k': 'all' }), el('path', { d: all, class: 's23-shade' }), el('path', { d: all, class: 's23-line' })); scr.forEach((_, i) => edit.append(el('path', { d: start(i) + seg(i), class: 's23-seg', 'data-k': 'seg', 'data-i': i })));
    const box = M.bounds(pts); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = P(box.x + box.width * u, box.y + box.height * v), mid = P(box.x + box.width / 2, box.y + box.height / 2), L = Math.hypot(p[0] - mid[0], p[1] - mid[1]) || 1, k = 1 + 12 / L, qx = clamp(mid[0] + (p[0] - mid[0]) * k, 5, b.width - 5), qy = clamp(mid[1] + (p[1] - mid[1]) * k, 5, b.height - 5); edit.append(el('rect', { x: qx - 4.5, y: qy - 4.5, width: 9, height: 9, class: 's23-corner', 'data-k': 'size', 'data-i': i })); });
    if (point != null && scr[point]) for (const k of ['in', 'out']) if (scr[point][k]) { const p = scr[point]; edit.append(el('line', { x1: p.o[0], y1: p.o[1], x2: p.o[0] + p[k][0], y2: p.o[1] + p[k][1], class: 's22-arm' }), el('circle', { cx: p.o[0] + p[k][0], cy: p.o[1] + p[k][1], r: 4.5, class: 's22-grip s23-grip', 'data-k': k, 'data-i': point })); }
    scr.forEach((p, i) => edit.append(el('circle', { cx: p.o[0], cy: p.o[1], r: 5.5, class: 's22-node s23-node' + (i === point ? ' on' : ''), 'data-k': 'node', 'data-i': i })));
  }
  // a double press on a point: a corner becomes a curve and the other way round (a double click is never reported, as every
  // press draws the points again)
  let pressed = null;
  function bend(i) { change((m, x) => { const pts = M.pointsAt(m, x.t).map(p => ({ ...p })), n = pts.length, p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; if (p.in || p.out) { delete p.in; delete p.out; } else { const v = [(b.x - a.x) / 6, (b.y - a.y) / 6]; p.out = v; p.in = [-v[0], -v[1]]; } return { ...M.setPoints(m, x.t, pts), shape: 'path' }; }); point = i; outline(); }
  function wire() {
    const at = ev => edit._at.in(ev.clientX, ev.clientY);
    edit.onpointerdown = ev => {
      const k = ev.target.dataset?.k; if (!k || ev.button !== 0) return; ev.preventDefault(); ev.stopPropagation(); if (!free()) return; kit.stop(); if (k === 'node' && pressed && pressed.i === +ev.target.dataset.i && ev.timeStamp - pressed.at < 350) { pressed = null; drag = null; return bend(+ev.target.dataset.i); } pressed = k === 'node' ? { i: +ev.target.dataset.i, at: ev.timeStamp } : null; edit.focus({ preventScroll: true }); try { edit.setPointerCapture(ev.pointerId); } catch { }
      const x = T(), m = mask(x); let i = +ev.target.dataset.i; const p0 = at(ev); drag = { k, i, p0, sx: ev.clientX, sy: ev.clientY, moved: false, pts: M.pointsAt(m, x.t), box: null, t: x.t };
      if (k === 'all') point = null; else if (k === 'node' || k === 'in' || k === 'out') point = i; if (k === 'size') drag.box = M.bounds(drag.pts);
      if (k === 'seg') { // a point where the line was pressed; it can be dragged on at once
        const a = drag.pts[i], b = drag.pts[(i + 1) % drag.pts.length]; let best = .5, far = 1e9; for (let n = 1; n < 60; n++) { const c = M.cubic(a, b, n / 60), d = Math.hypot((c.x - p0[0]) * edit._at.w, (c.y - p0[1]) * edit._at.h); if (d < far) { far = d; best = n / 60; } }
        if (drag.pts.length >= 80) { drag = null; return kit.notice('A mask can have 80 points.'); } kit.snapshot(); write(m => M.addPoint(m, i, best)); const y = T(); drag = { ...drag, k: 'node', i: i + 1, moved: true, pts: M.pointsAt(mask(y), y.t) }; point = i + 1; kit.redraw();
      } else outline();
    };
    edit.onpointermove = ev => {
      if (!drag) return; if (!drag.moved) { if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < 3) return; drag.moved = true; kit.snapshot(); }
      const p = at(ev), d = [p[0] - drag.p0[0], p[1] - drag.p0[1]], pts = drag.pts.map(q => ({ ...q })), q = pts[drag.i];
      if (drag.k === 'all') for (const v of pts) { v.x += d[0]; v.y += d[1]; }
      else if (drag.k === 'node') { q.x = p[0]; q.y = p[1]; }
      else if (drag.k === 'in' || drag.k === 'out') { const v = [p[0] - q.x, p[1] - q.y]; q[drag.k] = v; if (!ev.altKey) q[drag.k === 'in' ? 'out' : 'in'] = [-v[0], -v[1]]; }
      else { const b = drag.box, right = drag.i === 1 || drag.i === 2, low = drag.i > 1, fx = right ? b.x : b.x + b.width, fy = low ? b.y : b.y + b.height; let kx = Math.max(.02, (b.width + (right ? d[0] : -d[0])) / (b.width || 1)), ky = Math.max(.02, (b.height + (low ? d[1] : -d[1])) / (b.height || 1)); if (ev.shiftKey) kx = ky = Math.max(kx, ky); for (const v of pts) { v.x = fx + (v.x - fx) * kx; v.y = fy + (v.y - fy) * ky; for (const h of ['in', 'out']) if (v[h]) v[h] = [v[h][0] * kx, v[h][1] * ky]; } }
      const own = drag.k === 'node' || drag.k === 'in' || drag.k === 'out'; write(m => ({ ...M.setPoints(m, drag.t, pts), ...(own ? { shape: 'path' } : {}) })); kit.redraw();
    };
    edit.onpointerup = edit.onpointercancel = () => { const was = drag; drag = null; if (was?.moved) { kit.commit(); kit.panel(); } outline(); };
    edit.onkeydown = ev => {
      if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); current = null; closeOutline(); kit.panel(); return; } if (ev.key !== 'Backspace' && ev.key !== 'Delete') return; ev.preventDefault(); ev.stopPropagation();
      const x = free(), m = mask(x); if (!m) return; if (point == null) return removeMask(current); if (m.points.length <= 3) return kit.notice('A mask needs at least 3 points.'); const i = point; point = null; change(m => M.removePoint(m, i));
    };
  }

  // ---------------------------------------------------------------- making and removing
  const uid = () => 'k' + (crypto.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 12);
  function addMask(shape, points) { const x = free(); if (!x) return; if ((x.item.masks || []).length >= M.MAX) return kit.notice(M.MAX + ' masks is the most one clip can hold.'); const m = M.make(uid(), shape, points); kit.transaction(() => { const y = T(); y.item.masks = [...(y.item.masks || []), m]; current = m.id; point = null; }); }
  function addPreset(shape) { const x = free(); if (!x?.node) return; const w = x.node.offsetWidth || 1, h = x.node.offsetHeight || 1, side = Math.min(w, h) * .55, wide = shape === 'rectangle' ? 1.3 : 1; addMask(shape, M.preset(shape, .5, .5, Math.min(.9, side * wide / w), Math.min(.9, side / h))); }
  function drawMask() {
    const x = free(); if (!x?.node) return; if ((x.item.masks || []).length >= M.MAX) return kit.notice(M.MAX + ' masks is the most one clip can hold.'); current = null; closeOutline();
    window.shapesV22?.penFor(kit, 'Draw a mask', pts => { const y = T(); if (!y?.node) return; const at = measure(y.node), b = canvas().getBoundingClientRect(); if (!at) return; const L = (px, py) => at.in(b.left + px / 100 * b.width, b.top + py / 100 * b.height); addMask('path', pts.map(p => { const o = L(p.x, p.y), rel = v => { if (!v) return; const q = L(p.x + v[0], p.y + v[1]); return [q[0] - o[0], q[1] - o[1]]; }; return { x: o[0], y: o[1], in: rel(p.in), out: rel(p.out) }; })); });
  }
  function removeMask(id) { const x = free(); if (!x) return; kit.transaction(() => { const y = T(), list = (y.item.masks || []).filter(m => m.id !== id); if (list.length) y.item.masks = list; else delete y.item.masks; if (current === id) { current = null; point = null; } }); }
  // Follows what is inside the mask from the playhead on, for up to 2 minutes of the clip.
  async function follow() {
    const x = free(), m = mask(x); if (!m || busy) return; if (x.asset?.kind !== 'video') return kit.notice('Only a video can be followed.'); kit.stop(); const until = Math.min(x.end, x.t + 120, x.asset.duration || Infinity); if (until - x.t < .3) return kit.notice('Move the playhead before the end of the clip.');
    const pic = M.picture((x.asset.width || 16) / (x.asset.height || 9), x.node.offsetWidth / x.node.offsetHeight, target.kind === 'clip' ? S().fit || 'contain' : 'cover', target.kind === 'clip' ? 50 : x.item.focusX ?? 50, target.kind === 'clip' ? 50 : x.item.focusY ?? 50), r = M.region(m, x.t, pic);
    if (!r) return kit.notice('Put the mask over the picture first.'); const ref = { ...target }, id = current, from = x.t, asset = x.asset.id; busy = true; closeOutline(); let res; try { res = await window.native.track(asset, { ...r, start: from, end: until }); } catch (e) { kit.notice(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); } finally { busy = false; if (document.querySelector('#native-job-label')) window.nativeShell?.closeModal(); }
    if (!res) return kit.redraw(); let ok = false; kit.transaction(() => { const s = S(), own = ref.kind === 'clip' ? s.clips.find(c => c.id === ref.id) : (s.overlays || []).find(l => l.id === ref.id), it = ref.kind === 'clip' ? own : lookOf(s, own); if (!it?.masks || own.asset !== asset) return; it.masks = it.masks.map(k => { if (k.id !== id) return k; const n = M.followFrom(k, res, pic, from); ok = ok || !!n; return n || k; }); });
    if (!ok) return kit.notice('Nothing to follow was found here.'); kit.notice(res.lostAt != null ? 'Followed for ' + (res.lostAt - from).toFixed(1) + ' s, then lost. Move the mask there and follow again.' : until < x.end - .05 ? 'Followed for 2 minutes. Follow again from there for the rest.' : 'The mask follows to the end of the clip.');
  }

  // ---------------------------------------------------------------- side panel
  const ICON = { ellipse: 'circle', rectangle: 'square', path: 'pen-tool' }, esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function panel(p, k) {
    kit = k; const list = pickTarget(), x = T(); const masks = x?.item.masks || []; if (!masks.some(m => m.id === current)) { current = masks[masks.length - 1]?.id || null; point = null; } const m = mask(x);
    const here = m && M.keyAt(m, x.t), times = (m?.keys || []).map(q => q.t);
    p.insertAdjacentHTML('beforeend', (list.length > 1 ? kit.select('s23-target', 'Mask on', list.map(c => [c.kind + ':' + c.id, esc((c.kind === 'clip' ? 'Main · ' : 'Layer · ') + c.name)]), target.kind + ':' + target.id) : '')
      + '<div class="s23-new">' + [['ellipse', 'Ellipse'], ['rectangle', 'Rectangle'], ['path', 'Pen']].map(([s, n]) => `<button type="button" data-new="${s}">${kit.icon(ICON[s])}<span>${n}</span></button>`).join('') + '</div>'
      + (masks.length ? '<div class="s23-list" role="list">' + masks.map((q, i) => `<div role="listitem" class="s23-row${q.id === current ? ' on' : ''}"><button type="button" data-mask="${esc(q.id)}" aria-pressed="${q.id === current}">${kit.icon(ICON[q.shape] || 'pen-tool')}<span>Mask ${i + 1}</span></button><button type="button" data-drop="${esc(q.id)}" aria-label="Remove mask ${i + 1}" title="Remove">${kit.icon('trash-2')}</button></div>`).join('') + '</div>' : '')
      + (m ? kit.select('s23-effect', 'Effect', [['none', 'None'], ['blur', 'Blur'], ['pixelate', 'Pixelate'], ['greyscale', 'Black and white'], ['darken', 'Darken'], ['brighten', 'Brighten'], ['colour', 'More colour']], m.effect?.type || 'none') + (m.effect ? kit.range('s23-amount', 'Strength', m.effect.amount, 1, 100) : '') + kit.range('s23-feather', 'Feather', m.feather || 0, 0, 100) + kit.range('s23-opacity', 'Opacity %', m.opacity ?? 100, 0, 100) + kit.range('s23-expansion', 'Expansion', m.expansion || 0, -100, 100) + `<label class="ed-check">Invert<input id="s23-invert" type="checkbox" ${m.invert ? 'checked' : ''}></label>`
        + `<div class="s23-keys"><span>Animate path</span><button type="button" id="s23-prev" aria-label="Previous keyframe" title="Previous keyframe" ${times.some(t => t < x.t - 1 / 60) ? '' : 'disabled'}>${kit.icon('chevron-left')}</button><button type="button" id="s23-key" class="${here ? 'on' : ''}" aria-pressed="${!!here}" aria-label="${here ? 'Remove keyframe' : 'Add keyframe'}" title="${here ? 'Remove keyframe' : 'Add keyframe'}">${kit.icon('diamond')}</button><button type="button" id="s23-next" aria-label="Next keyframe" title="Next keyframe" ${times.some(t => t > x.t + 1 / 60) ? '' : 'disabled'}>${kit.icon('chevron-right')}</button></div>`
        + (x.asset?.kind === 'video' ? `<div class="ed-row"><button type="button" id="s23-follow">${kit.icon('scan-eye')} Follow object</button>${m.follow ? '<button type="button" id="s23-unfollow">Stop following</button>' : ''}</div>` : '') : ''));
    const q = kit.q, sel = q('#s23-target'); if (sel) sel.onchange = () => { const [kind, ...rest] = sel.value.split(':'); target = { kind, id: rest.join(':') }; current = null; point = null; kit.panel(); kit.redraw(); };
    p.querySelectorAll('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'path' ? drawMask() : addPreset(b.dataset.new)); p.querySelectorAll('[data-mask]').forEach(b => b.onclick = () => { current = b.dataset.mask; point = null; kit.panel(); outline(); }); p.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => removeMask(b.dataset.drop));
    if (m) {
      q('#s23-effect').onchange = ev => { const v = ev.target.value; if (!free()) return kit.panel(); change(o => { const n = { ...o }; if (v === 'none') delete n.effect; else n.effect = { type: v, amount: M.AMOUNT[v] }; return n; }); }; if (m.effect) slide('#s23-amount', v => write(o => ({ ...o, effect: { ...o.effect, amount: +v } })));
      for (const k of ['feather', 'opacity', 'expansion']) slide('#s23-' + k, v => write(o => ({ ...o, [k]: +v }))); q('#s23-invert').onchange = ev => { const on = ev.target.checked; if (free()) change(o => ({ ...o, invert: on })); else kit.panel(); };
      q('#s23-key').onclick = () => { if (free()) change((o, y) => !o.keys?.length ? M.startKeys(o, y.t) : M.keyAt(o, y.t) ? M.dropKey(o, y.t) : M.setPoints(o, y.t, M.pointsAt(o, y.t))); };
      const go = t => kit.jump(S().time + (t - T().t)); q('#s23-prev').onclick = () => { const t = times.filter(v => v < T().t - 1 / 60).pop(); if (t != null) go(t); }; q('#s23-next').onclick = () => { const t = times.find(v => v > T().t + 1 / 60); if (t != null) go(t); };
      const f = q('#s23-follow'), u = q('#s23-unfollow'); if (f) f.onclick = follow; if (u) u.onclick = () => { if (free()) change((o, y) => { const n = { ...o, points: M.pointsAt(o, y.t) }; if (o.keys) n.keys = o.keys.map(k => ({ ...k, points: M.pointsAt({ ...o, keys: [k] }, k.t) })); delete n.follow; return n; }); };
    }
    shown = sign(); outline();
  }
  // a slider shows its effect while it moves and is one step to undo
  function slide(id, fn) { const n = kit.q(id); if (!n) return; let on = false; n.oninput = () => { if (!on) { if (!free()) return kit.panel(); on = sliding = true; kit.snapshot(); } const o = n.previousElementSibling; if (o?.tagName === 'OUTPUT') o.textContent = n.value; fn(n.value); kit.redraw(); }; n.onchange = () => { if (on) { on = sliding = false; kit.commit(); } }; }

  // ---------------------------------------------------------------- the assistant
  const C = window.cmdV17, D = window.draftModelV13;
  function at(s, id) {
    const sp = Number(s.speed) || 1, c = (s.clips || []).find(x => x.id === id && x.asset !== 'blank'); if (c) return { item: c, own: c, kind: 'clip', len: (c.end - c.start) / sp, toSource: t => c.start + t * sp, end: c.end };
    const o = (s.overlays || []).find(x => x.id === id); if (!o) D.fail(`There is no clip or video layer with id "${id}". get_project lists them.`); const from = +o.sourceIn || 0; return { item: lookOf(s, o), own: o, kind: 'layer', len: (o.end - o.start) / sp, toSource: t => from + t * sp, end: from + o.end - o.start };
  }
  const clean = a => { const { project_id, item_id, mask_id, follow, follow_from, remove, preview, ...rest } = a; return rest; };
  const inTime = (x, a) => { for (const k of a.keys || []) if (k.time > x.len + .05) D.fail(`keys: ${k.time} s is past the end of this clip (${Math.round(x.len * 100) / 100} s).`); };
  function put(s, a, id, tracked) {
    const x = at(s, a.item_id), list = x.item.masks || [], old = a.mask_id ? list.find(m => m.id === a.mask_id) : null; if (a.mask_id && !old) D.fail(`That clip has no mask with id "${a.mask_id}".`); if (a.remove) { const left = list.filter(m => m !== old); if (left.length) x.item.masks = left; else delete x.item.masks; return { removed: old.id }; }
    if (!old && list.length >= M.MAX) D.fail('A clip can hold ' + M.MAX + ' masks.'); inTime(x, a); let m = M.set(old, { ...clean(a), id }, x.toSource); if (a.follow === false) { m = { ...m, points: M.pointsAt(m, x.toSource(0)) }; delete m.follow; }
    if (tracked) { const n = M.followFrom(m, tracked.res, tracked.pic, tracked.from); if (!n) D.fail('Nothing to follow was found in that area.'); m = n; } x.item.masks = old ? list.map(v => v === old ? m : v) : [...list, m];
    return { item_id: x.own.id, ...M.describe(m), ...(tracked?.res.lostAt != null ? { note: 'Lost it after ' + Math.round((tracked.res.lostAt - tracked.from) * 10) / 10 + ' s; the mask stays at the last place. Check with get_frames.' } : {}) };
  }
  async function command(a, label) {
    const id = uid(); if (a.follow !== true) return C.edit(a.project_id, label, s => put(s, a, id)); // the track is worked out first, so a refused request changes nothing
    const s = JSON.parse(JSON.stringify(C.stateOf(C.project(a.project_id)))), x = at(s, a.item_id), as = (s.assets || []).find(v => v.id === x.own.asset); if (as?.kind !== 'video') D.fail('Only a video can be followed.'); if (+a.follow_from > x.len) D.fail('follow_from is past the end of the clip, which is ' + Math.round(x.len * 100) / 100 + ' s long.'); const made = put(s, { ...a, follow: undefined }, id), m = x.item.masks.find(v => v.id === made.mask_id), from = x.toSource(Math.max(0, Math.min(x.len - .3, +a.follow_from || 0)));
    const B = x.kind === 'clip' ? window.draftModelV155.pictureBox(s, x.own, window.keyframesV17.transformAt(x.own, from)) : null, aspect = (as.width || 16) / (as.height || 9), pic = B ? M.picture(aspect, B.bw / B.bh, s.fit || 'contain') : M.picture(aspect, x.item.shape === 'circle' ? 1 : x.item.cellAspect > 0 ? x.item.cellAspect : aspect, 'cover', x.item.focusX ?? 50, x.item.focusY ?? 50), r = M.region(m, from, pic); if (!r) D.fail('The mask lies outside the picture at that moment.');
    let res; try { res = await window.native.track(as.id, { ...r, start: from, end: Math.min(x.end, from + 120, as.duration || Infinity) }); } finally { try { if (document.querySelector('#native-job-label')) window.nativeShell.closeModal(); } catch { } } return C.edit(a.project_id, label, n => put(n, a, id, { res, pic, from }));
  }
  if (C && D) {
    C.commands.add_picture_mask = a => command(a, 'Mask added'); C.commands.set_picture_mask = a => command(a, a.remove ? 'Mask removed' : 'Mask changed');
    if (C.changes) { const sync = (s, a) => { if (a.follow === true) D.fail('follow takes a moment of its own: call add_picture_mask or set_picture_mask directly, not in apply_edits.'); return put(s, a, uid()); }; Object.assign(C.changes, { add_picture_mask: sync, set_picture_mask: sync }); }
  }
  window.masksV23 = { paint, panel, get busy() { return busy; } };
})();
