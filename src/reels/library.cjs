'use strict';
// 0.20: the Animated reels library. 163 written styles from LumReels (MIT, see LICENSE-lumreels.txt): each is a text
// description of a look (palette, type, layout, timing, motion). There is no film engine per style: the person's AI or
// assistant writes one scene for the film from that description, and engine/reel.html plays it for the Styles renderer
// in its locked window. To the rest of the app each style looks like an installed pack that ships with the app.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path');
const ID = /^(reel-\d{3}|motion-\d{2}|explainer-\d{2}|art-\d{2}|music-\d{2})$/, VERSION = '1.0.0';
const LANGS = { en: 'English', hinglish: 'Hinglish (Hindi written in Latin letters, with the usual English words mixed in)', hi: 'Hindi, written in Devanagari' };

function createReelsLibrary({ dir = __dirname } = {}) {
  let cat = null;
  /* animated reels (LumReels) and motion graphics (adapted from Bang Motion, MIT, see LICENSE-bang-motion.txt) */
  const readList = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return []; } };
  /* 0.20 (phase 5): the sections Explainers, Art and drawing, and Music videos (sections.json, guides in sections/) */
  const catalog = () => cat ??= [...readList('catalog.json'), ...readList('motion.json'), ...readList('sections.json')];
  const kindOf = c => c.section || (c.motion ? 'Motion graphics' : 'Animated reels');
  const SECTION_SIZES = { 'Explainers': { lengths: [30, 60, 90, 120, 180], shapes: ['16:9', '9:16', '1:1'], shape: '16:9', length: 60 }, 'Art and drawing': { lengths: [15, 30, 45, 60, 90], shapes: ['9:16', '16:9', '1:1'], shape: '9:16', length: 30 }, 'Music videos': { lengths: [15, 30, 45, 60, 90, 120], shapes: ['9:16', '16:9', '1:1'], shape: '9:16', length: 30 } };
  const sizes = c => c.section && SECTION_SIZES[c.section] ? SECTION_SIZES[c.section] : c.motion ? { lengths: [10, 20, 30, 45], shapes: ['16:9', '9:16', '1:1'], shape: '16:9', length: 20 } : { lengths: [15, 30, 45, 60], shapes: ['9:16', '16:9', '1:1'], shape: '9:16', length: 30 };
  const entry = id => catalog().find(c => c.id === id) || null;
  function style(c) {
    return {
      format: 1, id: c.id, name: c.name, version: VERSION, category: kindOf(c), group: c.group, topics: c.topics, genre: c.genre,
      summary: c.blurb, short: c.blurb, goodFor: c.topics, notFor: [], lengths: sizes(c).lengths, shapes: sizes(c).shapes, looks: [],
      questions: { topic: '', script: '', length: sizes(c).length, shape: sizes(c).shape, narration: c.section === 'Music videos' ? 'none' : 'mac', voice: '', captions: c.section !== 'Music videos', language: 'en', ai: 'assistant' }, needsMusic: c.section === 'Music videos',
      limits: { shots: [2, 16], word: 22, headline: 48, line: 220, imagesPerShot: 0 }, layouts: [], icons: [],
      engine: { page: 'reel.html', fps: 30 }, scene: true, technique: c.technique, difficulty: c.difficulty, builtin: true,
      credits: [c.skill ? { what: 'Style guide', who: c.skill, licence: 'MIT', url: 'https://github.com/' + c.skill } : c.section ? { what: 'Style guide', who: 'Written for Video Catter', licence: '', url: '' } : c.motion ? { what: 'Style direction and motion rules', who: 'Bang Motion (Bang Tutorial)', licence: 'MIT', url: 'https://github.com/bangtutorial/bang-motion' } : { what: 'Style description', who: 'LumReels (Lumtek)', licence: 'MIT', url: 'https://github.com/lumtekvn/lumreels' }]
    };
  }
  const guidance = async id => { const c = entry(id); if (!c) throw Error('Unknown style.'); if (c.section) return (c.section === 'Explainers' ? (await fsp.readFile(path.join(dir, 'MOTION-LAWS.md'), 'utf8')) + '\n\n' : '') + (await fsp.readFile(path.join(dir, 'sections', c.id + '.md'), 'utf8')); return c.motion ? (await fsp.readFile(path.join(dir, 'MOTION-LAWS.md'), 'utf8')) + '\n\n' + (await fsp.readFile(path.join(dir, 'motion', c.n + '.md'), 'utf8')) : fsp.readFile(path.join(dir, 'guidance', c.n + '.md'), 'utf8'); };
  // What the planner (assistant or API model) reads: how to write the storyboard for this style.
  async function instructions(id) {
    const c = entry(id); if (!c) throw Error('Unknown style.');
    return `# ${c.name} (${c.motion ? 'motion graphics' : 'animated reel'})

${c.blurb}

You are writing the storyboard of a short animated film in this style. The film itself is drawn later from your
storyboard, as one continuous animated scene, so every frame of the storyboard is a beat of that scene.

## The plan

Read the job first (its answers hold the topic or script, the length in seconds and the language). Then write the
plan with \`save_plan\`:

\`\`\`json
{ "title": "Why sunsets are orange",
  "shots": [
    { "line": "Sunlight looks white, but it is every colour mixed together.", "word": "EVERY COLOUR",
      "headline": "White light is a mix", "visual": "A white beam splits into seven coloured bands." },
    { "line": "At noon, the short blue waves bounce around the sky.", "word": "BLUE", "visual": "Blue dots scatter across the frame." }
  ] }
\`\`\`

Per shot (a beat):
- \`line\` (required): what the narrator says in this beat, word for word. One idea, one or two short sentences.
  All lines together are the script. If the person gave a script, keep their words and only split them into beats.
- \`word\` (required): the 1 to 3 words shown big in this beat, at most 22 letters, taken from the line.
- \`headline\` (optional): at most 48 characters, a fact, number or label that supports the word.
- \`visual\` (required): one sentence, at most 200 characters, saying what this beat shows in this style. Use
  the style's own elements from the description below (its cards, charts, characters, materials), not a new idea.

Rules:
- One beat for about every 4 seconds of film: 15 s is 4 beats, 30 s is 7 or 8, 60 s is about 14. A narrator
  says about 2.6 words a second, so the lines together must fit the length.
- The first beat is the hook of this style. The last beat is its pay-off or closing card.
- Fill the style's "content slots" from the person's topic: numbers must be real or computed, never invented facts.
- Language: write every \`line\`, \`word\` and \`headline\` in the job's language (answers.language: en = ${LANGS.en};
  hinglish = ${LANGS.hinglish}; hi = ${LANGS.hi}). Write \`visual\` in English.
- Never copy brand names, channel names, handles, slogans or prices from the style description's examples.
- No pictures are added to these films: do not call add_generated_image.

## The style description

${await guidance(id)}
`;
  }
  // What the scene writer reads: the authoring rules, the style description and the locked storyboard with its timing.
  async function scenePrompt(id, film) {
    const c = entry(id); if (!c) throw Error('Unknown style.');
    /* the scene rules, then the motion craft every film follows (adapted from iart-ai/motion-skills, MIT) */
    const rules = (await fsp.readFile(path.join(dir, 'AUTHORING.md'), 'utf8')) + '\n\n' + (await fsp.readFile(path.join(dir, 'CRAFT.md'), 'utf8').catch(() => ''));
    const beats = film.beats.map(b => ({ id: b.id, start: b.start, end: b.end, line: b.line, word: b.word, headline: b.headline || '', visual: b.visual || '' }));
    return `${rules}\n\n# Style: ${c.name}\n\n${await guidance(id)}\n\n# This film\n\nTitle: ${film.title}\nLanguage: ${LANGS[film.language] || LANGS.en} (D.language = "${film.language}")\nTechnique: ${(c.technique || []).join(', ')}${(c.technique || []).includes('three') ? ' (3D: use Three.js as described under "3D")' : ''}.\nFrame: ${film.width} x ${film.height}, ${film.duration.toFixed(2)} seconds, ${film.fps} fps. Captions drawn for you: ${film.captions ? 'yes' : 'no'}.\nThe beats, exactly as they will be in VideoScene.data.beats (each also has "words" with the time of every spoken word):\n${JSON.stringify(beats, null, 1)}\n\nWrite the scene now. Return only the scene.`;
  }
  return {
    is: id => ID.test(String(id)) && !!entry(id),
    list: () => catalog().map(c => ({ id: c.id, name: c.name, summary: c.blurb, short: c.blurb, category: kindOf(c), group: c.group, topics: c.topics, genre: c.genre, technique: c.technique, difficulty: c.difficulty, colours: c.colours || [], preview: fs.existsSync(path.join(dir, 'previews', c.id + '.mp4')) ? 'reels/previews/' + c.id + '.mp4' : null, thumb: fs.existsSync(path.join(dir, 'previews', c.id + '.jpg')) ? 'reels/previews/' + c.id + '.jpg' : null, lengths: sizes(c).lengths, shapes: sizes(c).shapes, looks: [], goodFor: c.topics, version: VERSION, scene: true, builtin: true, questions: style(c).questions , needsMusic: c.section === 'Music videos'})),
    get: id => { const c = entry(id); return c ? { version: VERSION, dir: path.join(dir, 'engine'), style: style(c), builtin: true } : null; },
    instructions, scenePrompt, LANGS
  };
}
// The scene as the model returned it: fences and chatter removed, checked for what the locked page must not load.
function cleanScene(text) {
  let s = String(text || '').trim();
  const fence = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(s); if (fence && /VideoScene\.define/.test(fence[1])) s = fence[1].trim();
  const a = s.search(/<(style|div|svg|canvas|script)\b/i); if (a > 0) s = s.slice(a);
  const z = s.lastIndexOf('</script>'); if (z > 0) s = s.slice(0, z + 9);
  if (!/VideoScene\.define\s*\(/.test(s)) throw Error('The scene has no VideoScene.define({ render(t) }).');
  if (!/id=["']root["']/.test(s)) throw Error('The scene has no <div id="root">.');
  if (s.length > 400000) throw Error('The scene is too large.');
  const bad = /(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\/|\bfetch\s*\(|XMLHttpRequest|WebSocket|\bimport\s*\(|<script[^>]+\bsrc=|@import|navigator\.sendBeacon|\beval\s*\(|new\s+Function\s*\(/i.exec(s);
  if (bad) throw Error('The scene must not load anything or build code at run time (found "' + bad[0].slice(0, 40) + '").');
  /* 0.20: the one import a scene may have is the Three.js that ships beside the scene page */
  for (const m of s.matchAll(/\bimport\s+(?:[\w*{}\s,$]+\s+from\s+)?["']([^"']+)["']/g)) if (m[1] !== './vendor/three.module.js') throw Error('The scene may import only \'./vendor/three.module.js\' (found "' + m[1].slice(0, 60) + '").');
  if (/THREE\.Clock|setAnimationLoop\s*\(/.test(s)) throw Error('The scene must not use THREE.Clock or setAnimationLoop: every frame comes from t.');
  const clock = /Math\.random\s*\(|Date\.now\s*\(|new\s+Date\s*\(|performance\.now\s*\(|requestAnimationFrame\s*\(|setInterval\s*\(/.exec(s);
  if (clock) throw Error('The scene must be a pure function of t (found "' + clock[0] + '"). Use VideoScene.rng(seed) in setup().');
  return s;
}
module.exports = { createReelsLibrary, cleanScene, ID };
