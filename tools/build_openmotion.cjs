'use strict';
// Builds what Video Catter takes from nexu-io/openmotion (Apache-2.0), from a folder of its fetched files:
//   node tools/build_openmotion.cjs <folder>     (<folder>/sk: library skills as <name>_SKILL.md; <folder>/bk: brand kits)
// 1. Visual looks -> Motion graphics styles (src/reels/sections/look-NNN.md + entries in sections.json, section
//    "Motion graphics"), rewritten into Video Catter's 8-part guide: one line, fits, ground, colours and type,
//    signature motion, beats, rules (their review), avoid.
// 2. Footage and presenter workflows -> src/knowledge/playbooks/footage/<name>.md (for the Director and assistants).
// 3. Brand looks: the 152 OpenDesign design systems in their catalogue -> src/brandlooks/ (catalog.json with colours
//    and fonts per look, and each DESIGN.md). Brand names identify style references, not endorsements.
const fs = require('node:fs'), path = require('node:path');
const src = process.argv[2]; if (!src) { console.error('Give the folder.'); process.exit(2); }
const ROOT = path.join(__dirname, '..', 'src');
const LOOKS = {
  'Opener': ['cinematic-logo', 'glitch-logo-sting', 'liquid-glass-logo', 'liquid-logo', 'magnet-particles', 'nova-intro', 'quantum-particles', 'bubble-field', 'ring-mask-reveal'],
  'Kinetic typography': ['bold-type-poster', 'echo-stack-type', 'electric-impact-type', 'giant-flip-type', 'manifesto-pop', 'neon-outline-type', 'push-in-type', 'shutter-bands', 'split-slot-type', 'smooth-wipes', 'velocity-lines', 'pop-style', 'color-pop-poster', 'sticker-bounce', 'sticker-peel', 'flat-beat'],
  'Product demo': ['ai-assistant-tour', 'adaptive-layout', 'aurora-gradient', 'card-carousel', 'cards-and-text', 'coral-title-cards', 'corner-frames', 'doc-promo', 'flat-card-explainer', 'folder-pop', 'hidden-feature-demo', 'ink-ribbon', 'isometric-card-flight', 'liquid-blob', 'one-bit-dither', 'retro-flat-scene', 'spec-sheet', 'step-by-step-tutorial', 'translucent-glass'],
  'Promo': ['flat-lay-product', 'juicy-splash-poster', 'light-shadow-product', 'mystery-box-reveal', 'premium-halo', 'relight-reveal', 'splash-float-product', 'dark-premium-poster', 'surreal-3d-poster', 'before-after', 'in-hand-product', 'retro-print-poster', 'editorial-poster'],
  'Explainer': ['archive-collage', 'chalk-blueprint', 'clay-explainer', 'editorial-explainer', 'editorial-webinar', 'felt-stop-motion', 'hand-drawn-explainer', 'paper-collage-explainer', 'paper-diorama', 'paper-map-journey', 'paper-stop-motion', 'pastel-flat-2d', 'pixel-art-explainer', 'red-pen-archive', 'storybook-myth', 'whiteboard-doodle']
};
const FOOTAGE = ['ad-script', 'bilingual-captions', 'caption-styling', 'edit-to-script', 'footage-to-handpainted', 'highlighter-notes', 'livestream-clips', 'monochrome-magazine', 'motion-graphic-placement', 'multi-clips-to-reels', 'multicam-edit', 'orange-unfiltered', 'runway-rebel', 'shortlist-shorts', 'talking-head-recreation', 'wireframe-style', 'whiteboard-marker', 'time-freeze', 'storyboard-to-motion', 'shot-breakdown', 'website-launch', 'content-cover', 'article-illustrations'];
const FONTS = ['Anton', 'Archivo Black', 'Baloo 2', 'Bangers', 'Bebas Neue', 'Caveat', 'DM Mono', 'DM Sans', 'DM Serif Display', 'Montserrat', 'Oswald', 'Permanent Marker', 'Poppins', 'Space Grotesk', 'Abril Fatface', 'Alfa Slab One', 'Archivo', 'Barlow Condensed', 'Big Shoulders Display', 'Black Ops One', 'Bricolage Grotesque', 'Bungee', 'Chewy', 'Cormorant Garamond', 'Dancing Script', 'Figtree', 'Fraunces', 'Fredoka', 'Hind', 'Instrument Sans', 'Instrument Serif', 'Inter', 'Kalam', 'Kanit', 'League Spartan', 'Lexend', 'Lilita One', 'Lobster', 'Luckiest Guy', 'Manrope', 'Monoton', 'Mukta', 'Nunito', 'Orbitron', 'Outfit', 'Pacifico', 'Patrick Hand', 'Playfair Display', 'Plus Jakarta Sans', 'Press Start 2P', 'Raleway', 'Righteous', 'Rock Salt', 'Rozha One', 'Rubik Mono One', 'Rubik', 'Russo One', 'Satisfy', 'Shadows Into Light', 'Silkscreen', 'Sora', 'Space Mono', 'Syne', 'Teko', 'Tiro Devanagari Hindi', 'Titan One', 'Unbounded', 'Urbanist', 'VT323', 'Work Sans', 'Yatra One'];
const TOPICS = [['Money and business', /saas|finance|payment|bank|pricing|business|founder|growth|logistic|workflow|dashboard|offer|sale/i], ['Science and tech', /tech|ai\b|software|api|developer|app|gadget|hardware|science|data|cloud|code/i], ['Food and drink', /food|drink|beverage|juice|snack|sauce|coffee|tea|café|cafe/i], ['Shops and products', /product|launch|shop|brand|beauty|skincare|fashion|gift|drop/i], ['Stories and fun', /story|fable|myth|history|kids|children|game|fun|playful/i], ['Lifestyle and culture', /lifestyle|travel|wellness|culture|seasonal|event|music/i]];
const sect = (md, h) => { const m = new RegExp('\\n## ' + h + '[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)').exec(md); return m ? m[1].trim() : ''; };
const tidy = s => s.replace(/\u2014/g, ',').replace(/\s*\u2013\s*/g, ' to ').replace(/`/g, '').replace(/OpenMotion\s*[\u00b7-]\s*/g, '').trim();
const rows = t => t.split('\n').filter(l => /^\|/.test(l) && !/^\|\s*-/.test(l) && !/^\|\s*Element/i.test(l)).map(l => l.split('|').slice(1, -1).map(c => c.trim())).filter(r => r.length >= 2);
function fontsFor(type, name) {
  const found = FONTS.filter(f => new RegExp('\\b' + f.replace(/ /g, '\\s') + '\\b', 'i').test(type));
  if (found.length) return found.slice(0, 2);
  const t = (type + ' ' + name).toLowerCase();
  return /mono|terminal|code/.test(t) ? ['Space Mono', 'Inter'] : /pixel|8-bit|retro game/.test(t) ? ['Press Start 2P', 'VT323'] : /serif|editorial|magazine|book|myth|archive/.test(t) ? ['Fraunces', 'DM Sans'] : /round|soft|friendly|clay|felt|playful/.test(t) ? ['Fredoka', 'Nunito'] : /hand|marker|chalk|doodle/.test(t) ? ['Caveat', 'Patrick Hand'] : /condensed|impact|bold|poster|heavy|block/.test(t) ? ['Anton', 'Inter'] : ['Space Grotesk', 'DM Sans'];
}
const out = [], playbooks = [], problems = [];
let n = 0;
const credit = name => 'Adapted from nexu-io/openmotion, library skill openmotion-' + name + ' (Apache-2.0).';
for (const [group, names] of Object.entries(LOOKS)) for (const name of names) {
  const f = path.join(src, 'sk', 'openmotion-' + name + '_SKILL.md'); if (!fs.existsSync(f)) { problems.push(name + ': missing'); continue; }
  const md = '\n' + fs.readFileSync(f, 'utf8');
  const title = (/^# OpenMotion\s*[\u00b7-]\s*(.+)$/m.exec(md) || [])[1]?.trim() || name;
  const desc = tidy(((/description:\s*>-\s*\n\s*([\s\S]*?)\n---/.exec(md) || [])[1] || '').replace(/\s+/g, ' ').replace(/^OpenMotion\s*[\u2014-]\s*/, ''));
  const use = tidy((/\*\*Use for:\*\*\s*(.+)/.exec(md) || [])[1] || desc);
  const look = rows(sect(md, 'Look')), lookMap = Object.fromEntries(look.map(r => [r[0].toLowerCase(), tidy(r[1])]));
  const palette = Object.entries(lookMap).find(([k]) => /palette|colou?r/.test(k))?.[1] || '', type = Object.entries(lookMap).find(([k]) => /type|typography|font/.test(k))?.[1] || '';
  /* colours: the palette row when there is one, else every colour named in the look table */
  let hexes = [...new Set(((palette || look.map(r => r[1]).join(' ')).match(/#[0-9A-Fa-f]{6}\b/g) || []).map(x => x.toUpperCase()))].slice(0, 5);
  const ground = look.filter(r => !/palette|colou?r|type|typography|font/i.test(r[0])).map(r => '- ' + r[0] + ': ' + tidy(r[1])).join('\n');
  const motion = tidy(sect(md, 'Motion')), avoid = tidy(sect(md, 'Avoid')), review = tidy(sect(md, 'Review'));
  /* a look that names no colours gets a neutral palette for its kind; its own colour notes still apply */
  const DEF = { 'Opener': ['#050505', '#F5F5F5', '#FF3B5C', '#38E1FF'], 'Kinetic typography': ['#111111', '#FFFFFF', '#FF5A1F', '#FFD23F'], 'Product demo': ['#F6F7FB', '#14161F', '#3D5AFE', '#22C55E'], 'Promo': ['#101010', '#FAF7F2', '#E63946', '#F4C542'], 'Explainer': ['#FBF8F1', '#1C1C1C', '#E4572E', '#2E86AB'] };
  if (hexes.length < 2) hexes.splice(0, hexes.length, ...DEF[group]);
  if (!motion) { problems.push(name + ': no motion'); continue; }
  const fonts = fontsFor(type, name), id = 'look-' + String(++n).padStart(3, '0');
  const guide = `# ${title}\n\nKind of video: ${group}.\n\n## 1. One line\n${desc}\n\n## 2. Fits which content\n${use}\n\n## 3. Ground\n${ground || 'A clean ground that suits the palette below, drawn in code.'}\n\n## 4. Colours and type\nPalette to start from (vary it to suit the topic, keep the contrast): ${hexes.join(', ')}.\n${palette ? 'Palette notes: ' + palette + '\n' : ''}${type ? 'Typography: ' + type + '\n' : ''}Fonts to use: ${fonts.map(x => '"' + x + '"').join(', ')}.\n\n## 5. Signature motion\n${motion}\n\n## 6. Beats\nThe first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.\n\n## 7. Rules\n${review.split(/(?<=[.;])\s+/).filter(x => x.length > 3).map(x => '- ' + x.replace(/;$/, '.')).join('\n')}\n\n## 8. Avoid\n${avoid}\n\n${credit(name)}\n`;
  fs.writeFileSync(path.join(ROOT, 'reels', 'sections', id + '.md'), guide);
  const topics = TOPICS.filter(([, re]) => re.test(use + ' ' + desc)).map(([t]) => t).slice(0, 2);
  out.push({ id, n: id.split('-')[1], name: title.slice(0, 60), blurb: desc.slice(0, 160), group, genre: use.slice(0, 200), topics: topics.length ? topics : ['Shops and products'], technique: /3d|three|isometric|depth|glass/i.test(md) ? ['dom', 'svg', 'canvas2d', 'three'] : ['dom', 'svg', 'canvas2d'], difficulty: 2, narration: true, english: true, colours: hexes, section: 'Motion graphics', skill: 'nexu-io/openmotion', licence: 'Apache-2.0' });
}
// footage playbooks
fs.mkdirSync(path.join(ROOT, 'knowledge', 'playbooks', 'footage'), { recursive: true });
for (const name of FOOTAGE) {
  const f = path.join(src, 'sk', 'openmotion-' + name + '_SKILL.md'); if (!fs.existsSync(f)) { problems.push(name + ': missing'); continue; }
  let md = fs.readFileSync(f, 'utf8').replace(/^---[\s\S]*?---\s*/, '');
  md = md.split('\n').filter(l => !/openmotion_|OpenMotion production Skill|registers no MCP|library Skill adds|^\*\*Status:\*\*/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n');
  md = tidy(md).replace(/^# OpenMotion\s*[\u00b7-]?\s*/m, '# ').replace(/\n## Provenance[\s\S]*$/, '').trim();
  fs.writeFileSync(path.join(ROOT, 'knowledge', 'playbooks', 'footage', name + '.md'), md + '\n\n' + credit(name) + '\n');
  playbooks.push(name);
}
// keep the sections already there (explainers, art, music) and replace the looks
const sp = path.join(ROOT, 'reels', 'sections.json'), have = JSON.parse(fs.readFileSync(sp, 'utf8')).filter(x => !/^look-/.test(x.id));
fs.writeFileSync(sp, JSON.stringify([...have, ...out]));
// brand looks
const bk = path.join(src, 'bk'), cat = JSON.parse(fs.readFileSync(path.join(src, 'bk-catalog.json'), 'utf8')), dst = path.join(ROOT, 'brandlooks');
fs.mkdirSync(path.join(dst, 'design'), { recursive: true });
const looks = [];
for (const e of cat.entries) {
  const d = path.join(bk, e.id + '.DESIGN.md'); if (!fs.existsSync(d) || fs.statSync(d).size < 200) { problems.push('brand ' + e.id + ': no DESIGN.md'); continue; }
  fs.copyFileSync(d, path.join(dst, 'design', e.id + '.md'));
  const st = e.sample?.style || {}, font = v => { const fam = String(v || '').split(',')[0].replace(/["']/g, '').trim(); return FONTS.find(x => x.toLowerCase() === fam.toLowerCase()) || ''; };
  looks.push({ id: e.id, name: e.name, category: e.category, appearance: e.appearance || '', description: String(e.description || '').slice(0, 200), colours: (e.sample?.colors || []).filter(x => /^#[0-9a-f]{6}$/i.test(x)).slice(0, 8), roles: { background: st.background, text: st.foreground, primary: st.primary, surface: st.surface }, fonts: { heading: font(st.headingFont), body: font(st.bodyFont), headingStack: String(st.headingFont || '').slice(0, 80), bodyStack: String(st.bodyFont || '').slice(0, 80) }, radius: st.radius || '', source: e.sourceUrl });
}
fs.writeFileSync(path.join(dst, 'catalog.json'), JSON.stringify({ source: 'nexu-io/openmotion library/brand-kits (OpenDesign revision ' + (cat.revision || '') + ')', note: 'Brand names identify style references and do not imply endorsement.', looks }));
for (const f of ['NOTICE.md', 'OPENDESIGN-LICENSE.txt', 'THIRD-PARTY-NOTICES.txt']) if (fs.existsSync(path.join(bk, f))) fs.copyFileSync(path.join(bk, f), path.join(dst, f));
console.log(out.length + ' looks, ' + playbooks.length + ' playbooks, ' + looks.length + ' brand looks'); for (const p of problems) console.log('  ' + p);
