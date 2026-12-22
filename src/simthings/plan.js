/* Sim Things style: what a storyboard is, the house rules that repair it, and the step from storyboard to what the engine
   draws. The same file runs in the app's window (live preview), in the main process (film) and in tests, so the storyboard
   you see is the film you get. Times in a storyboard are seconds on the cut; the engine works in seconds from a block's start. */
(function (root, make) { const node = typeof module === 'object' && module.exports, api = make(node ? require('./graphics.js') : root.SimGraphics); if (node) module.exports = api; else root.SimPlan = api; })(typeof globalThis !== 'undefined' ? globalThis : this, function (GX) {
  'use strict';
  const FPS = 25, W = 1080, H = 1920, PAST = .2;
  const ROUTES = ['host', 'scene', 'plate', 'archival'];
  const BGS = { white: 'white', blush: 'blush', forest: 'paperG', floor_green: 'floorG', floor_pink: 'floorP', floor_dark: 'floorD', scene: 'scene', archive: 'archive' };
  /* storyboard name -> engine class, font, usual size, letter width in em, on a dark picture */
  const TYPE = {
    lead: ['leadD', 60, .54], 'lead-white': ['leadW2', 60, .57], hero: ['heroD', 150, .58], 'hero-green': ['heroG', 150, .58], accent: ['accD', 170, .5], 'accent-green': ['accG', 170, .5], 'accent-rose': ['acc', 170, .5], 'accent-white': ['accW', 160, .5],
    number: ['numB', 360, .62], 'number-green': ['numG', 360, .62], 'number-red': ['numR', 340, .64],
    'host-lead': ['hl', 58, .57], 'host-hero': ['hh', 112, .6], 'host-accent': ['hx', 140, .5], 'host-shout': ['nahi', 200, .64], 'hero-white': ['heroW', 150, .58],
    label: ['pill', 46, .6], 'label-green': ['pillF', 46, .6], stamp: ['stamp2', 76, .72], quote: ['quote', 88, .5], neon: ['neon2', 168, .42], retro: ['retro2', 200, .5], caption: ['sub', 64, .57]
  };
  const HOST_TYPES = new Set(['host-lead', 'host-hero', 'host-accent', 'host-shout', 'neon', 'retro', 'label', 'label-green', 'quote']);
  const POP_ONLY = new Set(['label', 'label-green', 'stamp', 'quote']);
  const ANIMS = new Set('none words up slam slam2 pop fade drop slide swing rise lift grow wipe pulse walk fall neon'.split(' '));
  const CAMS = ['drift', 'push', 'pull', 'tilt_up', 'tilt_down', 'pan_left', 'pan_right', 'hold'];
  const f2 = n => +(+n).toFixed(2), f3 = n => +(+n).toFixed(3), frame = t => Math.round(t * FPS) / FPS;
  const num = (v, d, a, b) => { if (v == null || v === '') return d; v = Number(v); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
  const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
  const idOf = v => String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  const widthOf = (text, size, em) => Math.max(...String(text).split('\n').map(l => [...l].length)) * size * em;

  // ---------------------------------------------------------------- the camera (motion rules: one direction through a run, always moving)
  function driftCam(d, dir, fromHost, o) {
    o = o || {}; const vx = dir * (o.vx || 12), vy = -(o.vy || 6), s0 = o.s0 || 1.0, ds = o.ds || .012, x0 = -vx * d / 2, y0 = -vy * d / 2, oy = o.y || 0;
    const end = [d, { s: +(s0 + ds * d).toFixed(4), x: +(x0 + vx * d).toFixed(1), y: +(y0 + vy * d + oy).toFixed(1), r: +(dir * .32).toFixed(2) }, 'lin'];
    if (!fromHost || d < .9) return { kf: [[0, { s: s0, x: +x0.toFixed(1), y: +(y0 + oy).toFixed(1), r: +(-dir * .32).toFixed(2) }], end] };
    const p = .5, xp = x0 + vx * p, yp = y0 + vy * p + oy;
    return { kf: [[0, { s: +(s0 - .045).toFixed(4), x: +(xp - dir * 10).toFixed(1), y: +(yp + 6).toFixed(1), r: +(-dir * .45).toFixed(2) }], [p, { s: +(s0 + ds * p).toFixed(4), x: +xp.toFixed(1), y: +yp.toFixed(1), r: +(-dir * .28).toFixed(2) }, 'out'], end] };
  }
  function camera(b, d, dir, fromHost) {
    const c = b.camera || {}, m = c.move || 'drift', k = num(c.amount, 1, .3, 1.6), two = (a, z, e) => ({ kf: [[0, a], [f3(d), z, e || 'lin']] });
    if (Array.isArray(c.keyframes) && c.keyframes.length > 1) return { kf: c.keyframes.map(q => [f3(q.at), { s: q.s, x: q.x, y: q.y, r: q.r }, q.ease]) };
    if (m === 'push') return two({ s: 1.02, x: -8 * dir, y: 10, r: -.2 * dir }, { s: f3(1.02 + .1 * k), x: 10 * dir, y: -14, r: .25 * dir });
    if (m === 'pull') return two({ s: f3(1.02 + .12 * k), x: -20 * dir, y: 30, r: -.3 * dir }, { s: 1.02, x: 14 * dir, y: 0, r: .3 * dir });
    if (m === 'tilt_up') return two({ s: 1.12, x: 0, y: 150 * k, r: -.3 }, { s: 1.04, x: 0, y: -30 * k, r: .2 });
    if (m === 'tilt_down') return two({ s: 1.04, x: 0, y: -60 * k, r: .2 }, { s: 1.12, x: 0, y: 130 * k, r: -.3 });
    if (m === 'pan_right') return two({ s: 1.1, x: -60 * k, y: 24, r: -.3 }, { s: 1.08, x: 60 * k, y: 0, r: .3 });
    if (m === 'pan_left') return two({ s: 1.1, x: 60 * k, y: 24, r: .3 }, { s: 1.08, x: -60 * k, y: 0, r: -.3 });
    if (m === 'hold') return driftCam(d, dir, fromHost, { vx: 4, vy: 2, ds: .006 });
    return driftCam(d, dir, fromHost);
  }

  // ---------------------------------------------------------------- the checker: repairs what it can, says what it cannot
  /* ctx: { duration, words: [{ text, start, end }], shots: [{ t0, t1, kind, hair }], images: { id: {...} } } */
  function check(input, ctx) {
    const notes = [], say = (block, text, level) => notes.push({ block, text, level: level || 'fixed' }), dur = ctx.duration, words = ctx.words || [], shots = ctx.shots || [], cuts = shots.slice(1).map(s => s.t0);
    const P = input && typeof input === 'object' ? input : {}, images = [], imageIds = new Set();
    for (const m of (Array.isArray(P.images) ? P.images : []).slice(0, 40)) { if (!m || typeof m !== 'object') continue; const id = idOf(m.id); if (!id || imageIds.has(id)) continue; imageIds.add(id); images.push({ id, kind: ['cast', 'prop', 'set', 'archive'].includes(m.kind) ? m.kind : 'prop', name: str(m.name, 60) || id, prompt: str(m.prompt, 1500), ...(m.like ? { like: idOf(m.like) } : {}) }); }
    const wordAt = t => { let best = null; for (const w of words) { const d = Math.abs(w.start - t); if (d < .14 && (!best || d < best.d)) best = { d, t: w.start }; } return best ? best.t : t; };
    let raw = (Array.isArray(P.blocks) ? P.blocks : []).filter(b => b && typeof b === 'object').slice(0, 90).map((b, i) => ({ b, t0: num(b.t0, null, 0, dur), t1: num(b.t1, null, 0, dur), i }));
    if (raw.some(r => r.t0 == null)) throw Error('Every block needs t0, the second it starts.');
    raw.sort((a, z) => a.t0 - z.t0 || a.i - z.i); if (!raw.length) throw Error('The storyboard has no blocks.');
    raw = raw.filter((r, i) => !i || r.t0 - raw[i - 1].t0 > .3 || (say(str(r.b.name, 60), 'Started at the same moment as the block before it, so it was left out.'), false));
    // ---- edges: one block ends where the next starts; back to the person only on a cut, under the graphic
    const route = r => ROUTES.includes(r.b.route) ? r.b.route : r.b.route === 'split' ? 'plate' : 'host', edge = raw.map((r, i) => i ? frame(wordAt(r.t0)) : 0); edge.push(frame(dur));
    for (let i = 1; i < raw.length; i++) {
      const from = route(raw[i - 1]), to = route(raw[i]), t = edge[i]; if (from === 'host' || to !== 'host') continue;
      const end = edge[i + 1], near = cuts.filter(c => c >= t - .6 && c <= t + 1.3 && end - (c + PAST) >= .9).sort((a, z) => Math.abs(a - t) - Math.abs(z - t))[0];
      if (near != null) edge[i] = frame(near + PAST); else say(raw[i].b.id || 'b' + (i + 1), 'Comes back to the person mid-shot. Start it just after a cut (' + (cuts.filter(c => Math.abs(c - t) < 4).map(c => c.toFixed(2)).join(', ') || 'none near') + ').', 'look');
      // a short piece of one framing that then cuts again: keep the scene over it
    }
    for (let i = raw.length - 1; i > 0; i--) if (edge[i + 1] - edge[i] < .6) { edge[i] = frame(Math.max(edge[i - 1] + .6, edge[i + 1] - .6)); }
    const used = new Set(), blocks = raw.map((r, i) => {
      const b = r.b, t0 = f2(edge[i]), t1 = f2(edge[i + 1]), ty = route(r); let id = idOf(b.id) || 'b' + (i + 1); while (used.has(id)) id += 'x'; used.add(id);
      const out = { id, t0, t1, route: ty, name: str(b.name, 60) || 'Block ' + (i + 1), line: str(b.line, 400) || words.filter(w => w.start >= t0 - .05 && w.start < t1 - .05).map(w => w.text).join(' ').slice(0, 400), see: str(b.see, 600), text: str(b.text, 160), sound: str(b.sound, 200) };
      const d = t1 - t0, log = (t, l) => say(id, t, l); if (d > 6.5) log('Runs ' + d.toFixed(1) + ' s. The eye wants a new picture every 2 to 4 seconds.', 'look');
      if (ty !== 'host') {
        out.bg = BGS[b.bg] ? b.bg : ty === 'archival' ? 'archive' : 'white'; const pic = idOf(b.picture); if (pic) { if (imageIds.has(pic) || ctx.images?.[pic]) { out.picture = pic; if (out.bg !== 'archive') out.bg = 'scene'; } else log('Its background picture "' + pic + '" is not in the picture list.', 'look'); } else if (out.bg === 'scene') { out.bg = 'blush'; log('A scene needs a background picture; a blush plate is used until it has one.', 'look'); }
        if (out.picture) { out.blur = num(b.blur, 0, 0, 12); out.pos = /^\d{1,3}% \d{1,3}%$/.test(b.pos || '') ? b.pos : undefined; }
        const c = b.camera && typeof b.camera === 'object' ? b.camera : { move: b.camera }; out.camera = { move: CAMS.includes(c.move) ? c.move : 'drift', ...(c.amount != null ? { amount: num(c.amount, 1, .3, 1.6) } : {}) };
        if (Array.isArray(c.keyframes) && c.keyframes.length > 1) out.camera.keyframes = c.keyframes.slice(0, 6).map((k, j, l) => ({ at: j === 0 ? 0 : j === l.length - 1 ? f3(d) : f3(num(k.at, d / 2, .1, d)), s: num(k.s, 1, .95, 1.4), x: num(k.x, 0, -240, 240), y: num(k.y, 0, -300, 300), r: num(k.r, 0, -3, 3), ease: ['lin', 'out', 'io', 'in', 'back'].includes(k.ease) ? k.ease : 'lin' }));
        if (ty === 'archival' || ['archival', 'vhs'].includes(b.fx)) out.fx = b.fx === 'vhs' ? 'vhs' : 'archival';
      }
      const shot = shots.filter(s => s.t0 <= t0 + .12).at(-1), hairs = shots.filter(s => s.t1 > t0 + .05 && s.t0 < t1 - .05 && s.hair).map(s => s.hair), hair = hairs.length ? Math.min(...hairs) : 560;
      const els = []; let n = 0; out.els = els;
      for (const e of (Array.isArray(b.els) ? b.els : []).slice(0, 26)) {
        if (!e || typeof e !== 'object') continue; const kind = ['text', 'count', 'image', 'graphic', 'svg'].includes(e.kind) ? e.kind : e.text != null ? 'text' : null; if (!kind) continue; n++;
        const x = { kind, id: idOf(e.id) || 'e' + n }; while (els.some(q => q.id === x.id)) x.id += 'x';
        let at = num(e.at, t0, t0 - 2, t1 + 2); if (at > t1 - .12) { if (kind === 'text' || kind === 'count') { log('"' + str(e.text || e.to, 30) + '" arrived after the block ended; it now lands earlier.'); } at = Math.max(t0, t1 - .45); } at = Math.max(t0, ['text', 'count', 'graphic'].includes(kind) && at > t0 + .05 ? wordAt(at) : at); x.at = f2(at); if (e.until != null) { const u = num(e.until, t1, t0, t1); if (u > at + .2 && u < t1 - .05) x.until = f2(u); }
        x.x = num(e.x, 540, -700, 1780); x.y = num(e.y, 960, -700, 2600); x.z = num(e.z, kind === 'text' || kind === 'count' ? (ty === 'host' ? 0 : out.picture ? .3 : 1.15) : 1, 0, 2.4); if (ty === 'host') x.z = 0; x.r = num(e.r, 0, -190, 190); if (e.hand) x.hand = true; /* put there by the person: it stays exactly there */
        if (e.shake) x.shake = { at: f2(num(e.shake.at, at + .04, t0, t1)), d: num(e.shake.d, .6, .1, 2), amp: num(e.shake.amp, 8, 1, 24) };
        let an = ANIMS.has(e.an) ? e.an : kind === 'text' ? 'words' : kind === 'image' ? 'rise' : 'pop';
        if (kind === 'text') {
          x.text = str(e.text, 90); if (!x.text) continue; x.type = TYPE[e.type] ? e.type : ty === 'host' ? 'host-lead' : 'lead';
          if (ty === 'host' && !HOST_TYPES.has(x.type)) x.type = /accent/.test(x.type) ? 'host-accent' : /hero|number|stamp/.test(x.type) ? 'host-hero' : 'host-lead'; else if (ty !== 'host' && /^host-/.test(x.type)) x.type = { 'host-lead': 'lead', 'host-hero': 'hero', 'host-accent': 'accent', 'host-shout': 'hero' }[x.type];
          const T = TYPE[x.type]; x.size = num(e.size, T[1], 30, 420); if (x.text.split(/\s+/).length > 7) log('"' + x.text.slice(0, 40) + '" is a subtitle, not a headline. Keep it to 2 to 4 words.', 'look');
          // words never run into the edges: smaller type, then nothing else
          const room = 2 * Math.min(x.x - 46, 1034 - x.x), pad = POP_ONLY.has(x.type) ? 90 : 0, w = widthOf(x.text, x.size, T[2]) + pad; if (!x.hand && w > room * 1.07 && room > 200) { const s = Math.floor(x.size * (room - pad) / (w - pad)); log('"' + x.text.slice(0, 30) + '" was wider than the frame; type size ' + x.size + ' became ' + s + '.'); x.size = Math.max(30, s); }
          an = POP_ONLY.has(x.type) ? (['slam', 'slam2'].includes(an) ? 'slam2' : an === 'none' ? 'none' : 'pop') : an === 'slam' ? 'slam2' : ['up', 'fade'].includes(an) ? 'words' : an;
          const h = x.size * (x.text.split('\n').length) * 1.02 + (POP_ONLY.has(x.type) ? 36 : 0); let y = x.y;
          if (!x.hand && ty === 'host' && !POP_ONLY.has(x.type)) { const low = hair + 8 - (h / 2 - x.size * .14); if (y > low) { const to = Math.max(242 + h / 2, low); if (Math.abs(to - y) > 4) { log('"' + x.text.slice(0, 30) + '" would touch the hair; it sits higher.'); y = to; } if (to > low + 2 && x.size > 70) { const s = Math.max(70, Math.round(2 * (hair - 26 - 242) * .9)); if (s < x.size) { x.size = s; y = 242 + s / 2; } } } }
          if (!x.hand) y = Math.max(242 + h / 2, Math.min(1556 - h / 2, y)); x.y = Math.round(y);
        } else if (kind === 'count') {
          x.from = num(e.from, 0, -1e12, 1e12); x.to = num(e.to, 100, -1e12, 1e12); x.prefix = str(e.prefix, 4); x.suffix = str(e.suffix, 8); x.seconds = num(e.seconds, .6, .2, 2.5); x.type = /^number/.test(e.type || '') ? e.type : 'number'; if (ty === 'host') { x.type = 'number'; }
          const T = TYPE[x.type], s = x.prefix + Math.max(Math.abs(x.from), Math.abs(x.to)) + x.suffix; x.size = num(e.size, T[1], 60, 440); const room = 2 * Math.min(x.x - 46, 1034 - x.x), w = widthOf(s, x.size, T[2]); if (!x.hand && w > room && room > 200) x.size = Math.max(60, Math.floor(x.size * room / w)); an = 'none'; x.y = x.hand ? Math.round(x.y) : Math.round(Math.max(242 + x.size * .42, Math.min(1556 - x.size * .42, x.y)));
          if (ty === 'host' && !x.hand) { const low = hair - 30 - x.size * .42; x.y = Math.max(242 + x.size * .42, Math.min(low, x.y)); }
        } else if (kind === 'image') {
          x.image = idOf(e.image); if (!imageIds.has(x.image) && !ctx.images?.[x.image]) { log('Picture "' + x.image + '" is not in the picture list.', 'look'); continue; } x.w = num(e.w, 520, 40, 2400);
          x.edge = e.edge === 0 || e.edge === false ? 0 : num(e.edge, 1, 0, 2); x.shadow = e.shadow === false ? 0 : num(e.shadow, 1, 0, 2); x.blur = num(e.blur, 0, 0, 24); if (e.flip) x.flip = true; if (e.circle) x.circle = true; x.op = num(e.op, 1, 0, 1);
        } else if (kind === 'graphic') {
          x.graphic = String(e.graphic || ''); const g = Object.hasOwn(GX.G, x.graphic) ? GX.G[x.graphic] : null; if (!g) { log('There is no graphic called "' + x.graphic.slice(0, 30) + '".', 'look'); continue; }
          x.with = JSON.parse(JSON.stringify(e.with && typeof e.with === 'object' && !Array.isArray(e.with) ? e.with : {}).slice(0, 6000).replace(/^(?![\s\S]*\}$)[\s\S]*$/, '{}'));
          if (g.full) { x.x = 540; x.y = 960; x.w = 1080; if (!['pulse', 'fade', 'grow'].includes(an)) an = 'none'; if (['fade', 'halves'].includes(x.graphic)) { x.z = 0; } if (x.graphic === 'fade') x.at = t0; } else x.w = num(e.w, g.w, 40, 1600);
          if (['stamp'].includes(x.graphic) && ['words', 'pop', 'up'].includes(an)) an = 'slam'; if (['sound_waves', 'sparkles', 'money', 'route', 'people', 'bars', 'line_chart', 'ruler', 'ring'].includes(x.graphic)) an = 'none'; x.op = num(e.op, 1, 0, 1);
        } else { x.svg = GX.cleanSvg(e.svg); if (!x.svg) { log('A custom drawing could not be read.', 'look'); continue; } x.svg = String(e.svg).slice(0, 60000); x.w = num(e.w, 400, 40, 1600); x.edge = num(e.edge, 0, 0, 2); x.shadow = e.shadow === false ? 0 : num(e.shadow, 1, 0, 2); }
        if (an === 'words' && kind !== 'text') an = 'pop'; x.an = an;
        if (['slide', 'swing'].includes(an)) { x.fromx = num(e.fromx, x.x > 540 ? 520 : -520, -1400, 1400); if (an === 'swing') x.fromr = num(e.fromr, x.x > 540 ? 30 : -30, -90, 90); if (e.fromy != null) x.fromy = num(e.fromy, 0, -1400, 1400); }
        if (Array.isArray(e.move) && e.move.length) x.move = e.move.slice(0, 6).map(k => ({ at: f2(num(k.at, at, t0, t1)), ...(k.x != null ? { x: num(k.x, x.x, -1500, 2600) } : {}), ...(k.y != null ? { y: num(k.y, x.y, -1500, 3400) } : {}), ...(k.s != null ? { s: num(k.s, 1, .2, 3) } : {}), ...(k.r != null ? { r: num(k.r, 0, -90, 90) } : {}), ease: ['lin', 'out', 'io', 'in', 'back'].includes(k.ease) ? k.ease : 'out' })).sort((a, z) => a.at - z.at);
        els.push(x);
      }
      // lines that were pushed up to clear the hair never land on each other: smaller type, one under the other
      if (ty === 'host') {
        const tall = e => e.size * (e.text.split('\n').length * 1.02 - .28), lines = els.filter(e => e.kind === 'text' && !e.hand && !POP_ONLY.has(e.type) && Math.abs(e.x - 540) < 260).sort((p, q) => p.at - q.at || p.y - q.y), both = (p, q) => p.at < (q.until ?? t1) && q.at < (p.until ?? t1);
        const cross = (p, q) => both(p, q) && Math.min(p.y + tall(p) / 2, q.y + tall(q) / 2) - Math.max(p.y - tall(p) / 2, q.y - tall(q) / 2) > 2, groups = [];
        for (const e of lines) { const g = groups.find(g => g.some(q => both(q, e))); if (g) g.push(e); else groups.push([e]); }
        for (const g of groups) if (g.some((p, k) => g.slice(k + 1).some(q => cross(p, q)))) {
          const gap = 18, room = Math.max(120, hair + 8 - 250) - gap * (g.length - 1), k = Math.min(1, room / g.reduce((n, e) => n + tall(e), 0)); let y = 250;
          for (const e of g) { e.size = Math.min(e.size, Math.max(/lead/.test(e.type) ? 46 : 66, Math.floor(e.size * k))); e.y = Math.round(Math.max(242 + e.size * .51, y + tall(e) / 2)); y = e.y + tall(e) / 2 + gap; } log('There is little room above the hair, so the lines are smaller and sit one under the other.');
        }
      }
      if (ty !== 'host' && !out.picture) { const first = els.filter(e => e.at <= t0 + .08).length; if (!first && els.length) { const e = els.slice().sort((a, z) => a.at - z.at)[0]; if (e.at - t0 < 1.4 || !i) { e.at = t0; log('The plate opened empty; its first part now arrives on the cut.'); } else log('The plate is empty for ' + (e.at - t0).toFixed(1) + ' s.', 'look'); } }
      if (!els.length && ty !== 'host' && !out.picture) log('This plate has nothing on it.', 'look');
      /* a set still to be made, with nothing standing in it: its people and things would end up painted into one picture */
      if (ty === 'scene' && out.picture && !ctx.images?.[out.picture] && images.some(m => m.id === out.picture && m.kind === 'set' && m.prompt) && !els.some(e => e.kind === 'image')) log('Nothing stands in this scene. Keep the set empty and put its characters and things over it as cast and prop pictures, so each can move.', 'look');
      if (Array.isArray(b.sfx)) out.sfx = b.sfx.slice(0, 8).filter(s => s && typeof s === 'object' && str(s.find, 60)).map(s => ({ at: f2(num(s.at, t0, Math.max(0, t0 - 2.5), t1)), find: str(s.find, 60), db: num(s.db, -14, -40, 0), ...(s.seconds ? { seconds: num(s.seconds, 1, .1, 6) } : {}), ...(s.ends_here ? { ends_here: true } : {}) }));
      return out;
    });
    const hosts = blocks.filter(b => b.route === 'host').reduce((n, b) => n + b.t1 - b.t0, 0); if (blocks.length > 4 && hosts > dur * .75) say('', 'The person is on screen for ' + Math.round(100 * hosts / dur) + '% of the film. The style alternates with scenes and plates every 2 to 4 seconds.', 'look');
    // 0.19.1: the person carries the hooks, jokes and punchlines; a storyboard that hides them for long gets sent back
    if (blocks.length > 4 && dur > 15) {
      let gap = 0, longest = 0, from = 0, at = 0; for (const b of blocks) { if (b.route === 'host') gap = 0; else { if (!gap) from = b.t0; gap += b.t1 - b.t0; if (gap > longest) { longest = gap; at = from; } } }
      if (!hosts) say('', 'The person is never on screen. Give them the hook, the jokes, the punchlines and the closing question as host blocks: about a quarter to a third of the film, never more than 20 seconds apart.', 'look');
      else if (hosts < dur * .15) say('', 'The person is on screen for only ' + Math.round(100 * hosts / dur) + '% of the film. Give them more of the hooks, jokes and punchlines as host blocks: about a quarter to a third of the film.', 'look');
      if (hosts && longest > 20) say('', 'The person is off screen for ' + Math.round(longest) + ' seconds from ' + at.toFixed(1) + ' s. Bring them back for a joke or a punchline at least every 20 seconds.', 'look');
    }
    // 0.19.1: real people are never generated. A cast picture labelled with a person's own name (two capitalised words that
    // are not roles) is sent back: the film may name them in type, but the picture is an unnamed, invented figure.
    for (const m of images) if (named(m)) say('', 'The picture "' + m.name + '" is named after a person. Real people are never generated: rename it to a role (for example "First motel owner") and describe an unnamed, invented figure in its prompt. Their name may still appear as text.', 'look');
    /* 0.21: what a viewer notices first in a finished film, said on the storyboard so it is fixed before anything renders:
       one background or one big cut-out carried through many scenes, a scene with almost nothing in it, type too small for a phone */
    { const drawn = blocks.filter(b => b.route !== 'host'), by = new Map(), cast = new Map(), big = e => e.kind === 'image' && (+e.w || 0) >= 450;
      for (const b of drawn) { if (b.picture) by.set(b.picture, [...(by.get(b.picture) || []), b]); for (const im of new Set(b.els.filter(big).map(e => e.image))) cast.set(im, (cast.get(im) || 0) + 1); }
      for (const [id, bs] of by) if (bs.length > 2 && bs.length >= drawn.length * .15) say(bs[2].id, 'The background "' + id + '" is used in ' + bs.length + ' scenes, so the film looks repeated. Give the later scenes their own set, a different angle of it, or a plain plate.', 'look');
      for (const [id, n] of cast) if (n > 4 && n > drawn.length * .35) say('', 'The picture "' + id + '" fills the frame in ' + n + ' scenes. Vary it: another pose, a smaller size, or a prop or a number in its place.', 'look');
      for (const b of drawn) { const vis = b.els.filter(e => e.kind === 'image' || e.kind === 'text');
        if (b.t1 - b.t0 > 2 && vis.length < (b.picture ? 1 : 2)) say(b.id, 'This scene (' + b.t0.toFixed(1) + ' to ' + b.t1.toFixed(1) + ' s) has almost nothing in it and will look empty. Add the picture and the words that carry its line.', 'look');
        for (const e of b.els) if (e.kind === 'text' && +e.size > 0 && +e.size < 44 && String(e.text || '').trim().length > 3) say(b.id, 'The text "' + String(e.text).slice(0, 30) + '" is too small for a phone (size ' + e.size + '). Use at least 48, or fewer words.', 'look'); } }
    return { plan: { title: str(P.title, 80), images, blocks }, notes };
  }

  // ---------------------------------------------------------------- storyboard -> what the engine draws
  /* the drift keeps one direction through a run of full-screen blocks and turns after each visit to the person */
  function runs(plan) { let dir = 1, prevFull = false; return plan.blocks.map((b, i) => { const full = b.route !== 'host'; if (full && !prevFull && i) dir = -dir; const r = { full, dir, fromHost: full && !prevFull && i > 0 }; prevFull = full; return r; }); }
  /* url(id) gives a picture's address or null; a missing picture is drawn as a labelled box in the storyboard */
  function compile(plan, { url = () => null } = {}) {
    const name = new Map(plan.images.map(m => [m.id, m])), run = runs(plan);
    return plan.blocks.map((b, i) => {
      const d = f3(b.t1 - b.t0), { full, dir, fromHost } = run[i], A = t => f2(Math.max(0, (Number(t) || 0) - b.t0));
      const o = { id: b.id, n: i + 1, name: b.name, t0: b.t0, t1: b.t1, ty: full ? 'full' : 'host', bg: full ? BGS[b.bg] || 'white' : 'white', vo: b.line, look: b.see, els: [] };
      if (full) {
        o.bgz = b.picture ? 1 : .4; o.cam = camera(b, d, dir, fromHost); if (b.fx) o.fx = b.fx; if (b.blur) o.bgblur = b.blur; if (b.pos) o.bgpos = b.pos;
        if (b.picture) { const u = url(b.picture); if (u) o.bgimg = u; else { o.bg = 'blush'; o.els.push({ id: 'ph-bg', k: 'ph', x: 540, y: 1180, w: 900, h: 1180, at: 0, an: 'none', z: 1, label: name.get(b.picture)?.name || b.picture, prompt: 'Background picture' }); } }
      }
      for (const e of b.els) {
        const at = A(e.at), x = { id: e.id, x: e.x, y: e.y, at, an: e.an, z: e.z }; if (e.until != null) x.ot = A(e.until); if (e.r) x.r = e.r; if (e.op != null && e.op !== 1) x.op = e.op; if (e.shake) x.shake = { at: A(e.shake.at), d: e.shake.d, amp: e.shake.amp };
        if (e.fromx != null) x.fromx = e.fromx; if (e.fromr != null) x.fromr = e.fromr; if (e.fromy != null) x.fromy = e.fromy;
        if (e.move) x.kf = e.move.map(k => { const v = {}; for (const q of ['x', 'y', 's', 'r']) if (k[q] != null) v[q] = k[q]; return [A(k.at), v, k.ease]; });
        if (e.kind === 'text') Object.assign(x, { k: 'text', st: TYPE[e.type][0], text: e.text, size: e.size });
        else if (e.kind === 'count') Object.assign(x, { k: 'count', st: TYPE[e.type][0], text: '0', from: e.from, to: e.to, pre: e.prefix, suf: e.suffix, cd: e.seconds, size: e.size, ...(full ? {} : { c: '#fff' }) });
        else if (e.kind === 'image') { const u = url(e.image); if (u) Object.assign(x, { k: 'img', src: u, w: e.w, stk: e.edge, ds: e.shadow, ...(e.blur ? { blur: e.blur } : {}), ...(e.flip ? { flip: 1 } : {}), ...(e.circle ? { circ: '#D37897' } : {}) }); else Object.assign(x, { k: 'ph', w: e.w, h: Math.round(Math.min(e.w * 1.25, 1100)), label: name.get(e.image)?.name || e.image, prompt: '', an: 'none' }); }
        else if (e.kind === 'graphic') Object.assign(x, { k: 'html', w: e.w, html: GX.G[e.graphic].draw(e.with || {}, A, b.id + e.id, at) });
        else Object.assign(x, { k: 'html', w: e.w, ds: e.shadow, stk: e.edge || 0, html: GX.cleanSvg(e.svg, { at: A, id: b.id + e.id }) });
        o.els.push(x);
      }
      return o;
    });
  }
  const pictures = b => [...new Set([b.picture, ...b.els.filter(e => e.kind === 'image').map(e => e.image)].filter(Boolean))];
  /* the moment that stands for a block: just before it ends, when everything has arrived */
  const stillAt = b => { const last = Math.max(b.t0, ...b.els.filter(e => e.until == null || e.until > b.t1 - .3).map(e => e.at)); return frame(Math.min(b.t1 - .06, Math.max(last + .55, b.t0 + (b.t1 - b.t0) * .6))); };
  /* safe zones, measured on the drawn frame (motion rules §4) */
  function zones(boxes, block) {
    const out = []; for (const r of boxes || []) { if (!r.text) continue; const e = block.els.find(x => x.id === r.id), what = '"' + String(e?.text || e?.to || r.id).slice(0, 28) + '"';
      if (r.y0 < 232) out.push(what + ' is under the app header.'); if (r.y1 > 1566) out.push(what + ' is under the caption.'); if (r.x0 < 34 || r.x1 > 1046) out.push(what + ' touches the edge.'); else if (r.x1 > 968 && r.y1 > 720 && r.y0 < 1560) out.push(what + ' is under the buttons on the right.'); } return out;
  }

  // ---------------------------------------------------------------- without an AI: the style's rules on the spoken words
  const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been it its this that these those as into than then so if not no i you he she we they my your our their me him her us them do does did have has had will would can could should just very really also actually basically like okay ok right well there here what which who how why when where ka ki ke ko se hai hain tha thi the aur toh to bhi hi ye yeh woh vo mein main hum aap nahi kya koi ek par pe'.split(' '));
  const keyOf = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}₹$%]/gu, '');
  const tidy = s => String(s).replace(/^[\s"'“‘(,;:-]+|[\s,;:)-]+$/g, '');
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  function rules(ctx) {
    const W0 = (ctx.words || []).filter(w => keyOf(w.text)), dur = ctx.duration, cuts = (ctx.shots || []).slice(1).map(s => s.t0), chunks = []; let cur = [];
    if (!W0.length) throw Error('No speech was found in this video.');
    W0.forEach((w, i) => { cur.push(w); const next = W0[i + 1], len = (next ? next.start : w.end) - cur[0].start, stop = /[.?!।]$/.test(w.text), soft = /[,;:]$/.test(w.text) || (next && next.start - w.end > .3); if (!next || (stop && len > 1.1) || (soft && len > 2.2) || len > 3.8) { chunks.push(cur); cur = []; } });
    const NUM = /^(₹|\$|rs\.?)?\d[\d,.]*(%|x|k|l|cr|m|bn)?$/i, UNIT = { percent: '%', '%': '%', lakh: ' lakh', lakhs: ' lakh', crore: ' Cr', crores: ' Cr', million: 'M', billion: 'B', times: 'x', years: ' years', year: '', days: ' days', rupees: '', kg: ' kg', km: ' km', mm: ' mm' };
    let lastFull = true; const blocks = [];
    // "35 50 lakhs": the second number of a pair carries the unit
    const isNum = w => !!w && NUM.test(tidy(w.text).replace(/[.?!]$/, '')), number = ws => { const i = ws.findIndex(isNum); return i >= 0 && isNum(ws[i + 1]) ? i + 1 : i; };
    // a lead starts at its own phrase, never in the middle of the one before; a tail never ends on a small word
    const phrase = (ws, hi) => { let i = hi; while (i > 0 && hi - i < 5 && !/[.?!।,;:]$/.test(ws[i - 1].text)) i--; return i; };
    const tail = l => { const x = [], of = l.findIndex(isNum); if (of > 0 && /^(out of|in|of)$/i.test(l.slice(0, of).map(w => tidy(w.text)).join(' '))) return l.slice(0, of + 1); for (const w of l) { if (NUM.test(tidy(w.text).replace(/[.?!]$/, ''))) break; x.push(w); if (/[.?!।,;:]$/.test(w.text)) break; } while (x.length && STOP.has(keyOf(x.at(-1).text))) x.pop(); return x; };
    chunks.forEach((ws, i) => {
      const t0 = i ? ws[0].start : 0, content = ws.filter(w => !STOP.has(keyOf(w.text))), ni = number(ws), q = /\?$/.test(ws.at(-1).text);
      const heroW = (content.length ? content : ws).slice(-2).filter((w, k, l) => l.length < 2 || ws.indexOf(l[1]) - ws.indexOf(l[0]) === 1 || w === l.at(-1)), hi = ws.indexOf(heroW[0]), from = phrase(ws, hi), lead = tidy(ws.slice(from, hi).map(w => w.text).join(' ')), hero = cap(tidy(heroW.map(w => w.text).join(' '))), name = cap(tidy(ws.map(w => w.text).join(' ')).slice(0, 40));
      if (ni >= 0 && !lastFull) {
        const w = ws[ni], m = /^(₹|\$|rs\.?)?([\d,]*\.?\d+)(%|x|k|l|cr|m|bn)?/i.exec(tidy(w.text)), to = parseFloat(m[2].replace(/,/g, '')), u = UNIT[keyOf(ws[ni + 1]?.text || '')], year = to >= 1900 && to <= 2099 && !m[1] && !m[3], pct = (m[3] || u || '').trim() === '%', money = !!m[1] || /rupee|lakh|crore|dollar/i.test(ws[ni + 1]?.text || ''), after = tidy(tail(ws.slice(ni + (u != null ? 2 : 1), ni + 5)).map(x => x.text).join(' ')), pair = ni > 0 && isNum(ws[ni - 1]) ? parseFloat(tidy(ws[ni - 1].text).replace(/[^\d.]/g, '')) : null, before = tidy(ws.slice(Math.min(phrase(ws, ni), ni), pair == null ? ni : ni - 1).map(x => x.text).join(' '));
        const els = before ? [{ kind: 'text', type: 'lead', text: cap(before), x: 540, y: 310, at: t0 }] : [];
        if (year) els.push({ kind: 'text', type: 'accent', text: String(to), x: 540, y: 560, at: w.start, size: 300, an: 'slam2' }); else els.push({ kind: 'count', type: blocks.length % 2 ? 'number' : 'number-green', from: pair != null && pair < to ? pair : to > 1000 ? Math.round(to * .97) : 0, to, prefix: m[1] ? (/^rs/i.test(m[1]) ? '₹' : m[1]) : '', suffix: m[3] || (u && u.length < 3 ? u : ''), x: 540, y: 600, at: w.start, seconds: .45 });
        if (u && u.length > 2 && !year) els.push({ kind: 'text', type: 'hero', text: u.trim(), x: 540, y: 860, at: ws[ni + 1].start, size: 120 }); if (after) els.push({ kind: 'text', type: 'accent', text: after, x: 540, y: u && u.length > 2 ? 1010 : 900, at: ws[Math.min(ws.length - 1, ni + (u != null ? 2 : 1))].start, size: 110, an: 'slam2' });
        els.push(pct ? { kind: 'graphic', graphic: 'people', x: 540, y: 1280, w: 760, at: w.start, with: { total: 10, on: Math.round(to / 10), on_at: w.start + .5 } } : money ? { kind: 'graphic', graphic: 'money', at: w.start, z: 1.2, with: { sign: m[1] === '$' ? '$' : '₹', notes: [[-120, 1500, 200, 1000, 300, 1200, w.start, -14], [1200, 1600, 900, 1100, 800, 1330, w.start + .12, 12], [540, 2100, 420, 1600, 520, 1440, w.start + .24, 8]] } } : year ? { kind: 'graphic', graphic: 'calendar', x: 540, y: 1180, w: 300, at: w.start, an: 'pop', r: -5, with: { top: 'YEAR', number: String(to) } } : { kind: 'graphic', graphic: 'bracket', x: 540, y: 1180, w: 640, at: w.start + .3, an: 'fade', with: { width: 640, label: '' } });
        blocks.push({ name, t0, route: 'plate', bg: blocks.length % 3 ? 'white' : 'blush', see: 'Plate: the number counts up on the word.', text: to + '', els }); lastFull = true; return;
      }
      const long = ws.at(-1).end - t0 > 1.4, plate = !lastFull && i > 1 && i < chunks.length - 1 && long && blocks.length % 3 === 2 && cuts.some(c => Math.abs(c - (chunks[i + 1]?.[0].start ?? dur)) < 1.2);
      const els = plate
        ? [...(lead ? [{ kind: 'text', type: 'lead', text: cap(lead), x: 540, y: 620, at: t0 }] : []), { kind: 'text', type: q ? 'hero' : 'accent', text: hero, x: 540, y: 790, at: lead ? heroW[0].start : t0, size: 180, an: 'slam2' }, { kind: 'graphic', graphic: 'sparkles', at: heroW[0].start, with: { color: 'rose', points: [[250, 980, 34, heroW[0].start + .1], [820, 600, 28, heroW[0].start + .2], [760, 1010, 22, heroW[0].start + .3]] } }]
        : [...(lead ? [{ kind: 'text', type: 'host-lead', text: cap(lead), x: 540, y: 282, at: ws[from].start, an: 'words' }] : []), { kind: 'text', type: blocks.length % 3 === 1 ? 'host-hero' : 'host-accent', text: hero, x: 540, y: lead ? 388 : 340, at: heroW[0].start, size: 130, an: 'slam2' }];
      blocks.push({ name, t0, route: plate ? 'plate' : 'host', bg: 'blush', see: plate ? 'Plate: the line builds, the key word slams.' : 'On camera, with the key word above the head.', text: hero, els }); lastFull = plate;
    });
    blocks.forEach((b, i) => { b.id = 'b' + (i + 1); b.t1 = blocks[i + 1] ? blocks[i + 1].t0 : dur; });
    return { title: '', images: [], blocks };
  }
  // 0.19.1: a cast picture labelled with a person's own name (two or three capitalised words, none of them a role)
  const ROLE = /^(Mr|Mrs|Ms|Dr|The|A|An|Old|Young|New|Big|Little|Grown|Indian|American|Gujarati|Patel|Motel|Hotel|Shop|Owner|Uncle|Aunt|Aunty|Mother|Father|Mom|Dad|Son|Daughter|Child|Kid|Boy|Girl|Man|Woman|Family|Guest|Host|Worker|Clerk|Manager|Founder|Investor|Customer|Friend|Neighbour|Neighbor|Farmer|Driver|Teacher|Student|Doctor|President|Minister|Officer|Person|People|Crowd|Team|Boss|Banker|Chef|Cook|Tourist|Traveller|Traveler)$/;
  function named(m) { if (!m || m.kind !== 'cast' || !m.prompt) return false; const w = String(m.name || '').trim().split(/\s+/); return w.length >= 2 && w.length <= 3 && w.every(x => /^[A-Z][a-z]{2,}$/.test(x)) && !w.some(x => ROLE.test(x)); }
  /* notes an assistant must not leave behind: the app sends it back once for these */
  const serious = notes => (notes || []).some(n => /named after a person|is never on screen|is off screen for|so the film looks repeated|will look empty/.test(n?.text || ''));
  return { named, serious, FPS, W, H, PAST, ROUTES, BGS, TYPE, ANIMS, CAMS, check, compile, rules, pictures, stillAt, zones, frame, driftCam, camera, runs };
});
