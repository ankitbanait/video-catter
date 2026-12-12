/* 0.17: Podcast style edit (Styles > Talking head). Order: your footage and assets, then settings, then the script.
   The footage is transcribed on this computer (English or Hindi), the storyboard is made by the style rules
   (src/engines/podcast-style.js) or by the person's own AI, every frame can be commented on and the storyboard redone,
   and "Create the video" makes a new project with editable cards, camera moves and sounds, opened in the editor. */
(() => {
  'use strict';
  const STYLE = 'podcast-edit', STYLE_NAME = 'Podcast style edit';
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const P = () => globalThis.podcastStyleV17, C = () => window.cmdV17, native = window.native;
  const fmt = t => { t = Math.max(0, +t || 0); return Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0'); };
  const PRESET_NAMES = { 'e-number': 'Number card', 'e-pair': 'Label pair', 'e-name': 'Name reveal', 'e-subtitle': 'Two-line subtitle', 'e-three': 'Three-way comparison', 'e-photo': 'Photo title', 'e-note': 'Hand note', 'e-arrow': 'Drawn arrow', 'e-circle': 'Drawn circle' };
  const SOUND_QUERY = { paper: ['paper', 'swoosh', 'whoosh'], pencil: ['pencil', 'scribble', 'click'], pop: ['pop', 'click'] };

  let pod = null;
  const fresh = () => ({ step: 'ask', footage: [], extras: [], shape: '9:16', language: 'en', ai: 'local', script: '', name: '', frames: [], versions: [], problems: [], replies: [], comments: {}, whole: '', remember: {}, lines: [], words: [], cuts: [], duration: 0, fps: 30, busy: '', error: '' });
  async function aiReady() { try { const s = await native.aiState(); const sv = (s.services || []).find(x => x.id === s.provider); return sv && sv.saved && sv.model ? (sv.company || sv.name || 'your AI') : null; } catch { return null; } }
  const lessons = async () => { try { return await native.styles('lessons', STYLE); } catch { return []; } };

  function radio(name, list, value) { return '<div class="j-seg" role="radiogroup">' + list.map(([v, l]) => '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (v === value ? ' checked' : '') + '><span>' + esc(l) + '</span></label>').join('') + '</div>'; }
  const mediaTile = (a, kind) => '<li class="p17-file"><span>' + ic(kind === 'video' ? 'film' : 'image') + ' ' + esc(a.name) + (a.duration ? ' <em>' + fmt(a.duration) + '</em>' : '') + '</span><button type="button" class="v-button quiet" data-p="drop" data-kind="' + kind + '" data-id="' + esc(a.id) + '" aria-label="Remove ' + esc(a.name) + '">' + ic('x') + '</button></li>';

  // ---------- 1. inputs ----------
  async function ask() {
    const ai = await aiReady();
    q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-p="back">' + ic('arrow-left') + ' Styles</button></div>' + window.nativeShell.header(STYLE_NAME, 'Your footage first, then the settings, then the script. Nothing leaves this computer unless you choose your own AI.')
      + '<form class="j-form j17-ask" id="p17-ask"><div class="j17-main">'
      + '<section class="j17-group"><h3><b>1</b> Footage and assets</h3><div class="j-field"><span>Talking-head footage</span><ul class="p17-files">' + pod.footage.map(a => mediaTile(a, 'video')).join('') + '</ul><div class="v-row"><button type="button" class="v-button" data-p="addfoot">' + ic('film') + ' Add footage…</button>' + (pod.footage.length > 1 ? '<small class="v-muted">In this order. Each change of file counts as a jump cut.</small>' : '') + '</div></div>'
      + '<div class="j-field"><span>Logos and pictures <em>optional</em></span><ul class="p17-files">' + pod.extras.map(a => mediaTile(a, 'image')).join('') + '</ul><div class="v-row"><button type="button" class="v-button quiet" data-p="addextra">' + ic('image-plus') + ' Add pictures…</button></div></div></section>'
      + '<section class="j17-group"><h3><b>2</b> Settings</h3><div class="j-field"><span>Language spoken</span>' + radio('p-lang', [['en', 'English'], ['hi', 'Hindi']], pod.language) + '</div>'
      + '<div class="j-field"><span>Shape</span>' + radio('p-shape', [['9:16', '9:16 Reel'], ['16:9', '16:9 Wide']], pod.shape) + '</div>'
      + '<div class="j-field"><span>Who makes the storyboard</span>' + radio('p-ai', [['local', 'The style rules (no AI)'], ['api', ai ? 'My AI (' + ai + ')' : 'My AI (not connected)']], ai ? pod.ai : 'local') + (ai ? '' : '<small class="v-muted">Connect an AI with your own key in <button type="button" class="j-link" data-p="settings">Settings > AI and tools</button> to use it here.</small>') + '</div></section>'
      + '<section class="j17-group"><h3><b>3</b> Script <em class="v-muted">optional</em></h3><label class="j-field"><span>What is said, word for word</span><textarea class="v-input" id="p17-script" rows="5" maxlength="12000" placeholder="Paste the script to fix names and numbers the transcript mishears.">' + esc(pod.script) + '</textarea></label>'
      + '<label class="j-field"><span>Project name</span><input class="v-input" id="p17-name" maxlength="80" value="' + esc(pod.name) + '" placeholder="Podcast edit"></label></section>'
      + '</div><aside class="j17-side"><div class="j17-poster pod p17-mini" aria-hidden="true"><div class="j17-p-bg"></div><div class="j17-p-card"><b>₹4.2 L Cr</b><span>in small caps</span></div></div><h3>' + STYLE_NAME + '</h3><dl class="j17-sum"><dt>Footage</dt><dd>' + (pod.footage.length ? pod.footage.length + ' file' + (pod.footage.length > 1 ? 's' : '') + ', ' + fmt(pod.footage.reduce((n, a) => n + (a.duration || 0), 0)) : 'none yet') + '</dd><dt>Language</dt><dd>' + (pod.language === 'hi' ? 'Hindi' : 'English') + '</dd><dt>Shape</dt><dd>' + pod.shape + '</dd></dl>'
      + '<p class="j-error" id="p17-err" role="alert"' + (pod.error ? '' : ' hidden') + '>' + esc(pod.error) + '</p>'
      + '<button class="v-button primary j17-go" type="submit"' + (pod.footage.length ? '' : ' disabled') + '>' + ic('layout-panel-top') + ' Make the storyboard</button><button type="button" class="v-button quiet" data-p="back">Cancel</button></aside></form>';
    icons();
    const f = q('#p17-ask');
    f.onchange = () => { pod.language = f.querySelector('[name=p-lang]:checked')?.value || 'en'; pod.shape = f.querySelector('[name=p-shape]:checked')?.value || '9:16'; pod.ai = f.querySelector('[name=p-ai]:checked')?.value || 'local'; if (pod.ai === 'api' && !ai) pod.ai = 'local'; };
    f.oninput = () => { pod.script = q('#p17-script').value; pod.name = q('#p17-name').value; };
    f.onsubmit = e => { e.preventDefault(); f.onchange(); f.oninput(); analyse(); };
  }

  // ---------- 2. analysis ----------
  function working(text) { q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-p="back">' + ic('arrow-left') + ' Styles</button></div>' + window.nativeShell.header(pod.name || STYLE_NAME, '') + '<div class="j-panel"><h3>' + ic('loader') + ' ' + esc(text) + '</h3><p class="v-muted">This can take a minute per few minutes of footage.</p><button type="button" class="v-button quiet" data-p="stop">Stop</button></div>'; icons(); }
  async function analyse() {
    pod.error = ''; pod.cancel = false;
    try {
      if (!P()) throw Error('The podcast style is not loaded. Restart Video Catter.');
      pod.lines = []; pod.words = []; pod.cuts = []; let at = 0;
      for (const [i, a] of pod.footage.entries()) {
        working('Listening to ' + a.name + ' (' + (i + 1) + ' of ' + pod.footage.length + ')');
        const lines = await native.transcribe(a.id, { language: pod.language });
        if (pod.cancel) return ask();
        for (const l of lines || []) { pod.lines.push({ ...l, asset: a.id, start: l.start + at, end: l.end + at, src: l }); for (const w of l.words || []) pod.words.push({ text: w.text, start: w.start + at, end: (w.end ?? w.start) + at }); }
        at += a.duration || 0; if (i < pod.footage.length - 1) pod.cuts.push(Math.round(at * 1000) / 1000);
      }
      pod.duration = at; pod.fps = Math.round(pod.footage[0]?.fps || 30);
      if (!pod.words.length) throw Error('No speech was heard in this footage. Check the language and that the video has sound.');
      await plan();
    } catch (e) { pod.error = plain(e); ask(); }
  }
  const input = async () => ({ words: pod.words, lines: pod.lines.map(l => ({ start: l.start, end: l.end, text: l.text })), cuts: pod.cuts, duration: pod.duration, fps: pod.fps, language: pod.language, shape: pod.shape, script: pod.script, lessons: await lessons() });
  async function plan(notes) {
    const inp = await input(); let frames, replies = [];
    if (pod.ai === 'api') {
      working(notes ? 'Your AI is changing the storyboard' : 'Your AI is writing the storyboard');
      const pr = P().prompt(inp);
      const user = notes ? pr.user + '\n\nCurrent storyboard (keep every frame the notes do not mention exactly as it is, same id):\n' + JSON.stringify(pod.frames) + '\n\nReview notes:\n' + notes + '\n\nIn replies, answer each note in one sentence.' : pr.user;
      const r = await native.podcastAi({ system: pr.system, user });
      if (pod.cancel) return board();
      frames = r.frames; replies = r.replies || [];
    } else {
      working('Making the storyboard');
      const extra = notes ? notes.split('\n').map(x => x.replace(/^[-\d.:\s]+/, '').trim()).filter(Boolean) : [];
      frames = P().storyboard({ ...inp, lessons: [...inp.lessons, ...extra] }).frames;
      if (notes) replies = ['Without an AI only these kinds of notes can be applied: bigger or smaller numbers, fewer or more cards, no cards in the first seconds, no camera moves, no sounds, captions on.'];
    }
    const c = P().check(frames, inp);
    const before = pod.frames;
    if (pod.frames.length) pod.versions.push(pod.frames);
    pod.frames = c.frames; pod.problems = c.problems || []; pod.replies = replies; pod.comments = {}; pod.whole = ''; pod.remember = {};
    pod.changed = new Set(pod.frames.filter(f => !before.some(b => b.id === f.id && JSON.stringify(b) === JSON.stringify(f))).map(f => f.id));
    if (!before.length) pod.changed.clear();
    pod.step = 'board'; board();
  }

  // ---------- 3. storyboard ----------
  function still(t) {
    let at = 0; for (const a of pod.footage) { const d = a.duration || 0; if (t < at + d || a === pod.footage.at(-1)) return a.url ? '<video class="p17-still" src="' + esc(a.url) + '#t=' + Math.max(0, t - at + .05).toFixed(2) + '" preload="metadata" muted playsinline aria-hidden="true"></video>' : ''; at += d; }
    return '';
  }
  function frameRow(f, i) {
    const card = f.card, presets = P().PRESETS;
    return '<article class="p17-frame' + (pod.changed?.has(f.id) ? ' changed' : '') + '" data-fid="' + esc(f.id) + '"><div class="p17-pic">' + still(f.t) + (card ? '<div class="p17-over' + (card.cover ? ' cover' : '') + '"><b>' + esc(card.text || '').replace(/\n/g, '<br>') + '</b>' + (card.subtitle ? '<span>' + esc(card.subtitle) + '</span>' : '') + '</div>' : '') + '<span class="p17-t">' + fmt(f.t) + '</span></div>'
      + '<div class="p17-body"><div class="v-row"><strong>' + (i + 1) + '</strong>' + (pod.changed?.has(f.id) ? '<span class="j-badge ok">Changed</span>' : '') + (f.cut != null ? '<span class="j-chip">Covers the cut at ' + fmt(f.cut) + '</span>' : '') + '<span class="v-grow"></span><button type="button" class="v-button quiet" data-p="delframe" aria-label="Delete frame ' + (i + 1) + '">' + ic('trash-2') + '</button></div>'
      + '<p class="p17-line">“' + esc(f.line || '') + '”</p>'
      + '<div class="p17-grid"><label class="j-field"><span>Card</span><select class="v-select" data-k="preset"><option value="">No card (presenter only)</option>' + presets.map(p => '<option value="' + p + '"' + (card?.preset === p ? ' selected' : '') + '>' + esc(PRESET_NAMES[p] || p) + '</option>').join('') + '</select></label>'
      + '<label class="j-field' + (card?.preset === 'e-three' ? ' p17-wide' : '') + '"><span>Text' + (card?.preset === 'e-three' ? ' <em>one per line</em>' : '') + '</span>' + (card?.preset === 'e-three' ? '<textarea class="v-input" rows="3" data-k="text" maxlength="200">' + esc(card?.text || '') + '</textarea>' : '<input class="v-input" data-k="text" maxlength="200" value="' + esc(card?.text || '') + '">') + '</label>'
      + '<label class="j-field"><span>Small line</span><input class="v-input" data-k="subtitle" maxlength="120" value="' + esc(card?.subtitle || '') + '"></label>'
      + '<label class="j-field"><span>Camera</span><select class="v-select" data-k="camera">' + [['', 'Still'], ['push-in', 'Push in'], ['pull-back', 'Pull back']].map(([v, l]) => '<option value="' + v + '"' + ((f.camera || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>'
      + '<label class="j-field"><span>Sound</span><select class="v-select" data-k="sound">' + [['', 'None'], ['paper', 'Paper'], ['pop', 'Pop'], ['pencil', 'Pencil']].map(([v, l]) => '<option value="' + v + '"' + ((f.sound || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>'
      + '<label class="j-check"><input type="checkbox" data-k="cover"' + (card?.cover ? ' checked' : '') + '> Full frame</label></div>'
      + (f.reason ? '<small class="v-muted">' + esc(f.reason) + '</small>' : '') + '</div>'
      + '<div class="p17-note"><textarea class="v-input j17-comment" rows="2" maxlength="400" data-c="' + esc(f.id) + '" placeholder="Comment on this frame">' + esc(pod.comments[f.id] || '') + '</textarea><label class="j-check"><input type="checkbox" data-r="' + esc(f.id) + '"' + (pod.remember[f.id] ? ' checked' : '') + '> Remember for next time</label></div></article>';
  }
  async function board() {
    const ai = await aiReady(), v = pod.versions.length + 1;
    q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-p="back">' + ic('arrow-left') + ' Styles</button></div>' + window.nativeShell.header(esc(pod.name || STYLE_NAME), fmt(pod.duration) + ' · ' + pod.shape + ' · ' + (pod.language === 'hi' ? 'Hindi' : 'English') + ' · ' + (pod.ai === 'api' ? 'storyboard by your AI' : 'storyboard by the style rules'))
      + '<ol class="j-steps"><li class="now"><b>1</b>Storyboard</li><li><b>2</b>Build</li><li><b>3</b>In the editor</li></ol>'
      + '<section class="j-panel j17-board"><div class="v-row"><h3>Storyboard <span class="j-badge">v' + v + '</span></h3>' + (pod.versions.length ? '<button type="button" class="v-button quiet" data-p="undo">' + ic('undo-2') + ' Back to v' + (v - 1) + '</button>' : '') + '</div>'
      + '<p class="v-muted">' + pod.frames.length + ' frames over ' + fmt(pod.duration) + '. Change any card directly, or comment and redo the storyboard. Nothing is built until you press Create the video.</p>'
      + (pod.replies.length ? '<div class="j17-replies"><h4>' + ic('message-square') + ' What changed</h4><ul>' + pod.replies.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>' : '')
      + (pod.problems.length ? '<div class="p17-problems" role="status"><h4>' + ic('triangle-alert') + ' Worth a look</h4><ul>' + pod.problems.map(p => '<li>' + esc(typeof p === 'string' ? p : p.text || p.message || JSON.stringify(p)) + '</li>').join('') + '</ul></div>' : '')
      + '<label class="j-field"><span>About the whole video</span><textarea class="v-input" id="p17-whole" rows="2" maxlength="600" placeholder="For example: fewer cards, bigger numbers">' + esc(pod.whole) + '</textarea></label>'
      + '<div class="p17-frames">' + pod.frames.map(frameRow).join('') + '</div></section>'
      + '<p class="j-error" id="p17-err" role="alert"' + (pod.error ? '' : ' hidden') + '>' + esc(pod.error) + '</p>'
      + '<div class="v-row j-actions"><button type="button" class="v-button" data-p="redo">' + ic('refresh-cw') + (ai && pod.ai === 'api' ? ' Redo with my comments' : ' Redo with the rules') + '</button><button type="button" class="v-button primary" data-p="create">' + ic('clapperboard') + ' Create the video</button></div>';
    icons(); pod.error = '';
    const box = q('.p17-frames');
    box.oninput = box.onchange = e => {
      const el = e.target, row = el.closest('[data-fid]'); if (!row) return; const f = pod.frames.find(x => x.id === row.dataset.fid); if (!f) return;
      if (el.dataset.c) { pod.comments[f.id] = el.value; return; } if (el.dataset.r) { pod.remember[f.id] = el.checked; return; }
      const k = el.dataset.k; if (!k) return;
      if (k === 'camera' || k === 'sound') f[k] = el.value || null;
      else if (k === 'preset') { f.card = el.value ? { ...(f.card || { text: (f.line || '').split(' ').slice(0, 3).join(' ').toUpperCase() }), preset: el.value } : null; if (e.type === 'change') board(); }
      else if (f.card) { if (k === 'cover') f.card.cover = el.checked; else f.card[k] = el.value; }
    };
    q('#p17-whole').oninput = e => { pod.whole = e.target.value; };
  }
  async function rememberAll() {
    const add = Object.keys(pod.remember).filter(id => pod.remember[id] && (pod.comments[id] || '').trim()).map(id => pod.comments[id].trim());
    if (add.length) { try { await native.styles('saveLessons', STYLE, [...await lessons(), ...add]); } catch { } }
  }
  async function redo() {
    const notes = [pod.whole.trim() && '- Whole video: ' + pod.whole.trim(), ...pod.frames.map((f, i) => (pod.comments[f.id] || '').trim() && '- Frame ' + (i + 1) + ' (id ' + f.id + ', at ' + fmt(f.t) + '): ' + pod.comments[f.id].trim())].filter(Boolean).join('\n');
    await rememberAll();
    try { await plan(notes || null); } catch (e) { pod.error = plain(e); board(); }
  }

  // ---------- 4. build ----------
  async function create() {
    if (!C()) { pod.error = 'The editor is not ready. Restart Video Catter.'; return board(); }
    await rememberAll(); working('Building your video');
    try {
      const cmd = C().commands, name = (pod.name || '').trim() || (pod.footage[0]?.name || 'Podcast edit').replace(/\.[^.]+$/, '') + ' (podcast edit)';
      const d = cmd.create_draft({ name: name.slice(0, 80), assets: pod.footage, canvas: pod.shape, style: STYLE_NAME });
      const id = d.project_id;
      if (pod.extras.length) cmd.import_media({ project_id: id, assets: pod.extras, add_to_timeline: false });
      let built = null;
      await C().edit(id, STYLE_NAME, s => {
        s.transcript = pod.lines.map(l => l.src || l);
        built = P().build(s, pod.frames, { fps: pod.fps });
        return { added: built.added.length };
      });
      // sounds from your library or the built-in set, quieter under speech
      const found = {};
      for (const snd of built?.sounds || []) {
        const kind = snd.sound || snd.kind; if (!SOUND_QUERY[kind]) continue;
        if (found[kind] === undefined) { found[kind] = null; for (const word of SOUND_QUERY[kind]) { try { const r = await native.soundSearch({ query: word, kind: 'sfx', limit: 1 }); const hit = (r.items || r)[0]; if (hit) { found[kind] = hit.id; break; } } catch { } } }
        if (found[kind]) { try { await cmd.add_sound({ project_id: id, sound_id: found[kind], time: snd.t, volume: 30 }); } catch { } }
      }
      pod.step = 'done'; pod.projectId = id;
      await window.nativeShell.workspace.open(id);
      document.querySelector('.v-nav [data-route=editor]')?.click();
    } catch (e) { pod.error = plain(e); board(); }
  }

  // ---------- actions ----------
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b || !b.closest('#v-content') || !pod) return; e.preventDefault();
    const a = b.dataset.p;
    if (a === 'back') { pod.cancel = true; native.podcastAiCancel?.().catch(() => { }); pod = null; return document.querySelector('.v-nav [data-route=styles]')?.click(); }
    if (a === 'stop') { pod.cancel = true; native.podcastAiCancel?.().catch(() => { }); return pod.frames.length ? board() : ask(); }
    if (a === 'settings') return window.openSettingsV17?.('ai');
    if (a === 'addfoot' || a === 'addextra') { try { const got = await native.pick(a === 'addfoot' ? ['video'] : ['image']); const list = (got || []).filter(x => a === 'addfoot' ? x.kind === 'video' : x.kind === 'image'); const into = a === 'addfoot' ? pod.footage : pod.extras; for (const x of list) if (!into.some(y => y.id === x.id)) into.push(x); if (!pod.name && pod.footage[0]) pod.name = pod.footage[0].name.replace(/\.[^.]+$/, ''); } catch (err) { pod.error = plain(err); } return ask(); }
    if (a === 'drop') { const into = b.dataset.kind === 'video' ? pod.footage : pod.extras, i = into.findIndex(x => x.id === b.dataset.id); if (i >= 0) into.splice(i, 1); return ask(); }
    if (a === 'delframe') { const id = b.closest('[data-fid]')?.dataset.fid; pod.frames = pod.frames.filter(f => f.id !== id); return board(); }
    if (a === 'undo') { if (pod.versions.length) { pod.frames = pod.versions.pop(); pod.changed = new Set(); pod.replies = []; } return board(); }
    if (a === 'redo') return redo();
    if (a === 'create') return create();
  });
  // 0.18: Chat with AI hands over its plan (script, shape, language, name)
  globalThis.podcastV17 = { start(pre) { pod = fresh(); if (pre && typeof pre === 'object') { if (typeof pre.script === 'string') pod.script = pre.script.slice(0, 12000); if (['9:16', '16:9'].includes(pre.shape)) pod.shape = pre.shape; if (['en', 'hi'].includes(pre.language)) pod.language = pre.language; if (typeof pre.name === 'string') pod.name = pre.name.slice(0, 80); } ask(); }, state: () => pod };
})();
