'use strict';
// Builds src/reels (the Animated reels library) from a checkout of LumReels (MIT, https://github.com/lumtekvn/lumreels).
//   node tools/build_reels_library.cjs /path/to/lumreels
// Copies each style's written guidance (the English one when there is one), and writes an English catalog with
// our own groups and topics. Thumbnails are not copied: their text is Vietnamese; our previews are rendered here.
const fs = require('node:fs'), path = require('node:path');
const src = process.argv[2]; if (!src || !fs.existsSync(path.join(src, 'templates', 'catalog.json'))) { console.error('Give the LumReels folder.'); process.exit(2); }
const out = path.join(__dirname, '..', 'src', 'reels');
const GROUPS = { ads: 'Ads and promos', faceless: 'Faceless explainers', 'multi-style': 'Mixed media', 'viet-nam': 'Culture and craft' };
// 0.20: six topics (with the four kinds of video that makes ten filters on the page)
const TOPICS = [
  ['Money and business', /financ|money|budget|interest|loan|saving|invest|stock|price|cost|salary|tax|bank|business|career|productiv|contractor|logistics/i],
  ['Food and drink', /food|drink|coffee|cafe|bakery|restaurant|candy|snack|smoothie|cocktail|bar\b|tea|noodle|pho|cake|kitchen/i],
  ['Science and tech', /scien|space|physics|tech|data|ai\b|software|app\b|security|engineer|structure|how .* work|explainer/i],
  ['Stories and fun', /story|stories|fable|tale|kids|children|bedtime|lullaby|myth|anime|comic|game|meme|comedy|fun|quiz|challenge|horror|halloween|satisfying|music/i],
  ['Shops and products', /shop|store|retail|e-commerce|product|launch|sale|fashion|unbox|delivery|gift|flower/i],
  ['Lifestyle and culture', /health|beauty|fitness|gym|dent|skin|spa|yoga|sport|climb|dance|wellness|sleep|travel|tour|city|hotel|trip|place|map|route|news|tips|forecast|bulletin|warning|calendar|habit|learn|education|history|culture|craft|tet\b/i]
];
const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const oneLine = md => { const m = /##\s*1\.[^\n]*\n+([^\n]+)/.exec(md || ''); if (!m) return ''; const s = m[1].replace(/[*_`]/g, '').trim(); const cut = s.split(/(?<=[.!?])\s/)[0]; return clean(cut.length > 150 ? cut.slice(0, 147).replace(/\s\S*$/, '') + '…' : cut, 150); };
// the style's own colours, for the card shown until its preview is rendered: the first few hex codes of its palette
const colours = md => { const part = (/##\s*4\.[\s\S]*?(?=\n##\s*5\.|$)/.exec(md) || [md])[0], out = []; for (const m of part.matchAll(/#([0-9a-fA-F]{6})\b/g)) { const c = '#' + m[1].toUpperCase(); if (!out.includes(c)) out.push(c); if (out.length === 5) break; } return out; };
const list = JSON.parse(fs.readFileSync(path.join(src, 'templates', 'catalog.json'), 'utf8')), cat = [];
fs.rmSync(path.join(out, 'guidance'), { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'guidance'), { recursive: true });
for (const x of list) {
  if (!/^\d{3}$/.test(x.id)) continue;
  const en = path.join(src, 'templates', 'guidance-en', x.id + '.md'), vi = path.join(src, 'templates', 'guidance', x.id + '.md'), file = fs.existsSync(en) ? en : vi;
  if (!fs.existsSync(file)) continue;
  const md = fs.readFileSync(file, 'utf8'); fs.writeFileSync(path.join(out, 'guidance', x.id + '.md'), md);
  const text = [x.genre_en, x.blurb_en, x.name_en].join(' '), found = TOPICS.filter(([, re]) => re.test(text)).map(t => t[0]).slice(0, 2), topics = found.length ? found : [x.category === 'viet-nam' ? 'Lifestyle and culture' : x.category === 'ads' ? 'Shops and products' : 'Stories and fun'];
  cat.push({ id: 'reel-' + x.id, n: x.id, name: clean(x.name_en || x.name, 60), blurb: clean(x.blurb_en, 170) || (file === en ? oneLine(md) : ''), group: GROUPS[x.category] || 'Mixed media', genre: clean(x.genre_en, 80), topics, technique: x.technique || [], difficulty: +x.difficulty || 3, narration: x.narration !== false, english: file === en, colours: colours(md) });
}
fs.writeFileSync(path.join(out, 'catalog.json'), JSON.stringify(cat));
fs.copyFileSync(path.join(src, 'engine', 'runtime', 'scene.js'), path.join(out, 'engine', 'scene.js'));
fs.copyFileSync(path.join(src, 'LICENSE'), path.join(out, 'LICENSE-lumreels.txt'));
console.log(cat.length + ' styles', JSON.stringify(cat.reduce((a, c) => (a[c.group] = (a[c.group] || 0) + 1, a), {})), 'no blurb:', cat.filter(c => !c.blurb).length, 'no topic:', cat.filter(c => !c.topics.length).length);
