// Tests the Windows versions of tracking (src/engines/win-helper.cjs) and Cut out person on generated files. 0.20: the PDF, OCR and background tools went with All tools.
// Run by .github/workflows/windows.yml twice: with Node from the repository, and inside the packaged app
//   node tools/win_tools_test.cjs                                     (VV_WIN_RESOURCES=win-res)
//   ELECTRON_RUN_AS_NODE=1 "dist-win/win-unpacked/Video Catter.exe" tools/win_tools_test.cjs --packaged
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), { spawnSync } = require('node:child_process');
const packaged = process.argv.includes('--packaged');
const app = packaged ? path.join(process.resourcesPath, 'app.asar') : path.join(__dirname, '..');
const req = m => require(require.resolve(m, { paths: [app] }));
const helper = require(path.join(app, 'src/engines/win-helper.cjs'));
const ffmpeg = req('ffmpeg-static').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
const ctx = { ffmpeg };
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + JSON.stringify(detail) : '')); };
const attempt = async (name, fn) => { try { await fn(); } catch (e) { failed++; console.log('FAIL ' + name + '  threw: ' + (e.stack || e.message)); } };

(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'visor-wintools-'));
  console.log((packaged ? 'packaged app' : 'repository') + ' · ' + dir);
  const run = async (args, opts = {}) => JSON.parse(await helper.run(args, opts, ctx));
  await attempt('track', async () => {
    const video = path.join(dir, 'move.mp4');
    const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x334455:s=640x360:d=4:r=30', '-f', 'lavfi', '-i', 'color=c=0xffcc00:s=60x60:d=4:r=30', '-filter_complex', "[0][1]overlay=x='40+t*120':y='120+t*20',noise=alls=8:allf=t", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    if (r.status) throw Error('test video: ' + r.stderr);
    const t = await run(['track', video], { start: 0, end: 3.5, x: 40 / 640, y: 120 / 360, width: 60 / 640, height: 60 / 360 });
    const err = Math.max(...t.frames.map(f => Math.max(Math.abs(f.x - (40 + f.t * 120) / 640) * 640, Math.abs(f.y - (120 + f.t * 20) / 360) * 360)));
    check('tracking follows a moving square', t.frames.length >= 30 && err <= 6 && t.lostAt == null, { frames: t.frames.length, maxErrorPx: Math.round(err) });
  });
  // 7 Dec 2026: Cut out person on Windows: the MODNet model loads, every frame comes out, and the WebM keeps transparency.
  // A generated clip has no person, so this checks the pipeline (allowEmpty), not how well a person is found.
  await attempt('cutout', async () => {
    const video = path.join(dir, 'person.mp4'), out = path.join(dir, 'person-cutout.webm');
    const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    if (r.status) throw Error('test video: ' + r.stderr);
    const model = path.join(process.env.VV_WIN_RESOURCES || path.join(process.resourcesPath, 'win'), 'models', 'modnet.onnx');
    const { cutOutModel } = require(path.join(app, 'src/engines/cutout.cjs'));
    const res = await cutOutModel({ model, ffmpeg, input: video, start: 0, end: 2, output: out, allowEmpty: true });
    const info = spawnSync(ffmpeg, ['-hide_banner', '-i', out], { encoding: 'utf8' }).stderr;
    check('cut out: every frame, WebM with transparency', res.frames >= 58 && res.frames <= 61 && res.width === 640 && res.height === 360 && /alpha_mode\s*:\s*1/i.test(info), { ...res, alpha: /alpha_mode\s*:\s*1/i.test(info) });
  });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
