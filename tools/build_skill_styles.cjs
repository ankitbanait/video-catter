'use strict';
// Adds Motion graphics styles made from MIT agent skills (written guides for an AI that animates in code), and the
// craft rules every written scene follows. Run after build_motion_library.cjs:
//   node tools/build_skill_styles.cjs /path/to/folder-with-the-clones
// Each clone sits in a folder named owner_repo. Each style's guide is the skill's own text, with a note that the app
// renders the scene itself, so its instructions about tools, installs and exporting do not apply.
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const src = process.argv[2]; if (!src || !fs.existsSync(src)) { console.error('Give the folder with the clones.'); process.exit(2); }
const out = path.join(__dirname, '..', 'src', 'reels'), ff = process.env.FFMPEG || path.join(require('node:os').homedir(), '.local', 'bin', 'ffmpeg');
const REPOS = { iart: ['iart-ai_motion-skills', 'iart-ai/motion-skills', 'iart.ai'], barty: ['Barty-Bart_motion-graphics', 'Barty-Bart/motion-graphics', 'Bart'], charlie: ['charlie947_motion-graphics-skills', 'charlie947/motion-graphics-skills', 'Charlie Hills'], roo: ['vincentsch_explainroo', 'vincentsch/explainroo', 'Vincent Schmalbach'], line: ['JDhruv14_line-art-animation', 'JDhruv14/line-art-animation', 'JDhruv14'], lottie: ['diffusionstudio_lottie', 'diffusionstudio/lottie', 'Diffusion Studio'] };
// name | kind | blurb | topics | colours | repo | files | preview (gif or picture in the repo)
const S = [
  ['Line-art animation', 'Explainer', 'Thin ink lines on paper: people and animals that walk, run and react, with wind and a day-night sky.', ['Stories and fun', 'Lifestyle and culture'], ['#F4EFE4', '#1D1B18', '#C8462E', '#6E8FA6', '#E8B04A'], 'line', ['skills/line-art-animation/SKILL.md', 'references/style.md', 'references/motion.md', 'references/scenes.md', 'lib/gait.ts', 'lib/ink.ts'], 'media/walker.gif'],
  ['Clean product demo', 'Product demo', 'An airy light canvas, short centred lines the camera pushes into, the product shown up close as it is used.', ['Science and tech', 'Shops and products'], ['#F7F7F5', '#111111', '#3B5BDB', '#E9ECEF', '#12B886'], 'barty', ['skills/explainer-default/SKILL.md'], 'docs/explainer-default.gif#3.2#6#top'],
  ['One-shot journey', 'Explainer', 'One hero element travels through the whole story laid out as stations on one big canvas, with no cuts.', ['Science and tech', 'Money and business'], ['#0F1115', '#F3EFE4', '#FF6B3D', '#4C6EF5', '#20C997'], 'barty', ['skills/explainer-engaging/SKILL.md'], 'docs/explainer-engaging.gif#3.2#6#top'],
  ['High-energy promo', 'Promo', 'Fast beat-locked scene changes, kinetic type and one shape that carries across every transition.', ['Shops and products', 'Stories and fun'], ['#0A0A0A', '#F5F5F0', '#FF2E63', '#08D9D6', '#FFD23F'], 'barty', ['skills/explainer-high-energy/SKILL.md'], 'docs/explainer-high-energy.gif#3.2#6#top'],
  ['Animated chart', 'Explainer', 'Bars that become a line, a number that counts up, a before and after, every value exactly as given.', ['Money and business', 'Science and tech'], ['#0E1116', '#F3EFE4', '#4C6EF5', '#FFB020', '#20C997'], 'charlie', ['skills/animated-chart/SKILL.md'], null],
  ['Data story', 'Explainer', 'A set of figures turned into a moving chart: races, growth, shares and comparisons with clear labels.', ['Money and business', 'Science and tech'], ['#FFFFFF', '#1A1A1A', '#E8590C', '#1C7ED6', '#ADB5BD'], 'iart', ['skills/chart-animation/SKILL.md'], 'media/gallery/mg-population.jpg'],
  ['Animated infographic', 'Explainer', 'Icons, stats and labels revealed in sequence, each one landing on the spoken word.', ['Science and tech', 'Lifestyle and culture'], ['#FBF8F1', '#22223B', '#F25C54', '#4A4E69', '#F7B267'], 'iart', ['skills/animated-infographic/SKILL.md'], 'media/gallery/mg-kinetic.jpg'],
  ['Milestone reveal', 'Promo', 'Thousands of tiny points drift like a night sky, then gather into your real number.', ['Money and business', 'Stories and fun'], ['#05060A', '#F3EFE4', '#7C5CFF', '#00D1FF', '#FFC857'], 'charlie', ['skills/milestone-reveal/SKILL.md'], 'assets/readme/demo-milestone.gif#0#7'],
  ['Launch film', 'Product demo', 'One sentence split across scenes, product screens with slow camera moves, a proof beat and a call to action.', ['Shops and products', 'Science and tech'], ['#0B0B0F', '#F5F5F7', '#2B4BD3', '#8E8E93', '#34C759'], 'charlie', ['skills/launch-video/SKILL.md'], null],
  ['3D title sequence', 'Opener', 'A camera moves through a lit 3D scene, such as a rainy street with neon signs, then the title lands.', ['Stories and fun', 'Science and tech'], ['#07070C', '#FF2BD6', '#35E0FF', '#F3EFE4', '#FFB020'], 'charlie', ['skills/title-sequence-3d/SKILL.md'], null],
  ['Newsletter promo', 'Promo', 'A hook question, three proof frames from the edition, then the name and where to read it.', ['Lifestyle and culture', 'Money and business'], ['#FFF8EE', '#1F1F1F', '#FF5A36', '#2B4BD3', '#F2C14E'], 'charlie', ['skills/newsletter-promo/SKILL.md'], null],
  ['Torn-paper documentary', 'Explainer', 'Torn paper, halftone texture, bold condensed type and motion on twos, like a news documentary.', ['Lifestyle and culture', 'Science and tech'], ['#EDE6D6', '#121212', '#F2C230', '#D7263D', '#3D5A80'], 'charlie', ['skills/vox-explainer/SKILL.md'], null],
  ['UI motion effects', 'Product demo', 'Premium interface moves: a button that becomes a player, a search that becomes results, cards that fold open.', ['Science and tech', 'Shops and products'], ['#F5F6F8', '#111318', '#5B5BD6', '#E5E7EB', '#10B981'], 'charlie', ['skills/motion-effects/SKILL.md', 'skills/motion-effects/references/effects.md'], null],
  ['Narrated explainer', 'Explainer', 'One idea for someone new to it: a question, two or three visible steps, one number and what to remember.', ['Science and tech', 'Lifestyle and culture'], ['#FFFFFF', '#1B1B1F', '#2F80ED', '#F2994A', '#27AE60'], 'roo', ['formats/narrated-explainer/guide.md', 'formats/narrated-explainer/format.js', 'formats/narrated-explainer/scenes.js'], 'docs/media/intro-poster.jpg'],
  ['Product ad', 'Promo', 'A short ad: the problem, the product solving it on screen, and one clear offer.', ['Shops and products'], ['#111111', '#FAFAFA', '#FF4F6D', '#2B4BD3', '#FFD23F'], 'roo', ['formats/product-ad/guide.md', 'formats/product-ad/format.js', 'formats/product-ad/scenes.js'], 'docs/media/product-demo.webp'],
  ['Product launch', 'Product demo', 'What is new, shown working, with the one number that proves it and where to get it.', ['Shops and products', 'Science and tech'], ['#0D1117', '#F0F6FC', '#58A6FF', '#3FB950', '#D29922'], 'roo', ['formats/product-launch/guide.md', 'formats/product-launch/format.js', 'formats/product-launch/scenes.js'], 'docs/media/rebase-poster.jpg'],
  ['Vertical short', 'Explainer', 'A tall explainer for reels: a hook in the first second, one idea per screen and big readable words.', ['Lifestyle and culture', 'Stories and fun'], ['#121212', '#FFFFFF', '#FFB020', '#FF4F6D', '#4C6EF5'], 'roo', ['formats/vertical-short/guide.md', 'formats/vertical-short/format.js', 'formats/vertical-short/scenes.js'], 'docs/media/dns-poster.jpg'],
  ['Animated icons and stickers', 'Promo', 'Clean vector icons, stickers and small loops that pop, morph and settle, drawn as Lottie animation.', ['Shops and products', 'Stories and fun'], ['#FFFFFF', '#1E1E2E', '#FF6B6B', '#4ECDC4', '#FFE66D'], 'lottie', ['skills/text-to-lottie/SKILL.md'], 'assets/demo-1.gif']
];
const NOTE = (name, repo, who) => `> Adapted from ${repo[1]} by ${who} (MIT). This guide was written for an AI agent that builds the film with its own
> tools. In Video Catter you write ONE scene in the VideoScene format and the app renders it: ignore anything here
> about installing, files, folders, servers, Remotion, HyperFrames, GSAP, Playwright, recording, exporting or asking
> the person questions. Keep its look, its pacing and its rules about what makes the film good. Where it names a brand
> (a company, a channel, a product), use the person's own topic instead.\n\n`;
const cat = JSON.parse(fs.readFileSync(path.join(out, 'motion.json'), 'utf8')).filter(c => !c.skill);
let n = cat.length; const credits = new Set();
for (const [name, kind, blurb, topics, colours, key, files, prev] of S) {
  const repo = REPOS[key], dir = path.join(src, repo[0]); n++; const id = String(n).padStart(2, '0');
  const body = files.map(f => { const t = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\bVox[- ]style\b/gi, 'documentary-style').replace(/\bVox\b/g, 'a news documentary'); return (/\.(js|ts)$/.test(f) ? '### Reference code: ' + path.basename(f) + ' (port the ideas, do not import it)\n\n```js\n' + t + '\n```' : t); }).join('\n\n---\n\n');
  fs.writeFileSync(path.join(out, 'motion', id + '.md'), `# ${name}\n\nKind of video: ${kind}.\n\n## 1. One line\n${blurb}\n\n` + NOTE(name, repo, repo[2]) + body + '\n');
  cat.push({ id: 'motion-' + id, n: id, name, blurb, group: kind, genre: blurb, topics, technique: name === '3D title sequence' ? ['three', 'dom'] : ['dom', 'svg', 'canvas2d'], difficulty: 3, narration: true, english: true, colours, motion: true, skill: repo[1] });
  credits.add(repo[0]);
  // the card's preview: the repo's own demo (a GIF becomes a short silent loop; a picture stays a picture)
  /* a preview is 'file#start#seconds#top': start and length in the demo, and 'top' cuts off its label strip */
  if (prev) { const [file, ss = '0', len = '6', cut] = prev.split('#'), p = path.join(dir, file), base = path.join(out, 'previews', 'motion-' + id);
    if (/\.gif$/.test(file)) { execFileSync(ff, ['-nostdin', '-v', 'error', '-y', '-ss', ss, '-t', len, '-i', p, '-an', '-vf', (cut ? 'crop=iw*0.94:ih*0.76:iw*0.03:ih*0.22,' : '') + 'fps=12,scale=480:-2:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-movflags', '+faststart', base + '.mp4']); execFileSync(ff, ['-nostdin', '-v', 'error', '-y', '-ss', '1', '-i', base + '.mp4', '-frames:v', '1', '-q:v', '5', base + '.jpg']); }
    else execFileSync(ff, ['-nostdin', '-v', 'error', '-y', '-i', p, '-frames:v', '1', '-vf', 'scale=560:-2', '-q:v', '5', base + '.jpg']); }
}
fs.writeFileSync(path.join(out, 'motion.json'), JSON.stringify(cat));
// licences of the skills, and the craft rules every scene follows (iart-ai/motion-skills)
fs.mkdirSync(path.join(out, 'licences'), { recursive: true });
for (const k of credits) fs.copyFileSync(path.join(src, k, 'LICENSE'), path.join(out, 'licences', k + '.txt'));
const iart = path.join(src, REPOS.iart[0]);
const strip = t => t.replace(/^---[\s\S]*?---\s*/, '');
fs.writeFileSync(path.join(out, 'CRAFT.md'), '# Motion craft\n\n' + NOTE('', REPOS.iart, 'iart.ai') + strip(fs.readFileSync(path.join(iart, 'skills/animation-principles/SKILL.md'), 'utf8')) + '\n\n---\n\n' + strip(fs.readFileSync(path.join(iart, 'skills/motion-art-direction/SKILL.md'), 'utf8')));
fs.copyFileSync(path.join(iart, 'LICENSE'), path.join(out, 'licences', REPOS.iart[0] + '.txt'));
console.log(S.length + ' skill styles, ' + cat.length + ' motion styles in all');
