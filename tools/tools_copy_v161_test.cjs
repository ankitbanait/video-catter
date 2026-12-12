'use strict';
// 0.16.1 (F5): the no-re-encode fast paths of the standalone tools (trim on a keyframe, mute, join of one format).
// Runs the real tools (engines/tools.cjs processTool) on generated clips and on test-media, with the bundled ffmpeg.
//   node tools/tools_copy_v161_test.cjs
// VENDOR=<folder with node_modules> (default vendor/node_modules), FFMPEG=<ffmpeg to use instead of ffmpeg-static>,
// MEDIA=<test-media folder> (default ../test-media), SCRATCH=<folder for outputs> (default a new temp folder).
const path = require('path'), fs = require('fs'), os = require('os'), Module = require('module'), { spawn, spawnSync } = require('child_process'), assert = require('assert');
const vendor = process.env.VENDOR || path.join(__dirname, '..', 'vendor', 'node_modules');
Module.globalPaths.push(vendor); process.env.NODE_PATH = vendor; Module._initPaths();
const ffmpeg = process.env.FFMPEG || require(path.join(vendor, 'ffmpeg-static'));
const media = process.env.MEDIA || path.join(__dirname, '..', '..', 'test-media');
const out = fs.mkdtempSync(path.join(process.env.SCRATCH || os.tmpdir(), 'tools-copy-'));
const { processTool } = require('../src/engines/tools.cjs'), R5 = require('../src/engines/tools-r5.cjs');

// The same run() as main.cjs (argument array, no shell), recording each command so a test can see copy or encode.
let calls = [], failCopy = false;
function run(bin, args, onData, input, onErrorData) {
  calls.push(args);
  if (failCopy && args.includes('copy') && !args.includes('framecrc') && /\.(mp4|mov)$/.test(args[args.length - 1])) return Promise.reject(Error('simulated copy failure'));
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true }), chunks = []; let err = '';
    p.stdin.on('error', () => {}); p.stdin.end(input || '');
    p.stdout.on('data', d => { chunks.push(d); onData?.(d); });
    p.stderr.on('data', d => { err = (err + d).slice(-16000); onErrorData?.(d); });
    p.on('error', reject); p.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(Error(err || 'failed ' + code)));
  });
}
const ff = (...args) => spawnSync(ffmpeg, ['-hide_banner', '-nostdin', ...args], { maxBuffer: 1 << 28 });
const info = file => String(ff('-i', file).stderr);
const duration = file => { const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(info(file)); return +m[1] * 3600 + +m[2] * 60 + +m[3]; };
const asset = file => { const t = info(file), s = /, (\d{2,5})x(\d{2,5})/.exec(t); return { id: path.basename(file), name: path.basename(file), path: file, kind: 'video', duration: duration(file), hasAudio: /Audio:/.test(t), width: +s[1], height: +s[2] }; };
// Display times of the video frames (decoded), in seconds.
const frameTimes = file => { const t = String(ff('-i', file, '-map', '0:v:0', '-vf', 'showinfo', '-f', 'null', '-').stderr), tb = /config in time_base: (\d+)\/(\d+)/.exec(t); return [...t.matchAll(/\bn:\s*\d+\s+pts:\s*(-?\d+)/g)].map(m => m[1] * tb[1] / tb[2]); };
// md5 of a small grey picture of one frame: the first frame of a file, or the frame shown at `at` in the source.
const frameMd5 = (file, at) => require('crypto').createHash('md5').update(ff(...(at != null ? ['-ss', at.toFixed(6)] : []), '-i', file, '-frames:v', '1', '-vf', 'scale=64:36,format=gray', '-f', 'rawvideo', '-').stdout).digest('hex');
// md5 of the coded video packets (no decoding): equal when the picture was copied byte for byte.
const packetMd5 = file => String(ff('-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'md5', '-').stdout).trim();
// Generated clips carry their frame number in the picture brightness: Y = 16 + 3 * (n mod 70).
const ids = file => { const b = ff('-i', file, '-map', '0:v:0', '-fps_mode', 'passthrough', '-vf', 'crop=2:2:0:0', '-pix_fmt', 'yuv420p', '-f', 'rawvideo', '-').stdout, r = []; for (let i = 0; i + 5 < b.length; i += 6) r.push(Math.round((b[i] - 16) / 3)); return r; };
const contiguous = (list, first) => list[0] === first % 70 && list.every((x, i) => !i || x === (list[i - 1] + 1) % 70);
function make(file, seconds, size = '320x240', from = 0) {
  const r = ff('-y', '-f', 'lavfi', '-i', `nullsrc=s=${size}:r=30:d=${seconds},geq=lum='16+3*mod(N+${from}\\,70)':cb=128:cr=128`, '-f', 'lavfi', '-i', `sine=f=440:r=48000:d=${seconds}`,
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '10', '-g', '30', '-keyint_min', '30', '-sc_threshold', '0', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', file);
  assert.strictEqual(r.status, 0, String(r.stderr).slice(-500)); return file;
}
let n = 0;
async function tool(id, assets, opts) {
  calls = []; const t0 = Date.now(), k = ++n;
  const r = await processTool({ id, assets, opts, run, ffmpeg, root: out, progress: () => {}, cancelled: () => false, saveDialog: async name => path.join(out, k + '-' + name) });
  return { path: r.paths[0], note: r.note, ms: Date.now() - t0, copied: calls.some(a => a.includes('copy') && !a.includes('framecrc') && !a.includes('libx264')), encoded: calls.some(a => a.includes('libx264')) };
}
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const attempt = async (name, fn) => { try { await fn(); } catch (e) { failed++; console.log('FAIL ' + name + '  threw: ' + (e.stack || e.message)); } };

(async () => {
  console.log(String(ff('-version').stdout).split('\n')[0] + ' · ' + out);
  // cleanEnd: decode order I0 P3 B1 B2 P6 B4 B5 (frames of 1 s). Stopping after P3 would leave out B1 and B2, so the
  // clean stops are after I0 (1 s), after B2 (4 s) and after B5 (7 s).
  const list = [0, 3, 1, 2, 6, 4, 5].map(p => ({ pts: p, dur: 1 }));
  assert.deepStrictEqual(R5.cleanEnd(list, 4), { frames: 4, end: 4, gap: 0 });
  assert.deepStrictEqual(R5.cleanEnd(list, 6), { frames: 7, end: 7, gap: 1 });
  assert.strictEqual(R5.cleanEnd(list, 5.5).frames, 4); // a tie keeps the shorter stop
  assert.strictEqual(R5.cleanEnd(list, 2).frames, 1);
  check('cleanEnd picks only stops with no missing frame', true);

  const clip = asset(make(path.join(out, 'gen.mp4'), 10)), f = 1 / 30;
  await attempt('trim on a keyframe to the end', async () => {
    const r = await tool('trim', [clip], { 'v-start': 2, 'v-end': clip.duration, 'v-option': 'MP4' }), got = ids(r.path);
    check('trim 2 s (keyframe) to end: copied, not encoded', r.copied && !r.encoded);
    check('  frames 60-299, none missing or extra', got.length === 240 && contiguous(got, 60), { frames: got.length, first: got[0] });
    check('  duration 8 s within a frame', Math.abs(duration(r.path) - 8) <= f + 0.03, duration(r.path));
    check('  first frame matches the source at 2 s', frameMd5(r.path) === frameMd5(clip.path, 2));
  });
  await attempt('trim on a keyframe, end inside', async () => {
    // A copy stops after a whole group of frames (B-frames are stored out of order), so some ends copy and some encode.
    const done = [];
    for (const end of [7.5, 7, 6.5]) {
      const r = await tool('trim', [clip], { 'v-start': 4, 'v-end': end, 'v-option': 'MP4' }), got = ids(r.path), times = frameTimes(r.path), want = Math.round((end - 4) * 30);
      done.push(r.copied);
      check('trim 4-' + end + ' s: ' + (r.copied ? 'copied' : 're-encoded (no whole-frame stop within a frame of the end)'), r.copied !== r.encoded);
      check('  starts on frame 120, none missing, length within one frame', contiguous(got, 120) && times.every((t, i) => !i || Math.abs(t - times[i - 1] - f) < 1e-3) && Math.abs(got.length - want) <= 1, { frames: got.length, want });
      check('  duration within a frame', Math.abs(duration(r.path) - (end - 4)) <= f + 0.03, duration(r.path));
    }
    check('at least one of those ends copied', done.includes(true));
  });
  await attempt('trim off a keyframe', async () => {
    const r = await tool('trim', [clip], { 'v-start': 2.5, 'v-end': 5.5, 'v-option': 'MP4' }), got = ids(r.path);
    check('trim 2.5-5.5 s (not a keyframe): re-encoded', r.encoded && !r.copied);
    check('  frame-accurate: frames 75-164', got.length === 90 && contiguous(got, 75), { frames: got.length, first: got[0] });
  });
  await attempt('trim within a frame of a keyframe', async () => {
    const r = await tool('trim', [clip], { 'v-start': 2.99, 'v-end': clip.duration, 'v-option': 'MOV' }), got = ids(r.path);
    check('trim from 2.99 s (keyframe at 3 s, a third of a frame later) to MOV: copied, starts on frame 90', r.copied && contiguous(got, 90) && got.length === 210, { frames: got.length, first: got[0] });
  });
  await attempt('copy failure falls back', async () => {
    failCopy = true; let r; try { r = await tool('trim', [clip], { 'v-start': 2, 'v-end': 6, 'v-option': 'MP4' }); } finally { failCopy = false; }
    const got = ids(r.path); check('a failed copy re-encodes instead: frames 60-179', r.encoded && got.length === 120 && contiguous(got, 60), { frames: got.length });
  });
  await attempt('webm trim of VP9', async () => {
    const w = path.join(out, 'gen.webm'), m = ff('-y', '-i', clip.path, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-g', '30', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus', w);
    assert.strictEqual(m.status, 0, String(m.stderr).slice(-300));
    const r = await tool('trim', [asset(w)], { 'v-start': 3, 'v-end': asset(w).duration, 'v-option': 'WebM' }), got = ids(r.path);
    check('trim of a VP9 WebM at a keyframe to WebM: copied, starts on frame 90', r.copied && !r.encoded && contiguous(got, 90) && got.length === 210, { frames: got.length, first: got[0] });
  });
  await attempt('webm trim of H.264', async () => {
    const r = await tool('trim', [clip], { 'v-start': 2, 'v-end': 4, 'v-option': 'WebM' });
    check('trim to WebM from H.264: encoded (WebM cannot hold H.264)', !r.copied && /vp9/.test(info(r.path)));
  });

  // Real files.
  const talk = asset(path.join(media, 'talk_1080p.mp4')), hevc = asset(path.join(media, 'iphone_hevc.mov'));
  await attempt('talk_1080p trim at its keyframe', async () => {
    const at = 128000 / 15360; // the keyframe at 8.333 s
    const r = await tool('trim', [talk], { 'v-start': 8.3333, 'v-end': talk.duration, 'v-option': 'MP4' }), len = talk.duration - at;
    check('talk_1080p 8.333 s to end: copied', r.copied && !r.encoded, r.ms + ' ms');
    check('  first frame matches the source at 8.333 s', frameMd5(r.path) === frameMd5(talk.path, at));
    check('  duration within a frame', Math.abs(duration(r.path) - len) <= 1 / 30 + 0.03, { got: duration(r.path), want: +len.toFixed(3) });
  });
  await attempt('iphone_hevc trim', async () => {
    const r = await tool('trim', [hevc], { 'v-start': 2, 'v-end': 5, 'v-option': 'MP4' }), times = frameTimes(r.path);
    check('iphone_hevc.mov 2-5 s to MP4: copied', r.copied && !r.encoded, r.ms + ' ms');
    check('  HEVC tagged hvc1, 90 frames, first frame matches', /hevc \(Main\) \(hvc1/.test(info(r.path)) && times.length === 90 && frameMd5(r.path) === frameMd5(hevc.path, 2), { frames: times.length });
  });
  await attempt('timing', async () => {
    const copy = await tool('trim', [talk], { 'v-start': 8.3333, 'v-end': talk.duration, 'v-option': 'MP4' });
    const enc = await tool('trim', [talk], { 'v-start': 8.4, 'v-end': talk.duration, 'v-option': 'MP4' });
    check('1080p trim of ~9 s: copy ' + copy.ms + ' ms, re-encode ' + enc.ms + ' ms', copy.copied && enc.encoded && copy.ms < enc.ms);
  });

  await attempt('mute', async () => {
    for (const a of [talk, hevc]) {
      const r = await tool('mute', [a], {});
      check('mute ' + a.name + ': no sound, picture bytes unchanged, not encoded', !/Audio:/.test(info(r.path)) && packetMd5(r.path) === packetMd5(a.path) && !r.encoded, r.ms + ' ms');
    }
  });

  await attempt('join of one format', async () => {
    const a = asset(make(path.join(out, 'part1.mp4'), 3, '320x240', 0)), b = asset(make(path.join(out, 'part2.mp4'), 2, '320x240', 90));
    const r = await tool('joinvideo', [a, b], {}), got = ids(r.path), times = frameTimes(r.path);
    check('join of two clips in one format: copied', r.copied && !r.encoded, r.note);
    check('  duration is the sum within a frame', Math.abs(duration(r.path) - (a.duration + b.duration)) <= f + 0.03, { got: duration(r.path), sum: a.duration + b.duration });
    check('  150 frames in order, steady timing across the join', got.length === 150 && contiguous(got, 0) && times.every((t, i) => !i || Math.abs(t - times[i - 1] - f) < 1e-3), { frames: got.length });
  });
  await attempt('join of trimmed pieces', async () => {
    const p1 = await tool('trim', [clip], { 'v-start': 0, 'v-end': 4, 'v-option': 'MP4' }), p2 = await tool('trim', [clip], { 'v-start': 4, 'v-end': clip.duration, 'v-option': 'MP4' });
    const r = await tool('joinvideo', [asset(p1.path), asset(p2.path)], {}), got = ids(r.path);
    check('trim 0-4 + 4-10 then join: ' + [p1, p2, r].map(x => x.copied ? 'copy' : 'encode').join(', '), r.copied && got.length >= 299 && got.length <= 301 && contiguous(got.slice(0, 100), 0), { frames: got.length });
  });
  await attempt('join of different formats', async () => {
    const a = asset(make(path.join(out, 'big.mp4'), 2, '640x360')), b = asset(make(path.join(out, 'small.mp4'), 2, '320x240'));
    const r = await tool('joinvideo', [a, b], {});
    check('join of 640x360 + 320x240: re-encoded as before', r.encoded && !r.copied && Math.abs(duration(r.path) - 4) < 0.1, r.note);
  });
  await attempt('join list quoting', async () => {
    const q = path.join(out, "it's a clip.mp4"); fs.copyFileSync(path.join(out, 'part1.mp4'), q);
    const r = await tool('joinvideo', [asset(q), asset(q)], {});
    check('join of a file whose name has a quote: copied', r.copied && Math.abs(duration(r.path) - 6) < 0.1);
  });

  if (!failed && !process.env.KEEP) fs.rmSync(out, { recursive: true, force: true }); // KEEP=1 keeps the outputs to look at
  console.log(failed ? failed + ' FAILED' : 'tools copy: all passed');
  process.exitCode = failed ? 1 : 0;
})();
