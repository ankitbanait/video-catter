/* 0.19: Editing memory. What every AI that edits here reads first: the person's rules and likes, the lessons from
   their reactions, Review comments waiting to become lessons, the log of AI edits and the recipe per vibe.
   The person can add a rule, reword or remove anything, and turn a comment into a rule themselves. */
(() => {
  'use strict';
  const native = window.native;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 16, height: 16 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  let box = null, d = null, tab = 'rules', editing = null, note = '', recipes = [];
  const TABS = [['rules', 'Rules'], ['lessons', 'Lessons'], ['edits', 'AI edits'], ['recipes', 'Recipes'], ['vibes', 'Vibes']];
  const vibeName = id => id === 'always' || !id ? '' : (d.vibes.find(v => v.id === id)?.name || id);

  async function load() { d = await native.editingMemory('all'); try { recipes = window.recipeModelV24.merge(await native.wish('workflow', 'list') || []); } catch { recipes = []; } }
  const row = (id, text, meta, acts) => '<li data-id="' + esc(id) + '">' + (editing === id
    ? '<textarea class="v-input" rows="2" maxlength="400" data-m="text">' + esc(text) + '</textarea><div class="m19-acts"><button type="button" class="v-button primary" data-m="save">Save</button><button type="button" class="v-button quiet" data-m="cancel">Cancel</button></div>'
    : '<p>' + esc(text) + '</p>' + (meta ? '<small>' + meta + '</small>' : '') + '<div class="m19-acts">' + acts + '</div>') + '</li>';
  const B = (a, label, icon) => '<button type="button" class="v-button quiet" data-m="' + a + '"' + (icon ? ' aria-label="' + label + '" title="' + label + '">' + ic(icon) : '>' + label) + '</button>';

  function body() {
    if (tab === 'rules') {
      const rules = d.rules.filter(r => r.status === 'active'), old = d.rules.filter(r => r.status === 'retired'), waiting = d.feedback.filter(f => f.status === 'new');
      return '<form class="m19-add" data-m="add-rule"><input class="v-input" maxlength="400" placeholder="Add a rule, for example: Never use grain on phone footage" aria-label="New rule"><button type="submit" class="v-button primary">' + ic('plus') + ' Add rule</button></form>'
        + (waiting.length ? '<h3>From your Review comments</h3><ul class="m19-list">' + waiting.map(f => row(f.id, f.text, esc([f.project, f.date].filter(Boolean).join(' · ')), B('feedback-rule', 'Make it a rule') + B('retire', 'Only that video'))).join('') + '</ul>' : '')
        + '<h3>What you like</h3>' + (d.preferences.length ? '<ul class="m19-list">' + d.preferences.map(p => row(p.id, p.text, '', B('edit', 'Edit') + B('retire', 'Remove', 'trash-2'))).join('') + '</ul>' : '<p class="v-muted">Nothing saved yet.</p>')
        + '<h3>Rules the AI follows</h3><ul class="m19-list">' + rules.map(r => row(r.id, r.text, esc([vibeName(r.scope), r.source === 'rule book' ? 'Built in' : 'From ' + r.source].filter(Boolean).join(' · ')), B('edit', 'Edit') + B('retire', 'Stop using', 'trash-2'))).join('') + '</ul>'
        + (old.length ? '<h3>Not used any more</h3><ul class="m19-list old">' + old.map(r => row(r.id, r.text, esc(r.retired || ''), B('restore', 'Use again'))).join('') + '</ul>' : '');
    }
    if (tab === 'lessons') {
      const ls = d.lessons.slice().reverse();
      return ls.length ? '<ul class="m19-list">' + ls.map(l => row(l.id, l.rule, esc([l.date, l.project, l.what, l.cause ? 'Cause: ' + l.cause : '', vibeName(l.scope)].filter(Boolean).join(' · ')) + ' <span class="m19-tag ' + l.status + '">' + (l.status === 'promoted' ? 'Now a rule' : l.status === 'retired' ? 'Not used' : l.count > 1 ? 'Seen ' + l.count + ' times' : 'New') + '</span>',
        l.status === 'retired' ? B('restore', 'Use again') : (l.status === 'promoted' ? '' : B('promote', 'Make it a rule')) + B('edit', 'Edit') + B('retire', 'Stop using', 'trash-2'))).join('') + '</ul>'
        : '<p class="v-muted">No lessons yet. When you correct an AI edit, or leave comments in Review with AI, what should hold for later videos is saved here.</p>';
    }
    if (tab === 'edits') {
      const es = d.log.slice().reverse();
      return es.length ? '<table class="m19-table"><thead><tr><th>Date</th><th>Project</th><th>Vibe</th><th>Music</th><th>Length</th><th>Recipe</th><th>Reaction</th></tr></thead><tbody>' + es.map(e => '<tr><td>' + esc(e.date) + '</td><td>' + esc(e.project || '') + '</td><td>' + esc(vibeName(e.vibe) + (e.secondary ? ' + ' + vibeName(e.secondary) : '')) + (e.why ? '<small>' + esc(e.why) + '</small>' : '') + '</td><td>' + esc(e.music || '') + '</td><td>' + (e.length ? esc(e.length) + ' s' : '') + '</td><td>' + esc(e.recipe || '') + '</td><td>' + esc(e.reaction || '') + '</td></tr>').join('') + '</tbody></table>'
        : '<p class="v-muted">No AI edits logged yet.</p>';
    }
    if (tab === 'recipes') {
      return recipes.length ? '<ul class="m19-list">' + recipes.map(r => '<li data-recipe="' + esc(r.name) + '"><p><b>' + esc(r.name) + '</b>' + (r.note ? ' · ' + esc(r.note) : '') + '</p><small>' + esc([r.saved, r.from_project, r.colour?.look ? 'look ' + r.colour.look.preset + ' ' + r.colour.look.strength : 'natural colour', (r.text || []).map(t => t.role + ' ' + (t.font || '')).join(', '), 'transition ' + (r.transitions?.most_used?.type || 'cut'), r.pacing?.average_shot_s ? 'shots about ' + r.pacing.average_shot_s + ' s' : ''].filter(Boolean).join(' · ')) + '</small>' + (r.built_in ? '' : '<div class="m19-acts">' + B('recipe-del', 'Remove', 'trash-2') + '</div>') + '</li>').join('') + '</ul>'
        : '<p class="v-muted">No recipes yet. Ask your assistant to save the style of a finished video as a recipe (save_recipe), then apply it to the next one.</p>';
    }
    return d.vibes.map(v => '<section class="m19-vibe"><h3>' + esc(v.name) + '</h3><small>' + esc(v.signals) + '</small><dl>' + Object.entries(v.recipe).map(([k, t]) => '<dt>' + esc(k.replace(/_/g, ' ')) + '</dt><dd>' + esc(t) + '</dd>').join('') + '</dl></section>').join('');
  }
  function paint() {
    if (!box) return;
    const waiting = d.feedback.filter(f => f.status === 'new').length;
    box.querySelector('.m19-tabs').innerHTML = TABS.map(([k, l]) => '<button type="button" role="tab" aria-selected="' + (k === tab) + '" data-m="tab" data-tab="' + k + '">' + l + (k === 'rules' && waiting ? ' <b>' + waiting + '</b>' : k === 'lessons' && d.lessons.length ? ' <b>' + d.lessons.length + '</b>' : '') + '</button>').join('');
    box.querySelector('.m19-body').innerHTML = body(); box.querySelector('.m19-note').textContent = note; icons();
    if (editing) box.querySelector('[data-m=text]')?.focus();
  }
  async function open(to) {
    if (to) tab = to;
    try { await load(); } catch (e) { return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'm19'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Editing memory');
      box.innerHTML = '<div class="m19-panel"><header><h2>' + ic('brain') + ' Editing memory</h2><span class="m19-note v-muted" role="status"></span><span class="m19-grow"></span><button type="button" class="v-button quiet" data-m="file">' + ic('file-text') + ' Show file</button><button type="button" class="v-button quiet" data-m="close" aria-label="Close">' + ic('x') + '</button></header><nav class="m19-tabs" role="tablist"></nav><div class="m19-body"></div></div>';
      (document.querySelector('#visor-app') || document.body).append(box);
      box.addEventListener('click', e => { if (e.target === box) return close(); const b = e.target.closest('[data-m]'); if (b && b.tagName !== 'FORM' && b.tagName !== 'TEXTAREA') act(b.dataset.m, b).catch(err => { note = plain(err); paint(); }); });
      box.addEventListener('submit', e => { e.preventDefault(); const i = e.target.querySelector('input'), text = i.value.trim(); if (!text) return i.focus(); act('add-rule', null, text).catch(err => { note = plain(err); paint(); }); });
      document.addEventListener('keydown', esc1, true);
    }
    note = ''; paint();
  }
  function esc1(e) { if (box && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (editing) { editing = null; paint(); } else close(); } }
  function close() { document.removeEventListener('keydown', esc1, true); box?.remove(); box = null; editing = null; }
  async function act(a, b, text) {
    const id = b?.closest('li')?.dataset.id; note = '';
    if (a === 'close') return close();
    if (a === 'tab') { tab = b.dataset.tab; editing = null; return paint(); }
    if (a === 'file') { await native.editingMemory('reveal'); return; }
    if (a === 'edit') { editing = id; return paint(); }
    if (a === 'cancel') { editing = null; return paint(); }
    if (a === 'recipe-del') { await native.wish('workflow', 'remove', b.closest('li').dataset.recipe); }
    if (a === 'add-rule') { await native.editingMemory('update', { action: 'add_rule', text, by: 'person' }); note = 'Rule added. Every AI edit follows it from now on.'; }
    if (a === 'save') { const t = box.querySelector('[data-m=text]').value.trim(); if (!t) return; await native.editingMemory('update', { action: 'edit', id, text: t }); editing = null; }
    if (a === 'retire' || a === 'restore' || a === 'promote') await native.editingMemory('update', { action: a, id });
    if (a === 'feedback-rule') { const f = d.feedback.find(x => x.id === id); await native.editingMemory('lesson', { rule: f.text, what_happened: 'Review comment' + (f.project ? ' on ' + f.project : ''), project_id: f.project_id, project: f.project, feedback_ids: [f.id] }); note = 'Saved as a rule.'; }
    await load(); paint();
  }
  // a card in Settings > AI and tools
  function card() {
    const host = document.querySelector('#v13-connector'); if (!host || document.querySelector('#m19-card')) return;
    const c = document.createElement('section'); c.className = 'v19-card v19-ai'; c.id = 'm19-card'; c.dataset.group = 'ai'; c.hidden = host.hidden;
    c.innerHTML = '<h2 class="v19-card-title">Editing memory</h2><div class="m19-card-row"><p class="v-muted">Your rules, what you like and the lessons from your feedback. Every AI edit reads it first.</p><button type="button" class="v-button" id="m19-open">' + ic('brain') + ' Open editing memory</button></div>';
    host.after(c); c.querySelector('#m19-open').onclick = () => open(); icons();
    new MutationObserver(() => { c.hidden = host.hidden; }).observe(host, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] });
  }
  new MutationObserver(card).observe(document.body, { childList: true, subtree: true });
  window.memoryV19 = { open, close };
})();
