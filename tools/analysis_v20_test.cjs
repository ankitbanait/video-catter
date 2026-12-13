'use strict';
// node tools/analysis_v20_test.cjs : checks the pure parts of the 0.20 analysis tools (src/engines/analysis-v20.cjs)
const assert = require('node:assert');
const A = require('../src/engines/analysis-v20.cjs');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

// a 64x64 picture: flat grey with a bright square at x
const pic = (x, base = 80) => { const f = new Uint8Array(64 * 64).fill(base); for (let y = 20; y < 36; y++) for (let k = x; k < x + 16; k++) f[y * 64 + k] = 230; return f; };

ok('a still picture has no motion moments and no cuts', () => {
  const s = A.pictureSeries(Array.from({ length: 50 }, () => pic(10)), 64, 64, 10);
  assert.deepStrictEqual(A.shotChanges(s), []);
  assert.deepStrictEqual(A.motionMoments(s, []), []);
});
ok('a brightness change alone is not motion', () => {
  const s = A.pictureSeries(Array.from({ length: 20 }, (_, i) => pic(10, 60 + i)), 64, 64, 10);
  assert.ok(Math.max(...s.motion) < 2);
});
ok('a sudden move is a motion peak at the right time', () => {
  const frames = Array.from({ length: 60 }, (_, i) => pic(i >= 30 && i < 36 ? 10 + (i - 29) * 6 : i >= 36 ? 46 : 10));
  const s = A.pictureSeries(frames, 64, 64, 10), m = A.motionMoments(s, []);
  assert.ok(m.length >= 1); assert.ok(m[0].time >= 3 && m[0].time <= 3.6, 'at ' + m[0].time); assert.strictEqual(m[0].kind, 'motion');
});
ok('a cut to a different picture is a shot change', () => {
  const frames = Array.from({ length: 40 }, (_, i) => i < 20 ? pic(10, 60) : (() => { const f = new Uint8Array(64 * 64); for (let k = 0; k < f.length; k++) f[k] = 200 + (k % 7); return f; })());
  const c = A.shotChanges(A.pictureSeries(frames, 64, 64, 10));
  assert.strictEqual(c.length, 1); assert.strictEqual(c[0].time, 2); assert.strictEqual(c[0].kind, 'shot_change');
});
ok('a cut between two shots of the same place is a shot change', () => {
  const tex = (k, o) => { const f = new Uint8Array(64 * 64); for (let i = 0; i < f.length; i++) f[i] = ((i * 7 + o) % 64) * 2 + 60 + (k % 2) + (o && i < 1600 ? 40 : 0); return f; };
  const frames = Array.from({ length: 40 }, (_, i) => tex(i, i < 20 ? 0 : 29));
  const c = A.shotChanges(A.pictureSeries(frames, 64, 64, 10));
  assert.deepStrictEqual(c.map(x => x.time), [2]);
});
ok('peaks keep their distance and take the strongest first', () => {
  const p = A.peaks([0, 5, 0, 6, 0, 0, 0, 0, 9, 0], 0.1, { gap: 0.3, floor: 1 });
  assert.deepStrictEqual(p.map(x => x.i), [8, 3]);
});
ok('an impact needs a sound onset and a jump in motion', () => {
  const motion = new Array(60).fill(1); for (let i = 30; i < 33; i++) motion[i] = 12;
  const series = { motion, cut: new Array(60).fill(0), t: motion.map((_, i) => i / 10), fps: 10 };
  const onset = new Float32Array(86 * 6); onset[Math.round(3.0 * 86)] = 8; onset[Math.round(1.0 * 86)] = 8;
  const hits = A.impacts(onset, 86, series, []);
  assert.strictEqual(hits.length, 1); assert.ok(Math.abs(hits[0].time - 3) < 0.05); assert.strictEqual(hits[0].score, 100);
});
ok('faces appearing and looking at the camera', () => {
  const none = t => ({ t, people: 0, faces: [] }), face = (t, yaw) => ({ t, people: 1, faces: [[0.4, 0.3, 0.2, 0.15, yaw, 0, 0.5]] });
  const frames = [none(0), none(0.5), face(1, 0.8), face(1.5, 0.8), face(2, 0.05), face(2.5, 0.02), none(3)];
  const m = A.faceMoments(frames, { rate: 2 });
  assert.deepStrictEqual(m.filter(x => x.kind === 'faces_appear').map(x => x.time), [1]);
  assert.deepStrictEqual(m.filter(x => x.kind === 'looking_at_camera').map(x => x.time), [2]);
  // one sample of a face at 2 a second is not enough
  assert.strictEqual(A.faceMoments([none(0), face(0.5, 0), none(1)], { rate: 2 }).length, 0);
});
ok('laughter and cheering windows join into moments', () => {
  const w = [{ t: 0, d: 1.5, c: { speech: 0.9 } }, { t: 0.75, d: 1.5, c: { laughter: 0.5 } }, { t: 1.5, d: 1.5, c: { giggling: 0.7 } }, { t: 2.25, d: 1.5, c: {} }, { t: 6, d: 1.5, c: { applause: 0.8 } }];
  const m = A.soundMoments(w);
  assert.deepStrictEqual(m.map(x => [x.kind, x.time, x.score]), [['laughter', 2.25, 70], ['cheering', 6.75, 80]]);
});
ok('pickMoments keeps the strongest of each kind in time order', () => {
  const l = [{ time: 5, kind: 'motion', score: 10 }, { time: 1, kind: 'motion', score: 90 }, { time: 3, kind: 'impact', score: 50 }];
  assert.deepStrictEqual(A.pickMoments(l, { per: 1 }).map(x => x.time), [1, 3]);
});
ok('people: same clothes and look group, same frame never groups', () => {
  const v = (k, j) => { const a = new Array(8).fill(0); a[k] = 1; a[(k + 1) % 8] = j; const m = Math.hypot(...a); return a.map(x => x / m); };
  const s = [
    { file: 'a', t: 0, print: v(0, 0.1), colour: [30, 60, 200] }, { file: 'a', t: 1, print: v(0, 0.2), colour: [35, 62, 190] }, { file: 'b', t: 0, print: v(0, 0.15), colour: [30, 70, 210] },
    { file: 'a', t: 0, print: v(4, 0.1), colour: [200, 40, 40] }, { file: 'b', t: 3, print: v(4, 0.2), colour: [190, 50, 45] }
  ];
  const g = A.clusterPeople(s);
  assert.strictEqual(g.length, 2); assert.deepStrictEqual(g[0].sort(), [0, 1, 2]); assert.deepStrictEqual(g[1].sort(), [3, 4]);
  // two identical sightings in the same frame stay apart
  const twins = [{ file: 'a', t: 2, print: v(1, 0), colour: [0, 0, 0] }, { file: 'a', t: 2, print: v(1, 0), colour: [0, 0, 0] }];
  assert.strictEqual(A.clusterPeople(twins).length, 2);
});
ok('ranges, letters and colour names', () => {
  assert.deepStrictEqual(A.ranges([1, 1.5, 2, 6, 6.5]), [[1, 2], [6, 6.5]]);
  assert.strictEqual(A.letter(0), 'A'); assert.strictEqual(A.letter(2), 'C');
  assert.strictEqual(A.colourName([40, 90, 200]), 'blue'); assert.strictEqual(A.colourName([245, 245, 245]), 'white'); assert.strictEqual(A.colourName([15, 15, 15]), 'black');
  assert.ok(A.usable({ box: [0.3, 0.2, 0.2, 0.5] })); assert.ok(!A.usable({ box: [0.3, 0, 0.2, 0.5] }));
});
ok('the key of a C major chord and of an A minor chord', () => {
  const rate = 11025, tone = fs => { const x = new Float32Array(rate * 4); for (let i = 0; i < x.length; i++) for (const f of fs) x[i] += 0.2 * Math.sin(2 * Math.PI * f * i / rate); return x; };
  const c = A.spectrum(tone([261.63, 329.63, 392, 523.25, 130.81]), rate);
  assert.strictEqual(c.key, 'C major');
  const a = A.spectrum(tone([220, 261.63, 329.63, 440, 110]), rate);
  assert.strictEqual(a.key, 'A minor');
  assert.strictEqual(A.spectrum(new Float32Array(rate * 2), rate).key, null);
});
ok('energy curve, sections with a build, a drop and a fade out', () => {
  const db = []; const add = (sec, v) => { for (let i = 0; i < sec * 10; i++) db.push(v); };
  add(8, -40); for (let s = 0; s < 8; s++) add(1, -36 + s * 2.5); add(20, -14); add(3, -45);
  const curve = A.energyCurve(Float32Array.from(db), 0.1, 1);
  assert.strictEqual(curve.length, 39); assert.ok(curve[20] > 90 && curve[2] < 40);
  const sec = A.sections(curve), labels = sec.map(x => x.label);
  assert.strictEqual(labels[0], 'intro'); assert.ok(labels.includes('drop'), labels.join()); assert.strictEqual(labels[labels.length - 1], 'outro');
  assert.strictEqual(sec[sec.length - 1].end, 39);
});
ok('mood tags from the numbers', () => {
  assert.ok(A.moodTags({ bpm: 70, curve: new Array(30).fill(40), mode: 'major', centroid: 1000, lufs: -24 }).includes('calm'));
  assert.ok(A.moodTags({ bpm: 128, curve: new Array(30).fill(80), mode: 'minor', centroid: 1500, lufs: -8 }).includes('energetic'));
  assert.ok(A.moodTags({ bpm: 128, curve: new Array(30).fill(80), mode: 'minor', centroid: 1500, lufs: -8 }).includes('dark'));
  assert.ok(A.moodTags({ bpm: 100, curve: [...new Array(10).fill(20), ...new Array(10).fill(50), ...new Array(10).fill(90)], lufs: -16 }).includes('building'));
  assert.strictEqual(A.energyWord(A.energyScore({ lufs: -8, bpm: 140, centroid: 2500 })), 'high');
  assert.strictEqual(A.energyWord(A.energyScore({ lufs: -26, bpm: 70, centroid: 700 })), 'low');
});
ok('ebur128 output is read', () => {
  const text = '[Parsed_ebur128_0 @ 0x1] t: 0.1  TARGET:-23 LUFS    M: -120.7 S:-120.7     I: -70.0 LUFS\n[Parsed_ebur128_0 @ 0x1] t: 0.5  TARGET:-23 LUFS    M: -20.1 S: -22.4  I: -19 LUFS\n[Parsed_ebur128_0 @ 0x1] t: 1.0  TARGET:-23 LUFS    M: -14.1 S: -16.0  I: -17 LUFS\n[Parsed_ebur128_0 @ 0x1] Summary:\n\n  Integrated loudness:\n    I:         -15.2 LUFS\n    Threshold: -25.4 LUFS\n\n  Loudness range:\n    LRA:         6.1 LU\n\n  True peak:\n    Peak:       -0.8 dBFS';
  const r = A.parseEbur(text);
  assert.strictEqual(r.integrated, -15.2); assert.strictEqual(r.range, 6.1); assert.strictEqual(r.true_peak, -0.8);
  assert.deepStrictEqual(r.short_term, [[0.1, null], [1, -14.1]]);
});
ok('silent gaps, clashes and clipping', () => {
  const lv = [...new Array(10).fill(-20), ...new Array(6).fill(-70), ...new Array(10).fill(-20)];
  assert.deepStrictEqual(A.silentGaps(lv, 0.1), [{ start: 1, end: 1.6 }]);
  const quiet = new Array(30).fill(-120), loud = new Array(30).fill(-12);
  const speech = { name: 'speech', kind: 'speech', levels: loud }, sfx = { name: 'boom', kind: 'sfx', levels: [...quiet.slice(0, 10), ...new Array(10).fill(-10), ...quiet.slice(0, 10)] };
  const c = A.clashes([speech, sfx], 3);
  assert.deepStrictEqual(c.map(x => [x.start, x.end]), [[1, 2]]); assert.deepStrictEqual(c[0].kinds.sort(), ['sfx', 'speech']);
  // quiet music under speech is not a clash; music as loud as the speech is
  assert.strictEqual(A.clashes([speech, { name: 'm', kind: 'music', levels: new Array(30).fill(-22) }], 3).length, 0);
  assert.strictEqual(A.clashes([speech, { name: 'm', kind: 'music', levels: new Array(30).fill(-13) }], 3).length, 1);
  const x = new Float32Array(1000); for (let i = 500; i < 510; i++) x[i] = 1;
  assert.deepStrictEqual(A.clipping(x, 100), [{ start: 5, end: 5.1, samples: 10 }]);
});
ok('hook verdicts', () => {
  const good = A.hookVerdict({ motion: 8, textAt: 0.2, textLayers: ['Smash'], firstCut: 1.2, soundDb: -10, duration: 20 });
  assert.strictEqual(good.passed, 4); assert.match(good.verdict, /Strong/);
  const weak = A.hookVerdict({ motion: 0.5, textAt: null, firstCut: 4, soundDb: -60, duration: 20 });
  assert.strictEqual(weak.passed, 0); assert.match(weak.verdict, /Weak/);
  const one = A.hookVerdict({ motion: 8, textAt: 0.3, firstCut: 3, soundDb: -10, duration: 20 });
  assert.match(one.verdict, /first cut before 2 s/);
});
console.log(n + ' checks passed');
