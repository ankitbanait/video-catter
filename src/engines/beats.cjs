'use strict';
// 0.15.5: beat detection for "Cut to the beat", beat markers and the connector. Runs on this computer only.
// Onset strength from the spectral flux of the sound, tempo from its autocorrelation (weighted towards 120 BPM),
// then the beats themselves by dynamic programming (D. Ellis, "Beat tracking by dynamic programming", 2007).
const { spawn } = require('node:child_process');
const RATE = 11025, FRAME = 1024, HOP = 128, FPS = RATE / HOP;

function fft(re, im) { // in place, length a power of two
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// Onset strength, one value per hop (about 86 a second).
function onsets(samples) {
  const frames = Math.max(0, Math.floor((samples.length - FRAME) / HOP) + 1), half = FRAME / 2, win = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FRAME);
  const env = new Float32Array(frames), re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  let prev = new Float32Array(half), cur = new Float32Array(half);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP; for (let i = 0; i < FRAME; i++) { re[i] = samples[o + i] * win[i]; im[i] = 0; }
    fft(re, im); let flux = 0;
    for (let k = 1; k < half; k++) { const m = Math.log1p(1000 * Math.hypot(re[k], im[k])); cur[k] = m; if (f) flux += Math.max(0, m - prev[k]); }
    env[f] = flux; [prev, cur] = [cur, prev];
  }
  // remove the slow trend, keep the rises, scale to a standard deviation of one
  const w = Math.round(FPS * 0.4), out = new Float32Array(frames); let sum = 0, q = [];
  for (let f = 0; f < frames; f++) { q.push(env[f]); sum += env[f]; if (q.length > w) sum -= q.shift(); out[f] = Math.max(0, env[f] - sum / q.length); }
  let m = 0, v = 0; for (const x of out) m += x; m /= out.length || 1; for (const x of out) v += (x - m) ** 2; const sd = Math.sqrt(v / (out.length || 1)) || 1;
  for (let f = 0; f < frames; f++) out[f] /= sd;
  return out;
}
function tempo(env, { min = 60, max = 200 } = {}) {
  const lo = Math.floor(FPS * 60 / max), hi = Math.ceil(FPS * 60 / min), score = [];
  let best = lo, bestScore = -Infinity;
  for (let lag = lo; lag <= hi; lag++) {
    let s = 0; for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag];
    s /= env.length - lag || 1;
    const bpm = FPS * 60 / lag, weight = Math.exp(-0.5 * (Math.log2(bpm / 120) / 1) ** 2); // prefer tempos near 120
    score[lag] = s * weight; if (score[lag] > bestScore) { bestScore = score[lag]; best = lag; }
  }
  // parabolic refinement of the peak
  const a = score[best - 1] ?? score[best], b = score[best], c = score[best + 1] ?? score[best], d = a - 2 * b + c, shift = d ? 0.5 * (a - c) / d : 0;
  const lag = best + Math.max(-0.5, Math.min(0.5, shift));
  return { bpm: FPS * 60 / lag, period: lag };
}
function track(env, period, tightness = 100) {
  const n = env.length, score = new Float64Array(n), back = new Int32Array(n).fill(-1);
  const from = Math.round(period / 2), to = Math.round(2 * period);
  for (let t = 0; t < n; t++) {
    let best = 0, arg = -1;
    for (let p = t - to; p <= t - from; p++) { if (p < 0) continue; const s = score[p] - tightness * Math.log((t - p) / period) ** 2; if (arg < 0 || s > best) { best = s; arg = p; } }
    score[t] = env[t] + (arg >= 0 ? best : 0); back[t] = arg;
  }
  // start from the best-scoring frame in the last period
  let t = n - 1, top = -Infinity; for (let i = Math.max(0, n - Math.round(period)); i < n; i++) if (score[i] > top) { top = score[i]; t = i; }
  const beats = []; while (t >= 0) { beats.push(t); t = back[t]; }
  return beats.reverse();
}
// samples: mono Float32Array at 11025 Hz. Returns times in seconds of the file.
function analyse(samples) {
  if (samples.length < RATE * 2) return { bpm: 0, beats: [], downbeats: [], note: 'The sound is too short to find a beat.' };
  const env = onsets(samples), { bpm, period } = tempo(env), frames = track(env, period);
  // the flux rises about 28 ms before the hit itself in tests with clicks at known times
  let beats = frames.map(f => ({ t: (f * HOP + FRAME / 2) / RATE + 0.028, s: env[f] }));
  // drop leading and trailing beats placed over silence
  const level = beats.reduce((n, b) => n + b.s, 0) / (beats.length || 1);
  while (beats.length && beats[0].s < level * 0.15) beats.shift();
  while (beats.length && beats[beats.length - 1].s < level * 0.15) beats.pop();
  // bars of four: the phase whose beats are strongest on average
  let phase = 0, top = -1; for (let p = 0; p < 4; p++) { let s = 0, k = 0; for (let i = p; i < beats.length; i += 4) { s += beats[i].s; k++; } if (k && s / k > top) { top = s / k; phase = p; } }
  const round = x => Math.round(x * 1000) / 1000;
  return { bpm: Math.round(bpm * 10) / 10, beats: beats.map(b => round(b.t)), downbeats: beats.filter((_, i) => i % 4 === phase).map(b => round(b.t)), strength: beats.map(b => Math.round(b.s * 100) / 100) };
}
// Decodes a file with ffmpeg (argument array, no shell) and analyses up to 20 minutes of it.
function decode(ffmpeg, file, { onChild } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-i', file, '-t', '1200', '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], { windowsHide: true });
    onChild?.(p); const parts = []; let err = '';
    p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0) return reject(Error('The sound could not be read' + (err ? ': ' + err.trim().split('\n').pop() : '.')));
      const buf = Buffer.concat(parts), out = new Float32Array(Math.floor(buf.length / 4));
      for (let i = 0; i < out.length; i++) out[i] = buf.readFloatLE(i * 4);
      resolve(out);
    });
  });
}
async function detect(ffmpeg, file, options) { return analyse(await decode(ffmpeg, file, options)); }
module.exports = { analyse, detect, decode, onsets, tempo, track, RATE };
