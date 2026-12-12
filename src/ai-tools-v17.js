/* 0.17 (plan section 4): Settings > AI and tools > Tools you connect. Each person pastes their own keys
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

  async function settingsBox(message, errorFor) {
    const box = q('#v17-tools'); if (!box) return;
    let s; try { s = await native.toolsState(); } catch (e) { box.innerHTML = '<h2>Tools you connect</h2><p class="v-muted">' + esc(plain(e)) + '</p>'; return; }
    box.innerHTML = '<h2>Tools you connect</h2><p class="v-muted">Use your own accounts to make sounds, music, pictures and video inside Video Catter. Keys stay in ' + (window.native?.platform === 'win32' ? 'Windows' : 'the macOS keychain') + ' on this computer and are sent only to that service. Each service bills your own account.</p>'
      + '<div class="v17-tools">' + [...s.providers].sort((a, b) => ['higgsfield', 'magnific', 'elevenlabs'].indexOf(a.id) - ['higgsfield', 'magnific', 'elevenlabs'].indexOf(b.id)).map(p => {
        const st = s.status[p.id] || {}, on = !!st.connected;
        return '<article class="v17-tool' + (on ? ' on' : '') + '" data-tool="' + p.id + '"><header><h3>' + esc(p.name) + '</h3><span class="j-badge ' + (on ? 'ok' : '') + '">' + (on ? 'Connected' : 'Not connected') + '</span></header>'
          + '<p class="v17-caps">' + p.capabilities.map(c => '<span class="j-chip">' + esc(CAP[c] || c) + '</span>').join('') + '</p>'
          + (on ? '<p class="v-small v-muted">' + p.fields.map(f => esc(f.label) + ' ending ' + esc(st.hints?.[f.key] || '????')).join(' · ') + '</p><div class="v-row"><button type="button" class="v-button quiet" data-v17t="disconnect" data-id="' + p.id + '">' + ic('unplug') + ' Disconnect</button></div>'
            : '<form class="v17-toolform" data-id="' + p.id + '">' + p.fields.map(f => '<label class="j-field"><span>' + esc(f.label) + '</span><input class="v-input" type="password" autocomplete="off" spellcheck="false" data-k="' + esc(f.key) + '" maxlength="400"></label>').join('') + '<div class="v-row"><button type="submit" class="v-button">' + ic('plug') + ' Connect</button><span class="v-small v-muted">Get it at ' + esc(p.keyPage || '') + '</span></div></form>')
          + (errorFor === p.id && message ? '<p class="j-error" role="alert">' + esc(message) + '</p>' : '') + (p.note ? '<p class="v-small v-muted">' + esc(p.note) + '</p>' : '') + '</article>';
      }).join('') + '</div>' + (message && !errorFor ? '<p class="v-small">' + esc(message) + '</p>' : '')
      + '<p class="v-small v-muted">Higgsfield and Magnific also offer MCP servers that sign in through the browser. Those work through your assistant app: connect it to both Video Catter and that service, and it can make media there and bring it into your project.</p>';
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
