'use strict';
const assert = require('node:assert'); const T = require('../src/engines/titles-v11.js'), N = require('../src/engines/draft-v155.js'), G = require('../src/engines/graphics-v24.js'), M = require('../src/engines/recipes-v24.js');
const FONTS = ['engines/titles-v11.js', 'fonts-v155.js'].map(f => require('node:fs').readFileSync(require('node:path').join(__dirname, '../src', f), 'utf8')).join('\n'); // the app adds more fonts in the page
const A = globalThis.titleModelV11 || T, o = N.options(), tools = require('../src/connector/tools.cjs').tools.map(t => t.name);
assert.deepEqual(M.RECIPES.map(r => r.name), ['Documentary', 'Travel vlog', 'SaaS explainer', 'Podcast']);
for (const r of M.RECIPES) {
  if (r.colour.look) assert(o.looks.includes(r.colour.look.preset), r.name); for (const [k, v] of Object.entries(r.colour.adjustments)) { assert(o.adjustments[k], k); assert(v >= o.adjustments[k][0] && v <= o.adjustments[k][1]); }
  for (const t of r.text) { assert(FONTS.includes("'" + t.font + "'") || FONTS.includes('"' + t.font + '"') || o.text.fonts.includes(t.font), t.font); assert(o.text.animations.includes(t.animation)); assert(o.text.legibility.includes(t.legibility)); } assert(o.transitions.includes(r.transitions.most_used.type));
  for (const e of r.effects) assert(o.effects.camera_moves.includes(e), e); G.set({ ...G.base('quote'), words: 'x' }, r.graphics.theme ? (({ theme, ...x }) => x)(r.graphics) : r.graphics);
  for (const line of r.guide) for (const [w] of line.matchAll(/\b[a-z]+_[a-z_]+\b/g)) assert(tools.includes(w) || ['asset_id', 'zoom_clicks', 'name_label'].includes(w), r.name + ' names an unknown tool: ' + w); assert(r.guide.length >= 5);
}
assert.equal(M.find('podcast').name, 'Podcast'); assert.equal(M.find('none'), null); assert.equal(M.merge([{ name: 'documentary', mine: true }]).filter(r => /documentary/i.test(r.name)).length, 1); M.find('Podcast').text.length = 0; assert(M.find('Podcast').text.length, 'a copy');
console.log('recipes v24: ok');
