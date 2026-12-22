'use strict';
/* 0.19.1: the basic checks a talking-head draft gets before anything is placed on it, so a style never hands over
   footage with a colour cast, a dark picture, a noisy room or a quiet voice.
     colour  measured on the clip's own frames (grade_report). A clear cast or a dark or bright picture is balanced
             (auto_balance: near-grey pixels, skin kept in its usual range) and set at 70 percent, so the room keeps
             some of its own light. With grade, every clip is then finished from its own frames (0.21: contrast
             and colour lifted until the picture looks finished; flat or log footage gets most, see grade-v20 finish).
     voice   the noise floor is measured on the sound itself (20 ms steps, loud level against quiet level). A noisy
             room gets noise reduction in proportion; with enhance the voice also gets the clean-up chain.
             Voices are levelled and exports land on the loudness target (-14 LUFS, what Reels and Shorts play at).
   Everything is set as ordinary Adjustments and sound settings: the person can change or remove each one. */
const { spawn } = require('node:child_process');
const SOFT = .7, GRADE = { contrast: 6, saturation: 6 }, MAX_CLIPS = 40;

/* 20 ms loudness steps -> { speech, floor, gap } in dB. gap is how far the quiet level sits under the voice. */
function noiseOf(sound, rate) {
  const step = Math.max(1, Math.round(rate * .02)), db = [];
  for (let i = 0; i + step <= sound.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += sound[j] * sound[j]; db.push(10 * Math.log10(s / step + 1e-12)); }
  if (db.length < 50) return null; db.sort((a, b) => a - b);
  const at = p => db[Math.min(db.length - 1, Math.floor(db.length * p))], speech = at(.9), floor = at(.05);
  return { speech: Math.round(speech * 10) / 10, floor: Math.round(floor * 10) / 10, gap: Math.round((speech - floor) * 10) / 10 };
}
/* how much noise reduction (0 to 100) a measured gap asks for: a quiet room gets none */
const reductionFor = n => !n || n.gap >= 42 ? 0 : n.gap >= 34 ? 25 : n.gap >= 26 ? 40 : 55;
/* which clips need balancing, from grade_report's own words and numbers */
const needsBalance = c => ['clear', 'strong'].includes(c?.white_balance?.strength) || c?.brightness?.average < 35 || c?.brightness?.average > 66;
/* a balance result set softer, with the finish on top; values the person already set stay */
function soften(adj, grade) {
  const out = { ...(adj || {}) }; for (const k of ['temperature', 'tint']) if (out[k]) out[k] = Math.round(out[k] * SOFT);
  if (grade) for (const [k, v] of Object.entries(GRADE)) if (!out[k]) out[k] = v;
  for (const k of Object.keys(out)) if (!out[k]) delete out[k]; return out;
}
function listen(ffmpeg, file, seconds = 150) {
  return new Promise(resolve => {
    const p = spawn(ffmpeg, ['-v', 'error', '-nostdin', '-t', String(seconds), '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { windowsHide: true }), parts = [];
    p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', () => { }); p.on('error', () => resolve(null));
    p.on('close', () => { const b = Buffer.concat(parts); resolve(b.length < 4 ? null : new Float32Array(b.buffer, b.byteOffset, b.length >> 2)); });
  });
}

function createBasicChecks({ execute, editor, ffmpeg, assetFile, log = () => { } }) {
  const data = r => r?.data ?? (typeof r?.text === 'string' ? JSON.parse(r.text) : r), ctx = { folders: [] };
  /* -> { done: [[icon, text]...], colour, voice } ; a step that cannot run is left out, it never stops the draft */
  async function run(projectId, { colour = true, grade = true, voice = true, enhance = true, level = true, loudness = -14, voiceFile = null, onlyNew = false } = {}) {
    const done = [], out = { done };
    const project = data(await execute('get_project', { project_id: projectId }, ctx)), clips = (project.clips || []).filter(c => c.kind === 'video').sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, MAX_CLIPS);
    if (colour && clips.length) try {
      let ids = clips.map(c => c.id), report = data(await execute('grade_report', { project_id: projectId, clip_ids: ids }, ctx)).clips || [];
      /* onlyNew (0.21, the final check): clips that already carry a grade or a look are left exactly as they are */
      if (onlyNew) { report = report.filter(c => !c.look && !(c.adjustments && (c.adjustments.contrast || c.adjustments.saturation || c.adjustments.temperature || c.adjustments.exposure))); ids = report.map(c => c.clip_id); }
      const need = report.filter(needsBalance).map(c => c.clip_id), changes = [];
      const cast = report.find(c => need.includes(c.clip_id))?.white_balance; let lifted = 0, flat = 0;
      if (grade) {
        /* 0.21: every clip is graded from its own frames (auto_balance with finish): the cast at 70 percent where there is one,
           then contrast and colour lifted until the picture looks finished. Flat (log) footage gets a lot, finished footage nothing. */
        const rest = ids.filter(id => !need.includes(id)), got = [];
        if (need.length) got.push(...(data(await execute('auto_balance', { project_id: projectId, clip_ids: need, finish: true, balance_strength: SOFT * 100 }, ctx)).clips || []));
        if (rest.length) got.push(...(data(await execute('auto_balance', { project_id: projectId, clip_ids: rest, finish: true, balance_strength: 0, exposure: false }, ctx)).clips || []));
        for (const c of got) { const a = c.adjustments || c.set || {}; if (a.contrast || a.saturation) lifted++; if (c.flat) flat++; }
      } else {
        if (need.length) for (const c of data(await execute('auto_balance', { project_id: projectId, clip_ids: need }, ctx)).clips || []) changes.push({ clip_id: c.clip_id, adjustments: soften(c.adjustments || c.set, false) });
        if (changes.length) await editor('_picture_adjust', { project_id: projectId, label: 'Colour corrected', changes });
      }
      if (!ids.length) { out.colour = { checked: 0, balanced: 0, cast: null, graded: !!grade, lifted: 0, flat: 0 }; }
      else {
      out.colour = { checked: ids.length, balanced: need.length, cast: cast ? cast.direction : null, graded: !!grade, lifted, flat };
      if (need.length) done.push(['palette', 'Colour corrected' + (cast && cast.strength !== 'none' ? ' (' + cast.direction + ' cast taken down)' : '')]);
      else done.push(['palette', 'Colour checked: no cast']);
      if (grade) done.push(['contrast', flat ? 'Flat footage graded' : lifted ? 'Colour graded' : 'Colour already finished']);
      }
    } catch (e) { log('basic checks, colour: ' + (e?.message || e)); out.colourError = String(e?.message || e); }
    if (voice) try {
      let file = voiceFile; if (!file && clips[0]?.asset_id) try { file = assetFile(clips[0].asset_id).path; } catch { }
      const sound = file ? await listen(ffmpeg, file) : null, noise = sound ? noiseOf(sound, 8000) : null, reduce = reductionFor(noise);
      const mix = { project_id: projectId }; if (reduce) mix.reduce_noise = reduce; if (enhance) mix.enhance_voice = 45; if (level) { mix.even_loudness = true; mix.loudness = loudness; }
      if (Object.keys(mix).length > 1) await execute('set_mix', mix, ctx); out.voice = { noise, reduce_noise: reduce, enhance: !!enhance, loudness: level ? loudness : null };
      if (reduce) done.push(['wind', 'Room noise reduced']); else if (noise) done.push(['wind', 'Room noise checked: clean']);
      if (level) done.push(['volume-2', (enhance ? 'Voice cleaned and levelled to ' : 'Voice levelled to ') + loudness + ' LUFS']);
    } catch (e) { log('basic checks, voice: ' + (e?.message || e)); out.voiceError = String(e?.message || e); }
    return out;
  }
  return { run };
}
module.exports = { createBasicChecks, noiseOf, reductionFor, needsBalance, soften };
