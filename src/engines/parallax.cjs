'use strict';
// 0.20 (phase 5): 2.5D picture motion. A still picture becomes a short video with depth: the person or thing in front is
// cut out (Vision, src/simthings/separate.cjs), the gap behind it is painted over, and a camera moves through the two
// layers so the near one moves more than the far one. Camera presets and depth amounts follow the rules in
// knowledge/craft/motion.md (adapted from maobao-ai/banana3-25d-parallax, MIT). Frames are drawn with sharp and encoded
// with ffmpeg; nothing leaves the computer.
const fsp = require('node:fs/promises'), { spawn } = require('node:child_process');

// camera paths over p in 0..1: sideways x and up y in -1..1, and dolly d in 0..1 (toward the subject)
const ease = p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
const PRESETS = {
  push_in: p => ({ x: 0, y: 0, d: ease(p) }),
  pull_out: p => ({ x: 0, y: 0, d: 1 - ease(p) }),
  pan_drift: p => ({ x: -1 + 2 * ease(p), y: 0, d: 0.3 }),
  rise: p => ({ x: 0, y: 1 - 2 * ease(p), d: 0.35 }),
  orbit: p => ({ x: Math.sin(2 * Math.PI * p), y: Math.sin(4 * Math.PI * p) / 2, d: 0.25 })
};
// gentle, medium, strong: sideways and up in pixels on a 1080 wide frame, and how much nearer the camera gets
const AMOUNTS = { gentle: { ax: 24, ay: 8, dz: 0.06 }, medium: { ax: 44, ay: 14, dz: 0.12 }, strong: { ax: 68, ay: 22, dz: 0.18 } };
const DEPTH = { far: 0.35, near: 1 }; // how much each layer moves with the camera

// Picks the camera from the picture, as the rules say: a subject in the middle pushes in, a wide picture drifts,
// a tall subject rises, otherwise a slow orbit.
function pickPreset({ width, height, parts }) {
  const p = parts[0]; if (!p) return width > height * 1.6 ? 'pan_drift' : 'push_in';
  const [x, , w, h] = p.box, centred = Math.abs(x + w / 2 - 0.5) < 0.15;
  if (width > height * 1.6) return 'pan_drift'; if (h > 0.6) return 'rise'; return centred ? 'push_in' : 'orbit';
}

async function render({ sharp, ffmpeg, background, parts, out, width = 1080, height = 1920, seconds = 6, fps = 30, preset = 'auto', amount = 'medium', sourceWidth, sourceHeight, cancelled = () => false }) {
  sharp.cache(false);
  const P = PRESETS[preset === 'auto' ? pickPreset({ width: sourceWidth, height: sourceHeight, parts }) : preset] || PRESETS.push_in, A = AMOUNTS[amount] || AMOUNTS.medium, k = width / 1080;
  // edge guard: a subject that touches the frame edge keeps the moves gentle and the picture zoomed in more
  const edge = parts.some(p => p.box[0] < 0.01 || p.box[0] + p.box[2] > 0.99), amt = edge ? AMOUNTS.gentle : A, base = edge ? 1.22 : 1.14;
  // both layers are first fitted to cover the frame at the largest zoom they will reach, so every frame is a crop
  const cover = Math.max(width / sourceWidth, height / sourceHeight), maxZoom = base * (1 + amt.dz) + 0.02;
  const W = Math.round(sourceWidth * cover * maxZoom), H = Math.round(sourceHeight * cover * maxZoom);
  const bg = await sharp(background).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const fg = await Promise.all(parts.map(async p => { const w = Math.max(1, Math.round(p.box[2] * W)), h = Math.max(1, Math.round(p.box[3] * H)); return { left: Math.round(p.box[0] * W), top: Math.round(p.box[1] * H), w, h, png: await sharp(p.file).resize(w, h, { fit: 'fill' }).png().toBuffer() }; }));
  // one still made of both layers at full size is cut and scaled per frame: the near layer is drawn bigger and further
  // off-centre than the far one by its depth weight, so it seems to sit in front
  const frames = Math.round(seconds * fps), args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', width + 'x' + height, '-framerate', String(fps), '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out];
  await new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }); let err = '';
    p.stderr.on('data', d => { err = (err + d).slice(-1500); }); p.on('error', reject); p.stdin.on('error', () => { });
    p.on('close', c => c === 0 ? resolve() : reject(Error(cancelled() ? 'Stopped.' : 'The moving picture could not be made (' + (err.trim().split('\n').pop() || c) + ').')));
    (async () => {
      try {
        // the view of one layer: at zoom Z (the picture was scaled for maxZoom) it is width * maxZoom / Z pixels of the big picture
        const layer = (w8, cam) => { const Z = base * (1 + cam.d * amt.dz * w8), cw = Math.min(W, Math.round(width * maxZoom / Z)), ch = Math.min(H, Math.round(height * maxZoom / Z)), cx = W / 2 - cam.x * amt.ax * k * w8 * maxZoom, cy = H / 2 - cam.y * amt.ay * k * w8 * maxZoom; return { left: Math.max(0, Math.min(W - cw, Math.round(cx - cw / 2))), top: Math.max(0, Math.min(H - ch, Math.round(cy - ch / 2))), width: cw, height: ch }; };
        const sheet = fg.length ? await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(fg.map(f => ({ input: f.png, left: f.left, top: f.top }))).png().toBuffer() : null;
        for (let i = 0; i < frames; i++) {
          if (cancelled()) { p.kill('SIGKILL'); return; }
          const cam = P(i / Math.max(1, frames - 1)), back = layer(DEPTH.far, cam), front = layer(DEPTH.near, cam);
          let img = sharp(bg, { raw: { width: W, height: H, channels: 3 } }).extract(back).resize(width, height, { fit: 'fill' });
          if (sheet) {
            // the near layer: the cut-outs on a transparent sheet the size of the picture, seen through the near view
            const near = await sharp(sheet).extract(front).resize(width, height, { fit: 'fill' }).png().toBuffer();
            img = sharp(await img.png().toBuffer()).composite([{ input: near }]);
          }
          const raw = await img.removeAlpha().raw().toBuffer();
          if (!p.stdin.write(raw)) await new Promise(r => p.stdin.once('drain', r));
        }
      } catch (e) { p.kill('SIGKILL'); reject(e); return; }
      p.stdin.end();
    })();
  });
  return out;
}
module.exports = { render, pickPreset, PRESETS, AMOUNTS };
