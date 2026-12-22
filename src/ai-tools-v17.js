/* 0.17 (plan section 4): Settings > AI and tools > Media you generate (0.19; was Tools you connect). Each person pastes their own keys
   (never the app owner's); they stay in the system keychain and the window only sees the last four characters.
   window.toolsV17.make() is what the rest of the app calls; when no tool for that kind of work is connected it
   shows one line with a button that opens this page, and the caller carries on without it. */
(() => {
  'use strict';
  const q = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const native = window.native;
  const CAP = { sound: 'Sound effects', music: 'Music', voice: 'Voice', image: 'Pictures', video: 'Video', upscale: 'Upscale' };

  const ORDER = ['higgsfield', 'magnific', 'elevenlabs'], byOrder = (a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id);
  const TILE = { higgsfield: ['H', '#D7F36B'], magnific: ['M', '#93A5F5'], elevenlabs: ['II', '#F3EFE4'], heygen: ['HG', '#F72F8E'] };
  const tile = s => { const t = TILE[s.id] || [String(s.name || '?').charAt(0), '#93A5F5']; return '<span class="v19-tile" style="background:' + t[1] + '" aria-hidden="true">' + esc(t[0]) + '</span>'; };
  const stat = (on, text) => '<span class="v19-st' + (on ? ' on' : '') + '"><i></i>' + esc(text) + '</span>';
  const tg = (id, on, label) => '<button type="button" class="v19-tg' + (on ? ' on' : '') + '" id="' + id + '" role="switch" aria-checked="' + on + '" aria-label="' + label + '"></button>';
  const HEAD = '<div class="v19-card-head"><h2>Media you generate</h2><span class="v19-sub">Pictures, video, voice, music, sound effects</span></div>';
  const NEVER_ASK = 1e9;
  let last = null; // { g: gen state, t: toolsState }

  // 0.19: Settings > AI and tools > Media you generate. Sign in in the browser or paste an API key (native.gen);
  // when that is not available the older key form (native.toolsState) is shown instead.
  async function settingsBox(message, errorFor) {
    const box = q('#v17-tools'); if (!box) return;
    let g = null, t = null;
    try { g = typeof native.gen === 'function' ? await native.gen('state') : null; } catch { g = null; }
    try { t = await native.toolsState(); } catch (e) { if (!g) { box.innerHTML = HEAD + '<p class="v19-pad v-muted">' + esc(plain(e)) + '</p>'; return; } }
    if (!box.isConnected) return; /* 0.21: the person left Settings while this was loading */
    if (!g || !Array.isArray(g.services)) return legacyBox(box, t, message, errorFor);
    last = { g, t };
    const name = id => g.services.find(s => s.id === id)?.name || id;
    const label = m => { const via = (m.via || []).find(v => g.services.some(s => s.id === v && s.connected)) || (m.via || [])[0]; return m.name + (via ? ' · ' + name(via) : ''); };
    const pick = (kind, lbl) => { const list = (g.models || []).filter(m => m.kind === kind), cur = g.defaults?.[kind];
      return '<label class="v19-field v19-flex"><span class="v19-lbl">' + lbl + '</span><select class="v-select" data-v17def="' + kind + '"' + (list.length ? '' : ' disabled') + '>' + (list.length ? list.map(m => '<option value="' + esc(m.id) + '"' + (m.id === cur ? ' selected' : '') + '>' + esc(label(m)) + '</option>').join('') : '<option>None yet</option>') + '</select></label>'; };
    const ask = !(typeof g.askAbove === 'number' && g.askAbove >= NEVER_ASK);
    box.innerHTML = HEAD + [...g.services].sort(byOrder).map(s => {
      const on = !!s.connected, p = t?.providers?.find(x => x.id === s.id), kinds = s.kinds?.length ? s.kinds : (p?.capabilities || []);
      return '<div class="v19-svc">' + tile(s) + '<div class="v19-svc-name">' + esc(s.name) + '</div><div class="v19-chips">' + kinds.map(k => '<span class="v19-chip">' + esc(CAP[k] || k) + '</span>').join('') + (s.soon || []).map(k => '<span class="v19-chip v19-chip-soon" title="Not in Video Catter yet">' + esc(CAP[k] || k) + '</span>').join('') + '</div>'
        + stat(on, on ? (s.how === 'signin' ? 'Signed in' : 'API key') : 'Not connected')
        + '<button type="button" class="v-button v19-s v19-svc-btn' + (on ? '' : ' primary') + '" data-v17open="' + esc(s.id) + '">' + (on ? 'Manage' : 'Connect') + '</button></div>';
    }).join('')
      + heygenRow(t)
      + '<div class="v19-foot v19-foot-end">' + pick('image', 'Picture model') + pick('video', 'Video model') + '<div class="v19-tgrow v19-tgrow-inline"><span>Show the cost before each run</span>' + tg('v17-askcost', ask, 'Show the cost before each run') + '</div></div>'
      + (message ? '<p class="v19-msg' + (errorFor ? ' bad' : '') + '" role="status">' + esc(message) + '</p>' : '');
    box.querySelectorAll('[data-v17open]').forEach(b => b.onclick = () => sheet(b.dataset.v17open));
    wireHeygen(box);
    box.querySelectorAll('[data-v17def]').forEach(sel => sel.onchange = () => native.gen('setDefaults', { [sel.dataset.v17def]: sel.value }).then(() => settingsBox()).catch(e => settingsBox(plain(e), 'x')));
    q('#v17-askcost').onclick = e => { const v = e.currentTarget.getAttribute('aria-checked') !== 'true'; native.gen('setAskAbove', v ? 0 : NEVER_ASK).then(() => settingsBox()).catch(err => settingsBox(plain(err), 'x')); };
  }

  /* 0.20 (phase 6): HeyGen, for talking avatars, with an API key (no browser sign-in) */
  function heygenRow(t) {
    const p = t?.providers?.find(x => x.id === 'heygen'); if (!p) return '';
    const on = !!t.status?.heygen?.connected, hint = t.status?.heygen?.hints?.heygen;
    return '<div class="v19-svc">' + tile({ id: 'heygen', name: 'HeyGen' }) + '<div class="v19-svc-name">HeyGen</div><div class="v19-chips"><span class="v19-chip">Avatars</span></div>' + stat(on, on ? 'API key' + (hint ? ' ···' + esc(hint) : '') : 'Not connected')
      + (on ? '<button type="button" class="v-button v19-s v19-svc-btn" data-hg="off">Remove key</button>' : '<button type="button" class="v-button v19-s v19-svc-btn primary" data-hg="open">Connect</button>') + '</div>'
      + '<div class="v20-hg" id="v20-hg" hidden><p class="v-small v-muted">' + esc(p.note) + ' Key from ' + esc(p.keyPage) + '.</p><div class="v-row"><input type="password" class="v-input" id="v20-hg-key" autocomplete="off" placeholder="HeyGen API key" aria-label="HeyGen API key"><button type="button" class="v-button primary" data-hg="save">Save</button></div></div>';
  }
  function wireHeygen(box) {
    box.querySelectorAll('[data-hg]').forEach(b => b.onclick = async () => {
      const a = b.dataset.hg;
      if (a === 'open') { const f = box.querySelector('#v20-hg'); if (f) { f.hidden = false; box.querySelector('#v20-hg-key')?.focus(); } return; }
      if (a === 'off') { try { await native.toolsDisconnect('heygen'); settingsBox('HeyGen key removed.'); } catch (e) { settingsBox(plain(e), 'heygen'); } return; }
      if (a === 'save') { const i = box.querySelector('#v20-hg-key'), v = i?.value || ''; if (i) i.value = ''; try { const r = await native.toolsConnect('heygen', { heygen: v }); settingsBox(r?.ok === false ? (r.message || 'The key was saved, but HeyGen did not accept it.') : 'HeyGen connected.', r?.ok === false ? 'heygen' : undefined); } catch (e) { settingsBox(plain(e), 'heygen'); } }
    });
  }
  // The sheet for one service: choose Sign in or API key, or manage a connected one.
  async function sheet(id, opts = {}) {
    let g, t; try { g = await native.gen('state'); t = await native.toolsState().catch(() => null); } catch (e) { return settingsBox(plain(e), id); }
    const s = g.services.find(x => x.id === id); if (!s) return;
    const p = t?.providers?.find(x => x.id === id), hints = t?.status?.[id]?.hints || {}, fields = p?.fields || [];
    const S = window.nativeShell, on = !!s.connected;
    let how = opts.how || (s.canSignIn ? 'signin' : 'key'); if (!s.canSignIn) how = 'key'; if (!s.canKey) how = 'signin';
    const err = opts.message ? '<p class="v19-msg bad" role="alert">' + esc(opts.message) + '</p>' : '';
    const opt = (v, icon, title, sub, tag) => '<label class="v19-opt' + (how === v ? ' on' : '') + '"><input type="radio" name="v17-how" value="' + v + '"' + (how === v ? ' checked' : '') + '><span class="v19-opt-body"><span class="v19-opt-title">' + ic(icon) + title + (tag ? '<span class="v19-chip">' + tag + '</span>' : '') + '</span><span class="v19-sub">' + sub + '</span></span></label>';
    const keyForm = '<form class="v19-keyform" id="v17-keyform">' + fields.map(f => '<label class="v19-field"><span class="v19-lbl">' + esc(f.label) + '</span><input class="v-input' + (/ID$/.test(f.label) ? '' : ' v19-mono') + '" type="' + (/ID$/.test(f.label) ? 'text' : 'password') + '" autocomplete="off" spellcheck="false" data-k="' + esc(f.key) + '" maxlength="400" placeholder="Paste the ' + esc(f.label.toLowerCase()) + '"></label>').join('')
      + '<div class="v19-sheet-actions"><button type="submit" class="v-button primary v19-grow">Save and test</button></div>' + (p?.keyPage ? '<p class="v19-sub">Get keys at ' + esc(p.keyPage) + '</p>' : '') + '</form>';
    let body;
    if (on && !opts.how) {
      const bal = s.balance && typeof s.balance.amount === 'number' ? s.balance.amount.toLocaleString() + ' ' + (s.balance.unit === 'usd' ? 'USD' : 'credits') : null;
      body = '<div class="v19-sheet-status">' + stat(true, s.how === 'signin' ? 'Signed in, plan credits' : 'API key') + '</div>' + err
        + '<div class="v19-kv">' + (s.how === 'key' ? fields.map(f => '<div><span class="v19-sub">' + esc(f.label) + '</span><span class="v19-mono">…' + esc(hints[f.key] || '????') + '</span></div>').join('') : '') + (bal ? '<div><span class="v19-sub">Credits left</span><span>' + esc(bal) + '</span></div>' : '') + '</div>'
        + '<div class="v19-sheet-actions">' + (s.how === 'signin' && s.canKey ? '<button type="button" class="v-button v19-grow" data-v17s="tokey">Switch to API key</button>' : '') + (s.how === 'key' && s.canSignIn ? '<button type="button" class="v-button v19-grow" data-v17s="tosignin">Switch to sign in</button>' : '') + '<button type="button" class="v-button v10-danger v19-grow" data-v17s="disconnect">Disconnect</button></div>';
    } else {
      body = err + (s.canSignIn && s.canKey && !on ? opt('signin', 'log-in', 'Sign in', 'Uses your plan credits. Opens your browser.', 'Easiest') + opt('key', 'key-round', 'API key', id === 'higgsfield' ? 'Uses a prepaid developer balance.' : 'Uses your account balance.') : '')
        + (how === 'signin' ? '<div class="v19-sheet-actions"><button type="button" class="v-button primary v19-grow v19-tall" data-v17s="signin">Continue in browser</button></div>' : keyForm);
    }
    S.modal((on && !opts.how ? '' : 'Connect ') + s.name, '<div class="v19-sheet">' + body + '</div>');
    const dlg = document.getElementById('v-dialog-body'); if (!dlg) return;
    dlg.querySelectorAll('[name="v17-how"]').forEach(r => r.onchange = () => sheet(id, { how: r.value }));
    const done = m => { S.closeModal(); settingsBox(m); };
    const fail = (e, how2) => sheet(id, { how: how2 || opts.how, message: plain(e) });
    dlg.querySelectorAll('[data-v17s]').forEach(b => b.onclick = async () => {
      const a = b.dataset.v17s;
      if (a === 'tokey') return sheet(id, { how: 'key' });
      if (a === 'signin' || a === 'tosignin') { b.disabled = true; b.textContent = 'Waiting for the browser…'; try { await native.gen('signIn', id); done('Signed in to ' + s.name + '.'); } catch (e) { fail(e, 'signin'); } return; }
      if (a === 'disconnect') { if (!confirm('Disconnect ' + s.name + ' on this computer?')) return; b.disabled = true; try { await native.gen(s.how === 'signin' ? 'signOut' : 'removeKey', id); done('Disconnected.'); } catch (e) { fail(e); } }
    });
    const form = dlg.querySelector('#v17-keyform');
    if (form) form.onsubmit = async e => {
      e.preventDefault(); const values = {}; form.querySelectorAll('[data-k]').forEach(i => { values[i.dataset.k] = i.value; });
      const b = form.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Checking…';
      try { await native.gen('setKey', id, values); done('Connected.'); } catch (err2) { fail(err2, 'key'); }
    };
    icons();
  }
  native?.onGen?.(e => { if (e?.type === 'state' && q('#v17-tools') && last) settingsBox(); });

  // The older key form, used when the generate service is not available.
  function legacyBox(box, s, message, errorFor) {
    if (!s) { box.innerHTML = HEAD + '<p class="v19-pad v-muted">Not available.</p>'; return; }
    box.innerHTML = HEAD + '<div class="v17-tools v19-pad">' + [...s.providers].sort(byOrder).map(p => {
        const st = s.status[p.id] || {}, on = !!st.connected;
        return '<article class="v17-tool' + (on ? ' on' : '') + '" data-tool="' + p.id + '"><header><h3>' + esc(p.name) + '</h3>' + stat(on, on ? 'Connected' : 'Not connected') + '</header>'
          + '<p class="v17-caps">' + p.capabilities.map(c => '<span class="v19-chip">' + esc(CAP[c] || c) + '</span>').join('') + '</p>'
          + (on ? '<p class="v-small v-muted">' + p.fields.map(f => esc(f.label) + ' ending ' + esc(st.hints?.[f.key] || '????')).join(' · ') + '</p><div class="v-row"><button type="button" class="v-button v19-s" data-v17t="disconnect" data-id="' + p.id + '">Disconnect</button></div>'
            : '<form class="v17-toolform" data-id="' + p.id + '">' + p.fields.map(f => '<label class="v19-field"><span class="v19-lbl">' + esc(f.label) + '</span><input class="v-input" type="password" autocomplete="off" spellcheck="false" data-k="' + esc(f.key) + '" maxlength="400"></label>').join('') + '<div class="v-row"><button type="submit" class="v-button v19-s primary">Connect</button><span class="v19-sub">Get it at ' + esc(p.keyPage || '') + '</span></div></form>')
          + (errorFor === p.id && message ? '<p class="v19-msg bad" role="alert">' + esc(message) + '</p>' : '') + '</article>';
      }).join('') + '</div>' + (message && !errorFor ? '<p class="v19-msg">' + esc(message) + '</p>' : '');
    icons();
    box.querySelectorAll('.v17-toolform').forEach(f => f.onsubmit = async e => {
      e.preventDefault(); const id = f.dataset.id, values = {}; f.querySelectorAll('[data-k]').forEach(i => { values[i.dataset.k] = i.value; });
      const b = f.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Checking…';
      try { const r = await native.toolsConnect(id, values); await settingsBox('Connected.' + (r.check?.restricted ? ' This key works only for some features.' : '') + (r.check?.api === 'v1' ? ' This plan uses the basic Magnific API.' : '')); }
      catch (err) { await settingsBox(plain(err), id); }
    });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-v17t]'); if (!b) return; e.preventDefault();
    if (b.dataset.v17t === 'disconnect') { if (!confirm('Disconnect and forget this key on this computer?')) return; try { await native.toolsDisconnect(b.dataset.id); await settingsBox('Disconnected.'); } catch (err) { await settingsBox(plain(err), b.dataset.id); } }
    if (b.dataset.v17t === 'settings') { b.closest('.v17-needtool')?.remove(); window.openSettingsV17?.('ai'); }
  });
  new MutationObserver(() => { const b = q('#v17-tools'); if (b && !b.dataset.filled) { b.dataset.filled = '1'; settingsBox(); } }).observe(document.body, { childList: true, subtree: true });

  // The one-line prompt when a step needs a tool that is not connected
  function needTool(text) {
    document.querySelector('.v17-needtool')?.remove();
    const bar = document.createElement('div'); bar.className = 'v17-needtool v161-pass'; bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>' + esc(text) + '</span><button type="button" class="v-button primary" data-v17t="settings">Open AI and tools</button><button type="button" class="v-button quiet" aria-label="Close">Not now</button>';
    bar.lastElementChild.onclick = () => bar.remove(); (q('#visor-app') || document.body).append(bar); setTimeout(() => bar.remove(), 20000);
  }
  async function make(kind, prompt, options = {}) {
    try { return await native.toolsGenerate({ kind, prompt, ...options }); }
    catch (e) { const m = plain(e); if (/Connect .* in Settings > AI and tools/.test(m)) { needTool(m); return null; } throw e; }
  }
  window.toolsV17 = { make, needTool, which: k => native.toolsWhich(k).catch(() => []), refresh: settingsBox };

  // The assistant may ask for media too: it uses the person's own connected tools, and the result joins the project
  const C = window.cmdV17;
  if (C) {
    C.commands.generate_media = async a => {
      const p = C.project(a.project_id);
      let r; try { r = await native.toolsGenerate({ kind: a.kind, prompt: a.prompt, seconds: a.seconds, aspect: a.aspect, provider: a.provider }); }
      catch (e) { const m = plain(e); if (/Connect .* in Settings > AI and tools/.test(m)) needTool(m); throw e; }
      const sp = Number(C.stateOf(p).speed) || 1;
      return C.edit(p.id, 'Generated media added', s => {
        const ids = []; for (const m of r.media) { if (!s.assets.some(x => x.id === m.id)) s.assets.push(m); ids.push(m.id); }
        if ((a.kind === 'sound' || a.kind === 'music') && a.time != null) { const m = r.media[0], at = Math.max(0, +a.time * sp); s.audioClips = s.audioClips || []; const id = 'a' + crypto.randomUUID(); s.audioClips.push({ id, asset: m.id, name: m.name, start: at, end: at + (m.duration || 2), sourceIn: 0, volume: a.kind === 'music' ? 20 : 56, ...(a.kind === 'music' ? { role: 'music', duck: true } : { sfx: true }) }); return { provider: r.provider, asset_ids: ids, audio_id: id }; }
        return { provider: r.provider, asset_ids: ids, note: 'The files are in the project media. Place them with insert_clip or add_overlay (asset_id).' };
      });
    };
  }
})();
