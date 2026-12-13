/* 0.20: renderer side of the "picture" wishlist tools: commands registered on window.cmdV17.commands.
   Commands starting with _picture_ are steps the main process (connector/host-picture.cjs) calls; the others are tools. */
(() => {
  'use strict';
  // the mask wipe is drawn by every window (the editor and the export window), so it is set up before the command check
  const P = globalThis.pictureV20;
  if (P) P.maskWipe = (styles, t, state) => {
    const m = t.next?.transitionIn?.mask, a = m && (state.assets || []).find(x => x.id === m.asset);
    if (!a?.url) { const e = t.p * 112 - 6; styles.incoming.maskImage = 'linear-gradient(to left, #000 ' + (e - 6) + '%, transparent ' + (e + 6) + '%)'; return; }
    // the person's outline grows from their middle until it covers the frame
    const p = Math.max(0, Math.min(1, t.p)), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2, big = Math.max(2.2, 2.6 / Math.max(.08, Math.min(m.w || .3, m.h || .3))), s = Math.pow(e, 1.6) * big;
    Object.assign(styles.incoming, { maskImage: 'url("' + a.url + '")', maskSize: (s * 100).toFixed(3) + '% ' + (s * 100).toFixed(3) + '%', maskPosition: (m.cx * 100).toFixed(3) + '% ' + (m.cy * 100).toFixed(3) + '%', maskRepeat: 'no-repeat', opacity: p > .97 ? 1 : styles.incoming.opacity ?? 1 });
  };
  const C = window.cmdV17; if (!C) return;
  const N = () => window.draftModelV155, D = window.draftModelV13, fail = m => D.fail(m), W = () => window.nativeShell.workspace;
  const real = s => (s.clips || []).filter(c => c.asset !== 'blank');
  const round = v => Math.round(v * 1000) / 1000;
  // ---- steps for the main process
  C.commands._picture_snapshot = a => {
    const p = C.project(a.project_id), snap = W().snapshot(p.id, a.name);
    if (!snap) fail(`There is no snapshot called "${a.name}". Snapshots: ${W().snapshots(p.id).map(x => x.name).join(', ') || 'none yet'}.`);
    // media added after the snapshot stays known, so the snapshot still draws
    const now = C.stateOf(p), assets = [...(snap.assets || []), ...(now.assets || []).filter(x => !(snap.assets || []).some(y => y.id === x.id))];
    return { state: { ...D.clone(snap), assets }, name: p.name + ' (snapshot "' + a.name + '")', speed: Number(snap.speed) || 1 };
  };
  // Adjustments (and optionally a look) on several clips, as one edit
  C.commands._picture_adjust = a => C.edit(a.project_id, a.label || 'Colour', s => {
    const out = [];
    for (const ch of a.changes || []) {
      const c = real(s).find(x => x.id === ch.clip_id); if (!c) fail(`There is no clip with id "${ch.clip_id}".`);
      c.adjustments = { ...(ch.adjustments || {}) }; if (!Object.keys(c.adjustments).length) delete c.adjustments;
      if ('look' in ch) { if (ch.look) c.look = D.clone(ch.look); else delete c.look; }
      out.push(ch.clip_id);
    }
    return { clips: out };
  });
  // the player card: a cut-out still laid over the frozen frame, with an outline, and the frozen frame darker
  C.commands._picture_player_card = a => C.edit(a.project_id, 'Player card', s => {
    const c = real(s).find(x => x.id === a.clip_id); if (!c) fail('The frozen frame was not found.');
    if (!s.assets.some(x => x.id === a.item.id)) s.assets.push(a.item);
    let at = 0; for (const x of real(s)) { if (x === c) break; at += x.end - x.start; }
    s.timelineTracks = s.timelineTracks || []; let n = 1; while (s.timelineTracks.some(t => t.id === 'video-' + n)) n++;
    const trackId = 'video-' + n; s.timelineTracks.push({ id: trackId, group: 'video', name: 'Video ' + n, manual: true });
    const id = crypto.randomUUID(), o = { id, asset: a.item.id, name: a.item.name, start: at, end: at + (c.end - c.start), sourceIn: 0, x: 50, y: 50, scale: 100, trackId };
    // the still and the cut-out are the same picture; with the clip moved or zoomed the layer follows that framing
    if (c.transform) { const t = c.transform; o.x = 50 + (+t.x || 0); o.y = 50 + (+t.y || 0); o.scale = Math.max(8, Math.min(100, 100 * (+t.scale || 100) / 100)); }
    if (a.outline) o.edge = { outline: 30, colour: a.outline };
    (s.overlays = s.overlays || []).push(o);
    const dim = Math.max(0, Math.min(100, a.dim ?? 40));
    if (dim) c.adjustments = { ...(c.adjustments || {}), exposure: -Math.min(50, dim), saturation: Math.max(-100, (c.adjustments?.saturation || 0) - Math.round(dim / 2)) };
    return { layer_id: id, still_clip_id: c.id };
  });
  // a roll edit on cuts: the outgoing clip ends d seconds later and the next starts d later in its footage
  C.commands._picture_roll = a => C.edit(a.project_id, 'Cuts moved onto the action', s => {
    const list = real(s), moved = [];
    for (const r of a.cuts || []) {
      const i = list.findIndex(x => x.id === r.clip_id), c = list[i], nx = list[i + 1]; if (!c || !nx || !r.d) continue;
      c.end = round(c.end + r.d); nx.start = round(nx.start + r.d); moved.push({ clip_id: c.id, moved_by: round(r.d / (Number(s.speed) || 1)) });
    }
    return { cuts_moved: moved };
  });
  C.commands._picture_mask_wipe = a => C.edit(a.project_id, 'Mask wipe', s => {
    const list = real(s); let n = 0;
    for (const [i, c] of list.entries()) {
      if (!i) { delete c.transitionIn; continue; }
      const m = (a.masks || []).find(x => x.clip_id === c.id); if (m?.item && !s.assets.some(x => x.id === m.item.id)) s.assets.push(m.item);
      c.transitionIn = { type: 'mask-wipe', duration: a.duration || .6, ...(m?.item ? { mask: { asset: m.item.id, cx: m.cx, cy: m.cy, w: m.w, h: m.h } } : {}) }; n++;
    }
    return { cuts: n, type: 'mask_wipe' };
  });
  C.commands._picture_reframe = a => C.edit(a.project_id, 'Following the subject', s => {
    const c = real(s).find(x => x.id === a.clip_id); if (!c) fail(`There is no clip with id "${a.clip_id}".`);
    const kf = { ...(c.keyframes || {}) }; delete kf.x; delete kf.y; if (Object.keys(kf).length) c.keyframes = kf; else delete c.keyframes;
    c.transform = { ...(c.transform || {}), x: 0, y: 0, scale: a.scale };
    for (const prop of ['x', 'y']) if (a.keys[prop]?.length) N().setKeyframes(s, { clip_id: c.id, property: prop, keys: a.keys[prop] });
    const e = N().emptyFrame(s, c);
    return { clip_id: c.id, keyframes: { x: a.keys.x?.length || 0, y: a.keys.y?.length || 0 }, scale: a.scale, ...(e.empty > .01 ? { warning: 'About ' + Math.round(e.empty * 100) + '% of the frame is empty at some moment.' } : {}) };
  });
  // ---- add_layout: several clips or pictures at once, each a video layer cropped to fill its cell
  C.commands.add_layout = a => {
    const p = C.project(a.project_id), s0 = C.stateOf(p), sp = Number(s0.speed) || 1;
    const items = [];
    if (a.clip_ids?.length) for (const id of a.clip_ids) { const c = real(s0).find(x => x.id === id); if (!c) fail(`There is no clip with id "${id}".`); items.push({ asset: c.asset, from: c.kind === 'image' ? 0 : c.start }); }
    if (a.asset_ids?.length) for (const id of a.asset_ids) { const x = (s0.assets || []).find(y => y.id === id); if (!x) fail(`There is no media with asset_id "${id}".`); if (x.kind === 'audio') fail('Audio has no picture.'); items.push({ asset: id, from: 0 }); }
    const want = { 'split-2': 2, 'split-2-vertical': 2, 'grid-3': 3, 'grid-4': 4, stack: 3 }[a.type];
    if (!want) fail('type must be split-2, split-2-vertical, grid-3, grid-4 or stack.');
    if (items.length !== want) fail(`${a.type} needs ${want} clips or pictures; ${items.length} given.`);
    const [rw, rh] = String(s0.ratio || '16/9').split('/').map(Number), fa = rw > 0 && rh > 0 ? rw / rh : 16 / 9, portrait = fa < 1;
    const g = Math.max(0, Math.min(5, a.gap ?? 0)), gx = g, gy = g * fa; // the same gap across and down
    // cells in percent of the frame: [left, top, width, height]
    const cols = (n, top, h) => Array.from({ length: n }, (_, i) => { const w = (100 - gx * (n + 1)) / n; return [gx + i * (w + gx), top, w, h]; });
    const rows = (n, left, w) => Array.from({ length: n }, (_, i) => { const h = (100 - gy * (n + 1)) / n; return [left, gy + i * (h + gy), w, h]; });
    let cells;
    if (a.type === 'split-2') cells = cols(2, gy, 100 - 2 * gy);
    else if (a.type === 'split-2-vertical') cells = rows(2, gx, 100 - 2 * gx);
    else if (a.type === 'stack') cells = portrait ? rows(3, gx, 100 - 2 * gx) : cols(3, gy, 100 - 2 * gy);
    else if (a.type === 'grid-4') { const h = (100 - 3 * gy) / 2; cells = [...cols(2, gy, h), ...cols(2, 2 * gy + h, h)]; }
    else { // grid-3: one big and two small
      if (portrait) { const h = (100 - 3 * gy) / 2; cells = [[gx, gy, 100 - 2 * gx, h], ...cols(2, 2 * gy + h, h)]; }
      else { const w = (100 - 3 * gx) / 2; cells = [[gx, gy, w, 100 - 2 * gy], ...rows(2, 2 * gx + w, w)]; }
    }
    const total = D.duration(s0) / sp, start = Number(a.start), end = Number(a.end);
    if (!(start >= 0 && end > start + .1 && end <= total + .01)) fail(`start and end must be inside the video (0 to ${round(total)} s) and end after start.`);
    return C.edit(p.id, 'Layout ' + a.type, s => {
      const ids = [];
      for (const [i, it] of items.entries()) {
        const [L, T, w, h] = cells[i], as = (s.assets || []).find(x => x.id === it.asset);
        const room = as.kind === 'image' ? Infinity : (as.duration || 0) - it.from;
        const r = N().addOverlay(s, { asset_id: it.asset, start, end: Math.min(end, start + room / 1), source_in: as.kind === 'image' ? undefined : Math.min(it.from, Math.max(0, (as.duration || 0) - .2)), x: L + w / 2, y: T + h / 2, scale: Math.max(8, w), shape: 'rect' });
        const o = s.overlays.find(x => x.id === r.layer_id);
        o.cellAspect = +(w * fa / h).toFixed(5); o.focusX = 50; o.focusY = 50; o.name = (as.name || 'Layer') + ' (' + a.type + ')';
        ids.push(o.id);
      }
      return { layer_ids: ids, cells: cells.map(([L, T, w, h]) => ({ x: round(L + w / 2), y: round(T + h / 2), width: round(w), height: round(h) })), note: (g ? 'The main video shows in the gaps between cells. ' : '') + 'Each layer fills its cell and is cropped to fit; change one with set_overlay.' };
    });
  };
})();
