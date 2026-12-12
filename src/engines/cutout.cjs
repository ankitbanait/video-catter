'use strict';
// 7 Dec 2026: cut a person out of a stretch of a video (Mac). tools/cutout.swift finds the person in every frame with
// macOS Vision and streams frames with transparency; FFmpeg encodes them as a VP9 WebM with alpha, which the editor plays
// as an ordinary video layer (Chromium shows WebM transparency), so the preview and the export draw the same thing.
// 7 Dec 2026: on Windows (cutOutModel) the person is found with the MODNet model (Apache-2.0, resources/win/models/modnet.onnx,
// placed and checked by the Windows build) through onnxruntime, which the app already uses for background removal.
const { spawn } = require('child_process');

const LONGEST = 1920;
// FFmpeg reads raw frames with transparency from its input and writes a VP9 WebM that keeps it (both engines).
const encodeArgs = (w, h, fps, pixFmt, output) => ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', pixFmt, '-s', w + 'x' + h, '-r', String(fps), '-i', 'pipe:0',
  '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-crf', '30', '-b:v', '0',
  '-g', '12', '-auto-alt-ref', '0', '-an', '-y', output];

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
          enc = spawn(ffmpeg, encodeArgs(size.w, size.h, size.fps, 'bgra', output), { windowsHide: true });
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

// The model's input: the shorter side 512 pixels, both sides a multiple of 32 (as MODNet's own demo prepares frames).
// 0.15.5 (W3, option A): 384 by default, about half the work of 512, with edges that still hold up after enlarging.
function modelSize(w, h, short = 384) {
  const k = short / Math.min(w, h), r = x => Math.max(32, Math.round(x * k / 32) * 32);
  return [r(w), r(h)];
}

// Windows (and any system without Vision): FFmpeg decodes the stretch (turned upright, longest side at most LONGEST),
// each frame is shrunk for MODNet, its matte is enlarged back and becomes the frame's transparency, and a second FFmpeg
// encodes the result. One frame is in flight at a time, so memory stays flat. `allowEmpty` (tests only) accepts a clip
// with no person in it.
// 0.15.5 (W3): option A, a frame that barely differs from the one before (a still shot) reuses its matte, at most 3 in a
// row; the model uses every core but one. Option B, a trial: on Windows the model first runs on the graphics chip
// (DirectML). Its first matte is compared with the processor's; if they differ, or the chip fails at any point, the
// rest runs on the processor. `gpu:false` turns the trial off.
const SAME_FRAME = 1.2, MAX_REUSE = 3;
function frameDiff(a, b) { if (!a || !b || a.length !== b.length) return Infinity; let d = 0, n = 0; for (let i = 0; i < a.length; i += 7) { d += Math.abs(a[i] - b[i]); n++; } return d / n; }
function maskDiff(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; }
function cutOutModel({ model, ffmpeg, input, start, end, output, job, report, allowEmpty = false, gpu = process.platform === 'win32', short = 384 }) {
  return new Promise((resolve, reject) => {
    if (job?.cancelled) return reject(Error('Cancelled'));
    let ort, sharp;
    try { ort = require('onnxruntime-node'); sharp = require('sharp'); sharp.cache(false); }
    catch (e) { return reject(Error('Cut out is not included in this build.')); }
    const scale = "scale='if(gte(iw,ih),min(" + LONGEST + ",iw),-2)':'if(gte(iw,ih),-2,min(" + LONGEST + ",ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2";
    const dec = spawn(ffmpeg, ['-hide_banner', '-nostats', '-ss', start.toFixed(3), '-t', (end - start).toFixed(3), '-i', input, '-map', '0:v:0',
      '-vf', scale, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { windowsHide: true });
    let enc = null, session = null, cpuSession = null, gpuSession = null, provider = 'cpu', checked = false, prevSmall = null, prevAlpha = null, prevPerson = false, reused = 0, reusedTotal = 0, size = null, decErr = '', encErr = '', failed = null, settled = false, frames = 0, people = 0, busy = false, decoded = false, ended = false;
    const chunks = []; let have = 0;   // decoded bytes waiting, kept as FFmpeg's chunks until a whole frame is there
    const take = n => { const f = Buffer.allocUnsafe(n); let at = 0; while (at < n) { const c = chunks[0], k = Math.min(c.length, n - at); c.copy(f, at, 0, k); at += k; if (k === c.length) chunks.shift(); else chunks[0] = c.subarray(k); } have -= n; return f; };
    const total = Math.max(0.1, end - start);
    // closing the pipes matters: a decoder waiting on a full pipe would not act on the signal, and would be left running
    const end1 = p => { if (!p || p.exitCode != null || p.signalCode) return; try { p.stdin?.destroy(); p.stdout?.destroy(); p.kill(); } catch {} setTimeout(() => { if (p.exitCode == null && !p.signalCode) try { p.kill('SIGKILL'); } catch {} }, 2000).unref(); };
    const stop = () => { end1(dec); end1(enc); };
    if (job) job.child = { kill: stop };
    const finish = err => {
      if (settled) return; settled = true;
      if (err) { stop(); return reject(job?.cancelled ? Error('Cancelled') : err); }
      if (!frames) return reject(Error('No frames could be read from this clip.'));
      if (!people && !allowEmpty) return reject(Error('No person found in this part of the video.'));
      resolve({ frames, people, width: size.w, height: size.h, provider, reused: reusedTotal });
    };
    const fail = e => { failed ??= e; finish(failed); };
    dec.on('error', e => fail(Error('FFmpeg could not start: ' + e.message)));
    // the size and rate of the frames FFmpeg sends: the video line after "Output #0"
    dec.stderr.on('data', d => {
      decErr = (decErr + d).slice(-8000);
      if (size) return;
      const out = decErr.slice(decErr.indexOf('Output #0')), m = decErr.includes('Output #0') && /Video: rawvideo.*?, (\d{2,5})x(\d{2,5})\b.*?([\d.]+) fps/.exec(out);
      if (!m) return;
      size = { w: +m[1], h: +m[2], fps: +m[3] || 30 };
      const [mw, mh] = modelSize(size.w, size.h, short);
      size.mw = mw; size.mh = mh;
      enc = spawn(ffmpeg, encodeArgs(size.w, size.h, size.fps, 'rgba', output), { windowsHide: true });
      enc.stderr.on('data', x => { encErr = (encErr + x).slice(-4000); });
      enc.stdin.on('error', () => {});
      enc.on('error', e => fail(Error('FFmpeg could not start: ' + e.message)));
      enc.on('close', code => { if (code !== 0) return fail(Error('Encoding failed: ' + encErr.trim().slice(-300))); if (!failed) finish(null); });
      pump();
    });
    dec.stdout.on('data', d => { chunks.push(d); have += d.length; if (have > 64 * 1024 * 1024) dec.stdout.pause(); pump(); });
    dec.on('close', code => {
      decoded = true;
      if (code !== 0 && !failed && !job?.cancelled) return fail(Error('The video could not be read: ' + decErr.trim().split('\n').pop()));
      if (!size) return fail(Error('No frames could be read from this clip.'));
      pump();
    });
    async function pump() {
      if (busy || ended || !size || failed || settled) return;
      const bytes = size.w * size.h * 3;
      busy = true;
      try {
        if (!session) {
          const threads = Math.max(1, require('node:os').cpus().length - 1), base = { intraOpNumThreads: threads, graphOptimizationLevel: 'all' };
          cpuSession = await ort.InferenceSession.create(model, { ...base, executionProviders: ['cpu'] });
          if (gpu) try { gpuSession = await ort.InferenceSession.create(model, { ...base, executionProviders: ['dml'] }); } catch { gpuSession = null; }
          session = gpuSession || cpuSession; provider = gpuSession ? 'dml' : 'cpu';
        }
        while (have >= bytes && !failed) {
          if (job?.cancelled) return fail(Error('Cancelled'));
          const frame = take(bytes);
          if (have < 16 * 1024 * 1024) dec.stdout.resume();
          const rgba = await matteFrame(frame);
          if (!enc.stdin.write(rgba)) await new Promise(r => enc.stdin.once('drain', r));
          frames++; report?.(Math.min(99, frames / size.fps / total * 100));
        }
        if (decoded && have < bytes) { ended = true; enc.stdin.end(); }
      } catch (e) { fail(Error('The cut-out stopped: ' + (e.message || e))); }
      finally { busy = false; }
      if (!failed && !ended && (have >= bytes || decoded)) pump();
    }
    async function matteFrame(frame) {
      const { w, h, mw, mh } = size, raw = { raw: { width: w, height: h, channels: 3 } };
      const small = await sharp(frame, raw).resize(mw, mh, { fit: 'fill' }).raw().toBuffer();
      if (prevAlpha && reused < MAX_REUSE && frameDiff(small, prevSmall) < SAME_FRAME) { reused++; reusedTotal++; if (prevPerson) people++; return sharp(frame, raw).joinChannel(prevAlpha, { raw: { width: w, height: h, channels: 1 } }).raw().toBuffer(); }
      reused = 0;
      const n = mw * mh, t = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) t[c * n + i] = small[i * 3 + c] / 127.5 - 1;   // (x / 255 - 0.5) / 0.5
      const feed = () => ({ [cpuSession.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, mh, mw]) });
      let pred;
      if (session === gpuSession) {
        try { const o = await gpuSession.run(feed()); pred = o[gpuSession.outputNames[0]].data; }
        catch { session = cpuSession; provider = 'cpu (graphics chip failed)'; }
        if (pred && !checked) { checked = true; const o = await cpuSession.run(feed()), ref = o[cpuSession.outputNames[0]].data; if (maskDiff(pred, ref) > 0.01) { session = cpuSession; provider = 'cpu (graphics chip differed)'; pred = ref; } }
      }
      if (!pred) { const o = await cpuSession.run(feed()); pred = o[cpuSession.outputNames[0]].data; }
      const mask = Buffer.alloc(n);
      let cover = 0;
      // MODNet leaves a faint haze of the background around hair; a gentle curve clears the lowest values and firms up the rest
      const LO = 0.2, HI = 0.85;   // chosen by comparing curly hair against the Mac result
      for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, Math.round((pred[i] - LO) / (HI - LO) * 255))); mask[i] = v; if (v > 127) cover++; }
      prevPerson = cover * 200 > n; if (prevPerson) people++;   // a person covers more than 0.5% of the frame (as on the Mac)
      const alpha = await sharp(mask, { raw: { width: mw, height: mh, channels: 1 } }).resize(w, h, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
      prevSmall = small; prevAlpha = alpha;
      return sharp(frame, raw).joinChannel(alpha, { raw: { width: w, height: h, channels: 1 } }).raw().toBuffer();
    }
  });
}

module.exports = { cutOut, cutOutModel, modelSize, LONGEST };
