/* 0.20: text styling from the wishlist (section 4).
   Drawing (window.textV20.build / frame, called by buildV11 / frameV11 in editor.js, so the editor preview and the
   export window draw the same frame): coloured words (runs), drop shadow, box, italic, exits other than fade, letters
   that disappear from the end, a layer that follows a person, text behind the cut-out person, hand-drawn callouts,
   and a Hindi and emoji fallback that matches the weight of the text.
   Commands (main window only, window.cmdV17): the extra options of add_text and update_elements, add_callout and the
   built-in text kit. */
(() => {
  'use strict';
  const A = window.titleModelV11; if (!A) return;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), SVGNS = 'http://www.w3.org/2000/svg';
  const fam = f => '"' + String(f).replace(/["\\;]/g, '') + '"';
  const rgba = (hex, o) => { const n = parseInt(String(hex || '#000000').slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + clamp(o ?? 1) + ')'; };
  const EXITS = ['fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale-down', 'wipe', 'typewriter'];
  // Hindi in a font without Devanagari falls back to Mukta (400, 700, 800, bundled) instead of the system's light
  // Devanagari, so a bold headline stays bold; emoji always come from Apple Color Emoji or the system emoji font.
  const FALLBACK = '"Mukta", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

  // Hand-drawn callouts: a hidden preset (category v20 is not in the editor's list) whose shape is drawn here.
  if (!A.preset('v20-callout')) {
    A.catalog.push({ id: 'v20-callout', category: 'v20', name: 'Drawn callout', layout: 'v20-callout', motion: 'fade', text: '', subtitle: '', kicker: '', font: 'DM Sans', weight: 700, size: 20, align: 'center', colour: '#ffffff', accent: '#ffe14d', background: 'transparent', width: 30, h: 20, legibility: 'none', upper: false, x: 50, y: 50 });
    A.shapes.push('v20-callout');
  }

  // ---------------------------------------------------------------- drawing
  function walkText(node, fn) { const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), list = []; while (w.nextNode()) list.push(w.currentNode); list.forEach(fn); }
  // Rich text: every character drawn in the headline is matched to its place in e.text (the renderer turns runs of
  // white space into one space or line break) and wrapped in a span styled like its run.
  function applyRuns(el, e, main) {
    const runs = e.runs20, text = String(e.text || ''); if (!Array.isArray(runs) || !runs.length || !main) return;
    const ends = []; let at = 0; for (const r of runs) { at += String(r.text).length; ends.push(at); }
    const runAt = i => { const k = ends.findIndex(x => i < x); return k < 0 ? runs.length - 1 : k; };
    let p = 0;
    walkText(main, node => {
      const s = node.nodeValue; if (!s) return; const segs = [];
      for (const ch of s) {
        if (/\s/.test(ch)) { while (p < text.length && /\s/.test(text[p])) p++; segs.push([null, ch]); continue; }
        let guard = 0; while (p < text.length && text.slice(p, p + ch.length) !== ch && guard++ < 8) p++;
        const k = runAt(p); p += ch.length; const last = segs[segs.length - 1];
        if (last && last[0] === k) last[1] += ch; else segs.push([k, ch]);
      }
      if (segs.every(x => x[0] === null)) return;
      const frag = document.createDocumentFragment();
      for (const [k, str] of segs) {
        if (k === null) { frag.append(document.createTextNode(str)); continue; }
        const r = runs[k], span = document.createElement('span'); span.className = 'v20-run'; span.textContent = str;
        if (r.color) span.style.color = r.color;
        if (r.font) span.style.fontFamily = fam(r.font) + ', ' + FALLBACK;
        if (r.weight) span.style.fontWeight = r.weight;
        if (r.italic != null) span.style.fontStyle = r.italic ? 'italic' : 'normal';
        if (r.size && e.size) span.style.fontSize = (r.size / e.size).toFixed(4) + 'em';
        if (r.background) { span.classList.add('v20-mark'); span.style.backgroundColor = r.background; }
        frag.append(span);
      }
      node.replaceWith(frag);
    });
  }
  function fontsOf(e) { const out = []; if (e.font) out.push([e.font, e.weight || 600, e.italic20]); for (const r of e.runs20 || []) out.push([r.font || e.font || 'DM Sans', r.weight || e.weight || 600, r.italic ?? e.italic20]); return out; }
  function loadFonts(e, sample) { return Promise.all(fontsOf(e).map(([f, w, it]) => document.fonts.load((it ? 'italic ' : '') + w + ' 40px ' + fam(f), sample || String(e.text || 'A')).catch(() => null))); }

  function build(el, e) {
    const d = el._v11; if (!d) return;
    if (e.behind20) el.dataset.behind20 = '1'; else delete el.dataset.behind20;
    if (e.kind === 'icon') return;
    // fallback fonts for Hindi and emoji
    const ff = el.style.fontFamily; if (ff && !/Mukta/.test(ff)) el.style.fontFamily = ff.replace(/,\s*sans-serif\s*$/, '') + ', ' + FALLBACK;
    for (const n of el.querySelectorAll('.v11-sub[style*="font-family"]')) if (!/Mukta/.test(n.style.fontFamily)) n.style.fontFamily = n.style.fontFamily.replace(/,\s*sans-serif\s*$/, '') + ', ' + FALLBACK;
    if (d.layout === 'v20-callout') return buildCallout(el, e, d);
    applyRuns(el, e, d.pieces.main);
    if (e.runs20?.length) loadFonts(e).catch(() => {});
    el.style.fontStyle = e.italic20 ? 'italic' : '';
    const sh = e.shadow20;
    d.box.style.filter = sh ? 'drop-shadow(' + ((sh.x ?? 0) / 100) + 'em ' + ((sh.y ?? 6) / 100) + 'em ' + ((sh.blur ?? 20) / 100) + 'em ' + rgba(sh.color || '#000000', (sh.opacity ?? 60) / 100) + ')' : '';
    const bx = e.box20;
    if (bx) { el.dataset.box20 = '1'; el.style.setProperty('--v20-box', rgba(bx.color || '#000000', (bx.opacity ?? 100) / 100)); el.style.setProperty('--v20-pad', ((bx.padding ?? 30) / 100 * .6).toFixed(3) + 'em ' + ((bx.padding ?? 30) / 100).toFixed(3) + 'em'); el.style.setProperty('--v20-radius', ((bx.radius ?? 20) / 100).toFixed(3) + 'em'); }
    else delete el.dataset.box20;
    d.g20 = null;
    if (e.exit20 === 'typewriter') {
      const list = [];
      for (const piece of [d.pieces.kicker, d.pieces.main, d.pieces.sub]) if (piece) walkText(piece, node => {
        const parts = A.graphemes(node.nodeValue); if (parts.length < 2 && !parts[0]?.trim()) return; const frag = document.createDocumentFragment();
        for (const g of parts) { if (!g.trim()) { frag.append(document.createTextNode(g)); continue; } const s = document.createElement('span'); s.className = 'v20-g'; s.textContent = g; frag.append(s); list.push(s); }
        node.replaceWith(frag);
      });
      d.g20 = list;
    }
  }

  function followAt(f, time) {
    const k = f.keys; if (time <= k[0][0]) return { x: k[0][1], y: k[0][2] }; const last = k[k.length - 1]; if (time >= last[0]) return { x: last[1], y: last[2] };
    let i = 1; while (i < k.length && k[i][0] < time) i++; const a = k[i - 1], b = k[i], u = (time - a[0]) / Math.max(1e-6, b[0] - a[0]);
    return { x: a[1] + (b[1] - a[1]) * u, y: a[2] + (b[2] - a[2]) * u };
  }

  function zOrder(el, e) {
    // behind the cut-out person: under every video layer (they start at z-index 8), above the main track
    // (text is otherwise under video layers; in a project with text behind the person, every other text and callout
    // goes above the video layers, so the cut-out person does not hide it)
    if (e.behind20) { el.style.zIndex = '7'; el.dataset.behind20 = '1'; }
    else { if (el.dataset.behind20) delete el.dataset.behind20; const others = !!el.parentElement?.querySelector('[data-behind20]'); if (others) { el.style.zIndex = '30'; el.dataset.front20 = '1'; } else if (el.dataset.front20) { el.style.zIndex = ''; delete el.dataset.front20; } }
  }
  function frame(el, e, time) {
    const d = el._v11; if (!d) return; zOrder(el, e); if (e.kind === 'icon') return;
    // a layer that follows a person
    if (e.follow20?.keys?.length > 1) { const p = followAt(e.follow20, time); el.style.left = clamp(p.x + (+e.follow20.ox || 0), 0, 100) + '%'; el.style.top = clamp(p.y + (+e.follow20.oy || 0), 0, 100) + '%'; el.dataset.follow20 = '1'; }
    else if (el.dataset.follow20) { delete el.dataset.follow20; el.style.left = e.x + '%'; delete el.dataset.fitV11; }
    if (d.layout === 'v20-callout') return frameCallout(el, e, d, time);
    /* 0.21: a box behind text that animates in grows in with the first words (it used to stand empty for the first
       frames, then the words arrived): it fades in with the first word */
    if (e.box20 && e.animation && e.animation !== 'none') { const bx = e.box20, u0 = A.unit(e, time, 'main', 0), k = clamp(Math.max(u0.raw * 2.2, 0), 0, 1); /* with the first word: no sooner, and solid by the time that word is half in */
      el.style.setProperty('--v20-box', rgba(bx.color || '#000000', (bx.opacity ?? 100) / 100 * k)); }
    // exits
    el.style.clipPath = ''; d.box.style.scale = '';
    const exit = e.animateOut === false ? null : e.exit20;
    if (exit && exit !== 'fade') {
      const p = A.clock(e, time).out, k = 1 - p;
      if (exit === 'slide-up' || exit === 'slide-down') el.style.translate = '0 ' + ((exit === 'slide-up' ? -1 : 1) * k * 1.4).toFixed(4) + 'em';
      else if (exit === 'slide-left' || exit === 'slide-right') el.style.translate = ((exit === 'slide-left' ? -1 : 1) * k * 60).toFixed(3) + 'cqw 0';
      else if (exit === 'scale-down') d.box.style.scale = String((1 - .75 * A.ease.inOut(k)).toFixed(4));
      else if (exit === 'wipe') { el.style.opacity = 1; el.style.clipPath = 'inset(-60% -60% -60% ' + (A.ease.inOut(k) * 100 + (k > 0 ? 0 : -60)).toFixed(3) + '%)'; }
      else if (exit === 'typewriter') el.style.opacity = 1;
      if (d.g20) { const n = d.g20.length, show = exit === 'typewriter' ? Math.ceil(n * p - 1e-6) : n; d.g20.forEach((s, i) => { s.style.visibility = i < show ? '' : 'hidden'; }); }
    }
  }

  // ---------------------------------------------------------------- drawn callouts
  function buildCallout(el, e, d) {
    const svg = document.createElementNS(SVGNS, 'svg'); svg.classList.add('v20-callout');
    const line = document.createElementNS(SVGNS, 'path'), head = document.createElementNS(SVGNS, 'path');
    for (const p of [line, head]) { p.setAttribute('pathLength', '1'); p.setAttribute('fill', 'none'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); svg.append(p); }
    d.box.append(svg); d.c20 = { svg, line, head };
  }
  // Points are kept as fractions of the layer's box, so moving or resizing the layer in the editor moves the drawing.
  function frameCallout(el, e, d, time) {
    const c = e.callout20, g = d.c20; if (!c || !g) return;
    const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) return;
    const W = el.offsetParent?.clientWidth || w / ((e.width || 30) / 100), s = Math.max(1.5, W * (c.thickness || 9) / 1000), j = (i, amp) => (A.hash(e.id + '|c|' + i) * 2 - 1) * amp, f = n => n.toFixed(1);
    g.svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    for (const p of [g.line, g.head]) { p.style.stroke = e.accent || '#ffe14d'; p.style.strokeWidth = s + 'px'; }
    const clock = A.clock(e, time), len = c.draw === false ? 0 : (+c.draw || .6), prog = len ? A.ease.inOut(clamp(clock.t / len)) : 1;
    el.style.opacity = clock.out;
    let d1 = '', d2 = '';
    if (c.kind === 'arrow') {
      const [x0, y0, x1, y1] = [c.a[0] * w, c.a[1] * h, c.b[0] * w, c.b[1] * h], L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L, ny = (x1 - x0) / L, bend = L * (.16 + j(1, .05));
      const qx = (x0 + x1) / 2 + nx * bend, qy = (y0 + y1) / 2 + ny * bend, tl = Math.hypot(x1 - qx, y1 - qy) || 1, tx = (x1 - qx) / tl, ty = (y1 - qy) / tl, size = Math.min(L * .35, s * 6);
      const rot = a => [-tx * Math.cos(a) + ty * Math.sin(a), -tx * Math.sin(a) - ty * Math.cos(a)], [ax, ay] = rot(.5 + j(2, .06)), [bx, by] = rot(-.48 + j(3, .06));
      d1 = 'M' + f(x0) + ' ' + f(y0) + ' Q' + f(qx + j(4, s)) + ' ' + f(qy + j(5, s)) + ' ' + f(x1) + ' ' + f(y1);
      d2 = 'M' + f(x1 + ax * size) + ' ' + f(y1 + ay * size) + ' L' + f(x1) + ' ' + f(y1) + ' L' + f(x1 + bx * size) + ' ' + f(y1 + by * size);
    } else if (c.kind === 'circle') {
      const pts = [], n = 48, a0 = -2.2 + j(1, .2), turn = Math.PI * 2 * 1.12, rx = w / 2 - s * 2, ry = h / 2 - s * 2;
      for (let i = 0; i <= n; i++) { const a = a0 + turn * i / n, r = 1 + .04 * Math.sin(i * .5 + j(2, 3)) - .06 * i / n; pts.push(f(w / 2 + Math.cos(a) * rx * r) + ' ' + f(h / 2 + Math.sin(a) * ry * r)); }
      d1 = 'M' + pts.join(' L');
    } else {
      const y = h * .55, x0 = s * 2, x1 = w - s * 2, k = 6, pts = [];
      for (let i = 0; i <= k; i++) { const t = i / k; pts.push(f(x0 + (x1 - x0) * t) + ' ' + f(y + Math.sin(t * Math.PI * 1.5 + j(1, 1)) * h * .12 + j(i + 3, s * .4))); }
      d1 = 'M' + pts[0] + ' S' + pts.slice(1).map((p, i) => { const [px, py] = p.split(' ').map(Number), prev = pts[i].split(' ').map(Number); return f((px + prev[0]) / 2) + ' ' + f(py) + ' ' + p; }).join(' ');
    }
    g.line.setAttribute('d', d1); g.head.setAttribute('d', d2);
    const lineP = d2 ? clamp(prog / .78) : prog, headP = d2 ? clamp((prog - .78) / .22) : 0;
    g.line.style.strokeDasharray = '1'; g.line.style.strokeDashoffset = String(1 - lineP);
    g.head.style.strokeDasharray = '1'; g.head.style.strokeDashoffset = String(1 - headP); g.head.style.opacity = d2 ? (headP > 0 ? 1 : 0) : 0;
  }

  window.textV20 = { build, frame, loadFonts, EXITS };
  /* 0.20: the safe-area checks elsewhere (visual_check, check_project) ask here, so both judge the drawn letters */
  setTimeout(() => { if (window.textV20) Object.assign(window.textV20, { measure: (st, el) => measure(st, el), safeOf: (b, pf) => safeOf(b, pf) }); });

  // ---------------------------------------------------------------- commands (main window only)
  const C = window.cmdV17; if (!C) return;
  const N = () => window.draftModelV155, D = window.draftModelV13, fail = m => D.fail(m), has = (a, k) => a[k] !== undefined;
  const r1 = n => Math.round(n * 10) / 10, r2 = n => Math.round(n * 100) / 100;
  const speedOf = s => Number(s.speed) || 1;
  const hexOk = v => /^#[0-9a-fA-F]{6}$/.test(String(v || ''));
  const numIn = (v, lo, hi, name) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) fail(name + ' must be a number from ' + lo + ' to ' + hi + '.'); return n; };
  const OWN = ['runs', 'italic', 'stroke', 'shadow', 'box', 'tracking', 'leading', 'below', 'gap', 'anchor', 'snap_to_safe', 'platform', 'animate_by', 'stagger', 'on_beat', 'behind_subject', 'above_video', 'attach_to', '_v20'];
  /* 0.21: the lower limit is the text's lower edge, not its centre, and sits where the platforms' own guidance puts it (Meta: keep the bottom third free) */
  const SAFE = { instagram: { left: 5, top: 12, right: 88, bottom: 68, label: 'Instagram Reels' }, shorts: { left: 5, top: 10, right: 86, bottom: 70, label: 'YouTube Shorts' }, tiktok: { left: 5, top: 11, right: 87, bottom: 68, label: 'TikTok' } };
  const elementAt = (s, id) => { const e = (s.elements || []).find(x => x.id === id); if (!e) fail(`There is no title or text with id "${id}". get_project lists them.`); return e; };

  function fontKnown(name) {
    const want = String(name || '').trim(); if (!want) fail('font cannot be empty.');
    const all = new Set((A.fonts || []).map(f => f[0])); try { for (const f of document.fonts) all.add(String(f.family).replace(/^["']|["']$/g, '')); } catch { }
    const hit = [...all].find(f => f.toLowerCase() === want.toLowerCase()); if (hit) return hit;
    const near = [...all].filter(f => f.toLowerCase().includes(want.toLowerCase().split(' ')[0])).slice(0, 3);
    fail(`There is no font called "${want}" in Video Catter.${near.length ? ' Closest: ' + near.join(', ') + '.' : ''} list_fonts lists every font.`);
  }

  // The drawn box of a layer, in percent of the frame, read from the editor's own renderer (the one the export uses).
  // Fonts must already be loaded (prepare() does it before the edit).
  function measure(s, e) {
    if (!e || !window.cardStageV18 || e.kind === 'icon') return null;
    const [rw, rh] = String(s.ratio || '16/9').split('/').map(Number), w = 1000, h = Math.round(w * rh / rw);
    const ed = document.querySelector('#vv-editor'), inEditor = !!ed && ed.getClientRects().length > 0, stage = document.createElement('div'), layer = document.createElement('div');
    stage.className = inEditor ? 'ed-canvas' : 'p18-stage'; layer.className = inEditor ? 'ed-layer' : 'p18-layer'; stage.setAttribute('aria-hidden', 'true');
    stage.style.cssText = 'position:fixed;left:-20000px;top:0;width:' + w + 'px;height:' + h + 'px;max-width:none;max-height:none;min-height:0;aspect-ratio:auto;margin:0;border-radius:0;overflow:visible;visibility:hidden;pointer-events:none;container-type:inline-size';
    stage.append(layer); (inEditor ? ed : document.querySelector('#visor-app') || document.body).append(stage);
    try {
      const len = e.end - e.start, x = { ...e }; delete x.follow20;
      window.cardStageV18.build(layer, x, String(s.ratio || '16/9')); window.cardStageV18.frame(layer, x, String(s.ratio || '16/9'), e.start + Math.max(.2, Math.min(1.7, len - .45)));
      const sr = stage.getBoundingClientRect(), lr = layer.getBoundingClientRect(), range = document.createRange(), rects = [];
      if (x.templateId === 'v20-callout') rects.push(lr);
      else for (const n of layer.querySelectorAll('.v11-main,.v11-sub,.v11-kicker')) walkText(n, t => { if (!t.nodeValue.trim()) return; range.selectNodeContents(t); for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r); });
      if (!rects.length || !sr.width) return null;
      const lineRects = rects.slice(); if (x.box20 || (x.background && x.background !== 'transparent')) { const b = layer.querySelector('.v11-box')?.getBoundingClientRect(); if (b && b.width > 0) rects.push(b); }
      const L = Math.min(...rects.map(r => r.left)), R = Math.max(...rects.map(r => r.right)), T = Math.min(...rects.map(r => r.top)), B = Math.max(...rects.map(r => r.bottom)), pc = (v, o, size) => Math.round((v - o) / size * 1000) / 10;
      const lines = []; for (const r of lineRects) { const m = (r.top + r.bottom) / 2; if (!lines.some(t => Math.abs(t.m - m) < Math.min(t.h, r.height) * .5)) lines.push({ m, h: r.height }); }
      return { lines: lines.length, box: { left: pc(L, sr.left, sr.width), top: pc(T, sr.top, sr.height), right: pc(R, sr.left, sr.width), bottom: pc(B, sr.top, sr.height) }, layer: { left: pc(lr.left, sr.left, sr.width), right: pc(lr.right, sr.left, sr.width) }, wordTooWide: L < lr.left - 2 || R > lr.right + 2 };
    } catch { return null; } finally { stage.remove(); }
  }
  function fitOf(m) {
    if (!m) return null; const b = m.box, problems = [];
    if (m.wordTooWide) problems.push('a word is wider than the text box: make size smaller or width larger');
    if (b.left < -.2 || b.right > 100.2) problems.push('the text is cut off at the side of the frame');
    if (b.top < -.2 || b.bottom > 100.2) problems.push('the text is cut off at the ' + (b.top < -.2 ? 'top' : 'bottom') + ' of the frame');
    return { lines: m.lines, width_percent: r1(b.right - b.left), height_percent: r1(b.bottom - b.top), box: b, measured: true, fits: !problems.length, ...(problems.length ? { overflow: problems.join('; ') } : {}) };
  }
  function safeOf(box, platform) {
    const z = SAFE[platform] || SAFE.instagram, problems = [], cy = (box.top + box.bottom) / 2;
    if (box.top < z.top - .05) problems.push('top is above ' + z.top + '% (the app\'s top bar)');
    if (box.right > z.right + .05) problems.push('right edge is past ' + z.right + '% (the like and share buttons)');
    if (box.left < z.left - .05) problems.push('left edge is closer than ' + z.left + '% to the side');
    if (box.bottom > z.bottom + .05) problems.push('lower edge is below ' + z.bottom + '% (the caption and buttons area)');
    return { platform: z.label, safe_box: { left: z.left, top: z.top, right: z.right, bottom: z.bottom }, inside: !problems.length, ...(problems.length ? { problems } : {}) };
  }
  const POINTS = { 'top-left': [0, 0], top: [.5, 0], 'top-right': [1, 0], left: [0, .5], centre: [.5, .5], right: [1, .5], 'bottom-left': [0, 1], bottom: [.5, 1], 'bottom-right': [1, 1] };
  const pointOf = (b, anchor) => { const [u, v] = POINTS[anchor] || POINTS.centre; return { x: b.left + (b.right - b.left) * u, y: b.top + (b.bottom - b.top) * v }; };
  // Moves e so that its drawn anchor point lands on want (two passes: the renderer keeps tall text inside the frame).
  function placeAt(s, e, anchor, want) {
    for (let i = 0; i < 3; i++) {
      const m = measure(s, e); if (!m) return false; const p = pointOf(m.box, anchor), dx = (want.x ?? p.x) - p.x, dy = (want.y ?? p.y) - p.y;
      if (Math.abs(dx) < .15 && Math.abs(dy) < .15) return true; e.x = r2(clamp(e.x + dx, 0, 100)); e.y = r2(clamp(e.y + dy, 0, 100));
    }
    return true;
  }
  function layoutOf(s, e) {
    const l = e.layout20; if (!l) return;
    if (l.below) {
      const ref = (s.elements || []).find(x => x.id === l.below); if (!ref) { delete e.layout20.below; return; }
      const rb = measure(s, ref); if (!rb) return; const anchor = l.anchor || 'top', [u] = POINTS[anchor] || [.5];
      const x = l.x != null ? l.x : rb.box.left + (rb.box.right - rb.box.left) * u;
      placeAt(s, e, anchor, { x, y: rb.box.bottom + (l.gap ?? 1.5) });
    } else if (l.anchor && (l.x != null || l.y != null)) placeAt(s, e, l.anchor, { x: l.x, y: l.y });
  }
  function snap(s, e, platform) {
    const z = SAFE[platform] || SAFE.instagram;
    for (let i = 0; i < 3; i++) {
      const m = measure(s, e); if (!m) return null; const b = m.box; let dx = 0, dy = 0;
      if (b.right - b.left > z.right - z.left) return 'The text is wider than the safe area: make size smaller or width narrower.';
      if (b.left < z.left) dx = z.left - b.left; else if (b.right > z.right) dx = z.right - b.right;
      if (b.top < z.top) dy = z.top - b.top; else if (b.bottom > z.bottom) dy = z.bottom - b.bottom;
      if (b.top + dy < z.top - .1) return 'The text is too tall to fit between ' + z.top + '% and ' + z.bottom + '% of the frame.';
      if (Math.abs(dx) < .1 && Math.abs(dy) < .1) return null; e.x = r2(clamp(e.x + dx, 0, 100)); e.y = r2(clamp(e.y + dy, 0, 100));
    }
    return null;
  }
  // elements placed below a changed one move with it (a chain of up to 6)
  function settleFollowers(s, ids) {
    let wave = new Set(ids); for (let n = 0; n < 6 && wave.size; n++) { const next = new Set(); for (const e of s.elements || []) if (e.layout20?.below && wave.has(e.layout20.below) && !ids.includes(e.id)) { layoutOf(s, e); next.add(e.id); } wave = next; }
  }

  // Everything of ours on one element, in the edit. prep holds what had to be fetched first (cut-out layer, head path).
  function applyOwn(s, e, a) {
    const changed = [], prep = a._v20 || {}, sp = speedOf(s);
    if (has(a, 'runs')) {
      if (a.runs === null) { delete e.runs20; changed.push('runs'); }
      else {
        if (!Array.isArray(a.runs) || !a.runs.length || a.runs.length > 40) fail('runs must be a list of 1 to 40 pieces.');
        const runs = a.runs.map((r, i) => {
          const t = String(r?.text ?? ''); if (!t) fail(`runs[${i}].text is empty.`); const o = { text: t.slice(0, 400) };
          if (r.color != null) { if (!hexOk(r.color)) fail(`runs[${i}].color must look like #ff3366.`); o.color = r.color; }
          if (r.font != null) o.font = fontKnown(r.font);
          if (r.weight != null) o.weight = numIn(r.weight, 100, 900, `runs[${i}].weight`);
          if (r.size != null) o.size = numIn(r.size, 6, 200, `runs[${i}].size`);
          if (r.italic != null) o.italic = !!r.italic;
          if (r.background != null) { if (!hexOk(r.background)) fail(`runs[${i}].background must look like #ffe14d.`); o.background = r.background; }
          return o;
        });
        const joined = runs.map(r => r.text).join(''); if (joined.length > 400) fail('The runs together are longer than 400 characters.');
        if (has(a, 'text') && String(a.text) !== joined) fail('text and runs disagree: leave text out, the runs\' texts joined become the text.');
        e.runs20 = runs; e.text = joined; changed.push('runs');
      }
    } else if (has(a, 'text') && e.runs20 && String(a.text) !== e.runs20.map(r => r.text).join('')) {
      // new words for rich text: one run keeps its style; several runs are dropped (their words no longer match)
      if (e.runs20.length === 1) e.runs20 = [{ ...e.runs20[0], text: String(a.text).slice(0, 400) }]; else delete e.runs20;
    }
    if (has(a, 'italic')) { if (a.italic) e.italic20 = true; else delete e.italic20; changed.push('italic'); }
    if (has(a, 'stroke')) {
      if (!a.stroke || +a.stroke.width === 0) { e.strokeWidth = 0; }
      else { if (a.stroke.color != null && !hexOk(a.stroke.color)) fail('stroke.color must look like #000000.'); e.strokeWidth = a.stroke.width != null ? numIn(a.stroke.width, 0, 20, 'stroke.width') : (e.strokeWidth || 6); if (a.stroke.color) e.strokeColour = a.stroke.color; else if (!e.strokeColour) e.strokeColour = '#000000'; }
      changed.push('stroke');
    }
    if (has(a, 'shadow')) {
      if (!a.shadow) delete e.shadow20;
      else { const x = a.shadow, o = {}; if (x.color != null) { if (!hexOk(x.color)) fail('shadow.color must look like #000000.'); o.color = x.color; } for (const [k, lo, hi] of [['blur', 0, 100], ['x', -50, 50], ['y', -50, 50], ['opacity', 0, 100]]) if (x[k] != null) o[k] = numIn(x[k], lo, hi, 'shadow.' + k); e.shadow20 = o; }
      changed.push('shadow');
    }
    if (has(a, 'box')) {
      if (!a.box) delete e.box20;
      else { const x = a.box, o = {}; if (x.color != null) { if (!hexOk(x.color)) fail('box.color must look like #000000.'); o.color = x.color; } for (const [k, lo, hi] of [['radius', 0, 100], ['padding', 0, 100], ['opacity', 0, 100]]) if (x[k] != null) o[k] = numIn(x[k], lo, hi, 'box.' + k); e.box20 = o; }
      changed.push('box');
    }
    if (has(a, 'tracking')) { e.letterSpacing = numIn(a.tracking, -10, 50, 'tracking'); changed.push('tracking'); }
    if (has(a, 'leading')) { e.lineHeight = numIn(a.leading, 70, 250, 'leading'); changed.push('leading'); }
    if (has(a, 'animate_out') && typeof a.animate_out === 'string') {
      if (!EXITS.includes(a.animate_out)) fail('animate_out must be true, false or one of: ' + EXITS.join(', ') + '.');
      e.animateOut = true; if (a.animate_out === 'fade') delete e.exit20; else e.exit20 = a.animate_out; changed.push('animate_out');
    } else if (has(a, 'animate_out')) delete e.exit20;
    if (has(a, 'animate_by')) { if (!['layer', 'word', 'letter'].includes(a.animate_by)) fail('animate_by must be layer, word or letter.'); e.animateBy = a.animate_by; changed.push('animate_by'); }
    if (has(a, 'stagger')) { e.stagger = numIn(a.stagger, 0, .5, 'stagger'); changed.push('stagger'); }
    if (a.on_beat) {
      const line = N().beatLine(s); if (!line.length) fail('This project has no beats yet. Call find_beats first.');
      const len = e.end - e.start, total = D.duration(s) * sp, b = line.filter(x => x.t + len <= total + 1e-6).sort((p, q) => Math.abs(p.t - e.start) - Math.abs(q.t - e.start))[0];
      if (!b) fail('No beat leaves room for the whole text before the end of the video.');
      prep.beat = { from: r2(e.start / sp), to: r2(b.t / sp) }; e.start = b.t; e.end = b.t + len; changed.push('on_beat');
    }
    if (has(a, 'above_video')) { if (a.above_video) e.over = true; else delete e.over; changed.push('above_video'); }
    if (has(a, 'behind_subject')) {
      if (a.behind_subject) delete e.over;
      if (a.behind_subject) { if (!prep.layer) fail('behind_subject needs its own add_text or update_elements call (or apply_edits), so the cut-out can be found or made first.'); e.behind20 = { layer: prep.layer, ...(prep.madeCutout === prep.layer || e.behind20?.made ? { made: true } : {}) }; }
      else {
        /* 0.21: a cut-out layer made only for this text goes with it; left behind, it covers the text (text is under video layers again) */
        const was = e.behind20; delete e.behind20;
        if (was?.made && !(s.elements || []).some(x => x.behind20?.layer === was.layer)) { const n = (s.overlays || []).length; s.overlays = (s.overlays || []).filter(o => o.id !== was.layer); if (s.overlays.length < n) changed.push('cut-out layer removed'); }
      }
      changed.push('behind_subject');
    }
    if (has(a, 'attach_to')) {
      if (!a.attach_to) delete e.follow20;
      else { if (!prep.follow) fail('attach_to needs its own add_text or update_elements call (or apply_edits), so the person can be found first.'); e.follow20 = prep.follow; const p = prep.follow.keys[0]; e.x = r2(clamp(p[1] + prep.follow.ox, 0, 100)); e.y = r2(clamp(p[2] + prep.follow.oy, 0, 100)); }
      changed.push('attach_to');
    }
    // relative layout
    if (has(a, 'below') || has(a, 'anchor') || (e.layout20 && (has(a, 'x') || has(a, 'y') || has(a, 'gap')))) {
      const l = { ...(e.layout20 || {}) };
      if (has(a, 'below')) { if (a.below === null) delete l.below; else { if (a.below === e.id) fail('A layer cannot be placed below itself.'); elementAt(s, a.below); let ref = (s.elements || []).find(x => x.id === a.below), n = 0; while (ref?.layout20?.below && n++ < 8) { if (ref.layout20.below === e.id) fail('That would place the layers below each other in a circle.'); ref = (s.elements || []).find(x => x.id === ref.layout20.below); } l.below = a.below; } }
      if (has(a, 'gap')) l.gap = numIn(a.gap, 0, 50, 'gap');
      if (has(a, 'anchor')) { if (!POINTS[a.anchor]) fail('anchor must be one of: ' + Object.keys(POINTS).join(', ') + '.'); l.anchor = a.anchor; }
      if (has(a, 'x')) l.x = +a.x; else if (has(a, 'below') && !has(a, 'x')) delete l.x;
      if (has(a, 'y') && !l.below) l.y = +a.y;
      if (l.below || l.anchor) e.layout20 = l; else delete e.layout20;
      changed.push('layout');
    }
    return changed;
  }
  function after(s, e, a) {
    if (e.layout20) layoutOf(s, e);
    const note = a.snap_to_safe ? snap(s, e, a.platform) : null;
    if (a.snap_to_safe) (a._v20 || {}).snapNote = note || 'moved inside the safe area';
  }
  const strip = a => { const o = {}; for (const [k, v] of Object.entries(a)) if (!OWN.includes(k) && !(k === 'animate_out' && typeof v === 'string')) o[k] = v; return o; };

  // the draft model's add / update, wrapped so apply_edits gets the same options
  const M = N(), addBase = M.addText, updBase = M.updateElements;
  M.addText = (s, a) => {
    if (!has(a, 'text') && !Array.isArray(a.runs)) fail('Give text (or runs).');
    if (!has(a, 'text')) a = { ...a, text: a.runs.map(r => String(r?.text ?? '')).join('') };
    const r = addBase(s, strip(a)), e = elementAt(s, r.element_id);
    if (a.animate_out === 'fade' || a.animate_out === true) e.animateOut = true;
    applyOwn(s, e, a); after(s, e, a); return r;
  };
  M.updateElements = (s, list) => {
    if (!Array.isArray(list) || !list.length) fail('Give at least one change.');
    const base = list.map(strip).filter(c => Object.keys(c).some(k => k !== 'element_id')), res = base.length ? updBase(s, base).updated : [];
    const out = [];
    for (const a of list) {
      const e = elementAt(s, a.element_id), before = res.find(x => x.element_id === e.id)?.changed || [], mine = applyOwn(s, e, a);
      if (!before.length && !mine.length && !a.snap_to_safe) fail(`Nothing to change for "${a.element_id}".`);
      if ((before.some(k => ['x', 'y'].includes(k)) && !e.layout20)) { /* moved by hand: nothing to keep */ }
      after(s, e, a); out.push({ element_id: e.id, changed: [...before, ...mine, ...(a.snap_to_safe ? ['snap_to_safe'] : [])] });
    }
    settleFollowers(s, list.map(a => a.element_id));
    return { updated: out };
  };

  // What has to be fetched before the edit: fonts (so measuring is exact), the cut-out layer, the person's path.
  async function prepare(pid, a, existing) {
    const p = C.project(pid), s = C.stateOf(p), prep = {}, sp = speedOf(s);
    const e0 = existing ? (s.elements || []).find(x => x.id === existing) : null;
    const fonts = [a.font || e0?.font || 'DM Sans', ...(a.runs || []).map(r => r.font).filter(Boolean), ...((e0?.runs20) || []).map(r => r.font).filter(Boolean)];
    const sample = String(a.text || (a.runs || []).map(r => r.text).join('') || e0?.text || 'A');
    await Promise.all(fonts.map(f => [400, 700, a.weight || e0?.weight || 600].map(w => document.fonts.load(w + ' 40px ' + fam(f), sample).catch(() => null))).flat());
    if (a.italic || (a.runs || []).some(r => r.italic)) await Promise.all(fonts.map(f => document.fonts.load('italic 400 40px ' + fam(f), sample).catch(() => null)));
    const start = (has(a, 'start') ? +a.start : e0 ? e0.start / sp : 0), end = has(a, 'end') ? +a.end : e0 ? e0.end / sp : start + 3;
    if (a.behind_subject) prep.layer = await cutoutFor(pid, start, end, prep);
    if (a.attach_to) prep.follow = await followFor(pid, a.attach_to, { x: a.x, y: a.y, t: start * sp });
    return prep;
  }
  // The clip under the text's middle, and a cut-out layer of it that covers the text; made with cut_out_person if missing.
  function clipUnder(s, t) { const sp = speedOf(s); let at = 0; for (const c of (s.clips || []).filter(c => c.asset !== 'blank')) { const len = (c.end - c.start) / sp; if (t >= at && t < at + len) return { c, at }; at += len; } return null; }
  function cutoutLayer(s, c, at, mid) {
    const sp = speedOf(s); return (s.overlays || []).find(o => { const as = (s.assets || []).find(x => x.id === o.asset); return as?.alpha && o.start / sp <= mid + 1e-3 && o.end / sp >= mid - 1e-3 && (!as.cutoutOf || as.cutoutOf === c.asset); });
  }
  async function cutoutFor(pid, start, end, prep) {
    let s = C.stateOf(C.project(pid)); const mid = (start + end) / 2, hit = clipUnder(s, mid); if (!hit) fail('There is no clip under the text to cut the person out of.');
    let o = cutoutLayer(s, hit.c, hit.at, mid);
    if (!o) {
      const r = await C.commands.cut_out_person({ project_id: pid, clip_id: hit.c.id }); prep.madeCutout = r.layer_id;
      s = C.stateOf(C.project(pid)); o = (s.overlays || []).find(x => x.id === r.layer_id);
    }
    if (!o) fail('The cut-out layer could not be found.');
    const sp = speedOf(s); prep.cutoutRange = [r2(o.start / sp), r2(o.end / sp)];
    return o.id;
  }
  // The biggest person (or face) in the clip, followed through it; key times are timeline times (stored x speed).
  // The person to follow is the one nearest the hint (x, y of the call, percent of the frame) at the text's start, or
  // else the biggest one near the middle of the picture. Then it is followed both ways, never jumping to someone else.
  async function followFor(pid, at, hint = {}) {
    if (window.native?.platform !== 'darwin') fail('attach_to works on the Mac (it uses the Mac\'s person detection).');
    const s = C.stateOf(C.project(pid)), sp = speedOf(s), real = (s.clips || []).filter(c => c.asset !== 'blank'), c = real.find(x => x.id === at.clip_id);
    if (!c) fail(`There is no clip with id "${at.clip_id}".`); const as = (s.assets || []).find(x => x.id === c.asset); if (as?.kind !== 'video') fail('attach_to needs a video clip.');
    let off = 0; for (const x of real) { if (x === c) break; off += x.end - x.start; }
    const data = await window.native.heads(as.id, c.start, c.end); try { window.nativeShell?.closeModal?.(); } catch { }
    const frames = (data.frames || []).slice().sort((p, q) => p.t - q.t); if (!frames.length) fail('No frames could be read from that clip.');
    const W = data.width || 1, H = data.height || 1, area = b => b[2] * W * b[3] * H;
    // picture (0-1, as shown) to frame percent and back, with the clip's own position and size
    const pb = N().pictureBox(s, c, c.transform), t = { scale: 100, x: 0, y: 0, ...(c.transform || {}) }, sc = (+t.scale || 100) / 100;
    const toFrame = (px, py) => ({ x: 50 + (px - .5) * pb.w * sc / pb.fa * 100 + (+t.x || 0), y: 50 + (py - .5) * pb.h * sc * 100 + (+t.y || 0) });
    const toPicture = (fx, fy) => ({ x: .5 + (fx - 50 - (+t.x || 0)) / 100 * pb.fa / (pb.w * sc), y: .5 + (fy - 50 - (+t.y || 0)) / 100 / (pb.h * sc) });
    const t0 = c.start + Math.max(0, (hint.t ?? off) - off), want = hint.x != null || hint.y != null ? toPicture(hint.x ?? 50, hint.y ?? 50) : null;
    const face = (at.track || 'person') === 'face', boxes = f => face ? ((f.faces || []).length ? f.faces : []) : (f.people || []);
    const near = frames.filter(f => boxes(f).length).sort((p, q) => Math.abs(p.t - t0) - Math.abs(q.t - t0))[0];
    if (!near) fail(face ? 'No face was found in that clip. Try track "person".' : 'No person was found in that clip.');
    const big = Math.max(...boxes(near).map(area)), score = b => { const cx = b[0] + b[2] / 2, cy = b[1] + b[3] / 2; return want ? -Math.hypot((cx - want.x) * W, (cy - want.y) * H) : area(b) / big - 1.2 * Math.abs(cx - .5); };
    const b0 = boxes(near).slice().sort((p, q) => score(q) - score(p))[0], start = { t: near.t, x: b0[0] + b0[2] / 2, y: b0[1] + b0[3] / 2 };
    let path = [];
    if (face) {
      const fwd = N().headPath(data, start); let back = null;
      try { back = N().headPath({ ...data, frames: data.frames.filter(f => f.t <= start.t + 1e-3).map(f => ({ ...f, t: -f.t })) }, { ...start, t: -start.t }); } catch { }
      const before = back ? back.frames.filter(f => -f.t < fwd.frames[0].t - 1e-3).map(f => ({ ...f, t: -f.t })).reverse() : [];
      path = [...before, ...fwd.frames].map(f => ({ t: f.t, x: f.x + f.width / 2, y: f.y + f.height / 2 }));
    } else {
      const walk = list => { let prev = start, prevT = start.t; const out = []; for (const f of list) { if (Math.abs(f.t - prevT) > 1) break; const people = (f.people || []).map(b => ({ x: b[0] + b[2] / 2, y: b[1] + b[3] / 2 })); if (!people.length) continue; const pick = people.sort((p, q) => Math.hypot(p.x - prev.x, p.y - prev.y) - Math.hypot(q.x - prev.x, q.y - prev.y))[0]; if (Math.hypot(pick.x - prev.x, pick.y - prev.y) > .2) continue; out.push({ t: f.t, x: pick.x, y: pick.y }); prev = pick; prevT = f.t; } return out; };
      path = [...walk(frames.filter(f => f.t < start.t).reverse()).reverse(), start, ...walk(frames.filter(f => f.t > start.t))];
    }
    if (path.length < 2) fail('The person could not be followed through that clip.');
    const keys = []; let last = -1;
    for (const q of path) { if (q.t < c.start || q.t > c.end || q.t - last < .1) continue; last = q.t; const f = toFrame(q.x, q.y); keys.push([+(off + q.t - c.start).toFixed(3), r2(f.x), r2(f.y)]); }
    if (keys.length < 2) fail('The person could not be followed through that clip.');
    return { clip: c.id, track: at.track || 'person', ox: +at.offset_x || 0, oy: +at.offset_y || 0, keys, from: r2(keys[0][0] / sp), until: r2(keys[keys.length - 1][0] / sp) };
  }

  // the answer: the real drawn box (text_fit) and the safe area, plus what our options did
  function report(pid, item, a) {
    const s = C.stateOf(C.project(pid)), e = (s.elements || []).find(x => x.id === item.element_id); if (!e) return item;
    const m = measure(s, e); if (m) { item.text_fit = fitOf(m); item.safe_area = safeOf(m.box, a.platform); }
    const p = a._v20 || {};
    if (p.beat) item.on_beat = { moved_from: p.beat.from, to_beat: p.beat.to };
    if (p.madeCutout) item.cutout_layer_id = p.madeCutout;
    if (e.behind20) item.behind_subject = { cutout_layer_id: e.behind20.layer, ...(p.cutoutRange ? { only_between: p.cutoutRange } : {}) };
    if (e.follow20 && a.attach_to) item.attach_to = { clip_id: e.follow20.clip, track: e.follow20.track, points: e.follow20.keys.length, followed_from: e.follow20.from, followed_until: e.follow20.until, note: 'Outside those times the text holds the nearest place the person was seen.' };
    if (e.layout20) item.placed = { x: e.x, y: e.y, ...(e.layout20.below ? { below: e.layout20.below, gap: e.layout20.gap ?? 1.5 } : {}), ...(e.layout20.anchor ? { anchor: e.layout20.anchor } : {}) };
    if (a.snap_to_safe) item.snap_to_safe = p.snapNote || 'moved inside the safe area';
    return item;
  }
  const needsPrep = a => a && (a.font || a.runs || a.behind_subject || a.attach_to || a.below || a.anchor || a.snap_to_safe || a.italic);
  const addCmd = C.commands.add_text, updCmd = C.commands.update_elements, applyCmd = C.commands.apply_edits;
  C.commands.add_text = async a => {
    const prep = await prepare(a.project_id, a, null), b = { ...a, _v20: prep }, r = await addCmd(b);
    return report(a.project_id, r, b);
  };
  C.commands.update_elements = async a => {
    const changes = []; for (const c of a.changes || []) changes.push(needsPrep(c) || has(c, 'text') ? { ...c, _v20: await prepare(a.project_id, c, c.element_id) } : c);
    const r = await updCmd({ ...a, changes });
    for (const item of r.updated || []) report(a.project_id, item, changes.find(c => c.element_id === item.element_id) || {});
    /* 0.21: many layers at once get a short answer each: does it fit, is it inside the safe area, and its box */
    if ((r.updated || []).length > 4) r.updated = r.updated.map(u => ({ element_id: u.element_id, ...(u.text_fit ? { fits: u.text_fit.fits, box: u.text_fit.box, ...(u.text_fit.overflow ? { overflow: u.text_fit.overflow } : {}) } : {}), ...(u.safe_area ? { in_safe_area: u.safe_area.inside, ...(u.safe_area.problems ? { outside: u.safe_area.problems } : {}) } : {}), ...(u.on_beat ? { on_beat: u.on_beat } : {}) }));
    return r;
  };
  C.commands.apply_edits = async a => {
    const edits = []; for (const e of a.edits || []) edits.push(e.action === 'add_text' && needsPrep(e) ? { ...e, _v20: await prepare(a.project_id, e, null) } : e.action === 'update_elements' && Array.isArray(e.changes) ? { ...e, changes: await Promise.all(e.changes.map(async c => needsPrep(c) ? { ...c, _v20: await prepare(a.project_id, c, c.element_id) } : c)) } : e);
    const r = await applyCmd({ ...a, edits });
    /* 0.21: text added or changed in a batch is measured too; only what does not fit or sits outside the safe area is listed */
    try { if (!a.preview && r && Array.isArray(r.results)) { const s = C.stateOf(C.project(a.project_id)), bad = []; const ids = new Set();
      for (const x of r.results) { if (x.element_id) ids.add(x.element_id); for (const u of x.updated || []) if (u.element_id) ids.add(u.element_id); for (const id of x.element_ids || []) ids.add(id); }
      for (const id of ids) { const e = (s.elements || []).find(x => x.id === id); if (!e || e.kind === 'icon') continue; const m = measure(s, e); if (!m) continue; const f = fitOf(m), z = safeOf(m.box, a.platform);
        if (!f.fits || !z.inside) bad.push({ element_id: id, text: String(e.text || '').slice(0, 40), box: m.box, ...(f.overflow ? { overflow: f.overflow } : {}), ...(z.problems ? { outside_safe_area: z.problems } : {}) }); }
      r.text_check = bad.length ? { problems: bad } : { ok: true, measured: ids.size }; } } catch {}
    return r;
  };

  // ---------------------------------------------------------------- drawn callouts
  C.commands.add_callout = a => C.edit(a.project_id, 'Callout added', s => {
    const sp = speedOf(s), total = D.duration(s); if (!(s.clips || []).some(c => c.asset !== 'blank')) fail('This project has no footage yet. Add media first.');
    const st = numIn(a.start, 0, total - .1, 'start'), en = a.end != null ? Math.min(total, numIn(a.end, 0, total + .05, 'end')) : Math.min(total, st + 2.5); if (en - st < .3) fail('A callout needs at least 0.3 s on screen.');
    const kind = a.kind; if (!['arrow', 'circle', 'underline'].includes(kind)) fail('kind must be arrow, circle or underline.');
    if (a.color != null && !hexOk(a.color)) fail('color must look like #ffe14d.');
    const [rw, rh] = String(s.ratio || '16/9').split('/').map(Number), ar = rw / rh, x = numIn(a.x, 0, 100, 'x'), y = numIn(a.y, 0, 100, 'y');
    let box, callout;
    if (kind === 'arrow') {
      const fx = a.from_x != null ? numIn(a.from_x, 0, 100, 'from_x') : clamp(x - 18, 2, 98), fy = a.from_y != null ? numIn(a.from_y, 0, 100, 'from_y') : clamp(y + 14 * ar, 2, 98);
      if (Math.hypot((fx - x) * ar, fy - y) < 3) fail('The arrow is too short: put from_x, from_y further from x, y.');
      const m = 4; box = { l: Math.min(fx, x) - m, r: Math.max(fx, x) + m, t: Math.min(fy, y) - m * ar, b: Math.max(fy, y) + m * ar };
      callout = { kind, pa: [fx, fy], pb: [x, y] };
    } else if (kind === 'circle') {
      const w = a.size != null ? numIn(a.size, 4, 90, 'size') : 26, h = w * ar * .8; box = { l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 }; callout = { kind };
    } else {
      const w = a.size != null ? numIn(a.size, 4, 90, 'size') : 30, h = Math.max(2.4, w * ar * .14); box = { l: x - w / 2, r: x + w / 2, t: y + .4, b: y + .4 + h }; callout = { kind };
    }
    const e = A.create('v20-callout', st * sp, en * sp, s.ratio, {}); const W = Math.max(2, box.r - box.l), H = Math.max(2, box.b - box.t);
    Object.assign(e, { x: r2((box.l + box.r) / 2), y: r2((box.t + box.b) / 2), width: r2(W), h: r2(H), accent: a.color || '#ffe14d', animation: 'fade', animateOut: true });
    if (callout.pa) { callout.a = [(callout.pa[0] - box.l) / W, (callout.pa[1] - box.t) / H]; callout.b = [(callout.pb[0] - box.l) / W, (callout.pb[1] - box.t) / H]; delete callout.pa; delete callout.pb; }
    callout.draw = a.draw_on === false ? false : typeof a.draw_on === 'number' ? numIn(a.draw_on, .1, 3, 'draw_on') : .6;
    if (a.thickness != null) callout.thickness = numIn(a.thickness, 1, 10, 'thickness');
    e.callout20 = callout; s.elements = s.elements || []; if (s.elements.length >= D.MAX_ELEMENTS) fail('A project can hold 500 titles and graphics at most.'); s.elements.push(e);
    return { element_id: e.id, start: r2(st), end: r2(en), box: { left: r1(box.l), top: r1(box.t), right: r1(box.r), bottom: r1(box.b) } };
  });

  // ---------------------------------------------------------------- built-in text kit: bold grotesque + italic serif
  const BUILTIN = [{
    name: 'Bold and italic serif', builtIn: true,
    note: 'Two lines: a heavy grotesque headline and an italic serif line placed under it.',
    items: [
      { text: 'THE SMASH', font: 'Bricolage Grotesque', weight: 800, size: 40, uppercase: true, color: '#ffffff', legibility: 'strong', animation: 'word-rise', width: 88, x: 50, y: 34 },
      { text: 'that won the point', font: 'DM Serif Display', weight: 400, size: 34, italic: true, color: '#ffe14d', legibility: 'strong', animation: 'fade', width: 88, below: 0, gap: 0.6, delay: 0.25 }
    ]
  }];
  const listCmd = C.commands.list_text_kits, kitCmd = C.commands.add_text_kit;
  C.commands.list_text_kits = a => { const r = listCmd(a); return { kits: [...BUILTIN.map(k => ({ name: k.name, items: k.items.length, texts: k.items.map(i => i.text), built_in: true, note: k.note })), ...(r.kits || []).filter(k => !BUILTIN.some(b => b.name.toLowerCase() === k.name.toLowerCase()))] }; };
  C.commands.add_text_kit = async a => {
    const kit = BUILTIN.find(k => k.name.toLowerCase() === String(a.name || '').trim().toLowerCase()); if (!kit) return kitCmd(a);
    const s0 = C.stateOf(C.project(a.project_id)), total = D.duration(s0), st = a.start != null ? +a.start : 0;
    for (const it of kit.items) await document.fonts.load((it.italic ? 'italic ' : '') + it.weight + ' 40px ' + fam(it.font), 'Aa').catch(() => null);
    const r = C.edit(a.project_id, 'Text kit added', s => {
      const ids = [];
      kit.items.forEach((it, i) => {
        const { below, gap, delay, italic, ...style } = it, start = Math.min(total - .4, st + (delay || 0)), text = a.texts?.[i] != null ? String(a.texts[i]).slice(0, 400) : it.text;
        const { element_id } = M.addText(s, { ...style, text, start, end: Math.min(total, st + 3), ...(italic ? { italic: true } : {}), ...(below != null ? { below: ids[below], gap, anchor: 'top' } : {}) });
        ids.push(element_id);
      });
      return { kit: kit.name, element_ids: ids };
    });
    for (const id of r.element_ids || []) { const s = C.stateOf(C.project(a.project_id)), m = measure(s, (s.elements || []).find(x => x.id === id)); if (m) (r.text_fit = r.text_fit || []).push({ element_id: id, ...fitOf(m), safe_area: safeOf(m.box) }); }
    return r;
  };
  // list_fonts also says which bundled headline fonts draw Hindi with their own letters. Measured: a font that has
  // Devanagari draws a test word at a different width than the fallback does. The others draw Hindi in Mukta.
  let hindiV20 = null;
  async function hindiFonts(names) {
    if (hindiV20) return hindiV20; const word = 'स्मैशक्षणहिंदी', ctx = document.createElement('canvas').getContext('2d'), out = [];
    ctx.font = '40px "Courier New"'; const base = ctx.measureText(word).width;
    for (const n of names) { await document.fonts.load('400 40px ' + fam(n), word).catch(() => null); await document.fonts.load('700 40px ' + fam(n), word).catch(() => null); ctx.font = '40px ' + fam(n) + ', "Courier New"'; if (Math.abs(ctx.measureText(word).width - base) > .5) out.push(n); }
    return (hindiV20 = out);
  }
  const fontsCmd = C.commands.list_fonts;
  C.commands.list_fonts = async a => {
    const r = await fontsCmd(a); if (!r || typeof r !== 'object') return r;
    const names = [...new Set([...Object.values(r.trending || {}).flat(), ...(r.app || []).map(x => x.font)])];
    try { const hi = await hindiFonts([...new Set([...(window.trendingFontsV155 || []).map(x => Array.isArray(x) ? x[0] : x.font || x), ...(A.fonts || []).map(f => f[0]), ...names])].filter(Boolean)); r.hindi = { own_letters: hi.filter(n => names.includes(n)), others: 'Hindi in any other font is drawn in Mukta at the nearest weight. Emoji are drawn in colour in every font.' }; } catch { }
    return r;
  };
})();
