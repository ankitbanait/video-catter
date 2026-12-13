/* Video Catter Styles (1.1.0: frame layouts and paper-cut pictures): "Paper collage" composer.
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
  .rk-it, .rk-shape, .rk-word, .rk-news, .tag, .t3d, .photo, .cap, .sub, .rk-card, .rk-item, .rk-bar, .rk-vs { position: absolute; opacity: 0; }
  .rk-it img, .rk-it svg { width: 100%; display: block; transform: translate(-50%, -50%); }
  .eng .rk-it img, .eng .rk-it svg { filter: url(#rk-sticker); }
  .doc .rk-it img { filter: url(#cut); } .doc .rk-it svg { filter: url(#rk-sticker); }
  .rk-card { background: ${PAL.cream}; color: ${PAL.ink}; font-family: "DM Serif Display", Georgia, serif; line-height: 1; white-space: nowrap; padding: 0.16em 0.34em 0.12em; box-shadow: 0 16px 26px rgba(0,0,0,0.32); text-align: center; }
  .rk-card small { display: block; font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 700; text-transform: uppercase; font-size: 0.2em; letter-spacing: 0.04em; margin-top: 0.5em; color: ${PAL.red}; white-space: normal; line-height: 1.15; }
  .rk-item { display: flex; align-items: center; gap: 0.5em; padding: 0.3em 0.6em 0.26em 0.4em; background: ${PAL.cream}; color: ${PAL.ink}; font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 700; text-transform: uppercase; line-height: 1.1; box-shadow: 0 10px 16px rgba(0,0,0,0.28); }
  .rk-item b { flex: none; width: 1.5em; height: 1.5em; border-radius: 50%; display: grid; place-items: center; color: ${PAL.cream}; font-family: "DM Serif Display", Georgia, serif; font-weight: 400; font-size: 0.82em; }
  .rk-bar { box-shadow: 0 10px 16px rgba(0,0,0,0.25); }
  .rk-vs { font-family: "DM Serif Display", Georgia, serif; background: ${PAL.ink}; color: ${PAL.cream}; border-radius: 50%; display: grid; place-items: center; box-shadow: 0 10px 16px rgba(0,0,0,0.3); }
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


  // ---- paper-cut pictures: flat shapes in three papers (a = main, b = ink, c = cream), viewBox 0 0 100 100 ----
  const ICONS = {
    plane: (a, b, c) => `<path d="M6 54 L94 16 L72 86 L52 62 L38 80 L36 58 Z" fill="${a}"/><path d="M36 58 L94 16 L52 62 L38 80 Z" fill="${b}"/>`,
    suitcase: (a, b, c) => `<path d="M36 30 V18 H64 V30" fill="none" stroke="${b}" stroke-width="7"/><rect x="12" y="30" width="76" height="56" rx="7" fill="${a}"/><rect x="28" y="30" width="8" height="56" fill="${c}"/><rect x="64" y="30" width="8" height="56" fill="${c}"/>`,
    coins: (a, b, c) => `<ellipse cx="50" cy="76" rx="34" ry="12" fill="${b}"/><ellipse cx="50" cy="68" rx="34" ry="12" fill="${a}"/><ellipse cx="50" cy="56" rx="34" ry="12" fill="${b}"/><ellipse cx="50" cy="48" rx="34" ry="12" fill="${a}"/><ellipse cx="50" cy="36" rx="34" ry="12" fill="${b}"/><ellipse cx="50" cy="28" rx="34" ry="12" fill="${a}"/><ellipse cx="50" cy="28" rx="22" ry="6.5" fill="none" stroke="${c}" stroke-width="3"/>`,
    chart: (a, b, c) => `<rect x="10" y="60" width="16" height="30" fill="${b}"/><rect x="32" y="46" width="16" height="44" fill="${a}"/><rect x="54" y="34" width="16" height="56" fill="${b}"/><rect x="76" y="16" width="16" height="74" fill="${a}"/><path d="M8 48 L32 30 L52 38 L82 8" fill="none" stroke="${c}" stroke-width="5"/><path d="M70 6 H86 V22 Z" fill="${c}"/>`,
    magnifier: (a, b, c) => `<path d="M60 60 L90 90" stroke="${b}" stroke-width="13" stroke-linecap="round"/><circle cx="42" cy="42" r="32" fill="${b}"/><circle cx="42" cy="42" r="23" fill="${c}"/><path d="M28 38 A16 16 0 0 1 44 26" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round"/>`,
    folder: (a, b, c) => `<path d="M8 24 H40 L48 34 H92 V84 H8 Z" fill="${b}"/><rect x="14" y="30" width="72" height="20" fill="${c}"/><path d="M8 42 H92 V86 H8 Z" fill="${a}"/>`,
    people: (a, b, c) => `<circle cx="24" cy="38" r="12" fill="${b}"/><path d="M4 86 A20 22 0 0 1 44 86 Z" fill="${b}"/><circle cx="76" cy="38" r="12" fill="${b}"/><path d="M56 86 A20 22 0 0 1 96 86 Z" fill="${b}"/><circle cx="50" cy="32" r="15" fill="${a}"/><path d="M24 90 A26 30 0 0 1 76 90 Z" fill="${a}"/>`,
    phone: (a, b, c) => `<rect x="26" y="6" width="48" height="88" rx="9" fill="${b}"/><rect x="31" y="16" width="38" height="62" fill="${c}"/><rect x="36" y="24" width="28" height="8" fill="${a}"/><rect x="36" y="38" width="20" height="6" fill="${b}"/><rect x="36" y="50" width="28" height="18" fill="${a}"/><circle cx="50" cy="86" r="4" fill="${c}"/>`,
    bank: (a, b, c) => `<path d="M50 8 L94 34 H6 Z" fill="${a}"/><rect x="14" y="40" width="12" height="36" fill="${b}"/><rect x="36" y="40" width="12" height="36" fill="${b}"/><rect x="58" y="40" width="12" height="36" fill="${b}"/><rect x="78" y="40" width="10" height="36" fill="${b}"/><rect x="6" y="78" width="88" height="12" fill="${a}"/><circle cx="50" cy="24" r="5" fill="${c}"/>`,
    globe: (a, b, c) => `<circle cx="50" cy="50" r="42" fill="${a}"/><ellipse cx="50" cy="50" rx="18" ry="42" fill="none" stroke="${c}" stroke-width="4"/><path d="M8 50 H92 M14 30 H86 M14 70 H86" stroke="${c}" stroke-width="4"/><circle cx="50" cy="50" r="42" fill="none" stroke="${b}" stroke-width="5"/>`,
    rocket: (a, b, c) => `<path d="M50 4 C72 22 74 52 66 72 H34 C26 52 28 22 50 4 Z" fill="${c}"/><path d="M50 4 C60 12 66 22 68 34 H32 C34 22 40 12 50 4 Z" fill="${a}"/><circle cx="50" cy="46" r="9" fill="${b}"/><path d="M34 56 L16 78 L34 72 Z M66 56 L84 78 L66 72 Z" fill="${a}"/><path d="M40 74 L50 98 L60 74 Z" fill="${b}"/>`,
    clock: (a, b, c) => `<circle cx="50" cy="50" r="42" fill="${b}"/><circle cx="50" cy="50" r="33" fill="${c}"/><path d="M50 26 V50 L66 60" fill="none" stroke="${a}" stroke-width="7" stroke-linecap="round"/><circle cx="50" cy="50" r="5" fill="${b}"/>`,
    heart: (a, b, c) => `<path d="M50 88 C10 60 6 34 22 20 C34 10 46 16 50 28 C54 16 66 10 78 20 C94 34 90 60 50 88 Z" fill="${a}"/><path d="M26 30 C30 24 36 24 40 28" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`,
    star: (a, b, c) => `<path d="M50 6 L62 36 L94 38 L69 58 L78 90 L50 72 L22 90 L31 58 L6 38 L38 36 Z" fill="${a}"/>`,
    bulb: (a, b, c) => `<path d="M50 6 C74 6 84 26 78 44 C74 56 66 58 64 70 H36 C34 58 26 56 22 44 C16 26 26 6 50 6 Z" fill="${a}"/><rect x="36" y="74" width="28" height="8" fill="${b}"/><rect x="40" y="86" width="20" height="8" fill="${b}"/><path d="M42 68 L46 44 L54 44 L58 68" fill="none" stroke="${c}" stroke-width="4"/>`,
    house: (a, b, c) => `<path d="M50 8 L94 46 H6 Z" fill="${b}"/><rect x="16" y="46" width="68" height="44" fill="${a}"/><rect x="42" y="60" width="16" height="30" fill="${c}"/><rect x="66" y="14" width="10" height="20" fill="${b}"/>`,
    bag: (a, b, c) => `<path d="M34 34 V24 A16 16 0 0 1 66 24 V34" fill="none" stroke="${b}" stroke-width="7"/><path d="M14 32 H86 L92 92 H8 Z" fill="${a}"/><rect x="14" y="32" width="72" height="10" fill="${c}"/>`,
    target: (a, b, c) => `<circle cx="46" cy="54" r="40" fill="${a}"/><circle cx="46" cy="54" r="27" fill="${c}"/><circle cx="46" cy="54" r="14" fill="${a}"/><path d="M46 54 L88 12" stroke="${b}" stroke-width="6" stroke-linecap="round"/><path d="M78 8 L92 8 L92 22 Z" fill="${b}"/>`,
    wallet: (a, b, c) => `<rect x="16" y="14" width="60" height="30" fill="${c}" transform="rotate(-8 46 30)"/><rect x="8" y="30" width="84" height="56" rx="8" fill="${a}"/><rect x="62" y="48" width="30" height="20" rx="5" fill="${b}"/><circle cx="72" cy="58" r="4" fill="${c}"/>`,
    car: (a, b, c) => `<path d="M22 44 L32 22 H68 L78 44 Z" fill="${b}"/><path d="M36 28 H64 L70 42 H30 Z" fill="${c}"/><rect x="6" y="44" width="88" height="28" rx="8" fill="${a}"/><circle cx="26" cy="74" r="11" fill="${b}"/><circle cx="74" cy="74" r="11" fill="${b}"/><circle cx="26" cy="74" r="4" fill="${c}"/><circle cx="74" cy="74" r="4" fill="${c}"/>`,
    book: (a, b, c) => `<path d="M50 20 C36 10 20 10 6 16 V82 C20 76 36 76 50 86 Z" fill="${c}"/><path d="M50 20 C64 10 80 10 94 16 V82 C80 76 64 76 50 86 Z" fill="${a}"/><path d="M50 20 V86" stroke="${b}" stroke-width="4"/><path d="M16 30 H40 M16 42 H40 M16 54 H40" stroke="${b}" stroke-width="3"/>`,
    camera: (a, b, c) => `<rect x="32" y="16" width="30" height="14" fill="${b}"/><rect x="6" y="26" width="88" height="60" rx="8" fill="${a}"/><circle cx="50" cy="56" r="22" fill="${b}"/><circle cx="50" cy="56" r="13" fill="${c}"/><rect x="72" y="34" width="12" height="8" fill="${c}"/>`,
    trophy: (a, b, c) => `<path d="M24 12 H76 V34 A26 26 0 0 1 24 34 Z" fill="${a}"/><path d="M24 18 H8 A16 18 0 0 0 26 42 M76 18 H92 A16 18 0 0 1 74 42" fill="none" stroke="${b}" stroke-width="6"/><rect x="44" y="58" width="12" height="18" fill="${b}"/><rect x="28" y="76" width="44" height="12" fill="${b}"/>`,
    shield: (a, b, c) => `<path d="M50 6 L90 20 V48 C90 70 72 86 50 94 C28 86 10 70 10 48 V20 Z" fill="${a}"/><path d="M32 50 L46 64 L70 36" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
    leaf: (a, b, c) => `<path d="M14 86 C10 40 40 10 90 10 C90 60 60 90 14 86 Z" fill="${a}"/><path d="M14 86 C34 60 54 40 80 22" fill="none" stroke="${b}" stroke-width="5" stroke-linecap="round"/>`,
    gear: (a, b, c) => `<path d="M50 4 L58 18 L74 12 L76 28 L92 30 L84 44 L96 56 L82 62 L86 78 L70 78 L64 94 L50 84 L36 94 L30 78 L14 78 L18 62 L4 56 L16 44 L8 30 L24 28 L26 12 L42 18 Z" fill="${a}"/><circle cx="50" cy="50" r="17" fill="${c}"/>`,
    cloud: (a, b, c) => `<path d="M24 80 A20 20 0 0 1 22 40 A26 26 0 0 1 72 32 A24 24 0 0 1 78 80 Z" fill="${c}"/><path d="M24 80 A20 20 0 0 1 22 40 A26 26 0 0 1 72 32 A24 24 0 0 1 78 80 Z" fill="none" stroke="${b}" stroke-width="5"/>`,
    sun: (a, b, c) => `<path d="M50 2 L58 24 L78 10 L76 34 L98 36 L80 52 L96 68 L74 68 L74 92 L56 78 L46 98 L38 76 L16 86 L24 64 L2 56 L22 44 L10 24 L34 28 Z" fill="${b}"/><circle cx="50" cy="50" r="26" fill="${a}"/>`,
    key: (a, b, c) => `<circle cx="30" cy="34" r="24" fill="${a}"/><circle cx="30" cy="34" r="9" fill="${c}"/><path d="M46 50 L90 94" stroke="${a}" stroke-width="12"/><path d="M70 74 L82 62 M82 86 L92 76" stroke="${a}" stroke-width="10"/>`,
    lock: (a, b, c) => `<path d="M30 46 V30 A20 20 0 0 1 70 30 V46" fill="none" stroke="${b}" stroke-width="9"/><rect x="16" y="44" width="68" height="48" rx="7" fill="${a}"/><circle cx="50" cy="64" r="7" fill="${b}"/><rect x="47" y="66" width="6" height="14" fill="${b}"/>`,
    flag: (a, b, c) => `<rect x="14" y="6" width="8" height="90" fill="${b}"/><path d="M22 12 H88 L72 32 L88 52 H22 Z" fill="${a}"/>`,
    mic: (a, b, c) => `<rect x="34" y="6" width="32" height="54" rx="16" fill="${a}"/><path d="M22 44 A28 28 0 0 0 78 44" fill="none" stroke="${b}" stroke-width="7"/><rect x="46" y="72" width="8" height="16" fill="${b}"/><rect x="30" y="86" width="40" height="8" fill="${b}"/><path d="M40 24 H60 M40 36 H60" stroke="${c}" stroke-width="4"/>`,
    chat: (a, b, c) => `<path d="M8 12 H92 V68 H46 L24 90 V68 H8 Z" fill="${a}"/><path d="M24 30 H76 M24 46 H60" stroke="${c}" stroke-width="7" stroke-linecap="round"/>`,
    pie: (a, b, c) => `<circle cx="48" cy="54" r="40" fill="${b}"/><path d="M48 54 V14 A40 40 0 0 1 88 54 Z" fill="${a}" transform="translate(6 -6)"/><path d="M48 54 L20 82" stroke="${c}" stroke-width="4"/>`,
    note: (a, b, c) => `<rect x="4" y="24" width="92" height="52" fill="${a}"/><rect x="12" y="32" width="76" height="36" fill="none" stroke="${c}" stroke-width="3"/><circle cx="50" cy="50" r="12" fill="${c}"/><circle cx="22" cy="50" r="4" fill="${b}"/><circle cx="78" cy="50" r="4" fill="${b}"/>`,
    calendar: (a, b, c) => `<rect x="10" y="16" width="80" height="76" rx="6" fill="${c}"/><rect x="10" y="16" width="80" height="24" fill="${a}"/><rect x="26" y="6" width="8" height="20" fill="${b}"/><rect x="66" y="6" width="8" height="20" fill="${b}"/><rect x="22" y="50" width="14" height="12" fill="${b}"/><rect x="43" y="50" width="14" height="12" fill="${b}"/><rect x="64" y="50" width="14" height="12" fill="${a}"/><rect x="22" y="70" width="14" height="12" fill="${b}"/><rect x="43" y="70" width="14" height="12" fill="${b}"/>`,
    mail: (a, b, c) => `<rect x="6" y="20" width="88" height="60" fill="${c}"/><path d="M6 20 L50 56 L94 20 Z" fill="${a}"/><path d="M6 80 L38 48 M94 80 L62 48" stroke="${b}" stroke-width="4"/>`,
    cart: (a, b, c) => `<path d="M4 14 H20 L32 62 H82 L92 28 H26" fill="none" stroke="${b}" stroke-width="7" stroke-linejoin="round"/><path d="M26 28 H92 L82 62 H32 Z" fill="${a}"/><circle cx="38" cy="80" r="9" fill="${b}"/><circle cx="76" cy="80" r="9" fill="${b}"/>`,
    cap: (a, b, c) => `<path d="M50 14 L96 36 L50 58 L4 36 Z" fill="${b}"/><path d="M24 48 V70 C36 84 64 84 76 70 V48 L50 60 Z" fill="${a}"/><path d="M90 38 V66" stroke="${a}" stroke-width="5"/><circle cx="90" cy="70" r="6" fill="${a}"/>`,
    bed: (a, b, c) => `<rect x="6" y="24" width="10" height="62" fill="${b}"/><rect x="6" y="52" width="88" height="20" fill="${a}"/><rect x="84" y="46" width="10" height="40" fill="${b}"/><rect x="20" y="38" width="26" height="14" rx="6" fill="${c}"/><rect x="48" y="44" width="36" height="8" fill="${b}"/>`,
    ticket: (a, b, c) => `<path d="M6 26 H94 V42 A8 8 0 0 0 94 58 V74 H6 V58 A8 8 0 0 0 6 42 Z" fill="${a}"/><path d="M66 26 V74" stroke="${c}" stroke-width="4" stroke-dasharray="6 5"/><path d="M18 40 H54 M18 52 H44" stroke="${b}" stroke-width="6"/>`,
    arrow: (a, b, c) => `<path d="M50 4 L92 46 H68 V94 H32 V46 H8 Z" fill="${a}"/>`,
    check: (a, b, c) => `<circle cx="50" cy="50" r="44" fill="${a}"/><path d="M28 52 L44 68 L74 34" fill="none" stroke="${c}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`,
    eye: (a, b, c) => `<path d="M4 50 C24 16 76 16 96 50 C76 84 24 84 4 50 Z" fill="${c}"/><path d="M4 50 C24 16 76 16 96 50 C76 84 24 84 4 50 Z" fill="none" stroke="${b}" stroke-width="5"/><circle cx="50" cy="50" r="19" fill="${a}"/><circle cx="50" cy="50" r="8" fill="${b}"/>`,
    hand: (a, b, c) => `<rect x="8" y="46" width="18" height="44" fill="${b}"/><path d="M30 48 L46 12 C58 12 60 24 56 40 H84 C92 40 92 52 86 54 C92 58 90 68 84 68 C88 74 86 82 78 82 H30 Z" fill="${a}"/>`
  };
  const icon = (id, name, cx, cy, w, cols) => `<div class="rk-it" id="${id}" style="left:${cx}px; top:${cy}px; width:${w}px;"><svg class="rk-cut" viewBox="-6 -6 112 112" width="${w}" height="${w}">${ICONS[name](...cols)}</svg></div>`;
  const blob = (id, cx, cy, w, h, color, rot) => `<div class="rk-shape" id="${id}" style="left:${cx - w / 2}px; top:${cy - h / 2}px; width:${w}px; height:${h}px; background:${color}; clip-path:${tornPath(w, h, 14, 26)}; rotate:${rot}deg;"></div>`;
  const burst = (id, cx, cy, r, color) => `<div class="rk-shape" id="${id}" style="left:${cx - r}px; top:${cy - r}px; width:${2 * r}px; height:${2 * r}px; border-radius:50%; background:repeating-conic-gradient(${color} 0 15deg, transparent 15deg 30deg);"></div>`;
  const LAYOUTS = ['collage', 'title', 'stat', 'list', 'chart', 'versus'];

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
      /* 1.2.0: v is the shot's own number (from its id), so its look does not change when frames are added, removed or moved */
      const v = Number.isFinite(shot.n) ? shot.n : i;
      seed = ((film.seed || 29) * 7919 + v * 97 + 1) % 2147483646 + 1; // each shot lays out the same way whatever the others do
      const id = 's' + i, imgs = (shot.images || []).filter(x => x && x.src), heroImg = imgs.find(x => x.role === 'hero') || imgs[0], props = imgs.filter(x => x !== heroImg).slice(0, 3);
      const paper = shot.paper || (look === 'doc' ? DOC.paper : PAL.paper), accent = shot.accent || [PAL.red, PAL.blue, PAL.yellow][v % 3];
      const other = [PAL.red, PAL.blue, PAL.yellow].filter(c => c.toLowerCase() !== String(accent).toLowerCase());
      const word = String(shot.word || '').toUpperCase().slice(0, 14);
      const icName = !heroImg && ICONS[shot.icon] ? shot.icon : null, hero = heroImg || (icName ? { icon: icName } : null);
      const items = (Array.isArray(shot.items) ? shot.items : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 4);
      let layout = LAYOUTS.includes(shot.layout) ? shot.layout : hero ? 'collage' : 'title';
      if (layout === 'list' && items.length < 2) layout = hero ? 'collage' : 'title';
      if (layout === 'versus' && items.length < 2) layout = hero ? 'collage' : 'title';
      if (layout === 'stat' && !shot.stat) layout = hero ? 'collage' : 'title';
      if (layout === 'collage' && !hero) layout = 'title';
      const flip = shot.flip != null ? !!shot.flip : (layout === 'collage' || layout === 'stat') && v % 3 === 2; // every third frame puts the words first
      // where the picture and the words go
      const vis = F.wide
        ? { cx: Math.round(safe.x0 + sw * (flip ? 0.72 : 0.28)), cy: Math.round(safe.y0 + sh * 0.48), w: Math.round(sw * 0.5), h: Math.round(sh * 0.8) }
        : { cx: Math.round(cxs), cy: Math.round(safe.y0 + sh * (flip ? 0.64 : F.portrait ? 0.34 : 0.36)), w: sw, h: Math.round(sh * (F.portrait ? 0.56 : 0.5)) };
      const txt = F.wide
        ? { cx: Math.round(safe.x0 + sw * (flip ? 0.26 : 0.74)), y: Math.round(safe.y0 + sh * 0.3), w: Math.round(sw * 0.46) }
        : { cx: Math.round(cxs), y: Math.round(safe.y0 + sh * (flip ? 0.05 : 0.66)), w: Math.round(sw * 0.9) };
      let html = '';
      // ground and texture
      html += look === 'doc' ? `<div class="rk-ground" style="background:${paper};"></div>` : ground(id + 'g', paper, W, H);
      const nx = rnd() > 0.5 ? safe.x0 - 30 : W - safe.x0 - Math.round(W * 0.32);
      html += news(id + 'n1', nx, Math.round(H * (rnd() > 0.5 ? 0.06 : 0.78)), Math.round(W * 0.34), Math.round(H * 0.12), Math.round((rnd() - 0.5) * 14));
      html += grid(id + 'gd', Math.round(v % 2 ? safe.x0 + W * 0.02 : W - safe.x0 - W * 0.34), Math.round(safe.y0 + sh * (v % 3 === 1 ? 0.5 : 0.05)), Math.round(W * 0.3), Math.round(H * (F.portrait ? 0.16 : 0.3)));
      const r = Math.round(Math.min(vis.w, vis.h) * 0.48), heroW = Math.round(r * 1.86);
      const b = { shot, i, v, id, hero, props, word, layout, items, n: 0, bars: 0 };
      const solo = layout === 'title';

      if (layout === 'collage') {
        // one big paper shape behind the main picture; the shape changes from frame to frame
        const kind = shot.shape || ['circle', 'half', 'blob', 'burst', 'circle', 'blob'][v % 6];
        html += kind === 'half' ? half(id + 'c', vis.cx, vis.cy + r * 0.55, Math.round(r * 1.25), accent)
          : kind === 'blob' ? blob(id + 'c', vis.cx, vis.cy, Math.round(r * 2.05), Math.round(r * 1.75), accent, Math.round((rnd() - 0.5) * 10))
          : kind === 'burst' ? circle(id + 'c2', vis.cx, vis.cy, Math.round(r * 0.8), accent) + burst(id + 'c', vis.cx, vis.cy, Math.round(r * 1.12), accent)
          : circle(id + 'c', vis.cx, vis.cy, r, accent);
        if (hero.icon) html += icon(id + 'h', hero.icon, vis.cx, vis.cy, Math.round(heroW * 0.8), [other[0], PAL.ink, PAL.cream]);
        else html += hero.kind === 'photo' ? photo(id + 'h', hero.src, vis.cx, vis.cy, Math.round(heroW * 0.8), Math.round((rnd() - 0.5) * 8)) : sticker(id + 'h', hero.src, vis.cx, vis.cy, heroW);
      } else if (layout === 'stat') {
        // a big number on a cream card, with its picture tucked behind a corner
        const st = String(shot.stat).slice(0, 10), fs = Math.min(Math.round(vis.h * 0.42), Math.round(vis.w * 0.86 / Math.max(2.2, st.length * 0.62)));
        html += blob(id + 'c', vis.cx, vis.cy, Math.round(Math.min(vis.w * 0.98, fs * Math.max(2.6, st.length * 0.7))), Math.round(fs * 1.9), accent, v % 2 ? 4 : -4);
        if (hero) html += hero.icon ? icon(id + 'h', hero.icon, Math.round(vis.cx + vis.w * (F.wide ? 0.32 : 0.3)), Math.round(vis.cy - fs * 0.95), Math.round(r * 0.72), [other[0], PAL.ink, PAL.cream]) : sticker(id + 'h', hero.src, Math.round(vis.cx + vis.w * 0.3), Math.round(vis.cy - fs * 0.95), Math.round(r * 0.8));
        html += `<div class="rk-card" id="${id}st" style="left:${vis.cx}px; top:${vis.cy}px; font-size:${fs}px; translate:-50% -50%; clip-path:none;">${esc(st)}${shot.headline ? `<small>${esc(shot.headline)}</small>` : ''}</div>`;
      } else if (layout === 'list') {
        // paper tags, one per item, stepping down the frame
        const fs = Math.round(Math.min(W, H) * (F.wide ? 0.042 : 0.05)), gap = Math.round(fs * 2.35), top = Math.round(vis.cy - (items.length - 1) * gap / 2 - fs * 0.8), x0 = Math.round(vis.cx - vis.w * (F.wide ? 0.44 : 0.36));
        if (hero) html += circle(id + 'c', Math.round(vis.cx + vis.w * 0.3), Math.round(vis.cy - vis.h * 0.3), Math.round(r * 0.46), accent) + (hero.icon ? icon(id + 'h', hero.icon, Math.round(vis.cx + vis.w * 0.3), Math.round(vis.cy - vis.h * 0.3), Math.round(r * 0.7), [other[0], PAL.ink, PAL.cream]) : sticker(id + 'h', hero.src, Math.round(vis.cx + vis.w * 0.3), Math.round(vis.cy - vis.h * 0.3), Math.round(r * 0.8)));
        items.forEach((it, k) => { html += `<div class="rk-item" id="${id}i${k}" style="left:${x0 + k * Math.round(fs * 0.7)}px; top:${top + k * gap}px; font-size:${fs}px; rotate:${(k % 2 ? 1.6 : -1.8)}deg; max-width:${Math.round(vis.w * 0.8)}px;"><b style="background:${[accent, other[0], other[1], PAL.ink][k % 4]}">${k + 1}</b><span>${esc(it.slice(0, 34))}</span></div>`; });
        b.n = items.length;
      } else if (layout === 'chart') {
        // paper bars climbing to the right, with a marker line over them
        const vals = (Array.isArray(shot.values) ? shot.values.map(Number).filter(v => v > 0).slice(0, 6) : []); const bars = vals.length >= 2 ? vals : [0.32, 0.46, 0.4, 0.66, 0.82, 1];
        const max = Math.max(...bars), cw = Math.round(Math.min(vis.w * 0.86, vis.h * 1.25)), ch = Math.round(vis.h * 0.74), bw = Math.round(cw / bars.length * 0.68), x0 = Math.round(vis.cx - cw / 2), base = Math.round(vis.cy + ch / 2);
        html += `<div class="rk-shape" id="${id}c" style="left:${x0 - 20}px; top:${base}px; width:${cw + 40}px; height:10px; background:${PAL.ink};"></div>`;
        bars.forEach((v, k) => { const h = Math.max(24, Math.round(ch * v / max)); html += `<div class="rk-bar" id="${id}b${k}" style="left:${x0 + Math.round(k * cw / bars.length + (cw / bars.length - bw) / 2)}px; top:${base - h}px; width:${bw}px; height:${h}px; background:${k === bars.length - 1 ? accent : [PAL.cream, PAL.ink, other[0]][k % 3]}; clip-path:${tornPath(bw, h, 5, 16)};"></div>`; });
        if (hero) html += hero.icon ? icon(id + 'h', hero.icon, Math.round(x0 + cw * 0.2), Math.round(base - ch * 0.86), Math.round(r * 0.62), [other[0], PAL.ink, PAL.cream]) : sticker(id + 'h', hero.src, Math.round(x0 + cw * 0.2), Math.round(base - ch * 0.86), Math.round(r * 0.7));
        b.bars = bars.length;
      } else if (layout === 'versus') {
        // two paper circles side by side with a round "VS" between them
        const rr = Math.round(Math.min(vis.w * 0.24, vis.h * 0.3)), dx = Math.round(vis.w * 0.26), fs = Math.round(Math.min(W, H) * 0.036);
        [0, 1].forEach(k => { const cx = vis.cx + (k ? dx : -dx), nm = (Array.isArray(shot.icons) ? shot.icons : [])[k]; html += circle(id + 'v' + k, cx, vis.cy, rr, k ? other[0] : accent) + (ICONS[nm] ? icon(id + 'vi' + k, nm, cx, vis.cy, Math.round(rr * 1.25), [PAL.cream, PAL.ink, k ? accent : other[0]]) : '') + `<div class="rk-item" id="${id}i${k}" style="left:${cx}px; top:${vis.cy + rr + 18}px; font-size:${fs}px; translate:-50% 0; rotate:${k ? 2 : -2}deg; padding-left:0.6em;"><span>${esc(items[k].slice(0, 22))}</span></div>`; });
        html += `<div class="rk-vs" id="${id}vs" style="left:${vis.cx - rr * 0.42}px; top:${vis.cy - rr * 0.42}px; width:${Math.round(rr * 0.84)}px; height:${Math.round(rr * 0.84)}px; font-size:${Math.round(rr * 0.36)}px;">VS</div>`;
        b.n = 2;
      } else if (hero) {
        // a title frame can still carry a small picture above the word
        html += hero.icon ? icon(id + 'h', hero.icon, vis.cx, Math.round(safe.y0 + sh * (F.wide ? 0.2 : 0.2)), Math.round(r * 0.8), [accent, PAL.ink, PAL.cream]) : sticker(id + 'h', hero.src, vis.cx, Math.round(safe.y0 + sh * 0.2), Math.round(r * 0.9));
      }
      // smaller pictures around the edge
      const propSpots = F.wide
        ? [[safe.x0 + sw * 0.08, safe.y0 + sh * 0.82], [safe.x0 + sw * 0.6, safe.y0 + sh * 0.12], [safe.x1 - sw * 0.08, safe.y0 + sh * 0.85]]
        : [[safe.x0 + sw * 0.14, safe.y0 + sh * 0.74], [safe.x1 - sw * 0.14, safe.y0 + sh * 0.08], [safe.x1 - sw * 0.12, safe.y0 + sh * 0.62]];
      props.forEach((p, k) => { const [x, y] = propSpots[k]; const w = Math.round(Math.min(W, H) * 0.27); html += p.kind === 'photo' ? photo(id + 'p' + k, p.src, x, y, Math.round(w * 0.9), Math.round((rnd() - 0.5) * 12)) : sticker(id + 'p' + k, p.src, Math.round(x), Math.round(y), w); });
      // doodles
      const dcol = [PAL.ink, PAL.cream, PAL.red];
      for (let k = 0; k < 3; k++) html += doodle(id + 'k' + k, Math.round(safe.x0 + rnd() * (sw - 60)), Math.round(safe.y0 + rnd() * sh * 0.8), 44 + Math.round(rnd() * 22), ['spark', 'bolt', 'ring'][(k + i) % 3], dcol[k]);
      // the word: ransom letters (Engraving) or a big paper title (Documentary)
      const wordPos = solo ? [Math.round(cxs), Math.round(safe.y0 + sh * (hero ? (F.wide ? 0.42 : 0.4) : F.wide ? 0.3 : 0.36))] : [txt.cx, txt.y];
      const maxSize = Math.round(Math.min(W, H) * (solo ? (F.wide ? 0.2 : 0.17) : F.wide ? 0.11 : 0.13));
      const size = word ? Math.min(maxSize, Math.round((solo ? sw * 0.88 : txt.w) / Math.max(3, word.length * 0.74))) : 0;
      if (word) html += look === 'doc' ? `<div class="t3d" id="${id}w" style="left:${wordPos[0]}px; top:${wordPos[1]}px; font-size:${size}px; translate:-50% 0;">${esc(word)}</div>` : ransom(id + 'w', word, wordPos[0], wordPos[1], size);
      // a supporting line under the word (the number card carries its own)
      const subY = wordPos[1] + Math.round(size * 1.35) + 10;
      if (shot.headline && layout !== 'stat') html += look === 'doc'
        ? `<div class="tag y" id="${id}t" style="left:${wordPos[0]}px; top:${subY}px; font-size:${Math.round(Math.min(W, H) * 0.03)}px; translate:-50% 0;">${esc(shot.headline)}</div>`
        : `<div class="sub" id="${id}t" style="left:${wordPos[0]}px; top:${subY}px; font-size:${Math.round(Math.min(W, H) * 0.04)}px; translate:-50% 0; max-width:${Math.round(solo ? sw * 0.8 : txt.w)}px; white-space:${F.wide ? 'normal' : 'nowrap'}; text-align:center;">${esc(shot.headline)}</div>`;
      // colour strips along the bottom of the safe area
      if (!flip && !F.wide && (solo || v % 2 === 0) && layout !== 'chart') for (let k = 0; k < 2; k++) html += strip(id + 'o' + k, Math.round(safe.x0 + sw * 0.05), Math.round(safe.y1 - sh * 0.05 + k * 44), Math.round(sw * 0.9), 38, k ? '#E8742E' : PAL.red, (k ? 2 : -3));
      const sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.id = id; sheet.innerHTML = html; root.append(sheet);
      b.size = size; b.maxW = solo ? sw * 0.92 : txt.w; builders.push(b);
    });

    // captions sit above every sheet
    if (film.captions) {
      const capSize = Math.round(Math.min(W, H) * (F.portrait ? 0.05 : 0.042)), capY = F.portrait ? safe.y1 + 40 : Math.round(H * 0.86);
      /* 1.2.0: captions are split per shot and end with their shot, so a shot's picture never depends on its
         neighbours' words (a changed line redraws only its own shot) */
      let n = 0;
      film.shots.forEach(shot => captionChunks(shot.words || []).forEach((c, k, all) => {
        const el = document.createElement('div'); el.className = 'cap'; el.id = 'cap' + n++; el.textContent = c.map(w => w.text).join(' ');
        el.style.top = capY + 'px'; el.style.fontSize = capSize + 'px'; document.body.append(el);
        const end = Math.min(shot.end, all[k + 1] ? all[k + 1][0].start : c.at(-1).end + 0.4);
        tl.set(el, { opacity: 1 }, Math.max(shot.start, c[0].start)).set(el, { opacity: 0 }, end);
      }));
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
      const { shot, i, v, id } = b, a = shot.start, end = shot.end, beat = Math.max(a + 0.35, Math.min(end - 0.6, shot.wordAt != null ? shot.wordAt : a + (end - a) * 0.4));
      /* 1.2.0, timing rule: a frame is never empty. The picture lands right after the cut and the word no later than
         0.55 s in; when the word is spoken later than that, it is hit again on the spoken beat instead of waiting for it. */
      const t1 = i ? a + 0.2 : a + 0.1, wordIn = Math.min(beat - 0.05, t1 + 0.35), late = beat - wordIn > 0.6;
      const punch = (el, at, by = 1.12) => { if (el) { tl.fromTo(el, { scale: 1 }, { scale: by, duration: 0.09, ease: 'power2.out' }, at); tl.fromTo(el, { scale: by }, { scale: 1, duration: 0.24, ease: sm('back.out(2)', 0.24) }, at + 0.09); } };
      /* 1.2.0: the next sheet finishes sliding in exactly on the cut and the sheet under it is hidden there, so a shot's
         file holds nothing of the shot before it; the shot before shows only this sheet's paper while it slides in */
      if (i > 0) { sheetIn($(id), a - 0.45, v % 2 ? 'y' : 'x'); cue(a - 0.45, 'whoosh', 0.5); tl.set($('s' + (i - 1)), { opacity: 0 }, a); }
      tl.fromTo($(id), { scale: 1 }, { scale: 1.05, transformOrigin: '50% 47%', duration: Math.max(0.5, end - a), ease: 'none' }, a);
      ['n1', 'gd'].forEach(s => tl.set($(id + s), { opacity: 1 }, Math.max(0, a - 0.45)));
      if ($(id + 'c')) { shapeIn($(id + 'c'), a + 0.02); cue(a + 0.02, 'paper-flick', 0.45); }
      // number card, list tags, chart bars, the two sides of a comparison
      if ($(id + 'c2')) shapeIn($(id + 'c2'), a + 0.02);
      if ($(id + 'st')) { const t = Math.min(Math.max(a + 0.4, beat - 0.5), t1 + 0.3); slam($(id + 'st'), t, v % 2 ? 3 : -3); cue(t, 'paper-tap', 0.8); if (beat - t > 0.8) { punch($(id + 'st'), beat, 1.08); cue(beat, 'pop', 0.45); } }
      if (b.layout === 'list' || b.layout === 'versus') for (let k = 0; k < b.n; k++) {
        // each tag lands when its first word is spoken, or evenly through the frame
        const first = String(b.items[k]).split(/\s+/)[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), hit = (shot.words || []).find(w => first && String(w.text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === first);
        const even = a + 0.45 + k * Math.max(0.3, (end - a - 1.2) / Math.max(1, b.n)), t0 = Math.min(end - 0.4, hit && hit.start > a + 0.2 ? hit.start - 0.05 : even), t = k ? t0 : Math.min(t0, t1 + 0.3); /* the first tag never waits */
        if (b.layout === 'versus') { shapeIn($(id + 'v' + k), t, 0.35); if ($(id + 'vi' + k)) enter($(id + 'vi' + k), t + 0.1, { y: -400, rotation: k ? 12 : -12 }, 0.4); pop($(id + 'i' + k), t + 0.3, 0, 0); }
        else enter($(id + 'i' + k), t, { x: (k % 2 ? 1 : -1) * 700, rotation: k % 2 ? 6 : -6 }, 0.36, 'back.out(1.2)');
        cue(t + 0.05, k % 2 ? 'paper-slide' : 'paper-tap', 0.55);
      }
      if ($(id + 'vs')) { pop($(id + 'vs'), Math.min(end - 0.5, a + 0.9), -20, 0); cue(Math.min(end - 0.5, a + 0.9), 'pop', 0.6); }
      for (let k = 0; k < b.bars; k++) { const t = Math.min(end - 0.5, a + 0.4 + k * Math.min(0.28, (end - a - 1.2) / b.bars)); tl.fromTo($(id + 'b' + k), { opacity: 1, scaleY: 0, transformOrigin: '50% 100%' }, { opacity: 1, scaleY: 1, duration: 0.34, ease: sm('back.out(1.5)', 0.34) }, t); cue(t, k === b.bars - 1 ? 'paper-tap' : 'paper-flick', k === b.bars - 1 ? 0.7 : 0.4); }
      if (b.hero && $(id + 'h')) { const ph = $(id + 'h').classList.contains('photo'); ph ? slam($(id + 'h'), a + 0.15, +$(id + 'h').dataset.rot || 0) : enter($(id + 'h'), a + 0.12, { y: -Math.round(document.body.clientHeight * 0.45), rotation: -10 }, 0.55); cue(a + 0.15, ph ? 'paper-tap' : 'paper-slide', 0.6); }
      if (b.hero && $(id + 'h') && !$(id + 'h').classList.contains('photo') && end - a > 3.6) { const t = a + (end - a) * 0.62, h = $(id + 'h'); tl.fromTo(h, { rotation: 0 }, { rotation: v % 2 ? 5 : -5, duration: 0.16, ease: 'power2.out' }, t); tl.fromTo(h, { rotation: v % 2 ? 5 : -5 }, { rotation: 0, duration: 0.4, ease: sm('back.out(2.2)', 0.4) }, t + 0.16); cue(t, 'paper-flick', 0.3); }
      b.props.forEach((p, k) => { const el = $(id + 'p' + k), t = a + 0.5 + k * 0.45 + (end - a > 4 ? 0.4 : 0); if (t > end - 0.3) return; el.classList.contains('photo') ? slam(el, t, +el.dataset.rot || 0) : enter(el, t, { x: (k % 2 ? 1 : -1) * 600, rotation: k % 2 ? 14 : -14 }, 0.45); cue(t + 0.05, 'paper-slide', 0.45); });
      for (let k = 0; k < 3; k++) { const t = a + 0.3 + k * Math.max(0.35, (end - a - 0.6) / 3.2); if (t < end - 0.2) pop($(id + 'k' + k), t, k % 2 ? 15 : -15); }
      if (b.word) { if ($(id + 'w').classList.contains('t3d')) slam($(id + 'w'), wordIn, -2); else ransomIn($(id + 'w'), wordIn, Math.min(0.06, 0.4 / Math.max(1, b.word.length))); cue(wordIn + 0.05, 'paper-tap', 0.7); if (late) { punch($(id + 'w'), beat); cue(beat, 'pop', 0.5); } }
      if (shot.headline) { const t = Math.min(end - 0.9, (late ? wordIn : beat) + 0.45); pop($(id + 't'), Math.max(a + 0.3, t), -2); cue(Math.max(a + 0.3, t), 'paper-flick', 0.4); }
      for (let k = 0; k < 2; k++) { const el = $(id + 'o' + k); if (el) { const t = Math.min(end - 0.5, a + 0.9 + k * 0.15); tl.fromTo(el, { opacity: 1, scaleX: 0, transformOrigin: '0% 50%' }, { opacity: 1, scaleX: 1, duration: 0.4, ease: sm('power3.out', 0.4) }, t); if (!k) cue(t, 'marker', 0.35); } }
    }
    // check that words and pictures stay inside the frame
    for (const b of builders) {
      const w = $(b.id + 'w'); if (!w) continue;
      const max = b.maxW || (safe.x1 - safe.x0);
      if (w.scrollWidth > max) { const s = Math.max(0.4, max / w.scrollWidth); w.style.fontSize = Math.floor(b.size * s) + 'px'; }
    }
    const duration = film.shots.length ? film.shots[film.shots.length - 1].end : 0;
    window.__vvBoil = look === 'doc' ? '.rk-cut' : '.rk-cut, .rk-l'; // pieces centred with CSS translate are left still
    seek(0);
    return { duration, cues: cues.sort((x, y) => x[0] - y[0]), warnings, size: [W, H] };
  }
  function seek(t) { if (!tl) return; tl.seek(t); M.boil(window.__vvBoil, t, document.getElementById('grain')); }
  window.VVStyle = { load, seek, frame, icons: Object.keys(ICONS), layouts: LAYOUTS };
})();
