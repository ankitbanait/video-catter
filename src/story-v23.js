/* 0.22: the story plan of a long video: the window where the person reads, changes and approves it, its chapters above the timeline, and the
   page half of the story tools. The rules are in engines/story-v23.js. Only the Approve button here approves: no tool can. */
(() => {
  const M = window.storyModelV23, C = window.cmdV17; if (!M) return;
  const W = () => window.nativeShell?.workspace, esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'), q = s => document.querySelector(s);
  // ---------------------------------------------------------------- the chapters above the timeline (editor.js, drawMarkersV19)
  function ruler(el, state, go) {
    el?.querySelectorAll('.st23-chap').forEach(n => n.remove()); const st = state.story; el?.classList.remove('st23-has'); if (!el || !st?.chapters?.length) return;
    const total = (state.clips || []).filter(c => c.asset !== 'blank').reduce((n, c) => n + c.end - c.start, 0); if (!total) return;
    st.chapters.forEach((c, i) => { const r = M.range(state, c.id); if (!r) return; const b = document.createElement('button'); b.type = 'button'; b.className = 'st23-chap'; b.style.left = r.start / total * 100 + '%'; b.style.width = (r.end - r.start) / total * 100 + '%'; b.title = c.title; b.setAttribute('aria-label', 'Go to chapter ' + (i + 1) + ', ' + c.title); b.innerHTML = '<span>' + esc(c.title) + '</span>'; b.onpointerdown = e => e.stopPropagation(); b.onclick = () => go(r.start); el.append(b); el.classList.add('st23-has'); });
  }
  window.storyV23 = { ruler, open };
  if (!C) return; // the hidden export windows draw nothing else
  const D = window.draftModelV13, fail = D.fail, quiet = (id, label, fn) => C.edit(id, label, fn);

  // ---------------------------------------------------------------- the tools
  const titles = (s, text, start, end, chapter) => { const sp = +s.speed || 1, P = ['t-clean', 'x-text'].find(id => window.titleModelV11.preset(id)) || window.titleModelV11.catalog.find(p => p.category !== 'shapes' && p.category !== 'v22').id; if (end - start < .3) return; const n = (s.elements || []).length; D.addTitle(s, { preset: P, text: String(text).replace(/(\d) (?=\p{L}{1,3}\b)/gu, '$1\u00a0'), start: start / sp, end: end / sp }); const tall = ['9/16', '4/5'].includes(s.ratio); for (const e of s.elements.slice(n)) { e.chapter = chapter; if (tall && e.width > 76) e.width = 76; } }; // clear of the like and share buttons; a number keeps its unit
  C.commands.save_story = a => { const r = quiet(a.project_id, 'Story plan saved', s => M.save(s, a)); soon(); return { ...r, note: r.chapters.some(c => !c.approved) ? 'Saved. The person reads and approves it in Video Catter: Story, above the timeline. Tell them, then wait with get_story (wait_for_approval).' : 'Saved.' }; };
  C.commands.get_story = a => { const s = C.stateOf(C.project(a.project_id)); return { project_id: a.project_id, ...(s.story ? M.view(s) : { chapters: [], note: 'No story plan yet. Write one with save_story.' }) }; };
  C.commands._story_need = a => ({ shots: M.needed(C.stateOf(C.project(a.project_id)), a.chapter_id) });
  C.commands._story_build = a => { const r = C.edit(a.project_id, 'Chapter built', s => { const media = { ...a.media }; for (const x of M.needed(s, a.chapter_id)) if (x.asset_id) { const asset = (s.assets || []).find(y => y.id === x.asset_id); if (!asset || asset.kind === 'audio') fail('There is no picture or video with id "' + x.asset_id + '" in this project.'); media[M.keyOf(x)] = { asset, start: x.start ?? 0, end: x.end ?? asset.duration }; } return M.build(s, a.chapter_id, media, { discard: a.discard_changes === true, titles, say, fps: fpsOf(s) }); }); soon(); const left = M.unvoiced(C.stateOf(C.project(a.project_id)), a.chapter_id).length; if (left) r.next = left + (left === 1 ? ' line has' : ' lines have') + ' no voice yet. voice_chapter makes it and times the shots to it.'; return r; };
  // ---- the voice (0.24): a line each, so a changed line is spoken and timed again on its own
  const fpsOf = s => window.exportFpsV15?.(s, 'Automatic') || 30, nz = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), count = t => String(t).trim().split(/\s+/).filter(w => nz(w)).length;
  function say(s, v, start, beat, chapter) {
    const sp = +s.speed || 1, n = (s.audioClips || []).length; window.draftModelV155.addAudioClip(s, { asset_id: v.asset, start: start / sp, role: 'voice', source_in: v.in || 0, duration: Math.max(.1, v.seconds) }); const x = s.audioClips[n]; if (!x) return; x.chapter = chapter; x.beat = beat;
  }
  // the captions follow: lines of a voice that is no longer used leave the transcript, those of a new one join it
  function caption(s, gone, fresh) { if (!s.transcript?.length) return; const used = new Set((s.audioClips || []).map(x => x.asset)); s.transcript = [...s.transcript.filter(l => !(gone.has(l.asset) && !used.has(l.asset)) && !fresh.has(l.asset)), ...[...fresh.values()].flat().map(l => D.clone(l))]; }
  async function voiceChapter(a, tick) {
    const V = window.voiceV24, N = window.draftModelV155, s0 = C.stateOf(C.project(a.project_id)), c = M.chapterOf(s0, a.chapter_id), told = c.beats.filter(b => b.say); if (!told.length) fail('"' + c.title + '" has no narration.');
    const wanted = a.beat_ids?.length ? a.beat_ids.map(id => told.find(b => b.id === id) || fail('There is no beat with narration and id "' + id + '" in "' + c.title + '".')) : told, made = {}, assets = new Map(), read = new Map(), notes = []; let how;
    const media = id => { const x = (s0.assets || []).find(y => y.id === id); if (!x || !(x.kind === 'audio' || x.hasAudio)) fail('There is no sound with id "' + id + '" in this project. Import it first.'); return x; };
    const spread = (lines, beats, asset, from = 0, quiet = []) => { const ws = M.atPauses(V.words(lines).map(w => ({ ...w })), beats.map(b => count(b.say)), quiet); let at = 0; for (const b of beats) { const n = count(b.say), mine = ws.slice(at, at + n); at += n; if (!mine.length) { notes.push('"' + b.say.slice(0, 50) + '" was not found in the recording.'); continue; } const st = Math.max(from, mine[0].start - .08), en = Math.min(asset.duration || 1e9, mine.at(-1).end + .12); made[b.id] = { asset: asset.id, name: asset.name, in: st, seconds: Math.max(.2, en - st), words: mine.map(w => [w.start - st, w.text]), voice: asset.name }; } };
    if (a.recording) { // one recording of the whole narration, read by a person: the plan's words are found in it
      const x = media(a.recording), heard = await V.read(s0, x), text = wanted.map(b => b.say).join(' '), have = new Set(V.words(heard).map(w => nz(w.text))), script = text.split(/\s+/).map(nz).filter(Boolean), hit = script.filter(w => have.has(w)).length / script.length;
      if (hit < .5) fail('The recording does not say the narration of "' + c.title + '" (only ' + Math.round(hit * 100) + '% of its words were heard).'); if (hit < .85) notes.push(Math.round(hit * 100) + '% of the words were heard in the recording. Listen to the result.'); spread(V.align(text, heard, x.id), wanted, x, 0, await window.native.wavePeaksV153(x.id).then(r => M.pauses(Uint8Array.from(atob(r.data), k => k.charCodeAt(0)), r.rate, r.floor), () => [])); read.set(x.id, heard); how = 'recording';
    } else if (a.use?.length) { // voices made elsewhere (generate_media), a file per line
      for (const u of a.use) { const b = told.find(y => y.id === u.beat_id) || fail('There is no beat with narration and id "' + u.beat_id + '".'), x = media(u.asset_id), lines = await V.read(s0, x, b.say); read.set(x.id, lines); spread(lines, [b], x); if (made[b.id]) { const v = made[b.id], end = v.in + v.seconds; if (v.in < .6) { v.words = v.words.map(w => [w[0] + v.in, w[1]]); v.in = 0; } v.seconds = Math.max(end, (x.duration || end) - end < .8 ? x.duration || end : end) - v.in; } } how = 'files';
    } else {
      const last = Object.values(s0.story.voice || {}).map(v => v.voice), todo = wanted.filter(b => a.remake || a.voice && s0.story.voice?.[b.id]?.voice !== a.voice || !M.voiceOf(s0, b)); if (todo.length) { let name = a.voice; if (!name) { const all = await window.native.ttsVoicesV153(); name = last.reverse().find(n => all.some(v => v.name === n)); if (!name && last.length) fail('The voice of this video is a recording. Give recording or use for the lines that changed, or name a voice of this computer.'); } const voice = await V.pick(name); how = voice; let i = 0;
        for (const b of todo) { tick?.(++i, todo.length); const x = await V.speak(b.say, voice, a.words_per_minute), lines = await V.read(s0, x, b.say), ws = V.words(lines), end = Math.max(.2, Math.min(x.duration || 1e9, (ws.at(-1)?.end || x.duration || 1) + .15)); made[b.id] = { asset: x.id, name: x.name, in: 0, seconds: end, words: ws.map(w => [w.start, w.text]), voice }; assets.set(x.id, { ...x, script: b.say }); read.set(x.id, lines); } }
    }
    const before = new Set(Object.values(s0.story.voice || {}).map(v => v.asset)), r = C.edit(a.project_id, 'Narration', s => {
      for (const x of assets.values()) if (!s.assets.some(y => y.id === x.id)) s.assets.push(D.clone(x)); for (const b of wanted) if (made[b.id] && M.chapterOf(s, c.id).beats.find(y => y.id === b.id)?.say !== b.say) fail('The narration was changed while its voice was being made. Run voice_chapter again.');
      const again = M.setVoices(s, c.id, made); let out = { chapter_id: c.id, title: c.title, voiced: Object.keys(made).length, ...(how ? { with: how } : {}) };
      if (M.range(s, c.id)) { if (M.view(s).chapters.find(x => x.id === c.id).approved) out = { ...out, ...M.retime(s, c.id, { say, fps: fpsOf(s), again }) }; else notes.push('The voice is ready but not on the timeline: the person has to approve the new words first (Story). Then run voice_chapter again.'); } else notes.push('build_chapter cuts the shots to this voice.');
      caption(s, before, read); out.beats = M.view(s).chapters.find(x => x.id === c.id).beats.filter(b => b.say).map(b => ({ beat: b.id, seconds: b.planned_seconds, voice: b.voice || 'none' })); return out;
    }); if (notes.length) r.notes = [...(r.notes || []), ...notes]; soon(); return r;
  }
  C.commands.voice_chapter = a => voiceChapter(a);
  C.commands.remove_chapter = a => { const r = C.edit(a.project_id, 'Chapter removed', s => M.remove(s, a.chapter_id, { discard: a.discard_changes === true })); soon(); return r; };
  C.commands.check_chapter = async a => { const s = C.stateOf(C.project(a.project_id)), r = M.check(s, a.chapter_id), all = await C.commands.check_project({ project_id: a.project_id }), x = M.range(s, a.chapter_id), ids = new Set([...(s.clips || []).filter(c => c.chapter === a.chapter_id).map(c => c.id), ...['elements', 'overlays', 'audioClips'].flatMap(k => (s[k] || []).filter(e => e.start < x.end && e.end > x.start).map(e => e.id))]); r.problems.push(...(all.problems || []).filter(p => !p.id || ids.has(p.id))); r.ok = !r.problems.some(p => p.severity !== 'info'); return r; };

  // ---------------------------------------------------------------- the button
  const active = () => W()?.active?.() || null, stateNow = id => { const p = W()?.get?.(id); return p?.state || null; };
  function paintButton() {
    const row = q('#vv-editor #v8-timeline-view'), id = active(), s = id && stateNow(id); let b = q('#st23-btn'); if (!row || !s?.story?.chapters?.length) { b?.remove(); return; }
    if (!b) { b = document.createElement('button'); b.id = 'st23-btn'; b.type = 'button'; b.className = 'v17-fb-btn'; b.onclick = () => open(); const after = q('#v17-fb-btn'); after ? after.after(b) : row.prepend(b); }
    const n = M.view(s).chapters.filter(c => !c.approved).length, html = ic('book-open-text') + '<span>Story' + (n ? ' · ' + n : '') + '</span>'; if (b.dataset.n !== String(n)) { b.dataset.n = String(n); b.innerHTML = html; b.title = n ? n + (n === 1 ? ' chapter' : ' chapters') + ' to approve' : 'Story'; b.setAttribute('aria-label', 'Story' + (n ? ', ' + b.title : '')); window.lucide?.createIcons?.(); }
  }
  let t = null; const soon = () => { clearTimeout(t); t = setTimeout(() => { paintButton(); if (box) draw(); }, 60); };
  setInterval(() => { if (!document.hidden) paintButton(); }, 1500);

  // ---------------------------------------------------------------- the window
  let box = null, pics = {}, back = null, shown = '';
  const LABEL = { to_approve: 'To approve', approved: 'Approved', changed: 'Changed', built: 'On the timeline', edited: 'Edited on the timeline', plan_changed: 'Plan changed' };
  function open() {
    const id = active(), s = id && stateNow(id); if (!s?.story) return; close(); back = document.activeElement;
    box = document.createElement('div'); box.className = 'st23'; box.dataset.project = id; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Story'); box.tabIndex = -1;
    box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { document.activeElement?.blur?.(); close(); } if (e.key === 'Tab') { const f = [...box.querySelectorAll('button:not(:disabled),textarea,input')]; if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box)) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } } });
    box.addEventListener('click', click); box.addEventListener('change', change); box.addEventListener('input', e => grow(e.target));
    (q('#visor-app') || document.body).append(box); shown = ''; draw(); box.focus(); load(s);
  }
  function close() { box?.remove(); box = null; shown = ''; back?.focus?.(); back = null; paintButton(); }
  async function load(s) { const ids = [...new Set(s.story.chapters.flatMap(c => c.beats.flatMap(b => b.shots.map(x => x.shot).filter(Boolean))))].filter(x => !(x in pics)); if (!ids.length) return; try { Object.assign(pics, await window.native.wish('library', 'pictures', ids)); shown = ''; draw(); } catch { } }
  const grow = e => { if (e?.tagName === 'TEXTAREA') { e.style.height = 'auto'; e.style.height = e.scrollHeight + 'px'; } };
  function draw() {
    if (!box) return; const id = box.dataset.project, s = stateNow(id); if (!s?.story || active() !== id) return close(); const now = JSON.stringify([s.story, s.clips?.length, talking]); if (now === shown) return; if (box.contains(document.activeElement) && /TEXTAREA|INPUT/.test(document.activeElement.tagName)) return; shown = now;
    const v = M.view(s), open = v.chapters.filter(c => !c.approved), top = box.querySelector('.st23-body')?.scrollTop || 0, pic = x => { const p = pics[x.shot] || ''; return '<span class="st23-shot" title="' + esc(x.text || '') + '">' + (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p) ? '<img alt="' + esc(x.text || 'Shot') + '" src="' + p + '">' : ic('film')) + '</span>'; };
    const area = (c, b, k, label, value) => '<label><span>' + label + '</span><textarea rows="1" data-c="' + esc(c.id) + '" data-b="' + esc(b.id) + '" data-k="' + k + '" aria-label="' + label + '">' + esc(value) + '</textarea></label>';
    box.innerHTML = '<header><h2>' + esc(v.title || 'Story') + '</h2><span class="st23-sub">' + v.chapters.length + (v.chapters.length === 1 ? ' chapter' : ' chapters') + ' · ' + clock(v.seconds) + '</span><span class="st23-grow"></span>' + (open.length ? '<button type="button" class="v-button primary" data-s="all">Approve ' + (open.length === v.chapters.length ? 'all' : open.length) + '</button>' : '') + '<button type="button" class="v-button quiet st23-x" data-s="close" aria-label="Close" title="Close">' + ic('x') + '</button></header><div class="st23-body">' + (v.about ? '<p class="st23-about">' + esc(v.about) + '</p>' : '')
      + v.chapters.map((c, i) => '<section data-c="' + esc(c.id) + '"><div class="st23-head"><span class="st23-n">' + (i + 1) + '</span><input data-c="' + esc(c.id) + '" data-k="chapter" value="' + esc(c.title) + '" maxlength="120" aria-label="Chapter title"><span class="st23-sub">' + clock(c.seconds) + '</span><span class="st23-tag" data-state="' + (c.approved ? c.status : 'open') + '">' + (c.approved || !['built', 'edited'].includes(c.status) ? LABEL[c.status] : 'Plan changed') + '</span>' + (c.approved ? (c.beats.some(b => b.say && b.voice !== 'ready') ? '<button type="button" class="v-button" data-s="voice" data-c="' + esc(c.id) + '"' + (talking ? ' disabled' : '') + '>' + (talking?.id === c.id ? 'Line ' + talking.i + ' of ' + talking.n : c.beats.some(b => b.voice) ? 'Update voice' : 'Add voice') + '</button>' : '') : '<button type="button" class="v-button" data-s="one" data-c="' + esc(c.id) + '">Approve</button>') + '</div>' + (c.about ? '<p class="st23-about">' + esc(c.about) + '</p>' : '')
        + c.beats.map(b => '<div class="st23-beat"><div class="st23-shots">' + (b.shots.map(pic).join('') || '<span class="st23-none">No shots</span>') + '</div><div class="st23-words">' + area(c, b, 'say', 'Narration', b.say) + area(c, b, 'show', 'Picture', b.show) + (b.title ? area(c, b, 'title', 'On screen', b.title) : '') + '</div><span class="st23-sub">' + b.planned_seconds.toFixed(1) + ' s' + (b.voice ? '<i class="st24-voice" data-v="' + b.voice + '" title="' + (b.voice === 'ready' ? 'Voice ready' : 'The voice says the old words') + '">' + ic(b.voice === 'ready' ? 'mic' : 'mic-off') + '</i>' : '') + '</span></div>').join('') + '</section>').join('') + '</div>';
    window.lucide?.createIcons?.(); box.querySelectorAll('textarea').forEach(grow); box.querySelector('.st23-body').scrollTop = top;
  }
  function act(fn, label) { const id = box.dataset.project; try { const s = D.clone(stateNow(id)); fn(s); W().update(id, s, label); } catch (e) { window.visorShell?.notify?.(String(e.message || e)); } setTimeout(draw, 0); }
  function change(e) {
    const { c: cid, b: bid, k } = e.target.dataset || {}; if (!k) return; const value = e.target.value.trim();
    act(s => { const list = D.clone(s.story.chapters), c = list.find(x => x.id === cid); if (k === 'chapter') { if (!value) return; c.title = value; } else c.beats.find(b => b.id === bid)[k] = value; M.save(s, { chapters: list }); }, 'Story changed');
  }
  let talking = null;
  async function talk(id) {
    if (talking) return; document.activeElement?.blur?.(); const project = box.dataset.project; talking = { id, i: 1, n: 1 }; draw();
    try { const r = await voiceChapter({ project_id: project, chapter_id: id }, (i, n) => { talking = { id, i, n }; draw(); }); if (r.notes?.length && M.range(stateNow(project), id)) window.visorShell?.notify?.(r.notes[0]); } catch (e) { window.visorShell?.notify?.(String(e.message || e)); } talking = null; shown = ''; draw();
  }
  function click(e) {
    const b = e.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'close') return close(); if (b.dataset.s === 'voice') return talk(b.dataset.c);
    document.activeElement?.blur?.(); const one = b.dataset.s === 'one' ? [b.dataset.c] : null; act(s => M.approve(s, one), 'Story approved'); soon();
  }
})();
