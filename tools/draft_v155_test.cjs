'use strict';
// 0.15.5: the assistant's editing functions (engines/draft-v155.js) on a small project.
const D = require('../src/engines/draft-v13.js'), N = require('../src/engines/draft-v155.js'), assert = require('node:assert');
const ok = (name, fn) => { fn(); console.log('ok  ', name); };
const throws = (fn, re) => assert.throws(fn, e => re.test(e.message));
const assets = [{ id: 'v1', name: 'a.mp4', kind: 'video', duration: 20, url: 'x', hasAudio: true }, { id: 'v2', name: 'b.mp4', kind: 'video', duration: 10, url: 'y' }, { id: 'm1', name: 'song.mp3', kind: 'audio', duration: 60, url: 'z' }, { id: 'i1', name: 'p.png', kind: 'image', url: 'w' }];
let s = D.create({}, assets.slice(0, 2), { canvas: '9:16' }).state; s.assets.push(assets[2], assets[3]);
const run = (fn) => { const r = D.apply(s, fn); s = r.state; return r.info; };
const [c1, c2] = s.clips.map(c => c.id);
ok('split keeps the length and makes two clips', () => { const r = run(x => N.split(x, 5)); assert.equal(s.clips.length, 3); assert.equal(D.duration(s), 30); assert.equal(r.clip_ids[0], c1); });
ok('a title after a deleted clip moves back with it', () => { run(x => N.addText(x, { text: 'Hi', start: 25, end: 27 })); const before = s.elements[0].start; run(x => N.deleteClips(x, [c1])); assert.equal(D.duration(s), 25); assert.ok(Math.abs(s.elements[0].start - (before - 5)) < 1e-6); });
ok('set_clip changes volume, look, transform, transition', () => { const id = s.clips[1].id; const r = run(x => N.setClip(x, { clip_id: id, volume: 50, look: { preset: 'warm', strength: 60 }, scale: 120, transition: { type: 'dissolve', duration: .5 } })); assert.deepEqual(r.changed, ['volume', 'transform', 'look', 'transition']); const c = s.clips[1]; assert.equal(c.volume, 50); assert.equal(c.transform.scale, 120); assert.equal(c.look.preset, 'warm'); });
ok('the first clip cannot get a transition in', () => throws(() => D.apply(s, x => N.setClip(x, { clip_id: s.clips[0].id, transition: { type: 'dissolve' } })), /first clip/));
ok('trim moves what follows', () => { const id = s.clips[0].id, d = D.duration(s); run(x => N.setClip(x, { clip_id: id, source_start: 6, source_end: 10 })); assert.equal(D.duration(s), d - 11); });
ok('trim past the media is refused', () => throws(() => D.apply(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_end: 99 })), /between/));
ok('insert a part of a file at a position', () => { const r = run(x => N.insertClip(x, { asset_id: 'v2', source_start: 2, source_end: 4, position: 0 })); assert.equal(s.clips[0].id, r.clip_id); assert.equal(r.end, 2); });
ok('insert a picture for 3 s', () => { const r = run(x => N.insertClip(x, { asset_id: 'i1' })); assert.equal(r.end - r.start, 3); });
ok('update_elements styles text', () => { const id = s.elements[0].id; run(x => N.updateElements(x, [{ element_id: id, text: 'Hello', font: 'Anton', size: 40, color: '#ff3366', y: 20, animation: 'word-rise' }])); const e = s.elements[0]; assert.equal(e.text, 'Hello'); assert.equal(e.colour, '#ff3366'); assert.equal(e.animation, 'word-rise'); });
ok('a bad colour is refused and nothing changes', () => { const before = JSON.stringify(s); throws(() => D.apply(s, x => N.updateElements(x, [{ element_id: s.elements[0].id, color: 'red' }])), /#ff3366/); assert.equal(JSON.stringify(s), before); });
ok('audio clip with source_in', () => { const r = run(x => N.addAudioClip(x, { asset_id: 'm1', start: 1, source_in: 30, duration: 5, role: 'music' })); const a = s.audioClips[0]; assert.equal(a.sourceIn, 30); assert.equal(a.end - a.start, 5); assert.equal(r.audio_id, a.id); run(x => N.setAudioClip(x, { audio_id: a.id, volume: 40 })); assert.equal(s.audioClips[0].volume, 40); run(x => N.setAudioClip(x, { audio_id: a.id, remove: true })); assert.equal(s.audioClips.length, 0); });
ok('keyframes on a clip', () => { const id = s.clips[1].id; run(x => N.setKeyframes(x, { clip_id: id, property: 'scale', keys: [{ time: 0, value: 100 }, { time: 1, value: 130, ease: 'out' }] })); assert.ok(s.clips[1].keyframes); throws(() => D.apply(s, x => N.setClip(x, { clip_id: id, scale: 90 })), /keyframes/); run(x => N.clearKeyframes(x, id)); assert.ok(!s.clips[1].keyframes); });
ok('read: brief, normal and full', () => { const b = N.read(s, {}, 'brief'); assert.ok(Array.isArray(b.clips[0])); const f = N.read(s, {}, 'full'); assert.ok(f.clips.some(c => c.look)); assert.ok(f.titles[0].font); assert.ok(JSON.stringify(b).length < JSON.stringify(f).length); });
ok('check finds a title outside the frame', () => { run(x => N.updateElements(x, [{ element_id: s.elements[0].id, x: 95, width: 60 }])); const r = N.problems(s); assert.ok(r.problems.some(p => /outside the frame/.test(p.problem))); });
ok('options lists what is allowed', () => { const o = N.options(); assert.ok(o.transitions.includes('dissolve') && o.text.fonts.includes('Anton')); });
console.log('all passed');
ok('cut to the beat: clips last 2 beats and the music stays put', () => {
  let t = D.create({}, [{ id: 'v1', name: 'a', kind: 'video', duration: 20, url: 'x' }, { id: 'v2', name: 'b', kind: 'video', duration: 20, url: 'y' }, { id: 'v3', name: 'c', kind: 'video', duration: 20, url: 'z' }], {}).state;
  t.assets.push({ id: 'm1', name: 'song', kind: 'audio', duration: 60, url: 'm' });
  t = D.apply(t, x => N.addAudioClip(x, { asset_id: 'm1', start: 0, source_in: 1, role: 'music' })).state;
  const beats = []; for (let b = 1.25; b < 60; b += 0.5) beats.push(b); // 120 BPM, first beat 0.25 s into the timeline
  t = D.apply(t, x => N.setBeats(x, { type: 'audioClip', id: x.audioClips[0].id }, { bpm: 120, beats, downbeats: [] })).state;
  const m = { ...t.audioClips[0] };
  const r = D.apply(t, x => N.cutToBeats(x, { every: 2 })); t = r.state;
  let at = 0; const ends = t.clips.map(c => (at += c.end - c.start));
  assert.ok(Math.abs(ends[0] - 0.75) < 1e-6 && Math.abs(ends[1] - 1.75) < 1e-6 && Math.abs(ends[2] - 2.75) < 1e-6, JSON.stringify(ends));
  assert.equal(t.audioClips[0].start, m.start); assert.equal(t.audioClips[0].sourceIn, m.sourceIn);
});
ok('cut to the beat: nearest moves each cut to its closest beat', () => {
  let t = D.create({}, [{ id: 'v1', name: 'a', kind: 'video', duration: 20, url: 'x' }, { id: 'v2', name: 'b', kind: 'video', duration: 20, url: 'y' }], {}).state;
  t = D.apply(t, x => { x.clips[0].end = 3.1; }).state; t.assets.push({ id: 'm1', name: 'song', kind: 'audio', duration: 60, url: 'm' });
  t = D.apply(t, x => N.addAudioClip(x, { asset_id: 'm1', start: 0, role: 'music' })).state;
  t = D.apply(t, x => N.setBeats(x, { type: 'audioClip', id: x.audioClips[0].id }, { bpm: 60, beats: [0, 1, 2, 3, 4, 5, 6], downbeats: [] })).state;
  t = D.apply(t, x => N.cutToBeats(x, { mode: 'nearest' })).state; assert.equal(t.clips[0].end - t.clips[0].start, 3);
});
console.log('all passed (beats)');

// 0.16.1: headPath follows the clicked person's head, ignores a second person, crosses a short gap and stops at a long one
{
  const D = require('../src/engines/draft-v155.js');
  const frames = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 8, x = .3 + t * .04, face = [x - .05, .3, .1, .056], other = [.75, .2, .1, .056];
    const gone = (i >= 10 && i <= 14) || i >= 34;   // 0.6 s gap, then gone for good
    frames.push({ t, faces: gone ? [other] : [face, other], poses: [], people: [] });
  }
  const r = D.headPath({ width: 1080, height: 1920, frames }, { t: 0, x: .3, y: .33 }, { gap: 1 });
  assert.ok(r.frames.every(f => f.x + f.width / 2 < .6), 'stays on the clicked person');
  assert.ok(Math.abs(r.lostAt - (33 / 8 + .05)) < .01, 'lost after the long gap');
  assert.throws(() => D.headPath({ width: 1080, height: 1920, frames }, { t: 0, x: .1, y: .9 }), /No head found/);
  console.log('all passed (head path)');
}

// 0.16.1: connector clip tools (many clips, all transitions, replace, freeze, speed, shot list, caption timing, focus, loudness)
{
  const D2 = require('../src/engines/draft-v13.js'), N2 = require('../src/engines/draft-v155.js');
  const A = [{ id: 'v1', name: 'a.mp4', kind: 'video', duration: 20, url: 'x', width: 1920, height: 1080 }, { id: 'v2', name: 'b.mp4', kind: 'video', duration: 10, url: 'y', width: 1920, height: 1080 }, { id: 'm1', name: 'song.mp3', kind: 'audio', duration: 60, url: 'z' }];
  let t = D2.create({}, A.slice(0, 2), { canvas: '9:16' }).state; t.assets.push(A[2]);
  const go = fn => { const r = D2.apply(t, fn); t = r.state; return r.info; };
  const ids = t.clips.filter(c => c.asset !== 'blank').map(c => c.id);
  go(x => N2.setClips(x, { clip_ids: ids, volume: 40, look: { preset: 'warm' } }));
  assert.ok(t.clips.every(c => c.volume === 40 && c.look.preset === 'warm'), 'set_clips');
  assert.throws(() => D2.apply(t, x => N2.setClips(x, { clip_ids: ids, source_start: 1 })), /one at a time/);
  go(x => N2.setTransitions(x, { type: 'dissolve' }));
  assert.ok(!t.clips[0].transitionIn && t.clips[1].transitionIn.type === 'dissolve', 'set_transitions');
  go(x => N2.replaceClip(x, { clip_id: ids[1], asset_id: 'v1', source_start: 2 }));
  assert.equal(t.clips[1].asset, 'v1'); assert.equal(t.clips[1].start, 2); assert.equal(t.clips[1].end, 12);
  assert.throws(() => D2.apply(t, x => N2.replaceClip(x, { clip_id: ids[0], asset_id: 'v2', source_start: 5 })), /can't fill/);
  const len0 = D2.duration(t);
  go(x => N2.freezeClip(x, ids[0], 4, { id: 'st', name: 'still.png', kind: 'image', url: 'q' }, 2));
  assert.equal(t.clips.length, 4); assert.ok(Math.abs(D2.duration(t) - len0 - 2) < 1e-6, 'freeze adds the hold');
  assert.equal(t.clips[1].asset, 'st');
  go(x => N2.speedClip(x, ids[1], { id: 'fast', name: 'f', kind: 'video', duration: 5, url: 'f' }, { kind: 'constant', value: 2 }, (p, d, s) => s / p.value));
  const sp = t.clips.find(c => c.id === ids[1]); assert.equal(sp.asset, 'fast'); assert.equal(sp.speed.source.asset, 'v1');
  go(x => N2.normalSpeed(x, ids[1])); assert.equal(t.clips.find(c => c.id === ids[1]).asset, 'v1');
  go(x => N2.buildTimeline(x, { shots: [{ asset_id: 'v1', source_start: 1, seconds: 2 }, { asset_id: 'v2', frames: 45, transition: 'dissolve' }] }));
  const real = t.clips.filter(c => c.asset !== 'blank'); assert.equal(real.length, 2); assert.ok(Math.abs(real[1].end - real[1].start - 1.5) < 1e-6); assert.equal(real[1].transitionIn.type, 'dissolve');
  go(x => N2.addAudioClip(x, { asset_id: 'm1', start: 0, role: 'music' }));
  go(x => N2.setBeats(x, { type: 'audioClip', id: x.audioClips[0].id }, { bpm: 120, beats: Array.from({ length: 40 }, (_, i) => i * .5), downbeats: [] }));
  go(x => N2.buildTimeline(x, { replace: false, shots: [{ asset_id: 'v1', beats: 4 }] }));
  const last = t.clips.filter(c => c.asset !== 'blank').pop(); assert.ok(Math.abs(last.end - last.start - 2) < 1e-6, 'four beats at 120 bpm is 2 s');
  t.transcript = [{ id: 'l1', asset: 'v1', start: 1, end: 2, text: 'a b', words: [{ text: 'a', start: 1, end: 1.5 }, { text: 'b', start: 1.5, end: 2 }] }];
  go(x => N2.captionTiming(x, { shift: .5, lines: [{ line: 1, end: 3 }] }));
  assert.equal(t.transcript[0].start, 1.5); assert.equal(t.transcript[0].end, 3); assert.equal(t.transcript[0].words[1].end, 3);
  const r0 = t.clips.find(c => c.asset !== 'blank');
  t.fit = 'cover';
  // 0.19: the picture is clipped to its box, so at scale 100 there is no room to move without an empty edge
  go(x => N2.setClip(x, { clip_id: r0.id, focus_x: 100 }));
  assert.equal(t.clips.find(c => c.id === r0.id).transform.x, 0, 'no room at scale 100: the picture stays put');
  go(x => N2.setClip(x, { clip_id: r0.id, scale: 150, focus_x: 100 }));
  assert.equal(t.clips.find(c => c.id === r0.id).transform.x, -25, 'focus on the right moves the picture left, as far as it covers the frame');
  go(x => N2.setMix(x, { loudness: -14 })); assert.equal(t.audio.lufs, -14);
  console.log('all passed (connector clip tools)');
}
