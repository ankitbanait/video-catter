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

/* 0.20: every font a written scene (Animated reels) may use, with the letters each file holds */
const RANGES = { latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', ext: 'U+0100-02AF,U+1E00-1EFF,U+2020,U+20A0-20AB,U+20AD-20CF,U+2C60-2C7F,U+A720-A7FF', deva: 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF' };
const SCENE_FONTS = [['Anton', 'Anton-Regular.ttf'], ['Archivo Black', 'ArchivoBlack-latin.woff2', 'latin'], ['Archivo Black', 'ArchivoBlack-latin-ext.woff2', 'ext'], ['Baloo 2', 'Baloo2-ExtraBold-latin.woff2', 'latin'], ['Baloo 2', 'Baloo2-ExtraBold-latin-ext.woff2', 'ext'], ['Baloo 2', 'Baloo2-ExtraBold-devanagari.woff2', 'deva'], ['Bangers', 'Bangers-latin.woff2', 'latin'], ['Bangers', 'Bangers-latin-ext.woff2', 'ext'], ['Bebas Neue', 'BebasNeue-Regular.ttf'], ['Caveat', 'Caveat.ttf'], ['DM Mono', 'DMMono-Medium.ttf'], ['DM Sans', 'DMSans.ttf'], ['DM Serif Display', 'DMSerifDisplay-Regular.ttf'], ['DM Serif Display', 'DMSerifDisplay-Italic.ttf', null, 'italic'], ['Montserrat', 'Montserrat-Black-latin.woff2', 'latin'], ['Montserrat', 'Montserrat-Black-latin-ext.woff2', 'ext'], ['Oswald', 'Oswald.ttf'], ['Permanent Marker', 'PermanentMarker-latin.woff2', 'latin'], ['Poppins', 'Poppins-ExtraBold.ttf'], ['Space Grotesk', 'SpaceGrotesk.ttf']];

function createRenderer({ BrowserWindow, ffmpeg, fontsDir, stylesDir, log = () => { } }) {
  /* plus the 59 bundled Google Fonts of the editor (fonts-v155.css), with their paths made whole */
  /* (built from fonts/trending/manifest.json, which ships in every build; the stylesheets are bundled away) */
  let trending = ''; try { trending = JSON.parse(fs.readFileSync(path.join(fontsDir, 'trending', 'manifest.json'), 'utf8')).flatMap(f => (f.files || []).filter(x => /^[\w.-]+\.woff2$/.test(x.file) && fs.existsSync(path.join(fontsDir, 'trending', x.file))).map(x => `@font-face { font-family: "${String(f.family).replace(/["\\]/g, '')}"; src: url("${pathToFileURL(path.join(fontsDir, 'trending', x.file)).href}") format("woff2"); font-weight: ${/^\d{3}( \d{3})?$/.test(x.weight || '') ? x.weight : '400'}; font-style: normal;${/^[U+0-9A-Fa-f, -]+$/.test(x.unicodeRange || '') ? ' unicode-range: ' + x.unicodeRange + ';' : ''} }`)).join('\n'); } catch { }
  const sceneFontCss = SCENE_FONTS.map(([name, file, range, style]) => fs.existsSync(path.join(fontsDir, file)) ? `@font-face { font-family: "${name}"; src: url("${pathToFileURL(path.join(fontsDir, file)).href}"); font-weight: 100 900; font-style: ${style || 'normal'};${range ? ' unicode-range: ' + RANGES[range] + ';' : ''} }` : '').join('\n') + '\n' + trending;
  /* 0.20: a film whose scene was written for it (job.scene): the page gets the scene and the storyboard as beats */
  const sceneOf = job => { try { return job.scene?.file && fs.existsSync(job.scene.file) ? fs.readFileSync(job.scene.file, 'utf8') : null; } catch { return null; } };
  function sceneFilm(job, timing, scene) {
    const { W, H } = require('./frame.cjs').frame(job.answers.shape), shots = job.plan.shots;
    const duration = Math.max(1, ...shots.map(s => timing[s.id]?.end || 0));
    return { title: job.plan.title || job.name, language: job.answers.language || 'en', width: W, height: H, duration: +duration.toFixed(3), fps: 30, scene, fontCss: sceneFontCss, music: job.music || null, brand: (job.answers?.brand || job.answers?.brand_look) && job.brandKit ? job.brandKit : null,
      beats: shots.map(s => { const t = timing[s.id] || {}; return { id: s.id, start: +(+t.start || 0).toFixed(3), end: +(+t.end || 0).toFixed(3), line: s.line, word: s.word, headline: s.headline || '', visual: s.visual || '', words: (t.words || []).map(w => ({ text: w.text, start: w.start, end: w.end })) }; }) };
  }
  const fontCss = FONTS.map(([name, file]) => fs.existsSync(path.join(fontsDir, file)) ? `@font-face { font-family: "${name}"; src: url("${pathToFileURL(path.join(fontsDir, file)).href}"); font-weight: 100 900; }` : '').join('\n');

  async function sounds() {
    const dir = path.join(stylesDir, 'sfx'); await fsp.mkdir(dir, { recursive: true });
    for (const [name, args] of Object.entries(SFX)) { const f = path.join(dir, name + '.wav'); /* 0.19: the pop is 0.2 s now (the editor places nothing shorter than 0.1 s) */ if (name === 'pop' && fs.existsSync(f) && fs.statSync(f).size < 30000) fs.unlinkSync(f); if (!fs.existsSync(f)) await ff(ffmpeg, [...args, '-ac', '2', '-ar', '48000', f]); }
    return dir;
  }

  // The film the pack page draws: shots with their times, words and pictures.
  function film(job, timing) {
    const scene = sceneOf(job);
    return {
      ...(scene ? sceneFilm(job, timing, scene) : {}),
      shape: job.answers.shape, look: job.plan.look, captions: job.answers.captions && !(scene && job.answers.narration === 'none'), seed: job.seed, ...(scene ? {} : { fontCss }),
      shots: job.plan.shots.map(s => ({ ...s, n: shotNumber(s.id), ...timing[s.id], images: s.images.map(im => ({ src: pathToFileURL(job.images[im.image_id].file).href, role: im.role, kind: im.kind })) }))
    };
  }
  // A shot's file depends on the shot, its neighbours (sheets slide over each other) and the film settings.
  function shotKeys(job, timing, pack) {
    const shots = job.plan.shots, g = { v: pack.version, shape: job.answers.shape, look: job.plan.look, captions: job.answers.captions, seed: job.seed, ...(job.scene ? { scene: job.scene.hash, at: shots.map(s => [timing[s.id]?.start, timing[s.id]?.end]), lang: job.answers.language, music: job.music?.key || null, brand: (job.answers.brand || job.answers.brand_look) && job.brandKit ? job.brandKit.key : null } : {}) };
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
    containPage(win.webContents.session, [pack.dir, fontsDir], [...filmData.shots.flatMap(s => s.images.map(im => im.src)), ...(filmData.brand?.logo ? [filmData.brand.logo] : [])]); /* 0.20: the Brand Kit logo, when the film uses the brand */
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
    const filmData = film(job, timing), g = { v: pack.version, shape: job.answers.shape, look: job.plan.look, captions: job.answers.captions, seed: job.seed, ...(job.scene ? { scene: job.scene.hash, n: job.plan.shots.length, lang: job.answers.language } : {}) };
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
  /* 0.20: loads a written scene once and reports what went wrong in it (script errors, nothing drawn) */
  // 0.20 (phase 2): where the text is on screen. At two moments in every shot (when its line has landed, and just before
  // it ends) the page lists its visible text blocks in film pixels; a capture of the same frame gives the colour behind
  // each block, for contrast. Text drawn on a canvas cannot be seen this way; only HTML text is measured.
  const TEXT_PROBE = `((W, H) => { const st = document.getElementById('stage') || document.body, S = st.getBoundingClientRect(), k = W / (st.offsetWidth || S.width || W), sx = W / (S.width || W), sy = H / (S.height || H);
    const groups = new Map(), blockOf = el => { for (let e = el; e && e !== st; e = e.parentElement) { const d = getComputedStyle(e).display; if (e.id === 'vc-captions' || !/^inline/.test(d)) return e; } return el; };
    const walk = document.createTreeWalker(st, NodeFilter.SHOW_TEXT); let n;
    while ((n = walk.nextNode())) {
      if (!n.nodeValue.trim()) continue; const el = n.parentElement, cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || /rgba\\([^)]*,\\s*0\\)$/.test(cs.color)) continue;
      let op = 1; for (let e = el; e && e !== st; e = e.parentElement) op *= +getComputedStyle(e).opacity; if (op < 0.35) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const q of r.getClientRects()) {
        if (q.width < 1 || q.height < 1) continue;
        const x0 = (q.left - S.left) * sx, y0 = (q.top - S.top) * sy, x1 = (q.right - S.left) * sx, y1 = (q.bottom - S.top) * sy;
        if (x1 <= 0 || y1 <= 0 || x0 >= W || y0 >= H) continue;
        const b = blockOf(el), g = groups.get(b) || { x0, y0, x1, y1, size: 0, text: '', caption: !!b.closest('#vc-captions'), color: cs.color };
        g.x0 = Math.min(g.x0, x0); g.y0 = Math.min(g.y0, y0); g.x1 = Math.max(g.x1, x1); g.y1 = Math.max(g.y1, y1);
        g.size = Math.max(g.size, parseFloat(cs.fontSize) * k); if (g.text.length < 60) g.text += (g.text ? ' ' : '') + n.nodeValue.trim().slice(0, 60);
        groups.set(b, g);
      }
    }
    return [...groups.values()].map(g => ({ x: Math.round(g.x0), y: Math.round(g.y0), w: Math.round(g.x1 - g.x0), h: Math.round(g.y1 - g.y0), size: Math.round(g.size), text: g.text.slice(0, 60), caption: g.caption, color: g.color }));
  })`;
  const lum = (r, g, b) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  function contrastIn(bmp, W, H, box, color) {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(color || ''); if (!m) return null;
    const x0 = Math.max(0, box.x), y0 = Math.max(0, box.y), x1 = Math.min(W, box.x + box.w), y1 = Math.min(H, box.y + box.h), L = [];
    const step = Math.max(1, Math.round(Math.sqrt((x1 - x0) * (y1 - y0) / 900)));
    for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) { const i = (y * W + x) * 4; L.push(lum(bmp[i + 2], bmp[i + 1], bmp[i])); }
    if (!L.length) return null; L.sort((a, b) => a - b);
    const t = lum(+m[1], +m[2], +m[3]), bg = Math.abs(L[0] - t) > Math.abs(L[L.length - 1] - t) ? L[Math.floor(L.length * 0.2)] : L[Math.floor(L.length * 0.8)];
    return Math.round(((Math.max(t, bg) + 0.05) / (Math.min(t, bg) + 0.05)) * 100) / 100;
  }
  async function measureText({ job, timing, pack, cancelled = () => false }) {
    const filmData = film(job, timing), page = await openPage(pack, filmData), out = [];
    try {
      for (const s of job.plan.shots) {
        const t = timing[s.id]; if (!t) continue;
        for (const at of [...new Set([Math.min(t.end - 0.25, Math.max(t.start + 0.6, t.wordAt + 0.6)), t.end - 0.15].map(x => Math.max(t.start, +x.toFixed(2))))]) {
          if (cancelled()) throw Error('Stopped.');
          await page.win.webContents.executeJavaScript(`new Promise(r => { VVStyle.seek(${at}); requestAnimationFrame(() => requestAnimationFrame(() => r(1))); })`);
          page.win.webContents.invalidate();
          const boxes = await page.win.webContents.executeJavaScript(TEXT_PROBE + `(${page.W}, ${page.H})`).catch(() => []);
          if (boxes.length) { const img = await require('../engines/render-scale.cjs').capture(page.win.webContents, page.W, page.H, page.area), bmp = img.toBitmap(); for (const b of boxes) b.contrast = contrastIn(bmp, page.W, page.H, b, b.color); }
          out.push({ t: at, shot: s.id, boxes: boxes.map(({ color, ...b }) => b) });
        }
      }
    } finally { try { page.win.destroy(); } catch { } }
    return out;
  }
  async function tryScene({ job, timing, pack }) {
    const page = await openPage(pack, film(job, timing));
    try { const more = await page.win.webContents.executeJavaScript('VVStyle.errors()').catch(() => []); return { failed: !!page.info?.failed, errors: [...new Set([...(page.info?.warnings || []), ...more])].slice(0, 8) }; }
    finally { try { page.win.destroy(); } catch { } }
  }
  return { render, stills, splitShots, sounds, film, shotKeys, openPage, fontCss, tryScene, sceneFilm, measureText };
}
module.exports = { createRenderer, SFX, ff };
