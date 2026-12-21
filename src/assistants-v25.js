/* 0.19.1: Settings > AI and tools > Assistant for storyboards and chat. Background assistants that need no API key:
   each is the person's own installed app with its own sign-in (src/ai/assistants.cjs). The person picks one; the
   film page and Chat with AI then use it by themselves. Nothing here reads or changes those apps' own settings. */
(() => {
  const q = s => document.querySelector(s), native = window.native;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const TILE = { opencode: ['O', '#C9F27B'], antigravity: ['A', '#93A5F5'], gemini: ['G', '#F7B955'], codex: ['C', '#F1E9D2'] };
  const HEAD = '<div class="v19-card-head"><h2>Assistant for storyboards and chat</h2><span class="v19-sub">Works in the background, no API key</span></div>';
  const LABEL = { ready: 'Ready', missing: 'Not installed', blocked: 'Needs a step', signin: 'Sign in needed' };
  async function box(message, note) {
    const el = q('#v25-assist'); if (!el || typeof native?.assistants !== 'function') return;
    let st; try { st = await native.assistants('state'); } catch (e) { el.innerHTML = HEAD + '<p class="v19-pad v-muted">' + esc(plain(e)) + '</p>'; return; }
    const using = st.agents.find(a => a.id === st.agent);
    let models = []; if (using?.picksModel) models = await native.assistants('models', using.id).catch(() => []);
    el.innerHTML = HEAD + (message ? '<p class="v19-pad' + (note ? '' : ' j-error') + '" role="' + (note ? 'status' : 'alert') + '">' + esc(message) + '</p>' : '')
      + st.agents.map(a => { const on = a.id === st.agent, t = TILE[a.id] || [a.name.charAt(0), '#93A5F5'];
        return '<div class="v19-svc" data-v25-agent="' + esc(a.id) + '"><span class="v19-tile" style="background:' + t[1] + '" aria-hidden="true">' + esc(t[0]) + '</span><div class="v19-svc-name">' + esc(a.name) + '</div><div class="v19-chips"><span class="v19-chip">' + (a.storyboards === false ? 'Scenes' : 'Storyboards') + '</span>' + (a.chat ? '<span class="v19-chip">Chat</span>' : '') + (a.state === 'ready' && a.modelLabel ? '<span class="v19-chip">' + esc(a.modelLabel) + '</span>' : '') + '</div>'
          + '<span class="v19-st' + (a.state === 'ready' ? ' on' : '') + '"' + (a.hint ? ' title="' + esc(a.hint) + '"' : '') + '><i></i>' + esc(a.state === 'ready' ? (on ? 'In use' : 'Ready') : a.hint || LABEL[a.state] || a.state) + '</span>'
          + (a.state === 'ready' && !on ? '<button type="button" class="v-button v19-s v19-svc-btn" data-v25-use="' + esc(a.id) + '">Use</button>' : a.state === 'signin' ? '<button type="button" class="v-button v19-s v19-svc-btn primary" data-v25-signin="' + esc(a.id) + '">Sign in</button>' : '<span class="v19-svc-btn" aria-hidden="true"></span>') + '</div>'; }).join('')
      + (using?.picksModel && models.length ? '<div class="v19-foot v19-foot-end"><label class="v19-field v19-flex"><span class="v19-lbl">' + esc(using.name) + ' model</span><select class="v-select" data-v25-model="' + esc(using.id) + '">' + models.map(m => '<option value="' + esc(m) + '"' + (m === using.model ? ' selected' : '') + '>' + esc(m.split('/').pop()) + '</option>').join('') + '</select></label></div>' : '')
      + (st.connector ? '' : '<p class="v19-pad v-muted">Switch on Assistant apps below so the assistant can reach your films.</p>');
    el.querySelectorAll('[data-v25-signin]').forEach(b => b.onclick = () => native.assistants('signIn', b.dataset.v25Signin).then(() => box('The sign-in command is copied. Paste it in Terminal, press Return and finish in your browser. Then come back here.', true), e => box(plain(e))));
    el.querySelectorAll('[data-v25-use]').forEach(b => b.onclick = () => native.assistants('choose', b.dataset.v25Use).then(() => box(), e => box(plain(e))));
    el.querySelectorAll('[data-v25-model]').forEach(s => s.onchange = () => native.assistants('setModel', s.dataset.v25Model, s.value).then(() => box(), e => box(plain(e))));
  }
  new MutationObserver(() => { const b = q('#v25-assist'); if (b && !b.dataset.filled) { b.dataset.filled = '1'; box(); } }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('focus', () => { if (q('#v25-assist')) box(); });
  window.assistantsBoxV25 = box;
})();
