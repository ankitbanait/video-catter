'use strict';
// 0.16.1 (A6, B5): shakiness in the footage report, and the best part of a song for N seconds. Makes its own clips and
// sounds with the bundled FFmpeg in a temporary folder and removes them after.
// Run with VENDOR=<folder holding node_modules with ffmpeg-static> if it is not in vendor/node_modules.
const path = require('path'), fs = require('fs'), os = require('os'), Module = require('module'), { execFileSync } = require('child_process'), assert = require('node:assert');
const vendor = process.env.VENDOR || path.join(__dirname, '..', 'vendor', 'node_modules');
Module.globalPaths.push(vendor); process.env.NODE_PATH = vendor; Module._initPaths();
const ffmpeg = require('ffmpeg-static'), F = require('../src/engines/footage.cjs'), B = require('../src/engines/beats.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-v161-')), at = n => path.join(dir, n);
const ff = (...a) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a]);
let failed = 0; const ok = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n  ', e.message); } };

(async () => {
  try {
    // a still picture with detail at every scale, then 1280x720 clips cut from it: still, panning, and jittered
    ff('-f', 'lavfi', '-i', 'nullsrc=s=240x135,geq=lum=random(1)*255:cb=128:cr=128,gblur=sigma=3,scale=1920:1080:flags=bicubic,eq=contrast=4', '-frames:v', '1', at('tex.png'));
    const clip = (name, x, y) => ff('-loop', '1', '-framerate', '30', '-i', at('tex.png'), '-t', '6', '-vf', `crop=1280:720:x='${x}':y='${y}',format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', at(name));
    clip('steady.mp4', 300, 180);
    clip('pan.mp4', '100+70*t', 180);
    clip('shaky.mp4', '300+30*sin(2*PI*1.8*t)+36*(random(0)-0.5)', '180+20*sin(2*PI*3.6*t)+36*(random(1)-0.5)');
    const info = { video: true, audio: false, duration: 6 }, rep = {};
    for (const n of ['steady', 'pan', 'shaky']) rep[n] = await F.report(ffmpeg, at(n + '.mp4'), info);
    console.log('     shake scores: steady', rep.steady.shake?.score, 'pan', rep.pan.shake?.score, 'shaky', rep.shaky.shake?.score);
    await ok('a still clip scores near 0 and is steady', () => { assert.ok(rep.steady.shake.score <= 10, rep.steady.shake.score); assert.equal(rep.steady.shake.label, 'steady'); assert.deepEqual(rep.steady.shake.worst, []); });
    await ok('a smooth pan is an intended move, not shake', () => assert.ok(rep.pan.shake.score <= 20, rep.pan.shake.score));
    await ok('the jittered clip scores clearly higher and lists its worst seconds', () => {
      const s = rep.shaky.shake; assert.ok(s.score >= rep.steady.shake.score + 50, s.score); assert.ok(['shaky', 'very shaky'].includes(s.label), s.label);
      assert.ok(s.worst.length >= 1 && s.worst.length <= 3); for (const w of s.worst) assert.ok(w.start >= 0 && w.end <= 6 && w.end - w.start <= 1);
    });
    await ok('the rest of the report keeps its shape', () => { for (const r of Object.values(rep)) { assert.equal(typeof r.shot_changes, 'number'); assert.ok(Array.isArray(r.shot_change_times)); assert.equal(typeof r.blur.average, 'number'); } });
    // sound only: no video, so no shake
    ff('-f', 'lavfi', '-i', 'sine=f=440:d=3', at('beep.wav'));
    await ok('a sound file has no shake', async () => { const r = await F.report(ffmpeg, at('beep.wav'), { video: false, audio: true, duration: 3 }); assert.ok(!('shake' in r)); assert.equal(typeof r.loudness_lufs, 'number'); });

    // 36 s at 120 BPM: a quiet intro, a loud middle from 12 to 28 s, then quiet again
    ff('-f', 'lavfi', '-i', "aevalsrc='(0.05+0.85*between(t,12,28))*sin(2*PI*220*t)*exp(-30*mod(t,0.5))':s=44100:d=36", at('song.wav'));
    const song = B.prepareSong(await B.decode(ffmpeg, at('song.wav'))), beats = song.analysis.beats;
    const onBeat = t => beats.some(b => Math.abs(b - t) < 1e-6);
    await ok('analyse() still returns the same fields', () => assert.deepEqual(Object.keys(song.analysis), ['bpm', 'beats', 'downbeats', 'strength']));
    for (const n of [5, 8, 12]) await ok(`best ${n} s: the asked length, inside the song, on a beat, in the loud part`, () => {
      const r = B.bestSection(song, n); console.log('     ', n, 's ->', r.start, '-', r.end, '|', r.reason);
      assert.ok(Math.abs(r.end - r.start - n) < 0.002); assert.ok(r.start >= 0 && r.end <= song.duration + 1e-6); assert.ok(onBeat(r.start), 'not on a beat');
      assert.ok(r.start >= 11.5 && r.end <= 28.6, `${r.start}-${r.end}`); assert.equal(typeof r.reason, 'string');
      assert.ok(r.alternates.length <= 2); for (const a of r.alternates) { assert.ok(Math.abs(a.end - a.start - n) < 0.002 && a.start >= 0 && a.end <= song.duration + 1e-6 && onBeat(a.start)); assert.ok(Math.abs(a.start - r.start) >= n / 2); }
    });
    await ok('decoded samples work too, and one call takes several lengths', async () => {
      const [a, b] = await B.detectSection(ffmpeg, at('song.wav'), [5, 8]); assert.equal(a.start, B.bestSection(song, 5).start); assert.ok(Math.abs(b.end - b.start - 8) < 0.002);
      assert.equal(B.bestSection(await B.decode(ffmpeg, at('song.wav')), 8).start, B.bestSection(song, 8).start);
    });
    await ok('a song shorter than the reel gives all of it', () => { const r = B.bestSection(song, 100); assert.equal(r.start, 0); assert.ok(Math.abs(r.end - 36) < 0.05); });
    await ok('a bad length is refused', () => { assert.throws(() => B.bestSection(song, 0), /length/); assert.throws(() => B.bestSection(song, 'x'), /length/); });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log(failed ? failed + ' failed' : 'all passed (footage and beats 0.16.1)'); process.exitCode = failed ? 1 : 0;
})();
