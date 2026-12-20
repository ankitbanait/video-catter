'use strict';
const {ffTime:ffTimeV155}=require('./fftime.cjs');
// 0.15 (Phase 33): Windows (and any non-Mac) version of object tracking, which the macOS helper
// (native-bin/visor-utilities, built on Vision) provides. Same interface as the helper: run([command, input], opts, ctx)
// resolves to the JSON text the helper would print. 0.20: the PDF, OCR and background tools were removed with All tools.
//   track     → { start, end, frames, lostAt } template tracking on frames decoded by FFmpeg
const { spawn } = require('node:child_process');

function exec(bin, args, { ok = [0], input } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true }); let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; }); p.on('error', reject);
    if (input) p.stdin.end(input); else p.stdin.end();
    p.on('close', code => ok.includes(code) ? resolve(out) : reject(Error((err || out || 'Failed (' + code + ')').trim().split('\n').slice(-2).join(' '))));
  });
}

// ---------- tracking ----------
// Follows the chosen box through the range: frames are decoded small and grey (10 a second); each frame searches near
// the last position for the best match of the box's look (which adapts slowly). If the match stays poor, the region is
// reported lost at that moment, as the macOS tracker does.
async function track(input, opts, ctx) {
  const FPS = 10, W = 320, { start, end } = opts;
  const probe = await exec(ctx.ffmpeg, ['-hide_banner', '-i', input], { ok: [0, 1] }).catch(e => e.message);
  const m = /, (\d{2,5})x(\d{2,5})[, ]/.exec(probe), aspect = m ? +m[2] / +m[1] : 9 / 16, H = Math.max(2, Math.round(W * aspect / 2) * 2);
  const raw = await new Promise((resolve, reject) => {
    const p = spawn(ctx.ffmpeg, ['-v', 'error', '-ss', ffTimeV155(start), '-t', ffTimeV155(end - start), '-i', input, '-vf', `fps=${FPS},scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { windowsHide: true });
    const chunks = []; p.stdout.on('data', d => chunks.push(d)); p.on('error', reject); p.on('close', c => c === 0 ? resolve(Buffer.concat(chunks)) : reject(Error('Could not read the video for tracking.')));
  });
  const size = W * H, count = Math.floor(raw.length / size); if (!count) throw Error('Could not read the video for tracking.');
  const bw = Math.min(W, Math.max(6, Math.round(opts.width * W))), bh = Math.min(H, Math.max(6, Math.round(opts.height * H)));
  let x = Math.max(0, Math.min(W - bw, Math.round(opts.x * W))), y = Math.max(0, Math.min(H - bh, Math.round(opts.y * H)));
  const step = Math.max(1, Math.round(Math.max(bw, bh) / 40));                 // sample about 40 points across the box
  const tpl = new Float32Array(bw * bh); for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) tpl[j * bw + i] = raw[(y + j) * W + x + i];
  const frames = [{ t: +start.toFixed(3), x: opts.x, y: opts.y, width: opts.width, height: opts.height }];
  let bad = 0, lostAt = null; const reach = Math.max(8, Math.round(Math.max(bw, bh) * .6));
  for (let f = 1; f < count; f++) {
    const off = f * size; let best = Infinity, bx = x, by = y;
    for (let dy = -reach; dy <= reach; dy += 2) for (let dx = -reach; dx <= reach; dx += 2) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx + bw > W || ny + bh > H) continue;
      let sad = 0, n = 0; for (let j = 0; j < bh; j += step) { const row = off + (ny + j) * W + nx; for (let i = 0; i < bw; i += step) { sad += Math.abs(raw[row + i] - tpl[j * bw + i]); n++; } if (sad / n > best) break; }
      if (sad / n < best) { best = sad / n; bx = nx; by = ny; }
    }
    for (const [ddx, ddy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {                // refine to one pixel
      const nx = bx + ddx, ny = by + ddy; if (nx < 0 || ny < 0 || nx + bw > W || ny + bh > H) continue;
      let sad = 0, n = 0; for (let j = 0; j < bh; j += step) for (let i = 0; i < bw; i += step) { sad += Math.abs(raw[off + (ny + j) * W + nx + i] - tpl[j * bw + i]); n++; }
      if (sad / n < best) { best = sad / n; bx = nx; by = ny; }
    }
    x = bx; y = by; const t = +(start + f / FPS).toFixed(3);
    if (best > 38) { if (++bad >= 5 && lostAt == null) { lostAt = +(start + (f - 4) / FPS).toFixed(3); break; } } else bad = 0;
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const k = j * bw + i; tpl[k] = tpl[k] * .9 + raw[off + (y + j) * W + x + i] * .1; }
    frames.push({ t, x: x / W, y: y / H, width: bw / W, height: bh / H });
  }
  return { start, end, frames, ...(lostAt != null ? { lostAt } : {}) };
}

// ---------- the helper's interface ----------
async function run(args, opts = {}, ctx = {}) {
  const [cmd, input] = args;
  if (cmd === 'track') return JSON.stringify(await track(input, opts, ctx));
  throw Error('This is not available on this computer.');
}
module.exports = { run, track };
