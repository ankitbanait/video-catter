/* 0.21 Review with AI: the parts that need no window, so tools/review_v21_test.cjs can run them.
   marks()   turns the drawing on a comment into numbers (percent of the frame) an assistant can act on
   under()   says which texts a mark sits on
   diff()    what changed between two project states, as a small patch
   revert()  takes one patch back out of the project as it is now, and refuses when later changes build on it */
(function (root) {
  'use strict';
  const r1 = n => Math.round(n * 10) / 10, same = (a, b) => JSON.stringify(a) === JSON.stringify(b), clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  // ---------------------------------------------------------------- drawings: 1000 wide, as tall as the frame's shape
  function marks(drawing, ratio) {
    const [rw, rh] = String(ratio || '16/9').split('/').map(Number), H = 1000 * (rh || 9) / (rw || 16), out = [];
    const px = v => r1(v / 10), py = v => r1(100 * v / H);
    for (const [, tag, attrs] of String(drawing || '').slice(0, 400000).matchAll(/<(rect|path)\b([^>]*)>/g)) {
      if (out.length >= 12) break;
      const num = n => { const m = new RegExp('\\s' + n + '="(-?[\\d.]+)"').exec(attrs); return m ? +m[1] : NaN; };
      if (tag === 'rect') { const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(num); if ([x, y, w, h].every(Number.isFinite) && w + h > 4) out.push({ shape: 'box', left: px(x), top: py(y), right: px(x + w), bottom: py(y + h) }); continue; }
      const d = /\sd="([^"]*)"/.exec(attrs)?.[1] || '', pts = [...d.matchAll(/([ML])\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m => ({ c: m[1], x: +m[2], y: +m[3] })).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
      if (pts.length < 2) continue;
      // an arrow is one line and its head: M from L to M head L to L head
      if (pts.map(p => p.c).join('') === 'MLMLL' && pts[1].x === pts[3].x && pts[1].y === pts[3].y) { out.push({ shape: 'arrow', from: { x: px(pts[0].x), y: py(pts[0].y) }, to: { x: px(pts[1].x), y: py(pts[1].y) } }); continue; }
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y); out.push({ shape: 'pen', left: px(Math.min(...xs)), top: py(Math.min(...ys)), right: px(Math.max(...xs)), bottom: py(Math.max(...ys)) });
    }
    return out;
  }
  // the same marks drawn again from their numbers, for the picture an assistant sees (a drawing can come from a shared project file)
  function svg(list, w, h) {
    const X = v => r1(v / 100 * w), Y = v => r1(v / 100 * h), k = Math.max(2, w / 120), body = list.map(m => {
      if (m.shape !== 'arrow') return `<rect x="${X(m.left)}" y="${Y(m.top)}" width="${Math.max(1, X(m.right) - X(m.left))}" height="${Math.max(1, Y(m.bottom) - Y(m.top))}"${m.shape === 'pen' ? ` stroke-dasharray="${r1(k * 3)} ${r1(k * 2)}"` : ''}/>`;
      const a = [X(m.from.x), Y(m.from.y)], b = [X(m.to.x), Y(m.to.y)], t = Math.atan2(b[1] - a[1], b[0] - a[0]), s = k * 5;
      return `<path d="M${a} L${b} M${[t - .45, t + .45].map(v => r1(b[0] - s * Math.cos(v)) + ',' + r1(b[1] - s * Math.sin(v))).join(` L${b} L`)}"/>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" fill="none" stroke="#F72F8E" stroke-width="${r1(k)}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  }
  // which texts (id, box in percent) a mark sits on, best match first
  function under(mark, texts) {
    const out = [];
    for (const t of texts) {
      const b = t.box; if (!b) continue; let score = 0;
      if (mark.shape === 'arrow') { const dx = Math.max(b.left - mark.from.x, 0, mark.from.x - b.right), dy = Math.max(b.top - mark.from.y, 0, mark.from.y - b.bottom), d = Math.hypot(dx, dy); score = d < 6 ? 1 - d / 12 : 0; }
      else { const w = Math.min(mark.right, b.right) - Math.max(mark.left, b.left), h = Math.min(mark.bottom, b.bottom) - Math.max(mark.top, b.top); if (w > 0 && h > 0) score = w * h / Math.max(.01, Math.min((mark.right - mark.left) * (mark.bottom - mark.top), (b.right - b.left) * (b.bottom - b.top))); }
      if (score >= .25) out.push({ id: t.id, score });
    }
    out.sort((a, b) => b.score - a.score); return out.filter(x => x.score >= out[0].score * .5).map(x => x.id); // a neighbour the box only grazes is not meant
  }
  // ---------------------------------------------------------------- patches
  const VIEW = new Set(['time', 'selected', 'panel', 'active', 'zoomLevel', 'scroll', 'feedback']);
  const keyed = v => Array.isArray(v) && v.every(x => x && typeof x === 'object' && typeof x.id === 'string') && new Set(v.map(x => x.id)).size === v.length;
  const pair = (b, a) => ({ ...(b === undefined ? {} : { b: clone(b) }), ...(a === undefined ? {} : { a: clone(a) }) });
  function diff(before, after) {
    const out = {};
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const b = before[k], a = after[k]; if (VIEW.has(k) || same(b, a)) continue;
      if (!(keyed(b) && keyed(a))) { out[k] = { value: pair(b, a) }; continue; }
      const B = new Map(b.map(x => [x.id, x])), A = new Map(a.map(x => [x.id, x])), p = { added: [], removed: [], changed: [] };
      a.forEach((x, i) => { if (!B.has(x.id)) p.added.push({ item: clone(x), after: a[i - 1]?.id || null }); });
      b.forEach((x, i) => { if (!A.has(x.id)) p.removed.push({ item: clone(x), after: b[i - 1]?.id || null }); });
      for (const x of b) { const y = A.get(x.id); if (!y || same(x, y)) continue; const f = {}; for (const n of new Set([...Object.keys(x), ...Object.keys(y)])) if (!same(x[n], y[n])) f[n] = pair(x[n], y[n]); if (Object.keys(f).length) p.changed.push({ id: x.id, fields: f }); }
      const was = b.filter(x => A.has(x.id)).map(x => x.id), is = a.filter(x => B.has(x.id)).map(x => x.id); if (!same(was, is)) p.order = { b: was, a: is };
      for (const n of ['added', 'removed', 'changed']) if (!p[n].length) delete p[n];
      // media that was added stays in the project: it costs nothing and another comment may use it
      if (k === 'assets') { delete p.added; delete p.order; }
      if (Object.keys(p).length) out[k] = { list: p };
    }
    return out;
  }
  const empty = p => !p || !Object.keys(p).length;
  const swap = v => ({ ...('a' in v ? { b: v.a } : {}), ...('b' in v ? { a: v.b } : {}) });
  const flip = patch => Object.fromEntries(Object.entries(patch).map(([k, c]) => [k, c.value ? { value: swap(c.value) } : { list: { ...(c.list.removed ? { added: c.list.removed } : {}), ...(c.list.added ? { removed: c.list.added } : {}), ...(c.list.changed ? { changed: c.list.changed.map(x => ({ id: x.id, fields: Object.fromEntries(Object.entries(x.fields).map(([n, v]) => [n, swap(v)])) })) } : {}), ...(c.list.order ? { order: swap(c.list.order) } : {}) } }]));
  function revert(state, patch) {
    const s = clone(state), conflicts = [], put = (o, n, v) => { if ('b' in v) o[n] = clone(v.b); else delete o[n]; };
    for (const [k, c] of Object.entries(patch || {})) {
      if (c.value) { if (same(s[k], c.value.a)) put(s, k, c.value); else conflicts.push(k); continue; }
      const { added = [], removed = [], changed = [], order } = c.list; let list = Array.isArray(s[k]) ? s[k] : [];
      for (const x of changed) { const it = list.find(y => y.id === x.id); if (!it) { conflicts.push(k); continue; } for (const [n, v] of Object.entries(x.fields)) if (same(it[n], v.a)) put(it, n, v); else conflicts.push(k + '.' + n); }
      for (const x of added) { const i = list.findIndex(y => y.id === x.item.id); if (i < 0) continue; if (!same(list[i], x.item)) conflicts.push(k); list.splice(i, 1); }
      if (order) { const ids = new Set(order.a), now = list.filter(y => ids.has(y.id)).map(y => y.id); if (same(now, order.a)) { const by = new Map(list.map(y => [y.id, y])), q = order.b.slice(); list = list.map(y => ids.has(y.id) ? by.get(q.shift()) : y); } else conflicts.push(k + ' order'); }
      for (const x of removed) { if (list.some(y => y.id === x.item.id)) { conflicts.push(k); continue; } const i = x.after ? list.findIndex(y => y.id === x.after) : -1; if (x.after && i < 0) conflicts.push(k); list.splice(i + 1, 0, clone(x.item)); }
      s[k] = list;
    }
    return { state: s, conflicts: [...new Set(conflicts)] };
  }
  // a patch that cuts, adds or retimes footage moves everything after it, so it cannot be lifted out from under later changes
  const moves = patch => !!(patch && (patch.speed || patch.clips && (patch.clips.value || patch.clips.list.added || patch.clips.list.removed || patch.clips.list.order || (patch.clips.list.changed || []).some(c => ['start', 'end', 'speed'].some(f => f in c.fields)))));
  /* Takes the comment's change out. Later changes of the same review that build on it are named in needs; with all true
     they are taken out too, newest first. A comment that was answered together with another one shares its change. */
  function undo(state, commentId, all) {
    const fb = state.feedback || [], me = fb.find(c => c.id === commentId), owner = me?.change?.with ? fb.find(c => c.id === me.change.with) : me;
    if (!owner?.change?.patch) return { missing: true };
    const later = fb.filter(c => c.change?.patch && c.id !== owner.id && c.change.n > owner.change.n).sort((a, b) => b.change.n - a.change.n);
    const out = list => { let s = state; for (const c of list) { const r = revert(s, c.change.patch); if (r.conflicts.length) return { conflicts: r.conflicts }; s = r.state; } const ids = new Set(list.map(c => c.id)); return { state: s, ids: fb.filter(c => ids.has(c.id) || ids.has(c.change?.with)).map(c => c.id) }; };
    if (!later.length || !moves(owner.change.patch)) { const r = out([owner]); if (!r.conflicts) return r; if (!later.length) return r; }
    if (all) return out([...later, owner]);
    return { needs: later.map(c => c.id) };
  }
  const api = { marks, svg, under, diff, flip, revert, undo, empty, moves };
  if (typeof module === 'object') module.exports = api; else root.reviewModelV21 = api;
})(typeof globalThis === 'object' ? globalThis : this);
