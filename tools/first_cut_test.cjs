'use strict';
// 0.21: the kinds of video, the text look, and what happens around the AI on a first cut (no app, no AI).
const assert = require('node:assert'), K = require('../src/engines/kinds-v21.js'), { createFirstCut } = require('../src/engines/first-cut.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  ok(K.KINDS.length === 8 && K.byId('talking').speech && !K.byId('reel').speech, 'eight kinds');
  const els = [{ id: 'a', kind: 'title', templateId: 'x-text', text: 'SQUAD GOALS', font: 'Anton', size: 60, upper: true, start: 0, end: 2 }, { id: 'b', kind: 'title', templateId: 'x-text', text: 'Court three', font: 'Inter', size: 30, start: 3, end: 5 }];
  const l = K.lint(els, 'reel'); ok(l.changes.length === 1 && l.changes[0].font === 'Inter' && l.changes[0].text === 'Squad goals', 'dated capitals become the Social look');
  const lb = K.lint(els, 'reel', { brand: { heading: 'Sora', primary: '#2B4BD3' } }); ok(lb.changes.find(c => c.element_id === 'a').font === 'Sora' && lb.changes.find(c => c.element_id === 'b').font === 'Sora', 'the brand font replaces the look font');
  ok(K.lint(els, 'reel', { asked: 'use Anton please' }).changes.every(c => !c.font), 'a font the person asked for stays');
  ok(K.branded(K.LOOKS.social, { primary: '#FFFFAA' }).label.colour === '#111111', 'dark text on a light brand pill');
  ok(K.coverage({ clips: [{ id: 'c', start: 0, end: 30 }], elements: [] }, 'talking').length === 1 && !K.coverage({ clips: [{ id: 'c', start: 0, end: 30 }], elements: [] }, 'reel').length, 'static stretches only for speech');
  ok(!K.coverage({ clips: [{ id: 'c', start: 0, end: 30, moving: true }], elements: [] }, 'talking').length, 'a punch-in counts as change');
  ok(K.hooks('A reel.\nHooks: One | "Two" | Three.').join() === 'One,Two,Three' && !K.hooks('nothing').length, 'hook options are read');
  ok(K.watchTimes({ clips: Array.from({ length: 40 }, (_, i) => ({ start: i, end: i + 1 })), elements: [] }).length <= 16, 'at most 16 frames to watch');
  const rec = K.recipeFromReference({ name: 'ref.mp4', duration: 30, pacing: { shots: 15, average_shot: 2, longest_shot: 4 }, hook: { first_cut: 1.2, first_text: .3, moves_in_first_second: true }, picture: { text_share: .5, faces_share: .4, text_where: { top: 3 } }, sound: { tempo_bpm: 120, loudness: -14 } }, 'reel');
  ok(rec.name === 'Like ref' && rec.pacing.average_shot_s === 2 && rec.text.length === 3 && rec.guide.length >= 4, 'a reference becomes a recipe');
  ok(/Hooks: first option/.test(K.firstCutSystem('talking')) && /every 6 to 8 seconds/.test(K.firstCutSystem('talking')) && !/every 6 to 8 seconds/.test(K.firstCutSystem('reel')), 'the prompt asks for hooks, and cutaways for speech');
  // the steps around the AI, with a fake app
  const calls = [], state = { clips: [{ id: 'c1', start: 4, end: 40 }], elements: [{ id: 't1', kind: 'title', templateId: 'x-text', text: 'HELLO THERE', font: 'Bebas Neue', start: 0, end: 2 }] };
  const fc = createFirstCut({
    execute: async (name, a) => { calls.push(name); const d = { get_transcript: { duration: 40, lines: [{ text: 'hi' }] }, remove_pauses: { pauses_removed: 3, duration: 36 }, get_project: { name: 'Film', canvas: '9:16', duration: 36, clips: [['c1', 0, 36]], titles: [['t1', 'Hello there', 0, 2]] }, review_video: { fixed: ['One fix'], left: [{ severity: 'info', problem: 'x' }] }, hook_check: { checks: [{ check: 'sound in the first second', pass: false, note: 'none' }] }, add_sound_effects: { placements: [1, 2] }, duplicate_project: { project_id: 'copy1', name: 'Film 1x1' }, auto_reframe: {}, set_canvas: {}, update_elements: {} }[name]; if (!d) throw Error('no ' + name); return { data: d }; },
    editor: async () => ({ state }), basicChecks: async (id, o) => ({ colour: { lifted: o.onlyNew ? 0 : 1, flat: true }, voice: o.voice ? {} : null }), log: () => { }
  });
  const b = await fc.basics('p', { kind: 'talking' }); ok(b.pauses.cuts === 3 && b.pauses.seconds === 4 && b.done.length === 3, 'basics: pauses, colour, voice');
  const br = await fc.basics('p', { kind: 'reel' }); ok(!br.pauses && br.done.length === 1, 'no pause cutting on a montage');
  const c = await fc.finalCheck('p', { kind: 'talking' }); ok(calls.includes('update_elements') && c.fixed.length === 3 && c.left.some(p => /Nothing changes on screen/.test(p.problem)) && c.left.some(p => /^Opening:/.test(p.problem)) && !c.left.some(p => p.problem === 'x'), 'final check: look, review, coverage, hook');
  ok(c.hookText?.id === 't1' && c.watch.length >= 2, 'the opening text and the frames to watch are returned');
  ok((await fc.polish('p', { kind: 'reel' })).done.length === 1 && !(await fc.polish('p', { kind: 'reel', used: new Set(['add_sound_effects']) })).done.length, 'sound effects only when the AI placed none');
  const v = await fc.versions('p', ['1:1', '9:16']); ok(v.made.length === 1 && v.made[0].shape === '1:1' && v.made[0].reframed === 1, 'other shapes are copies, the current shape is skipped');
  ok(/get_frames once with times \[1, 2\]/.test(fc.watchTask([1, 2], [{ problem: 'Bad', at: 3 }])) && fc.needsRepair({ errors: 1, left: [] }), 'watch task and repair rule');
  console.log('first_cut_test: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
{ const oc = K.offCaptions({ captions: true, captionY: 68, elements: [{ id: 'a', kind: 'title', text: 'Half the motels', y: 55 }, { id: 'b', kind: 'title', text: 'Top', y: 15 }] }); assert.ok(oc.changes.length === 1 && oc.changes[0].y === 17 && !K.offCaptions({ captions: false, elements: [{ id: 'a', kind: 'title', text: 'x', y: 68 }] }).changes.length, 'texts on the caption line move up'); }
(async () => { const calls = []; const fc = createFirstCut({ execute: async (n, a) => { calls.push([n, a]); return { data: { get_project: { name: 'F', canvas: '9:16', clips: [['c', 0, 5]] }, duplicate_project: { project_id: 'x', name: 'F 16x9' }, set_canvas: {}, auto_reframe: {} }[n] }; }, editor: async () => ({ state: {} }), basicChecks: async () => ({}) });
  const v = await fc.versions('p', ['16:9']); assert.ok(v.made[0].whole_picture && calls.find(c => c[0] === 'set_canvas')[1].fit === 'fit' && !calls.some(c => c[0] === 'auto_reframe'), 'a far shape keeps the whole picture'); })();
