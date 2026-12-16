'use strict';
// node tools/review_v21_test.cjs: Review with AI. Drawings as numbers, what a mark sits on, and taking one comment's change back.
const assert = require('node:assert'), R = require('../src/engines/review-v21.js');
// the three drawings of a real review (9:16), as the window saves them
const rect = (x, y, w, h) => `<rect fill="none" stroke="#F72F8E" x="${x}" y="${y}" width="${w}" height="${h}"></rect>`;
const box = R.marks(rect(185.9, 607.4, 556.1, 104), '9/16'); assert.deepStrictEqual(box, [{ shape: 'box', left: 18.6, top: 34.2, right: 74.2, bottom: 40 }]);
const arrow = R.marks('<path fill="none" d="M374 1018 L372 456 M383 479 L372 456 L361 479"></path>', '9/16')[0]; assert.strictEqual(arrow.shape, 'arrow'); assert.deepStrictEqual(arrow.to, { x: 37.2, y: 25.7 });
assert.strictEqual(R.marks('<path d="M1 1 L50 60 L90 20 L120 300"></path>', '16/9')[0].shape, 'pen');
assert.deepStrictEqual(R.marks('<script>alert(1)</script><rect x="a"/>', '16/9'), []);
const texts = [{ id: 'small', box: { left: 22, top: 35, right: 69, bottom: 38 } }, { id: 'big', box: { left: 10, top: 38.5, right: 81, bottom: 59 } }];
assert.deepStrictEqual(R.under(box[0], texts), ['small']); assert.deepStrictEqual(R.under(arrow, texts), ['big']);
assert.ok(!/NaN|undefined|script/.test(R.svg([...box, arrow], 480, 853)));
// patches
const base = () => ({ ratio: '9/16', time: 1, clips: [{ id: 'a', start: 0, end: 2 }, { id: 'b', start: 0, end: 3 }, { id: 'c', start: 1, end: 4 }], elements: [{ id: 't1', text: 'One', y: 60 }, { id: 't2', text: 'Two', y: 20 }], assets: [], feedback: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }] });
const strip = s => { const x = JSON.parse(JSON.stringify(s)); delete x.feedback; return x; };
const s0 = base(), s1 = base(); s1.elements.shift();
const s2 = JSON.parse(JSON.stringify(s1)); s2.elements[0].y = 45; s2.elements.push({ id: 't3', text: 'New' }); s2.captions = true;
const s3 = JSON.parse(JSON.stringify(s2)); s3.clips.splice(1, 1); s3.clips.reverse();
const p1 = R.diff(s0, s1), p2 = R.diff(s1, s2), p3 = R.diff(s2, s3);
assert.ok(R.empty(R.diff(s0, { ...base(), time: 9 })), 'the playhead is not a change');
assert.deepStrictEqual(strip(R.revert(s3, p3).state), strip(s2)); assert.deepStrictEqual(strip(R.revert(s2, p2).state), strip(s1)); assert.deepStrictEqual(strip(R.revert(s1, p1).state), strip(s0));
assert.deepStrictEqual(strip(R.revert(s0, R.flip(p1)).state), strip(s1), 'flip plays a patch forward');
const now = { ...s3, feedback: [{ id: 'c1', change: { patch: p1, n: 1 } }, { id: 'c2', change: { patch: p2, n: 2 } }, { id: 'c3', change: { patch: p3, n: 3 } }, { id: 'c4', change: { with: 'c1' } }] };
let u = R.undo(now, 'c1'); assert.deepStrictEqual(u.state.elements.map(e => e.id), ['t1', 't2', 't3'], 'only its own change comes back'); assert.strictEqual(u.state.elements[1].y, 45); assert.deepStrictEqual(u.ids, ['c1', 'c4'], 'a shared answer goes with it');
assert.deepStrictEqual(R.undo(now, 'c4').ids, ['c1', 'c4']);
// a cut under later changes is not lifted out alone
const cut = base(); cut.clips.splice(0, 1); const then = JSON.parse(JSON.stringify(cut)); then.elements[0].y = 5;
const st = { ...then, feedback: [{ id: 'c1', change: { patch: R.diff(base(), cut), n: 1 } }, { id: 'c2', change: { patch: R.diff(cut, then), n: 2 } }] };
assert.deepStrictEqual(R.undo(st, 'c1').needs, ['c2']); u = R.undo(st, 'c1', true); assert.deepStrictEqual(strip(u.state), strip(base())); assert.deepStrictEqual(u.ids, ['c1', 'c2']);
// changed by hand afterwards: refused, nothing guessed
const hand = JSON.parse(JSON.stringify(st)); hand.elements[0].y = 77; assert.ok(R.undo(hand, 'c2').conflicts.length); assert.ok(R.undo(now, 'zz').missing);
console.log('review v21: ok');
