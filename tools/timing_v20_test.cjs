'use strict';
// 0.20 cutting to music: speed ramp maths (speed-v15 keys), beat patterns, align maths, cut_to_beats keep_fixed,
// add_effect on_beats patterns and guide tracks (timing-v20.js).
const assert = require('node:assert');
const S = require('../src/engines/speed-v15.js'), TM = require('../src/engines/timing-v20.js');
const D = require('../src/engines/draft-v13.js'), N = require('../src/engines/draft-v155.js'), T8 = require('../src/engines/tracks-v8.js');
const ok = (name, fn) => { fn(); console.log('ok  ', name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' is not ' + b);

const ramp = { kind: 'keys', keys: [{ t: 1, v: 1 }, { t: 1.5, v: .25, ease: 'in-out' }, { t: 2.5, v: .25 }, { t: 3, v: 2, ease: 'linear' }] };
ok('eases: linear, in, out, in-out', () => {
  for (const e of ['linear', 'in', 'out', 'in-out']) { near(S.EASES[e](0), 0); near(S.EASES[e](1), 1); }
  near(S.EASES.in(.5), .25); near(S.EASES.out(.5), .75); near(S.EASES['in-out'](.5), .5);
});
ok('speed holds before the first key and after the last, and passes through every key', () => {
  near(S.keySpeed(ramp.keys, 0), 1); near(S.keySpeed(ramp.keys, 4), 2);
  for (const k of ramp.keys) near(S.keySpeed(ramp.keys, k.t), k.v);
  near(S.keySpeed(ramp.keys, 2.75), (.25 + 2) / 2); // linear halfway
});
ok('the plan covers the footage, constant parts are one segment, the output time adds up', () => {
  const D0 = 4, p = S.plan(ramp, D0); near(p[0].x0, 0); near(p.at(-1).x1, D0);
  for (let i = 1; i < p.length; i++) { near(p[i].x0, p[i - 1].x1); near(p[i].o0, p[i - 1].o0 + (p[i - 1].x1 - p[i - 1].x0) / p[i - 1].v); }
  assert.ok(p.some(s => Math.abs(s.x0 - 1.5) < 1e-9 && Math.abs(s.x1 - 2.5) < 1e-9 && s.v === .25), 'the slow part is one segment');
  // exact: 1 s at 1x, ramp 1 -> .25, 1 s at .25 (4 s), ramp .25 -> 2, 1 s at 2x (0.5 s)
  const out = S.outputDuration(ramp, D0); assert.ok(out > 1 + 4 + .5 + .5 && out < 1 + 4 + .5 + 2 + .5, 'length ' + out);
  assert.ok(p.length < 60, 'few enough segments for the ffmpeg expression');
});
ok('mapTime and unmapTime are inverse and increasing', () => {
  let last = -1; for (let x = 0; x <= 4; x += .05) { const o = S.mapTime(ramp, 4, x); assert.ok(o >= last - 1e-9); last = o; near(S.unmapTime(ramp, 4, o), x, 1e-6); }
});
ok('a constant keys preset matches a constant speed', () => near(S.outputDuration({ kind: 'keys', keys: [{ t: 0, v: .5 }] }, 3), 6));
ok('checkKeys refuses bad keys', () => {
  assert.equal(S.checkKeys(ramp, 4), '');
  assert.match(S.checkKeys({ kind: 'keys', keys: [] }, 4), /1 to 60/);
  assert.match(S.checkKeys({ kind: 'keys', keys: [{ t: 5, v: 1 }] }, 4), /outside/);
  assert.match(S.checkKeys({ kind: 'keys', keys: [{ t: 1, v: 9 }] }, 4), /0.1 and 8/);
  assert.match(S.checkKeys({ kind: 'keys', keys: [{ t: 1, v: 1 }, { t: 1, v: 2 }] }, 4), /increase/);
  assert.match(S.checkKeys({ kind: 'keys', keys: [{ t: 1, v: 1, ease: 'wobble' }] }, 4), /ease/);
});
ok('ffmpeg filters: setpts plan, fps or minterpolate (scaled down from 4K), no sound for a ramp', () => {
  const f = S.filters(ramp, 4, 30); assert.match(f.video, /^setpts=.*,fps=30$/); assert.equal(f.audio, null);
  const g = S.filters({ ...ramp, smooth: true }, 4, 30, { width: 2160, height: 3840 }); assert.match(g.video, /scale=-2:1920,minterpolate=fps=30:mi_mode=mci/);
  assert.doesNotMatch(S.filters({ ...ramp, smooth: true }, 4, 30, { width: 1080, height: 1920 }).video, /scale=/);
});

ok('beat pattern: every Nth beat, from / to, fractional and negative offsets', () => {
  const beats = [0, .5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
  assert.deepEqual(TM.beatPattern(beats, { every: 4 }), [0, 2, 4]);
  assert.deepEqual(TM.beatPattern(beats, { every: 2, from: 1, to: 3 }), [1, 2]);
  assert.deepEqual(TM.beatPattern(beats, { offset: .5, from: 3, to: 4.6 }), [3.25, 3.75, 4.25]);
  assert.deepEqual(TM.beatPattern(beats, { every: 4, offset: -1 }), [-0.5, 1.5, 3.5]);
});
ok('beat pattern: an offset past the ends continues at the average beat length', () => {
  assert.deepEqual(TM.beatPattern([1, 2], { offset: 1 }), [2, 3]);
  assert.deepEqual(TM.beatPattern([1, 2], { offset: -1, from: 0 }), [0, 1]);
});
ok('align: slide maths and reachable range', () => {
  // clip at 10 s on the timeline, in point 5 s, 3 s long, file 20 s; the frame at 6 s shows at 11 s
  let r = TM.alignSlide({ start: 10, sp: 1, inPoint: 5, len: 3, limit: 20, moment: 6, target: 12 });
  assert.ok(r.ok); near(r.now, 11); near(r.inPoint, 4); near(r.delta, -1);
  r = TM.alignSlide({ start: 10, sp: 1, inPoint: 5, len: 3, limit: 20, moment: 1, target: 12 }); // needs in point -1
  assert.ok(!r.ok); near(r.reach[0], 10); near(r.reach[1], 11);
  r = TM.alignSlide({ start: 10, sp: 1, inPoint: 5, len: 3, limit: 20, moment: 6, target: 14 }); assert.ok(!r.ok); // past the clip end
  r = TM.alignSlide({ start: 10, sp: 2, inPoint: 5, len: 3, limit: 20, moment: 6, target: 10.25 }); assert.ok(r.ok); near(r.inPoint, 5.5);
});
ok('nearest beat', () => { const b = TM.nearestBeat([0, .5, 1], .7); assert.equal(b.index, 1); near(b.off, -.2); });

// a project with three 4 s clips and beats every 1 s on a music sound
function project() {
  let t = D.create({}, [{ id: 'v1', name: 'a', kind: 'video', duration: 20, url: 'x' }, { id: 'v2', name: 'b', kind: 'video', duration: 20, url: 'y' }, { id: 'v3', name: 'c', kind: 'video', duration: 20, url: 'z' }], {}).state;
  t.assets.push({ id: 'm1', name: 'song', kind: 'audio', duration: 60, url: 'm' });
  t = D.apply(t, x => { for (const c of x.clips) { c.start = 1; c.end = 4.3; } N.addAudioClip(x, { asset_id: 'm1', start: 0, role: 'music' }); }).state;
  const beats = []; for (let b = 0; b < 60; b += 1) beats.push(b);
  return D.apply(t, x => N.setBeats(x, { type: 'audioClip', id: x.audioClips[0].id }, { bpm: 60, beats, downbeats: [0, 4, 8] })).state;
}
const lens = t => t.clips.filter(c => c.asset !== 'blank').map(c => Math.round((c.end - c.start) * 1000) / 1000);
ok('cut_to_beats nearest snaps every cut', () => { const t = D.apply(project(), x => N.cutToBeats(x, { mode: 'nearest' })).state; assert.deepEqual(lens(t).slice(0, 2), [3, 3]); });
ok('cut_to_beats keep_fixed: a fixed clip keeps its length and place', () => {
  const t0 = project(), fixed = t0.clips[1].id, r = D.apply(t0, x => N.cutToBeats(x, { mode: 'nearest', keep_fixed: [fixed] }));
  // clip 1 must end where it did (3.3) so clip 2 stays at 3.3..6.6; clip 3 is the last
  assert.deepEqual(lens(r.state).slice(0, 2), [3.3, 3.3]); assert.deepEqual(r.info.kept_fixed, [fixed]);
  const e = D.apply(t0, x => N.cutToBeats(x, { every: 2, keep_fixed: [fixed] })).state; assert.equal(lens(e)[1], 3.3);
  assert.throws(() => D.apply(project(), x => N.cutToBeats(x, { keep_fixed: ['nope'] })), /no clip/);
});
ok('cut_to_beats uses the beat lock fixed clips when keep_fixed is left out', () => {
  const t0 = project(); t0.beatLockV20 = { on: true, fixed: [t0.clips[0].id] };
  const t = D.apply(t0, x => N.cutToBeats(x, { mode: 'nearest' })).state; assert.equal(lens(t)[0], 3.3); assert.equal(lens(t)[1], 3.7);
});
ok('cuts changed is seen', () => { const a = project(), b = D.apply(a, x => { x.clips[0].end -= .5; }).state; assert.ok(TM.cutsChanged(a, b)); assert.ok(!TM.cutsChanged(a, a)); });
ok('add_effect on_beats with every, from / to and offset', () => {
  const t0 = project(), r = D.apply(t0, x => N.addEffect(x, { type: 'punch', on_beats: 'beats', every: 2, from: 2, to: 8 })).info; assert.equal(r.count, 3);
  const z = D.apply(t0, x => N.addEffect(x, { type: 'punch', on_beats: 'beats', every: 2, from: 2, to: 8 })).state.zooms.map(z => z.start); assert.deepEqual(z, [2, 4, 6]);
  const o = D.apply(t0, x => N.addEffect(x, { type: 'punch', on_beats: 'beats', from: 2, to: 4, offset: .5 })).state.zooms.map(z => z.start); assert.deepEqual(o, [2.5, 3.5]);
  const plain = D.apply(t0, x => N.addEffect(x, { type: 'punch', on_beats: 'beats', start: 0, end: 3 })).info; assert.equal(plain.count, 3); // old behaviour unchanged
});
ok('guide sounds are left out of the export state and keep to their own track', () => {
  let t = project(); t = D.apply(t, x => { N.addAudioClip(x, { asset_id: 'm1', start: 0, role: 'music' }); const g = x.audioClips.at(-1); g.guide = true; x.timelineTracks = x.timelineTracks || []; x.timelineTracks.push({ id: 'audio-9', group: 'audio', name: 'Guide', manual: true, guide: true }); g.trackId = 'audio-9'; }).state;
  T8.normalize(t); const g = t.audioClips.find(x => x.guide); assert.equal(g.trackId, 'audio-9');
  assert.ok(t.audioClips.filter(x => !x.guide).every(x => x.trackId !== 'audio-9'), 'other sounds never go on the guide track');
  const out = TM.withoutGuides(t); assert.equal(out.audioClips.length, t.audioClips.length - 1); assert.ok(!out.audioClips.some(x => x.guide));
  assert.strictEqual(TM.withoutGuides(project()).audioClips.length, 1);
  const s2 = D.apply(t, x => { N.addAudioClip(x, { asset_id: 'm1', start: 0, role: 'sfx', duration: 1 }); }).state; T8.normalize(s2); assert.notEqual(s2.audioClips.at(-1).trackId, 'audio-9');
});
console.log('all passed');
