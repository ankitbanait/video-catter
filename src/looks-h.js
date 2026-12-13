/* Round 4, Phase H (10.2): filters, LUT import, green screen and flip for any clip or video layer.
   Each look is one SVG filter (a colour matrix, then a curve per channel, then an optional colour key). The preview and the
   export draw the same page, so what you see is what is exported. A 3D LUT (.cube) is fitted to that matrix-and-curves
   form, which keeps it fast and works everywhere; the fit is checked and its error is shown, so an odd LUT says so. */
(() => {
  const I = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
  const LIN = [0, 0.25, 0.5, 0.75, 1];
  const LUMA = [0.2126, 0.7152, 0.0722];

  // A look from plain controls: saturation, contrast, brightness, warmth, tint, faded blacks, and optional curves.
  function fromParams(p) {
    const s = p.sat ?? 1, c = p.contrast ?? 1, b = p.bright ?? 1, w = p.warm || 0, t = p.tint || 0;
    const m = [];
    for (let r = 0; r < 3; r++) {
      const row = [0, 0, 0];
      for (let k = 0; k < 3; k++) row[k] = (1 - s) * LUMA[k] + (r === k ? s : 0);
      const off = (1 - c) * 0.5 + (r === 0 ? w : r === 2 ? -w : 0) + (r === 1 ? -t : t / 2);
      m.push(...row.map(v => v * c * b), 0, off);
    }
    m.push(0, 0, 0, 1, 0);
    const f = p.fade || 0, curve = arr => (arr || LIN).map(v => f + (1 - f) * v);
    return { matrix: m, tables: { r: curve(p.r), g: curve(p.g), b: curve(p.b) } };
  }
  const PRESETS = [
    ['none', 'None', {}],
    ['vivid', 'Vivid', { sat: 1.35, contrast: 1.1 }],
    ['fresh', 'Fresh', { sat: 1.15, bright: 1.04, warm: -0.015 }],
    ['warm', 'Warm', { sat: 1.05, warm: 0.06 }],
    ['cool', 'Cool', { sat: 1.0, warm: -0.06 }],
    ['sunset', 'Sunset', { sat: 1.1, warm: 0.1, tint: 0.03 }],
    ['teal', 'Teal & orange', { sat: 1.15, r: [0, 0.2, 0.52, 0.8, 1], g: [0, 0.24, 0.5, 0.75, 0.98], b: [0.06, 0.3, 0.5, 0.7, 0.92] }],
    ['cinematic', 'Cinematic', { contrast: 1.12, sat: 0.9, b: [0.05, 0.28, 0.5, 0.72, 0.95] }],
    ['film', 'Film', { contrast: 1.08, sat: 0.9, fade: 0.05, g: [0, 0.26, 0.51, 0.75, 0.98] }],
    ['matte', 'Matte', { contrast: 0.9, sat: 0.9, fade: 0.08 }],
    ['pastel', 'Pastel', { sat: 0.75, bright: 1.05, fade: 0.12 }],
    ['vintage', 'Vintage', { sat: 0.7, warm: 0.05, fade: 0.1, b: [0.08, 0.3, 0.5, 0.7, 0.9] }],
    ['moody', 'Moody', { bright: 0.92, sat: 0.8, contrast: 1.1, b: [0.06, 0.28, 0.5, 0.74, 1] }],
    ['bw', 'Black & white', { sat: 0, contrast: 1.1 }],
    ['noir', 'Noir', { sat: 0, contrast: 1.45, bright: 0.95 }],
  ].map(([id, name, p]) => ({ id, name, ...fromParams(p) }));

  // Mixes a look with "no change" by strength (0 to 100).
  function mix(look, strength) {
    const k = Math.max(0, Math.min(1, (strength ?? 100) / 100)), lerp = (a, b) => a + (b - a) * k;
    const table = arr => (arr?.length ? arr : LIN).map((v, i, all) => lerp(i / (all.length - 1), v));
    return { matrix: look.matrix.map((v, i) => lerp(I[i], v)), tables: { r: table(look.tables.r), g: table(look.tables.g), b: table(look.tables.b) } };
  }

  // ----- .cube LUTs -----
  function parseCube(text) {
    let size = 0, one = 0, min = [0, 0, 0], max = [1, 1, 1], title = '';
    const rows = [];
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim(); if (!line || line[0] === '#') continue;
      const [key, ...rest] = line.split(/\s+/);
      if (key === 'TITLE') title = line.slice(6).replace(/^"|"$/g, '');
      else if (key === 'LUT_3D_SIZE') size = +rest[0];
      else if (key === 'LUT_1D_SIZE') one = +rest[0];
      else if (key === 'DOMAIN_MIN') min = rest.map(Number);
      else if (key === 'DOMAIN_MAX') max = rest.map(Number);
      else if (/^[-+.\d]/.test(key)) { const v = [key, ...rest].slice(0, 3).map(Number); if (v.every(Number.isFinite)) rows.push(v); }
    }
    if (size && rows.length !== size ** 3) throw Error('This LUT says it has ' + size ** 3 + ' entries but has ' + rows.length + '.');
    if (one && rows.length !== one) throw Error('This LUT says it has ' + one + ' entries but has ' + rows.length + '.');
    if (!size && !one) throw Error('This file is not a .cube LUT (no LUT_3D_SIZE or LUT_1D_SIZE line).');
    const norm = v => v.map((x, i) => (x - min[i]) / ((max[i] - min[i]) || 1));
    return { title, size, one, rows: rows.map(norm) };
  }
  const at3 = (lut, r, g, b) => { // trilinear lookup, inputs 0..1
    const n = lut.size - 1, P = [r, g, b].map(v => Math.max(0, Math.min(n, v * n))), i0 = P.map(Math.floor), i1 = i0.map(v => Math.min(n, v + 1)), f = P.map((v, k) => v - i0[k]);
    const get = (x, y, z) => lut.rows[x + y * lut.size + z * lut.size * lut.size];
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let v = 0;
      for (const [x, wx] of [[i0[0], 1 - f[0]], [i1[0], f[0]]]) for (const [y, wy] of [[i0[1], 1 - f[1]], [i1[1], f[1]]]) for (const [z, wz] of [[i0[2], 1 - f[2]], [i1[2], f[2]]]) v += get(x, y, z)[c] * wx * wy * wz;
      out[c] = v;
    }
    return out;
  };
  function solve4(A, y) { // least squares via normal equations, 4 unknowns
    const n = 4, M = Array.from({ length: n }, () => Array(n + 1).fill(0));
    for (let s = 0; s < A.length; s++) for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += A[s][i] * A[s][j]; M[i][n] += A[s][i] * y[s]; }
    for (let i = 0; i < n; i++) M[i][i] += 1e-9;
    for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; for (let r = 0; r < n; r++) if (r !== i) { const k = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c]; } }
    return M.map((row, i) => row[n] / row[i]);
  }
  // Fits a LUT to matrix + curves and reports the average error (0..255 steps) over a grid of colours.
  function fitLut(text, name) {
    const lut = parseCube(text);
    const TN = 17, grid = [], apply = (look, rgb) => { const m = look.matrix, v = [0, 1, 2].map(r => m[r * 5] * rgb[0] + m[r * 5 + 1] * rgb[1] + m[r * 5 + 2] * rgb[2] + m[r * 5 + 4]); return v.map((x, c) => table(look.tables['rgb'[c]], x)); };
    if (lut.one) {
      const tbl = c => Array.from({ length: TN }, (_, i) => { const x = i / (TN - 1) * (lut.one - 1), a = Math.floor(x), b = Math.min(lut.one - 1, a + 1); return lut.rows[a][c] + (lut.rows[b][c] - lut.rows[a][c]) * (x - a); });
      return { name: name || lut.title || 'LUT', matrix: I.slice(), tables: { r: tbl(0), g: tbl(1), b: tbl(2) }, error: 0 };
    }
    const S = 9; for (let x = 0; x < S; x++) for (let y = 0; y < S; y++) for (let z = 0; z < S; z++) grid.push([x / (S - 1), y / (S - 1), z / (S - 1)]);
    const want = grid.map(p => at3(lut, ...p)), A = grid.map(p => [...p, 1]);
    const m = [];
    for (let c = 0; c < 3; c++) { const k = solve4(A, want.map(w => w[c])); m.push(k[0], k[1], k[2], 0, k[3]); }
    m.push(0, 0, 0, 1, 0);
    // Curves: along the grey line, map what the matrix gives to what the LUT gives.
    const tables = {};
    for (let c = 0; c < 3; c++) {
      const pairs = Array.from({ length: 33 }, (_, i) => { const g = i / 32, mid = m[c * 5] * g + m[c * 5 + 1] * g + m[c * 5 + 2] * g + m[c * 5 + 4]; return [mid, at3(lut, g, g, g)[c]]; }).sort((a, b) => a[0] - b[0]);
      tables['rgb'[c]] = Array.from({ length: TN }, (_, i) => { const x = i / (TN - 1); if (x <= pairs[0][0]) return clamp(pairs[0][1] + (x - pairs[0][0])); if (x >= pairs.at(-1)[0]) return clamp(pairs.at(-1)[1] + (x - pairs.at(-1)[0])); const j = pairs.findIndex(p => p[0] >= x), a = pairs[j - 1], b = pairs[j]; return clamp(a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1)); });
    }
    const look = { name: name || lut.title || 'LUT', matrix: m, tables };
    let err = 0; for (let i = 0; i < grid.length; i++) { const got = apply(look, grid[i]); err += Math.abs(got[0] - want[i][0]) + Math.abs(got[1] - want[i][1]) + Math.abs(got[2] - want[i][2]); }
    look.error = +(err / grid.length / 3 * 255).toFixed(1);
    return look;
  }
  const clamp = v => Math.max(0, Math.min(1, v));
  function table(arr, x) { const n = arr.length - 1, p = clamp(x) * n, i = Math.min(n - 1, Math.floor(p)); return arr[i] + (arr[i + 1] - arr[i]) * (p - i); }

  // ----- SVG filters -----
  let svg = null;
  function host() {
    if (svg && svg.isConnected) return svg;
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    svg.id = 'looks-h-defs'; document.body.append(svg); return svg;
  }
  const lookOf = (item, state) => {
    const L = item?.look; if (!L) return null;
    const base = L.lut ? state?.lutsH?.[L.lut] : PRESETS.find(p => p.id === L.preset);
    if (!base || base.id === 'none') return null;
    return mix(base, L.strength);
  };
  // Returns 'url(#…)' for an item's look and colour key, or '' when it has neither.
  // 7 Dec 2026: `width` is the drawn width of the element in CSS pixels, so a cut-out's edge settings keep the same
  // proportions in the small preview and in the export.
  function filterFor(item, state, width) {
    const look = lookOf(item, state), key = item?.chroma && item.chroma.colour !== 'none' ? item.chroma : null;
    const edge = edgeOf(item, width);
    /* 0.20: finer colour (tint, highlights, shadows, vibrance, per colour saturation; engines/picture-v20.js) comes first */
    const P = globalThis.pictureV20, fine = P ? P.fineOf(item?.adjustments || (state?.clips?.some(c => c === item || (c.id && c.id === item?.id)) ? state.adjustments : null)) : null;
    if (!look && !key && !edge && !fine) return '';
    const sig = JSON.stringify([look, key, edge, fine]), id = 'lookH-' + String(item.id || 'x').replace(/[^\w-]/g, '');
    const root = host(); let f = root.querySelector('#' + id);
    if (f && f.dataset.sig === sig) return 'url(#' + id + ')';
    if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = id; root.append(f); }
    f.dataset.sig = sig; f.setAttribute('color-interpolation-filters', 'sRGB'); f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', '1'); f.setAttribute('height', '1');
    let html = fine ? P.svg(fine, id + '-f') : '';
    if (look) {
      html += '<feColorMatrix type="matrix" values="' + look.matrix.map(v => +v.toFixed(5)).join(' ') + '"/>';
      html += '<feComponentTransfer>' + ['r', 'g', 'b'].map(c => '<feFunc' + c.toUpperCase() + ' type="table" tableValues="' + look.tables[c].map(v => +clamp(v).toFixed(4)).join(' ') + '"/>').join('') + '</feComponentTransfer>';
    }
    if (key) {
      // 8 Dec 2026: the key now needs the key colour to be stronger than BOTH other channels (it used the average of the
      // two, so yellow went with green), and spill is only taken off where the key colour exceeds the other two (the old
      // mix tinted every colour: red turned orange). Per-pixel max and min come from feBlend lighten and darken.
      const s = 1.6 * (1.5 + (key.strength ?? 50) / 100 * 4), green = key.colour !== 'blue', n = v => +v.toFixed(4);
      const id3 = ['1 0 0 0 0', '0 1 0 0 0', '0 0 1 0 0'], keep = '0 0 0 1 0';
      // the key channel replaced by each of the other two; their lighter one is the most the key channel may keep
      const limA = green ? ['1 0 0 0 0', '1 0 0 0 0', '0 0 1 0 0'] : ['1 0 0 0 0', '0 1 0 0 0', '1 0 0 0 0'];
      const limB = green ? ['1 0 0 0 0', '0 0 1 0 0', '0 0 1 0 0'] : ['1 0 0 0 0', '0 1 0 0 0', '0 1 0 0 0'];
      // alpha = 1.3 - s * (key channel - other channel), once for each other channel
      const mA = green ? n(s) + ' ' + n(-s) + ' 0 0 1.3' : n(s) + ' 0 ' + n(-s) + ' 0 1.3';
      const mB = green ? '0 ' + n(-s) + ' ' + n(s) + ' 0 1.3' : '0 ' + n(s) + ' ' + n(-s) + ' 0 1.3';
      const cm = (rows, a, input, out) => '<feColorMatrix' + (input ? ' in="' + input + '"' : '') + ' type="matrix" values="' + [...rows, a].join(' ') + '" result="' + out + '"/>';
      html += cm(id3, keep, '', 'ks');
      html += cm(limA, keep, 'ks', 'kla') + cm(limB, keep, 'ks', 'klb') + '<feBlend in="kla" in2="klb" mode="lighten" result="kl"/><feBlend in="ks" in2="kl" mode="darken" result="kc"/>';
      // opaque where either test says "not the key colour": the two masks laid over each other
      html += cm(id3, mA, 'ks', 'kma') + cm(id3, mB, 'ks', 'kmb') + '<feComposite in="kma" in2="kmb" operator="over" result="km"/><feComposite in="kc" in2="km" operator="in"/>';
    }
    if (edge) {
      // Cut-out edge: shrink and soften the transparency, then an optional outline drawn behind the person.
      html += '<feOffset dx="0" dy="0" result="lk"/><feColorMatrix in="lk" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="al"/>';
      if (edge.shrink) html += '<feMorphology in="al" operator="erode" radius="' + edge.shrink + '" result="al"/>';
      if (edge.soften) html += '<feGaussianBlur in="al" stdDeviation="' + edge.soften + '" result="al"/>';
      html += '<feComposite in="lk" in2="al" operator="in" result="cut"/>';
      if (edge.outline) html += '<feMorphology in="cut" operator="dilate" radius="' + edge.outline + '" result="d"/><feFlood flood-color="' + edge.colour + '" result="fc"/><feComposite in="fc" in2="d" operator="in" result="ol"/><feMerge><feMergeNode in="ol"/><feMergeNode in="cut"/></feMerge>';
    }
    f.innerHTML = html;
    return 'url(#' + id + ')';
  }
  // Edge settings of a cut-out layer (0 to 100 each) in pixels for an element `width` pixels wide; null when all are off.
  function edgeOf(item, width) {
    const e = item?.edge; if (!e || !(width > 0)) return null;
    const v = x => Math.max(0, Math.min(100, Number(x) || 0)) / 100, px = x => +x.toFixed(2);
    const out = { shrink: px(v(e.shrink) * 0.012 * width), soften: px(v(e.soften) * 0.006 * width), outline: px(v(e.outline) * 0.025 * width),
      colour: /^#[0-9a-f]{6}$/i.test(e.colour || '') ? e.colour : '#ffffff' };
    return out.shrink || out.soften || out.outline ? out : null;
  }
  // Adds the look to an element's existing CSS filter (keeps Adjustments), and sets the flip with the separate `scale`
  // property so it combines with position, zoom and rotation instead of replacing them.
  function apply(el, item, state) {
    if (!el) return;
    const base = (el.style.filter || '').replace(/\s*url\(["']?#lookH-[^)]*\)/g, '').trim();
    const fx = filterFor(item, state, item?.edge ? Math.round(el.offsetWidth || 0) : 0);
    el.style.filter = [base && base !== 'none' ? base : '', fx].filter(Boolean).join(' ') || (base || '');
    const f = item?.flip || '';
    el.style.scale = f ? (f.includes('h') ? '-1' : '1') + ' ' + (f.includes('v') ? '-1' : '1') : '';
  }
  // A small swatch of a preset, drawn from a reference image with the same filter (for the filter picker).
  globalThis.looksH = { PRESETS, mix, parseCube, fitLut, filterFor, apply, fromParams };
})();
