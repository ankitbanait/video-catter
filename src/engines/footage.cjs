'use strict';
// 0.15.5 (A6): a short report on one media file, from one ffmpeg pass: shot changes, sharpness, loudness and how
// much of it is silent. Video is read at 4 frames a second and 320 px wide, so a long file stays quick.
const { spawn } = require('child_process');
function run(ffmpeg, args, limitMs) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { windowsHide: true }); let err = '';
    const timer = setTimeout(() => { p.kill(); reject(Error('The footage report took too long.')); }, limitMs);
    p.stderr.on('data', d => { err += d; if (err.length > 8e6) err = err.slice(-4e6); });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', c => { clearTimeout(timer); c === 0 ? resolve(err) : reject(Error('The footage report failed.')); });
  });
}
const r2 = n => Math.round(n * 100) / 100;
function parse(text, info) {
  const out = {};
  if (info.video) {
    const cuts = [...text.matchAll(/lavfi\.scd\.time=([\d.]+)/g)].map(m => r2(+m[1]));
    out.shot_changes = cuts.length; out.shot_change_times = cuts.slice(0, 60);
    const blur = []; let at = 0; for (const line of text.split(/\r?\n/)) { const t = /pts_time:([\d.]+)/.exec(line); if (t) at = +t[1]; const b = /lavfi\.blur=([\d.]+)/.exec(line); if (b) blur.push([at, +b[1]]); }
    if (blur.length) {
      const vals = blur.map(b => b[1]), avg = vals.reduce((a, b) => a + b, 0) / vals.length, sorted = [...blur].sort((a, b) => b[1] - a[1]);
      out.blur = { average: r2(avg), scale: 'lower is sharper; above 6 looks soft', softest_times: sorted.slice(0, 5).filter(b => b[1] > avg * 1.25).map(b => r2(b[0])) };
    }
  }
  if (info.audio) {
    const I = /I:\s+(-?[\d.]+) LUFS/.exec(text.slice(text.lastIndexOf('Summary:'))); if (I) out.loudness_lufs = +I[1];
    const starts = [...text.matchAll(/silence_start: ([\d.]+)/g)].map(m => +m[1]), ends = [...text.matchAll(/silence_end: ([\d.]+)/g)].map(m => +m[1]);
    let silent = 0; starts.forEach((s, i) => { silent += (ends[i] ?? info.duration) - s; });
    out.silent_percent = info.duration ? Math.round(silent / info.duration * 100) : null;
    out.speech_or_sound = out.silent_percent == null ? null : out.silent_percent > 80 ? 'mostly silent' : out.silent_percent > 35 ? 'some sound' : 'sound most of the time';
  }
  return out;
}
async function report(ffmpeg, file, info) {
  const parts = [], maps = [];
  if (info.video) { parts.push('[0:v:0]fps=4,scale=320:-2,scdet=threshold=12,blurdetect=block_width=32:block_height=32,metadata=mode=print[v]'); maps.push('-map', '[v]'); }
  if (info.audio) { parts.push('[0:a:0]silencedetect=noise=-35dB:d=0.5,ebur128=framelog=quiet[a]'); maps.push('-map', '[a]'); }
  if (!parts.length) return {};
  const text = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-t', '1800', '-filter_complex', parts.join(';'), ...maps, '-f', 'null', '-'], 10 * 60 * 1000);
  return parse(text, info);
}
module.exports = { report, parse };
