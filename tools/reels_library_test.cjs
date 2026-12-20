'use strict';
// 0.20: the Animated reels and Motion graphics library (src/reels) and the check on a written scene.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { createReelsLibrary, cleanScene } = require('../src/reels/library.cjs');
(async () => {
  const L = createReelsLibrary(), list = L.list(); let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
  ok(list.filter(x => x.category === 'Animated reels').length === 163, '163 animated reels');
  ok(list.filter(x => x.category === 'Motion graphics').length === 115 && list.filter(x => /^look-/.test(x.id)).length === 73 && list.filter(x => /^ui-/.test(x.id)).length === 6, '115 motion graphics styles: 73 from OpenMotion, 6 premium interface styles');
  for (const id of ['ui-01', 'ui-06', 'motion-31', 'look-044']) ok(/Premium interface motion/.test(await L.instructions(id)) && /## 5\. Signature motion|Signature motion|motion/i.test(await L.instructions(id)), id + ' gets the interface craft');
  ok(!/Premium interface motion/.test(await L.instructions('look-010')), 'type styles without an interface do not');
  { global.window = {}; delete require.cache[require.resolve('../src/reels/engine/scene.js')]; require('../src/reels/engine/scene.js'); const sp = window.VideoScene.spring; ok(sp(0) === 0 && Math.abs(sp(0.6, 0.05) - 1.05) < 1e-9 && sp(1) === 1 && Math.abs(sp(0.85, 0.05) - sp(0.8500001, 0.05)) < 1e-4, 'VideoScene.spring overshoots once and rests'); delete global.window; }
  for (const x of list.filter(y => /^look-/.test(y.id))) ok(/## 5\. Signature motion/.test(await L.instructions(x.id)) && /Apache-2\.0/.test(await L.instructions(x.id)), x.id + ' has its guide and credit');
  // 0.20 (phase 5): the new sections, with a guide for every style and the right sizes
  ok(list.filter(x => x.category === 'Explainers').length === 23 && list.filter(x => x.category === 'Art and drawing').length === 21 && list.filter(x => x.category === 'Music videos').length === 13, 'Explainers 23, Art and drawing 21, Music videos 13');
  for (const x of list.filter(y => /^(explainer|art|music)-/.test(y.id))) ok(/## 5\. Signature motion/.test(await L.instructions(x.id)), x.id + ' has its guide');
  ok(L.get('explainer-01').style.questions.shape === '16:9' && L.get('explainer-01').style.lengths.includes(180), 'explainers are wide and run up to 3 minutes');
  ok(L.get('music-01').style.needsMusic && L.get('music-01').style.questions.narration === 'none' && !L.get('art-01').style.needsMusic, 'a music video needs a song and has no narration by default');
  ok(/data\.music|`music` is/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'reels', 'AUTHORING.md'), 'utf8')), 'scenes are told how to use the song\'s beats');
  ok(L.is('motion-19') && /Line-art/.test(L.get('motion-19').style.name) && /MIT/.test(await L.instructions('motion-19')), 'skill styles are in the library with their source');
  ok(/Three pillars/.test(await L.scenePrompt('motion-19', { title: 'T', language: 'en', width: 1920, height: 1080, duration: 8, fps: 30, captions: false, beats: [] })), 'every scene gets the motion craft rules');
  for (const f of ['vendor/d3.min.js', 'vendor/matter.min.js', 'vendor/lottie.min.js', 'vendor/lucide.min.js']) ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'reels', 'engine', 'reel.html'), 'utf8').includes(f), f + ' is on the scene page');
  ok(!fs.existsSync(path.join(__dirname, '..', 'src', 'reels', 'engine', 'vendor', 'gsap.min.js')), 'GSAP is not shipped (its licence forbids no-code animation tools)');
  ok(list.every(x => x.name && x.summary && x.group && /^[\x20-\x7E\u00C0-\u024F\u1E00-\u1EFF\u2010-\u2026…]+$/.test(x.name)), 'every style has a name, a line and a group');
  ok(new Set(list.map(x => x.id)).size === list.length, 'ids are unique');
  ok(L.is('reel-009') && L.is('motion-01') && !L.is('paper-collage') && !L.is('reel-999') && !L.is('../x'), 'only library ids are accepted');
  const p = L.get('reel-009'); ok(p.style.scene && p.style.engine.page === 'reel.html' && fs.existsSync(path.join(p.dir, 'reel.html')) && fs.existsSync(path.join(p.dir, 'scene.js')), 'a style is a pack with the scene page');
  ok(L.get('motion-05').style.questions.shape === '16:9' && p.style.questions.shape === '9:16', 'motion graphics start wide, reels start tall');
  const ins = await L.instructions('reel-009'); ok(/save_plan/.test(ins) && /"visual"/.test(ins) && /answers\.language/.test(ins) && /Content slots/.test(ins), 'the planner reads the plan format, the language rule and the style');
  ok(/not a slide deck/.test(await L.instructions('motion-02')), 'motion graphics carry the video-not-slides rules');
  const sp = await L.scenePrompt('reel-009', { title: 'T', language: 'hi', width: 1080, height: 1920, duration: 12, fps: 30, captions: true, beats: [{ id: 'a', start: 0, end: 4, line: 'x', word: 'X' }] });
  ok(/VideoScene\.define/.test(sp) && /Devanagari/.test(sp) && /"start": 0/.test(sp), 'the scene writer gets the rules, the language and the beats');
  const good = '<style>#root{}</style><div id="root"></div><script>VideoScene.define({render(t){}})</script>';
  ok(cleanScene('Here it is:\n```html\n' + good + '\n```\nDone.') === good, 'fences and chatter are removed');
  for (const bad of ['<div id="root"></div><script src="https://x.y/z.js"></script><script>VideoScene.define({render(){}})</script>', good.replace('render(t){}', 'render(t){fetch("/x")}'), good.replace('render(t){}', 'render(t){Math.random()}'), good.replace('render(t){}', 'render(t){new Function("x")}'), good.replace('#root{}', '#root{background:url(https://a.b/c.png)}'), '<div id="root"></div>', good.replace(' id="root"', '')])
    assert.throws(() => cleanScene(bad), 'a scene that loads something, reads a clock or has no scene is refused'), n++;
  const three = good.replace('<script>', '<script type="module">import * as THREE from \'./vendor/three.module.js\';');
  ok(cleanScene(three) === three, 'Three.js may be imported from beside the page');
  assert.throws(() => cleanScene(three.replace('./vendor/three.module.js', 'https://unpkg.com/three')), 'no other import'); n++;
  assert.throws(() => cleanScene(three.replace('./vendor/three.module.js', './vendor/../../../main.cjs')), 'no other file'); n++;
  assert.throws(() => cleanScene(three.replace('render(t){}', 'render(t){new THREE.Clock()}')), 'no clock'); n++;
  for (const f of ['engine/vendor/three.module.js', 'engine/vendor/three.core.js', 'engine/vendor/LICENSE-three.txt']) ok(fs.existsSync(path.join(__dirname, '..', 'src', 'reels', f)), f + ' ships');
  ok(/3D: use Three\.js/.test(await L.scenePrompt('reel-094', { title: 'T', language: 'en', width: 1080, height: 1920, duration: 8, fps: 30, captions: false, beats: [] })), 'a 3D style is told to use Three.js');
  for (const f of ['LICENSE-lumreels.txt', 'LICENSE-bang-motion.txt', 'AUTHORING.md', 'MOTION-LAWS.md']) ok(fs.existsSync(path.join(__dirname, '..', 'src', 'reels', f)), f + ' ships');
  const host = fs.readFileSync(path.join(__dirname, '..', 'src', 'reels', 'engine', 'reel-host.js'), 'utf8'); ok(!/fetch\(|XMLHttpRequest|require\(/.test(host), 'the scene page loads nothing');
  console.log('reels library: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
