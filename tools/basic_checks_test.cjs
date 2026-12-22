'use strict';
// The basic checks a talking-head draft gets: colour measured then balanced only when needed, the noise floor measured
// on the sound, and the settings sent to the editor. Sim Things asks for no grade, clean-up chain or levelling.
const B = require('../src/engines/basic-checks.cjs'), D = require('../src/engines/draft-v155.js');
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
const tone = (level, noise, n = 8000 * 20) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) { const talking = Math.floor(i / 8000) % 2 === 0; a[i] = (talking ? level * Math.sin(i * .3) : 0) + noise * (Math.random() * 2 - 1); } return a; };
(async () => {
  const clean = B.noiseOf(tone(.3, .0005), 8000), noisy = B.noiseOf(tone(.3, .02), 8000), bad = B.noiseOf(tone(.3, .06), 8000);
  ok(clean.gap > 42 && B.reductionFor(clean) === 0, 'a quiet room gets no noise reduction (gap ' + clean.gap + ' dB)');
  ok(noisy.gap < 34 && B.reductionFor(noisy) >= 25, 'a noisy room gets noise reduction (gap ' + noisy.gap + ' dB)');
  ok(B.reductionFor(bad) > B.reductionFor(noisy) || B.reductionFor(bad) === 55, 'more noise, more reduction');
  ok(B.reductionFor(null) === 0, 'sound that cannot be measured is left alone');
  ok(B.needsBalance({ white_balance: { strength: 'clear' }, brightness: { average: 47 } }) && B.needsBalance({ white_balance: { strength: 'none' }, brightness: { average: 28 } }) && !B.needsBalance({ white_balance: { strength: 'slight' }, brightness: { average: 47 } }), 'balance only for a clear cast or a dark or bright picture');
  const s = B.soften({ temperature: -34, tint: -14, exposure: 5, contrast: 12 }, true);
  ok(s.temperature === -24 && s.tint === -10 && s.exposure === 5, 'the balance is set at 70 percent, exposure in full');
  ok(s.contrast === 12 && s.saturation === 6, 'the finish does not replace what is already set');
  ok(!('saturation' in B.soften({ temperature: -10 }, false)), 'no finish when grade is off');

  const calls = [], project = { clips: [{ id: 'a', kind: 'video', start: 0, end: 60, asset_id: 'x' }, { id: 'b', kind: 'video', start: 60, end: 70, asset_id: 'x' }, { id: 'p', kind: 'image', start: 70, end: 73 }] };
  const execute = async (name, args) => { calls.push([name, args]); if (name === 'get_project') return { data: project }; if (name === 'grade_report') return { data: { clips: [{ clip_id: 'a', white_balance: { strength: 'clear', direction: 'magenta-yellow' }, brightness: { average: 47 } }, { clip_id: 'b', white_balance: { strength: 'none', direction: 'neutral' }, brightness: { average: 50 } }] } }; if (name === 'auto_balance') return { data: { clips: args.clip_ids.map(id => ({ clip_id: id, adjustments: args.finish ? { contrast: 20, saturation: 40 } : { temperature: -30, tint: -10 }, flat: !!args.finish })) } }; return { data: {} }; };
  const edits = [], editor = async (name, args) => { edits.push([name, args]); return {}; };
  const C = B.createBasicChecks({ execute, editor, ffmpeg: 'no-such-program', assetFile: () => ({ path: '/no/file' }) });
  const r = await C.run('p1');
  const bal = calls.find(c => c[0] === 'auto_balance'), bals = calls.filter(c => c[0] === 'auto_balance'), adj = edits.find(e => e[0] === '_picture_adjust')?.[1].changes || [], mix = calls.find(c => c[0] === 'set_mix')?.[1];
  ok(calls.find(c => c[0] === 'grade_report')[1].clip_ids.join() === 'a,b', 'only video clips are measured');
  ok(bal && bal[1].clip_ids.join() === 'a' && bal[1].finish === true && bal[1].balance_strength === 70, 'the clip with a cast is balanced at 70 percent and graded');
  ok(bals.length === 2 && bals[1][1].clip_ids.join() === 'b' && bals[1][1].finish === true && bals[1][1].balance_strength === 0 && bals[1][1].exposure === false && !adj.length, 'a clean clip keeps its balance and is graded from its own frames');
  ok(r.colour.lifted === 2 && r.done.some(d => /Flat footage graded/.test(d[1])), 'flat footage is reported as graded');
  ok(mix && mix.even_loudness === true && mix.loudness === -14 && mix.enhance_voice === 45 && !('reduce_noise' in mix), 'the voice is cleaned and levelled to -14 LUFS; no noise reduction without a measurement');
  ok(r.done.some(d => /Colour corrected/.test(d[1])) && r.done.some(d => /-14 LUFS/.test(d[1])), 'the summary says what was done');

  calls.length = 0; edits.length = 0; const t = await C.run('p1', { grade: false, enhance: false, level: false });
  ok(!calls.some(c => c[0] === 'set_mix') && edits[0][1].changes.length === 1 && edits[0][1].changes[0].adjustments.temperature === -21 && !edits[0][1].changes[0].adjustments.contrast, 'with grade off: colour correction only, softened, and the voice level stays');
  const broken = B.createBasicChecks({ execute: async n => { if (n === 'get_project') return { data: project }; throw Error('renderer down'); }, editor, ffmpeg: 'x', assetFile: () => ({ path: '/x' }) });
  const b = await broken.run('p1'); ok(b.colourError && b.voiceError && !b.done.length, 'a failed step is reported and never stops the draft');

  // set_mix: clean-up and noise reduction are for speech, not for sound effects; set_clip true is a real amount
  const st = { clips: [{ id: 'c1', asset: 'v', start: 0, end: 5 }], assets: [{ id: 'v', hasAudio: true }], audioClips: [{ id: 's1', role: 'sfx' }, { id: 'v1', role: 'voice' }, { id: 'm1', role: 'music' }], audio: {} };
  const fn = D.setMix || D.apply?.set_mix; if (typeof fn === 'function') { fn(st, { enhance_voice: 45, reduce_noise: 30 }); ok(st.clips[0].enhance === 45 && st.audioClips[1].enhance === 45 && st.audioClips[1].noise === 30 && st.audioClips[0].enhance == null && st.audioClips[0].noise == null && st.audioClips[2].enhance == null, 'set_mix cleans voices only'); } else console.log('note set_mix is not exported on its own; covered in the app');
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
