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
    if (box) paint();
    paintButton();
  }
  const connected = () => ai.api || ai.assistant || (ai.on && ai.apps.length > 0);
  /* 0.19: the button is "Review with AI" and sits in the timeline toolbar, where the editing happens. It always opens
     the review window (watching and commenting need no AI); only Re-edit asks for one. */
  function paintButton() {
    const row = q('#vv-editor #v8-timeline-view') || q('#vv-editor .ed-header .ed-row'); if (!row) return;
    let b = q('#v17-fb-btn');
    if (!b) { b = document.createElement('button'); b.id = 'v17-fb-btn'; b.type = 'button'; b.className = 'v17-fb-btn'; b.innerHTML = ic('message-square-text') + '<span>Review with AI</span>'; row.prepend(b); icons(); b.onclick = () => open(); }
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
    if (box) return; E().pause();
    box = document.createElement('div'); box.id = 'v17-fb'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Feedback');
    box.innerHTML = '<header class="v17-fb-head"><h2>' + ic('message-square-text') + ' Review with AI</h2><span class="v-muted" id="v17-fb-name"></span><span class="v-grow"></span><button type="button" class="v-button quiet" data-fb="memory">' + ic('brain') + ' Editing memory</button><button type="button" class="v-button quiet" data-fb="close" aria-label="Close feedback">' + ic('x') + ' Close</button></header>'
      + '<div class="v17-fb-body"><section class="v17-fb-stage"><div class="v17-fb-player" id="v17-fb-player"></div><div class="v17-fb-strip" id="v17-fb-strip" aria-label="Comments on the timeline"><div class="v17-fb-track"></div><i class="v17-fb-head-line"></i></div></section>'
      + '<aside class="v17-fb-side"><div class="v17-fb-new"><div class="v-row"><span class="v17-fb-time" id="v17-fb-time">0:00.0</span><button type="button" class="v-button quiet" data-fb="range" aria-pressed="false" title="Mark where the comment ends">' + ic('arrow-right-to-line') + ' To here</button><button type="button" class="v-button quiet" data-fb="draw" aria-pressed="false">' + ic('pen-line') + ' Draw</button></div>'
      + '<div class="v17-fb-tools" hidden><button type="button" class="v-button quiet" data-tool="box">Box</button><button type="button" class="v-button quiet" data-tool="arrow">Arrow</button><button type="button" class="v-button quiet" data-tool="pen">Pen</button><button type="button" class="v-button quiet" data-fb="clear">Clear</button></div>'
      + '<textarea class="v-input" id="v17-fb-text" rows="3" maxlength="1000" placeholder="Pause, then write what should change here"></textarea><div class="v-row"><button type="button" class="v-button" data-fb="add">' + ic('plus') + ' Add comment</button><button type="button" class="v-button quiet" data-fb="cancel-edit" hidden>Cancel</button></div></div>'
      + '<ol class="v17-fb-list" id="v17-fb-list"></ol><div class="v17-fb-foot"><div id="v17-fb-send"></div><p class="v-small v-muted" id="v17-fb-status" role="status"></p><button type="button" class="v-button primary" data-fb="reedit">' + ic('wand-sparkles') + ' Re-edit</button></div></aside></div>';
    // the editor's own player stays where it is; the editor switches to a review layout around it
    const ed = q('#vv-editor'); ed.append(box); ed.classList.add('v17-review');
    const canvas = q('#ed-canvas');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.id = 'v17-fb-draw'; svg.setAttribute('class', 'v17-fb-draw'); svg.setAttribute('preserveAspectRatio', 'none'); canvas?.append(svg); draw.svg = svg; wireDraw();
    try { const p = (W()?.list?.() || []).find(x => x.active); q('#v17-fb-name').textContent = p?.name || ''; } catch { }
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
    if (e.target.closest?.('textarea,input')) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); act('add'); } return; }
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
    q('#v17-fb-list').innerHTML = fb.length ? fb.map(c => '<li class="' + c.status + '" data-t="' + c.t + '" data-id="' + c.id + '"><div class="v-row"><button type="button" class="v17-fb-time" data-fb="seek" data-t="' + c.t + '">' + clock(c.t) + (c.end != null ? ' to ' + clock(c.end) : '') + '</button>' + (c.drawing ? ic('pen-line') : '') + '<span class="v-grow"></span><span class="v17-fb-state">' + (c.status === 'done' ? 'Done' : c.status === 'answered' ? 'Answered' : 'Open') + '</span></div><p>' + esc(c.text) + '</p>' + (c.reply ? '<p class="v17-fb-reply">' + ic('sparkles') + ' ' + esc(c.reply) + '</p>' : '') + '<div class="v-row v17-fb-acts"><button type="button" class="v-button quiet" data-fb="edit">Edit</button><button type="button" class="v-button quiet" data-fb="toggle">' + (c.status === 'open' ? 'Mark done' : 'Reopen') + '</button><button type="button" class="v-button quiet" data-fb="del" aria-label="Delete comment">' + ic('trash-2') + '</button></div></li>').join('') : '<li class="v17-fb-empty">No comments yet. Play the video, pause where something should change and write it here.</li>';
    const open = fb.filter(c => c.status === 'open').length, b = box.querySelector('[data-fb=reedit]');
    b.disabled = !open || busy; b.innerHTML = ic('wand-sparkles') + (ai.api || !connected() ? ' Re-edit ' + (open ? open + ' comment' + (open > 1 ? 's' : '') : '') : ' Send ' + (open ? open + ' comment' + (open > 1 ? 's' : '') + ' ' : '') + 'to my assistant');
    if (sent && !open) { sent = null; sendBox(''); status('Every comment is answered. Undo takes a change back.'); }
    icons();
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
    if (a === 'send') return send(b.dataset.app);
    if (a === 'send-x') { sendBox(''); return; }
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
    if (a === 'edit') { const c = fb.find(x => x.id === id); editing = id; q('#v17-fb-text').value = c.text; E().jump(c.t); q('#v17-fb-time').textContent = 'Editing ' + clock(c.t); box.querySelector('[data-fb=cancel-edit]').hidden = false; q('#v17-fb-text').focus(); return; }
    if (a === 'cancel-edit') { editing = null; q('#v17-fb-text').value = ''; b.hidden = true; return; }
    if (a === 'toggle') { save(fb.map(c => c.id === id ? { ...c, status: c.status === 'open' ? 'done' : 'open' } : c)); return paint(); }
    if (a === 'del') { const gone = fb.find(c => c.id === id); save(fb.filter(c => c.id !== id)); if (gone) remember(gone, true); return paint(); }
    if (a === 'reedit') return reedit();
  }
  function paintTools() { qa('.v17-fb-tools [data-tool]').forEach(x => { x.classList.toggle('active', x.dataset.tool === draw.tool); x.onclick = () => { draw.tool = x.dataset.tool; paintTools(); }; }); }
  document.addEventListener('click', e => { if (!box) return; const b = e.target.closest('#v17-fb [data-fb]'); if (!b) return; e.preventDefault(); act(b.dataset.fb, b).catch(err => status(plain(err))); });

  async function reedit() {
    const p = (W()?.list?.() || []).find(x => x.active); if (!p) return status('Open the project first.');
    const open = list().filter(c => c.status === 'open'); if (!open.length) return;
    if (!connected()) return needAi();
    if (!ai.api) {
      // the assistant app route: choose the app, it opens with the request copied, and the answers arrive here
      const apps = ai.apps || [];
      sendBox('<div class="v17-fb-send">' + apps.map(x => '<button type="button" class="v-button" data-fb="send" data-app="' + esc(x.id) + '">' + ic('external-link') + ' ' + esc(x.name) + '</button>').join('') + '<button type="button" class="v-button quiet" data-fb="send" data-app="">' + ic('copy') + ' Copy only</button></div>');
      status(apps.length ? 'Where should the comments go?' : 'Copy the request and paste it in your assistant app.'); return;
    }
    busy = true; paint(); E().pause();
    try {
      W().saveSnapshot(p.id, 'Before Re-edit ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), E().get());
      status('Re-editing with ' + (ai.name || 'your AI') + '…');
      const r = await native.reEdit({ projectId: p.id, comments: open.map(({ id, t, end, text, drawing }) => ({ id, t, end, text, drawing: !!drawing })), duration: total() });
      const fb = list().map(c => r.replies[c.id] ? { ...c, status: r.replies[c.id].done ? 'answered' : 'open', reply: r.replies[c.id].reply } : c);
      save(fb); status((r.edits ? r.edits + ' change' + (r.edits > 1 ? 's' : '') + ' made. ' : 'Nothing changed. ') + (r.summary || '') + (r.edits ? ' Undo reverts the whole pass; the version before is kept as a snapshot.' : ''));
    } catch (e) { status(plain(e)); }
    finally { busy = false; if (box) paint(); }
  }
  const requestText = p => 'In Video Catter, re-edit my project "' + p.name + '" (' + p.id + ') from my Review comments. First call get_editing_memory. Then read the comments with get_feedback, apply each one to the same project, look at the result with get_frames, and answer each with reply_to_feedback. Save anything I will want in later videos too with add_lesson.';
  async function send(app) {
    const p = (W()?.list?.() || []).find(x => x.active); if (!p) return status('Open the project first.');
    const open = list().filter(c => c.status === 'open'), text = requestText(p), name = (ai.apps || []).find(x => x.id === app)?.name || '';
    try { W().saveSnapshot(p.id, 'Before assistant re-edit ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), E().get()); } catch { }
    await native.handoff(app || 'copy', text);
    sent = { app, name, total: open.length, project: p.id };
    const paste = navigator.platform.startsWith('Mac') ? '<kbd>Cmd</kbd> <kbd>V</kbd>' : '<kbd>Ctrl</kbd> <kbd>V</kbd>';
    sendBox('<div class="v17-fb-steps">' + (name ? esc(name) + ' is open and the request is copied.' : 'The request is copied.') + '<ol><li>' + (name ? 'In a ' + esc(name) + ' chat' : 'In your assistant app') + ', press ' + paste + ' and Enter.</li><li>Come back here. Each answer appears under its comment.</li></ol></div>');
    status('Waiting for your assistant', true);
  }
  // the memory keeps every comment until it has become a lesson or is set aside
  function remember(c, removed) { try { const p = (W()?.list?.() || []).find(x => x.active); if (c && p) native.editingMemory?.('feedback', { project_id: p.id, project: p.name, comment_id: c.id, text: c.text, at: c.t, removed: !!removed }); } catch { } }
  native?.onReEditStep?.(s => { if (box && s.tool) status('Re-editing… ' + s.tool.replace(/_/g, ' ')); });

  // ---------------------------------------------------------------- the assistant app's tools
  const C = window.cmdV17;
  if (C) {
    C.commands.get_feedback = a => { const p = C.project(a.project_id), fb = (C.stateOf(p).feedback || []).filter(c => a.include_closed || c.status === 'open'); return { comments: fb.map(c => ({ comment_id: c.id, at: c.t, ...(c.end != null ? { until: c.end } : {}), text: c.text, status: c.status, has_drawing: !!c.drawing, ...(c.reply ? { reply: c.reply } : {}) })), note: fb.length ? 'Times are seconds on the edited timeline. Look at them with get_frames, change the project, then answer each with reply_to_feedback. A comment that says something this person will want in later videos too is also saved with add_lesson, so they do not have to say it again.' : 'No open comments.' }; };
    C.commands.reply_to_feedback = a => C.edit(a.project_id, 'Feedback answered', s => { const c = (s.feedback || []).find(x => x.id === a.comment_id); if (!c) window.draftModelV13.fail(`There is no comment "${a.comment_id}". get_feedback lists them.`); c.reply = String(a.reply || '').slice(0, 400); c.status = a.done === false ? 'open' : 'answered'; return { comment_id: c.id, status: c.status }; });
  }
  if (C) {
    const read = C.commands.get_feedback, answer = C.commands.reply_to_feedback;
    C.commands.get_feedback = a => { const r = read(a); if (box) { const n = (r.comments || []).filter(c => c.status === 'open').length; sendBox(''); status('Your assistant is reading ' + n + ' comment' + (n === 1 ? '' : 's'), true); sent = sent || { total: n }; } return r; };
    C.commands.reply_to_feedback = a => { const r = answer(a); if (box) setTimeout(() => { if (!box) return; paint(); const left = list().filter(c => c.status === 'open').length, all = sent?.total || left; if (left) status('Your assistant answered ' + Math.max(1, all - left) + ' of ' + Math.max(all, 1) + ' comments', true); }, 60); return r; };
  }
  window.feedbackV17 = { open, close, checkAi };
})();
