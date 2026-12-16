/* 0.20: renderer side of the "timing" wishlist tools (cutting to music): speed ramps, align_moment, the beat lock,
   guide (reference) tracks, and "Prefer my sound library". The maths is in engines/timing-v20.js and engines/speed-v15.js. */
(() => {
  'use strict';
  if (new URLSearchParams(location.search).has('render')) return;
  const q = s => document.querySelector(s);
  const N = () => window.draftModelV155, D = () => window.draftModelV13, S = () => window.speedModelV15, TM = () => window.timingModelV20, K = () => window.keyframesV17, E = () => window.visorEditor;
  const fail = m => D().fail(m), r3 = n => Math.round(n * 1000) / 1000;
  const real = s => (s.clips || []).filter(c => c.asset !== 'blank');
  const startOf = (s, c) => { let at = 0; for (const x of real(s)) { if (x.id === c.id) return at; at += x.end - x.start; } return at; };
  const closeProgress = () => { try { if (q('#native-job-label')) window.nativeShell?.closeModal?.(); } catch { } };
  const clipOf = (s, id) => { const c = real(s).find(x => x.id === id); if (!c) fail(`There is no clip with id "${id}". Clip ids: ${real(s).map(x => x.id).join(', ')}.`); return c; };

  // ---------------------------------------------------------------- "Prefer my sound library" (Settings > Sounds)
  // Stored on this computer. Not set yet: on when the person has a library with sounds in it.
  const PREF = 'vc-prefer-my-sounds-v20'; let hasLib = false;
  const refreshLib = async () => { try { hasLib = ((await window.native.soundFolders()).folders || []).some(f => f.count > 0); } catch { } return hasLib; };
  window.preferMySoundsV20 = () => { const v = localStorage.getItem(PREF); return v === '1' ? true : v === '0' ? false : hasLib; };
  refreshLib();
  function prefCard() {
    const lib = q('#v17-sound'); if (!lib || q('#v20-prefer-sounds')) return;
    lib.insertAdjacentHTML('afterend', '<section class="v-card v10-setting v19-card" id="v20-prefer-sounds" data-group="sounds"><h2>Prefer my sound library</h2><label class="v-check">Use my own sounds first<input type="checkbox" role="switch" id="v20-prefer-on"></label></section>');
    const card = q('#v20-prefer-sounds'), box = q('#v20-prefer-on'); card.hidden = lib.hidden; box.checked = window.preferMySoundsV20();
    box.onchange = () => localStorage.setItem(PREF, box.checked ? '1' : '0');
    refreshLib().then(() => { if (localStorage.getItem(PREF) == null) box.checked = window.preferMySoundsV20(); });
  }

  // ---------------------------------------------------------------- guide tracks in the timeline
  function markGuides() {
    const st = E()?.get?.(); if (!st) return; const ids = new Set((st.timelineTracks || []).filter(t => t.guide).map(t => t.id));
    document.querySelectorAll('#vt-tracks .vt-row[data-track-id], .vt-surface > .vt-row[data-track-id]').forEach(r => { const on = ids.has(r.dataset.trackId); if (r.classList.contains('v20-guide') !== on) r.classList.toggle('v20-guide', on); });
  }
  let tick = 0;
  new MutationObserver(() => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; prefCard(); markGuides(); }); }).observe(document.body, { childList: true, subtree: true });

  const C = window.cmdV17; if (!C) return;

  // ---------------------------------------------------------------- set_speed_curve
  C.commands.set_speed_curve = async a => {
    const p = C.project(a.project_id), s0 = C.stateOf(p), sp = Number(s0.speed) || 1, c = clipOf(s0, a.clip_id);
    const from = c.speed?.source || { asset: c.asset, start: c.start, end: c.end, name: c.name }, as = (s0.assets || []).find(x => x.id === from.asset);
    if (as?.kind !== 'video') fail('Speed ramps work on video clips.');
    const dur = as.duration || from.end, s1 = a.source_start != null ? +a.source_start : from.start, e1 = Math.min(dur, a.source_end != null ? +a.source_end : from.end);
    if (!(e1 - s1 >= .1)) fail(`The footage must be at least 0.1 s long (the file is ${r3(dur)} s).`);
    const keys = (a.keys || []).map(k => ({ time: +k.time, speed: +k.speed, ease: k.ease }));
    for (const [i, k] of keys.entries()) if (k.time < s1 - 1e-3 || k.time > e1 + 1e-3) fail(`Key ${i + 1} is at ${k.time} s, outside the footage the clip uses (${r3(s1)} to ${r3(e1)} s in the file). Key times are seconds in the media file.`);
    const preset = { kind: 'keys', keys: keys.map(k => ({ t: Math.max(0, Math.min(e1 - s1, k.time - s1)), v: k.speed, ...(k.ease ? { ease: k.ease } : {}) })), ...(a.smooth_slow_motion ? { smooth: true } : {}) };
    const Dur = e1 - s1, why = S().checkKeys(preset, Dur); if (why) fail(why);
    let item; try { item = await window.native.speedClip(from.asset, s1, e1, preset); } finally { closeProgress(); }
    if (!item) fail('The ramped copy could not be made.');
    const part = Math.abs(s1 - from.start) > 1e-6 || Math.abs(e1 - from.end) > 1e-6 ? { start: s1, end: e1 } : null;
    const out = C.edit(p.id, 'Speed ramp', s => N().speedClip(s, a.clip_id, { ...item, speedOf: from.asset }, preset, S().mapTime, part));
    // where each key lands, read from the project as it is now (a beat lock may have moved cuts)
    const s2 = C.stateOf(C.project(p.id)), c2 = real(s2).find(x => x.id === a.clip_id), t0 = c2 ? startOf(s2, c2) : 0;
    const keysAt = keys.map(k => { const m = S().mapTime(preset, Dur, k.time - s1), inClip = c2 && m >= c2.start - 1e-6 && m <= c2.end + 1e-6; return { source_time: k.time, speed: k.speed, timeline_time: inClip ? r3((t0 + m - c2.start) / sp) : null }; });
    return { ...out, clip_start: r3(t0 / sp), clip_end: c2 ? r3((t0 + c2.end - c2.start) / sp) : null, ramp_length: r3(S().outputDuration(preset, Dur) / sp), source_range: [r3(s1), r3(e1)], keys: keysAt, smooth_slow_motion: !!preset.smooth,
      note: 'The clip is ' + out.length + ' s long on the timeline (the ramp as made: ' + r3(S().outputDuration(preset, Dur) / sp) + ' s, to the frame). Preview and export play the same re-timed copy.' + (as.hasAudio ? ' The clip\'s own sound is left out while it is ramped.' : '') + (preset.smooth ? ' Slowed parts have interpolated frames.' : '') + (out.sound_changes?.length ? ' Some sounds on audio tracks moved: see sound_changes.' : ' No sound on an audio track was moved or shortened.') };
  };

  // ---------------------------------------------------------------- align_moment
  C.commands.align_moment = async a => {
    const p = C.project(a.project_id), s0 = C.stateOf(p), sp = Number(s0.speed) || 1, c = clipOf(s0, a.clip_id), t0 = startOf(s0, c) / sp, len = c.end - c.start, st = +a.source_time;
    let target, beat = null;
    if (a.beat_index != null) {
      const line = s0.beats ? N().beatLine(s0) : []; if (!line.length) fail('There are no beats on the timeline. Call find_beats first.');
      if (a.beat_index >= line.length) fail(`There are ${line.length} beats on the timeline (0 to ${line.length - 1}).`);
      beat = a.beat_index; target = line[beat].t / sp;
    } else if (a.timeline_time != null) target = +a.timeline_time; else fail('Give timeline_time or beat_index.');
    const as = (s0.assets || []).find(x => x.id === (c.speed?.source?.asset || c.asset));
    const span = '(the clip runs from ' + r3(t0) + ' s to ' + r3(t0 + len / sp) + ' s)';
    const cant = (r, extra) => fail('That moment can\'t land at ' + r3(target) + ' s ' + span + '. ' + (r.reach ? 'With the footage it has, it can land between ' + r3(r.reach[0]) + ' s and ' + r3(r.reach[1]) + ' s.' : 'There is not enough footage around it.') + (extra || ''));
    const slide = (r, keyShift) => C.edit(p.id, 'Moment aligned', s => {
      const x = clipOf(s, c.id), d = r.delta; x.start = r.inPoint; x.end = r.inPoint + len;
      if (x.keyframes && K()?.mapTimes) x.keyframes = K().mapTimes(x.keyframes, t => t + d); if (x.masks) x.masks = window.maskModelV23.mapTimes(x.masks, t => t + d);
      if (!keyShift) for (const y of s.audioClips || []) if (y.detachedFrom === x.id) y.sourceIn = Math.max(0, (y.sourceIn || 0) + d);
      return {};
    });
    let res, before, after;
    if (!c.speed) {
      if (st < 0 || st > (as?.duration ?? c.limit ?? Infinity)) fail(`source_time must be inside the media file (0 to ${r3(as?.duration || c.limit || 0)} s).`);
      const limit = c.kind === 'image' ? 3600 : Number.isFinite(c.limit) ? c.limit : as?.duration || c.end;
      const r = TM().alignSlide({ start: t0, sp, inPoint: c.start, len, limit, moment: st, target }); if (!r.ok) cant(r);
      res = slide(r); before = [c.start, c.end]; after = [r.inPoint, r.inPoint + len];
      return answer(res, r.now, before, after);
    }
    // a sped-up, slowed or ramped clip: its picture comes from a re-timed copy of src
    const src = c.speed.source, preset = c.speed.preset, Ds = src.end - src.start, file = (x) => src.start + S().unmapTime(preset, Ds, x);
    if (st >= src.start - 1e-6 && st <= src.end + 1e-6) {
      const m = S().mapTime(preset, Ds, st - src.start), limit = Number.isFinite(c.limit) ? c.limit : c.end;
      const r = TM().alignSlide({ start: t0, sp, inPoint: c.start, len, limit, moment: m, target });
      if (r.ok) { res = slide(r, true); return answer(res, r.now, [file(c.start), file(c.end)], [file(r.inPoint), file(r.inPoint + len)]); }
      if (preset.kind !== 'constant') cant(r, ' The ramped copy has no footage to spare: call set_speed_curve again with a wider source_start / source_end, trim the clip to the part you want, then align again.');
    } else if (preset.kind !== 'constant') fail(`source_time is outside the footage this ramp was made from (${r3(src.start)} to ${r3(src.end)} s in the file). Use set_speed_curve with source_start / source_end first.`);
    // constant speed: the copy is made again from footage that starts earlier or later
    const v = preset.value, dur = as?.duration || src.end, newStart = st - v * (c.start + (target - t0) * sp);
    const lo = t0 + ((st - Math.max(0, dur - Ds)) / v - c.start) / sp, hi = t0 + (st / v - c.start) / sp, reach = [Math.max(t0, lo), Math.min(t0 + len / sp, hi)];
    if (!(newStart >= -1e-6 && newStart + Ds <= dur + 1e-6 && target >= t0 - 1e-6 && target <= t0 + len / sp + 1e-6)) cant({ reach: reach[0] <= reach[1] ? reach : null });
    const ns = Math.max(0, Math.min(dur - Ds, newStart));
    let item; try { item = await window.native.speedClip(src.asset, ns, ns + Ds, preset); } finally { closeProgress(); }
    if (!item) fail('The re-timed copy could not be made.');
    res = C.edit(p.id, 'Moment aligned', s => {
      const x = clipOf(s, c.id); if (!(s.assets || []).some(y => y.id === item.id)) s.assets.push({ ...item, speedOf: src.asset });
      x.asset = item.id; x.limit = item.duration; x.speed = { ...x.speed, source: { ...src, start: ns, end: ns + Ds } }; if (x.end > item.duration) { x.end = item.duration; x.start = Math.max(0, x.end - len); }
      return {};
    });
    return answer(res, t0 + ((st - src.start) / v - c.start) / sp, [src.start + c.start * v, src.start + c.end * v], [ns + c.start * v, ns + c.end * v]);
    function answer(res, was, b, af) {
      const d = af[0] - b[0];
      return { ...res, clip_id: c.id, source_time: st, landed_at: r3(target), ...(beat != null ? { beat_index: beat } : {}), was_at: r3(was), source_in: [r3(b[0]), r3(af[0])], source_out: [r3(b[1]), r3(af[1])], footage_moved: r3(d),
        note: Math.abs(d) < 1e-6 ? 'The moment was already there; nothing moved.' : 'The clip stays at ' + r3(t0) + ' s with the same length; it now shows footage ' + r3(Math.abs(d)) + ' s ' + (d > 0 ? 'later' : 'earlier') + ' in the file (in and out points both moved), so the frame at ' + st + ' s is on screen at ' + r3(target) + ' s.' };
    }
  };

  // ---------------------------------------------------------------- beat lock
  // cut_to_beats "nearest", counting only cuts that moved by more than a rounding step (a cut already on a beat, rounded to a frame, is re-placed exactly)
  const snapCount = x => { const sp = Number(x.speed) || 1, a = TM().cutPositions(x), r = N().cutToBeats(x, { mode: 'nearest', strict: true }), b = TM().cutPositions(x); return { ...r, cuts_moved: b.filter((c, i) => !a[i] || Math.abs(c.at - a[i].at) > sp / 40).length }; };
  const LOCK_SKIP = new Set(['Cut to the beat', 'Beat lock on', 'Beat lock off', 'Beat lock changed']);
  window.beatLockV20 = (before, x, label) => {
    if (!x.beatLockV20?.on || LOCK_SKIP.has(label) || !TM().cutsChanged(before, x)) return null;
    if (!x.beats || N().beatLine(x).length < 2) return { not_snapped: 'There are no beats on the timeline (call find_beats again).' };
    if (real(x).length < 2) return null;
    const r = snapCount(x);
    return { cuts_snapped: r.cuts_moved, ...(r.kept_fixed ? { kept_fixed: r.kept_fixed } : {}), ...(r.fixed_moved ? { fixed_moved: r.fixed_moved } : {}), ...(r.not_on_beat ? { not_on_beat: r.not_on_beat, note: 'The cut after ' + (r.not_on_beat.length > 1 ? 'these clips' : 'this clip') + ' stayed where it is: its nearest beat is past the end of the footage.' } : {}) };
  };
  C.commands.set_beat_lock = a => {
    const label = a.on ? 'Beat lock on' : 'Beat lock off';
    return C.edit(a.project_id, label, s => {
      const ids = real(s).map(c => c.id), old = s.beatLockV20 || {};
      if (a.fixed_clip_ids) for (const id of a.fixed_clip_ids) if (!ids.includes(id)) fail(`There is no clip with id "${id}".`);
      const fixed = (a.fixed_clip_ids || old.fixed || []).filter(id => ids.includes(id));
      if (!a.on) { s.beatLockV20 = { on: false, fixed }; return { lock_cuts_to_beats: false, fixed_clip_ids: fixed }; }
      if (!s.beats || N().beatLine(s).length < 2) fail('Find the beats first (find_beats), then lock the cuts to them.');
      s.beatLockV20 = { on: true, fixed };
      const r = ids.length > 1 ? snapCount(s) : { cuts_moved: 0 };
      return { lock_cuts_to_beats: true, fixed_clip_ids: fixed, cuts_snapped_now: r.cuts_moved, ...(r.fixed_moved ? { fixed_moved: r.fixed_moved, note: r.note } : {}), ...(r.not_on_beat ? { not_on_beat: r.not_on_beat } : {}) };
    });
  };

  // ---------------------------------------------------------------- guide (reference) track
  C.commands._timing_add_guide = a => C.edit(a.project_id, 'Guide track added', s => {
    const r = N().addAudioClip(s, { asset_id: a.asset_id, start: a.start || 0, ...(a.source_in != null ? { source_in: a.source_in } : {}), volume: a.volume ?? 100, role: 'music' });
    const x = s.audioClips.find(y => y.id === r.audio_id); x.guide = true;
    s.timelineTracks = s.timelineTracks || []; let n = 1; while (s.timelineTracks.some(t => t.id === 'audio-' + n)) n++;
    const track = { id: 'audio-' + n, group: 'audio', name: 'Guide', manual: true, guide: true }; s.timelineTracks.push(track); x.trackId = track.id;
    return { audio_id: x.id, track_id: track.id, start: r.start, end: r.end, guide: true, note: 'Plays in the editor only; never exported or rendered. Call find_beats with this audio_id to cut to it.' };
  });

  const baseCheck = C.commands.check_project;
  C.commands.check_project = async a => {
    const r = await baseCheck(a), s = C.stateOf(C.project(a.project_id)), g = TM().guides(s);
    if (r && Array.isArray(r.problems)) {
      if (g.length) r.problems.push({ severity: 'info', problem: (g.length === 1 ? 'A guide track ("' + g[0].name + '") is' : g.length + ' guide sounds are') + ' present: ' + (g.length === 1 ? 'it plays' : 'they play') + ' in the editor only and will not be exported or rendered.', id: g.map(x => x.id).join(',') });
      if (s.beatLockV20?.on) r.problems.push({ severity: 'info', problem: 'Beat lock is on: edits that move cuts snap them to beats' + (s.beatLockV20.fixed?.length ? ' (fixed clips: ' + s.beatLockV20.fixed.join(', ') + ')' : '') + '.' });
    }
    return r;
  };

  // ---------------------------------------------------------------- set_music: the person's own music first
  const baseMusic = C.commands.set_music;
  C.commands.set_music = async a => {
    if (a.track === null) return baseMusic(a);
    const prefer = window.preferMySoundsV20();
    if (prefer) {
      const want = String(a.track || '').trim().toLowerCase(), words = want.split(/\s+/).filter(Boolean);
      let list = []; try { list = await window.native.soundSearch({ query: want.slice(0, 120), kind: 'music', limit: 100 }); } catch { }
      const name = x => String(x.name || '').toLowerCase();
      const hit = list.find(x => name(x) === want) || list.find(x => name(x).includes(want)) || list.find(x => words.length && words.every(w => name(x).includes(w)));
      if (hit) {
        const asset = await window.native.soundUse(hit.id);
        return C.edit(a.project_id, 'Music added', s => ({ ...D().setMusic(s, { ...asset, name: hit.name || asset.name }, a.volume), source: 'my library', prefer_my_library: true }));
      }
      try { return { ...(await baseMusic(a)), source: 'built-in', prefer_my_library: true, note: 'No music in the person\'s own library matches "' + a.track + '", so the built-in track was used.' }; }
      catch (e) { fail('No music called "' + a.track + '" in the person\'s own library or the built-in one. ' + String(e?.message || e).replace(/^Error: /, '')); }
    }
    return { ...(await baseMusic(a)), source: 'built-in', prefer_my_library: false };
  };
})();
