'use strict';
/* 0.24: review_video, main-process half: draws the frames that matter (one per shot, one behind each text) with the export window, measures them
   and the mix, asks the window for the rest, and runs the repairs. The judging is in engines/check-v24.js. */
const fs = require('node:fs/promises'), path = require('node:path'), { randomUUID } = require('node:crypto'), K = require('../engines/check-v24.js');
const r2 = v => Math.round(v * 100) / 100, MAX = 90;
module.exports = deps => {
  const sharp = () => { const s = require('sharp'); s.cache(false); return s; };
  const busy = async fn => { for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (i < 40 && /A task is already running/.test(e?.message || '')) { await new Promise(r => setTimeout(r, 500)); continue; } throw e; } } };
  let chain = Promise.resolve(); const one = fn => { const r = chain.then(fn, fn); chain = r.catch(() => { }); return r; };
  async function pixels(state, t, speed) {
    const file = path.join(deps.root, 'check-' + randomUUID() + '.png');
    try { await busy(() => deps.job(() => deps.exportProject(state, { format: 'Frame', resolution: '720p', time: Math.max(0, t) * (speed || 1), captions: 'Burn into video' }, async () => file)));
      const { data, info } = await sharp()(file).resize({ width: 240, height: 240, fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; }
    finally { await fs.unlink(file).catch(() => { }); }
  }
  const trim = list => list.length <= MAX ? list : Array.from({ length: MAX }, (_, i) => list[Math.floor(i * list.length / MAX)]);

  async function look(args, context, editor) {
    const plan = await editor('_check_plan', { project_id: args.project_id, chapter_id: args.chapter_id, start: args.start, end: args.end, platform: args.platform }), { state, speed } = await editor('_state', { project_id: args.project_id, time: 0 });
    const out = [...plan.problems], fixes = [], add = (severity, problem, time, more = {}) => out.push({ severity, problem, ...(time != null ? { time: r2(time) } : {}), ...more });
    const bare = { ...state, elements: [], captions: false }, shots = trim(plan.shots), seen = [];
    for (const c of shots) {
      let px; try { px = await pixels(bare, (c.start + c.end) / 2, speed); } catch (e) { add('error', 'This shot could not be drawn: ' + String(e.message || e).slice(0, 160), c.start, { id: c.id }); continue; }
      const f = K.frame(px); if (K.black(f)) add('error', 'The picture is black here.', c.start, { id: c.id }); else if (K.dark(f)) add('warning', 'This shot is very dark. auto_balance can lift it.', c.start, { id: c.id }); else if (K.blown(f)) add('warning', 'This shot is almost white.', c.start, { id: c.id });
      const twin = seen.find(s => (s.asset === c.asset && Math.abs(s.from - c.from) < .05 || K.alike(s.f, f)) && !(s.next === c.id)); if (twin && !out.some(p => p.id === c.id && /used twice|also used/.test(p.problem))) add('warning', 'This looks like the same picture as at ' + r2(twin.start) + ' s.', c.start, { id: c.id, repeated: true });
      const i = plan.shots.indexOf(c); seen.push({ ...c, f, next: plan.shots[i + 1]?.id });
    }
    for (const t of trim(plan.texts)) {
      if (!t.box || t.backed || !t.colour) continue; let px; try { px = await pixels({ ...state, elements: (state.elements || []).filter(e => e.id !== t.id), captions: false }, (t.start + t.end) / 2, speed); } catch { continue; }
      const c = K.contrast(px, t.box, t.colour); if (c && !c.readable) { add('warning', '"' + t.text.slice(0, 50) + '" is hard to read: ' + Math.round(c.low * 100) + '% of what is behind it is too close to its colour.', t.start, { id: t.id }); fixes.push({ kind: 'contrast', id: t.id }); }
    }
    // the sound, from the mix as it exports
    let mix = null; try { mix = await deps.areas().analysis.handlers.mix_report({ project_id: args.project_id }, context, editor); } catch { }
    if (mix) {
      const inside = (a, b) => a < plan.end && b > plan.start, from = Math.floor(plan.start * 2);
      const loud = (mix.clashes || []).filter(c => (c.kinds || []).includes('ambient') && c.kinds.includes('speech') && inside(c.start, c.end)), beds = plan.shots.filter(s => s.sound && s.volume > 20 && loud.some(c => c.start < s.end && c.end > s.start));
      // a line under a loud clip is judged after that clip is lowered: what is measured here is both together
      for (const u of K.uneven(plan.voices, mix.loudness_every_half_second || [])) if (inside(u.start, u.start + .1) && !beds.some(b => { const v = plan.voices.find(x => x.id === u.id); return v && b.start < v.end && b.end > v.start; })) { add('warning', 'A line of narration is ' + Math.abs(u.off) + ' LU ' + (u.off < 0 ? 'quieter' : 'louder') + ' than the others.', u.start, { id: u.id }); fixes.push({ kind: 'volume', id: u.id, value: u.volume }); }
      for (const b of beds) { add('warning', 'The sound of this clip competes with the voice.', b.start, { id: b.id }); fixes.push({ kind: 'bed', id: b.id, value: Math.max(8, Math.round(Math.min(b.volume / 3, 20))) }); }
      const clip = (mix.clipping || []).filter(c => inside(c.start, c.end)); if (clip.length) add('error', 'The sound distorts (clips) in ' + clip.length + (clip.length === 1 ? ' place.' : ' places.'), clip[0].start);
      const voiced = plan.voices.length > 0; for (const g of (mix.silent_gaps || []).filter(g => inside(g.start, g.end) && g.end - g.start > (voiced ? 2.5 : 4))) add('info', 'Silence for ' + r2(g.end - g.start) + ' s.', g.start);
      if (!args.chapter_id && args.start == null && mix.integrated_lufs != null && Math.abs(mix.integrated_lufs + 14) > 3) add('info', mix.verdict, null);
    }
    // a repeated shot: others that fit the same line, for the person to choose from
    const twice = out.filter(p => p.repeated || /used twice|also used in another part/.test(p.problem)), L = deps.areas().library;
    if (twice.length && L?.handlers?.search_footage) for (const p of twice.slice(0, 6)) { const s = plan.shots.find(x => x.id === p.id) || plan.shots.find(x => Math.abs(x.start - (p.time ?? -9)) < .05); if (!s?.about) continue; try { const r = await L.handlers.search_footage({ query: s.about.slice(0, 120), limit: 12 }, context, editor, deps.hostTools || { allowed: async f => f }), used = new Set(plan.used); const list = (r?.data || r)?.shots || []; const pick = list.filter(x => !used.has(x.shot)).slice(0, 4).map(x => ({ shot: x.shot, shows: x.text || x.sees })); if (pick.length) p.other_shots = pick; } catch { } }
    for (const p of out) delete p.repeated;
    const order = { error: 0, warning: 1, info: 2 }; out.sort((a, b) => order[a.severity] - order[b.severity] || (a.time ?? 0) - (b.time ?? 0));
    return { plan, out, fixes: [...plan.fixes, ...fixes], looked: seen.length, skipped: plan.shots.length - shots.length, heard: !!mix };
  }
  return {
    handlers: {
      review_video: (args, context, editor, extra) => one(async () => {
        deps.hostTools = extra; const brief = r => ({ looked_at: r.looked + (r.looked === 1 ? ' shot' : ' shots'), ...(r.skipped ? { not_looked_at: r.skipped } : {}), ...(r.heard ? {} : { sound: 'could not be measured' }) });
        let r = await look(args, context, editor); const base = { project_id: args.project_id, ...(args.chapter_id ? { chapter_id: args.chapter_id } : {}), start: r2(r.plan.start), end: r2(r.plan.end) };
        if (!args.fix) return { data: { ...base, ok: !r.out.some(p => p.severity !== 'info'), problems: r.out.slice(0, 80), can_fix: r.fixes.length + (r.plan.revoice ? 1 : 0), ...brief(r) } };
        let steps = 1; const fixed = [], failed = []; if (r.plan.revoice) { try { const v = await editor('voice_chapter', { project_id: args.project_id, chapter_id: args.chapter_id }); fixed.push('new voice for ' + v.voiced + (v.voiced === 1 ? ' line' : ' lines') + ', shots timed to it'); r = await look(args, context, editor); } catch (e) { failed.push(String(e.message || e)); } }
        if (r.fixes.length) { const d = await editor('_check_fix', { project_id: args.project_id, fixes: r.fixes }); fixed.push(...d.fixed); failed.push(...d.failed); r = await look(args, context, editor);
          const later = r.fixes.filter(f => f.kind === 'volume'); if (later.length) { const d2 = await editor('_check_fix', { project_id: args.project_id, fixes: later }); steps = 2; fixed.push(...d2.fixed); failed.push(...d2.failed); r = await look(args, context, editor); } }
        return { data: { ...base, start: r2(r.plan.start), end: r2(r.plan.end), ok: !r.out.some(p => p.severity !== 'info'), fixed, ...(failed.length ? { could_not_fix: failed } : {}), ...(steps > 1 ? { undo_steps: steps } : {}), problems: r.out.slice(0, 80), ...brief(r), ...(r.out.some(p => p.severity !== 'info') ? { next: 'These need a choice. Change them, or ask the person, then run it again.' } : {}) } };
      })
    }, ipc: {}
  };
};
