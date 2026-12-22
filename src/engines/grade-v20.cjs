'use strict';
// 0.20 (wishlist, picture): colour numbers for grade_report, auto_balance and match_grade.
// Works on RGB frames as they export (8-bit, from the export window). White balance is read from near-grey pixels
// (a grey wall, a white shirt), so a frame full of one strong colour is not mistaken for a colour cast. Balance and
// match search the clip's own Adjustments through the exact colour function the export uses (colour-v155.cjs).
const COL = require('./colour-v155.cjs');
const BANDS = [['red', 345, 15], ['orange', 15, 45], ['yellow', 45, 70], ['green', 70, 165], ['aqua', 165, 200], ['blue', 200, 255], ['purple', 255, 290], ['magenta', 290, 345]];
const lin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const fLab = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
function lab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const fx = fLab(X), fy = fLab(Y), fz = fLab(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d > 1e-6) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return [(h + 360) % 360, mx > 0 ? d / mx : 0, mx];
}
const bandOf = h => (BANDS.find(([, a, b]) => a > b ? h >= a || h < b : h >= a && h < b) || BANDS[0])[0];
const r1 = v => Math.round(v * 10) / 10, pct = v => Math.round(v * 1000) / 10;

// Numbers of one frame. rgb: Buffer of w*h*3 bytes. faces: boxes 0-1 [x,y,w,h] from the top left.
function measure(rgb, w, h, faces = []) {
  const n = w * h; let sumY = 0, hi = 0, lo = 0, sat = 0, neon = 0, nN = 0, nA = 0, nB = 0, gA = 0, gB = 0; const bands = {}, pale = {}, Ys = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const R = rgb[i * 3], G = rgb[i * 3 + 1], B = rgb[i * 3 + 2], r = R / 255, g = G / 255, b = B / 255;
    const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b; sumY += Y; Ys[Math.round(Y * 255)]++;
    if (Math.max(R, G, B) >= 252) hi++; if (Math.max(R, G, B) <= 4) lo++;
    const [hh, s, v] = hsv(r, g, b); sat += s; if (s > 0.8 && v > 0.35) neon++;
    if ((i & 3) === 0) { // Lab on a quarter of the pixels (enough, and four times faster)
      const [L, A, Bb] = lab(r, g, b), c = Math.hypot(A, Bb); gA += A; gB += Bb;
      if (c < 15 && L > 22 && L < 96) { nN++; nA += A; nB += Bb; }
      if (c > 25 && L > 12) { const k = bandOf(hh); bands[k] = (bands[k] || 0) + 4; }
      else if (c > 8 && L > 25) { const k = bandOf(hh); pale[k] = (pale[k] || 0) + 4; }
    }
  }
  let acc = 0, med = 0; for (let i = 0; i < 256; i++) { acc += Ys[i]; if (acc >= n / 2) { med = i / 255; break; } }
  // skin: the middle of each face box (cheeks and nose), leaving out very dark and very bright pixels
  const skin = [];
  for (const f of faces) {
    const x0 = Math.floor((f[0] + f[2] * .25) * w), x1 = Math.ceil((f[0] + f[2] * .75) * w), y0 = Math.floor((f[1] + f[3] * .35) * h), y1 = Math.ceil((f[1] + f[3] * .8) * h);
    let sx = 0, sy = 0, ss = 0, sv = 0, k = 0;
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
      const i = (y * w + x) * 3, [hh, s, v] = hsv(rgb[i] / 255, rgb[i + 1] / 255, rgb[i + 2] / 255);
      if (v < 0.2 || v > 0.97 || s < 0.08) continue; const a = hh * Math.PI / 180; sx += Math.cos(a) * s; sy += Math.sin(a) * s; ss += s; sv += v; k++;
    }
    if (k > 30) skin.push({ hue: (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360, sat: ss / k, value: sv / k, n: k, box: f });
  }
  const q = n / 4;
  return { mean: sumY / n, median: med, hi: hi / n, lo: lo / n, sat: sat / n, neon: neon / n, neutral: nN / q, cast: nN ? [nA / nN, nB / nN] : null, overall: [gA / q, gB / q], bands: Object.fromEntries(Object.entries(bands).map(([k, v]) => [k, v / n])), pale: Object.fromEntries(Object.entries(pale).map(([k, v]) => [k, v / n])), skin };
}
function castWords([a, b]) {
  const parts = [];
  if (a < -2.5) parts.push('green'); else if (a > 2.5) parts.push('magenta');
  if (b > 3.5) parts.push('yellow'); else if (b < -3.5) parts.push('blue');
  const size = Math.hypot(a, b);
  return { direction: parts.length ? parts.join('-') : 'neutral', strength: size < 3 || !parts.length ? 'none' : size < 7 ? 'slight' : size < 14 ? 'clear' : 'strong', a: r1(a), b: r1(b) };
}
// Several frames of one clip into one report with a verdict.
function report(frames) {
  const avg = k => frames.reduce((s, f) => s + f[k], 0) / frames.length;
  const withCast = frames.filter(f => f.cast && f.neutral > 0.01), skins = frames.flatMap(f => f.skin);
  const cast = withCast.length ? [withCast.reduce((s, f) => s + f.cast[0], 0) / withCast.length, withCast.reduce((s, f) => s + f.cast[1], 0) / withCast.length] : null;
  const overall = [0, 1].map(i => frames.reduce((s, f) => s + f.overall[i], 0) / frames.length);
  const bands = {}; for (const f of frames) for (const [k, v] of Object.entries(f.bands)) bands[k] = (bands[k] || 0) + v / frames.length;
  const main = Object.entries(bands).filter(([, v]) => v >= 0.05).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ colour: k, share: pct(v) }));
  const wb = cast ? castWords(cast) : null, verdict = [];
  if (wb && wb.strength !== 'none') {
    // a strong or pale surface of the cast's colour that fills much of the frame (walls, floor) is the likely source
    const fam = wb.direction.split('-'), near = k => fam.includes(k) || (fam.includes('yellow') && k === 'orange') || (fam.includes('blue') && k === 'aqua') || (fam.includes('magenta') && k === 'red');
    const pale = {}; for (const f of frames) for (const [k, v] of Object.entries(f.pale || {})) pale[k] = (pale[k] || 0) + v / frames.length;
    const from = Object.keys({ ...bands, ...pale }).filter(near).map(k => ({ colour: k, share: pct((bands[k] || 0) + (pale[k] || 0)) })).sort((x, y) => y.share - x.share)[0];
    verdict.push(wb.strength + ' ' + wb.direction + ' cast' + (from && from.share >= 15 ? ', likely light from the ' + from.colour + ' surfaces (' + from.share + '% of the frame is ' + from.colour + ' or ' + from.colour + '-tinted)' : ''));
  } else if (!wb) verdict.push('few grey or white areas, so white balance is a guess from the whole frame (' + castWords(overall).direction + ')');
  else if (main[0] && main[0].share >= 25) verdict.push('white balance is neutral; ' + main[0].colour + ' fills ' + main[0].share + '% of the frame, which is the scene, not a cast');
  let skin = null;
  if (skins.length) {
    const sx = skins.reduce((s, k) => s + Math.cos(k.hue * Math.PI / 180) * k.n, 0), sy = skins.reduce((s, k) => s + Math.sin(k.hue * Math.PI / 180) * k.n, 0), N = skins.reduce((s, k) => s + k.n, 0);
    const hue = (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360, sat = skins.reduce((s, k) => s + k.sat * k.n, 0) / N;
    const where = hue >= 5 && hue <= 40 ? 'normal' : hue > 40 && hue <= 55 ? 'too yellow' : hue > 55 && hue < 180 ? 'too green' : 'too magenta';
    skin = { faces_seen: skins.length + ' in ' + frames.length + ' frames', hue: r1(hue), saturation: pct(sat), range: 'usual skin hue is 5 to 40 degrees', verdict: where };
    if (where !== 'normal') verdict.push('skin ' + where + ' (hue ' + r1(hue) + ' degrees)');
    if (sat > 0.62) verdict.push('skin oversaturated'); else if (sat < 0.15) verdict.push('skin washed out');
  }
  const mean = avg('mean'), hi = avg('hi'), lo = avg('lo'), neon = avg('neon');
  if (mean < 0.28) verdict.push('dark (average brightness ' + pct(mean) + '%)'); else if (mean > 0.72) verdict.push('bright (average brightness ' + pct(mean) + '%)');
  if (hi > 0.02) verdict.push(pct(hi) + '% of the picture is clipped white');
  if (lo > 0.05) verdict.push(pct(lo) + '% of the picture is crushed black');
  if (neon > 0.08) { const loud = main.find(m => m.share >= 5); verdict.push('very saturated area (' + pct(neon) + '% of the frame' + (loud ? ', mostly ' + loud.colour : '') + '); adjustments.hsl can calm one colour without touching skin'); }
  if (!verdict.length) verdict.push('looks balanced');
  return {
    white_balance: wb ? { ...wb, measured_on: pct(withCast.reduce((s, f) => s + f.neutral, 0) / withCast.length) + '% of pixels (near grey)' } : { ...castWords(overall), measured_on: 'whole frame (no grey areas)' },
    main_colours: main, skin: skin || { faces: 0, note: 'no face found' },
    saturation: { average: pct(avg('sat')), very_saturated_share: pct(neon) }, brightness: { average: pct(mean), median: pct(avg('median')) },
    clipping: { highlights: pct(hi), shadows: pct(lo) }, verdict: verdict.join('; ')
  };
}
// ---- searching Adjustments
// samples: Float32Array of r,g,b (0-1) from the clip drawn with no Adjustments, no look and no colour boost.
function pick(rgb, w, h, every) { const out = []; for (let i = 0; i < w * h; i += every) out.push(rgb[i * 3] / 255, rgb[i * 3 + 1] / 255, rgb[i * 3 + 2] / 255); return out; }
function stats(samples, fn, neutralMask) {
  let aN = 0, bN = 0, nN = 0, sumL = 0, sumL2 = 0, sumC = 0, aA = 0, bA = 0, Y = 0, hi = 0; const n = samples.length / 3;
  for (let i = 0; i < n; i++) {
    const p = fn([samples[i * 3], samples[i * 3 + 1], samples[i * 3 + 2]]), [L, A, B] = lab(p[0], p[1], p[2]);
    sumL += L; sumL2 += L * L; sumC += Math.hypot(A, B); aA += A; bA += B; Y += 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; if (Math.max(p[0], p[1], p[2]) >= 0.988) hi++;
    if (neutralMask[i]) { aN += A; bN += B; nN++; }
  }
  const mL = sumL / n;
  return { n: nN, a: nN ? aN / nN : aA / n, b: nN ? bN / nN : bA / n, L: mL, sdL: Math.sqrt(Math.max(0, sumL2 / n - mL * mL)), C: sumC / n, Y: Y / n, hi: hi / n };
}
function neutralsOf(samples) { const n = samples.length / 3, m = new Uint8Array(n); let k = 0; for (let i = 0; i < n; i++) { const [L, A, B] = lab(samples[i * 3], samples[i * 3 + 1], samples[i * 3 + 2]); if (Math.hypot(A, B) < 15 && L > 22 && L < 96) { m[i] = 1; k++; } } return { mask: m, share: k / n }; }
// coordinate search over the named Adjustments, whole numbers inside their limits
function search(params, limits, cost) {
  const p = { ...params }; let best = cost(p);
  for (const step of [16, 8, 4, 2, 1]) {
    let moved = true, guard = 0;
    while (moved && guard++ < 30) { moved = false; for (const k of Object.keys(limits)) for (const d of [step, -step]) { const v = Math.max(limits[k][0], Math.min(limits[k][1], p[k] + d)); if (v === p[k]) continue; const q = { ...p, [k]: v }, c = cost(q); if (c < best - 1e-9) { best = c; Object.assign(p, q); moved = true; } } }
  }
  return { params: p, cost: best };
}
const fnFor = (clip, state, adj, look) => COL.colourFn({ ...clip, adjustments: adj, look }, state);
// skin pixels must stay in the usual skin hue range (10 to 35 degrees) while the cast is taken out
function skinPenalty(skin, fn) {
  if (!skin || skin.length < 90) return 0; let sx = 0, sy = 0;
  for (let i = 0; i < skin.length; i += 3) { const p = fn([skin[i], skin[i + 1], skin[i + 2]]), [h, sat] = hsv(p[0], p[1], p[2]); sx += Math.cos(h * Math.PI / 180) * sat; sy += Math.sin(h * Math.PI / 180) * sat; }
  let h = Math.atan2(sy, sx) * 180 / Math.PI; const off = h < 10 ? 10 - h : h > 35 ? h - 35 : 0; return off * off * 2;
}
function skinOf(frames) { const out = []; for (const f of frames) for (const b of f.faces || []) { const x0 = Math.floor((b[0] + b[2] * .25) * f.w), x1 = Math.ceil((b[0] + b[2] * .75) * f.w), y0 = Math.floor((b[1] + b[3] * .35) * f.h), y1 = Math.ceil((b[1] + b[3] * .8) * f.h); for (let y = Math.max(0, y0); y < Math.min(f.h, y1); y += 2) for (let x = Math.max(0, x0); x < Math.min(f.w, x1); x += 2) { const i = (y * f.w + x) * 3, r = f.data[i] / 255, g = f.data[i + 1] / 255, b2 = f.data[i + 2] / 255, [, sat, v] = hsv(r, g, b2); if (v > .2 && v < .97 && sat > .08) out.push(r, g, b2); } } return out; }
function balance(samples, clip, state, { exposure = true, skin = null } = {}) {
  const { mask, share } = neutralsOf(samples), useNeutral = share >= 0.01, mk = useNeutral ? mask : new Uint8Array(samples.length / 3).fill(1);
  const keep = { ...(clip.adjustments || {}) }; delete keep.exposure; delete keep.temperature; delete keep.tint;
  const raw = stats(samples, fnFor(clip, state, keep, undefined), mk), target = Math.max(0.36, Math.min(0.58, raw.Y)), weight = useNeutral ? 1 : 0.35;
  const cost = q => { const s = stats(samples, fnFor(clip, state, { ...keep, exposure: q.exposure, temperature: q.temperature, tint: q.tint }, undefined), mk); return weight * (s.a * s.a + s.b * s.b) + (exposure ? Math.pow((s.Y - target) * 60, 2) : 0) + 3000 * Math.max(0, s.hi - raw.hi - 0.002) + 0.002 * (q.temperature * q.temperature + q.tint * q.tint / 4) + skinPenalty(skin, fnFor(clip, state, { ...keep, exposure: q.exposure, temperature: q.temperature, tint: q.tint }, undefined)); };
  const lim = { temperature: [-50, 50], tint: [-100, 100] }; if (exposure) lim.exposure = [-50, 50];
  const r = search({ exposure: 0, temperature: 0, tint: 0 }, lim, cost), adj = { ...keep, temperature: r.params.temperature, tint: r.params.tint };
  if (exposure) adj.exposure = r.params.exposure; else if (clip.adjustments?.exposure) adj.exposure = clip.adjustments.exposure;
  for (const k of ['exposure', 'temperature', 'tint']) if (!adj[k]) delete adj[k];
  const after = stats(samples, fnFor(clip, state, adj, undefined), mk);
  return { adjustments: adj, neutral_share: share, used: useNeutral ? 'near-grey pixels' : 'whole frame (no grey areas), at a third of the strength', before: castWords([raw.a, raw.b]), after: castWords([after.a, after.b]), brightness: { before: pct(raw.Y), after: pct(after.Y) } };
}
/* 0.21: the finish after the balance. Flat footage (a log or "natural" camera profile, a dull room) is lifted to the
   contrast and colourfulness finished video usually has, measured on its own frames: contrast until the spread of
   lightness reaches the target, saturation until the colour does, and never past the point where skin turns orange,
   highlights clip or shadows crush. Footage that is already there gets nothing. Whole numbers, ordinary Adjustments. */
const FINISH = { sdL: 25, C: 17, skin: [.3, .44] };
function skinSat(skin, fn) { if (!skin || skin.length < 90) return null; let s = 0, n = 0; for (let i = 0; i < skin.length; i += 3) { const p = fn([skin[i], skin[i + 1], skin[i + 2]]); s += hsv(p[0], p[1], p[2])[1]; n++; } return s / n; }
function finish(samples, clip, state, { skin = null } = {}) {
  const all = new Uint8Array(samples.length / 3).fill(1), base = { ...(clip.adjustments || {}) }, had = { contrast: base.contrast || 0, saturation: base.saturation || 0, exposure: base.exposure || 0 };
  const at = q => fnFor(clip, state, { ...base, contrast: q.contrast, saturation: q.saturation, exposure: q.exposure }, undefined);
  const lo = fn => { let k = 0; const n = samples.length / 3; for (let i = 0; i < n; i++) { const p = fn([samples[i * 3], samples[i * 3 + 1], samples[i * 3 + 2]]); if (Math.max(p[0], p[1], p[2]) <= 0.016) k++; } return k / n; };
  const raw = stats(samples, at(had), all), rawLo = lo(at(had)), rawSkin = skinSat(skin, at(had));
  // a scene with little colour of its own (a grey room, a night street) is not pushed to a colourful one: at most 2.4 times what it has
  const wantC = Math.min(FINISH.C, Math.max(raw.C, raw.C * 2.4)), wantSd = Math.min(FINISH.sdL, raw.sdL * 1.6);
  const cost = q => { const fn = at(q), s = stats(samples, fn, all), sk = skinSat(skin, fn);
    return Math.pow(Math.max(0, wantSd - s.sdL), 2) + 1.5 * Math.pow(Math.max(0, wantC - s.C), 2) + (sk == null ? 0 : 4000 * Math.pow(Math.max(0, sk - FINISH.skin[1]), 2) + (rawSkin < FINISH.skin[0] ? 600 * Math.pow(Math.max(0, FINISH.skin[0] - sk), 2) : 0))
      + 4000 * Math.max(0, s.hi - raw.hi - 0.004) + 4000 * Math.max(0, lo(fn) - rawLo - 0.01) + 0.004 * (Math.pow(q.contrast - had.contrast, 2) + Math.pow(q.saturation - had.saturation, 2) / 2)
      /* more contrast darkens a picture that sits under the middle: the brightness it had is kept, and a dim one comes up to 42 percent */ + Math.pow(Math.max(0, Math.max(Math.min(raw.Y, .5), .42) - s.Y) * 80, 2) + 0.02 * Math.pow(q.exposure - had.exposure, 2); };
  const r = search({ ...had }, { contrast: [had.contrast, Math.max(had.contrast, 45)], saturation: [had.saturation, Math.max(had.saturation, 90)], exposure: [had.exposure, had.exposure + 25] }, cost), after = stats(samples, at(r.params), all), adj = { ...base, contrast: r.params.contrast, saturation: r.params.saturation, exposure: r.params.exposure };
  for (const k of ['contrast', 'saturation', 'exposure']) if (!adj[k]) delete adj[k];
  const afterSkin = skinSat(skin, at(r.params));
  return { adjustments: adj, added: { contrast: r.params.contrast - had.contrast, saturation: r.params.saturation - had.saturation }, flat: raw.C < FINISH.C * .6 || raw.sdL < FINISH.sdL * .75, contrast: { before: r1(raw.sdL), after: r1(after.sdL) }, colour: { before: r1(raw.C), after: r1(after.C) }, ...(rawSkin != null ? { skin_saturation: { before: pct(rawSkin), after: pct(afterSkin) } } : {}) };
}
// Reference numbers: frames of the reference clip as they export (look and adjustments included).
function referenceStats(samples) { const { mask, share } = neutralsOf(samples); return { ...stats(samples, p => p, share >= 0.01 ? mask : new Uint8Array(samples.length / 3).fill(1)), neutral: share >= 0.01 }; }
function match(samples, clip, state, ref, look) {
  const { mask, share } = neutralsOf(samples), both = ref.neutral && share >= 0.01, mk = both ? mask : new Uint8Array(samples.length / 3).fill(1);
  const keep = { ...(clip.adjustments || {}) }; for (const k of ['exposure', 'contrast', 'saturation', 'temperature', 'tint']) delete keep[k];
  // the reference's balance is measured on its own grey pixels when both clips have them, otherwise on the whole frame
  const refAB = both ? [ref.a, ref.b] : null;
  const costOf = s => Math.pow(s.L - ref.L, 2) * 0.5 + Math.pow(s.sdL - ref.sdL, 2) * 0.5 + Math.pow(s.C - ref.C, 2) + (refAB ? Math.pow(s.a - refAB[0], 2) + Math.pow(s.b - refAB[1], 2) : 0.3 * (Math.pow(s.a - ref.a, 2) + Math.pow(s.b - ref.b, 2)));
  const adjOf = q => ({ ...keep, exposure: q.exposure, contrast: q.contrast, saturation: q.saturation, temperature: q.temperature, tint: q.tint });
  const cost = q => costOf(stats(samples, fnFor(clip, state, adjOf(q), look), mk)) + 0.001 * (q.temperature * q.temperature + q.tint * q.tint / 4);
  const before = stats(samples, fnFor(clip, state, keep, look), mk);
  const r = search({ exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 }, { exposure: [-50, 50], contrast: [-50, 50], saturation: [-100, 100], temperature: [-50, 50], tint: [-100, 100] }, cost);
  const adj = adjOf(r.params); for (const k of ['exposure', 'contrast', 'saturation', 'temperature', 'tint']) if (!adj[k]) delete adj[k];
  const after = stats(samples, fnFor(clip, state, adj, look), mk);
  const diff = s => ({ brightness: r1(s.L - ref.L), contrast: r1(s.sdL - ref.sdL), colourfulness: r1(s.C - ref.C), green_magenta: r1(s.a - ref.a), blue_yellow: r1(s.b - ref.b) });
  return { adjustments: adj, compared_on: both ? 'grey pixels for balance, whole frame for brightness and colour' : 'whole frames', difference_before: diff(before), difference_after: diff(after) };
}
module.exports = { skinOf, measure, report, pick, balance, finish, FINISH, referenceStats, match, lab, hsv, castWords };
