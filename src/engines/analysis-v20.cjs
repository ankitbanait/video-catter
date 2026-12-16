'use strict';
/* 0.20 (analysis): the arithmetic behind find_moments, find_people, describe_sound, mix_report and hook_check.
   Pure functions only (no files, no programs), so tools/analysis_v20_test.cjs can check them with plain node.
   Times are seconds. Scores are 0 to 100. */

const r2 = x => Math.round(x * 100) / 100, r1 = x => Math.round(x * 10) / 10;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const median = l => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const quantile = (l, q) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[clamp(Math.floor(q * (s.length - 1)), 0, s.length - 1)]; };
const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;

// ------------------------------------------------------------------ picture
// frames: small grey pictures (Uint8Array, w*h each) read at `fps`. Returns per frame: motion (mean absolute change
// from the frame before, after taking out an overall brightness change; 0-255) and cut (how different the
// brightness histograms are, 0-1).
function pictureSeries(frames, w, h, fps) {
  const n = frames.length, motion = new Array(n).fill(0), cut = new Array(n).fill(0), t = frames.map((_, i) => r2(i / fps));
  const hist = f => { const H = new Float64Array(16); for (let i = 0; i < f.length; i++) H[f[i] >> 4]++; for (let i = 0; i < 16; i++) H[i] /= f.length || 1; return H; };
  let prevH = null;
  for (let i = 0; i < n; i++) {
    const f = frames[i], H = hist(f);
    if (i) {
      const p = frames[i - 1]; let ma = 0, mb = 0; for (let k = 0; k < f.length; k++) { ma += f[k]; mb += p[k]; }
      const shift = (ma - mb) / (f.length || 1); let s = 0; for (let k = 0; k < f.length; k++) s += Math.abs(f[k] - p[k] - shift);
      motion[i] = s / (f.length || 1);
      let d = 0; for (let k = 0; k < 16; k++) d += Math.abs(H[k] - prevH[k]); cut[i] = d / 2;
    }
    prevH = H;
  }
  if (n > 1) motion[0] = motion[1];
  return { t, motion, cut, fps };
}
// Shot changes: a big jump in the histogram, well above the moments around it.
function shotChanges(series, { min = 0.3, gap = 0.6 } = {}) {
  const { cut, motion, t, fps } = series, out = [], half = Math.max(2, Math.round(fps * 0.5));
  for (let i = 1; i < cut.length; i++) {
    const around = []; for (let k = i - half; k <= i + half; k++) if (k > 0 && k < cut.length && k !== i) around.push(cut[k]);
    const base = median(around), mAround = []; for (let k = i - half; k <= i + half; k++) if (k > 0 && k < motion.length && k !== i) mAround.push(motion[k]);
    const jump = cut[i] - base, mjump = motion[i] / (median(mAround) + 2);
    // a big jump in the histogram, or (a cut between two shots of the same place) one frame that changes almost
    // everywhere while the frames around it hardly move
    if ((cut[i] >= min && jump >= min * 0.8 && mjump >= 2.5) || (motion[i] >= 25 && mjump >= 4 && cut[i] >= 0.08)) {
      if (out.length && t[i] - out[out.length - 1].time < gap) { if (cut[i] > out[out.length - 1].v) out[out.length - 1] = { time: t[i], v: cut[i] }; continue; }
      out.push({ time: t[i], v: cut[i] });
    }
  }
  return out.map(x => ({ time: r2(x.time), kind: 'shot_change', score: Math.round(clamp(x.v * 100, 30, 100)) }));
}
// Local peaks of a series: at least `gap` seconds apart, above `floor`. Returns [{i, v}] strongest first.
function peaks(values, step, { gap = 1, floor = -Infinity, top = 20 } = {}) {
  const cand = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i]; if (!(v > floor)) continue;
    if ((i > 0 && values[i - 1] > v) || (i < values.length - 1 && values[i + 1] > v)) continue;
    cand.push({ i, v });
  }
  cand.sort((a, b) => b.v - a.v);
  const out = [], g = Math.max(1, Math.round(gap / step));
  for (const c of cand) { if (out.length >= top) break; if (out.every(o => Math.abs(o.i - c.i) >= g)) out.push(c); }
  return out;
}
const smooth = (values, k) => values.map((_, i) => { let s = 0, n = 0; for (let j = i - k; j <= i + k; j++) if (j >= 0 && j < values.length) { s += values[j]; n++; } return s / (n || 1); });
// Moments of peak motion. Shot changes are not motion, so the frames at a cut are left out.
function motionMoments(series, cuts = [], { top = 8 } = {}) {
  const { motion, fps } = series, step = 1 / fps, near = new Set();
  for (const c of cuts) { const i = Math.round(c.time * fps); for (let k = i - 1; k <= i + 1; k++) near.add(k); }
  const m = motion.map((v, i) => near.has(i) ? 0 : v), s = smooth(m, Math.max(1, Math.round(fps * 0.15)));
  const base = median(s), high = quantile(s, 0.98) || 1;
  if (high < 1.5) return []; // a still picture: nothing moves enough to matter
  const floor = Math.max(base * 1.6, quantile(s, 0.75), 1.5);
  return peaks(s, step, { gap: 1.2, floor, top }).map(p => ({ time: r2(p.i * step), kind: 'motion', score: Math.round(clamp(100 * (p.v - base) / (high - base || 1), 5, 100)) }));
}
// Impacts: a sharp rise in the sound (an onset) together with a jump in motion within 0.2 s.
// onset: onset strength per frame at onsetFps (beats.onsets gives about 86 a second, scaled to a standard deviation of one).
function impacts(onset, onsetFps, series, cuts = [], { top = 8 } = {}) {
  if (!onset || !onset.length || !series.motion.length) return [];
  const { motion, fps } = series, step = 1 / onsetFps;
  const ps = peaks(Array.from(onset), step, { gap: 0.25, floor: 3, top: 80 });
  const out = [];
  for (const p of ps) {
    const t = p.i * step, i = Math.round(t * fps);
    if (cuts.some(c => Math.abs(c.time - t) < 0.2)) continue;
    const before = []; for (let k = i - Math.round(fps * 0.8); k < i - Math.round(fps * 0.2); k++) if (k >= 0) before.push(motion[k]);
    let peak = 0; for (let k = i - Math.round(fps * 0.2); k <= i + Math.round(fps * 0.2); k++) if (k >= 0 && k < motion.length) peak = Math.max(peak, motion[k]);
    const base = before.length ? median(before) : median(motion), jump = peak / (base + 1);
    if (jump < 1.3 || peak < 2) continue;
    out.push({ time: r2(t), kind: 'impact', raw: p.v * Math.log2(1 + jump) });
  }
  // scores compare the impacts of this file: the strongest is 100
  const most = Math.max(0, ...out.map(o => o.raw));
  return out.map(({ raw, ...o }) => ({ ...o, score: Math.round(clamp(30 + 70 * raw / (most || 1), 10, 100)) })).sort((a, b) => b.score - a.score).slice(0, top);
}

// ------------------------------------------------------------------ faces
// frames: [{t, people, faces:[[x,y,w,h,yaw,pitch,quality]]}] from the seeing helper (boxes 0-1 of the picture).
// faces_appear: a face of a useful size shows up after a stretch without one. looking_at_camera: a face turned to
// within about 15 degrees of the camera, for at least two samples in a row (or one when the samples are 1 s apart).
function faceMoments(frames, { rate = 2 } = {}) {
  const out = [], big = f => f[2] * f[3] >= 0.004, facing = f => big(f) && f[4] != null && Math.abs(f[4]) < 0.27 && (f[5] == null || Math.abs(f[5]) < 0.35);
  const need = rate >= 2 ? 2 : 1, n = frames.length;
  const runFrom = (i, test) => { let k = i; while (k < n && test(frames[k])) k++; return k - i; };
  const has = f => (f.faces || []).some(big), looks = f => (f.faces || []).some(facing);
  for (let i = 0; i < n; i++) {
    if (has(frames[i]) && (i === 0 || !has(frames[i - 1]))) {
      const len = runFrom(i, has); if (len < need) continue;
      let area = 0; for (let k = i; k < i + len; k++) for (const x of frames[k].faces.filter(big)) area = Math.max(area, x[2] * x[3]);
      out.push({ time: r2(frames[i].t), kind: 'faces_appear', score: Math.round(clamp(20 + 250 * Math.sqrt(area) + 4 * len, 20, 100)), seconds: r1(len / rate) });
    }
    if (looks(frames[i]) && (i === 0 || !looks(frames[i - 1]))) {
      const len = runFrom(i, looks); if (len < need) continue;
      let area = 0, q = 0; for (let k = i; k < i + len; k++) for (const x of frames[k].faces.filter(facing)) { area = Math.max(area, x[2] * x[3]); q = Math.max(q, x[6] || 0); }
      out.push({ time: r2(frames[i].t), kind: 'looking_at_camera', score: Math.round(clamp(15 + 220 * Math.sqrt(area) + 20 * q + 4 * len, 20, 100)), seconds: r1(len / rate) });
    }
  }
  return out;
}

// ------------------------------------------------------------------ sounds the Mac can name
const LAUGH = ['laughter', 'giggling', 'chuckle_chortle', 'belly_laugh'], CHEER = ['cheering', 'applause', 'clapping', 'crowd', 'yell', 'whoop', 'children_shouting'];
// windows: [{t, d, c:{label: confidence}}] from SoundAnalysis. A run of windows above the threshold is one moment.
function soundMoments(windows, { threshold = 0.35 } = {}) {
  const out = [];
  for (const [kind, labels] of [['laughter', LAUGH], ['cheering', CHEER]]) {
    let run = null;
    const flush = () => { if (run) out.push({ time: r2(run.at), kind, score: Math.round(clamp(run.top * 100, 0, 100)), seconds: r1(run.end - run.start) }); run = null; };
    for (const w of windows) {
      const v = Math.max(0, ...labels.map(l => w.c?.[l] || 0));
      if (v >= threshold) { if (!run || w.t > run.end) { flush(); run = { start: w.t, end: w.t + w.d, top: v, at: w.t + w.d / 2 }; } else { run.end = w.t + w.d; if (v > run.top) { run.top = v; run.at = w.t + w.d / 2; } } }
      else if (run && w.t >= run.end) flush();
    }
    flush();
  }
  return out;
}
// Strongest moments first within each kind, at most `per` of each, then in time order.
function pickMoments(list, { per = 8 } = {}) {
  const by = {}; for (const m of list) (by[m.kind] = by[m.kind] || []).push(m);
  return Object.values(by).flatMap(l => l.sort((a, b) => b.score - a.score).slice(0, per)).sort((a, b) => a.time - b.time || b.score - a.score);
}

// ------------------------------------------------------------------ people
function lab([r, g, b]) {
  const f = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, R = f(r), G = f(g), B = f(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const h = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, X = h(x), Y = h(y), Z = h(z);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
// How unlike two sightings are: the Vision feature print of the crop (about 0.2 for the same person in the same
// shot, 0.9 for two unrelated pictures) plus the colour of their clothing. Lightness counts half, since light changes.
function personDistance(a, b) {
  const fp = a.print && b.print && a.print.length === b.print.length ? dist(a.print, b.print) : 0.9;
  const A = a.lab || lab(a.colour || [0, 0, 0]), B = b.lab || lab(b.colour || [0, 0, 0]);
  const col = Math.sqrt(((A[0] - B[0]) * 0.5) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2);
  return 0.55 * fp + 0.45 * clamp(col / 40, 0, 1.5);
}
// Groups sightings into people (average-link clustering). Two sightings in the same frame are never the same person.
// sightings: [{file, t, print, colour}]. Returns arrays of sighting indexes, the largest group first.
function clusterPeople(sightings, { threshold = 0.6, merge = 0.12 } = {}) {
  const n = sightings.length; if (!n) return [];
  for (const s of sightings) s.lab = lab(s.colour || [0, 0, 0]);
  const D = Array.from({ length: n }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const same = sightings[i].file === sightings[j].file && Math.abs(sightings[i].t - sightings[j].t) < 0.01;
    D[i][j] = D[j][i] = same ? 99 : personDistance(sightings[i], sightings[j]);
  }
  let groups = sightings.map((_, i) => [i]);
  const link = (g, h) => { let s = 0, worst = 0; for (const i of g) for (const j of h) { s += D[i][j]; if (D[i][j] >= 99) worst = 99; } return worst || s / (g.length * h.length); };
  for (;;) {
    let best = Infinity, bi = -1, bj = -1;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) { const d = link(groups[i], groups[j]); if (d < best) { best = d; bi = i; bj = j; } }
    if (bi < 0 || best > threshold) break;
    groups[bi] = groups[bi].concat(groups[bj]); groups.splice(bj, 1);
  }
  // second pass: groups wearing the same colours (median clothing colour within 14) join when their pictures are
  // still fairly alike. This mends one person split by a change of light or angle.
  const tone = g => [0, 1, 2].map(k => median(g.map(i => sightings[i].lab[k])));
  for (let merged = true; merged;) {
    merged = false; let best = Infinity, bi = -1, bj = -1;
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const A = tone(groups[i]), B = tone(groups[j]), dc = Math.sqrt(((A[0] - B[0]) * 0.5) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2);
      if (dc > 14) continue; const d = link(groups[i], groups[j]); if (d < best) { best = d; bi = i; bj = j; }
    }
    if (bi >= 0 && best <= threshold + merge) { groups[bi] = groups[bi].concat(groups[bj]); groups.splice(bj, 1); merged = true; }
  }
  return groups.sort((a, b) => b.length - a.length);
}
// The sighting nearest the middle of its group (used for the thumbnail).
// Prefers a whole body (head not cut off by the top of the picture, a person's proportions) that is large and typical.
function representative(group, sightings) {
  let best = group[0], top = Infinity;
  for (const i of group) {
    let s = 0; for (const j of group) if (i !== j) s += personDistance(sightings[i], sightings[j]);
    const b = sightings[i].box || [0, 0, 0, 0], whole = b[1] > 0.01 && b[1] + b[3] < 0.995, shape = b[2] ? b[3] / b[2] : 0;
    const score = s / Math.max(1, group.length - 1) - 0.5 * b[3] - (whole ? 0.4 : 0) - (shape >= 1.4 && shape <= 4 ? 0.2 : 0);
    if (score < top) { top = score; best = i; }
  }
  return best;
}
// A sighting worth grouping: tall enough, and not just legs or a shoulder at the edge of the picture.
const usable = p => { const b = p.box || [0, 0, 0, 0]; return b[3] >= 0.15 && b[1] > 0.005 && b[3] / (b[2] || 1) >= 1.1; };
// Time ranges a person is seen in one file: sightings closer than `gap` seconds join.
function ranges(times, gap = 1.6) {
  const t = [...times].sort((a, b) => a - b), out = [];
  for (const x of t) { const last = out[out.length - 1]; if (last && x - last[1] <= gap) last[1] = x; else out.push([x, x]); }
  return out.map(([a, b]) => [r2(a), r2(b)]);
}
const letter = i => i < 26 ? String.fromCharCode(65 + i) : 'P' + (i + 1);
// Plain name of a colour, for "person A (blue top)".
function colourName([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2 / 255, s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
  if (s < 0.12 || max - min < 18) return l > 0.72 ? 'white' : l > 0.45 ? 'light grey' : l > 0.22 ? 'grey' : 'black';
  let hue; if (max === r) hue = ((g - b) / (max - min) + 6) % 6; else if (max === g) hue = (b - r) / (max - min) + 2; else hue = (r - g) / (max - min) + 4; hue *= 60;
  const name = hue < 15 || hue >= 340 ? 'red' : hue < 40 ? (l < 0.4 ? 'brown' : 'orange') : hue < 65 ? 'yellow' : hue < 160 ? (l < 0.35 ? 'olive' : 'green') : hue < 200 ? 'teal' : hue < 255 ? 'blue' : hue < 290 ? 'purple' : 'pink';
  return (l < 0.25 ? 'dark ' : l > 0.7 ? 'light ' : '') + name;
}

// ------------------------------------------------------------------ sound description
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const corr = (x, y) => { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return b && c ? a / Math.sqrt(b * c) : 0; };
// Key (Krumhansl-Schmuckler on a pitch-class profile) and brightness (spectral centroid, Hz) of mono samples.
function spectrum(samples, rate, { seconds = 120 } = {}) {
  const N = 4096, n = Math.min(samples.length, Math.round(seconds * rate)), chroma = new Float64Array(12), win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N); let cw = 0, cs = 0, frames = 0;
  const hop = Math.max(N, Math.floor(n / 400)); // about 400 frames at most
  for (let o = 0; o + N <= n; o += hop) {
    let e = 0; for (let i = 0; i < N; i++) { re[i] = samples[o + i] * win[i]; im[i] = 0; e += re[i] * re[i]; }
    if (e < 1e-6) continue; fft(re, im); frames++;
    for (let k = 1; k < N / 2; k++) {
      const f = k * rate / N, m = Math.hypot(re[k], im[k]); cw += f * m; cs += m;
      if (f < 55 || f > 2000) continue;
      const pc = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12 + 9) % 12; chroma[pc] += m * m;
    }
  }
  if (!frames) return { key: null, confidence: 0, centroid: null };
  let best = { s: -2 }, second = -2;
  for (let k = 0; k < 12; k++) for (const [mode, prof] of [['major', MAJOR], ['minor', MINOR]]) {
    const rot = prof.map((_, i) => prof[(i - k + 12) % 12]), s = corr(Array.from(chroma), rot);
    if (s > best.s) { second = best.s; best = { s, k, mode }; } else if (s > second) second = s;
  }
  const confidence = clamp((best.s - second) * 5 + (best.s - 0.5), 0, 1);
  return { key: best.s >= 0.55 ? NOTES[best.k] + ' ' + best.mode : null, mode: best.mode, confidence: r2(confidence), centroid: cs ? Math.round(cw / cs) : null };
}
// energyDb: loudness every `step` seconds (beats.energy gives 0.1 s). Returns 0-100 values per second (or per `per`).
function energyCurve(energyDb, step = 0.1, per = 1) {
  const k = Math.max(1, Math.round(per / step)), out = [], top = quantile(Array.from(energyDb), 0.95), floor = top - 40;
  for (let i = 0; i < energyDb.length; i += k) { let s = 0, n = 0; for (let j = i; j < Math.min(energyDb.length, i + k); j++) { s += 10 ** (energyDb[j] / 10); n++; } const db = 10 * Math.log10(s / (n || 1) + 1e-10); out.push(Math.round(clamp((db - floor) / 40, 0, 1) * 100)); }
  return out;
}
// Sections from loudness: intro, build, drop, main, break, outro. curve: 0-100 per second.
function sections(curve, { beats = [] } = {}) {
  const n = curve.length; if (n < 6) return n ? [{ start: 0, end: n, label: 'whole', energy: Math.round(mean(curve)) }] : [];
  const s = smooth(curve, 2), hi = quantile(s, 0.9), lo = quantile(s, 0.1), span = hi - lo || 1;
  const level = s.map(v => (v - lo) / span < 0.4 ? 0 : (v - lo) / span < 0.72 ? 1 : 2);
  let runs = []; for (let i = 0; i < n; i++) { const r = runs[runs.length - 1]; if (r && r.level === level[i]) r.end = i + 1; else runs.push({ start: i, end: i + 1, level: level[i] }); }
  // runs shorter than 4 s join the neighbour closest in level
  for (let changed = true; changed && runs.length > 1;) {
    changed = false;
    for (let i = 0; i < runs.length; i++) {
      if (runs[i].end - runs[i].start >= 4) continue;
      const a = runs[i - 1], b = runs[i + 1], into = !a ? b : !b ? a : Math.abs(a.level - runs[i].level) <= Math.abs(b.level - runs[i].level) ? a : b;
      into.start = Math.min(into.start, runs[i].start); into.end = Math.max(into.end, runs[i].end); runs.splice(i, 1); changed = true; break;
    }
    for (let i = 1; i < runs.length; i++) if (runs[i].level === runs[i - 1].level) { runs[i - 1].end = runs[i].end; runs.splice(i, 1); changed = true; break; }
  }
  // a run that is flat and then climbs is two parts: the flat part, then a build (level 1.5 sits between)
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i], seg = s.slice(r.start, r.end); if (seg.length < 8 || seg[seg.length - 1] - seg[0] <= 15) continue;
    let k = 0; while (k < seg.length && seg[k] < seg[0] + 6) k++;
    if (k >= 3 && seg.length - k >= 3) { runs.splice(i + 1, 0, { start: r.start + k, end: r.end, level: r.level + 0.5 }); r.end = r.start + k; i++; }
  }
  // a fade at the very end (the last seconds well below the part before) is its own outro
  const last = runs[runs.length - 1], body = median(curve.slice(last.start, last.end)); let k = last.end;
  while (k > last.start + 3 && curve[k - 1] < body - 15) k--;
  if (k < last.end && last.end - k <= 8) { runs.push({ start: k, end: last.end, level: -1 }); last.end = k; }
  const snap = t => { if (!beats.length) return t; let b = beats[0]; for (const x of beats) if (Math.abs(x - t) < Math.abs(b - t)) b = x; return Math.abs(b - t) < 1 ? b : t; };
  const maxLevel = Math.max(...runs.map(r => r.level));
  let dropped = false;
  return runs.map((r, i) => {
    const seg = s.slice(r.start, r.end), rise = seg.length > 2 ? seg[seg.length - 1] - seg[0] : 0, next = runs[i + 1];
    let label;
    if (i === 0 && r.level < maxLevel && runs.length > 1) label = rise > 15 && next && next.level > r.level ? 'build' : 'intro';
    else if (i === runs.length - 1 && runs.length > 1 && r.level < runs[i - 1].level) label = 'outro';
    else if (r.level === maxLevel) { label = !dropped && i > 0 ? 'drop' : 'main'; dropped = true; }
    else if (next && next.level > r.level && (rise > 8 || r.level === 1)) label = 'build';
    else label = r.level === 0 ? 'break' : 'main';
    return { start: r2(i === 0 ? 0 : snap(r.start)), end: r2(i === runs.length - 1 ? n : snap(r.end)), label, energy: Math.round(mean(curve.slice(r.start, r.end))) };
  });
}
// Mood tags from the numbers, each with the reason.
// How energetic a sound is in absolute terms (0-100): its loudness, its tempo and how busy its top end is.
// The energy curve is relative to the song itself, so it cannot say this on its own.
function energyScore({ lufs, bpm, centroid, curve = [] }) {
  const loud = lufs == null ? mean(curve) / 100 : clamp((lufs + 26) / 16, 0, 1), pace = bpm ? clamp((bpm - 70) / 70, 0, 1) : 0.4, top = centroid == null ? 0.5 : clamp((centroid - 800) / 2400, 0, 1);
  return Math.round(100 * (0.5 * loud + 0.3 * pace + 0.2 * top));
}
function moodTags({ bpm, curve = [], mode, centroid, lufs }) {
  const tags = [], e = energyScore({ lufs, bpm, centroid, curve }), third = Math.max(1, Math.floor(curve.length / 3)), first = mean(curve.slice(0, third)), last = mean(curve.slice(-third)), varied = quantile(curve, 0.9) - quantile(curve, 0.1);
  if (e < 45 || (bpm && bpm < 90 && e < 55 && varied < 45)) tags.push('calm');
  if (curve.length >= 9 && last - first > 15) tags.push('building');
  if (e >= 65) tags.push('energetic');
  // brightness is measured on sound read at 11 kHz, so most music sits between 600 and 2000 Hz
  if (mode === 'minor' && (centroid == null || centroid < 1800)) tags.push('dark');
  else if (mode !== 'major' && centroid != null && centroid < 700) tags.push('dark');
  if ((mode === 'major' && (centroid == null || centroid >= 900)) || (centroid != null && centroid > 2000)) tags.push('bright');
  if (!tags.length) tags.push(e >= 50 ? 'steady' : 'soft');
  return tags;
}
const energyWord = score => score >= 65 ? 'high' : score >= 42 ? 'medium' : 'low';

// ------------------------------------------------------------------ loudness (ffmpeg ebur128)
// text: what ebur128 printed with framelog=verbose. Returns integrated, range, true peak and the short-term
// loudness over time ([t, momentary LUFS (0.4 s window)] every `every` seconds).
function parseEbur(text, { every = 0.5 } = {}) {
  const sum = text.slice(text.lastIndexOf('Summary:'));
  const num = re => { const m = re.exec(sum); return m ? (m[1] === '-inf' ? null : +m[1]) : null; };
  const I = num(/I:\s+(-?[\d.]+|-inf) LUFS/), LRA = num(/LRA:\s+(-?[\d.]+) LU/), TP = num(/Peak:\s+(-?[\d.]+|-inf) dBFS/);
  const series = []; let next = 0;
  for (const m of text.matchAll(/t:\s*([\d.]+)[^\n]*?M:\s*(-?[\d.]+|-inf|nan)\s+S:\s*(-?[\d.]+|-inf|nan)/g)) {
    const t = +m[1]; if (t + 1e-6 < next) continue; next = t + every;
    const v = m[2] === '-inf' || m[2] === 'nan' ? null : +m[2]; series.push([r2(t), v == null || v < -70 ? null : r1(v)]);
  }
  return { integrated: I == null || I < -70 ? null : I, range: LRA, true_peak: TP == null ? null : TP, short_term: series };
}

// ------------------------------------------------------------------ mix
// levels: dB every `step` seconds. Silent gaps: at least `min` seconds below `floor`.
function silentGaps(levels, step = 0.1, { floor = -50, min = 0.4 } = {}) {
  const out = []; let start = null;
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && !(levels[i] > floor);
    if (quiet && start == null) start = i; else if (!quiet && start != null) { if ((i - start) * step >= min) out.push({ start: r2(start * step), end: r2(i * step) }); start = null; }
  }
  return out;
}
// sources: [{name, kind ('speech'|'music'|'sfx'), levels: dB every step on the timeline}]. In each half second where
// two or more sources are loud (above `loud` dB and within `near` dB of the loudest one there), they clash. Music
// under speech is only a clash when it is within 6 dB of the speech.
function clashes(sources, total, step = 0.1, { loud = -26, near = 9 } = {}) {
  const per = Math.round(0.5 / step), out = [];
  for (let w = 0; w * 0.5 < total; w++) {
    const lv = sources.map(s => { let m = -120; for (let i = w * per; i < Math.min(s.levels.length, (w + 1) * per); i++) m = Math.max(m, s.levels[i]); return m; });
    const top = Math.max(-120, ...lv);
    let on = sources.map((s, i) => ({ s, v: lv[i] })).filter(x => x.v > loud && x.v >= top - near);
    const speech = on.find(x => x.s.kind === 'speech');
    if (speech) on = on.filter(x => x.s.kind !== 'music' || x.v >= speech.v - 6);
    if (on.length < 2 || new Set(on.map(x => x.s.name)).size < 2) continue;
    const kinds = [...new Set(on.map(x => x.s.kind))], sfx = on.filter(x => x.s.kind === 'sfx').length;
    // music or background sound under an effect is normal; a clash covers speech, two effects, or three sounds at once
    if (!kinds.includes('speech') && sfx < 2 && on.length < 3) continue;
    const names = [...new Set(on.map(x => x.s.name))].sort(), last = out[out.length - 1];
    if (last && w * 0.5 - last.end <= 0.5 + 1e-6 && last.sources.join() === names.join()) last.end = r2((w + 1) * 0.5);
    else out.push({ start: r2(w * 0.5), end: r2((w + 1) * 0.5), sources: names, kinds });
  }
  return out;
}
// samples: Float32Array of the final mix. Clipping: runs of samples at full scale (three or more in a row).
function clipping(samples, rate, { level = 0.999 } = {}) {
  const out = []; let run = 0;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) >= level) run++;
    else { if (run >= 3) { const t = r2((i - run) / rate), last = out[out.length - 1]; if (last && t - last.end < 0.3) { last.end = r2(i / rate); last.samples += run; } else out.push({ start: t, end: r2(i / rate), samples: run }); } run = 0; }
  }
  return out;
}

// ------------------------------------------------------------------ hook
// The first moments of an edit. Numbers in, a plain verdict out.
function hookVerdict({ motion, motionThreshold = 4, textAt, textLayers = [], firstCut, soundDb, duration, moved }) {
  const checks = [];
  const moving = motion != null && motion >= motionThreshold;
  checks.push({ check: 'motion in the first 0.5 s', pass: moving, value: motion == null ? null : r1(motion), note: motion == null ? 'Could not be measured.' : moving ? (moved ? 'The picture moves (an effect: ' + moved + ').' : 'The picture moves.') : motion >= 2 ? 'Only slight movement (small people far away, or a slow pan).' : 'The picture is nearly still.' });
  const text = textAt != null && textAt <= 0.5;
  checks.push({ check: 'readable text by 0.5 s', pass: text, value: textAt == null ? null : r2(textAt), note: textAt == null ? 'No text layer or caption is on screen in the first 2 s.' : text ? 'Text is on screen: ' + textLayers.slice(0, 3).join(' | ') : 'The first text comes at ' + r2(textAt) + ' s.' });
  const cut = firstCut != null && firstCut < 2.2; /* 0.21: a cut on the frame or beat just after 2 s still counts */
  checks.push({ check: 'first cut before 2 s', pass: cut, value: firstCut == null ? null : r2(firstCut), note: firstCut == null ? (duration != null && duration <= 2 ? 'The video is one shot of ' + r2(duration) + ' s.' : 'There is no cut at all.') : cut ? 'First cut at ' + r2(firstCut) + ' s.' : 'The first shot holds for ' + r2(firstCut) + ' s.' });
  const sound = soundDb != null && soundDb > -40;
  checks.push({ check: 'sound in the first second', pass: sound, value: soundDb == null ? null : r1(soundDb), note: soundDb == null ? 'Could not be measured.' : sound ? 'Sound is heard (loudest ' + r1(soundDb) + ' dBFS).' : 'The first second is silent or nearly silent.' });
  const passed = checks.filter(c => c.pass).length;
  const verdict = passed === 4 ? 'Strong hook: all four checks pass.' : passed === 3 ? 'Good hook, one thing to fix: ' + checks.find(c => !c.pass).check + '.' : passed === 2 ? 'Weak hook: ' + checks.filter(c => !c.pass).map(c => c.check).join(' and ') + ' missing.' : 'Weak hook: only ' + passed + ' of 4 checks pass.';
  return { verdict, passed, checks };
}

module.exports = { pictureSeries, shotChanges, peaks, smooth, motionMoments, impacts, faceMoments, soundMoments, pickMoments, LAUGH, CHEER,
  lab, personDistance, clusterPeople, representative, usable, ranges, letter, colourName,
  spectrum, energyCurve, sections, moodTags, energyScore, energyWord, parseEbur, silentGaps, clashes, clipping, hookVerdict, median, quantile };
