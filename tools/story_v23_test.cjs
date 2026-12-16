'use strict';
// 0.22: the story plan and its chapters.
const assert = require('node:assert/strict'), M = require('../src/engines/story-v23.js');
const asset = (id, duration = 60, kind = 'video') => ({ id, name: id + '.mp4', kind, duration }), copy = x => structuredClone(x), len = s => s.clips.reduce((n, c) => n + c.end - c.start, 0);
const media = {}; for (const k of 'abcdef') media['aaaaaaa' + k + '-1'] = { asset: asset(k), start: 2, end: 10, best: [4, 7] }; media['photo@0'] = { asset: asset('photo', 5, 'image') };
const shot = k => ({ shot: 'aaaaaaa' + k + '-1' });
const blank = () => ({ clips: [{ id: 'blank', asset: 'blank', start: 0, end: 5 }], assets: [], elements: [], audioClips: [], overlays: [], zooms: [], speed: 1, ratio: '16/9' });
const plan = { title: 'Trip', chapters: [{ id: 'one', title: 'One', beats: [{ say: 'one two three four five six seven eight nine ten eleven twelve', shots: [shot('a'), shot('b')] }, { show: 'a photo', seconds: 3, shots: [{ asset_id: 'photo' }], title: 'Day 1' }] }, { id: 'two', title: 'Two', beats: [{ show: 'road', seconds: 6, shots: [shot('c')] }] }, { id: 'three', title: 'Three', beats: [{ show: 'peak', seconds: 5, shots: [shot('d'), shot('e')] }] }] };
const titles = (s, text, start, end, chapter) => s.elements.push({ id: 't' + s.elements.length, text, start, end, chapter });
// nothing is built before the person says yes; a change asks again, only for that chapter
{ const s = blank(); M.save(s, plan); assert.equal(M.view(s).chapters[0].status, 'to_approve'); assert.throws(() => M.build(s, 'one', media), /not approved/);
  M.approve(s); assert.equal(M.view(s).chapters[0].status, 'approved'); const next = copy(plan.chapters[1]); next.beats[0].seconds = 7; M.save(s, { chapters: [next], merge: true });
  assert.deepEqual(M.view(s).chapters.map(c => c.status), ['approved', 'changed', 'approved']); assert.throws(() => M.build(s, 'two', media), /not approved/); assert.equal(s.story.chapters.length, 3); }
// built in any order, chapters end up in the order of the plan
const s = blank(); M.save(s, plan); M.approve(s);
M.build(s, 'three', media, { titles }); M.build(s, 'one', media, { titles }); const two = M.build(s, 'two', media, { titles });
assert.deepEqual([...new Set(s.clips.map(c => c.chapter))], ['one', 'two', 'three']); assert.equal(two.end - two.start, 6); assert(!s.clips.some(c => c.asset === 'blank'));
{ const r = M.range(s, 'one'); assert(Math.abs(r.end - (12 / 2.4 + .4 + 3)) < .05, r.end); assert.equal(s.elements.length, 1); assert(Math.abs(s.elements[0].start - 5.4) < .05); }
assert(s.clips.every(c => c.start >= 2 || c.kind === 'image')); for (let i = 0, t = 0; i < s.clips.length; i++) { t += s.clips[i].end - s.clips[i].start; assert(Math.abs(t * 30 - Math.round(t * 30)) < 1e-6, 'cuts sit on frames'); }
// rebuilding one chapter leaves the others, their titles and the music exactly as they were
{ const x = copy(s), a = M.range(x, 'two'); x.elements.push({ id: 'mine', text: 'x', start: a.start + 1, end: a.start + 2 }, { id: 'later', text: 'y', start: M.range(x, 'three').start + 1, end: M.range(x, 'three').start + 2 }, { id: 'across', text: 'z', start: 1, end: len(x) }); x.audioClips.push({ id: 'music', role: 'music', start: 0, end: len(x) });
  assert.equal(M.status(x, x.story.chapters[1]), 'edited'); const c = copy(plan.chapters[1]); c.beats[0].seconds = 4; M.save(x, { chapters: [c], merge: true }); M.approve(x, ['two']);
  assert.throws(() => M.build(x, 'two', media, { titles }), /changed on the timeline/); const one = JSON.stringify(x.clips.filter(k => k.chapter !== 'two')), before = M.range(x, 'three').start;
  M.build(x, 'two', media, { titles, discard: true }); assert.equal(JSON.stringify(x.clips.filter(k => k.chapter !== 'two')), one); assert.equal(Math.round(before - M.range(x, 'three').start), 2);
  const ids = x.elements.map(e => e.id); assert(!ids.includes('mine')); assert(Math.abs(x.elements.find(e => e.id === 'later').start - M.range(x, 'three').start - 1) < 1e-6); assert(x.elements.find(e => e.id === 'across').end <= len(x) + 1e-6); assert.equal(x.audioClips.length, 1);
  M.remove(x, 'two'); assert.equal(M.range(x, 'two'), null); assert.equal(JSON.stringify(x.clips), one); assert.throws(() => M.save(x, { chapters: [plan.chapters[1]] }), /on the timeline/); }
{ const x = copy(s); for (const e of x.elements) e.trackId = 'graphics-1'; assert.equal(M.status(x, x.story.chapters[0]), 'built'); }
// a split by hand keeps the chapter; a clip put in between belongs to it
{ const x = copy(s), i = x.clips.findIndex(c => c.chapter === 'two'), c = x.clips[i]; x.clips.splice(i, 1, { ...c, end: c.start + 2 }, { id: 'new', asset: 'f', start: 0, end: 1 }, { ...c, id: 'half', start: c.start + 2 }); assert.equal(M.range(x, 'two').to - M.range(x, 'two').from, 3); }
// the check
{ const x = copy(s); assert.deepEqual(M.check(x, 'two').problems, []); const k = x.clips.find(c => c.chapter === 'two'); x.clips.push({ ...k, id: 'again', chapter: 'three' }); assert.match(JSON.stringify(M.check(x, 'two')), /another part/); assert.match(JSON.stringify(M.check(x, 'one')), /no voice/); }
// shots too short for the beat are said, not stretched
{ const x = blank(); M.save(x, { title: 'x', chapters: [{ id: 'q', title: 'Q', beats: [{ show: 'long', seconds: 20, shots: [shot('a')] }] }] }); M.approve(x); const r = M.build(x, 'q', media); assert.match(r.notes[0], /shorter than planned/); assert.equal(Math.round(len(x)), 8); }
assert.throws(() => M.save(blank(), { chapters: [{ title: 'x', beats: [{}] }] }), /empty/); assert.deepEqual(M.fit(1, [{ start: 0, end: 9 }, { start: 0, end: 9 }, { start: 0, end: 9 }]).lengths.length, 1);
// a shot put in under the end of a title leaves no scrap of it; a blur keeps every piece
{ const R = require('../src/engines/timeline-retime.js'), spans = [{ old: 0, end: 3.7, next: 0 }, { old: 3.7, end: 10, next: 7.7 }], run = e => R.remap([e], spans).map(x => [x.start, +x.end.toFixed(2)]);
  assert.deepEqual(run({ id: 'a', kind: 'title', text: 'x', start: 0, end: 4 }), [[0, 3.7]]); assert.equal(run({ id: 'b', kind: 'blur', start: 0, end: 4 }).length, 2); assert.equal(run({ id: 'c', kind: 'title', text: 'x', start: 0, end: 6 }).length, 2); }
// 0.24: voice-led. A beat is as long as its voice, shots start on their words, and a new voice re-times only its own line
{ const s = blank(), P = copy(plan); P.chapters[0].beats = [{ id: 'l1', say: 'The road climbs and then the temple appears', shots: [shot('a'), { ...shot('b'), on: 'the temple' }] }, { id: 'l2', say: 'We slept badly', shots: [shot('c')] }]; M.save(s, P); M.approve(s); assert.deepEqual(M.unvoiced(s, 'one'), ['l1', 'l2']);
  const words = t => t.split(' ').map((w, i) => [i * .5, w]), say = (s, v, start, beat, chapter) => s.audioClips.push({ id: 'v' + s.audioClips.length, role: 'voice', asset: v.asset, sourceIn: v.in, start, end: start + v.seconds, beat, chapter });
  M.setVoices(s, 'one', { l1: { asset: 'v1', seconds: 4, words: words('The road climbs and then the temple appears') }, l2: { asset: 'v2', seconds: 2, words: words('We slept badly') } }); assert.deepEqual(M.unvoiced(s, 'one'), []);
  M.build(s, 'one', media, { titles, say }); M.build(s, 'two', media, { titles, say }); const mine = () => s.clips.filter(c => c.chapter === 'one'), L = c => c.end - c.start; assert.equal(mine().length, 3); assert(Math.abs(L(mine()[0]) - (2.5 + M.LEAD)) < .04, 'the second shot starts on its words'); assert(Math.abs(L(mine()[0]) + L(mine()[1]) - (4 + M.LEAD + M.TAIL)) < .05); assert.equal(s.audioClips.length, 2); assert(Math.abs(s.audioClips[1].start - (4 + 2 * M.LEAD + M.TAIL)) < .05);
  assert.equal(M.status(s, s.story.chapters[0]), 'built'); mine()[2].look = { preset: 'warm' }; assert.equal(M.status(s, s.story.chapters[0]), 'edited'); const title = { id: 'over', text: 'x', start: M.range(s, 'two').start + 1, end: M.range(s, 'two').start + 2 }; s.elements.push(title); const was2 = JSON.stringify(s.clips.filter(c => c.chapter === 'two'));
  const ch = copy(s.story.chapters[0]); ch.beats[0].say = 'The road climbs and climbs and then the temple appears'; M.save(s, { chapters: [ch], merge: true }); assert.deepEqual(M.unvoiced(s, 'one'), ['l1']); assert(M.check(s, 'one').problems.some(p => /old words/.test(p.problem))); M.setVoices(s, 'one', { l1: { asset: 'v3', seconds: 6, words: words(ch.beats[0].say) } }); assert.throws(() => M.retime(s, 'one', { say }), /not approved/); M.approve(s, ['one']);
  const keep = JSON.stringify(mine()[2]), r = M.retime(s, 'one', { say }); assert.deepEqual(r.retimed.map(x => x.beat), ['l1']); assert.equal(JSON.stringify(mine()[2]), keep, 'the other line is untouched'); assert(Math.abs(L(mine()[0]) - (3.5 + M.LEAD)) < .04, 'the cue moved with the words'); assert(Math.abs(L(mine()[0]) + L(mine()[1]) - (6 + M.LEAD + M.TAIL)) < .05);
  assert.equal(JSON.stringify(s.clips.filter(c => c.chapter === 'two')), was2); assert(Math.abs(s.elements.find(e => e.id === 'over').start - M.range(s, 'two').start - 1) < 1e-6); assert.deepEqual(s.audioClips.map(x => x.asset).sort(), ['v2', 'v3']); assert.equal(M.status(s, s.story.chapters[0]), 'edited', 'work done by hand is still reported'); assert.deepEqual(M.retime(s, 'one', { say }).retimed, []);
  s.clips.forEach((c, i) => { const t = s.clips.slice(0, i + 1).reduce((n, k) => n + L(k), 0); assert(Math.abs(t * 30 - Math.round(t * 30)) < 1e-6); }); }
console.log('story v23: ok');

// a recording of several lines: the last word of a line timed after the pause goes back before it
{const M=require('../src/engines/story-v23.js'),assert=require('node:assert'),lv=[];for(let i=0;i<400;i++)lv.push(i>=177&&i<233?10:i%25<2?100:210);const q=M.pauses(lv);assert.equal(q.length,1);assert(Math.abs(q[0].start-3.54)<.01&&Math.abs(q[0].end-4.66)<.01);
 const W=[['two',2.26,2.66],['bikes',2.66,3.33],['one',3.55,4.13],['plan.',4.65,4.72],['By',4.73,4.85],['noon',4.85,5.03]].map(([text,start,end])=>({text,start,end})),r=M.atPauses(W,[4,2],q);assert(r[3].end<=3.55&&r[4].start>=4.65);for(let i=1;i<r.length;i++)assert(r[i].start>=r[i-1].start&&r[i].end>r[i].start,JSON.stringify(r));
 assert.deepEqual(M.atPauses([{text:'a',start:0,end:.4},{text:'b',start:.5,end:.9}],[1,1],[]),[{text:'a',start:0,end:.4},{text:'b',start:.5,end:.9}]);console.log('lines of a recording: ok');}
