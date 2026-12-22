/* 0.17 (plan section 7): Feedback on every project. A large review window around the editor's own player: comments
   pinned to a moment or a range, markers on a comment timeline, drawing on the frame (box, arrow, pen), and Re-edit,
   which sends the open comments to the connected AI. It changes the same project in one pass (a snapshot is kept
   first and one Undo reverts the pass) and answers each comment. Without an AI the button says where to connect one. */
(() => {
  'use strict';
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const native = window.native, E = () => window.visorEditor, W = () => window.nativeShell?.workspace;
  const clock = s => { s = Math.max(0, +s || 0); return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
  const now = () => +(q('#ed-scrub')?.value || 0), total = () => +(q('#ed-scrub')?.max || 0);

  // ---------------------------------------------------------------- is an AI connected?
  let ai = { api: false, assistant: false, name: '', apps: [] };
  async function checkAi() {
    try { const s = await native.aiState(); const sv = (s.services || []).find(x => x.id === s.provider); ai.api = !!(sv && sv.saved && sv.model); ai.name = sv?.company || sv?.name || ''; } catch { ai.api = false; }
    try { const c = await native.connectorState(); ai.assistant = !!(c.enabled && c.running && (c.recent || []).length); ai.on = !!c.enabled; } catch { ai.assistant = false; ai.on = false; }
    try { ai.apps = await native.handoffApps?.() || []; } catch { ai.apps = []; }
    try { ai.local = await native.localAi?.('available') ? await native.localAi('status') : null; } catch { ai.local = null; }
    if (box) paint();
    paintButton();
    checkLinks();
  }
  /* 0.21: an assistant app only gets the comments if its connector entry points at this copy of the app. After the app
     or its folder moves, the entry is stale and the request lands in a chat that has no Video Catter tools. */
  const LINKS = { claude: ['claude', 'claude-code'], antigravity: ['antigravity'], codex: ['codex'] };
  async function checkLinks() {
    try { const t = await native.connectorTargets?.() || []; ai.links = Object.fromEntries(t.map(x => [x.id, x.state])); } catch { ai.links = null; }
    if (box && q('#v17-fb-send .v17-fb-send')) chooser();
  }
  const linkOf = app => { if (!ai.links) return 'unknown'; const st = (LINKS[app] || []).map(id => ai.links[id]).filter(Boolean); if (!st.length) return 'unknown'; if (st.includes('connected')) return 'connected'; return st.find(x => x !== 'not found') || 'not set up'; };
  const LINK_WORDS = { 'app moved': 'still points at an older copy of Video Catter', 'other copy': 'is connected to another copy of Video Catter', 'old name': 'has the connector under its old name', 'old address': 'has an old address for Video Catter', 'not set up': 'is not connected to Video Catter yet' };
  const connected = () => ways().length > 0 || ai.assistant || (ai.on && ai.apps.length > 0);
  /* 0.21: the ways one press of Re-edit reaches an AI with nothing to paste. An assistant that is waiting in its chat
     (wait_for_feedback) made the video, so it comes first; then the person's own key; then their own Claude Code (Dev build). */
  let waiting = null, queued = null; // {project, at}: the last time an assistant asked; the comments sent to it
  const activeId = () => W()?.active?.() || null, isWaiting = () => !!waiting && waiting.project === activeId() && Date.now() - waiting.at < 60000;
  const ways = () => [...(isWaiting() ? [{ id: 'wait', name: 'your waiting assistant' }] : []), ...(ai.api ? [{ id: 'api', name: ai.name || 'your AI key' }] : []), ...(ai.local?.cli && ai.local.signedIn ? [{ id: 'local', name: 'Claude Code' }] : [])];
  const way = () => { const w = ways(), pick = localStorage.getItem('vv-fb-way'); return w.find(x => x.id === 'wait') || w.find(x => x.id === pick) || w[0] || null; };
  /* 0.19: the button is "Review with AI" and sits in the timeline toolbar, where the editing happens. It always opens
     the review window (watching and commenting need no AI); only Re-edit asks for one. */
  function paintButton() {
    const row = q('#vv-editor #v8-timeline-view') || q('#vv-editor .ed-header .ed-row'); if (!row) return;
    let b = q('#v17-fb-btn');
    if (!b) { b = document.createElement('button'); b.id = 'v17-fb-btn'; b.type = 'button'; b.className = 'v17-fb-btn'; b.innerHTML = ic('message-square-text') + '<span>Ask AI</span>'; row.prepend(b); icons(); b.onclick = () => open(); }
    b.title = connected() ? 'Watch the video, leave comments on any moment and let the AI re-edit' : 'Watch the video and leave comments. Connect an AI in Settings to have it re-edit.';
  }
  function needAi() {
    const m = document.createElement('div'); m.className = 'v17-fb-need'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Connect an AI');
    m.innerHTML = '<p>Re-edit needs an AI to apply your comments. Connect one with your own key, or connect your assistant app.</p><div class="v-row"><button type="button" class="v-button primary" data-a="go">Open AI and tools</button><button type="button" class="v-button quiet" data-a="x">Not now</button></div>';
    m.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'go') window.openSettingsV17?.('ai'); if (a) m.remove(); };
    (q('#visor-app') || document.body).append(m); m.querySelector('button').focus();
  }
  new MutationObserver(() => { if ((q('#vv-editor #v8-timeline-view') || q('#vv-editor .ed-header .ed-row')) && !q('#v17-fb-btn')) { paintButton(); checkAi(); } }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('focus', () => { if (q('#v17-fb-btn')) checkAi(); });

  // ---------------------------------------------------------------- the review window
  let sent = null; // the hand-off in progress: {app, name, total}
  let box = null, moved = [], draw = { on: false, tool: 'box', svg: null }, pending = null, editing = null, range = null, timer = null, busy = false;
  const list = () => (E().get().feedback || []).slice().sort((a, b) => a.t - b.t);
  const save = fb => E().patch({ feedback: fb });
  function open() {
    if (box) return; E().pause(); shapeNote = ''; boxProject = (W()?.list?.() || []).find(x => x.active)?.id || null;
    /* 0.21: if another project becomes the open one while this panel is up, show that project's comments (never a stale list) */
    clearInterval(boxWatch); boxWatch = setInterval(() => { if (!box) return clearInterval(boxWatch); const now = (W()?.list?.() || []).find(x => x.active)?.id || null; if (now && boxProject && now !== boxProject && !running) { busy = false; close(); open(); } }, 1200);
    box = document.createElement('div'); box.id = 'v17-fb'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Feedback');
    box.innerHTML = '<header class="v17-fb-head"><h2>' + ic('message-square-text') + ' Ask AI</h2><span class="v-muted" id="v17-fb-name"></span><span class="v-grow"></span><button type="button" class="v-button quiet" data-fb="memory">' + ic('brain') + ' Editing memory</button><button type="button" class="v-button quiet" data-fb="close" aria-label="Close feedback">' + ic('x') + ' Close</button></header>'
      + '<div class="v17-fb-body"><section class="v17-fb-stage"><div class="v17-fb-player" id="v17-fb-player"></div><div class="v17-fb-strip" id="v17-fb-strip" aria-label="Comments on the timeline"><div class="v17-fb-track"></div><i class="v17-fb-head-line"></i></div></section>'
      + '<aside class="v17-fb-side"><div class="v17-fb-new"><div class="v-row"><span class="v17-fb-time" id="v17-fb-time">0:00.0</span><button type="button" class="v-button quiet" data-fb="range" aria-pressed="false" title="Mark where the comment ends">' + ic('arrow-right-to-line') + ' To here</button><button type="button" class="v-button quiet" data-fb="draw" aria-pressed="false">' + ic('pen-line') + ' Draw</button></div>'
      + '<div class="v17-fb-tools" hidden><button type="button" class="v-button quiet" data-tool="box">Box</button><button type="button" class="v-button quiet" data-tool="arrow">Arrow</button><button type="button" class="v-button quiet" data-tool="pen">Pen</button><button type="button" class="v-button quiet" data-fb="clear">Clear</button></div>'
      + '<textarea class="v-input" id="v17-fb-text" rows="3" maxlength="1000" placeholder="Pause where it should change, then say what to do"></textarea><div class="v-row"><button type="button" class="v-button" data-fb="add">' + ic('plus') + ' Add comment</button><button type="button" class="v-button quiet" data-fb="cancel-edit" hidden>Cancel</button></div></div>'
      + '<ol class="v17-fb-list" id="v17-fb-list"></ol><div class="v17-fb-foot"><div id="v21-fb-check"></div><div id="v17-fb-send"></div><p class="v-small v-muted" id="v17-fb-status" role="status"></p><div id="v21-fb-way"></div><div class="v21-fb-go"><button type="button" class="v-button primary" data-fb="reedit">' + ic('wand-sparkles') + ' Re-edit</button><button type="button" class="v-button quiet" data-fb="stop" hidden>Stop</button></div></div></aside></div>';
    // the editor's own player stays where it is; the editor switches to a review layout around it
    const ed = q('#vv-editor'); ed.append(box); ed.classList.add('v17-review');
    const canvas = q('#ed-canvas');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.id = 'v17-fb-draw'; svg.setAttribute('class', 'v17-fb-draw'); svg.setAttribute('preserveAspectRatio', 'none'); canvas?.append(svg); draw.svg = svg; wireDraw();
    try { const p = (W()?.list?.() || []).find(x => x.active); q('#v17-fb-name').textContent = p?.name || ''; /* 0.20 (phase 3): the conversation this project came from, one click away */ const c = p && window.chatV18?.forProject?.(p.id); if (c) { const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'v-button quiet'; bt.dataset.fb = 'chat'; bt.dataset.chat = c.id; bt.innerHTML = ic('messages-square') + ' Its conversation'; q('.v17-fb-head [data-fb=memory]')?.before(bt); icons(); } } catch { }
    window.dispatchEvent(new Event('resize')); icons(); paint();
    timer = setInterval(tick, 120); document.addEventListener('keydown', keys, true);
    q('#v17-fb-text').focus();
  }
  function close() {
    if (!box) return; clearInterval(timer); document.removeEventListener('keydown', keys, true);
    draw.svg?.remove(); q('#vv-editor')?.classList.remove('v17-review'); box.remove(); box = null; draw = { on: false, tool: 'box', svg: null }; pending = editing = range = null;
    window.dispatchEvent(new Event('resize'));
  }
  function keys(e) {
    if (!box) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.target.closest?.('textarea,input,select')) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); const again = e.target.closest('[data-again]'); if (again) act('again-go', again.querySelector('[data-fb=again-go]')); else act('add'); } return; }
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); q('#ed-play')?.click(); }
    if (e.key === 'Enter') { e.preventDefault(); E().pause(); q('#v17-fb-text').focus(); }
  }
  /* 0.19: the strip under the player is dragged like a timeline */
  let scrub = false;
  function scrubTo(e) { const s = q('#v17-fb-strip'), T = total(); if (!s || !T) return; const r = s.getBoundingClientRect(); E().jump(Math.max(0, Math.min(T - 0.01, T * (e.clientX - r.left) / Math.max(1, r.width)))); tick(); }
  document.addEventListener('pointerdown', e => { const s = e.target.closest?.('#v17-fb-strip'); if (!s || !box || e.button || e.target.closest('.v17-fb-mark')) return; e.preventDefault(); scrub = true; try { s.setPointerCapture(e.pointerId); } catch { } E().pause(); scrubTo(e); });
  document.addEventListener('pointermove', e => { if (scrub && box) scrubTo(e); });
  const scrubEnd = () => { scrub = false; }; document.addEventListener('pointerup', scrubEnd); document.addEventListener('pointercancel', scrubEnd);
  function tick() {
    const t = now(), T = total(); const el = q('#v17-fb-time'); if (el && !editing) el.textContent = clock(range != null ? range : t) + (range != null ? ' to ' + clock(t) : '');
    const line = q('.v17-fb-head-line'); if (line && T) line.style.left = (100 * t / T) + '%';
    qa('.v17-fb-list li').forEach(li => li.classList.toggle('now', Math.abs(+li.dataset.t - t) < .25));
    // a comment's drawing shows while the player sits on its moment
    if (!draw.on && draw.svg) { const hit = list().find(c => c.drawing && Math.abs(c.t - t) < .05); const want = hit ? hit.id : ''; if (draw.svg.dataset.shown !== want) { draw.svg.dataset.shown = want; draw.svg.innerHTML = hit ? hit.drawing : ''; size(); } }
  }
  function paint() {
    const fb = list(), T = total() || 1;
    q('#v17-fb-strip .v17-fb-track').innerHTML = fb.map(c => '<button type="button" class="v17-fb-mark ' + c.status + '" style="left:' + (100 * c.t / T) + '%' + (c.end != null ? ';width:' + Math.max(.6, 100 * (c.end - c.t) / T) + '%' : '') + '" data-fb="seek" data-t="' + c.t + '" title="' + esc(clock(c.t) + ' ' + c.text) + '" aria-label="Comment at ' + clock(c.t) + '"></button>').join('');
    const typed = q('[data-again] textarea')?.value; // a half-written "what is still off" survives a repaint
    q('#v17-fb-list').innerHTML = fb.length ? fb.map(card).join('') : '<li class="v17-fb-empty">No comments yet. Play the video, pause where something should change and write it here.</li>';
    if (typed && q('[data-again] textarea')) q('[data-again] textarea').value = typed;
    for (const id of picked) if (!fb.some(c => c.id === id && c.status === 'open')) picked.delete(id);
    /* 0.21: what the final check did after the last AI pass, and what it left for a person to look at */
    { const k = q('#v21-fb-check'), c = lastCheck && lastCheck.project === (W()?.list?.() || []).find(x => x.active)?.id ? lastCheck : null;
      if (k) k.innerHTML = !c ? '' : '<details class="v21-check' + (c.left.length ? ' has-left' : '') + '"' + (c.left.length || c.hooks?.options?.length ? ' open' : '') + '><summary>' + ic(c.left.length ? 'list-checks' : 'badge-check') + '<b>Final check</b><span>' + esc(c.summary) + '</span></summary>'
        + ([...c.prepared, ...c.fixed].length ? '<ul class="v21-check-done">' + [...c.prepared, ...c.fixed].map(t => '<li>' + ic('check') + esc(t) + '</li>').join('') + '</ul>' : '')
        + (c.left.length ? '<ul class="v21-check-left">' + c.left.map(p => '<li>' + (p.at != null ? '<button type="button" class="v-link" data-fb="seek" data-t="' + (+p.at || 0) + '">' + clock(+p.at || 0) + '</button> ' : '') + esc(p.problem) + '</li>').join('') + '</ul>' : '')
        + (c.hooks?.options?.length ? '<div class="v21-hooks"><span class="v-small v-muted">Opening line</span>' + [c.hooks.now, ...c.hooks.options].filter((t, i, l) => t && l.indexOf(t) === i).map(t => '<button type="button" class="j-chip v21-hook' + (t === c.hooks.now ? ' on' : '') + '" data-fb="hook" data-text="' + esc(t) + '" aria-pressed="' + (t === c.hooks.now) + '">' + esc(t) + '</button>').join('') + '</div>' : '') + '</details>';
      /* 0.21: the same film in other shapes, as copies */
      if (k && (W()?.list?.() || []).some(x => x.active)) k.innerHTML += '<div class="v21-shapes"><span class="v-small v-muted">Also make</span>' + ['9:16', '1:1', '4:5', '16:9'].map(sh => '<button type="button" class="j-chip" data-fb="shape" data-shape="' + sh + '"' + (shaping ? ' disabled' : '') + '>' + sh + '</button>').join('') + (shapeNote ? '<span class="v-small v-muted" role="status">' + esc(shapeNote) + '</span>' : '') + '</div>'; }
    const open = fb.filter(c => c.status === 'open').length, n = picked.size || open, b = box.querySelector('[data-fb=reedit]'), w = ways(), cur = way();
    b.disabled = !open || busy; b.innerHTML = ic('wand-sparkles') + (busy ? ' Re-editing' : ' Re-edit' + (open ? ' ' + n + (picked.size ? ' selected' : ' comment' + (n > 1 ? 's' : '')) : ''));
    box.querySelector('[data-fb=stop]').hidden = !(busy && running && running.way !== 'wait');
    const fresh = fb.filter(c => c.status === 'answered' && c.change).length;
    q('#v21-fb-way').innerHTML = (fresh > 1 && !busy ? '<button type="button" class="v-button quiet" data-fb="keep-all">' + ic('check-check') + ' Keep all ' + fresh + ' changes</button>' : '')
      + (open && cur && !busy ? (w.length > 1 && cur.id !== 'wait' ? '<label>With <select class="v-input" id="v21-fb-pick" aria-label="Which AI re-edits">' + w.map(x => '<option value="' + x.id + '"' + (x.id === cur.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>' : '<span class="v-small v-muted">With ' + esc(cur.name) + '</span>') : '');
    if (!busy) loadPairs();
    if (sent && !open) { sent = null; if (!busy) { sendBox(''); status('Every comment is answered. Keep or undo each change.'); } }
    icons();
  }
  const STATE = c => c.undone ? 'Undone' : c.status === 'done' ? (c.kept ? 'Kept' : 'Done') : c.status === 'answered' ? (c.change ? 'Changed' : 'Answered') : busy && running?.ids.includes(c.id) ? (running.now === c.id ? 'Working' : 'Waiting') : 'Open';
  const btn = (a, icon, label) => '<button type="button" class="v-button quiet" data-fb="' + a + '">' + ic(icon) + ' ' + label + '</button>';
  function card(c) {
    const isOpen = c.status === 'open', fresh = c.status === 'answered' && c.change, p = pairs.get(pairKey(c));
    return '<li class="' + c.status + (STATE(c) === 'Working' ? ' working' : '') + '" data-t="' + (+c.t || 0) + '" data-id="' + esc(c.id) + '"><div class="v-row">' + (isOpen && !busy ? '<input type="checkbox" data-pick aria-label="Select this comment"' + (picked.has(c.id) ? ' checked' : '') + '>' : '')
      + '<button type="button" class="v17-fb-time" data-fb="seek" data-t="' + (+c.t || 0) + '">' + clock(c.t) + (c.end != null ? ' to ' + clock(c.end) : '') + '</button>' + (c.drawing ? ic('pen-line') : '') + '<span class="v-grow"></span><span class="v17-fb-state">' + STATE(c) + '</span>' + (busy && running?.ids.includes(c.id) ? '' : '<button type="button" class="v-button quiet v21-fb-del" data-fb="del" aria-label="Delete comment" title="Delete comment">' + ic('trash-2') + '</button>') + '</div><p>' + esc(c.text) + '</p>'
      + (c.reply ? '<p class="v17-fb-reply">' + ic('sparkles') + ' ' + esc(c.reply) + '</p>' : '')
      + (fresh && p && p !== 'none' ? '<button type="button" class="v21-fb-pair" data-fb="seek" data-t="' + (+c.t || 0) + '" aria-label="Before and after, go to this moment">' + (p === 'loading' ? '<span>Drawing before and after…</span>' : '<figure><img src="' + p.before + '" alt="Before"><figcaption>Before</figcaption></figure><figure><img src="' + p.after + '" alt="After"><figcaption>After</figcaption></figure>') + '</button>' : '')
      + (again === c.id ? '<div data-again><textarea class="v-input" rows="2" maxlength="500" placeholder="What is still off?"></textarea><div class="v-row">' + btn('again-go', 'wand-sparkles', 'Re-edit this') + btn('again-x', 'x', 'Cancel') + '</div></div>'
        : busy && running?.ids.includes(c.id) ? '' : '<div class="v-row v17-fb-acts">' + (fresh ? btn('keep', 'check', 'Keep') + btn('undo', 'undo-2', 'Undo') + btn('again', 'refresh-cw', 'Try again') : '<button type="button" class="v-button quiet" data-fb="edit">Edit</button><button type="button" class="v-button quiet" data-fb="toggle">' + (isOpen ? 'Mark done' : 'Reopen') + '</button>') + '</div>') + '</li>';
  }
  function status(t, live) { const s = q('#v17-fb-status'); if (s) { s.textContent = t; s.classList.toggle('v17-fb-live', !!live); } }
  function sendBox(html) { const s = q('#v17-fb-send'); if (s) { s.innerHTML = html; icons(); } }

  // drawing on the frame, in a 1000-wide box over the picture
  const size = () => { const svg = draw.svg; if (!svg) return { r: { left: 0, top: 0, width: 1 }, k: 1 }; const r = svg.getBoundingClientRect(); svg.setAttribute('viewBox', '0 0 1000 ' + Math.round(1000 * (r.height || 1) / (r.width || 1))); return { r, k: 1000 / (r.width || 1) }; };
  function wireDraw() {
    const svg = draw.svg; let start = null, shape = null;
    svg.onpointerdown = e => { if (!draw.on) return; e.preventDefault(); e.stopPropagation(); const { r, k } = size(); start = [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; svg.setPointerCapture(e.pointerId);
      shape = document.createElementNS('http://www.w3.org/2000/svg', draw.tool === 'box' ? 'rect' : 'path'); for (const [a, v] of [['fill', 'none'], ['stroke', '#F72F8E'], ['stroke-width', '6'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) shape.setAttribute(a, v); if (draw.tool === 'pen') shape.setAttribute('d', 'M' + start.map(Math.round).join(' ')); svg.append(shape); };
    svg.onpointermove = e => { if (!start || !shape) return; const { r, k } = size(), p = [(e.clientX - r.left) * k, (e.clientY - r.top) * k].map(Math.round);
      if (draw.tool === 'box') { shape.setAttribute('x', Math.min(start[0], p[0])); shape.setAttribute('y', Math.min(start[1], p[1])); shape.setAttribute('width', Math.abs(p[0] - start[0])); shape.setAttribute('height', Math.abs(p[1] - start[1])); }
      else if (draw.tool === 'arrow') { const a = Math.atan2(p[1] - start[1], p[0] - start[0]), h = 26, l = [p[0] - h * Math.cos(a - .45), p[1] - h * Math.sin(a - .45)], rr = [p[0] - h * Math.cos(a + .45), p[1] - h * Math.sin(a + .45)]; shape.setAttribute('d', 'M' + start.map(Math.round).join(' ') + ' L' + p.join(' ') + ' M' + l.map(Math.round).join(' ') + ' L' + p.join(' ') + ' L' + rr.map(Math.round).join(' ')); }
      else shape.setAttribute('d', shape.getAttribute('d') + ' L' + p.join(' ')); };
    svg.onpointerup = () => { start = null; shape = null; pending = svg.innerHTML || null; };
  }

  async function act(a, b) {
    const fb = list();
    if (a === 'close') return close();
    if (a === 'memory') return window.memoryV19?.open();
    if (a === 'chat') { const id = b.dataset.chat; close(); window.nativeShell.route('chat'); setTimeout(() => window.chatV18?.openChat?.(id), 50); return; }
    if (a === 'send') return send(b.dataset.app);
    if (a === 'send-x') { sendBox(''); return; }
    if (a === 'fix') return fix(b.dataset.app);
    if (a === 'choose') { choosing = true; return chooser(); }
    if (a === 'hook' && lastCheck?.hooks) { const t = b.dataset.text; try { await native.hookSwapV21(lastCheck.project, lastCheck.hooks.id, t); lastCheck.hooks.now = t; } catch (e) { status(String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); } return paint(); }
    if (a === 'shape') { const id = (W()?.list?.() || []).find(x => x.active)?.id; if (!id || shaping) return; shaping = true; shapeNote = 'Making the ' + b.dataset.shape + ' copy…'; paint();
      try { const r = await native.versionsV21(id, [b.dataset.shape]); shapeNote = r.made?.length ? '"' + r.made[0].name + '" is in your projects.' + (r.made[0].whole_picture ? ' The whole picture is kept, with bars at the sides.' : '') : 'This film already has that shape.'; } catch (e) { shapeNote = String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); } shaping = false; return paint(); }
    if (a === 'stop') { if (running) running.stopped = true; status('Stopping…'); await native.reEditCancel(); return; }
    if (a === 'key') return window.openSettingsV17?.('ai');
    if (a === 'signin') { await native.localAi('signIn'); sendBox('<div class="v17-fb-steps">The sign-in command is copied and Terminal is open.<ol><li>Paste it, press Enter and finish in the browser.</li><li>Come back and press Re-edit.</li></ol></div>'); status(''); return; }
    if (a === 'keep-all') { save(fb.map(c => c.status === 'answered' && c.change ? keep(c) : c)); status('Changes kept.'); return paint(); }
    if (a === 'seek') { E().pause(); E().jump(+b.dataset.t); return; }
    if (a === 'range') { range = range == null ? now() : null; b.setAttribute('aria-pressed', String(range != null)); return; }
    if (a === 'draw') { draw.on = !draw.on; E().pause(); b.setAttribute('aria-pressed', String(draw.on)); box.querySelector('.v17-fb-tools').hidden = !draw.on; draw.svg.classList.toggle('on', draw.on); if (draw.on) { draw.svg.dataset.shown = 'drawing'; draw.svg.innerHTML = pending || ''; size(); } paintTools(); return; }
    if (a === 'clear') { draw.svg.innerHTML = ''; pending = null; return; }
    if (a === 'add') {
      const text = q('#v17-fb-text').value.trim(); if (!text) { q('#v17-fb-text').focus(); return; }
      const t = range != null ? Math.min(range, now()) : now(), end = range != null ? Math.max(range, now()) : null;
      let next;
      if (editing) next = fb.map(c => c.id === editing ? { ...c, text, ...(pending ? { drawing: pending } : {}) } : c);
      else next = [...fb, { id: 'f' + crypto.randomUUID().slice(0, 8), t: Math.round(t * 100) / 100, ...(end != null && end - t > .05 ? { end: Math.round(end * 100) / 100 } : {}), text, ...(pending ? { drawing: pending } : {}), status: 'open', created: Date.now() }];
      save(next); remember(next.find(c => editing ? c.id === editing : c === next[next.length - 1]));
      q('#v17-fb-text').value = ''; pending = null; editing = null; range = null; draw.on = false; draw.svg.classList.remove('on'); draw.svg.innerHTML = ''; draw.svg.dataset.shown = '';
      box.querySelector('.v17-fb-tools').hidden = true; qa('#v17-fb [aria-pressed]').forEach(x => x.setAttribute('aria-pressed', 'false')); box.querySelector('[data-fb=cancel-edit]').hidden = true; return paint();
    }
    const id = b?.closest('li')?.dataset.id;
    if (a === 'keep') { const c = fb.find(x => x.id === id), own = c.change?.with || c.id; save(fb.map(x => x.id === own || x.change?.with === own ? keep(x) : x)); return paint(); }
    if (a === 'undo') { undoChange(id, b.dataset.all === '1'); return; }
    if (a === 'undo-all') { undoChange(b.dataset.id, true); return; }
    if (a === 'send-none') { sendBox(''); status(''); return; }
    if (a === 'again') { again = id; paint(); q('[data-again] textarea')?.focus(); return; }
    if (a === 'again-x') { again = null; return paint(); }
    if (a === 'again-go') return tryAgain(id, q('[data-again] textarea').value.trim());
    if (a === 'edit') { const c = fb.find(x => x.id === id); editing = id; q('#v17-fb-text').value = c.text; E().jump(c.t); q('#v17-fb-time').textContent = 'Editing ' + clock(c.t); box.querySelector('[data-fb=cancel-edit]').hidden = false; q('#v17-fb-text').focus(); return; }
    if (a === 'cancel-edit') { editing = null; q('#v17-fb-text').value = ''; b.hidden = true; return; }
    if (a === 'toggle') { save(fb.map(c => c.id === id ? c.status === 'open' ? { ...c, status: 'done' } : (({ reply, undone, kept, change, ...x }) => ({ ...x, status: 'open' }))(c) : c)); return paint(); }
    if (a === 'del') { const gone = fb.find(c => c.id === id); save(fb.filter(c => c.id !== id)); if (gone) remember(gone, true); return paint(); }
    if (a === 'reedit') return reedit();
  }
  function paintTools() { qa('.v17-fb-tools [data-tool]').forEach(x => { x.classList.toggle('active', x.dataset.tool === draw.tool); x.onclick = () => { draw.tool = x.dataset.tool; paintTools(); }; }); }
  document.addEventListener('change', e => { if (!box) return; if (e.target.id === 'v21-fb-pick') { localStorage.setItem('vv-fb-way', e.target.value); paint(); } if (e.target.matches?.('#v17-fb [data-pick]')) { const id = e.target.closest('li').dataset.id; if (e.target.checked) picked.add(id); else picked.delete(id); paint(); } });
  document.addEventListener('click', e => { if (!box) return; const b = e.target.closest('#v17-fb [data-fb]'); if (!b) return; e.preventDefault(); act(b.dataset.fb, b).catch(err => status(plain(err))); });

  async function reedit(only) {
    const p = (W()?.list?.() || []).find(x => x.active); if (!p) return status('Open the project first.');
    /* 0.21: the panel was opened on another project (the project changed underneath it): show this project's comments instead of acting on stale ones */
    if (boxProject && boxProject !== p.id && !running) { busy = false; close(); open(); return status('This is now ' + (p.name || 'another project') + '. Press Re-edit again.'); }
    if (busy) return;
    const want = only || (picked.size ? [...picked] : null), open = list().filter(c => c.status === 'open' && (!want || want.includes(c.id))); if (!open.length) return;
    if (!way()) await checkAi(); // a sign-in or key finished a moment ago
    const w = way(); if (!w && !connected() && !ai.local?.cli) return needAi();
    const ids = open.map(c => c.id);
    if (!w) {
      // no direct way: the assistant app route opens the app with the request copied, and the answers arrive here
      const last = localStorage.getItem('vv-fb-app'), apps = ai.apps || []; running = { ids, way: 'app' };
      if (!choosing && last && apps.some(x => x.id === last) && linkOf(last) === 'connected') return send(last);
      choosing = false; chooser(); status('Choose how to send these comments.'); return;
    }
    E().pause(); sendBox(''); again = null; picked.clear();
    running = { ids, way: w.id, now: ids[0], answered: 0 }; W().saveSnapshot(p.id, 'Before Re-edit ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), E().get());
    startPass(p.id, ids); busy = true; paint(); status('Sent to ' + w.name, true);
    if (w.id === 'wait') {
      queued = { project: p.id, at: Date.now() }; const mine = running; clearTimeout(waitTimer);
      waitTimer = setTimeout(() => { if (running !== mine || mine.seen) return; queued = null; waiting = null; busy = false; running = null; if (box) { paint(); status('Your assistant stopped waiting. Press Re-edit to send the comments another way.'); } }, 70000);
      return;
    }
    const mine = running;
    try {
      /* 0.21: a first cut the chat asked for brings its kind of video and whether the basics run (chat-v18 goEdit); the kind stays with the project for later passes */
      let first = null, made = null; try { made = JSON.parse(localStorage.getItem('vc-made-' + p.id) || 'null'); } catch { }
      if (made && !made.cut && open.some(c => /^Make the first cut/.test(c.text || ''))) first = { kind: made.kind, basics: made.basics !== false };
      const r = await native.reEdit({ engine: w.id, projectId: p.id, comments: open.map(({ id, t, end, text, drawing }) => ({ id, t, end, text, drawing: !!drawing })), duration: total(), kind: made?.kind || '', ...(first ? { first } : {}) });
      if (first) try { localStorage.setItem('vc-made-' + p.id, JSON.stringify({ ...made, cut: true })); } catch { }
      lastCheck = r.checked ? { project: p.id, ...r.checked, prepared: r.prepared || [] } : null;
      const left = fbOf(p.id).filter(c => ids.includes(c.id) && c.status === 'open').length;
      status((mine.answered ? mine.answered + ' of ' + ids.length + ' answered.' + (left ? ' The rest stay open.' : ' Keep or undo each change.') : (r.summary || 'Nothing was changed.')) + (r.checked ? ' Final check: ' + r.checked.summary + '.' : ''));
    } catch (e) { if (/not signed in/.test(plain(e))) { ai.local = { ...ai.local, signedIn: false }; chooser(); } status(mine.stopped ? 'Stopped. Finished changes are kept.' : plain(e)); }
    finally { if (running === mine) { busy = false; running = null; endPass(); } if (box) paint(); }
  }

  // ---------------------------------------------------------------- 0.21: what each comment changed
  const R = window.reviewModelV21, clone = v => JSON.parse(JSON.stringify(v));
  let running = null, again = null, pass = null, lastCheck = null, shaping = false, shapeNote = '', boxProject = null, boxWatch = null; const picked = new Set(), pairs = new Map();
  const C0 = () => window.cmdV17, stateOf = id => C0().stateOf(C0().project(id)), fbOf = id => stateOf(id).feedback || [];
  const pairKey = c => c.id + ':' + (c.change?.n || c.change?.with || ''), keep = ({ change, ...c }) => ({ ...c, status: 'done', kept: true });
  /* While an assistant works through comments, pass holds the project as it was after the last answer. The difference
     to the next answer is that comment's change. What the person edits by hand in between is moved into the base. */
  function startPass(project, ids) { const s = clone(stateOf(project)); pass = { project, ids: ids || null, base: s, last: s, at: Date.now(), group: null }; }
  function endPass() { pass = null; }
  function byHand(now) { const d = R.diff(pass.last, now); if (!R.empty(d)) { pass.base = R.revert(pass.base, R.flip(d)).state; pass.last = now; } }
  if (window.visorCommands && R) {
    const run = window.visorCommands.run;
    window.visorCommands.run = async (name, args = {}) => {
      const mine = pass && args.project_id === pass.project && name[0] !== '_' && !/^(get|list|find|check)_/.test(name) ? pass : null;
      if (!mine) return run(name, args);
      try { if (!mine.open) byHand(clone(stateOf(mine.project))); } catch { }
      mine.open = (mine.open || 0) + 1;
      try { return await run(name, args); } finally { mine.open--; try { mine.last = clone(stateOf(mine.project)); mine.at = Date.now(); } catch { } }
    };
  }
  function undoChange(id, all) {
    const p = activeId(), r = R.undo(E().get(), id, all);
    if (r.needs) { sendBox('<div class="v17-fb-fix"><p>' + (r.needs.length > 1 ? r.needs.length + ' later changes build' : 'A later change builds') + ' on this one.</p><div class="v-row"><button type="button" class="v-button" data-fb="undo-all" data-id="' + esc(id) + '">Undo them together</button><button type="button" class="v-button quiet" data-fb="send-none">Leave it</button></div></div>'); return false; }
    sendBox('');
    if (r.missing) { status('There is no change to undo.'); return false; }
    if (r.conflicts) { status('This part was edited after the change, so it was left as it is.'); return false; }
    try { const s = window.draftModelV13.check(r.state) || r.state; s.feedback = s.feedback.map(c => r.ids.includes(c.id) ? (({ change, ...x }) => ({ ...x, status: 'done', undone: true }))(c) : c); W().update(p, s, 'Review change undone'); }
    catch (e) { status(plain(e)); return false; }
    status(r.ids.length > 1 ? r.ids.length + ' comments undone.' : 'Change undone.'); paint(); return true;
  }
  async function tryAgain(id, note) {
    const c = list().find(x => x.id === id); if (!c) return; again = null;
    const shared = list().filter(x => x.id !== id && (x.change?.with === (c.change?.with || c.id) || x.id === c.change?.with)).length;
    const undone = !shared && undoChange(id); // a change shared with another comment stays, and is worked on from there
    if (!undone) sendBox('');
    save(list().map(x => x.id === id ? (({ change, undone: u, kept, reply, ...y }) => ({ ...y, status: 'open', tries: [...(y.tries || []), { did: reply || '', wrong: note, kept: !undone }].slice(-3) }))(x) : x));
    paint(); return reedit([id]);
  }
  // before and after are drawn one at a time, once the pass is over, and kept while the app is open
  let drawing = false;
  async function loadPairs() {
    if (drawing) return; drawing = true;
    try {
      for (;;) {
        const c = box && !busy && list().find(x => x.status === 'answered' && x.change && !pairs.has(pairKey(x))); if (!c) break;
        const k = pairKey(c), p = activeId(); pairs.set(k, 'loading'); paintSoon();
        try { pairs.set(k, await native.wish('review', 'pair', p, c.id) || 'none'); } catch { pairs.set(k, 'none'); }
        paintSoon();
      }
    } finally { drawing = false; }
  }
  const paintSoon = () => setTimeout(() => { if (box) paint(); }, 0);
  let choosing = false, waitTimer = null;
  function chooser() {
    const apps = ai.apps || [];
    const good = x => ['connected', 'unknown'].includes(linkOf(x.id)), any = apps.some(good);
    const rows = apps.map(x => good(x) ? '<button type="button" class="v-button" data-fb="send" data-app="' + esc(x.id) + '">' + ic('external-link') + ' ' + esc(x.name) + '</button>'
      : any ? '<button type="button" class="v-button quiet" data-fb="fix" data-app="' + esc(x.id) + '" title="' + esc(x.name + ' ' + (LINK_WORDS[linkOf(x.id)] || 'is not connected to Video Catter')) + '">' + ic('wrench') + ' Fix ' + esc(x.name) + '</button>'
        : '<div class="v17-fb-fix"><p>' + ic('triangle-alert') + ' ' + esc(x.name) + ' ' + (LINK_WORDS[linkOf(x.id)] || 'is not connected to Video Catter') + ', so it cannot read these comments.</p><button type="button" class="v-button" data-fb="fix" data-app="' + esc(x.id) + '">' + ic('wrench') + ' Fix ' + esc(x.name) + '</button></div>').join('');
    sendBox('<div class="v17-fb-steps v21-fb-direct"><b>One press, nothing to paste</b><div class="v17-fb-send">' + (ai.local?.cli && !ai.local.signedIn ? '<button type="button" class="v-button" data-fb="signin">' + ic('log-in') + ' Sign in to Claude Code</button>' : '') + '<button type="button" class="v-button" data-fb="key">' + ic('key-round') + ' Add an AI key</button></div></div>'
      + '<div class="v17-fb-steps v21-fb-direct"><b>Or paste it once in your assistant</b><div class="v17-fb-send">' + rows + '<button type="button" class="v-button quiet" data-fb="send" data-app="">' + ic('copy') + ' Copy only</button></div></div>');
    const ready = apps.filter(x => { const st = linkOf(x.id); return st === 'connected' || st === 'unknown'; }).length;
    status(ready ? 'Where should the comments go?' : apps.length ? 'No assistant app can read Video Catter yet. Fix one, or copy the request.' : 'Copy the request and paste it in your assistant app.');
  }
  async function fix(app) {
    status('Connecting…', true); let restart = '';
    for (const id of LINKS[app] || []) { const st = ai.links?.[id]; if (!st || st === 'connected' || st === 'not found') continue; try { const r = await native.connectorInstall(id); restart = restart || r?.restart || ''; } catch (e) { status(plain(e)); return; } }
    await checkLinks(); const name = (ai.apps || []).find(x => x.id === app)?.name || 'The app';
    if (linkOf(app) === 'connected') { sendBox('<div class="v17-fb-steps">' + esc(name) + ' is connected again.<ol><li>' + esc(restart || 'Quit it completely and open it again.') + '</li><li>Then send the comments.</li></ol></div><div class="v17-fb-send"><button type="button" class="v-button" data-fb="send" data-app="' + esc(app) + '">' + ic('external-link') + ' Send to ' + esc(name) + '</button></div>'); status('Restart ' + name + ' once, then send.'); }
    else { chooser(); status('That did not work. Settings > AI and tools shows the manual steps.'); }
  }
  const commentLines = open => open.map((c, i) => (i + 1) + '. [' + c.id + '] at ' + clock(c.t) + (c.end != null ? ' to ' + clock(c.end) : '') + ' (' + c.t + ' s)' + (c.drawing ? ', with a drawing (get_feedback says what it marks)' : '') + ': ' + c.text.replace(/\s+/g, ' ')).join('\n');
  const requestText = p => 'In Video Catter, re-edit my project "' + p.name + '" (' + p.id + ') from my Review comments. First call get_editing_memory. Then read the comments with get_feedback, apply them to the same project one at a time, look at the result with get_frames, and answer each with reply_to_feedback before starting the next. When all are answered, call wait_for_feedback so I can send more. Save anything I will want in later videos too with add_lesson.\n\nMy comments (times on the edited timeline):\n' + commentLines(chosen()) + '\n\nIf you have no Video Catter tools in this chat, say so instead of guessing: the connector needs Fix in Video Catter > Settings > AI and tools, then a restart of this app.';
  const chosen = () => list().filter(c => c.status === 'open' && (!running?.ids || running.ids.includes(c.id)));
  async function send(app) {
    const p = (W()?.list?.() || []).find(x => x.active); if (!p) return status('Open the project first.');
    const open = chosen(), text = requestText(p), name = (ai.apps || []).find(x => x.id === app)?.name || '';
    try { W().saveSnapshot(p.id, 'Before assistant re-edit ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), E().get()); } catch { }
    startPass(p.id, open.map(c => c.id)); await native.handoff(app || 'copy', text);
    sent = { app, name, total: open.length, project: p.id }; if (app) localStorage.setItem('vv-fb-app', app);
    const paste = navigator.platform.startsWith('Mac') ? '<kbd>Cmd</kbd> <kbd>V</kbd>' : '<kbd>Ctrl</kbd> <kbd>V</kbd>';
    sendBox('<div class="v17-fb-steps">' + (name ? esc(name) + ' is open and the request is copied.' : 'The request is copied.') + '<ol><li>' + (name ? 'In a ' + esc(name) + ' chat' : 'In your assistant app') + ', press ' + paste + ' and Enter.</li><li>Come back here. Each answer appears under its comment.</li></ol></div><div class="v17-fb-send"><button type="button" class="v-button quiet" data-fb="choose">' + ic('arrow-left-right') + ' Another app</button></div>');
    status('Waiting for your assistant', true);
    clearTimeout(waitTimer); const mine = sent;
    waitTimer = setTimeout(() => { if (!box || sent !== mine || mine.seen) return; status('Nothing has arrived yet. Paste the request in ' + (name || 'your assistant') + ' and press Enter. If it answers that it has no Video Catter tools, press Another app and use Fix.', true); }, 60000);
  }
  // the memory keeps every comment until it has become a lesson or is set aside
  function remember(c, removed) { try { const p = (W()?.list?.() || []).find(x => x.active); if (c && p) native.editingMemory?.('feedback', { project_id: p.id, project: p.name, comment_id: c.id, text: c.text, at: c.t, removed: !!removed }); } catch { } }
  const STEP = [[/^(get_frame|get_source|check_|grade|mix_)/, 'Looking at the result'], [/^(get|list|find|search)_/, 'Reading the project'], [/caption/, 'Changing captions'], [/audio|music|sound|voice|mix/, 'Changing sound'], [/title|text|element|icon/, 'Changing text'], [/clip|range|timeline|split|pause|cut|reorder/, 'Changing clips'], [/transition|effect|mask|keyframe|overlay/, 'Changing effects']];
  /* 0.21: the stages around the AI: basics first, the final check and a repair round after */
  const STAGE = { basics: 'Basics: pauses, colour, voice', edit: 'Editing', check: 'Final check', repair: 'Fixing what the check found', sound: 'Sound effects', watch: 'Looking at the cut' };
  native?.onReEditStep?.(s => { if (box && s.stage && STAGE[s.stage]) return status(STAGE[s.stage], true); if (box && s.tool && s.tool !== 'reply_to_feedback') status((STEP.find(([re]) => re.test(s.tool)) || [0, 'Working'])[1], true); });

  // ---------------------------------------------------------------- the assistant app's tools
  const C = window.cmdV17;
  if (C) {
    /* 0.21: a comment says what it points at: the drawing's place, the texts under it, the texts on screen and the clip */
    const context = async (s, c) => {
      const sp = Number(s.speed) || 1, at = [c.t, ...(c.end != null ? [c.end] : [])].map(t => t * sp), texts = [];
      for (const e of (s.elements || []).filter(e => at.some(t => e.start <= t + .05 && e.end >= t - .05)).slice(0, 12)) { let fit = null; try { fit = await C.textBox(s, e); } catch { } texts.push({ id: e.id, text: [e.kicker, e.text, e.subtitle].filter(Boolean).join(' / ').slice(0, 120) || String(e.kind || ''), x: e.x, y: e.y, start: Math.round(e.start / sp * 100) / 100, end: Math.round(e.end / sp * 100) / 100, box: fit?.box || null }); }
      let from = 0, clip = null; for (const x of (s.clips || []).filter(x => x.asset !== 'blank')) { const len = x.end - x.start; if (c.t * sp < from + len + .001) { clip = { clip_id: x.id, name: x.name }; break; } from += len; }
      const marks = R.marks(c.drawing, s.ratio).map(m => { const on = R.under(m, texts); return { ...m, ...(on.length ? { marks: on } : {}) }; });
      const layers = (s.overlays || []).filter(o => at.some(t => o.start <= t && o.end >= t)).slice(0, 6).map(o => ({ layer_id: o.id, name: o.name }));
      return { ...(marks.length ? { marks } : {}), ...(texts.length ? { on_screen: texts.map(({ id, text, box, x, y, start, end }) => ({ element_id: id, text, start, end, ...(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {}), ...(box ? { box } : {}) })) } : {}), ...(layers.length ? { layers } : {}), ...(clip ? { clip } : {}) };
    };
    C.commands.get_feedback = async a => { const p = C.project(a.project_id), s = C.stateOf(p), only = !a.include_closed && pass?.project === p.id ? pass.ids : null, fb = (s.feedback || []).filter(c => a.include_closed || c.status === 'open' && (!only || only.includes(c.id))).slice(0, 60), out = [];
      for (const c of fb) { const last = (c.tries || []).slice(-1)[0]; out.push({ comment_id: c.id, at: c.t, ...(c.end != null ? { until: c.end } : {}), text: c.text, status: c.status, has_drawing: !!c.drawing, ...(c.status === 'open' ? await context(s, c) : {}), ...(last ? { earlier_try: { you_did: last.did, still_wrong: last.wrong || 'The person was not happy with it.', state: last.kept ? 'that change is still in the project' : 'that change was undone' } } : {}), ...(c.reply ? { reply: c.reply } : {}) }); }
      return { comments: out, note: out.length ? 'Times are seconds on the edited timeline, places are percent of the frame. "This" in a comment means what marks points at. Work on one comment at a time: change the project, look with get_frames, answer with reply_to_feedback, then start the next. A comment that says something this person will want in later videos too is also saved with add_lesson, so they do not have to say it again.' : 'No open comments.' }; };
    C.commands._review_take = a => { C.project(a.project_id); const was = isWaiting(); waiting = { project: a.project_id, at: Date.now() }; if (queued?.project === a.project_id) { queued = null; return { ready: true }; } if (box && !was && !busy) paint(); return { ready: false }; };
    C.commands._review_pair = a => { const s = stateOf(a.project_id), r = R.undo(s, a.comment_id, true), c = (s.feedback || []).find(x => x.id === a.comment_id); if (!r.state || !c) return null;
      const D = window.draftModelV13, clean = x => ({ ...x, feedback: [] }), at = Math.max(0, Math.min(c.t, D.duration(s) - .05, D.duration(r.state) - .05)); return { before: clean(r.state), after: clean(s), at, speed: Number(s.speed) || 1 }; };
    const s0 = a => a.project_id;
    C.commands.reply_to_feedback = a => C.edit(a.project_id, 'Feedback answered', s => { const c = (s.feedback || []).find(x => x.id === a.comment_id); if (!c) window.draftModelV13.fail(`There is no comment "${a.comment_id}". get_feedback lists them.`); c.reply = String(a.reply || '').slice(0, 400); c.status = a.done === false ? 'open' : 'answered'; delete c.undone; delete c.kept; const mine = pass?.project === s0(a) ? pass : null; if (mine) { if (mine.patch) { c.change = { patch: mine.patch, n: Date.now() }; mine.group = c.id; } else if (mine.group && mine.group !== c.id && c.status === 'answered') c.change = { with: mine.group }; } return { comment_id: c.id, status: c.status }; });
  }
  if (C) {
    const read = C.commands.get_feedback, answer = C.commands.reply_to_feedback;
    C.commands.get_feedback = async a => {
      const r = await read(a), n = (r.comments || []).filter(c => c.status === 'open').length;
      if (!a.include_closed && n && (pass?.project !== a.project_id || !busy && Date.now() - pass.at > 600000)) startPass(a.project_id, null); // an assistant that came on its own
      if (running) running.seen = true;
      if (box && a.project_id === activeId() && n) { if (!busy) sendBox(''); status((running?.way === 'api' || running?.way === 'local' ? 'Reading ' : 'Your assistant is reading ') + n + ' comment' + (n === 1 ? '' : 's'), true); sent = sent || { total: n }; sent.seen = true; clearTimeout(waitTimer); }
      return r;
    };
    C.commands.reply_to_feedback = a => {
      const mine = pass?.project === a.project_id ? pass : null;
      if (mine) { const now = clone(stateOf(a.project_id)), d = R.diff(mine.base, now); mine.patch = R.empty(d) ? null : d; }
      const r = answer(a);
      if (mine) { if (mine.patch) mine.base = clone(stateOf(a.project_id)); mine.patch = null; }
      if (running?.ids.includes(a.comment_id)) { running.answered = (running.answered || 0) + (a.done === false ? 0 : 1); running.did = [...(running.did || []), a.comment_id]; running.now = running.ids.find(x => !running.did.includes(x)) || null;
        if (running.way === 'wait' && !running.now) { const k = running.answered, t = running.ids.length; busy = false; running = null; endPass(); setTimeout(() => { if (box) { paint(); status(k + ' of ' + t + ' answered. Keep or undo each change.'); } }, 60); } }
      if (box) setTimeout(() => { if (!box) return; paint(); if (running && running.now) status('Answered ' + running.did.length + ' of ' + running.ids.length, true); }, 60);
      return r;
    };
  }
  /* 0.20 (phase 3): a note added for the person (the conversation's first-cut instructions), at t over the whole film or a range */
  function addNote(text, t = 0, end = null) { const fb = E().get().feedback || [], s = String(text || '').trim().slice(0, 1000); if (!s) return null; const c = { id: 'f' + crypto.randomUUID().slice(0, 8), t: Math.round((+t || 0) * 100) / 100, ...(end != null && end - t > .05 ? { end: Math.round(end * 100) / 100 } : {}), text: s, status: 'open', created: Date.now() }; save([...fb, c]); return c.id; }
  window.feedbackV17 = { open, close, checkAi, ways, addNote };
})();
