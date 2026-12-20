'use strict';
// Builds the parts of src/knowledge that come from other repositories, so they can be made again:
//   node tools/build_knowledge.cjs <folder with the clones, each named owner_repo>
// - playbooks/presets.json: the 70 video-type presets of Viprasol-Tech/claude-video-editing-skills (MIT), without their
//   skin names (their own looks) and with a neutral description.
// - licences/<owner_repo>.txt: the licence of every repository the knowledge files adapt (they name their sources).
// The craft files themselves (DIRECTOR.md, craft/*.md, checks.md) are written for Video Catter in our own words.
const fs = require('node:fs'), path = require('node:path');
const src = process.argv[2]; if (!src || !fs.existsSync(src)) { console.error('Give the folder with the clones.'); process.exit(2); }
const out = path.join(__dirname, '..', 'src', 'knowledge');
const USED = ['Viprasol-Tech_claude-video-editing-skills', 'kangarooking_director-skills', 'codepawl_creator-generalist', 'blotato_contentskills',
  'doorlessai_stickman-video-director', 'jtydhr88_screenwriting-skills', 'alchaincyf_huashu-art-motion', 'eternityspring_reelbench-skills',
  'Neelshah1810_Claude-Video-Skills', 'iart-ai_motion-skills', 'actionow-ai_vvv', 'wish-motion_skills', 'leodavincs_kalem',
  'maobao-ai_banana3-25d-parallax', 'doorlessai_explainer-video', 'kyleherbel_Longplay', 'kurbaitaev_ghost-editor', 'heygen-com_skills',
  'zhenbai123_GPT-code-video-skills', 'nexu-io_openmotion'];
// 1. presets
const G = JSON.parse(fs.readFileSync(path.join(src, 'Viprasol-Tech_claude-video-editing-skills', 'plugins', 'video-studio', 'skills', 'video-studio-core', 'scripts', 'genres.json'), 'utf8'));
const presets = {};
// a preset describes a kind of video, never a person or brand: names in its text are taken out
const NAMES = /\bMrBeast[- ]memo\s*|\bMrBeast\b\s*/g, clean = v => typeof v === 'string' ? v.replace(NAMES, '').replace(/\(\s*structure/, '(structure') : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v;
for (const [id, g] of Object.entries(G.genres)) { const { styles, ...rest } = g; presets[id] = clean(rest); }
const doc = {
  _about: 'Presets per kind of video: shape, length, cutting, pacing, captions, music, sound, hook, structure, loudness, safe zone and checks. Working conventions, not laws: the person\'s rules and request win. Adapted from Viprasol-Tech/claude-video-editing-skills (MIT).',
  _fields: G._fields, presets
};
fs.mkdirSync(path.join(out, 'playbooks'), { recursive: true });
fs.writeFileSync(path.join(out, 'playbooks', 'presets.json'), JSON.stringify(doc, null, 1) + '\n');
// 2. licences
fs.mkdirSync(path.join(out, 'licences'), { recursive: true });
let n = 0;
for (const r of USED) { const f = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map(x => path.join(src, r, x)).concat(path.join(__dirname, '..', 'src', 'reels', 'licences', r + '.txt')).concat(path.join(out, 'licences', r + '.txt')).find(x => fs.existsSync(x)); if (!f) { console.error('no licence file for ' + r); continue; } if (path.resolve(f) !== path.resolve(path.join(out, 'licences', r + '.txt'))) fs.copyFileSync(f, path.join(out, 'licences', r + '.txt')); n++; }
console.log(Object.keys(presets).length + ' presets, ' + n + ' licences');
