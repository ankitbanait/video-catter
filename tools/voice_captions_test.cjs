// 0.21: captions follow a voiceover on an audio track (explainers made of pictures)
const assert = require('assert');
const D = require('../src/engines/draft-v13.js'), M = require('../src/engines/edit-model.js'), P = require('../src/engines/export-direct.cjs');
const s = { speed: 1, clips: [{ id: 'c1', asset: 'img', kind: 'image', start: 0, end: 10 }], assets: [{ id: 'img', kind: 'image' }, { id: 'vo', kind: 'audio', hasAudio: true }],
  audioClips: [{ id: 'a1', asset: 'vo', role: 'voice', start: 2, end: 9, sourceIn: 1 }],
  transcript: [{ id: 'l1', asset: 'vo', start: 1, end: 3, text: 'Neck stiff every morning?', words: [{ text: 'Neck', start: 1, end: 1.4 }, { text: 'stiff', start: 1.4, end: 1.9 }, { text: 'every', start: 1.9, end: 2.3 }, { text: 'morning?', start: 2.3, end: 3 }] },
    { id: 'l2', asset: 'vo', start: 9, end: 11, text: 'Cut off by the clip end.' }] };
const t = D.transcript(s);
assert.deepStrictEqual(t.map(x => [x.start, x.end]), [[2, 4]], 'a voice line lands at the clip start plus its place in the file');
assert.strictEqual(t[0].text, 'Neck stiff every morning?');
assert.deepStrictEqual(M.occurrences(s, s.transcript[0]).map(r => [r.start, r.end]), [[2, 4]]);
assert.ok(Array.isArray(P.plan(s, { fps: 30, frames: 300, speed: 1, captions: true, overlay: true })), 'the export plan still builds');
const muted = { ...s, audioClips: [{ ...s.audioClips[0], muted: true }] };
assert.strictEqual(D.transcript(muted).length, 0, 'a muted voiceover has no captions');
console.log('voice captions: ok');
