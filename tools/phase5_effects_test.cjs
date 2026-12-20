'use strict';
// 0.20 (phase 5): 2.5D picture motion (src/engines/parallax.cjs) and presenter effects (connector/host-text.cjs).
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const P = require('../src/engines/parallax.cjs'), { presenterEffect } = require('../src/connector/host-text.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const ffmpeg = [path.join(os.homedir(), '.local', 'bin', 'ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(f => fs.existsSync(f));
(async () => {
  // presenter effects: each one becomes ordinary tool calls, clear of the face
  const calls = []; const run = (name, a) => { calls.push([name, a]); return { data: { ok: true } }; };
  presenterEffect({ project_id: 'p', clip_id: 'c', kind: 'word_behind', text: 'focus', start: 2 }, run);
  ok(calls[0][0] === 'add_text' && calls[0][1].behind_subject && calls[0][1].text === 'FOCUS' && calls[0][1].end === 5, 'word behind the head: big text behind the person for 3 s');
  presenterEffect({ project_id: 'p', clip_id: 'c', kind: 'side_label', text: 'Day 1', side: 'left', start: 1, end: 3 }, run);
  ok(calls[1][1].attach_to.track === 'face' && calls[1][1].attach_to.offset_x < -20, 'label beside the head follows the face, off to the side');
  presenterEffect({ project_id: 'p', clip_id: 'c', kind: 'chest_label', text: 'Founder', start: 1 }, run);
  ok(calls[2][1].attach_to.offset_y >= 25, 'label below the face, not over it');
  presenterEffect({ project_id: 'p', kind: 'name_label', text: 'Asha Rao', subtitle: 'Chef', start: 0 }, run);
  ok(calls[3][0] === 'add_graphic' && calls[3][1].kind === 'name_label' && calls[3][1].y >= 75, 'name and role low in the frame');
  assert.throws(() => presenterEffect({ project_id: 'p', clip_id: 'c', kind: 'side_label', text: 'x', start: 0, end: 12 }, run)); n++;
  assert.throws(() => presenterEffect({ project_id: 'p', kind: 'word_behind', text: 'x', start: 0 }, run)); n++;
  // camera picked from the picture
  ok(P.pickPreset({ width: 3000, height: 1200, parts: [] }) === 'pan_drift' && P.pickPreset({ width: 1000, height: 1500, parts: [{ box: [0.3, 0.1, 0.4, 0.8] }] }) === 'rise' && P.pickPreset({ width: 1000, height: 1000, parts: [{ box: [0.35, 0.3, 0.3, 0.3] }] }) === 'push_in', 'camera chosen from the picture and its subject');
  let sharp = null; try { sharp = require('sharp'); } catch { }
  if (!ffmpeg || !sharp) { console.log('phase 5 effects: ' + n + ' checks passed (render skipped)'); return; }
  // a render: background and a subject layer; the subject moves more than the background
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-plx-')), bg = path.join(dir, 'bg.png'), fg = path.join(dir, 'fg.png'), out = path.join(dir, 'o.mp4');
  const W = 800, H = 1000, px = Buffer.alloc(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; px[i] = (x * 7) % 255; px[i + 1] = (y * 5) % 255; px[i + 2] = ((x + y) * 3) % 255; }
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(bg);
  await sharp({ create: { width: 240, height: 400, channels: 4, background: { r: 250, g: 250, b: 250, alpha: 1 } } }).png().toFile(fg);
  await P.render({ sharp, ffmpeg, background: bg, parts: [{ file: fg, box: [0.35, 0.3, 0.3, 0.4] }], out, width: 540, height: 960, seconds: 2, preset: 'pan_drift', amount: 'strong', sourceWidth: W, sourceHeight: H });
  const frames = execFileSync(ffmpeg, ['-v', 'error', '-i', out, '-vf', 'select=eq(n\\,0)+eq(n\\,59),scale=54:96,format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1e7 });
  const a = frames.subarray(0, 54 * 96), b = frames.subarray(54 * 96, 2 * 54 * 96);
  const white = f => { let s = 0, k = 0; for (let y = 0; y < 96; y++) for (let x = 0; x < 54; x++) if (f[y * 54 + x] > 240) { s += x; k++; } return k ? s / k : null; };
  ok(frames.length === 2 * 54 * 96, 'a 2 s video of 60 frames');
  const wa = white(a), wb = white(b); ok(wa != null && wb != null && Math.abs(wa - wb) > 1.5, 'the subject moves across the frame (' + (wa && wa.toFixed(1)) + ' to ' + (wb && wb.toFixed(1)) + ')');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('phase 5 effects: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
