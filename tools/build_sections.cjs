'use strict';
// 0.20 (phase 5): joins the style lists of the sections Explainers, Art and drawing, and Music videos into
// src/reels/sections.json, after checking each entry and its guide (src/reels/sections/<id>.md):
//   node tools/build_sections.cjs <folder with explainers.json, art.json, music.json>
const fs = require('node:fs'), path = require('node:path');
const src = process.argv[2]; if (!src) { console.error('Give the folder with the lists.'); process.exit(2); }
const out = path.join(__dirname, '..', 'src', 'reels');
const SECTIONS = { explainer: 'Explainers', art: 'Art and drawing', music: 'Music videos' };
const TOPICS = ['Food and drink', 'Lifestyle and culture', 'Money and business', 'Science and tech', 'Shops and products', 'Stories and fun'];
// names a style must never carry (channels, brands, studios, living or recent artists)
const BANNED = /kurzgesagt|\bvox\b|apple|iphone|macbook|ghibli|pixar|disney|marvel|netflix|matisse|picasso|kusama|\bharing\b|dal[ií]\b|hopper|chagall|warhol|banksy|mrbeast|tiktok|instagram|youtube|github|product hunt|minecraft|roblox|nintendo|mario/i;
const all = [], problems = [];
for (const f of ['explainers.json', 'art.json', 'music.json']) {
  const list = JSON.parse(fs.readFileSync(path.join(src, f), 'utf8'));
  for (const c of list) {
    const pre = String(c.id).split('-')[0], guide = path.join(out, 'sections', c.id + '.md');
    if (!/^(explainer|art|music)-\d{2}$/.test(c.id) || SECTIONS[pre] !== c.section) { problems.push(c.id + ': id or section'); continue; }
    if (!fs.existsSync(guide)) { problems.push(c.id + ': no guide'); continue; }
    const text = fs.readFileSync(guide, 'utf8');
    if (BANNED.test(c.name + ' ' + c.blurb + ' ' + c.genre + ' ' + text)) { problems.push(c.id + ': names a brand, channel or artist (' + (c.name + ' ' + c.blurb + ' ' + c.genre + ' ' + text).match(BANNED)[0] + ')'); continue; }
    if (/\u2014/.test(text)) problems.push(c.id + ': em dash in the guide (fixed)');
    fs.writeFileSync(guide, text.replace(/\s*\u2014\s*/g, ', '));
    all.push({ id: c.id, n: c.id.split('-')[1], name: String(c.name).slice(0, 60), blurb: String(c.blurb).slice(0, 160), group: c.group, genre: String(c.genre || c.blurb).slice(0, 200),
      topics: (c.topics || []).filter(t => TOPICS.includes(t)).slice(0, 2), technique: (c.technique || ['dom', 'svg', 'canvas2d']).filter(t => ['dom', 'svg', 'canvas2d', 'three'].includes(t)),
      difficulty: Math.max(1, Math.min(3, +c.difficulty || 2)), narration: c.section !== 'Music videos', english: true, colours: (c.colours || []).filter(x => /^#[0-9a-f]{6}$/i.test(x)).slice(0, 5), section: c.section, ...(c.skill ? { skill: c.skill } : {}) });
  }
}
/* the OpenMotion looks (tools/build_openmotion.cjs) stay */
const kept = (() => { try { return JSON.parse(fs.readFileSync(path.join(out, 'sections.json'), 'utf8')).filter(x => /^(look|ui)-/.test(x.id)); } catch { return []; } })();
fs.writeFileSync(path.join(out, 'sections.json'), JSON.stringify([...all, ...kept]));
console.log(all.length + ' styles in sections.json'); for (const p of problems) console.log('  ' + p);
