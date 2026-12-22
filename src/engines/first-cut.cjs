'use strict';
/* 0.21: what happens around the AI when a film is made on the timeline, so the result does not depend on the model.
     basics()      before the AI starts: pauses cut (speech), every clip graded from its own frames, the voice cleaned
                   and levelled. No AI. Each step can be switched off; a step that cannot run never stops the cut.
     finalCheck()  after every AI pass, before the person is told it is ready: texts that left the kind's look are put
                   back (kinds-v21 lint), clips the AI added are graded, review_video repairs what has one clear answer,
                   and what is left comes back as a list. repairTask() turns that list into one more AI round.
   Everything is an ordinary edit the person can undo or change. */
const K = require('./kinds-v21.js');
const data = r => r?.data ?? (typeof r?.text === 'string' ? (() => { try { return JSON.parse(r.text); } catch { return {}; } })() : r) ?? {};

function createFirstCut({ execute, editor, basicChecks, brandFont = () => '', brand = () => null, log = () => { } }) {
  const ctx = { folders: [] }, run = (name, args) => execute(name, args, ctx).then(data);
  async function basics(projectId, { kind = 'reel', colour = true, pauses = true, voice = true } = {}, onStep = () => { }) {
    const k = K.byId(kind) || K.byId('reel'), done = [], out = { done };
    if (k.speech && pauses) try {
      onStep({ tool: 'remove_pauses' });
      const t = await run('get_transcript', { project_id: projectId, generate: true }), spoken = (t.words?.length || t.segments?.length || t.lines?.length || 0) > 0 || /\w/.test(String(t.text || ''));
      if (spoken) { const r = await run('remove_pauses', { project_id: projectId, min_pause: 0.7, keep: 0.12 }), n = r.pauses_removed ?? r.removed?.length ?? 0, s = r.removed_seconds ?? (Number.isFinite(t.duration) && Number.isFinite(r.duration) ? Math.max(0, Math.round((t.duration - r.duration) * 10) / 10) : null); out.pauses = { cuts: n, seconds: s }; if (n) done.push('Pauses cut out (' + n + (s ? ', ' + Math.round(s * 10) / 10 + ' s' : '') + ').'); else done.push('Pauses checked: none longer than 0.7 s.'); }
    } catch (e) { log('first cut, pauses: ' + (e?.message || e)); out.pausesError = String(e?.message || e).slice(0, 200); }
    if (colour || (voice && k.speech)) try {
      onStep({ tool: 'auto_balance' });
      const r = await basicChecks(projectId, { colour, grade: true, voice: voice && k.speech, enhance: true, level: true });
      out.colour = r.colour || null; out.voice = r.voice || null;
      if (r.colour) done.push(r.colour.flat ? 'Colour graded: the footage was flat, so contrast and colour were lifted on every clip.' : r.colour.lifted ? 'Colour graded on every clip, from its own frames.' : 'Colour checked: the footage already looks finished.');
      if (r.voice) done.push('Voice cleaned and levelled to -14 LUFS.');
    } catch (e) { log('first cut, colour: ' + (e?.message || e)); out.colourError = String(e?.message || e).slice(0, 200); }
    return out;
  }
  async function finalCheck(projectId, { kind = '', asked = '', colour = true, fix = true, hook = true } = {}, onStep = () => { }) {
    const fixed = [], left = [];
    // 1. the look: texts back into the kind's fonts and case
    if (K.byId(kind) && fix) try {
      onStep({ tool: 'check_look' });
      const st = (await editor('_state', { project_id: projectId, time: 0, any: true })).state, l = K.lint(st.elements, kind, { asked, brandFont: brandFont(), brand: brand() });
      const oc = K.offCaptions(st); for (const c of oc.changes) { const same = l.changes.find(x => x.element_id === c.element_id); if (same) same.y = c.y; else l.changes.push(c); } l.notes.push(...oc.notes);
      if (l.changes.length) { for (let i = 0; i < l.changes.length; i += 100) await run('update_elements', { project_id: projectId, changes: l.changes.slice(i, i + 100) }); fixed.push(...l.notes.map(n => n + '.')); }
    } catch (e) { log('final check, look: ' + (e?.message || e)); }
    // 2. colour: clips that came onto the timeline after the basics
    if (colour && fix) try {
      const r = await basicChecks(projectId, { colour: true, grade: true, voice: false, onlyNew: true });
      if (r.colour?.lifted) fixed.push(r.colour.lifted + ' clip' + (r.colour.lifted > 1 ? 's' : '') + ' graded.');
    } catch (e) { log('final check, colour: ' + (e?.message || e)); }
    // 3. the measured review, repairing what has one clear answer
    let review = null;
    try { onStep({ tool: 'review_video' }); review = await run('review_video', { project_id: projectId, fix }); } catch (e) { log('final check, review: ' + (e?.message || e)); left.push({ severity: 'warning', problem: 'The automatic review could not run: ' + String(e?.message || e).slice(0, 160) }); }
    if (review) {
      for (const f of review.fixed || []) fixed.push(typeof f === 'string' ? f : String(f.fix || f.problem || f.what || '').slice(0, 200));
      const talk = !!K.byId(kind)?.speech; /* one person talking to one camera always looks alike from cut to cut */
      for (const p of review.left || review.problems || []) if (p.severity !== 'info' && !(talk && /looks like the same picture/.test(String(p.problem || '')))) left.push({ severity: p.severity || 'warning', problem: String(p.problem || p).slice(0, 300), ...(p.at != null ? { at: p.at } : {}), ...(p.id ? { id: p.id } : {}) });
    }
    // 4. the text budget for this kind, and (0.21) stretches of a talking film where nothing changes on screen
    let state = null;
    if (K.byId(kind)) try { const raw = (await editor('_state', { project_id: projectId, time: 0, any: true })).state, pr = await run('get_project', { project_id: projectId, detail: 'brief' }), moving = new Set((raw.clips || []).filter(c => c.keyframes).map(c => c.id)); /* timeline seconds come from get_project: a clip's own start and end are source times */
      state = { clips: (pr.clips || []).map(c => ({ id: c[0], start: +c[1], end: +c[2], moving: moving.has(c[0]) })), elements: [...(pr.titles || []).map(t => ({ kind: 'title', id: t[0], text: t[1], start: +t[2], end: +t[3] })), ...(raw.elements || []).filter(e => e && e.kind !== 'title' && !/caption|subtitle/i.test(String(e.kind) + ' ' + String(e.templateId || '')) && Number.isFinite(+e.start))], overlays: raw.overlays || [] }; const d = +pr.duration || Math.max(0, ...state.clips.map(c => c.end)); for (const b of K.budget(raw.elements, d, kind)) left.push({ severity: 'warning', problem: b.text, ...(b.at ? { at: b.at[0] } : {}) }); for (const g of K.coverage(state, kind)) left.push({ severity: 'warning', problem: g.text, at: g.at }); } catch { }
    // 5. (0.21) the opening: motion, text, a cut and sound in the first two seconds
    if (hook && K.byId(kind) && !['podcast', 'tutorial', 'story'].includes(kind)) try { onStep({ tool: 'hook_check' }); const h = await run('hook_check', { project_id: projectId }); for (const c of h.checks || []) if (c.pass === false && !(K.byId(kind).speech && /first cut/.test(c.check))) /* a person talking to camera need not cut in two seconds */ left.push({ severity: 'warning', at: 0, problem: 'Opening: ' + c.check + ' fails. ' + String(c.note || '').replace(/\s+/g, ' ').slice(0, 160) }); } catch (e) { log('final check, hook: ' + (e?.message || e)); }
    const errors = left.filter(p => p.severity === 'error').length;
    const first = state ? (state.elements || []).filter(e => e?.kind === 'title' && String(e.text || '').trim()).sort((x, y) => x.start - y.start)[0] : null;
    return { hookText: first && first.start < 3 ? { id: first.id, text: first.text } : null, watch: state ? K.watchTimes(state) : [], passed: !left.length, fixed: fixed.filter(Boolean), left, errors, summary: (fixed.length ? fixed.length + ' fixed' : 'Nothing to fix') + (left.length ? ', ' + left.length + ' to look at' : '') };
  }
  /* 0.21: sound effects on the hook and the big moments, when the AI pass added none. No AI. */
  async function polish(projectId, { kind = 'reel', sound = true, used = new Set() } = {}, onStep = () => { }) {
    const done = [], k = K.byId(kind) || K.byId('reel');
    if (sound && !used.has('add_sound_effects') && !used.has('add_sound')) try {
      onStep({ tool: 'add_sound_effects' });
      const r = await run('add_sound_effects', { project_id: projectId, style: kind === 'podcast' ? 'podcast' : k.speech ? 'default' : 'energetic', density: k.speech ? 'light' : 'normal' }), n = (r.placements || r.added || []).length || r.count || 0;
      if (n) done.push(n + ' sound effect' + (n > 1 ? 's' : '') + ' placed on the hook, texts and big moments.');
    } catch (e) { log('polish, sound: ' + (e?.message || e)); }
    return { done };
  }
  /* 0.21: the AI looks at its own cut: one contact sheet at the middle of every shot and text, and fixes what it sees */
  const watchTask = (times, left = []) => 'Look at the finished cut before the person does. Call get_frames once with times [' + times.join(', ') + '] and study every frame. Fix only what is clearly wrong: text over a face or cut off at an edge, text too small or too faint to read on a phone, a head cropped, a frame that is black or empty, the same shot twice in a row, a text that does not match its shot. Change as little as possible; if every frame is fine, change nothing.' + (left.length ? '\nThe automatic check also found these; fix them in the same pass:\n' + left.slice(0, 20).map((p, i) => (i + 1) + '. ' + (p.at != null ? '[' + (Math.round(p.at * 10) / 10) + ' s] ' : '') + p.problem + (p.id ? ' (element or clip ' + p.id + ')' : '')).join('\n') : '') + '\nThen run check_project once and stop.';
  /* 0.21: the same film in other shapes: a copy per shape, re-fitted and re-framed on the person. No AI. */
  async function versions(projectId, shapes = ['1:1', '16:9'], onStep = () => { }) {
    const made = [], src = await run('get_project', { project_id: projectId, detail: 'brief' });
    for (const shape of shapes) { if (!['16:9', '9:16', '1:1', '4:5'].includes(shape) || shape === src.canvas) continue;
      onStep({ tool: 'set_canvas' });
      const copy = await run('duplicate_project', { project_id: projectId, name: (String(src.name || 'Film').slice(0, 60) + ' ' + shape.replace(':', 'x')) }), id = copy.project_id; if (!id) throw Error('The copy could not be made.');
      /* a shape far from the original (9:16 to 16:9) would crop most of the picture away, so the whole picture is kept there; a near shape (9:16 to 4:5 or 1:1) fills the frame and follows the person */
      const ar = x => { const [w, h] = String(x).split(':').map(Number); return w / h; }, far = Math.max(ar(shape) / ar(src.canvas || '9:16'), ar(src.canvas || '9:16') / ar(shape)) > 2;
      await run('set_canvas', { project_id: id, shape, fit: far ? 'fit' : 'fill' });
      let framed = 0; const p = await run('get_project', { project_id: id, detail: 'brief' });
      if (!far) for (const c of (p.clips || []).slice(0, 60)) try { const r = await run('auto_reframe', { project_id: id, clip_id: Array.isArray(c) ? c[0] : c.id, subject: 'person' }); if (!r.skipped && !r.error) framed++; } catch { }
      made.push({ project_id: id, name: copy.name, shape, reframed: framed, whole_picture: far });
    }
    return { made };
  }
  /* the list a check left, as one task for the AI: only these, nothing else */
  const repairTask = left => 'The film was checked after your pass. Fix only the problems below, changing as little as possible, then run check_project once and stop.\n' + left.slice(0, 20).map((p, i) => (i + 1) + '. ' + (p.at != null ? '[' + (Math.round(p.at * 10) / 10) + ' s] ' : '') + p.problem + (p.id ? ' (element or clip ' + p.id + ')' : '')).join('\n');
  /* worth another AI round: an error, or several warnings a person would notice */
  const needsRepair = c => c.errors > 0 || c.left.filter(p => !/sample words/.test(p.problem)).length >= 3;
  return { basics, finalCheck, repairTask, needsRepair, polish, watchTask, versions };
}
module.exports = { createFirstCut };
