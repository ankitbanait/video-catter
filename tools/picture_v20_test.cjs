'use strict';
// 0.20 picture tools: plain node checks of the colour engine and the grading numbers.  node tools/picture_v20_test.cjs
const assert = require('node:assert');
const P = require('../src/engines/picture-v20.js'), C = require('../src/engines/colour-v155.cjs'), G = require('../src/engines/grade-v20.cjs');
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);

// nothing set: no fine stage, identity colour
assert.strictEqual(P.fineOf({}), null); assert.strictEqual(P.fineOf({ exposure: 10 }), null);
assert.ok(C.identity({ adjustments: {} }, {}));
assert.ok(!C.identity({ adjustments: { hsl: { red: -50 } } }, {}));
// warmth is a white balance gain: warm raises red and lowers blue, cool does the opposite, grey stays grey-ish
const warm = C.colourFn({ adjustments: { temperature: 50 } }, {})([.5, .5, .5]), cool = C.colourFn({ adjustments: { temperature: -50 } }, {})([.5, .5, .5]);
assert.ok(warm[0] > .5 && warm[2] < .5 && cool[0] < .5 && cool[2] > .5);
// cooling no longer turns red into cyan
const red = C.colourFn({ adjustments: { temperature: -30 } }, {})([.8, .3, .2]); assert.ok(red[0] > red[1] && red[0] > red[2]);
// tint plus is magenta
const t = P.pixel(P.fineOf({ tint: 60 }))([.5, .5, .5]); assert.ok(t[1] < .5 && t[0] > .5);
// shadows lift darks, highlights minus pulls brights down, black and white stay
const tone = P.pixel(P.fineOf({ shadows: 80, highlights: -80 }));
assert.ok(tone([.25, .25, .25])[0] > .25); assert.ok(tone([.75, .75, .75])[0] < .75); near(tone([0, 0, 0])[0], 0); near(tone([1, 1, 1])[0], 1);
// per colour: red -100 greys a red floor but hardly touches skin; green -100 leaves red alone
const sat = p => { const m = Math.max(...p), n = Math.min(...p); return m - n; };
const noRed = P.pixel(P.fineOf({ hsl: { red: -100 } })), floor = [.75, .25, .3], skin = [.78, .56, .45];
assert.ok(sat(noRed(floor)) < sat(floor) * .3, 'red floor greyed');
assert.ok(sat(noRed(skin)) > sat(skin) * .8, 'skin kept');
assert.ok(Math.abs(sat(P.pixel(P.fineOf({ hsl: { green: -100 } }))(floor)) - sat(floor)) < 1e-9);
// orange (an edge band) touches orange, not green-cyan
const or = P.pixel(P.fineOf({ hsl: { orange: -100 } }));
assert.ok(sat(or([1, .5, 0])) < .3); near(sat(or([0, 1, .5])), sat([0, 1, .5]));
// vibrance plus boosts a weak colour more than a strong one
const vib = P.pixel(P.fineOf({ vibrance: 100 })), weak = [.55, .5, .45], strong = [.9, .2, .1];
assert.ok(sat(vib(weak)) / sat(weak) > sat(vib(strong)) / sat(strong));
// the SVG form names every band it uses and ends with one result
const svg = P.svg(P.fineOf({ hsl: { red: -40, orange: 20 }, vibrance: 10, tint: 5 }), 'q');
assert.ok(svg.includes('qred') && svg.includes('qorange') && /result="qend"\/>$/.test(svg));
// the clean copy drops text but keeps blur and cover masks
const cl = P.withoutText({ elements: [{ kind: 'text' }, { kind: 'blur' }, { kind: 'icon' }, { kind: 'cover' }], captions: true });
assert.deepStrictEqual(cl.elements.map(e => e.kind), ['blur', 'cover']); assert.strictEqual(cl.captions, false);
// grading: a grey frame with a green cast reads as green; balance takes most of it out
const W = 60, H = 40, img = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) { img[i * 3] = 120; img[i * 3 + 1] = 140; img[i * 3 + 2] = 118; }
const rep = G.report([G.measure(img, W, H)]); assert.ok(rep.white_balance.direction.includes('green'), JSON.stringify(rep.white_balance));
const bal = G.balance(G.pick(img, W, H, 1), { adjustments: {} }, {}, { exposure: false });
assert.ok(Math.hypot(bal.after.a, bal.after.b) < Math.hypot(bal.before.a, bal.before.b) / 2, JSON.stringify(bal));
assert.ok(bal.adjustments.tint > 0, 'green is taken out with magenta tint');
console.log('picture v20: all checks passed');
