/* 0.19 Generate: make pictures and video inside the editor with Higgsfield or Magnific models.
   The editor's left panel gets two tabs, Media and Generate (hook in editor.js, panelV4 media branch). Generate has a
   Picture / Video switch, a model button, a prompt card (Start, End, references as @img1 / @vid1 / @aud1), a settings bar,
   Draft and Generate buttons with the cost, and the list of runs and results. Timeline entries (right-click a clip, Fill
   gap) open it prefilled. Everything about models, limits and prices comes from main: native.gen('state'),
   native.gen('estimate'); nothing about a model is written here. Results land in the project's media when a job is done,
   and on the timeline when the job was given a place, as one undoable step.
   Others call window.generateV19.open({kind, prompt, start, place}) and window.generateV19.start(request). */
(() => {
  'use strict';
  const native = window.native;
  const E = () => window.visorEditor, S = () => window.nativeShell;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 16, height: 16 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const notify = t => S()?.notify?.(t);
  const app = () => document.getElementById('visor-app') || document.body;
  const uid = () => crypto.randomUUID();
  const gen = (method, ...args) => {
    if (typeof native?.gen !== 'function') return Promise.reject(Error('Generate is not available in this version.'));
    return native.gen(method, ...args).catch(e => { throw Error(plain(e)); });
  };
  const cancelled = () => Object.assign(Error('Cancelled.'), { cancelled: true });
  const WORD = { image: 'picture', video: 'video' };
  const TAG = { image: 'img', video: 'vid', audio: 'aud' };
  const FPS = 30;

  /* ---------- state ---------- */
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } },
  };
  const G = {
    tab: 'media', kind: 'video', st: null, stErr: '', jobs: [], forms: {}, open: null,
    est: null, estDraft: null, estBusy: false, estErr: '', msg: '',
    playhead: store.get('g19-playhead', false), handled: new Set(store.get('g19-handled', [])),
    closePop: null,
  };
  const keepHandled = () => store.set('g19-handled', [...G.handled].slice(-200));

  const models = kind => (G.st?.models || []).filter(m => m.kind === kind);
  const model = id => (G.st?.models || []).find(m => m.id === id) || null;
  const svc = id => (G.st?.services || []).find(s => s.id === id) || null;
  const isOn = id => !!svc(id)?.connected;
  // ElevenLabs makes sound only and never shows in Generate.
  const genServices = () => (G.st?.services || []).filter(s => s.id !== 'elevenlabs' && (s.kinds || []).some(k => k === 'image' || k === 'video'));
  const anyConnected = () => genServices().some(s => s.connected);
  const pickVia = (m, want) => { const v = m?.via || []; if (want && v.includes(want) && isOn(want)) return want; return v.find(isOn) || v[0] || null; };
  const unitOf = via => svc(via)?.balance?.unit || 'credits';
  const initial = s => String(s || '?').trim().charAt(0).toUpperCase() || '?';

  /* ---------- numbers ---------- */
  const fmt = (a, unit) => unit === 'usd' ? '$' + (a < 100 ? Number(a).toFixed(2) : Math.round(a).toLocaleString('en-US')) : Math.round(a).toLocaleString('en-US');
  const short = (a, unit) => unit === 'usd' ? fmt(a, unit) : a >= 10000 ? (Math.round(a / 100) / 10) + 'k' : fmt(a, unit);
  const unitWord = unit => unit === 'usd' ? '' : 'credits';
  function price(est, m, via) {
    if (est && est.amount != null) return { amount: est.amount, unit: est.unit || unitOf(via), from: !est.exact };
    const p = m?.from?.[via];
    return p != null ? { amount: p, unit: unitOf(via), from: true } : null;
  }
  const costHTML = (p, withFrom = true) => p ? '<span class="g19-cost">' + (p.from && withFrom ? '<span>from</span>' : '') + ic('coins') + '<span class="g19-mono">' + esc(fmt(p.amount, p.unit)) + '</span></span>' : '';
  const time = s => { s = Math.max(0, Math.round(+s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const clock = s => { s = Math.max(0, +s || 0); const m = Math.floor(s / 60), r = s - m * 60; return String(m).padStart(2, '0') + ':' + r.toFixed(1).padStart(4, '0'); };

  /* ---------- the project ---------- */
  let pidCache = { at: 0, id: null };
  function projectId(fresh) {
    if (!fresh && Date.now() - pidCache.at < 3000) return pidCache.id;
    let id = null; try { id = S()?.workspace?.list?.().find(p => p.active)?.id || null; } catch { id = null; }
    pidCache = { at: Date.now(), id }; return id;
  }
  const projectRatio = () => { const r = String(E()?.get?.()?.ratio || '16/9').split('/'); return r.length === 2 ? r[0] + ':' + r[1] : '16:9'; };
  const findAsset = id => E()?.peekAsset?.(id) || G.jobs.flatMap(j => j.media || []).find(a => a?.id === id) || null;
  const realClip = c => c && !c.gap && c.asset !== 'blank';

  /* ---------- thumbnails ---------- */
  const thumbs = new Map();
  function thumbURL(a) {
    if (!a) return null; if (a.thumb) return a.thumb;
    const id = a.id; if (!id) return null;
    if (thumbs.has(id)) return thumbs.get(id);
    if (a.kind === 'image' && a.url) { thumbs.set(id, a.url); return a.url; }
    thumbs.set(id, null);
    native?.mediaVisuals?.(id).then(v => {
      const u = v?.poster || v?.frames?.[0] || null; thumbs.set(id, u);
      if (u) document.querySelectorAll('[data-g19-thumb="' + CSS.escape(id) + '"]').forEach(n => { n.innerHTML = '<img alt="" src="' + esc(u) + '">'; });
    }).catch(() => {});
    return null;
  }
  const thumb = (a, cls = '') => { const u = thumbURL(a); return '<span class="g19-th ' + cls + '"' + (a?.id ? ' data-g19-thumb="' + esc(a.id) + '"' : '') + '>' + (u ? '<img alt="" src="' + esc(u) + '">' : a?.kind === 'audio' ? ic('audio-lines') : '') + '</span>'; };

  /* ---------- the form (one per kind) ---------- */
  function form(kind = G.kind) {
    if (!G.st) return null;
    if (!G.forms[kind]) { const m = model(G.st.defaults?.[kind]) || models(kind)[0]; G.forms[kind] = { kind, model: m?.id || null, via: null, prompt: '', start: null, end: null, refs: [], place: null, hint: '' }; fit(G.forms[kind]); }
    return G.forms[kind];
  }
  // Keeps every setting the model allows; anything else goes back to the model's first choice.
  function fit(f) {
    const m = model(f.model); if (!m) return;
    f.via = pickVia(m, f.via);
    f.count = (m.counts || []).includes(f.count) ? f.count : (m.counts?.[0] ?? 1);
    f.resolution = (m.resolutions || []).includes(f.resolution) ? f.resolution : (m.resolutions?.[0] ?? null);
    f.duration = m.durations?.length ? (m.durations.includes(f.duration) ? f.duration : m.durations.includes(5) ? 5 : m.durations[0]) : null;
    if (!(m.aspects || []).includes(f.aspect)) { const r = projectRatio(); f.aspect = (m.aspects || []).includes(r) ? r : (m.aspects?.[0] ?? null); }
    f.sound = m.sound ? f.sound !== false : false;
    if (!m.start) { f.start = null; f.end = null; }
    if (!m.end) f.end = null;
    const lim = m.refs || {}, seen = { image: 0, video: 0, audio: 0 }, before = f.refs.length;
    f.refs = f.refs.filter(r => ++seen[r.type] <= (lim[r.type] || 0));
    if (f.refs.length < before) notify((before - f.refs.length) + ' reference' + (before - f.refs.length === 1 ? '' : 's') + ' removed: ' + m.name + ' takes fewer.');
    relabel(f);
  }
  // @img1, @img2, @vid1 ... follow the order of the references. The prompt follows when the numbers change.
  function relabel(f) {
    const n = { image: 0, video: 0, audio: 0 }, map = {};
    for (const r of f.refs) { const label = '@' + TAG[r.type] + (++n[r.type]); if (r.label && r.label !== label) map[r.label] = label; r.label = label; }
    if (Object.keys(map).length) f.prompt = f.prompt.replace(/@(img|vid|aud)\d+\b/g, t => map[t] || t);
    if (f === form() && ta) { ta.value = f.prompt; mirror(); }
  }
  function ensureModel(f, need) {
    const ok = m => (!need.start || m.start) && (!need.end || m.end) && (!need.refs || (m.refs?.[need.refs] || 0) > 0);
    if (ok(model(f.model) || {})) return true;
    const list = models(f.kind).filter(ok), def = model(G.st?.defaults?.[f.kind]);
    const m = (def && ok(def) ? def : null) || list.find(x => (x.via || []).some(isOn)) || list[0];
    if (!m) { notify('No ' + WORD[f.kind] + ' model here takes that.'); return false; }
    f.model = m.id; fit(f); return true;
  }
  function request(f, over = {}) {
    const m = model(f.model); if (!m) return null; const x = { ...f, ...over };
    const r = { kind: m.kind, model: m.id, via: x.via, prompt: String(x.prompt || '').trim(), count: x.count };
    if (x.resolution != null) r.resolution = x.resolution;
    if (m.kind === 'video' && x.duration != null) r.duration = x.duration;
    if (m.kind === 'video' && m.sound) r.sound = !!x.sound;
    if (!(m.kind === 'video' && x.start) && x.aspect != null) r.aspect = x.aspect; // a video's shape follows its start frame
    if (x.start) r.start = x.start.source;
    if (x.start && x.end) r.end = x.end.source;
    if (x.refs?.length) r.refs = x.refs.map(t => ({ type: t.type, source: t.source }));
    if (x.draft) r.draft = true;
    return r;
  }

  /* ---------- sources ---------- */
  const refOf = (a, type) => ({ type: type || (a.kind === 'video' ? 'video' : a.kind === 'audio' ? 'audio' : 'image'), source: { media: a.id }, name: a.name || '', asset: a });
  async function frameRef(assetId, seconds, name) {
    const src = findAsset(assetId);
    if (src?.kind === 'image') return refOf(src, 'image');
    const a = await gen('frame', assetId, Math.max(0, +seconds || 0));
    return { type: 'image', source: { media: a.id }, name: name || a.name || 'Frame', asset: a };
  }
  async function toRef(x) {
    if (!x) return null;
    if (typeof x === 'string') { const a = findAsset(x); return a ? (a.kind === 'video' ? frameRef(a.id, 0, a.name) : refOf(a, 'image')) : { type: 'image', source: { media: x }, name: 'Picture', asset: { id: x } }; }
    if (x.frame?.media) return frameRef(x.frame.media, x.frame.time, findAsset(x.frame.media)?.name);
    if (x.media) { const a = findAsset(x.media); return a?.kind === 'video' ? frameRef(a.id, 0, a.name) : a ? refOf(a, 'image') : { type: 'image', source: { media: x.media }, name: 'Picture', asset: { id: x.media } }; }
    return null;
  }
  const lastFrame = c => Math.max(c.start || 0, (c.end || 0) - 1 / FPS);

  /* ---------- load and events ---------- */
  let loading = null;
  function load() {
    return loading || (loading = (async () => {
      try { const [st, jobs] = await Promise.all([gen('state'), gen('jobs')]); G.st = st; G.jobs = Array.isArray(jobs) ? jobs : []; G.stErr = ''; for (const k of Object.keys(G.forms)) fit(G.forms[k]); }
      catch (e) { G.stErr = plain(e); loading = null; }
      renderAll(); queueEstimate();
    })());
  }
  const refreshJobs = () => gen('jobs').then(j => { if (Array.isArray(j)) { G.jobs = j; renderJobs(); } }).catch(() => {});
  native?.onGen?.(e => {
    if (e?.type === 'state' && e.state) { G.st = e.state; estCache.clear(); for (const k of Object.keys(G.forms)) fit(G.forms[k]); renderAll(); queueEstimate(); }
    if (e?.type === 'job' && e.job?.id) {
      const i = G.jobs.findIndex(j => j.id === e.job.id); if (i >= 0) G.jobs[i] = e.job; else G.jobs.unshift(e.job);
      if (e.job.status === 'done') landed(e.job);
      renderJobs();
    }
  });

  /* ---------- results into the project ---------- */
  function landed(job) {
    if (job.quiet || G.handled.has(job.id)) return; G.handled.add(job.id); keepHandled();
    const media = (job.media || []).filter(a => a?.id); if (!media.length) return;
    const pid = projectId(true);
    if (job.projectId && pid && job.projectId !== pid) { notify('"' + jobName(job) + '" is ready. It is in Generated.'); return; }
    const place = job.place || (G.playhead ? { type: 'at' } : null);
    land(media, place, jobName(job));
  }
  // Adds the media to the project and, with a place, puts the first picture or video there: one undoable step.
  function land(media, place, name) {
    const ed = E(); if (!ed) return false;
    const st = ed.get(), assets = [...(st.assets || [])];
    for (const a of media) if (!assets.some(x => x.id === a.id)) assets.push(a);
    const first = media.find(a => a.kind === 'image' || a.kind === 'video');
    let next = null;
    if (place && first) {
      if (st.lockedTracks?.['Video track']) notify('Unlock the video track to place it. It is in your media.');
      else if ((st.clips || []).length >= 199) notify('This project supports up to 200 clips. It is in your media.');
      else next = placeInto({ ...st, assets }, first, place);
    }
    ed.patch(next || { assets });
    notify(next ? '"' + name + '" placed on the timeline.' : '"' + name + '" added to your media.');
    return true;
  }
  function placeInto(st, a, place) {
    const V7 = window.timelineModelV7, clips = (st.clips || []).filter(c => c.asset !== 'blank');
    const len = +a.duration || 5, idx = id => clips.findIndex(c => c.id === id);
    const offset = i => clips.slice(0, i).reduce((n, c) => n + c.end - c.start, 0);
    const clip = end => ({ id: uid(), asset: a.id, name: a.name, kind: a.kind, start: 0, end, limit: len });
    const filler = (from, rest) => ({ ...from, id: uid(), gap: true, muted: true, name: 'Gap', start: from.start, end: from.start + rest, transitionIn: undefined });
    if (place.type === 'at') return V7?.insert ? V7.insert(st, a, +st.time || 0) : null;
    if (place.type === 'after') { const i = idx(place.clipId); return i < 0 || !V7?.insert ? null : V7.insert(st, a, offset(i + 1)); }
    if (place.type === 'gap') {
      const i = idx(place.before), j = idx(place.after); if (i < 0 || j <= i) return null;
      const gaps = clips.slice(i + 1, j);
      if (!gaps.length || !gaps.every(c => c.gap)) return V7?.insert ? V7.insert(st, a, offset(i + 1)) : null;
      const room = gaps.reduce((n, c) => n + c.end - c.start, 0), use = Math.min(len, room), rest = room - use;
      const out = [...clips]; out.splice(i + 1, gaps.length, clip(use), ...(rest > .05 ? [filler(gaps[0], rest)] : []));
      return { ...st, clips: out, selected: i + 1 };
    }
    if (place.type === 'replace') {
      const i = idx(place.clipId); if (i < 0) return null;
      const old = clips[i], room = old.end - old.start, use = Math.min(len, room), rest = room - use;
      const out = [...clips]; out.splice(i, 1, { ...clip(use), ...(old.transitionIn ? { transitionIn: old.transitionIn } : {}) }, ...(rest > .05 ? [filler(old, rest)] : []));
      return { ...st, clips: out, selected: i };
    }
    return null;
  }

  /* ---------- estimates ---------- */
  const estCache = new Map();
  const estimate = req => { const k = JSON.stringify(req); if (!estCache.has(k)) { const p = gen('estimate', req); estCache.set(k, p); p.catch(() => estCache.delete(k)); if (estCache.size > 300) estCache.delete(estCache.keys().next().value); } return estCache.get(k); };
  let estTimer = 0, estSeq = 0;
  function queueEstimate() {
    clearTimeout(estTimer); const f = form(); if (!f || !model(f.model)) return;
    G.estBusy = true; renderActions();
    estTimer = setTimeout(async () => {
      const seq = ++estSeq, m = model(f.model), req = request(f);
      try {
        const [a, b] = await Promise.all([estimate(req), m.draft ? estimate(request(f, { draft: true })).catch(() => null) : null]);
        if (seq !== estSeq) return; G.est = a; G.estDraft = b; G.estErr = '';
      } catch (e) { if (seq !== estSeq) return; G.est = null; G.estDraft = null; G.estErr = plain(e); }
      G.estBusy = false; renderActions();
    }, 400);
  }

  /* ---------- the panel ---------- */
  const tabs = document.createElement('div');
  tabs.className = 'g19-tabs g19-seg'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Media or Generate');
  tabs.innerHTML = '<button type="button" role="tab" id="g19-tab-media" data-tab="media">' + ic('film') + '<span>Media</span></button>' + '<button type="button" role="tab" id="g19-tab-gen" data-tab="gen" aria-controls="g19-root">' + ic('sparkles') + '<span>Generate</span></button>';
  const root = document.createElement('div');
  root.className = 'g19'; root.id = 'g19-root'; root.setAttribute('role', 'tabpanel'); root.setAttribute('aria-labelledby', 'g19-tab-gen');
  let ta = null, built = false;

  function roving(list, onPick) {
    list.addEventListener('keydown', e => {
      const items = [...list.querySelectorAll('[role=tab]:not(:disabled)')], i = items.indexOf(document.activeElement);
      if (i < 0) return; let j = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % items.length;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + items.length) % items.length;
      if (e.key === 'Home') j = 0; if (e.key === 'End') j = items.length - 1;
      if (j == null) return; e.preventDefault(); items[j].focus(); onPick(items[j]);
    });
  }
  roving(tabs, b => setTab(b.dataset.tab));
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  function setTab(t) {
    G.tab = t === 'gen' ? 'gen' : 'media'; syncTabs();
    if (G.tab === 'gen') { load(); renderAll(); }
  }
  function syncTabs() {
    tabs.dataset.tab = G.tab; modeClass();
    tabs.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.tab === G.tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); });
  }
  // Generate layout: the panel that holds the tabs gets .g19-mode (tabs on top, one scrolling body, Draft / Generate
  // pinned below; see generate-v19.css). Any other panel loses it, also when the editor redraws it as Text, Captions...
  function modeClass() {
    const p = tabs.parentNode, on = G.tab === 'gen';
    document.querySelectorAll('.g19-mode').forEach(n => { if (n !== p || !on) n.classList.remove('g19-mode'); });
    if (on && p?.classList && !p.classList.contains('g19-mode')) { p.scrollTop = 0; p.classList.add('g19-mode'); }
  }
  const watched = new WeakSet(), gone = new MutationObserver(modeClass);
  let bodyTop = 0; // the body's scroll position survives the editor redrawing the panel
  root.addEventListener('scroll', e => { if (e.target?.classList?.contains('g19-body')) bodyTop = e.target.scrollTop; }, true);
  syncTabs();

  // Called by the editor each time it draws the Media library (editor.js, "0.19 Generate").
  let lostFocus = { el: null, at: 0 };
  root.addEventListener('focusout', e => { if (!e.relatedTarget) lostFocus = { el: e.target, at: performance.now(), sel: 'selectionStart' in e.target ? [e.target.selectionStart, e.target.selectionEnd] : null }; });
  function mediaPanel(p) {
    if (!p) return;
    if (p.firstChild !== tabs) p.prepend(tabs);
    if (root.parentNode !== p) p.append(root);
    if (!watched.has(p)) { watched.add(p); gone.observe(p, { childList: true }); }
    syncTabs(); markGenerated(p);
    if (G.tab === 'gen') { load(); if (!built) renderAll(); const b = root.querySelector('.g19-body'); if (b && bodyTop && b.scrollTop !== bodyTop) b.scrollTop = bodyTop; }
    const l = lostFocus; // the redraw moved the panel; put the caret back where it was
    if (l.el && root.contains(l.el) && performance.now() - l.at < 80 && (document.activeElement === document.body || !document.activeElement)) {
      l.el.focus({ preventScroll: true }); if (l.sel) try { l.el.setSelectionRange(...l.sel); } catch { /* not a text field */ }
    }
    icons();
  }
  function markGenerated(p) {
    const ids = new Set(G.jobs.flatMap(j => (j.media || []).map(a => a?.id)));
    p.querySelectorAll('[data-media-preview]').forEach(b => {
      if (!ids.has(b.dataset.mediaPreview)) return; const s = b.closest('article')?.querySelector('strong');
      if (s && !s.querySelector('.g19-ai')) s.insertAdjacentHTML('beforeend', ' <span class="g19-ai">AI</span>');
    });
  }

  function renderAll() {
    syncTabs(); root.dataset.kind = G.kind;
    if (!G.st) { built = false; bodyTop = 0; root.innerHTML = '<div class="g19-body">' + (G.stErr ? '<div class="g19-empty"><div class="g19-err" role="alert">' + esc(G.stErr) + '</div><button type="button" class="g19-btn" data-g="reload">Try again</button></div>' : '<div class="g19-empty g19-sub" role="status">Loading models…</div>') + '</div>'; icons(); return; }
    if (!anyConnected()) { built = false; renderConnect(); return; }
    if (!built || !root.querySelector('.g19-card')) build();
    root.querySelectorAll('.g19-kind [role=tab]').forEach(b => { const on = b.dataset.kind === G.kind; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); });
    const f = form(); if (ta && f) { if (ta.value !== f.prompt) ta.value = f.prompt; ta.placeholder = 'Describe the ' + WORD[G.kind] + '. Type @ to point at a reference.'; mirror(); }
    renderModel(); renderSlots(); renderNotes(); renderSettings(); renderActions(); renderJobs();
  }
  function renderConnect() {
    bodyTop = 0;
    root.innerHTML = '<div class="g19-body"><div class="g19-hello">' + ic('sparkles') + '<div class="g19-h">Make pictures and video here</div><div class="g19-sub">Connect one service to start.</div></div><div class="g19-svcs">'
      + genServices().map(s => '<div class="g19-svc"><span class="g19-tile">' + esc(initial(s.name)) + '</span><div><div class="g19-strong">' + esc(s.name) + '</div><div class="g19-sub">' + esc((s.kinds || []).filter(k => k === 'image' || k === 'video').map(k => k === 'image' ? 'Pictures' : 'video').join(', ')) + '</div></div><button type="button" class="g19-btn primary small" data-g="connect">Connect</button></div>').join('')
      + '</div><button type="button" class="g19-btn" data-g="connect">Open AI and tools</button>' + jobsShell() + '</div>';
    renderJobs(); icons();
  }
  function build() {
    built = true; bodyTop = 0;
    // .g19-body scrolls; .g19-go (Draft / Generate) is the footer under it and never scrolls
    root.innerHTML = '<div class="g19-body"><div class="g19-kind g19-seg" role="tablist" aria-label="What to make"><button type="button" role="tab" data-kind="image">' + ic('image') + '<span>Picture</span></button><button type="button" role="tab" data-kind="video">' + ic('video') + '<span>Video</span></button></div>'
      + '<button type="button" class="g19-model" data-g="model" aria-haspopup="dialog"></button>'
      + '<div class="g19-card"><div class="g19-slots"></div><div class="g19-prompt"><div class="g19-mirror" aria-hidden="true"></div></div><div class="g19-foot"></div></div>'
      + '<div class="g19-notes"></div><div class="g19-bar" role="group" aria-label="Settings"></div><div class="g19-msg" role="status"></div>' + jobsShell() + '</div><div class="g19-go"></div>';
    if (!ta) {
      ta = document.createElement('textarea'); ta.rows = 3; ta.maxLength = 4000; ta.setAttribute('aria-label', 'Prompt'); ta.spellcheck = true;
      ta.setAttribute('role', 'combobox'); ta.setAttribute('aria-autocomplete', 'list'); ta.setAttribute('aria-expanded', 'false');
      ta.addEventListener('input', () => { const f = form(); if (f) f.prompt = ta.value; mirror(); mention(); queueEstimate(); });
      ta.addEventListener('scroll', () => { const m = root.querySelector('.g19-mirror'); if (m) m.scrollTop = ta.scrollTop; });
      ta.addEventListener('keydown', e => { if (mentionKey(e)) return; if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(false); } });
      ta.addEventListener('blur', () => setTimeout(() => { if (!document.activeElement?.closest?.('.g19-at')) closeMention(); }, 0));
    }
    root.querySelector('.g19-prompt').append(ta);
    roving(root.querySelector('.g19-kind'), b => setKind(b.dataset.kind));
    icons();
  }
  const jobsShell = () => '<div class="g19-jobs"></div>';
  function setKind(k) {
    if (k !== 'image' && k !== 'video') return; const f = form(); if (f && ta) f.prompt = ta.value;
    G.kind = k; G.est = null; G.estDraft = null; closePop(); renderAll(); queueEstimate();
  }
  function mirror() {
    const m = root.querySelector('.g19-mirror'); if (!m || !ta) return;
    const have = new Set((form()?.refs || []).map(r => r.label));
    m.innerHTML = esc(ta.value).replace(/@(img|vid|aud)\d+\b/g, t => have.has(t) ? '<mark>' + t + '</mark>' : t) + '\n';
    const body = root.querySelector('.g19-body'), top = body?.scrollTop || 0; // 3 to 7 lines of 20 px, plus padding
    ta.style.height = 'auto'; ta.style.height = Math.min(146, Math.max(64, ta.scrollHeight)) + 'px'; m.style.height = ta.style.height; m.scrollTop = ta.scrollTop;
    if (body && body.scrollTop !== top) body.scrollTop = top;
  }
  function renderModel() {
    const b = root.querySelector('.g19-model'), f = form(), m = model(f?.model); if (!b) return;
    if (!m) { b.innerHTML = '<span class="g19-tile">?</span><span class="g19-name">No ' + WORD[G.kind] + ' models</span>'; b.disabled = true; return; }
    b.disabled = false; b.setAttribute('aria-label', 'Model: ' + m.name + '. Change model');
    b.innerHTML = '<span class="g19-tile">' + esc(initial(m.family)) + '</span><span class="g19-name">' + esc(m.name) + '</span>' + costHTML(price(null, m, f.via)) + ic('chevron-down'); icons();
  }
  function slot(kind, label, ref, off, title) {
    const filled = !!ref;
    return '<span class="g19-slotwrap"><button type="button" class="g19-slot' + (filled ? ' filled' : '') + '" data-g="pick-' + kind + '"' + (off ? ' disabled' : '') + (title ? ' title="' + esc(title) + '"' : '') + ' aria-label="' + esc(label + (filled ? ': ' + (ref.name || 'picture') + '. Change' : '. Choose a picture')) + '">'
      + (filled ? thumb(ref.asset, 'slot') : ic('image')) + '<span>' + esc(label) + '</span></button>'
      + (filled ? '<button type="button" class="g19-x" data-g="clear-' + kind + '" aria-label="Remove ' + esc(label.toLowerCase()) + '">' + ic('x') + '</button>' : '') + '</span>';
  }
  function renderSlots() {
    const box = root.querySelector('.g19-slots'), f = form(), m = model(f?.model); if (!box) return;
    if (!m) { box.innerHTML = ''; return; }
    const lim = m.refs || {}, total = (lim.image || 0) + (lim.video || 0) + (lim.audio || 0), hasRefs = f.refs.length > 0;
    let h = '';
    if (m.start) {
      h += slot('start', G.kind === 'video' ? 'Start' : 'Style', f.start, hasRefs, hasRefs ? 'Start frame is off while references are used.' : '');
      if (m.end) h += '<span class="g19-arrow">' + ic('arrow-right') + '</span>' + slot('end', 'End', f.end, !f.start || hasRefs, !f.start ? 'Choose a start frame first.' : '');
    }
    h += f.refs.map((r, i) => '<span class="g19-chip">' + thumb(r.asset, 'slot') + '<span class="g19-mono">' + esc(r.label) + '</span><button type="button" class="g19-x" data-g="unref" data-i="' + i + '" aria-label="Remove ' + esc(r.label) + '">' + ic('x') + '</button></span>').join('');
    if (total) { const full = f.refs.length >= total, off = !!f.start || full; h += '<button type="button" class="g19-plus" data-g="refs" aria-label="Add reference"' + (off ? ' disabled title="' + esc(f.start ? 'Remove the start frame to use references.' : 'This model takes no more references.') + '"' : '') + '>' + ic('plus') + '</button>'; }
    box.innerHTML = h; box.hidden = !h;
    const foot = root.querySelector('.g19-foot');
    if (foot) {
      const st = E()?.get?.(), line = lineAt(st), look = (lim.image || 0) > 0 && !f.start && (st?.clips || []).some(realClip);
      foot.innerHTML = (line ? '<button type="button" class="g19-btn small" data-g="line">' + ic('captions') + 'Line at playhead</button>' : '') + (look ? '<button type="button" class="g19-btn small" data-g="look">' + ic('palette') + 'Project look</button>' : '');
      foot.hidden = !foot.innerHTML;
    }
    mirror(); icons();
  }
  function lineAt(st) {
    if (!st?.transcript?.length || !window.editModel?.clipAt) return null;
    const at = window.editModel.clipAt(st, st.time || 0); if (!at?.clip || !realClip(at.clip)) return null;
    return st.transcript.find(l => (!l.asset || l.asset === at.clip.asset) && at.t >= l.start && at.t <= l.end) || null;
  }
  function renderNotes() {
    const box = root.querySelector('.g19-notes'), f = form(), m = model(f?.model); if (!box) return;
    const bits = [];
    if (f?.hint) bits.push('<div class="g19-note">' + esc(f.hint) + (f.place ? '<button type="button" class="g19-x" data-g="unplace" aria-label="Do not place it on the timeline">' + ic('x') + '</button>' : '') + '</div>');
    else if (G.kind === 'video' && f?.start) bits.push('<div class="g19-note">Shape follows the start frame.</div>');
    if (f?.refs.length && m?.start) bits.push('<div class="g19-note">Start frame is off while references are used.</div>');
    if (f?.start && f?.end) bits.push('<button type="button" class="g19-btn small" data-g="swap">' + ic('arrow-left-right') + 'Swap start and end</button>');
    box.innerHTML = bits.join(''); box.hidden = !bits.length; icons();
  }
  const SET = { count: ['grid-2x2', 'Count'], resolution: ['monitor', 'Resolution'], duration: ['timer', 'Length'], aspect: ['crop', 'Shape'], sound: ['volume-2', 'Sound'] };
  const setKeys = m => m.kind === 'video' ? ['count', 'resolution', 'duration', 'aspect', ...(m.sound ? ['sound'] : [])] : ['count', 'aspect', 'resolution'];
  const optionsOf = (m, k) => k === 'count' ? m.counts || [] : k === 'resolution' ? m.resolutions || [] : k === 'duration' ? m.durations || [] : k === 'aspect' ? m.aspects || [] : k === 'sound' ? [true, false] : [];
  const labelOf = (k, v) => k === 'count' ? 'x' + v : k === 'duration' ? v + ' s' : k === 'sound' ? (v ? 'On' : 'Off') : String(v);
  function renderSettings() {
    const box = root.querySelector('.g19-bar'), f = form(), m = model(f?.model); if (!box) return;
    if (!m) { box.innerHTML = ''; return; }
    box.innerHTML = setKeys(m).filter(k => optionsOf(m, k).length).map(k => {
      const off = (k === 'aspect' && m.kind === 'video' && !!f.start) || optionsOf(m, k).length < 2, v = f[k];
      const icon = k === 'sound' && !v ? 'volume-x' : SET[k][0];
      return '<button type="button" class="g19-set" data-g="set" data-k="' + k + '" aria-haspopup="menu" aria-label="' + esc(SET[k][1] + ': ' + labelOf(k, v)) + '"' + (off ? ' disabled' : '') + (k === 'aspect' && f.start && m.kind === 'video' ? ' title="Shape follows the start frame."' : '') + '>' + ic(icon) + '<span class="g19-mono">' + esc(labelOf(k, v)) + '</span></button>';
    }).join(''); icons();
  }
  function renderActions() {
    const box = root.querySelector('.g19-go'), f = form(), m = model(f?.model); if (!box) return;
    if (!m) { box.innerHTML = ''; return; }
    if (!isOn(f.via)) { box.innerHTML = '<button type="button" class="g19-btn primary big" data-g="connect">Connect ' + esc(svc(f.via)?.name || 'a service') + '</button>'; return; }
    const p = price(G.est, m, f.via), d = m.draft ? price(G.estDraft, model(m.draft) || m, f.via) : null;
    box.innerHTML = (m.draft ? '<button type="button" class="g19-btn big" data-g="draft" aria-label="Draft' + (d ? ', ' + esc((d.from ? 'from ' : '') + fmt(d.amount, d.unit) + ' ' + unitWord(d.unit)) : '') + '">Draft' + (d ? costHTML(d, false) : '') + '</button>' : '')
      + '<button type="button" class="g19-btn primary big g19-generate' + (G.estBusy ? ' busy' : '') + '" data-g="go" aria-label="Generate' + (p ? ', ' + esc((p.from ? 'from ' : '') + fmt(p.amount, p.unit) + ' ' + unitWord(p.unit)) : '') + '"><span>Generate</span>' + costHTML(p) + '</button>';
    const msg = root.querySelector('.g19-msg'); if (msg) { msg.textContent = G.msg; msg.hidden = !G.msg; }
    icons();
  }

  /* ---------- runs and results ---------- */
  const ACTIVE = ['uploading', 'queued', 'working', 'saving'];
  const jobName = j => { const t = String(j?.prompt || j?.request?.prompt || '').trim().replace(/\s+/g, ' '); return t ? (t.length > 40 ? t.slice(0, 40).replace(/\s\S*$/, '') + '…' : t) : j?.modelName || 'Result'; };
  const jobState = j => j.status === 'uploading' ? 'uploading' : j.status === 'queued' ? 'waiting' : j.status === 'saving' ? 'saving' : j.progress != null ? Math.round(j.progress * 100) + '%' : 'working';
  function mine() { const pid = projectId(); return G.jobs.filter(j => !pid || !j.projectId || j.projectId === pid); }
  function renderJobs() {
    const box = root.querySelector('.g19-jobs'); if (!box) return;
    const list = mine(), active = list.filter(j => ACTIVE.includes(j.status)), bad = list.filter(j => j.status === 'failed' || j.status === 'stopped').slice(0, 3);
    const done = list.filter(j => j.status === 'done').flatMap(j => (j.media || []).filter(a => a?.id).map(a => ({ j, a })));
    let h = '';
    if (active.length) {
      h += '<div class="g19-label">Working</div>' + active.map(j => '<div class="g19-job" data-job="' + esc(j.id) + '"><span class="g19-th job">' + ic(j.kind === 'image' ? 'image' : 'video') + '</span><div class="g19-grow"><div class="g19-strong">' + esc(jobName(j)) + '</div><div class="g19-sub">' + esc(j.modelName || '') + ' · ' + esc(jobState(j)) + '</div>'
        + (j.progress != null ? '<div class="g19-progress" role="progressbar" aria-label="' + esc(jobName(j)) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(j.progress * 100) + '"><i style="width:' + Math.round(j.progress * 100) + '%"></i></div>' : '') + '</div><button type="button" class="g19-btn icon" data-g="stop" aria-label="Stop ' + esc(jobName(j)) + '">' + ic('square') + '</button></div>').join('')
        + '<div class="g19-toggle"><button type="button" class="g19-switch" role="switch" data-g="playhead" aria-checked="' + G.playhead + '" aria-label="Place at playhead when ready"></button><span>Place at playhead when ready</span></div>';
    }
    h += bad.map(j => '<div class="g19-fail" data-job="' + esc(j.id) + '"><div class="g19-fail-h">' + ic(j.status === 'stopped' ? 'square' : 'triangle-alert') + '<span>' + (j.status === 'stopped' ? 'Stopped' : 'Not made') + '</span><span class="g19-grow g19-sub g19-ellipsis">' + esc(jobName(j)) + '</span><button type="button" class="g19-x" data-g="remove" aria-label="Remove from the list">' + ic('x') + '</button></div>'
      + (j.error ? '<div class="g19-sub">' + esc(j.error) + '</div>' : '') + '<div class="g19-row"><button type="button" class="g19-btn small" data-g="retry">' + ic('refresh-cw') + 'Try again</button><button type="button" class="g19-btn small" data-g="edit">Edit prompt</button><button type="button" class="g19-btn small" data-g="other">Try another model</button></div></div>').join('');
    if (done.length) {
      h += '<div class="g19-label">Recent</div><div class="g19-recent">' + done.slice(0, 24).map(({ j, a }) => '<button type="button" class="g19-res' + (G.open === a.id ? ' on' : '') + '" data-g="result" data-job="' + esc(j.id) + '" data-asset="' + esc(a.id) + '" aria-expanded="' + (G.open === a.id) + '" aria-label="' + esc(jobName(j)) + '">' + thumb(a) + (a.kind === 'video' ? '<span class="g19-dur g19-mono">' + time(a.duration) + '</span>' : '') + '</button>').join('') + '</div>';
      const o = done.find(x => x.a.id === G.open); if (o) h += resultCard(o.j, o.a);
    }
    box.innerHTML = h; box.hidden = !h; icons();
  }
  function resultCard(j, a) {
    return '<div class="g19-result" data-job="' + esc(j.id) + '" data-asset="' + esc(a.id) + '">'
      + (a.kind === 'video' && a.url ? '<video class="g19-preview" src="' + esc(a.url) + '" controls preload="metadata" playsinline></video>' : '<span class="g19-preview">' + (thumbURL(a) ? '<img alt="" src="' + esc(thumbURL(a)) + '">' : '') + '</span>')
      + '<div><div class="g19-strong">' + esc(jobName(j)) + '</div><div class="g19-sub">' + esc(j.modelName || '') + ' · saved in project media</div></div>'
      + '<button type="button" class="g19-btn primary big" data-g="add">' + ic('plus') + 'Add at playhead</button>'
      + '<div class="g19-grid2"><button type="button" class="g19-btn small" data-g="replace">Replace clip</button><button type="button" class="g19-btn small" data-g="again">' + ic('refresh-cw') + 'Make again</button>'
      + '<button type="button" class="g19-btn small" data-g="as-start">' + ic('image') + 'Use as start</button>' + (a.kind === 'video' ? '<button type="button" class="g19-btn small" data-g="extend">' + ic('video') + 'Extend</button>' : '')
      + '<button type="button" class="g19-btn small" data-g="remove">' + ic('x') + 'Remove from list</button></div></div>';
  }

  /* ---------- clicks in the panel ---------- */
  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-g],[data-kind]'); if (!b || !root.contains(b) || b.disabled) return;
    if (b.dataset.kind && !b.dataset.g) return setKind(b.dataset.kind);
    const g = b.dataset.g, f = form(), jobId = b.closest('[data-job]')?.dataset.job, job = G.jobs.find(j => j.id === jobId);
    const assetId = b.closest('[data-asset]')?.dataset.asset, asset = job?.media?.find(a => a.id === assetId);
    try {
      if (g === 'reload') { loading = null; G.stErr = ''; renderAll(); return load(); }
      if (g === 'connect') return window.openSettingsV17?.('ai');
      if (g === 'model') return openModels(b);
      if (g === 'pick-start' || g === 'pick-end') return openRefs(g.slice(5), b);
      if (g === 'refs') return openRefs('refs', b);
      if (g === 'clear-start') { f.start = null; f.end = null; return changed(); }
      if (g === 'clear-end') { f.end = null; return changed(); }
      if (g === 'unref') { f.refs.splice(+b.dataset.i, 1); relabel(f); return changed(); }
      if (g === 'swap') { [f.start, f.end] = [f.end, f.start]; return changed(); }
      if (g === 'unplace') { f.place = null; f.hint = ''; return changed(); }
      if (g === 'set') return openSetting(b, b.dataset.k);
      if (g === 'line') { const l = lineAt(E()?.get?.()); if (l?.text) insertText(l.text); return; }
      if (g === 'look') { const r = await playheadFrame(); if (r) { if (!addRef(f, r)) return; changed(); } return; }
      if (g === 'go' || g === 'draft') return go(g === 'draft');
      if (g === 'stop' && job) return gen('cancel', job.id).then(refreshJobs);
      if (g === 'playhead') { G.playhead = !G.playhead; store.set('g19-playhead', G.playhead); return renderJobs(); }
      if (g === 'remove' && job) { if (G.open && job.media?.some(a => a.id === G.open)) G.open = null; await gen('remove', job.id); G.jobs = G.jobs.filter(j => j.id !== job.id); return renderJobs(); }
      if (g === 'retry' && job) { await gen('retry', job.id); return refreshJobs(); }
      if ((g === 'edit' || g === 'other') && job) { await fromRequest(job.request, null, ''); if (g === 'other') openModels(root.querySelector('.g19-model')); else ta?.focus(); return; }
      if (g === 'result') { G.open = G.open === assetId ? null : assetId; renderJobs(); root.querySelector('.g19-result .g19-btn.primary')?.scrollIntoView({ block: 'nearest' }); return; }
      if (!asset) return;
      if (g === 'add') return land([asset], { type: 'at' }, jobName(job));
      if (g === 'replace') {
        const st = E()?.get?.(), c = st?.clips?.[st.selected];
        if (!realClip(c) || st.panel !== 'clip') return notify('Select a clip on the timeline first.');
        return land([asset], { type: 'replace', clipId: c.id }, jobName(job));
      }
      if (g === 'again') return run({ ...job.request }, null).then(refreshJobs);
      if (g === 'as-start' || g === 'extend') {
        const ref = asset.kind === 'video' ? await frameRef(asset.id, Math.max(0, (asset.duration || 0) - 1 / FPS), asset.name) : refOf(asset, 'image');
        const clip = g === 'extend' ? (E()?.get?.()?.clips || []).find(c => c.asset === asset.id && realClip(c)) : null;
        return openGen({ kind: 'video', startRef: ref, place: clip ? { type: 'after', clipId: clip.id } : null, hint: clip ? 'Start is the last frame of ' + (asset.name || 'this video') + '. The result is placed right after it.' : '' });
      }
    } catch (err) { if (!err?.cancelled) say(plain(err)); }
  });
  function say(t) { G.msg = t || ''; const m = root.querySelector('.g19-msg'); if (m) { m.textContent = G.msg; m.hidden = !G.msg; if (t) m.scrollIntoView({ block: 'nearest' }); } if (t) notify(t); }
  function changed() { G.msg = ''; renderSlots(); renderNotes(); renderSettings(); renderModel(); queueEstimate(); }
  function insertText(t) {
    if (!ta) return; const s = ta.selectionStart ?? ta.value.length, e2 = ta.selectionEnd ?? s, pad = s && !/\s$/.test(ta.value.slice(0, s)) ? ' ' : '';
    ta.setRangeText(pad + t, s, e2, 'end'); ta.dispatchEvent(new Event('input')); ta.focus();
  }
  function addRef(f, r) {
    const m = model(f.model), lim = m?.refs?.[r.type] || 0, have = f.refs.filter(x => x.type === r.type).length;
    if (have >= lim) { notify((m?.name || 'This model') + ' takes ' + (lim ? 'up to ' + lim + ' ' : 'no ') + (r.type === 'image' ? 'pictures' : r.type) + ' as references.'); return false; }
    if (f.start) { f.start = null; f.end = null; }
    f.refs.push(r); relabel(f); return true;
  }
  async function playheadFrame() {
    const st = E()?.get?.(), at = st && window.editModel?.clipAt?.(st, st.time || 0);
    if (!at?.clip || !realClip(at.clip)) { notify('Move the playhead over a clip first.'); return null; }
    return frameRef(at.clip.asset, at.t, 'Frame at ' + clock(st.time));
  }
  async function fromRequest(req, place, hint) {
    if (!req) return; await load(); const kind = req.kind === 'image' ? 'image' : 'video', f = form(kind); if (!f) return;
    G.kind = kind; f.model = model(req.model) ? req.model : f.model; f.via = req.via || f.via; f.prompt = String(req.prompt || '');
    for (const k of ['count', 'resolution', 'duration', 'aspect', 'sound']) if (req[k] != null) f[k] = req[k];
    f.start = req.start ? await toRef(req.start).catch(() => null) : null; f.end = req.end ? await toRef(req.end).catch(() => null) : null;
    f.refs = (req.refs || []).map(r => { const a = findAsset(r.source?.media); return { type: r.type, source: r.source, name: a?.name || '', asset: a || { id: r.source?.media } }; });
    f.place = place || null; f.hint = hint || ''; fit(f); showGen();
  }
  function showGen() { G.tab = 'gen'; if (S()?.currentRoute?.() !== 'editor') S()?.route?.('editor'); E()?.open?.('media'); syncTabs(); renderAll(); queueEstimate(); }

  /* ---------- Generate: cost check, then start ---------- */
  async function go(draft) {
    const f = form(), m = model(f?.model); if (!m) return;
    if (ta) f.prompt = ta.value;
    if (!f.prompt.trim() && !f.start) { say('Describe the ' + WORD[f.kind] + ' first.'); ta?.focus(); return; }
    const btn = root.querySelector(draft ? '[data-g=draft]' : '[data-g=go]'); if (btn) btn.disabled = true;
    try {
      say(''); await run(request(f, draft ? { draft: true } : {}), f.place, { fromForm: true });
      f.place = null; f.hint = ''; renderNotes(); refreshJobs();
    } catch (err) { if (!err?.cancelled) say(plain(err)); }
    finally { if (btn?.isConnected) btn.disabled = false; }
  }
  async function run(req, place, opts = {}) {
    await load(); if (!G.st) throw Error(G.stErr || 'Generate is not ready.');
    if (!isOn(req.via)) { window.openSettingsV17?.('ai'); throw Error('Connect ' + (svc(req.via)?.name || 'a service') + ' first.'); }
    let est = await gen('estimate', req);
    if (est?.enough === false) { await notEnough(req, est, opts); throw cancelled(); }
    const ask = G.st.askAbove;
    if (ask == null || est?.amount == null || est.amount > ask) {
      const ok = await confirmSheet(req, est); if (!ok) throw cancelled();
      if (ok === 'draft') req = { ...req, draft: true };
    }
    const pid = projectId(true);
    const r = await gen('start', { ...req, ...(pid ? { projectId: pid } : {}), place: place || null });
    if (r?.jobId) G.jobs.unshift({ id: r.jobId, kind: req.kind, model: req.model, modelName: model(req.model)?.name || '', via: req.via, prompt: req.prompt, status: 'uploading', progress: null, error: null, media: [], request: req, place: place || null, projectId: pid });
    renderJobs(); return r?.jobId;
  }

  /* ---------- layers: popovers and dialogs ---------- */
  function closePop() { const c = G.closePop; G.closePop = null; c?.(false); }
  function layer(cls) { const el = document.createElement('div'); el.className = 'g19-layer ' + cls; app().append(el); return el; }
  function popover(el, anchor, { width, onClose } = {}) {
    closePop();
    const back = document.activeElement, r = anchor.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    if (width) el.style.width = Math.min(width, W - 24) + 'px';
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = width && W - r.right - 12 >= w ? r.right + 12 : r.left, top = width ? r.top : r.bottom + 6;
    left = Math.max(12, Math.min(left, W - w - 12)); if (top + h > H - 12) top = Math.max(12, (width ? H - h - 12 : r.top - h - 6));
    el.style.left = left + 'px'; el.style.top = top + 'px';
    const away = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(false); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); } };
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0); el.addEventListener('keydown', key);
    function close(restore = true) {
      if (!el.isConnected) return; el.remove(); document.removeEventListener('pointerdown', away, true); if (G.closePop === close) G.closePop = null; onClose?.();
      if (restore) (anchor.isConnected ? anchor : back)?.focus?.({ preventScroll: true });
    }
    G.closePop = close; return close;
  }
  function arrows(box, sel) {
    box.addEventListener('keydown', e => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = [...box.querySelectorAll(sel)].filter(n => !n.disabled && n.offsetParent), i = items.indexOf(document.activeElement); if (!items.length) return;
      e.preventDefault(); const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length; items[j].focus();
    });
  }
  function dialog(label, html, onEscape, cls = '') {
    closePop(); const back = document.activeElement, ov = layer('g19-overlay');
    ov.innerHTML = '<section class="g19-dialog ' + cls + '" role="dialog" aria-modal="true" aria-label="' + esc(label) + '">' + html + '</section>';
    const box = ov.firstChild; icons();
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onEscape(); }
      if (e.key === 'Tab') { const f = [...box.querySelectorAll('button,input,select,textarea,video,[tabindex]:not([tabindex="-1"])')].filter(n => !n.disabled && n.offsetParent); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    };
    ov.addEventListener('keydown', key); ov.addEventListener('pointerdown', e => { if (e.target === ov) onEscape(); });
    const close = () => { ov.remove(); if (back?.isConnected) back.focus({ preventScroll: true }); };
    setTimeout(() => (box.querySelector('[autofocus]') || box.querySelector('button.primary') || box.querySelector('button'))?.focus(), 0);
    return { box, close };
  }

  /* ---------- settings menus, each option with its price ---------- */
  function openSetting(btn, key) {
    const f = form(), m = model(f?.model); if (!m) return;
    const opts = optionsOf(m, key), el = layer('g19-menu');
    el.setAttribute('role', 'menu'); el.setAttribute('aria-label', SET[key][1]);
    el.innerHTML = '<div class="g19-menu-h">' + esc(SET[key][1]) + '</div>' + opts.map((v, i) => '<button type="button" role="menuitemradio" aria-checked="' + (f[key] === v) + '" data-i="' + i + '"><span class="g19-mono g19-grow">' + esc(labelOf(key, v)) + '</span><span class="g19-cost-slot g19-sub" data-p="' + i + '">' + ic('coins') + '<span class="g19-mono">…</span></span></button>').join('');
    btn.setAttribute('aria-expanded', 'true');
    const close = popover(el, btn, { onClose: () => btn.setAttribute('aria-expanded', 'false') });
    icons(); arrows(el, '[role=menuitemradio]');
    (el.querySelector('[aria-checked=true]') || el.querySelector('button'))?.focus();
    opts.forEach((v, i) => estimate(request(f, { [key]: v })).then(est => {
      const p = price(est, m, f.via), n = el.querySelector('[data-p="' + i + '"] .g19-mono'); if (n) n.textContent = p ? (p.from ? 'from ' : '') + fmt(p.amount, p.unit) : '';
    }).catch(() => { const n = el.querySelector('[data-p="' + i + '"]'); if (n) n.hidden = true; }));
    el.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; f[key] = opts[+b.dataset.i]; close(true); renderSettings(); queueEstimate(); root.querySelector('[data-g=set][data-k="' + key + '"]')?.focus(); });
  }

  /* ---------- @ to point at a reference ---------- */
  let at = null;
  function mention() {
    const f = form(); if (!ta || !f) return; const before = ta.value.slice(0, ta.selectionStart), m = /(^|\s)@([a-z]*\d*)$/i.exec(before);
    if (!m) return closeMention();
    const word = m[2].toLowerCase(), list = f.refs.filter(r => r.label.slice(1).startsWith(word)).map(r => ({ label: r.label, name: r.name, r }));
    const lim = model(f.model)?.refs || {}, can = (lim.image || 0) + (lim.video || 0) + (lim.audio || 0) > f.refs.length && !f.start;
    if (!list.length && !can) return closeMention();
    if (!at) { at = { el: layer('g19-menu g19-at'), i: 0 }; at.el.id = 'g19-at'; at.el.setAttribute('role', 'listbox'); at.el.setAttribute('aria-label', 'References'); ta.setAttribute('aria-controls', 'g19-at'); }
    at.items = [...list, ...(can ? [{ add: true }] : [])]; at.i = Math.min(at.i, at.items.length - 1); at.word = m[2];
    at.el.innerHTML = at.items.map((x, i) => '<div role="option" id="g19-at-' + i + '" aria-selected="' + (i === at.i) + '" data-i="' + i + '">' + (x.add ? ic('plus') + '<span>Add reference</span>' : thumb(x.r.asset, 'slot') + '<span class="g19-mono">' + esc(x.label) + '</span><span class="g19-sub g19-ellipsis">' + esc(x.name) + '</span>') + '</div>').join('');
    ta.setAttribute('aria-expanded', 'true'); ta.setAttribute('aria-activedescendant', 'g19-at-' + at.i);
    const r = ta.getBoundingClientRect(); at.el.style.left = r.left + 'px'; at.el.style.top = Math.min(innerHeight - at.el.offsetHeight - 12, r.bottom + 4) + 'px'; at.el.style.width = Math.max(200, Math.min(r.width, 280)) + 'px';
    at.el.onpointerdown = e => { e.preventDefault(); const o = e.target.closest('[data-i]'); if (o) { at.i = +o.dataset.i; pickMention(); } };
    icons();
  }
  function closeMention() { if (!at) return; at.el.remove(); at = null; ta?.setAttribute('aria-expanded', 'false'); ta?.removeAttribute('aria-activedescendant'); ta?.removeAttribute('aria-controls'); }
  function mentionKey(e) {
    if (!at) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at.i = (at.i + (e.key === 'ArrowDown' ? 1 : -1) + at.items.length) % at.items.length; mention(); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMention(); return true; }
    return false;
  }
  function pickMention() {
    const x = at?.items[at.i], word = at?.word || ''; closeMention(); if (!x || !ta) return;
    if (x.add) return openRefs('refs', root.querySelector('[data-g=refs]') || ta);
    const end = ta.selectionStart; ta.setRangeText(x.label.slice(1) + ' ', end - word.length, end, 'end'); ta.dispatchEvent(new Event('input')); closeMention(); ta.focus();
  }

  /* ---------- model picker ---------- */
  function openModels(anchor) {
    const f = form(); if (!f || !anchor) return;
    const kind = f.kind, all = models(kind), el = layer('g19-picker');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', kind === 'image' ? 'Picture models' : 'Video models');
    const S2 = { q: '', fam: null, input: null, res: null, svc: null, focus: f.model, via: f.via, open: new Set([model(f.model)?.family]) };
    el.innerHTML = '<div class="g19-pk-list"><label class="g19-search">' + ic('search') + '<input type="search" placeholder="Search models" aria-label="Search models" autocomplete="off" spellcheck="false"></label><div class="g19-filters" role="group" aria-label="Filters"></div><div class="g19-pk-rows"></div></div><div class="g19-pk-detail" aria-live="polite"></div>';
    anchor.setAttribute('aria-expanded', 'true');
    const close = popover(el, anchor, { width: 900, onClose: () => anchor.setAttribute('aria-expanded', 'false') });
    const fams = [...new Set(all.map(m => m.family))], ress = [...new Set(all.flatMap(m => m.resolutions || []))], svcs = [...new Set(all.flatMap(m => m.via || []))];
    const INPUTS = [['start', 'Start frame', m => m.start], ['end', 'End frame', m => m.end], ['image', 'Picture references', m => (m.refs?.image || 0) > 0], ['video', 'Video references', m => (m.refs?.video || 0) > 0], ['audio', 'Audio references', m => (m.refs?.audio || 0) > 0]].filter(([, , t]) => all.some(t));
    const FILTERS = [['fam', 'Family', fams.map(x => [x, x])], ['input', 'Inputs', INPUTS.map(([k, l]) => [k, l])], ['res', 'Resolution', ress.map(x => [x, x])], ['svc', 'Service', svcs.map(x => [x, svc(x)?.name || x])]].filter(([, , o]) => o.length > 1);
    const match = m => {
      const q = S2.q.trim().toLowerCase();
      if (q && ![m.name, m.family, m.maker, ...(m.tags || [])].some(t => String(t || '').toLowerCase().includes(q))) return false;
      if (S2.fam && m.family !== S2.fam) return false;
      if (S2.input && !INPUTS.find(x => x[0] === S2.input)?.[2](m)) return false;
      if (S2.res && !(m.resolutions || []).includes(S2.res)) return false;
      if (S2.svc && !(m.via || []).includes(S2.svc)) return false;
      return true;
    };
    const row = m => { const v = pickVia(m, m.id === f.model ? f.via : null), cur = m.id === f.model, isNew = (m.tags || []).some(t => /^new$/i.test(t));
      return '<button type="button" class="g19-pk-row' + (S2.focus === m.id ? ' focus' : '') + '" data-id="' + esc(m.id) + '"' + (cur ? ' aria-current="true"' : '') + '><span class="g19-grow">' + esc(m.name) + (isNew ? ' <span class="g19-badge">New</span>' : '') + '</span>' + costHTML(price(null, m, v)) + '<span class="g19-check">' + (cur ? ic('check') : '') + '</span></button>'; };
    function drawFilters() {
      el.querySelector('.g19-filters').innerHTML = FILTERS.map(([k, l, o]) => { const v = S2[k], name = v ? o.find(x => x[0] === v)?.[1] : l; return '<button type="button" class="g19-btn small' + (v ? ' on' : '') + '" data-f="' + k + '" aria-haspopup="menu">' + esc(name) + ic('chevron-down') + '</button>'; }).join(''); icons();
    }
    function drawRows() {
      const list = all.filter(match), filtering = !!(S2.q.trim() || S2.fam || S2.input || S2.res || S2.svc);
      let h = '';
      if (!filtering) { const feat = list.filter(m => m.featured); if (feat.length) h += '<div class="g19-label">Featured</div>' + feat.map(row).join('') + '<div class="g19-label">All models</div>'; }
      for (const fam of fams) {
        const ms = list.filter(m => m.family === fam); if (!ms.length) continue; const open = filtering || S2.open.has(fam);
        h += '<button type="button" class="g19-pk-group" data-fam="' + esc(fam) + '" aria-expanded="' + open + '"><span class="g19-tile">' + esc(initial(fam)) + '</span><span class="g19-grow g19-strong">' + esc(fam) + '</span><span class="g19-sub">' + ms.length + ' model' + (ms.length === 1 ? '' : 's') + '</span>' + ic('chevron-down') + '</button>' + (open ? ms.map(row).join('') : '');
      }
      el.querySelector('.g19-pk-rows').innerHTML = h || '<div class="g19-sub g19-pad">No models match.</div>'; icons();
    }
    let rangeSeq = 0;
    function drawDetail() {
      const m = model(S2.focus) || all[0], box = el.querySelector('.g19-pk-detail'); if (!m) { box.innerHTML = ''; return; }
      if (!(m.via || []).includes(S2.via) || !isOn(S2.via)) S2.via = pickVia(m, S2.via);
      const p = price(null, m, S2.via), lim = m.refs || {}, nrefs = (lim.image || 0) + (lim.video || 0) + (lim.audio || 0), res = m.resolutions || [], dur = m.durations || [], cnt = m.counts || [];
      const ins = [nrefs ? 'Up to ' + nrefs + ' reference' + (nrefs === 1 ? '' : 's') : '', m.start && m.end ? 'Start and end frames' : m.start ? (m.kind === 'video' ? 'Start frame' : 'Style picture') : '', lim.video ? 'Video references' : '', lim.audio ? 'Audio references' : '', 'Prompt'].filter(Boolean);
      const outs = [res.length ? (res.length > 1 ? res[0] + ' to ' + res[res.length - 1] : res[0]) : '', dur.length ? (dur.length > 1 ? dur[0] + ' to ' + dur[dur.length - 1] + ' s' : dur[0] + ' s') : '', m.sound ? 'Sound' : '', cnt.length ? (cnt.length > 1 ? cnt[0] + ' to ' + cnt[cnt.length - 1] : cnt[0]) + ' ' + (m.kind === 'image' ? (cnt.length > 1 || cnt[0] > 1 ? 'pictures' : 'picture') : (cnt.length > 1 || cnt[0] > 1 ? 'videos' : 'video')) : '', m.draft ? 'Drafts' : ''].filter(Boolean);
      box.innerHTML = '<div class="g19-row"><span class="g19-tile">' + esc(initial(m.family)) + '</span><span class="g19-strong g19-big">' + esc(m.name) + '</span></div>' + (m.maker ? '<div class="g19-sub">' + esc(m.maker) + '</div>' : '')
        + '<div class="g19-stats"><div class="g19-stat"><div class="g19-sub">Cost</div><div class="g19-range g19-mono">' + (p ? 'from ' + esc(short(p.amount, p.unit)) + ' ' + esc(unitWord(p.unit)) : 'Shown before you run') + '</div></div>' + (m.time ? '<div class="g19-stat"><div class="g19-sub">Time</div><div>' + esc(m.time) + '</div></div>' : '') + '</div>'
        + ((m.tags || []).length ? '<div class="g19-tags">' + m.tags.map(t => '<span class="g19-tag">' + esc(t) + '</span>').join('') + '</div>' : '')
        + '<div class="g19-kv"><div><div class="g19-label">Inputs</div>' + ins.map(x => '<div class="g19-line">' + esc(x) + '</div>').join('') + '</div><div><div class="g19-label">Output</div>' + outs.map(x => '<div class="g19-line">' + esc(x) + '</div>').join('') + '</div></div>'
        + '<div class="g19-grow"></div>'
        + ((m.via || []).length ? '<div class="g19-row"><span class="g19-sub">Runs on</span><div class="g19-seg" role="radiogroup" aria-label="Runs on">' + m.via.map(v => '<button type="button" role="radio" data-via="' + esc(v) + '" aria-checked="' + (v === S2.via) + '" class="' + (v === S2.via ? 'on' : '') + '"' + (isOn(v) ? '' : ' disabled title="Not connected"') + '>' + esc(svc(v)?.name || v) + '</button>').join('') + '</div></div>' : '')
        + '<button type="button" class="g19-btn primary big" data-use="' + esc(m.id) + '"' + (isOn(S2.via) ? '' : ' disabled') + '>Use ' + esc(m.name) + '</button>'
        + (isOn(S2.via) ? '' : '<button type="button" class="g19-btn" data-connect="1">Connect ' + esc(svc(S2.via)?.name || 'a service') + '</button>');
      icons();
      // the top of the range: the model's largest settings
      if (p && isOn(S2.via)) {
        const seq = ++rangeSeq, top = { kind: m.kind, model: m.id, via: S2.via, prompt: f.prompt.trim() || 'A test', count: cnt[cnt.length - 1] ?? 1 };
        if (res.length) top.resolution = res[res.length - 1]; if (m.kind === 'video' && dur.length) top.duration = dur[dur.length - 1]; if (m.kind === 'video' && m.sound) top.sound = true; if ((m.aspects || []).length) top.aspect = m.aspects[0];
        estimate(top).then(est => { if (seq !== rangeSeq || !est || est.amount == null || est.amount <= p.amount) return; const n = box.querySelector('.g19-range'); if (n) n.textContent = short(p.amount, p.unit) + ' to ' + short(est.amount, est.unit || p.unit) + ' ' + unitWord(p.unit); }).catch(() => {});
      }
    }
    const input = el.querySelector('input'); input.addEventListener('input', () => { S2.q = input.value; drawRows(); });
    arrows(el.querySelector('.g19-pk-rows'), '.g19-pk-row,.g19-pk-group');
    el.querySelector('.g19-pk-rows').addEventListener('focusin', e => { const r = e.target.closest('.g19-pk-row'); if (r && S2.focus !== r.dataset.id) { S2.focus = r.dataset.id; el.querySelectorAll('.g19-pk-row').forEach(n => n.classList.toggle('focus', n === r)); drawDetail(); } });
    const use = id => { const m = model(id); if (!m) return; f.model = m.id; f.via = S2.via; fit(f); gen('setDefaults', { [kind]: m.id }).then(st => { if (st) G.st = st; }).catch(() => {}); close(true); renderAll(); queueEstimate(); };
    el.addEventListener('dblclick', e => { const r = e.target.closest('.g19-pk-row'); if (r) use(r.dataset.id); });
    el.addEventListener('keydown', e => { const r = e.target.closest?.('.g19-pk-row'); if (r && e.key === 'Enter') { e.preventDefault(); use(r.dataset.id); } });
    el.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t || t.disabled) return;
      if (t.classList.contains('g19-pk-group')) { const fam = t.dataset.fam; if (S2.open.has(fam)) S2.open.delete(fam); else S2.open.add(fam); drawRows(); el.querySelector('.g19-pk-group[data-fam="' + CSS.escape(fam) + '"]')?.focus(); return; }
      if (t.classList.contains('g19-pk-row')) { S2.focus = t.dataset.id; el.querySelectorAll('.g19-pk-row').forEach(n => n.classList.toggle('focus', n === t)); drawDetail(); return; }
      if (t.dataset.via) { S2.via = t.dataset.via; drawDetail(); return; }
      if (t.dataset.use) return use(t.dataset.use);
      if (t.dataset.connect) { close(false); window.openSettingsV17?.('ai'); return; }
      if (t.dataset.f) return filterMenu(t, t.dataset.f);
    });
    function filterMenu(btn, k) {
      const [, label, opts] = FILTERS.find(x => x[0] === k), m = document.createElement('div');
      m.className = 'g19-menu g19-sub-menu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', label);
      m.innerHTML = [['', 'Any'], ...opts].map(([v, l]) => '<button type="button" role="menuitemradio" aria-checked="' + ((S2[k] || '') === v) + '" data-v="' + esc(v) + '"><span class="g19-grow">' + esc(l) + '</span></button>').join('');
      el.append(m); const r = btn.getBoundingClientRect(), base = el.getBoundingClientRect(); m.style.left = (r.left - base.left) + 'px'; m.style.top = (r.bottom - base.top + 4) + 'px';
      arrows(m, 'button'); (m.querySelector('[aria-checked=true]') || m.querySelector('button')).focus();
      const done = () => { m.remove(); el.removeEventListener('pointerdown', away, true); btn.focus(); };
      const away = e => { if (!m.contains(e.target)) { m.remove(); el.removeEventListener('pointerdown', away, true); } };
      el.addEventListener('pointerdown', away, true);
      m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
      m.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-v]'); if (!b) return; S2[k] = b.dataset.v || null; done(); drawFilters(); drawRows(); el.querySelector('[data-f="' + k + '"]')?.focus(); });
    }
    drawFilters(); drawRows(); drawDetail(); input.focus();
  }

  /* ---------- reference picker ---------- */
  function openRefs(mode, anchor) {
    const f = form(), m = model(f?.model); if (!m) return;
    const single = mode !== 'refs', lim = m.refs || {}, st = E()?.get?.() || { assets: [], clips: [] };
    const okType = t => single ? t === 'image' || t === 'video' : (lim[t] || 0) > 0;
    const kindOf = a => a.kind === 'video' ? 'video' : a.kind === 'audio' ? 'audio' : 'image';
    const project = (st.assets || []).filter(a => !a.speedOf && ['image', 'video', 'audio'].includes(a.kind) && okType(kindOf(a)));
    const genAssets = [...new Map(G.jobs.filter(j => j.status === 'done').flatMap(j => j.media || []).filter(a => a?.id && okType(kindOf(a))).map(a => [a.id, a])).values()];
    const V = { src: 'project', type: 'all', mac: [], picked: single ? [] : f.refs.map(r => ({ ...r })) };
    const title = single ? (mode === 'end' ? 'Choose an end frame' : G.kind === 'video' ? 'Choose a start frame' : 'Choose a style picture') : 'Add references';
    const SRC = [['project', 'film', 'This project', project.length], ['frames', 'crop', 'Timeline frames', ''], ['generated', 'sparkles', 'Generated', genAssets.length], ['mac', 'upload', 'From this Mac', '']];
    const types = [['all', 'All'], ['image', 'Pictures'], ['video', 'Video'], ['audio', 'Audio']].filter(([t]) => t === 'all' || okType(t));
    let resolve; const result = new Promise(r => { resolve = r; });
    const d = dialog(title, '<nav class="g19-rp-src" aria-label="Sources">' + SRC.map(([k, i, l, n]) => '<button type="button" data-src="' + k + '" aria-pressed="' + (k === V.src) + '">' + ic(i) + '<span class="g19-grow">' + l + '</span><span class="g19-mono">' + n + '</span></button>').join('') + '</nav>'
      + '<div class="g19-rp-main"><div class="g19-row"><h2 class="g19-h g19-grow">' + esc(title) + '</h2>' + (types.length > 2 ? '<div class="g19-seg" role="radiogroup" aria-label="Kind">' + types.map(([t, l]) => '<button type="button" role="radio" data-type="' + t + '" aria-checked="' + (t === 'all') + '" class="' + (t === 'all' ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' : '') + '<button type="button" class="g19-btn icon" data-close="1" aria-label="Close">' + ic('x') + '</button></div><div class="g19-rp-body"></div></div>'
      + (single ? '' : '<aside class="g19-rp-tray" aria-label="Chosen references"><div class="g19-counts"></div><div class="g19-tray-list"></div><div class="g19-sub g19-small">Limits shown are for ' + esc(m.name) + '.</div><div class="g19-grow"></div><div class="g19-row"><button type="button" class="g19-btn big g19-grow" data-clear="1">Clear</button><button type="button" class="g19-btn primary big g19-grow" data-add="1"></button></div></aside>'),
    () => finish(null), 'g19-refpicker' + (single ? ' single' : ''));
    const box = d.box;
    function finish(v) { d.close(); resolve(v); }
    const labelOf2 = list => { const n = { image: 0, video: 0, audio: 0 }; return list.map(r => '@' + TAG[r.type] + (++n[r.type])); };
    const pickedIdx = a => V.picked.findIndex(r => r.source?.media === a.id);
    function cell(a) {
      const t = kindOf(a), i = pickedIdx(a), labels = labelOf2(V.picked), full = !single && i < 0 && V.picked.filter(r => r.type === t).length >= (lim[t] || 0);
      return '<button type="button" class="g19-cell" data-a="' + esc(a.id) + '" aria-pressed="' + (i >= 0) + '"' + (full ? ' disabled title="' + esc(m.name + ' takes up to ' + (lim[t] || 0) + '.') + '"' : '') + '>' + thumb(a, 'cell') + (i >= 0 ? '<span class="g19-pick g19-mono">' + labels[i] + '</span>' : '') + (a.kind !== 'image' ? '<span class="g19-dur g19-mono">' + time(a.duration) + '</span>' : '') + '<span class="g19-cell-name">' + esc(a.name || '') + '</span></button>';
    }
    function frames() {
      const at2 = window.editModel?.clipAt?.(st, st.time || 0), real = (st.clips || []).filter(realClip), sel = st.clips?.[st.selected], si = real.indexOf(sel), next = si >= 0 ? real[si + 1] : null, rows = [];
      if (at2?.clip && realClip(at2.clip)) rows.push(['Frame at playhead', clock(st.time), at2.clip.asset, at2.t]);
      if (realClip(sel)) { rows.push(['Last frame of selected clip', sel.name, sel.asset, lastFrame(sel)]); rows.push(['First frame of selected clip', sel.name, sel.asset, sel.start || 0]); }
      if (next) rows.push(['First frame of next clip', next.name, next.asset, next.start || 0]);
      if (!rows.length) return '<div class="g19-sub g19-pad">Add footage to the timeline to use its frames.</div>';
      return '<div class="g19-frames">' + rows.map(([l, s, asset, t], i) => '<div class="g19-frow">' + thumb(findAsset(asset), 'frame') + '<div class="g19-grow"><div class="g19-strong">' + esc(l) + '</div><div class="g19-sub g19-mono">' + esc(s) + '</div></div><button type="button" class="g19-btn small" data-frame="' + i + '" data-asset="' + esc(asset) + '" data-t="' + t + '">Use</button></div>').join('') + '</div>';
    }
    function body() {
      const list = V.src === 'project' ? project : V.src === 'generated' ? genAssets : V.src === 'mac' ? V.mac : [];
      const shown = list.filter(a => V.type === 'all' || kindOf(a) === V.type);
      let h = '';
      if (V.src === 'mac') h += '<button type="button" class="g19-btn" data-mac="1">' + ic('folder-open') + 'Choose files</button>';
      if (V.src !== 'frames') h += shown.length ? '<div class="g19-grid">' + shown.map(cell).join('') + '</div>' : V.src !== 'mac' ? '<div class="g19-sub g19-pad">Nothing here yet.</div>' : '';
      if (V.src === 'frames' || (V.src === 'project' && okType('image'))) h += (V.src === 'project' ? '<div class="g19-label">Frames from the timeline</div>' : '') + frames();
      box.querySelector('.g19-rp-body').innerHTML = h;
      box.querySelectorAll('[data-src]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.src === V.src)));
      tray(); icons();
    }
    function tray() {
      if (single) return; const labels = labelOf2(V.picked);
      box.querySelector('.g19-counts').innerHTML = ['image', 'video', 'audio'].filter(t => lim[t]).map(t => '<span class="g19-tag g19-mono">' + ic(t === 'image' ? 'image' : t === 'video' ? 'video' : 'audio-lines') + V.picked.filter(r => r.type === t).length + '/' + lim[t] + '</span>').join('');
      box.querySelector('.g19-tray-list').innerHTML = V.picked.map((r, i) => '<div class="g19-tray-item">' + thumb(r.asset, 'tray') + '<div class="g19-grow"><div class="g19-mono g19-tagtext">' + labels[i] + '</div><div class="g19-sub g19-ellipsis">' + esc(r.name) + '</div></div><button type="button" class="g19-btn icon" data-unpick="' + i + '" aria-label="Remove ' + labels[i] + '">' + ic('x') + '</button></div>').join('');
      const add = box.querySelector('[data-add]'); add.textContent = V.picked.length ? 'Add ' + V.picked.length : 'Done'; icons();
    }
    function pick(r) {
      if (single) return finish(r);
      const i = V.picked.findIndex(x => x.source?.media === r.source.media);
      if (i >= 0) V.picked.splice(i, 1);
      else if (V.picked.filter(x => x.type === r.type).length >= (lim[r.type] || 0)) return notify(m.name + ' takes up to ' + (lim[r.type] || 0) + ' ' + (r.type === 'image' ? 'pictures' : r.type) + '.');
      else V.picked.push(r);
      body();
    }
    box.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      try {
        if (b.dataset.close) return finish(null);
        if (b.dataset.src) { V.src = b.dataset.src; return body(); }
        if (b.dataset.type) { V.type = b.dataset.type; box.querySelectorAll('[data-type]').forEach(x => { const on = x === b; x.setAttribute('aria-checked', String(on)); x.classList.toggle('on', on); }); return body(); }
        if (b.dataset.a) {
          const a = [...project, ...genAssets, ...V.mac].find(x => x.id === b.dataset.a); if (!a) return;
          if (single && a.kind === 'video') { b.disabled = true; return pick(await frameRef(a.id, 0, a.name)); }
          return pick(refOf(a, single ? 'image' : kindOf(a)));
        }
        if (b.dataset.frame != null) { b.disabled = true; b.textContent = '…'; const r = await frameRef(b.dataset.asset, +b.dataset.t, b.closest('.g19-frow')?.querySelector('.g19-strong')?.textContent); if (single || okType('image')) pick(r); else body(); return; }
        if (b.dataset.mac) { const got = await native.pick(single ? ['image', 'video'] : ['image', 'video', 'audio'].filter(okType)); for (const a of got || []) if (okType(kindOf(a)) && !V.mac.some(x => x.id === a.id)) V.mac.push(a); return body(); }
        if (b.dataset.unpick != null) { V.picked.splice(+b.dataset.unpick, 1); return body(); }
        if (b.dataset.clear) { V.picked = []; return body(); }
        if (b.dataset.add) return finish(V.picked);
      } catch (err) { notify(plain(err)); body(); }
    });
    body();
    result.then(v => {
      if (v == null) return; const f2 = form(); if (f2 !== f) return;
      if (mode === 'start') { f.start = v; f.refs = []; }
      else if (mode === 'end') f.end = v;
      else { f.refs = v; if (v.length) { f.start = null; f.end = null; } }
      relabel(f); changed(); (root.querySelector(mode === 'refs' ? '[data-g=refs]' : '[data-g=pick-' + mode + ']') || ta)?.focus();
    });
    return result;
  }

  /* ---------- confirm, not enough credits ---------- */
  function chipsOf(req) {
    const m = model(req.model), c = [m?.name, req.resolution, req.kind === 'video' && req.duration != null ? req.duration + ' s' : '', req.kind === 'video' && m?.sound ? (req.sound ? 'Sound on' : 'Sound off') : '', req.aspect, 'x' + (req.count || 1), req.draft ? 'Draft' : ''].filter(Boolean);
    return c.map(x => '<span class="g19-tag g19-mono">' + esc(x) + '</span>').join('');
  }
  function inputsOf(req) {
    const f = form(req.kind), a = f?.start?.source === req.start ? f.start?.asset : req.start?.media ? findAsset(req.start.media) : null, z = f?.end?.source === req.end ? f.end?.asset : req.end?.media ? findAsset(req.end.media) : null;
    if (!req.start) return '';
    return thumb(a, 'conf') + '<span class="g19-arrow">' + ic('arrow-right') + '</span>' + (req.end ? thumb(z, 'conf') : '<span class="g19-th conf g19-none">No end</span>');
  }
  function confirmSheet(req, est) {
    return new Promise(resolve => {
      const m = model(req.model), unit = est?.unit || unitOf(req.via), amount = est?.amount, bal = est?.balance ?? svc(req.via)?.balance?.amount ?? null;
      const what = req.kind === 'image' ? (req.count > 1 ? 'these ' + req.count + ' pictures' : 'this picture') : (req.count > 1 ? 'these ' + req.count + ' videos' : 'this video');
      const ask = G.st.askAbove, draftable = !!m?.draft && !req.draft;
      const d = dialog('Generate ' + what + '?', '<div class="g19-row"><h2 class="g19-h g19-grow">Generate ' + esc(what) + '?</h2><button type="button" class="g19-btn icon" data-x="1" aria-label="Close">' + ic('x') + '</button></div>'
        + '<div class="g19-row g19-wrap">' + inputsOf(req) + '<div class="g19-tags g19-grow">' + chipsOf(req) + '</div></div>'
        + '<div class="g19-sum"><div class="g19-row g19-base"><span class="g19-amount g19-mono">' + (amount != null ? (est.exact ? '' : 'from ') + esc(fmt(amount, unit)) : '?') + '</span><span class="g19-sub">' + esc((unitWord(unit) ? unitWord(unit) + ' ' : '') + 'on ' + (svc(req.via)?.name || '')) + '</span></div>'
        + (bal != null && amount != null ? '<div class="g19-meter"><i style="width:' + Math.max(2, Math.min(100, amount / Math.max(bal, 1e-9) * 100)) + '%"></i></div><div class="g19-row g19-between g19-sub"><span>You have <span class="g19-mono">' + esc(fmt(bal, unit)) + '</span></span><span>Left after <span class="g19-mono">' + esc(fmt(Math.max(0, bal - amount), unit)) + '</span></span></div>' : '') + '</div>'
        + (draftable ? '<div class="g19-opt"><div class="g19-grow"><div class="g19-strong">Try a draft first</div><div class="g19-sub">Lower quality, to check the motion</div></div><button type="button" class="g19-btn small" data-draft="1">Draft<span class="g19-draftcost">' + ic('coins') + '<span class="g19-mono">…</span></span></button></div>' : '')
        + '<label class="g19-check-row"><input type="checkbox" data-askon' + (ask != null ? ' checked' : '') + '><span>Only ask above</span><input type="number" class="g19-num g19-mono" min="0" step="1" data-ask value="' + esc(ask ?? Math.ceil(amount || 0)) + '" aria-label="Only ask above this amount"></label>'
        + '<div class="g19-row"><button type="button" class="g19-btn big g19-grow" data-x="1">Cancel</button><button type="button" class="g19-btn primary big g19-grow2" data-ok="1">Generate</button></div>', () => done(false), 'g19-confirm');
      const box = d.box;
      if (draftable) estimate({ ...req, draft: true }).then(e2 => { const n = box.querySelector('.g19-draftcost .g19-mono'); if (n) n.textContent = e2?.amount != null ? fmt(e2.amount, e2.unit || unit) : ''; }).catch(() => { box.querySelector('.g19-draftcost')?.remove(); });
      async function done(v) {
        if (v) {
          const on = box.querySelector('[data-askon]').checked, n = Number(box.querySelector('[data-ask]').value), want = on && Number.isFinite(n) && n >= 0 ? n : null;
          if (want !== ask) gen('setAskAbove', want).then(st => { if (st) G.st = st; }).catch(e => notify(plain(e)));
        }
        d.close(); resolve(v);
      }
      box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x) done(false); if (b.dataset.ok) done(true); if (b.dataset.draft) done('draft'); });
      box.querySelector('[data-ask]').addEventListener('input', () => { box.querySelector('[data-askon]').checked = true; });
    });
  }
  const TOPUP = { magnific: 'https://www.magnific.com', higgsfield: 'https://higgsfield.ai' };
  function notEnough(req, est, opts) {
    return new Promise(resolve => {
      const unit = est.unit || unitOf(req.via), s = svc(req.via), url = s?.topUp || TOPUP[req.via];
      const cheaper = (est.cheaper || []).slice(0, 4), cur = model(req.model);
      const d = dialog('Not enough credits', '<div class="g19-row g19-warn">' + ic('triangle-alert') + '<h2 class="g19-h g19-grow">Not enough credits</h2><button type="button" class="g19-btn icon" data-x="1" aria-label="Close">' + ic('x') + '</button></div>'
        + '<div class="g19-sum g19-row g19-between"><div><div class="g19-sub">This ' + esc(WORD[req.kind]) + '</div><div class="g19-mono g19-mid">' + (est.amount != null ? esc(fmt(est.amount, unit)) : '?') + '</div></div><div class="g19-right"><div class="g19-sub">You have</div><div class="g19-mono g19-mid g19-warn">' + (est.balance != null ? esc(fmt(est.balance, unit)) : '?') + '</div></div></div>'
        + (cheaper.length ? '<div class="g19-label">Cheaper ways</div>' + cheaper.map((c, i) => { const cm = model(c.model); return '<div class="g19-opt"><div class="g19-grow"><div class="g19-strong">' + esc(c.label || cm?.name || '') + '</div>' + (cm && cm.id !== cur?.id && c.label !== cm.name ? '<div class="g19-sub">' + esc(cm.name) + '</div>' : '') + '</div><button type="button" class="g19-btn small" data-c="' + i + '"' + (opts.fromForm ? '' : ' disabled') + ' aria-label="Use ' + esc(c.label || cm?.name || '') + '">' + ic('coins') + '<span class="g19-mono">' + (c.amount != null ? esc(fmt(c.amount, unit)) : '') + '</span></button></div>'; }).join('') : '')
        + '<div class="g19-grow"></div><div class="g19-row"><button type="button" class="g19-btn big g19-grow" data-x="1">Cancel</button>' + (url ? '<button type="button" class="g19-btn primary big g19-grow2" data-top="1">Add credits on ' + esc(s?.name || '') + '</button>' : '') + '</div>', () => done(), 'g19-confirm');
      function done() { d.close(); resolve(); }
      d.box.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b || b.disabled) return;
        if (b.dataset.x) return done();
        if (b.dataset.top) { if (/^https:\/\//.test(url)) native?.openUpdate?.(url); return done(); }
        if (b.dataset.c != null) { applyCheaper(cheaper[+b.dataset.c], req); return done(); }
      });
    });
  }
  // A cheaper way: another model, or a setting named in its label (a resolution, a length, a count).
  function applyCheaper(c, req) {
    const f = form(req.kind); if (!f || !c) return;
    if (c.model && model(c.model) && c.model !== f.model) { f.model = c.model; fit(f); }
    const m = model(f.model), l = String(c.label || '').trim();
    if ((m?.resolutions || []).includes(l)) f.resolution = l;
    let x = /^(\d+(?:\.\d+)?)\s*(s|sec|second|seconds)$/i.exec(l); if (x && (m?.durations || []).includes(+x[1])) f.duration = +x[1];
    x = /^x?(\d+)\s*(pictures?|videos?)?$/i.exec(l); if (x && (m?.counts || []).includes(+x[1]) && !(m?.resolutions || []).includes(l)) f.count = +x[1];
    renderAll(); queueEstimate();
  }

  /* ---------- timeline entries (hooks in editor.js) ---------- */
  function gaps(list) {
    for (const g of list || []) {
      if (!g.el || !g.before || !g.after) continue;
      let b = g.el.querySelector(':scope > .g19-fill');
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.className = 'g19-fill'; b.innerHTML = ic('sparkles') + '<span>Fill gap</span>';
        b.addEventListener('pointerdown', e => e.stopPropagation()); b.addEventListener('mousedown', e => e.stopPropagation()); b.addEventListener('dblclick', e => e.stopPropagation());
        b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); fillGap(b._g19).catch(err => notify(plain(err))); });
        g.el.append(b);
      }
      b._g19 = g; b.setAttribute('aria-label', 'Fill gap between ' + (g.before.name || 'clip') + ' and ' + (g.after.name || 'clip') + ' with AI');
    }
    icons();
  }
  async function fillGap(g) {
    await load(); if (!G.st) return showGen();
    const f = form('video'); if (!f) return showGen();
    if (!ensureModel(f, { start: true, end: true }) && !ensureModel(f, { start: true })) return showGen();
    const [a, z] = await Promise.all([frameRef(g.before.asset, lastFrame(g.before), 'Last frame of ' + g.before.name), model(f.model)?.end ? frameRef(g.after.asset, g.after.start || 0, 'First frame of ' + g.after.name) : null]);
    f.refs = []; f.start = a; f.end = z;
    const m = model(f.model), len = g.gap?.length || 5; if (m?.durations?.length) f.duration = m.durations.reduce((p, d) => Math.abs(d - len) < Math.abs(p - len) ? d : p, m.durations[0]);
    f.place = { type: 'gap', before: g.before.id, after: g.after.id }; f.hint = 'Fills the gap between ' + g.before.name + ' and ' + g.after.name + '.';
    G.kind = 'video'; relabel(f); showGen(); ta?.focus();
  }
  // Entries for a clip's right-click menu: [{label, run}].
  function menuItems(c) {
    if (!c || c.locked) return [];
    const job = G.jobs.find(j => (j.media || []).some(a => a?.id === c.asset)), items = [];
    const wrap = fn => () => fn().catch(err => { if (!err?.cancelled) notify(plain(err)); });
    if (c.kind === 'video') items.push({ label: 'Extend with AI', run: wrap(async () => {
      await load(); const f = form('video'); if (!f) return showGen(); ensureModel(f, { start: true });
      f.refs = []; f.end = null; f.start = await frameRef(c.asset, lastFrame(c), 'Last frame of ' + c.name);
      f.place = { type: 'after', clipId: c.id }; f.hint = 'Start is the last frame of ' + c.name + '. The result is placed right after it.'; G.kind = 'video'; relabel(f); showGen(); ta?.focus();
    }) });
    if (job?.request) items.push({ label: 'Make again with AI', run: wrap(() => fromRequest(job.request, { type: 'replace', clipId: c.id }, 'The result replaces ' + c.name + '.')) });
    items.push({ label: 'Use frame as start', run: wrap(async () => {
      await load(); const f = form('video'); if (!f) return showGen(); ensureModel(f, { start: true });
      const t = c.frame != null ? c.frame : c.start || 0; f.refs = []; f.end = null; f.start = await frameRef(c.asset, t, (c.frame != null ? 'Frame of ' : 'First frame of ') + c.name);
      f.place = null; f.hint = ''; G.kind = 'video'; relabel(f); showGen(); ta?.focus();
    }) });
    items.push({ label: 'Use clip as reference', run: wrap(async () => {
      await load(); const kind = G.kind === 'image' && c.kind === 'image' ? 'image' : 'video', f = form(kind); if (!f) return showGen();
      const type = c.kind === 'video' ? 'video' : 'image'; if (!ensureModel(f, { refs: type })) return showGen();
      const a = findAsset(c.asset) || { id: c.asset, kind: c.kind, name: c.name };
      if (!f.refs.some(r => r.source?.media === c.asset)) addRef(f, { ...refOf(a, type), name: c.name });
      G.kind = kind; showGen(); ta?.focus();
    }) });
    return items;
  }

  /* ---------- for other parts of the app ---------- */
  async function openGen(opts = {}) {
    await load(); const kind = opts.kind === 'image' ? 'image' : 'video'; G.kind = kind; const f = form(kind);
    if (!f) return showGen();
    if (typeof opts.prompt === 'string') f.prompt = opts.prompt.slice(0, 4000);
    const start = opts.startRef || (opts.start ? await toRef(opts.start).catch(e => { notify(plain(e)); return null; }) : null);
    if (start) { ensureModel(f, { start: true }); f.refs = []; f.end = null; f.start = start; }
    if ('place' in opts) f.place = opts.place || null;
    f.hint = opts.hint || '';
    relabel(f); showGen(); ta?.focus();
  }
  async function startPublic(req = {}) {
    await load(); if (!G.st) throw Error(G.stErr || 'Generate is not ready.');
    const kind = req.kind === 'image' ? 'image' : 'video', m = model(req.model) || model(G.st.defaults?.[kind]) || models(kind)[0];
    if (!m) throw Error('No ' + WORD[kind] + ' models are available.');
    const f = { kind, model: m.id, via: req.via, prompt: String(req.prompt || ''), count: req.count, resolution: req.resolution, duration: req.duration, aspect: req.aspect, sound: req.sound, start: null, end: null, refs: [], place: null };
    fit(f);
    const r = request(f, { draft: !!req.draft });
    if (req.start) r.start = typeof req.start === 'string' ? { media: req.start } : req.start;
    if (req.start && req.end) r.end = typeof req.end === 'string' ? { media: req.end } : req.end;
    if (req.start && kind === 'video') delete r.aspect;
    if (Array.isArray(req.refs) && req.refs.length) r.refs = req.refs;
    return run(r, req.place || null);
  }
  window.generateV19 = { open: opts => openGen(opts).catch(e => notify(plain(e))), start: startPublic, mediaPanel, gaps, menuItems };
})();
