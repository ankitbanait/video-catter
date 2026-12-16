'use strict';
// Sim Things style, part 1: the content cut. The person's footage becomes a clean vertical cut at 25 fps: the last complete
// take of each line, slates and restarts out, pauses trimmed on the sound itself, wide and close framing taking turns at
// every cut, the face on the centre line with the mouth at mid-height, the frame steady. Measures and limits are the ones
// the original reels were approved with.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), { spawn, execFile } = require('node:child_process');
const { ff } = require('../styles/render.cjs'), PS = require('../engines/podcast-style.js');
const FPS = 25, WIDE = 1.15, CLOSE = 1.32, HOP = .01, MERGE = .40, SHORT = .12, BEFORE = .10, AFTER = .14, LEAN = .08;
const r3 = n => Math.round(n * 1000) / 1000, snap = t => Math.round(t * FPS) / FPS;
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

function about(ffmpeg, file) {
  return new Promise(resolve => execFile(ffmpeg, ['-hide_banner', '-i', file], { timeout: 30000, maxBuffer: 4e6 }, (e, out, err) => {
    const t = String(err), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(t), v = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(t), turn = /rotation of (-?[\d.]+)/.exec(t), q = turn && Math.abs(Math.round(+turn[1])) % 180 === 90;
    resolve({ duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, width: v ? +v[q ? 2 : 1] : 0, height: v ? +v[q ? 1 : 2] : 0, audio: /Audio:/.test(t) });
  }));
}
// sound as 16 kHz mono numbers
async function pcm(ffmpeg, file, rate = 16000, channels = 1) {
  return new Promise((resolve, reject) => { const p = spawn(ffmpeg, ['-v', 'error', '-i', file, '-vn', '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', '-'], { windowsHide: true }), parts = []; let err = ''; p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', d => { err = (err + d).slice(-500); }); p.on('error', reject); p.on('close', c => { if (c) return reject(Error(err.trim().split('\n').pop() || 'The sound could not be read.')); const b = Buffer.concat(parts); resolve(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length >> 2 << 2)))); }); });
}

// ---------------------------------------------------------------- what is kept
const SLATE = /^(and )?(action|camera rolling|rolling|cut|take \w+|one more( time)?|once more|again|sorry( sorry)?|thank you( so much)?|thanks|okay|ok)$/i, bare = s => String(s).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
/* words of one file -> [{ start, end }] kept, in order. takes: the AI's choice, as word numbers, when there is one. */
function keptRanges(words, takes) {
  if (takes?.length) return takes.map(t => ({ start: words[t.from].start, end: words[t.to].end, beat: t.beat }));
  const out = []; let lines = [], cur = [];
  words.forEach((w, i) => { const n = words[i + 1]; cur.push(w); if (!n || /[.?!।]$/.test(w.text) || n.start - w.end > .7) { lines.push(cur); cur = []; } });
  lines = lines.filter(l => !SLATE.test(bare(l.map(w => w.text).join(' '))));
  // the same line said twice in a row: the last complete one stays
  const said = l => bare(l.map(w => w.text).join(' ')).split(' ');
  const same = (a, b) => { const x = said(a), y = said(b), n = Math.min(x.length, y.length); if (n < 3) return false; let k = 0; while (k < n && x[k] === y[k]) k++; if (k >= 3 && (k >= x.length * .6 || x.length <= 5)) return true; const s = new Set(y); return x.length >= 4 && x.filter(w => s.has(w)).length / x.length > .8 && y.length >= x.length * .8; };
  lines = lines.filter((l, i) => !lines.slice(i + 1, i + 3).some(m => m[0].start - l.at(-1).end < 12 && same(l, m)));
  const cuts = PS.retakes(words);
  for (const l of lines) { let a = l[0].start; const b = l.at(-1).end; for (const c of cuts.filter(c => c.start < b && c.end > a)) { if (c.start > a + .15) out.push({ start: a, end: c.start }); a = Math.max(a, c.end); } if (b > a + .1) out.push({ start: a, end: b }); }
  return out;
}
/* speech runs inside a range, from the sound: 10 ms steps, the line is the loud level minus 30 dB */
function speechRuns(sound, rate, start, end) {
  const step = Math.round(rate * HOP), a = Math.max(0, Math.floor(start * rate)), b = Math.min(sound.length, Math.ceil(end * rate)), db = [];
  for (let i = a; i < b; i += step) { let s = 0, n = 0; for (let j = i; j < Math.min(b, i + step); j++) { s += sound[j] * sound[j]; n++; } db.push(10 * Math.log10(s / Math.max(1, n) + 1e-12)); }
  if (!db.length) return []; const line = db.slice().sort((x, y) => x - y)[Math.floor(db.length * .9)] - 30, runs = []; let on = -1;
  db.forEach((v, i) => { if (v > line) { if (on < 0) on = i; } else if (on >= 0) { runs.push([on, i]); on = -1; } }); if (on >= 0) runs.push([on, db.length]);
  const merged = []; for (const r of runs) { const l = merged.at(-1); if (l && (r[0] - l[1]) * HOP < MERGE) l[1] = r[1]; else merged.push(r.slice()); }
  return merged.filter(r => (r[1] - r[0]) * HOP >= SHORT).map(r => [start + r[0] * HOP, start + r[1] * HOP]);
}
/* files: [{ words, sound, rate, duration }] -> segments [{ file, in, out, kind }] on frames */
function editList(files, takes) {
  const segs = [];
  files.forEach((f, i) => {
    const own = takes ? takes.filter(t => t.file === i) : null;
    for (const r of keptRanges(f.words, own)) for (const [a, b] of speechRuns(f.sound, f.rate, Math.max(0, r.start - .08), Math.min(f.duration, r.end + .12))) segs.push({ file: i, in: Math.max(0, snap(a - BEFORE)), out: Math.min(Math.floor(f.duration * FPS) / FPS, snap(b + AFTER)), order: takes ? takes.findIndex(t => t.file === i && f.words[t.from].start <= r.start + .01 && f.words[t.to].end >= r.end - .01) : segs.length });
  });
  if (takes) segs.sort((a, b) => a.order - b.order || a.in - b.in);
  const out = []; for (const s of segs) { const l = out.at(-1); if (l && l.file === s.file && s.in <= l.out + .04 && s.in >= l.in) l.out = Math.max(l.out, s.out); else if (s.out - s.in >= .2) out.push({ file: s.file, in: s.in, out: s.out }); }
  // wide and close take turns at every cut, so the jump cuts look meant; a very short piece keeps the framing before it
  let wide = true; out.forEach((s, i) => { s.kind = wide ? 'wide' : 'close'; s.frames = Math.max(1, Math.round((s.out - s.in) * FPS)); wide = !wide; });
  let t = 0; for (const s of out) { s.t0 = r3(t); t += s.frames / FPS; s.t1 = r3(t); } return out;
}
/* every spoken word on the finished cut */
function wordsOnCut(files, segs) { const out = []; for (const s of segs) for (const w of files[s.file].words) { const mid = (w.start + w.end) / 2; if (mid >= s.in && mid < s.out) out.push({ text: w.text, start: r3(Math.max(s.t0, s.t0 + w.start - s.in)), end: r3(Math.min(s.t1, s.t0 + w.end - s.in)) }); } return out; }

// ---------------------------------------------------------------- framing
/* seen: { frames: [{ t, faces, people }] } in 0-1 of the picture. Returns the crop for one segment in pixels. */
function framing(seg, info, seen) {
  const vertical = info.height >= info.width * 1.2, base = Math.min(info.width, info.height * 9 / 16), zoom = vertical ? (seg.kind === 'wide' ? WIDE : CLOSE) : (seg.kind === 'wide' ? 1 : 1.15);
  const W = info.width, H = info.height;
  const list = (seen?.frames || []).filter(f => f.t >= seg.in - .15 && f.t <= seg.out + .15 && f.faces?.length).map(f => { const b = f.faces.slice().sort((a, z) => z[2] * z[3] - a[2] * a[3])[0], man = (f.people || []).find(p => b[0] + b[2] / 2 > p[0] && b[0] + b[2] / 2 < p[0] + p[2]); return { t: f.t - seg.in, x: (b[0] + b[2] / 2) * W, mouth: (b[1] + b[3] * .78) * H, hair: Math.max(man ? man[1] : 0, b[1] - b[3] * .62) * H }; });
  // a person who already fills the frame is not zoomed into further: the host text needs the space above the hair
  const tall = list.length ? median(list.map(p => p.mouth - p.hair)) : 0, least = tall * 1920 / 560 * 9 / 16 * (seg.kind === 'wide' ? 1 : .92), full = seg.kind === 'wide' ? base : base * .95;
  const w = Math.max(2, 2 * Math.round(Math.max(base / zoom, Math.min(full, least)) / 2)), h = Math.min(info.height, 2 * Math.round(w * 16 / 9 / 2));
  const clampX = x => Math.max(0, Math.min(W - w, x - w / 2)), dur = seg.frames / FPS;
  if (!list.length) return { w, h, x: String(Math.round((W - w) / 2)), y: Math.round((H - h) * (vertical ? .42 : .5)), hair: null, off: null };
  const grid = []; for (let t = 0; t <= dur + .001; t += .2) { let a = list[0], b = list.at(-1); for (const p of list) { if (p.t <= t) a = p; if (p.t >= t) { b = p; break; } } grid.push(b.t > a.t ? a.x + (b.x - a.x) * (t - a.t) / (b.t - a.t) : a.x); }
  const smooth = (l, n, fn) => l.map((_, i) => fn(l.slice(Math.max(0, i - (n >> 1)), i + (n >> 1) + 1)));
  let path1 = smooth(smooth(grid, 5, median), 7, a => a.reduce((s, v) => s + v, 0) / a.length);
  // a lean is held still at the middle of it: the frame must not wander
  if (Math.max(...path1) - Math.min(...path1) > W * LEAN || Math.max(...path1) - Math.min(...path1) < w * .012) path1 = [median(grid)];
  const knots = path1.filter((_, i) => i % 2 === 0 || i === path1.length - 1).map(x => Math.round(clampX(x))), y = Math.round(Math.max(0, Math.min(H - h, median(list.map(p => p.mouth)) - h / 2)));
  let x = String(knots[0]); for (let i = 1; i < knots.length; i++) { const d = knots[i] - knots[i - 1]; if (d) x += (d > 0 ? '+' : '-') + Math.abs(d) + '*clip((t-' + r3((i - 1) * .4) + ')/0.4\\,0\\,1)'; }
  return { w, h, x, y, hair: Math.round((Math.min(...list.map(p => p.hair)) - y) / h * 1920), off: Math.round(Math.max(...grid.map((g, i) => Math.abs(g - (clampX(path1[Math.min(i, path1.length - 1)]) + w / 2))))) };
}

/* Makes cut.mp4. heads(file, from, to): where the face is (Mac), or null. */
async function makeCut({ ffmpeg, files, segs, folder, heads = null, progress = () => { }, cancelled = () => false }) {
  const work = path.join(folder, 'cut-parts'); await fsp.rm(work, { recursive: true, force: true }); await fsp.mkdir(work, { recursive: true });
  try {
    const list = [];
    for (const [i, s] of segs.entries()) {
      if (cancelled()) throw Error('Stopped.'); const f = files[s.file]; let seen = null; if (heads) seen = await heads(f.path, Math.max(0, s.in - .2), s.out + .2).catch(() => null);
      const c = framing(s, f, seen), d = s.frames / FPS, out = path.join(work, String(i).padStart(4, '0') + '.mkv'); s.hair = c.hair; s.crop = { w: c.w, h: c.h, y: c.y }; if (c.off != null) s.off = c.off;
      await ff(ffmpeg, ['-ss', s.in.toFixed(3), '-i', f.path, '-t', (d + .4).toFixed(3), '-map', '0:v:0', '-map', '0:a:0', '-vf', `crop=${c.w}:${c.h}:'${c.x}':${c.y},scale=1080:1920:flags=lanczos:out_color_matrix=bt709:out_range=tv,setsar=1,fps=${FPS},format=yuv420p`, '-frames:v', String(s.frames),
        '-af', `aresample=48000,apad,atrim=0:${d.toFixed(3)},afade=t=in:d=0.015,afade=t=out:st=${Math.max(0, d - .02).toFixed(3)}:d=0.02`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-bf', '0', '-g', '50', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'pcm_s16le', '-ac', '1', out], { cancelled });
      list.push(out); progress({ stage: 'cutting', index: i + 1, total: segs.length });
    }
    const txt = path.join(work, 'list.txt'), raw = path.join(work, 'all.mkv'), out = path.join(folder, 'cut.mp4'); await fsp.writeFile(txt, list.map(f => "file '" + path.basename(f) + "'").join('\n'));
    await ff(ffmpeg, ['-f', 'concat', '-safe', '0', '-i', txt, '-c', 'copy', raw], { cancelled });
    await voiceLevel(ffmpeg, raw, out, cancelled); return out;
  } finally { await fsp.rm(work, { recursive: true, force: true }).catch(() => { }); }
}
// the voice at -14 LUFS, measured first so nothing pumps
async function voiceLevel(ffmpeg, input, out, cancelled) {
  const af = 'highpass=f=70,loudnorm=I=-14:TP=-1.5:LRA=11', m = await measure(ffmpeg, input, af);
  await ff(ffmpeg, ['-i', input, '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-af', af + (m ? `:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true` : '') + ',aresample=48000', '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-movflags', '+faststart', out], { cancelled });
}
const measure = (ffmpeg, file, af) => new Promise(resolve => execFile(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', af + ':print_format=json', '-f', 'null', '-'], { maxBuffer: 8e6 }, (e, o, err) => { try { const s = String(err), j = JSON.parse(s.slice(s.lastIndexOf('{'), s.lastIndexOf('}') + 1)); resolve(/inf/.test(j.input_i) ? null : j); } catch { resolve(null); } }));

/* Footage that is already edited: kept as it is, only made 1080 x 1920 at 25 fps; its own cuts are found for the storyboard. */
async function conform({ ffmpeg, file, info, folder, heads = null, progress = () => { }, cancelled = () => false }) {
  progress({ stage: 'cutting', index: 0, total: 1 }); const out = path.join(folder, 'cut.mp4'), raw = path.join(folder, 'cut-raw.mkv'), n = Math.floor(info.duration * FPS), d = n / FPS, w = 2 * Math.round(Math.min(info.width, info.height * 9 / 16) / 2), h = 2 * Math.round(Math.min(info.height, w * 16 / 9) / 2);
  await ff(ffmpeg, ['-i', file, '-map', '0:v:0', '-map', '0:a:0', '-vf', `crop=${w}:${h},scale=1080:1920:flags=lanczos:out_color_matrix=bt709:out_range=tv,setsar=1,fps=${FPS},format=yuv420p`, '-frames:v', String(n), '-af', `aresample=48000,apad,atrim=0:${d.toFixed(3)}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-bf', '0', '-g', '50', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'pcm_s16le', raw], { cancelled });
  await voiceLevel(ffmpeg, raw, out, cancelled); await fsp.unlink(raw).catch(() => { });
  const cuts = await new Promise(r => execFile(ffmpeg, ['-hide_banner', '-nostats', '-i', out, '-an', '-vf', "scale=180:-2,select='gt(scene,0.16)',showinfo", '-f', 'null', '-'], { maxBuffer: 3e7 }, (e, o, err) => r([...String(err).matchAll(/pts_time:([\d.]+)/g)].map(m => snap(+m[1]))))), edges = [0]; for (const c of cuts) if (c - edges.at(-1) > .4 && d - c > .3) edges.push(c);
  const segs = edges.map((t, i) => ({ t0: t, t1: edges[i + 1] ?? d, kind: i % 2 ? 'close' : 'wide', hair: null }));
  if (heads) { const seen = await heads(out, 0, Math.min(d, 600)).catch(() => null); for (const s of segs) { const l = (seen?.frames || []).filter(f => f.t >= s.t0 && f.t < s.t1 && f.faces?.length).map(f => { const b = f.faces.slice().sort((a, z) => z[2] * z[3] - a[2] * a[3])[0], man = (f.people || []).find(p => b[0] + b[2] / 2 > p[0] && b[0] + b[2] / 2 < p[0] + p[2]); return Math.max(man ? man[1] : 0, b[1] - b[3] * .62) * 1920; }); if (l.length) s.hair = Math.round(Math.min(...l)); } }
  return { file: out, duration: d, segs };
}
module.exports = { about, pcm, keptRanges, speechRuns, editList, wordsOnCut, framing, makeCut, conform, measure, FPS };
