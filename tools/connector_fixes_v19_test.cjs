'use strict';
// 0.19: fixes for what an assistant ran into while editing through the connector (engines/draft-v155.js, probe.cjs).
const D = require('../src/engines/draft-v13.js'), N = require('../src/engines/draft-v155.js'), { parse } = require('../src/engines/probe.cjs'), assert = require('node:assert');
const ok = (name, fn) => { fn(); console.log('ok  ', name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' is not ' + b);
const media = [{ id: 'p', name: 'portrait.mov', kind: 'video', duration: 20, width: 2160, height: 3840, url: 'x' }, { id: 'l', name: 'land.mov', kind: 'video', duration: 20, width: 3840, height: 2160, url: 'y' }, { id: 'm', name: 'song.mp3', kind: 'audio', duration: 34, url: 'z' }, { id: 'still', name: 'still.png', kind: 'image', width: 2160, height: 3840, url: 'w' }];
const fresh = () => { const s = D.create({}, media.slice(0, 2), { canvas: '9:16' }).state; s.assets.push(media[2]); s.fit = 'cover'; return s; };
const go = (s, fn) => { const r = D.apply(s, fn); return { s: r.state, info: r.info }; };

ok('probe reads the rotation flag as ffmpeg 6 and ffmpeg 7 print it', () => {
  const head = 'Input #0, mov, from "a.mov":\n  Duration: 00:00:05.67, start: 0.000000, bitrate: 46000 kb/s\n  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 3840x2160, 45884 kb/s, 30 fps, 30 tbr, 600 tbn (default)\n    Side data:\n';
  assert.equal(parse(head + '      Display Matrix: rotation of -90.00 degrees\n').streams[0].side_data_list[0].rotation, -90);
  assert.equal(parse(head + '      displaymatrix: rotation of 90.00 degrees\n').streams[0].side_data_list[0].rotation, 90);
  assert.equal(parse(head).streams[0].side_data_list, undefined);
});

ok('focus with scale never empties the frame (fit cover, landscape and portrait clips)', () => {
  for (const idx of [0, 1]) for (const [scale, fx, fy] of [[170, 78, 80], [100, 100, 0], [400, 0, 100], [130, 50, 50]]) {
    let s = fresh(); const c = s.clips[idx]; s = go(s, x => N.setClip(x, { clip_id: c.id, scale, focus_x: fx, focus_y: fy })).s;
    const k = s.clips[idx]; assert.equal(N.coverage(s, k, k.transform), 1, 'clip ' + idx + ' scale ' + scale + ' leaves the frame partly empty: ' + JSON.stringify(k.transform));
  }
  let s = fresh(); s = go(s, x => N.setClip(x, { clip_id: s.clips[0].id, scale: 170, focus_x: 78, focus_y: 80 })).s;
  assert.deepEqual([s.clips[0].transform.x, s.clips[0].transform.y], [-35, -35]); // as far as the picture allows
});

ok('a quarter turn keeps the frame covered; other angles are reported', () => {
  let s = fresh(); const c = s.clips[1];
  assert.equal(N.coverage(s, c, { rotation: 90 }), 1); assert.equal(N.coverage(s, c, { rotation: -90 }), 1);
  assert.ok(N.coverage(s, c, { rotation: 20 }) < 1);
  s.fit = 'contain'; // a sideways landscape file turned upright fills a 9:16 frame even with fit "contain"
  assert.equal(N.coverage(s, c, { rotation: 90 }), 1); assert.ok(N.coverage(s, c, {}) < .4);
  const r = go(s, x => N.setClip(x, { clip_id: c.id, rotation: 90 })); assert.equal(r.info.warning, undefined);
});

ok('check_project reports a black frame, an empty part and a sliver; set_clip warns at once', () => {
  let s = fresh(); const [a, b] = s.clips;
  let r = go(s, x => N.setClip(x, { clip_id: a.id, x: -100 })); s = r.s; assert.match(r.info.warning, /Nothing of this clip shows/);
  r = go(s, x => N.setClip(x, { clip_id: b.id, x: 25 })); s = r.s; assert.match(r.info.warning, /25% of the frame is empty/);
  const p = N.problems(s); assert.equal(p.ok, false);
  assert.ok(p.problems.some(x => x.id === a.id && x.severity === 'error' && /frame is black/.test(x.problem)));
  assert.ok(p.problems.some(x => x.id === b.id && x.severity === 'warning' && /25% of the frame is empty/.test(x.problem)));
  let t = fresh(); t.clips[1].end = t.clips[1].start + 1 / 30; const q = N.problems(t);
  assert.ok(q.problems.some(x => x.id === t.clips[1].id && /only 1 frame long/.test(x.problem)));
  assert.equal(N.problems(fresh()).problems.length, 0);
});

ok('freeze_frame leaves no sliver behind', () => {
  let s = fresh(); s = go(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_start: 0, source_end: 1 })).s; const id = s.clips[0].id, n = s.clips.length;
  const r = go(s, x => N.freezeClip(x, id, .95, media[3], 1.6)); s = r.s;
  assert.equal(s.clips.length, n + 1); assert.match(r.info.dropped, /the last 0\.05 s/); near(s.clips[0].end - s.clips[0].start, .95); assert.equal(s.clips[1].asset, 'still');
  assert.ok(!N.problems(s).problems.some(x => /sliver|flash/.test(x.problem)));
  let t = fresh(); const r2 = go(t, x => N.freezeClip(x, t.clips[0].id, 5, media[3], 2)); assert.equal(r2.s.clips.length, 4); assert.equal(r2.info.dropped, undefined);
});

ok('a speed change gives the length asked for and never shortens the music for good', () => {
  let s = fresh(); s = go(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_start: 2, source_end: 2.555 })).s; // 0.555 s
  s = go(s, x => N.setClip(x, { clip_id: s.clips[1].id, source_start: 0, source_end: 6 })).s;                         // 6 s
  s = go(s, x => N.addAudioClip(x, { asset_id: 'm', start: 0, duration: 6.555, role: 'music' })).s; const bed = () => s.audioClips[0];
  near(bed().end, 6.555, 1e-3); assert.equal(bed().bedLength, undefined);
  const map = (p, d, t) => t / p.value, [a, b] = s.clips.map(c => c.id);
  // 0.25x: 0.555 s becomes 2.22 s, to the nearest frame (the file the app made is 2.30 s long)
  let r = go(s, x => N.speedClip(x, a, { id: 'slow', name: 'slow.mp4', kind: 'video', duration: 2.3 }, { kind: 'constant', value: .25 }, map)); s = r.s;
  near(s.clips[0].end - s.clips[0].start, 67 / 30); assert.equal(r.info.length, 2.233);
  near(bed().end, 6.555, 1e-3); assert.equal(bed().bedLength, undefined);            // the video got longer: nothing to do
  // 1.5x on the 6 s clip: the video is shorter, the music is held back at its end and remembers its length
  r = go(s, x => N.speedClip(x, b, { id: 'fast', name: 'fast.mp4', kind: 'video', duration: 4.03 }, { kind: 'constant', value: 1.5 }, map)); s = r.s;
  near(D.length(s), 67 / 30 + 4); near(bed().end, D.length(s)); near(bed().bedLength, 6.555, 1e-3);
  assert.equal(r.info.sound_changes.length, 1); assert.match(r.info.sound_changes[0].why, /the video now ends at 6\.233 s/);
  // back to normal speed: the music gets its length back
  r = go(s, x => N.normalSpeed(x, b)); s = r.s; near(bed().end, 6.555, 1e-3); assert.equal(bed().bedLength, undefined); assert.match(r.info.sound_changes[0].why, /got back/);
  assert.equal(bed().start, 0);
});

ok('build_timeline keeps cuts on the lengths asked for (no drift)', () => {
  let s = fresh(); const shots = Array.from({ length: 40 }, (_, i) => ({ asset_id: i % 2 ? 'p' : 'l', source_start: 1, seconds: .752 })); // 79.8 bpm
  s = go(s, x => N.buildTimeline(x, { shots })).s; let at = 0;
  for (const [i, c] of s.clips.entries()) { at += c.end - c.start; assert.ok(Math.abs(at - (i + 1) * .752) <= 1 / 60 + 1e-9, 'cut ' + i + ' is ' + (at - (i + 1) * .752) + ' s off'); near(Math.round(at * 30), at * 30, 1e-6); }
  near(D.duration(s), Math.round(40 * .752 * 30) / 30);
});

ok('add_effect on beats uses the beats find_beats found; a time may be the reported length', () => {
  let s = fresh(); s = go(s, x => N.addAudioClip(x, { asset_id: 'm', start: 0, role: 'music' })).s; const id = s.audioClips[0].id;
  s = go(s, x => N.setBeats(x, { type: 'audioClip', id }, { bpm: 80, beats: [0, .75, 1.5, 2.25, 3, 3.75], downbeats: [0, 3] })).s;
  let r = go(s, x => N.addEffect(x, { type: 'punch', on_beats: 'downbeats', start: 0, end: 10 })); assert.equal(r.info.count, 2);
  r = go(s, x => N.addEffect(x, { type: 'punch', on_beats: 'beats', start: 0, end: 10 })); assert.equal(r.info.count, 6);
  assert.throws(() => go(fresh(), x => N.addEffect(x, { type: 'punch', on_beats: 'beats' })), /find_beats/);
  let t = fresh(); t = go(t, x => N.setClip(x, { clip_id: t.clips[1].id, source_start: 0, source_end: 1.0999999 })).s; // 21.0999999 s, reported as 21.1
  r = go(t, x => N.addEffect(x, { type: 'zoom', start: 18, end: 21.1 })); near(r.s.zooms[0].end, 21.1, 1e-3);
  assert.throws(() => go(t, x => N.addEffect(x, { type: 'zoom', start: 18, end: 21.2 })), /between 0 and 21\.1 /);
});

ok('set_audio_clip takes a role; music then answers to set_mix', () => {
  let s = fresh(); s = go(s, x => N.addAudioClip(x, { asset_id: 'm', start: 0 })).s; const id = s.audioClips[0].id;
  assert.equal(N.read(s, {}, 'full').audio_clips[0].role, 'sfx');
  assert.throws(() => go(s, x => N.setMix(x, { music_volume: 30 })), /no music/);
  const r = go(s, x => N.setAudioClip(x, { audio_id: id, role: 'music' })); s = r.s; assert.equal(r.info.role, 'music');
  assert.equal(N.read(s, {}, 'full').audio_clips[0].role, 'music');
  const m = go(s, x => N.setMix(x, { music_volume: 30, duck_music: true })); assert.equal(m.info.music, 1); assert.equal(m.s.audioClips[0].volume, 30);
});

ok('a subtitle can have its own font', () => {
  let s = fresh(); const r = go(s, x => N.addText(x, { text: 'MEANWHILE', subtitle: 'at the net', font: 'Oswald', subtitle_font: 'Anton', start: 0 })); s = r.s;
  assert.equal(s.elements[0].subFont, 'Anton'); s = go(s, x => N.updateElements(x, [{ element_id: r.info.element_id, subtitle_font: '' }])).s; assert.equal(s.elements[0].subFont, undefined);
});

ok('a draft can start with an empty timeline', () => {
  const r = D.create({}, media.slice(0, 2), { canvas: '9:16', toTimeline: false }); assert.equal(r.info.added_to_timeline, 0); assert.equal(r.state.assets.length, 2);
  assert.equal(r.state.clips.filter(c => c.asset !== 'blank').length, 0);
  const b = go(r.state, x => N.buildTimeline(x, { shots: [{ asset_id: 'p', seconds: 1 }, { asset_id: 'l', seconds: 2 }] })); assert.equal(b.s.clips.length, 2);
  assert.throws(() => D.create({}, [media[2]], { toTimeline: false }), /at least one video or image/);
});
console.log('all passed (connector fixes 0.19)');

ok('a trim that shortens the video holds the music back; it returns when the video grows', () => {
  let s = fresh(); s = go(s, x => N.setClip(x, { clip_id: s.clips[1].id, source_start: 0, source_end: 6 })).s; // 26 s
  s = go(s, x => N.addAudioClip(x, { asset_id: 'm', start: 0, duration: 26, role: 'music' })).s; near(s.audioClips[0].end, 26);
  const step = (st, fn) => { const r = D.apply(st, x => { const info = fn(x), held = N.keepBeds(st, x); return { ...info, held }; }); return { s: r.state, held: r.info.held }; };
  let r = step(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_start: 0, source_end: 10 })); s = r.s;
  near(s.audioClips[0].end, 16); near(s.audioClips[0].bedLength, 26); assert.match(r.held[0].why, /stops there/);
  r = step(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_start: 0, source_end: 15 })); s = r.s;
  near(s.audioClips[0].end, 21); near(s.audioClips[0].bedLength, 26); assert.match(r.held[0].why, /got back/);
  r = step(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_start: 0, source_end: 20 })); s = r.s;
  near(s.audioClips[0].end, 26); assert.equal(s.audioClips[0].bedLength, undefined);
  // a sound the person shortened on purpose is left alone
  s = go(s, x => N.setAudioClip(x, { audio_id: s.audioClips[0].id, end: 12 })).s; r = step(s, x => N.setClip(x, { clip_id: s.clips[0].id, source_start: 0, source_end: 10 })); near(r.s.audioClips[0].end, 12); assert.equal(r.held.length, 0);
});

ok('a slowed clip can be given its length on the timeline', () => {
  let s = fresh(); const id = s.clips[0].id, map = (p, d, t) => t / p.value; // the clip starts at 0 in its file
  const r = go(s, x => N.speedClip(x, id, { id: 'slow2', name: 's.mp4', kind: 'video', duration: 2.3 }, { kind: 'constant', value: .25 }, map, { start: 0, end: .555 }));
  near(r.s.clips[0].end - r.s.clips[0].start, 67 / 30); assert.equal(r.info.length, 2.233); near(r.s.clips[0].speed.source.end, .555);
});
ok('music longer than the video is cut at its end when added, and grows with the video', () => {
  let s = fresh(); s = go(s, x => N.setClip(x, { clip_id: s.clips[1].id, source_start: 0, source_end: 6 })).s; // 26 s, the song is 34 s
  s = go(s, x => N.addAudioClip(x, { asset_id: 'm', start: 0, role: 'music' })).s; near(s.audioClips[0].end, 26); near(s.audioClips[0].bedLength, 34);
  const r = D.apply(s, x => { N.setClip(x, { clip_id: s.clips[1].id, source_start: 0, source_end: 9 }); return { held: N.keepBeds(s, x) }; });
  near(r.state.audioClips[0].end, 29); assert.match(r.info.held[0].why, /got back/);
});
console.log('all passed (beds and lengths 0.19)');
