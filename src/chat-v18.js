/* 0.18: Chat with AI. Brainstorm a video with the person's own AI, then follow it through five stages:
   Idea, Script, Look, Storyboard, Video. The chat is on the left, the plan fills in on the right; each stage can be
   locked so the AI leaves it alone. The last stage hands the plan to Podcast style edit, Paper collage, the
   person's connected video tool, or the screen recorder, and the result opens in the editor.
   Chats are kept on this computer only (localStorage). Nothing is sent until the person presses Send. */
(() => {
  'use strict';
  const KEY = 'vc-chats-v18', MAX_CHATS = 40;
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons?.({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const native = window.native, C = () => window.cmdV17;
  const STAGES = [['idea', 'Idea', 'lightbulb'], ['script', 'Script', 'pen-line'], ['look', 'Look', 'palette'], ['storyboard', 'Storyboard', 'layout-panel-top'], ['video', 'Video', 'clapperboard']];
  const FIELDS = { idea: ['title', 'idea', 'platform', 'length_seconds', 'shape', 'language'], script: ['script'], look: ['path'], storyboard: ['shots'] };
  const PATHS = { footage: ['film', 'Use my footage', 'Talking head or any clips you already have'], style: ['wand-sparkles', 'A style film', 'Animated or motion graphics, no footage needed'], generate: ['sparkles', 'Generate every shot', 'Made by your connected video or picture tool'], record: ['screen-share', 'I still need to record', 'Record yourself or your screen first'] };
  const STARTERS = ['I have no idea yet. Help me find one.', 'Explain a topic in 60 seconds', 'Turn my talking-head footage into a reel', 'Promote my product or service'];

  // ---------- storage ----------
  const loadAll = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(c => c && c.id) : []; } catch { return []; } };
  const saveAll = list => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_CHATS))); } catch { status('This chat could not be saved: the browser storage is full. Delete an old chat.'); } };
  const fresh = () => ({ id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), updated: Date.now(), messages: [], plan: { shots: [] }, locked: {}, shotKind: 'video', saved: false });
  let chats = [], chat = null, busy = false, err = '', ai = null, making = null;
  function persist() { if (!chat || !chat.messages.length && !chat.plan.idea) return; chat.updated = Date.now(); chats = [chat, ...chats.filter(c => c.id !== chat.id)]; saveAll(chats); }
  const status = t => { const s = q('#v-status'); if (s) s.textContent = t; };

  // ---------- checking what the AI sends ----------
  const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : undefined;
  /* 0.20 (phase 3): the chosen style's name and picture, from the Edit styles list */
  let styleList = null; const styleInfo = id => { if (!styleList) { styleList = []; native.styles('catalog').then(c => { styleList = [...(c.reels || []), { id: 'podcast-edit', name: 'Podcast style edit' }, { id: 'sim-things', name: 'Sim Things' }, ...(c.styles || [])]; render(); }).catch(() => { }); } return styleList.find(x => x.id === id) || null; };
  function clean(patch) {
    const out = {}, p = patch && typeof patch === 'object' ? patch : {};
    for (const [k, n] of [['title', 80], ['idea', 1200], ['platform', 60], ['script', 12000]]) { const v = str(p[k], n); if (v) out[k] = v; }
    if (+p.length_seconds > 0) out.length_seconds = Math.round(Math.min(600, Math.max(5, +p.length_seconds)));
    if (['9:16', '16:9', '1:1'].includes(p.shape)) out.shape = p.shape;
    if (['en', 'hinglish', 'hi'].includes(p.language)) out.language = p.language;
    if (PATHS[p.path]) out.path = p.path; else if (p.path === 'animated') out.path = 'style'; /* 0.20: old chats */
    if (typeof p.style_id === 'string' && /^(reel-\d{3}|motion-\d{2}|podcast-edit|sim-things|paper-collage)$/.test(p.style_id)) out.style_id = p.style_id;
    if (Array.isArray(p.shots)) out.shots = p.shots.slice(0, 40).map(s => ({ text: str(s?.text, 400) || '', visual: str(s?.visual, 800) || '', seconds: Math.min(15, Math.max(1, +s?.seconds || 4)) })).filter(s => s.text || s.visual);
    return out;
  }
  const lockedFields = () => Object.entries(FIELDS).filter(([st]) => chat.locked[st]).flatMap(([, f]) => f);
  /* 0.19.1: a stage is done once it is filled in (or locked); locking only keeps the AI from changing it */
  function stageNow() { const p = chat.plan, has = { idea: !!(p.idea || p.title), script: !!p.script, look: !!p.path, storyboard: (p.shots || []).length > 0 };
    for (const st of ['idea', 'script', 'look', 'storyboard']) { if (st === 'storyboard' && (p.path === 'record' || p.path === 'footage' || (p.path === 'style' && p.style_id))) continue; if (st === 'script' && p.path === 'footage' && chat.attachments?.footage?.length) continue; /* the clips already say it */ /* 0.20: a style film makes its own storyboard from the script, checked in Edit styles */ if (!chat.locked[st] && !has[st]) return st; } return 'video'; }
  const fmtLen = s => !s ? '' : s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + s % 60 + ' s' : '');
  const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;

  // QA: a stand-in AI can be set from the debugging console (globalThis.__chatQaV18 = { reply(req) }); it never reaches the main process
  // 0.19: the chat can also be answered by the person's own Claude Code (Dev build only; src/ai/local-claude.cjs)
  const ENGINE_KEY = 'vc-chat-engine-v19';
  let local = { available: false, status: null }, apps = [], helper = false; /* 0.19.1: helper = no key saved, the background assistant answers */
  /* 0.21: the model the person picked (Home's prompt box, and under the message box here). It lists every connected AI:
     each saved key with its models, and each ready background assistant with the models it offers. */
  const BRAIN_KEY = 'vc-brain-v21'; let brainList = null, brainAt = 0, forced = null;
  const brainSaved = () => { try { const b = JSON.parse(localStorage.getItem(BRAIN_KEY) || 'null'); return b && typeof b.key === 'string' ? b : null; } catch { return null; } };
  async function brains(fresh) {
    if (brainList && !fresh && Date.now() - brainAt < 120000) return brainList; const out = [];
    try { const st = await native.aiState(); for (const sv of (st.services || []).filter(x => x.saved)) { let models = []; try { models = await native.aiModels(sv.id); } catch { } if (!models?.length && sv.model) models = [{ id: sv.model, name: sv.model }]; for (const m of (models || []).slice(0, 40)) out.push({ key: 'key:' + sv.id + ':' + m.id, group: sv.company || sv.name, label: m.name || m.id, kind: 'key', id: sv.id, model: m.id, now: st.provider === sv.id && sv.model === m.id }); } } catch { }
    try { const st = await native.assistants('state'); for (const a of st.agents.filter(x => x.state === 'ready' && x.chat)) { const on = st.agent === a.id; if (a.picksModel) { let list = []; try { list = await native.assistants('models', a.id); } catch { } if (!list.length && a.model) list = [a.model]; for (const m of list) out.push({ key: 'as:' + a.id + ':' + m, group: a.name, label: m, kind: 'assistant', id: a.id, model: m, pick: true, now: on && a.model === m }); } else { out.push({ key: 'as:' + a.id + ':', group: a.name, label: 'Automatic', kind: 'assistant', id: a.id, model: '', now: on && !a.tier }); for (const [t, n] of a.tiers || []) out.push({ key: 'as:' + a.id + ':' + t, group: a.name, label: n, kind: 'assistant', id: a.id, model: t, now: on && a.tier === t }); } } } catch { }
    brainList = out; brainAt = Date.now(); return out;
  }
  const brainNow = () => { const l = brainList || [], sv = brainSaved(); return (sv && l.find(b => b.key === sv.key)) || l.find(b => b.kind === 'key' && b.now) || l.find(b => b.now) || l[0] || null; };
  async function setBrain(key) {
    const b = (await brains()).find(x => x.key === key); if (!b) return null;
    /* the choice shows at once; telling the AI apps takes a second or two (each is asked whether it is ready) */
    localStorage.setItem(BRAIN_KEY, JSON.stringify({ key: b.key })); localStorage.setItem(ENGINE_KEY, 'key'); for (const x of brainList || []) x.now = x.key === b.key;
    b.saving = (async () => { if (b.kind === 'key') { await native.aiChoose(b.id); await native.aiSetModel(b.id, b.model); } else { await native.assistants('choose', b.id); if (b.pick) await native.assistants('setModel', b.id, b.model); else await native.assistants('setTier', b.id, b.model); } })();
    return b;
  }
  function brainMenu(anchor, done) {
    q('#b21-menu')?.remove(); const el = document.createElement('div'); el.id = 'b21-menu'; el.className = 'b21-menu'; el.setAttribute('role', 'menu'); el.innerHTML = '<p class="v-muted b21-wait">' + ic('loader') + '</p>';
    (q('#visor-app') || document.body).append(el); icons();
    const place = () => { const r = anchor.getBoundingClientRect(), w = Math.max(260, el.offsetWidth), h = el.offsetHeight, up = r.bottom + h + 12 > innerHeight && r.top - h - 8 > 0; el.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w)) + 'px'; el.style.top = (up ? r.top - h - 8 : r.bottom + 8) + 'px'; };
    const close = () => { el.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); anchor.setAttribute('aria-expanded', 'false'); };
    const away = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); }, key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); } };
    document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', key, true); anchor.setAttribute('aria-expanded', 'true'); place();
    brains().then(list => { if (!el.isConnected) return; const cur = brainNow(), groups = [...new Set(list.map(b => b.group))];
      el.innerHTML = (list.length ? groups.map(g => '<div class="b21-group"><h3>' + esc(g) + '</h3>' + list.filter(b => b.group === g).map(b => '<button type="button" role="menuitemradio" aria-checked="' + (cur?.key === b.key) + '" class="b21-item' + (cur?.key === b.key ? ' on' : '') + '" data-key="' + esc(b.key) + '"><span>' + esc(b.label) + '</span>' + (cur?.key === b.key ? ic('check') : '') + '</button>').join('') + '</div>').join('') : '<p class="v-muted b21-none">No AI is connected yet.</p>')
        + '<button type="button" class="b21-item b21-more" data-key="">' + ic('settings-2') + '<span>' + (list.length ? 'Connect another AI' : 'Connect an AI') + '</span></button>';
      icons(); place(); el.querySelector('.b21-item.on, .b21-item')?.focus();
      el.onclick = async e => { const b = e.target.closest('[data-key]'); if (!b) return; const k = b.dataset.key; close(); if (!k) return window.openSettingsV17?.('ai'); let picked = null; try { picked = await setBrain(k); done?.(); await picked?.saving; } catch (x) { status(plain(x)); } done?.(); };
    });
  }
  /* the same two choices on a style's start form (Podcast style edit, Sim Things): the AI model, and the picture model where the style makes pictures */
  function modelRows(host, { pictures = false, onBrain, onPicture } = {}) {
    if (!host) return; host.querySelector('.j21-rows')?.remove();
    const el = document.createElement('section'); el.className = 'j17-group j21-rows';
    el.innerHTML = '<h3>AI</h3><div class="j-field j21-model"><span>AI model</span><button type="button" class="h21-model" aria-haspopup="menu">' + ic('cpu') + '<span class="j21-name"></span>' + ic('chevron-down') + '</button></div>' + (pictures ? '<label class="j-field j21-pic" hidden><span>Picture model</span><select class="v-select" aria-label="Picture model"></select></label>' : '');
    host.append(el); icons();
    const name = () => { const b = brainNow(), n = el.querySelector('.j21-name'); if (n) n.textContent = b ? b.group + ' · ' + String(b.label).split('/').pop() : 'Connect an AI'; };
    name(); brains().then(name).catch(() => { }); const btn = el.querySelector('button'); btn.onclick = () => brainMenu(btn, () => { name(); onBrain?.(brainNow()); });
    if (pictures) native.gen('state').then(g => { const list = (g?.models || []).filter(m => m.kind === 'image'), box = el.querySelector('.j21-pic'), sel = box?.querySelector('select'); if (!sel || !list.length) return;
      const via = m => { const v = (m.via || []).find(x => g.services?.some(sv => sv.id === x && sv.connected)) || (m.via || [])[0]; return m.name + (v ? ' · ' + (g.services?.find(sv => sv.id === v)?.name || v) : ''); };
      sel.innerHTML = list.map(m => '<option value="' + esc(m.id) + '"' + (m.id === g.defaults?.image ? ' selected' : '') + '>' + esc(via(m)) + '</option>').join(''); box.hidden = false;
      sel.onchange = e => { e.stopPropagation(); native.gen('setDefaults', { image: sel.value }).then(() => onPicture?.()).catch(x => status(plain(x))); }; sel.oninput = e => e.stopPropagation(); }).catch(() => { });
  }
  const engine = () => forced ? 'assistant' : local.available && localStorage.getItem(ENGINE_KEY) === 'claude-code' ? 'claude-code' : helper ? 'assistant' : 'key';
  const brain = req => globalThis.__chatQaV18 ? globalThis.__chatQaV18.reply(req) : engine() === 'claude-code' ? native.localAi('reply', req) : engine() === 'assistant' ? native.assistants('reply', forced ? { ...req, who: forced } : req) : native.chatAi(req);
  async function aiReady() { if (globalThis.__chatQaV18) return { company: 'Test AI', model: 'stand-in' };
    try { local.available = !!(await native.localAi?.('available')); } catch { local.available = false; }
    forced = null; try { await brains(); const b = brainSaved() && brainNow(); if (b?.kind === 'assistant') { forced = b.id; helper = true; try { apps = await native.handoffApps?.() || []; } catch { apps = []; } return { company: b.group, model: b.label, local: true, helper: true }; } } catch { }
    try { apps = await native.handoffApps?.() || []; } catch { apps = []; }
    if (engine() === 'claude-code') { try { local.status = await native.localAi('status'); } catch { local.status = null; } return local.status?.signedIn ? { company: 'Claude Code', model: 'your Claude plan', local: true } : null; } helper = false; try { const s = await native.aiState(); const sv = (s.services || []).find(x => x.id === s.provider); if (sv && sv.saved && sv.model) return { company: sv.company || sv.name, model: sv.model }; } catch { }
    try { const st = await native.assistants?.('state'), a = st?.agents.find(x => x.state === 'ready' && x.chat && x.id === st.agent) || st?.agents.find(x => x.state === 'ready' && x.chat); if (a) { helper = true; return { company: a.name, model: a.modelLabel, local: true, helper: true }; } } catch { } return null; }

  // ---------- page ----------
  async function page() {
    chats = loadAll(); ai = await aiReady();
    // the open chat keeps its place; made shots are kept with it (they were paid for)
    chat = (chat && chats.find(c => c.id === chat.id)) || chat || (chats[0] && !chats[0].plan?.done ? chats[0] : fresh());
    render();
  }
  function render() {
    const root = q('#v-content'); if (!root || window.__routeV15 !== 'chat') return;
    const list = chats.length ? chats.map(c => '<li><button class="c18-item' + (c.id === chat.id ? ' on' : '') + '" data-c="open" data-id="' + esc(c.id) + '"><strong>' + esc(c.plan?.title || firstWords(c) || 'New chat') + '</strong><span>' + esc(new Date(c.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })) + (c.saved ? ' · saved plan' : '') + '</span></button><button class="v-button quiet c18-del" data-c="del" data-id="' + esc(c.id) + '" aria-label="Delete chat">' + ic('trash-2') + '</button></li>').join('') : '<li class="v-muted c18-none">Your chats appear here.</li>';
    root.innerHTML = '<div class="c18">'
      + '<aside class="c18-list"><button class="v-button quiet c21-home" data-c="home">' + ic('arrow-left') + ' Home</button><button class="v-button primary" data-c="new">' + ic('plus') + ' New chat</button><ul>' + list + '</ul></aside>'
      + '<section class="c18-chat" aria-label="Chat">' + (ai ? chatPane() : noAi()) + '</section>'
      + '<aside class="c18-plan" aria-label="Video plan">' + planPane() + '</aside></div>';
    icons(); const log = q('.c18-log'); if (log) log.scrollTop = log.scrollHeight;
    const form = q('#c18-form'); if (form) form.onsubmit = e => e.preventDefault();
    const box = q('#c18-input'); if (box) { box.focus({ preventScroll: true }); box.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }; box.oninput = () => { box.style.height = 'auto'; box.style.height = Math.min(220, box.scrollHeight) + 'px'; }; }
  }
  const firstWords = c => (c.messages?.find(m => m.role === 'you')?.text || '').slice(0, 48);
  function noAi() {
    return '<div class="c18-empty"><div class="c18-mark">' + ic('sparkle') + '</div><h2>Chat with your own AI</h2><p>Connect Anthropic, OpenAI or Google with your own key to brainstorm, write the script and plan the video here. Each message is sent with your key and billed to your account.</p><button class="v-button primary" data-c="settings">Open AI and tools</button>' + handoffHTML() + localHTML() + '</div>';
  }
  // Chat in an assistant app you already use: Video Catter is connected to it (Assistant apps, MCP), so its own plan pays
  function handoffHTML() {
    if (!apps.length) return '';
    return '<div class="c19-handoff"><p class="v-muted">Or chat in an assistant app you already use. Your message is copied, paste it there.</p><div class="c18-acts">' + apps.map(a => '<button class="v-button" data-c="handoff" data-app="' + esc(a.id) + '">' + ic('external-link') + ' Open in ' + esc(a.name) + '</button>').join('') + '</div></div>';
  }
  function localHTML() {
    if (!local.available) return '';
    if (engine() !== 'claude-code') return '<div class="c19-local"><button class="v-button quiet" data-c="engine" data-engine="claude-code">' + ic('terminal') + ' Use Claude Code on this Mac (test build)</button></div>';
    const st = local.status;
    if (!st?.cli) return '<div class="c19-local"><p class="v-muted">Claude Code was not found on this Mac.</p><button class="v-button quiet" data-c="engine" data-engine="key">Use my key instead</button></div>';
    return '<div class="c19-local"><p class="v-muted">Claude Code is on this Mac but not signed in. Sign in once with your Claude plan: the command is copied, paste it in Terminal and follow the browser.</p><div class="c18-acts"><button class="v-button primary" data-c="local-signin">' + ic('log-in') + ' Sign in to Claude Code</button><button class="v-button" data-c="local-check">Check again</button><button class="v-button quiet" data-c="engine" data-engine="key">Use my key instead</button></div></div>';
  }
  function handoffText() {
    const p = chat?.plan || {}, last = [...(chat?.messages || [])].reverse().find(m => m.role === 'you')?.text || '';
    const filled = Object.fromEntries(Object.entries(p).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length))), plan = Object.keys(filled).length ? '\n\nMy plan so far:\n' + JSON.stringify(filled, null, 2).slice(0, 12000) : '';
    return 'Use the video-catter tools to help me make a video in Video Catter. Start with list_projects.' + (last ? '\n\n' + last : '') + plan;
  }
  function chatPane() {
    const msgs = chat.messages.map((m, i) => '<div class="c18-msg ' + m.role + '">' + (m.role === 'ai' ? '<span class="c18-who">' + ic('sparkle') + '</span>' : '') + '<div class="c18-bubble">' + fmtText(m.text) + (m.note ? '<small class="c18-note">' + esc(m.note) + '</small>' : '') + '</div></div>'
      + (m.role === 'ai' && i === chat.messages.length - 1 && m.choices?.length && !busy ? '<div class="c18-choices">' + m.choices.map(c => '<button class="c18-chip" data-c="choice">' + esc(c) + '</button>').join('') + '</div>' : '')
      + (m.role === 'ai' && i === chat.messages.length - 1 && !busy && stageNow() === 'video' && chat.plan.path && chat.plan.path !== 'generate' ? '<div class="c18-ready">' + videoCard() + '</div>' : '')).join('');
    const welcome = chat.messages.length ? '' : '<div class="c18-hello"><h2>What do you want to make?</h2><p class="v-muted">Start from a rough thought. Your AI (' + esc(ai.company) + ') helps with the idea, the script and the storyboard, and the plan on the right fills in as you talk.</p><div class="c18-choices">' + STARTERS.map(s => '<button class="c18-chip" data-c="choice">' + esc(s) + '</button>').join('') + '</div></div>';
    return '<div class="c18-log" aria-live="polite">' + welcome + msgs + (busy ? '<div class="c18-msg ai"><span class="c18-who">' + ic('sparkle') + '</span><div class="c18-bubble c18-typing"><span></span><span></span><span></span></div></div>' : '') + '</div>'
      + (err ? '<p class="j-error c18-err" role="alert">' + esc(err) + '</p>' : '')
      + '<form class="c18-compose" id="c18-form"><textarea id="c18-input" class="v-input" rows="1" maxlength="6000" placeholder="Describe your idea, paste a script, or answer the question" aria-label="Message"' + (busy ? ' disabled' : '') + '></textarea>'
      + (busy ? '<button type="button" class="v-button" data-c="stop" aria-label="Stop">' + ic('circle-stop') + '</button>' : '<button type="button" class="v-button primary" data-c="send" aria-label="Send">' + ic('send-horizontal') + '</button>') + '</form>'
      + '<small class="c18-foot v-muted"><button type="button" class="h21-model c21-model" data-c="model" aria-haspopup="menu">' + ic('cpu') + '<span>' + esc(ai.company) + ' · ' + esc(ai.model) + '</span>' + ic('chevron-down') + '</button>' + (ai.local ? ' on this Mac' : ' your key')
      + (local.available && !ai.helper ? ' · <button type="button" class="c19-link" data-c="engine" data-engine="' + (ai.local ? 'key' : 'claude-code') + '">' + (ai.local ? 'Use my key' : 'Use Claude Code') + '</button>' : '')
      + (apps.length ? ' · ' + apps.map(a => '<button type="button" class="c19-link" data-c="handoff" data-app="' + esc(a.id) + '">Open in ' + esc(a.name) + '</button>').join(' · ') : '') + '</small>';
  }
  // Paragraphs, simple lists and bold; everything else is shown as typed
  function fmtText(t) {
    const lines = esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').split('\n'); let html = '', inList = false;
    for (const l of lines) { const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l); if (m) { if (!inList) { html += '<ul>'; inList = true; } html += '<li>' + m[1] + '</li>'; continue; } if (inList) { html += '</ul>'; inList = false; } if (l.trim()) html += '<p>' + l + '</p>'; }
    return html + (inList ? '</ul>' : '');
  }

  // ---------- plan ----------
  /* 0.20 (phase 4): the reference the person added, as it was measured: a contact sheet and the numbers the AI plans from */
  function referenceCard() {
    const r = chat.attachments?.reference; if (!r) return '';
    const a = r.analysis;
    if (!a) return '<section class="c20-ref"><header>' + ic('copy') + '<h3>Reference</h3></header><p class="v-muted">' + (r.reading ? ic('loader') + ' Reading ' + esc(r.name) + ': shots, pacing, faces and text, sound and words…' : r.error ? esc(r.error) : esc(r.name)) + '</p></section>';
    const facts = [[a.pacing.shots + ' shots', 'average ' + a.pacing.average_shot + ' s'], [a.pacing.cuts_per_10s + ' cuts', 'per 10 s'], a.picture ? [Math.round(a.picture.text_share * 100) + '%', 'with text on screen'] : null, a.sound.speech ? [a.sound.speech.words_per_second + ' words', 'a second'] : a.sound.tempo_bpm ? [a.sound.tempo_bpm + ' BPM', 'music'] : null].filter(Boolean);
    return '<section class="c20-ref"><header>' + ic('copy') + '<h3>Reference</h3><span class="v-muted v-small">' + esc(a.name) + ' · ' + a.duration + ' s</span></header>' + (r.sheet ? '<img src="' + esc(r.sheet) + '" alt="Two frames from every shot of the reference">' : '') + '<div class="c20-facts">' + facts.map(([b, t]) => '<span><b>' + esc(b) + '</b>' + esc(t) + '</span>').join('') + '</div><div class="c21-refacts"><button type="button" class="v-button quiet" data-c="ref-recipe"' + (r.recipe ? ' disabled' : '') + '>' + ic(r.recipe ? 'check' : 'bookmark-plus') + (r.recipe ? ' Saved as the recipe "' + esc(r.recipe) + '"' : ' Save this look as a recipe') + '</button></div></section>';
  }
  async function readReference(r) {
    r.reading = true; render();
    try { const a = await native.referenceV20(r.id); r.analysis = { name: a.name, duration: a.duration, pacing: a.pacing, hook: a.hook, picture: a.picture, sound: { loudness: a.sound.loudness, tempo_bpm: a.sound.tempo_bpm, speech: a.sound.speech ? { words_per_second: a.sound.speech.words_per_second, longest_pause: a.sound.speech.longest_pause } : null }, summary: a.summary }; r.sheet = a.sheet || null; }
    catch (e) { r.error = 'The reference could not be read: ' + plain(e); }
    r.reading = false; persist(); render();
  }
  function planPane() {
    const p = chat.plan, now = stageNow(), at = STAGES.findIndex(s => s[0] === now);
    const steps = '<ol class="j-steps c18-steps">' + STAGES.map(([id, n], i) => '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '">' + (i < at ? ic('check') : '<b>' + (i + 1) + '</b>') + esc(n) + '</li>').join('') + '</ol>';
    const card = (id, body, ready) => { const [, name, icon] = STAGES.find(s => s[0] === id), locked = !!chat.locked[id], open = STAGES.findIndex(s => s[0] === id) <= at;
      return '<section class="c18-card' + (locked ? ' locked' : '') + (open ? '' : ' later') + '" data-stage="' + id + '"><header>' + ic(icon) + '<h3>' + name + '</h3>' + (id === 'video' || !open ? '' : locked ? '<button class="v-button quiet" data-c="unlock" data-stage="' + id + '">' + ic('lock') + ' Locked</button>' : '<button class="v-button" data-c="lock" data-stage="' + id + '"' + (ready ? '' : ' disabled') + '>' + ic('check') + ' Looks good</button>') + '</header>' + (open ? body : '<p class="v-muted">Opens after ' + STAGES[STAGES.findIndex(s => s[0] === id) - 1][1].toLowerCase() + '.</p>') + '</section>'; };
    const ro = id => chat.locked[id] ? ' readonly' : '';
    const idea = p.idea || p.title ? '<label class="j-mini"><span>Title</span><input class="v-input" data-f="title" maxlength="80" value="' + esc(p.title || '') + '"' + ro('idea') + '></label><label class="j-mini"><span>Idea</span><textarea class="v-input" data-f="idea" rows="3" maxlength="1200"' + ro('idea') + '>' + esc(p.idea || '') + '</textarea></label>'
      + '<div class="c18-facts">' + seg('shape', [['9:16', '9:16'], ['16:9', '16:9'], ['1:1', '1:1']], p.shape || '9:16', chat.locked.idea) + seg('language', [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'Hindi']], p.language || 'en', chat.locked.idea) + '<label class="c18-len"><input class="v-input" type="number" min="5" max="600" step="5" data-f="length_seconds" value="' + esc(p.length_seconds || 60) + '"' + ro('idea') + '> s</label></div>' + (p.platform ? '<small class="v-muted">For ' + esc(p.platform) + '</small>' : '')
      : '<p class="v-muted">Tell the AI what you have in mind, or ask it for ideas.</p>';
    const script = p.script ? '<textarea class="v-input c18-script" data-f="script" rows="8" maxlength="12000"' + ro('script') + '>' + esc(p.script) + '</textarea><small class="v-muted">' + words(p.script) + ' words · about ' + fmtLen(Math.round(words(p.script) / 2.5)) + (p.length_seconds ? ' (aim ' + fmtLen(p.length_seconds) + ')' : '') + '</small>' : '<p class="v-muted">Ask for a script, or paste your own in the chat.</p>';
    const look = '<div class="c18-paths" role="radiogroup">' + Object.entries(PATHS).map(([k, [icon, n, d]]) => '<label class="c18-path' + (p.path === k ? ' on' : '') + '"><input type="radio" name="c18-path" value="' + k + '"' + (p.path === k ? ' checked' : '') + (chat.locked.look ? ' disabled' : '') + '>' + ic(icon) + '<span><b>' + n + '</b><small>' + d + '</small></span></label>').join('') + '</div>';
    const shots = (p.shots || []).length ? '<ol class="c18-shots">' + p.shots.map((s, i) => '<li><b>' + (i + 1) + '</b><div><textarea class="v-input" data-shot="' + i + '" data-k="text" rows="2" maxlength="400" aria-label="Shot ' + (i + 1) + ' words"' + ro('storyboard') + '>' + esc(s.text) + '</textarea><textarea class="v-input c18-visual" data-shot="' + i + '" data-k="visual" rows="2" maxlength="800" aria-label="Shot ' + (i + 1) + ' picture"' + ro('storyboard') + '>' + esc(s.visual) + '</textarea>' + shotMedia(i) + '</div>' + (chat.locked.storyboard ? '' : '<button class="v-button quiet" data-c="delshot" data-i="' + i + '" aria-label="Delete shot ' + (i + 1) + '">' + ic('x') + '</button>') + '</li>').join('') + '</ol>' : '<p class="v-muted">Ask the AI to split the script into shots.</p>';
    return '<div class="c18-planhead"><h2>' + esc(p.title || 'Your video plan') + '</h2><button class="v-button quiet" data-c="save">' + ic('save') + (chat.saved ? ' Saved' : ' Save plan') + '</button></div>' + steps + referenceCard()
      + card('idea', idea, !!(p.idea || p.title)) + card('script', script, !!p.script) + card('look', look, !!p.path)
      + (p.path === 'record' ? '' : card('storyboard', shots, (p.shots || []).length > 0)) + card('video', videoCard(), false);
  }
  const seg = (f, list, v, dis) => '<div class="j-seg" role="radiogroup">' + list.map(([k, l]) => '<label><input type="radio" name="c18-' + f + '" data-f="' + f + '" value="' + k + '"' + (k === v ? ' checked' : '') + (dis ? ' disabled' : '') + '><span>' + l + '</span></label>').join('') + '</div>';
  function shotMedia(i) { const m = chat.shotsMedia?.[i]; if (!m) return making?.i === i ? '<small class="c18-making">' + ic('loader') + ' Making…</small>' : ''; return m.kind === 'video' ? '<video class="c18-thumb" src="' + esc(m.url) + '#t=0.1" muted playsinline preload="metadata"></video>' : '<img class="c18-thumb" src="' + esc(m.url) + '" alt="">'; }
  function videoCard() {
    const p = chat.plan;
    const files = chat.attachments?.footage || [], has = files.length ? '<p class="v-muted">' + files.length + ' clip' + (files.length > 1 ? 's' : '') + ' added: ' + files.slice(0, 3).map(f => esc(f.name)).join(', ') + '</p>' : '';
    /* 0.21: the kind of video (it fixes the pacing, the text look and the captions of the first cut) and the basics that run before the AI */
    const K = globalThis.kindsV21, kindRow = K ? '<div class="c21-kind"><label><span>Kind of video</span><select class="v-select" data-c21="kind" aria-label="Kind of video">' + K.KINDS.map(k => '<option value="' + k.id + '"' + (k.id === (p.kind || 'reel') ? ' selected' : '') + '>' + esc(k.name) + '</option>').join('') + '</select></label><label class="c21-sw"><span>Basics: pauses, colour, voice</span><input type="checkbox" role="switch" data-c21="basics"' + (chat.basics !== false ? ' checked' : '') + '></label></div>' : '';
    if (p.path === 'footage') return (has || '<p class="v-muted">Add your clips, then choose how to cut them.</p>') + kindRow + '<div class="c18-acts">' + (() => { /* 0.21: the main button follows the plan: a talking-head style only when the AI picked one, otherwise the first cut in the editor */ const main = p.style_id === 'sim-things' ? 'sim' : p.style_id === 'podcast-edit' ? 'podcast' : 'edit', b = { edit: ['go-edit', 'film', 'Edit my footage'], podcast: ['go-podcast', 'mic', 'Podcast style edit'], sim: ['go-sim', 'scissors', 'Sim Things'] }; return [main, ...Object.keys(b).filter(k => k !== main)].map(k => '<button class="v-button' + (k === main ? ' primary' : '') + '" data-c="' + b[k][0] + '">' + ic(b[k][1]) + ' ' + b[k][2] + '</button>').join(''); })() + '</div>';
    if (p.path === 'style' || p.path === 'animated') { const id = p.style_id || (p.path === 'animated' ? 'paper-collage' : ''), st = id ? styleInfo(id) : null;
      if (!id) return '<p class="v-muted">Your AI picks a style once the look is decided, or choose one yourself.</p><div class="c18-acts"><button class="v-button" data-c="go-browse">' + ic('layout-grid') + ' Browse styles</button></div>';
      return '<div class="c20-style">' + (st?.thumb ? '<img src="' + esc(st.thumb) + '" alt="">' : '') + '<div><b>' + esc(st?.name || id) + '</b><span class="v-muted">' + esc(st?.short || st?.summary || '') + '</span></div></div><p class="v-muted">It opens with your script filled in; you check its storyboard before it renders.</p><div class="c18-acts"><button class="v-button primary" data-c="go-style">' + ic('wand-sparkles') + ' Make it</button><button class="v-button" data-c="go-browse">' + ic('layout-grid') + ' Another style</button></div>'; }
    if (p.path === 'record') return '<p class="v-muted">Record with the script beside you, or keep the plan for later.</p><div class="c18-acts"><button class="v-button primary" data-c="go-record">' + ic('screen-share') + ' Open screen recorder</button><button class="v-button" data-c="save">' + ic('save') + ' Save plan</button></div>';
    if (p.path === 'generate') { const n = (p.shots || []).length, done = (chat.shotsMedia || []).filter(Boolean).length;
      return '<div class="j-field"><span>Each shot as</span>' + seg('shotkind', [['video', 'Video clip'], ['image', 'Picture']], chat.shotKind || 'video', !!making) + '</div><p class="v-muted">' + (n ? done + ' of ' + n + ' shots made. Each one is made by your connected tool and billed to your account.' : 'The storyboard needs shots first.') + '</p><div class="c18-acts">'
        + (making ? '<button class="v-button" data-c="stopmake">' + ic('circle-stop') + ' Stop</button>' : '<button class="v-button' + (done < n ? ' primary' : '') + '" data-c="go-generate"' + (n ? '' : ' disabled') + '>' + ic('sparkles') + (done ? ' Make the rest' : ' Make the shots') + '</button>')
        + '<button class="v-button' + (done && done === n ? ' primary' : '') + '" data-c="go-assemble"' + (done && !making ? '' : ' disabled') + '>' + ic('clapperboard') + ' Create the video</button></div>'; }
    return '<p class="v-muted">Choose a look first.</p>';
  }

  // ---------- talking ----------
  async function send(text) {
    if (busy || !ai) return; const box = q('#c18-input'); text = String(text ?? box?.value ?? '').trim(); if (!text) return;
    chat.messages.push({ role: 'you', text: text.slice(0, 6000) }); err = ''; busy = true; render();
    try {
      const r = await brain({ history: chat.messages.map(m => ({ role: m.role, text: m.text })), plan: planForAi(), locked: lockedFields() });
      const patch = clean(r.patch), changed = applyPatch(patch);
      chat.messages.push({ role: 'ai', text: r.text || (r.choices?.length ? 'Pick one, or write your own.' : 'I updated the plan.'), choices: Array.isArray(r.choices) ? r.choices.slice(0, 4) : [], note: changed.length ? 'Updated in the plan: ' + changed.join(', ') : '' });
    } catch (e) { err = plain(e); if (err === 'Stopped.') err = ''; }
    busy = false; persist(); render();
  }
  const planForAi = () => { const { shots, ...rest } = chat.plan, at = chat.attachments || {}; return { ...rest, shots: (shots || []).map(({ text, visual, seconds }) => ({ text, visual, seconds })), ...(at.footage?.length ? { footage_added: at.footage.map(f => ({ name: f.name, kind: f.kind, seconds: Math.round(f.duration || 0), speech: !!f.hasAudio })) } : {}), ...(at.reference ? { reference_video: at.reference.analysis ? { name: at.reference.name, measured: at.reference.analysis.summary, note: 'The person wants a film like this one. These facts were measured from it. Plan to match its pacing, opening, use of text and sound, with the person\'s own topic: write the recipe (6 to 10 rules that survive a change of topic) into the idea, and follow it in the script and storyboard. Pick the style whose look is closest. Never name the channel or people in it.' } : { name: at.reference.name, seconds: Math.round(at.reference.duration || 0), note: 'The person wants a film like this one. It could not be measured; ask what they like about it (pace, look, text, sound) and follow that.' } } : {}) }; };
  const NAMES = { title: 'title', idea: 'idea', platform: 'platform', length_seconds: 'length', shape: 'shape', language: 'language', script: 'script', path: 'look', shots: 'storyboard' };
  function applyPatch(patch) {
    const locked = lockedFields(), changed = [];
    for (const [k, v] of Object.entries(patch)) { if (locked.includes(k)) continue; if (JSON.stringify(chat.plan[k]) === JSON.stringify(v)) continue; chat.plan[k] = v; if (k === 'shots') chat.shotsMedia = []; changed.push(NAMES[k] || k); }
    return [...new Set(changed)];
  }

  // ---------- handing over ----------
  async function toStyles(then) {
    const nav = q('.v-nav [data-route=styles]'); nav?.click(); await globalThis.stylesJ?.loading?.catch?.(() => { }); return then();
  }
  const projectName = () => (chat.plan.title || firstWords(chat) || 'AI video').slice(0, 80);
  async function openProject(id) { await window.nativeShell.workspace.open(id); q('.v-nav [data-route=editor]')?.click();
    /* 0.20 (phase 3): footage from the conversation: the plan becomes the first note in Ask AI, so the AI makes the first cut when the person presses Re-edit */
    if (chat?.firstCut && chat.projectId === id) { chat.firstCut = false; persist(); setTimeout(() => { try { const p = chat.plan, len = window.visorEditor?.get ? window.draftModelV13?.duration?.(window.visorEditor.get()) : null;
      window.feedbackV17?.addNote(['Make the first cut of this film from the clips, following the plan.', globalThis.kindsV21?.byId(p.kind) ? 'Kind of video: ' + globalThis.kindsV21.byId(p.kind).name + '.' : '', p.idea ? 'Idea: ' + p.idea : '', p.length_seconds ? 'Length: about ' + p.length_seconds + ' s.' : '', p.shape ? 'Shape: ' + p.shape + '.' : '', p.script ? 'What it should say (keep the best take of each line, cut the rest): ' + p.script : '', p.style_id ? 'Style: ' + p.style_id + '.' : ''].filter(Boolean).join(' ').slice(0, 1000), 0, len || null);
      window.feedbackV17?.open(); } catch { } }, 900); } }
  async function goEdit() {
    let got = chat.attachments?.footage?.length ? chat.attachments.footage : null; if (!got) try { got = await native.pick(['video', 'image', 'audio']); } catch (e) { err = plain(e); return render(); }
    const list = (got || []).filter(a => ['video', 'image', 'audio'].includes(a.kind)); if (!list.length) return;
    try { const d = C().commands.create_draft({ name: projectName(), assets: list, canvas: chat.plan.shape || '9:16', style: 'Chat with AI' }); chat.plan.done = true; chat.projectId = d.project_id; chat.firstCut = true; try { localStorage.setItem('vc-made-' + d.project_id, JSON.stringify({ kind: chat.plan.kind || 'reel', basics: chat.basics !== false })); } catch { } persist(); await openProject(d.project_id); }
    catch (e) { err = plain(e); render(); }
  }
  async function generate() {
    const p = chat.plan, shots = p.shots || []; chat.shotsMedia = chat.shotsMedia || []; err = '';
    const kind = chat.shotKind === 'image' ? 'image' : 'video', aspect = p.shape || '9:16';
    for (let i = 0; i < shots.length; i++) {
      if (chat.shotsMedia[i]) continue; if (!making) making = { i }; making.i = i; render();
      let r; try { r = await window.toolsV17.make(kind, shots[i].visual || shots[i].text, { aspect, seconds: Math.round(shots[i].seconds || 5) }); }
      catch (e) { err = 'Shot ' + (i + 1) + ': ' + plain(e); break; }
      if (!making) break; if (!r) { err = 'Connect a ' + (kind === 'video' ? 'video' : 'picture') + ' tool in Settings > AI and tools to make the shots.'; break; }
      const m = r.media?.[0]; chat.shotsMedia[i] = m ? { id: m.id, name: m.name, kind: m.kind, url: m.url, duration: m.duration, width: m.width, height: m.height } : null; persist();
    }
    making = null; render();
  }
  async function assemble() {
    const list = (chat.shotsMedia || []).filter(Boolean); if (!list.length) return;
    try {
      const cmd = C().commands, d = cmd.create_draft({ name: projectName(), assets: list, canvas: chat.plan.shape || '9:16', style: 'Chat with AI' });
      // a picture shot lasts as long as the storyboard says
      if (chat.shotKind === 'image') cmd.build_timeline({ project_id: d.project_id, replace: true, shots: list.map((m, i) => ({ asset_id: m.id, seconds: chat.plan.shots[i]?.seconds || 4, transition: i ? 'dissolve' : 'cut' })) });
      chat.plan.done = true; chat.projectId = d.project_id; persist(); await openProject(d.project_id);
    } catch (e) { err = plain(e); render(); }
  }
  function prompter() {
    q('#c18-prompter')?.remove(); if (!chat.plan.script) return;
    const el = document.createElement('aside'); el.id = 'c18-prompter'; el.className = 'c18-prompter'; el.setAttribute('aria-label', 'Script');
    el.innerHTML = '<header><b>Script</b><button class="v-button quiet" aria-label="Close script">' + ic('x') + '</button></header><div>' + fmtText(chat.plan.script) + '</div>';
    el.querySelector('button').onclick = () => el.remove(); (q('#visor-app') || document.body).append(el); icons();
    const gone = () => { if (window.__routeV15 !== 'record') { el.remove(); document.removeEventListener('click', later, true); } }, later = () => setTimeout(gone, 50); document.addEventListener('click', later, true);
  }

  // ---------- actions ----------
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-c]'); if (!b || !b.closest('#v-content') || window.__routeV15 !== 'chat') return; const a = b.dataset.c;
    if (a === 'send') return send();
    if (a === 'home') return window.nativeShell.route('home');
    if (a === 'model') return brainMenu(b, () => page());
    if (a === 'choice') return send(b.textContent);
    if (a === 'stop') { if (engine() === 'claude-code') native.localAi('cancel'); else if (engine() === 'assistant') native.assistants('cancel'); else native.chatAiCancel(); return; }
    if (a === 'engine') { localStorage.setItem(ENGINE_KEY, b.dataset.engine === 'claude-code' ? 'claude-code' : 'key'); err = ''; return page(); }
    if (a === 'local-check') return page();
    if (a === 'local-signin') return native.localAi('signIn').then(() => status('Command copied. Paste it in Terminal, finish in the browser, then press Check again.')).catch(e => { err = plain(e); render(); });
    if (a === 'handoff') { const id = b.dataset.app, name = apps.find(x => x.id === id)?.name || 'the app'; return native.handoff(id, handoffText()).then(() => status('Message copied. Paste it in ' + name + '.')).catch(e => { err = plain(e); render(); }); }
    if (a === 'new') { if (busy) return; chat = fresh(); err = ''; return render(); }
    if (a === 'open') { if (busy) return; chat = chats.find(c => c.id === b.dataset.id) || chat; err = ''; return render(); }
    if (a === 'del') { const c = chats.find(x => x.id === b.dataset.id); if (!c || !confirm('Delete the chat “' + (c.plan?.title || firstWords(c) || 'New chat') + '”? This cannot be undone.')) return; chats = chats.filter(x => x.id !== c.id); saveAll(chats); if (chat.id === c.id) chat = chats[0] || fresh(); return render(); }
    if (a === 'settings') return window.openSettingsV17?.('ai');
    if (a === 'lock' || a === 'unlock') { chat.locked[b.dataset.stage] = a === 'lock'; persist(); return render(); }
    if (a === 'ref-recipe') { const r = chat.attachments?.reference; if (!r?.analysis || r.recipe) return; /* 0.21: the reference's measured pacing and opening, kept for later films */
      try { const rec = globalThis.kindsV21.recipeFromReference(r.analysis, chat.plan?.kind || '', ''); await native.wish('workflow', 'put', rec); r.recipe = rec.name; persist(); status('Saved. Ask for "the ' + rec.name + ' recipe" in any later video.'); } catch (e) { status('The recipe could not be saved: ' + plain(e)); } return render(); }
    if (a === 'save') { chat.saved = true; persist(); status('Plan saved. It stays under Home.'); return render(); }
    if (a === 'delshot') { chat.plan.shots.splice(+b.dataset.i, 1); chat.shotsMedia?.splice(+b.dataset.i, 1); persist(); return render(); }
    if (a === 'go-podcast') return toStyles(() => globalThis.podcastV17?.start({ script: chat.plan.script, shape: chat.plan.shape === '16:9' ? '16:9' : '9:16', language: chat.plan.language, name: projectName() }));
    if (a === 'go-edit') return goEdit();
    if (a === 'go-style' || a === 'go-animated') { const id = chat.plan.style_id || 'paper-collage'; return toStyles(async () => { const ok = await globalThis.stylesJ.openWith(id, { topic: chat.plan.title || chat.plan.idea, script: chat.plan.script, shape: chat.plan.shape, length: chat.plan.length_seconds, language: chat.plan.language, reference: chat.attachments?.reference || null }); if (!ok) status('That style is not available. Pick another one.'); }); }
    if (a === 'go-browse') return toStyles(() => globalThis.stylesJ.page());
    if (a === 'go-sim') return toStyles(() => globalThis.simThingsV25?.start({ script: chat.plan.script, name: projectName(), files: chat.attachments?.footage || [] }));
    if (a === 'go-record') { q('.v-nav [data-route=record]')?.click(); setTimeout(prompter, 60); return; }
    if (a === 'go-generate') return generate();
    if (a === 'stopmake') { making = null; native.toolsCancel?.(); return render(); }
    if (a === 'go-assemble') return assemble();
  });
  // typing in the plan saves it; radio buttons re-draw
  document.addEventListener('input', e => {
    const t = e.target; if (!t.closest?.('.c18-plan') || !chat) return;
    if (t.dataset.shot != null) { const s = chat.plan.shots[+t.dataset.shot]; if (s) s[t.dataset.k] = t.value.slice(0, t.dataset.k === 'text' ? 400 : 800); }
    else if (t.dataset.f && t.type !== 'radio') { chat.plan[t.dataset.f] = t.type === 'number' ? Math.min(600, Math.max(5, +t.value || 60)) : t.value; }
    clearTimeout(document.__c18t); document.__c18t = setTimeout(persist, 400);
  });
  document.addEventListener('change', e => { const k = e.target?.dataset?.c21; if (k && chat) { if (k === 'kind') chat.plan.kind = e.target.value; else if (k === 'basics') chat.basics = e.target.checked; persist(); return; }
    const t = e.target; if (!t.closest?.('.c18-plan') || !chat || t.type !== 'radio') return;
    if (t.name === 'c18-path') chat.plan.path = t.value; else if (t.name === 'c18-shotkind') { chat.shotKind = t.value; chat.shotsMedia = []; } else if (t.dataset.f) chat.plan[t.dataset.f] = t.value;
    persist(); render();
  });

  /* 0.20 (phase 3): Home's prompt box starts a conversation here, with the clips or the reference the person added */
  async function startWith({ text = '', footage = [], reference = null, kind = '', basics = true } = {}) {
    await page(); chat = fresh(); if (globalThis.kindsV21?.byId(kind)) chat.plan.kind = kind; chat.basics = basics !== false; chat.attachments = { footage: (footage || []).slice(0, 60), reference: reference ? { id: reference.id, name: reference.name, duration: reference.duration, url: reference.url || '' } : null }; if (chat.attachments.footage.length) chat.plan.path = 'footage'; err = ''; render();
    if (chat.attachments.reference) await readReference(chat.attachments.reference); /* the AI plans from the measured facts */
    if (!ai) return; const t = String(text || '').trim() || (footage?.length ? 'Help me make a video from these clips.' : reference ? 'I want a video like this reference.' : ''); if (t) await send(t);
  }
  const forProject = id => { try { return (chats.length ? chats : loadAll()).find(c => c.projectId === id) || null; } catch { return null; } };
  async function openChat(id) { await page(); const c = chats.find(x => x.id === id); if (c) { chat = c; err = ''; render(); } }
  globalThis.chatV18 = { page, startWith, forProject, openChat, brains, brain: brainNow, brainMenu, setBrain, modelRows, recent: () => loadAll().filter(c => c.messages?.length || c.plan?.idea).map(c => ({ id: c.id, title: c.plan?.title || firstWords(c) || 'New chat', updated: c.updated })), state: () => ({ chat, busy, err, making, ai }), _clean: clean };
})();
