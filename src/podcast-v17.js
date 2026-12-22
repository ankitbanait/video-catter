/* 0.17: Podcast style edit (Styles > Talking head). Order: your footage and assets, then settings, then the script.
   The footage is transcribed on this computer (English or Hindi), the storyboard is made by the style rules
   (src/engines/podcast-style.js) or by the person's own AI, every frame can be commented on and the storyboard redone,
   and "Create the video" makes a new project with editable cards, camera moves and sounds, opened in the editor. */
(() => {
  'use strict';
  const STYLE = 'podcast-edit', STYLE_NAME = 'Podcast style edit';
  /* 0.21: these pages are drawn again by progress events and timers. When the person has moved to another page (Settings, Home), the drawing goes to a spare element instead of replacing that page. */
  const offPageV21 = document.createElement('div');
  const q = s => s === '#v-content' && window.nativeShell?.currentRoute && window.nativeShell.currentRoute() !== 'styles' ? offPageV21 : document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const P = () => globalThis.podcastStyleV17, C = () => window.cmdV17, native = window.native;
  const fmt = t => { t = Math.max(0, +t || 0); return Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0'); };
  // sound effects: searches tried in turn (names in the Catter packs first, then plainer words); a pencil is a longer
  // writing sound cut to the line being drawn, so it is not lined up on its loudest moment
  const SOUND_QUERY = { paper: ['paper whoosh', 'paper drag', 'soft whoosh', 'paper'], pencil: ['writes', 'pencil', 'scribble', 'marker'], pop: ['pop up', 'bubble pop', 'pop', 'click'], whoosh: ['quick whoosh soft', 'soft whoosh', 'whoosh', 'swoosh'], tick: ['select confirm', 'click ui', 'tick', 'click'] };
  const SOUND_FIT = { pencil: { max: 15, secs: 1.1, after: .3, hit: false, only: /writ|pencil|pen\b|marker|scribbl/i } };
  async function findSounds(kind, limit) {
    const fit = SOUND_FIT[kind] || {};
    for (const word of SOUND_QUERY[kind] || []) { try { const r = await native.soundSearch({ query: word, kind: 'sfx', limit: limit + 4, maxDuration: fit.max || 4 }); const ids = (r.items || r).filter(x => !fit.only || fit.only.test(x.name || '')).slice(0, limit).map(x => x.id); if (ids.length) return ids; } catch { } }
    return [];
  }

  let pod = null;
  const fresh = () => ({ step: 'ask', footage: [], extras: [], shape: '9:16', language: 'en', ai: null, pace: 'balanced', edit: { pauses: true, retakes: true, punch: true, camera: true, colour: true, voice: true }, sfx: true, music: true, mood: 'auto', sel: 0, undo: [], script: '', name: '', frames: [], versions: [], problems: [], replies: [], comments: {}, whole: '', remember: {}, lines: [], words: [], cuts: [], duration: 0, fps: 30, busy: '', error: '' });
  async function aiReady() { try { const s = await native.aiState(); const sv = (s.services || []).find(x => x.id === s.provider); if (sv && sv.saved && sv.model) return sv.company || sv.name || 'your AI'; } catch { }
    /* 0.19.1: no key: the background assistant chosen in Settings > AI and tools writes the storyboard */
    try { const st = await native.assistants?.('state'), a = st?.agents.find(x => x.state === 'ready' && x.chat && x.id === st.agent) || st?.agents.find(x => x.state === 'ready' && x.chat); return a ? a.name : null; } catch { return null; } }
  const lessons = async () => { try { return await native.styles('lessons', STYLE); } catch { return []; } };

  function radio(name, list, value) { return '<div class="j-seg" role="radiogroup">' + list.map(([v, l]) => '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (v === value ? ' checked' : '') + '><span>' + esc(l) + '</span></label>').join('') + '</div>'; }

  // ---------- 1. the brief ----------
  const MOODS = [['auto', 'Let the app pick'], ['upbeat', 'Upbeat'], ['calm', 'Calm'], ['inspiring', 'Inspiring'], ['corporate', 'Corporate'], ['lofi', 'Lo-fi']];
  const ROLES = [['screen', 'App screen'], ['logo', 'Logo'], ['other', 'Other']];
  const shapeOk = a => { if (!(a.width > 0 && a.height > 0)) return null; const want = pod.shape === '16:9' ? 16 / 9 : 9 / 16; return Math.abs(a.width / a.height / want - 1) <= .12; };
  const thumb19 = a => a.url ? '<video src="' + esc(a.url) + '#t=0.6" preload="metadata" muted playsinline tabindex="-1" aria-hidden="true"></video>' : '<i>' + ic('film') + '</i>';
  const footTile = a => { const ok = shapeOk(a); return '<li class="p19-clip"><div class="p19-clip-pic">' + thumb19(a) + (a.duration ? '<em>' + fmt(a.duration) + '</em>' : '') + '</div><div class="p19-clip-info"><b title="' + esc(a.name) + '">' + esc(a.name) + '</b>' + (ok === null ? '' : '<span class="p18-chip' + (ok ? ' ok' : '') + '">' + ic(ok ? 'check' : 'crop') + (ok ? ' Fits ' + pod.shape : ' Will be cropped to ' + pod.shape) + '</span>') + '</div><button type="button" class="v-button quiet p19-x" data-p="drop" data-kind="video" data-id="' + esc(a.id) + '" aria-label="Remove ' + esc(a.name) + '">' + ic('x') + '</button></li>'; };
  const picTile = a => '<li class="p19-pic">' + (a.url ? '<img src="' + esc(a.url) + '" alt="">' : '<i>' + ic('image') + '</i>') + '<b title="' + esc(a.name) + '">' + esc(a.name) + '</b><select class="v-select p18-role" data-role-id="' + esc(a.id) + '" aria-label="What ' + esc(a.name) + ' is">' + ROLES.map(([v, l]) => '<option value="' + v + '"' + ((a.role || 'other') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><button type="button" class="v-button quiet p19-x" data-p="drop" data-kind="image" data-id="' + esc(a.id) + '" aria-label="Remove ' + esc(a.name) + '">' + ic('x') + '</button></li>';
  const tick = (id, on, icon, label) => '<label class="p19-sw"><span class="p19-sw-ic">' + ic(icon) + '</span><span class="p19-sw-l">' + label + '</span><input type="checkbox" role="switch" id="' + id + '"' + (on ? ' checked' : '') + '></label>';
  const seg19 = (name, list, value, off) => '<div class="j-seg p19-seg" role="radiogroup">' + list.map(([v, l, pre]) => '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (v === value ? ' checked' : '') + (off && off === v ? ' disabled' : '') + '><span>' + (pre || '') + esc(l) + '</span></label>').join('') + '</div>';
  const PACE = { calm: 'Calm', balanced: 'Balanced', punchy: 'Punchy' };
  function sideHtml() {
    const a0 = pod.footage[0], total = pod.footage.reduce((n, a) => n + (a.duration || 0), 0);
    const edits = [pod.edit.pauses && 'Pauses', pod.edit.retakes && 'Retakes', pod.edit.punch && 'Closer cuts', pod.edit.camera && 'Camera'].filter(Boolean);
    const row = (icon, k, v) => '<li><span>' + ic(icon) + ' ' + k + '</span><b>' + esc(v) + '</b></li>';
    return '<div class="p19-prev" data-shape="' + pod.shape + '" aria-hidden="true"><div class="p19-frame">' + (a0?.url ? '<video src="' + esc(a0.url) + '#t=0.6" preload="metadata" muted playsinline tabindex="-1"></video>' : '<div class="p19-frame-bg"></div>') + '<div class="p19-card"><b>₹4.2 L Cr</b><span>in small caps</span></div></div></div>'
      + '<h3>' + STYLE_NAME + '</h3><ul class="p19-sum">'
      + row('film', 'Footage', pod.footage.length ? pod.footage.length + ' file' + (pod.footage.length > 1 ? 's' : '') + (total ? ', ' + fmt(total) : '') : 'None yet')
      + row('ratio', 'Shape', pod.shape === '9:16' ? '9:16 Reel' : '16:9 Wide') + row('gauge', 'Pace', PACE[pod.pace])
      + row('scissors', 'Edits', edits.join(', ') || 'None') + row('audio-lines', 'Sound', [pod.sfx && 'Effects', pod.music && 'Music'].filter(Boolean).join(' and ') || 'Voice only') + '</ul>'
      + '<p class="j-error" id="p17-err" role="alert"' + (pod.error ? '' : ' hidden') + '>' + esc(pod.error) + '</p>'
      + '<button class="v-button primary j17-go" type="submit"' + (pod.footage.length && pod.ai ? '' : ' disabled') + '>' + ic('layout-panel-top') + ' Make the storyboard</button><button type="button" class="v-button quiet" data-p="back">Cancel</button>';
  }
  async function ask(focus) {
    const ai = await aiReady();
    // 0.19.1: Styles need an AI; your AI writes the storyboard
    pod.ai = ai ? 'api' : null; pod.aiName = ai || null;
    q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-p="back">' + ic('arrow-left') + ' Edit styles</button></div>' + window.nativeShell.header(STYLE_NAME, '')
      + (ai ? '' : '<div class="j-panel s25-need" role="alert"><p class="j-error">Styles need an AI. Connect your AI.</p><button type="button" class="v-button primary" data-p="settings">' + ic('plug') + ' Connect an AI</button></div>')
      + '<form class="j-form j17-ask p19-ask" id="p17-ask"><div class="j17-main">'
      + '<section class="j17-group"><h3><b>1</b> Footage</h3>'
      + (pod.footage.length ? '<ul class="p19-clips">' + pod.footage.map(footTile).join('') + '<li><button type="button" class="p19-add" data-p="addfoot">' + ic('plus') + '<span>Add another clip</span></button></li></ul>' + (pod.footage.length > 1 ? '<small class="v-muted">Clips play in this order</small>' : '')
        : '<button type="button" class="p19-drop" data-p="addfoot"><span class="p19-drop-ic">' + ic('clapperboard') + '</span><b>Add your talking-head video</b><span class="v-button primary">' + ic('plus') + ' Choose video</span></button>')
      + '<div class="p19-pics"><div class="p19-pics-head"><span>App screens and logos <em>optional</em></span><button type="button" class="v-button quiet" data-p="addextra">' + ic('image-plus') + ' Add pictures</button></div>' + (pod.extras.length ? '<ul class="p19-piclist">' + pod.extras.map(picTile).join('') + '</ul>' : '') + '</div></section>'
      + '<section class="j17-group"><h3><b>2</b> The video</h3><div class="p18-2col">'
      + '<div class="j-field"><span>Shape</span>' + seg19('p-shape', [['9:16', '9:16 Reel', '<i class="p19-glyph tall"></i>'], ['16:9', '16:9 Wide', '<i class="p19-glyph wide"></i>']], pod.shape) + '</div>'
      + '<div class="j-field"><span>Language spoken</span>' + seg19('p-lang', [['en', 'English'], ['hi', 'Hindi']], pod.language) + '</div>'
      + '<div class="j-field"><span>Pace</span>' + seg19('p-pace', [['calm', 'Calm'], ['balanced', 'Balanced'], ['punchy', 'Punchy']], pod.pace) + '</div>'
      + '</div></section>'
      + '<section class="j17-group"><h3><b>3</b> Edit for me</h3><div class="p19-sws">'
      + tick('p18-pauses', pod.edit.pauses, 'scissors', 'Trim long pauses') + tick('p18-retakes', pod.edit.retakes, 'rotate-ccw', 'Remove retakes')
      + tick('p18-punch', pod.edit.punch, 'zoom-in', 'Cut to a closer shot') + tick('p18-camera', pod.edit.camera, 'video', 'Camera moves')
      + tick('p18-colour', pod.edit.colour !== false, 'palette', 'Correct the colour') + tick('p18-voice', pod.edit.voice !== false, 'mic', 'Clean the voice')
      + tick('p18-sfx', pod.sfx, 'audio-lines', 'Sound effects') + tick('p18-music', pod.music, 'music', 'Music under the voice') + '</div>'
      + '<label class="j-field p18-mood p19-mood"' + (pod.music ? '' : ' hidden') + '><span>Music mood</span><select class="v-select" id="p18-mood">' + MOODS.map(([v, l]) => '<option value="' + v + '"' + (pod.mood === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></section>'
      + '<section class="j17-group"><h3><b>4</b> Script and name <em class="v-muted">optional</em></h3><label class="j-field"><span>What is said, word for word</span><textarea class="v-input" id="p17-script" rows="4" maxlength="12000" placeholder="Fixes names and numbers the transcript mishears">' + esc(pod.script) + '</textarea></label>'
      + '<label class="j-field"><span>Project name</span><input class="v-input" id="p17-name" maxlength="80" value="' + esc(pod.name) + '" placeholder="Podcast edit"></label></section>'
      + '</div><aside class="j17-side p19-side" id="p19-side">' + sideHtml() + '</aside></form>';
    icons();
    const f = q('#p17-ask');
    // the page itself cannot keep a sticky column, so the form fills the window and the left column scrolls inside it
    const keep = pod.askScroll || 0; f.style.setProperty('--p19-top', Math.round(f.getBoundingClientRect().top + (document.scrollingElement?.scrollTop || 0)) + 'px');
    const main = f.querySelector('.j17-main'); main.scrollTop = keep; main.onscroll = () => { pod.askScroll = main.scrollTop; };
    if (focus) f.querySelector('[name="' + focus + '"]:checked')?.focus({ preventScroll: true });
    f.onchange = e => {
      const shape = pod.shape;
      pod.language = f.querySelector('[name=p-lang]:checked')?.value || 'en'; pod.shape = f.querySelector('[name=p-shape]:checked')?.value || '9:16'; pod.pace = f.querySelector('[name=p-pace]:checked')?.value || 'balanced';
      pod.edit = { pauses: q('#p18-pauses').checked, retakes: q('#p18-retakes').checked, punch: q('#p18-punch').checked, camera: q('#p18-camera').checked, colour: q('#p18-colour').checked, voice: q('#p18-voice').checked };
      pod.sfx = q('#p18-sfx').checked; pod.music = q('#p18-music').checked; pod.mood = q('#p18-mood').value;
      const r = e?.target?.dataset?.roleId; if (r) { const x = pod.extras.find(y => y.id === r); if (x) x.role = e.target.value; }
      if (e && shape !== pod.shape) { ask('p-shape'); return; }
      const mood = f.querySelector('.p18-mood'); if (mood) mood.hidden = !pod.music;
      if (e) { q('#p19-side').innerHTML = sideHtml(); icons(); }
    };
    f.oninput = () => { pod.script = q('#p17-script').value; pod.name = q('#p17-name').value; };
    /* 0.21: the film's AI model is chosen on this form; a new choice reads the AI again */
    globalThis.chatV18?.modelRows?.(f.querySelector('.j17-main'), { onBrain: () => ask() });
    f.onsubmit = e => { e.preventDefault(); if (!pod.ai) return; f.onchange(); f.oninput(); analyse(); };
  }

  // ---------- 2. analysis ----------
  function working(text) { q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-p="back">' + ic('arrow-left') + ' Edit styles</button></div>' + window.nativeShell.header(pod.name || STYLE_NAME, '') + '<div class="j-panel"><h3>' + ic('loader') + ' ' + esc(text) + '</h3><p class="v-muted">This can take a minute per few minutes of footage.</p><button type="button" class="v-button quiet" data-p="stop">Stop</button></div>'; icons(); }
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
      if (pod.words.length < 3) throw Error('No speech was heard in this footage. Check the language and that the video has sound.');
      pod.layout = await findLayout();
      await plan();
    } catch (e) { pod.error = plain(e); ask(); }
  }
  const input = async () => ({ words: pod.words, lines: pod.lines.map(l => ({ start: l.start, end: l.end, text: l.text })), cuts: pod.cuts, duration: pod.duration, fps: pod.fps, language: pod.language, shape: pod.shape, script: pod.script, pace: pod.pace, punch: pod.edit.punch, lessons: [...await lessons(), ...(pod.edit.camera ? [] : ['no camera moves']), ...(pod.sfx ? [] : ['no sounds'])] });
  async function plan(notes) {
    const inp = await input(); let frames, replies = [];
    if (pod.ai === 'api') {
      const who = pod.aiName && !/^your AI$/i.test(pod.aiName) ? pod.aiName : 'Your AI'; working(who + (notes ? ' is changing the storyboard' : ' is writing the storyboard') + (/Antigravity|OpenCode|Codex/.test(who) ? '. This can take a few minutes.' : ''));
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
    pod.sel = Math.min(pod.sel || 0, Math.max(0, pod.frames.length - 1)); pod.undo = []; autoPictures();
    pod.step = 'board'; board();
  }

  // Where the person is in the first footage file (Mac only), so cards are placed beside or above them, never on the
  // face. Used only when the footage has the same shape as the video; otherwise the default places are kept.
  async function findLayout() {
    const a = pod.footage[0]; if (!a || !(a.width > 0 && a.height > 0)) return null;
    const want = pod.shape === '16:9' ? 16 / 9 : 9 / 16; if (Math.abs(a.width / a.height / want - 1) > .12) return null;
    try {
      working('Finding the person'); const h = await native.heads(a.id, 0, Math.min(a.duration || 0, 6));
      const med = list => { const m = k => { const v = list.map(b => b[k]).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; }; return { x: m(0), y: m(1), w: m(2), h: m(3) }; };
      const people = (h.frames || []).map(f => f.people?.[0]).filter(Boolean), faces = (h.frames || []).map(f => f.faces?.[0]).filter(Boolean);
      if (people.length < 3) return null; return { person: med(people), ...(faces.length >= 3 ? { face: med(faces) } : {}) };
    } catch { return null; }
  }

  // ---------- 3. storyboard: every frame drawn as it will look in the video, edited in place ----------
  const KINDS = [['', 'Presenter only', 'user-round'], ['e-subtitle', 'Headline', 'heading'], ['e-icon', 'Headline + icon', 'badge-check'], ['e-pair', 'Two labels', 'rows-2'], ['e-number', 'Number', 'hash'], ['e-stat', 'Number + icons', 'users'], ['e-name', 'Name', 'id-card'], ['e-three', 'Three things', 'list'], ['e-check', 'Checklist', 'list-checks'], ['e-phone', 'Phone', 'smartphone'], ['e-chart', 'Chart', 'chart-line'], ['e-note', 'Hand note', 'pen-line']];
  const PAPERS = [['#51B8A6', 'Mint'], ['#F58D8D', 'Coral'], ['#F5EBD6', 'Cream'], ['#FFFFFF', 'White']], PAPER_KINDS = ['e-number', 'e-icon', 'e-stat', 'e-chart', 'e-pair'];
  const CAMS = [['', 'Still'], ['push-in', 'Push in'], ['pull-back', 'Pull back'], ['punch', 'Cut closer']], SNDS = [['', 'None'], ['paper', 'Paper'], ['pop', 'Pop'], ['whoosh', 'Whoosh'], ['tick', 'Tick'], ['pencil', 'Pencil']];
  const ratio = () => pod.shape === '16:9' ? '16/9' : '9/16';
  const srcAt = t => { let at = 0; for (const a of pod.footage) { const d = a.duration || 0; if (t < at + d || a === pod.footage.at(-1)) return { a, local: Math.max(0, Math.min(Math.max(0, d - .05), t - at)) }; at += d; } return null; };
  const words = f => { const l = pod.lines.find(l => f.t >= l.start - .05 && f.t <= l.end + .05); return l ? pod.words.filter(w => w.start >= l.start - .01 && w.start <= l.end + .01) : pod.words.filter(w => Math.abs(w.start - f.t) < 3); };
  const cur = () => pod.frames[Math.max(0, Math.min(pod.frames.length - 1, pod.sel || 0))];
  // the same build the draft uses, on a stand-in project, so the frames here match the video
  function preview() {
    const st = { ratio: ratio(), speed: 1, clips: [{ id: 'pv', asset: 'pv', start: 0, end: Math.max(.5, pod.duration) }], elements: [], assets: [] };
    try { P().build(st, pod.frames, { fps: pod.fps, layout: pod.layout }); } catch { }
    for (const e of st.elements) { const x = pod.extras.find(a => a.id === e.image); if (x?.url) e._imageUrl = x.url; }
    return { byFrame: new Map(st.elements.map(e => [e.frameId, e])), motion: st.clips[0].motion || null };
  }
  function camAt(m, t) { const K = globalThis.keyframesV17; if (!m || !K) return { s: 1, y: 0 }; return { s: (K.valueAt(m.scale || [], t) ?? 100) / 100, y: K.valueAt(m.y || [], t) ?? 0 }; }
  const restTime = e => e.start + Math.max(.2, Math.min(1.7, (e.end - e.start) - .45));
  function drawCard(stage, e, time) {
    stage.querySelector('.p18-layer')?.remove(); if (!e || !window.cardStageV18) return null;
    const layer = document.createElement('div'); layer.className = 'p18-layer'; stage.append(layer);
    window.cardStageV18.build(layer, e, ratio()); window.cardStageV18.frame(layer, e, ratio(), time ?? restTime(e)); return layer;
  }
  // stills for the filmstrip: one hidden video per file, seeked in turn
  const stillCache = new Map(); let stillQueue = Promise.resolve(); const grabbers = {};
  function still(t) {
    const k = Math.round(t * 10); if (stillCache.has(k)) return stillCache.get(k);
    const p = stillQueue = stillQueue.then(() => new Promise(res => {
      const s = srcAt(t); if (!s?.a?.url) return res(null);
      const v = grabbers[s.a.id] || (grabbers[s.a.id] = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', src: s.a.url }));
      const done = ok => { clearTimeout(tm); v.removeEventListener('seeked', on); if (!ok || !v.videoWidth) return res(null); const c = document.createElement('canvas'), w = 360; c.width = w; c.height = Math.round(w * v.videoHeight / v.videoWidth); try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); } catch { return res(null); } res(c); };
      const on = () => done(true), tm = setTimeout(() => done(false), 4000);
      v.addEventListener('seeked', on); const go = () => { v.currentTime = s.local + .04; }; if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
    }));
    stillCache.set(k, p); return p;
  }
  function paintStill(cv, c) { if (!c || !cv) return; const box = cv.parentElement.getBoundingClientRect(), w = Math.max(40, Math.round(box.width * 2)), h = Math.max(40, Math.round(box.height * 2)); cv.width = w; cv.height = h; const g = cv.getContext('2d'), k = Math.max(w / c.width, h / c.height); g.drawImage(c, (w - c.width * k) / 2, (h - c.height * k) / 2, c.width * k, c.height * k); }
  function snap() { pod.undo = pod.undo || []; pod.undo.push(JSON.stringify(pod.frames)); if (pod.undo.length > 60) pod.undo.shift(); }
  function edit(fn, full) { const f = cur(); if (!f) return; snap(); fn(f); pod.changed?.add(f.id); if (full) board(); else refresh(); }

  async function board() {
    const ai = await aiReady(), v = pod.versions.length + 1, f = cur(), wide = pod.shape === '16:9';
    stopPlay();
    q('#v-content').innerHTML = '<div class="p18-top"><button class="v-button quiet" data-p="back">' + ic('arrow-left') + ' Edit styles</button><div class="p18-title"><h2>' + esc(pod.name || STYLE_NAME) + ' <span class="j-badge">Storyboard v' + v + '</span></h2><small>' + fmt(pod.duration) + ' · ' + pod.shape + ' · ' + (pod.language === 'hi' ? 'Hindi' : 'English') + ' · ' + pod.frames.length + ' frames</small></div>'
      + (pod.versions.length ? '<button type="button" class="v-button quiet" data-p="undo">' + ic('history') + ' Back to v' + (v - 1) + '</button>' : '')
      + '<button type="button" class="v-button" data-p="redo">' + ic('refresh-cw') + (ai && pod.ai === 'api' ? ' Redo with my notes' : ' Redo with the rules') + '</button><button type="button" class="v-button primary" data-p="create">' + ic('clapperboard') + ' Build the draft</button></div>'
      + (pod.replies.length ? '<div class="j17-replies"><h4>' + ic('message-square') + ' What changed</h4><ul>' + pod.replies.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>' : '')
      + (pod.problems.length ? '<div class="p17-problems" role="status"><h4>' + ic('triangle-alert') + ' Worth a look</h4><ul>' + pod.problems.map(p => '<li>' + esc(typeof p === 'string' ? p : p.text || p.message || JSON.stringify(p)) + '</li>').join('') + '</ul></div>' : '')
      + '<p class="j-error" id="p17-err" role="alert"' + (pod.error ? '' : ' hidden') + '>' + esc(pod.error) + '</p>'
      + '<div class="p18-board' + (wide ? ' wide' : '') + '"><div class="p18-left">'
      + '<div class="p18-stagewrap"><div class="p18-stage" id="p18-stage" style="aspect-ratio:' + (wide ? '16/9' : '9/16') + '"><video class="p18-video" id="p18-video" playsinline preload="auto"></video></div></div>'
      + '<div class="p18-tools"><button type="button" class="v-button quiet" data-p="prev" aria-label="Previous frame">' + ic('chevron-left') + '</button><button type="button" class="v-button" data-p="play" id="p18-play">' + ic('play') + ' Play this beat</button><button type="button" class="v-button quiet" data-p="next" aria-label="Next frame">' + ic('chevron-right') + '</button><span class="v-grow"></span>'
      + '<button type="button" class="v-button quiet" data-p="sbundo"' + (pod.undo?.length ? '' : ' disabled') + '>' + ic('undo-2') + ' Undo</button><button type="button" class="v-button quiet" data-p="addframe">' + ic('plus') + ' Frame</button></div>'
      + '<p class="p18-said" id="p18-said"></p>'
      + '<div class="p18-strip" id="p18-strip" role="listbox" aria-label="Frames">' + pod.frames.map((x, i) => '<div tabindex="0" role="option" class="p18-thumb' + (i === pod.sel ? ' sel' : '') + (pod.changed?.has(x.id) ? ' changed' : '') + '" data-p="pick" data-i="' + i + '" aria-selected="' + (i === pod.sel) + '" style="aspect-ratio:' + (wide ? '16/9' : '9/16') + '"><canvas aria-hidden="true"></canvas><span class="p18-mini"></span><span class="p18-tt">' + (i + 1) + ' · ' + fmt(x.t) + (x.camera ? ' ' + ic(x.camera === 'pull-back' ? 'zoom-out' : 'zoom-in') : '') + '</span></div>').join('') + '</div>'
      + '<label class="j-field p18-whole"><span>Notes for the whole video</span><textarea class="v-input" id="p17-whole" rows="2" maxlength="600" placeholder="For example: fewer cards, bigger numbers">' + esc(pod.whole) + '</textarea></label>'
      + '</div><aside class="p18-insp" id="p18-insp">' + (f ? inspector(f) : '<p class="v-muted">No frames.</p>') + '</aside></div>';
    icons(); pod.error = '';
    q('#p17-whole').oninput = e => { pod.whole = e.target.value; };
    wire(); refresh(); strip();
  }
  function inspector(f) {
    const c = f.card, p = c?.preset || '', ws = words(f), many = p === 'e-three' || p === 'e-check';
    const iconList = [...new Set([c?.icon, ...P().ICON_WORDS.map(x => x[0]), 'sparkles', 'star', 'check', 'heart', 'flame'].filter(Boolean))].slice(0, 42);
    const pics = pod.extras.filter(a => a.kind === 'image' || a.url);
    return '<div class="p18-ihead"><h3>Frame ' + (pod.sel + 1) + ' <small>of ' + pod.frames.length + '</small></h3>' + (f.cut != null ? '<span class="j-chip">Covers the cut at ' + fmt(f.cut) + '</span>' : '') + '<button type="button" class="v-button quiet" data-p="delframe" aria-label="Delete this frame">' + ic('trash-2') + '</button></div>'
      + (f.reason ? '<p class="p18-why">' + esc(f.reason) + '</p>' : '')
      + '<div class="p18-sec"><h4>On screen</h4><div class="p18-kinds" role="radiogroup" aria-label="What is on screen">' + KINDS.map(([k, l, i]) => '<button type="button" role="radio" aria-checked="' + (k === p) + '" class="p18-kind' + (k === p ? ' on' : '') + '" data-p="kind" data-k="' + k + '">' + ic(i) + '<span>' + l + '</span></button>').join('') + '</div></div>'
      + (c ? '<div class="p18-sec"><h4>Text</h4>' + (many ? '<textarea class="v-input" rows="3" maxlength="200" data-k="text" aria-label="One per line">' + esc(c.text || '') + '</textarea>' : '<input class="v-input" data-k="text" maxlength="120" value="' + esc(c.text || '') + '" aria-label="Main text">')
        + (many ? '' : '<input class="v-input" data-k="subtitle" maxlength="120" value="' + esc(c.subtitle || '') + '" placeholder="Small line" aria-label="Small line">') + '</div>'
        + (['e-icon', 'e-stat', 'e-phone'].includes(p) ? '<div class="p18-sec"><h4>Icon</h4><div class="p18-icons">' + iconList.map(n => '<button type="button" class="p18-ic' + (c.icon === n ? ' on' : '') + '" data-p="icon" data-icon="' + esc(n) + '" title="' + esc(n.replace(/-/g, ' ')) + '" aria-label="' + esc(n.replace(/-/g, ' ')) + '">' + ic(n) + '</button>').join('') + '</div><input class="v-input" type="search" id="p18-icsearch" placeholder="Search all icons" aria-label="Search icons"><div class="p18-icons" id="p18-icfound"></div>'
          + (p === 'e-stat' ? '<label class="p18-inline">How many <input class="v-input" type="number" min="1" max="8" data-k="iconCount" value="' + (c.iconCount || 5) + '"></label>' : '') + '</div>' : '')
        + (p === 'e-chart' ? '<div class="p18-sec"><h4>Line</h4>' + radio('p18-trend', [['up', 'Rises'], ['down', 'Falls']], c.trend || 'up') + '</div>' : '')
        + ((p === 'e-phone' || p === 'e-name') && pics.length ? '<div class="p18-sec"><h4>' + (p === 'e-phone' ? 'Screen' : 'Logo') + '</h4><select class="v-select" data-k="image"><option value="">' + (p === 'e-phone' ? 'Drawn screen' : 'None') + '</option>' + pics.map(a => '<option value="' + esc(a.id) + '"' + (c.image === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select></div>' : '')
        + (PAPER_KINDS.includes(p) ? '<div class="p18-sec"><h4>Paper</h4><div class="p18-swatches">' + PAPERS.map(([hex, n]) => '<button type="button" class="p18-sw' + ((c.colour || '').toUpperCase() === hex ? ' on' : '') + '" data-p="paper" data-hex="' + hex + '" style="background:' + hex + '" aria-label="' + n + '" title="' + n + '"></button>').join('') + '<button type="button" class="v-button quiet" data-p="paper" data-hex="">Auto</button></div></div>' : '')
        + '<div class="p18-sec"><h4>Size and place</h4><div class="v-row"><button type="button" class="v-button quiet" data-p="size" data-d="-1" aria-label="Smaller">' + ic('minus') + '</button><span class="p18-val">' + Math.round((c.scale || 1) * 100) + '%</span><button type="button" class="v-button quiet" data-p="size" data-d="1" aria-label="Bigger">' + ic('plus') + '</button><span class="v-grow"></span>'
        + (c.x != null || c.y != null ? '<button type="button" class="v-button quiet" data-p="place">' + ic('rotate-ccw') + ' Auto place</button>' : '<small class="v-muted">' + ic('move') + ' Drag on the frame</small>') + '</div>'
        + '<label class="j-check"><input type="checkbox" data-k="cover"' + (c.cover ? ' checked' : '') + '> Full frame</label></div>' : '')
      + '<div class="p18-sec"><h4>This beat</h4><div class="p18-grid"><label class="j-field"><span>Lands on</span><select class="v-select" data-k="t">' + ws.map(w => '<option value="' + w.start + '"' + (Math.abs(w.start - f.t) < .02 ? ' selected' : '') + '>' + esc(w.text) + ' · ' + fmt(w.start) + '</option>').join('') + (ws.some(w => Math.abs(w.start - f.t) < .02) ? '' : '<option selected value="' + f.t + '">' + fmt(f.t) + '</option>') + '</select></label>'
      + '<label class="j-field"><span>Hold (s)</span><input class="v-input" type="number" step="0.1" min="0.3" max="12" data-k="hold" value="' + (Math.round((f.end - f.t) * 10) / 10) + '"></label>'
      + '<label class="j-field"><span>Camera</span><select class="v-select" data-k="camera">' + CAMS.map(([v, l]) => '<option value="' + v + '"' + ((f.camera || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>'
      + '<label class="j-field"><span>Sound</span><select class="v-select" data-k="sound">' + SNDS.map(([v, l]) => '<option value="' + v + '"' + ((f.sound || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></div></div>'
      + '<div class="p18-sec"><h4>Note for the redo</h4><textarea class="v-input j17-comment" rows="2" maxlength="400" data-c="' + esc(f.id) + '" placeholder="What should change here">' + esc(pod.comments[f.id] || '') + '</textarea><label class="j-check"><input type="checkbox" data-r="' + esc(f.id) + '"' + (pod.remember[f.id] ? ' checked' : '') + '> Remember for next time</label></div>';
  }
  // the big frame: footage at the frame's time, camera as it will be, the card at rest
  let pv = null;
  function refresh() {
    const f = cur(), stage = q('#p18-stage'), video = q('#p18-video'); if (!stage || !f) return;
    pv = preview(); const e = pv.byFrame.get(f.id), s = srcAt(f.t);
    if (s?.a?.url) { if (video.dataset.src !== s.a.id) { video.src = s.a.url; video.dataset.src = s.a.id; } const go = () => { if (Math.abs(video.currentTime - s.local) > .03) video.currentTime = s.local + .04; }; if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true }); }
    const cam = camAt(pv.motion, f.camera === 'push-in' || f.camera === 'punch' ? Math.min(f.end, f.t + 1.25) : f.t + .9); video.style.transform = 'translateY(' + cam.y.toFixed(2) + '%) scale(' + cam.s.toFixed(3) + ')';
    const layer = drawCard(stage, e); if (layer) { layer.classList.add('sel'); dragWire(layer, f); }
    const ws = words(f), said = q('#p18-said'); if (said) said.innerHTML = '“' + ws.map(w => Math.abs(w.start - f.t) < .02 ? '<mark>' + esc(w.text) + '</mark>' : esc(w.text)).join(' ') + '”';
    thumb(pod.sel);
  }
  function thumb(i) {
    const tile = q('#p18-strip')?.querySelector('[data-i="' + i + '"]'), f = pod.frames[i]; if (!tile || !f) return;
    const mini = tile.querySelector('.p18-mini'); drawCard(mini, (pv || preview()).byFrame.get(f.id));
    still(f.t).then(c => paintStill(tile.querySelector('canvas'), c));
  }
  function strip() { pv = pv || preview(); pod.frames.forEach((_, i) => { if (i !== pod.sel) thumb(i); }); q('#p18-strip [data-i="' + pod.sel + '"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function dragWire(layer, f) {
    if (!f.card || f.card.cover) return;
    layer.onpointerdown = ev => {
      ev.preventDefault(); const stage = q('#p18-stage'), r = stage.getBoundingClientRect(); let moved = false; try { layer.setPointerCapture(ev.pointerId); } catch { }
      const move = m => { moved = true; layer.style.left = Math.max(4, Math.min(96, (m.clientX - r.left) / r.width * 100)) + '%'; layer.style.top = Math.max(4, Math.min(96, (m.clientY - r.top) / r.height * 100)) + '%'; };
      layer.onpointermove = move;
      layer.onpointerup = () => { layer.onpointermove = layer.onpointerup = null; if (!moved) return; const x = parseFloat(layer.style.left), y = parseFloat(layer.style.top); edit(g => { g.card.x = Math.round(x * 10) / 10; g.card.y = Math.round(y * 10) / 10; }, true); };
    };
  }
  // play the beat: footage with sound, the camera move and the card animating, then stop
  let playing = null;
  function stopPlay() { if (!playing) return; cancelAnimationFrame(playing.raf); try { playing.video.pause(); } catch { } try { playing.sfx?.pause(); } catch { } playing = null; const b = q('#p18-play'); if (b) { b.innerHTML = ic('play') + ' Play this beat'; icons(); } }
  async function play() {
    if (playing) return stopPlay();
    const f = cur(), video = q('#p18-video'), stage = q('#p18-stage'); if (!f || !video) return;
    const from = Math.max(0, f.t - .6), to = Math.min(pod.duration, Math.max(f.end, f.t + 1) + .4), s = srcAt(from); if (!s) return;
    const e = (pv || preview()).byFrame.get(f.id), layer = drawCard(stage, e, e ? e.start - .01 : 0), base = from - s.local;
    if (layer) layer.classList.add('sel');
    video.currentTime = s.local; video.muted = false; try { await video.play(); } catch { }
    playing = { video, raf: 0, sfx: null, fired: false };
    const b = q('#p18-play'); if (b) { b.innerHTML = ic('pause') + ' Stop'; icons(); }
    if (f.sound && pod.sfx) sfxUrl(f.sound).then(u => { if (u && playing) { playing.sfx = new Audio(u); playing.sfx.volume = .55; playing.at = f.t; } }).catch(() => { });
    const tick = () => {
      if (!playing) return; const t = base + video.currentTime;
      if (e && layer) window.cardStageV18.frame(layer, e, ratio(), t);
      const cam = camAt(pv?.motion, t); video.style.transform = 'translateY(' + cam.y.toFixed(2) + '%) scale(' + cam.s.toFixed(3) + ')';
      if (playing.sfx && !playing.fired && t >= playing.at - .05) { playing.fired = true; playing.sfx.play().catch(() => { }); }
      if (t >= to || video.ended || srcAt(t)?.a !== s.a) { stopPlay(); video.muted = true; refresh(); return; }
      playing.raf = requestAnimationFrame(tick);
    };
    playing.raf = requestAnimationFrame(tick);
  }
  const sfxCache = {};
  async function sfxUrl(kind) {
    if (sfxCache[kind] !== undefined) return sfxCache[kind]; sfxCache[kind] = null;
    const id = (await findSounds(kind, 1))[0]; if (id) { try { const a = await native.soundUse(id); sfxCache[kind] = a?.url || null; } catch { } }
    return sfxCache[kind];
  }
  function newCard(p, f, old) {
    const ws = words(f).filter(w => !/^(a|an|the|is|are|of|to|and|so|i|you|it|that|this|in|on|for)$/i.test(w.text.replace(/[^\p{L}]/gu, ''))), base = old?.text || ws.slice(0, 3).map(w => w.text.replace(/[^\p{L}\p{M}\p{N}%₹$\-]/gu, '')).join(' ').toUpperCase();
    const c = { preset: p, text: base, ...(old?.subtitle ? { subtitle: old.subtitle } : {}) };
    if (p === 'e-icon') c.icon = old?.icon || P().iconIn(words(f).map(w => ({ ...w, k: P().key(w.text) }))) || 'sparkles';
    if (p === 'e-stat') { c.icon = old?.icon && old.preset === 'e-stat' ? old.icon : 'user'; c.iconCount = 5; }
    if (p === 'e-phone') { c.icon = 'smartphone'; const scr = pod.extras.find(a => a.role === 'screen'); if (scr) c.image = scr.id; }
    if (p === 'e-name') { const logo = pod.extras.find(a => a.role === 'logo'); if (logo) c.image = logo.id; }
    if (p === 'e-chart') c.trend = 'up';
    if (p === 'e-three' || p === 'e-check') { if (!c.text.includes('\n')) c.text = c.text.split(/\s+/).slice(0, 3).join('\n'); c.cover = true; }
    if (old?.colour && PAPER_KINDS.includes(p)) c.colour = old.colour;
    return c;
  }
  function wire() {
    const box = q('#p18-insp'); if (!box) return;
    box.oninput = box.onchange = e => {
      const el = e.target, f = cur(); if (!f) return;
      if (el.dataset.c) { pod.comments[f.id] = el.value; return; } if (el.dataset.r) { pod.remember[f.id] = el.checked; return; }
      if (el.id === 'p18-icsearch') return iconSearch(el.value);
      if (el.name === 'p18-trend') return edit(g => { g.card.trend = el.value; });
      const k = el.dataset.k; if (!k) return; if (e.type === 'input' && !['text', 'subtitle'].includes(k)) return;
      if (k === 'text' || k === 'subtitle') return edit(g => { g.card[k] = el.value; });
      if (k === 'camera' || k === 'sound') return edit(g => { g[k] = el.value || null; });
      if (k === 'cover') return edit(g => { g.card.cover = el.checked; }, true);
      if (k === 'image') return edit(g => { if (el.value) g.card.image = el.value; else delete g.card.image; });
      if (k === 'iconCount') return edit(g => { g.card.iconCount = Math.max(1, Math.min(8, Math.round(+el.value || 5))); });
      if (k === 'hold') return edit(g => { g.end = Math.round(Math.min(pod.duration, g.t + Math.max(.3, Math.min(12, +el.value || 2))) * 1000) / 1000; });
      if (k === 't') return edit(g => { const hold = g.end - g.t; g.t = +el.value; g.end = Math.min(pod.duration, g.t + hold); pod.frames.sort((a, b) => a.t - b.t); pod.sel = pod.frames.indexOf(g); }, true);
    };
  }
  let icTimer = 0;
  function iconSearch(text) {
    clearTimeout(icTimer); icTimer = setTimeout(async () => {
      const out = q('#p18-icfound'); if (!out) return; const term = text.trim().toLowerCase().replace(/\s+/g, '-'); if (!term) { out.innerHTML = ''; return; }
      if (globalThis.lucide?.subset) { try { await globalThis.lucideFullK(); } catch { } }
      const kebab = n => n.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Za-z])([0-9])/g, '$1-$2').toLowerCase();
      const names = [...new Set(Object.keys(globalThis.lucide?.icons || {}).map(kebab).filter(n => n.includes(term)))].slice(0, 36);
      out.innerHTML = names.map(n => '<button type="button" class="p18-ic" data-p="icon" data-icon="' + esc(n) + '" title="' + esc(n.replace(/-/g, ' ')) + '" aria-label="' + esc(n.replace(/-/g, ' ')) + '">' + ic(n) + '</button>').join('') || '<small class="v-muted">No icons match</small>'; icons();
    }, 160);
  }
  // keyboard: arrows move between frames, Cmd/Ctrl+Z undoes a change on this screen
  document.addEventListener('keydown', ev => {
    if (!pod || pod.step !== 'board' || !q('#p18-stage')) return; const t = ev.target;
    if (t instanceof Element && t.closest('input,textarea,select,[contenteditable]')) return;
    if (ev.key === 'Enter' && t instanceof Element && t.closest('.p18-thumb')) { ev.preventDefault(); t.closest('.p18-thumb').click(); return; }
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); pod.sel = Math.max(0, Math.min(pod.frames.length - 1, pod.sel + (ev.key === 'ArrowRight' ? 1 : -1))); board(); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && pod.undo?.length) { ev.preventDefault(); pod.frames = JSON.parse(pod.undo.pop()); pod.sel = Math.min(pod.sel, pod.frames.length - 1); board(); }
    else if (ev.key === ' ') { ev.preventDefault(); play(); }
  });
  async function rememberAll() {
    const add = Object.keys(pod.remember).filter(id => pod.remember[id] && (pod.comments[id] || '').trim()).map(id => pod.comments[id].trim());
    if (add.length) { try { await native.styles('saveLessons', STYLE, [...await lessons(), ...add]); } catch { } }
  }
  async function redo() {
    const notes = [pod.whole.trim() && '- Whole video: ' + pod.whole.trim(), ...pod.frames.map((f, i) => (pod.comments[f.id] || '').trim() && '- Frame ' + (i + 1) + ' (id ' + f.id + ', at ' + fmt(f.t) + '): ' + pod.comments[f.id].trim())].filter(Boolean).join('\n');
    await rememberAll();
    try { await plan(notes || null); } catch (e) { pod.error = plain(e); board(); }
  }

  // ---------- 4. build: the first draft has everything a finished video has ----------
  const MOOD_QUERY = { upbeat: 'happy upbeat', calm: 'ambient calm', inspiring: 'inspirational uplifting', corporate: 'corporate', lofi: 'lofi chill' };
  const SOUND_VOL = { paper: 30, pop: 34, whoosh: 24, tick: 30, pencil: 28 };
  // pictures the person added: the first app screen goes in the phone, the logo beside the first name
  function autoPictures() {
    const scr = pod.extras.find(a => a.role === 'screen'), logo = pod.extras.find(a => a.role === 'logo'); let named = false;
    for (const f of pod.frames) { if (!f.card) continue; if (f.card.preset === 'e-phone' && scr && !f.card.image) f.card.image = scr.id; if (f.card.preset === 'e-name' && logo && !named) { named = true; if (!f.card.image) f.card.image = logo.id; } }
  }
  async function create() {
    if (!C()) { pod.error = 'The editor is not ready. Restart Video Catter.'; return board(); }
    stopPlay(); await rememberAll(); working('Building your draft');
    const sum = [];
    try {
      const cmd = C().commands, name = (pod.name || '').trim() || (pod.footage[0]?.name || 'Podcast edit').replace(/\.[^.]+$/, '') + ' (podcast edit)';
      const d = cmd.create_draft({ name: name.slice(0, 80), assets: pod.footage, canvas: pod.shape, style: STYLE_NAME });
      const id = d.project_id;
      if (pod.extras.length) cmd.import_media({ project_id: id, assets: pod.extras, add_to_timeline: false });
      // colour and voice first, on the footage as it came: every later cut keeps what is set here
      let checks = null; const wantColour = pod.edit.colour !== false, wantVoice = pod.edit.voice !== false;
      if ((wantColour || wantVoice) && typeof native.basicChecks === 'function') { working('Checking colour and sound'); checks = await native.basicChecks(id, { colour: wantColour, voice: wantVoice }).catch(() => null); }
      let built = null;
      await C().edit(id, STYLE_NAME, s => {
        s.transcript = pod.lines.map(l => l.src || l);
        built = P().build(s, pod.frames, { fps: pod.fps, layout: pod.layout });
        return { added: built.added.length };
      });
      const cards = pod.frames.filter(f => f.card), kinds = new Set(cards.map(f => f.card.preset));
      sum.push(['layout-panel-top', cards.length + ' cards' + (kinds.has('e-icon') || kinds.has('e-phone') || kinds.has('e-chart') ? ', with icons' + (kinds.has('e-phone') ? ', a phone' : '') + (kinds.has('e-chart') ? ', a chart' : '') : '')]);
      const cams = pod.frames.filter(f => f.camera), punches = cams.filter(f => f.camera === 'punch').length;
      if (cams.length) sum.push(['zoom-in', (cams.length - punches ? (cams.length - punches) + (cams.length - punches > 1 ? ' camera moves' : ' camera move') : '') + (punches ? (cams.length - punches ? ', ' : '') + punches + (punches > 1 ? ' cuts' : ' cut') + ' to a closer shot' : '')]);
      const covers = pod.frames.filter(f => f.cut != null).length; if (covers) sum.push(['scissors', covers + ' jump cut' + (covers > 1 ? 's' : '') + ' hidden under full-frame cards']);
      // sound effects on the frames (and each checklist tick), a few different takes of each kind
      if (pod.sfx) {
        working('Adding sound effects'); const found = {}, used = {}; let n = 0;
        const list = [...(built?.sounds || [])]; for (const f of pod.frames) if (f.card?.preset === 'e-check' && Array.isArray(f.ticks)) for (const t of f.ticks.slice(1)) list.push({ t, sound: 'tick' });
        for (const snd of list) {
          const kind = snd.sound; if (!SOUND_QUERY[kind]) continue;
          if (!found[kind]) found[kind] = await findSounds(kind, 4);
          const pick = found[kind][(used[kind] = (used[kind] || 0) + 1) % Math.max(1, found[kind].length)]; if (!pick) continue;
          const fit = SOUND_FIT[kind] || {};
          try { await cmd.add_sound({ project_id: id, sound_id: pick, time: snd.t + (fit.after || 0), volume: SOUND_VOL[kind] || 30, align_hit: fit.hit !== false, ...(fit.secs ? { seconds: fit.secs } : {}) }); n++; } catch { }
        }
        if (n) sum.push(['audio-lines', n + (n > 1 ? ' sound effects' : ' sound effect') + ', each landing on its card']);
      }
      // music under the voice, lowered while someone talks
      if (pod.music) {
        working('Choosing music');
        const mood = pod.mood === 'auto' ? (pod.pace === 'calm' ? 'calm' : pod.pace === 'punchy' ? 'upbeat' : 'inspiring') : pod.mood; let music = null;
        try { const r = await native.soundSearch({ query: MOOD_QUERY[mood] || mood, kind: 'music', limit: 12, minDuration: Math.min(60, pod.duration) }); const list = r.items || r; if (list.length) music = list[[...name].length % list.length]; } catch { }
        if (music) { try { const asset = await native.soundUse(music.id); await C().edit(id, 'Music added', s => globalThis.draftModelV13.setMusic(s, asset, 16)); sum.push(['music', 'Music: ' + (music.name || asset.name) + ', lowered under the voice']); } catch { music = null; } }
        if (!music) { try { const lib = await native.library('music'), want = { upbeat: /upbeat|happy|energ/i, calm: /calm|chill|ambient|soft/i, inspiring: /inspir|uplift|hope/i, corporate: /corporate|tech|business/i, lofi: /lo-?fi|chill/i }[mood]; const t = lib.find(x => want?.test(x.mood || '') || want?.test(x.name || '')) || lib[0]; if (t) { cmd.set_music({ project_id: id, track: t.name, volume: 16 }); sum.push(['music', 'Music: ' + t.name + ', lowered under the voice']); } } catch { } }
      }
      // retakes, then pauses (everything on the timeline moves with the cuts)
      if (pod.edit.retakes) { const r = P().retakes(pod.words); if (r.length) { try { await cmd.remove_ranges({ project_id: id, ranges: r.map(x => ({ start: x.start, end: x.end })) }); sum.push(['rotate-ccw', r.length + ' retake' + (r.length > 1 ? 's' : '') + ' removed']); } catch { } } }
      if (pod.edit.pauses) { working('Trimming pauses'); try { const r = await cmd.remove_pauses({ project_id: id, min_pause: .6, keep: .15 }); if (r.pauses_removed) sum.push(['scissors', r.pauses_removed + (r.pauses_removed > 1 ? ' pauses' : ' pause') + ' trimmed']); } catch { } }
      // trimming cuts a card short when its pause goes; give each card back a readable hold where the next card allows it
      try { await C().edit(id, 'Card holds', st => { const total = (st.clips || []).reduce((n, c) => n + (c.end - c.start) / (c.speed || 1), 0), els = (st.elements || []).filter(e => e.frameId).sort((a, b) => a.start - b.start);
        // two cards pushed together by a trim: the later one waits a moment (its sound with it) so the earlier one can be read
        els.forEach((e, i) => { const next = els[i + 1]; if (!next) return; const need = 1.6 - (next.start - .1 - e.start); if (need <= 0 || need > .7) return; const after = els[i + 2], cap = Math.min(total, after ? after.start - .1 : total), end = Math.min(cap, next.end + need); if (end - next.start - need < 1.4) return; next.end = +end.toFixed(3);
          for (const a of st.audioClips || []) if (a.start > next.start - .8 && a.start < next.start + .3) { a.start = +(a.start + need).toFixed(3); if (a.end != null) a.end = +(a.end + need).toFixed(3); }
          next.start = +(next.start + need).toFixed(3); });
        els.forEach((e, i) => { const want = /e-(chart|check|phone|three|stat)/.test(e.templateId) ? 2.6 : 2, next = els[i + 1], room = Math.min(total, next ? next.start - .1 : total) - e.start, len = e.end - e.start; if (len < want && room > len) e.end = +(e.start + Math.min(want, room)).toFixed(3); }); }); } catch { }
      if (checks?.done?.length) sum.push(...checks.done); else sum.push(['volume-2', 'Voice levelled to -16 LUFS']);
      pod.step = 'done'; pod.projectId = id;
      await window.nativeShell.workspace.open(id);
      document.querySelector('.v-nav [data-route=editor]')?.click();
      showSummary(sum);
    } catch (e) { pod.error = plain(e); board(); }
  }
  // what the draft already has, on top of the editor until closed
  function showSummary(list) {
    document.getElementById('p18-done')?.remove(); if (!list.length) return;
    const el = document.createElement('section'); el.id = 'p18-done'; el.className = 'p18-done'; el.setAttribute('role', 'status');
    el.innerHTML = '<div class="v-row"><h3>' + ic('sparkles') + ' Your first draft</h3><span class="v-grow"></span><button type="button" class="v-button quiet" aria-label="Close">' + ic('x') + '</button></div><ul>' + list.map(([i, t]) => '<li>' + ic(i) + '<span>' + esc(t) + '</span></li>').join('') + '</ul>';
    el.querySelector('button').onclick = () => el.remove(); (document.getElementById('visor-app') || document.body).append(el); icons();
    const gone = () => { if (!document.getElementById('vv-editor')?.getClientRects().length) el.remove(); }; setTimeout(() => { const t = setInterval(() => { if (!el.isConnected) return clearInterval(t); gone(); }, 1500); }, 3000);
  }

  // ---------- actions ----------
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b || !b.closest('#v-content') || !pod) return; e.preventDefault();
    const a = b.dataset.p;
    if (a === 'back') { pod.cancel = true; native.podcastAiCancel?.().catch(() => { }); pod = null; return document.querySelector('.v-nav [data-route=styles]')?.click(); }
    if (a === 'stop') { pod.cancel = true; native.podcastAiCancel?.().catch(() => { }); return pod.frames.length ? board() : ask(); }
    if (a === 'settings') return window.openSettingsV17?.('ai');
    if (a === 'addfoot' || a === 'addextra') { try { const got = await native.pick(a === 'addfoot' ? ['video'] : ['image']); const list = (got || []).filter(x => a === 'addfoot' ? x.kind === 'video' : x.kind === 'image'); const into = a === 'addfoot' ? pod.footage : pod.extras; for (const x of list) if (!into.some(y => y.id === x.id)) into.push(a === 'addextra' ? { ...x, role: /logo|brand|icon/i.test(x.name || '') ? 'logo' : 'screen' } : x); if (!pod.name && pod.footage[0]) pod.name = pod.footage[0].name.replace(/\.[^.]+$/, ''); } catch (err) { pod.error = plain(err); } return ask(); }
    if (a === 'drop') { const into = b.dataset.kind === 'video' ? pod.footage : pod.extras, i = into.findIndex(x => x.id === b.dataset.id); if (i >= 0) into.splice(i, 1); return ask(); }
    if (a === 'delframe') { const f = cur(); if (!f) return; snap(); pod.frames = pod.frames.filter(x => x !== f); pod.sel = Math.min(pod.sel, Math.max(0, pod.frames.length - 1)); return board(); }
    if (a === 'pick') { pod.sel = +b.dataset.i || 0; return board(); }
    if (a === 'prev' || a === 'next') { pod.sel = Math.max(0, Math.min(pod.frames.length - 1, pod.sel + (a === 'next' ? 1 : -1))); return board(); }
    if (a === 'play') return play();
    if (a === 'sbundo') { if (pod.undo?.length) { pod.frames = JSON.parse(pod.undo.pop()); pod.sel = Math.min(pod.sel, Math.max(0, pod.frames.length - 1)); } return board(); }
    if (a === 'kind') { const k = b.dataset.k; return edit(f => { if (!k) { f.card = null; if (!f.camera) f.sound = null; return; } f.card = newCard(k, f, f.card); if (!f.sound) f.sound = k === 'e-number' || k === 'e-stat' ? 'pop' : k === 'e-check' ? 'tick' : k === 'e-chart' ? 'pencil' : 'paper'; if (f.end - f.t < 1.2) f.end = Math.min(pod.duration, f.t + 2.2); }, true); }
    if (a === 'icon') return edit(f => { if (f.card) f.card.icon = b.dataset.icon; }, true);
    if (a === 'paper') return edit(f => { if (!f.card) return; if (b.dataset.hex) f.card.colour = b.dataset.hex; else delete f.card.colour; }, true);
    if (a === 'size') return edit(f => { if (f.card) f.card.scale = Math.round(Math.max(.5, Math.min(2, (f.card.scale || 1) + (+b.dataset.d) * .1)) * 10) / 10; }, true);
    if (a === 'place') return edit(f => { if (f.card) { delete f.card.x; delete f.card.y; } }, true);
    if (a === 'addframe') {
      const ts = [0, ...pod.frames.map(f => f.t), pod.duration].sort((x, y) => x - y); let gap = [0, pod.duration];
      for (let k = 1; k < ts.length; k++) if (ts[k] - ts[k - 1] > gap[1] - gap[0] ) gap = [ts[k - 1], ts[k]];
      const mid = (gap[0] + gap[1]) / 2, w = pod.words.reduce((m, x) => Math.abs(x.start - mid) < Math.abs((m?.start ?? 1e9) - mid) ? x : m, null), t = w ? w.start : mid;
      snap(); const f = { id: 'u' + Date.now().toString(36), t: Math.round(t * 1000) / 1000, end: Math.round(Math.min(pod.duration, t + 2.2) * 1000) / 1000, line: '', card: null, camera: null, sound: 'paper', reason: 'Added by you' };
      f.card = newCard('e-subtitle', f); pod.frames.push(f); pod.frames.sort((x, y) => x.t - y.t); pod.sel = pod.frames.indexOf(f); pod.changed?.add(f.id); return board();
    }
    if (a === 'undo') { if (pod.versions.length) { pod.frames = pod.versions.pop(); pod.changed = new Set(); pod.replies = []; } return board(); }
    if (a === 'redo') return redo();
    if (a === 'create') return create();
  });
  // 0.19: an export waits for the pictures inside cards (a phone screen, a logo) before the frame is taken
  { const before = window.renderNativeFrame; if (typeof before === 'function') window.renderNativeFrame = async t => { await before(t); await Promise.all([...document.querySelectorAll('#ed-screen img.v18-img')].map(i => i.complete && i.naturalWidth ? 0 : i.decode().catch(() => { }))); }; }
  // 0.18: Chat with AI hands over its plan (script, shape, language, name)
  globalThis.podcastV17 = { start(pre) { pod = fresh(); if (pre && typeof pre === 'object') { if (typeof pre.script === 'string') pod.script = pre.script.slice(0, 12000); if (['9:16', '16:9'].includes(pre.shape)) pod.shape = pre.shape; if (['en', 'hi'].includes(pre.language)) pod.language = pre.language; if (typeof pre.name === 'string') pod.name = pre.name.slice(0, 80); } ask(); }, state: () => pod };
})();
