'use strict';
// 0.15.5 (N1, N4, N6, N7): a clip's range is made into a new media file with FFmpeg: stabilised, coloured with a
// LUT exactly, reversed, re-pitched or equalised. The original file is never changed; the clip then points at the
// new file. Only FFmpeg filters in the bundled build are used (deshake, lut3d, reverse, areverse, asetrate, atempo,
// equalizer, highpass, bass, treble).
const { ffTime } = require('./fftime.cjs');
const OPS = ['stabilise', 'lut', 'reverse', 'pitch', 'eq'];
const EQ = {
  voice: 'highpass=f=80,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=1:g=3',
  bass: 'bass=g=6:f=110',
  'less-bass': 'highpass=f=120',
  bright: 'treble=g=4:f=6000',
  warm: 'bass=g=3:f=200,treble=g=-3:f=7000',
  phone: 'highpass=f=400,lowpass=f=3400',
};
const MAX = { reverse: 60, default: 900 };
// A path inside a filter argument: backslashes become slashes, and ':' '\'' are escaped (Windows drive letters).
const filterPath = p => String(p).replace(/\\/g, '/').replace(/([:'\\])/g, '\\$1');
// Checks a .cube file: a size line and that many cubed rows of three numbers.
function checkCube(text) {
  const t = String(text || ''); if (t.length > 20 * 1024 * 1024) throw Error('This LUT file is too large.');
  const m = /^\s*LUT_3D_SIZE\s+(\d+)/m.exec(t); if (!m) throw Error('Use a 3D .cube LUT file.');
  const n = +m[1]; if (n < 2 || n > 128) throw Error('This LUT size is not supported.');
  const rows = t.split(/\r?\n/).filter(l => /^\s*[-+]?[\d.]+(e[-+]?\d+)?\s+[-+]?[\d.]+(e[-+]?\d+)?\s+[-+]?[\d.]+(e[-+]?\d+)?\s*$/i.test(l)).length;
  if (rows !== n ** 3) throw Error('This LUT file is incomplete.');
  return n;
}
function args({ op, opts = {}, input, output, start, end, hasAudio, sampleRate = 48000, lutFile, width, height, audioOnly = false, encoder = 'libx264' }) {
  if (!OPS.includes(op)) throw Error('Unknown change.');
  const len = end - start; if (!(len > 0.05)) throw Error('The clip is too short.');
  if (len > (MAX[op] || MAX.default)) throw Error(op === 'reverse' ? 'Reverse works on up to 60 seconds. Split the clip first.' : 'This works on up to 15 minutes. Split the clip first.');
  let vf = null, af = null;
  if (op === 'stabilise') {
    const k = Math.max(1, Math.min(100, +opts.strength || 50)) / 100, r = 16 * Math.max(1, Math.min(4, Math.round(1 + 3 * k))), z = 1 + 0.04 + 0.08 * k;
    vf = `deshake=rx=${r}:ry=${r}:edge=clamp,crop=iw/${z.toFixed(3)}:ih/${z.toFixed(3)},scale=${width > 1 && height > 1 ? Math.round(width / 2) * 2 + ':' + Math.round(height / 2) * 2 : 'trunc(iw*' + z.toFixed(3) + '/2)*2:-2'}:flags=lanczos`;
  } else if (op === 'lut') { if (!lutFile) throw Error('Choose a LUT file.'); const k = Math.max(0, Math.min(100, opts.strength ?? 100)); vf = k >= 100 ? `lut3d=file='${filterPath(lutFile)}'` : `split[a][b];[b]lut3d=file='${filterPath(lutFile)}'[g];[a][g]blend=all_mode=normal:all_opacity=${(k / 100).toFixed(2)}`; }
  else if (op === 'reverse') { vf = 'reverse'; af = 'areverse'; }
  else if (op === 'pitch') { const n = Math.max(-12, Math.min(12, Math.round(+opts.semitones || 0))); if (!n) throw Error('Choose a pitch change.'); const f = 2 ** (n / 12); af = `asetrate=${Math.round(sampleRate * f)},aresample=${sampleRate},atempo=${(1 / f).toFixed(5)}`; }
  else if (op === 'eq') { af = EQ[opts.preset]; if (!af) throw Error('Choose an EQ preset.'); }
  if (af && !hasAudio) throw Error('This clip has no sound.');
  const a = ['-y', '-v', 'error', '-ss', ffTime(start), '-t', ffTime(len), '-i', input];
  if (audioOnly) { if (vf && op !== 'reverse') throw Error('This works on video clips.'); a.push('-vn'); }
  else if (vf) a.push('-vf', vf + ',format=yuv420p', '-c:v', encoder, ...(encoder === 'libx264' ? ['-preset', 'veryfast', '-crf', '15'] : ['-b:v', '40M'])); else a.push('-c:v', encoder, ...(encoder === 'libx264' ? ['-preset', 'veryfast', '-crf', '15'] : ['-b:v', '40M']), '-pix_fmt', 'yuv420p');
  if (hasAudio) { if (af) a.push('-af', af); a.push('-c:a', 'aac', '-b:a', '256k'); } else a.push('-an');
  if (!audioOnly) a.push('-movflags', '+faststart');
  a.push(output);
  return a;
}
module.exports = { args, checkCube, filterPath, OPS, EQ };
