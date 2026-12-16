/* 0.23: the layers of a Sim Things film in the editor. Each layer is drawn by the style's own engine (simthings/engine) in a
   shadow root, so the look is the film's and none of its styles reach the app. Drawing hooks on window.textV20 like shapes do,
   which the preview, the thumbnails and the export windows all call. Also: moving, sizing and turning a layer on the picture,
   its side panel, the assistant's set_film_layer, and the motion blur the export asks for. The rules are in
   engines/simlayers-v26.js. */
(() => {
  'use strict';
  const M = window.simLayerModelV26, T = window.textV20, A = window.titleModelV11, P = window.SimPlan; if (!M || !T || !A || !window.SimEngine) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), r1 = n => Math.round(n * 10) / 10, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------------------------------------------------------------- the style's type and look, kept apart from the app's
  /* the app has its own Poppins and Anton (other weights): here the style's fonts carry names of their own */
  const DIR = 'simthings/engine/', FONTS = ['Poppins', 'Playfair Display', 'Pinyon Script', 'Anton', 'Instrument Serif'], own = css => String(css).replace(/(font(?:-family)?\s*[:=][^;}>]*)/g, m => FONTS.reduce((t, f) => t.replace(new RegExp('(?<!Sim )\\b' + f + '\\b', 'g'), 'Sim ' + f), m));
  const sheet = new CSSStyleSheet(); let loading = null, loaded = false;
  function load() {
    return loading ??= (async () => {
      const base = new URL(DIR, document.baseURI).href, at = (css, dir) => css.replace(/url\((?!["']?(?:data:|#))["']?([^"')]+)["']?\)/g, (m, u) => 'url("' + new URL(u, dir).href + '")');
      const [film, fonts] = await Promise.all(['film.css', 'fonts/fonts.css'].map(f => fetch(DIR + f).then(r => r.text())));
      const n = document.createElement('style'); n.dataset.sim = 'fonts'; n.textContent = at(own(fonts), base + 'fonts/'); document.head.append(n);
      sheet.replaceSync(at(own(film), base) + '\n:host{all:initial}.frame{all:initial;position:absolute;left:0;top:0;width:1080px;height:1920px;transform-origin:0 0;pointer-events:none}.frame .stage{background:transparent;pointer-events:none}');
      await Promise.all(['200', '300', '400', '500', '600', '700'].map(w => w + ' 40px "Sim Poppins"').concat(['500', '600', '700', '800', '900'].map(w => 'italic ' + w + ' 40px "Sim Playfair Display"'), ['900 40px "Sim Playfair Display"', '40px "Sim Pinyon Script"', '40px "Sim Anton"', '40px "Sim Instrument Serif"', 'italic 40px "Sim Instrument Serif"']).map(f => document.fonts.load(f, 'Aa₹').catch(() => { })));
      loaded = true;
    })().catch(e => { loading = null; console.warn('film layers', e); });
  }

  // ---------------------------------------------------------------- drawing
  const eng = window.SimEngine.create({ blocks: [{ id: 'x', t0: 0, t1: 1, els: [] }] }), nodes = new Map(), warm = new Map(); let blur = 0, fresh = false, shown = new Set();
  const picture = (url, keep) => { if (!url) return null; let p = warm.get(url); if (!p) { const im = new Image(); im.src = url; p = { im, ready: im.decode().catch(() => { }) }; warm.set(url, p); if (warm.size > 40) warm.delete(warm.keys().next().value); } return p; };
  const urls = B => [B.bgimg, ...B.els.map(e => e.src)].filter(Boolean);
  const ctxOf = (ctx, e) => { const assets = ctx?.assets || []; return { all: ctx?.elements || [e], speed: ctx?.speed || 1, url: id => assets.find(a => a.id === id)?.url || null }; };
  function build(layer, e, ctx) {
    load(); layer.classList.add('v26'); layer.dataset.v26 = M.isBg(e) ? 'background' : M.group(e); let n = nodes.get(e.id);
    if (!n) { const host = document.createElement('span'); host.className = 'v26-host'; const root = host.attachShadow({ mode: 'open' }); root.adoptedStyleSheets = [sheet]; const frame = document.createElement('div'), st = document.createElement('div'); frame.className = 'frame'; frame.append(st); root.append(frame); nodes.set(e.id, n = { host, frame, st }); }
    const hit = document.createElement('span'); hit.className = 'v26-hit'; hit.innerHTML = '<i class="v26-turn" data-do="turn"></i><i class="v26-size" data-do="size"></i>'; hit.hidden = true; layer.replaceChildren(n.host); layer._v26 = { n, hit };
    if (nodes.size > 1200) { const live = new Set((ctx?.elements || []).map(x => x.id)); for (const k of nodes.keys()) if (!live.has(k)) nodes.delete(k); }
  }
  function draw(n, e, ctx) {
    const c = ctxOf(ctx, e), bg = M.sceneBg(e, c.all), now = JSON.stringify([e.x, e.y, e.sim26, bg && bg !== e ? [bg.sim26.bg, bg.sim26.cam, bg.sim26.d, bg.start, bg.end] : e.end - e.start, c.speed, c.url(e.sim26.img || e.sim26.el?.img || '')]);
    if (n.now !== now) {
      n.now = now; const B = n.B = M.block(e, c), el = B.els[0], look = JSON.stringify([B.ty, B.bg, B.bgimg, B.bgpos, B.bgblur, B.fx, B.dark, el && { ...el, x: 0, y: 0, at: 0, r: 0, s: 0, op: 0, z: 0, kf: 0, cd: 0 }, el && el.k === 'html' ? el.html : 0, e.sim26.i]);
      if (n.look !== look) {
        n.look = look; if (el?.html) el.html = own(el.html); for (const u of urls(B)) picture(u); eng.build(n.st, B, null); const st = n.st; st.querySelector('.panel')?.remove();
        if (el) { st.querySelector('.bgL')?.remove(); st.querySelector('.fx')?.remove(); st.classList.remove('arch'); const els = st.querySelector('.els'), node = els.firstChild; for (let i = 0; i < (e.sim26.i || 0); i++) { const d = document.createElement('div'); d.className = 'el'; d.hidden = true; els.prepend(d); } if (el.paint && node) { /* a colour the person chose wins over the one in the style's type */ node.style.setProperty('color', el.paint, 'important'); if (getComputedStyle(node).webkitBackgroundClip === 'text') node.style.setProperty('background', 'none', 'important'); } n.el = node; n.mix = node ? getComputedStyle(node).mixBlendMode : 'normal'; }
        else { n.el = null; n.mix = 'normal'; } fresh = true;
      } else if (el?.html) el.html = own(el.html);
    } return n.B;
  }
  function frame(layer, e, time, ctx) {
    const v = layer._v26; if (!v) return; const s = layer.style, bg = M.isBg(e);
    s.opacity = (e.opacity ?? 100) / 100; s.translate = s.scale = s.transform = 'none'; s.left = s.top = '0'; s.width = s.height = '100%';
    if (layer.hidden || ctx?.playing) v.hit.hidden = true; if (layer.hidden) { shown.delete(e.id); if (bg && grain?.dataset.of === e.id) grain.hidden = true; const wait = e.start - time; if (wait > 0 && wait < 2.5 && !v.n.B) for (const id of [e.sim26.img, e.sim26.el?.img]) picture(id && ctxOf(ctx, e).url(id)); return; }
    const W = layer.clientWidth || layer.offsetWidth; if (!W) return; if (!shown.has(e.id)) { shown.add(e.id); fresh = true; }
    const n = v.n, B = draw(n, e, ctx), k = W / 1080, sp = ctx?.speed || 1, at = Math.max(0, M.clock(e, time, sp) + blur), all = ctx?.elements || [e], z = e.sim26.zoom || 1;
    const now = bg ? clamp(at, 0, B.t1 - 1e-4) : at; eng.update(n.st, M.shiftCam(B, M.camAhead(e, all, time, sp)), now, false);
    const f = 'scale(' + k + ')' + (bg && (z !== 1 || e.sim26.px || e.sim26.py) ? ' translate(' + (540 + (e.sim26.px || 0)) + 'px,' + (960 + (e.sim26.py || 0)) + 'px) scale(' + z + ') translate(-540px,-960px)' : ''); if (n.f !== f) n.frame.style.transform = n.f = f;
    if (s.mixBlendMode !== n.mix) s.mixBlendMode = n.mix; if (bg) grainOn(layer, e, time, k); if (!window.exporting && !ctx?.playing) {
      const on = ctx?.active === e.id; place(layer, v, e, on); const im = n.el?.querySelector('img'); if (im && !im.naturalWidth && !im.onload) im.onload = () => { im.onload = null; if (layer.isConnected && layer._v26 === v && !layer.hidden) place(layer, v, e, on); }; /* a picture has no height until it is in */
    }
  }
  /* paper grain lies over everything on a full-screen scene and moves once a frame, as in the film */
  let grain = null;
  function grainOn(layer, e, time, k) { const into = layer.parentElement; if (!into) return; if (!grain) { grain = document.createElement('span'); grain.className = 'v26-grain'; grain.innerHTML = '<i></i>'; grain.firstChild.style.backgroundImage = 'url("' + new URL(DIR + 'fx/grain.png', document.baseURI).href + '")'; } if (grain.parentElement !== into || grain.nextElementSibling?.classList.contains('ed-layer')) into.append(grain, ...into.querySelectorAll('.v26-hits')); grain.hidden = false; grain.dataset.of = e.id; const f = Math.round(time * 25), i = grain.firstChild.style; i.transform = 'scale(' + k + ')'; i.backgroundPosition = ((f * 137) % 512) + 'px ' + ((f * 251) % 512) + 'px'; }
  const build0 = T.build, frame0 = T.frame;
  T.build = (layer, e, ctx) => { if (e.sim26) return build(layer, e, ctx); build0(layer, e, ctx); };
  T.frame = (layer, e, time, ctx) => { if (e.sim26) { last.set(layer, [e, time, ctx]); return frame(layer, e, time, ctx); } frame0(layer, e, time, ctx); };

  // ---------------------------------------------------------------- what can be taken hold of
  const last = new Map(), FULL = e => !M.isBg(e) && (e.sim26.el.g && window.SimGraphics.G[e.sim26.el.g.name]?.full || (e.sim26.el.k === 'html' && e.sim26.el.w >= 1000));
  function place(layer, v, e, on) {
    const h = v.hit, L = layer.getBoundingClientRect(); if (!L.width) return; let r = null;
    if (M.isBg(e)) r = L; else if (v.n.el && v.n.el.style.visibility !== 'hidden') { const parts = FULL(e) ? [...v.n.el.querySelectorAll('path,circle,rect,text,g[data-at],ellipse,line,polygon')] : v.n.el.querySelectorAll('.w'); if (parts.length) { let a = [1e9, 1e9, -1e9, -1e9]; for (const p of parts) { const q = p.getBoundingClientRect(); if (!q.width && !q.height) continue; a = [Math.min(a[0], q.left), Math.min(a[1], q.top), Math.max(a[2], q.right), Math.max(a[3], q.bottom)]; } r = a[2] > -1e9 ? { left: a[0], top: a[1], width: a[2] - a[0], height: a[3] - a[1] } : v.n.el.getBoundingClientRect(); } else r = v.n.el.getBoundingClientRect(); }
    h.hidden = !r; if (!r) return; h.dataset.kind = M.isBg(e) ? 'bg' : FULL(e) ? 'full' : 'one'; h.classList.toggle('on', on);
    const a = Math.max(0, r.left - L.left), b = Math.max(0, r.top - L.top), c = Math.min(L.width, r.left - L.left + r.width), d = Math.min(L.height, r.top - L.top + r.height); h.style.cssText = 'left:' + a + 'px;top:' + b + 'px;width:' + Math.max(8, c - a) + 'px;height:' + Math.max(8, d - b) + 'px';
  }
  let ending = null; /* the layer whose end position is being placed */
  function wire(layer, e, kit) {
    const v = layer._v26; if (!v) return; layer.onclick = layer.onpointerdown = layer.ondblclick = null; layer.tabIndex = -1; const h = v.hit, into = layer.parentElement; let box = into?.querySelector('.v26-hits'); if (!box) { box = document.createElement('span'); box.className = 'v26-hits'; into?.append(box); } box.append(h);
    h.ondblclick = ev => { ev.preventDefault(); ev.stopPropagation(); kit.pick(e.id); const t = kit.q('#v26-text') || kit.q('#v26-l0'); if (t) { t.focus(); t.select?.(); } };
    h.onpointerdown = ev => {
      if (ev.button !== 0) return; ev.preventDefault(); ev.stopPropagation(); if (kit.locked(e.id)) return kit.notice('Unlock this track to move it.'); kit.stop();
      const what = ev.target.dataset?.do || 'move', C = kit.q('#ed-canvas').getBoundingClientRect(), k = C.width / 1080, x0 = ev.clientX, y0 = ev.clientY, was = M.clone({ x: e.x, y: e.y, s: e.sim26 }), box = h.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, bg = M.isBg(e); let moved = false;
      const el = e.sim26.el, B = v.n.B, cam = B?.cam ? camAt(B, M.clock(e, kit.now(), kit.speed())) : null, z = el ? el.z ?? (el.k === 'text' ? 0 : 1) : 1, kz = cam ? 1 + (cam.s - 1) * z : 1, end = ending === e.id && M.moveOf(e);
      try { h.setPointerCapture(ev.pointerId); } catch { }
      h.onpointermove = m => {
        if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return; if (!moved) { moved = true; kit.snapshot(); h.classList.add('busy');  } const dx = (m.clientX - x0) / k / kz, dy = (m.clientY - y0) / k / kz; let gx = false, gy = false;
        if (what === 'size') { const f = clamp(Math.hypot(m.clientX - cx, m.clientY - cy) / Math.max(6, Math.hypot(x0 - cx, y0 - cy)), .05, 12); if (end) M.setMove(e, { size: (M.moveOf({ ...e, sim26: was.s }).s) * f }); else { const o = was.s.el, full = FULL(e) && o.g; M.set(e, { size: o.k === 'text' || o.k === 'count' ? o.size * f : full ? (o.s || 1) * f : (o.w || 400) * f }); } }
        else if (what === 'turn') { let t = (Math.atan2(m.clientY - cy, m.clientX - cx) - Math.atan2(y0 - cy, x0 - cx)) * 180 / Math.PI; if (end) M.setMove(e, { turn: M.moveOf({ ...e, sim26: was.s }).dr + t }); else { t += was.s.el.r || 0; if (Math.abs(t) < 2) t = 0; else if (m.shiftKey) t = Math.round(t / 15) * 15; M.set(e, { rotation: t }); } }
        else if (bg) { e.sim26.px = (was.s.px || 0) + dx; e.sim26.py = (was.s.py || 0) + dy; M.fitBg(e.sim26); }
        else if (end) { const o = M.moveOf({ ...e, sim26: was.s }); M.setMove(e, { dx: o.dx + dx, dy: o.dy + dy }); }
        else { let X = was.x * 10.8 + dx, Y = was.y * 19.2 + dy; if (!m.altKey) { if (Math.abs(X - 540) < 7 / k) { X = 540; gx = true; } if (Math.abs(Y - 960) < 7 / k) { Y = 960; gy = true; } } M.set(e, { x: X / 10.8, y: Y / 19.2 }); }
        const a = kit.q('.ed-guide-x'), b = kit.q('.ed-guide-y'); if (a) a.hidden = !gx; if (b) b.hidden = !gy; kit.paint();
      };
      h.onpointerup = h.onpointercancel = () => { h.onpointermove = h.onpointerup = h.onpointercancel = null; h.classList.remove('busy'); for (const g of ['.ed-guide-x', '.ed-guide-y']) { const n = kit.q(g); if (n) n.hidden = true; } kit.pick(e.id, moved); };
    };
  }
  function camAt(B, t) { const s = document.createElement('div'); let o = null; try { const k = B.cam.kf; if (t <= k[0][0]) o = k[0][1]; else if (t >= k.at(-1)[0]) o = k.at(-1)[1]; else { const i = k.findIndex(q => q[0] > t), a = k[i - 1], b = k[i], p = (t - a[0]) / (b[0] - a[0]); o = { s: a[1].s + (b[1].s - a[1].s) * p }; } } catch { } return o && Number.isFinite(o.s) ? o : { s: 1 }; }

  // ---------------------------------------------------------------- side panel
  let swap = null;
  function panel(p, e, kit) {
    const s = e.sim26, id = e.id, E = () => kit.element(id), st = kit.state(), all = st.elements, el = s.el, bg = M.isBg(e), q = kit.q, num = (i, label, v) => `<label>${label}<input id="${i}" type="number" min="0" step=".04" value="${Number((v / kit.speed()).toFixed(3))}"></label>`, kind = bg ? 'background' : M.group(e);
    const apply = (a, keep) => { try { M.set(M.clone(E()), a, { all: [] }); kit.transaction(() => M.set(E(), a, { all: kit.state().elements })); } catch (err) { kit.notice(String(err.message || err)); kit.panel(); } };
    let h = `<h3>Edit ${M.nameOf(e).toLowerCase()}</h3><button type="button" id="v26-scene" class="v26-scene">${kit.icon('layers')}<span>${esc(s.name || 'Scene')}</span></button>`;
    const pics = (st.assets || []).filter(a => a.kind === 'image'), picker = now => `<div class="v26-pics" role="group" aria-label="Picture">${pics.slice(0, 60).map(a => `<button type="button" data-pic="${esc(a.id)}"${a.id === now ? ' aria-pressed="true"' : ''} title="${esc(a.name)}" aria-label="${esc(a.name)}"><img src="${esc(a.url || '')}" alt="" loading="lazy"></button>`).join('')}<button type="button" id="v26-add" aria-label="Add a picture">${kit.icon('image-plus')}</button></div>`;
    if (bg) {
      h += kit.select('v26-bg', 'Background', Object.entries(M.BG_NAMES), s.bg); if (['scene', 'archive'].includes(s.bg)) h += picker(s.img);
      h += kit.range('v26-zoom', 'Zoom %', Math.round((s.zoom || 1) * 100), 100, 300) + kit.range('v26-blur', 'Soft focus', s.blur || 0, 0, 30);
    } else {
      const text = el.k === 'text', count = el.k === 'count';
      if (text) h += `<label>Text<textarea id="v26-text" rows="${Math.min(4, el.text.split('\n').length + 1)}" spellcheck="false">${esc(el.text)}</textarea></label>`;
      if (count) h += `<div class="ed-row"><label>From<input id="v26-from" type="number" value="${el.from}"></label><label>To<input id="v26-text" type="number" value="${el.to}"></label></div><div class="ed-row"><label>Before<input id="v26-pre" maxlength="8" value="${esc(el.pre || '')}"></label><label>After<input id="v26-suf" maxlength="12" value="${esc(el.suf || '')}"></label></div>`;
      M.labels(e).slice(0, 10).forEach((l, i) => { h += `<label>${esc(l.label)}<input id="v26-l${i}" maxlength="120" value="${esc(l.value)}" spellcheck="false"></label>`; });
      if (text || count) { const now = M.TYPE_OF(el.st); h += kit.select('v26-type', 'Style', Object.entries(M.TYPE_NAMES), now) + `<div class="v10-colours"><label>Colour <input id="v26-color" type="color" value="${el.paint || hexOf(e)}"></label>${el.paint ? '<button type="button" id="v26-nocolor">Style’s colour</button>' : ''}</div>`; }
      if (el.k === 'img') h += picker(el.img);
      const full = FULL(e) && el.g; h += text || count ? kit.range('v26-size', 'Size', el.size, 20, Math.max(460, el.size)) : full ? kit.range('v26-scale', 'Size %', Math.round((el.s || 1) * 100), 20, 300) : kit.range('v26-size', 'Size', Math.round(el.w || 400), 40, Math.max(1600, el.w || 0));
      h += kit.range('v26-r', 'Turn °', Math.round(el.r || 0), -180, 180); if (!text && !count) h += kit.range('v26-op', 'Opacity %', Math.round((el.op ?? 1) * 100), 0, 100); if (el.k === 'img') h += kit.select('v26-edge', 'White edge', [['0', 'None'], ['1', 'Thin'], ['2', 'Thick']], el.stk || 0) + kit.select('v26-shadow', 'Shadow', [['0', 'None'], ['1', 'Soft'], ['2', 'Deep']], el.ds || 0) + `<label class="ed-check">Flip<input id="v26-flip" type="checkbox" ${el.flip ? 'checked' : ''}></label>`;
      const m = M.moveOf(e); if (ending === id && !m) ending = null;
      h += '<h4 class="v26-h">Movement</h4>' + kit.select('v26-an', 'Comes in', Object.entries(M.ANIM_NAMES).filter(([k]) => k !== 'words' || text), el.an || 'none') + `<label class="ed-check">Moves to another place<input id="v26-move" type="checkbox" ${m ? 'checked' : ''}></label>`;
      if (m) h += `<div class="v26-seg" role="radiogroup" aria-label="Place being set"><button type="button" role="radio" aria-checked="${ending !== id}" data-end="0">Start</button><button type="button" role="radio" aria-checked="${ending === id}" data-end="1">End</button></div><div class="ed-row"><label>Leaves after (s)<input id="v26-mat" type="number" min="0" step=".1" value="${m.at}"></label><label>Takes (s)<input id="v26-md" type="number" min=".1" step=".1" value="${m.d}"></label></div>` + kit.select('v26-ease', 'Speed', [['io', 'Smooth'], ['out', 'Slow end'], ['lin', 'Even'], ['back', 'Overshoot']], m.ease) + kit.range('v26-ms', 'Size at the end %', Math.round(m.s * 100), 10, 300) + kit.range('v26-mr', 'Turn at the end °', Math.round(m.dr), -180, 180);
    }
    if (s.ty === 'full') { const c = M.sceneBg(e, all)?.sim26.cam || s.cam || {}, kf = !!c.keyframes; h += '<h4 class="v26-h">Camera of the scene</h4>' + kit.select('v26-cam', 'Camera', [...(kf || s.cam0 ? [['storyboard', 'From the storyboard']] : []), ...Object.entries(M.CAM_NAMES)], kf ? 'storyboard' : c.move || 'drift') + (!kf && !['drift', 'hold', undefined].includes(c.move) ? kit.range('v26-amount', 'Amount %', Math.round((c.amount ?? 1) * 100), 30, 160) : '') + (bg ? '' : kit.range('v26-depth', 'Depth %', Math.round((el.z ?? 1) * 100), 0, 250)); }
    h += (bg ? '' : '<div class="ed-row"><button id="v26-front">Bring forward</button><button id="v26-back">Send back</button></div>') + (bg && s.img && s.bg === 'scene' && window.simSeparateV26 ? '<button id="v26-sep" class="ed-wide">' + kit.icon('scissors') + ' Separate this</button>' : '') + (bg ? '' : '<div class="ed-row"><button id="ed-center">Centre</button>') + (bg ? '<button id="ed-remove" class="ed-wide v10-danger">Remove</button>' : '<button id="ed-remove" class="v10-danger">Remove</button></div>') + '<details><summary>Position & timing</summary>' + (bg ? '' : kit.range('v26-x', 'Horizontal %', r1(e.x), -20, 120) + kit.range('v26-y', 'Vertical %', r1(e.y), -20, 120)) + num('ed-elstart', 'Start (s)', e.start) + num('ed-elend', 'End (s)', e.end) + '</details>';
    p.innerHTML = h; p.classList.add('v26-panel');
    const on = (i, fn) => { const n = q('#' + i); if (n) { n.onchange = () => fn(n.type === 'checkbox' ? n.checked : n.value); n.onkeydown = ev => ev.stopPropagation(); } }, click = (i, fn) => { const n = q('#' + i); if (n) n.onclick = fn; }, live = (i, fn) => { if (q('#' + i)) kit.bind(i, v => { const x = E(); if (x) fn(x, v); }); };
    const t = q('#v26-text'); if (t && el?.k === 'text') { t.onfocus = () => kit.snapshot(); t.oninput = () => { M.set(E(), { text: t.value }); kit.soft(); }; t.onkeydown = ev => ev.stopPropagation(); t.onblur = () => kit.commit(); } else on('v26-text', v => apply({ text: v })); on('v26-from', v => apply({ from: v })); on('v26-pre', v => apply({ prefix: v })); on('v26-suf', v => apply({ suffix: v }));
    if (!bg) M.labels(e).slice(0, 10).forEach((l, i) => { const n = q('#v26-l' + i); n.onfocus = () => kit.snapshot(); n.oninput = () => { M.setLabel(E(), i, n.value); kit.soft(); }; n.onkeydown = ev => ev.stopPropagation(); n.onblur = () => kit.commit(); });
    on('v26-type', v => apply({ type: v })); on('v26-an', v => { apply({ animation: v }); kit.replay?.(E()); }); on('v26-edge', v => apply({ edge: v })); on('v26-shadow', v => apply({ shadow: v })); on('v26-flip', v => apply({ flip: v })); on('v26-bg', v => { apply({ background: v }); }); on('v26-cam', v => { apply({ camera: v }); });
    live('v26-size', (x, v) => M.set(x, { size: v })); live('v26-scale', (x, v) => M.set(x, { size: v / 100 })); live('v26-r', (x, v) => M.set(x, { rotation: v })); live('v26-op', (x, v) => M.set(x, { opacity: v })); live('v26-depth', (x, v) => M.set(x, { depth: v / 100 })); live('v26-x', (x, v) => M.set(x, { x: v })); live('v26-y', (x, v) => M.set(x, { y: v })); live('v26-zoom', (x, v) => M.set(x, { zoom: v / 100 })); live('v26-blur', (x, v) => M.set(x, { blur: v })); live('v26-amount', (x, v) => M.set(x, { camera: { amount: v / 100 } }, { all: kit.state().elements })); live('v26-ms', (x, v) => M.setMove(x, { size: v / 100 })); live('v26-mr', (x, v) => M.setMove(x, { turn: v }));
    const c = q('#v26-color'); if (c) { c.onfocus = () => kit.snapshot(); c.oninput = () => { M.set(E(), { color: c.value }); kit.soft(); }; c.onchange = () => { kit.commit(); kit.panel(); }; } click('v26-nocolor', () => apply({ color: '' }));
    on('v26-move', v => { if (v) { const at = kit.now(), len = (E().end - E().start) / kit.speed(); kit.transaction(() => M.setMove(E(), { dx: 0, dy: -160, start: Math.min(.5, len / 4), seconds: Math.max(.3, Math.min(1, len / 2)) })); ending = id; goEnd(1); } else { ending = null; kit.transaction(() => M.setMove(E(), null)); } }); on('v26-mat', v => { kit.transaction(() => M.setMove(E(), { start: v })); }); on('v26-md', v => { kit.transaction(() => M.setMove(E(), { seconds: v })); }); on('v26-ease', v => kit.transaction(() => M.setMove(E(), { ease: v })));
    const goEnd = yes => { const x = E(), m = M.moveOf(x); if (!m) return; kit.jump(yes ? Math.min(x.end - .02, x.start + (m.at + m.d + .01) * kit.speed()) : x.start + Math.max(0, Math.min(m.at, (x.end - x.start) / kit.speed() - .05)) * kit.speed()); kit.panel(); };
    p.querySelectorAll('[data-end]').forEach(b => b.onclick = () => { ending = b.dataset.end === '1' ? id : null; goEnd(ending); });
    p.querySelectorAll('[data-pic]').forEach(b => b.onclick = () => apply({ picture: b.dataset.pic, picture_name: pics.find(a => a.id === b.dataset.pic)?.name.replace(/\.[^.]+$/, '') }));
    click('v26-add', async () => { const list = (await window.native.pick(['image']).catch(() => null) || []).filter(a => a.kind === 'image'); if (!list.length || !E()) return; kit.transaction(() => { const S = kit.state(); for (const a of list) if (!S.assets.some(x => x.id === a.id)) S.assets.push(a); M.set(E(), { picture: list[0].id, picture_name: list[0].name.replace(/\.[^.]+$/, '') }, { all: S.elements }); }); });
    click('v26-sep', () => window.simSeparateV26(kit.state().assets.find(a => a.id === s.img), r => { let made = []; kit.transaction(() => { made = split(kit.state(), E(), r); }); if (made.length) kit.pick(made.at(-1).id); })); click('ed-center', () => kit.transaction(() => M.set(E(), { x: 50, y: 50 }))); click('ed-remove', () => kit.removeLayer(id)); click('v26-front', () => kit.transaction(() => order(kit.state(), E(), 1))); click('v26-back', () => kit.transaction(() => order(kit.state(), E(), -1)));
    click('v26-scene', () => { const b = M.sceneBg(E(), kit.state().elements); if (b && b.id !== id) kit.pick(b.id); else kit.jump((b || E()).start + .01); });
  }
  const hexOf = e => { const n = nodes.get(e.id)?.el, m = n && /(\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(n).color); return m ? '#' + [1, 2, 3].map(i => (+m[i]).toString(16).padStart(2, '0')).join('') : '#141414'; };
  /* one step over or under its neighbour in the same scene; never behind the background */
  function order(st, e, by) { const l = st.elements, mates = l.filter(x => x.sim26?.scene === e.sim26.scene && !M.isBg(x) && x.start < e.end && x.end > e.start), i = mates.indexOf(e), other = mates[i + by]; if (!other) return; l.splice(l.indexOf(e), 1); l.splice(l.indexOf(other) + (by > 0 ? 1 : 0), 0, e); }

  /* the pieces of a picture taken apart, as layers right over its background, on the first picture rows with room */
  function split(st, e, r) {
    if (!e) return []; for (const a of [r.background, ...r.parts.map(p => p.asset)]) if (!st.assets.some(x => x.id === a.id)) st.assets.push(a);
    const made = M.separated(e, r, bare(st.ratio)), T = st.timelineTracks, kindOf = t => { const x = st.elements.find(y => y.trackId === t.id); return x?.sim26 ? M.group(x) : ''; };
    for (const c of made) {
      const rows = T.filter(t => t.group === 'graphics' && kindOf(t) === 'picture'), free = rows.find(t => !st.elements.some(x => x.trackId === t.id && x.start < c.end - 1e-6 && x.end > c.start + 1e-6)); let t = free;
      if (!t) { let n = 0; do n++; while (T.some(x => x.id === 'graphics-' + n)); t = { id: 'graphics-' + n, group: 'graphics', name: 'Pictures ' + (rows.length + 1) }; t.label = t.name; const last = rows.at(-1), bg = T.findIndex(x => x.id === e.trackId); T.splice(last ? T.indexOf(last) + 1 : bg < 0 ? T.length : bg, 0, t); }
      c.trackId = t.id; st.elements.splice(st.elements.indexOf(e) + 1 + made.indexOf(c), 0, c);
    } return made;
  }

  // ---------------------------------------------------------------- export: pictures ready, and four moments inside each frame
  const SUBS = 4, STEP = 1 / (25 * 2 * SUBS);
  const live = () => { const out = []; for (const [layer, a] of last) { if (!layer.isConnected) last.delete(layer); else if (!layer.hidden && !layer.classList.contains('v27-off')) out.push([layer, a]); } return out; };
  const looks = list => list.map(([layer]) => { const n = layer._v26.n; let t = (n.st.querySelector('.bgL')?.style.cssText || '') + (n.st.querySelector('.fx')?.innerHTML || ''); n.st.querySelectorAll('.el,.w,[data-at]').forEach(x => { t += x.style.cssText + (x.getAttribute('transform') || ''); }); n.st.querySelectorAll('.el.count').forEach(x => { t += x.textContent; }); return t; }).join('|');
  async function ready() { const list = live(); if (!list.length) return false; await load(); await Promise.all(list.flatMap(([layer]) => urls(layer._v26.n.B || { els: [] })).map(u => picture(u)?.ready)); await Promise.all(list.flatMap(([layer]) => [...layer._v26.n.st.querySelectorAll('img')]).map(m => m.decode().catch(() => { }))); return true; }
  const render = window.renderNativeFrame; if (render) window.renderNativeFrame = async t => { blur = 0; const r = await render(t); if (await ready() && fresh) { fresh = false; window.exportSettleV21 = true; } return r; };
  /* the export draws moment k of a frame and gets what it looks like: moments that look the same are captured once */
  window.simBlurV26 = { count: () => live().length ? SUBS : 0, draw(k) { blur = k < 0 ? 0 : (k - (SUBS - 1) / 2) * STEP; const list = live(); for (const [layer, [e, time, ctx]] of list) frame(layer, e, time, ctx); blur = 0; return looks(list); } };

  // ---------------------------------------------------------------- opening a film, and the assistant
  const C = window.cmdV17, D = window.draftModelV13;
  function bare(ratio) { return (start, end) => { const e = A.create('s22-path', start, end, ratio, {}); delete e.shape22; return e; }; }
  /* a: { project_id, plan, assets: { image id: project asset id }, names, keys, job, version, from: project whose hand edits are kept } */
  function open(s, a, old) {
    const sp = Number(s.speed) || 1, made = M.fromFilm({ plan: a.plan, asset: id => a.assets?.[id] || null, names: id => a.names?.[id] || '', keys: a.keys || {}, base: bare(s.ratio), speed: sp }); let r = { els: made.els, scenes: made.scenes, kept: [] };
    if (old) { r = M.carry(old, made, sp); const have = new Set(s.assets.map(x => x.id)); for (const e of r.els) for (const k of [e.sim26.img, e.sim26.el?.img]) if (k && !have.has(k)) { const x = (old.assets || []).find(z => z.id === k); if (x) { s.assets.push(M.clone(x)); have.add(k); } } const ids = new Set(); for (const e of r.els) { if (ids.has(e.id)) e.id = 'g' + crypto.randomUUID(); ids.add(e.id); } }
    s.timelineTracks = (s.timelineTracks || []).filter(t => t.group !== 'graphics'); s.elements = r.els; s.timelineTracks.push(...M.tracks(r.els)); for (const c of s.clips || []) c.muted = true; /* the mixed voice has its own track */ s.sim26 = { job: a.job, version: a.version, scenes: r.scenes }; return { layers: r.els.length, tracks: s.timelineTracks.filter(t => t.group === 'graphics').length, kept_scenes: r.kept };
  }
  function change(s, a) {
    const e = (s.elements || []).find(x => x.id === a.element_id); if (!e) D.fail(`There is no element with id "${a.element_id}". get_project lists them.`); if (!e.sim26) D.fail('That element is not a layer of a Sim Things film. Use update_elements, set_shape or set_graphic.');
    const sp = Number(s.speed) || 1; if (a.picture !== undefined) { const x = (s.assets || []).find(z => z.id === a.picture); if (!x || x.kind !== 'image') D.fail('picture is the asset_id of a picture in this project. import_media adds one.'); a = { ...a, picture_name: x.name.replace(/\.[^.]+$/, '') }; }
    try { M.set(e, a, { all: s.elements }); } catch (err) { D.fail(String(err.message || err)); } if (a.layer) order(s, e, a.layer === 'forward' ? 1 : -1);
    if (a.start !== undefined || a.end !== undefined) { const total = D.duration(s), st = a.start ?? e.start / sp, en = Math.min(total, a.end ?? e.end / sp); if (!(st >= 0) || !(en - st >= .04)) D.fail('The layer must be on screen for at least one frame.'); e.start = st * sp; e.end = en * sp; }
    return { element_id: e.id, start: r1(e.start * 100) / 100, end: r1(e.end * 100) / 100, ...M.describe(e) };
  }
  if (C && D) { C.commands._film_layers = a => { let old = null; if (a.from) try { old = C.stateOf(C.project(a.from)); } catch { } return C.edit(a.project_id, 'Film layers', s => open(s, a, old)); }; C.commands.set_film_layer = a => C.edit(a.project_id, 'Film layer changed', s => change(s, a)); if (C.changes) C.changes.set_film_layer = change; }
  /* what a row holds, by its first film layer: Text 2, Graphics, Background */
  const label = (st, track) => { const kind = t => { const e = (st.elements || []).find(x => x.trackId === t.id); return e?.sim26 ? M.group(e) : ''; }, k = kind(track); if (!k) return ''; const same = (st.timelineTracks || []).filter(t => t.group === 'graphics' && kind(t) === k), name = M.GROUPS.find(g => g[0] === k)[1]; return same.length > 1 ? name + ' ' + (same.indexOf(track) + 1) : name; };
  window.simLayersV26 = { split, label, wire, panel, order, open, change, load, isLoaded: () => loaded, ending: () => ending };
})();
