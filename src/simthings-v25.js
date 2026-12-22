/* 0.23: Sim Things (Styles > Talking head). Footage -> clean cut -> storyboard drawn by the film's own engine, with a live
   preview -> comments or edits -> film -> a project in the editor. The work happens in src/simthings/host.cjs. */
(() => {
  'use strict';
  if (!window.native) return; /* an export window has no Styles page */
  const STYLE = 'sim-things', NAME = 'Sim Things';
  /* 0.21: these pages are drawn again by progress events and timers. When the person has moved to another page (Settings, Home), the drawing goes to a spare element instead of replacing that page. */
  const offPageV21 = document.createElement('div');
  const q = s => s === '#v-content' && window.nativeShell?.currentRoute && window.nativeShell.currentRoute() !== 'styles' ? offPageV21 : document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>', icons = () => window.nativeShell?.icons?.();
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const native = window.native, talk = (m, ...a) => native.styles('talk', m, ...a), status = t => { const el = q('#v-status'); if (el) el.textContent = t; };
  const fmt = t => { t = Math.max(0, +t || 0); return Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0'); };
  const money = (n, unit) => n == null ? '' : unit === 'usd' ? '$' + Number(n).toFixed(2) : Math.round(n).toLocaleString('en-US') + ' credits';
  const file = (sub, f) => 'visor://media/styles/' + encodeURIComponent(job.id) + '/' + sub + '/' + encodeURIComponent(f);
  const ROUTE = { host: ['user-round', 'On camera'], scene: ['image', 'Scene'], plate: ['layout-panel-top', 'Plate'], archival: ['film', 'Archival'] };
  let screen = null, ask = null, job = null, prog = null, tracks = [], gen = null, making = {}, sel = 0, error = '', drafts = {}, jobToken = 0;
  const here = () => !!q('#v-content .s25');
  const shell = (title, body, back = 'Edit styles') => { q('#v-content').innerHTML = '<div class="s25"><div class="j-back"><button type="button" class="v-button quiet" data-s="back">' + ic('arrow-left') + ' ' + back + '</button></div>' + window.nativeShell.header(title, '') + body + '</div>'; icons(); };
  const aiName = async () => { try { const s = await native.aiState(), v = (s.services || []).find(x => x.id === s.provider); return v && v.saved && v.model ? v.company || v.name || 'your AI' : null; } catch { return null; } };
  const seg = (name, list, value, off) => '<div class="j-seg p19-seg" role="radiogroup">' + list.map(([v, l]) => '<label><input type="radio" name="' + name + '" value="' + v + '"' + (v === value ? ' checked' : '') + (off === v ? ' disabled' : '') + '><span>' + esc(l) + '</span></label>').join('') + '</div>';
  const sw = (id, on, icon, label, off) => '<label class="p19-sw"><span class="p19-sw-ic">' + ic(icon) + '</span><span class="p19-sw-l">' + label + '</span><input type="checkbox" role="switch" id="' + id + '"' + (on && !off ? ' checked' : '') + (off ? ' disabled' : '') + '></label>';
  // 0.19.1: an assistant that can be reached writes the storyboard before the style rules do (the rules make no scenes)
  const assistantOn = async () => { try { const c = await native.connectorState(); return !!(c && c.enabled); } catch { return false; } };
  // 0.19.1: Styles need a writer. Your own AI writes in the app; without one, your assistant writes through the connector.
  const writer = (ai, helper) => ai ? 'api' : helper ? 'assistant' : null;

  // ---------------------------------------------------------------- 1. the brief
  const fresh = (ai, helper) => ({ footage: [], own: [], cut: 'clean', ai: writer(ai, helper), effects: true, colour: true, voice: true, music: '', musicFile: '', pictures: true, script: '', notes: '', name: '' });
  const side = () => { const total = ask.footage.reduce((n, a) => n + (a.duration || 0), 0), row = (i, k, v) => '<li><span>' + ic(i) + ' ' + k + '</span><b>' + esc(v) + '</b></li>', a = ask.footage[0], t = tracks.find(x => x.id === ask.music);
    return '<div class="p19-prev" data-shape="9:16" aria-hidden="true"><div class="p19-frame s25-frame">' + (a?.url ? '<video src="' + esc(a.url) + '#t=0.6" preload="metadata" muted playsinline tabindex="-1"></video>' : '') + '<div class="s25-sample"><span>This is the</span><b>Style.</b></div></div></div><h3>' + NAME + '</h3><ul class="p19-sum">'
      + row('film', 'Footage', ask.footage.length ? ask.footage.length + ' file' + (ask.footage.length > 1 ? 's' : '') + (total ? ', ' + fmt(total) : '') : 'None yet') + row('ratio', 'Shape', '9:16 Reel') + row('scissors', 'Cut', ask.cut === 'keep' && ask.footage.length < 2 ? 'Keep my edit' : 'Clean it up') + row('music', 'Music', ask.music === 'none' ? 'None' : ask.music === 'file' ? 'Yours' : t?.name || '') + row('sparkles', 'Storyboard', ask.ai === 'api' ? 'My AI' : ask.ai === 'assistant' ? 'My assistant' : 'Not connected') + row('image', 'Pictures', gen?.model ? gen.model.name : gen ? 'Not connected' : '') + '</ul>'
      + '<p class="j-error" role="alert"' + (error ? '' : ' hidden') + '>' + esc(error) + '</p><button class="v-button primary j17-go" type="submit"' + (ask.footage.length && ask.ai ? '' : ' disabled') + '>' + ic('layout-panel-top') + ' Make the storyboard</button>'; };
  const need = () => '<div class="j-panel s25-need" role="alert"><p class="j-error">Styles need an AI. Connect your AI or your assistant.</p><button type="button" class="v-button primary" data-s="settings">' + ic('plug') + ' Connect an AI</button></div>';
  async function brief() {
    screen = 'ask'; const token = ++jobToken, ai = await aiName(), helper = await assistantOn(); if (!tracks.length) tracks = await talk('music').catch(() => []); if (token !== jobToken) return; if (!gen && !gen0) { gen0 = true; await prices(); } if (!ask) ask = fresh(ai, helper); if (!ask.music) ask.music = (tracks.find(t => t.name === 'Make Funk') || tracks[0])?.id || 'none'; ask.ai = writer(ai, helper);
    const many = ask.footage.length > 1, first = () => (tracks.find(t => t.name === 'Make Funk') || tracks[0])?.id || 'none', tick = (id, on, icon, label, off) => '<label class="p19-sw"><span class="p19-sw-ic">' + ic(icon) + '</span><span class="p19-sw-l">' + label + '</span><input type="checkbox" role="switch" id="' + id + '"' + (on ? ' checked' : '') + (off ? ' disabled' : '') + '></label>';
    const moods = [...new Set(tracks.map(t => t.mood))], clip = a => '<li class="p19-clip"><div class="p19-clip-pic">' + (a.url ? '<video src="' + esc(a.url) + '#t=0.6" preload="metadata" muted playsinline tabindex="-1" aria-hidden="true"></video>' : ic('film')) + (a.duration ? '<em>' + fmt(a.duration) + '</em>' : '') + '</div><div class="p19-clip-info"><b title="' + esc(a.name) + '">' + esc(a.name) + '</b></div><button type="button" class="v-button quiet p19-x" data-s="dropfoot" data-id="' + esc(a.id) + '" aria-label="Remove ' + esc(a.name) + '">' + ic('x') + '</button></li>';
    shell(NAME, (ask.ai ? '' : need()) + '<form class="j-form j17-ask p19-ask" id="s25-ask"><div class="j17-main">'
      + '<section class="j17-group"><h3><b>1</b> Footage</h3>' + (ask.footage.length ? '<ul class="p19-clips">' + ask.footage.map(clip).join('') + '<li><button type="button" class="p19-add" data-s="addfoot">' + ic('plus') + '<span>Add another clip</span></button></li></ul>' : '<button type="button" class="p19-drop" data-s="addfoot"><span class="p19-drop-ic">' + ic('clapperboard') + '</span><b>Add your talking-head video</b><span class="v-button primary">' + ic('plus') + ' Choose video</span></button>')
      + '<div class="p19-pics"><div class="p19-pics-head"><span>Your own pictures <em>optional</em></span><button type="button" class="v-button quiet" data-s="addown">' + ic('image-plus') + ' Add pictures</button></div>' + (ask.own.length ? '<ul class="p19-piclist">' + ask.own.map(f => '<li class="p19-pic"><i>' + ic('image') + '</i><b title="' + esc(f) + '">' + esc(String(f).split(/[\\/]/).pop()) + '</b><button type="button" class="v-button quiet p19-x" data-s="dropown" data-f="' + esc(f) + '" aria-label="Remove">' + ic('x') + '</button></li>').join('') + '</ul>' : '') + '</div></section>'
      + '<section class="j17-group"><h3><b>2</b> The video</h3><div class="p18-2col"><div class="j-field"><span>Shape</span>' + seg('s-shape', [['9:16', '9:16 Reel'], ['16:9', '16:9 Wide']], '9:16', '16:9') + '</div></div></section>'
      + '<section class="j17-group"><h3><b>3</b> Edit for me</h3><div class="p19-sws">'
      + tick('s-clean', many || ask.cut !== 'keep', 'scissors', 'Trim pauses and retakes', many) + tick('s-colour', ask.colour !== false, 'palette', 'Correct the colour')
      + tick('s-voice', ask.voice !== false, 'mic', 'Clean the voice') + tick('s-pictures', ask.pictures !== false, 'image', 'Make the pictures')
      + tick('s-effects', ask.effects !== false, 'audio-lines', 'Sound effects') + tick('s-musicon', ask.music !== 'none', 'music', 'Music under the voice') + '</div>'
      + '<label class="j-field p18-mood p19-mood"' + (ask.music === 'none' ? ' hidden' : '') + '><span>Music</span><select class="v-select" id="s-music">' + moods.map(m => '<optgroup label="' + esc(m) + '">' + tracks.filter(t => t.mood === m).map(t => '<option value="' + t.id + '"' + (t.id === ask.music ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</optgroup>').join('') + '<option value="file"' + (ask.music === 'file' ? ' selected' : '') + '>' + (ask.musicFile ? esc(ask.musicFile.split(/[\\/]/).pop()) : 'My own track…') + '</option></select></label></section>'
      + '<section class="j17-group"><h3><b>4</b> Script and name <em class="v-muted">optional</em></h3><label class="j-field"><span>What is said, word for word</span><textarea class="v-input" id="s-script" rows="4" maxlength="12000" placeholder="Fixes names and numbers the transcript mishears">' + esc(ask.script || '') + '</textarea></label>'
      + '<label class="j-field"><span>Project name</span><input class="v-input" id="s-name" maxlength="60" value="' + esc(ask.name || '') + '" placeholder="Sim Things"></label></section>'
      + '</div><aside class="j17-side p19-side" id="s25-side">' + side() + '</aside></form>');
    const f = q('#s25-ask'); f.style.setProperty('--p19-top', Math.round(f.getBoundingClientRect().top + (document.scrollingElement?.scrollTop || 0)) + 'px'); const main = f.querySelector('.j17-main'); main.scrollTop = ask.scroll || 0; main.onscroll = () => { ask.scroll = main.scrollTop; };
    const keep = () => { const on = id => !!f.querySelector('#' + id)?.checked; ask.cut = many || on('s-clean') ? 'clean' : 'keep'; ask.colour = on('s-colour'); ask.voice = on('s-voice'); ask.pictures = on('s-pictures'); ask.effects = on('s-effects'); ask.script = f.querySelector('#s-script').value; ask.name = f.querySelector('#s-name').value.trim(); };
    f.oninput = keep; f.onchange = async e => { keep(); if (e.target.id === 's-musicon') { ask.music = e.target.checked ? (ask.musicFile ? 'file' : first()) : 'none'; return brief(); } if (e.target.id === 's-music') { const v = e.target.value; if (v === 'file') { const m = await native.styles('pickMusic').catch(() => null); if (m) { ask.musicFile = m; ask.music = 'file'; } else if (!ask.musicFile) { return brief(); } else ask.music = 'file'; return brief(); } ask.music = v; } q('#s25-side').innerHTML = side(); icons(); };
    /* 0.21: the film's AI model and picture model are chosen on this form */
    globalThis.chatV18?.modelRows?.(main, { pictures: true, onBrain: b => { if (b) ask.ai = b.kind === 'key' ? 'api' : 'assistant'; q('#s25-side').innerHTML = side(); icons(); const go = f.querySelector('[type=submit]'); if (go && ask.ai && ask.footage.length) go.disabled = false; }, onPicture: () => { gen = null; } });
    f.onsubmit = e => { e.preventDefault(); keep(); begin(); };
  }
  async function begin() {
    if (!ask.footage.length) return; if (!ask.ai) { error = 'Styles need an AI. Connect your AI or your assistant.'; return brief(); } error = '';
    try { job = await talk('start', { assets: ask.footage.map(a => a.id), name: ask.name || ask.footage[0].name.replace(/\.[^.]+$/, ''), answers: { ai: ask.ai, cut: ask.cut, script: ask.script, notes: ask.notes, music: ask.music, music_file: ask.musicFile, effects: ask.effects, pictures: ask.pictures, colour: ask.colour !== false, voice: ask.voice !== false, own: ask.own } }); ask = null; await work('prepare'); } catch (e) { error = plain(e); if (!job) brief(); else show(); }
  }

  // ---------------------------------------------------------------- 2. work, with what is happening now
  const STAGES = { listening: ['Listening to the footage', 6], takes: ['Choosing the takes', 18], cutting: ['Cutting and framing', 30], planning: ['Writing the storyboard', 55], drawing: ['Drawing the storyboard', 85], render: ['Drawing the film', 10], 'block done': ['Drawing the film', 10], sound: ['Mixing the sound', 92], joining: ['Joining the film', 97] };
  function progress() {
    const s = STAGES[prog?.stage] || ['Getting ready', 2]; let p = s[1], more = ''; if (prog?.stage === 'cutting' && prog.total) { p = 20 + 30 * prog.index / prog.total; more = prog.index + ' of ' + prog.total + ' shots'; } if (prog?.frames) { p = 2 + 88 * prog.frame / prog.frames; more = 'Block ' + (prog.index + 1) + ' of ' + prog.total; } if (prog?.second) more = 'Checking its own work';
    const n = q('#s25-prog'); if (n) { n.querySelector('h3').lastChild.textContent = ' ' + s[0]; n.querySelector('i.fill').style.width = p.toFixed(1) + '%'; n.querySelector('small').textContent = more; } return '<div class="j-panel s25-prog" id="s25-prog"><h3>' + ic('loader') + '<span> ' + s[0] + '</span></h3><div class="j-bar"><i class="fill" style="width:' + p.toFixed(1) + '%"></i></div><div class="v-row"><small class="v-muted">' + more + '</small><button type="button" class="v-button" data-s="stop">Stop</button></div></div>';
  }
  async function work(method, ...args) {
    const id = job.id; prog = null; screen = 'work'; error = ''; shell(job.name, progress());
    try { const r = await talk(method, id, ...args); if (job?.id !== id) return; job = r; } catch (e) { if (job?.id !== id) return; error = plain(e); job = await talk('get', id).catch(() => job); }
    if (here() && screen === 'work') show(); return !error;
  }
  native.onStyles?.(d => {
    if (!d?.talk || !job || d.jobId !== job.id) return; if (STAGES[d.stage]) { prog = d; if (screen === 'work' && here()) progress(); return; }
    // an assistant saved something while this film is open
    if (['plan ready', 'image', 'comment', 'done', 'failed', 'planning', 'writer'].includes(d.stage) && here() && screen !== 'work' && screen !== 'ask') talk('get', job.id).then(j => { if (job?.id === j.id) { job = j; show(true); } }).catch(() => { });
  });

  // ---------------------------------------------------------------- 3. the storyboard
  /* 0.19.1: OpenCode (connected in Settings) writes the storyboard itself; the line to copy stays for any other assistant */
  let writers = []; const loadWriters = () => talk('writer').then(w => { writers = Array.isArray(w) ? w : []; if (job && (screen === 'stuck' && !job.plan || screen === 'board')) show(true); }).catch(() => { }); loadWriters();
  const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'; };
  const stepLine = () => { const w = job.writer_step; return w ? esc(w.label) + ' · ' + ago(w.since) + (w.calls ? ' · ' + w.calls + (w.calls === 1 ? ' step' : ' steps') : '') : ''; };
  const modelOf = n => writers.find(w => w.name === n)?.model || '';
  const writerBox = () => job.writer ? '<div class="j-panel" role="status"><h3>' + ic('loader') + ' ' + esc(job.writer) + ' is writing the storyboard</h3><p class="j-muted" id="s25-step">' + (stepLine() || 'Starting') + '</p><p class="v-muted">It reads the style and your words, then saves the storyboard here' + (modelOf(job.writer) ? ' (' + esc(modelOf(job.writer)) + ')' : '') + '. This can take 5 to 15 minutes.</p><div class="v-row"><button type="button" class="v-button quiet" data-s="stopwrite">' + ic('square') + ' Stop</button></div></div>'
    : writers.length ? '<div class="j-panel"><h3>' + ic('sparkles') + ' Write the storyboard</h3>' + (job.writer_error ? '<p class="j-error" role="alert">' + esc(job.writer_error) + '</p>' : '') + '<div class="v-row">' + writers.map((w, i) => '<button type="button" class="v-button' + (i ? '' : ' primary') + '" data-s="write" data-w="' + esc(w.name) + '">' + ic('sparkles') + ' With ' + esc(w.name) + '</button>').join('') + '</div></div>'
    : '<div class="j-panel"><h3>' + ic('sparkles') + ' No assistant is set up</h3><div class="v-row"><button type="button" class="v-button primary" data-s="settings">' + ic('settings') + ' Set up an assistant</button></div></div>';
  /* the step line counts up while an assistant works */
  setInterval(() => { const el = q('#s25-step'); if (el && job?.writer && here()) el.innerHTML = stepLine() || 'Starting'; }, 1000);
  window.addEventListener('focus', loadWriters);
  const cutBox = () => writerBox() + (job.writer ? '' : '<div class="j-panel"><h3>' + ic('message-square') + ' Ask your assistant</h3><div class="j-copy"><code id="s25-say">Make the Video Catter style film ' + esc(job.id) + ' (' + esc(job.name) + '). Read get_style_job and get_style sim-things first.</code><button type="button" class="v-button" data-s="copy">' + ic('copy') + ' Copy</button></div></div>');
  function show(keep) {
    if (!job) return brief(); if (job.busy && screen !== 'work' && !keep) { screen = 'work'; shell(job.name, progress()); return wait(); }
    if (screen === 'film' && keep && job.versions.length) return film(); if (!job.plan) { screen = 'stuck'; return shell(job.name, (error || job.error ? '<p class="j-error" role="alert">' + esc(error || job.error) + '</p>' : '') + (job.cut ? (job.answers.ai === 'assistant' ? cutBox() : '') : '') + '<div class="v-row">' + (job.cut && job.answers.ai === 'assistant' ? '' : '<button type="button" class="v-button primary" data-s="retry">' + ic('rotate-ccw') + ' Try again</button>') + '<button type="button" class="v-button quiet" data-s="delete">' + ic('trash-2') + ' Delete</button></div>'); } board(keep);
  }
  async function wait() { const id = job.id; for (; ;) { await new Promise(r => setTimeout(r, 1500)); if (job?.id !== id || screen !== 'work' || !here()) return; const b = await talk('busy').catch(() => null); if (b?.id === id) continue; job = await talk('get', id); screen = 'board'; return show(); } }
  const frame = () => q('#s25-live')?.contentWindow?.SimPreview;
  function loadPreview(at) { const f = q('#s25-live'); if (!f) return; const go = () => { const p = f.contentWindow?.SimPreview; if (!p) return; p.load({ blocks: job.engine, duration: job.cut.duration, cut: file('', job.cut.file).replace('//cut', '/cut') }, at); p.on(tick); p.hands?.({ ask: words, done: (b, c) => change(b, c) }); }; if (f.contentWindow?.SimPreview) go(); else f.onload = go; }
  /* the words under the pointer that may be typed again: a line, a number, or one label of a drawing */
  function words(bid, eid, leaf) {
    const e = job.plan.blocks.find(b => b.id === bid)?.els.find(x => x.id === eid), L = globalThis.simLayerModelV26; if (!e) return null;
    if (e.kind === 'text') return { value: e.text, lines: true, make: v => ({ texts: { [eid]: v } }) }; if (e.kind === 'count') return { value: String(e.to), make: v => ({ texts: { [eid]: v || String(e.to) } }) };
    const l = e.kind === 'graphic' ? L.words(e.with) : e.kind === 'svg' ? L.svgWords(e.svg).map((value, key) => ({ key, value })) : [], flat = s => String(s).replace(/\s+/g, ' ').toLowerCase().trim(), w = l.find(x => flat(x.value) === flat(leaf)) || l.find(x => leaf && (flat(x.value).includes(flat(leaf)) || flat(leaf).includes(flat(x.value)))) || (l.length === 1 ? l[0] : null); return w ? { value: w.value, make: v => ({ words: { [eid]: { key: w.key, value: v } } }) } : null;
  }
  function tick(t, on) { const n = q('#s25-time'); if (!n) return; n.textContent = fmt(t) + ' / ' + fmt(job.cut.duration); const r = q('#s25-scrub'); if (document.activeElement !== r || on) r.value = t; const b = q('[data-s=play]'); if (b && b.dataset.on !== String(on)) { b.dataset.on = on; b.innerHTML = ic(on ? 'pause' : 'play'); b.setAttribute('aria-label', on ? 'Pause' : 'Play'); icons(); } const i = job.plan.blocks.findIndex(x => t < x.t1 - .001); if (i >= 0 && i !== sel) { sel = i; mark(); } }
  const mark = scroll => { qa('.s25-block').forEach((n, i) => n.classList.toggle('on', i === sel)); if (scroll) qa('.s25-block')[sel]?.scrollIntoView({ block: 'nearest' }); };
  function blockCard(b, i) {
    const s = job.stills?.[b.id], bad = job.faults.filter(f => f.block === b.id), [icon, label] = ROUTE[b.route], edits = b.els.filter(e => e.kind === 'text' || e.kind === 'count'), talkOn = job.comments.filter(c => c.block === b.id);
    return '<article class="s25-block' + (i === sel ? ' on' : '') + (job.changed?.includes(b.id) ? ' new' : '') + '" data-b="' + esc(b.id) + '"><button type="button" class="s25-still" data-s="goto" data-i="' + i + '" aria-label="Show block ' + (i + 1) + '">' + (s ? '<img src="' + file('board', s.file) + '" alt="" loading="lazy">' : '') + '<em>' + (i + 1) + '</em></button><div class="s25-body"><header><b>' + esc(b.name) + '</b><span class="j-chip">' + ic(icon) + ' ' + label + '</span><span class="v-muted">' + fmt(b.t0) + ' · ' + (b.t1 - b.t0).toFixed(1) + ' s</span><button type="button" class="v-button quiet s25-x" data-s="removeblock" aria-label="Remove block ' + (i + 1) + '">' + ic('trash-2') + '</button></header>'
      + '<p class="s25-line">' + esc(b.line) + '</p>' + (b.see ? '<p class="v-muted">' + esc(b.see) + '</p>' : '') + (edits.length ? '<div class="s25-texts">' + edits.map(e => '<input class="v-input" data-el="' + esc(e.id) + '" maxlength="90" aria-label="On-screen text" value="' + esc(e.kind === 'count' ? e.to : e.text) + '">').join('') + '</div>' : '')
      + (bad.length ? '<p class="s25-bad">' + ic('triangle-alert') + ' ' + esc(bad.map(f => f.text).join(' ')) + '</p>' : '') + talkOn.map(c => '<p class="s25-com' + (c.status === 'done' ? ' done' : '') + '">' + ic(c.status === 'done' ? 'check' : 'message-square') + '<span>' + esc(c.text) + (c.reply ? '<em>' + esc(c.reply) + '</em>' : '') + '</span>' + (c.status === 'open' ? '<button type="button" class="v-button quiet p19-x" data-s="uncomment" data-id="' + c.id + '" aria-label="Remove comment">' + ic('x') + '</button>' : '') + '</p>').join('')
      + (job.answers.ai === 'local' ? '' : '<input class="v-input s25-say" data-com="' + esc(b.id) + '" maxlength="1000" placeholder="Comment" aria-label="Comment on block ' + (i + 1) + '" value="' + esc(drafts[b.id] || '') + '">')
      + frameTools(b, i) + '</div></article>';
  }
  /* 0.19.1: change one frame: the assistant writes it again (with the comment typed above, if any), or its pictures are made again */
  const picsOf = b => [...new Set([b.picture, ...b.els.map(e => e.image)].filter(Boolean))].filter(id => job.plan.images.some(m => m.id === id && m.prompt));
  function frameTools(b, i) {
    const redo = job.answers.ai === 'api' || (job.answers.ai === 'assistant' && writers.length), pics = picsOf(b), n = pics.length; if (!redo && !n) return '';
    const cost = n && gen?.model && gen.each != null ? ' · ' + (gen.exact ? '' : 'about ') + money(gen.each * n, gen.unit) : '';
    return '<div class="v-row s25-ftools">' + (redo ? '<button type="button" class="v-button quiet" data-s="redo" data-b="' + esc(b.id) + '"' + (job.writer ? ' disabled' : '') + ' aria-label="Redo frame ' + (i + 1) + '">' + ic('refresh-cw') + ' Redo this frame</button>' : '')
      + (n && gen?.model ? '<button type="button" class="v-button quiet" data-s="repic" data-b="' + esc(b.id) + '"' + (job.making?.length ? ' disabled' : '') + ' aria-label="New ' + (n === 1 ? 'picture' : 'pictures') + ' for frame ' + (i + 1) + '">' + ic('image') + ' New ' + (n === 1 ? 'picture' : n + ' pictures') + cost + '</button>' : '') + '</div>';
  }
  function pictures() {
    const l = job.plan.images.filter(m => job.plan.blocks.some(b => b.picture === m.id || b.els.some(e => e.image === m.id))); if (!l.length) return ''; const left = l.filter(m => !job.images[m.id]);
    return '<section class="s25-pics"><header><h3>Pictures</h3><span class="v-muted">' + (l.length - left.length) + ' of ' + l.length + '</span>' + (job.making?.length ? '' : left.length && gen?.model ? '<button type="button" class="v-button" data-s="genall">' + ic('sparkles') + ' Generate ' + (left.length === l.length ? 'all' : 'the rest') + (gen.each != null ? ' · ' + (gen.exact ? '' : 'about ') + money(gen.each * left.length, gen.unit) : '') + '</button>' : left.length ? '<button type="button" class="v-button quiet" data-s="tools">Connect Magnific or Higgsfield</button>' : '') + '</header><div class="s25-grid">' + l.map(m => { const im = job.images[m.id], st = making[m.id] || (job.making?.includes(m.id) ? 'on' : im ? '' : job.picture_errors?.[m.id]); return '<figure class="s25-pic' + (im ? ' has' : '') + '"><div>' + (im ? '<img src="' + file('images', im.file) + '" alt="' + esc(m.name) + '">' : st === 'on' ? ic('loader') : ic(m.kind === 'cast' ? 'user-round' : m.kind === 'prop' ? 'box' : 'image')) + '</div><figcaption title="' + esc(m.prompt) + '">' + esc(m.name) + '</figcaption>' + (st && st !== 'on' ? '<p class="j-error">' + esc(st) + '</p>' : '') + '<div class="v-row"><button type="button" class="v-button quiet" data-s="ownpic" data-id="' + esc(m.id) + '" aria-label="Use my picture for ' + esc(m.name) + '">' + ic('image-plus') + '</button>' + (gen?.model ? '<button type="button" class="v-button quiet" data-s="genpic" data-id="' + esc(m.id) + '"' + (st === 'on' ? ' disabled' : '') + ' aria-label="' + (im ? 'Generate ' + esc(m.name) + ' again' : 'Generate ' + esc(m.name)) + '">' + ic(im ? 'rotate-ccw' : 'sparkles') + '</button>' : '') + '</div></figure>'; }).join('') + '</div></section>';
  }
  function board(keep) {
    screen = 'board'; const list = q('.s25-list'), top = list?.scrollTop || 0, open = job.comments.filter(c => c.status === 'open').length, at = frame()?.time?.() ?? (job.plan.blocks[sel]?.t0 || 0), left = job.missing.length;
    if (!gen && !gen0) { gen0 = true; prices().then(() => { if (screen === 'board' && here()) board(true); }); }
    const bar = '<div class="v-row s25-actions">' + (job.boards ? '<button type="button" class="v-button quiet" data-s="undo">' + ic('undo-2') + ' Undo</button>' : '') + (job.versions.length ? '<button type="button" class="v-button" data-s="film">' + ic('play') + ' Version ' + job.versions.at(-1).n + '</button>' : '') + (job.answers.ai === 'assistant' ? '<code id="s25-say" hidden>Open the Video Catter style film ' + esc(job.id) + ' (' + esc(job.name) + '): read get_style sim-things and get_style_job, apply my comments and fix what the checker found.</code>' + (writers.length ? '<button type="button" class="v-button" data-s="revise" id="s25-revise"' + (!job.writer && (open || Object.values(drafts).some(Boolean)) ? '' : ' disabled') + '>' + ic('sparkles') + ' Apply comments</button>' : '<button type="button" class="v-button" data-s="copy">' + ic('copy') + ' Copy for my assistant</button>') : '') + (job.answers.ai === 'api' ? '<button type="button" class="v-button" data-s="revise" id="s25-revise"' + (open || Object.values(drafts).some(Boolean) ? '' : ' disabled') + '>' + ic('sparkles') + ' Apply comments</button>' : '') + '<button type="button" class="v-button primary" data-s="make"' + (job.making?.length || job.writer ? ' disabled' : '') + '>' + ic('clapperboard') + (job.versions.length ? ' Update the film' : ' Make the film') + '</button></div>';
    const working = job.writer ? '<p class="s25-working" role="status">' + ic('loader') + ' <span>' + esc(job.writer) + ' is changing the storyboard · <span id="s25-step">' + (stepLine() || 'Starting') + '</span></span><button type="button" class="v-button quiet" data-s="stopwrite">' + ic('square') + ' Stop</button></p>' : job.writer_error ? '<p class="j-error" role="alert">' + esc(job.writer_error) + '</p>' : '';
    const body = (error ? '<p class="j-error" role="alert">' + esc(error) + '</p>' : '') + '<div class="s25-board"><div class="s25-left"><div class="s25-screen"><iframe id="s25-live" src="simthings/engine/preview.html" title="Preview"></iframe></div><div class="s25-transport"><button type="button" class="v-button" data-s="play" aria-label="Play">' + ic('play') + '</button><input type="range" id="s25-scrub" min="0" max="' + job.cut.duration + '" step="0.04" value="' + at + '" aria-label="Time"><span id="s25-time">' + fmt(at) + ' / ' + fmt(job.cut.duration) + '</span></div></div><div class="s25-list">' + working + '<div id="s25-pics">' + pictures() + '</div>' + (job.answers.ai === 'local' ? '' : '<input class="v-input s25-say whole" data-com="" maxlength="1000" placeholder="Comment on the whole film" aria-label="Comment on the whole film" value="' + esc(drafts[''] || '') + '">' + job.comments.filter(c => !c.block).map(c => '<p class="s25-com' + (c.status === 'done' ? ' done' : '') + '">' + ic(c.status === 'done' ? 'check' : 'message-square') + '<span>' + esc(c.text) + (c.reply ? '<em>' + esc(c.reply) + '</em>' : '') + '</span></p>').join('')) + job.plan.blocks.map(blockCard).join('') + '</div></div>';
    if (keep && q('.s25-board')) { // only the list is drawn again, so the preview keeps its place
      const t = document.createElement('div'); t.innerHTML = body; q('.s25-list').replaceWith(t.querySelector('.s25-list')); q('.s25-actions').outerHTML = bar; icons(); q('.s25-list').scrollTop = top; loadPreview(at);
    } else { shell(job.name, bar + body); const l = q('.s25-board'); l.style.setProperty('--top', Math.round(l.getBoundingClientRect().top + (document.scrollingElement?.scrollTop || 0)) + 'px'); loadPreview(at); mark(true); }
  }
  let gen0 = false;
  async function prices() { try { const st = await native.gen('state'), ms = st.models.filter(m => m.kind === 'image' && m.available); const m = ms.find(x => x.id === st.defaults?.image) || ms[0]; if (!m) { gen = { model: null }; return; } gen = { model: m, each: null }; const e = await native.gen('estimate', { kind: 'image', model: m.id, prompt: 'a paper collage character', aspect: m.aspects.includes('2:3') ? '2:3' : m.aspects[0], count: 1 }); Object.assign(gen, { each: e.amount, unit: e.unit, exact: e.exact }); } catch { gen = gen || { model: null }; } }
  // one picture: the request, then the file goes to its place in the storyboard; a returning character is made from its first picture
  const waits = new Map(), refs = {}; native.onGen?.(e => { if (e?.type !== 'job') return; const w = waits.get(e.job.id); if (w && ['done', 'failed', 'stopped'].includes(e.job.status)) { waits.delete(e.job.id); w(e.job); } });
  async function generate(id) {
    const m = job.plan.images.find(x => x.id === id), g = gen?.model, jid = job.id; if (!m || !g || making[id] === 'on') return; making[id] = 'on'; redrawPics();
    try {
      const want = ['set', 'archive'].includes(m.kind) ? ['9:16', '2:3', '3:4'] : ['2:3', '3:4', '1:1', '9:16'], like = m.like && refs[jid + m.like] && g.refs?.image ? refs[jid + m.like] : null;
      const { jobId } = await native.gen('start', { quiet: true, kind: 'image', model: g.id, prompt: m.prompt + (like ? ' The same person as in the reference picture: same face, hair and clothes.' : ''), aspect: want.find(a => g.aspects.includes(a)) || g.aspects[0], count: 1, ...(like ? { refs: [{ type: 'image', source: { media: like } }] } : {}) }), r = await new Promise(res => waits.set(jobId, res));
      if (r.status !== 'done' || !r.media?.length) throw Error(r.error || 'Stopped.'); refs[jid + id] = r.media[0].id; const f = await native.styles('useGenerated', r.media[0].id), j = await talk('addImage', jid, id, f); delete making[id]; if (job?.id === jid && j) { job = j; if (screen === 'board' && here()) board(true); }
    } catch (e) { making[id] = plain(e); if (job?.id === jid) redrawPics(); }
  }
  const redrawPics = () => { const p = q('#s25-pics'); if (p && screen === 'board') { p.innerHTML = pictures(); icons(); } };
  async function generateAll() { const left = job.missing.slice(), first = left.filter(id => !job.plan.images.find(m => m.id === id)?.like || !left.includes(job.plan.images.find(m => m.id === id).like)), next = left.filter(id => !first.includes(id)); for (const set of [first, next]) { const l = set.slice(); await Promise.all(Array.from({ length: 3 }, async () => { while (l.length) await generate(l.shift()); })); } }

  // the finished film opens in the editor as layers
  async function toEditor() { status('Making the project…'); const r = await talk('openInEditor', job.id); status(''); await window.nativeShell?.workspace?.open?.(r.project_id); document.querySelector('.v-nav [data-route=editor]')?.click(); if (r.checks?.length) status(r.checks.map(c => c[1]).join('. ') + '.'); }

  // ---------------------------------------------------------------- 4. the film
  function film() {
    screen = 'film'; const v = job.versions.at(-1); shell(job.name, (error ? '<p class="j-error" role="alert">' + esc(error) + '</p>' : '') + '<div class="v-row s25-actions"><button type="button" class="v-button" data-s="board">' + ic('layout-panel-top') + ' Storyboard</button><button type="button" class="v-button primary" data-s="editor">' + ic('scissors') + ' Open in the editor</button></div>'
      + '<div class="s25-film"><video id="s25-film" src="' + file('versions', 'v' + v.n + '.mp4') + '" controls playsinline></video><aside><h3>Version ' + v.n + '</h3><p class="v-muted">' + fmt(v.seconds) + ' · ' + v.cues + ' sounds · ' + (v.loudness?.film ?? '') + ' LUFS</p>' + v.blocks.map((b, i) => '<button type="button" class="s25-sec" data-s="jump" data-t="' + b.t0 + '"><em>' + (i + 1) + '</em><b>' + esc(b.name) + '</b><span>' + fmt(b.t0) + '</span></button>').join('') + '</aside></div>');
  }

  // ---------------------------------------------------------------- actions
  const saveDrafts = async () => { for (const [b, t] of Object.entries(drafts)) if (t.trim()) { job = await talk('comment', job.id, { block: b || null, text: t }); delete drafts[b]; } };
  /* changes are saved one after the other; the board is drawn again when the last one is in and no hand is on the preview */
  let saving = Promise.resolve(), queued = 0;
  function change(b, c) {
    const id = job.id; queued++; status('Drawing…'); return saving = saving.then(async () => {
      let bad = ''; try { const j = await talk('setBlock', id, b, c); if (job?.id === id) job = j; } catch (e) { bad = plain(e); } queued--; if (job?.id !== id) return; if (bad) error = bad; else if (!queued) error = '';
      while (!queued && job?.id === id && screen === 'board' && frame()?.busy?.()) await new Promise(r => setTimeout(r, 120)); if (queued || job?.id !== id) return; status(error); if (screen === 'board' && here()) board(true);
    });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-s]'); if (!b || !b.closest('#v-content .s25')) return; e.preventDefault(); const a = b.dataset.s, p = frame();
    try {
      if (a === 'back') { p?.pause(); jobToken++; screen = null; const j = globalThis.stylesJ; job = screen === 'ask' ? job : null; error = ''; return j?.tab('Talking head'); }
      if (a === 'settings' || a === 'tools') return void window.openSettingsV17?.('ai');
      if (a === 'addfoot') { const got = (await native.pick(['video']) || []).filter(x => x.kind === 'video'); for (const x of got) if (!ask.footage.some(y => y.id === x.id)) ask.footage.push(x); if (!ask.name && ask.footage[0]) ask.name = ask.footage[0].name.replace(/\.[^.]+$/, ''); error = ''; return brief(); }
      if (a === 'dropfoot') { ask.footage = ask.footage.filter(x => x.id !== b.dataset.id); return brief(); }
      if (a === 'addown') { for (const f of await native.styles('pickPictures')) if (!ask.own.includes(f)) ask.own.push(f); return brief(); }
      if (a === 'dropown') { ask.own = ask.own.filter(f => f !== b.dataset.f); return brief(); }
      if (a === 'stop') { await talk('cancel', job.id); status('Stopping…'); return; }
      if (a === 'retry') return void await work('prepare');
      if (a === 'delete') { if (!confirm('Delete this film and everything made for it?')) return; await talk('remove', job.id); job = null; return globalThis.stylesJ?.tab('Talking head'); }
      if (a === 'write') { const w = b.dataset.w; job = await talk('write', job.id, w); job.writer = w; return void show(true); }
      if (a === 'stopwrite') { await talk('stopWriting', job.id); return; }
      if (a === 'copy') { await navigator.clipboard.writeText(q('#s25-say').textContent); return status('Copied.'); }
      if (a === 'play') { if (p?.playing()) p.pause(); else p?.play(p.time() > job.cut.duration - .2 ? 0 : null); return; }
      if (a === 'goto') { sel = +b.dataset.i; mark(); const x = job.plan.blocks[sel]; p?.seek(job.stills?.[x.id]?.at ?? x.t0); return; }
      if (a === 'removeblock') return void await change(b.closest('.s25-block').dataset.b, { remove: true });
      if (['undo', 'uncomment', 'revise', 'make', 'ownpic', 'genpic', 'genall', 'film'].includes(a)) await saving;
      if (a === 'undo') { job = await talk('undo', job.id); return board(true); }
      if (a === 'uncomment') { job = await talk('uncomment', job.id, b.dataset.id); return board(true); }
      /* 0.19.1: with a background assistant the board stays open while it changes the storyboard */
      const reviseNow = async () => { if (job.answers.ai !== 'assistant') return void await work('revise'); error = ''; try { job = await talk('revise', job.id); job = await talk('get', job.id); } catch (e) { error = plain(e); } board(true); };
      if (a === 'revise') { p?.pause(); await saveDrafts(); return void await reviseNow(); }
      if (a === 'redo') { p?.pause(); const id = b.dataset.b, t = (drafts[id] || '').trim(); drafts[id] = t ? 'Redo this frame: ' + t : 'Redo this frame with a different idea, layout and picture. Keep its words and timing.'; await saveDrafts(); return void await reviseNow(); }
      if (a === 'repic') { const blk = job.plan.blocks.find(x => x.id === b.dataset.b); if (blk) await Promise.all(picsOf(blk).map(id => generate(id))); return; }
      if (a === 'ownpic') { const j = await talk('addImage', job.id, b.dataset.id, null); if (j) { job = j; board(true); } return; }
      if (a === 'genpic') return void await generate(b.dataset.id); if (a === 'genall') return void await generateAll();
      if (a === 'make') { p?.pause(); if (job.missing.length && !confirm(job.missing.length + (job.missing.length === 1 ? ' picture is' : ' pictures are') + ' still missing. Make the film with boxes in their place?')) return; await saveDrafts().catch(() => { }); job = await talk('approve', job.id, true); if (await work('render')) await toEditor(); return; }
      if (a === 'film') return film(); if (a === 'board') { error = ''; return board(); }
      if (a === 'jump') { const v = q('#s25-film'); v.currentTime = +b.dataset.t; return void v.play().catch(() => { }); }
      if (a === 'editor') { b.disabled = true; return void await toEditor(); }
    } catch (x) { error = plain(x); status(error); if (screen === 'ask') brief(); else if (screen === 'film') film(); else if (job) show(true); }
  });
  document.addEventListener('input', e => { if (!e.target.closest?.('#v-content .s25')) return; if (e.target.id === 's25-scrub') { const p = frame(); p?.pause(); p?.seek(+e.target.value); } if (e.target.dataset.com != null) { drafts[e.target.dataset.com] = e.target.value; const r = q('#s25-revise'); if (r) r.disabled = !Object.values(drafts).some(t => t.trim()) && !job.comments.some(c => c.status === 'open'); } });
  document.addEventListener('change', e => { const n = e.target.closest?.('#v-content .s25-texts input'); if (n) change(n.closest('.s25-block').dataset.b, { texts: { [n.dataset.el]: n.value } }); });
  document.addEventListener('keydown', async e => { if (e.key !== 'Enter' || !e.target.matches?.('#v-content .s25-say') || !e.target.value.trim()) return; e.preventDefault(); const b = e.target.dataset.com; delete drafts[b]; await saving; job = await talk('comment', job.id, { block: b || null, text: e.target.value }); board(true); });
  globalThis.simThingsV25 = { STYLE, start() { job = null; ask = null; error = ''; drafts = {}; sel = 0; brief(); }, async open(id) { job = await talk('get', id); error = ''; drafts = {}; sel = 0; gen0 = false; screen = null; show(); }, state: () => ({ screen, job, ask, gen }) };
})();
