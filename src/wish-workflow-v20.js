/* 0.20: workflow tools in the page: recipes (save, list, apply), the dry run (preview: true on an edit tool) and the
   visual check that follows every edit an assistant makes. */
(() => {
  'use strict';
  const C = window.cmdV17; if (!C) return;
  const N = () => window.draftModelV155, W = () => window.nativeShell.workspace, native = window.native;
  const fail = m => { throw Object.assign(Error(m), { plain: true }); };
  const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
  const real = s => (s.clips || []).filter(c => c.asset !== 'blank' && c.kind !== 'audio');
  const SKIP = new Set(['id', 'text', 'subtitle', 'kicker', 'start', 'end', 'runs', 'attachTo', 'keyframes', 'track']);

  // ------------------------------------------------------------ recipes
  // 0.24: shapes, icons and animated graphics are title layers too, but hold no text style
  const isText = e => e.kind === 'title' && !e.graphic24 && !e.shape22 && !e.sim26 && !window.titleModelV11?.shapes.includes(e.templateId);
  function mostCommon(list) { const m = new Map(); for (const x of list) { const k = JSON.stringify(x); m.set(k, (m.get(k) || 0) + 1); } let best = null, n = 0; for (const [k, v] of m) if (v > n) { best = k; n = v; } return best ? { value: JSON.parse(best), share: round(n / list.length, 2) } : null; }
  function recipeOf(s, name, note) {
    const clips = real(s), sp = Number(s.speed) || 1, total = clips.reduce((t, c) => t + (c.end - c.start), 0) / sp;
    const lengths = clips.map(c => (c.end - c.start) / sp), third = total / 3; let at = 0; const parts = [[], [], []];
    for (const l of lengths) { for (let k = 0; k < 3; k++) if (at < third * (k + 1) - 1e-6 && at + l > third * k + 1e-6) parts[k].push(l); at += l; }
    const avg = a => a.length ? round(a.reduce((x, y) => x + y, 0) / a.length) : null;
    const looked = clips.filter(c => c.look?.preset), look = looked.length * 2 >= clips.length ? mostCommon(looked.map(c => c.look)) : null; if (look) look.share = round(looked.length / clips.length, 2);
    const adj = mostCommon(clips.filter(c => c.adjustments && Object.keys(c.adjustments).length).map(c => c.adjustments));
    const trans = mostCommon(clips.slice(1).map(c => c.transitionIn || { type: 'cut' }));
    const titles = (s.elements || []).filter(isText).slice().sort((a, b) => (b.size || 0) - (a.size || 0));
    const seen = new Map();
    for (const e of titles) { const st = Object.fromEntries(Object.entries(e).filter(([k]) => !SKIP.has(k))); const key = JSON.stringify({ ...st, x: 0, y: 0, width: 0 }); if (!seen.has(key)) seen.set(key, { ...st, count: 0 }); seen.get(key).count++; }
    const styles = [...seen.values()].slice(0, 6).map((st, i, all) => ({ role: i === 0 ? 'headline' : i === all.length - 1 && all.length > 2 ? 'caption' : 'tag', ...st }));
    const sfx = (s.audioClips || []).filter(a => a.role !== 'music' && a.sfx !== false).map(a => a.name).filter(Boolean);
    const musicClip = (s.audioClips || []).find(a => a.role === 'music');
    return {
      name: String(name).trim().slice(0, 60), note: String(note || '').slice(0, 300), saved: new Date().toISOString().slice(0, 10), from_project: s.__name || '',
      canvas: { ratio: s.ratio, fit: s.fit },
      colour: { look: look?.value || null, adjustments: adj?.value || {}, on_share_of_clips: look?.share ?? 0, project_adjustments: s.adjustments || {} },
      text: styles,
      transitions: { most_used: trans?.value || { type: 'cut' }, share: trans?.share ?? 0, all: [...new Set(clips.slice(1).map(c => c.transitionIn?.type || 'cut'))] },
      mix: s.audio || null,
      music: musicClip ? { name: musicClip.name, volume: musicClip.volume } : s.music ? { name: s.music.name || s.music.track || '' } : null,
      sound_effects: { count: sfx.length, names: [...new Set(sfx)].slice(0, 20) },
      effects: [...new Set([...(s.zooms || []).map(z => z.type || z.kind || 'zoom'), ...(s.effects || []).map(e => e.type)])].filter(Boolean),
      ...(s.style24?.graphics ? { graphics: s.style24.graphics } : {}),
      pacing: { length_s: round(total, 1), shots: clips.length, average_shot_s: avg(lengths), by_part_s: { start: avg(parts[0]), middle: avg(parts[1]), end: avg(parts[2]) }, speed_changes: clips.filter(c => c.speed && c.speed !== 1).length }
    };
  }
  const recipeBy = async name => await native.wish('workflow', 'get', name) || window.recipeModelV24.find(name); // 0.24: the app's own recipes too
  C.commands.save_recipe = async a => {
    const p = C.project(a.project_id), s = C.stateOf(p); if (!real(s).length) fail('This project has no clips to take a recipe from.');
    const r = recipeOf({ ...s, __name: p.name }, a.name, a.note); await native.wish('workflow', 'put', r);
    return { saved: r.name, holds: { text_styles: r.text.length, look: r.colour.look?.preset || 'none', transition: r.transitions.most_used.type, pacing: r.pacing } };
  };
  C.commands.list_recipes = async a => {
    if (a.name) { const r = await recipeBy(a.name); if (!r) fail(`There is no recipe "${a.name}".`); return r; }
    const all = window.recipeModelV24.merge(await native.wish('workflow', 'list'));
    return { recipes: all.map(r => ({ name: r.name, note: r.note, ...(r.built_in ? { comes_with_the_app: true } : {}), saved: r.saved, from_project: r.from_project, look: r.colour?.look?.preset || 'none', text_styles: (r.text || []).map(t => t.role + ': ' + (t.font || '') + ' ' + (t.size || '')), transition: r.transitions?.most_used?.type, average_shot_s: r.pacing?.average_shot_s })) };
  };
  C.commands.apply_recipe = async a => {
    const r = await recipeBy(a.name); if (!r) fail(`There is no recipe "${a.name}". list_recipes shows them.`);
    const want = new Set(a.only?.length ? a.only : ['canvas', 'colour', 'text', 'graphics', 'transitions', 'mix', 'effects']), did = [];
    const out = C.edit(a.project_id, 'Recipe ' + r.name, s => {
      if (want.has('canvas') && r.canvas?.ratio && s.ratio !== r.canvas.ratio) { const was = s.ratio; s.ratio = r.canvas.ratio; window.graphicModelV24?.refit(s, was); if (r.canvas.fit) s.fit = r.canvas.fit; did.push('frame shape ' + r.canvas.ratio); }
      if (want.has('colour')) { let n = 0; for (const c of real(s)) { if (r.colour?.look) c.look = { ...r.colour.look }; else delete c.look; c.adjustments = { ...(r.colour?.adjustments || {}) }; n++; } if (n) did.push('colour on ' + n + ' clips (' + (r.colour?.look?.preset || 'no look') + ')'); }
      if (want.has('text') && r.text?.length) {
        const titles = (s.elements || []).filter(isText).sort((x, y) => (y.size || 0) - (x.size || 0)); let n = 0;
        titles.forEach((e, i) => { const st = r.text[Math.min(i, r.text.length - 1)], keep = { id: e.id, text: e.text, subtitle: e.subtitle, kicker: e.kicker, start: e.start, end: e.end, x: e.x, y: e.y };
          for (const [k, v] of Object.entries(st)) if (!['role', 'count', 'x', 'y', 'width'].includes(k)) e[k] = JSON.parse(JSON.stringify(v));
          Object.assign(e, keep); n++; });
        if (n) did.push(n + ' text layers restyled'); else did.push('no text layers to restyle');
      }
      if (want.has('graphics') && r.graphics) { s.style24 = { name: r.name, graphics: { ...r.graphics }, ...(r.pacing?.average_shot_s ? { shot_s: r.pacing.average_shot_s } : {}) }; let n = 0; for (const e of s.elements || []) if (e.graphic24) { window.graphicsV24.dress(e.graphic24, r.graphics); n++; } did.push(n ? n + (n === 1 ? ' graphic' : ' graphics') + ' restyled, new ones follow' : 'new graphics will follow it'); }
      if (want.has('transitions') && r.transitions?.most_used) { const t = r.transitions.most_used; let n = 0; real(s).forEach((c, i) => { if (!i) return; if (t.type === 'cut') delete c.transitionIn; else c.transitionIn = { ...t }; n++; }); if (n) did.push('transition ' + t.type + ' on ' + n + (n === 1 ? ' cut' : ' cuts')); }
      if (want.has('mix') && r.mix) { s.audio = { ...(s.audio || {}), ...r.mix }; did.push('sound mix'); }
      return { applied: did };
    });
    return { ...out, recipe: r.name, targets: { pacing: r.pacing, music: r.music, sound_effects: r.sound_effects, effects: r.effects }, ...(r.guide ? { guide: r.guide } : {}), note: 'Pacing, music, sound effects and effects are targets: cut, place music and add effects to match them, then look at the result with get_frames.' };
  };

  // ------------------------------------------------------------ dry run
  const NO_PREVIEW = new Set(['save_shape', 'render', 'render_shot', 'render_film', 'cut_out_person', 'add_voiceover', 'generate_media', 'add_generated_image', 'start_style_job', 'publish_version', 'add_tracking_blur', 'save_recipe', 'create_draft', 'duplicate_project', 'import_media']);
  async function preview(name, args, run) {
    if (NO_PREVIEW.has(name)) fail(`preview is not available for ${name}: it makes files or starts a job.`);
    const ws = W(), saved = {}, pending = new Map(), wrote = [];
    for (const k of ['update', 'restore', 'saveSnapshot', 'dropSnapshot', 'create', 'remove', 'save']) saved[k] = ws[k];
    ws.update = (id, state, label) => { pending.set(id, JSON.parse(JSON.stringify(state))); wrote.push(label || 'change'); return true; };
    for (const k of ['restore', 'saveSnapshot', 'dropSnapshot', 'create', 'remove']) ws[k] = () => fail(`preview cannot show ${name}: it would ${k === 'create' ? 'make a project' : 'change saved versions'}.`);
    ws.save = () => true;
    saved.get = ws.get; ws.get = id => { const p = saved.get(id); return p && pending.has(id) ? { ...p, state: pending.get(id) } : p; };
    try {
      const r = await run(); const out = r && typeof r === 'object' ? { ...r } : { result: r };
      return { preview: true, nothing_was_changed: true, ...(out.changed ? { would_change: out.changed } : {}), ...Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'changed')), ...(pending.size ? {} : { note: 'This call would not change the project.' }) };
    } finally { Object.assign(ws, saved); }
  }

  // ------------------------------------------------------------ the check after an edit
  const LOOK = /frame|black|outside|edge|cut off|safe|covers|overlap|flash|silent|past the end|buttons|under the/i;
  // a warning about a text layer's place is measured again on the drawn letters (the box of the layer is wider than its text)
  const PLACE = /buttons|right edge|top bar|safe|partly outside|very edge|captions and buttons|lower than/i;
  function refine(state, list) {
    const T = window.textV20; if (!T?.measure || !T.safeOf) return list;
    // 0.21: "two titles overlap" is decided on the drawn letters, so a small label stacked above its headline is not reported
    const hit = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
    list = list.filter(x => { if (x.problem !== 'Two titles overlap on screen at the same time.' || !x.id) return true; const [p, q] = String(x.id).split(',').map(id => (state.elements || []).find(y => y.id === id));
      try { const m = p && q && T.measure(state, p), n = m && T.measure(state, q); return !(m?.box && n?.box && !hit(m.box, n.box)); } catch { return true; } });
    return list.filter(x => { if (!x.id || !PLACE.test(x.problem)) return true; const e = (state.elements || []).find(y => y.id === x.id); if (!e || e.kind !== 'title') return true;
      try { const m = T.measure(state, e); return !(m && T.safeOf(m.box, 'instagram').inside && m.box.left > -.2 && m.box.right < 100.2); } catch { return true; } });
  }
  // two checks from the rule book: a callout is not a title without text, and the music should run to the end
  function extra(state, list) {
    const out = list.filter(x => !(x.problem === 'A title has no text.' && (state.elements || []).some(e => e.id === x.id && (e.callout20 || e.runs?.length))));
    const music = (state.audioClips || []).filter(x => x.role === 'music' && !x.guide), total = window.draftModelV13?.duration?.(state) ?? null, sp = Number(state.speed) || 1;
    if (music.length && total) { const end = Math.max(...music.map(x => x.end)) / sp; if (end < total - .5) out.push({ severity: 'warning', problem: 'The music ends at ' + round(end, 1) + ' s but the video runs to ' + round(total, 1) + ' s, so the end is silent. Use a longer track, loop it, or end the video with the music.' }); }
    return out;
  }
  { const check = C.commands.check_project; if (check) C.commands.check_project = async a => { const r = await check(a); try { if (r && Array.isArray(r.problems)) { const st = C.stateOf(C.project(a.project_id)), kept = refine(st, extra(st, r.problems)); return { ...r, problems: kept, ok: !kept.some(x => x.severity === 'error'), measured_text: 'text places were measured on the drawn letters' }; } } catch { } return r; }; }
  function problemsOf(id) { try { const p = W().get(id); if (!p?.state?.clips) return null; const r0 = N().problems(p.state, 'instagram'), r = refine(p.state, (Array.isArray(r0) ? r0 : r0?.problems) || []); return r.filter(x => x.severity !== 'info' && LOOK.test(x.problem)); } catch { return null; } }
  function visualCheck(id, before) {
    const after = problemsOf(id); if (!after) return null; const key = x => x.problem + '|' + (x.id || ''), old = new Set((before || []).map(key));
    const fresh = after.filter(x => !old.has(key(x)));
    return fresh.length ? { ok: false, new_problems: fresh.slice(0, 6), note: 'This edit left the problems above. Look at those moments with get_frames and fix them.' } : { ok: true, checked: 'frame coverage, text position and safe area by numbers; look at frames to be sure' };
  }
  window.wishWorkflowV20 = { preview, problemsOf, visualCheck, recipeOf, NO_PREVIEW };
})();
