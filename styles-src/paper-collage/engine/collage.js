/* Video Visor Styles: "Paper collage" composer.
   Turns a film description (shots with their words, pictures and colours) into one animated page.
   The look is a port of collage-skill's kits (MIT, Copyright (c) 2026 Prakhar Mehta, see LICENSES/):
   crumpled paper drawn by an SVG lighting filter, cutouts with a white sticker edge (Engraving) or a
   cream and red edge on black and white (Documentary), words cut out of magazines letter by letter,
   flat paper shapes, torn newspaper scraps, a pencil grid, marker doodles, and 12 fps stop motion.
   The motion runs on VVMotion (motion.js), our own seekable timeline, instead of GSAP.
     await VVStyle.load(film) -> { duration, cues: [[time, sound, gain]], warnings }
     VVStyle.seek(seconds)
*/
(function () {
  'use strict';
  const M = window.VVMotion, sm = M.stepped;
  const PAL = { red: '#C8302B', blue: '#2343A8', yellow: '#E9B43A', ink: '#151311', cream: '#F3EEE4', paper: '#D9D5CE' };
  const DOC = { paper: '#ECE4D4', cream: '#F4EFE6', ink: '#141210', red: '#D9352B', yellow: '#F2C230' };
  // Ransom letters: [font, background, colour]. Fonts are the app's own (OFL) or ones every Mac and PC has.
  const FACES = [
    ['Oswald', PAL.ink, PAL.cream], ['DM Serif Display', PAL.cream, PAL.ink], ['Arial Black', PAL.red, PAL.cream],
    ['DM Serif Display', PAL.cream, PAL.red], ['DM Mono', PAL.yellow, PAL.ink], ['Oswald', PAL.blue, PAL.cream],
    ['Georgia', PAL.cream, PAL.blue], ['Impact', PAL.cream, PAL.ink], ['Times New Roman', PAL.ink, PAL.yellow], ['Space Grotesk', PAL.red, PAL.cream]
  ];
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const f2 = x => Math.round(x * 100) / 100;

  const tornPath = (w, h, amp = 10, step = 18) => {
    const p = [], j = () => (rnd() * amp).toFixed(1);
    for (let x = 0; x <= w; x += step) p.push(`${x}px ${j()}px`);
    for (let y = 0; y <= h; y += step) p.push(`${(w - j()).toFixed(1)}px ${y}px`);
    for (let x = w; x >= 0; x -= step) p.push(`${x}px ${(h - j()).toFixed(1)}px`);
    for (let y = h; y >= 0; y -= step) p.push(`${j()}px ${y}px`);
    return `polygon(${p.join(',')})`;
  };

  const CSS = (W, H) => `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: ${PAL.paper}; }
  .sheet { position: absolute; inset: 0; overflow: hidden; }
  .rk-ground { position: absolute; inset: 0; }
  .rk-ground svg { position: absolute; inset: 0; mix-blend-mode: multiply; }
  .rk-it, .rk-shape, .rk-word, .rk-news, .tag, .t3d, .photo, .cap, .sub { position: absolute; opacity: 0; }
  .rk-it img { width: 100%; display: block; transform: translate(-50%, -50%); }
  .eng .rk-it img { filter: url(#rk-sticker); }
  .doc .rk-it img { filter: url(#cut); }
  svg.rk-shape path.g { stroke: ${PAL.ink}; stroke-width: 1.4; opacity: 0.55; fill: none; }
  .rk-word { display: flex; align-items: center; white-space: nowrap; filter: drop-shadow(0 6px 6px rgba(0,0,0,0.35)); }
  .rk-l { display: inline-block; opacity: 0; }
  .rk-li { display: inline-block; padding: 0.04em 0.12em 0.02em; margin: 0 0.02em; line-height: 1; font-weight: 900; }
  .rk-sp { display: inline-block; }
  .rk-news { background: #ECE6DA; box-shadow: 0 6px 14px rgba(0,0,0,0.25); }
  .rk-news i { position: absolute; height: 5px; background: #8E8579; opacity: 0.7; }
  .tag { padding: 9px 16px 8px; background: ${DOC.ink}; color: ${DOC.cream}; font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 700; text-transform: uppercase; white-space: nowrap; }
  .tag.y { background: ${DOC.yellow}; color: ${DOC.ink}; } .tag.r { background: ${DOC.red}; } .tag.w { background: ${DOC.cream}; color: ${DOC.ink}; }
  .t3d { font-family: "DM Serif Display", Georgia, serif; font-weight: 900; color: ${DOC.cream}; -webkit-text-stroke: 0.09em ${DOC.ink}; paint-order: stroke fill; white-space: nowrap; line-height: 1.1;
         text-shadow: ${Array.from({ length: 12 }, (_, i) => `${i + 1}px ${i + 1}px 0 ${DOC.ink}`).join(', ')}, 18px 22px 24px rgba(0,0,0,0.38); }
  .photo { background: ${DOC.cream}; padding: 14px 14px 40px; box-shadow: 0 14px 24px rgba(0,0,0,0.35); }
  .photo img { display: block; width: 100%; filter: grayscale(1) contrast(1.2) sepia(0.2); }
  .photo:before { content: ""; position: absolute; left: 35%; top: -14px; width: 30%; height: 30px; background: rgba(233, 222, 190, 0.85); transform: rotate(-3deg); }
  .cap { left: 6%; right: 6%; margin: 0 auto; width: fit-content; padding: 0.22em 0.5em 0.18em; background: ${PAL.ink}; color: ${PAL.cream}; font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 700; text-align: center; line-height: 1.15; }
  .sub { font-family: "DM Serif Display", Georgia, serif; color: ${PAL.ink}; background: ${PAL.cream}; padding: 0.2em 0.45em; line-height: 1.15; box-shadow: 0 8px 14px rgba(0,0,0,0.25); }
  #grain { position: absolute; inset: -60px; pointer-events: none; mix-blend-mode: multiply; opacity: 0.5;
           background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='420' height='420'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0 0.33  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"); }
  #vig { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 90% at 50% 50%, rgba(0,0,0,0) 60%, rgba(40,25,10,0.28) 100%); }`;

  // The two sticker filters from the kits: white edge (Engraving) and cream + red edge on black and white (Documentary).
  const DEFS = `<svg width="0" height="0" style="position:absolute">
  <filter id="rk-sticker" x="-12%" y="-12%" width="124%" height="128%" color-interpolation-filters="sRGB">
    <feMorphology in="SourceAlpha" operator="dilate" radius="9" result="a1" />
    <feFlood flood-color="#F7F3EA" /><feComposite in2="a1" operator="in" result="edge" />
    <feGaussianBlur in="a1" stdDeviation="10" result="sb" /><feOffset in="sb" dy="14" result="so" />
    <feFlood flood-color="#000" flood-opacity="0.35" /><feComposite in2="so" operator="in" result="sh" />
    <feComponentTransfer in="SourceGraphic" result="pop"><feFuncR type="linear" slope="1.08" intercept="-0.02"/><feFuncG type="linear" slope="1.08" intercept="-0.02"/><feFuncB type="linear" slope="1.05" intercept="-0.02"/></feComponentTransfer>
    <feMerge><feMergeNode in="sh" /><feMergeNode in="edge" /><feMergeNode in="pop" /></feMerge>
  </filter>
  <filter id="cut" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
    <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="g" />
    <feComponentTransfer in="g" result="bw"><feFuncR type="linear" slope="1.3" intercept="-0.08" /><feFuncG type="linear" slope="1.3" intercept="-0.08" /><feFuncB type="linear" slope="1.22" intercept="-0.1" /></feComponentTransfer>
    <feMorphology in="SourceAlpha" operator="dilate" radius="7" result="a1" />
    <feMorphology in="SourceAlpha" operator="dilate" radius="12" result="a2" />
    <feFlood flood-color="#F4EFE6" result="w" /><feComposite in="w" in2="a1" operator="in" result="wb" />
    <feFlood flood-color="#D9352B" result="r" /><feComposite in="r" in2="a2" operator="in" result="rb" />
    <feGaussianBlur in="a2" stdDeviation="9" result="sb" /><feOffset in="sb" dy="12" result="so" />
    <feFlood flood-color="#000" flood-opacity="0.38" /><feComposite in2="so" operator="in" result="sh" />
    <feMerge><feMergeNode in="sh" /><feMergeNode in="rb" /><feMergeNode in="wb" /><feMergeNode in="bw" /></feMerge>
  </filter></svg>`;

  // ---- pieces ----
  const ground = (id, tint, W, H) => `<div id="${id}" class="rk-ground" style="background:${tint};"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><filter id="${id}f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.009 0.012" numOctaves="4" seed="9" result="n"/><feDiffuseLighting in="n" surfaceScale="5" diffuseConstant="1.05" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="48"/></feDiffuseLighting><feColorMatrix in="l" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.2 0 0 0 1.05" result="shade"/></filter><rect width="${W}" height="${H}" filter="url(#${id}f)" opacity="0.55"/><filter id="${id}g"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.35 0"/></filter><rect width="${W}" height="${H}" filter="url(#${id}g)" opacity="0.5"/></svg></div>`;
  const sticker = (id, src, cx, cy, w) => `<div class="rk-it" id="${id}" style="left:${cx}px; top:${cy}px; width:${w}px;"><img class="rk-cut" src="${esc(src)}" alt="" /></div>`;
  const photo = (id, src, cx, cy, w, rot) => `<div class="photo" id="${id}" style="left:${cx - w / 2}px; top:${cy - w * 0.4}px; width:${w}px;" data-rot="${rot}"><img class="rk-cut" src="${esc(src)}" alt="" /></div>`;
  const circle = (id, cx, cy, r, color) => `<div class="rk-shape" id="${id}" style="left:${cx - r}px; top:${cy - r}px; width:${2 * r}px; height:${2 * r}px; border-radius:50%; background:${color};"></div>`;
  const half = (id, cx, cy, r, color) => `<div class="rk-shape" id="${id}" style="left:${cx - r}px; top:${cy - r}px; width:${2 * r}px; height:${r}px; border-radius:${r}px ${r}px 0 0; background:${color};"></div>`;
  const grid = (id, x, y, w, h, step = 38) => `<svg class="rk-shape" id="${id}" style="left:${x}px; top:${y}px;" width="${w}" height="${h}">${Array.from({ length: Math.floor(w / step) + 1 }, (_, i) => `<path class="g" d="M${i * step + 0.5} 0 V${h}"/>`).join('')}${Array.from({ length: Math.floor(h / step) + 1 }, (_, i) => `<path class="g" d="M0 ${i * step + 0.5} H${w}"/>`).join('')}</svg>`;
  const news = (id, x, y, w, h, rot) => {
    const lines = Array.from({ length: Math.floor(h / 15) }, (_, i) => `<i style="top:${12 + i * 15}px; left:14px; width:${((0.55 + rnd() * 0.45) * (w / 2 - 26)).toFixed(0)}px"></i><i style="top:${12 + i * 15}px; left:${w / 2 + 6}px; width:${((0.55 + rnd() * 0.45) * (w / 2 - 26)).toFixed(0)}px"></i>`).join('');
    return `<div class="rk-news" id="${id}" style="left:${x}px; top:${y}px; width:${w}px; height:${h}px; clip-path:${tornPath(w, h, 12, 16)}; rotate:${rot}deg;">${lines}</div>`;
  };
  const strip = (id, x, y, w, h, color, rot) => `<div class="rk-shape" id="${id}" style="left:${x}px; top:${y}px; width:${w}px; height:${h}px; background:${color}; clip-path:${tornPath(w, h, 7, 14)}; rotate:${rot}deg;"></div>`;
  const doodle = (id, x, y, size, kind, color) => {
    const d = kind === 'bolt' ? 'M28 2 L10 30 L24 30 L16 58 L42 22 L27 22 L36 2 Z' : kind === 'ring' ? 'M8 30 C 6 12, 50 6, 54 26 C 58 46, 14 54, 9 36 C 6 24, 30 14, 46 18' : 'M30 2 C 32 22, 38 28, 58 30 C 38 32, 32 38, 30 58 C 28 38, 22 32, 2 30 C 22 28, 28 22, 30 2 Z';
    const fill = kind === 'ring' ? `fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"` : `fill="${color}"`;
    return `<svg class="rk-shape" id="${id}" style="left:${x}px; top:${y}px;" width="${size}" height="${size}" viewBox="0 0 60 60"><path d="${d}" ${fill}/></svg>`;
  };
  const ransom = (id, word, cx, y, size) => {
    const letters = [...word].map((ch, i) => {
      if (ch === ' ') return `<span class="rk-sp" style="width:${size * 0.35}px"></span>`;
      const [font, bg, fg] = FACES[Math.floor(rnd() * FACES.length)];
      const rot = ((rnd() - 0.5) * 12).toFixed(1), dy = ((rnd() - 0.5) * size * 0.16).toFixed(0), s = (0.86 + rnd() * 0.3).toFixed(2), it = rnd() > 0.7 ? 'italic' : 'normal';
      return `<span class="rk-l" id="${id}_${i}"><span class="rk-li" style="font-family:'${font}'; background:${bg}; color:${fg}; font-style:${it}; transform: translateY(${dy}px) rotate(${rot}deg) scale(${s});">${esc(ch)}</span></span>`;
    }).join('');
    return `<div class="rk-word" id="${id}" style="left:${cx}px; top:${y}px; font-size:${size}px; translate:-50% 0;">${letters}</div>`;
  };

  // Safe area: where words and the main picture go. 9:16 keeps clear of the bars social apps draw.
  function frame(shape) {
    const [W, H] = shape === '9:16' ? [1080, 1920] : shape === '1:1' ? [1080, 1080] : shape === '4:5' ? [1080, 1350] : [1920, 1080];
    const safe = shape === '9:16' ? { x0: 60, x1: 1020, y0: 230, y1: 1450 } : { x0: Math.round(W * 0.06), x1: Math.round(W * 0.94), y0: Math.round(H * 0.08), y1: Math.round(H * 0.9) };
    return { W, H, safe, portrait: H > W * 1.2, wide: W > H * 1.2 };
  }

  // Splits the spoken words into short caption lines (at most 4 words, or at punctuation).
  function captionChunks(words) {
    const out = []; let cur = [];
    for (const w of words) { cur.push(w); if (cur.length >= 4 || /[.,!?;:]$/.test(w.text)) { out.push(cur); cur = []; } }
    if (cur.length) out.push(cur);
    return out;
  }

  let tl = null, warnings = [];
  async function load(film) {
    warnings = [];
    const F = frame(film.shape), { W, H, safe } = F, look = film.look === 'documentary' ? 'doc' : 'eng';
    const style = document.createElement('style'); style.textContent = (film.fontCss || '') + CSS(W, H); document.head.append(style);
    document.body.innerHTML = DEFS + `<div id="film" class="${look}" style="position:absolute; inset:0;"></div>` + (look === 'doc' ? '<div id="grain"></div><div id="vig"></div>' : '');
    const root = document.getElementById('film');
    tl = M.timeline(); const cues = []; const cue = (t, name, g) => cues.push([f2(Math.max(0, t)), name, g]);
    const sw = safe.x1 - safe.x0, sh = safe.y1 - safe.y0, cxs = (safe.x0 + safe.x1) / 2;
    const builders = [];

    film.shots.forEach((shot, i) => {
      seed = ((film.seed || 29) * 7919 + i * 97 + 1) % 2147483646 + 1; // each shot lays out the same way whatever the others do
      const id = 's' + i, imgs = (shot.images || []).filter(x => x && x.src), hero = imgs.find(x => x.role === 'hero') || imgs[0], props = imgs.filter(x => x !== hero).slice(0, 3);
      const paper = shot.paper || (look === 'doc' ? DOC.paper : PAL.paper), accent = shot.accent || [PAL.red, PAL.blue, PAL.yellow][i % 3];
      const word = String(shot.word || '').toUpperCase().slice(0, 14);
      let html = '';
      // ground and texture
      html += look === 'doc' ? `<div class="rk-ground" style="background:${paper};"></div>` : ground(id + 'g', paper, W, H);
      const nx = rnd() > 0.5 ? safe.x0 - 30 : W - safe.x0 - Math.round(W * 0.32);
      html += news(id + 'n1', nx, Math.round(H * (rnd() > 0.5 ? 0.06 : 0.78)), Math.round(W * 0.34), Math.round(H * 0.12), Math.round((rnd() - 0.5) * 14));
      html += grid(id + 'gd', Math.round(W - safe.x0 - W * 0.34), Math.round(safe.y0 + sh * 0.05), Math.round(W * 0.3), Math.round(H * (F.portrait ? 0.16 : 0.3)));
      // big paper shape behind the main picture
      const heroC = F.wide ? [Math.round(safe.x0 + sw * 0.3), Math.round(safe.y0 + sh * 0.5)] : [Math.round(cxs), Math.round(safe.y0 + sh * (F.portrait ? 0.36 : 0.4))];
      const r = Math.round(Math.min(W, H) * (F.wide ? 0.36 : 0.33));
      const shapeKind = shot.shape || (i % 2 ? 'half' : 'circle');
      // a shot with no main picture is led by its type: no empty paper shape behind nothing
      if (hero) html += shapeKind === 'half' ? half(id + 'c', heroC[0], heroC[1] + r * 0.55, Math.round(r * 1.25), accent) : circle(id + 'c', heroC[0], heroC[1], r, accent);
      // pictures
      const heroW = Math.round(Math.min(W, H) * (F.wide ? 0.5 : 0.62));
      if (hero) html += hero.kind === 'photo' ? photo(id + 'h', hero.src, heroC[0], heroC[1], Math.round(heroW * 0.8), Math.round((rnd() - 0.5) * 8)) : sticker(id + 'h', hero.src, heroC[0], heroC[1], heroW);
      const propSpots = F.wide
        ? [[safe.x0 + sw * 0.08, safe.y0 + sh * 0.82], [safe.x0 + sw * 0.6, safe.y0 + sh * 0.12], [safe.x1 - sw * 0.08, safe.y0 + sh * 0.85]]
        : [[safe.x0 + sw * 0.14, safe.y0 + sh * 0.74], [safe.x1 - sw * 0.14, safe.y0 + sh * 0.08], [safe.x1 - sw * 0.12, safe.y0 + sh * 0.62]];
      props.forEach((p, k) => { const [x, y] = propSpots[k]; const w = Math.round(Math.min(W, H) * 0.27); html += p.kind === 'photo' ? photo(id + 'p' + k, p.src, x, y, Math.round(w * 0.9), Math.round((rnd() - 0.5) * 12)) : sticker(id + 'p' + k, p.src, Math.round(x), Math.round(y), w); });
      // doodles
      const dcol = [PAL.ink, PAL.cream, PAL.red];
      for (let k = 0; k < 3; k++) html += doodle(id + 'k' + k, Math.round(safe.x0 + rnd() * (sw - 60)), Math.round(safe.y0 + rnd() * sh * 0.8), 44 + Math.round(rnd() * 22), ['spark', 'bolt', 'spark'][k], dcol[k]);
      // the word: ransom letters (Engraving) or a big paper title (Documentary)
      const solo = !hero, wordPos = solo ? [Math.round(cxs), Math.round(safe.y0 + sh * (F.wide ? 0.3 : 0.36))] : F.wide ? [Math.round(safe.x0 + sw * 0.72), Math.round(safe.y0 + sh * 0.32)] : [Math.round(cxs), Math.round(safe.y0 + sh * 0.66)];
      const maxSize = Math.round(Math.min(W, H) * (solo ? (F.wide ? 0.2 : 0.17) : F.wide ? 0.11 : 0.13));
      const size = word ? Math.min(maxSize, Math.round((F.wide && !solo ? sw * 0.48 : sw * 0.88) / Math.max(3, word.length * 0.74))) : 0;
      if (word) html += look === 'doc' ? `<div class="t3d" id="${id}w" style="left:${wordPos[0]}px; top:${wordPos[1]}px; font-size:${size}px; translate:-50% 0;">${esc(word)}</div>` : ransom(id + 'w', word, wordPos[0], wordPos[1], size);
      // a supporting line under the word
      const subY = wordPos[1] + Math.round(size * 1.35) + 10;
      if (shot.headline) html += look === 'doc'
        ? `<div class="tag y" id="${id}t" style="left:${wordPos[0]}px; top:${subY}px; font-size:${Math.round(Math.min(W, H) * 0.03)}px; translate:-50% 0;">${esc(shot.headline)}</div>`
        : `<div class="sub" id="${id}t" style="left:${wordPos[0]}px; top:${subY}px; font-size:${Math.round(Math.min(W, H) * 0.04)}px; translate:-50% 0; max-width:${Math.round(F.wide && !solo ? sw * 0.5 : sw * 0.8)}px; white-space:${F.wide ? 'normal' : 'nowrap'}; text-align:center;">${esc(shot.headline)}</div>`;
      // colour strips along the bottom of the safe area
      if (!hero || i % 2 === 0) for (let k = 0; k < 2; k++) html += strip(id + 'o' + k, Math.round(safe.x0 + sw * 0.05), Math.round(safe.y1 - sh * 0.05 + k * 44), Math.round(sw * 0.9), 38, k ? '#E8742E' : PAL.red, (k ? 2 : -3));
      const sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.id = id; sheet.innerHTML = html; root.append(sheet);
      builders.push({ shot, i, id, hero, props, word, size });
    });

    // captions sit above every sheet
    if (film.captions) {
      const capSize = Math.round(Math.min(W, H) * (F.portrait ? 0.05 : 0.042)), capY = F.portrait ? safe.y1 + 40 : Math.round(H * 0.86);
      const words = film.shots.flatMap(s => s.words || []);
      captionChunks(words).forEach((c, k, all) => {
        const el = document.createElement('div'); el.className = 'cap'; el.id = 'cap' + k; el.textContent = c.map(w => w.text).join(' ');
        el.style.top = capY + 'px'; el.style.fontSize = capSize + 'px'; document.body.append(el);
        const end = all[k + 1] ? all[k + 1][0].start : c.at(-1).end + 0.4;
        tl.set(el, { opacity: 1 }, c[0].start).set(el, { opacity: 0 }, end);
      });
    }

    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    await Promise.all(Array.from(document.images).map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
    for (const img of document.images) if (!img.naturalWidth) warnings.push('A picture could not be read: ' + img.getAttribute('src'));

    // ---- motion ----
    const $ = s => document.getElementById(s);
    const enter = (el, at, from, d = 0.42, base = 'back.out(1.4)', end = 0) => { if (el) tl.fromTo(el, Object.assign({ opacity: 1 }, from), { opacity: 1, x: 0, y: 0, rotation: end, scale: 1, duration: d, ease: sm(base, d) }, at); };
    const pop = (el, at, r = 0, end = 0) => { if (el) tl.fromTo(el, { opacity: 0, scale: 0.6, rotation: r }, { opacity: 1, scale: 1, rotation: end, duration: 0.25, ease: sm('back.out(2.4)', 0.25) }, at); };
    const slam = (el, at, rot = 0) => { if (el) tl.fromTo(el, { opacity: 0, scale: 2, rotation: rot + 8 }, { opacity: 1, scale: 1, rotation: rot, duration: 0.2, ease: 'power4.in' }, at); };
    const shapeIn = (el, at, d = 0.45) => { if (el) tl.fromTo(el, { opacity: 1, scale: 0 }, { opacity: 1, scale: 1, duration: d, ease: sm('back.out(1.3)', d) }, at); };
    const ransomIn = (el, at, gap = 0.06) => { if (!el) return; tl.set(el, { opacity: 1 }, 0); el.querySelectorAll('.rk-l').forEach((l, k) => tl.fromTo(l, { opacity: 0, scale: 1.8 }, { opacity: 1, scale: 1, duration: 0.16, ease: sm('power3.out', 0.16) }, at + k * gap)); };
    const sheetIn = (el, at, how) => { const d = 0.45, e = sm('power3.inOut', d); if (how === 'x') tl.fromTo(el, { xPercent: 100 }, { xPercent: 0, duration: d, ease: e, immediateRender: true }, at); else tl.fromTo(el, { yPercent: 100 }, { yPercent: 0, duration: d, ease: e, immediateRender: true }, at); };

    for (const b of builders) {
      const { shot, i, id } = b, a = shot.start, end = shot.end, beat = Math.max(a + 0.35, Math.min(end - 0.6, shot.wordAt != null ? shot.wordAt : a + (end - a) * 0.4));
      if (i > 0) { sheetIn($(id), a - 0.3, i % 2 ? 'y' : 'x'); cue(a - 0.3, 'whoosh', 0.5); tl.set($('s' + (i - 1)), { opacity: 0 }, a + 0.3); }
      tl.fromTo($(id), { scale: 1 }, { scale: 1.05, transformOrigin: '50% 47%', duration: end - a + 0.4, ease: 'none' }, Math.max(0, a - 0.3));
      ['n1', 'gd'].forEach(s => tl.set($(id + s), { opacity: 1 }, Math.max(0, a - 0.3)));
      if ($(id + 'c')) { shapeIn($(id + 'c'), a + 0.02); cue(a + 0.02, 'paper-flick', 0.45); }
      if (b.hero) { const ph = $(id + 'h').classList.contains('photo'); ph ? slam($(id + 'h'), a + 0.15, +$(id + 'h').dataset.rot || 0) : enter($(id + 'h'), a + 0.12, { y: -Math.round(document.body.clientHeight * 0.45), rotation: -10 }, 0.55); cue(a + 0.15, ph ? 'paper-tap' : 'paper-slide', 0.6); }
      b.props.forEach((p, k) => { const el = $(id + 'p' + k), t = a + 0.5 + k * 0.45 + (end - a > 4 ? 0.4 : 0); if (t > end - 0.3) return; el.classList.contains('photo') ? slam(el, t, +el.dataset.rot || 0) : enter(el, t, { x: (k % 2 ? 1 : -1) * 600, rotation: k % 2 ? 14 : -14 }, 0.45); cue(t + 0.05, 'paper-slide', 0.45); });
      for (let k = 0; k < 3; k++) { const t = a + 0.3 + k * Math.max(0.35, (end - a - 0.6) / 3.2); if (t < end - 0.2) pop($(id + 'k' + k), t, k % 2 ? 15 : -15); }
      if (b.word) { if ($(id + 'w').classList.contains('t3d')) slam($(id + 'w'), beat - 0.05, -2); else ransomIn($(id + 'w'), beat - 0.05, Math.min(0.08, 0.5 / Math.max(1, b.word.length))); cue(beat, 'paper-tap', 0.7); }
      if (shot.headline) { const t = Math.min(end - 0.9, beat + 0.45); pop($(id + 't'), Math.max(a + 0.3, t), -2); cue(Math.max(a + 0.3, t), 'paper-flick', 0.4); }
      for (let k = 0; k < 2; k++) { const el = $(id + 'o' + k); if (el) { const t = Math.min(end - 0.5, a + 0.9 + k * 0.15); tl.fromTo(el, { opacity: 1, scaleX: 0, transformOrigin: '0% 50%' }, { opacity: 1, scaleX: 1, duration: 0.4, ease: sm('power3.out', 0.4) }, t); if (!k) cue(t, 'marker', 0.35); } }
    }
    // check that words and pictures stay inside the frame
    for (const b of builders) {
      const w = $(b.id + 'w'); if (!w) continue;
      const max = (frame(film.shape).wide ? (safe.x1 - safe.x0) * 0.5 : (safe.x1 - safe.x0)) * 1.0;
      if (w.scrollWidth > max) { const s = Math.max(0.4, max / w.scrollWidth); w.style.fontSize = Math.floor(b.size * s) + 'px'; }
    }
    const duration = film.shots.length ? film.shots[film.shots.length - 1].end : 0;
    window.__vvBoil = look === 'doc' ? '.rk-cut' : '.rk-cut, .rk-l'; // pieces centred with CSS translate are left still
    seek(0);
    return { duration, cues: cues.sort((x, y) => x[0] - y[0]), warnings, size: [W, H] };
  }
  function seek(t) { if (!tl) return; tl.seek(t); M.boil(window.__vvBoil, t, document.getElementById('grain')); }
  window.VVStyle = { load, seek, frame };
})();
