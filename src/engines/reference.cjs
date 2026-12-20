'use strict';
// 0.20 (phase 4): reading a reference video so a film can be made like it (src/knowledge/craft/reference.md).
// Code measures, the AI judges: this file finds the shots, how much each moves, where faces and text are, the pacing,
// loudness, tempo and the spoken words, and draws contact sheets (two frames per shot). The AI then writes the recipe
// from these facts. Everything runs on this computer; nothing is uploaded. A reference is read once and kept.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto'), { spawn, execFile } = require('node:child_process');
const A = require('./analysis-v20.cjs'), FC = require('./film-checks.cjs');

const MAX_SECONDS = 600, FPS = 10, SW = 64;
const r2 = x => Math.round(x * 100) / 100, r1 = x => Math.round(x * 10) / 10;
const median = l => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

function run(bin, args, { cancelled = () => false, raw = false } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true }), out = [], err = [];
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { if (err.length < 400) err.push(d); });
    const t = setInterval(() => { if (cancelled()) p.kill('SIGKILL'); }, 300);
    p.on('error', e => { clearInterval(t); reject(e); });
    p.on('close', c => { clearInterval(t); if (cancelled()) return reject(Error('Stopped.')); c === 0 ? resolve(raw ? Buffer.concat(out) : Buffer.concat(out).toString('utf8')) : reject(Error('The reference could not be read (' + (Buffer.concat(err).toString().trim().split('\n').pop() || c) + ').')); });
  });
}

// Shots from the picture: cuts where the picture jumps, long shots split at 8 s so each part can be read.
function shotsOf(series, duration) {
  const cuts = A.shotChanges(series).map(c => c.time).filter(t => t > 0.2 && t < duration - 0.2), edges = [0, ...cuts, duration], shots = [];
  for (let i = 0; i < edges.length - 1; i++) {
    let a = edges[i]; const b = edges[i + 1];
    while (b - a > 8.5) { shots.push([a, a + 8]); a += 8; }
    if (b - a > 0.05) shots.push([a, b]);
  }
  return { cuts, shots: shots.map(([a, b]) => { const from = Math.floor(a * FPS), to = Math.max(from + 1, Math.floor(b * FPS)), m = series.motion.slice(Math.min(to - 1, from + 2), to), motion = median(m); /* the cut frame itself is left out */
    return { start: r2(a), end: r2(b), seconds: r2(b - a), motion: r1(motion), movement: motion < 1.5 ? 'still' : motion < 6 ? 'some movement' : 'lots of movement' }; }) };
}

async function analyseReference({ ffmpeg, file, outDir, sharp = null, seeingBin = null, speechWords = null, cancelled = () => false, progress = () => { } }) {
  await fsp.mkdir(outDir, { recursive: true });
  progress('Measuring the picture and sound');
  const m = await FC.measure({ ffmpeg, file, cancelled }), D = Math.min(m.duration, MAX_SECONDS);
  // 1. the picture, small and grey, ten frames a second
  const SH = Math.max(2, Math.round(SW * (m.height || 16) / (m.width || 9) / 2) * 2);
  const raw = await run(ffmpeg, ['-v', 'error', '-t', String(D), '-i', file, '-an', '-vf', `fps=${FPS},scale=${SW}:${SH},format=gray`, '-f', 'rawvideo', 'pipe:1'], { cancelled, raw: true });
  const frames = []; for (let i = 0; i + SW * SH <= raw.length; i += SW * SH) frames.push(new Uint8Array(raw.buffer, raw.byteOffset + i, SW * SH));
  const series = A.pictureSeries(frames, SW, SH, FPS), { cuts, shots } = shotsOf(series, D);
  // 2. faces and text on screen (macOS Vision)
  progress('Looking for faces and text');
  let ft = null; if (seeingBin && fs.existsSync(seeingBin)) ft = await new Promise(res => execFile(seeingBin, ['overlap', file, D <= 120 ? '2' : '1', String(Math.ceil(D) + 1)], { timeout: 600000, maxBuffer: 8e7 }, (e, out) => { if (e) return res(null); try { res(JSON.parse(out)); } catch { res(null); } }));
  const fr = ft?.frames || [], at = t => fr.filter(f => f.t >= t[0] && f.t < t[1]);
  for (const s of shots) { const in1 = at([s.start, s.end]); s.face = in1.some(f => f.faces?.length); s.text = in1.some(f => f.texts?.length); }
  const textFrames = fr.filter(f => f.texts?.length), band = y => y < 0.33 ? 'top' : y < 0.66 ? 'middle' : 'bottom', bands = { top: 0, middle: 0, bottom: 0 };
  for (const f of textFrames) for (const t of f.texts) bands[band(t[1] + t[3] / 2)]++;
  const firstText = textFrames.length ? textFrames[0].t : null;
  // 3. sound: tempo of the music, and the spoken words
  progress('Listening to the sound');
  let bpm = null; try { const b = await require('./beats.cjs').detect(ffmpeg, file); bpm = b?.bpm ? Math.round(b.bpm) : b?.tempo ? Math.round(b.tempo) : null; } catch { }
  let words = []; if (speechWords && m.audio) { const wav = path.join(outDir, 'speech.wav'); try { await run(ffmpeg, ['-v', 'error', '-y', '-t', String(D), '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav], { cancelled }); words = await speechWords(wav).catch(() => []); } catch { } finally { await fsp.unlink(wav).catch(() => { }); } }
  const spoken = words.length ? words[words.length - 1].end - words[0].start : 0, gaps = words.slice(1).map((w, i) => w.start - words[i].end);
  // 4. two frames per shot, on contact sheets of up to 24 shots
  progress('Drawing the contact sheets');
  const sheets = [];
  if (sharp) {
    const pick = shots.slice(0, 96), cells = [];
    for (const [i, s] of pick.entries()) for (const k of [0.15, 0.85]) {
      if (cancelled()) throw Error('Stopped.');
      const t = s.start + (s.end - s.start) * k, buf = await run(ffmpeg, ['-v', 'error', '-ss', String(r2(t)), '-i', file, '-frames:v', '1', '-vf', 'scale=240:-2', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1'], { cancelled, raw: true }).catch(() => null);
      if (buf?.length) { const meta = await sharp(buf).metadata(); cells.push({ buf, w: meta.width, h: meta.height, label: (i + 1) + (k < 0.5 ? 'a' : 'b') + ' ' + r1(t) + 's' }); }
    }
    for (let i = 0; i < cells.length; i += 48) {
      const part = cells.slice(i, i + 48), cols = 8, w = Math.max(...part.map(c => c.w)), h = Math.max(...part.map(c => c.h)), rows = Math.ceil(part.length / cols), gap = 4;
      const tag = text => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="20"><rect width="96" height="20" rx="3" fill="#000" fill-opacity="0.7"/><text x="48" y="14" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#fff" text-anchor="middle">${text}</text></svg>`);
      const layers = part.flatMap((c, j) => { const left = (j % cols) * (w + gap), top = Math.floor(j / cols) * (h + gap); return [{ input: c.buf, left, top }, { input: tag(c.label), left: left + 4, top: top + 4 }]; });
      const f = path.join(outDir, 'sheet-' + (sheets.length + 1) + '.jpg');
      await sharp({ create: { width: cols * w + (cols - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#202020' } }).composite(layers).jpeg({ quality: 72 }).toFile(f);
      sheets.push(f);
    }
  }
  const lens = shots.map(s => s.seconds), shape = !m.width ? '' : m.height > m.width * 1.2 ? '9:16' : m.width > m.height * 1.2 ? '16:9' : '1:1';
  const firstMove = series.motion.findIndex(v => v > 1.5);
  const out = {
    name: path.basename(file), measured: new Date().toISOString(), duration: r2(m.duration), shape, size: m.width + 'x' + m.height,
    pacing: { shots: shots.length, cuts: cuts.length, average_shot: r2(D / Math.max(1, shots.length)), median_shot: r2(median(lens)), longest_shot: r2(Math.max(0, ...lens)), cuts_per_10s: r2(cuts.length / Math.max(1, D) * 10), still_stretches: m.freezes.filter(f => f[1] - f[0] > 2.5).length },
    hook: { first_cut: cuts.length ? cuts[0] : null, moves_in_first_second: firstMove >= 0 && firstMove / FPS <= 1, first_text: firstText, first_word: words.length ? r2(words[0].start) : null, text_by_1_5s: firstText != null && firstText <= 1.5 },
    picture: ft ? { faces_share: r2(fr.filter(f => f.faces?.length).length / Math.max(1, fr.length)), text_share: r2(textFrames.length / Math.max(1, fr.length)), text_where: bands, measured_frames: fr.length } : null,
    sound: { loudness: m.loudness, true_peak: m.truePeak, tempo_bpm: bpm, speech: words.length ? { words: words.length, words_per_second: r2(words.length / Math.max(0.1, spoken)), longest_pause: r2(Math.max(0, ...gaps)), pauses_over_0_4s: gaps.filter(g => g > 0.4).length, transcript: words.map(w => w.text).join(' ').slice(0, 3000) } : null, silences: m.silences.length },
    shots, sheets
  };
  await fsp.writeFile(path.join(outDir, 'analysis.json'), JSON.stringify(out, null, 1));
  return out;
}

// The measured facts in a few lines, for a model that writes the recipe (it cannot watch the video).
function summary(a) {
  const L = [`Reference "${a.name}": ${a.duration} s, ${a.shape || a.size}.`,
    `Pacing: ${a.pacing.shots} shots, average ${a.pacing.average_shot} s (median ${a.pacing.median_shot} s, longest ${a.pacing.longest_shot} s), ${a.pacing.cuts_per_10s} cuts per 10 s.`,
    `Opening: first cut at ${a.hook.first_cut ?? 'none'} s; ${a.hook.moves_in_first_second ? 'moves in the first second' : 'still for the first second'}; first text at ${a.hook.first_text ?? 'none'} s; first word at ${a.hook.first_word ?? 'none'} s.`];
  if (a.picture) L.push(`Picture: a face in ${Math.round(a.picture.faces_share * 100)} percent of the film, text on screen in ${Math.round(a.picture.text_share * 100)} percent (mostly ${Object.entries(a.picture.text_where).sort((x, y) => y[1] - x[1])[0]?.[0] || 'nowhere'}).`);
  L.push(`Sound: ${a.sound.loudness != null ? a.sound.loudness + ' LUFS' : 'no sound'}${a.sound.tempo_bpm ? ', music about ' + a.sound.tempo_bpm + ' BPM' : ''}${a.sound.speech ? ', speech ' + a.sound.speech.words_per_second + ' words a second, longest pause ' + a.sound.speech.longest_pause + ' s' : ', no speech found'}.`);
  L.push('Shots (start-end s, movement in the picture, face, text): ' + a.shots.slice(0, 40).map((s, i) => `${i + 1}: ${s.start}-${s.end} ${s.movement}${s.face ? ', face' : ''}${s.text ? ', text' : ''}`).join('; ') + (a.shots.length > 40 ? '; …' : '') + '.');
  if (a.sound.speech?.transcript) L.push('What is said: ' + a.sound.speech.transcript.slice(0, 1200));
  return L.join('\n');
}

const keyOf = async file => { const st = await fsp.stat(file); return crypto.createHash('sha256').update(file + '|' + st.size + '|' + st.mtimeMs).digest('hex').slice(0, 16); };
module.exports = { analyseReference, summary, shotsOf, keyOf };
