'use strict';
// 7 Dec 2026: cut a person out of a stretch of a video (Mac). tools/cutout.swift finds the person in every frame with
// macOS Vision and streams frames with transparency; FFmpeg encodes them as a VP9 WebM with alpha, which the editor plays
// as an ordinary video layer (Chromium shows WebM transparency), so the preview and the export draw the same thing.
const { spawn } = require('child_process');

const LONGEST = 1920;

// Runs the cut-out. `job` is the app's cancel handle ({ cancelled, child }); `report(percent)` gets progress.
function cutOut({ bin, ffmpeg, input, start, end, output, job, report }) {
  return new Promise((resolve, reject) => {
    if (job?.cancelled) return reject(Error('Cancelled'));
    const tool = spawn(bin, [input, start.toFixed(3), end.toFixed(3), String(LONGEST)], { windowsHide: true });
    let enc = null, info = '', toolErr = '', encErr = '', size = null, done = 0, people = -1, finished = 0, failed = null;
    const total = Math.max(1, end - start);
    const stop = () => { try { tool.kill('SIGTERM'); } catch {} try { enc?.kill('SIGTERM'); } catch {} };
    if (job) job.child = { kill: stop };
    const end1 = () => {
      if (++finished < 2) return;
      if (job?.cancelled) return reject(Error('Cancelled'));
      if (failed) return reject(failed);
      if (!done) return reject(Error('No frames could be read from this clip.'));
      if (people === 0) return reject(Error('No person found in this part of the video.'));
      resolve({ frames: done, people, width: size.w, height: size.h });
    };
    tool.on('error', e => { failed = Error('The cut-out tool could not start: ' + e.message); stop(); finished++; end1(); });
    tool.stderr.on('data', d => {
      info += d; toolErr = (toolErr + d).slice(-4000);
      if (!size) {
        const m = info.match(/^size (\d+) (\d+) ([\d.]+)\n/m);
        if (m) {
          size = { w: +m[1], h: +m[2], fps: +m[3] };
          enc = spawn(ffmpeg, ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', size.w + 'x' + size.h, '-r', String(size.fps), '-i', 'pipe:0',
            '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-crf', '30', '-b:v', '0',
            '-g', '12', '-auto-alt-ref', '0', '-an', '-y', output], { windowsHide: true });
          enc.stderr.on('data', x => { encErr = (encErr + x).slice(-4000); });
          enc.stdin.on('error', () => {});
          enc.on('error', e => { failed = Error('FFmpeg could not start: ' + e.message); stop(); });
          enc.on('close', code => { if (code !== 0 && !failed && !job?.cancelled) failed = Error('Encoding failed: ' + encErr.trim().slice(-300)); end1(); });
          tool.stdout.pipe(enc.stdin);
        }
      }
      const f = [...String(d).matchAll(/(?:frame|done) (\d+)/g)].pop();
      if (f && size) { done = +f[1]; report?.(Math.min(99, done / size.fps / total * 100)); }
      const p = String(d).match(/person (\d+)/); if (p) people = +p[1];
    });
    tool.on('close', code => {
      if (code !== 0 && !failed && !job?.cancelled) failed = Error(/no video/.test(toolErr) ? 'This clip has no picture to cut out.' : 'The cut-out stopped: ' + toolErr.trim().split('\n').pop());
      if (!enc) { finished++; }
      end1();
    });
  });
}

module.exports = { cutOut, LONGEST };
