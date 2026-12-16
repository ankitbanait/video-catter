'use strict';
// 0.15.5 (A6): a short report on one media file, from one ffmpeg pass: shot changes, sharpness, loudness and how
// much of it is silent. Video is read at 4 frames a second and 320 px wide, so a long file stays quick.
// 0.16.1 (A6): shakiness too, from the same pass. The video is also read as small grey frames (160 px wide, about 8
// a second, every nth frame so they stay evenly spaced). The shift between two frames is found by matching the whole picture, the intended camera move is a one
// second average of those shifts, and what is left over is the shake. If any of this fails the report has no shake.
const { spawn } = require('child_process');
function run(ffmpeg, args, limitMs, onOut) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { windowsHide: true }); let err = '';
    const timer = setTimeout(() => { p.kill(); reject(Error('The footage report took too long.')); }, limitMs);
    p.stderr.on('data', d => { err += d; if (err.length > 8e6) err = err.slice(-4e6); });
    if (onOut) p.stdout.on('data', d => onOut(d, err));
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', c => { clearTimeout(timer); c === 0 ? resolve(err) : reject(Error('The footage report failed.')); });
  });
}
const r2 = n => Math.round(n * 100) / 100;
function parse(text, info, detail = false) {
  const out = {};
  if (info.video) {
    /* 0.21: the detector reports its second frame as a change in many phone clips (the camera is still settling); nothing in the first half second is a cut */
    const cuts = [...text.matchAll(/lavfi\.scd\.time=([\d.]+)/g)].map(m => r2(+m[1])).filter(t => t >= 0.5);
    out.shot_changes = cuts.length; out.shot_change_times = cuts.slice(0, 60);
    const blur = []; let at = 0; for (const line of text.split(/\r?\n/)) { const t = /pts_time:([\d.]+)/.exec(line); if (t) at = +t[1]; const b = /lavfi\.blur=([\d.]+)/.exec(line); if (b) blur.push([at, +b[1]]); }
    if (detail) { out.all_shot_changes = cuts; out.blur_times = blur.map(b => [r2(b[0]), r2(b[1])]); }
    if (blur.length) {
      const vals = blur.map(b => b[1]), avg = vals.reduce((a, b) => a + b, 0) / vals.length, sorted = [...blur].sort((a, b) => b[1] - a[1]);
      out.blur = { average: r2(avg), scale: 'lower is sharper; above 6 looks soft', softest_times: sorted.slice(0, 5).filter(b => b[1] > avg * 1.25).map(b => r2(b[0])) };
    }
  }
  if (info.audio) {
    const I = /I:\s+(-?[\d.]+) LUFS/.exec(text.slice(text.lastIndexOf('Summary:'))); if (I) out.loudness_lufs = +I[1];
    const starts = [...text.matchAll(/silence_start: ([\d.]+)/g)].map(m => +m[1]), ends = [...text.matchAll(/silence_end: ([\d.]+)/g)].map(m => +m[1]);
    let silent = 0; starts.forEach((s, i) => { silent += (ends[i] ?? info.duration) - s; });
    out.silent_percent = info.duration ? Math.round(silent / info.duration * 100) : null;
    out.speech_or_sound = out.silent_percent == null ? null : out.silent_percent > 80 ? 'mostly silent' : out.silent_percent > 35 ? 'some sound' : 'sound most of the time';
  }
  return out;
}

// 0.16.1 (A6): shakiness.
const SW = 160, STEP = 0.115, R = 8, T = 32, CUT = 14;
const DIMS = /Output #1, rawvideo[\s\S]*?Stream #1:0[^\n]*?, (\d+)x(\d+)/;
function halve(a, w, h) {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; out[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1] + 2) >> 2; }
  return out;
}
// Mean difference between a and b moved by (dx, dy), over a fixed part of a. Big differences are capped at T,
// so a person moving in a still shot does not pull the match.
function cost(a, b, w, x0, x1, y0, y1, dx, dy) {
  let s = 0;
  for (let y = y0; y < y1; y++) { const ra = y * w, rb = (y + dy) * w + dx; for (let x = x0; x < x1; x++) { const d = a[ra + x] - b[rb + x]; s += d < 0 ? (d < -T ? T : -d) : (d > T ? T : d); } }
  return s / ((x1 - x0) * (y1 - y0));
}
// How far the picture moved from frame b to frame a, in pixels: [dx, dy]. [0, 0] for a flat picture, null over a cut.
// At half size each block of the picture finds its own move (ties go to no move, so plain stripes or walls do not
// guess) and the median of the blocks wins. When most blocks do not agree with it, things are moving inside the
// picture rather than the camera moving, so it counts as no move. The move is then refined at full size to a
// fraction of a pixel, only where the match is clearly sharper than its neighbours.
function shift(a, b, w, h) {
  const w2 = w >> 1, h2 = h >> 1, A = halve(a, w, h), B = halve(b, w, h), rx = R, ry = Math.min(R, h2 >> 2);
  const x0 = rx, x1 = w2 - rx, y0 = ry, y1 = h2 - ry, cols = 4, rows = Math.max(2, Math.min(8, Math.round(cols * (y1 - y0) / (x1 - x0)))), mx = [], my = [];
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const bx0 = x0 + Math.floor(q * (x1 - x0) / cols), bx1 = x0 + Math.floor((q + 1) * (x1 - x0) / cols), by0 = y0 + Math.floor(r * (y1 - y0) / rows), by1 = y0 + Math.floor((r + 1) * (y1 - y0) / rows);
    let tex = 0; for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) { const i = y * w2 + x; tex += Math.abs(A[i + 1] - A[i]) + Math.abs(A[i + w2] - A[i]); }
    if (tex / ((bx1 - bx0) * (by1 - by0)) < 1.5) continue;
    let best = Infinity, bx = 0, by = 0;
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) { const c = cost(A, B, w2, bx0, bx1, by0, by1, dx, dy) + 0.05 * (Math.abs(dx) + Math.abs(dy)); if (c < best) { best = c; bx = dx; by = dy; } }
    mx.push(bx); my.push(by);
  }
  if (!mx.length) return [0, 0];
  const med = l => { l.sort((p, q) => p - q); const k = l.length >> 1; return l.length % 2 ? l[k] : Math.round((l[k - 1] + l[k]) / 2); };
  const bx = med([...mx]), by = med([...my]); let agree = 0; for (let i = 0; i < mx.length; i++) if (Math.abs(mx[i] - bx) <= 1 && Math.abs(my[i] - by) <= 1) agree++;
  if (agree < 0.6 * mx.length) return [0, 0];
  if (cost(A, B, w2, x0, x1, y0, y1, bx, by) > CUT) return null;
  const ex = 2 * rx + 3, ey = 2 * ry + 3, memo = new Map();
  const c = (dx, dy) => { const k = dx * 1000 + dy; if (!memo.has(k)) memo.set(k, cost(a, b, w, ex, w - ex, ey, h - ey, dx, dy)); return memo.get(k); };
  let cx = 2 * bx, cy = 2 * by, top = Infinity, fx = cx, fy = cy;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = c(cx + i, cy + j); if (v < top) { top = v; fx = cx + i; fy = cy + j; } }
  const part = (l, m, r) => { const d = l - 2 * m + r; return d > m ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)) : 0; };
  return [fx + part(c(fx - 1, fy), top, c(fx + 1, fy)), fy + part(c(fx, fy - 1), top, c(fx, fy + 1))];
}
// Reads the raw grey frames as they arrive and keeps only the shift of each frame from the one before.
function shakeReader() {
  let w = 0, h = 0, size = 0, frame = null, fill = 0, prev = null, n = 0, failed = false; const pending = [], moves = [];
  const take = chunk => {
    for (let o = 0; o < chunk.length;) {
      const k = Math.min(size - fill, chunk.length - o); chunk.copy(frame, fill, o, o + k); fill += k; o += k;
      if (fill === size) { if (prev) moves.push({ i: n, m: shift(frame, prev, w, h) }); prev = frame; frame = Buffer.alloc(size); fill = 0; n++; }
    }
  };
  const ready = err => {
    if (size) return true; const d = DIMS.exec(err || ''); if (!d) return false;
    w = +d[1]; h = +d[2]; if (w < 48 || h < 24 || h > 4000) { failed = true; return false; }
    size = w * h; frame = Buffer.alloc(size); pending.splice(0).forEach(take); return true;
  };
  return {
    data(chunk, err) { if (failed) return; try { if (ready(err)) take(chunk); else if (!failed) pending.push(chunk); } catch { failed = true; } },
    result(err, duration, seconds = 1800, detail = false) {
      if (failed || !ready(err)) return null;
      // frame times from the frame count: the frames are evenly spaced over what was read
      const cuts = [...err.matchAll(/lavfi\.scd\.time=([\d.]+)/g)].map(m => +m[1]), dt = duration > 0 && n > 1 ? Math.min(duration, seconds) / n : 0.125;
      return score(moves.map(x => { const t = (x.i - 0.5) * dt; return { t, m: cuts.some(c => t > c - 0.3 && t < c + 0.1) ? null : x.m }; }), w, duration, detail);
    },
  };
}
// Shake per second, in hundredths of the picture width, to a 0 to 100 score.
const NOISE = 0.05, SCALE = 0.8;
const toScore = j => Math.round(100 * (1 - Math.exp(-Math.max(0, j - NOISE) / SCALE)));
const label = s => s < 20 ? 'steady' : s < 45 ? 'a little shaky' : s < 70 ? 'shaky' : 'very shaky';
function score(moves, w, duration, detail = false) {
  const res = []; let seg = [];
  const flush = () => {
    if (seg.length >= 4) seg.forEach((x, i) => {
      let sx = 0, sy = 0, k = 0; for (let j = Math.max(0, i - 4); j <= Math.min(seg.length - 1, i + 4); j++) { sx += seg[j].m[0]; sy += seg[j].m[1]; k++; }
      res.push({ t: x.t, r: Math.hypot(x.m[0] - sx / k, x.m[1] - sy / k) * 100 / w });
    });
    seg = [];
  };
  for (const x of moves) { if (x.m) seg.push(x); else flush(); } flush();
  if (res.length < 4) return null;
  const rms = list => Math.sqrt(list.reduce((s, x) => s + x.r * x.r, 0) / list.length), secs = new Map();
  for (const x of res) { const k = Math.floor(x.t); if (!secs.has(k)) secs.set(k, []); secs.get(k).push(x); }
  const all = toScore(rms(res)), end = duration || Infinity;
  const worst = [...secs].filter(([, l]) => l.length >= 4).map(([k, l]) => [k, toScore(rms(l))]).filter(([, s]) => s >= 20).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => ({ start: k, end: r2(Math.min(k + 1, end)) }));
  /* 0.21: what an editor needs to pick a shot: the calmest seconds (not the first second of a clip, where the phone is still being raised) */
  const calm = [...secs].filter(([k, l]) => l.length >= 4 && k >= 1 && k + 1 <= end).map(([k, l]) => [k, toScore(rms(l))]).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([k, v]) => ({ start: k, end: r2(Math.min(k + 1, end)), score: v }));
  return { score: all, label: label(all), scale: '0 is steady, 100 is very shaky', worst, ...(calm.length ? { steadiest: calm } : {}), ...(detail ? { seconds: [...secs].filter(([, l]) => l.length >= 4).map(([k, l]) => [k, toScore(rms(l))]).sort((a, b) => a[0] - b[0]) } : {}) };
}

/* 0.22: the footage library asks for more: `seconds` reads past the first half hour, `detail` adds every shot change and the blur and shake of each second */
async function report(ffmpeg, file, info, { seconds = 1800, detail = false } = {}) {
  const limit = Math.max(10 * 60 * 1000, seconds * 1000);
  const scan = 'fps=4,scale=320:-2,scdet=threshold=12,blurdetect=block_width=32:block_height=32,metadata=mode=print[v]';
  const args = shake => {
    const parts = [], maps = [];
    if (info.video) { parts.push(shake ? `[0:v:0]split[v0][v1];[v0]${scan};[v1]select='isnan(prev_selected_t)+gte(t-prev_selected_t,${STEP})',scale=${SW}:-2,format=gray[s]` : '[0:v:0]' + scan); maps.push('-map', '[v]'); }
    if (info.audio) { parts.push('[0:a:0]silencedetect=noise=-35dB:d=0.5,ebur128=framelog=quiet[a]'); maps.push('-map', '[a]'); }
    if (!parts.length) return null;
    return ['-hide_banner', '-nostats', '-i', file, '-t', String(seconds), '-filter_complex', parts.join(';'), ...maps, '-f', 'null', '-', ...(shake ? ['-map', '[s]', '-t', String(seconds), '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'] : [])];
  };
  if (!args(false)) return {};
  if (info.video) {
    const reader = shakeReader(); let text = null;
    try { text = await run(ffmpeg, args(true), limit, reader.data); } catch (e) { if (/too long/.test(e.message)) throw e; }
    if (text != null) {
      const out = parse(text, info, detail);
      try { const s = reader.result(text, info.duration, seconds, detail); if (s) out.shake = s; } catch {}
      return out;
    }
  }
  const text = await run(ffmpeg, args(false), limit);
  return parse(text, info, detail);
}
module.exports = { report, parse };
