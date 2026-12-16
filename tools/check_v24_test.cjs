'use strict';
const assert = require('node:assert'), K = require('../src/engines/check-v24.js');
const px = (w, h, f) => { const d = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 3); return { data: d, w, h }; };
const black = px(90, 160, () => [0, 0, 0]), white = px(90, 160, () => [250, 250, 250]), ramp = px(90, 160, (x, y) => [x * 2, y, 90]), shifted = px(90, 160, (x, y) => [x * 2 + 4, y + 3, 92]), other = px(90, 160, (x, y) => [200 - x * 2, 160 - y, 40]);
assert(K.black(K.frame(black)) && !K.black(K.frame(ramp)) && K.blown(K.frame(white)));
assert(K.alike(K.frame(ramp), K.frame(shifted)), 'the same picture a little brighter'); assert(!K.alike(K.frame(ramp), K.frame(other))); assert(!K.alike(K.frame(black), K.frame(black)), 'flat frames say nothing');
const box = { left: 10, top: 10, right: 90, bottom: 30 }; assert(!K.contrast(white, box, '#ffffff').readable); assert(K.contrast(black, box, '#ffffff').readable); assert(K.contrast(white, box, '#111111').readable); assert.equal(K.contrast(white, box, 'red'), null);
assert.equal(K.reading(''), 0); assert.equal(K.reading('Day one'), 1.27); assert(K.reading('one two three four five six seven eight nine') > 3);
const lufs = Array.from({ length: 40 }, (_, i) => i < 10 ? -16 : i < 20 ? -24 : i < 30 ? -16 : -15.5), lines = [0, 5, 10, 15].map((s, i) => ({ id: 'l' + i, start: s, end: s + 4.5, volume: 100 })), u = K.uneven(lines, lufs);
assert.deepEqual(u.map(x => x.id), ['l1']); assert(u[0].off < -7 && u[0].volume > 190); assert.deepEqual(K.uneven(lines.slice(0, 2), lufs), [], 'two lines are not enough to judge');
console.log('check v24: ok');

{const K=require('../src/engines/check-v24.js'),assert=require('node:assert');assert.equal(K.onDark('#ffffff'),'#ffffff');assert.equal(K.onDark('#111111'),'#ffffff');assert.equal(K.onDark('#f1e9d2'),'#f1e9d2');const g=K.onDark('#8a8a88');assert(/^#[a-f]/.test(g),g);const p=K.onDark('#f72f8e');assert(parseInt(p.slice(1,3),16)>parseInt(p.slice(3,5),16),'stays pink');console.log('text colours on dark: ok');}
