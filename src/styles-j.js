/* Round 4, Phase J (sections 13 and 15): the Styles studio screen.
   Gallery (bundled preview loops, one-time download) → one set of questions → plan checkpoint → live progress
   per shot → review room (notes pinned to a time, drawings on the frame, versions with A/B compare, Approve)
   → "Open in editor" (one clip per shot). Settings → Styles lists the downloads with Remove buttons. */
(() => {
  'use strict';
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => window.nativeShell?.icons?.();
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const call = (m, ...a) => window.native.styles(m, ...a);
  const status = t => { const el = q('#v-status'); if (el) el.textContent = t; };
  const clock = s => { s = Math.max(0, +s || 0); return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
  const mb = b => b < 1e6 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1e6).toFixed(1) + ' MB';
  const media = (job, file) => 'visor://media/styles/' + encodeURIComponent(job.id) + '/' + String(file).split(/[\\/]/).slice(-2).map(encodeURIComponent).join('/');
  const TABS = ['Animated', 'Real footage', 'Talking head', 'My styles'];
  // What the gallery shows before anything is downloaded. The preview loops ship with the app.
  const CATALOG = [{ id: 'paper-collage', tab: 'Animated', name: 'Paper collage', preview: 'styles/previews/paper-collage.mp4', summary: 'An explainer made of paper: cut-out pictures with sticker edges, words cut from magazines letter by letter, torn paper and flat paper shapes, in stop motion.', goodFor: ['Explainers', 'History and science', 'Reels and shorts'], notFor: ['Product demos', 'Talking head'], lengths: '20 s to 2 min', uses: 'AI optional: an assistant or API key can write the plan and add pictures' }];
  const STATE = { planning: ['Writing the plan', 'run'], 'plan ready': ['Plan ready to check', 'wait'], 'plan approved': ['Ready to render', 'ok'], rendering: ['Rendering', 'run'], review: ['In review', 'wait'], approved: ['Approved', 'ok'], questions: ['Questions', 'wait'] };
  const STEPS = [['Plan', ['planning', 'plan ready']], ['Render', ['plan approved', 'rendering']], ['Review', ['review']], ['Approved', ['approved']]];

  let view = { screen: 'gallery', tab: 'Animated', jobId: null, editPlan: false, compare: null }, cat = null, job = null, jobs = [], dl = null, prog = {}, err = null, refreshTimer = null;

  // ---------------------------------------------------------------- gallery
  async function load() { try { [cat, jobs] = await Promise.all([call('catalog'), call('jobs')]); err = null; } catch (e) { err = plain(e); cat = cat || { available: [], installed: {}, styles: [] }; } }
  function cardFor(c) {
    const a = (cat?.available || []).find(x => x.id === c.id), inst = cat?.installed?.[c.id], busy = dl && dl.id === c.id;
    const size = a ? mb(a.size) : '';
    let action;
    if (busy) action = '<div class="j-dl"><div class="j-bar"><i style="width:' + Math.round(100 * dl.done / Math.max(1, dl.total)) + '%"></i></div><span>' + mb(dl.done) + ' of ' + mb(dl.total) + '</span><button class="v-button" data-j="cancel-dl">Stop</button></div>';
    else if (inst) action = '<button class="v-button primary" data-j="make" data-id="' + c.id + '">' + ic('wand-sparkles') + ' Make a film</button>' + (a?.update ? '<button class="v-button" data-j="install" data-id="' + c.id + '">Update to ' + esc(a.version) + '</button>' : '');
    else if (a) action = '<p class="j-note">Needs a one-time download · ' + size + ' · stays on this computer</p><button class="v-button primary" data-j="install" data-id="' + c.id + '">' + ic('download') + ' Download</button>';
    else action = '<p class="j-note">' + esc(cat?.error || 'Not available to download yet.') + '</p>';
    return '<article class="j-card" data-style="' + c.id + '"><div class="j-loop"><video src="' + c.preview + '" muted loop playsinline preload="metadata" aria-label="' + esc(c.name) + ' preview"></video><span class="j-loophint">' + ic('play') + ' Hover to play</span></div>'
      + '<div class="j-cardbody"><h3>' + esc(c.name) + (inst ? ' <span class="j-badge ok">Downloaded</span>' : '') + '</h3><p class="v-muted">' + esc(c.summary) + '</p>'
      + '<div class="j-chips"><span class="j-chiplabel">Good for</span>' + c.goodFor.map(x => '<span class="j-chip">' + esc(x) + '</span>').join('') + '</div>'
      + '<div class="j-chips"><span class="j-chiplabel">Not for</span>' + c.notFor.map(x => '<span class="j-chip no">' + esc(x) + '</span>').join('') + '</div>'
      + '<p class="j-meta">' + ic('timer') + ' ' + esc(c.lengths) + ' · ' + ic('sparkles') + ' ' + esc(c.uses) + '</p><div class="v-row j-actions">' + action + '</div></div></article>';
  }
  function gallery() {
    const box = q('#v-content'); if (!box) return;
    const list = CATALOG.filter(c => c.tab === view.tab);
    box.innerHTML = window.nativeShell.header('Styles', 'Make a whole video in an editing style. Answer a few questions, check the plan, review the film, then finish it in the editor.')
      + '<div class="v20-tabs j-tabs" role="tablist" aria-label="Style groups">' + TABS.map(t => '<button type="button" role="tab" data-j="tab" data-tab="' + esc(t) + '" class="' + (t === view.tab ? 'active' : '') + '" aria-selected="' + (t === view.tab) + '">' + esc(t) + '</button>').join('') + '</div>'
      + (err ? '<p class="j-error" role="alert">' + esc(err) + '</p>' : '')
      + (list.length ? '<div class="j-gallery">' + list.map(cardFor).join('') + '</div>' : '<div class="v-empty j-empty vc-empty small"><img src="icon.svg" alt="" draggable="false"><h3>No styles here yet</h3><p>' + (view.tab === 'My styles' ? 'Your own style files (STYLE.md) will be listed here. Importing them is planned next.' : view.tab + ' styles are planned next, built on the editor\'s own engines.') + '</p></div>')
      + '<div class="v-sectionhead"><h2>Your style films</h2></div>'
      + (jobs.length ? '<div class="j-jobs">' + jobs.map(j => { const [label, kind] = STATE[j.state] || [j.state, 'wait']; return '<button class="j-job" data-j="open" data-id="' + j.id + '"><strong>' + esc(j.name) + '</strong><span class="j-badge ' + kind + '">' + esc(label) + '</span><span class="v-muted">' + esc(j.shape) + ' · ' + (j.versions ? 'v' + j.versions : 'no version yet') + (j.open_notes ? ' · ' + j.open_notes + ' open note' + (j.open_notes > 1 ? 's' : '') : '') + '</span></button>'; }).join('') + '</div>' : (globalThis.catEmptyVC ? globalThis.catEmptyVC('No films yet', 'Films you make in a style appear here.', '', true) : '<div class="v-empty">Films you make in a style appear here.</div>'));
    icons();
    qa('.j-loop video').forEach(v => { const card = v.closest('.j-card'); card.onmouseenter = card.onfocusin = () => v.play().catch(() => { }); card.onmouseleave = () => { v.pause(); }; });
  }

  // ---------------------------------------------------------------- questions
  function ask(styleId) {
    const st = (cat?.styles || []).find(s => s.id === styleId); if (!st) { view.screen = 'gallery'; return gallery(); }
    const d = st.questions || {}, voices = cat?.voices || [];
    const radio = (name, items, val) => '<div class="j-seg" role="radiogroup">' + items.map(([v, l]) => '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (String(v) === String(val) ? ' checked' : '') + '><span>' + esc(l) + '</span></label>').join('') + '</div>';
    q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-j="gallery">' + ic('arrow-left') + ' Styles</button></div>' + window.nativeShell.header(esc(st.name), 'One set of questions. The defaults are filled in; change what you like.')
      + '<form class="j-form" id="j-ask" data-style="' + st.id + '">'
      + '<label class="j-field"><span>Topic</span><input class="v-input" id="j-topic" maxlength="200" placeholder="For example: Why sunsets are orange" value="' + esc(d.topic || '') + '"></label>'
      + '<label class="j-field"><span>Script <em>optional</em></span><textarea class="v-input" id="j-script" rows="5" maxlength="6000" placeholder="Paste the narration word for word, or leave it empty and the AI writes it.">' + esc(d.script || '') + '</textarea></label>'
      + '<div class="j-field"><span>Length</span>' + radio('j-length', st.lengths.map(l => [l, l < 60 ? l + ' s' : l / 60 + ' min']), d.length) + '</div>'
      + '<div class="j-field"><span>Shape</span>' + radio('j-shape', st.shapes.map(s => [s, s === '9:16' ? '9:16 Reel' : s === '16:9' ? '16:9 Wide' : '1:1 Square']), d.shape) + '</div>'
      + '<div class="j-field"><span>Look</span>' + radio('j-look', st.looks.map(l => [l.id, l.name]), d.look) + '<small class="v-muted" id="j-looknote">' + esc(st.looks.find(l => l.id === d.look)?.note || '') + '</small></div>'
      + '<div class="j-field"><span>Narration</span>' + radio('j-narration', [...(window.native.platform === 'darwin' ? [['mac', 'Mac voice']] : []), ['file', 'My recording'], ['none', 'No narration']], window.native.platform === 'darwin' ? d.narration : 'none')
      + '<div class="j-sub" data-for="mac"><select class="v-select" id="j-voice" aria-label="Voice"><option value="">System voice</option>' + voices.map(v => '<option value="' + esc(v.name) + '">' + esc(v.name) + ' (' + esc(v.lang.replace('_', '-')) + ')</option>').join('') + '</select></div>'
      + '<div class="j-sub" data-for="file" hidden><button type="button" class="v-button" data-j="pick-voice">' + ic('file-audio') + ' Choose recording</button> <span id="j-voicefile" class="v-muted"></span></div></div>'
      + '<label class="j-check"><input type="checkbox" id="j-captions"' + (d.captions !== false ? ' checked' : '') + '> Captions on the film</label>'
      + '<div class="j-field"><span>Who writes the plan</span>' + radio('j-ai', [['assistant', 'My assistant app'], ['api', 'API key'], ['local', 'No AI: use my script']], d.ai || 'assistant')
      + '<small class="v-muted" id="j-ainote"></small></div>'
      + '<p class="j-error" id="j-askerr" role="alert" hidden></p>'
      + '<div class="v-row"><button class="v-button primary" type="submit">' + ic('arrow-right') + ' Continue to the plan</button><button type="button" class="v-button quiet" data-j="gallery">Cancel</button></div></form>';
    const form = q('#j-ask');
    const sync = () => {
      const n = form.querySelector('[name=j-narration]:checked')?.value; qa('.j-sub').forEach(x => { x.hidden = x.dataset.for !== n; });
      const l = form.querySelector('[name=j-look]:checked')?.value; q('#j-looknote').textContent = st.looks.find(x => x.id === l)?.note || '';
      const ai = form.querySelector('[name=j-ai]:checked')?.value;
      q('#j-ainote').textContent = ai === 'assistant' ? 'Claude, Codex or Antigravity plans the film and adds pictures through Video Catter’s connector (Settings → AI). It runs on your assistant’s plan; nothing is billed here.' : ai === 'api' ? 'Video Catter asks the AI service chosen in Settings → AI, with your own key. A plan costs a few cents at most.' : 'Each sentence of your script becomes a shot. Paper shapes and cut-out words, no pictures unless you add them.';
    };
    form.onchange = sync; sync(); icons();
    form.onsubmit = async e => {
      e.preventDefault(); const errBox = q('#j-askerr'); errBox.hidden = true;
      const val = n => form.querySelector('[name=' + n + ']:checked')?.value;
      const answers = { topic: q('#j-topic').value, script: q('#j-script').value, length: +val('j-length'), shape: val('j-shape'), look: val('j-look'), narration: val('j-narration'), voice: q('#j-voice')?.value || '', voice_file: form.dataset.voiceFile || '', captions: q('#j-captions').checked, ai: val('j-ai') };
      const b = form.querySelector('[type=submit]'); b.disabled = true;
      try { const j = await call('start', { style: st.id, answers }); view = { ...view, screen: 'job', jobId: j.id, editPlan: false }; job = j; jobPage(); if (answers.ai !== 'assistant') await call('plan', j.id).then(x => { job = x; jobPage(); }, e2 => { status(plain(e2)); refresh(); }); }
      catch (e2) { errBox.textContent = plain(e2); errBox.hidden = false; b.disabled = false; }
    };
  }

  // ---------------------------------------------------------------- job page
  function steps() {
    const at = STEPS.findIndex(([, states]) => states.includes(job.state));
    return '<ol class="j-steps">' + STEPS.map(([n], i) => '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '">' + (i < at ? ic('check') : '<b>' + (i + 1) + '</b>') + esc(n) + '</li>').join('') + '</ol>';
  }
  function pictureUrl(id) { const im = job.images[id]; return im ? media(job, im.file) : ''; }
  function planEditor(editable) {
    const shots = job.plan?.shots || [];
    return '<div class="j-plan">' + shots.map((s, i) => '<div class="j-shot" data-shot="' + s.id + '"><div class="j-shotno">' + (i + 1) + '<span>' + esc(job.timing?.[s.id] ? clock(job.timing[s.id].end - job.timing[s.id].start).replace(/^0:/, '') + ' s' : '') + '</span></div>'
      + '<div class="j-shotmain">' + (editable
        ? '<label class="j-mini"><span>Narration</span><textarea class="v-input" data-f="line" rows="2" maxlength="220">' + esc(s.line) + '</textarea></label><div class="j-shotrow"><label class="j-mini"><span>Cut-out word</span><input class="v-input" data-f="word" maxlength="14" value="' + esc(s.word) + '"></label><label class="j-mini grow"><span>Supporting line</span><input class="v-input" data-f="headline" maxlength="40" value="' + esc(s.headline || '') + '"></label><label class="j-mini"><span>Paper</span><input type="color" data-f="paper" value="' + esc(s.paper || '#d6d2cb') + '"></label></div>'
        : '<p class="j-line">' + esc(s.line) + '</p><p class="j-word">' + esc(s.word) + (s.headline ? ' <span class="v-muted">· ' + esc(s.headline) + '</span>' : '') + '</p>')
      + '<div class="j-pics">' + s.images.map(im => '<figure class="j-pic" title="' + esc(job.images[im.image_id]?.name || '') + '"><img src="' + pictureUrl(im.image_id) + '" alt=""><figcaption>' + (im.role === 'hero' ? 'Main' : 'Extra') + ' · ' + (im.kind === 'photo' ? 'photo' : 'cutout') + '</figcaption>' + (editable ? '<button class="j-x" data-j="unpic" data-img="' + im.image_id + '" aria-label="Remove picture">×</button>' : '') + '</figure>').join('')
      + (editable && s.images.length < 4 ? '<button class="j-addpic" data-j="pic" aria-label="Add a picture to shot ' + (i + 1) + '">' + ic('image-plus') + '<span>Picture</span></button>' : '') + '</div></div>'
      + (editable && shots.length > 2 ? '<button class="v-button quiet j-del" data-j="delshot" aria-label="Remove shot ' + (i + 1) + '">' + ic('trash-2') + '</button>' : '') + '</div>').join('') + '</div>';
  }
  function readPlan() {
    return { title: job.plan.title, look: job.plan.look, shots: qa('.j-shot').map(el => { const old = job.plan.shots.find(s => s.id === el.dataset.shot), f = k => el.querySelector('[data-f=' + k + ']')?.value; return { ...old, line: f('line') ?? old.line, word: f('word') ?? old.word, headline: f('headline') ?? old.headline, paper: f('paper') ?? old.paper }; }) };
  }
  function progressStrip() {
    const shots = job.plan?.shots || [], p = job.progress || {};
    const tile = (s, i) => { const x = prog[s.id] || {}; const pct = x.done ? 100 : x.frames ? Math.round(100 * x.frame / x.frames) : 0; return '<div class="j-tile ' + (x.done ? 'done' : x.frames ? 'now' : '') + '">' + (x.thumb ? '<img src="' + x.thumb + '" alt="">' : '<span>' + (i + 1) + '</span>') + '<i style="width:' + pct + '%"></i><small>' + esc(s.word) + '</small></div>'; };
    return '<div class="j-progress"><p>' + (p.stage === 'voice' ? 'Recording the narration and timing every word…' : p.stage === 'mix' ? 'Joining the shots and mixing the sound…' : p.stage === 'render' ? 'Drawing shot ' + (p.index + 1) + ' of ' + p.total + ' that changed…' : 'Starting…') + '</p><div class="j-tiles">' + shots.map(tile).join('') + '</div><button class="v-button" data-j="stop">' + ic('square') + ' Stop</button></div>';
  }
  function versionOf(n) { return job.versions.find(v => v.n === n) || job.versions.at(-1); }
  function reviewRoom() {
    const v = versionOf(view.version || job.versions.length), b = view.compare ? versionOf(view.compare) : null, notes = job.notes.slice().sort((x, y) => (y.status === 'open') - (x.status === 'open') || (y.version === v.n) - (x.version === v.n) || y.version - x.version); // open first, then this version, then earlier ones with their answers
    const strip = v.shots.map((s, i) => { const t = v.timing?.[s.id] || {}; return '<button class="j-tile" data-j="seek" data-t="' + t.start + '" title="' + esc(s.line) + '"><img src="' + media(job, 'shots/' + s.id + '-' + v.keys[s.id] + '.jpg') + '" alt="" onerror="this.remove()"><small>' + (i + 1) + ' · ' + esc(s.word) + '</small>' + (v.changed?.includes(s.id) && v.n > 1 ? '<em>changed</em>' : '') + '</button>'; }).join('');
    const send = job.answers.ai === 'api' ? '<button class="v-button" data-j="revise"' + (job.notes.some(n => n.status === 'open') ? '' : ' disabled') + '>' + ic('send') + ' Send notes for v' + (job.versions.length + 1) + '</button>' : job.answers.ai === 'assistant' ? '<p class="j-note">' + ic('message-square') + ' Your assistant reads open notes with get_review_notes. Ask it: “Read my notes on ' + esc(job.name) + ' and make the next version.”</p>' : '<button class="v-button" data-j="editplan">' + ic('pencil') + ' Change shots</button>';
    return '<div class="j-review"><div class="j-stage"><div class="j-videos' + (b ? ' ab' : '') + '"><figure><div class="j-vwrap"><video id="j-video" src="' + media(job, v.file) + '" controls preload="auto" tabindex="0"></video><svg id="j-draw" class="j-draw" hidden></svg></div><figcaption>v' + v.n + (v.summary ? ' · ' + esc(v.summary) : '') + '</figcaption></figure>' + (b ? '<figure><video id="j-video-b" src="' + media(job, b.file) + '" muted preload="auto"></video><figcaption>v' + b.n + '</figcaption></figure>' : '') + '</div>'
      + '<div class="j-tiles j-strip">' + strip + '</div>'
      + '<div class="v-row j-vbar"><label>Version <select class="v-select" id="j-ver">' + job.versions.map(x => '<option value="' + x.n + '"' + (x.n === v.n ? ' selected' : '') + '>v' + x.n + '</option>').join('') + '</select></label>' + (job.versions.length > 1 ? '<label>Compare with <select class="v-select" id="j-cmp"><option value="">Off</option>' + job.versions.filter(x => x.n !== v.n).map(x => '<option value="' + x.n + '"' + (b && x.n === b.n ? ' selected' : '') + '>v' + x.n + '</option>').join('') + '</select></label>' : '') + '<span class="v-grow"></span>' + (job.state === 'approved' && job.approvedVersion === v.n ? '<span class="j-badge ok">' + ic('check') + ' Approved</span>' : '<button class="v-button primary" data-j="approve" data-v="' + v.n + '">' + ic('check') + ' Approve v' + v.n + '</button>') + '</div></div>'
      + '<aside class="j-notes"><h3>Notes</h3><div class="j-newnote"><div class="v-row"><span class="j-time" id="j-ntime">at 0:00.0</span><select class="v-select" id="j-ntarget" aria-label="Note is about"><option value="shot">This shot</option><option value="film">Whole film</option></select><button class="v-button quiet" data-j="draw" aria-pressed="false" title="Draw on the frame">' + ic('pen-line') + ' Draw</button></div>'
      + '<div class="j-tools" hidden><button class="v-button quiet" data-tool="box">Box</button><button class="v-button quiet" data-tool="arrow">Arrow</button><button class="v-button quiet" data-tool="pen">Pen</button><button class="v-button quiet" data-j="clear-draw">Clear</button></div>'
      + '<textarea class="v-input" id="j-ntext" rows="2" maxlength="1000" placeholder="Pause, then press Enter on the film to write a note here"></textarea><button class="v-button" data-j="addnote">' + ic('plus') + ' Add note</button></div>'
      + '<ol class="j-nlist">' + (notes.length ? notes.map(n => { const s = v.shots.find(x => x.id === n.shot); return '<li class="j-n ' + n.status + '"><button class="j-time" data-j="seek" data-t="' + n.time + '" data-note="' + n.id + '">' + clock(n.time) + '</button><span class="v-muted">' + (n.target === 'film' ? 'Whole film' : 'Shot ' + ((v.shots.indexOf(s) + 1) || '?') + (s ? ' · ' + esc(s.word) : '')) + ' · v' + n.version + (n.drawing ? ' · ' + ic('pen-line') : '') + '</span><p>' + esc(n.text) + '</p>' + n.replies.map(r => '<p class="j-reply"><b>' + esc(r.from === 'assistant' ? 'Assistant' : r.from) + ':</b> ' + esc(r.text) + '</p>').join('') + (n.status === 'open' ? '<button class="j-x" data-j="delnote" data-id="' + n.id + '" aria-label="Delete note">×</button>' : '') + '</li>'; }).join('') : '<li class="v-muted">No notes yet.</li>') + '</ol>' + send + '</aside></div>';
  }
  function credits() {
    const st = (cat?.styles || []).find(s => s.id === job.style);
    return '<details class="j-credits"><summary>Credits and licences</summary>' + (job.credits?.length ? '<p><b>Pictures</b></p><ul>' + job.credits.map(c => '<li>' + esc(c) + '</li>').join('') + '</ul>' : '') + '<p><b>Style</b></p><ul>' + (st?.credits || []).map(c => '<li>' + esc(c.what) + ' · ' + esc(c.who) + ' · ' + esc(c.licence) + (c.url ? ' · ' + esc(c.url) : '') + '</li>').join('') + '<li>Paper sounds made on this computer with ffmpeg. Fonts: DM Serif Display, Oswald, DM Mono, Space Grotesk (SIL Open Font License).</li></ul></details>';
  }
  function jobPage() {
    const box = q('#v-content'); if (!box || !job) return;
    const [label, kind] = STATE[job.state] || [job.state, 'wait'], route = job.answers.ai;
    let body = '';
    if (job.state === 'planning') body = route === 'assistant'
      ? '<div class="j-panel"><h3>' + ic('message-square') + ' Ask your assistant to plan it</h3><p>Open Claude, Codex or Antigravity (connected in Settings → AI) and say:</p><div class="j-copy"><code id="j-ask-text">Make the Video Catter style film ' + esc(job.id) + ' (' + esc(job.name) + '). Read get_style_job first.</code><button class="v-button" data-j="copy">' + ic('copy') + ' Copy</button></div><p class="v-muted">The plan appears here as soon as it is saved. Nothing is rendered before you approve it.</p></div>'
      : '<div class="j-panel"><h3>' + (route === 'api' ? 'Writing the plan with your AI service…' : 'Making the plan…') + '</h3><div class="j-bar run"><i></i></div><div class="v-row"><button class="v-button" data-j="stop">' + ic('square') + ' Stop</button><button class="v-button quiet" data-j="replan">Try again</button></div></div>';
    else if (job.state === 'plan ready' || view.editPlan) body = '<div class="j-panel"><h3>Check the plan</h3><p class="v-muted">' + (job.plan?.shots.length || 0) + ' shots. Change any line, word or picture. Nothing is rendered until you approve.</p>' + planEditor(true) + '<div class="v-row j-sticky"><button class="v-button primary" data-j="approve-plan">' + ic('check') + ' Approve plan</button><button class="v-button" data-j="save-plan">Save changes</button>' + (route === 'api' ? '<button class="v-button quiet" data-j="replan">Write it again</button>' : '') + (view.editPlan ? '<button class="v-button quiet" data-j="cancel-edit">Cancel</button>' : '') + '</div></div>';
    else if (job.state === 'plan approved') body = '<div class="j-panel"><h3>Plan approved</h3><p class="v-muted">' + (route === 'assistant' ? 'Your assistant renders the film next, or render it yourself now.' : 'Render the film on this computer. About a second of rendering per second of film.') + '</p><div class="v-row"><button class="v-button primary" data-j="render">' + ic('clapperboard') + ' Render film</button><button class="v-button quiet" data-j="editplan">Change the plan</button></div>' + planEditor(false) + '</div>';
    else if (job.state === 'rendering') body = progressStrip();
    else if (job.versions.length) body = reviewRoom() + (job.state === 'approved' ? '<div class="j-panel j-done"><h3>' + ic('party-popper') + ' Approved</h3><p>Open it as a normal project: one clip per shot, with the narration and sounds on each clip. Trim, retitle or re-time it by hand.</p><div class="v-row"><button class="v-button primary" data-j="editor">' + ic('clapperboard') + ' Open in editor</button><button class="v-button quiet" data-j="reveal">Show files</button></div></div>' : '');
    box.innerHTML = '<div class="j-back"><button class="v-button quiet" data-j="gallery">' + ic('arrow-left') + ' Styles</button></div><div class="j-jobhead"><div><h1>' + esc(job.plan?.title || job.name) + '</h1><p class="v-muted">' + esc(job.answers.shape) + ' · ' + esc(job.answers.length) + ' s · ' + esc(job.plan?.look || job.answers.look) + ' · ' + (route === 'assistant' ? 'planned by your assistant' : route === 'api' ? 'planned with your API key' : 'planned from your script') + '</p></div><span class="j-badge ' + kind + '">' + esc(label) + '</span></div>' + steps()
      + (job.lastRender?.warnings?.length ? '<p class="j-error">' + job.lastRender.warnings.map(esc).join('<br>') + '</p>' : '')
      + body + credits() + '<div class="v-row j-foot"><button class="v-button quiet" data-j="deljob">' + ic('trash-2') + ' Delete this film</button></div>';
    icons(); wireReview();
  }
  async function refresh() {
    if (view.screen === 'job' && view.jobId) { try { job = await call('job', view.jobId); } catch (e) { view.screen = 'gallery'; } }
    if (q('#j-ntext') && document.activeElement === q('#j-ntext')) return; // don't wipe a note being written
    if (view.screen === 'job') { const t = q('#j-video')?.currentTime; jobPage(); if (t && q('#j-video')) q('#j-video').currentTime = t; }
    else { await load(); if (view.screen === 'gallery') gallery(); }
  }
  const later = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 250); };

  // ---------------------------------------------------------------- review room: notes and drawing
  let tool = 'box', drawing = null;
  function wireReview() {
    const v = q('#j-video'); if (!v) return;
    const vb = q('#j-video-b'), svg = q('#j-draw');
    const shotAt = t => { const ver = versionOf(view.version || job.versions.length); return ver.shots.find(s => { const x = ver.timing?.[s.id]; return x && t >= x.start && t < x.end; })?.id || null; };
    const tick = () => { const el = q('#j-ntime'); if (el) el.textContent = 'at ' + clock(v.currentTime); };
    v.ontimeupdate = tick; v.onseeked = () => { tick(); if (vb && Math.abs(vb.currentTime - v.currentTime) > 0.05) vb.currentTime = v.currentTime; };
    if (vb) { v.onplay = () => vb.play().catch(() => { }); v.onpause = () => { vb.pause(); vb.currentTime = v.currentTime; }; }
    v.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); v.pause(); q('#j-ntext')?.focus(); } };
    q('#j-ntext')?.addEventListener('focus', () => v.pause());
    q('#j-ver') && (q('#j-ver').onchange = e => { view.version = +e.target.value; view.compare = null; jobPage(); });
    q('#j-cmp') && (q('#j-cmp').onchange = e => { view.compare = +e.target.value || null; jobPage(); });
    // drawing: an SVG over the frame, in a 1000-wide coordinate box
    // the layer covers the video exactly (same box), so its own rectangle maps the pointer to the frame
    const size = () => { const r = svg.getBoundingClientRect(), ratio = (v.videoHeight || 9) / (v.videoWidth || 16); svg.setAttribute('viewBox', '0 0 1000 ' + Math.round(1000 * ratio)); svg.setAttribute('preserveAspectRatio', 'none'); return { r, k: 1000 / r.width }; };
    let start = null, shape = null;
    v.addEventListener('play', () => { const d = q('#j-draw'); if (d && !d.classList.contains('on') && d.children.length) { d.replaceChildren(); d.hidden = true; } });
    svg.onpointerdown = e => { if (svg.hidden || !svg.classList.contains('on')) return; const { r, k } = size(); start = [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; svg.setPointerCapture(e.pointerId);
      shape = document.createElementNS('http://www.w3.org/2000/svg', tool === 'box' ? 'rect' : 'path'); shape.setAttribute('fill', 'none'); shape.setAttribute('stroke', '#ff3b30'); shape.setAttribute('stroke-width', '6'); shape.setAttribute('stroke-linecap', 'round'); shape.setAttribute('stroke-linejoin', 'round'); if (tool === 'pen') shape.setAttribute('d', 'M' + start.map(Math.round).join(' ')); svg.append(shape); };
    svg.onpointermove = e => { if (!start || !shape) return; const { r, k } = size(), p = [(e.clientX - r.left) * k, (e.clientY - r.top) * k].map(Math.round);
      if (tool === 'box') { shape.setAttribute('x', Math.min(start[0], p[0])); shape.setAttribute('y', Math.min(start[1], p[1])); shape.setAttribute('width', Math.abs(p[0] - start[0])); shape.setAttribute('height', Math.abs(p[1] - start[1])); }
      else if (tool === 'arrow') { const a = Math.atan2(p[1] - start[1], p[0] - start[0]), h = 26, l = [p[0] - h * Math.cos(a - 0.45), p[1] - h * Math.sin(a - 0.45)], rr = [p[0] - h * Math.cos(a + 0.45), p[1] - h * Math.sin(a + 0.45)]; shape.setAttribute('d', 'M' + start.map(Math.round).join(' ') + ' L' + p.join(' ') + ' M' + l.map(Math.round).join(' ') + ' L' + p.join(' ') + ' L' + rr.map(Math.round).join(' ')); }
      else shape.setAttribute('d', shape.getAttribute('d') + ' L' + p.join(' ')); };
    svg.onpointerup = () => { start = null; shape = null; drawing = svg.children.length ? svg.outerHTML.replace(/ id="j-draw"| class="j-draw( on)?"| hidden=""| preserveAspectRatio="none"/g, '') : null; };
    qa('.j-tools [data-tool]').forEach(b => { b.classList.toggle('active', b.dataset.tool === tool); b.onclick = () => { tool = b.dataset.tool; qa('.j-tools [data-tool]').forEach(x => x.classList.toggle('active', x === b)); }; });
    view.shotAt = shotAt;
  }

  // ---------------------------------------------------------------- actions
  function showError(text) {
    status(text); let box = q('#j-actionerr');
    if (!box) { box = document.createElement('p'); box.id = 'j-actionerr'; box.className = 'j-error'; box.setAttribute('role', 'alert'); (q('.j-steps') || q('.j-tabs') || q('#v-content').firstChild)?.after(box); }
    box.textContent = text;
  }
  async function act(b) {
    const a = b.dataset.j, id = view.jobId;
    const run = async (fn, busyText) => { b.disabled = true; if (busyText) status(busyText); try { return await fn(); } catch (e) { showError(plain(e)); throw e; } finally { if (b.isConnected) b.disabled = false; } };
    if (a === 'tab') { view.tab = b.dataset.tab; return gallery(); }
    if (a === 'gallery') { view = { ...view, screen: 'gallery', jobId: null, editPlan: false, compare: null, version: null }; await load(); return gallery(); }
    if (a === 'install') { dl = { id: b.dataset.id, done: 0, total: 1 }; gallery(); try { await call('install', b.dataset.id); status('Paper collage downloaded.'); err = null; } catch (e) { status(plain(e)); err = plain(e); } dl = null; await load(); return gallery(); }
    if (a === 'cancel-dl') { await call('cancelDownload'); return; }
    if (a === 'make') { view.screen = 'ask'; return ask(b.dataset.id); }
    if (a === 'open') { view = { ...view, screen: 'job', jobId: b.dataset.id, version: null, compare: null, editPlan: false }; prog = {}; job = await call('job', b.dataset.id); return jobPage(); }
    if (a === 'pick-voice') { const f = await call('pickVoice'); if (f) { q('#j-ask').dataset.voiceFile = f; q('#j-voicefile').textContent = f.split(/[\\/]/).pop(); } return; }
    if (a === 'copy') { await navigator.clipboard.writeText(q('#j-ask-text').textContent); status('Copied. Paste it into your assistant.'); return; }
    if (a === 'replan') { await run(async () => { job = await call('plan', id); jobPage(); }, 'Writing the plan…'); return; }
    if (a === 'stop') { await call('cancel', id); status('Stopping…'); return; }
    if (a === 'save-plan') { await run(async () => { job = await call('savePlan', id, readPlan()); jobPage(); status('Plan saved.'); }); return; }
    if (a === 'approve-plan') { await run(async () => { await call('savePlan', id, readPlan()); job = await call('approvePlan', id, true); view.editPlan = false; jobPage(); if (job.answers.ai !== 'assistant') { prog = {}; await call('renderAndPublish', id); view.version = null; await refresh(); status('Version ready to review.'); } }); return; }
    if (a === 'editplan') { view.editPlan = true; return jobPage(); }
    if (a === 'cancel-edit') { view.editPlan = false; return jobPage(); }
    if (a === 'render') { prog = {}; await run(async () => { await call('renderAndPublish', id); view.version = null; await refresh(); status('Version ready to review.'); }); return; }
    if (a === 'delshot') { const el = b.closest('.j-shot'); el.remove(); return; }
    if (a === 'pic') { const shotId = b.closest('.j-shot').dataset.shot; await run(async () => { const plan = readPlan(); const r = await call('addImage', id, 'auto'); if (!r) return; const s = plan.shots.find(x => x.id === shotId); s.images = [...s.images, { image_id: r.image_id, role: s.images.some(x => x.role === 'hero') ? 'prop' : 'hero', kind: r.kind }]; job = await call('savePlan', id, plan); jobPage(); if (r.note) status(r.note); }, 'Preparing the picture…'); return; }
    if (a === 'unpic') { const shotId = b.closest('.j-shot').dataset.shot, plan = readPlan(); const s = plan.shots.find(x => x.id === shotId); s.images = s.images.filter(x => x.image_id !== b.dataset.img); if (s.images.length && !s.images.some(x => x.role === 'hero')) s.images[0].role = 'hero'; await run(async () => { job = await call('savePlan', id, plan); jobPage(); }); return; }
    if (a === 'seek') { const v = q('#j-video'); if (v) { v.pause(); v.currentTime = +b.dataset.t + 0.05; const n = job.notes.find(x => x.id === b.dataset.note), svg = q('#j-draw'); if (svg && !svg.classList.contains('on')) { if (n?.drawing) { svg.outerHTML = n.drawing.replace('<svg', '<svg id="j-draw" class="j-draw" preserveAspectRatio="none"'); wireReview(); } else { svg.replaceChildren(); svg.hidden = true; } } } return; }
    if (a === 'draw') { const on = b.getAttribute('aria-pressed') !== 'true', d = q('#j-draw'); b.setAttribute('aria-pressed', String(on)); q('.j-tools').hidden = !on; d.hidden = !on && !d.children.length; d.classList.toggle('on', on); if (on && !drawing) d.replaceChildren(); q('#j-video')?.pause(); return; }
    if (a === 'clear-draw') { const svg = q('#j-draw'); if (svg) svg.replaceChildren(); drawing = null; return; }
    if (a === 'addnote') { const v = q('#j-video'), text = q('#j-ntext').value, target = q('#j-ntarget').value, t = v ? v.currentTime : 0; await run(async () => { await call('addNote', id, { text, time: Math.round(t * 100) / 100, target, shot: view.shotAt ? view.shotAt(t) : null, drawing, version: versionOf(view.version || job.versions.length).n }); drawing = null; q('#j-ntext').value = ''; job = await call('job', id); jobPage(); if (q('#j-video')) q('#j-video').currentTime = t; status('Note added at ' + clock(t) + '.'); }); return; }
    if (a === 'delnote') { await run(async () => { await call('removeNote', id, b.dataset.id); job = await call('job', id); jobPage(); }); return; }
    if (a === 'revise') { prog = {}; await run(async () => { await call('revise', id); view.version = null; await refresh(); status('New version ready.'); }, 'Sending the notes…'); return; }
    if (a === 'approve') { await run(async () => { job = await call('approve', id, +b.dataset.v); jobPage(); }); return; }
    if (a === 'editor') { await run(async () => { const r = await call('openInEditor', id); status('Opened as a project with ' + r.clips + ' clips.'); window.nativeShell?.workspace?.open?.(r.project_id); }, 'Making the project…'); return; }
    if (a === 'reveal') { await call('reveal', id); return; }
    if (a === 'deljob') { if (!confirm('Delete this film, its versions and notes? This cannot be undone.')) return; await call('removeJob', id); view = { ...view, screen: 'gallery', jobId: null }; await load(); return gallery(); }
    if (a === 'removepack') { if (!confirm('Remove the downloaded style? Films made with it keep their videos, but cannot be rendered again until you download it again.')) return; await run(async () => { await call('removePack', b.dataset.id); await settingsBox(); }); return; }
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (!b || !b.closest('#v-content')) return; e.preventDefault(); act(b).catch(() => { }); });

  // live updates: download progress, plan saved by the assistant, render progress per shot
  window.native?.onStyles?.(d => {
    if (d.stage === 'download') { dl = { id: d.id, done: d.done, total: d.total }; if (view.screen === 'gallery' && q('#v-content .j-gallery')) { const bar = q('.j-dl .j-bar i'), txt = q('.j-dl span'); if (bar) { bar.style.width = Math.round(100 * d.done / Math.max(1, d.total)) + '%'; txt.textContent = mb(d.done) + ' of ' + mb(d.total); } else gallery(); } return; }
    if (d.jobId && d.jobId === view.jobId && view.screen === 'job') {
      if (d.stage === 'render' && d.shot) { prog[d.shot] = { ...(prog[d.shot] || {}), frame: d.frame, frames: d.frames }; if (job) job.progress = d; if (q('.j-progress')) { q('.j-progress').outerHTML = progressStrip(); icons(); } else later(); return; }
      if (d.stage === 'shot done') { prog[d.shot] = { ...(prog[d.shot] || {}), done: true, thumb: d.thumb ? media(job, 'shots/' + d.thumb.split(/[\\/]/).pop()) : null }; if (q('.j-progress')) { q('.j-progress').outerHTML = progressStrip(); icons(); } return; }
      if (d.stage === 'voice' || d.stage === 'mix') { if (job) { job.state = 'rendering'; job.progress = d; } if (q('.j-progress')) { q('.j-progress').outerHTML = progressStrip(); icons(); } else jobPage(); return; }
      if (d.stage === 'failed') status('Render stopped: ' + d.error);
      later();
    } else if (view.screen === 'gallery' && ['created', 'plan ready', 'version', 'approved', 'note'].includes(d.stage)) later();
  });

  // ---------------------------------------------------------------- Settings → Styles
  async function settingsBox() {
    const box = q('#j-settings'); if (!box) return;
    let c; try { c = await call('catalog'); } catch (e) { box.innerHTML = '<h2>Styles</h2><p class="v-muted">' + esc(plain(e)) + '</p>'; return; }
    const inst = Object.entries(c.installed || {});
    box.innerHTML = '<h2>Styles</h2><p class="v-muted">Styles are downloaded only when you ask, checked with SHA-256, and kept in Video Catter’s data folder. Everything else in the app works without them.</p>'
      + (inst.length ? '<ul class="j-packs">' + inst.map(([id, r]) => '<li><strong>' + esc((c.styles.find(s => s.id === id) || {}).name || id) + '</strong><span class="v-muted">version ' + esc(r.version) + ' · ' + mb(r.size || 0) + '</span><button class="v-button" data-j="removepack" data-id="' + esc(id) + '">' + ic('trash-2') + ' Remove</button></li>').join('') + '</ul>' : '<p>No style is downloaded.</p>')
      + (c.error ? '<p class="v-muted">' + esc(c.error) + '</p>' : '') + '<p class="v-muted">Credits: Paper collage is ported from collage-skill by Prakhar Mehta (MIT licence).</p>';
    icons();
  }
  new MutationObserver(() => { const b = q('#j-settings'); if (b && !b.dataset.filled) { b.dataset.filled = '1'; settingsBox(); } }).observe(document.body, { childList: true, subtree: true });

  globalThis.stylesJ = { async page() { view = { ...view, screen: 'gallery', jobId: null, editPlan: false, compare: null, version: null }; await load(); gallery(); }, refresh, state: () => ({ view, job, prog }) };
})();
