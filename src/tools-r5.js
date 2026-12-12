/* Round 4, Phase G (section 7): the tools library around the registry (tools-registry.js).
   - All tools: search, Favourites, Recent, then every group with "Show all".
   - ⌘K (Ctrl+K): find any tool from anywhere.
   - Dropping a file on Home suggests the tools that fit it.
   - The in-window tools (text, security, utilities, social text): one page frame, results as you type. */
(() => {
  const R = () => globalThis.TOOLS_R5, S = () => window.nativeShell;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => '<i data-lucide="' + n + '" aria-hidden="true"></i>';
  const icons = () => globalThis.lucide?.createIcons({ attrs: { width: 17, height: 17 } });
  const plain = e => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  const fmt = (n, d = 2) => Number.isFinite(n) ? (+n.toFixed(d)).toLocaleString(undefined, { maximumFractionDigits: d }) : '–';
  const tool = id => R().byId(id);
  const cards = (list, compact) => '<div class="v-grid' + (compact ? ' r5-compact' : '') + '">' + list.map(t => S().card({ id: t.id, name: t.name, group: t.group, icon: t.icon, desc: t.desc })).join('') + '</div>';

  // ---------- All tools ----------
  function allTools(content) {
    window.__toolBackR5 = 'tools';
    const fav = R().favourites().map(tool), rec = R().recent().map(tool).filter(t => !t.hidden).slice(0, 6);
    const total = R().list.filter(t => !t.hidden).length;
    let html = S().header('All tools', total + ' tools that run on this Mac. Nothing is uploaded.')
      + '<div id="r5-toolresults">';
    if (fav.length) html += '<section class="r5-toolgroup"><div class="v-sectionhead"><h2>' + ic('star') + ' Favourites</h2></div>' + cards(fav, true) + '</section>';
    if (rec.length) html += '<section class="r5-toolgroup"><div class="v-sectionhead"><h2>' + ic('history') + ' Recent</h2></div>' + cards(rec, true) + '</section>';
    /* 0.17: one page for every tool: category chips and a search instead of sidebar categories */
    const chip = window.__toolsChipV17 || 'all';
    html = html.replace('<div id="r5-toolresults">', '<div class="v17-toolbar"><input type="search" id="v17-toolsearch" placeholder="Search tools" aria-label="Search tools" autocomplete="off" spellcheck="false"><div class="v17-chips" role="tablist" aria-label="Tool groups"><button type="button" role="tab" data-v17-chip="all" class="' + (chip === 'all' ? 'on' : '') + '">All</button>' + R().groups.map(g => '<button type="button" role="tab" data-v17-chip="' + g.id + '" class="' + (chip === g.id ? 'on' : '') + '">' + ic(g.icon) + esc(g.name) + '</button>').join('') + '</div></div><div id="r5-toolresults">');
    for (const g of R().groups) {
      if (chip !== 'all' && chip !== g.id) continue;
      const all = R().list.filter(t => R().inGroup(t, g.id) && t.group === g.id && !t.hidden);
      html += '<section class="r5-toolgroup" data-v17-group="' + g.id + '"><div class="v-sectionhead"><h2>' + ic(g.icon) + ' ' + esc(g.name) + ' <span class="v-muted">' + all.length + '</span></h2></div>' + cards(all) + '</section>';
    }
    content.innerHTML = html + '</div>';
    icons();
    content.querySelectorAll('[data-v17-chip]').forEach(b => b.onclick = () => { window.__toolsChipV17 = b.dataset.v17Chip; allTools(content); });
    const box = content.querySelector('#v17-toolsearch');
    if (box) box.oninput = () => { const t = box.value.trim().toLowerCase(); content.querySelectorAll('#r5-toolresults .r5-toolcard').forEach(c => { c.hidden = !!t && !c.textContent.toLowerCase().includes(t); }); content.querySelectorAll('#r5-toolresults section').forEach(sec => { sec.hidden = !!t && ![...sec.querySelectorAll('.r5-toolcard')].some(c => !c.hidden); }); };
  }

  // ---------- ⌘K ----------
  let palette = null;
  function openPalette(text) {
    // Round 4, Phase L (PM-10): while a video is open the finder also lists editor actions, first.
    const inEditor = () => !!document.querySelector('#visor-app.editor-mode') && !!globalThis.visorEditor?.actions;
    if (palette) { const i = palette.querySelector('input'); if (typeof text === 'string') { i.value = text; i.dispatchEvent(new Event('input')); } i.focus(); return; }
    palette = document.createElement('div'); palette.id = 'r5-palette'; palette.setAttribute('role', 'dialog'); palette.setAttribute('aria-modal', 'true'); palette.setAttribute('aria-label', 'Find a tool');
    palette.innerHTML = '<div class="r5p-box"><div class="r5p-field">' + ic('search') + '<input type="search" placeholder="' + (inEditor() ? 'Find an action or tool' : 'Find a tool') + '" aria-label="' + (inEditor() ? 'Find an action or tool' : 'Find a tool') + '" autocomplete="off" spellcheck="false"><kbd>esc</kbd></div><ul class="r5p-list" role="listbox"></ul><p class="r5p-hint v-small v-muted">↑ ↓ to choose · Return to open</p></div>';
    document.querySelector('#visor-app').append(palette);
    const input = palette.querySelector('input'), ul = palette.querySelector('ul'); let items = [], at = 0;
    const draw = () => {
      const q = input.value.trim(), rec = R().recent().map(tool).filter(t => !t.hidden);
      const ed = q && inEditor() ? globalThis.visorEditor.actions(q).slice(0, 8).map(a => ({ ...a, editor: true })) : [];
      items = q ? [...ed, ...R().search(q).slice(0, 12)] : [...rec, ...R().favourites().map(tool).filter(t => !rec.includes(t))].slice(0, 8);
      if (!q && !items.length) items = R().search('').slice(0, 8);
      at = Math.min(at, Math.max(0, items.length - 1));
      ul.innerHTML = items.length ? items.map((t, i) => '<li role="option" data-id="' + t.id + '" aria-selected="' + (i === at) + '"><span class="v-toolicon">' + ic(t.icon) + '</span><span><b>' + esc(t.name) + '</b><small>' + (t.editor ? 'In this video' : esc(R().groups.find(g => g.id === t.group)?.name)) + ' · ' + esc(t.desc) + '</small></span></li>').join('')
        : '<li class="r5p-none">' + (inEditor() ? 'No action or tool' : 'No tool') + ' matches “' + esc(q) + '”.</li>';
      if (!q) ul.insertAdjacentHTML('afterbegin', '<li class="r5p-head">' + (R().recent().length ? 'Recent and favourites' : 'Tools') + '</li>');
      icons(); ul.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
    };
    const pick = id => { closePalette(); if (!id) return; if (id.startsWith('ed:')) globalThis.visorEditor?.runAction(id); else S().openTool(id); };
    input.oninput = () => { at = 0; draw(); };
    input.onkeydown = e => {
      if (e.key === 'ArrowDown') { at = Math.min(items.length - 1, at + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { at = Math.max(0, at - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { pick(items[at]?.id); e.preventDefault(); }
      else if (e.key === 'Escape') { closePalette(); e.preventDefault(); }
    };
    ul.onclick = e => pick(e.target.closest('[data-id]')?.dataset.id);
    palette.onmousedown = e => { if (e.target === palette) closePalette(); };
    if (typeof text === 'string') input.value = text;
    draw(); input.focus();
  }
  globalThis.openPaletteR5 = openPalette;
  // the top search box says it finds editor actions too while a video is open
  const appR5 = document.querySelector('#visor-app'), topSearchR5 = () => { const i = document.querySelector('#v-search'); if (!i) return; const ed = appR5.classList.contains('editor-mode'); i.placeholder = ed ? 'Find an action or tool…   ⌘K' : 'Find a tool…   ⌘K'; i.setAttribute('aria-label', ed ? 'Find an action or tool' : 'Find a tool'); };
  if (appR5) { new MutationObserver(topSearchR5).observe(appR5, { attributes: true, attributeFilter: ['class'] }); topSearchR5(); }
  function closePalette() { palette?.remove(); palette = null; }
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); palette ? closePalette() : openPalette(); }
  }, true);

  // ---------- Favourites star, "Show all" ----------
  document.addEventListener('click', e => {
    const star = e.target.closest?.('[data-fav]');
    if (star) {
      e.preventDefault(); e.stopPropagation();
      const t = tool(star.dataset.fav), on = R().toggleFavourite(star.dataset.fav);
      document.querySelectorAll('[data-fav="' + star.dataset.fav + '"]').forEach(b => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.title = on ? 'Remove from favourites' : 'Add to favourites'; b.setAttribute('aria-label', (on ? 'Remove ' : 'Add ') + t.name + (on ? ' from favourites' : ' to favourites')); });
      return;
    }
    const show = e.target.closest?.('[data-route-r5]');
    if (show) { e.preventDefault(); document.querySelector('.v-nav [data-route="' + show.dataset.routeR5 + '"]')?.click(); }
  }, true);

  // ---------- Drop a file on Home: what can I do with it? ----------
  const SUGGEST = { video: ['reframe', 'trim', 'silence', 'tosize', 'vcompress', 'gif', 'thumbnail', 'vaudio', 'speed', 'loudness'], audio: ['aclean', 'loudness', 'silence', 'atrim', 'aconvert', 'avolume', 'fade', 'ajoin'], image: ['bgremove', 'socialsize', 'iresize', 'icompress', 'iconvert', 'exif', 'irotate', 'thumbnail'], pdf: ['editpdf', 'merge', 'split', 'pcompress', 'pdfjpg', 'sign', 'protect', 'ocr'] };
  function suggest(assets) {
    const kinds = [...new Set(assets.map(a => a.kind))], kind = kinds.length === 1 ? kinds[0] : null;
    const ids = kind ? SUGGEST[kind] || [] : [...new Set(kinds.flatMap(k => SUGGEST[k] || []))].filter(id => kinds.every(k => (R().kindsOf(tool(id)) || []).includes(k)));
    const media = assets.every(a => ['video', 'audio', 'image'].includes(a.kind));
    const name = assets.length === 1 ? '“' + esc(assets[0].name) + '”' : assets.length + ' files';
    S().modal('What do you want to do?', '<div class="r5-suggest"><p class="v-muted">' + name + (media ? ' can go into a video, or straight into a tool.' : '') + '</p>'
      + (media ? '<button class="v-button primary r5s-editor" data-r5-suggest="editor">' + ic('clapperboard') + ' Edit in the video editor</button>' : '')
      + '<div class="r5s-list">' + ids.map(tool).filter(Boolean).map(t => '<button class="r5s-tool" data-r5-suggest="' + t.id + '"><span class="v-toolicon">' + ic(t.icon) + '</span><span><b>' + esc(t.name) + '</b><small>' + esc(t.desc) + '</small></span></button>').join('') + '</div>'
      + '<p class="v-small v-muted">Or press ⌘K to find any tool.</p></div>');
    icons();
    document.querySelector('.r5-suggest').addEventListener('click', e => {
      const b = e.target.closest('[data-r5-suggest]'); if (!b) return;
      S().closeModal();
      if (b.dataset.r5Suggest === 'editor') { window.nativeImport(true, assets); return; }
      S().openTool(b.dataset.r5Suggest); S().useFiles(assets);
    });
  }

  // ---------- The in-window tool page ----------
  function page(content, t) {
    const g = R().groups.find(x => x.id === (window.__toolBackR5 && window.__toolBackR5 !== 'tool' ? window.__toolBackR5 : t.group));
    content.innerHTML = '<div class="v15-tool r5-jstool"><div class="v15-tool-head"><button class="v-button quiet v15-back" data-action="back-tools">' + ic('arrow-left') + '<span class="v-sr">' + esc(g?.title || 'Tools') + '</span></button><h1>' + esc(t.name) + '</h1></div>'
      + '<p class="v-muted r5-jsdesc">' + esc(t.desc) + ' <span class="r5-local">' + ic('lock') + ' Runs on this Mac</span></p><div class="r5-jsbody"></div></div>';
    const body = content.querySelector('.r5-jsbody');
    try { (IMPL[t.id] || (b => { b.textContent = 'This tool isn’t available in this version.'; }))(body); }
    catch (e) { body.textContent = 'This tool could not start: ' + plain(e); }
    icons();
  }

  // Building blocks for the tool pages.
  const field = (label, html, cls = '') => '<label class="r5-field ' + cls + '"><span>' + label + '</span>' + html + '</label>';
  const select = (id, opts, value) => '<select class="v-select" id="' + id + '">' + opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return '<option value="' + esc(v) + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>';
  const input = (id, value = '', attrs = '') => '<input class="v-input" id="' + id + '" value="' + esc(value) + '" ' + attrs + '>';
  const check = (id, label, on) => '<label class="v-check r5-check"><input id="' + id + '" type="checkbox"' + (on ? ' checked' : '') + '> ' + label + '</label>';
  const copyBtn = (target, label = 'Copy') => '<button class="v-button" data-r5-copy="' + target + '">' + ic('copy') + ' ' + label + '</button>';
  const saveBtn = (target, name) => '<button class="v-button quiet" data-r5-save="' + target + '" data-name="' + esc(name) + '">' + ic('download') + ' Save as file…</button>';
  const $ = (box, s) => box.querySelector(s);
  const val = (box, id) => { const el = $(box, '#' + id); return el?.type === 'checkbox' ? el.checked : el?.value; };
  function wire(box, update) { box.querySelectorAll('input,select,textarea').forEach(el => { el.addEventListener('input', update); el.addEventListener('change', update); }); update(); }
  document.addEventListener('click', async e => {
    const c = e.target.closest?.('[data-r5-copy]');
    if (c) { const el = document.getElementById(c.dataset.r5Copy), text = el?.value ?? el?.textContent ?? ''; try { await navigator.clipboard.writeText(text); const old = c.innerHTML; c.textContent = 'Copied'; setTimeout(() => { if (c.isConnected) { c.innerHTML = old; icons(); } }, 1200); } catch { S()?.notify('Could not copy. Select the text and press ⌘C.'); } return; }
    const v = e.target.closest?.('[data-r5-save]');
    if (v) { const el = document.getElementById(v.dataset.r5Save); try { await native.saveFileR5(v.dataset.name, el?.value ?? el?.textContent ?? '', 'utf8'); } catch (err) { S().notify(plain(err)); } }
  });

  // A text tool: input, settings, output; the output follows every change.
  function textTool(box, { placeholder = 'Paste or type text here', options = '', run, name = 'text.txt', outRows = 10, twoInputs = false, label2 = 'Changed version' }) {
    box.innerHTML = '<div class="r5-cols' + (twoInputs ? ' r5-two' : '') + '"><label class="r5-field r5-grow"><span>' + (twoInputs ? 'Original' : 'Text') + '</span><textarea class="v-input r5-text" id="r5-in" rows="' + outRows + '" placeholder="' + esc(placeholder) + '" spellcheck="false"></textarea></label>'
      + (twoInputs ? '<label class="r5-field r5-grow"><span>' + label2 + '</span><textarea class="v-input r5-text" id="r5-in2" rows="' + outRows + '" spellcheck="false"></textarea></label>' : '') + '</div>'
      + (options ? '<div class="r5-options">' + options + '</div>' : '')
      + '<div class="r5-outhead"><span class="v-small v-muted" id="r5-info"></span><span class="r5-actions">' + copyBtn('r5-out') + saveBtn('r5-out', name) + '</span></div>'
      + '<textarea class="v-input r5-text r5-out" id="r5-out" rows="' + outRows + '" readonly spellcheck="false" aria-label="Result"></textarea>';
    wire(box, () => { let r; try { r = run(val(box, 'r5-in') || '', k => val(box, k), val(box, 'r5-in2') || ''); } catch (e) { r = { out: '', info: plain(e) }; } $(box, '#r5-out').value = r.out ?? ''; $(box, '#r5-info').textContent = r.info ?? ''; });
    $(box, '#r5-in').focus();
  }
  // A form tool: fields, then results as rows of label and value (each copyable).
  function formTool(box, fields, compute) {
    box.innerHTML = '<div class="r5-form">' + fields + '</div><div class="r5-results" id="r5-results" aria-live="polite"></div>';
    wire(box, () => { let rows; try { rows = compute(k => val(box, k)); } catch (e) { rows = [['', plain(e)]]; } $(box, '#r5-results').innerHTML = (rows || []).map(([l, v, big], i) => '<div class="r5-row' + (big ? ' big' : '') + '"><span>' + esc(l) + '</span><output id="r5-r' + i + '">' + esc(v) + '</output>' + (l && v && v !== '–' ? '<button class="v-button quiet r5-mini" data-r5-copy="r5-r' + i + '" aria-label="Copy ' + esc(l) + '">' + ic('copy') + '</button>' : '') + '</div>').join(''); icons(); });
  }
  const lines = t => t.split(/\r?\n/);
  const count = (n, one, many = one + 's') => n.toLocaleString() + ' ' + (n === 1 ? one : many);

  // Secure random numbers (rejection sampling, so every value is equally likely).
  function randInt(n) { const max = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1); for (;;) { crypto.getRandomValues(a); if (a[0] < max) return a[0] % n; } }

  // ---------- QR code (byte mode, error correction M, versions 1-40), after Project Nayuki's reference design ----------
  const QR = (() => {
    const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
    const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
    const rawModules = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
    const dataCodewords = v => Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v];
    const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; };
    const divisor = d => { const r = new Array(d - 1).fill(0).concat([1]); let root = 1; for (let i = 0; i < d; i++) { for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; };
    const remainder = (data, div) => { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };
    function encode(text) {
      const bytes = [...new TextEncoder().encode(text)];
      let v = 1; for (; v <= 40; v++) if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v) * 8) break;
      if (v > 40) throw Error('This is too long for a QR code (about 2,300 characters at most).');
      const bits = [], put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
      const cap = dataCodewords(v) * 8; put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
      for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
      const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
      // Error correction per block, then interleaved.
      const nb = BLOCKS[v], el = ECC[v], raw = Math.floor(rawModules(v) / 8), short = nb - raw % nb, slen = Math.floor(raw / nb), div = divisor(el), blocks = [];
      for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + slen - el + (i < short ? 0 : 1)); k += d.length; const e = remainder(d, div); if (i < short) d.push(0); blocks.push(d.concat(e)); }
      const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== slen - el || j >= short) all.push(b[i]); });
      // The grid: function patterns first, then the data in a zigzag.
      const size = v * 4 + 17, mod = [...Array(size)].map(() => Array(size).fill(false)), fn = [...Array(size)].map(() => Array(size).fill(false));
      const set = (x, y, on) => { mod[y][x] = on; fn[y][x] = true; };
      for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
      for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); }
      if (v > 1) { const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, pos = [6]; for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
        pos.forEach((a, i) => pos.forEach((b, j) => { if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); })); }
      const format = mask => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, bit = i => ((b >>> i) & 1) === 1;
        for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i)); set(8, size - 8, true); };
      format(0);
      if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, on); set(c, a, on); } }
      let i = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert; if (!fn[y][x] && i < all.length * 8) { mod[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; } } }
      const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
      const apply = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && maskFn[m](x, y)) mod[y][x] = !mod[y][x]; };
      // Choose the mask with the lowest penalty (runs, 2×2 blocks, finder-like patterns, dark balance).
      const penalty = () => { let p = 0, dark = 0; const line = get => { let run = 1, s = 0, str = ''; for (let k = 0; k < size; k++) { const c = get(k); str += c ? 1 : 0; if (k && c === get(k - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; } s += 40 * ((str.match(/(?=10111010000|00001011101)/g) || []).length); return s; };
        for (let k = 0; k < size; k++) { p += line(x => mod[k][x]) + line(y => mod[y][k]); }
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (mod[y][x]) dark++; if (x < size - 1 && y < size - 1) { const c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3; } }
        return p + 10 * (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1); };
      let best = 0, bestP = Infinity; for (let m = 0; m < 8; m++) { apply(m); format(m); const pp = penalty(); if (pp < bestP) { best = m; bestP = pp; } apply(m); }
      apply(best); format(best);
      return { size, mod, version: v };
    }
    return { encode };
  })();
  globalThis.qrEncodeR5 = QR.encode;

  const WORDS = 'able acid aged also area army away baby back ball band bank base bath bear beat been beer bell belt best bike bird blow blue boat body bold bone book boot born boss both bowl bulk burn bush busy cake calm came camp card care cart case cash cast cave chat chef chin chip city clay club coal coat code coin cold come cook cool cope copy cord core corn cost crew crop cube curl cute dark data date dawn days deal dear deck deep deer desk dial diet dirt dish dock does done door dose down draw drop drum duck dull dust duty each earl earn ease east easy edge else epic even ever exit face fact fair fall fame farm fast fear feed feel feet fell felt file fill film find fine fire firm fish five flag flat flew flip flow foam fold folk fond food foot fork form fort four free frog from fuel full fund gain game gate gave gear gift girl give glad glow glue goal goat gold golf gone good grab gray grew grid grin grip grow gulf hair half hall hand hang hard harm hats have hawk head heal heap hear heat held help herb here hero hide high hill hint hire hold hole home hood hook hope horn host hour huge hunt idea inch into iron item jazz join joke jump jury just keen keep kept kick kind king kite knee knew knot know lace lake lamb lamp land lane last late lawn lazy lead leaf lean left lend lens less life lift like lime line link lion list live load loaf loan lock loft logo long look loop lord lose loud love luck lung made mail main make mall many maps mark mask mass mate meal mean meat meet melt menu mild milk mill mind mine mint miss mode mood moon more most move much must name navy near neat neck need nest news next nice nine node none noon nose note oaks okay once only open oval over pace pack page paid pain pair palm park part pass past path peak pear peel pick pier pile pine pink pipe plan play plot plug plus poem poet pole pond pony pool poor port pose post pour pull pure push quiz race rack rain rank rare rate read real rear rely rent rest rice rich ride ring rise risk road rock role roll roof room root rope rose ruby rule rush safe sail salt same sand save seal seat seed seek seem seen self sell send ship shoe shop shot show shut sick side sign silk sing sink site size skin slip slow snow soap sock soft soil sold sole song soon sort soul soup spin spot star stay stem step stir such suit sure swan swim tail take tale talk tall tank tape task team tear tell tend tent term test text than that them then they thin this tide tile time tiny tire toad told tone tool tops torn tour town toys tree trim trip true tube tune turn twin type unit upon used user vast very vest view vine vote wade wage wait wake walk wall want warm wash wave wear week well went west what when whip wide wife wild will wind wine wing wire wise wish with wolf wood wool word wore work worm wrap yard yarn year yell yoga your zero zinc zone zoom'.split(' ');
  const COMMON = ['123456', 'password', '12345678', 'qwerty', '123456789', '12345', '1234', '111111', '1234567', 'dragon', '123123', 'baseball', 'abc123', 'football', 'monkey', 'letmein', 'shadow', 'master', '666666', 'qwertyuiop', '123321', 'mustang', '1234567890', 'michael', '654321', 'superman', '1qaz2wsx', '7777777', '121212', '000000', 'qazwsx', '123qwe', 'killer', 'trustno1', 'jordan', 'jennifer', 'zxcvbnm', 'asdfgh', 'hunter', 'buster', 'soccer', 'harley', 'batman', 'andrew', 'tigger', 'sunshine', 'iloveyou', '2000', 'charlie', 'robert', 'thomas', 'hockey', 'ranger', 'daniel', 'starwars', 'klaster', '112233', 'george', 'computer', 'michelle', 'jessica', 'pepper', '1111', 'zxcvbn', '555555', '11111111', '131313', 'freedom', '777777', 'pass', 'maggie', '159753', 'aaaaaa', 'ginger', 'princess', 'joshua', 'cheese', 'amanda', 'summer', 'love', 'ashley', 'nicole', 'chelsea', 'biteme', 'matthew', 'access', 'yankees', '987654321', 'dallas', 'austin', 'thunder', 'taylor', 'matrix', 'welcome', 'admin', 'login', 'passw0rd', 'password1', 'qwerty123'];
  const UNITS = {
    Length: { base: 'm', u: { Millimetre: 0.001, Centimetre: 0.01, Metre: 1, Kilometre: 1000, Inch: 0.0254, Foot: 0.3048, Yard: 0.9144, Mile: 1609.344, 'Nautical mile': 1852 } },
    Weight: { u: { Milligram: 1e-6, Gram: 0.001, Kilogram: 1, Tonne: 1000, Ounce: 0.028349523125, Pound: 0.45359237, Stone: 6.35029318 } },
    Temperature: { temp: true, u: { Celsius: 0, Fahrenheit: 0, Kelvin: 0 } },
    Volume: { u: { Millilitre: 0.001, Litre: 1, 'Cubic metre': 1000, Teaspoon: 0.00492892159375, Tablespoon: 0.01478676478125, 'Cup (US)': 0.2365882365, 'Fluid ounce (US)': 0.0295735295625, 'Pint (US)': 0.473176473, 'Gallon (US)': 3.785411784, 'Pint (UK)': 0.56826125, 'Gallon (UK)': 4.54609 } },
    Area: { u: { 'Square metre': 1, 'Square kilometre': 1e6, 'Square foot': 0.09290304, 'Square inch': 0.00064516, Acre: 4046.8564224, Hectare: 10000, 'Square mile': 2589988.110336 } },
    Speed: { u: { 'Metres per second': 1, 'Kilometres per hour': 1 / 3.6, 'Miles per hour': 0.44704, Knot: 1852 / 3600, 'Feet per second': 0.3048 } },
    Data: { u: { Byte: 1, 'Kilobyte (1000)': 1e3, 'Megabyte (1000)': 1e6, 'Gigabyte (1000)': 1e9, 'Terabyte (1000)': 1e12, 'Kibibyte (1024)': 1024, 'Mebibyte (1024²)': 1048576, 'Gibibyte (1024³)': 1073741824, Bit: 0.125, 'Megabit': 125000 } },
    Time: { u: { Millisecond: 0.001, Second: 1, Minute: 60, Hour: 3600, Day: 86400, Week: 604800, 'Year (365 days)': 31536000 } }
  };
  const FPS = [['23.976', '23.976'], ['24', '24'], ['25', '25'], ['29.97', '29.97 (non-drop)'], ['30', '30'], ['50', '50'], ['59.94', '59.94 (non-drop)'], ['60', '60']];
  const tcParse = (s, fps) => { const p = String(s).trim().split(/[:;.]/).map(Number); if (p.some(n => !Number.isFinite(n))) throw Error('Write timecode as HH:MM:SS:FF.'); while (p.length < 4) p.unshift(0); const [h, m, sec, f] = p; const nom = Math.round(fps); if (f >= nom) throw Error('Frames must be under ' + nom + ' at this frame rate.'); return ((h * 3600 + m * 60 + sec) * nom + f); };
  const tcFormat = (frames, fps) => { const nom = Math.round(fps), f = Math.round(frames), pad = n => String(n).padStart(2, '0'); const s = Math.floor(f / nom); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60) + ':' + pad(f % nom); };
  const hms = s => { const parts = String(s).trim().split(':').map(Number); if (parts.some(n => !Number.isFinite(n))) return NaN; return parts.reduce((a, b) => a * 60 + b, 0); };
  const hmsOut = sec => { if (!Number.isFinite(sec)) return '–'; const s = Math.round(sec); return (s >= 3600 ? Math.floor(s / 3600) + ' h ' : '') + (s >= 60 ? Math.floor(s / 60) % 60 + ' min ' : '') + (s % 60) + ' s'; };
  const bytesOut = b => b >= 1e9 ? fmt(b / 1e9, 2) + ' GB' : b >= 1e6 ? fmt(b / 1e6, 1) + ' MB' : fmt(b / 1e3, 0) + ' KB';
  const hexRgb = h => { const m = String(h).trim().replace(/^#/, ''); const x = m.length === 3 ? m.split('').map(c => c + c).join('') : m; if (!/^[0-9a-f]{6}$/i.test(x)) return null; return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); };
  const rgbHsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [Math.round(h), Math.round(s * 100), Math.round(l * 100)]; };
  const hslRgb = ([h, s, l]) => { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return [f(0), f(8), f(4)].map(x => Math.round(x * 255)); };
  const lum = rgb => { const c = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const zoneOffset = (zone, date) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date).map(x => [x.type, x.value])); return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - date.getTime()) / 60000; };
  // X counts a link as 23 characters and wide (CJK) characters as 2; everyone else counts characters.
  const xLength = t => { let n = 0; const s = t.replace(/https?:\/\/\S+/g, () => { n += 23; return ''; }); for (const ch of s) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1; return n; };
  const chars = t => [...t].length;
  const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt in culpa qui officia deserunt mollit anim id est laborum'.split(' ');

  // The colour well and the HEX field follow each other; typing RGB or HSL clears the other.
  function colourSync(b) {
    const pick = $(b, '#pick'), hex = $(b, '#hex'), fire = el => el.dispatchEvent(new Event('input'));
    pick.addEventListener('input', () => { if (hex.value !== pick.value) { hex.value = pick.value; $(b, '#rgb').value = ''; $(b, '#hsl').value = ''; fire(hex); } });
    hex.addEventListener('input', () => { const c = hexRgb(hex.value); if (c) pick.value = '#' + c.map(x => x.toString(16).padStart(2, '0')).join(''); });
    $(b, '#rgb').addEventListener('input', () => { $(b, '#hsl').value = ''; });
    $(b, '#hsl').addEventListener('input', () => { $(b, '#rgb').value = ''; });
  }
  const IMPL = {
    // ----- Text -----
    wordcount: b => textTool(b, { placeholder: 'Paste a script, caption or article', options: field('Speaking pace', select('pace', [['130', 'Calm, 130 words a minute'], ['150', 'Normal, 150 words a minute'], ['170', 'Fast, 170 words a minute']], '150')), run: (t, o) => {
      const words = (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length, sentences = (t.match(/[^.!?…]+[.!?…]+(\s|$)/g) || []).length || (t.trim() ? 1 : 0), paras = t.split(/\n\s*\n/).filter(x => x.trim()).length;
      const speak = words / +o('pace') * 60, read = words / 238 * 60;
      return { out: ['Words: ' + words.toLocaleString(), 'Characters: ' + chars(t).toLocaleString(), 'Characters without spaces: ' + chars(t.replace(/\s/g, '')).toLocaleString(), 'Sentences: ' + sentences.toLocaleString(), 'Paragraphs: ' + paras.toLocaleString(), 'Lines: ' + (t ? lines(t).length : 0).toLocaleString(), 'Speaking time: ' + hmsOut(speak), 'Reading time: ' + hmsOut(read)].join('\n'), info: count(words, 'word') + ' · about ' + hmsOut(speak) + ' to say aloud' };
    }, name: 'word-count.txt', outRows: 8 }),
    casechange: b => textTool(b, { options: field('Change to', select('mode', ['Sentence case', 'lower case', 'UPPER CASE', 'Title Case', 'camelCase', 'PascalCase', 'snake_case', 'kebab-case', 'CONSTANT_CASE', 'aLtErNaTiNg'], 'Title Case')), run: (t, o) => {
      const m = o('mode'), small = new Set('a an and as at but by for in nor of on or per the to vs via'.split(' '));
      const words = s => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const out = m === 'lower case' ? t.toLowerCase() : m === 'UPPER CASE' ? t.toUpperCase()
        : m === 'Sentence case' ? t.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (x, a, c) => a + c.toUpperCase())
        : m === 'Title Case' ? lines(t).map(l => l.toLowerCase().replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, (w, i) => i === 0 || !small.has(w) ? w[0].toUpperCase() + w.slice(1) : w)).join('\n')
        : m === 'aLtErNaTiNg' ? [...t].map((c, i) => i % 2 ? c.toUpperCase() : c.toLowerCase()).join('')
        : lines(t).map(l => { const w = words(l).map(x => x.toLowerCase()); if (!w.length) return l; return m === 'camelCase' ? w[0] + w.slice(1).map(x => x[0].toUpperCase() + x.slice(1)).join('') : m === 'PascalCase' ? w.map(x => x[0].toUpperCase() + x.slice(1)).join('') : m === 'snake_case' ? w.join('_') : m === 'kebab-case' ? w.join('-') : w.join('_').toUpperCase(); }).join('\n');
      return { out, info: m };
    } }),
    cleanspace: b => textTool(b, { options: check('spaces', 'Collapse repeated spaces', true) + check('trim', 'Trim each line', true) + check('empty', 'Remove empty lines', false) + check('blank2', 'Keep at most one empty line', true) + check('smart', 'Straighten curly quotes and dashes', false) + check('invisible', 'Remove invisible characters', true), run: (t, o) => {
      let s = t; if (o('invisible')) s = s.replace(/[​-‍﻿­]/g, '').replace(/ /g, ' ');
      if (o('smart')) s = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...');
      if (o('spaces')) s = s.replace(/[ \t]{2,}/g, ' ');
      if (o('trim')) s = lines(s).map(l => l.trim()).join('\n');
      if (o('empty')) s = lines(s).filter(l => l.trim()).join('\n'); else if (o('blank2')) s = s.replace(/\n\s*\n(\s*\n)+/g, '\n\n');
      return { out: s, info: chars(t) - chars(s) > 0 ? count(chars(t) - chars(s), 'character') + ' removed' : 'Nothing to clean' };
    } }),
    findreplace: b => textTool(b, { options: field('Find', input('find', '', 'placeholder="Word or phrase"')) + field('Replace with', input('repl', '', 'placeholder="Leave empty to delete"')) + check('case', 'Match case', false) + check('whole', 'Whole words only', false) + check('regex', 'Pattern (regular expression)', false), run: (t, o) => {
      const f = o('find'); if (!f) return { out: t, info: 'Type what to find' };
      let src = o('regex') ? f : f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (o('whole')) src = '(?<![\\p{L}\\p{N}_])' + src + '(?![\\p{L}\\p{N}_])';
      let re; try { re = new RegExp(src, 'gu' + (o('case') ? '' : 'i')); } catch (e) { return { out: t, info: 'That pattern isn’t valid: ' + e.message }; }
      const n = (t.match(re) || []).length; return { out: t.replace(re, o('regex') ? o('repl') : () => o('repl')), info: n ? count(n, 'match', 'matches') + ' replaced' : 'No matches' };
    } }),
    sortlines: b => textTool(b, { options: field('Order', select('mode', ['A to Z', 'Z to A', 'Shortest first', 'Longest first', 'Numbers, smallest first', 'Numbers, largest first', 'Reverse current order', 'Shuffle'], 'A to Z')) + check('ci', 'Ignore capitals', true) + check('blank', 'Drop empty lines', true), run: (t, o) => {
      let l = lines(t); if (o('blank')) l = l.filter(x => x.trim()); const m = o('mode'), col = new Intl.Collator(undefined, { numeric: true, sensitivity: o('ci') ? 'base' : 'variant' }), num = x => parseFloat(String(x).replace(/[^\d.-]/g, '')) || 0;
      if (m === 'Shuffle') { for (let i = l.length - 1; i > 0; i--) { const j = randInt(i + 1); [l[i], l[j]] = [l[j], l[i]]; } }
      else if (m === 'Reverse current order') l.reverse(); else l.sort(m === 'A to Z' ? col.compare : m === 'Z to A' ? (a, c) => col.compare(c, a) : m === 'Shortest first' ? (a, c) => a.length - c.length : m === 'Longest first' ? (a, c) => c.length - a.length : m.endsWith('smallest first') ? (a, c) => num(a) - num(c) : (a, c) => num(c) - num(a));
      return { out: l.join('\n'), info: count(l.length, 'line') };
    } }),
    dedupe: b => textTool(b, { options: check('ci', 'Ignore capitals', false) + check('trim', 'Ignore spaces at the ends', true) + check('blank', 'Drop empty lines', true), run: (t, o) => {
      const seen = new Set(), out = []; let removed = 0; for (const l of lines(t)) { const k = (o('trim') ? l.trim() : l); const key = o('ci') ? k.toLowerCase() : k; if (o('blank') && !k) continue; if (seen.has(key)) { removed++; continue; } seen.add(key); out.push(l); }
      return { out: out.join('\n'), info: removed ? count(removed, 'duplicate') + ' removed, ' + count(out.length, 'line') + ' left' : 'No duplicates' };
    } }),
    joinlines: b => textTool(b, { options: field('Do', select('mode', ['Join lines into one', 'Split into lines'], 'Join lines into one')) + field('Separator', select('sep', [[', ', 'Comma and space'], [',', 'Comma'], ['; ', 'Semicolon'], [' ', 'Space'], ['\t', 'Tab'], [' | ', 'Bar'], ['custom', 'Something else']], ', ')) + field('Something else', input('custom', ' / ')) + check('quote', 'Put each item in quotes', false), run: (t, o) => {
      const sep = o('sep') === 'custom' ? o('custom') : o('sep');
      if (o('mode') === 'Split into lines') { const parts = sep.trim() ? t.split(sep.trim()).map(x => x.trim()) : t.split(/\s+/); const out = parts.filter(Boolean).map(x => o('quote') ? '"' + x.replace(/^["']|["']$/g, '') + '"' : x.replace(/^["']|["']$/g, '')); return { out: out.join('\n'), info: count(out.length, 'item') }; }
      const items = lines(t).map(x => x.trim()).filter(Boolean).map(x => o('quote') ? '"' + x.replace(/"/g, '\\"') + '"' : x); return { out: items.join(sep), info: count(items.length, 'item') };
    } }),
    extract: b => textTool(b, { options: field('Find', select('what', ['Emails', 'Links', 'Hashtags', '@mentions', 'Phone numbers', 'Numbers'], 'Emails')) + check('uniq', 'Each one once', true) + check('sort', 'Sort A to Z', false), run: (t, o) => {
      const re = { Emails: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, Links: /\b(?:https?:\/\/|www\.)[^\s<>"'()]+[^\s<>"'().,;:!?]/gi, Hashtags: /(?<![\p{L}\p{N}_&])#[\p{L}\p{N}_]+/gu, '@mentions': /(?<![\p{L}\p{N}_.])@[\p{L}\p{N}_.]*[\p{L}\p{N}_]/gu, 'Phone numbers': /(?<!\d)\+?\d[\d\s().-]{6,}\d(?!\d)/g, Numbers: /-?\d[\d,]*(?:\.\d+)?/g }[o('what')];
      let found = t.match(re) || []; if (o('uniq')) { const s = new Set(); found = found.filter(x => { const k = x.toLowerCase(); if (s.has(k)) return false; s.add(k); return true; }); } if (o('sort')) found.sort(new Intl.Collator().compare);
      return { out: found.join('\n'), info: count(found.length, 'found', 'found') };
    } }),
    textdiff: b => textTool(b, { twoInputs: true, options: check('ci', 'Ignore capitals', false) + check('ws', 'Ignore spaces at the ends', true), name: 'changes.txt', run: (a, o, c) => {
      const norm = x => { let k = o('ws') ? x.trim() : x; return o('ci') ? k.toLowerCase() : k; }, A = lines(a), B = lines(c), n = A.length, m = B.length;
      if (n * m > 4e6) throw Error('These are too long to compare here (about 2,000 lines each at most).');
      const L = [...Array(n + 1)].map(() => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = norm(A[i]) === norm(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      const out = []; let i = 0, j = 0, add = 0, del = 0; while (i < n || j < m) { if (i < n && j < m && norm(A[i]) === norm(B[j])) { out.push('  ' + A[i]); i++; j++; } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out.push('+ ' + B[j]); j++; add++; } else { out.push('- ' + A[i]); i++; del++; } }
      return { out: out.join('\n'), info: add || del ? count(add, 'line') + ' added, ' + count(del, 'line') + ' removed' : 'No differences' };
    } }),
    slug: b => textTool(b, { placeholder: 'One title per line', outRows: 5, options: field('Join words with', select('sep', [['-', 'Hyphen'], ['_', 'Underscore']], '-')) + field('Longest', select('max', [['0', 'No limit'], ['60', '60 characters'], ['80', '80 characters']], '0')), run: (t, o) => {
      const out = lines(t).filter(x => x.trim()).map(l => { let s = l.replace(/[øØ]/g, 'o').replace(/[æÆ]/g, 'ae').replace(/[œŒ]/g, 'oe').replace(/ß/g, 'ss').replace(/[đĐð]/g, 'd').replace(/[łŁ]/g, 'l').replace(/[þÞ]/g, 'th').replace(/ı/g, 'i').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, o('sep')).replace(new RegExp('^\\' + o('sep') + '+|\\' + o('sep') + '+$', 'g'), ''); const max = +o('max'); if (max && s.length > max) s = s.slice(0, max).replace(new RegExp('\\' + o('sep') + '[^\\' + o('sep') + ']*$'), ''); return s; });
      return { out: out.join('\n'), info: count(out.length, 'slug') };
    } }),
    linenumbers: b => textTool(b, { options: field('Do', select('mode', ['Add numbers', 'Remove numbers'], 'Add numbers')) + field('Style', select('style', [['. ', '1. '], [') ', '1) '], [': ', '1: '], ['\t', '1 then tab']], '. ')) + check('blank', 'Skip empty lines', true), run: (t, o) => {
      if (o('mode') === 'Remove numbers') return { out: lines(t).map(l => l.replace(/^\s*\d+[.):]?\s*/, '')).join('\n'), info: 'Numbers removed' };
      let n = 0; const out = lines(t).map(l => o('blank') && !l.trim() ? l : (++n) + o('style') + l); return { out: out.join('\n'), info: count(n, 'line') + ' numbered' };
    } }),
    striphtml: b => textTool(b, { placeholder: 'Paste HTML', options: check('links', 'Keep link addresses in brackets', false), run: (t, o) => {
      const doc = new DOMParser().parseFromString(t, 'text/html'); doc.querySelectorAll('script,style,noscript,template').forEach(x => x.remove());
      if (o('links')) doc.querySelectorAll('a[href]').forEach(a => a.append(' (' + a.getAttribute('href') + ')'));
      doc.querySelectorAll('br').forEach(x => x.replaceWith('\n')); doc.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,section,article,header,footer,blockquote,pre').forEach(x => x.append('\n'));
      const out = (doc.body?.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); return { out, info: count(chars(out), 'character') };
    } }),
    reversetext: b => textTool(b, { options: field('Reverse', select('mode', ['Letters', 'Words in each line', 'Line order'], 'Letters')), run: (t, o) => {
      const m = o('mode'), seg = typeof Intl.Segmenter === 'function' ? s => [...new Intl.Segmenter().segment(s)].map(x => x.segment) : s => [...s];
      return { out: m === 'Letters' ? seg(t).reverse().join('') : m === 'Line order' ? lines(t).reverse().join('\n') : lines(t).map(l => l.split(/(\s+)/).reverse().join('')).join('\n'), info: m };
    } }),
    lorem: b => { textTool(b, { placeholder: 'Not needed: choose how much below', options: field('Make', select('what', ['Paragraphs', 'Sentences', 'Words'], 'Paragraphs')) + field('How many', input('n', '3', 'type="number" min="1" max="200"')) + check('start', 'Start with “Lorem ipsum”', true), run: (_, o) => {
      const n = Math.max(1, Math.min(200, Math.round(+o('n') || 1))), w = k => { const out = []; for (let i = 0; i < k; i++) out.push(LOREM[randInt(LOREM.length)]); return out; };
      const sentence = () => { const s = w(8 + randInt(9)).join(' '); return s[0].toUpperCase() + s.slice(1) + '.'; }, para = () => [...Array(4 + randInt(4))].map(sentence).join(' ');
      let out = o('what') === 'Words' ? w(n).join(' ') : o('what') === 'Sentences' ? [...Array(n)].map(sentence).join(' ') : [...Array(n)].map(para).join('\n\n');
      if (o('start')) out = 'Lorem ipsum dolor sit amet, ' + out.replace(/^\w/, c => c.toLowerCase());
      return { out, info: count((out.match(/\S+/g) || []).length, 'word') };
    }, name: 'placeholder.txt' }); b.querySelector('.r5-cols').hidden = true; },
    // ----- Social -----
    postlength: b => {
      b.innerHTML = '<label class="r5-field"><span>Post</span><textarea class="v-input r5-text" id="r5-in" rows="8" placeholder="Paste your post or caption"></textarea></label><div class="r5-limits" id="r5-limits"></div><p class="v-small v-muted">X counts each link as 23 characters and wide characters (Chinese, Japanese, Korean) as 2. Other limits count characters.</p>';
      const L = [['X post', 280, 'x'], ['Threads post', 500], ['Bluesky post', 300], ['Instagram caption', 2200], ['LinkedIn post', 3000], ['YouTube title', 100], ['YouTube description', 5000]];
      wire(b, () => { const t = val(b, 'r5-in') || '', tags = (t.match(/(?<![\p{L}\p{N}_&])#[\p{L}\p{N}_]+/gu) || []).length;
        $(b, '#r5-limits').innerHTML = L.map(([name, max, how]) => { const n = how === 'x' ? xLength(t) : chars(t), over = n > max; return '<div class="r5-limit' + (over ? ' over' : '') + '"><span>' + name + '</span><span class="r5-bar"><i style="width:' + Math.min(100, n / max * 100) + '%"></i></span><b>' + n.toLocaleString() + ' / ' + max.toLocaleString() + '</b><small>' + (over ? (n - max).toLocaleString() + ' over' : (max - n).toLocaleString() + ' left') + '</small></div>'; }).join('')
          + '<div class="r5-limit' + (tags > 30 ? ' over' : '') + '"><span>Instagram hashtags</span><span class="r5-bar"><i style="width:' + Math.min(100, tags / 30 * 100) + '%"></i></span><b>' + tags + ' / 30</b><small>' + (tags > 30 ? (tags - 30) + ' over' : (30 - tags) + ' left') + '</small></div>'; });
    },
    threadsplit: b => textTool(b, { placeholder: 'Paste the long text', options: field('Platform', select('max', [['280', 'X (280)'], ['500', 'Threads (500)'], ['300', 'Bluesky (300)']], '280')) + check('num', 'Number the posts (1/5)', true), name: 'thread.txt', run: (t, o) => {
      const max = +o('max'), count2 = +o('max') === 280 ? xLength : chars, text = t.replace(/\s+/g, ' ').trim(); if (!text) return { out: '', info: '' };
      const split = reserve => { const posts = [], sentences = text.match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) || [text]; let cur = '';
        const push = () => { if (cur.trim()) posts.push(cur.trim()); cur = ''; };
        for (const s of sentences) { if (count2((cur + s).trim()) <= max - reserve) { cur += s; continue; } push(); if (count2(s.trim()) <= max - reserve) { cur = s; continue; } for (const w of s.split(/(\s+)/)) { if (count2((cur + w).trim()) > max - reserve) push(); cur += w; } }
        push(); return posts; };
      let posts = split(0); if (o('num')) { const reserve = (' ' + posts.length + '/' + posts.length).length + 2; posts = split(reserve); posts = posts.map((p, i) => p + ' ' + (i + 1) + '/' + posts.length); }
      return { out: posts.join('\n\n———\n\n'), info: count(posts.length, 'post') + ' · longest ' + Math.max(...posts.map(count2)) + ' of ' + max };
    } }),
    hashtags: b => textTool(b, { placeholder: 'Paste hashtags or text that contains them', options: field('Show as', select('as', ['One line', 'One per line', 'Comma separated'], 'One line')) + check('lower', 'All lower case', false) + check('sort', 'Sort A to Z', false), run: (t, o) => {
      const seen = new Map(); for (const raw of t.match(/#?[\p{L}\p{N}_]+/gu) || []) { if (!raw.startsWith('#') && /#/.test(t)) continue; let tag = '#' + raw.replace(/^#/, ''); if (/^#\d+$/.test(tag)) continue; if (o('lower')) tag = tag.toLowerCase(); const k = tag.toLowerCase(); if (!seen.has(k)) seen.set(k, tag); }
      let tags = [...seen.values()]; if (o('sort')) tags.sort(new Intl.Collator().compare);
      return { out: tags.join(o('as') === 'One per line' ? '\n' : o('as') === 'Comma separated' ? ', ' : ' '), info: count(tags.length, 'hashtag') + (tags.length > 30 ? ' · Instagram allows 30' : '') };
    } }),
    chapters: b => textTool(b, { placeholder: '0:00 Intro\n1:15 Setting up\n4:30 The result', name: 'chapters.txt', run: t => {
      const rows = lines(t).map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^\(?(\d{1,2}(?::\d{1,2}){1,2})\)?\s*[-–—:]?\s*(.*)$/); return m ? { sec: hms(m[1]), title: m[2].trim() || 'Chapter' } : { bad: l }; });
      const problems = []; rows.filter(r => r.bad).forEach(r => problems.push('No time found in “' + r.bad + '”'));
      const ok = rows.filter(r => !r.bad).sort((a, c) => a.sec - c.sec); if (!ok.length) return { out: '', info: 'Write one chapter per line, starting with its time' };
      if (ok[0].sec !== 0) problems.push('The first chapter must start at 0:00');
      if (ok.length < 3) problems.push('YouTube needs at least 3 chapters');
      ok.forEach((r, i) => { if (i && r.sec - ok[i - 1].sec < 10) problems.push('“' + ok[i - 1].title + '” is shorter than 10 seconds'); });
      const long = ok[ok.length - 1].sec >= 3600, f = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return long ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
      return { out: ok.map(r => f(r.sec) + ' ' + r.title).join('\n'), info: problems.length ? 'Fix: ' + problems.join(' · ') : count(ok.length, 'chapter') + ' · follows YouTube’s rules' };
    } }),
    // ----- Security -----
    password: b => {
      b.innerHTML = '<div class="r5-form">' + field('Length', '<input id="len" type="range" min="8" max="64" value="20"> <output id="len-v">20</output>') + check('upper', 'Capitals (A-Z)', true) + check('lower', 'Small letters (a-z)', true) + check('digits', 'Numbers (0-9)', true) + check('symbols', 'Symbols (!#$%…)', true) + check('similar', 'Avoid look-alikes (l, 1, I, O, 0)', true) + field('How many', select('n', ['1', '5', '10'], '5')) + '</div>'
        + '<div class="r5-outhead"><span class="v-small v-muted" id="r5-info"></span><span class="r5-actions"><button class="v-button" id="again">' + ic('refresh-cw') + ' New passwords</button>' + copyBtn('r5-out') + '</span></div><textarea class="v-input r5-text r5-out r5-mono" id="r5-out" rows="5" readonly></textarea>';
      const make = () => { $(b, '#len-v').textContent = val(b, 'len'); let pool = ''; const sets = []; const add = (on, s) => { if (on) { const x = val(b, 'similar') ? s.replace(/[lI1O0o]/g, '') : s; pool += x; sets.push(x); } };
        add(val(b, 'upper'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'); add(val(b, 'lower'), 'abcdefghijklmnopqrstuvwxyz'); add(val(b, 'digits'), '0123456789'); add(val(b, 'symbols'), '!#$%&*+-=?@^_~');
        if (!pool) { $(b, '#r5-out').value = ''; $(b, '#r5-info').textContent = 'Choose at least one kind of character'; return; }
        const len = +val(b, 'len'), one = () => { for (;;) { const p = [...Array(len)].map(() => pool[randInt(pool.length)]).join(''); if (sets.every(s => [...p].some(c => s.includes(c))) || len < sets.length) return p; } };
        $(b, '#r5-out').value = [...Array(+val(b, 'n'))].map(one).join('\n'); $(b, '#r5-info').textContent = 'About ' + Math.floor(len * Math.log2(pool.length)) + ' bits of randomness each'; };
      wire(b, make); $(b, '#again').onclick = make;
    },
    passphrase: b => {
      b.innerHTML = '<div class="r5-form">' + field('Words', select('n', ['4', '5', '6', '7', '8'], '6')) + field('Between words', select('sep', [['-', 'Hyphen'], [' ', 'Space'], ['.', 'Dot'], ['_', 'Underscore']], '-')) + check('cap', 'Capitalise each word', true) + check('num', 'Add a number', true) + field('How many', select('k', ['1', '5'], '5')) + '</div>'
        + '<div class="r5-outhead"><span class="v-small v-muted" id="r5-info"></span><span class="r5-actions"><button class="v-button" id="again">' + ic('refresh-cw') + ' New phrases</button>' + copyBtn('r5-out') + '</span></div><textarea class="v-input r5-text r5-out r5-mono" id="r5-out" rows="5" readonly></textarea>';
      const make = () => { const n = +val(b, 'n'), one = () => { const w = [...Array(n)].map(() => { const x = WORDS[randInt(WORDS.length)]; return val(b, 'cap') ? x[0].toUpperCase() + x.slice(1) : x; }); if (val(b, 'num')) w[randInt(n)] += randInt(10); return w.join(val(b, 'sep')); };
        $(b, '#r5-out').value = [...Array(+val(b, 'k'))].map(one).join('\n'); $(b, '#r5-info').textContent = 'About ' + Math.floor(n * Math.log2(WORDS.length) + (val(b, 'num') ? Math.log2(10 * n) : 0)) + ' bits of randomness each (' + WORDS.length + ' words in the list)'; };
      wire(b, make); $(b, '#again').onclick = make;
    },
    strength: b => formTool(b, field('Password', '<input class="v-input r5-mono" id="pw" type="password" autocomplete="off" spellcheck="false">') + check('show', 'Show it', false), o => {
      const inp = b.querySelector('#pw'); if (inp) inp.type = o('show') ? 'text' : 'password';
      const p = o('pw') || ''; if (!p) return [['', 'Type a password. It stays in this window.']];
      let pool = 0; if (/[a-z]/.test(p)) pool += 26; if (/[A-Z]/.test(p)) pool += 26; if (/\d/.test(p)) pool += 10; if (/[^A-Za-z0-9]/.test(p)) pool += 33;
      let bits = p.length * Math.log2(Math.max(pool, 2)); const notes = [];
      const base = p.toLowerCase().replace(/[!@#$%^&*]+$/, ''), stem = base.replace(/\d+$/, '');
      if (COMMON.includes(base) || (stem.length >= 4 && COMMON.includes(stem))) { bits = Math.min(bits, 10); notes.push('It is one of the most used passwords'); }
      if (/(.)\1{2,}/.test(p)) { bits -= 8; notes.push('It repeats a character'); }
      if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|asdf|zxcv)/i.test(p)) { bits -= 10; notes.push('It contains a sequence like 1234 or qwer'); }
      if (/^[A-Za-z]+\d{1,4}[!@#$%^&*]?$/.test(p)) { bits -= 12; notes.push('A word followed by numbers is a common pattern'); }
      if (p.length < 12) notes.push('Use 12 characters or more');
      bits = Math.max(0, bits); const secs = 2 ** bits / 2 / 1e10;
      const t = secs < 1 ? 'instantly' : secs < 3600 ? hmsOut(secs) : secs < 86400 * 365 ? fmt(secs / 86400, 0) + ' days' : secs < 86400 * 365 * 1e6 ? fmt(secs / 86400 / 365, 0) + ' years' : 'millions of years';
      const grade = bits < 40 ? 'Weak' : bits < 60 ? 'Fair' : bits < 80 ? 'Strong' : 'Very strong';
      return [['Strength', grade, true], ['Guessing time', t + ' (a fast offline attack, 10 billion guesses a second)'], ['Estimated randomness', Math.round(bits) + ' bits'], ['Length', p.length + ' characters'], ...(notes.length ? [['Tips', notes.join('. ') + '.']] : [])];
    }),
    hashtext: b => {
      b.innerHTML = '<label class="r5-field"><span>Text</span><textarea class="v-input r5-text" id="r5-in" rows="6" spellcheck="false"></textarea></label><div class="r5-results" id="r5-results"></div><p class="v-small v-muted">Checksums of the exact text, as UTF-8. MD5 and SHA-1 are fine for checking files but not for security.</p>';
      let n = 0; wire(b, async () => { const k = ++n, t = val(b, 'r5-in') || ''; const r = await native.hashR5({ text: t }, ['sha256', 'sha1', 'sha512', 'md5']).catch(e => ({ error: plain(e) })); if (k !== n) return;
        $(b, '#r5-results').innerHTML = r.error ? esc(r.error) : Object.entries(r.hashes).map(([a, h], i) => '<div class="r5-row"><span>' + a.toUpperCase().replace('SHA', 'SHA-') + '</span><output class="r5-mono" id="r5-h' + i + '">' + h + '</output><button class="v-button quiet r5-mini" data-r5-copy="r5-h' + i + '" aria-label="Copy">' + ic('copy') + '</button></div>').join(''); icons(); });
    },
    hashfile: b => {
      b.innerHTML = '<div class="v-upload" id="r5-drop">' + ic('file-check') + '<h3>Drop a file here</h3><button class="v-button primary" id="r5-pick">Choose a file</button><input type="file" id="r5-file" hidden></div>'
        + field('Published checksum to compare (optional)', '<input class="v-input r5-mono" id="expect" placeholder="Paste the SHA-256 or MD5 from the download page" spellcheck="false">') + '<div class="r5-results" id="r5-results"></div>';
      let last = null; const show = () => { if (!last) return; const exp = (val(b, 'expect') || '').trim().toLowerCase().replace(/\s/g, ''); const match = exp && Object.values(last.hashes).includes(exp);
        $(b, '#r5-results').innerHTML = '<div class="r5-row big"><span>File</span><output>' + esc(last.name) + ' · ' + bytesOut(last.size) + '</output></div>' + (exp ? '<div class="r5-row big ' + (match ? 'ok' : 'bad') + '"><span>Compared</span><output>' + (match ? 'Matches. The file is the one published.' : 'Does not match. Download the file again, or check you copied the whole checksum.') + '</output></div>' : '')
          + Object.entries(last.hashes).map(([a, h], i) => '<div class="r5-row"><span>' + a.toUpperCase().replace('SHA', 'SHA-') + '</span><output class="r5-mono" id="r5-h' + i + '">' + h + '</output><button class="v-button quiet r5-mini" data-r5-copy="r5-h' + i + '" aria-label="Copy">' + ic('copy') + '</button></div>').join(''); icons(); };
      const run = async f => { const p = native.filePath(f); if (!p) return; $(b, '#r5-results').innerHTML = '<p class="v-muted">Reading ' + esc(f.name) + '…</p>'; try { last = await native.hashR5({ path: p }, ['sha256', 'md5', 'sha1', 'sha512']); show(); } catch (e) { $(b, '#r5-results').textContent = plain(e); } };
      $(b, '#r5-pick').onclick = () => $(b, '#r5-file').click(); $(b, '#r5-file').onchange = e => e.target.files[0] && run(e.target.files[0]);
      const d = $(b, '#r5-drop'); d.ondragover = e => { e.preventDefault(); d.classList.add('dragging'); }; d.ondragleave = () => d.classList.remove('dragging'); d.ondrop = e => { e.preventDefault(); e.stopPropagation(); d.classList.remove('dragging'); if (e.dataTransfer.files[0]) run(e.dataTransfer.files[0]); };
      $(b, '#expect').oninput = show;
    },
    // ----- Utilities -----
    units: b => {
      const kinds = Object.keys(UNITS);
      b.innerHTML = '<div class="r5-form">' + field('Measure', select('kind', kinds, 'Length')) + field('Amount', input('amt', '1', 'type="number" step="any"')) + field('From', '<select class="v-select" id="from"></select>') + field('To', '<select class="v-select" id="to"></select>') + '</div><div class="r5-results" id="r5-results"></div>';
      const fill = () => { const u = Object.keys(UNITS[val(b, 'kind')].u); $(b, '#from').innerHTML = u.map(x => '<option>' + esc(x) + '</option>').join(''); $(b, '#to').innerHTML = u.map(x => '<option>' + esc(x) + '</option>').join(''); $(b, '#to').selectedIndex = Math.min(1, u.length - 1); };
      fill(); $(b, '#kind').addEventListener('change', fill);
      /* 0.15.1: very small results keep their digits (1 mm is 6.21e-7 miles, not 0.000001) */const fmtU = n => Number.isFinite(n) && n !== 0 && Math.abs(n) < 1e-4 ? n.toPrecision(3) : fmt(n, 6);
      const conv = (k, v, f, t) => { if (!UNITS[k].temp) return v * UNITS[k].u[f] / UNITS[k].u[t]; const c = f === 'Celsius' ? v : f === 'Fahrenheit' ? (v - 32) * 5 / 9 : v - 273.15; return t === 'Celsius' ? c : t === 'Fahrenheit' ? c * 9 / 5 + 32 : c + 273.15; };
      wire(b, () => { const k = val(b, 'kind'), v = parseFloat(val(b, 'amt')), f = val(b, 'from'), t = val(b, 'to'); if (!Number.isFinite(v)) { $(b, '#r5-results').innerHTML = ''; return; }
        const main = conv(k, v, f, t), all = Object.keys(UNITS[k].u).filter(x => x !== f && x !== t).map(x => [x, conv(k, v, f, x)]);
        $(b, '#r5-results').innerHTML = '<div class="r5-row big"><span>' + esc(fmt(v, 6) + ' ' + f) + '</span><output id="r5-u0">' + esc(fmtU(main)) + ' ' + esc(t) + '</output><button class="v-button quiet r5-mini" data-r5-copy="r5-u0">' + ic('copy') + '</button></div>' + all.map(([x, n]) => '<div class="r5-row"><span>' + esc(x) + '</span><output>' + esc(fmtU(n)) + '</output></div>').join(''); icons(); });
    },
    aspect: b => formTool(b, field('Width', input('w', '1920', 'type="number" min="1"')) + field('Height', input('h', '1080', 'type="number" min="1"')) + field('New width', input('nw', '1280', 'type="number" min="1"')) + field('Or new height', input('nh', '', 'type="number" min="1" placeholder="optional"')), o => {
      const w = +o('w'), h = +o('h'); if (!(w > 0 && h > 0)) return [['', 'Enter a width and height']];
      const gcd = (a, c) => c ? gcd(c, a % c) : a, g = gcd(Math.round(w), Math.round(h)), r = w / h;
      const near = [['16:9', 16 / 9], ['9:16', 9 / 16], ['4:3', 4 / 3], ['1:1', 1], ['4:5', 0.8], ['21:9', 21 / 9], ['3:2', 1.5], ['2:3', 2 / 3]].sort((a, c) => Math.abs(a[1] - r) - Math.abs(c[1] - r))[0];
      const nh = +o('nh'), nw = +o('nw');
      return [['Ratio', Math.round(w) / g + ':' + Math.round(h) / g, true], ['As a number', fmt(r, 4) + ' : 1'], ['Closest common', near[0] + (Math.abs(near[1] - r) < 0.01 ? ' (exact)' : '')], ...(nh > 0 ? [['New size', Math.round(nh * r) + ' × ' + nh]] : nw > 0 ? [['New size', nw + ' × ' + Math.round(nw / r)]] : []), ['Even numbers for video', (nh > 0 ? Math.round(nh * r / 2) * 2 + ' × ' + Math.round(nh / 2) * 2 : nw > 0 ? Math.round(nw / 2) * 2 + ' × ' + Math.round(nw / r / 2) * 2 : '–')]];
    }),
    percent: b => formTool(b, '<h3 class="r5-sub">What is X% of Y?</h3>' + field('Percent', input('p1', '15', 'type="number" step="any"')) + field('Of', input('v1', '80', 'type="number" step="any"'))
      + '<h3 class="r5-sub">X is what percent of Y?</h3>' + field('Value', input('p2', '30', 'type="number" step="any"')) + field('Of', input('v2', '120', 'type="number" step="any"'))
      + '<h3 class="r5-sub">Percentage change</h3>' + field('From', input('a3', '50', 'type="number" step="any"')) + field('To', input('b3', '65', 'type="number" step="any"')), o => {
      const p1 = +o('p1'), v1 = +o('v1'), p2 = +o('p2'), v2 = +o('v2'), a3 = +o('a3'), b3 = +o('b3');
      return [[p1 + '% of ' + v1, fmt(p1 / 100 * v1, 4), true], [p2 + ' of ' + v2, v2 ? fmt(p2 / v2 * 100, 4) + '%' : '–', true], ['From ' + a3 + ' to ' + b3, a3 ? (b3 >= a3 ? '+' : '') + fmt((b3 - a3) / Math.abs(a3) * 100, 4) + '%' : '–', true], [v1 + ' plus ' + p1 + '%', fmt(v1 * (1 + p1 / 100), 4)], [v1 + ' minus ' + p1 + '%', fmt(v1 * (1 - p1 / 100), 4)]];
    }),
    timezone: b => {
      let here = Intl.DateTimeFormat().resolvedOptions().timeZone; const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [here, 'UTC'];
      if (!zones.includes('UTC')) zones.unshift('UTC');
      // Chromium lists some zones by their old names (Asia/Calcutta); show the names people use today.
      const NEW = { 'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Atlantic/Faeroe': 'Atlantic/Faroe' };
      for (let i = 0; i < zones.length; i++) if (NEW[zones[i]]) zones[i] = NEW[zones[i]];
      here = NEW[here] || here;
      for (const z of [here, 'Europe/London', 'America/New_York', 'Asia/Kolkata']) if (!zones.includes(z)) zones.push(z);
      zones.sort();
      const now = new Date(), pad = n => String(n).padStart(2, '0'), local = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + 'T' + pad(now.getHours()) + ':' + pad(now.getMinutes());
      const opts = zones.map(z => [z, z.replace(/_/g, ' ')]);
      formTool(b, field('Date and time', '<input class="v-input" id="dt" type="datetime-local" value="' + local + '">') + field('In', select('from', opts, here)) + field('Show in', select('to', opts, here === 'America/New_York' ? 'Europe/London' : 'America/New_York')) + field('Also show', select('to2', opts, 'Asia/Kolkata')), o => {
        const [d, t] = String(o('dt') || '').split('T'); if (!d || !t) return [['', 'Choose a date and time']];
        const [Y, M, D] = d.split('-').map(Number), [h, m] = t.split(':').map(Number), guess = Date.UTC(Y, M - 1, D, h, m);
        let at = new Date(guess - zoneOffset(o('from'), new Date(guess)) * 60000); at = new Date(guess - zoneOffset(o('from'), at) * 60000);
        const show = z => new Intl.DateTimeFormat(undefined, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(at);
        const diff = (zoneOffset(o('to'), at) - zoneOffset(o('from'), at)) / 60;
        return [[o('from').replace(/_/g, ' '), show(o('from'))], [o('to').replace(/_/g, ' '), show(o('to')), true], [o('to2').replace(/_/g, ' '), show(o('to2'))], ['Difference', (diff >= 0 ? '+' : '') + fmt(diff, 2) + ' hours'], ['UTC', at.toISOString().replace('T', ' ').slice(0, 16)]];
      });
    },
    datecalc: b => { const today = new Date().toISOString().slice(0, 10); formTool(b, '<h3 class="r5-sub">Between two dates</h3>' + field('From', '<input class="v-input" id="d1" type="date" value="' + today + '">') + field('To', '<input class="v-input" id="d2" type="date" value="' + new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) + '">') + '<h3 class="r5-sub">Add or take away days</h3>' + field('Start', '<input class="v-input" id="d3" type="date" value="' + today + '">') + field('Days (use − to go back)', input('n', '90', 'type="number" step="1"')) + check('wd', 'Count weekdays only (Monday to Friday)', false), o => {
      const day = s => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };
      const a = day(o('d1')), c = day(o('d2')); const rows = [];
      if (Number.isFinite(a) && Number.isFinite(c)) { const days = Math.round((c - a) / 864e5); let wd = 0; const st = Math.min(a, c), en = Math.max(a, c); for (let t = st; t < en; t += 864e5) { const w = new Date(t).getUTCDay(); if (w && w < 6) wd++; }
        rows.push(['Days between', count(Math.abs(days), 'day') + (days < 0 ? ' (the second date is earlier)' : ''), true], ['Weeks', fmt(Math.abs(days) / 7, 1)], ['Weekdays', String(wd)]); }
      const s = day(o('d3')), n = Math.round(+o('n') || 0);
      if (Number.isFinite(s)) { let t = s; if (o('wd')) { let left = Math.abs(n); const step = n < 0 ? -864e5 : 864e5; while (left > 0) { t += step; const w = new Date(t).getUTCDay(); if (w && w < 6) left--; } } else t = s + n * 864e5;
        rows.push(['Result', new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t)), true]); }
      return rows; }); },
    qr: b => {
      b.innerHTML = '<div class="r5-qr"><div class="r5-form">' + field('Link or text', '<textarea class="v-input" id="txt" rows="3" spellcheck="false">https://</textarea>') + field('Size', select('px', [['512', '512 px'], ['1024', '1024 px'], ['2048', '2048 px']], '1024')) + field('Colour', '<input class="v-input" id="fg" type="color" value="#000000">') + '</div>'
        + '<figure class="r5-qrbox"><canvas id="qr" width="256" height="256" aria-label="QR code"></canvas><figcaption class="v-small v-muted" id="r5-info"></figcaption></figure></div><div class="v-row r5-actions"><button class="v-button primary" id="png">' + ic('download') + ' Save PNG…</button><button class="v-button" id="svg">Save SVG…</button></div>';
      let code = null;
      const draw = (canvas, px, fg) => { const n = code.size + 8, s = px / n, c = canvas.getContext('2d'); canvas.width = canvas.height = px; c.fillStyle = '#fff'; c.fillRect(0, 0, px, px); c.fillStyle = fg; for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.mod[y][x]) c.fillRect(Math.floor((x + 4) * s), Math.floor((y + 4) * s), Math.ceil(s), Math.ceil(s)); };
      wire(b, () => { const t = val(b, 'txt') || ''; try { if (!t.trim()) throw Error('Type a link or some text'); code = QR.encode(t); draw($(b, '#qr'), 256, val(b, 'fg')); $(b, '#r5-info').textContent = code.size + ' × ' + code.size + ' squares · ' + count([...new TextEncoder().encode(t)].length, 'byte') + '. Test it with your phone camera before printing.'; } catch (e) { code = null; const c = $(b, '#qr').getContext('2d'); c.clearRect(0, 0, 256, 256); $(b, '#r5-info').textContent = plain(e); } });
      $(b, '#png').onclick = async () => { if (!code) return; const c = document.createElement('canvas'); draw(c, +val(b, 'px'), val(b, 'fg')); await native.saveFileR5('QR code.png', c.toDataURL('image/png').split(',')[1], 'base64').catch(e => S().notify(plain(e))); };
      $(b, '#svg').onclick = async () => { if (!code) return; const n = code.size + 8; let p = ''; for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.mod[y][x]) p += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'; await native.saveFileR5('QR code.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges"><rect width="' + n + '" height="' + n + '" fill="#fff"/><path fill="' + val(b, 'fg') + '" d="' + p + '"/></svg>', 'utf8').catch(e => S().notify(plain(e))); };
    },
    // 0.15.5 (S1, S2): the size depends on the codec. Typical bitrates for good quality at each size, per codec.
    filesize: b => {
      const RES = { '720': 0.444, '1080': 1, '1440': 1.778, '2160': 4 }, CODECS = [['h264', 'H.264', 1], ['h265', 'H.265 (HEVC)', 0.6], ['vp9', 'VP9', 0.65], ['av1', 'AV1', 0.5], ['prores', 'ProRes 422', 0], ['proreshq', 'ProRes 422 HQ', 0]];
      const rate = (codec, res, fps) => { const px = RES[res], f = fps > 30 ? 1.5 : 1; if (codec === 'prores') return 147 * px * fps / 30; if (codec === 'proreshq') return 220 * px * fps / 30; return 8 * Math.pow(px, 0.85) * f * CODECS.find(c => c[0] === codec)[2]; };
      const mac = window.native?.platform === 'darwin', note = mac ? 'This Mac: Apple chips encode H.264 and H.265 in hardware; M1 Pro, Max and later also ProRes. AV1 is played back in hardware on M3 and later but encoded slowly.' : 'Windows: NVIDIA (GTX 10 and later), Intel (6th gen and later) and AMD (RX 400 and later) graphics encode H.264 and H.265 in hardware; AV1 needs NVIDIA RTX 40, Intel Arc or AMD RX 7000. ProRes is encoded by the processor only.';
      return formTool(b, '<h3 class="r5-sub">How big will the file be?</h3>' + field('Length (h:m:s)', input('len', '10:00')) + field('Resolution', select('res', [['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']], '1080')) + field('Frame rate', select('fps', ['24', '25', '30', '50', '60'], '30')) + field('Codec', select('codec', [...CODECS.map(c => [c[0], c[1]]), ['custom', 'My own bitrate']], 'h264')) + field('My own bitrate (Mbps)', input('mbps', '12', 'type="number" step="any" min="0"')) + field('Sound (kbps)', select('ab', ['128', '192', '256', '320'], '192'))
      + '<h3 class="r5-sub">What bitrate fits a size?</h3>' + field('Fit under (MB)', input('target', '25', 'type="number" min="1"')) + '<p class="v-small v-muted r5-codec-note">' + esc(note) + '</p>', o => {
        const sec = hms(o('len')); if (!(sec > 0)) return [['', 'Write the length like 10:00 or 1:02:30']];
        const res = o('res'), fps = +o('fps'), codec = o('codec'), ab = +o('ab'), v = codec === 'custom' ? +o('mbps') : rate(codec, res, fps), size = m => (m * 1e6 + ab * 1e3) * sec / 8, fit = (+o('target') * 1e6 * 8 / sec - ab * 1000) / 1e6;
        return [['File size', bytesOut(size(v)), true], ['Video bitrate', fmt(v, 1) + ' Mbps'], ['Per minute', bytesOut(size(v) / sec * 60)],
          ...CODECS.filter(c => c[0] !== codec).map(c => [c[1], bytesOut(size(rate(c[0], res, fps)))]),
          ['Bitrate to fit ' + o('target') + ' MB', fit > 0.1 ? fmt(fit, 2) + ' Mbps for the picture' : 'Too long for this size', true]];
      });
    },
    timecode: b => formTool(b, field('Frame rate', select('fps', FPS, '30')) + field('Timecode (HH:MM:SS:FF)', input('tc', '00:01:30:15')) + field('Or frames', input('fr', '', 'type="number" min="0" placeholder="optional"')) + field('Or seconds', input('sec', '', 'type="number" step="any" min="0" placeholder="optional"')), o => {
      const fps = +o('fps'), nom = Math.round(fps), fr = o('fr'), sec = o('sec'); let frames;
      if (fr !== '' && fr != null) frames = Math.round(+fr); else if (sec !== '' && sec != null) frames = Math.round(+sec * fps); else frames = tcParse(o('tc'), fps);
      const real = frames / fps;
      return [['Timecode', tcFormat(frames, fps), true], ['Frames', frames.toLocaleString(), true], ['Seconds (real time)', fmt(real, 3)], ['Clock time', hmsOut(real)], ...(nom !== fps ? [['Note', 'At ' + fps + ' fps, non-drop timecode runs ' + fmt((nom / fps - 1) * 100, 2) + '% slower than the clock.']] : [])];
    }),
    stopwatch: b => {
      b.innerHTML = '<div class="r5-watch"><div class="r5-modes"><button class="v-button on" data-mode="sw">Stopwatch</button><button class="v-button" data-mode="cd">Timer</button></div><output class="r5-clock" id="clock">0:00.0</output>'
        + '<div class="r5-cd" hidden>' + field('Minutes', input('min', '3', 'type="number" min="0" max="999"')) + field('Seconds', input('sec', '0', 'type="number" min="0" max="59"')) + '</div>'
        + '<div class="v-row r5-actions"><button class="v-button primary" id="go">Start</button><button class="v-button" id="lap">Lap</button><button class="v-button quiet" id="reset">Reset</button></div><ol class="r5-laps" id="laps"></ol></div>';
      let mode = 'sw', start = 0, acc = 0, running = false, timer = null, laps = [], beeped = false;
      const fmtT = ms => { const neg = ms < 0, t = Math.abs(ms), m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60, d = Math.floor(t / 100) % 10; return (neg ? '−' : '') + (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0') + '.' + d; };
      const total = () => +val(b, 'min') * 60000 + +val(b, 'sec') * 1000;
      const now = () => acc + (running ? performance.now() - start : 0);
      const beep = () => { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.2, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.2); o.start(); o.stop(c.currentTime + 1.2); } catch {} };
      const tick = () => { if (!$(b, '#clock')?.isConnected) { clearInterval(timer); return; } const t = mode === 'sw' ? now() : total() - now(); $(b, '#clock').textContent = fmtT(mode === 'cd' ? Math.max(t, 0) : t); $(b, '#clock').classList.toggle('done', mode === 'cd' && t <= 0); if (mode === 'cd' && t <= 0 && running && !beeped) { beeped = true; beep(); running = false; acc = total(); $(b, '#go').textContent = 'Start'; } };
      const reset = () => { running = false; acc = 0; laps = []; beeped = false; $(b, '#laps').innerHTML = ''; $(b, '#go').textContent = 'Start'; tick(); };
      $(b, '#go').onclick = () => { if (running) { acc = now(); running = false; $(b, '#go').textContent = 'Start'; } else { if (mode === 'cd' && now() >= total()) reset(); start = performance.now(); running = true; $(b, '#go').textContent = 'Pause'; } };
      $(b, '#lap').onclick = () => { if (mode !== 'sw' || !running) return; const t = now(); laps.push(t); $(b, '#laps').insertAdjacentHTML('afterbegin', '<li><span>Lap ' + laps.length + '</span><b>' + fmtT(t - (laps[laps.length - 2] || 0)) + '</b><small>' + fmtT(t) + '</small></li>'); };
      $(b, '#reset').onclick = reset;
      b.querySelectorAll('[data-mode]').forEach(x => x.onclick = () => { mode = x.dataset.mode; b.querySelectorAll('[data-mode]').forEach(y => y.classList.toggle('on', y === x)); $(b, '.r5-cd').hidden = mode !== 'cd'; $(b, '#lap').hidden = mode !== 'sw'; reset(); });
      b.querySelectorAll('.r5-cd input').forEach(x => x.oninput = () => { if (!running) tick(); });
      timer = setInterval(tick, 50); tick();
    },
    colour: b => formTool(b, field('Colour', '<span class="r5-colourrow"><input class="v-input" id="pick" type="color" value="#3b82f6">' + input('hex', '#3b82f6', 'spellcheck="false"') + '</span>') + field('Or RGB', input('rgb', '', 'placeholder="59, 130, 246"')) + field('Or HSL', input('hsl', '', 'placeholder="217, 91, 60"')), o => {
      let rgb = null; const r = String(o('rgb') || '').match(/\d+(\.\d+)?/g), h = String(o('hsl') || '').match(/\d+(\.\d+)?/g);
      if (r?.length === 3) rgb = r.map(x => Math.max(0, Math.min(255, Math.round(+x)))); else if (h?.length === 3) rgb = hslRgb(h.map(Number)); else rgb = hexRgb(o('hex')) || hexRgb(o('pick'));
      if (!rgb) return [['', 'Write a colour like #3b82f6']];
      const hex = '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join(''), hsl = rgbHsl(rgb), cw = contrast(rgb, [255, 255, 255]), cb = contrast(rgb, [0, 0, 0]);
      const sw = b.querySelector('.r5-swatch') || (() => { const d = document.createElement('div'); d.className = 'r5-swatch'; b.querySelector('.r5-form').append(d); return d; })(); sw.style.background = hex; sw.textContent = 'Aa'; sw.style.color = cw >= cb ? '#fff' : '#000';
      const grade = c => c >= 7 ? 'passes AAA' : c >= 4.5 ? 'passes AA' : c >= 3 ? 'large text only' : 'too low';
      return [['HEX', hex, true], ['RGB', 'rgb(' + rgb.join(', ') + ')'], ['HSL', 'hsl(' + hsl[0] + ', ' + hsl[1] + '%, ' + hsl[2] + '%)'], ['On white', fmt(cw, 2) + ':1, ' + grade(cw)], ['On black', fmt(cb, 2) + ':1, ' + grade(cb)]];
    }) || colourSync(b),
    picker: b => {
      b.innerHTML = '<div class="r5-modes"><button class="v-button on" data-mode="list">From a list</button><button class="v-button" data-mode="coin">Coin</button><button class="v-button" data-mode="dice">Dice</button></div>'
        + '<div data-pane="list">' + field('Names or options, one per line', '<textarea class="v-input r5-text" id="items" rows="7"></textarea>') + field('Pick', select('n', ['1', '2', '3', '5', '10'], '1')) + '</div>'
        + '<div data-pane="dice" hidden>' + field('Dice', select('dn', ['1', '2', '3', '4', '5'], '2')) + field('Sides', select('ds', ['4', '6', '8', '10', '12', '20', '100'], '6')) + '</div>'
        + '<div class="v-row r5-actions"><button class="v-button primary" id="go">' + ic('dices') + ' Pick</button></div><output class="r5-pick" id="out" aria-live="polite"></output><p class="v-small v-muted">Uses this Mac’s secure random numbers, so every choice is equally likely.</p>';
      let mode = 'list';
      b.querySelectorAll('[data-mode]').forEach(x => x.onclick = () => { mode = x.dataset.mode; b.querySelectorAll('[data-mode]').forEach(y => y.classList.toggle('on', y === x)); b.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== mode; }); $(b, '#out').textContent = ''; });
      $(b, '#go').onclick = () => { const out = $(b, '#out');
        if (mode === 'coin') { out.textContent = randInt(2) ? 'Heads' : 'Tails'; return; }
        if (mode === 'dice') { const r = [...Array(+val(b, 'dn'))].map(() => 1 + randInt(+val(b, 'ds'))); out.textContent = r.join('  ·  ') + (r.length > 1 ? '   (total ' + r.reduce((a, c) => a + c, 0) + ')' : ''); return; }
        const items = lines(val(b, 'items') || '').map(x => x.trim()).filter(Boolean); if (!items.length) { out.textContent = 'Add some names first.'; return; }
        const pool = [...items], n = Math.min(+val(b, 'n'), pool.length), picked = []; for (let i = 0; i < n; i++) picked.push(pool.splice(randInt(pool.length), 1)[0]); out.textContent = picked.join(', ');
      };
    }
  };

  globalThis.toolsUiR5 = { allTools, page, suggest, openPalette, IMPL };
})();
