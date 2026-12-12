// Big spoken numbers become the right card text (node tools/podcast_numbers_test.cjs).
const assert = require('node:assert');
const P = require('../src/engines/podcast-style.js');
const read = (s, lang = 'en') => P.findNumbers(s.split(' ').map((t, i) => ({ text: t, start: i * .4, end: i * .4 + .3 })), lang).map(n => n.text);
assert.deepStrictEqual(read('worth 4 lakh crore rupees'), ['₹4 LAKH CRORE']);
assert.deepStrictEqual(read('₹4.2 lakh crore'), ['₹4.2 LAKH CRORE']);
assert.deepStrictEqual(read('करीब 4 लाख करोड़ रुपये', 'hi'), ['₹4 लाख करोड़']);
assert.deepStrictEqual(read('2 trillion dollars'), ['$2 TRILLION']);
assert.deepStrictEqual(read('50 crore'), ['₹50 CRORE']);
assert.deepStrictEqual(read('about 20 to 22 percent'), ['22%']);
assert.deepStrictEqual(read('grew 3x in a year'), ['3×']);
// "the second fund" or "this fund" is not a name
{ let t = 0; const W = s => s.split(' ').map(x => { const w = { text: x, start: t, end: t + .3 }; t += .4; return w; });
  const words = [...W('and high valuation positioning in the ITI small cap fund.'), ...W('Second fund, 21.3% annualized returns.'), ...W('This fund is different.')];
  assert.deepStrictEqual(P.storyboard({ words, duration: t + 1, language: 'en' }).frames.filter(f => f.card?.preset === 'e-name').map(f => f.card.text), ['ITI']); }
console.log('all passed (podcast numbers and names)');
