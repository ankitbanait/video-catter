'use strict';
/* 0.20: main-process side of the "picture" wishlist tools.
   handlers: tool name -> async (args, context, editor, {next}) => data  (next() runs the built-in tool of that name)
   ipc: method -> async (...args) => value, reached from the page as native.wish('picture', method, ...args)
   Frames are drawn by the export window (exactly as they export) and measured here; people and faces come from
   tools/picture.swift and tools/heads.swift (macOS Vision); motion from small grey frames decoded by FFmpeg. */
const fs = require('node:fs/promises'), path = require('node:path'), { spawn } = require('node:child_process'), { randomUUID } = require('node:crypto');
module.exports = deps => {
  const G = () => require('../engines/grade-v20.cjs'), P = () => require('../engines/picture-v20.js');
  const sharp = () => { const s = require('sharp'); s.cache(false); return s; };
  const plain = m => Object.assign(Error(m), { plain: true });
  const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  // one picture tool at a time; a busy export engine (another frame or task) is waited for, up to 20 s
  let chain = Promise.resolve(); const one = fn => { const r = chain.then(fn, fn); chain = r.catch(() => { }); return r; };
  const busy = async fn => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i < 40 && /A task is already running/.test(e?.message || '')) { await new Promise(r => setTimeout(r, 500)); continue; } throw e; } } };
  const tmp = ext => path.join(deps.root, 'picture-' + randomUUID() + ext);
  const gone = files => Promise.all(files.map(f => fs.unlink(f).catch(() => { })));
  // a program with an argument list; stdout as a Buffer
  const exec = (bin, args, limit = 400e6) => new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true }), out = []; let size = 0, err = '';
    p.stdout.on('data', d => { size += d.length; if (size > limit) { p.kill(); return; } out.push(d); }); p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', reject); p.on('close', code => code === 0 ? resolve(Buffer.concat(out)) : reject(Error(err.trim().split('\n').pop() || 'failed (' + code + ')')));
  });
  const helper = async name => { if (process.platform !== 'darwin') return null; const b = deps.nativeBin(name); try { await fs.access(b); return b; } catch { return null; } };
  // ---- frames as they export
  async function frame(state, t, speed) { const file = tmp('.png'); await busy(() => deps.job(() => deps.exportProject(state, { format: 'Frame', resolution: '720p', time: Math.max(0, t) * (speed || 1), captions: 'Burn into video' }, async () => file))); return file; }
  // RGB of a frame with black bars around the picture (Fit) left out
  async function rgb(file, width = 360) {
    const r = await sharp()(file).resize({ width, height: width * 3, fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let { data, info: { width: w, height: h } } = r;
    const dark = (x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 3; s += data[i] + data[i + 1] + data[i + 2]; n++; } return s / n / 3 < 3; };
    let t = 0, b = h, l = 0, rr = w; while (t < h / 2 && dark(0, t, w, t + 1)) t++; while (b > h / 2 && dark(0, b - 1, w, b)) b--; while (l < w / 2 && dark(l, t, l + 1, b)) l++; while (rr > w / 2 && dark(rr - 1, t, rr, b)) rr--;
    if (t || l || b < h || rr < w) { const W = rr - l, H = b - t, out = Buffer.alloc(W * H * 3); for (let y = 0; y < H; y++) data.copy(out, y * W * 3, ((y + t) * w + l) * 3, ((y + t) * w + rr) * 3); return { data: out, w: W, h: H, box: [l / w, t / h, W / w, H / h] }; }
    return { data, w, h, box: [0, 0, 1, 1] };
  }
  async function faces(files) { const b = await helper('picture'); if (!b) return null; try { return JSON.parse(String(await exec(b, ['faces', ...files]))); } catch (e) { deps.log('faces: ' + e.message); return null; } }
  const realClips = s => (s.clips || []).filter(c => c.asset !== 'blank');
  function place(state, id) { const sp = Number(state.speed) || 1; let at = 0; for (const c of realClips(state)) { if (c.id === id) return { c, start: at / sp, len: (c.end - c.start) / sp }; at += c.end - c.start; } throw plain(`There is no clip with id "${id}". Use get_project for the clip ids.`); }
  const clean = state => P().withoutText(state);
  // the clip with no colour of its own: no Adjustments, no look, no colour boost (what balance and match start from)
  const bare = (state, id) => { const s = JSON.parse(JSON.stringify(clean(state))); s.colour = false; for (const c of s.clips) if (c.id === id) { c.adjustments = {}; delete c.look; } return s; };
  const times = (pl, n = 3) => n === 3 ? [.2, .5, .8].map(k => pl.start + pl.len * k) : [pl.start + pl.len / 2];
  async function framesOf(state, pl, speed, width = 360, withFaces = false) {
    const files = []; try {
      for (const t of times(pl)) files.push(await frame(state, t, speed));
      const fc = withFaces ? await faces(files) : null, out = [];
      for (const [i, f] of files.entries()) { const px = await rgb(f, width); const fx = (fc?.[i]?.faces || []).map(([x, y, w, h]) => [(x - px.box[0]) / px.box[2], (y - px.box[1]) / px.box[3], w / px.box[2], h / px.box[3]]); out.push({ ...px, faces: fx }); }
      return { frames: out, facesChecked: !!fc };
    } finally { await gone(files); }
  }
  const samplesOf = frames => { const out = []; for (const f of frames) out.push(...G().pick(f.data, f.w, f.h, Math.max(1, Math.floor(f.w * f.h / 2500)))); return out; };
  // ---- contact sheets
  const label = text => { const t = String(text).replace(/[&<>"']/g, ''), w = Math.min(400, 16 + t.length * 8.4); return { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w)}" height="26"><rect width="${Math.round(w)}" height="26" rx="4" fill="#000" fill-opacity="0.7"/><text x="8" y="18" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#fff">${t}</text></svg>`) }; };
  async function sheet(cells, cols) {
    const S = sharp(), w = Math.max(...cells.map(c => c.w)), h = Math.max(...cells.map(c => c.h)), rows = Math.ceil(cells.length / cols), gap = 6;
    const layers = cells.flatMap((c, i) => { const left = (i % cols) * (w + gap), top = Math.floor(i / cols) * (h + gap); return [...(c.buf ? [{ input: c.buf, left, top }] : []), { ...label(c.label), left: left + 6, top: top + 6 }]; });
    return (await S({ create: { width: cols * w + (cols - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#202020' } }).composite(layers).jpeg({ quality: 74 }).toBuffer()).toString('base64');
  }
  async function cell(state, t, speed, width, text) { const f = await frame(state, t, speed); try { const buf = await sharp()(f).resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).png().toBuffer(); const m = await sharp()(buf).metadata(); return { buf, w: m.width, h: m.height, label: text }; } finally { await gone([f]); } }
  // ---- motion: mean change between small grey frames, and where it happens
  async function motion(file, from, dur, fps = 15, w = 96) {
    const buf = await exec(deps.ffmpeg, ['-v', 'error', '-ss', Math.max(0, from).toFixed(3), '-t', Math.max(.1, dur).toFixed(3), '-i', file, '-vf', `fps=${fps},scale=${w}:-2,format=gray`, '-f', 'rawvideo', '-']);
    return buf;
  }
  async function motionTrack(file, from, dur, fps, w, h) {
    const buf = await motion(file, from, dur, fps, w), n = Math.floor(buf.length / (w * h)), out = [];
    for (let k = 1; k < n; k++) {
      let e = 0, sx = 0, sy = 0, sw = 0; const a = (k - 1) * w * h, b = k * w * h;
      for (let i = 0; i < w * h; i++) { const d = Math.abs(buf[b + i] - buf[a + i]); e += d; if (d > 18) { sx += (i % w) * d; sy += Math.floor(i / w) * d; sw += d; } }
      out.push({ t: from + k / fps, energy: e / (w * h), cx: sw > w * h * 0.5 ? sx / sw / w : null, cy: sw > w * h * 0.5 ? sy / sw / h : null });
    }
    return out;
  }
  // ---- path smoothing: a centred moving average, then a dead zone so small moves do not drift the frame
  function smooth(points, win, dead) {
    const v = points.map(p => p.v), out = v.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - win); j <= Math.min(v.length - 1, i + win); j++) { s += v[j]; n++; } return s / n; });
    let held = out[0]; return out.map(x => { if (Math.abs(x - held) > dead) held = x + (x > held ? -dead : dead); return held; });
  }
  // fewest keys that keep the path within `tol`
  function simplify(pts, tol) {
    if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const go = (a, b) => { let worst = -1, at = -1; for (let i = a + 1; i < b; i++) { const k = (pts[i].t - pts[a].t) / (pts[b].t - pts[a].t), e = Math.abs(pts[i].v - (pts[a].v + (pts[b].v - pts[a].v) * k)); if (e > worst) { worst = e; at = i; } } if (worst > tol) { keep[at] = 1; go(a, at); go(at, b); } };
    go(0, pts.length - 1); return pts.filter((_, i) => keep[i]);
  }
  const handlers = {
    grade_report: (args, ctx, editor) => one(async () => {
      const { state, name, speed } = await editor('_state', { project_id: args.project_id, time: 0 });
      const ids = args.clip_ids?.length ? args.clip_ids : realClips(state).map(c => c.id).slice(0, 40), out = [];
      let facesChecked = true;
      for (const id of ids) {
        const pl = place(state, id), as = (state.assets || []).find(a => a.id === pl.c.asset);
        const { frames, facesChecked: fc } = await framesOf(clean(state), pl, speed, 360, as?.kind !== 'audio'); facesChecked = facesChecked && fc;
        const rep = G().report(frames.map(f => G().measure(f.data, f.w, f.h, f.faces)));
        out.push({ clip_id: id, name: pl.c.name || as?.name, ...(pl.c.look ? { look: pl.c.look.lut ? 'LUT' : pl.c.look.preset } : {}), ...(pl.c.adjustments && Object.keys(pl.c.adjustments).length ? { adjustments: pl.c.adjustments } : {}), ...rep });
      }
      return { project: name, clips: out, note: 'Measured on 3 exported frames per clip (at 20, 50 and 80 percent), without titles, captions and black bars.' + (facesChecked ? '' : ' Faces could not be looked for here, so skin was not measured.') };
    }),
    auto_balance: (args, ctx, editor) => one(async () => {
      const { state, speed } = await editor('_state', { project_id: args.project_id, time: 0 }), changes = [], out = [];
      for (const id of args.clip_ids) {
        const pl = place(state, id), { frames } = await framesOf(bare(state, id), pl, speed, 240, true), skin = G().skinOf(frames);
        const r = G().balance(samplesOf(frames), pl.c, state, { exposure: args.exposure !== false, skin });
        /* 0.21: finish true also lifts flat footage to a finished contrast and colour, on top of the balance (strength: how much of the balance is kept) */
        if (args.finish) { const k = Math.max(0, Math.min(1, (args.balance_strength ?? 100) / 100)); for (const key of ['temperature', 'tint']) if (r.adjustments[key]) { r.adjustments[key] = Math.round(r.adjustments[key] * k); if (!r.adjustments[key]) delete r.adjustments[key]; }
          const f = G().finish(samplesOf(frames), { ...pl.c, adjustments: r.adjustments }, state, { skin }); r.adjustments = f.adjustments; r.finish = f; }
        changes.push({ clip_id: id, adjustments: r.adjustments });
        out.push({ clip_id: id, adjustments: r.adjustments, ...(r.finish ? { flat: r.finish.flat, contrast: r.finish.contrast, colour: r.finish.colour, ...(r.finish.skin_saturation ? { skin_saturation: r.finish.skin_saturation } : {}) } : {}), measured_on: r.used + (skin.length >= 90 ? '; skin kept in the usual range' : ''), cast_before: r.before, cast_after: r.after, brightness_percent: r.brightness });
      }
      const done = await editor('_picture_adjust', { project_id: args.project_id, label: args.finish ? 'Colour graded' : 'Colour balanced', changes });
      /* 0.21: for many clips the answer is one short line each (it was 50 KB for 40 clips) */
      const word = c => c ? c.direction + (c.strength && c.strength !== 'none' ? ' ' + c.strength : '') : '?';
      const short = out.length > 6 ? out.map(o => ({ clip_id: o.clip_id, ...(o.flat ? { flat: true } : {}), set: Object.fromEntries(Object.entries(o.adjustments || {}).filter(([, v]) => typeof v === 'number' && Math.abs(v) >= 0.5).map(([k, v]) => [k, Math.round(v)])), cast: word(o.cast_before) + ' > ' + word(o.cast_after) })) : out;
      return { ...done, clips: short, note: 'Set as Adjustments (warmth, tint, exposure); the look or LUT stays on top. Check with get_frames or grade_report.' };
    }),
    match_grade: (args, ctx, editor) => one(async () => {
      const { state, speed } = await editor('_state', { project_id: args.project_id, time: 0 });
      const ref = place(state, args.reference_clip_id), refFrames = (await framesOf(clean(state), ref, speed, 240)).frames, refStats = G().referenceStats(samplesOf(refFrames));
      const changes = [], out = [];
      for (const id of args.clip_ids) {
        if (id === args.reference_clip_id) continue;
        const pl = place(state, id), { frames } = await framesOf(bare(state, id), pl, speed, 240);
        const r = G().match(samplesOf(frames), pl.c, state, refStats, ref.c.look);
        changes.push({ clip_id: id, adjustments: r.adjustments, look: ref.c.look || null });
        out.push({ clip_id: id, adjustments: r.adjustments, look: ref.c.look ? (ref.c.look.lut ? 'the reference LUT' : ref.c.look.preset) : 'none', compared_on: r.compared_on, difference_before: r.difference_before, difference_after: r.difference_after });
      }
      if (!changes.length) throw plain('Give clips other than the reference.');
      const done = await editor('_picture_adjust', { project_id: args.project_id, label: 'Colour matched', changes });
      return { ...done, clips: out, note: 'Differences are in Lab units (brightness 0 to 100); under 3 is hard to see. Different scenes cannot match exactly.' };
    }),
    get_look_previews: (args, ctx, editor) => one(async () => {
      const { state, name, speed } = await editor('_state', { project_id: args.project_id, time: 0 }), pl = place(state, args.clip_id);
      const at = args.time == null ? pl.start + pl.len / 2 : pl.start + Math.min(pl.len - .02, Math.max(0, args.time)), cells = [], k = args.strength ?? 100;
      const width = args.looks.length <= 4 ? 420 : args.looks.length <= 9 ? 320 : 240;
      for (const look of args.looks) {
        const s = JSON.parse(JSON.stringify(clean(state))), c = s.clips.find(x => x.id === args.clip_id);
        if (look === 'none') delete c.look; else c.look = { preset: look, strength: k };
        cells.push(await cell(s, at, speed, width, look + (look !== 'none' && k !== 100 ? ' ' + k + '%' : '')));
      }
      const cols = cells.length <= 4 ? Math.min(cells.length, 4) : cells.length <= 9 ? 3 : 4;
      return { text: `${cells.length} looks on "${name}" at ${r2(at)} s (clip ${args.clip_id}), left to right, top to bottom: ${args.looks.join(', ')}. Adjustments are kept; nothing was changed. Apply one with set_clip look.`, image: { data: await sheet(cells, cols), mimeType: 'image/jpeg' } };
    }),
    get_frames: (args, ctx, editor, { next }) => {
      if (!args.snapshot && !args.compare_snapshot) return next();
      return one(async () => {
        if (args.snapshot && args.compare_snapshot) throw plain('Give snapshot or compare_snapshot, not both.');
        const snap = await editor('_picture_snapshot', { project_id: args.project_id, name: args.snapshot || args.compare_snapshot });
        const now = args.compare_snapshot ? await editor('_state', { project_id: args.project_id, time: 0 }) : null, main = now || snap;
        let ts = [...new Set((args.times || []).map(t => r2(t)))];
        if (args.at) {
          const sp = main.speed || 1; let at = 0; const found = [];
          if (args.at === 'cuts') for (const c of realClips(main.state)) { const len = c.end - c.start; found.push((at + Math.min(.25, len / 2)) / sp); at += len; }
          else for (const e of main.state.elements || []) found.push((e.start + e.end) / 2 / sp);
          ts = [...new Set([...ts, ...found.map(r2)])].sort((a, b) => a - b);
        }
        if (!ts.length) throw plain('Give times, or at "cuts" or "titles".');
        const max = args.compare_snapshot ? 12 : 24, all = ts.length; ts = ts.slice(0, max);
        const dur = s => realClips(s.state).reduce((n, c) => n + c.end - c.start, 0) / (s.speed || 1), cells = [];
        const width = args.compare_snapshot ? (ts.length <= 3 ? 360 : 260) : ts.length <= 4 ? 480 : ts.length <= 12 ? 360 : 260;
        const one1 = async (s, t, tag) => t > dur(s) + .01 ? { w: width, h: Math.round(width * 16 / 9), label: tag + ' ' + t + ' s: past the end (' + r2(dur(s)) + ' s)' } : cell(s.state, t, s.speed, width, tag + ' ' + t + ' s');
        for (const t of ts) { if (now) { cells.push(await one1(now, t, 'now')); cells.push(await one1(snap, t, 'snapshot')); } else cells.push(await one1(snap, t, '')); }
        for (const c of cells) if (!c.buf) c.h = Math.max(...cells.filter(x => x.buf).map(x => x.h), 100);
        const cols = now ? (ts.length <= 3 ? 2 * ts.length : 4) : ts.length <= 4 ? Math.min(2, ts.length) : ts.length <= 9 ? 3 : ts.length <= 16 ? 4 : 6;
        const extra = all > ts.length ? ` ${all - ts.length} more times were left out (${max} at most).` : '';
        return { text: now ? `${ts.length} moments, each as now (left) and in snapshot "${args.compare_snapshot}" (right), at ${ts.join(', ')} s.${extra}` : `${ts.length} frames of snapshot "${args.snapshot}" at ${ts.join(', ')} s; the project itself is unchanged.${extra}`, image: { data: await sheet(cells, cols), mimeType: 'image/jpeg' } };
      });
    },
    freeze_frame: async (args, ctx, editor, { next }) => {
      const { cut_out, outline, dim_background, ...rest } = args;
      if (!cut_out) { if (outline || dim_background != null) throw plain('outline and dim_background go with cut_out: true.'); return next(rest); }
      if (process.platform !== 'darwin') throw plain('cut_out works on a Mac (it uses macOS person segmentation).');
      const b = await helper('picture'); if (!b) throw plain('The cut-out tool is not in this build.');
      const before = (await editor('_state', { project_id: args.project_id, time: 0 })).state, had = new Set(before.clips.map(c => c.id));
      const r = await next(rest), data = r?.data ?? r;
      const after = (await editor('_state', { project_id: args.project_id, time: 0 })).state;
      const still = after.clips.find(c => !had.has(c.id) && c.kind === 'image'); if (!still) throw plain('The frame was frozen, but the still could not be found to cut out.');
      const as = deps.asset(still.asset); if (!as?.path) throw plain('The still picture was not found.');
      const out = tmp('.png'); let share;
      try { share = +(/person ([\d.]+)/.exec(String(await exec(b, ['person', as.path, out])))?.[1] || 0); } catch (e) { await gone([out]); throw plain('Nobody was found to cut out in that frame (' + e.message + '). The frame is frozen; undo_last_edit takes it back.'); }
      if (share < .005) { await gone([out]); throw plain('Nobody was found to cut out in that frame. The frame is frozen; undo_last_edit takes it back.'); }
      const item = await deps.register(out);
      const card = await editor('_picture_player_card', { project_id: args.project_id, clip_id: still.id, item: { ...item, name: (as.name || 'Still').replace(/\.[^.]+$/, '') + ' cut-out' }, outline: outline || null, dim: dim_background ?? 40 });
      return { ...(data && typeof data === 'object' ? data : {}), ...card, person_share: share, note: 'The person is on a new video track over the frozen frame' + (outline ? ', with an outline' : '') + '. The frozen frame is darker by its exposure and saturation (set_clip on still_clip_id).' };
    },
    set_transitions: async (args, ctx, editor, { next }) => {
      const type = String(args.type || '').replace('_', '-');
      if (type === 'match-cut') return one(() => matchCut(args, editor));
      if (type === 'mask-wipe') return one(() => maskWipe(args, editor));
      return next();
    },
    auto_reframe: (args, ctx, editor) => one(() => reframe(args, editor))
  };
  async function matchCut(args, editor) {
    const { state } = await editor('_state', { project_id: args.project_id, time: 0 }), list = realClips(state), cuts = [], report = [];
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i], b = list[i + 1], A = deps.asset(a.asset), B = deps.asset(b.asset);
      if (A?.kind !== 'video' || B?.kind !== 'video') { report.push({ after_clip: a.id, moved: 0, why: 'not two video clips' }); continue; }
      const lo = Math.max(-.5, -(a.end - a.start - .3), -b.start), hi = Math.min(.5, (A.duration || a.end) - a.end, b.end - b.start - .3);
      if (hi - lo < .1) { report.push({ after_clip: a.id, moved: 0, why: 'no footage to move into' }); continue; }
      const fps = 20, ma = await motionTrack(A.previewPath || A.path, a.end + lo, hi - lo, fps, 64, Math.round(64 * (A.height || 9) / (A.width || 16)) & ~1 || 36).catch(() => null);
      const mb = await motionTrack(B.previewPath || B.path, b.start + lo, hi - lo, fps, 64, Math.round(64 * (B.height || 9) / (B.width || 16)) & ~1 || 36).catch(() => null);
      if (!ma?.length || !mb?.length) { report.push({ after_clip: a.id, moved: 0, why: 'motion could not be read' }); continue; }
      // the cut lands on the frame where the action is strongest across both sides, gently preferring no move
      let best = { d: 0, s: -1 };
      for (let k = 0; k < Math.min(ma.length, mb.length); k++) { const d = ma[k].t - a.end, s = ma[k].energy + mb[k].energy - 0.4 * Math.abs(d); if (s > best.s) best = { d, s, ea: ma[k].energy, eb: mb[k].energy }; }
      const base = (ma.reduce((s, x) => s + x.energy, 0) / ma.length + mb.reduce((s, x) => s + x.energy, 0) / mb.length);
      if (Math.abs(best.d) < 1 / 30 || best.s < base * 1.15) { report.push({ after_clip: a.id, moved: 0, why: 'no clearly stronger motion nearby' }); continue; }
      cuts.push({ clip_id: a.id, d: r3(best.d) }); report.push({ after_clip: a.id, moved: r3(best.d / (Number(state.speed) || 1)) });
    }
    const done = cuts.length ? await editor('_picture_roll', { project_id: args.project_id, cuts }) : { project_id: args.project_id };
    return { ...done, cuts: report, note: 'Each cut moved within 0.5 s to the strongest motion (a roll: clip lengths change, the video length does not). Transitions are unchanged.' };
  }
  async function maskWipe(args, editor) {
    const b = await helper('picture');
    const { state, speed } = await editor('_state', { project_id: args.project_id, time: 0 }), list = realClips(state), masks = [], report = [];
    const dur = args.duration || .6; let at = 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i]; if (i) {
        const t = at / speed - Math.min(dur / 2, .3) - .02; // the outgoing picture just before the wipe starts
        if (!b) { report.push({ clip_id: c.id, mask: 'none (needs a Mac): a plain wipe' }); }
        else {
          const f = await frame(clean(state), Math.max(0, t), speed), out = tmp('.png');
          try {
            const got = String(await exec(b, ['person', f, out]).catch(() => '')), share = +(/person ([\d.]+)/.exec(got)?.[1] || 0);
            if (share < .01) { report.push({ clip_id: c.id, mask: 'no person found: a plain wipe' }); await gone([out]); }
            else {
              // the middle and size of the person, from the mask itself
              const m = await sharp()(out).extractChannel(3).resize({ width: 96, height: 96, fit: 'fill' }).raw().toBuffer();
              let sx = 0, sy = 0, n = 0, x0 = 96, x1 = 0, y0 = 96, y1 = 0; for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) if (m[y * 96 + x] > 128) { sx += x; sy += y; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
              const item = await deps.register(out);
              masks.push({ clip_id: c.id, item: { ...item, name: 'Mask wipe ' + i }, cx: r3(sx / n / 96), cy: r3(sy / n / 96), w: r3((x1 - x0 + 1) / 96), h: r3((y1 - y0 + 1) / 96) });
              report.push({ clip_id: c.id, mask: 'person, ' + Math.round(share * 100) + '% of the frame' });
            }
          } finally { await gone([f]); }
        }
      }
      at += c.end - c.start;
    }
    const done = await editor('_picture_mask_wipe', { project_id: args.project_id, masks, duration: dur });
    return { ...done, cuts: report, note: 'The next clip appears through the person\'s outline, which grows to fill the frame. Look at it with get_frames during a cut.' };
  }
  async function reframe(args, editor) {
    const { state } = await editor('_state', { project_id: args.project_id, time: 0 }), pl = place(state, args.clip_id), c = pl.c, A = deps.asset(c.asset);
    if (A?.kind !== 'video') throw plain('auto_reframe works on video clips.');
    if (c.end - c.start > 180) throw plain('The clip is longer than 3 minutes; split it first.');
    const sp = Number(state.speed) || 1, [rw, rh] = String(state.ratio || '16/9').split('/').map(Number), fa = rw / rh || 16 / 9, pa = A.width && A.height ? A.width / A.height : fa;
    const quarter = Math.abs(Math.abs((+c.transform?.rotation || 0) % 180) - 90) < .5; if (quarter) throw plain('This clip is turned a quarter; auto_reframe works on clips that are not turned.');
    // the picture's size across and down the frame (1 = the frame) at scale 100
    const cover = state.fit === 'cover', pw = cover ? (pa > fa ? pa / fa : 1) : (pa > fa ? 1 : pa / fa), ph = cover ? (pa > fa ? 1 : fa / pa) : (pa > fa ? fa / pa : 1);
    const scale = Math.max(100, Math.min(300, args.scale ?? (+c.transform?.scale || 100))), s = scale / 100, roomX = Math.max(0, (pw * s - 1) / 2 * 100), roomY = Math.max(0, (ph * s - 1) / 2 * 100);
    if (roomX < .5 && roomY < .5) throw plain(`At scale ${scale} the picture just fits the frame, so there is no room to follow anything. ${cover ? 'Give a larger scale.' : 'The project is in Fit: set_canvas fit "fill" first, or give a larger scale (for example ' + Math.ceil(100 / Math.min(pw, ph) * 1.0) + ').'}`);
    const rate = 4, sm = Math.max(0, Math.min(100, args.smoothness ?? 60)), pts = [];
    if (args.subject === 'person') {
      const b = await helper('heads'); if (!b) throw plain('Finding people works on a Mac with this build.');
      const data = JSON.parse(String(await exec(b, [A.path, c.start.toFixed(3), c.end.toFixed(3), String(rate)])));
      let prev = null, seen = -1;
      for (const f of data.frames || []) {
        if (prev && f.t - seen > 1) prev = null; // the person has been gone a second: follow whoever is biggest now
        const people = (f.people || []).map(([x, y, w, h]) => ({ cx: x + w / 2, cy: y + h * .35, size: w * h }));
        if (!people.length) continue;
        // the biggest person first; then whoever is closest to where we were
        const pick = prev ? people.sort((p, q) => Math.hypot(p.cx - prev.cx, p.cy - prev.cy) - Math.hypot(q.cx - prev.cx, q.cy - prev.cy))[0] : people.sort((p, q) => q.size - p.size)[0];
        if (prev && Math.hypot(pick.cx - prev.cx, pick.cy - prev.cy) > .45) continue; prev = pick; seen = f.t; pts.push({ t: f.t, x: pick.cx, y: pick.cy });
      }
    } else {
      const h = Math.max(16, Math.round(96 / pa) & ~1), track = await motionTrack(A.previewPath || A.path, c.start, c.end - c.start, rate, 96, h);
      let prev = null; for (const m of track) { if (m.cx == null) { if (prev) pts.push({ t: m.t, ...prev }); continue; } prev = { x: m.cx, y: m.cy }; pts.push({ t: m.t, x: m.cx, y: m.cy }); }
    }
    if (pts.length < 2) throw plain(args.subject === 'person' ? 'No person was found in this clip. Try subject "largest_motion".' : 'No clear movement was found in this clip.');
    const win = Math.round(1 + sm / 100 * 8), dead = .01 + sm / 100 * .05;
    const xs = smooth(pts.map(p => ({ v: p.x })), win, dead), ys = smooth(pts.map(p => ({ v: p.y })), win, dead);
    // the same mapping as focus_x / head lock: x = -(point - 0.5) x picture width x scale, kept inside the room
    const key = (v, p, room) => Math.max(-room, Math.min(room, -(v - .5) * p * s * 100));
    let kx = pts.map((p, i) => ({ t: (Math.max(c.start, Math.min(c.end, p.t)) - c.start) / sp, v: r2(key(xs[i], pw, roomX)) })), ky = pts.map((p, i) => ({ t: (Math.max(c.start, Math.min(c.end, p.t)) - c.start) / sp, v: r2(key(ys[i], ph, roomY)) }));
    kx = simplify(kx, 1.2).slice(0, 50); ky = roomY >= .5 ? simplify(ky, 1.2).slice(0, 50) : [];
    const keys = { x: kx.map(k => ({ time: r3(k.t), value: k.v, ease: 'smooth' })), y: ky.map(k => ({ time: r3(k.t), value: k.v, ease: 'smooth' })) };
    if (keys.x.length === 1) keys.x.push({ time: r3(pl.len), value: keys.x[0].value, ease: 'smooth' });
    const done = await editor('_picture_reframe', { project_id: args.project_id, clip_id: c.id, scale, keys });
    return { ...done, followed: args.subject, samples: pts.length, room_percent: { x: r2(roomX), y: r2(roomY) }, note: 'x' + (keys.y.length ? ' and y' : '') + ' keyframes follow the ' + (args.subject === 'person' ? 'person' : 'movement') + '; the picture always covers the frame. Check with get_frames.' };
  }
  /* 0.20 (phase 5): 2.5D picture motion (src/engines/parallax.cjs). The picture clip's subject is cut out (macOS Vision),
     the gap behind it painted over, and a camera moves through the two layers; the clip becomes that video, same length. */
  async function animatePicture(args, editor) {
    const { state } = await editor('_state', { project_id: args.project_id, time: 0 }), c = (state.clips || []).find(x => x.id === args.clip_id);
    if (!c) throw plain('There is no clip ' + args.clip_id + '.'); const A = deps.asset(c.asset); if (A?.kind !== 'image' || !A.path) throw plain('animate_picture works on picture clips.');
    const sp = Number(state.speed) || 1, seconds = Math.min(30, Math.max(1, (c.end - c.start) / sp + 0.2)), [rw, rh] = String(state.ratio || '16/9').split('/').map(Number), ratio = rw / rh || 16 / 9;
    const W = ratio >= 1 ? 1920 : 1080, H = Math.round(W / ratio / 2) * 2, S = sharp(), meta = await S(A.path).rotate().metadata();
    const sw = (meta.orientation || 1) >= 5 ? meta.height : meta.width, sh = (meta.orientation || 1) >= 5 ? meta.width : meta.height;
    let background = A.path, parts = [], cutNote = 'The whole picture moves (no subject was separated).';
    const bin = await helper('separate');
    if (bin && args.depth !== false) {
      const Z = require('../simthings/separate.cjs').createSeparate({ dir: deps.root, sharp: S, bin, log: deps.log });
      try { const look = await Z.look({ id: c.asset, path: A.path }), big = look.parts.slice().sort((x, y) => y.box[2] * y.box[3] - x.box[2] * x.box[3])[0];
        if (big && big.box[2] * big.box[3] > 0.02 && big.box[2] * big.box[3] < 0.92) { const cut = await Z.cut(c.asset, [big.id]); background = cut.background; parts = cut.parts; cutNote = 'The subject was cut out and moves in front of the background.'; } }
      catch (e) { deps.log('animate_picture: ' + e.message); } finally { await Z.close().catch(() => { }); }
    }
    const out = tmp('.mp4');
    await require('../engines/parallax.cjs').render({ sharp: S, ffmpeg: deps.ffmpeg, background, parts, out, width: W, height: H, seconds, preset: args.camera || 'auto', amount: args.amount || 'medium', sourceWidth: sw, sourceHeight: sh });
    await gone([background === A.path ? null : background, ...parts.map(p => p.file)].filter(Boolean));
    const item = await deps.register(out); item.name = String(A.name || 'Picture').replace(/\.[^.]+$/, '') + ' (moving)';
    await editor('import_media', { project_id: args.project_id, assets: [item], add_to_timeline: false });
    const data = await editor('replace_clip', { project_id: args.project_id, clip_id: args.clip_id, asset_id: item.id });
    return { ...(data && typeof data === 'object' ? data : {}), asset_id: item.id, seconds: r2(seconds), note: cutNote + ' The picture clip now plays that video, same place and length; undo_last_edit takes it back.' };
  }
  handlers.animate_picture = (args, context, editor) => one(() => animatePicture(args, editor));
  return { handlers, ipc: { animate: (projectId, clipId, camera, amount) => one(() => animatePicture({ project_id: String(projectId), clip_id: String(clipId), camera: typeof camera === 'string' ? camera : 'auto', amount: typeof amount === 'string' ? amount : 'medium' }, deps.editor)) } };
};
