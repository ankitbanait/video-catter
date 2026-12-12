'use strict';
// 0.17: automatic sound effects (engines/sound-design.js) on small projects, with a tiny in-memory library.
const D = require('../src/engines/draft-v13.js'), N = require('../src/engines/draft-v155.js'), S = require('../src/engines/sound-design.js'), assert = require('node:assert');
const ok = (name, fn) => { fn(); console.log('ok  ', name); };
const FPS = 30, F = 1 / FPS + 1e-6, near = (a, b, what) => assert.ok(Math.abs(a - b) <= F, `${what || 'time'}: ${a} vs ${b}`);

// ---- the library: same search signature and item fields as the real one
const ITEMS = [
  ['wh1', 'Whoosh soft', 'Whoosh', ['soft', 'short', 'swish'], 1.2, .5, -16], ['wh2', 'Whip fast', 'Whoosh', ['fast', 'whip'], .9, .35, -14],
  ['wh3', 'Long whoosh', 'Whoosh', ['soft'], 3.5, .8, -20], ['wh4', 'Reverse whoosh', 'Whoosh', ['reverse', 'soft'], 1.5, 1.2, -18],
  ['pop1', 'Pop', 'Pop', ['pop'], .4, .03, -15], ['pop2', 'Bubble pop', 'Pop', ['pop'], .5, .04, -17], ['clk1', 'Click', 'Click', ['type'], .2, .01, -20],
  ['pap1', 'Paper slide', 'Paper', ['slide', 'swipe'], .6, .1, -19], ['hit1', 'Hit', 'Hit', [], 1.5, .02, -12], ['cash1', 'Cash register', 'Cash', [], 1.2, .15, -16],
  ['cam1', 'Camera shutter', 'Camera', ['shutter'], .8, .05, -18], ['ris1', 'Riser short', 'Riser', ['short'], 3, 2.8, -18], ['ris2', 'Riser long', 'Riser', ['soft'], 6, 5.5, -18],
  ['imp1', 'Impact', 'Impact', ['soft'], 2.5, .03, -12], ['imp2', 'Big impact', 'Impact', [], 4, .05, -10], ['gl1', 'Glitch', 'Glitch', [], .7, .1, -16]
].map(([id, name, category, tags, duration, peakAt, loudness]) => ({ id, name, category, tags, duration, peakAt, loudness }));
const library = {
  calls: 0,
  search({ category, query, minDuration, maxDuration, limit = 10, excludeIds = [] } = {}) {
    this.calls++; const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean), ex = new Set(excludeIds);
    return ITEMS.filter(i => (!category || i.category === category) && !ex.has(i.id) && (minDuration == null || i.duration >= minDuration) && (maxDuration == null || i.duration <= maxDuration))
      .map(i => ({ i, score: words.filter(w => i.tags.includes(w) || i.name.toLowerCase().includes(w)).length }))
      .sort((a, b) => b.score - a.score || a.i.id.localeCompare(b.i.id)).slice(0, limit).map(x => ({ ...x.i }));
  }
};
const item = id => ITEMS.find(i => i.id === id);
const assetFor = it => ({ id: 'lib-' + it.id, name: it.name, kind: 'audio', duration: item(it.id).duration, path: '/library/' + it.id + '.wav', hasAudio: true });

const ASSETS = [{ id: 'v1', name: 'a.mp4', kind: 'video', duration: 30, url: 'x', hasAudio: true }, { id: 'v2', name: 'b.mp4', kind: 'video', duration: 10, url: 'y' },
  { id: 'm1', name: 'song.mp3', kind: 'audio', duration: 60, url: 'z' }, { id: 's1', name: 'my-boom.wav', kind: 'audio', duration: 2, url: 'b' }];
const make = list => { const s = D.create({}, list.map(id => ASSETS.find(a => a.id === id)), { canvas: '9:16' }).state; for (const a of ASSETS) if (!s.assets.some(x => x.id === a.id)) s.assets.push(a); return s; };
const go = (s, fn) => D.apply(s, fn).state;
const find = (evs, type, pred = () => true) => evs.filter(e => e.type === type && pred(e));

// ---- 1. a project with one of everything
let A = make(['v1', 'v2']);
A = go(A, x => N.freezeClip(x, x.clips[0].id, 24, { id: 'st', name: 'freeze-1.png', kind: 'image', url: 'q' }, 2)); // hold 24..26, v2 starts at 32
A = go(A, x => N.setClip(x, { clip_id: x.clips.at(-1).id, transition: { type: 'whip-left', duration: .4 } }));
A = go(A, x => N.addText(x, { text: 'Hello there', start: 3, end: 6 }));                         // x-text: fade, lands 0.27 s in
A = go(A, x => N.addText(x, { preset: 'r-strong', text: 'STOP', start: 12, end: 14 }));          // slam: back easing, 0.38 x 0.55
A = go(A, x => N.addText(x, { preset: 'n-metric', text: '$1,200', start: 20, end: 23 }));        // count-up: the number lands at 0.05 + 1.1
A = go(A, x => N.addEffect(x, { type: 'punch', start: 8, end: 9 }));                              // peak 0.12 s in
A = go(A, x => { x.clips[0].motion = { scale: [{ t: 15, v: 100, ease: 'linear' }, { t: 16, v: 120, ease: 'linear' }, { t: 17, v: 100, ease: 'linear' }], ar: 1 }; });
A = go(A, x => N.addAudioClip(x, { asset_id: 'm1', start: 0, role: 'music' }));
const beats = [], downs = []; for (let b = .5; b < 60; b += .5) { beats.push(b); if (Math.round((b - .5) * 2) % 4 === 0) downs.push(b); }
A = go(A, x => N.setBeats(x, { type: 'audioClip', id: x.audioClips[0].id }, { bpm: 120, beats, downbeats: downs }));
const EA = S.events(A);

ok('events: transition in the middle of the whip, with its kind', () => { const e = find(EA, 'transition'); assert.equal(e.length, 1); near(e[0].t, 32); assert.equal(e[0].detail.kind, 'whip'); });
ok('events: titles land when their entrance animation lands', () => {
  near(find(EA, 'titleIn', e => e.detail.text === 'Hello there')[0].t, 3 + .6 * .45);
  near(find(EA, 'titleIn', e => e.detail.text === 'STOP')[0].t, 12 + .38 * .55);
  assert.ok(find(EA, 'titleOut').length >= 2);
});
ok('events: a money title is a number reveal on the final number', () => { const e = find(EA, 'numberReveal'); assert.equal(e.length, 1); near(e[0].t, 21.15); assert.equal(e[0].detail.currency, true); assert.equal(find(EA, 'titleIn', x => x.detail.text === '$1,200').length, 0); });
ok('events: effects punch and motion-layer push in / out', () => {
  near(find(EA, 'zoomIn', e => e.id.startsWith('fx:'))[0].t, 8.12);
  near(find(EA, 'zoomIn', e => e.detail.source === 'motion')[0].t, 16); near(find(EA, 'zoomOut', e => e.detail.source === 'motion')[0].t, 17);
});
ok('events: freeze frame, and no plain cut on either side of it', () => { const f = find(EA, 'freeze'); assert.equal(f.length, 1); near(f[0].t, 24); assert.equal(find(EA, 'cut').length, 0); });
ok('events: drop on the downbeat nearest a third of the way, hook and end', () => {
  near(find(EA, 'drop')[0].t, 14.5); near(find(EA, 'hook')[0].t, 0); near(find(EA, 'end')[0].t, D.duration(A) - .5);
});
ok('events: a motion-layer change under 8% is not a move', () => {
  const B = go(A, x => { x.clips[0].motion = { scale: [{ t: 15, v: 100 }, { t: 16, v: 106 }] }; });
  assert.equal(S.events(B).filter(e => e.detail.source === 'motion').length, 0);
});

const PA = S.plan(A, library, { fps: FPS });
ok('plan: every placement puts the peak on the event frame, on whole frames', () => {
  assert.ok(PA.placements.length >= 6, JSON.stringify(PA.placements.map(p => p.eventId)));
  for (const p of PA.placements) { const it = item(p.itemId); near(p.t + it.peakAt - p.sourceIn, p.hit, p.eventId); assert.ok(Math.abs(p.t * FPS - Math.round(p.t * FPS)) < 1e-6, 'whole frame ' + p.t); assert.ok(p.t >= 0 && p.sourceIn >= 0); }
});
ok('plan: sounds follow the rules table', () => {
  const by = id => PA.placements.find(p => p.eventId === id);
  assert.equal(by(find(EA, 'transition')[0].id).category, 'Whoosh');
  assert.equal(by(find(EA, 'numberReveal')[0].id).category, 'Cash');
  assert.equal(by(find(EA, 'freeze')[0].id).category, 'Camera');
  assert.equal(by('drop').category, 'Impact');
  const z = PA.placements.filter(p => p.eventId === find(EA, 'zoomIn', e => e.id.startsWith('fx:'))[0].id).map(p => p.category).sort();
  assert.deepEqual(z, ['Impact', 'Riser'], 'riser ending on the punch, then an impact');
});
ok('plan: nothing longer than needed', () => {
  for (const p of PA.placements) { const it = item(p.itemId); assert.ok(p.duration <= it.duration - p.sourceIn + 1e-6); assert.ok(p.duration <= (p.category === 'Riser' ? 4 : 2.5) + 1e-6, p.name + ' ' + p.duration); assert.ok(p.t + p.duration <= D.duration(A) + 1e-6); assert.ok(p.duration >= it.peakAt - p.sourceIn, p.name + ' is cut before its peak'); }
});
ok('plan: no placement in the last 0.1 s', () => { const total = D.duration(A); assert.ok(PA.placements.every(p => p.hit <= total - .1 && p.t < total - .1)); });
ok('plan: the same input gives the same output', () => { const again = S.plan(JSON.parse(JSON.stringify(A)), library, { fps: FPS }); assert.deepEqual(again, PA); });
ok('plan: podcast and paper-collage titles use Paper', () => {
  for (const style of ['podcast', 'paper-collage']) { const p = S.plan(A, library, { fps: FPS, style }), t = p.placements.find(x => x.eventId === find(EA, 'titleIn', e => e.detail.text === 'STOP')[0].id); assert.equal(t.category, 'Paper', style); }
});
ok('plan: light density uses fewer sounds than rich', () => {
  const n = d => S.plan(A, library, { fps: FPS, density: d }).placements.length; assert.ok(n('light') < n('normal') && n('normal') <= n('rich'), [n('light'), n('normal'), n('rich')].join());
});

// ---- 2. speech: a jump cut inside a sentence, and volume under the voice
let B = make(['v1']);
B = go(B, x => { const words = []; for (let t = 5; t < 15; t += .4) words.push({ text: 'word', start: +t.toFixed(2), end: +(t + .35).toFixed(2) }); x.transcript = [{ asset: 'v1', start: 5, end: 15, text: 'talk', words }]; });
B = go(B, x => D.removeRanges(x, [{ start: 9, end: 10 }]));                    // jump cut at 9, inside speech (now 5..14)
B = go(B, x => N.addText(x, { preset: 'r-strong', text: 'LOUD', start: 12, end: 13 }));
B = go(B, x => N.addText(x, { preset: 'r-strong', text: 'QUIET', start: 22, end: 23 }));
const PB = S.plan(B, library, { fps: FPS });
ok('the plain cut inside continuous speech gives nothing', () => {
  const cut = find(S.events(B), 'cut'); assert.equal(cut.length, 1); near(cut[0].t, 9);
  assert.ok(!PB.placements.some(p => p.eventId === cut[0].id)); assert.ok(PB.skipped.some(x => x.eventId === cut[0].id && /speech/.test(x.reason)));
  const C = go(B, x => { x.transcript = []; }); assert.ok(S.plan(C, library, { fps: FPS, density: 'rich' }).placements.some(p => p.eventId === cut[0].id), 'the same cut with no speech gets a sound');
});
ok('volume is lower while someone speaks', () => {
  // element ids are random, so the seeded pick varies between runs: a library with no loudness keeps the levels exact
  const flat = { search: q => library.search(q).map(({ loudness, ...i }) => i) }, P = S.plan(B, flat, { fps: FPS });
  const ev = S.events(B), v = text => P.placements.find(p => p.eventId === find(ev, 'titleIn', e => e.detail.text === text)[0].id).volume;
  assert.ok(v('LOUD') >= 18 && v('LOUD') <= 40, 'under voice ' + v('LOUD')); assert.ok(v('QUIET') >= 55 && v('QUIET') <= 90, 'clear ' + v('QUIET')); assert.ok(v('LOUD') < v('QUIET') / 2);
});
ok('voiceRanges option overrides the transcript', () => {
  const ev = S.events(B), id = find(ev, 'titleIn', e => e.detail.text === 'QUIET')[0].id, p = S.plan(B, library, { fps: FPS, voiceRanges: [[21, 24]] });
  assert.ok(p.placements.find(x => x.eventId === id).volume < 40);
});

// ---- 3. restraint: spacing and repeats
ok('at most one accent per 0.7 s, the stronger event kept', () => {
  let C = make(['v1']); C = go(C, x => N.addText(x, { text: 'one', start: 20, end: 22 })); C = go(C, x => N.addText(x, { preset: 'r-strong', text: 'TWO', start: 20.3, end: 22 }));
  const p = S.plan(C, library, { fps: FPS }), hits = p.placements.filter(x => x.hit > 19 && x.hit < 21.5);
  assert.equal(new Set(hits.map(x => x.eventId)).size, 1); assert.ok(/^in:/.test(hits[0].eventId));
  assert.equal(hits[0].eventId, find(S.events(C), 'titleIn', e => e.detail.text === 'TWO')[0].id, 'the bigger title wins');
  const all = [...new Set(p.placements.map(x => x.hit))].sort((a, b) => a - b); for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] >= .7 - 1e-6);
});
ok('never the same sound back to back, nor again within 5 s', () => {
  let C = make(['v1']); for (let t = 16; t >= 2; t -= 2) C = go(C, x => N.split(x, t)); C = go(C, x => N.setTransitions(x, { type: 'slide-left' }));
  const p = S.plan(C, library, { fps: FPS }), list = p.placements.slice().sort((a, b) => a.t - b.t);
  assert.ok(list.filter(x => x.category === 'Whoosh').length >= 7);
  for (let i = 1; i < list.length; i++) assert.notEqual(list[i].itemId, list[i - 1].itemId, 'back to back at ' + list[i].t);
  for (const a of list) for (const b of list) if (a !== b && a.eventId !== b.eventId && a.itemId === b.itemId) assert.ok(Math.abs(a.hit - b.hit) >= 5 - 1e-6, a.itemId + ' at ' + a.hit + ' and ' + b.hit);
});
ok('long files are trimmed: whooshes to 2.5 s, risers to 4 s', () => {
  const lib2 = { search: q => library.search(q).filter(i => ['wh3', 'ris2', 'imp2', 'pop1'].includes(i.id)) };
  let C = make(['v1', 'v2']); C = go(C, x => N.setClip(x, { clip_id: x.clips[1].id, transition: { type: 'slide-left' } })); C = go(C, x => N.addEffect(x, { type: 'zoom', start: 10, end: 14 }));
  const p = S.plan(C, lib2, { fps: FPS }), w = p.placements.find(x => x.itemId === 'wh3'), r = p.placements.find(x => x.itemId === 'ris2');
  assert.ok(w && w.duration <= 2.5 + 1e-6, JSON.stringify(w)); assert.ok(r && r.duration <= 4 + 1e-6, JSON.stringify(r));
  near(r.t + 5.5 - r.sourceIn, r.hit, 'riser peak');
});

// ---- 4. apply
ok('apply adds sounds like addAudioClip, tagged autoSfx, with their files', () => {
  let C = go(B, x => N.addAudioClip(x, { asset_id: 's1', start: 3, role: 'sfx' }));
  const user = C.audioClips[0], r = S.apply(C, PB.placements, { assetFor }); assert.ok(r.ok); assert.equal(r.added, PB.placements.length); assert.equal(r.removed, 0);
  const auto = C.audioClips.filter(x => x.autoSfx); assert.equal(auto.length, PB.placements.length);
  for (const x of auto) { assert.ok(/^a/.test(x.id) && x.sfx === true && C.assets.some(a => a.id === x.asset)); assert.ok(x.end > x.start && x.volume >= 0 && x.volume <= 200); }
  assert.equal(new Set(C.assets.map(a => a.id)).size, C.assets.length, 'each file added once');
  D.check(C);
  // a second run replaces the automatic sounds and keeps the person's own
  const p2 = S.plan(C, library, { fps: FPS, density: 'light' }), r2 = S.apply(C, p2.placements, { assetFor });
  assert.equal(r2.removed, auto.length); assert.equal(C.audioClips.filter(x => x.autoSfx).length, p2.placements.length);
  assert.ok(C.audioClips.some(x => x.id === user.id && !x.autoSfx));
  // planning ignores the old automatic sounds but leaves events the person already covered
  assert.deepEqual(S.plan(C, library, { fps: FPS, density: 'light' }), p2);
});
ok('apply stores times multiplied by the project speed', () => {
  let C = make(['v1']); C = go(C, x => { x.speed = 2; }); C = go(C, x => N.addText(x, { preset: 'r-strong', text: 'FAST', start: 3, end: 5 }));
  const e = find(S.events(C), 'titleIn')[0]; near(e.t, (6 + .38 * .55) / 2);
  const p = S.plan(C, library, { fps: FPS }), pl = p.placements.find(x => x.eventId === e.id); S.apply(C, p.placements, { assetFor });
  const x = C.audioClips.find(a => a.autoEvent === e.id); assert.ok(Math.abs(x.start - pl.t * 2) < 1e-9 && Math.abs(x.end - x.start - pl.duration * 2) < 1e-9);
});
ok('a locked audio track blocks it and changes nothing', () => {
  for (const lock of [x => { x.lockedTracks = { 'Audio clip track': true }; }, x => { x.timelineTracks = [{ id: 'audio-1', group: 'audio', name: 'Audio 1', locked: true }]; }, x => { x.locks = { audio: true }; }]) {
    const C = go(B, lock), before = JSON.stringify(C), r = S.apply(C, PB.placements, { assetFor });
    assert.equal(r.ok, false); assert.ok(/lock/i.test(r.reason)); assert.equal(JSON.stringify(C), before);
  }
});
ok('apply with no assetFor uses files already in the project, and skips the rest', () => {
  const C = JSON.parse(JSON.stringify(B)); C.assets.push({ id: PB.placements[0].itemId, name: 'x', kind: 'audio', duration: 3, url: 'u' });
  const r = S.apply(C, PB.placements); assert.equal(r.added, PB.placements.filter(p => p.itemId === PB.placements[0].itemId).length); assert.ok(r.skipped.length >= 1);
});
ok('an empty library gives no placements and a reason for each event', () => {
  const p = S.plan(A, { search: () => [] }, { fps: FPS }); assert.equal(p.placements.length, 0); assert.ok(p.skipped.some(x => /library/.test(x.reason)));
});
ok('RULES is plain data with a table per style', () => {
  assert.deepEqual(Object.keys(S.RULES).sort(), ['default', 'energetic', 'paper-collage', 'podcast']); JSON.parse(JSON.stringify(S.RULES));
  assert.equal(S.RULES.podcast.cut, null);
});
console.log('all passed (sound design)');
