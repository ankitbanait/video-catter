'use strict';
// Sim Things style: the sound. Cues come from the animation itself (a whoosh into every full-screen block, a hit on every slam,
// pops for stickers, ticks under counters), then one steady music bed about 11.5 LU under the voice from the first frame to
// the last, effects about 12 LU under it, and a -14 LUFS master. Voice, music and effects are also kept as separate files.
const fsp = require('node:fs/promises'), path = require('node:path'), { execFile } = require('node:child_process');
const { ff } = require('../styles/render.cjs'), { pcm, measure } = require('./cut.cjs');
const SR = 48000, dB = g => 10 ** (g / 20), BED = -11.5, EFFECTS = -12;
/* the kit's sounds, from the app's own library (src/sfx); p is where the sound is at its loudest is found by measuring */
const KIT = { SW: ['Whoosh', '1.m4a'], SW2: ['Fast swoosh', '2.m4a'], QW: ['Swipe', '3.m4a'], IMP: ['Hit', '17.m4a'], PUNCH: ['Thud', '18.m4a'], POP: ['Pop', '6.m4a'], PLK1: ['Tap', '8.m4a'], PLK2: ['Pop', '6.m4a'], TICK: ['Click', '7.m4a'] };

/* blocks: what the engine draws (src/simthings/plan.js compile). Returns [{ t, key, db, peak }]; peak: the loudest moment lands on t */
function cuesFor(blocks, dur) {
  const out = [], add = (t, key, db, peak) => out.push({ t, key, db, peak: !!peak }); let pops = 0;
  blocks.forEach((b, i) => {
    const pv = blocks[i - 1]; if (b.ty !== 'host') { if (i) add(b.t0, ['SW', 'SW2', 'QW'][i % 3], !pv || pv.ty === 'host' ? -14 : -16, true); } else if (pv && pv.ty !== 'host') add(b.t0 + .04, 'QW', -19, true);
    for (const e of b.els) {
      const at = b.t0 + (e.at || 0), slam = e.an === 'slam' || e.an === 'slam2', stamp = /^stamp/.test(e.st || '') || /border:9px solid/.test(String(e.html || '').slice(0, 260));
      if (e.k === 'text' && slam) add(at, stamp ? 'PUNCH' : 'IMP', stamp ? -9 : -11); else if (e.k === 'text' && e.an === 'pop') add(at, pops++ % 2 ? 'PLK2' : 'PLK1', -17);
      else if (['img', 'html', 'svg'].includes(e.k) && ['pop', 'swing', 'rise', 'drop'].includes(e.an) && e.at > .05) add(at, 'POP', -16); else if (['img', 'html', 'svg'].includes(e.k) && slam) add(at, 'PUNCH', stamp ? -9 : -12);
      else if (e.k === 'count') for (let k = 1; k < 9; k++) add(at + (e.cd || 1) * (1 - (1 - k / 9) ** (1 / 3)), 'TICK', -17);
    }
  });
  // how many: never two whooshes within 0.3 s, one hit per moment, pops no closer than 1.4 s unless they are the only sound there
  const keep = [], last = {}; for (const c of out.filter(c => c.t >= 0 && c.t < dur - .05).sort((a, z) => a.t - z.t || z.db - a.db)) {
    const fam = /^(SW|QW)/.test(c.key) ? 'whoosh' : /^(IMP|PUNCH)/.test(c.key) ? 'hit' : c.key === 'TICK' ? 'tick' : 'pop', gap = { whoosh: .3, hit: .12, tick: .02, pop: .35 }[fam]; if (last[fam] != null && c.t - last[fam] < gap) continue; if (fam === 'pop' && last.hit != null && c.t - last.hit < .1) continue; last[fam] = c.t; keep.push(c);
  } return keep;
}
const loudness = (ffmpeg, file) => new Promise(r => execFile(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { maxBuffer: 3e7 }, (e, o, err) => { const s = String(err), t = s.slice(s.lastIndexOf('Summary:')), i = /I:\s+(-?[\d.]+) LUFS/.exec(t), p = /Peak:\s+(-?[\d.]+|-?inf) dBFS/.exec(t); r({ lufs: i ? +i[1] : -70, peak: p && !/inf/.test(p[1]) ? +p[1] : -70 }); }));
async function wav(ffmpeg, a, file) { await ff(ffmpeg, ['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', 'pipe:0', '-c:a', 'pcm_s24le', file], { input: p => { p.stdin.on('error', () => { }); p.stdin.end(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); } }); return file; }

/* extra: [{ at, file, db, seconds, ends_here }] sounds named on the storyboard, already found. music: a file, or null. */
async function mix({ ffmpeg, cut, duration, blocks, extra = [], music = null, effects = true, sfxDir, folder, cancelled = () => false }) {
  await fsp.mkdir(folder, { recursive: true }); const N = Math.round(duration * SR), voice = await pcm(ffmpeg, cut, SR, 2), V = new Float32Array(N * 2); V.set(voice.subarray(0, Math.min(voice.length, N * 2)));
  const stop = () => { if (cancelled()) throw Error('Stopped.'); }, cache = new Map();
  const load = async f => { if (cache.has(f)) return cache.get(f); const a = await pcm(ffmpeg, f, SR, 2); let p = 0, at = 0, first = -1; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > p) { p = v; at = i >> 1; } } if (p > 0) for (let i = 0; i < a.length; i++) { a[i] /= p; if (first < 0 && Math.abs(a[i]) > .08) first = i >> 1; } const x = { a, peak: at, first: Math.max(0, first) }; cache.set(f, x); return x; };
  const cues = effects ? cuesFor(blocks, duration) : [], S = new Float32Array(N * 2), placed = [], files = {};
  const parts = new Map(), groupAt = t => { let g = blocks[0]; for (const b of blocks) if (b.t0 <= t + .12) g = b; return g.id; };
  const put = async (t, file, db, o = {}) => { const s = await load(file), g = dB(db); let len = s.a.length >> 1; if (o.seconds) len = Math.min(len, Math.round(o.seconds * SR)); const lead = o.ends_here ? len : o.peak ? s.peak : s.first, i0 = Math.round(t * SR) - lead, fade = Math.min(len >> 1, Math.round(.02 * SR)); const gid = groupAt(t); let G = parts.get(gid); if (!G) parts.set(gid, G = { list: [], a: N, z: 0 }); G.a = Math.min(G.a, Math.max(0, i0)); G.z = Math.max(G.z, Math.min(N, i0 + len)); G.list.push([i0, s.a, len, g, fade]); for (let i = Math.max(0, -i0); i < len; i++) { const j = i0 + i; if (j >= N) break; const k = g * Math.min(1, (i + 1) / Math.round(.002 * SR), (len - i) / fade); S[j * 2] += s.a[i * 2] * k; S[j * 2 + 1] += s.a[i * 2 + 1] * k; } return Math.max(0, i0 / SR); };
  for (const c of cues) { const [name, f] = KIT[c.key], file = path.join(sfxDir, f), at = await put(c.t, file, c.db, { peak: c.peak }); files[f] = file; placed.push({ at: r3(at), hit: r3(c.t), name, file, db: c.db }); }
  for (const c of extra) { const at = await put(c.at, c.file, c.db, c); placed.push({ at: r3(at), hit: r3(c.at), name: c.name || c.find, file: c.file, db: c.db, ...(c.seconds ? { seconds: c.seconds } : {}) }); } stop();
  const out = { voice: await wav(ffmpeg, V, path.join(folder, 'voice.wav')), sfx: null, music: null }, loud = { voice: (await loudness(ffmpeg, out.voice)).lufs }; let gain = 1, bed = null; const groups = {};
  if (placed.length) { // effects about 12 LU under the voice, measured
    out.sfx = await wav(ffmpeg, S, path.join(folder, 'effects.wav')); const l = (await loudness(ffmpeg, out.sfx)).lufs; gain = l < -69 ? 1 : dB(Math.max(-9, Math.min(8, loud.voice + EFFECTS - l))); let p = 0; for (const v of S) p = Math.max(p, Math.abs(v)); gain = Math.min(gain, .8 / Math.max(p, 1e-6)); for (let i = 0; i < S.length; i++) S[i] *= gain; await wav(ffmpeg, S, out.sfx); loud.sfx = (await loudness(ffmpeg, out.sfx)).lufs;
    for (const f of await fsp.readdir(folder)) if (/^sounds-/.test(f)) await fsp.unlink(path.join(folder, f)).catch(() => { });
    for (const [id, G] of parts) { const n = G.z - G.a; if (n < 100) continue; const B = new Float32Array(n * 2); for (const [i0, a, len, g, fade] of G.list) for (let i = Math.max(0, -i0); i < len; i++) { const j = i0 + i - G.a; if (j >= n) break; const k = g * gain * Math.min(1, (i + 1) / Math.round(.002 * SR), (len - i) / fade); B[j * 2] += a[i * 2] * k; B[j * 2 + 1] += a[i * 2 + 1] * k; } const file = 'sounds-' + id + '.wav'; await wav(ffmpeg, B, path.join(folder, file)); groups[id] = { file, start: r3(G.a / SR) }; } }
  stop();
  if (music) { // one steady bed, no dips and no drop-outs, a short fade on the last frame
    const t = await pcm(ffmpeg, music, SR, 2), L = t.length >> 1; bed = new Float32Array(N * 2); const x = Math.min(Math.round(.5 * SR), L >> 2);
    if (L > SR) for (let at = 0; at < N; at += L - x) for (let i = 0; i < L && at + i < N; i++) { const k = (at && i < x ? Math.sin(i / x * Math.PI / 2) : 1) * (i >= L - x ? Math.cos((i - L + x) / x * Math.PI / 2) : 1), j = at + i; bed[j * 2] += t[i * 2] * k; bed[j * 2 + 1] += t[i * 2 + 1] * k; }
    out.music = await wav(ffmpeg, bed, path.join(folder, 'music.wav')); const l = (await loudness(ffmpeg, out.music)).lufs, g = l < -69 ? 0 : dB(loud.voice + BED - l), fi = Math.round(.03 * SR), fo = Math.round(.6 * SR); for (let i = 0; i < N; i++) { const k = g * Math.min(1, (i + 1) / fi, (N - i) / fo); bed[i * 2] *= k; bed[i * 2 + 1] *= k; } await wav(ffmpeg, bed, out.music); loud.music = (await loudness(ffmpeg, out.music)).lufs; }
  stop(); const M = new Float32Array(N * 2), end = Math.round(.05 * SR); for (let i = 0; i < N * 2; i++) M[i] = (V[i] + S[i] + (bed ? bed[i] : 0)) * Math.min(1, (N - (i >> 1)) / end);
  const raw = await wav(ffmpeg, M, path.join(folder, 'raw.wav')), lim = path.join(folder, 'lim.wav'), master = path.join(folder, 'mix.wav');
  await ff(ffmpeg, ['-i', raw, '-af', 'alimiter=limit=0.89:attack=2:release=50:level=false', '-c:a', 'pcm_s24le', lim], { cancelled });
  const m = await measure(ffmpeg, lim, 'loudnorm=I=-14:TP=-1.5:LRA=11'); await ff(ffmpeg, ['-i', lim, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11' + (m ? `:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true` : '') + ',aresample=48000', '-ar', '48000', '-c:a', 'pcm_s24le', master], { cancelled });
  for (const f of [raw, lim]) await fsp.unlink(f).catch(() => { }); const done = await loudness(ffmpeg, master);
  return { master, stems: out, cues: placed, groups, loudness: { ...loud, film: done.lufs, peak: done.peak }, effectsGain: +(20 * Math.log10(gain)).toFixed(1) };
}
const r3 = n => Math.round(n * 1000) / 1000;
module.exports = { cuesFor, mix, loudness, KIT };
