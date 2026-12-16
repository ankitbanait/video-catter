'use strict';
const {ffTime:ffTimeV155}=require('./fftime.cjs');
// 0.15 (Phase 14, E1): stretches of the timeline where nothing is drawn over the footage are decoded and scaled by
// FFmpeg and fed straight to the encoder, instead of being drawn in the export window frame by frame (seek, draw,
// capture: about 26 ms a frame at 1080p). Everything else (titles, captions, zooms, transitions, overlays, clip
// position / crop / fades, colour) still goes through the export window, so it looks exactly as in the preview.
// Before a clip is decoded directly, one of its frames is made both ways and compared (exportProject does this);
// a clip whose frames don't match falls back to the export window.
const { spawn } = require('node:child_process');

const MIN_SECONDS = .5;     // shorter plain stretches aren't worth starting a decoder for (0.22: was 1)
const MOVE_FRAMES = 90;     // a zoomed stretch carries its place on every frame in the filter text, so it is cut to this length
const MARGIN_FRAMES = 2;    // kept away from anything drawn on top, so its first / last frame is never cut

const plainClip = c => c.kind === 'video' && !c.gap
  && !['x', 'y', 'rotation'].some(k => c.transform?.[k]) && (c.transform?.scale ?? 100) === 100 && (c.transform?.opacity ?? 100) === 100
  && !['l', 'r', 't', 'b'].some(k => c.crop?.[k]) && (!c.motion || c.motion === 'none')
  && (c._lutV155 || !Object.values(c.adjustments || {}).some(v => +v)) // exposure / contrast / saturation / warmth (Adjustments)
  && !Object.values(c.keyframes || {}).some(k => k?.length) // animated position / scale / rotation / opacity
  && !(c.motion && !c.motion.off) // 0.16.1: head lock's motion layer
  && (c._lutV155 || !c.look) && !c.flip && !c.chroma && !c.masks?.length; // Phase H: flips and green screen are drawn by the page; 0.15.5 (W4): colour is a 3D LUT (_lutV155) when export.cjs made one

// Frame ranges [n0, n1) that can be decoded directly, each inside one clip.
//  kind 'plain': nothing on top of the footage. kind 'overlay' (with { overlay: true }): only titles, graphics, solid
//  covers or captions on top, which the export window can draw on their own (transparent) for FFmpeg to lay over the
//  decoded footage (Phase 18, E2). Blur and tracking blur read the video, so they need the whole frame drawn.
function plan(state, { fps, frames, speed, captions, overlay = false, camera = false, owner = null, moves = null, width = 0, height = 0 }) {
  if (state.camera || state.colour || state.hiddenTracks?.video) return [];
  if (state.fitBackground === 'blur' && state.fit !== 'cover') return []; // Phase H: the blurred fill is drawn by the page
  if (Object.values(state.adjustments || {}).some(v => v && v !== 100)) return [];
  const clips = state.clips || [], offsets = []; let o = 0;
  for (const c of clips) { offsets.push(o); o += c.end - c.start; }
  const hard = [], gfx = []; const add = (list, a, b) => { if (b > a) list.push([a, b]); };
  const graphicsOnly = e => overlay && !e.tracking && e.kind !== 'blur' && !state.hiddenTracks?.graphics
    && !(e.sim26?.ty === 'host' && e.sim26.el?.st === 'stamp2'); // 0.23: a stamp is multiplied into the footage, which needs the whole frame
  for (const e of state.elements || []) add(graphicsOnly(e) ? gfx : hard, e.start ?? 0, e.end ?? Infinity);
  // 0.22: a zoom or a pan can be made by FFmpeg. moves[n] is the part of the picture the export window shows on frame n
  // ([left, top, 1 / scale], in pixels of the frame), read from the window itself; null where it does anything more than
  // a plain zoom (blur, tilt, rounded corners, light, grain), and those frames stay in the window.
  const zoomed = moves ? [] : hard;
  for (const z of state.zooms || []) add(zoomed, z.start, z.end);
  if (state.zoom) add(zoomed, state.focus?.start ?? 0, state.focus?.end ?? Infinity);
  // 7 Dec 2026: a cut-out layer (WebM with transparency) or one with edge settings is drawn by the page, which keeps the
  // transparency; FFmpeg's own VP9 decoder would drop it.
  // Round 4 (R1): a video layer that holds still (no keyframes, full opacity) is decoded by FFmpeg and cut to its shape
  // there; the export window draws only its border and shadow. Its fades and first / last frames stay in the window.
  const assets = new Map((state.assets || []).map(a => [a.id, a])), cams = [];
  const lookOf = v => (v.linkId && (state.cameraLinks || []).find(l => l.id === v.linkId)) || v;
  const moving = x => Object.values(x?.keyframes || {}).some(k => k?.length) || !!(x?.motion && !x.motion.off);
  const still = v => camera && overlay && assets.get(v.asset)?.kind === 'video' && !assets.get(v.asset)?.alpha && !v.edge && !v.look && !v.chroma && !v.flip && !v.masks?.length && !lookOf(v).masks?.length && !moving(v) && !moving(lookOf(v)) && (lookOf(v).opacity ?? v.opacity ?? 100) >= 100;
  for (const v of state.overlays || []) {
    const a = v.start ?? 0, b = v.end ?? Infinity;
    if (!still(v)) { add(hard, a, b); continue; }
    cams.push([a, b, v.id]); add(hard, a, a + 1e-6); if (Number.isFinite(b)) add(hard, b - 1e-6, b);
    if (v.fadeIn) add(hard, a, a + v.fadeIn); if (v.fadeOut) add(hard, b - v.fadeOut, b);
  }
  clips.forEach((c, i) => {
    if (!plainClip(c)) add(hard, offsets[i], offsets[i] + c.end - c.start);
    // 0.22: only the fade itself is drawn by the window, not the whole clip
    if (c.fadeIn) add(hard, offsets[i], offsets[i] + +c.fadeIn); if (c.fadeOut) add(hard, offsets[i] + c.end - c.start - c.fadeOut, offsets[i] + c.end - c.start);
    if (captions) for (const l of state.transcript || []) {
      if (l.asset && l.asset !== c.asset) continue;
      const a = Math.max(c.start, l.start), b = Math.min(c.end, l.end);
      if (b > a) add(overlay ? gfx : hard, offsets[i] + a - c.start, offsets[i] + b - c.start);
    }
    const t = c.transitionIn;
    if (i > 0 && t && t.type && t.type !== 'cut') add(hard, offsets[i] - (t.duration || .5), offsets[i] + (t.duration || .5));
    if (state.transition === 'fade') { add(hard, offsets[i] - .6, offsets[i] + .6); add(hard, offsets[i] + c.end - c.start - .6, offsets[i] + c.end - c.start); }
    if (state.transition === 'dissolve' && i > 0) add(hard, offsets[i] - .1, offsets[i] + .6);
  });
  /* 0.21: a voiceover on an audio track carries captions too (an explainer has no speech on its pictures) */
  if (captions) for (const x of state.audioClips || []) {
    if (x.role !== 'voice' || x.muted) continue; const sIn = +x.sourceIn || 0;
    for (const l of state.transcript || []) { if (l.asset !== x.asset) continue; const a = Math.max(l.start, sIn), b = Math.min(l.end, sIn + x.end - x.start); if (b > a) add(overlay ? gfx : hard, x.start + a - sIn, x.start + b - sIn); }
  }
  const margin = MARGIN_FRAMES / fps * speed, inside = (list, t) => list.some(([a, b]) => t >= a - margin && t < b + margin);
  const out = []; let cur = null;
  for (let n = 0; n < frames; n++) {
    // 0.22: the clip under a frame is found the way the editor finds it (editor.js source(): lengths taken off one by one),
    // so a frame that falls exactly on a cut goes to the same clip here as in the export window. Summed offsets could
    // differ from that by a rounding hair and start a shot one frame early.
    const t = n / fps * speed; let i = 0, rem = t;
    for (; i < clips.length; i++) { const d = clips[i].end - clips[i].start; if (rem < d || i === clips.length - 1) break; rem -= d; }
    // owner: the clip the export window itself shows on each frame (export.cjs asks it), which settles a frame on a cut
    if (owner && Number.isInteger(owner[n]) && clips[owner[n]] && Math.abs(owner[n] - i) === 1) { i = owner[n]; rem = Math.max(0, Math.min(t - offsets[i], clips[i].end - clips[i].start - 1e-9)); }
    const within = i < clips.length && rem < clips[i].end - clips[i].start;
    const on = cams.filter(([a, b]) => t >= a && t < b), drawn = inside(gfx, t);
    const move = !!moves && inside(zoomed, t), src = move ? assets.get(clips[i]?.asset) : null;
    const kind = !within || inside(hard, t) || on.length > 1 || (move && (on.length || !moves[n] || !zoomable(src, state.fit, width, height))) ? null : on.length || drawn ? 'overlay' : 'plain';
    const cam = kind === 'overlay' && on[0] ? on[0][2] : '', fixed = !!cam && !drawn;
    if (kind) {
      if (cur && cur.clip === i && cur.kind === kind && cur.n1 === n && (cur.cam || '') === cam && !!cur.still === fixed && !!cur.move === move) cur.n1 = n + 1;
      else { cur = { clip: i, n0: n, n1: n + 1, offset: offsets[i], kind, ...(cam ? { cam, still: fixed } : {}), ...(move ? { move: moves } : {}) }; out.push(cur); }
    } else cur = null;
  }
  // 0.22: the safety margin of a title that starts or ends right at a cut can spill one or two frames into the shot next to
  // it, where nothing is drawn. Those frames join that shot's plain stretch instead of being a piece of their own.
  const strict = t => gfx.some(([a, b]) => t >= a - 1e-6 && t < b + 1e-6);
  for (let k = 0; k < out.length; k++) {
    const p = out[k]; if (p.kind !== 'overlay' || p.cam || p.n1 - p.n0 > MARGIN_FRAMES) continue;
    let bare = true; for (let n = p.n0; n < p.n1; n++) if (strict(n / fps * speed)) bare = false;
    const join = q => q && q.kind === 'plain' && q.clip === p.clip && !!q.move === !!p.move && (q.n1 === p.n0 || q.n0 === p.n1);
    if (bare && (join(out[k - 1]) || join(out[k + 1]))) p.kind = 'plain';
  }
  // Short plain stretches between overlays become overlay (no decoder start for a few frames); then drop what is too short.
  for (let k = 1; k < out.length - 1; k++) { const p = out[k]; if (p.kind === 'plain' && p.n1 - p.n0 < MIN_SECONDS * fps && out[k - 1].kind === 'overlay' && !out[k - 1].cam && out[k - 1].n1 === p.n0 && out[k - 1].clip === p.clip && !!out[k - 1].move === !!p.move) p.kind = 'overlay'; }
  const merged = []; for (const p of out) { const last = merged.at(-1); if (last && last.kind === p.kind && last.clip === p.clip && last.n1 === p.n0 && (last.cam || '') === (p.cam || '') && !!last.still === !!p.still && !!last.move === !!p.move) last.n1 = p.n1; else merged.push({ ...p }); }
  return merged.filter(s => s.n1 - s.n0 >= (s.kind === 'overlay' ? Math.ceil(fps / 2) : MIN_SECONDS * fps)).flatMap(s => {
    const len = s.n1 - s.n0; if (!s.move || len <= MOVE_FRAMES) return [s];
    const parts = Math.ceil(len / MOVE_FRAMES), at = k => s.n0 + Math.round(len * k / parts);
    return Array.from({ length: parts }, (_, k) => ({ ...s, n0: at(k), n1: at(k + 1) }));
  });
}

// 0.22: the window zooms into the footage at its own resolution. FFmpeg zooms the footage already fitted to the frame, which
// is the same thing only while that is not smaller than the footage: larger footage (4K in a 1080p export) would lose detail
// in a zoom, so it stays in the window.
function zoomable(asset, fit, width, height) {
  if (!asset?.width || !asset?.height || !width || !height) return false;
  const k = fit === 'cover' ? Math.max(width / asset.width, height / asset.height) : Math.min(width / asset.width, height / asset.height);
  return k >= .999;
}

// The zoom as a filter: perspective samples the picture at sub-pixel places with its corners given per frame (zoompan and
// crop move in whole pixels, which makes a slow zoom shake). Its samples are counted from pixel centres, hence the halves.
// The values are written as a balanced tree of tests on the frame number; `on` is 1, not 0, on the first frame.
function moveFilter(stretch, width, height) {
  const rows = []; for (let n = stretch.n0; n < stretch.n1; n++) rows.push(stretch.move[n] || [0, 0, 1]);
  if (rows.every(r => r[0] === 0 && r[1] === 0 && r[2] === 1)) return '';
  const tree = f => { const go = (a, b) => b - a === 1 ? String(+f(rows[a]).toFixed(4)) : `if(lte(on,${(a + b) >> 1}),${go(a, (a + b) >> 1)},${go((a + b) >> 1, b)})`; return "'" + go(0, rows.length) + "'"; };
  const half = r => r[2] / 2 - .5, L = tree(r => r[0] + half(r)), T = tree(r => r[1] + half(r)), R = tree(r => r[0] + half(r) + width * r[2]), B = tree(r => r[1] + half(r) + height * r[2]);
  return `,format=gbrp,perspective=x0=${L}:y0=${T}:x1=${R}:y1=${T}:x2=${L}:y2=${B}:x3=${R}:y3=${B}:interpolation=${stretch.cubic ? 'cubic' : 'linear'}:sense=source:eval=frame,format=bgra`;
}

// FFmpeg filter that places the footage on the canvas as the editor does (object-fit contain or cover).
// Placement: the picture is sized and positioned as Chrome lays it out (exact size and offset rounded to whole
// pixels); a one-pixel difference on a screen recording full of small text is clearly visible to the check.
// Scaling: area when shrinking, bicubic when enlarging (closest to Chrome on screen text).
// Timing: output frame k shows the last source frame that started at or before its time, as a video element does
// (round=up with a hair subtracted, so a frame starting exactly on the time counts). Colour: Chrome treats untagged
// HD video as BT.709; `matrix` is 'bt709' or 'auto' (the file's own tag).
// 0.22: Chrome shows footage tagged with the BT.709 camera curve through a conversion to the screen's sRGB curve, which
// lifts the mid-tones by about 8 percent; FFmpeg passes the values through. With trc, the decode applies the same
// conversion (one 256-entry table per channel), so camera footage matches the export window and can take the fast path.
const TRC709 = (() => { const e = "st(0,if(lt(val/255,0.081),val/255/4.5,pow((val/255+0.099)/1.099,2.2222)))*0+255*if(lte(ld(0),0.0031308),12.92*ld(0),1.055*pow(ld(0),0.41667)-0.055)"; return `lutrgb=r='${e}':g='${e}':b='${e}'`; })();
function placeFilter({ width, height, fit, pad, speed, fps, skip, matrix = 'bt709', source, lut, trc }) {
  const sw = source?.width || width, sh = source?.height || height;
  const k = fit === 'cover' ? Math.max(width / sw, height / sh) : Math.min(width / sw, height / sh);
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k)), flags = k < 1 ? 'area' : 'bicubic';
  const scale = `scale=${w}:${h}:flags=${flags}:in_color_matrix=${matrix},format=bgra` + (trc ? ',' + TRC709 : '') + (lut ? `,${/\.1d\.cube$/.test(lut) ? 'lut1d' : 'lut3d'}=file='${String(lut).replace(/\\/g, '/').replace(/([:'\\])/g, '\\$1')}':interp=${/\.1d\.cube$/.test(lut) ? 'nearest' : 'tetrahedral'}` : '');
  const place = fit === 'cover'
    ? `crop=${width}:${height}:${Math.round((w - width) / 2)}:${Math.round((h - height) / 2)}`
    : `pad=${width}:${height}:${Math.round((width - w) / 2)}:${Math.round((height - h) / 2)}:color=${pad || 'black'}`;
  // 0.22: the window seeks 2 ms into each frame (exportSeekBiasV9 in runtime.js), so it shows the last source frame that starts by
  // then. The same 2 ms here (it was 0.5) picks the same frame from 50 and 60 fps phone footage, whose frame times wander.
  return `setpts=(PTS-${skip.toFixed(6)}/TB-0.002/TB)/${speed},fps=${fps}:start_time=0:round=up,${scale},${place},setsar=1`;
}

// FFmpeg input arguments and filter for frames [n0, n1) of a stretch (raw BGRA out, the same layout the export
// window's capture gives). If the source runs out, its last frame is held, as the editor does.
function decodeArgs({ asset, clip, stretch, fps, speed, width, height, fit, pad, matrix, trc }) {
  // 0.22: shift (in output frames, may be a half) moves the decode in time so it shows the same source frame the export
  // window shows; export.cjs measures it once per clip.
  const source = Math.max(0, clip.start + (stretch.n0 / fps * speed - stretch.offset) + (stretch.shift || 0) / fps * speed);
  // 0.22: decoding starts at the keyframe before this place and the filter drops what comes before it, so the first frame is
  // the one showing at that time even after a long still stretch (a screen recording that pauses). Before, a one-second
  // run-up was decoded, which missed that frame when the pause was longer, and cost sixty frames a piece at 60 fps.
  return {
    input: ['-nostdin', '-noaccurate_seek', '-ss', ffTimeV155(source), '-i', asset.previewPath || asset.path, '-map', '0:v:0', '-an'],
    filter: placeFilter({ width, height, fit, pad, speed, fps, skip: 0, matrix, source: asset, lut: clip._lutV155, trc }) + ',tpad=stop_mode=clone:stop=-1' + (stretch.move ? moveFilter(stretch, width, height) : ''),
    count: stretch.n1 - stretch.n0,
  };
}

// Starts a decoder for a stretch and hands out its frames one at a time. next() gives null if nothing came at all.
function feed(opts) {
  const { width, height, ffmpeg } = opts, size = width * height * 4, d = decodeArgs(opts);
  const args = ['-v', 'error', ...d.input, '-vf', d.filter, '-frames:v', String(d.count), '-f', 'rawvideo', 'pipe:1'];
  if (process.env.VV_DIRECT_LOG) require('node:fs').appendFileSync(process.env.VV_DIRECT_LOG, JSON.stringify(args) + '\n');
  const proc = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let chunks = [], have = 0, ended = false, last = null, err = '';
  const waiters = new Set(), wake = () => { for (const w of waiters) w(); waiters.clear(); };
  proc.stdout.on('data', x => { chunks.push(x); have += x.length; if (have > size * 3) proc.stdout.pause(); wake(); });
  proc.stdout.on('end', () => { ended = true; wake(); });
  proc.stderr.on('data', x => { err = (err + x).slice(-2000); });
  proc.on('error', () => { ended = true; wake(); });
  return {
    async next() {
      while (have < size && !ended) await new Promise(r => waiters.add(r));
      if (have < size) return last;
      const all = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, have), frame = all.subarray(0, size);
      chunks = have > size ? [all.subarray(size)] : []; have -= size; last = frame;
      if (have < size * 2) proc.stdout.resume();
      return frame;
    },
    stop() { if (proc.exitCode == null) proc.kill('SIGKILL'); },
    error: () => err,
  };
}

// Peak signal-to-noise ratio of two BGRA frames (alpha ignored), sampled on a grid for speed.
function psnr(a, b, width, height) {
  let sum = 0, n = 0;
  for (let y = 0; y < height; y += 3) for (let x = 0; x < width; x += 3) {
    const i = (y * width + x) * 4;
    for (let k = 0; k < 3; k++) { const d = a[i + k] - b[i + k]; sum += d * d; } n += 3;
  }
  const mse = sum / n; return mse === 0 ? 99 : 10 * Math.log10(255 * 255 / mse);
}

// Colour of the bars around footage that doesn't fill the canvas, read from a frame the export window drew.
function padColour(bitmap, width, height, asset, fit) {
  if (fit === 'cover' || !asset.width || !asset.height) return null;
  const canvas = width / height, media = asset.width / asset.height; if (Math.abs(canvas - media) < .01) return null;
  const i = 0, hex = v => v.toString(16).padStart(2, '0');
  return '0x' + hex(bitmap[i + 2]) + hex(bitmap[i + 1]) + hex(bitmap[i]); // BGRA → RGB
}

// 0.15.1: the lowest PSNR of any 64-pixel tile. A whole-frame PSNR can stay high when only a small part is wrong (a caption,
// a title or a camera circle missing from the graphics layer, as on Windows), so overlay checks need this as well.
function worstTile(a, b, width, height, tile = 64) {
  let worst = 99;
  for (let ty = 0; ty < height; ty += tile) for (let tx = 0; tx < width; tx += tile) {
    let sum = 0, n = 0;
    for (let y = ty; y < Math.min(height, ty + tile); y += 2) for (let x = tx; x < Math.min(width, tx + tile); x += 2) {
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) { const d = a[i + k] - b[i + k]; sum += d * d; } n += 3;
    }
    if (n) { const mse = sum / n, q = mse === 0 ? 99 : 10 * Math.log10(255 * 255 / mse); if (q < worst) worst = q; }
  }
  return worst;
}

// 0.22: lays the window's graphics (premultiplied BGRA) over the footage. Since FFmpeg 8 the overlay filter goes by the mark each frame
// carries, and raw frames carry none, so its alpha option alone no longer had any effect: transparency was applied twice and
// fading titles and soft shadows came out too dark. The frames are marked too where this FFmpeg knows how (older ones go by the option).
const markCache = new Map();
function alphaMark(ffmpeg) {
  if (!markCache.has(ffmpeg)) markCache.set(ffmpeg, new Promise(res => {
    let out = ''; const p = spawn(ffmpeg, ['-hide_banner', '-h', 'filter=setparams'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    p.stdout.on('data', x => { out += x; }); p.on('error', () => res('')); p.on('close', () => res(/alpha_mode/.test(out) ? 'setparams=alpha_mode=premultiplied,' : ''));
  }));
  return markCache.get(ffmpeg);
}
const layGraphics = (under, gfx, mark) => `${gfx}${mark}setpts=PTS-STARTPTS[g];${under}[g]overlay=0:0:alpha=premultiplied:format=auto:eof_action=pass`;

module.exports = { alphaMark, layGraphics, plan, feed, decodeArgs, psnr, worstTile, padColour, placeFilter, plainClip, moveFilter };
