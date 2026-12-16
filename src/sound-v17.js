/* 0.17 (plan sections 2 and 3): My sound library and automatic sound design.
   Settings > Sound library: folders the person adds (indexed on this computer, nothing uploaded).
   Editor: a "My library" tab in Music & sound, and "Add sound effects" in the Audio panel, which places sounds on the
   frames where things happen (engines/sound-design.js). The assistant gets search_sounds and add_sound_effects. */
(() => {
  'use strict';
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => window.nativeShell?.icons?.() || globalThis.lucide?.createIcons?.({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const native = window.native, E = () => window.visorEditor, SD = () => window.soundDesignV17;
  const note = t => { try { window.nativeShell?.notify?.(t); } catch { } const st = q('#v-status'); if (st) st.textContent = t; };
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const CATS = ['Whoosh', 'Glitch', 'Riser', 'Impact', 'Pop', 'Click', 'Paper', 'Hit', 'Cash', 'Camera'];

  // ---------------------------------------------------------------- Settings > Sound library
  let busy = null;
  async function settingsBox(message) {
    const box = q('#v17-sound'); if (!box) return;
    let r; try { r = await native.soundFolders(); } catch (e) { box.innerHTML = '<h2>My sound library</h2><p class="v-muted">' + esc(plain(e)) + '</p>'; return; }
    const f = r.folders || [];
    box.innerHTML = '<h2>My sound library</h2><p class="v-muted">Folders of sound effects and music on this computer or a drive. Each file is read once here; nothing is uploaded or copied.</p>'
      + (f.length ? '<ul class="v17-folders">' + f.map(x => '<li><div><strong>' + esc(x.name) + '</strong><span class="v-muted">' + esc(x.path) + '</span><span class="v-small">' + (x.missing ? '<b class="v17-warn">Not connected</b> · ' : '') + x.count + ' sounds' + (x.kinds ? ' (' + (x.kinds.sfx || 0) + ' effects, ' + (x.kinds.music || 0) + ' music)' : '') + (x.errors ? ' · ' + x.errors + ' could not be read' : '') + (x.truncated ? ' · first 20,000 only' : '') + '</span></div><div class="v-row"><button class="v-button quiet" data-v17s="rescan" data-id="' + esc(x.id) + '"' + (x.missing || busy ? ' disabled' : '') + '>' + ic('refresh-cw') + ' Rescan</button><button class="v-button quiet" data-v17s="remove" data-id="' + esc(x.id) + '"' + (busy ? ' disabled' : '') + '>' + ic('trash-2') + ' Remove</button></div></li>').join('') + '</ul>' : '<p>No folders yet. The built-in sounds are used until you add one.</p>')
      + '<div id="v17-soundprog" class="v17-prog"' + (busy ? '' : ' hidden') + '><div class="j-bar"><i></i></div><span></span><button class="v-button quiet" data-v17s="cancel">Stop</button></div>'
      + '<div class="v-row"><select class="v-select" id="v17-soundkind" aria-label="What the folder holds"><option value="auto">Sound effects and music</option><option value="sfx">Sound effects</option><option value="music">Music</option></select><button class="v-button" data-v17s="add"' + (busy ? ' disabled' : '') + '>' + ic('folder-plus') + ' Add a folder…</button></div>'
      + (message ? '<p class="v-small">' + esc(message) + '</p>' : '');
    icons();
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-v17s]'); if (!b) return; e.preventDefault();
    const a = b.dataset.v17s;
    if (a === 'cancel') { native.soundCancel().catch(() => { }); return; }
    if (busy) return;
    const work = async (fn, done) => { busy = a; await settingsBox(); const p = q('#v17-soundprog'); if (p) p.hidden = false; try { const r = await fn(); busy = null; if (r !== null) await settingsBox(done); else await settingsBox(); } catch (err) { busy = null; await settingsBox(/Cancel/.test(plain(err)) ? 'Stopped. The library is as it was.' : plain(err)); } };
    if (a === 'add') return work(() => native.soundAddFolder(q('#v17-soundkind')?.value || 'auto'), 'Folder added.');
    if (a === 'rescan') return work(() => native.soundRescan(b.dataset.id), 'Rescanned.');
    if (a === 'remove') { if (!confirm('Remove this folder from the library? The files themselves are not touched.')) return; return work(() => native.soundRemoveFolder(b.dataset.id), 'Removed.'); }
  });
  native?.onSoundProgress?.(p => { const box = q('#v17-soundprog'); if (!box) return; box.hidden = false; const pct = p.total ? Math.round(100 * p.done / p.total) : 0; box.querySelector('i').style.width = pct + '%'; box.querySelector('span').textContent = (p.phase === 'listing' ? 'Finding files… ' : 'Reading sounds… ') + (p.total ? p.done + ' of ' + p.total : ''); });
  new MutationObserver(() => { const b = q('#v17-sound'); if (b && !b.dataset.filled) { b.dataset.filled = '1'; settingsBox(); } }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('focus', () => { if (q('#v17-sound')) settingsBox(); });

  // ---------------------------------------------------------------- Music & sound: "My library" tab
  let tabOn = false, query = '', cat = 'All', results = [], audio = null;
  async function libTab() {
    const box = q('#lib-h'); if (!box) return;
    let list = []; try { list = await native.soundSearch({ query, category: cat === 'All' ? undefined : cat, limit: 120, builtin: false }); } catch (e) { box.innerHTML = '<p class="v-muted">' + esc(plain(e)) + '</p>'; return; }
    results = list; let folders = []; try { folders = (await native.soundFolders()).folders; } catch { }
    const cats = ['All', ...new Set(list.map(x => x.category))];
    box.innerHTML = libTabs() + (folders.length ? '<div class="v17-libbar"><input type="search" class="v-input" id="v17-libq" placeholder="Search my sounds" value="' + esc(query) + '" aria-label="Search my sounds"><div class="vc-chips">' + cats.slice(0, 14).map(c => '<button type="button" class="vc-chip" data-v17cat="' + esc(c) + '" aria-pressed="' + (c === cat) + '">' + esc(c) + '</button>').join('') + '</div></div>'
      + (list.length ? '<ul class="v17-sounds">' + list.map((x, i) => '<li><button type="button" class="v-button quiet" data-v17play="' + i + '" aria-label="Play ' + esc(x.name) + '">' + ic('play') + '</button><span class="v17-sname">' + esc(x.name) + '</span><span class="v-muted">' + esc(x.category) + ' · ' + (x.duration < 60 ? x.duration.toFixed(1) + ' s' : clock(x.duration)) + '</span><button type="button" class="v-button" data-v17add="' + i + '">' + ic('plus') + ' Add</button></li>').join('') + '</ul>' : '<p class="v-muted">Nothing matches.</p>')
      : '<div class="v17-empty"><p>Add your own folders of sound effects and music in Settings.</p><button type="button" class="v-button" data-v17go="sounds">' + ic('folder-plus') + ' Open Sound library settings</button></div>');
    icons();
    const inp = q('#v17-libq'); if (inp) { inp.oninput = () => { query = inp.value; clearTimeout(inp.t); inp.t = setTimeout(() => libTab().then(() => { const i2 = q('#v17-libq'); if (i2) { i2.focus(); i2.setSelectionRange(i2.value.length, i2.value.length); } }), 200); }; }
  }
  const libTabs = () => '<div class="v17-libtabs" role="tablist"><button type="button" role="tab" data-v17tab="0" aria-selected="false">Built-in</button><button type="button" role="tab" data-v17tab="1" aria-selected="true">My library</button></div>';
  // add the tab switch to the built-in Music & sound window
  new MutationObserver(() => {
    const box = q('#lib-h'); if (!box) { tabOn = false; return; }
    if (!box.querySelector('.v17-libtabs') && !tabOn) { box.insertAdjacentHTML('afterbegin', libTabs().replace('aria-selected="false">Built-in', 'aria-selected="true">Built-in').replace('aria-selected="true">My library', 'aria-selected="false">My library')); }
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-v17tab],[data-v17cat],[data-v17play],[data-v17add],[data-v17go]'); if (!t) return;
    if (t.dataset.v17go) { e.preventDefault(); window.nativeShell?.closeModal?.(); window.openSettingsV17?.(t.dataset.v17go); return; }
    if (t.dataset.v17tab != null) { e.preventDefault(); if (t.dataset.v17tab === '1') { tabOn = true; libTab(); } else { tabOn = false; window.nativeMusic?.(); } return; }
    if (t.dataset.v17cat) { cat = t.dataset.v17cat; return libTab(); }
    if (t.dataset.v17play != null) { const x = results[+t.dataset.v17play]; if (!x) return; try { const a = await native.soundUse(x.id); if (audio) audio.pause(); audio = new Audio(a.url); audio.play().catch(() => { }); } catch (err) { note(plain(err)); } return; }
    if (t.dataset.v17add != null) { const x = results[+t.dataset.v17add]; if (!x) return; t.disabled = true; try { const a = await native.soundUse(x.id); note(addSound({ ...a, duration: a.duration || x.duration }, x.kind === 'music' ? 'music' : 'sfx', x)); } catch (err) { note(plain(err)); } t.disabled = false; }
  });
  // same placement as the built-in library: at the playhead, inside the edit; an effect peaks on the playhead
  function addSound(asset, kind, item) {
    const st = E().get(), sp = Number(st.speed) || 1, end = (st.clips || []).reduce((n, c) => n + (c.end - c.start), 0), dur = asset.duration || 1;
    const assets = [...st.assets.filter(x => x.id !== asset.id), asset];
    const hasMusic = !!st.music || (st.audioClips || []).some(x => x.role === 'music');
    if (kind === 'music' && !hasMusic) { E().patch({ assets, music: { asset: asset.id, name: asset.name, duck: true, start: 0, volume: 20 } }); return 'Music added.'; }
    let at = Math.max(0, (+st.time || 0) * sp - (kind === 'sfx' ? (item?.shape?.anchorAt ?? item?.peakAt ?? 0) : 0)); if (end > 0 && at >= end - .25) at = Math.max(0, end - Math.min(dur, end));
    const clip = { id: 'a' + crypto.randomUUID(), asset: asset.id, name: asset.name, start: +at.toFixed(3), end: +(at + (kind === 'music' && end > at ? Math.min(dur, end - at) : dur)).toFixed(3), sourceIn: 0, volume: kind === 'music' ? 20 : 56, ...(kind === 'music' ? { role: 'music', duck: true } : { sfx: true }) };
    E().patch({ assets, audioClips: [...(st.audioClips || []), clip] });
    return '"' + asset.name + '" added at ' + clock(at / sp) + '.';
  }

  // ---------------------------------------------------------------- automatic sound design
  // The engine asks the library synchronously, so the candidates are gathered first (one search per category).
  async function pool(style) {
    const cats = style === 'podcast' || style === 'paper-collage' ? CATS : CATS.filter(c => c !== 'Paper');
    const lists = await Promise.all(cats.map(c => native.soundSearch({ category: c, kind: 'sfx', limit: 40 }).catch(() => [])));
    const all = new Map(); lists.flat().forEach(x => all.set(x.id, x));
    const items = [...all.values()];
    return {
      size: items.length,
      search({ query = '', category, kind, minDuration, maxDuration, limit = 50, excludeIds } = {}) {
        const ex = new Set(excludeIds || []), words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
        return items.filter(x => !ex.has(x.id) && (!category || x.category === category) && (!kind || x.kind === kind) && (minDuration == null || x.duration >= minDuration) && (maxDuration == null || x.duration <= maxDuration))
          .map(x => { const hay = (x.name + ' ' + (x.tags || []).join(' ')).toLowerCase(); return { ...x, score: words.filter(w => hay.includes(w)).length + (x.builtin ? 0 : .5) }; })
          .sort((a, b) => b.score - a.score || a.duration - b.duration || String(a.id).localeCompare(String(b.id)))
          /* 0.20 "Prefer my sound library" (wish-timing-v20.js): the person's own sounds when any fits, built-in ones only when none does */
          .filter((x, i, all) => !window.preferMySoundsV20?.() || !x.builtin || !all.some(y => !y.builtin)).slice(0, limit);
      }
    };
  }
  const styleOf = st => { const p = (window.nativeShell?.workspace?.list?.() || []).find(x => x.active); const s = String(p?.style || st?.styleName || '').toLowerCase(); return /podcast/.test(s) ? 'podcast' : /paper/.test(s) ? 'paper-collage' : 'default'; };
  async function design(state, { style, density = 'normal', remove = false, preview = false } = {}) {
    if (!SD()) throw Error('Sound design is not loaded.');
    const why = SD().lockReason(state); if (why && !preview) throw Error(why);
    if (remove) { const s = structuredClone(state), r = SD().apply(s, []); return { state: s, result: r }; }
    const lib = await pool(style), fps = window.exportFpsV15?.(state, 'Automatic') || 30;
    const p = SD().plan(state, lib, { style, density, fps });
    if (preview) return { plan: p };
    const assets = new Map();
    for (const id of [...new Set(p.placements.map(x => x.itemId))]) { try { assets.set(id, await native.soundUse(id)); } catch { } }
    const s = structuredClone(state);
    const r = SD().apply(s, p.placements, { assetFor: it => { const a = assets.get(it.id); return a ? { ...a, kind: 'audio', name: it.name || a.name } : null; } });
    return { state: s, result: r, plan: p, librarySize: lib.size };
  }
  window.soundV17 = { design, pool };

  // The Audio panel button
  function panelButton() {
    const p = q('#vv-editor .ed-panel, #vv-editor [data-panel-body]') || q('#ed-noise')?.closest('div,section'); if (!p || q('#v17-sfx')) return;
    const anchor = q('#ed-noise')?.closest('label'); if (!anchor) return;
    anchor.insertAdjacentHTML('beforebegin', '<div class="v17-sfxbox" id="v17-sfx"><button type="button" class="ed-wide" id="v17-sfx-go">' + ic('sparkles') + ' Add sound effects</button><div class="v-row v17-sfxopts"><label>Amount <select id="v17-sfx-density"><option value="light">Light</option><option value="normal" selected>Normal</option><option value="rich">Rich</option></select></label><button type="button" class="v-button quiet" id="v17-sfx-off">Remove added sounds</button></div></div>');
    icons();
    const run = async remove => {
      const st = E().get(), b = q('#v17-sfx-go'); if (b) b.disabled = true;
      try {
        const r = await design(st, { style: styleOf(st), density: q('#v17-sfx-density')?.value || 'normal', remove });
        if (!r.result?.ok) throw Error(r.result?.reason || 'Nothing changed.');
        E().patch({ assets: r.state.assets, audioClips: r.state.audioClips });
        note(remove ? 'Removed ' + r.result.removed + ' added sounds.' : r.result.added ? 'Added ' + r.result.added + ' sound effects' + (r.result.removed ? ' (replaced ' + r.result.removed + ')' : '') + '. Each starts so its hit lands on the frame.' : 'No good spots for sound effects were found.');
      } catch (e) { note(plain(e)); } finally { if (b) b.disabled = false; }
    };
    q('#v17-sfx-go').onclick = () => run(false); q('#v17-sfx-off').onclick = () => run(true);
  }
  new MutationObserver(() => { if (q('#ed-noise') && !q('#v17-sfx')) panelButton(); }).observe(document.body, { childList: true, subtree: true });

  // ---------------------------------------------------------------- the assistant's tools
  const C = window.cmdV17;
  if (C) {
    C.commands.search_sounds = async a => {
      const list = await native.soundSearch({ query: a.query || '', category: a.category, kind: a.kind, limit: Math.min(50, a.limit || 20), minDuration: a.min_seconds, maxDuration: a.max_seconds, shapes: 10 });
      let folders = []; try { folders = (await native.soundFolders()).folders; } catch { }
      // 0.22: online: true also asks Openverse for public-domain sounds (the search words go to api.openverse.org); add_sound with online_id downloads one
      let online = null, onlineNote = null; if (a.online) { try { online = (await native.soundOnlineSearch({ query: a.query || '', kind: a.kind, limit: Math.min(20, a.limit || 10), minDuration: a.min_seconds, maxDuration: a.max_seconds })).map(x => ({ online_id: x.id, name: x.name, seconds: x.seconds, by: x.by, license: x.license, source: x.source })); onlineNote = online.length ? 'Online results are public domain (no credit needed). They are not measured until added: add_sound with online_id downloads one into the library and places it; the name is all there is to judge it by, so describe_sound it after adding when the feel matters.' : 'Nothing public domain matched online. Try other words.'; } catch (e) { onlineNote = String(e?.message || e); } }
      return { ...(online ? { online } : {}), ...(onlineNote ? { online_note: onlineNote } : {}), sounds: list.map(x => ({ sound_id: x.id, name: x.name, category: x.category, kind: x.kind, seconds: Math.round(x.duration * 100) / 100, hit_at: x.peakAt != null ? Math.round(x.peakAt * 1000) / 1000 : undefined, ...(x.shape ? { place_at: x.shape.anchorAt, place_by: x.shape.anchor, feel: x.shape.feel.join(', ') } : {}), built_in: !!x.builtin, ...(x.vibes ? { vibes: x.vibes.join(' ') } : {}), ...(x.bpm ? { bpm: x.bpm } : {}) })), ...(folders.length ? {} : { note: 'Only the built-in sounds are available. The person can add their own folders in Settings > Sound library.' }) };
    };
    C.commands.add_sound = async a => {
      let gotOnline = null; if (a.online_id && !a.sound_id) { gotOnline = await native.soundOnlineGet(String(a.online_id)); a = { ...a, sound_id: gotOnline.sound_id }; }
      if (!a.sound_id) throw Error('Give a sound_id from search_sounds, or an online_id from its online results.');
      const p = C.project(a.project_id), st = C.stateOf(p), sp = Number(st.speed) || 1, asset = await native.soundUse(a.sound_id);
      // 0.19: the role comes from the sound's kind (music or sfx), so set_mix's music_volume and duck_music reach music added this way
      let hit = null; try { hit = (await native.soundSearch({ query: String(asset.name || '').slice(0, 120), limit: 50 })).find(x => x.id === a.sound_id); } catch { }
      const role = ['music', 'voice', 'sfx'].includes(a.role) ? a.role : hit ? (hit.kind === 'music' || /^music$/i.test(hit.category || '') ? 'music' : 'sfx') : (asset.duration || 0) >= 30 ? 'music' : 'sfx';
      // 0.22: with no volume given, an effect gets the level its kind should have in a mix (a hit louder than a click), 6 dB lower under a voice
      const PEAK = { Impact: -4, Hit: -4, Weapon: -6, Whoosh: -9, Transition: -9, Glitch: -10, Riser: -12, Bell: -13, Cash: -13, Click: -14, Pop: -14, Interface: -14, Camera: -14, Paper: -16, Foley: -16, Ambience: -24, Nature: -24, Drone: -22 };
      const tl = (+a.time || 0) * sp, under = role === 'sfx' && ((st.audioClips || []).some(x => x.role === 'voice' && !x.muted && x.start <= tl && x.end >= tl) || (st.captions && (st.transcript || []).some(l => !l.asset && l.start <= tl && l.end >= tl)));
      const lvl = role === 'sfx' && Number.isFinite(asset.shape?.peakDb) ? (t => ({ peak_db: t, volume: Math.round(Math.max(5, Math.min(150, 100 * Math.pow(10, (t - asset.shape.peakDb) / 20)))) }))((PEAK[asset.category] ?? -12) - (under ? 6 : 0)) : null;
      return C.edit(p.id, 'Sound added', s => {
        if (!s.assets.some(x => x.id === asset.id)) { const { shape, category, ...plain } = asset; s.assets.push(plain); }
        /* 0.22: the sound lands by its measured anchor (arrival of a fast sound, peak of a swell), not always its loudest sample */const sh = role === 'sfx' ? asset.shape : null, lead = a.align_hit ? (sh ? sh.anchorAt : asset.peakAt || 0) : 0, at = Math.max(0, (+a.time || 0) * sp - lead), dur = Math.min(asset.duration || 1, a.seconds ? a.seconds * sp : Infinity);
        const id = 'a' + crypto.randomUUID(); s.audioClips = s.audioClips || [];
        s.audioClips.push({ id, asset: asset.id, name: asset.name, start: +at.toFixed(3), end: +(at + dur).toFixed(3), sourceIn: 0, volume: a.volume == null ? (lvl ? lvl.volume : 56) : Math.max(0, Math.min(150, +a.volume)), ...(role === 'sfx' ? { sfx: true } : { role }) });
        return { audio_id: id, role, ...(gotOnline ? { downloaded: { sound_id: gotOnline.sound_id, name: gotOnline.name, license: gotOnline.license, by: gotOnline.by, source: gotOnline.source } } : {}), ...(a.align_hit && sh ? { landed_by: sh.anchor, lead_seconds: lead } : {}), ...(a.volume == null && lvl ? { volume: lvl.volume, level: 'set for its kind (' + String(asset.category || 'sound').toLowerCase() + ') to peak at ' + lvl.peak_db + ' dB' + (under ? ', 6 dB lower because a voice is speaking there' : '') } : {}) };
      });
    };
    C.commands.add_sound_effects = async a => {
      const p = C.project(a.project_id), st = C.stateOf(p), style = a.style || 'default';
      /* 0.20: answers say whose sounds were used (the person's library or the built-in ones) */
      const srcOf = x => /^builtin\d+$/.test(String(x.itemId)) ? 'built-in' : 'my library', sources = pl => { const o = { my_library: 0, built_in: 0 }; for (const x of pl || []) o[srcOf(x) === 'built-in' ? 'built_in' : 'my_library']++; return { sources: o, prefer_my_library: !!window.preferMySoundsV20?.() }; };
      if (a.preview) { const r = await design(st, { style, density: a.density, preview: true }); return { placements: r.plan.placements.map(x => ({ at: Math.round(x.hit * 1000) / 1000, starts: Math.round(x.t * 1000) / 1000, sound: x.name, category: x.category, volume: x.volume, why: x.reason, source: srcOf(x) })), skipped: r.plan.skipped.slice(0, 40), ...sources(r.plan.placements) }; }
      const r = await design(st, { style, density: a.density || 'normal', remove: !!a.remove });
      if (!r.result.ok) throw Error(r.result.reason);
      const out = C.edit(p.id, a.remove ? 'Added sounds removed' : 'Sound effects added', s => { s.assets = r.state.assets; s.audioClips = r.state.audioClips; return { added: r.result.added || 0, removed: r.result.removed || 0, audio_ids: r.result.audio_ids }; });
      return { ...out, ...(a.remove ? {} : sources(r.plan?.placements)), ...(r.librarySize != null && r.librarySize < 12 ? { note: 'Few sounds to choose from. The person can add folders in Settings > Sound library.' } : {}) };
    };
  }
})();
