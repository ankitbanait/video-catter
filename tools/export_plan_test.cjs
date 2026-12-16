// Tests for the export's plain-stretch planner (src/engines/export-direct.cjs). Run with the Dev app's Node:
//   ELECTRON_RUN_AS_NODE=1 "dist/Video Catter Dev.app/Contents/MacOS/Video Catter" tools/export_plan_test.cjs
const D = require(require("node:path").join(__dirname, "../src/engines/export-direct.cjs"));
const clip = (id, start, end, extra = {}) => ({ id, asset: 'a', kind: 'video', start, end, ...extra });
const base = { clips: [clip('c1', 0, 10)], elements: [], zooms: [], overlays: [], transcript: [] };
const fps = 30, opts = (s, extra = {}) => ({ fps, frames: Math.ceil(s.clips.reduce((n, c) => n + c.end - c.start, 0) / (s.speed || 1) * fps), speed: s.speed || 1, captions: false, ...extra });
const show = p => p.map(x => [x.clip, +(x.n0 / fps).toFixed(2), +(x.n1 / fps).toFixed(2)]);
const cases = {
  'plain clip: all of it': [base, [[0, 0, 10]]],
  'title 2–4 s: before and after it': [{ ...base, elements: [{ start: 2, end: 4 }] }, [[0, 0, 1.93], [0, 4.07, 10]]],
  'captions on, line 3–5 s': [{ ...base, transcript: [{ asset: 'a', start: 3, end: 5 }] }, [[0, 0, 2.93], [0, 5.07, 10]], { captions: true }],
  'captions off: ignored': [{ ...base, transcript: [{ asset: 'a', start: 3, end: 5 }] }, [[0, 0, 10]]],
  'moved clip: none': [{ ...base, clips: [clip('c1', 0, 10, { transform: { x: 10 } })] }, []],
  'scale 100 / opacity 100: still plain': [{ ...base, clips: [clip('c1', 0, 10, { transform: { scale: 100, opacity: 100 } })] }, [[0, 0, 10]]],
  'fade in 1 s: only the fade stays in the window': [{ ...base, clips: [clip('c1', 0, 10, { fadeIn: 1 })] }, [[0, 1.07, 10]]],
  'fade out 1 s: only the fade stays in the window': [{ ...base, clips: [clip('c1', 0, 10, { fadeOut: 1 })] }, [[0, 0, 8.93]]],
  'clip with an adjustment: none': [{ ...base, clips: [clip('c1', 0, 10, { adjustments: { exposure: 5 } })] }, []],
  'adjustments all zero: still plain': [{ ...base, clips: [clip('c1', 0, 10, { adjustments: { exposure: 0, contrast: 0 } })] }, [[0, 0, 10]]],
  'animated clip: none': [{ ...base, clips: [clip('c1', 0, 10, { keyframes: { scale: [{ t: 0, v: 100 }, { t: 5, v: 120 }] } })] }, []],
  'colour on: none': [{ ...base, colour: true }, []],
  'image clip then video': [{ ...base, clips: [clip('i', 0, 3, { kind: 'image' }), clip('v', 0, 5)] }, [[1, 3.07, 8]]],
  'dissolve between two clips': [{ ...base, clips: [clip('a1', 0, 5), clip('a2', 0, 5, { transitionIn: { type: 'dissolve', duration: .5 } })] }, [[0, 0, 4.43], [1, 5.57, 10]]],
  'zoom 6–8 s': [{ ...base, zooms: [{ start: 6, end: 8 }] }, [[0, 0, 5.93], [0, 8.07, 10]]],
  'speed 2×: title at timeline 4–6 s is 2–3 s of output': [{ ...base, speed: 2, elements: [{ start: 4, end: 6 }] }, [[0, 0, 1.93], [0, 3.07, 5]]],
  'short gap under 1 s is skipped': [{ ...base, elements: [{ start: 0, end: 9.5 }] }, []],
};
// Phase 18: with { overlay: true }, stretches where only graphics or captions sit on top are 'overlay'.
const showK = p => p.map(x => [x.kind, x.clip, +(x.n0 / fps).toFixed(2), +(x.n1 / fps).toFixed(2)]);
const overlayCases = {
  'title 2–4 s: plain, overlay, plain': [{ ...base, elements: [{ start: 2, end: 4, kind: 'title' }] }, [['plain', 0, 0, 1.93], ['overlay', 0, 1.93, 4.07], ['plain', 0, 4.07, 10]]],
  'captions on: overlay': [{ ...base, transcript: [{ asset: 'a', start: 3, end: 5 }] }, [['plain', 0, 0, 2.93], ['overlay', 0, 2.93, 5.07], ['plain', 0, 5.07, 10]], { captions: true }],
  'blur region needs the whole frame': [{ ...base, elements: [{ start: 2, end: 4, kind: 'blur' }] }, [['plain', 0, 0, 1.93], ['plain', 0, 4.07, 10]]],
  'tracking blur needs the whole frame': [{ ...base, elements: [{ start: 2, end: 4, kind: 'cover', tracking: {} }] }, [['plain', 0, 0, 1.93], ['plain', 0, 4.07, 10]]],
  'title over a moved clip: nothing direct': [{ ...base, clips: [clip('c1', 0, 10, { transform: { x: 5 } })], elements: [{ start: 2, end: 4, kind: 'title' }] }, []],
  'short plain gap between titles joins the overlay': [{ ...base, elements: [{ start: 2, end: 4, kind: 'title' }, { start: 4.5, end: 6, kind: 'title' }] }, [['plain', 0, 0, 1.93], ['overlay', 0, 1.93, 6.07], ['plain', 0, 6.07, 10]]],
};
for (const [name, [state, want, extra]] of Object.entries(overlayCases)) {
  const got = showK(D.plan(state, { ...opts(state, extra), overlay: true })), ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) process.exitCode = 1; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify({ got, want }));
}
let bad = 0;
for (const [name, [state, want, extra]] of Object.entries(cases)) {
  const got = show(D.plan(state, opts(state, extra))), ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify({ got, want }));
}
// 0.22: zooms made by FFmpeg, from the places the export window reports per frame (moves).
const still = Array.from({ length: 300 }, () => [0, 0, 1]), zin = still.map((r, n) => n >= 180 && n < 240 ? [10, 20, .9] : r), hd = [{ id: 'a', kind: 'video', width: 1080, height: 1920 }], uhd = [{ id: 'a', kind: 'video', width: 2160, height: 3840 }];
const zs = { ...base, assets: hd, zooms: [{ start: 6, end: 8 }] }, zp = (s, moves) => D.plan(s, { ...opts(s), width: 1080, height: 1920, moves }).map(x => [+(x.n0 / fps).toFixed(2), +(x.n1 / fps).toFixed(2), !!x.move]);
const blurred = zin.map((r, n) => n === 200 ? null : r), long = { ...zs, zooms: [{ start: 0, end: 10 }] };
for (const [name, got, want] of [
  ['a plain zoom is its own stretch', zp(zs, zin), [[0, 5.93, false], [5.93, 8.07, true], [8.07, 10, false]]],
  ['a frame that is more than a zoom stays in the window', zp(zs, blurred), [[0, 5.93, false], [5.93, 6.67, true], [6.7, 8.07, true], [8.07, 10, false]]],
  ['footage larger than the frame stays in the window', zp({ ...zs, assets: uhd }, zin), [[0, 5.93, false], [8.07, 10, false]]],
  ['a long zoom is cut into parts of at most 3 s', zp(long, zin), [[0, 2.5, true], [2.5, 5, true], [5, 7.5, true], [7.5, 10, true]]],
]) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify({ got, want })); }
// The zoom's numbers must land on their own frame. Four frames of a ramp picture, each shifted by a different amount, through
// the FFmpeg on this computer (skipped where there is none).
{
  const { spawnSync } = require('node:child_process'), W = 64, H = 64, f = D.moveFilter({ n0: 5, n1: 9, move: Object.assign([], { 5: [0, 0, .5], 6: [8, 0, .5], 7: [16, 0, .5], 8: [32, 0, .5] }) }, W, H);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=black:s=${W}x${H}:r=30,format=gbrp,geq=r='X*3':g='X*3':b='X*3',format=bgra`, '-vf', f.slice(1), '-frames:v', '4', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1e7 });
  if (r.error) console.log('skip zoom frames (no ffmpeg here)'); else {
    const got = [0, 1, 2, 3].map(k => Math.round(r.stdout[(k * W * H + 32 * W + 32) * 4] / 3)), want = [16, 24, 32, 48], ok = got.every((v, i) => Math.abs(v - want[i]) <= 1);
    if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', 'each zoom place lands on its own frame', ok ? '' : JSON.stringify({ got, want, err: String(r.stderr).slice(0, 200) }));
  }
}
// Half-transparent graphics over footage must keep their brightness (a newer FFmpeg applied the transparency twice).
(async () => {
  const { spawnSync } = require('node:child_process'), os = require('node:os'), path = require('node:path'), fs = require('node:fs');
  const bundled = path.join(__dirname, '../vendor/node_modules/ffmpeg-static/ffmpeg'), bin = fs.existsSync(bundled) ? bundled : 'ffmpeg';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-blend-')), fill = (v, a) => { const x = Buffer.alloc(64 * 64 * 4, v); for (let i = 3; i < x.length; i += 4) x[i] = a; return x; };
  const raw = ['-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', '64x64'], mark = await D.alphaMark(bin), got = [], want = [];
  fs.writeFileSync(path.join(dir, 'a'), fill(200, 255));
  for (const al of [0, 26, 128, 204, 255]) {
    const c = Math.round(240 * al / 255); fs.writeFileSync(path.join(dir, 'b'), fill(c, al)); want.push(Math.round(200 * (1 - al / 255) + c));
    const r = spawnSync(bin, ['-v', 'error', ...raw, '-i', path.join(dir, 'a'), ...raw, '-i', path.join(dir, 'b'), '-filter_complex', '[0:v]null[v];' + D.layGraphics('[v]', '[1:v]', mark) + '[o]', '-map', '[o]', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'bgra', 'pipe:1']);
    if (r.error) { console.log('skip blending (no ffmpeg here)'); fs.rmSync(dir, { recursive: true }); process.exit(bad ? 1 : 0); } got.push(r.stdout[4 * (32 * 64 + 32)]);
  }
  fs.rmSync(dir, { recursive: true }); const ok = got.every((v, i) => Math.abs(v - want[i]) <= 1); if (!ok) bad++;
  console.log(ok ? 'ok  ' : 'FAIL', 'half-transparent graphics keep their brightness', ok ? '' : JSON.stringify({ got, want })); process.exit(bad ? 1 : 0);
})();
