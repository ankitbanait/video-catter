'use strict';
// 0.20 (phase 4): reading a reference video (src/engines/reference.cjs): shots, pacing, the summary the AI plans from.
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const R = require('../src/engines/reference.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const ffmpeg = process.env.FFMPEG || [path.join(os.homedir(), '.local', 'bin', 'ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(f => fs.existsSync(f));
(async () => {
  if (!ffmpeg) { console.log('reference: skipped (no ffmpeg)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-ref-')), f = path.join(dir, 'r.mp4');
  // three shots: 2 s of moving test picture, 3 s of a still colour, 12 s of another moving picture (split at 8 s for reading)
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:d=2:r=30', '-f', 'lavfi', '-i', 'color=0xcc3344:s=360x640:d=3:r=30', '-f', 'lavfi', '-i', 'mandelbrot=s=360x640:r=30', '-f', 'lavfi', '-i', 'sine=f=300:d=17', '-filter_complex', '[2]trim=duration=12,setpts=PTS-STARTPTS[m];[0][1][m]concat=n=3:v=1:a=0[v]', '-map', '[v]', '-map', '3:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f]);
  let sharp = null; try { sharp = require('sharp'); } catch { }
  const a = await R.analyseReference({ ffmpeg, file: f, outDir: path.join(dir, 'out'), sharp });
  ok(Math.abs(a.duration - 17) < 0.2 && a.shape === '9:16', 'length and shape');
  ok(a.pacing.cuts === 2, 'finds the two cuts (' + a.pacing.cuts + ')');
  ok(a.shots.length === 4 && a.shots.every(s => s.seconds <= 8.5), 'a 12 s shot is split at 8 s for reading (' + a.shots.map(s => s.seconds).join(', ') + ')');
  ok(a.shots[1].movement === 'still' && a.shots[0].movement !== 'still', 'the still colour shot reads as still, the test picture as moving');
  ok(a.hook.first_cut > 1.8 && a.hook.first_cut < 2.3 && a.hook.moves_in_first_second, 'the opening: first cut near 2 s, moving at once');
  ok(fs.existsSync(path.join(dir, 'out', 'analysis.json')), 'the measures are kept');
  if (sharp) ok(a.sheets.length === 1 && fs.statSync(a.sheets[0]).size > 5000, 'a contact sheet with two frames per shot');
  const s = R.summary(a); ok(/4 shots/.test(s) && /cuts per 10 s/.test(s) && /Shots \(start-end s/.test(s), 'the summary the AI plans from');
  ok(!a.picture && /no speech found/.test(s), 'without Vision and speech those parts are left out, and say so');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('reference: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
