/* Round 4, Phase J (sections 13 and 15): the Styles studio screen.
   Gallery (bundled preview loops, one-time download) → one set of questions → plan checkpoint → live progress
   per shot → review room (notes pinned to a time, drawings on the frame, versions with A/B compare, Approve)
   → "Open in editor" (one clip per shot). Settings → Styles lists the downloads with Remove buttons. */
(() => {
  'use strict';
  /* a shot picture that is not there yet leaves no broken image (the page policy allows no inline handlers) */
  document.addEventListener('error', e => { if (e.target?.matches?.('img[data-gone]')) e.target.remove(); }, true);
  /* 0.21: these pages are drawn again by progress events and timers. When the person has moved to another page (Settings, Home), the drawing goes to a spare element instead of replacing that page. */
  const offPageV21 = document.createElement('div');
  const q = s => s === '#v-content' && window.nativeShell?.currentRoute && window.nativeShell.currentRoute() !== 'styles' ? offPageV21 : document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => window.nativeShell?.icons?.();
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  /* the export window loads this file too and has no bridge: a call there fails as a promise, never as a thrown error at load */
  const call = (m, ...a) => window.native?.styles ? window.native.styles(m, ...a) : Promise.reject(Error('Not available here.'));
  const status = t => { const el = q('#v-status'); if (el) el.textContent = t; };
  const clock = s => { s = Math.max(0, +s || 0); return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
  const mb = b => b < 1e6 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1e6).toFixed(1) + ' MB';
  const media = (job, file) => 'visor://media/styles/' + encodeURIComponent(job.id) + '/' + String(file).split(/[\\/]/).slice(-2).map(encodeURIComponent).join('/');
  const TABS = ['Animated reels', 'Motion graphics', 'Explainers', 'Art and drawing', 'Music videos', 'Talking head']; /* 0.20 (phase 5): three more sections */
  const WIDE = c => c === 'Motion graphics' || c === 'Explainers';
  /* 0.20: a style by id: a downloaded pack, or one of the animated reels that ship with the app */
  const styleById = id => (cat?.styles || []).find(x => x.id === id) || (cat?.reels || []).find(x => x.id === id) || null;
  // What the gallery shows before anything is downloaded. The preview loops ship with the app.
  const CATALOG = [{ id: 'podcast-edit', short: 'Paper cards, big numbers and push-ins on what you say.', tab: 'Talking head', builtin: true, name: 'Podcast style edit', summary: 'Your talking-head footage cut into a warm editorial podcast edit: stitched paper cards on the spoken word, big numbers, name reveals, push-ins on claims and a card over every jump cut.', goodFor: ['Interviews', 'Finance and business', 'Explainers to camera'], notFor: ['Animation', 'Music videos'], lengths: '30 s to 10 min', uses: 'English or Hindi. Needs your AI: it writes the storyboard from your footage' }, { id: 'sim-things', short: 'Your footage cut clean, with paper-collage scenes on what you say.', tab: 'Talking head', builtin: true, name: 'Sim Things', summary: 'Your talking-head footage cut clean, then turned into a paper-collage reel: illustrated cut-out scenes and pastel plates on the spoken word, big editorial type, a moving camera, sound effects and music.', goodFor: ['Reels and shorts', 'Explainers to camera', 'Stories with jokes'], notFor: ['Landscape video', 'Long interviews'], lengths: '20 s to 2 min', uses: 'Vertical 9:16. Needs your AI or your assistant; pictures from your image tool' }, { id: 'paper-collage', short: 'An explainer made of paper cut-outs, in stop motion.', tab: 'Animated', name: 'Paper collage', preview: 'styles/previews/paper-collage.mp4', summary: 'An explainer made of paper: cut-out pictures with sticker edges, words cut from magazines letter by letter, torn paper and flat paper shapes, in stop motion.', goodFor: ['Explainers', 'History and science', 'Reels and shorts'], notFor: ['Product demos', 'Talking head'], lengths: '20 s to 2 min', uses: 'Needs your AI or your assistant: it writes the plan and adds pictures' }];
  const STATE = { cutting: ['Cutting the footage', 'run'], planning: ['Writing the plan', 'run'], 'plan ready': ['Plan ready to check', 'wait'], 'plan approved': ['Ready to render', 'ok'], rendering: ['Rendering', 'run'], review: ['In review', 'wait'], approved: ['Approved', 'ok'], questions: ['Questions', 'wait'] };
  const STEPS = [['Storyboard', ['planning', 'plan ready']], ['Build', ['plan approved', 'rendering']], ['In the editor', ['review', 'approved']]];

  let elVoices = null;
  let view = { screen: 'gallery', tab: 'Animated reels', films: false, rf: { q: '', group: '', topic: '', all: '' }, jobId: null, editPlan: false, compare: null }, cat = null, job = null, jobs = [], dl = null, prog = {}, err = null, refreshTimer = null;

  // ---------------------------------------------------------------- gallery
  const allJobs = async () => [...await call('talk', 'list').catch(() => []), ...await call('jobs')].sort((a, b) => String(b.updated || b.created || '').localeCompare(String(a.updated || a.created || '')));
  let loaded = false;
  async function load() { loadLessons().catch(() => { }); try { [cat, jobs] = await Promise.all([call('catalog'), allJobs()]); err = null; loaded = true; await loadLessons(); } catch (e) { err = plain(e); cat = cat || { available: [], installed: {}, styles: [] }; } }
  /* 0.19.1: the film list is in the order films were last opened (a film never opened counts from when it was made) */
  const OPENED = 'vc-films-opened-v19', openedAt = () => { try { return JSON.parse(localStorage.getItem(OPENED) || '{}') || {}; } catch { return {}; } };
  function markOpened(id) { try { const m = openedAt(); m[id] = Date.now(); const keep = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 300); localStorage.setItem(OPENED, JSON.stringify(Object.fromEntries(keep))); } catch { } }
  function recentFirst(list) { const m = openedAt(), at = j => Math.max(+m[j.id] || 0, Date.parse(j.updated || j.created || '') || 0); return list.map((j, i) => [j, at(j), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]); }
  function cardFor(c) {
    const a = (cat?.available || []).find(x => x.id === c.id), inst = cat?.installed?.[c.id], busy = dl && dl.id === c.id;
    const size = a ? mb(a.size) : '';
    let action;
    if (c.builtin) action = '<button class="v-button primary" data-j="make-builtin" data-id="' + c.id + '">' + ic('wand-sparkles') + ' Make a video</button>' + lessonsBox(c.id);
    else if (inst) action = '<button class="v-button primary" data-j="make" data-id="' + c.id + '">' + ic('wand-sparkles') + ' Make a film</button>' + lessonsBox(c.id);
    else action = '';
    return '<article class="j-card" data-style="' + c.id + '">' + (c.preview ? '<div class="j-loop"><video src="' + c.preview + '" muted loop playsinline preload="metadata" aria-label="' + esc(c.name) + ' preview"></video><span class="j-loophint" aria-hidden="true">' + ic('play') + '</span></div>' : posterFor(c.id))
      + '<div class="j-cardbody"><h3>' + esc(c.name) + (inst ? ' <span class="j-badge ok">Downloaded</span>' : '') + '</h3><p class="v-muted">' + esc(c.short || c.summary) + '</p>'
      + '<div class="j-chips">' + c.goodFor.map(x => '<span class="j-chip">' + esc(x) + '</span>').join('') + '</div>'
      + '<p class="j-meta">' + ic('timer') + ' ' + esc(c.lengths) + '</p><div class="v-row j-actions">' + action + '</div></div></article>';
  }
  // 0.17: a drawn poster for styles that ship without a preview loop (the podcast edit uses only your footage)
  function posterFor(id) {
    if (id === 'podcast-edit') return '<div class="j-loop j17-poster pod" aria-hidden="true"><div class="j17-p-bg"></div><div class="j17-p-card"><b>₹4.2 L Cr</b><span>in small caps</span></div><div class="j17-p-label"><i>WHY IT MATTERS</i></div><div class="j17-p-cap">the market <u>doubled</u> in 3 years</div></div>';
    if (id === 'sim-things') return '<div class="j-loop j17-poster s25-poster" aria-hidden="true"><i class="blob"></i><i class="sheet"></i><span>This is the</span><b>Style.</b><em>₹4,200</em></div>';
    return '<div class="j-loop j17-poster"></div>';
  }
  // 0.17 (5.4): what each style has learnt from the person's corrections, visible and editable
  let lessonsCache = {};
  function lessonsBox(id) {
    const l = lessonsCache[id] || [];
    return '<details class="j17-lessons" data-style="' + id + '"><summary>' + ic('lightbulb') + ' Lessons ' + (l.length ? '<span class="j-badge">' + l.length + '</span>' : '') + '</summary>' + (l.length ? '<ul>' + l.map((x, i) => '<li><span>' + esc(x) + '</span><button type="button" class="v-button quiet" data-j="dellesson" data-id="' + id + '" data-i="' + i + '" aria-label="Forget this lesson">' + ic('x') + '</button></li>').join('') + '</ul>' : '<p class="v-muted">Nothing yet. Corrections you choose to remember on a storyboard are listed here and used for every later storyboard in this style.</p>') + '<div class="v-row"><input class="v-input" maxlength="200" placeholder="Add a rule, for example: numbers always get their own card" aria-label="New lesson"><button type="button" class="v-button" data-j="addlesson" data-id="' + id + '">Add</button></div></details>';
  }
  async function loadLessons() { await Promise.all(CATALOG.map(async c => { try { lessonsCache[c.id] = await call('lessons', c.id); } catch { lessonsCache[c.id] = []; } })); }
  /* 0.20: Animated reels: 163 styles, found by group, topic or search. A card plays its preview on hover; until a
     preview is rendered the card is drawn in the style's own colours. */
  const GROUPS = { 'Animated reels': ['Ads and promos', 'Faceless explainers', 'Mixed media', 'Culture and craft'], 'Motion graphics': ['Opener', 'Promo', 'Explainer', 'Kinetic typography', 'Product demo'], 'Explainers': ['Tech explainer', 'Data story', 'Product story', 'Kinetic type'], 'Art and drawing': ['Stickman and whiteboard', 'Art movements'], 'Music videos': ['Music video', 'Lyric video'] };
  const reelsHere = () => (cat?.reels || []).filter(r => r.category === view.tab);
  function reelsShown() {
    const f = view.rf, words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const picked = reelsHere().some(r => r.best), narrow = picked && !f.all && !words.length; /* 0.21: the reviewed picks first; a search looks through every style */
    return reelsHere().filter(r => (!narrow || r.best) && (!f.group || r.group === f.group) && (!f.topic || (r.topics || []).includes(f.topic)) && (!words.length || words.every(w => (r.name + ' ' + r.summary + ' ' + r.genre + ' ' + (r.topics || []).join(' ') + ' ' + r.group).toLowerCase().includes(w))));
  }
  function reelCard(r) {
    const c = r.colours || [], bg = c[0] || '#20222B', a = c[2] || c[1] || '#F3EFE4', b2 = c[1] || '#3A3D4A', d = c[3] || a, id = esc(r.id), n = esc(r.name);
    const thumb = r.preview ? '<video src="' + esc(r.preview) + '" muted loop playsinline preload="none"' + (r.thumb ? ' poster="' + esc(r.thumb) + '"' : '') + '></video>'
      : r.thumb ? '<img src="' + esc(r.thumb) + '" alt="" loading="lazy" draggable="false">'
      : '<span class="r20-poster' + (WIDE(r.category) ? ' wide' : '') + '" style="--a:' + bg + ';--b:' + b2 + ';--c:' + a + ';--d:' + d + '"><i></i><i></i><i></i><b>' + n + '</b></span>';
    return '<article class="r20-card' + (WIDE(r.category) ? ' wide' : '') + '" data-style="' + id + '"><button type="button" class="r20-thumb" data-j="make" data-id="' + id + '" aria-label="Make a film in ' + n + '">' + thumb + '<span class="r20-go">' + ic('wand-sparkles') + ' Make a film</span></button>'
      + '<div class="r20-body"><h3 title="' + n + '">' + n + '</h3><p title="' + esc(r.summary) + '">' + esc(r.summary) + '</p><div class="r20-tags"><span class="j-chip">' + esc(r.group) + '</span>' + (r.weak ? '<span class="j-chip r21-weak" title="' + esc(r.weak) + '">Needs work</span>' : '') + (r.topics || []).slice(0, 1).map(t => '<span class="j-chip">' + esc(t) + '</span>').join('') + '</div></div></article>';
  }
  function reelsFill() {
    const grid = q('#r20-grid'); if (!grid) return; const list = reelsShown();
    grid.innerHTML = list.length ? list.map(reelCard).join('') : '<p class="v-muted r20-none">No style matches. Try another word or clear the filters.</p>';
    const n = q('#r20-count'); if (n) n.textContent = list.length + ' style' + (list.length === 1 ? '' : 's');
    icons(); qa('.r20-card video').forEach(v => { const card = v.closest('.r20-card'); card.onmouseenter = card.onfocusin = () => v.play().catch(() => { }); card.onmouseleave = card.onfocusout = () => { v.pause(); }; });
  }
  function reelsBlock() {
    const all = reelsHere(), f = view.rf, topics = [...new Set(all.flatMap(r => r.topics || []))].sort();
    const chip = (kind, v, label, n) => '<button type="button" class="r20-chip' + ((f[kind] || '') === v ? ' on' : '') + '" data-j="reel-filter" data-kind="' + kind + '" data-v="' + esc(v) + '" aria-pressed="' + ((f[kind] || '') === v) + '">' + esc(label) + (n != null ? ' <em>' + n + '</em>' : '') + '</button>';
    if (!all.length) return loaded ? '<div class="v-empty j-empty vc-empty small"><img src="icon.svg" alt="" draggable="false"><h3>No styles here yet</h3></div>' : '';
    setTimeout(reelsFill, 0);
    return '<div class="r20-bar"><label class="r20-find">' + ic('search') + '<input id="r20-q" type="search" placeholder="Search styles" aria-label="Search styles" autocomplete="off" value="' + esc(f.q) + '"></label><span class="v-muted" id="r20-count"></span></div>'
      + (all.some(r => r.best) ? '<div class="r20-chips r21-picks" role="group" aria-label="Which styles">' + chip('all', '', 'Best picks', all.filter(r => r.best).length) + chip('all', '1', 'Every style', all.length) + '</div>' : '') + '<div class="r20-chips" role="group" aria-label="Kind of video">' + (() => { const pool = all.some(r => r.best) && !f.all ? all.filter(r => r.best) : all; return chip('group', '', 'All', pool.length) + (GROUPS[view.tab] || []).map(g => chip('group', g, g, pool.filter(r => r.group === g).length)).join(''); })() + '</div>'
      + '<div class="r20-chips sub" role="group" aria-label="Topic">' + chip('topic', '', 'Any topic') + topics.map(t => chip('topic', t, t)).join('') + '</div>'
      + '<div class="r20-grid' + (WIDE(view.tab) ? ' wide' : '') + '" id="r20-grid"></div>';
  }
  function gallery() {
    const box = q('#v-content'); if (!box) return;
    const list = CATALOG.filter(c => c.tab === view.tab);
    /* 0.19.1: styles on the left, your films in a panel on the right (rename, copy, delete), so nothing is below the fold */
    const STYLE_NAME = { 'paper-collage': 'Paper collage', 'sim-things': 'Sim Things', 'podcast-edit': 'Podcast style edit' }; for (const r of cat?.reels || []) STYLE_NAME[r.id] = r.name;
    const film = j => { const [label, kind] = STATE[j.state] || [j.state, 'wait'], id = esc(j.id), n = esc(j.name);
      if (view.renaming === j.id) return '<li class="j-film renaming"><input class="v-input" id="j-newname" maxlength="80" value="' + n + '" aria-label="Film name"><button type="button" class="v-button primary" data-j="film-save" data-id="' + id + '">Save</button><button type="button" class="v-button quiet" data-j="film-cancel">Cancel</button></li>';
      return '<li class="j-film"><button type="button" class="j-filmopen" data-j="open" data-id="' + id + '"><strong title="' + n + '">' + n + '</strong><span class="j-badge ' + kind + '">' + esc(label) + '</span><span class="v-muted">' + esc(STYLE_NAME[j.style] || 'Style') + (j.versions ? ' · v' + j.versions : '') + (j.open_notes ? ' · ' + j.open_notes + ' open note' + (j.open_notes > 1 ? 's' : '') : '') + '</span></button>'
        + '<span class="j-filmacts"><button type="button" class="v-button quiet" data-j="film-rename" data-id="' + id + '" title="Rename" aria-label="Rename ' + n + '">' + ic('pencil') + '</button><button type="button" class="v-button quiet" data-j="film-copy" data-id="' + id + '" title="Make a copy" aria-label="Make a copy of ' + n + '"' + (view.copying ? ' disabled' : '') + '>' + ic(view.copying === j.id ? 'loader' : 'copy') + '</button><button type="button" class="v-button quiet" data-j="film-delete" data-id="' + id + '" title="Delete" aria-label="Delete ' + n + '">' + ic('trash-2') + '</button></span></li>'; };
    const at = q('.j-films ul')?.scrollTop || 0;
    /* 0.20: three groups of styles; the films list opens from a button, so the styles have the whole width */
    const filmsOn = !!view.films, reelsTab = view.tab !== 'Talking head';
    box.innerHTML = window.nativeShell.header('Edit styles', 'Pick a style, check the storyboard, then the video opens in the editor.')
      + '<div class="j-two' + (filmsOn ? '' : ' nofilms') + '"><div class="j-main"><div class="r20-top"><div class="v20-tabs j-tabs" role="tablist" aria-label="Style groups">' + TABS.map(t => '<button type="button" role="tab" data-j="tab" data-tab="' + esc(t) + '" class="' + (t === view.tab ? 'active' : '') + '" aria-selected="' + (t === view.tab) + '">' + esc(t) + '</button>').join('') + '</div>'
      + '<button type="button" class="v-button r20-filmsbtn' + (filmsOn ? ' on' : '') + '" data-j="films-toggle" aria-expanded="' + filmsOn + '" aria-controls="j-films">' + ic('film') + ' Your films' + (jobs.length ? ' <span class="j-badge">' + jobs.length + '</span>' : '') + '</button></div>'
      + (err ? '<p class="j-error" role="alert">' + esc(err) + '</p>' : '')
      + (reelsTab ? reelsBlock() : list.length ? '<div class="j-gallery">' + list.map(cardFor).join('') + '</div>' : '<div class="v-empty j-empty vc-empty small"><img src="icon.svg" alt="" draggable="false"><h3>No styles here yet</h3><p>' + 'More styles are coming.' + '</p></div>') + '</div>'
      + (filmsOn ? '<aside class="j-films" id="j-films" aria-label="Your style films"><div class="j-filmshead"><h2>Your films</h2>' + (jobs.length ? '<span class="j-badge">' + jobs.length + '</span>' : '') + '<button type="button" class="v-button quiet r20-filmsx" data-j="films-toggle" aria-label="Close your films">' + ic('x') + '</button></div>'
      + (jobs.length ? '<ul>' + recentFirst(jobs).map(film).join('') + '</ul>' : loaded ? '<p class="v-muted">Films you make in a style appear here.</p>' : '') + '</aside>' : '') + '</div>';
    const find = q('#r20-q'); if (find) find.oninput = () => { view.rf.q = find.value; reelsFill(); };
    if (q('.j-films ul')) q('.j-films ul').scrollTop = at;
    const nn = q('#j-newname'); if (nn) { nn.focus(); nn.select(); nn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); q('[data-j=film-save]')?.click(); } if (e.key === 'Escape') q('[data-j=film-cancel]')?.click(); }; }
    icons();
    qa('.j-loop video').forEach(v => { const card = v.closest('.j-card'); card.onmouseenter = card.onfocusin = () => v.play().catch(() => { }); card.onmouseleave = () => { v.pause(); }; });
  }

  // ---------------------------------------------------------------- questions
  // 0.19: the brief, laid out like the Talking head one. Files the person adds (recording, music, pictures) are kept
  // here until the film starts; the app only accepts paths chosen in its own file dialogs.
  let askFiles = { voice: '', music: '', pics: [] };
  const baseName = f => String(f).split(/[\\/]/).pop();
  function askFilesDraw() {
    const fileRow = (icon, f, drop) => '<span class="p19-filechip">' + ic(icon) + '<b title="' + esc(baseName(f)) + '">' + esc(baseName(f)) + '</b><button type="button" class="v-button quiet p19-x" data-j="' + drop + '" data-f="' + esc(f) + '" aria-label="Remove ' + esc(baseName(f)) + '">' + ic('x') + '</button></span>';
    const v = q('#j-voicefile'); if (v) v.innerHTML = askFiles.voice ? fileRow('mic', askFiles.voice, 'drop-voice') : '';
    const m = q('#j-musicfile'); if (m) m.innerHTML = askFiles.music ? fileRow('music', askFiles.music, 'drop-music') : '';
    const pb = q('#j-pics'); if (pb) pb.innerHTML = askFiles.pics.map(f => fileRow('image', f, 'drop-pic')).join('');
    const mb = q('[data-j=pick-music]'); if (mb) mb.hidden = !!askFiles.music;
    const vb = q('[data-j=pick-voice]'); if (vb) vb.lastChild.textContent = askFiles.voice ? ' Change recording' : ' Choose recording';
    icons(); q('#j-ask')?.onchange?.();
  }
  async function ask(styleId, pre) {
    const st = styleById(styleId); if (!st) { view.screen = 'gallery'; return gallery(); }
    let aiName = null; try { const a = await window.native.aiState(); const sv = (a.services || []).find(x => x.id === a.provider); aiName = sv && sv.saved && sv.model ? (sv.company || sv.name || 'your AI') : null; } catch { }
    askFiles = { voice: '', music: '', pics: [] };
    const bk = await brandNow(), looksJ = brandLooks || (brandLooks = await native.brandKitV20?.('looks').catch(() => []) || []); /* 0.20: the person's brand, or a brand look */
    // Chat with AI fills the form from its plan
    const d = { ...(st.questions || {}) };
    askRef = pre?.reference?.id ? { id: String(pre.reference.id), name: String(pre.reference.name || ''), url: String(pre.reference.url || '') } : null;
    if (pre && typeof pre === 'object') { if (pre.topic) d.topic = String(pre.topic).slice(0, 200); if (pre.script) d.script = String(pre.script).slice(0, 6000); if (st.shapes?.includes(pre.shape)) d.shape = pre.shape; if (+pre.length >= 10) d.length = Math.min(180, Math.round(+pre.length)); if (pre.ai) d.ai = pre.ai; }
    // 0.19.1: Styles need a writer: your AI, or your assistant through the connector when no AI is connected
    let helper = false; try { helper = (await call('writers')).length > 0 || !!(await window.native.connectorState())?.enabled; } catch { }
    let writer = d.ai === 'assistant' && pre?.ai && helper ? 'assistant' : aiName ? 'api' : helper ? 'assistant' : null;
    /* 0.21: the film's AI model and picture model are chosen here, as on Home. The model menu is the same one. */
    const B = globalThis.chatV18; /* the lists load after the form is drawn, so the form opens at once */
    const brainWriter = () => { const b = B?.brain?.(); return !b ? writer : b.kind === 'key' ? 'api' : helper ? 'assistant' : writer; }, brainLabel = () => { const b = B?.brain?.(); return b ? b.group + ' · ' + String(b.label).split('/').pop() : 'Connect an AI'; };
    if (!(d.ai === 'assistant' && pre?.ai)) writer = brainWriter();
    let gen = null;
    const picVia = m => { const v = (m.via || []).find(x => gen.services?.some(sv => sv.id === x && sv.connected)) || (m.via || [])[0]; return m.name + (v ? ' · ' + (gen.services?.find(sv => sv.id === v)?.name || v) : ''); };
    const customLen = !st.lengths.includes(+d.length);
    const voices = cat?.voices || []; elVoices = null;
    const seg = (name, items, val, off) => '<div class="j-seg p19-seg" role="radiogroup">' + items.map(([v, l, pre2]) => '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (String(v) === String(val) ? ' checked' : '') + (off && off === v ? ' disabled' : '') + '><span>' + (pre2 || '') + esc(l) + '</span></label>').join('') + '</div>';
    const glyph = sh => '<i class="p19-glyph ' + (sh === '9:16' ? 'tall' : sh === '16:9' ? 'wide' : 'square') + '"></i>';
    const preview = CATALOG.find(c => c.id === st.id)?.preview;
    q('#v-content').innerHTML = '<div class="j-back"><button class="v-button quiet" data-j="gallery">' + ic('arrow-left') + ' Edit styles</button></div>' + window.nativeShell.header(esc(st.name), '')
      + (writer ? '' : '<div class="j-panel s25-need" role="alert"><p class="j-error">Styles need an AI. Connect your AI or your assistant.</p><button type="button" class="v-button primary" data-j="ai-settings">' + ic('plug') + ' Connect an AI</button></div>')
      + '<form class="j-form j17-ask p19-ask" id="j-ask" data-style="' + st.id + '"><div class="j17-main">'
      + '<section class="j17-group"><h3><b>1</b> Your film</h3>'
      + '<label class="j-field"><span>Topic</span><input class="v-input" id="j-topic" maxlength="200" placeholder="For example: Why sunsets are orange" value="' + esc(d.topic || '') + '"></label>'
      + '<label class="j-field"><span>Script <em>optional</em></span><textarea class="v-input" id="j-script" rows="5" maxlength="6000" placeholder="The narration, word for word. Each sentence becomes a frame.">' + esc(d.script || '') + '</textarea></label>'
      + '</section>'
      + '<section class="j17-group"><h3><b>2</b> The video</h3><div class="p18-2col">'
      + '<div class="j-field"><span>Shape</span>' + seg('j-shape', st.shapes.map(s => [s, s === '9:16' ? 'Reel' : s === '16:9' ? 'Wide' : 'Square', glyph(s)]), d.shape) + '</div>'
      + ((st.looks || []).length > 1 ? '<div class="j-field"><span>Look</span>' + seg('j-look', st.looks.map(l => [l.id, l.name]), d.look) + '</div>' : st.scene ? '<div class="j-field"><span>Language</span>' + seg('j-language', [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'Hindi']], d.language || 'en') + '</div>' : '') + '</div>'
      + '<div class="j-field"><span>Length</span><div class="p19-len">' + seg('j-length', [...st.lengths.map(l => [l, l < 60 ? l + ' s' : l / 60 + ' min']), ['custom', 'Custom']], customLen ? 'custom' : d.length)
      + '<label class="p19-lencustom" id="j-lenbox"' + (customLen ? '' : ' hidden') + '><input class="v-input" type="number" id="j-lencustom" min="10" max="180" step="1" value="' + (customLen ? +d.length : 30) + '" aria-label="Length in seconds"><span>seconds</span></label></div></div>'
      + '<div class="p19-sws"><label class="p19-sw"><span class="p19-sw-ic">' + ic('captions') + '</span><span class="p19-sw-l">Captions on the film</span><input type="checkbox" role="switch" id="j-captions"' + (d.captions !== false ? ' checked' : '') + '></label>' + '</div>' + (st.scene ? '<label class="j-field"><span>Brand</span><select class="v-select" id="j-brandsel"><option value="">The style\'s own colours</option>' + (bk?.set ? '<option value="mine"' + (bk.by_default ? ' selected' : '') + '>My brand' + (bk.name ? ' (' + esc(bk.name) + ')' : '') + '</option>' : '') + [...new Set((looksJ || []).map(l => l.category))].sort().map(c => '<optgroup label="' + esc(c) + '">' + looksJ.filter(l => l.category === c).map(l => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>').join('') + '</optgroup>').join('') + '</select></label>' : '') + '</section>'
      + '<section class="j17-group"><h3><b>3</b> Sound and pictures</h3>'
      + '<div class="j-field"><span>Narration</span>' + seg('j-narration', [['mac', 'Generated voice'], ['file', 'My recording'], ['none', 'No narration']], window.native.platform === 'darwin' ? d.narration : 'none')
      /* 0.19.1: the same two voice makers as Generate voiceover: this computer (offline) or ElevenLabs with the person's key */
      + '<div class="j-sub j-voicepick" data-for="mac">' + seg('j-engine', [['computer', 'On this computer'], ['elevenlabs', 'ElevenLabs']], d.voice_engine === 'elevenlabs' ? 'elevenlabs' : 'computer')
      + '<select class="v-select" id="j-voice" aria-label="Voice" data-for="computer"><option value="">System voice</option>' + voices.map(v => '<option value="' + esc(v.name) + '">' + esc(v.name) + ' (' + esc(v.lang.replace('_', '-')) + ')</option>').join('') + '</select>'
      + '<select class="v-select" id="j-elvoice" aria-label="ElevenLabs voice" data-for="elevenlabs" hidden><option value="">Loading voices…</option></select>'
      + '<button type="button" class="v-button" id="j-elconnect" data-j="el-connect" hidden>' + ic('plug') + ' Connect ElevenLabs</button></div>'
      + '<div class="j-sub p19-filerow" data-for="file" hidden><button type="button" class="v-button" data-j="pick-voice">' + ic('file-audio') + ' Choose recording</button><span id="j-voicefile"></span></div></div>'
      + '<div class="p19-pics"><div class="p19-pics-head"><span>Music <em>optional</em></span><span class="p19-filerow"><span id="j-musicfile"></span><button type="button" class="v-button quiet" data-j="pick-music">' + ic('music') + ' Add music</button></span></div></div>'
      + (st.scene ? '' : '<div class="p19-pics"><div class="p19-pics-head"><span>Your pictures <em>optional</em></span><button type="button" class="v-button quiet" data-j="pick-pics">' + ic('image-plus') + ' Add pictures</button><button type="button" class="v-button quiet" data-j="gen-pic">' + ic('sparkles') + ' Generate</button></div><div class="p19-chips" id="j-pics"></div><label class="j-field j21-pic" id="j-picbox" hidden><span>Picture model</span><select class="v-select" id="j-picmodel"></select></label></div>') + '</section>'
      + '</div><aside class="j17-side p19-side">' + (preview ? '<video class="j17-prev" src="' + preview + '" muted loop autoplay playsinline aria-hidden="true"></video>' : '') + '<h3>' + esc(st.name) + '</h3><ul class="p19-sum" id="j17-sum"></ul>'
      + '<div class="j-field j21-model"><span>AI model</span><button type="button" class="h21-model" id="j-model" aria-haspopup="menu">' + ic('cpu') + '<span id="j-model-name">' + esc(brainLabel()) + '</span>' + ic('chevron-down') + '</button></div>'
      + '<p class="j-error" id="j-askerr" role="alert" hidden></p>'
      + '<button class="v-button primary j17-go" type="submit"' + (writer ? '' : ' disabled') + '>' + ic('layout-panel-top') + ' Make the storyboard</button><button type="button" class="v-button quiet" data-j="gallery">Cancel</button></aside></form>';
    const form = q('#j-ask');
    form.style.setProperty('--p19-top', Math.round(form.getBoundingClientRect().top + (document.scrollingElement?.scrollTop || 0)) + 'px');
    const val = n => form.querySelector('[name=' + n + ']:checked')?.value;
    const lengthOf = () => val('j-length') === 'custom' ? Math.max(10, Math.min(180, Math.round(+q('#j-lencustom').value || 0))) : +val('j-length');
    const fmtLen = n => n < 60 ? n + ' s' : (n % 60 ? Math.floor(n / 60) + ' min ' + n % 60 + ' s' : n / 60 + ' min');
    const sync = () => {
      const n = val('j-narration'); qa('.j-sub').forEach(x => { x.hidden = x.dataset.for !== n; });
      const eng = val('j-engine') || 'computer', elOn = !!cat?.eleven; q('#j-voice').hidden = eng !== 'computer'; q('#j-elvoice').hidden = eng !== 'elevenlabs' || !elOn; q('#j-elconnect').hidden = eng !== 'elevenlabs' || elOn;
      if (eng === 'elevenlabs' && elOn && !elVoices) { elVoices = []; call('elevenVoices').then(l => { elVoices = l || []; const sel = q('#j-elvoice'); if (sel) sel.innerHTML = elVoices.length ? elVoices.map(v => '<option value="' + esc(v.id) + '">' + esc(v.name) + '</option>').join('') : '<option value="">No voices in your ElevenLabs account</option>'; sync(); }).catch(e => { elVoices = null; const sel = q('#j-elvoice'); if (sel) sel.innerHTML = '<option value="">' + esc(plain(e)) + '</option>'; }); }
      q('#j-lenbox').hidden = val('j-length') !== 'custom';
      const lab = nm => form.querySelector('[name=' + nm + ']:checked')?.closest('label')?.textContent || '';
      const row = (icon, k, x) => '<li><span>' + ic(icon) + ' ' + k + '</span><b>' + esc(x) + '</b></li>';
      q('#j17-sum').innerHTML = row('type', 'Topic', q('#j-topic').value.trim() || (q('#j-script').value.trim() ? 'From the script' : 'None yet')) + row('timer', 'Length', fmtLen(lengthOf())) + row('ratio', 'Shape', lab('j-shape')) + ((st.looks || []).length > 1 ? row('palette', 'Look', lab('j-look')) : st.scene ? row('languages', 'Language', lab('j-language')) : '')
        + row('mic', 'Narration', n === 'file' ? (askFiles.voice ? baseName(askFiles.voice) : 'My recording') : n === 'mac' ? (eng === 'elevenlabs' ? (elOn ? (q('#j-elvoice').selectedOptions[0]?.textContent || 'ElevenLabs') : 'ElevenLabs, not connected') : (q('#j-voice').value || 'System voice')) : lab('j-narration')) + row('music', 'Music', askFiles.music ? baseName(askFiles.music) : 'Quiet library track')
        + row('image', 'Pictures', askFiles.pics.length ? String(askFiles.pics.length) : 'Drawn for you') + row('pen-line', 'Storyboard by', writer ? brainLabel() : 'Not connected');
      icons();
    };
    const brainDrawn = () => { if (!form.isConnected) return; if (!(d.ai === 'assistant' && pre?.ai)) writer = brainWriter(); const n = q('#j-model-name'); if (n) n.textContent = brainLabel(); const go = form.querySelector('.j17-go'); if (go) go.disabled = !writer; if (writer) q('.s25-need')?.remove(); sync(); };
    B?.brains?.().then(brainDrawn).catch(() => { });
    if (q('#j-picbox')) window.native.gen('state').then(g => { gen = g; const list = (g?.models || []).filter(m => m.kind === 'image'), box = q('#j-picbox'), sel = q('#j-picmodel'); if (!box || !sel || !list.length) return; sel.innerHTML = list.map(m => '<option value="' + esc(m.id) + '"' + (m.id === g.defaults?.image ? ' selected' : '') + '>' + esc(picVia(m)) + '</option>').join(''); box.hidden = false; }).catch(() => { });
    const mb = q('#j-model'); if (mb && B?.brainMenu) mb.onclick = () => B.brainMenu(mb, () => { if (!form.isConnected) return; writer = brainWriter(); const n = q('#j-model-name'); if (n) n.textContent = brainLabel(); const go = form.querySelector('.j17-go'); if (go) go.disabled = !writer; if (writer) q('.s25-need')?.remove(); sync(); });
    const pm = q('#j-picmodel'); if (pm) pm.onchange = ev => { ev.stopPropagation(); window.native.gen('setDefaults', { image: pm.value }).catch(x => { const eb = q('#j-askerr'); if (eb) { eb.textContent = plain(x); eb.hidden = false; } }); };
    form.onchange = sync; form.oninput = e => { if (e.target.id !== 'j-script') sync(); else if (!q('#j-topic').value.trim()) sync(); }; sync();
    form.onsubmit = async e => {
      e.preventDefault(); const errBox = q('#j-askerr'); errBox.hidden = true;
      const fail = (text, focus) => { errBox.textContent = text; errBox.hidden = false; if (focus) q(focus)?.focus(); };
      const ai = writer, topic = q('#j-topic').value.trim(), script = q('#j-script').value.trim();
      if (!ai) return fail('Styles need an AI. Connect your AI or your assistant.');
      if (!topic && !script) return fail('Give a topic or paste a script.', '#j-topic');
      if (val('j-narration') === 'file' && !askFiles.voice) return fail('Choose your recording, or pick another narration.');
      if (st.needsMusic && !askFiles.music) return fail('Add the song this film is cut to (Music).'); /* 0.20: music videos */
      const engine = val('j-narration') === 'mac' ? val('j-engine') || 'computer' : 'computer', elv = q('#j-elvoice');
      if (engine === 'elevenlabs' && !cat?.eleven) return fail('Connect ElevenLabs, or choose the voice on this computer.');
      if (engine === 'elevenlabs' && !elv.value) return fail('Choose an ElevenLabs voice.', '#j-elvoice');
      const answers = { topic, script, length: lengthOf(), shape: val('j-shape'), look: val('j-look'), language: val('j-language') || 'en', narration: val('j-narration'), voice: q('#j-voice')?.value || '', voice_engine: engine, voice_id: engine === 'elevenlabs' ? elv.value : '', voice_name: engine === 'elevenlabs' ? elv.selectedOptions[0]?.textContent || '' : '', voice_file: askFiles.voice, music_file: askFiles.music, pictures: askFiles.pics, captions: q('#j-captions').checked, brand: q('#j-brandsel')?.value === 'mine', brand_look: !['', 'mine'].includes(q('#j-brandsel')?.value || '') ? q('#j-brandsel').value : '', reference: askRef, ai };
      const b = form.querySelector('[type=submit]'); b.disabled = true;
      try { const j = await call('start', { style: st.id, answers }); view = { ...view, screen: 'job', jobId: j.id, editPlan: false }; job = j; jobPage(); await call('plan', j.id).then(async x => { job = answers.ai === 'assistant' ? await call('job', j.id) : x; jobPage(); }, async e2 => { await refresh(); showError(plain(e2)); }); }
      catch (e2) { if (q('#j-askerr')) { fail(plain(e2)); b.disabled = false; } else showError(plain(e2)); }
    };
  }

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
      + (editable ? '<div class="j17-comment"><textarea class="v-input" data-c="' + s.id + '" rows="1" maxlength="600" placeholder="Comment on this frame" aria-label="Comment on frame ' + (i + 1) + '">' + esc(job.comments?.[s.id] || '') + '</textarea><label class="j17-remember"><input type="checkbox" data-for="' + s.id + '"> Remember for next time</label></div>' : '') + '</div>'
      + (editable && shots.length > 2 ? '<button class="v-button quiet j-del" data-j="delshot" aria-label="Remove shot ' + (i + 1) + '">' + ic('trash-2') + '</button>' : '') + '</div>').join('') + '</div>';
  }
  // 0.17 (5.3): the storyboard: frames in order, a comment per frame, versions, Regenerate, Create the video
  function storyboard(route) {
    const boards = job.storyboards || [], n = boards.length + 1, c = job.comments || {}, changed = new Set(job.changedShots || []);
    const replies = (job.lastReplies || []).length ? '<div class="j17-replies"><b>' + ic('message-square') + ' What changed in v' + n + '</b><ul>' + job.lastReplies.map(r => '<li>' + esc(r.text) + '</li>').join('') + '</ul></div>' : '';
    return '<div class="j-panel j17-board"><div class="j17-boardhead"><h3>Storyboard <span class="j-badge">v' + n + '</span></h3>' + (boards.length ? '<label class="v-muted">Earlier <select class="v-select" id="j17-oldboard"><option value="">Current</option>' + boards.map(b => '<option value="' + b.n + '">v' + b.n + '</option>').join('') + '</select></label>' : '') + '</div>'
      + '<p class="a19-meta" id="a19-meta">' + boardMeta() + '</p>' + replies
      + '<label class="j17-filmnote"><span>About the whole film</span><textarea class="v-input" data-c="film" rows="1" maxlength="600" placeholder="For example: slower pace, fewer words on screen">' + esc(c.film || '') + '</textarea></label>'
      + boardCards(changed, boards.length)
      + '<div class="v-row j-sticky"><span class="a19-build" id="a19-build"><button class="v-button primary" data-j="create">' + ic('clapperboard') + (job.versions.length ? ' Rebuild the video' : ' Create the video') + '</button></span>' + '<button class="v-button" data-j="regen">' + ic('refresh-cw') + (route === 'local' ? ' Apply my comments' : ' Regenerate with my comments') + '</button>' + '<button class="v-button quiet" data-j="save-plan">Save changes</button>' + (view.editPlan ? '<button class="v-button quiet" data-j="cancel-edit">Cancel</button>' : '') + '</div></div>';
  }
  // 0.19: the storyboard shows every frame drawn (by the same page that renders the film) with its controls beside it:
  // what is said, how the frame is built, its picture and colours. A change is saved and the frame is drawn again.
  const LAYOUT_NAMES = { collage: ['image', 'Picture'], title: ['type', 'Title'], stat: ['hash', 'Number'], list: ['list', 'List'], chart: ['bar-chart-3', 'Chart'], versus: ['columns-2', 'Versus'] };
  let board = { jobId: null, frames: {}, seconds: 0, asked: 0, timer: null, n: 0 };
  const styleDef = () => styleById(job?.style) || {};
  const nice = n => String(n).replace(/^./, c => c.toUpperCase());
  function boardMeta() {
    const n = job.plan?.shots.length || 0, sec = board.jobId === job.id ? board.seconds : 0, asked = job.answers.length;
    const len = sec ? 'About ' + Math.round(sec) + ' s' + (sec - asked > Math.max(4, asked * 0.15) ? ' <b class="a19-warn">' + ic('triangle-alert') + ' you asked for ' + asked + ' s</b>' : '') : '';
    return '<span>' + ic('layout-panel-top') + ' ' + n + ' frame' + (n === 1 ? '' : 's') + '</span>' + (len ? '<span>' + ic('timer') + ' ' + len + '</span>' : '') + '<span>' + ic('ratio') + ' ' + esc(job.answers.shape) + '</span>';
  }
  function boardCards(changed, hasBoards) {
    const shots = job.plan?.shots || [], st = styleDef(), layouts = st.layouts || [], icons = st.icons || [], papers = st.palette?.papers || [], accents = st.palette?.accents || [];
    const sw = (field, list, val) => '<div class="a19-sw" data-field="' + field + '">' + list.map(c => '<button type="button" class="a19-dot' + (String(val || '').toLowerCase() === c.toLowerCase() ? ' on' : '') + '" data-j="swatch" data-v="' + c + '" style="background:' + c + '" aria-label="' + field + ' ' + c + '"></button>').join('') + '</div>';
    return '<div class="j-plan a19-plan" data-shape="' + esc(job.answers.shape) + '">' + shots.map((s, i) => {
      const lay = s.layout || ((s.images || []).length || s.icon ? 'collage' : 'title'), f = board.jobId === job.id && board.frames[s.id];
      return '<div class="j-shot a19-card' + (changed.has(s.id) && hasBoards ? ' j17-changed' : '') + '" data-shot="' + s.id + '">'
        + '<figure class="a19-frame"><span class="a19-no">' + (i + 1) + '</span>' + (f ? '<img src="' + media(job, f) + '" alt="Frame ' + (i + 1) + '">' : '<div class="a19-wait">' + ic('loader-circle') + '</div>') + '</figure>'
        + '<div class="a19-body"><label class="j-mini"><span>What is said</span><textarea class="v-input" data-f="line" rows="2" maxlength="220">' + esc(s.line) + '</textarea></label>'
        + (layouts.length ? '<div class="a19-lay" role="radiogroup" aria-label="Frame type"><input type="hidden" data-f="layout" value="' + esc(lay) + '">' + layouts.map(l => '<button type="button" class="a19-chip' + (l === lay ? ' on' : '') + '" data-j="layout" data-v="' + l + '" role="radio" aria-checked="' + (l === lay) + '">' + ic((LAYOUT_NAMES[l] || ['square'])[0]) + '<span>' + esc((LAYOUT_NAMES[l] || [0, nice(l)])[1]) + '</span></button>').join('') + '</div>' : '')
        + '<div class="j-shotrow a19-row"><label class="j-mini"><span>' + (st.scene ? 'Key word' : 'Cut-out word') + '</span><input class="v-input" data-f="word" maxlength="14" value="' + esc(s.word) + '"></label>'
        + (lay === 'stat' ? '<label class="j-mini"><span>Number</span><input class="v-input" data-f="stat" maxlength="10" value="' + esc(s.stat || '') + '"></label>' : '')
        + '<label class="j-mini grow"><span>' + (lay === 'stat' ? 'Label under the number' : 'Supporting line') + '</span><input class="v-input" data-f="headline" maxlength="40" value="' + esc(s.headline || '') + '"></label></div>'
        + (lay === 'list' || lay === 'versus' ? '<label class="j-mini"><span>' + (lay === 'list' ? 'List items, one per line (up to 4)' : 'The two sides, one per line') + '</span><textarea class="v-input" data-f="items" rows="' + (lay === 'list' ? 3 : 2) + '" maxlength="160">' + esc((s.items || []).join('\n')) + '</textarea></label>' : '')
        + '<div class="a19-row a19-look"><div class="j-mini"><span>Picture</span><div class="a19-picrow">'
        + s.images.map(im => '<figure class="j-pic" title="' + esc(job.images[im.image_id]?.name || '') + '"><img src="' + pictureUrl(im.image_id) + '" alt=""><button class="j-x" data-j="unpic" data-img="' + im.image_id + '" aria-label="Remove picture">×</button></figure>').join('')
        + (icons.length && !s.images.length ? '<select class="v-select" data-f="icon" aria-label="Built-in picture"><option value="">No picture</option>' + icons.map(n => '<option value="' + n + '"' + (s.icon === n ? ' selected' : '') + '>' + nice(n) + '</option>').join('') + '</select>' : '')
        + (s.images.length < 4 ? '<button type="button" class="v-button quiet a19-mine" data-j="pic">' + ic('image-plus') + ' ' + (s.images.length ? 'Add another' : 'Use my picture') + '</button>' : '') + '</div></div>'
        + (papers.length ? '<div class="j-mini"><span>Paper</span><input type="hidden" data-f="paper" value="' + esc(s.paper || '') + '">' + sw('paper', papers, s.paper) + '</div>' : '<input type="hidden" data-f="paper" value="' + esc(s.paper || '') + '">')
        + (accents.length ? '<div class="j-mini"><span>Shape colour</span><input type="hidden" data-f="accent" value="' + esc(s.accent || '') + '">' + sw('accent', accents, s.accent) + '</div>' : '<input type="hidden" data-f="accent" value="' + esc(s.accent || '') + '">') + '</div>'
        + '<div class="j17-comment"><textarea class="v-input" data-c="' + s.id + '" rows="1" maxlength="600" placeholder="Comment for the AI on this frame" aria-label="Comment on frame ' + (i + 1) + '">' + esc(job.comments?.[s.id] || '') + '</textarea><label class="j17-remember"><input type="checkbox" data-for="' + s.id + '"> Remember for next time</label></div></div>'
        + '<div class="a19-tools"><button class="v-button quiet" data-j="moveshot" data-d="-1" aria-label="Move frame ' + (i + 1) + ' up"' + (i ? '' : ' disabled') + '>' + ic('arrow-up') + '</button><button class="v-button quiet" data-j="moveshot" data-d="1" aria-label="Move frame ' + (i + 1) + ' down"' + (i < shots.length - 1 ? '' : ' disabled') + '>' + ic('arrow-down') + '</button><button class="v-button quiet" data-j="dupshot" aria-label="Duplicate frame ' + (i + 1) + '">' + ic('copy') + '</button>'
        + (shots.length > 2 ? '<button class="v-button quiet j-del" data-j="delshot" aria-label="Remove frame ' + (i + 1) + '">' + ic('trash-2') + '</button>' : '') + '</div></div>';
    }).join('') + '<button type="button" class="a19-add" data-j="addshot">' + ic('plus') + ' Add a frame</button></div>';
  }
  // draws the frames that changed and puts them into the cards in place (typing is never interrupted)
  async function boardDraw() {
    if (!job?.plan || !q('.a19-plan')) return; const id = job.id, n = ++board.n;
    try {
      const r = await call('preview', id); if (n !== board.n || job?.id !== id) return;
      board = { ...board, jobId: id, frames: r.frames || {}, seconds: r.seconds || 0, asked: r.asked || 0 };
      qa('.a19-card').forEach(el => { const f = board.frames[el.dataset.shot], fig = el.querySelector('.a19-frame'); if (!f || !fig) return; const src = media(job, f), img = fig.querySelector('img'); if (img) { if (img.getAttribute('src') !== src) img.src = src; } else { fig.querySelector('.a19-wait')?.remove(); const im = document.createElement('img'); im.src = src; im.alt = ''; fig.append(im); } });
      const m = q('#a19-meta'); if (m) { m.innerHTML = boardMeta(); icons(); }
    } catch (e) { if (n === board.n) boardFailed(plain(e)); }
  }
  /* 0.20: the frames could not be drawn: the waiting frames stop turning and the reason shows above the storyboard */
  function boardFailed(msg) {
    status(msg); qa('.a19-wait').forEach(w => { w.classList.add('failed'); w.innerHTML = ic('image-off'); });
    const plan = q('.a19-plan'); if (!plan) return; let p = q('#a19-err');
    if (!p) { p = document.createElement('p'); p.id = 'a19-err'; p.className = 'j-error'; p.setAttribute('role', 'alert'); plan.before(p); }
    p.textContent = 'The frames could not be drawn. ' + msg; icons();
  }
  // saves what is in the cards; redraw = true builds the cards again (the fields of a frame depend on its type)
  /* 0.19: after a film is built, the storyboard says what a rebuild would do: nothing changed opens the project as it is;
     otherwise only the changed frames are drawn again and swapped into the same project. Rebuild everything draws all. */
  async function buildButtons() {
    if (!job?.versions?.length || !q('#a19-build')) return;
    let c; try { c = await call('changes', job.id); } catch { return; }
    const box = q('#a19-build'); if (!box) return;
    const n = c.known ? Math.max(1, c.redraw) : null, all = '<button class="v-button quiet" data-j="rebuildall" title="Draw every frame and record the narration again">' + ic('rotate-ccw') + ' Rebuild everything</button>';
    box.innerHTML = c.same && c.project
      ? '<button class="v-button primary" data-j="openproject">' + ic('arrow-right') + ' Open in editor</button>' + all
      : '<button class="v-button primary" data-j="create">' + ic('clapperboard') + (c.same ? ' Make the project again' : n ? ' Rebuild ' + n + ' changed frame' + (n === 1 ? '' : 's') : ' Rebuild the video') + '</button>' + all;
    icons();
  }
  async function boardSave(redraw) {
    clearTimeout(board.timer); if (!job?.plan || !q('.a19-plan')) return;
    try { const next = await call('savePlan', job.id, readPlan()); job = next; q('#j-actionerr')?.remove(); if (redraw) keepScroll(jobPage); else boardDraw(); buildButtons(); }
    catch (e) { showError(plain(e)); }
  }
  const boardSoon = () => { clearTimeout(board.timer); board.timer = setTimeout(() => boardSave(false), 700); };
  function keepScroll(fn) { let el = q('#v-content'); while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement; const y = el ? el.scrollTop : 0; fn(); if (el) el.scrollTop = y; }
  // a structural change: frames added, removed, moved or copied
  async function boardEdit(change) {
    clearTimeout(board.timer); const plan = readPlan(); change(plan.shots);
    try { job = await call('savePlan', job.id, plan); q('#j-actionerr')?.remove(); keepScroll(jobPage); } catch (e) { showError(plain(e)); }
  }
  function readComments() { const out = {}; qa('[data-c]').forEach(t => { if (t.value.trim()) out[t.dataset.c] = t.value.trim(); }); return out; }
  function rememberList() { return qa('.j17-remember input:checked').map(x => q('[data-c="' + x.dataset.for + '"]')?.value.trim()).filter(Boolean); }
  function readPlan() {
    return { title: job.plan.title, look: job.plan.look, shots: qa('.j-shot').map(el => {
      const old = job.plan.shots.find(s => s.id === el.dataset.shot) || { images: [] }, f = k => el.querySelector('[data-f=' + k + ']')?.value;
      const o = { ...old, line: f('line') ?? old.line, word: f('word') ?? old.word, headline: f('headline') ?? old.headline };
      for (const k of ['paper', 'accent', 'layout']) { const v = f(k); if (v) o[k] = v; }
      const ic2 = f('icon'); if (ic2 !== undefined) { if (ic2) o.icon = ic2; else delete o.icon; }
      const st = f('stat'); if (st !== undefined) o.stat = st;
      const it = f('items'); if (it !== undefined) o.items = it.split('\n').map(x => x.trim()).filter(Boolean);
      // a type that needs something the frame does not have yet starts from the frame's own words
      if (o.layout === 'stat' && !String(o.stat || '').trim()) o.stat = (/\d[\d,.]*\s?(?:%|x|cr|k|\+)?/i.exec(o.line) || ['1'])[0].trim().slice(0, 10);
      if ((o.layout === 'list' || o.layout === 'versus') && (o.items || []).length < 2) { const parts = o.line.replace(/[.!?]$/, '').split(/,\s*(?:and |or )?|\s+(?:and|vs\.?|versus|or)\s+/).map(x => x.trim().split(' ').slice(-3).join(' ')).filter(Boolean); o.items = parts.length >= 2 ? parts.slice(o.layout === 'versus' ? -2 : -4) : ['First', 'Second']; }
      return o;
    }) };
  }
  function progressStrip() {
    const shots = job.plan?.shots || [], p = job.progress || {};
    const tile = (s, i) => { const x = prog[s.id] || {}; const pct = x.done ? 100 : x.frames ? Math.round(100 * x.frame / x.frames) : 0; return '<div class="j-tile ' + (x.done ? 'done' : x.frames ? 'now' : '') + '">' + (x.thumb ? '<img src="' + x.thumb + '" alt="">' : '<span>' + (i + 1) + '</span>') + '<i style="width:' + pct + '%"></i><small>' + esc(s.word) + '</small></div>'; };
    return '<div class="j-progress"><p>' + (p.stage === 'scene' ? 'Drawing the scene from your storyboard. This takes a few minutes…' : p.stage === 'voice' ? 'Recording the narration and timing every word…' : p.stage === 'mix' ? 'Joining the shots and mixing the sound…' : p.stage === 'checking' ? 'Checking the film: picture, text, sound and words…' : p.stage === 'render' ? 'Drawing shot ' + (p.index + 1) + ' of ' + p.total + ' that changed…' : 'Starting…') + '</p><div class="j-tiles">' + shots.map(tile).join('') + '</div><button class="v-button" data-j="stop">' + ic('square') + ' Stop</button></div>';
  }
  /* 0.20 (phase 2): what the checks measured on the last render, with what was fixed at once and a way to fix the scene */
  function checksPanel() {
    const c = job.checks; if (!c) return '';
    if (c.error) return '<details class="j-checks"><summary>' + ic('circle-alert') + ' Checks</summary><p class="v-muted">' + esc(c.error) + '</p></details>';
    const icon = { pass: 'circle-check', fail: 'circle-x', warn: 'triangle-alert', skip: 'circle-minus' }, order = { fail: 0, warn: 1, pass: 2, skip: 3 };
    const rows = c.checks.slice().sort((x, y) => order[x.status] - order[y.status]).map(k => '<li class="j-ck ' + k.status + '">' + ic(icon[k.status]) + '<div><b>' + esc(k.name) + '</b> <span>' + esc(k.detail) + '</span>' + (k.at?.length ? ' ' + k.at.slice(0, 4).map(t => '<button type="button" class="j-time" data-j="seek" data-t="' + t + '">' + clock(t) + '</button>').join('') : '') + (k.status === 'fail' && k.fix ? '<small>' + esc(k.fix) + '</small>' : '') + '</div></li>').join('');
    return '<details class="j-checks' + (c.passed ? '' : ' bad') + '"' + (c.passed ? '' : ' open') + '><summary>' + ic(c.passed ? 'shield-check' : 'shield-alert') + ' Checks: ' + esc(c.summary) + '</summary>'
      + (c.fixed?.length ? '<p class="j-fixed">' + ic('wrench') + ' Fixed: ' + c.fixed.map(esc).join(' ') + '</p>' : '') + '<ul>' + rows + '</ul>'
      + (c.canRedraw ? '<div class="v-row"><button type="button" class="v-button" data-j="fix-checks">' + ic('sparkles') + ' Draw the scene again with these fixes</button><span class="v-muted v-small">Uses your AI. Render again afterwards.</span></div>' : '') + '</details>';
  }
  /* 0.20: side by side with the reference (idea from nexu-io/openmotion): both videos on one clock, four matching moments,
     and a comparison video to share. The reference is the one given in the conversation, or any video the person picks. */
  async function compareRef(n) {
    let ref = job.answers.reference;
    if (!ref?.url) { let got; try { got = await native.pick(['video']); } catch (e) { return status(plain(e)); } const a = (got || []).find(x => x.kind === 'video'); if (!a) return; ref = { id: a.id, name: a.name, url: a.url }; }
    const v = versionOf(n), filmUrl = media(job, v.file);
    window.nativeShell.modal('Compare', '<div class="j20-cmp"><div class="j20-cmp-pair"><figure><figcaption>Reference · ' + esc(ref.name || '') + '</figcaption><video id="j20-ref" src="' + esc(ref.url) + '" preload="auto" playsinline></video></figure><figure><figcaption>Your film · v' + v.n + '</figcaption><video id="j20-film" src="' + esc(filmUrl) + '" preload="auto" playsinline></video></figure></div>'
      + '<div class="j20-cmp-bar"><button type="button" class="v-button" id="j20-play">' + ic('play') + ' Play</button><input type="range" id="j20-t" min="0" max="100" step="0.01" value="0" aria-label="Time"><span id="j20-clock" class="v-small">0:00.0</span></div>'
      + '<div class="v-row j20-cmp-moments"><span class="v-small v-muted">Matching moments</span><span id="j20-moments"></span><span class="v-grow"></span><label class="v-check"><input type="checkbox" id="j20-sound" checked> Film sound</label><button type="button" class="v-button" id="j20-export">' + ic('download') + ' Save as one video</button></div><p class="v-small v-muted" id="j20-msg"></p></div>');
    icons(); const R = document.getElementById('j20-ref'), F = document.getElementById('j20-film'), T = document.getElementById('j20-t'), C = document.getElementById('j20-clock');
    R.muted = true; let len = 0, playing = false;
    const at = t => { t = Math.max(0, Math.min(len || 0, t)); F.currentTime = Math.min(t, F.duration || t); R.currentTime = Math.min(t, (R.duration || t) - 0.04); T.value = t; C.textContent = clock(t); };
    const ready = () => { len = Math.max(F.duration || 0, R.duration || 0); if (!len) return; T.max = len; const c = Math.min(F.duration || len, R.duration || len), m = [Math.min(0.5, c / 4), c * 0.33, c * 0.66, Math.max(0, c - 0.5)]; document.getElementById('j20-moments').innerHTML = m.map((t, i) => '<button type="button" class="j-time" data-at="' + t.toFixed(2) + '">' + ['Hook', 'Middle', 'Build', 'End'][i] + ' ' + clock(t) + '</button>').join(''); };
    F.onloadedmetadata = R.onloadedmetadata = ready;
    document.getElementById('j20-moments').onclick = e => { const b = e.target.closest('[data-at]'); if (b) { F.pause(); R.pause(); playing = false; at(+b.dataset.at); } };
    T.oninput = () => { F.pause(); R.pause(); playing = false; at(+T.value); };
    document.getElementById('j20-sound').onchange = e => { F.muted = !e.target.checked; R.muted = e.target.checked; };
    document.getElementById('j20-play').onclick = () => { playing = !playing; if (playing) { if (+T.value >= len - 0.05) at(0); F.play().catch(() => { }); if (R.currentTime < (R.duration || 0) - 0.05) R.play().catch(() => { }); } else { F.pause(); R.pause(); } };
    const tick = () => { if (!document.body.contains(F)) return; if (playing) { const t = Math.max(F.currentTime, R.currentTime); T.value = t; C.textContent = clock(t); if (!F.paused && !R.paused && Math.abs(F.currentTime - R.currentTime) > 0.12) R.currentTime = F.currentTime; if (F.ended && (R.ended || R.paused)) playing = false; } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    document.getElementById('j20-export').onclick = async () => { const m = document.getElementById('j20-msg'); m.textContent = 'Making the comparison video…'; try { const r = await native.compareExportV20(job.id, ref.id, v.n); m.textContent = r?.path ? 'Saved: ' + r.path : ''; } catch (e) { m.textContent = plain(e); } };
  }
  function versionOf(n) { return job.versions.find(v => v.n === n) || job.versions.at(-1); }
  function reviewRoom() {
    const v = versionOf(view.version || job.versions.length), b = view.compare ? versionOf(view.compare) : null, notes = job.notes.slice().sort((x, y) => (y.status === 'open') - (x.status === 'open') || (y.version === v.n) - (x.version === v.n) || y.version - x.version); // open first, then this version, then earlier ones with their answers
    const strip = v.shots.map((s, i) => { const t = v.timing?.[s.id] || {}; return '<button class="j-tile" data-j="seek" data-t="' + t.start + '" title="' + esc(s.line) + '"><img src="' + media(job, 'shots/' + s.id + '-' + v.keys[s.id] + '.jpg') + '" alt="" data-gone><small>' + (i + 1) + ' · ' + esc(s.word) + '</small>' + (v.changed?.includes(s.id) && v.n > 1 ? '<em>changed</em>' : '') + '</button>'; }).join('');
    const send = job.answers.ai === 'api' ? '<button class="v-button" data-j="revise"' + (job.notes.some(n => n.status === 'open') ? '' : ' disabled') + '>' + ic('send') + ' Send notes for v' + (job.versions.length + 1) + '</button>' : job.answers.ai === 'assistant' ? '<p class="j-note">' + ic('message-square') + ' Your assistant reads open notes with get_review_notes. Ask it: “Read my notes on ' + esc(job.name) + ' and make the next version.”</p>' : '<button class="v-button" data-j="editplan">' + ic('pencil') + ' Change shots</button>';
    return '<div class="j-review"><div class="j-stage"><div class="j-videos' + (b ? ' ab' : '') + '"><figure><div class="j-vwrap"><video id="j-video" src="' + media(job, v.file) + '" controls preload="auto" tabindex="0"></video><svg id="j-draw" class="j-draw" hidden></svg></div><figcaption>v' + v.n + (v.summary ? ' · ' + esc(v.summary) : '') + '</figcaption></figure>' + (b ? '<figure><video id="j-video-b" src="' + media(job, b.file) + '" muted preload="auto"></video><figcaption>v' + b.n + '</figcaption></figure>' : '') + '</div>'
      + '<div class="j-tiles j-strip">' + strip + '</div>'
      + '<div class="v-row j-vbar"><label>Version <select class="v-select" id="j-ver">' + job.versions.map(x => '<option value="' + x.n + '"' + (x.n === v.n ? ' selected' : '') + '>v' + x.n + '</option>').join('') + '</select></label>' + (job.versions.length > 1 ? '<label>Compare with <select class="v-select" id="j-cmp"><option value="">Off</option>' + job.versions.filter(x => x.n !== v.n).map(x => '<option value="' + x.n + '"' + (b && x.n === b.n ? ' selected' : '') + '>v' + x.n + '</option>').join('') + '</select></label>' : '') + '<button class="v-button" data-j="cmp-ref" data-v="' + v.n + '">' + ic('columns-2') + ' Compare with ' + (job.answers.reference?.name ? 'the reference' : 'a video') + '</button><span class="v-grow"></span>' + (job.state === 'approved' && job.approvedVersion === v.n ? '<span class="j-badge ok">' + ic('check') + ' Approved</span>' : '<button class="v-button primary" data-j="approve" data-v="' + v.n + '">' + ic('check') + ' Approve v' + v.n + '</button>') + '</div></div>'
      + '<aside class="j-notes"><h3>Notes</h3><div class="j-newnote"><div class="v-row"><span class="j-time" id="j-ntime">at 0:00.0</span><select class="v-select" id="j-ntarget" aria-label="Note is about"><option value="shot">This shot</option><option value="film">Whole film</option></select><button class="v-button quiet" data-j="draw" aria-pressed="false" title="Draw on the frame">' + ic('pen-line') + ' Draw</button></div>'
      + '<div class="j-tools" hidden><button class="v-button quiet" data-tool="box">Box</button><button class="v-button quiet" data-tool="arrow">Arrow</button><button class="v-button quiet" data-tool="pen">Pen</button><button class="v-button quiet" data-j="clear-draw">Clear</button></div>'
      + '<textarea class="v-input" id="j-ntext" rows="2" maxlength="1000" placeholder="Pause, then press Enter on the film to write a note here"></textarea><button class="v-button" data-j="addnote">' + ic('plus') + ' Add note</button></div>'
      + '<ol class="j-nlist">' + (notes.length ? notes.map(n => { const s = v.shots.find(x => x.id === n.shot); return '<li class="j-n ' + n.status + '"><button class="j-time" data-j="seek" data-t="' + n.time + '" data-note="' + n.id + '">' + clock(n.time) + '</button><span class="v-muted">' + (n.target === 'film' ? 'Whole film' : 'Shot ' + ((v.shots.indexOf(s) + 1) || '?') + (s ? ' · ' + esc(s.word) : '')) + ' · v' + n.version + (n.drawing ? ' · ' + ic('pen-line') : '') + '</span><p>' + esc(n.text) + '</p>' + n.replies.map(r => '<p class="j-reply"><b>' + esc(r.from === 'assistant' ? 'Assistant' : r.from) + ':</b> ' + esc(r.text) + '</p>').join('') + (n.status === 'open' ? '<button class="j-x" data-j="delnote" data-id="' + n.id + '" aria-label="Delete note">×</button>' : '') + '</li>'; }).join('') : '<li class="v-muted">No notes yet.</li>') + '</ol>' + send + '</aside></div>';
  }
  function credits() {
    const st = (cat?.styles || []).find(s => s.id === job.style);
    return '<details class="j-credits"><summary>Credits and licences</summary>' + (job.credits?.length ? '<p><b>Pictures</b></p><ul>' + job.credits.map(c => '<li>' + esc(c) + '</li>').join('') + '</ul>' : '') + '<p><b>Style</b></p><ul>' + (st?.credits || []).map(c => '<li>' + esc(c.what) + ' · ' + esc(c.who) + ' · ' + esc(c.licence) + (c.url ? ' · ' + esc(c.url) : '') + '</li>').join('') + '<li>Paper sounds made on this computer with ffmpeg. Fonts: DM Serif Display, Oswald, DM Mono, Space Grotesk (SIL Open Font License).</li></ul></details>';
  }
  /* 0.19.1: a background assistant writes the plan (Settings > AI and tools); its steps show here */
  let writersJ = []; const loadWritersJ = () => call('writers').then(w => { writersJ = Array.isArray(w) ? w : []; if (view.screen === 'job' && job?.state === 'planning') jobPage(); }).catch(() => { }); loadWritersJ(); window.addEventListener('focus', loadWritersJ);
  const agoJ = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'; };
  const stepJ = () => { const w = job?.writer_step; return w ? esc(w.label) + ' · ' + agoJ(w.since) + (w.calls ? ' · ' + w.calls + (w.calls === 1 ? ' step' : ' steps') : '') : 'Starting'; };
  function writerPanel() {
    if (job.writer) return '<div class="j-panel" role="status"><h3>' + ic('loader') + ' ' + esc(job.writer) + ' is writing the plan</h3><p class="j-muted" id="j-step">' + stepJ() + '</p><p class="v-muted">It reads the style and your script, adds the pictures, then saves the plan here. This can take 5 to 15 minutes. Nothing is rendered before you approve the plan.</p><div class="v-row"><button class="v-button quiet" data-j="stopwrite">' + ic('square') + ' Stop</button></div></div>';
    return '<div class="j-panel"><h3>' + ic('sparkles') + ' Write the plan</h3>' + (job.writer_error ? '<p class="j-error" role="alert">' + esc(job.writer_error) + '</p>' : '') + '<div class="v-row">' + writersJ.map((w, i) => '<button class="v-button' + (i ? '' : ' primary') + '" data-j="write" data-w="' + esc(w.name) + '">' + ic('sparkles') + ' With ' + esc(w.name) + '</button>').join('') + '</div></div>';
  }
  setInterval(() => { const el = q('#j-step'); if (el && job?.writer && view.screen === 'job') el.innerHTML = stepJ(); }, 1000);
  function jobPage() {
    const box = q('#v-content'); if (!box || !job) return;
    const [label, kind] = STATE[job.state] || [job.state, 'wait'], route = job.answers.ai;
    let body = '';
    if (job.state === 'planning' && route === 'assistant' && (job.writer || writersJ.length)) body = writerPanel();
    else if (job.state === 'planning') body = route === 'assistant'
      ? '<div class="j-panel"><h3>' + ic('message-square') + ' Ask your assistant to plan it</h3><p>Open Claude, Codex or Antigravity (connected in Settings → AI) and say:</p><div class="j-copy"><code id="j-ask-text">Make the Video Catter style film ' + esc(job.id) + ' (' + esc(job.name) + '). Read get_style_job first.</code><button class="v-button" data-j="copy">' + ic('copy') + ' Copy</button></div><p class="v-muted">The plan appears here as soon as it is saved. Nothing is rendered before you approve it.</p></div>'
      : '<div class="j-panel"><h3>' + (route === 'api' ? 'Writing the plan with your AI service…' : 'Making the plan…') + '</h3><div class="j-bar run"><i></i></div><div class="v-row"><button class="v-button" data-j="stop">' + ic('square') + ' Stop</button><button class="v-button quiet" data-j="replan">Try again</button></div></div>';
    else if (job.state === 'plan ready' || view.editPlan) body = storyboard(route);
    else if (job.projectId && job.state !== 'rendering') body = '<div class="j-panel j-done"><h3>' + ic('clapperboard') + ' In the video editor</h3><p>The video is a project in the editor. Use Ask AI there to change it by saying what you want.</p><div class="v-row"><button class="v-button primary" data-j="openproject">' + ic('arrow-right') + ' Open the project</button><button class="v-button" data-j="editplan">' + ic('layout-panel-top') + ' Back to the storyboard</button>' + (job.versions?.length ? '<button class="v-button" data-j="cmp-ref" data-v="' + (job.approvedVersion || job.versions.at(-1).n) + '">' + ic('columns-2') + ' Compare with ' + (job.answers?.reference?.name ? 'the reference' : 'a video') + '</button>' : '') + '</div></div>';
    else if (job.state === 'plan approved') body = '<div class="j-panel"><h3>Plan approved</h3><p class="v-muted">' + (route === 'assistant' ? 'Your assistant renders the film next, or render it yourself now.' : 'Render the film on this computer. About a second of rendering per second of film.') + '</p><div class="v-row"><button class="v-button primary" data-j="render">' + ic('clapperboard') + ' Render film</button><button class="v-button quiet" data-j="editplan">Change the plan</button></div>' + planEditor(false) + '</div>';
    else if (job.state === 'rendering') body = progressStrip();
    else if (job.versions.length) body = reviewRoom() + (job.state === 'approved' ? '<div class="j-panel j-done"><h3>' + ic('party-popper') + ' Approved</h3><p>Open it as a normal project: one clip per shot, with the narration and sounds on each clip. Trim, retitle or re-time it by hand.</p><div class="v-row"><button class="v-button primary" data-j="editor">' + ic('clapperboard') + ' Open in editor</button><button class="v-button quiet" data-j="reveal">Show files</button></div></div>' : '');
    box.innerHTML = '<div class="j-back"><button class="v-button quiet" data-j="gallery">' + ic('arrow-left') + ' Edit styles</button></div><div class="j-jobhead"><div><h1>' + esc(job.plan?.title || job.name) + '</h1><p class="v-muted">' + esc(job.answers.shape) + ' · ' + esc(job.answers.length) + ' s · ' + esc(job.plan?.look || job.answers.look) + ' · ' + (route === 'assistant' ? 'planned by your assistant' : route === 'api' ? 'planned with your API key' : 'planned from your script') + '</p></div><span class="j-badge ' + kind + '">' + esc(label) + '</span></div>' + steps()
      + (job.lastRender?.warnings?.length ? '<p class="j-error">' + job.lastRender.warnings.map(esc).join('<br>') + '</p>' : '')
      + (job.state !== 'rendering' ? checksPanel() : '') + body + credits() + '<div class="v-row j-foot"><button class="v-button quiet" data-j="deljob">' + ic('trash-2') + ' Delete this film</button></div>';
    icons(); wireReview(); wireBoard(); buildButtons();
    const ob = q('#j17-oldboard'); if (ob) ob.onchange = () => { const b = (job.storyboards || []).find(x => x.n === +ob.value); qa('.j-shot').forEach(el => { const s = (b ? b.plan : job.plan).shots.find(x => x.id === el.dataset.shot); el.classList.toggle('j17-old', !!b); el.style.opacity = b && !s ? .4 : ''; const t = el.querySelector('[data-f=line]'); if (t && s) t.value = s.line; }); qa('.j-sticky button, .j-shot textarea, .j-shot input').forEach(x => { x.disabled = !!b; }); };
  }
  // a film with no music of its own gets a quiet track from the sound library, as its own piece on the music track
  async function addMusic(projectId) {
    const cmd = window.cmdV17?.commands, native = window.native; if (!cmd) return;
    const low = job.answers.narration === 'none' ? 55 : 16;
    try { const r = await native.soundSearch({ query: 'happy upbeat', kind: 'music', limit: 12, minDuration: Math.min(60, job.lastRender?.duration || 20) }), list = r.items || r; if (list.length) { const pick = list[[...job.name].length % list.length], asset = await native.soundUse(pick.id); await window.cmdV17.edit(projectId, 'Music added', st => globalThis.draftModelV13.setMusic(st, asset, low)); return; } } catch { }
    const lib = await native.library('music'), t = lib.find(x => /upbeat|happy|inspir|uplift/i.test((x.mood || '') + ' ' + (x.name || ''))) || lib[0]; if (t) cmd.set_music({ project_id: projectId, track: t.name, volume: low });
  }
  function wireBoard() {
    const plan = q('.a19-plan'); if (!plan) return;
    plan.addEventListener('input', e => { if (e.target.matches('[data-f]')) boardSoon(); });
    plan.addEventListener('change', e => { if (e.target.matches('select[data-f]')) boardSave(false); });
    if (board.jobId !== job.id) board = { ...board, jobId: null, frames: {}, seconds: 0 };
    boardDraw();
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
    if (a === 'tab') { view.tab = b.dataset.tab; view.rf = { q: '', group: '', topic: '', all: '' }; return gallery(); }
    if (a === 'films-toggle') { view.films = !view.films; return gallery(); }
    if (a === 'reel-filter') { view.rf[b.dataset.kind] = b.dataset.v; const y = q('#v-content')?.scrollTop; gallery(); return; }
    if (a.startsWith('film-')) { const fid = b.dataset.id, isTalk = String(fid || '').startsWith('talk-'), f = jobs.find(x => x.id === fid);
      if (a === 'film-rename') { view.renaming = fid; return gallery(); }
      if (a === 'film-cancel') { view.renaming = null; return gallery(); }
      try {
        if (a === 'film-save') { const name = q('#j-newname')?.value || ''; await (isTalk ? call('talk', 'rename', fid, name) : call('renameJob', fid, name)); view.renaming = null; }
        if (a === 'film-copy') { view.copying = fid; gallery(); try { await (isTalk ? call('talk', 'duplicate', fid) : call('duplicateJob', fid)); status('Copied "' + (f?.name || 'film') + '".'); } finally { view.copying = null; } }
        if (a === 'film-delete') { if (!confirm('Delete "' + (f?.name || 'this film') + '" and everything made for it? A project already opened in the editor stays.')) return; await (isTalk ? call('talk', 'remove', fid) : call('removeJob', fid)); status('Deleted.'); }
        err = null;
      } catch (e) { err = plain(e); }
      await load(); return gallery(); }
    if (a === 'gallery') { view = { ...view, screen: 'gallery', jobId: null, editPlan: false, compare: null, version: null }; await load(); return gallery(); }
    if (a === 'make') { view.screen = 'ask'; return ask(b.dataset.id); }
    if (a === 'cmp-ref') return compareRef(+b.dataset.v);
    if (a === 'fix-checks') { b.disabled = true; status('Drawing the scene again with the fixes. This takes a few minutes…'); try { await call('fixFromChecks', job.id); status('Scene drawn again. Render the film to see it.'); } catch (e) { status(plain(e)); } job = await call('job', job.id); return jobPage(); }
    if (a === 'open') markOpened(b.dataset.id);
    if (a === 'open' && b.dataset.id.startsWith('talk-')) { view.screen = 'talk'; return void await globalThis.simThingsV25.open(b.dataset.id); }
    if (a === 'open') { view = { ...view, screen: 'job', jobId: b.dataset.id, version: null, compare: null, editPlan: false }; prog = {}; job = await call('job', b.dataset.id); return jobPage(); }
    if (a === 'pick-voice') { const f = await call('pickVoice'); if (f) { askFiles.voice = f; askFilesDraw(); } return; }
    if (a === 'pick-music') { const f = await call('pickMusic'); if (f) { askFiles.music = f; askFilesDraw(); } return; }
    if (a === 'gen-pic') { const f = await window.generateStyleV19?.(); if (f) { askFiles.pics = [...new Set([...askFiles.pics, f])].slice(0, 12); askFilesDraw(); } return; }
    if (a === 'pick-pics') { const got = await call('pickPictures'); askFiles.pics = [...new Set([...askFiles.pics, ...(got || [])])].slice(0, 12); askFilesDraw(); return; }
    if (a === 'drop-voice') { askFiles.voice = ''; return askFilesDraw(); }
    if (a === 'drop-music') { askFiles.music = ''; return askFilesDraw(); }
    if (a === 'drop-pic') { askFiles.pics = askFiles.pics.filter(f => f !== b.dataset.f); return askFilesDraw(); }
    if (a === 'ai-settings' || a === 'el-connect') { window.openSettingsV17?.('ai'); return; }
    if (a === 'write') { try { job = await call('write', id, b.dataset.w); job.writer = b.dataset.w; } catch (e) { status(plain(e)); } jobPage(); return; }
    if (a === 'stopwrite') { await call('stopWriting', id); return; }
    if (a === 'copy') { await navigator.clipboard.writeText(q('#j-ask-text').textContent); status('Copied. Paste it into your assistant.'); return; }
    if (a === 'replan') { await run(async () => { job = await call('plan', id); jobPage(); }, 'Writing the plan…'); return; }
    if (a === 'stop') { await call('cancel', id); status('Stopping…'); return; }
    if (a === 'save-plan') { await run(async () => { job = await call('savePlan', id, readPlan()); jobPage(); status('Plan saved.'); }); return; }
    if (a === 'approve-plan') { await run(async () => { await call('savePlan', id, readPlan()); job = await call('approvePlan', id, true); view.editPlan = false; jobPage(); if (job.answers.ai !== 'assistant') { prog = {}; await call('renderAndPublish', id); view.version = null; await refresh(); status('Version ready to review.'); } }); return; }
    if (a === 'editplan') { view.editPlan = true; return jobPage(); }
    // 0.17: storyboard, lessons, built-in styles
    if (a === 'make-builtin') { if (b.dataset.id === 'sim-things') { view.screen = 'talk'; return globalThis.simThingsV25.start(); } if (globalThis.podcastV17) return globalThis.podcastV17.start(b.dataset.id); return; }
    if (a === 'addlesson' || a === 'dellesson') { const sid = b.dataset.id, l = [...(lessonsCache[sid] || [])]; if (a === 'addlesson') { const inp = b.parentElement.querySelector('input'); if (!inp.value.trim()) return; l.push(inp.value.trim()); } else l.splice(+b.dataset.i, 1); lessonsCache[sid] = await call('saveLessons', sid, l); const open = b.closest('details'); gallery(); const d = q('.j17-lessons[data-style="' + sid + '"]'); if (d && open) d.open = true; return; }
    const remember = async () => { const add = rememberList(); if (add.length) { lessonsCache[job.style] = await call('saveLessons', job.style, [...(lessonsCache[job.style] || await call('lessons', job.style)), ...add]); status(add.length + ' lesson' + (add.length > 1 ? 's' : '') + ' remembered for this style.'); } };
    if (a === 'regen') { await run(async () => { await call('savePlan', id, readPlan()); await call('setComments', id, readComments()); await remember(); job = await call('regenerate', id); jobPage(); }, 'Applying your comments…'); return; }
    if (a === 'create' || a === 'rebuildall') { const all = a === 'rebuildall'; if (all && job.versions.length && !confirm('Draw every frame and record the narration again? This takes longer than rebuilding the changed frames.')) return; prog = {}; clearTimeout(board.timer); await run(async () => {
      await call('savePlan', id, readPlan()); await call('setComments', id, {}); await remember(); job = await call('approvePlan', id, true); view.editPlan = false; jobPage();
      const b = await call('build', id, { all }); job = await call('job', id); status('Making the project…');
      const r = await call('openInEditor', id, { all }); if (r.created && !r.music) await addMusic(r.project_id).catch(() => { }); job = await call('job', id); window.nativeShell?.workspace?.open?.(r.project_id);
      status(r.updated ? (r.unchanged || (!r.replaced && !r.removed) ? 'Nothing changed: the project is as it was.' : 'Updated in the same project: ' + r.replaced + ' frame' + (r.replaced === 1 ? '' : 's') + ' replaced' + (r.removed ? ', ' + r.removed + ' removed' : '') + '. Your other edits are kept.') : 'In the editor: ' + r.clips + ' clips' + (r.voice ? ', the narration' : '') + (r.sounds ? ', ' + r.sounds + ' sounds' : '') + ' and music, each on its own track.' + (b.rendered?.length < (job.plan?.shots || []).length ? ' ' + (job.plan.shots.length - b.rendered.length) + ' frames were reused.' : ''));
    }, all ? 'Drawing every frame again…' : 'Building the video…'); return; }
    if (a === 'openproject') { if (job?.projectId) { window.nativeShell?.workspace?.open?.(job.projectId); status('Nothing changed: the project is as it was.'); } return; }
    if (a === 'cancel-edit') { view.editPlan = false; return jobPage(); }
    if (a === 'render') { prog = {}; await run(async () => { await call('renderAndPublish', id); view.version = null; await refresh(); status('Version ready to review.'); }); return; }
    if (a === 'delshot') { const el = b.closest('.j-shot'); el.remove(); if (q('.a19-plan')) return boardSave(true); return; }
    if (a === 'layout') { const card = b.closest('.a19-card'); card.querySelector('[data-f=layout]').value = b.dataset.v; return boardSave(true); }
    if (a === 'swatch') { const box = b.closest('.a19-sw'); box.previousElementSibling.value = b.dataset.v; box.querySelectorAll('.a19-dot').forEach(x => x.classList.toggle('on', x === b)); return boardSave(false); }
    if (a === 'moveshot') { const k = qa('.a19-card').indexOf(b.closest('.a19-card')), d = +b.dataset.d; return boardEdit(shots => { if (shots[k + d]) [shots[k], shots[k + d]] = [shots[k + d], shots[k]]; }); }
    if (a === 'dupshot') { const k = qa('.a19-card').indexOf(b.closest('.a19-card')); return boardEdit(shots => { const { id: _, ...copy } = shots[k]; shots.splice(k + 1, 0, copy); }); }
    if (a === 'addshot') return boardEdit(shots => { const last = shots.at(-1) || {}; shots.push({ line: 'Write what is said in this frame.', word: 'NEW', layout: 'collage', icon: (styleDef().icons || [])[13] || undefined, images: [], paper: (styleDef().palette?.papers || [])[shots.length % 6] || last.paper }); });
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
      if (d.stage === 'voice' || d.stage === 'mix' || d.stage === 'checking') { if (job) { job.state = 'rendering'; job.progress = d; } if (q('.j-progress')) { q('.j-progress').outerHTML = progressStrip(); icons(); } else jobPage(); return; }
      if (d.stage === 'scene') { if (job) job.progress = d; if (q('.j-progress')) { q('.j-progress').outerHTML = progressStrip(); icons(); } else status('Drawing the scene from your storyboard. This takes a few minutes.'); return; }
      if (d.stage === 'scene ready') { status(''); q('#a19-err')?.remove(); return; }
      if (d.stage === 'scene failed') { boardFailed(d.error); return; }
      if (d.stage === 'failed') status('Render stopped: ' + d.error);
      if (d.stage === 'writer' || d.stage === 'plan ready') { call('job', d.jobId).then(x => { if (view.jobId === x.id) { job = x; jobPage(); } }).catch(() => { }); return; }
      later();
    } else if (view.screen === 'gallery' && ['created', 'plan ready', 'version', 'approved', 'note'].includes(d.stage)) later();
  });

  // ---------------------------------------------------------------- Settings → Styles
  async function settingsBox() {
    const box = q('#j-settings'); if (!box) return;
    let c; try { c = await call('catalog'); } catch (e) { box.innerHTML = '<h2>Edit styles</h2><p class="v-muted">' + esc(plain(e)) + '</p>'; return; }
    const inst = Object.entries(c.installed || {});
    box.innerHTML = '<h2>Edit styles</h2><p class="v-muted">Every style comes with Video Catter. A style downloaded by an older version is listed here.</p>'
      + (inst.length ? '<ul class="j-packs">' + inst.map(([id, r]) => '<li><strong>' + esc((c.styles.find(s => s.id === id) || {}).name || id) + '</strong><span class="v-muted">version ' + esc(r.version) + ' · ' + mb(r.size || 0) + '</span><button class="v-button" data-j="removepack" data-id="' + esc(id) + '">' + ic('trash-2') + ' Remove</button></li>').join('') + '</ul>' : '<p>No style is downloaded.</p>')
      + '<p class="v-muted">Credits: Paper collage is ported from collage-skill by Prakhar Mehta (MIT licence).</p>';
    icons();
  }
  /* 0.20: Settings > Edit styles > Brand kit: the person's brand, used by the AI and by style films that switch it on */
  const BRAND_FONTS = ['Anton', 'Archivo Black', 'Bebas Neue', 'DM Sans', 'DM Serif Display', 'Fraunces', 'Inter', 'Lexend', 'Manrope', 'Montserrat', 'Outfit', 'Oswald', 'Playfair Display', 'Plus Jakarta Sans', 'Poppins', 'Raleway', 'Sora', 'Space Grotesk', 'Syne', 'Unbounded', 'Urbanist', 'Work Sans', 'Baloo 2', 'Hind', 'Mukta'];
  async function brandBox(msg) {
    const box = q('#v20-brand'); if (!box || !native.brandKitV20) return;
    let k; try { k = await native.brandKitV20('get'); } catch (e) { box.innerHTML = '<h2>Brand kit</h2><p class="v-muted">' + esc(plain(e)) + '</p>'; return; }
    const col = r => (k.colours || []).find(c => c.role === r)?.hex || '', font = (id, v) => '<select class="v-select" id="' + id + '"><option value="">Choose</option>' + BRAND_FONTS.map(f => '<option' + (f === v ? ' selected' : '') + '>' + f + '</option>').join('') + '</select>';
    if (!brandLooks) brandLooks = await native.brandKitV20('looks').catch(() => []);
    const cats = [...new Set(brandLooks.map(l => l.category))].sort();
    box.innerHTML = '<h2>Brand kit</h2><p class="v-muted">Your brand for every film the AI makes: colours, fonts, logo, tone and the facts it may say. Style films use it when you choose My brand under Brand.</p>'
      + '<div class="v20-bk-start"><input class="v-input" id="bk-url" placeholder="Your website, for example yourbrand.com" aria-label="Website address"><button type="button" class="v-button" data-bk="read">' + ic('globe') + ' Read website</button>'
      + '<select class="v-select" id="bk-look" aria-label="Start from a brand look"><option value="">Or start from a brand look</option>' + cats.map(c => '<optgroup label="' + esc(c) + '">' + brandLooks.filter(l => l.category === c).map(l => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>').join('') + '</optgroup>').join('') + '</select></div>'
      + '<div class="v20-bk"><label>Name<input class="v-input" id="bk-name" maxlength="60" value="' + esc(k.name || '') + '"></label><label>Tagline<input class="v-input" id="bk-tag" maxlength="120" value="' + esc(k.tagline || '') + '"></label>'
      + '<div class="v20-bk-cols">' + ['primary', 'accent', 'background', 'text'].map(r => '<label>' + r[0].toUpperCase() + r.slice(1) + '<input type="color" id="bk-c-' + r + '" value="' + (col(r) || { primary: '#2B4BD3', accent: '#F72F8E', background: '#F1E9D2', text: '#0B0B0C' }[r]) + '"' + (col(r) ? '' : ' data-unset="1"') + '></label>').join('') + '</div>'
      + '<div class="v20-bk-cols"><label>Heading font' + font('bk-fh', k.fonts?.heading) + '</label><label>Text font' + font('bk-fb', k.fonts?.body) + '</label></div>'
      + '<div class="v20-bk-logo">' + (k.logo ? '<span class="v-small">Logo saved</span><button type="button" class="v-button quiet" data-bk="logo-x">Remove logo</button>' : '') + '<button type="button" class="v-button" data-bk="logo">' + ic('image') + (k.logo ? ' Change logo' : ' Add logo') + '</button></div>'
      + '<label>Voice and tone<input class="v-input" id="bk-voice" maxlength="300" placeholder="For example: warm, plain words, a little playful" value="' + esc(k.voice || '') + '"></label>'
      + '<label>Facts the AI may say (one per line)<textarea class="v-input" id="bk-facts" rows="4" maxlength="4000">' + esc((k.facts || []).join('\n')) + '</textarea></label>'
      + '<label>Never say or show (one per line)<textarea class="v-input" id="bk-avoid" rows="2" maxlength="2400">' + esc((k.avoid || []).join('\n')) + '</textarea></label>'
      + '<label class="v-check"><input type="checkbox" id="bk-def"' + (k.by_default ? ' checked' : '') + '> Use my brand in new style films</label>'
      + '<div class="v-row"><button type="button" class="v-button primary" data-bk="save">Save brand kit</button>' + (k.set ? '<button type="button" class="v-button quiet" data-bk="clear">Clear</button>' : '') + '<span class="v-small v-muted" role="status">' + esc(msg || '') + '</span></div></div>';
    box.querySelectorAll('input[type=color]').forEach(i => i.oninput = () => delete i.dataset.unset);
    /* fill the form from a website or a brand look; nothing is saved until Save */
    const fill = r => { if (r.name) q('#bk-name').value = r.name; if (r.tagline) q('#bk-tag').value = r.tagline;
      for (const c of r.colours || []) { const i = q('#bk-c-' + c.role); if (i && /^#[0-9a-f]{6}$/i.test(c.hex)) { i.value = c.hex.toLowerCase(); delete i.dataset.unset; } }
      for (const [id, f] of [['#bk-fh', r.fonts?.heading], ['#bk-fb', r.fonts?.body]]) { const sel = q(id); if (f && sel) { if (![...sel.options].some(o => o.value === f)) sel.add(new Option(f, f)); sel.value = f; } } };
    q('#bk-look').onchange = async e => { if (!e.target.value) return; try { const r = await native.brandKitV20('useLook', { id: e.target.value }); fill(r); status2('Filled from ' + e.target.selectedOptions[0].textContent + '. Change anything, then press Save.'); } catch (err) { status2(plain(err)); } };
    const status2 = t => { const s2 = box.querySelector('[role=status]'); if (s2) s2.textContent = t; };
    box.onclick = async e => { const b = e.target.closest('[data-bk]'); if (!b) return; const a = b.dataset.bk;
      try {
        if (a === 'read') { const u = q('#bk-url').value.trim(); if (!u) { q('#bk-url').focus(); return; } b.disabled = true; status2('Reading ' + u + '…'); const r = await native.brandKitV20('extract', { url: u }); fill(r); if (!q('#bk-voice').value && r.siteFonts?.heading) { /* keep the site's own font names in the tone notes */ } status2((r.logo ? 'Logo saved. ' : 'No logo found; add one below. ') + 'Colours and fonts filled from ' + r.website + (r.siteFonts?.heading && r.siteFonts.heading !== r.fonts.heading ? ' (the site uses ' + r.siteFonts.heading + '; ' + r.fonts.heading + ' is the closest here)' : '') + '. Check them, then press Save.'); b.disabled = false; if (r.logo) { const lg = box.querySelector('.v20-bk-logo'); if (lg) lg.innerHTML = '<span class="v-small">Logo saved</span>'; } return; }
        if (a === 'logo') { await native.brandKitV20('pickLogo'); return brandBox('Logo saved.'); }
        if (a === 'logo-x') { await native.brandKitV20('removeLogo'); return brandBox('Logo removed.'); }
        if (a === 'clear') { if (!confirm('Clear your brand kit?')) return; await native.brandKitV20('clear'); return brandBox('Cleared.'); }
        if (a === 'save') { const lines = id => q(id).value.split('\n').map(x => x.trim()).filter(Boolean);
          await native.brandKitV20('set', { name: q('#bk-name').value, tagline: q('#bk-tag').value, colours: ['primary', 'accent', 'background', 'text'].filter(r => !q('#bk-c-' + r).dataset.unset).map(r => ({ hex: q('#bk-c-' + r).value, role: r })), fonts: { heading: q('#bk-fh').value, body: q('#bk-fb').value }, voice: q('#bk-voice').value, facts: lines('#bk-facts'), avoid: lines('#bk-avoid'), by_default: q('#bk-def').checked });
          brandCache = null; return brandBox('Saved. New films and the AI use it from now on.'); }
      } catch (err) { brandBox(plain(err)); } };
  }
  let brandCache = null, brandLooks = null; let askRef = null; const brandNow = async () => brandCache || (brandCache = native.brandKitV20 ? await native.brandKitV20('get').catch(() => null) : null);
  new MutationObserver(() => { const b = q('#v20-brand'); if (b && !b.dataset.filled) { b.dataset.filled = '1'; brandBox(); } }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(() => { const b = q('#j-settings'); if (b && !b.dataset.filled) { b.dataset.filled = '1'; settingsBox(); } }).observe(document.body, { childList: true, subtree: true });

  /* 0.19: a film made from a style has "Storyboard" in the editor's header, which goes back to its frames */
  let backFor = null, backBusy = false;
  async function backButton() {
    const row = q('#vv-editor .ed-header .ed-row'); if (!row || backBusy) return;
    const p = (window.nativeShell?.workspace?.list?.() || []).find(x => x.active), pid = p?.id || null;
    if (row.dataset.a19 === String(pid)) return;
    backBusy = true; backFor = pid; row.dataset.a19 = String(pid);
    try {
      const mine = pid ? (await allJobs()).find(j => j.project === pid) : null; q('#a19-back')?.remove();
      if (mine) { const b = document.createElement('button'); b.type = 'button'; b.id = 'a19-back'; b.title = 'Change the frames of this film'; b.innerHTML = ic('layout-panel-top') + '<span>Storyboard</span>'; b.onclick = () => globalThis.stylesJ.openJob(mine.id); row.prepend(b); icons(); }
    } catch { } finally { backBusy = false; }
  }
  new MutationObserver(() => backButton()).observe(document.body, { childList: true, subtree: true });

  globalThis.stylesJ = { tab(t) { view.tab = t; return this.page(); }, async openJob(id) { q('.v-nav [data-route=styles]')?.click(); await this.loading?.catch?.(() => { }); if (String(id).startsWith('talk-')) { view.screen = 'talk'; return globalThis.simThingsV25.open(id); } job = await call('job', id); prog = {}; view = { ...view, screen: 'job', tab: 'Animated reels', jobId: id, version: null, compare: null, editPlan: true }; return jobPage(); }, async openWith(styleId, pre) { await load(); view = { ...view, screen: 'ask', tab: 'Animated reels', jobId: null }; if (!styleById(styleId)) { view.screen = 'gallery'; gallery(); return false; } ask(styleId, pre); return true; }, page() { view = { ...view, screen: 'gallery', jobId: null, editPlan: false, compare: null, version: null, renaming: null }; /* 0.19.1: the page shows at once from what is known; fresh lists follow */ gallery(); return (this.loading = load().then(() => { if (view.screen === 'gallery' && !q('#j-newname')) gallery(); })); }, refresh, state: () => ({ view, job, prog }) };
})();
