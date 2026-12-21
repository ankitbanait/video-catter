'use strict';
// 0.20 (phase 2): the checks before a film is called done (src/knowledge/checks.md), measured, never guessed.
// One ffmpeg pass reads the picture and the sound of a finished file: frozen stretches (with the caption band left out),
// black or white frames, the first second, loudness, true peak and silences. Optional parts the caller can add:
//   text  - boxes of the text on screen at sampled moments (from the scene page), for safe zone, overlap, size, contrast
//   beats - the planned lines with their times, for reading time
//   words - the words planned and the words heard in the film, for clipped or missing words
// Each check is passed, failed (with times and the fix), warned or skipped (with why). A skipped check is never a pass.
const { spawn, execFile } = require('node:child_process'), fs = require('node:fs');

const r2 = x => Math.round(x * 100) / 100;
// presets by shape of film: hook time, longest still stretch, longest silence inside speech
const LIMITS = { reel: { hook: 1.5, still: 2.5, gap: 0.4 }, other: { hook: 3.5, still: 3.5, gap: 0.8 } };

function ffText(ffmpeg, args, { cancelled = () => false, ok = [0] } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
    p.stderr.on('data', d => { err += d; if (err.length > 4e6) err = err.slice(-2e6); });
    const t = setInterval(() => { if (cancelled()) p.kill('SIGKILL'); }, 300);
    p.on('error', e => { clearInterval(t); reject(e); });
    p.on('close', c => { clearInterval(t); ok.includes(c) ? resolve(err) : reject(Error('The film could not be read for checking (' + (err.trim().split('\n').pop() || c) + ').')); });
  });
}
function probe(text) {
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(text), size = /Stream #\d+:\d+[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/.exec(text);
  // phone videos are stored sideways with a rotation flag; ffmpeg turns the frames upright, so the size is turned too
  const rot = /rotation of (-?[\d.]+) degrees/.exec(text) || /\brotate\s*:\s*(-?\d+)/.exec(text), turn = rot && Math.abs(Math.round(+rot[1])) % 180 === 90;
  const w = size ? +size[1] : 0, h = size ? +size[2] : 0;
  return { duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, width: turn ? h : w, height: turn ? w : h, audio: /Stream #\d+:\d+[^\n]*Audio:/.test(text) };
}
// pairs of start and end from the detect filters' log lines
function spans(text, filter, startKey, endKey) {
  const out = []; let open = null;
  for (const line of text.split('\n')) {
    if (!line.includes(filter)) continue;
    const s = new RegExp(startKey + ':\\s*(-?[\\d.]+)').exec(line), e = new RegExp(endKey + ':\\s*(-?[\\d.]+)').exec(line);
    if (s) open = +s[1];
    if (e && open != null) { out.push([r2(open), r2(+e[1])]); open = null; }
  }
  return { list: out, open };
}

// Reads the file. Returns the raw measures; judge() turns them into the report.
async function measure({ ffmpeg, file, cancelled }) {
  const info = probe(await ffText(ffmpeg, ['-hide_banner', '-i', file], { ok: [0, 1] }).catch(() => ''));
  if (!info.duration) throw Error('The film could not be read for checking.');
  const v = '[0:v]split=3[a][b][c];[a]crop=iw:trunc(ih*0.74/2)*2:0:0,freezedetect=n=-60dB:d=1[o1];[b]blackdetect=d=0.1:pix_th=0.10[o2];[c]negate,blackdetect=d=0.1:pix_th=0.10[o3]';
  const a = info.audio ? ';[0:a]ebur128=peak=true:framelog=quiet,silencedetect=noise=-45dB:d=0.3[o4]' : '';
  const args = ['-hide_banner', '-nostats', '-i', file, '-filter_complex', v + a, '-map', '[o1]', '-f', 'null', '-', '-map', '[o2]', '-f', 'null', '-', '-map', '[o3]', '-f', 'null', '-', ...(info.audio ? ['-map', '[o4]', '-f', 'null', '-'] : [])];
  const text = await ffText(ffmpeg, args, { cancelled });
  const freeze = spans(text, 'freezedetect', 'lavfi.freezedetect.freeze_start', 'lavfi.freezedetect.freeze_end');
  if (freeze.open != null) freeze.list.push([freeze.open, r2(info.duration)]);
  // the filters are numbered in the order of the graph above: blackdetect 3 watches for black, blackdetect 5 (after negate) for white
  const blacks = [], whites = [];
  for (const line of text.split('\n')) { const id = /\[Parsed_blackdetect_(\d+)/.exec(line), b = /black_start:([\d.]+) black_end:([\d.]+)/.exec(line); if (id && b) (id[1] === '3' ? blacks : whites).push([r2(+b[1]), r2(+b[2])]); }
  const sil = spans(text, 'silencedetect', 'silence_start', 'silence_end'); if (sil.open != null) sil.list.push([sil.open, r2(info.duration)]);
  const sum = text.slice(text.lastIndexOf('Summary:'));
  const I = /I:\s+(-?[\d.]+) LUFS/.exec(sum), TP = /Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(sum);
  return { ...info, freezes: freeze.list, blacks, whites, silences: sil.list, loudness: info.audio && I ? +I[1] : null, truePeak: info.audio && TP && TP[1] !== '-inf' ? +TP[1] : null };
}

// Faces and text in the same frames (macOS Vision, native-bin/seeing overlap): 2 a second for short films, fewer for long ones.
function facesAndText({ seeingBin, file, duration }) {
  if (!seeingBin || !fs.existsSync(seeingBin)) return Promise.resolve(null);
  const rate = duration <= 90 ? 2 : duration <= 300 ? 1 : 0.5;
  return new Promise(resolve => execFile(seeingBin, ['overlap', file, String(rate), String(Math.min(600, Math.ceil(duration) + 1))], { timeout: 300000, maxBuffer: 6e7 }, (e, out) => { if (e) return resolve(null); try { resolve(JSON.parse(out)); } catch { resolve(null); } }));
}
// What the sounds, music and pictures in a film are, and whether their rights are known.
// items: [{ name, kind: 'sound'|'music'|'voice'|'picture'|'footage', source: 'app'|'public-domain'|'generated'|'own'|'unknown' }]
// words planned against words heard: share of planned words that were not heard (order kept)
function missingWords(planned, heard) {
  const norm = w => String(w).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
  // numbers are written one way and heard another ("100" or "one hundred"), so they are left out of the comparison
  const NUM = /^(\d[\d.,]*|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|lakhs|crore|crores|million|billion|percent|rs|rupees?)$/;
  // "thank-you", "voice-box" and "cat's" are split the same way on both sides, as a transcriber may hear them as two words
  const split = list => list.flatMap(w => String(w).split(/[-\u2010-\u2015'\u2019\/]+/)).map(norm).filter(w => w && !NUM.test(w));
  const a = split(planned), b = split(heard); if (!a.length) return null;
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return 1 - dp[a.length][b.length] / a.length;
}

// The report. kind: 'reel' (short vertical) or 'other'. text: [{ t, boxes:[{ x, y, w, h, size, caption, contrast, text }] }]
// in film pixels; beats: [{ start, end, text }]; words: { planned:[], heard:[] }; hasSpeech: the film has a voice.
function judge(m, { kind, text = null, beats = null, words = null, hasSpeech = true, captions = false, faces = null, looks = null, rights = null } = {}) {
  const L = LIMITS[kind] || (m.height > m.width ? LIMITS.reel : LIMITS.other), out = [], D = m.duration;
  const add = (id, name, status, detail, extra = {}) => out.push({ id, name, status, detail, ...extra });
  // hook: something moves within the first second, and the first frame is not blank
  { const first = m.freezes.find(f => f[0] <= 0.05), still = first ? first[1] : 0, blankStart = [...m.blacks, ...m.whites].find(b => b[0] <= 0.05 && b[1] > 0.3);
    if (blankStart) add('hook', 'First second', 'fail', 'The film opens on a blank frame for ' + r2(blankStart[1]) + ' s.', { at: [0], fix: 'Start on a full, moving frame.' });
    else if (still > 1) add('hook', 'First second', 'fail', 'Nothing moves for the first ' + r2(still) + ' s.', { at: [0], fix: 'Start with movement on the first frame.' });
    else add('hook', 'First second', 'pass', 'Movement in the first second.'); }
  // frozen picture (the caption band left out)
  { const long = m.freezes.filter(f => f[1] - f[0] > L.still && f[0] > 0.05 && f[1] < D - 0.3);
    if (long.length) add('frozen', 'Frozen picture', 'fail', long.length + ' stretch' + (long.length > 1 ? 'es' : '') + ' with no visible change for more than ' + L.still + ' s (longest ' + r2(Math.max(...long.map(f => f[1] - f[0]))) + ' s).', { at: long.map(f => f[0]), fix: 'Add movement there: a slow drift, a new element or a cut.' });
    else add('frozen', 'Frozen picture', 'pass', 'Something changes at least every ' + L.still + ' s.'); }
  // blank frames mid-film
  { const mid = [...m.blacks.map(b => [...b, 'black']), ...m.whites.map(b => [...b, 'white'])].filter(b => b[0] > 0.3 && b[1] < D - 0.3);
    if (mid.length) add('blank', 'Blank frames', 'fail', mid.length + ' blank (' + [...new Set(mid.map(b => b[2]))].join(', ') + ') stretch' + (mid.length > 1 ? 'es' : '') + ' in the middle of the film.', { at: mid.map(b => b[0]), fix: 'Fill or cut the blank frames.' });
    else add('blank', 'Blank frames', 'pass', 'No black or white frames in the middle.'); }
  // loudness and peak
  if (m.loudness == null) add('loudness', 'Loudness', 'skip', m.audio ? 'The sound could not be measured.' : 'The film has no sound.');
  else { const off = Math.abs(m.loudness + 14), peakBad = m.truePeak != null && m.truePeak > -0.9;
    if (off > 1.5 || peakBad) add('loudness', 'Loudness', 'fail', 'Measured ' + r2(m.loudness) + ' LUFS' + (m.truePeak != null ? ', true peak ' + r2(m.truePeak) + ' dB' : '') + '; the target is -14 LUFS with the peak at or under -1 dB.', { fix: 'Level the whole film to -14 LUFS.', fixable: 'loudness' });
    else add('loudness', 'Loudness', 'pass', r2(m.loudness) + ' LUFS, true peak ' + r2(m.truePeak) + ' dB.'); }
  // dead air: silence at the start, and long silences inside speech
  if (!m.audio) add('dead-air', 'Dead air', 'skip', 'The film has no sound.');
  else if (!hasSpeech) add('dead-air', 'Dead air', 'skip', 'The film has no voice.');
  else { const start = m.silences.find(s => s[0] <= 0.05), inside = m.silences.filter(s => s[0] > 0.05 && s[1] < D - 0.3 && s[1] - s[0] > L.gap), bad = [];
    if (start && start[1] > 0.3) bad.push('silence for the first ' + r2(start[1]) + ' s');
    if (inside.length) bad.push(inside.length + ' pause' + (inside.length > 1 ? 's' : '') + ' longer than ' + L.gap + ' s (longest ' + r2(Math.max(...inside.map(s => s[1] - s[0]))) + ' s)');
    if (bad.length) add('dead-air', 'Dead air', kind === 'reel' || start?.[1] > 0.3 ? 'fail' : 'warn', bad.join('; ') + '.', { at: [...(start && start[1] > 0.3 ? [0] : []), ...inside.map(s => s[0])], fix: 'Tighten the pauses, or fill them with sound.' });
    else add('dead-air', 'Dead air', 'pass', 'No silence over ' + L.gap + ' s inside the speech.'); }
  // text on screen
  if (!text) add('text', 'Text on screen', 'skip', 'Text positions are measured only in films drawn by a style scene.');
  else {
    const W = m.width || 1080, H = m.height || 1920, k = Math.min(W, H) / 1080, vertical = H > W; /* sizes scale with the short side: 1080 on both a reel and a wide film */
    const zone = vertical ? { x0: 0.035 * W, x1: 0.965 * W, y0: 0.06 * H, y1: 0.92 * H } : { x0: 0.05 * W, x1: 0.95 * W, y0: 0.067 * H, y1: 0.915 * H };
    const out1 = [], overlap = [], small = [], band = [], dim = [];
    for (const s of text) {
      const boxes = s.boxes.filter(b => b.w > 2 && b.h > 2);
      for (const b of boxes) {
        if (b.x < 14 || b.y < 14 || b.x + b.w > W - 14 || b.y + b.h > H - 14 || (!b.caption && (b.x < zone.x0 - 2 || b.x + b.w > zone.x1 + 2 || b.y < zone.y0 - 2 || b.y + b.h > zone.y1 + 2))) out1.push([s.t, b.text]);
        if (b.size && b.size < (b.caption ? 48 : 28) * k) small.push([s.t, b.text, Math.round(b.size / k)]);
        if (captions && !b.caption && vertical && b.y + b.h > 0.76 * H && b.y < 0.9 * H) band.push([s.t, b.text]);
        if (b.contrast != null && b.contrast < 3) dim.push([s.t, b.text, r2(b.contrast)]);
      }
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j], w = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x), h = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
        if (w > 0 && h > 0 && w * h > Math.min(a.w * a.h, c.w * c.h) / 3) overlap.push([s.t, a.text + ' / ' + c.text]);
      }
    }
    // each text once (the times are listed with the check), at most four of them
    const show = l => [...new Set(l.map(x => '"' + String(x[1]).slice(0, 30) + '"'))].slice(0, 4).join(', ');
    const times = l => [...new Set(l.map(x => r2(x[0])))];
    add('text-inside', 'Text inside the frame', out1.length ? 'fail' : 'pass', out1.length ? 'Text reaches outside the safe zone: ' + show(out1) + '.' : 'All text sits inside the safe zone.', out1.length ? { at: times(out1), fix: 'Keep text inside the safe zone, at least 14 px from the edges.', fixable: 'scene' } : {});
    add('text-overlap', 'Text overlap', overlap.length ? 'fail' : 'pass', overlap.length ? 'Text blocks cover each other: ' + show(overlap) + '.' : 'No text covers other text.', overlap.length ? { at: times(overlap), fix: 'Move or time the blocks so they do not overlap.', fixable: 'scene' } : {});
    add('text-size', 'Text size', small.length ? 'fail' : 'pass', small.length ? 'Text too small to read on a phone: ' + show(small) + '.' : 'All text is large enough.', small.length ? { at: times(small), fix: 'Captions at least 48 px and other text at least 28 px on a 1080 px wide frame.', fixable: 'scene' } : {});
    if (captions && vertical) add('caption-band', 'Caption band', band.length ? 'fail' : 'pass', band.length ? 'Scene text sits where the captions go: ' + show(band) + '.' : 'The caption band is free.', band.length ? { at: times(band), fix: 'Keep scene text out of 76 to 90 percent of the height.', fixable: 'scene' } : {});
    const measured = text.some(s => s.boxes.some(b => b.contrast != null));
    add('text-contrast', 'Text contrast', !measured ? 'skip' : dim.length ? 'warn' : 'pass', !measured ? 'Contrast could not be measured.' : dim.length ? 'Text may be hard to read against what is behind it: ' + show(dim) + '.' : 'Text stands out from what is behind it.', dim.length ? { at: times(dim), fix: 'Give the text a darker or lighter background, or a stronger colour.' } : {});
  }
  // captions and titles over a face (measured on the finished picture)
  if (!faces) add('face', 'Faces clear', 'skip', 'Faces are found only on a Mac (Vision).');
  else { const fr = faces.frames || [], withFace = fr.filter(f => f.faces?.length), hit = [];
    for (const f of withFace) for (const fc of f.faces) { const area = fc[2] * fc[3]; let cover = 0; for (const t of f.texts || []) { const w = Math.min(fc[0] + fc[2], t[0] + t[2]) - Math.max(fc[0], t[0]), h = Math.min(fc[1] + fc[3], t[1] + t[3]) - Math.max(fc[1], t[1]); if (w > 0 && h > 0) cover += w * h; } if (area > 0 && cover / area > 0.03) { hit.push(f.t); break; } }
    if (!withFace.length) add('face', 'Faces clear', 'pass', 'No faces in the film.');
    else add('face', 'Faces clear', hit.length ? 'fail' : 'pass', hit.length ? 'Text covers a face in ' + hit.length + ' of ' + withFace.length + ' measured frames with a face.' : 'No text covers a face (' + withFace.length + ' frames with a face measured).', hit.length ? { at: [...new Set(hit.map(r2))].slice(0, 8), fix: 'Move the captions or titles off the face (lower, or to the side).' } : {}); }
  // variety: the shots do not look alike three times running (from one small picture per shot)
  if (!looks?.length || looks.length < 3) add('variety', 'Variety', 'skip', 'Variety is judged from the shots of a style film.');
  else { const same = []; for (let i = 2; i < looks.length; i++) if (looks[i].same && looks[i - 1].same) same.push(looks[i - 2].t);
    add('variety', 'Variety', same.length ? 'warn' : 'pass', same.length ? 'Three shots in a row look almost the same.' : 'The shots look different from one another.', same.length ? { at: same.map(r2), fix: 'Change the picture, the framing or the colour of one of them.' } : {}); }
  // rights: every sound, music and picture has a known source
  if (!rights) add('rights', 'Sources of sounds and pictures', 'skip', 'Not known for this film.');
  else { const unknown = rights.filter(x => x.source === 'unknown'), own = rights.filter(x => x.source === 'own');
    add('rights', 'Sources of sounds and pictures', unknown.length ? 'fail' : 'pass', unknown.length ? 'The licence of ' + unknown.map(x => '"' + x.name + '"').slice(0, 4).join(', ') + ' is not known.' : rights.length ? rights.length - own.length + ' from Video Catter, public domain or made with your account' + (own.length ? '; ' + own.length + ' of your own files (their rights are yours to check)' : '') + '.' : 'No outside sounds or pictures.', unknown.length ? { fix: 'Replace it with a sound from the library, or one whose licence you know.' } : {}); }
  // reading time per planned line
  if (!beats?.length) add('reading', 'Reading time', 'skip', 'No planned lines to time.');
  else { const short = beats.filter(b => b.text && (b.end - b.start) < 0.4 + 0.2 * String(b.text).trim().split(/\s+/).length);
    add('reading', 'Reading time', short.length ? 'warn' : 'pass', short.length ? short.length + ' line' + (short.length > 1 ? 's are' : ' is') + ' on screen too briefly to read: ' + short.slice(0, 3).map(b => '"' + String(b.text).slice(0, 30) + '"').join(', ') + '.' : 'Every line stays long enough to read.', short.length ? { at: short.map(b => r2(b.start)), fix: 'Hold each line 0.4 s plus 0.2 s per word, or shorten it.' } : {}); }
  // words
  if (!words?.planned?.length) add('words', 'Words', 'skip', 'No planned words to compare.');
  else if (!words.heard) add('words', 'Words', 'skip', 'The film could not be transcribed.');
  else { const miss = missingWords(words.planned, words.heard) ?? 0, compared = words.planned.filter(w => /\p{L}/u.test(w)).length, count = Math.round(miss * compared), bad = miss > 0.08 && count >= 2;
    // a transcriber mishears a word now and then, so one word alone, or a few percent, is something to look at, not a failure
    add('words', 'Words', bad ? 'fail' : miss > 0 ? 'warn' : 'pass', miss > 0 ? count + ' of ' + compared + ' planned words were not heard as written (' + Math.round(miss * 100) + ' percent).' : 'Every planned word is heard.', bad ? { fix: 'Check the voice for clipped or missing words.' } : {}); }
  const failed = out.filter(c => c.status === 'fail').length, warned = out.filter(c => c.status === 'warn').length, skipped = out.filter(c => c.status === 'skip').length;
  return { at: new Date().toISOString(), duration: r2(D), size: m.width + 'x' + m.height, summary: failed ? failed + ' to fix' + (warned ? ', ' + warned + ' to look at' : '') : warned ? 'Passed, ' + warned + ' to look at' : 'All measured checks passed', passed: !failed, counts: { pass: out.filter(c => c.status === 'pass').length, fail: failed, warn: warned, skip: skipped }, checks: out, fixed: [] };
}

// Levels the sound of a finished film to -14 LUFS with the true peak under -1 dB: one measured gain for the whole film
// (nothing pumps), and a limiter only on the few peaks the gain would push over. The picture is copied.
async function levelLoudness({ ffmpeg, file, out, cancelled }) {
  const m = await measure({ ffmpeg, file, cancelled }); if (m.loudness == null) throw Error('The film has no sound to level.');
  const gain = Math.max(-30, Math.min(30, -14 - m.loudness));
  await ffText(ffmpeg, ['-hide_banner', '-nostats', '-y', '-i', file, '-map', '0:v?', '-map', '0:a', '-c:v', 'copy', '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.79:attack=1:release=60:level=false`, '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { cancelled });
  return out;
}

async function checkFilm({ ffmpeg, file, cancelled, seeingBin = null, ...opts }) { const m = await measure({ ffmpeg, file, cancelled }); const faces = opts.faces || await facesAndText({ seeingBin, file, duration: m.duration }), report = judge(m, { ...opts, faces }); Object.defineProperty(report, 'facesMeasured', { value: faces, enumerable: false }); return report; }
module.exports = { checkFilm, measure, probe, judge, levelLoudness, missingWords, facesAndText, LIMITS };
