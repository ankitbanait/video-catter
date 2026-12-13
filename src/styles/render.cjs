'use strict';
const {ffTime:ffTimeV155}=require('../engines/fftime.cjs');
// Round 4, Phase J: renders a style film on this computer. The pack's page draws every frame in a hidden
// window (Electron's own Chromium), frames go to the bundled ffmpeg as raw pixels, one file per shot.
// A shot is rendered again only when it, or a shot next to it (the sheets slide over each other), changed.
// Then the shots are joined, and the voice and the paper sounds are mixed in at -14 LUFS.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto'), { spawn } = require('node:child_process'), { pathToFileURL, fileURLToPath } = require('node:url');

// The pack's paper sounds, made with ffmpeg (collage-skill tools/sfx.sh, MIT): no downloads, no licences.
const SFX = {
  'paper-slide': ['-f', 'lavfi', '-i', 'anoisesrc=color=pink:d=0.42:a=0.9:seed=7', '-af', 'highpass=f=1200,lowpass=f=7500,equalizer=f=3000:t=q:w=1:g=4,afade=t=in:d=0.04,afade=t=out:st=0.12:d=0.3,tremolo=f=22:d=0.5,volume=0.9'],
  'paper-flick': ['-f', 'lavfi', '-i', 'anoisesrc=color=white:d=0.14:a=0.9:seed=3', '-af', 'highpass=f=1800,lowpass=f=9000,afade=t=in:d=0.005,afade=t=out:st=0.02:d=0.12'],
  'paper-tap': ['-f', 'lavfi', '-i', 'anoisesrc=color=brown:d=0.25:a=1:seed=11', '-af', 'lowpass=f=900,highpass=f=60,afade=t=in:d=0.003,afade=t=out:st=0.03:d=0.2,volume=2.2'],
  marker: ['-f', 'lavfi', '-i', 'anoisesrc=color=pink:d=0.6:a=0.8:seed=5', '-af', 'bandpass=f=3800:w=2500,tremolo=f=9:d=0.9,afade=t=in:d=0.03,afade=t=out:st=0.4:d=0.2,volume=1.3'],
  whoosh: ['-f', 'lavfi', '-i', 'anoisesrc=color=pink:d=0.5:a=0.8:seed=2', '-af', 'bandpass=f=900:w=1400,afade=t=in:d=0.2,afade=t=out:st=0.25:d=0.25,volume=1.2'],
  pop: ['-f', 'lavfi', '-i', 'sine=f=520:d=0.09', '-af', 'afade=t=in:d=0.004,afade=t=out:st=0.02:d=0.07,volume=0.9,apad=whole_dur=0.2']
};
const FONTS = [['DM Serif Display', 'DMSerifDisplay-Regular.ttf'], ['Oswald', 'Oswald.ttf'], ['DM Mono', 'DMMono-Medium.ttf'], ['Space Grotesk', 'SpaceGrotesk.ttf'], ['DM Sans', 'DMSans.ttf'], ['Caveat', 'Caveat.ttf']];

function ff(ffmpeg, args, { input, cancelled } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-y', ...args], { windowsHide: true, stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] }); let err = '';
    p.stderr.on('data', d => err = (err + d).slice(-3000)); p.on('error', reject);
    p.on('close', code => code === 0 ? resolve() : reject(Error(cancelled?.() ? 'Stopped.' : (err.trim().split('\n').pop() || 'ffmpeg failed (' + code + ')'))));
    if (input) input(p);
  });
}

/* 0.19: a shot's own number for the pack's layout and colour choices (pack 1.2.0), taken from its id, so moving,
   adding or removing other frames does not change how this one looks */
const shotNumber = id => parseInt(crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 6), 16) % 9973;

function createRenderer({ BrowserWindow, ffmpeg, fontsDir, stylesDir, log = () => { } }) {
  const fontCss = FONTS.map(([name, file]) => fs.existsSync(path.join(fontsDir, file)) ? `@font-face { font-family: "${name}"; src: url("${pathToFileURL(path.join(fontsDir, file)).href}"); font-weight: 100 900; }` : '').join('\n');

  async function sounds() {
    const dir = path.join(stylesDir, 'sfx'); await fsp.mkdir(dir, { recursive: true });
    for (const [name, args] of Object.entries(SFX)) { const f = path.join(dir, name + '.wav'); /* 0.19: the pop is 0.2 s now (the editor places nothing shorter than 0.1 s) */ if (name === 'pop' && fs.existsSync(f) && fs.statSync(f).size < 30000) fs.unlinkSync(f); if (!fs.existsSync(f)) await ff(ffmpeg, [...args, '-ac', '2', '-ar', '48000', f]); }
    return dir;
  }

  // The film the pack page draws: shots with their times, words and pictures.
  function film(job, timing) {
    return {
      shape: job.answers.shape, look: job.plan.look, captions: job.answers.captions, seed: job.seed, fontCss,
      shots: job.plan.shots.map(s => ({ ...s, n: shotNumber(s.id), ...timing[s.id], images: s.images.map(im => ({ src: pathToFileURL(job.images[im.image_id].file).href, role: im.role, kind: im.kind })) }))
    };
  }
  // A shot's file depends on the shot, its neighbours (sheets slide over each other) and the film settings.
  function shotKeys(job, timing, pack) {
    const shots = job.plan.shots, g = { v: pack.version, shape: job.answers.shape, look: job.plan.look, captions: job.answers.captions, seed: job.seed };
    const picture = s => s && s.images.map(im => [im, job.images[im.image_id]?.hash]);
    /* 0.19: a shot's file depends on its own content and its own timing measured from its start (not on where it sits in
       the film), and on the next sheet's paper only, which slides over its last 0.45 s (pack 1.2.0 and later). So a
       changed line, word, picture or shape colour redraws that shot alone; a changed paper also redraws the shot before. */
    const rel = s => { const t = timing[s.id]; return t && { d: +(t.end - t.start).toFixed(3), w: +(t.wordAt - t.start).toFixed(3), words: (t.words || []).map(x => [x.text, +(x.start - t.start).toFixed(3), +(x.end - t.start).toFixed(3)]) }; };
    const own = (/^1\.[01]\./.test(pack.version || '') || !/^\d/.test(pack.version || ''))
      ? (s, i) => [shots[i - 1], timing[shots[i - 1]?.id], picture(shots[i - 1]), s, timing[s.id], picture(s), shots[i + 1], timing[shots[i + 1]?.id], picture(shots[i + 1])] // older packs: sheets overlap both ways
      : (s, i) => [s, rel(s), picture(s), i === 0, shots[i + 1] ? { paper: shots[i + 1].paper || null, n: shotNumber(shots[i + 1].id) } : null];
    return Object.fromEntries(shots.map((s, i) => [s.id, crypto.createHash('sha256').update(JSON.stringify([g, /^1\.[01]\./.test(pack.version || '') ? i : null, own(s, i)])).digest('hex').slice(0, 16)]));
  }

  function containPage(ses, folders, files) {
    const roots = folders.map(d => path.resolve(d) + path.sep), exact = new Set(files.map(u => { try { return path.resolve(fileURLToPath(u)); } catch { return ''; } }));
    const allowed = url => {
      if (/^(data|blob|devtools):/.test(url)) return true;
      if (!url.startsWith('file:')) return false;
      let p; try { p = path.resolve(fileURLToPath(url)); } catch { return false; }
      return exact.has(p) || roots.some(r => p.startsWith(r));
    };
    ses.webRequest.onBeforeRequest((d, cb) => { const ok = allowed(d.url); if (!ok) log('styles: blocked a request from the style page: ' + String(d.url).slice(0, 120)); cb({ cancel: !ok }); });
    ses.setPermissionRequestHandler((wc, perm, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
  }

  async function openPage(pack, filmData) {
    const frame = require('./frame.cjs').frame(filmData.shape), { W, H } = frame;
    // A pack page is downloaded code, so it gets its own in-memory session that can read only its own pack, the app's
    // fonts and this film's pictures: no internet, no other files on the computer, no camera, microphone or screen.
    const RS = require('../engines/render-scale.cjs'), k = RS.renderScale(W, H), { vw, vh } = RS.windowSize(W, H, k);
    const win = new BrowserWindow({ width: vw, height: vh, useContentSize: true, enableLargerThanScreen: true, show: false, backgroundColor: '#000000', webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: RS.offscreen(k), javascript: true, partition: 'vc-style-render' } });
    containPage(win.webContents.session, [pack.dir, fontsDir], filmData.shots.flatMap(s => s.images.map(im => im.src)));
    win.webContents.setAudioMuted(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', e => e.preventDefault());
    await win.loadURL(pathToFileURL(path.join(pack.dir, pack.style.engine?.page || 'engine/film.html')).href);
    win.webContents.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width: vw, height: vh }, viewSize: { width: vw, height: vh }, deviceScaleFactor: k, scale: 1 });
    win.webContents.setFrameRate(60);
    const info = await win.webContents.executeJavaScript(`VVStyle.load(${JSON.stringify(filmData)})`);
    // 0.15.4 (Windows): captures are cut to the page's view (render-scale.cjs frameArea)
    const area = await RS.frameArea(win.webContents);
    return { win, info, W, H, area };
  }

  // Renders the shots that changed and joins the film. progress({stage, shot, index, total, frame, frames, thumb})
  async function render({ job, timing, pack, voiceFile, musicFile, folder, fps = 30, progress = () => { }, cancelled = () => false, only, force = false, reuse = null }) {
    const shotsDir = path.join(folder, 'shots'); await fsp.mkdir(shotsDir, { recursive: true });
    const filmData = film(job, timing), keys = shotKeys(job, timing, pack), shots = job.plan.shots;
    const todo = shots.filter(s => (!only || only.includes(s.id)) && (force || !fs.existsSync(path.join(shotsDir, s.id + '-' + keys[s.id] + '.mp4'))));
    /* 0.19: nothing to draw and the same voice, music and shots as the last mix: the last film is used as it is */
    const mixKey = crypto.createHash('sha256').update(JSON.stringify([keys, shots.map(s => s.id), voiceFile, musicFile, job.answers.narration])).digest('hex').slice(0, 16);
    if (!todo.length && !only && reuse?.file && reuse.mixKey === mixKey && fs.existsSync(reuse.file)) return { file: reuse.file, keys, rendered: [], duration: reuse.duration, warnings: reuse.warnings || [], cueList: reuse.cues || [], mixKey, reused: true };
    let page = null, info = null;
    try {
      if (todo.length) { page = await openPage(pack, filmData); info = page.info; }
      for (const [n, s] of todo.entries()) {
        const t = timing[s.id], f0 = Math.round(t.start * fps), f1 = Math.round(t.end * fps), frames = f1 - f0, out = path.join(shotsDir, s.id + '-' + keys[s.id] + '.mp4'), tmp = out + '.part.mp4';
        const thumbAt = Math.min(f1 - 1, Math.round(Math.min(t.end - 0.1, t.wordAt + 0.6) * fps)); let thumb = null;
        progress({ stage: 'render', shot: s.id, index: n, total: todo.length, frame: 0, frames });
        await ff(ffmpeg, ['-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', page.W + 'x' + page.H, '-framerate', String(fps), '-i', 'pipe:0', '-an', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', '-g', String(fps * 2), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', tmp], {
          cancelled, input: async p => {
            let failed = null; p.stdin.on('error', e => { failed = e; });
            try {
              for (let k = 0; k < frames; k++) {
                if (cancelled()) { p.kill('SIGKILL'); return; }
                await page.win.webContents.executeJavaScript(`VVStyle.seek(${(f0 + k) / fps})`);
                page.win.webContents.invalidate();
                let img = await require('../engines/render-scale.cjs').capture(page.win.webContents, page.W, page.H, page.area);
                if (f0 + k === thumbAt) thumb = img.resize({ width: 320 }).toJPEG(72);
                if (failed) throw failed;
                if (!p.stdin.write(img.toBitmap())) await new Promise(r => p.stdin.once('drain', r));
                if (k % 6 === 0) progress({ stage: 'render', shot: s.id, index: n, total: todo.length, frame: k, frames });
              }
            } catch (e) { log('styles render: ' + e.message); p.kill('SIGKILL'); }
            p.stdin.end();
          }
        });
        if (cancelled()) throw Error('Stopped.');
        await fsp.rename(tmp, out);
        if (thumb) await fsp.writeFile(path.join(shotsDir, s.id + '-' + keys[s.id] + '.jpg'), thumb);
        progress({ stage: 'shot done', shot: s.id, index: n, total: todo.length, thumb: path.join(shotsDir, s.id + '-' + keys[s.id] + '.jpg') });
      }
      if (!info) { page = await openPage(pack, filmData); info = page.info; } // the sound cues come from the page
    } finally { try { page?.win.destroy(); } catch { } }
    if (only) return { keys, rendered: todo.map(s => s.id) };

    // join the shots, then add the voice and the sounds
    progress({ stage: 'mix' });
    const list = path.join(folder, 'shots.txt'), silent = path.join(folder, 'silent.mp4');
    await fsp.writeFile(list, shots.map(s => "file '" + path.join(shotsDir, s.id + '-' + keys[s.id] + '.mp4').replace(/'/g, "'\\''") + "'").join('\n'));
    await ff(ffmpeg, ['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', silent], { cancelled });
    const duration = timing[shots.at(-1).id].end, sfxDir = await sounds(), inputs = ['-i', silent, '-f', 'lavfi', '-t', ffTimeV155(duration), '-i', 'anullsrc=r=48000:cl=stereo'], parts = [], labels = ['[1:a]'];
    let n = 2;
    if (voiceFile) { inputs.push('-i', voiceFile); parts.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${duration}[vo]`); labels.push('[vo]'); n++; }
    /* 0.19: the person's music, looped to the film's length, kept low under a voice, faded out at the end */
    if (musicFile) { inputs.push('-stream_loop', '-1', '-i', musicFile); const fade = Math.max(0, duration - 1.2).toFixed(3); parts.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${duration},volume=${job.answers.narration === 'none' ? '0.55' : '0.16'},afade=t=in:d=0.4,afade=t=out:st=${fade}:d=1.2[mu]`); labels.push('[mu]'); n++; }
    const cues = (info?.cues || []).filter(c => SFX[c[1]] && c[0] < duration - 0.05).slice(0, 180);
    cues.forEach(([t, name, gain], i) => { inputs.push('-i', path.join(sfxDir, name + '.wav')); const ms = Math.max(0, Math.round(t * 1000)); parts.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${(gain * (voiceFile ? 0.28 : 0.4)).toFixed(3)},adelay=${ms}|${ms}[s${i}]`); labels.push(`[s${i}]`); n++; });
    parts.push(`${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0,atrim=0:${duration},loudnorm=I=-14:TP=-1:LRA=9[a]`);
    const out = path.join(folder, 'film.mp4');
    await ff(ffmpeg, [...inputs, '-filter_complex', parts.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', ffTimeV155(duration), '-movflags', '+faststart', out], { cancelled });
    await fsp.unlink(silent).catch(() => { }); await fsp.unlink(list).catch(() => { });
    return { file: out, keys, rendered: todo.map(s => s.id), duration, warnings: info?.warnings || [], cues: cues.length, cueList: cues, mixKey };
  }

  // 0.19: one still per shot for the storyboard, drawn by the same page that renders the film (so it is what you get).
  // Only shots whose still is missing are drawn. Returns { shotId: file }.
  async function stills({ job, timing, pack, folder, cancelled = () => false }) {
    const dir = path.join(folder, 'board'); await fsp.mkdir(dir, { recursive: true });
    const filmData = film(job, timing), g = { v: pack.version, shape: job.answers.shape, look: job.plan.look, captions: job.answers.captions, seed: job.seed };
    const fileOf = (s, i) => path.join(dir, s.id + '-' + crypto.createHash('sha256').update(JSON.stringify([g, /^1\.[01]\./.test(pack.version || '') ? i : i === 0, s, s.images.map(im => job.images[im.image_id]?.hash)])).digest('hex').slice(0, 12) + '.jpg');
    const out = {}, todo = []; job.plan.shots.forEach((s, i) => { const f = fileOf(s, i); out[s.id] = f; if (!fs.existsSync(f)) todo.push([s, f]); });
    if (!todo.length) return out;
    const page = await openPage(pack, filmData), RS = require('../engines/render-scale.cjs');
    try {
      for (const [s, f] of todo) {
        if (cancelled()) break;
        // the frame as it stands once everything has landed; two paints, so the capture is never the frame before
        await page.win.webContents.executeJavaScript(`new Promise(r => { VVStyle.seek(${(timing[s.id].stillAt ?? timing[s.id].end - 0.2).toFixed(3)}); requestAnimationFrame(() => requestAnimationFrame(() => r(1))); })`); page.win.webContents.invalidate();
        await RS.capture(page.win.webContents, page.W, page.H, page.area);
        const img = await RS.capture(page.win.webContents, page.W, page.H, page.area);
        await fsp.writeFile(f, img.resize({ width: page.W >= page.H ? 640 : 400 }).toJPEG(82));
      }
      // keep the folder small: stills of frames that no longer exist go
      const keep = new Set(Object.values(out).map(x => path.basename(x))); for (const n of await fsp.readdir(dir)) if (!keep.has(n)) await fsp.unlink(path.join(dir, n)).catch(() => { });
    } finally { try { page.win.destroy(); } catch { } }
    return out;
  }

  // Splits a finished film back into one file per shot (for "Open in editor"). Shots start on key frames.
  async function splitShots({ file, job, timing, folder, cancelled }) {
    await fsp.mkdir(folder, { recursive: true }); const out = [];
    for (const [i, s] of job.plan.shots.entries()) {
      const t = timing[s.id], f = path.join(folder, String(i + 1).padStart(2, '0') + ' ' + s.word.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 20) + '.mp4');
      // re-encoded, not copied: a copied cut starts at the keyframe before the shot, so clips would overlap in the editor
      await ff(ffmpeg, ['-ss', t.start.toFixed(3), '-i', file, '-t', (t.end - t.start).toFixed(3), '-map', '0:v', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', f], { cancelled });
      out.push(f);
    }
    return out;
  }
  return { render, stills, splitShots, sounds, film, shotKeys, openPage, fontCss };
}
module.exports = { createRenderer, SFX, ff };
