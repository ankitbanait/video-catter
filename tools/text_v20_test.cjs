'use strict';
// 0.20 text wishlist: the pure parts (title engine motions and letter splitting, tool schemas). node tools/text_v20_test.cjs
const assert = require('assert');
const T = require('../src/engines/titles-v11.js');
const tools = require('../src/connector/tools.cjs');
// letters are split into grapheme clusters: Hindi conjuncts with their vowel signs and emoji with modifiers stay whole
assert.deepStrictEqual(T.graphemes('स्मैश क्षण'), ['स्मै', 'श', ' ', 'क्ष', 'ण']);
assert.deepStrictEqual(T.graphemes('👍🏽a'), ['👍🏽', 'a']);
// animate_by changes the headline's split; a whole-box motion moves each word instead
const fade = T.motionOf({ animation: 'fade', animateBy: 'word', stagger: .1 });
assert.ok(!fade.all && fade.main.split === 'word' && fade.main.st === .1);
assert.strictEqual(T.motionOf({ animation: 'letters', animateBy: 'layer' }).main.split, undefined);
assert.strictEqual(T.motionOf({ animation: 'mask-up', animateBy: 'letter' }).main.st, .03);
assert.strictEqual(T.motionOf({ animation: 'fade' }), T.motions.fade);
assert.strictEqual(T.spec({ animation: 'spring-pop', animateBy: 'word' }, 'main').split, 'word');
// schemas
const ok = (n, a) => assert.strictEqual(tools.check(n, a).problem, null, n + ' ' + JSON.stringify(a));
const bad = (n, a) => assert.ok(tools.check(n, a).problem, n + ' should refuse ' + JSON.stringify(a));
ok('add_text', { project_id: 'p', start: 0, runs: [{ text: 'Hi ', color: '#ffffff' }, { text: 'there', italic: true, font: 'DM Serif Display' }], stroke: { color: '#000000', width: 4 }, shadow: { blur: 20 }, box: { color: '#ffe14d', radius: 30 }, tracking: 4, leading: 95, animate_out: 'wipe', animate_by: 'letter', stagger: .05, on_beat: true, snap_to_safe: true, below: 'g1', gap: 1, anchor: 'top-left' });
ok('add_text', { project_id: 'p', start: 0, text: 'x', animate_out: false, attach_to: { clip_id: 'c', track: 'face', offset_y: -10 } });
bad('add_text', { project_id: 'p', start: 0, text: 'x', animate_out: 'spin' });
bad('add_text', { project_id: 'p', start: 0, text: 'x', anchor: 'middle' });
ok('update_elements', { project_id: 'p', changes: [{ element_id: 'g', shadow: null, box: null, runs: null, behind_subject: true }] });
ok('add_callout', { project_id: 'p', kind: 'arrow', x: 40, y: 60, from_x: 10, from_y: 80, start: 1, draw_on: .8 });
bad('add_callout', { project_id: 'p', kind: 'star', x: 40, y: 60, start: 1 });
console.log('text v20: all passed');
