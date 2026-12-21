'use strict';
// 0.20 (phase 2): the measured checks on a finished film (src/engines/film-checks.cjs).
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const C = require('../src/engines/film-checks.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const ffmpeg = process.env.FFMPEG || [path.join(os.homedir(), '.local', 'bin', 'ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(f => fs.existsSync(f));
(async () => {
  // judge alone, with made-up measures
  const base = { duration: 10, width: 1080, height: 1920, audio: true, freezes: [], blacks: [], whites: [], silences: [], loudness: -14.2, truePeak: -1.2 };
  let r = C.judge(base, { kind: 'reel' });
  ok(r.passed && r.checks.find(c => c.id === 'loudness').status === 'pass', 'a clean film passes');
  ok(r.checks.filter(c => c.status === 'skip').every(c => c.detail), 'every skipped check says why');
  ok(C.judge({ ...base, freezes: [[0, 1.6]] }, { kind: 'reel' }).checks.find(c => c.id === 'hook').status === 'fail', 'nothing moving for the first 1.6 s fails the first second');
  ok(C.judge({ ...base, freezes: [[3, 6]] }, { kind: 'reel' }).checks.find(c => c.id === 'frozen').status === 'fail' && C.judge({ ...base, freezes: [[3, 6]] }, { kind: 'other' }).checks.find(c => c.id === 'frozen').status === 'pass', 'a 3 s still fails in a reel, passes in a longer film');
  ok(C.judge({ ...base, loudness: -20 }, {}).checks.find(c => c.id === 'loudness').fixable === 'loudness', 'too quiet fails and can be levelled');
  ok(C.judge({ ...base, silences: [[4, 5]] }, { kind: 'reel' }).checks.find(c => c.id === 'dead-air').status === 'fail', 'a 1 s pause inside speech fails in a reel');
  ok(C.judge({ ...base, silences: [[4, 5]] }, { kind: 'reel', hasSpeech: false }).checks.find(c => c.id === 'dead-air').status === 'skip', 'no voice: dead air is skipped, not passed');
  const text = [{ t: 2, boxes: [{ x: 5, y: 300, w: 400, h: 80, size: 60, text: 'Edge' }, { x: 100, y: 600, w: 500, h: 100, size: 20, text: 'Tiny' }, { x: 120, y: 610, w: 480, h: 90, size: 50, text: 'Over' }, { x: 100, y: 1500, w: 500, h: 80, size: 60, text: 'Low', contrast: 1.4 }] }];
  r = C.judge(base, { kind: 'reel', text, captions: true });
  const st = id => r.checks.find(c => c.id === id).status;
  ok(st('text-inside') === 'fail' && st('text-overlap') === 'fail' && st('text-size') === 'fail' && st('caption-band') === 'fail' && st('text-contrast') === 'warn', 'text outside, overlapping, too small, in the caption band and dim are all found');
  ok(r.checks.find(c => c.id === 'text-inside').at[0] === 2, 'failures say when');
  { const fr = { frames: [{ t: 1, faces: [[0.3, 0.2, 0.3, 0.2]], texts: [[0.2, 0.35, 0.6, 0.06]] }, { t: 2, faces: [[0.3, 0.2, 0.3, 0.2]], texts: [[0.2, 0.8, 0.6, 0.05]] }] };
    const f = C.judge(base, { faces: fr }).checks.find(c => c.id === 'face'); ok(f.status === 'fail' && f.at[0] === 1, 'a caption over a face fails, with its time');
    ok(C.judge(base, { faces: { frames: [{ t: 1, faces: [], texts: [[0, 0, 1, 1]] }] } }).checks.find(c => c.id === 'face').detail === 'No faces in the film.', 'no faces: passes and says so');
    ok(C.judge(base, {}).checks.find(c => c.id === 'face').status === 'skip', 'without Vision the face check is skipped'); }
  ok(C.judge(base, { looks: [{ t: 0 }, { t: 1, same: true }, { t: 2, same: true }, { t: 3 }] }).checks.find(c => c.id === 'variety').status === 'warn', 'three shots alike in a row are flagged');
  { const rr = C.judge(base, { rights: [{ name: 'a', source: 'app' }, { name: 'b', source: 'own' }, { name: 'c', source: 'unknown' }] }).checks.find(c => c.id === 'rights'); ok(rr.status === 'fail' && /"c"/.test(rr.detail), 'a sound with an unknown licence fails'); }
  ok(C.judge(base, { rights: [{ name: 'a', source: 'app' }, { name: 'b', source: 'own' }] }).checks.find(c => c.id === 'rights').status === 'pass', 'the app\'s sounds and the person\'s own files pass');
  ok(C.missingWords(['a', 'b', 'c', 'd'], ['a', 'b', 'd']) === 0.25 && C.missingWords(['Hello,', 'World'], ['hello', 'world']) === 0, 'words are compared without case and punctuation');
  { const P = C.probe || null; if (P) { const t = '  Duration: 00:00:05.67, start: 0\n  Stream #0:0[0x1](und): Video: h264 (High), yuv420p, 3840x2160, 30 fps\n      Display Matrix: rotation of -90.00 degrees\n  Stream #0:1: Audio: aac'; const r = P(t); ok(r.width === 2160 && r.height === 3840, 'a phone video stored sideways is measured upright'); } }
  ok(C.missingWords(["Your", "cat's", "purr", "isn't", "a", "thank-you.", "Voice-box", "self-soothe"], ['your', "cat's", 'purr', "isn't", 'a', 'thank', 'you', 'voice', 'box', 'self', 'soothe']) === 0, 'hyphenated and joined words count as heard when the transcriber splits them');
  // measure on a real file: motion, a black second, a white half second, a still stretch, quiet sound
  if (!ffmpeg) { console.log('film checks: ' + n + ' checks passed (no ffmpeg: file part skipped)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-checks-')), f = path.join(dir, 't.mp4');
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:d=3:r=30', '-f', 'lavfi', '-i', 'color=black:s=540x960:d=1:r=30', '-f', 'lavfi', '-i', 'color=white:s=540x960:d=0.5:r=30', '-f', 'lavfi', '-i', 'color=0x336699:s=540x960:d=4:r=30', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:d=2:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=10.5', '-filter_complex', '[0][1][2][3][4]concat=n=5:v=1:a=0[v];[5]volume=0.2[a]', '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]);
  const m = await C.measure({ ffmpeg, file: f });
  ok(Math.abs(m.duration - 10.5) < 0.1 && m.height === 960, 'reads length and size');
  ok(m.blacks.some(b => Math.abs(b[0] - 3) < 0.1) && m.whites.some(w => Math.abs(w[0] - 4) < 0.1), 'finds the black and the white stretch and tells them apart');
  ok(m.freezes.some(x => x[0] <= 4.6 && x[1] >= 8.4), 'finds the 4 s still stretch');
  ok(m.loudness < -30, 'measures the quiet sound');
  const out = path.join(dir, 'l.mp4'); await C.levelLoudness({ ffmpeg, file: f, out }); const m2 = await C.measure({ ffmpeg, file: out });
  ok(Math.abs(m2.loudness + 14) <= 1.5 && m2.truePeak <= -0.9 && Math.abs(m2.duration - 10.5) < 0.1, 'levelling brings it to -14 LUFS and keeps the length');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('film checks: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
