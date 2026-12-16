/* 0.23: a Sim Things film as editor layers. fromFilm() turns a storyboard into one project element per thing on screen (words,
   labels and graphics, cut-outs and pictures, backgrounds), and block() turns an element back into what the style's own engine
   draws (simthings/engine/engine.js), so a layer nobody touched gives the film's own frame. A layer's place is its element's x
   and y (percent of the frame); everything else of it is in element.sim26. Runs in the app's window and in tests. */
(function (root, make) { const node = typeof module === 'object' && module.exports, api = make(node ? require('../simthings/plan.js') : root.SimPlan, node ? require('../simthings/graphics.js') : root.SimGraphics); if (node) module.exports = api; else root.simLayerModelV26 = api; })(typeof globalThis !== 'undefined' ? globalThis : this, function (P, GX) {
  'use strict';
  const W = 1080, H = 1920, f3 = n => +(+n).toFixed(3), f4 = n => +(+n).toFixed(4), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), clone = x => JSON.parse(JSON.stringify(x));
  const num = (v, d, a, b) => { v = v == null || v === '' ? NaN : Number(v); return Number.isFinite(v) ? clamp(v, a, b) : d; };
  const GROUPS = [['text', 'Text'], ['graphic', 'Graphics'], ['picture', 'Pictures'], ['background', 'Background']];
  const BG_NAMES = { white: 'White', blush: 'Blush', paperG: 'Forest green', floorG: 'Blush, green floor', floorP: 'White, pink floor', floorD: 'Green, dark floor', scene: 'Picture', archive: 'Old photo' };
  const ANIM_NAMES = { none: 'Just there', words: 'Word by word', up: 'Up', slam: 'Slam', slam2: 'Soft slam', pop: 'Pop', fade: 'Fade', drop: 'Drop in', slide: 'From the right', swing: 'Swing in', rise: 'Rise', grow: 'Grow', wipe: 'Wipe', walk: 'Walk in', fall: 'Pop, then fall', neon: 'Neon flicker', pulse: 'Pulse' };
  const CAM_NAMES = { drift: 'Drift', push: 'Push in', pull: 'Pull out', tilt_up: 'Tilt up', tilt_down: 'Tilt down', pan_left: 'Pan left', pan_right: 'Pan right', hold: 'Almost still' };
  const TYPE_NAMES = { lead: 'Lead', 'lead-white': 'Lead, white', hero: 'Hero', 'hero-green': 'Hero, green', 'hero-white': 'Hero, white', accent: 'Accent', 'accent-green': 'Accent, green', 'accent-rose': 'Accent, rose', 'accent-white': 'Accent, white', number: 'Number', 'number-green': 'Number, green', 'number-red': 'Number, red', 'host-lead': 'On camera, lead', 'host-hero': 'On camera, hero', 'host-accent': 'On camera, accent', 'host-shout': 'On camera, shout', label: 'Label', 'label-green': 'Label, green', stamp: 'Stamp', quote: 'Quote', neon: 'Neon', retro: 'Retro', caption: 'Caption' };
  const KIND = { text: 'text', count: 'text', html: 'graphic', img: 'picture', ph: 'picture' };
  const isBg = e => e?.sim26?.t === 'bg', group = e => isBg(e) ? 'background' : KIND[e.sim26.el.k] || 'graphic';
  const pretty = s => String(s || '').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase());

  // ---------------------------------------------------------------- storyboard -> layers
  /* o: { plan, asset: image id -> project asset id, names: image id -> name, keys: block id -> what the block is made of,
     base(start, end) -> a bare element, speed } */
  function fromFilm({ plan, asset = () => null, names = () => '', keys = {}, base, speed = 1 }) {
    const blocks = P.compile(plan, { url: id => asset(id) ? 'asset:' + asset(id) : null }), run = P.runs(plan), els = [], scenes = [], of = u => String(u || '').replace(/^asset:/, '');
    const add = (t0, t1, sim, o) => { const e = base(t0 * speed, Math.max(t0 + .04, t1) * speed); Object.assign(e, { animation: 'none', animateOut: false }, o, { sim26: sim }); els.push(e); };
    blocks.forEach((b, i) => {
      const src = plan.blocks[i], d = f3(b.t1 - b.t0), full = b.ty === 'full'; scenes.push({ id: b.id, name: b.name, key: keys[b.id] || '', t0: b.t0, t1: b.t1 });
      const scene = { v: 1, scene: b.id, name: b.name, ty: b.ty, bg: b.bg, ...(full ? { d, cam: clone(src.camera || { move: 'drift' }), dir: run[i].dir, fromHost: run[i].fromHost } : {}) };
      if (full) add(b.t0, b.t1, { ...scene, t: 'bg', bgz: b.bgz, ...(b.bgimg ? { img: of(b.bgimg) } : {}), ...(b.bgblur ? { blur: b.bgblur } : {}), ...(b.bgpos ? { pos: b.bgpos } : {}), ...(b.fx ? { fx: b.fx } : {}) }, { x: 50, y: 50, width: 100, h: 100, text: (src.picture && names(src.picture)) || BG_NAMES[b.bg] || 'Background' });
      b.els.forEach((x, k) => {
        if (x.id === 'ph-bg') return; const from = src.els.find(e => e.id === x.id) || {}, { id, x: X, y: Y, at, ot, kf, src: u, html, ...el } = x, first = el.an === 'lift' ? 0 : at;
        if (x.k === 'ph') return; if (u) el.img = of(u); if (from.kind === 'graphic') el.g = { name: from.graphic, with: clone(from.with || {}), t0: b.t0 }; else if (html) el.svg = html;
        if (kf) el.move = kf.map(([t, v, ease]) => ({ at: t, ...(v.x != null ? { dx: f3(v.x - X) } : {}), ...(v.y != null ? { dy: f3(v.y - Y) } : {}), ...(v.s != null ? { s: f4(v.s / (el.s || 1)) } : {}), ...(v.r != null ? { dr: f3(v.r - (el.r || 0)) } : {}), ...(ease ? { ease } : {}) }));
        const label = x.k === 'text' ? x.text : x.k === 'count' ? (x.pre || '') + x.to + (x.suf || '') : x.k === 'img' ? names(from.image) || 'Picture' : from.kind === 'graphic' ? words(el.g.with)[0]?.value || pretty(from.graphic) : svgWords(html)[0] || 'Drawing';
        add(b.t0 + first, ot != null ? b.t0 + ot : b.t1, { ...scene, t: 'el', src: x.id, i: k, off: first, at, el }, { x: f4(X / W * 100), y: f4(Y / H * 100), width: f3(Math.min(150, (el.w || Math.min(900, (el.size || 100) * 4)) / W * 100)), h: 10, text: String(label).replace(/\s*\n\s*/g, ' ').slice(0, 80) });
      });
    });
    return { els, scenes };
  }
  /* each kind of thing on its own named tracks, as few as fit: Text on top, then Graphics, Pictures, Background */
  function tracks(els, taken = () => false) {
    const out = [], rows = new Map(GROUPS.map(g => [g[0], []])); let n = 0; const id = () => { do n++; while (taken('graphics-' + n)); return 'graphics-' + n; };
    for (const e of [...els].sort((a, b) => a.start - b.start)) { const list = rows.get(group(e)); let r = list.find(x => x.end <= e.start + 1e-6); if (!r) list.push(r = { end: 0, els: [] }); r.end = e.end; r.els.push(e); }
    for (const [g, label] of GROUPS) rows.get(g).forEach((r, i, all) => { const t = { id: id(), group: 'graphics', name: label + (all.length > 1 ? ' ' + (i + 1) : '') }; t.label = t.name; out.push(t); for (const e of r.els) e.trackId = t.id; });
    return out;
  }
  /* edits made by hand stay when the film is made again: a block that is the same as before keeps its layers from the last project */
  function carry(old, made, speed = 1) {
    const was = old?.sim26?.scenes || [], kept = []; let els = made.els;
    for (const s of made.scenes) {
      const w = was.find(x => x.id === s.id && x.key && x.key === s.key); if (!w) continue; const mine = (old.elements || []).filter(e => e.sim26?.scene === s.id), bg = mine.find(isBg), sp = Number(old.speed) || 1, from = bg ? (bg.start - (bg.t0 || 0)) / sp : w.t0 ?? s.t0; if (Math.abs(from - w.t0) > .05) continue; /* moved in time by hand: those times are no longer the film's */
      const at = els.findIndex(e => e.sim26.scene === s.id), next = mine.map(e => ({ ...clone(e), start: (e.start / sp - w.t0 + s.t0) * speed, end: (e.end / sp - w.t0 + s.t0) * speed })); if (at < 0) continue;
      els = [...els.slice(0, at), ...next, ...els.slice(at).filter(e => e.sim26.scene !== s.id)]; kept.push(s.id);
    }
    return { els, scenes: made.scenes, kept };
  }

  // ---------------------------------------------------------------- layer -> what the engine draws
  const sceneBg = (e, all) => isBg(e) ? e : (all || []).find(x => isBg(x) && x.sim26.scene === e.sim26.scene) || null;
  /* seconds on the block's own clock: a piece cut off later carries on from t0, which counts like start and end */
  const clock = (e, time, speed = 1) => (time - e.start + (+e.t0 || 0)) / speed + (+e.sim26.off || 0);
  function cam(sim, d) { return sim.ty === 'full' && sim.cam ? P.camera({ camera: sim.cam }, d, sim.dir || 1, !!sim.fromHost) : null; }
  function block(e, { all = [], speed = 1, url = () => null } = {}) {
    const s = e.sim26, B = { id: s.scene, n: 1, name: s.name, t0: 0, t1: 1e5, ty: s.ty, bg: s.bg, els: [] }, bg = sceneBg(e, all), from = bg?.sim26 || s;
    if (s.ty === 'full') { B.bg = from.bg; const d = Math.max(.1, bg ? Math.max(from.d || 0, (bg.end - bg.start + (+bg.t0 || 0)) / speed) : s.d || 3); B.cam = cam(from, d); B.d = d; }
    if (isBg(e)) { B.t1 = B.d; B.bgz = s.bgz ?? (s.img ? 1 : .4); if (s.img && ['scene', 'archive'].includes(s.bg)) B.bgimg = url(s.img) || undefined; if (s.blur) B.bgblur = s.blur; if (s.pos) B.bgpos = s.pos; if (s.fx) B.fx = s.fx; return B; }
    const { img, g, svg, move, ...el } = s.el, x = { ...el, id: 'e', x: f3(e.x / 100 * W), y: f3(e.y / 100 * H), at: s.at ?? s.off ?? 0 };
    if (img) x.src = url(img) || ''; if (g && GX.G[g.name]) x.html = GX.G[g.name].draw(g.with || {}, t => Math.max(0, +((Number(t) || 0) - g.t0).toFixed(2)), 'L', x.at); else if (svg) x.html = GX.cleanSvg(svg, { id: '' }); if (x.k === 'html' && !x.html) x.html = '';
    if (move?.length) x.kf = move.map(k => [k.at, { ...(k.dx != null ? { x: f3(x.x + k.dx) } : {}), ...(k.dy != null ? { y: f3(x.y + k.dy) } : {}), ...(k.s != null ? { s: f4(k.s * (x.s || 1)) } : {}), ...(k.dr != null ? { r: f3((x.r || 0) + k.dr) } : {}) }, k.ease]);
    B.els = [x]; return B;
  }
  /* the camera runs on the background's clock: a layer moved in time stays tied to where the camera is now */
  function shiftCam(B, by) { return !B.cam?.kf || Math.abs(by) < 1e-4 ? B : { ...B, cam: { kf: B.cam.kf.map(k => [k[0] + by, k[1], k[2]]) } }; }
  function camAhead(e, all, time, speed = 1) { const bg = sceneBg(e, all); return bg && bg !== e ? clock(e, time, speed) - clock(bg, time, speed) : 0; }

  // ---------------------------------------------------------------- words inside labels and drawings
  const WORD_KEYS = { text: 'Text', label: 'Label', top: 'Top line', bottom: 'Bottom line', title: 'Title', line: 'Line', number: 'Number', value: 'Value', price: 'Price', sign: 'Sign', sub: 'Small line', from: 'From', to: 'To', name: 'Name', left_label: 'Left label', right_label: 'Right label' };
  const SKIP = new Set(['color', 'tint', 'left', 'right', 'from_side', 'dir']);
  /* the words of a drawn graphic, as fields: only text, never colours or sides */
  const words = w => Object.entries(w || {}).filter(([k, v]) => typeof v === 'string' && !SKIP.has(k) && !/^#[0-9a-f]{6}$/i.test(v) && !(k === 'from' && /^(left|right)$/.test(v))).map(([k, v]) => ({ key: k, label: WORD_KEYS[k] || pretty(k), value: v }));
  const RUN = /(<(?:text|tspan)\b[^>]*>)([^<]+)/g, un = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, c) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[c]);
  const svgWords = h => [...String(h || '').matchAll(RUN)].map(m => un(m[2]).trim()).filter(Boolean);
  function setSvgWord(h, n, value) { let k = -1; return String(h).replace(RUN, (m, tag, t) => un(t).trim() && ++k === n ? tag + GX.esc(String(value).replace(/[\u0000-\u001f]/g, ' ').slice(0, 120)) : m); }

  // ---------------------------------------------------------------- changes, checked (the panel, the canvas and the assistant all come through here)
  const BG_KINDS = Object.keys(BG_NAMES), TYPE_OF = st => Object.keys(P.TYPE).find(k => P.TYPE[k][0] === st) || null;
  function set(e, a, { all = [] } = {}) {
    const s = e.sim26, fail = m => { throw Error(m); }; if (!s) fail('That is not a film layer.');
    const mates = all.filter(x => x.sim26?.scene === s.scene);
    if (a.camera !== undefined) { if (s.ty !== 'full') fail('The camera moves only over full-screen scenes.'); const c = typeof a.camera === 'string' ? { move: a.camera } : a.camera || {}, now = s.cam || {}; if (c.move === 'storyboard') { if (s.cam0) for (const x of mates.length ? mates : [e]) x.sim26.cam = clone(s.cam0); } else { const move = c.move ?? (now.keyframes ? 'push' : now.move) ?? 'drift'; if (!P.CAMS.includes(move)) fail('camera must be one of: ' + P.CAMS.join(', ') + '.'); const next = { move, amount: num(c.amount, now.amount ?? 1, .3, 1.6) }; for (const x of mates.length ? mates : [e]) { x.sim26.cam0 ??= clone(x.sim26.cam || { move: 'drift' }); x.sim26.cam = clone(next); } } }
    if (a.x !== undefined) e.x = f4(num(a.x, e.x, -60, 160)); if (a.y !== undefined) e.y = f4(num(a.y, e.y, -60, 160));
    if (s.t === 'bg') {
      if (a.background !== undefined) { if (!BG_KINDS.includes(a.background)) fail('background must be one of: ' + BG_KINDS.join(', ') + '.'); for (const x of mates.length ? mates : [e]) x.sim26.bg = a.background; s.bgz = ['scene', 'archive'].includes(a.background) ? 1 : .4; e.text = BG_NAMES[a.background]; }
      if (a.picture !== undefined) { s.img = String(a.picture); if (!['scene', 'archive'].includes(s.bg)) for (const x of mates.length ? mates : [e]) x.sim26.bg = 'scene'; s.bgz = 1; if (a.picture_name) e.text = String(a.picture_name).slice(0, 80); }
      if (a.zoom !== undefined) s.zoom = num(a.zoom, 1, 1, 3); if (a.pan_x !== undefined) s.px = num(a.pan_x, 0, -1080, 1080); if (a.pan_y !== undefined) s.py = num(a.pan_y, 0, -1920, 1920); if (a.blur !== undefined) s.blur = num(a.blur, 0, 0, 30); fitBg(s); return e;
    }
    const el = s.el, isText = el.k === 'text' || el.k === 'count';
    if (a.text !== undefined) { const t = String(a.text).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, 200); if (el.k === 'text') { el.text = t; e.text = t.replace(/\s*\n\s*/g, ' ').slice(0, 80); } else if (el.k === 'count') { const n = Number(t.replace(/[^\d.-]/g, '')); if (!/\d/.test(t) || !Number.isFinite(n)) fail('A counter needs a number.'); el.to = n; e.text = (el.pre || '') + n + (el.suf || ''); } else { const l = labels(e); if (!l.length) fail('This layer has no words to change.'); setLabel(e, 0, t); } }
    if (a.labels !== undefined) (Array.isArray(a.labels) ? a.labels : []).forEach((t, i) => { if (t != null) setLabel(e, i, String(t)); });
    if (a.from !== undefined && el.k === 'count') el.from = num(a.from, el.from, -1e9, 1e9); if (a.prefix !== undefined && el.k === 'count') el.pre = String(a.prefix).slice(0, 8); if (a.suffix !== undefined && el.k === 'count') el.suf = String(a.suffix).slice(0, 12); if (el.k === 'count') e.text = (el.pre || '') + el.to + (el.suf || '');
    if (a.type !== undefined && isText) { if (!P.TYPE[a.type]) fail('type must be one of: ' + Object.keys(P.TYPE).join(', ') + '.'); el.st = P.TYPE[a.type][0]; delete el.c; delete el.paint; }
    if (a.color !== undefined && isText) { if (a.color == null || a.color === '') delete el.paint; else if (/^#[0-9a-f]{6}$/i.test(a.color)) el.paint = a.color; else fail('color is a hex colour like #B4496A.'); }
    if (a.size !== undefined) { if (isText) el.size = Math.round(num(a.size, el.size, 16, 900)); else if (el.g && GX.G[el.g.name]?.full) el.s = f4(num(a.size, 1, .1, 5)); else el.w = Math.round(num(a.size, el.w, 20, 2400)); }
    if (a.rotation !== undefined) el.r = f3(num(a.rotation, 0, -360, 360)); if (a.opacity !== undefined) el.op = num(a.opacity, 100, 0, 100) / 100; if (a.depth !== undefined) el.z = f3(num(a.depth, 1, 0, 2.5));
    if (a.animation !== undefined) { if (!ANIM_NAMES[a.animation] || (a.animation === 'words' && el.k !== 'text')) fail('animation must be one of: ' + Object.keys(ANIM_NAMES).join(', ') + '.'); el.an = a.animation; }
    if (a.picture !== undefined) { if (el.k !== 'img') fail('Only a picture layer can change its picture.'); el.img = String(a.picture); if (a.picture_name) e.text = String(a.picture_name).slice(0, 80); }
    if (a.edge !== undefined && el.k !== 'text') el.stk = [0, 1, 2].includes(+a.edge) ? +a.edge : 0; if (a.shadow !== undefined && el.k !== 'text') el.ds = [0, 1, 2].includes(+a.shadow) ? +a.shadow : 0; if (a.flip !== undefined && el.k === 'img') { if (a.flip) el.flip = 1; else delete el.flip; } if (a.blur !== undefined) { const b = num(a.blur, 0, 0, 40); if (b) el.blur = b; else delete el.blur; }
    if (a.move !== undefined) setMove(e, a.move); return e;
  }
  /* a zoomed background never shows an edge: the picture is 7% larger than the frame on every side */
  function fitBg(s) { const z = s.zoom || 1, mx = 540 * (z - 1) + 60 * z, my = 960 * (z - 1) + 110 * z; s.px = Math.round(clamp(s.px || 0, -mx, mx)); s.py = Math.round(clamp(s.py || 0, -my, my)); for (const k of ['px', 'py']) if (!s[k]) delete s[k]; if (z === 1) delete s.zoom; }
  function labels(e) { const el = e.sim26.el; return !el ? [] : el.g ? words(el.g.with) : el.svg ? svgWords(el.svg).map((v, i) => ({ key: i, label: i ? 'Text ' + (i + 1) : 'Text', value: v })) : []; }
  function setLabel(e, i, v) { const el = e.sim26.el, l = labels(e)[i]; if (!l) return; v = String(v).slice(0, 120); if (el.g) el.g.with[l.key] = v; else el.svg = setSvgWord(el.svg, i, v || ' '); if (!i && v) e.text = v.slice(0, 80); }
  /* a move: where it ends up, from its own place. { to_x, to_y in percent of the frame, or dx, dy in stage pixels; size (1 = same),
     turn in degrees, start, seconds, ease } or null */
  function setMove(e, m) {
    const s = e.sim26, el = s.el; if (!m) { delete el.move; return; } const old = moveOf(e) || { at: 0, d: 1, dx: 0, dy: 0, s: 1, dr: 0, ease: 'io' }, dx = m.to_x != null ? (num(m.to_x, e.x, -60, 160) - e.x) / 100 * W : num(m.dx, old.dx, -2000, 2000), dy = m.to_y != null ? (num(m.to_y, e.y, -60, 160) - e.y) / 100 * H : num(m.dy, old.dy, -3000, 3000);
    const at = num(m.start, old.at, 0, 60), d = num(m.seconds, old.d, .1, 30), ease = { io: 'io', smooth: 'io', even: 'lin', lin: 'lin', slow_end: 'out', out: 'out', back: 'back' }[m.ease ?? old.ease] || 'io';
    el.move = [{ at: f3((s.off || 0) + at), dx: 0, dy: 0, s: 1, dr: 0, ease }, { at: f3((s.off || 0) + at + d), dx: f3(dx), dy: f3(dy), s: f4(num(m.size, old.s, .05, 8)), dr: f3(num(m.turn, old.dr, -720, 720)), ease }];
  }
  function moveOf(e) { const k = e.sim26?.el?.move; if (!k?.length) return null; const a = k[0], z = k.at(-1), off = e.sim26.off || 0; return { at: f3(Math.max(0, a.at - off)), d: f3(Math.max(.1, z.at - a.at)), dx: z.dx || 0, dy: z.dy || 0, s: z.s ?? 1, dr: z.dr || 0, ease: z.ease || a.ease || 'io', simple: k.length < 3 && !a.dx && !a.dy && (a.s ?? 1) === 1 && !a.dr }; }

  /* a background picture taken apart: the picture's own place on the stage (the style draws it 7% larger than the frame on every
     side, filling it), so a cut-out lies exactly where it was in the picture. parts: [{ box: [x, y, w, h] of the picture, asset }] */
  function separated(e, r, base) {
    const s = e.sim26, aw = W * 1.14, ah = H * 1.14, k = Math.max(aw / r.width, ah / r.height), iw = r.width * k, ih = r.height * k, pos = String(s.pos || '').match(/-?[\d.]+%/g) || [], at = (v, d) => v ? parseFloat(v) / 100 : d, ox = W / 2 - aw / 2 + (aw - iw) * at(pos[0], .5), oy = H / 2 - ah / 2 + (ah - ih) * at(pos[1], .5), z = s.zoom || 1;
    const made = r.parts.map((p, i) => {
      const [x, y, w, h] = p.box, X = ox + (x + w / 2) * iw, Y = oy + (y + h / 2) * ih, c = base(e.start, e.end), { img, bgz, blur, pos: _p, fx, zoom, px, py, t, ...scene } = clone(s);
      Object.assign(c, { animation: 'none', animateOut: false, x: f4((W / 2 + (px || 0) + (X - W / 2) * z) / W * 100), y: f4((H / 2 + (py || 0) + (Y - H / 2) * z) / H * 100), width: f3(Math.min(150, w * iw * z / W * 100)), h: 10, text: String(p.asset.name || 'Cut-out').replace(/\.[^.]+$/, '').slice(0, 80), ...(e.t0 ? { t0: e.t0 } : {}) });
      c.sim26 = { ...scene, t: 'el', src: 'cut-' + (i + 1), i: 0, off: s.off || 0, at: s.off || 0, el: { k: 'img', w: f3(w * iw * z), an: 'none', img: p.asset.id, z: 1, ...(blur ? { blur } : {}) } }; return c;
    });
    s.img = r.background.id; e.text = String(r.background.name || e.text).slice(0, 80); return made;
  }

  const nameOf = e => isBg(e) ? 'Background' : { text: 'Text', count: 'Number', img: 'Picture' }[e.sim26.el.k] || (e.sim26.el.g ? pretty(e.sim26.el.g.name) : 'Drawing');
  function describe(e) {
    const s = e.sim26, el = s.el, m = !isBg(e) && moveOf(e); if (isBg(e)) return { film_layer: 'background', scene: s.name, background: s.bg, ...(s.img ? { picture: s.img } : {}), camera: s.cam?.keyframes ? 'storyboard' : s.cam?.move || 'drift' };
    const l = labels(e); return { film_layer: { text: 'text', graphic: 'graphic', picture: 'picture' }[group(e)], scene: s.name, text: e.text, ...(l.length > 1 ? { labels: l.map(x => x.value) } : {}), x: f3(e.x), y: f3(e.y), size: el.size || el.w, animation: el.an, ...(el.r ? { rotation: el.r } : {}), ...(el.k === 'text' ? { text_type: TYPE_OF(el.st) } : {}), ...(m ? { moves: { to_x: f3(e.x + m.dx / W * 100), to_y: f3(e.y + m.dy / H * 100), start: m.at, seconds: m.d } } : {}) };
  }
  return { W, H, GROUPS, BG_NAMES, ANIM_NAMES, CAM_NAMES, TYPE_NAMES, fromFilm, tracks, carry, sceneBg, clock, block, shiftCam, camAhead, isBg, group, labels, setLabel, set, setMove, moveOf, fitBg, separated, nameOf, describe, words, svgWords, setSvgWord, TYPE_OF, clone };
});
