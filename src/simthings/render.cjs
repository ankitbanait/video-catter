'use strict';
// Sim Things style: draws the film. A hidden window loads src/simthings/engine/film.html (the reel artifact's own engine),
// every frame is drawn four times inside a half-frame shutter and averaged, so moves have the motion blur of the finished
// reels. Full-screen pictures carry paper grain, the person never does. One file per storyboard block, kept by a hash of
// everything in it, so changing one block draws that block alone.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto'), { pathToFileURL, fileURLToPath } = require('node:url'), { execFile } = require('node:child_process');
const RS = require('../engines/render-scale.cjs'), { ff } = require('../styles/render.cjs');
const W = 1080, H = 1920, FPS = 25, SUBS = 4, SHUTTER = 1 / (FPS * 2 * SUBS), ENGINE = path.join(__dirname, 'engine');
const hash = x => crypto.createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 16);
// a change to the style's own drawing code, type or fonts draws every block again
const VERSION = hash(['sim-4', ...['engine.js', 'film.css', 'page.js', 'film.html', 'fonts/fonts.css'].map(f => fs.readFileSync(path.join(ENGINE, f), 'utf8'))]);
const url = f => pathToFileURL(f).href.replace(/[()']/g, c => '%' + c.charCodeAt(0).toString(16));

const videoStart = (ffmpeg, file) => new Promise(resolve => execFile(ffmpeg, ['-hide_banner', '-i', file], { maxBuffer: 4e6, windowsHide: true }, (e, o, err) => { const m = /Stream #0:\d+.*?Video:.*?, start ([\d.]+)/.exec(String(err)); resolve(m && +m[1] < .2 ? +m[1] : 0); }));

function createSimRenderer({ BrowserWindow, ffmpeg, log = () => { } }) {
  // The page reads its own folder, this film's pictures and this film's host frames. Nothing else, and no internet.
  function contain(ses, roots, files) {
    const dirs = roots.map(d => path.resolve(d) + path.sep), exact = new Set([...files, path.join(__dirname, '../fonts/Poppins-ExtraBold.ttf')].map(f => path.resolve(f)));
    ses.webRequest.onBeforeRequest((d, cb) => {
      let ok = /^(data|devtools):/.test(d.url);
      if (!ok && d.url.startsWith('file:')) { try { const p = path.resolve(fileURLToPath(d.url)); ok = exact.has(p) || dirs.some(r => p.startsWith(r)); } catch { } }
      if (!ok) log('sim things: blocked ' + String(d.url).slice(0, 120)); cb({ cancel: !ok });
    });
    ses.setPermissionRequestHandler((wc, perm, cb) => cb(false)); ses.setPermissionCheckHandler(() => false);
  }
  async function openPage(blocks, files, hostDir) {
    const k = RS.renderScale(W, H), { vw, vh } = RS.windowSize(W, H, k), strip = k === 1 ? 8 : 0, wh = vh + strip; // a strip under the picture says which moment is showing
    const win = new BrowserWindow({ width: vw, height: wh, useContentSize: true, enableLargerThanScreen: true, show: false, backgroundColor: '#000000', webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: RS.offscreen(k), javascript: true, partition: 'vc-sim-render' } });
    contain(win.webContents.session, [ENGINE, ...(hostDir ? [hostDir] : [])], files);
    win.webContents.setAudioMuted(true); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
    await win.loadURL(pathToFileURL(path.join(ENGINE, 'film.html')).href);
    win.webContents.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width: vw, height: wh }, viewSize: { width: vw, height: wh }, deviceScaleFactor: k, scale: 1 });
    win.webContents.setFrameRate(60);
    await win.webContents.executeJavaScript(`SimFilm.load(${JSON.stringify({ blocks }).replace(/</g, '\\u003c')})`);
    const page = { win, wc: win.webContents, area: strip ? null : await RS.frameArea(win.webContents), marks: !!strip, n: 0, last: null, wait: null };
    if (strip) {
      await page.wc.executeJavaScript(`(()=>{const d=document.createElement('div');d.style.cssText='position:fixed;left:0;top:${vh}px;width:100%;height:${strip}px;z-index:2147483647;background:#000';document.documentElement.append(d);window.simMark=n=>{d.style.background='rgb('+(16*(n&15)+8)+','+(16*((n>>4)&15)+8)+','+(16*((n>>8)&15)+8)+')';};return 1;})()`);
      page.wc.setFrameRate(120); page.wc.on('paint', (_e, _r, image) => { page.last = image; if (page.wait && showing(page, image)) { const w = page.wait; page.wait = null; w(image); } });
    }
    return page;
  }
  const run = (page, code) => page.wc.executeJavaScript(code);
  /* the colour of the strip under the picture: the painted picture carries the number of the moment it shows, so a picture
     from a moment before can never be taken for it */
  function showing(page, image) { const z = image.getSize(); if (z.width !== W || z.height !== H + 8) return false; const c = image.crop({ x: 4, y: H + 4, width: 1, height: 1 }).toBitmap(), n = page.n, near = (v, i) => Math.abs(v - (16 * i + 8)) <= 6; return near(c[2], n & 15) && near(c[1], (n >> 4) & 15) && near(c[0], (n >> 8) & 15); }
  const painted = page => new Promise((resolve, reject) => { if (page.last && showing(page, page.last)) return resolve(page.last); const kick = setInterval(() => { try { page.wc.invalidate(); } catch { } }, 40), end = setTimeout(() => { clearInterval(kick); page.wait = null; reject(Error('The film window stopped drawing.')); }, 20000); page.wait = image => { clearInterval(kick); clearTimeout(end); resolve(image); }; });
  async function grab(page) {
    if (page.marks) { page.n = (page.n + 1) % 4096; page.last = null; await page.wc.executeJavaScript('window.simMark(' + page.n + ')'); return (await painted(page)).crop({ x: 0, y: 0, width: W, height: H }); }
    page.wc.invalidate(); await RS.capture(page.wc, W, H, page.area); page.wc.invalidate(); return RS.capture(page.wc, W, H, page.area); // without the strip the first capture can still be the picture before it
  }
  // some cuts start their picture a frame after their sound (0.04 s): frame n of the film is picture n, whatever its stamp says
  const starts = new Map(), startOf = cut => { if (!starts.has(cut)) starts.set(cut, videoStart(ffmpeg, cut)); return starts.get(cut); };

  const framesOf = b => { const out = []; for (let f = Math.max(0, Math.floor(b.t0 * FPS) - 1); f / FPS < b.t1 - 1e-4; f++) if (f / FPS >= b.t0 - 1e-4) out.push(f); return out; };
  const usesHost = b => b.ty !== 'full';
  /* blocks: the resolved storyboard (picture elements already point at files as file:// addresses); pictures: those files */
  const keyOf = (b, pics, cutKey) => hash([VERSION, b, pics, usesHost(b) ? cutKey : 0]);

  async function hostFrames(cut, b, dir, cancelled) {
    const fr = framesOf(b); await fsp.rm(dir, { recursive: true, force: true }); await fsp.mkdir(dir, { recursive: true });
    // half a frame early, so the first picture is frame fr[0] and not the one after it; the cut is 25 fps already, and an fps filter here showed the first picture twice
    await ff(ffmpeg, ['-ss', Math.max(0, fr[0] / FPS - 0.02 + await startOf(cut)).toFixed(3), '-i', cut, '-frames:v', String(fr.length), '-an', '-fps_mode', 'passthrough', '-vf', 'scale=1080:1920:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc,format=yuvj444p', '-q:v', '1', '-start_number', String(fr[0]), path.join(dir, '%06d.jpg')], { cancelled });
    const have = (await fsp.readdir(dir)).map(n => parseInt(n, 10)).sort((a, b) => a - b); if (!have.length) throw Error('The cut video has no picture at ' + b.t0.toFixed(2) + ' s.');
    return f => url(path.join(dir, String(Math.min(f, have.at(-1))).padStart(6, '0') + '.jpg'));
  }

  async function render({ blocks, files, hashes, cut, cutKey, folder, only = null, force = false, progress = () => { }, cancelled = () => false }) {
    const dir = path.join(folder, 'blocks'); await fsp.mkdir(dir, { recursive: true });
    const keys = Object.fromEntries(blocks.map(b => [b.id, keyOf(b, hashes[b.id] || [], cutKey)])), fileOf = b => path.join(dir, b.id + '-' + keys[b.id] + '.mp4');
    const todo = blocks.filter(b => (!only || only.includes(b.id)) && (force || !fs.existsSync(fileOf(b)))), total = todo.reduce((n, b) => n + framesOf(b).length, 0) || 1; let done = 0, captures = 0;
    const hostDir = path.join(folder, 'host-frames'); let page = null;
    try {
      if (todo.length) page = await openPage(blocks, files, hostDir);
      for (const b of todo) {
        const frames = framesOf(b), out = fileOf(b), tmp = out + '.part.mp4', host = usesHost(b) ? await hostFrames(cut, b, hostDir, cancelled) : null; if (cancelled()) throw Error('Stopped.');
        let drawn = null, bitmap = null, trouble = null;
        await ff(ffmpeg, ['-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', W + 'x' + H, '-framerate', String(FPS * SUBS), '-i', 'pipe:0', '-an',
          '-vf', `format=gbrp,tmix=frames=${SUBS}:weights='1 1 1 1',select='eq(mod(n\\,${SUBS})\\,${SUBS - 1})',setpts=N/${FPS}/TB,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv`,
          '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-profile:v', 'high', '-g', '50', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', tmp], {
          cancelled, input: async p => {
            let broke = null; p.stdin.on('error', e => { broke = e; });
            try {
              for (const f of frames) {
                const tc = f / FPS;
                for (let k = 0; k < SUBS; k++) {
                  if (cancelled()) { p.kill('SIGKILL'); return; } if (broke) throw broke;
                  const look = await run(page, `SimFilm.seek(${tc + (k - (SUBS - 1) / 2) * SHUTTER},${tc},${JSON.stringify(host ? host(f) : '')})`);
                  if (look !== drawn) { if (!page.marks || !drawn || f === frames[0]) await run(page, 'SimFilm.settle()'); bitmap = (await grab(page)).toBitmap(); drawn = look; captures++; }
                  if (!p.stdin.write(bitmap)) await new Promise(r => { const go = () => { p.stdin.off('drain', go); p.off('close', go); r(); }; p.stdin.once('drain', go); p.once('close', go); });
                }
                if (++done % 5 === 0) progress({ stage: 'render', block: b.id, index: todo.indexOf(b), total: todo.length, frame: done, frames: total });
              }
            } catch (e) { trouble = e; p.kill('SIGKILL'); }
            p.stdin.end();
          }
        }).catch(e => { throw trouble || e; });
        if (cancelled()) throw Error('Stopped.');
        await fsp.rename(tmp, out); progress({ stage: 'block done', block: b.id, index: todo.indexOf(b), total: todo.length, frame: done, frames: total });
      }
    } finally { try { page?.win.destroy(); } catch { } await fsp.rm(hostDir, { recursive: true, force: true }).catch(() => { }); }
    return { keys, files: Object.fromEntries(blocks.map(b => [b.id, fileOf(b)])), rendered: todo.map(b => b.id), captures };
  }

  /* One picture per block for the storyboard, drawn by the same page as the film, plus where everything stands at that
     moment (for the safe-zone check). at: { blockId: seconds }. */
  async function stills({ blocks, files, hashes, cut, cutKey, folder, at, cancelled = () => false }) {
    const dir = path.join(folder, 'board'), hostDir = path.join(folder, 'host-board'); await fsp.mkdir(dir, { recursive: true });
    const out = {}, todo = [];
    for (const b of blocks) { const f = path.join(dir, b.id + '-' + hash([keyOf(b, hashes[b.id] || [], cutKey), at[b.id]]) + '.jpg'); out[b.id] = { file: f, boxes: [] }; if (!fs.existsSync(f) || !fs.existsSync(f + '.json')) todo.push(b); else try { out[b.id].boxes = JSON.parse(await fsp.readFile(f + '.json', 'utf8')); } catch { } }
    if (todo.length) {
      await fsp.mkdir(hostDir, { recursive: true }); const page = await openPage(blocks, files, hostDir);
      try {
        for (const b of todo) {
          if (cancelled()) break; const fr = framesOf(b), f = Math.max(fr[0], Math.min(fr.at(-1), Math.round(at[b.id] * FPS))); let host = '';
          if (usesHost(b)) { const j = path.join(hostDir, b.id + '.jpg'); await ff(ffmpeg, ['-ss', Math.max(0, f / FPS - 0.02 + await startOf(cut)).toFixed(3), '-i', cut, '-frames:v', '1', '-vf', 'scale=1080:1920:in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc,format=yuvj444p', '-q:v', '2', j], { cancelled }); host = url(j); }
          await run(page, `SimFilm.seek(${f / FPS},${f / FPS},${JSON.stringify(host)})`); await run(page, 'SimFilm.settle()'); const boxes = await run(page, 'SimFilm.boxes()'); const img = await grab(page);
          await fsp.writeFile(out[b.id].file, img.resize({ width: 540, quality: 'best' }).toJPEG(86)); await fsp.writeFile(out[b.id].file + '.json', JSON.stringify(boxes)); out[b.id].boxes = boxes;
        }
      } finally { try { page.win.destroy(); } catch { } await fsp.rm(hostDir, { recursive: true, force: true }).catch(() => { }); }
      const keep = new Set(Object.values(out).flatMap(x => [path.basename(x.file), path.basename(x.file) + '.json'])); for (const n of await fsp.readdir(dir)) if (!keep.has(n)) await fsp.unlink(path.join(dir, n)).catch(() => { });
    }
    return out;
  }

  // Joins the block files. They are all the same kind of file, so nothing is encoded again.
  async function join(list, out, cancelled) {
    const txt = out + '.txt'; await fsp.writeFile(txt, list.map(f => "file '" + f.replace(/'/g, "'\\''") + "'").join('\n'));
    try { await ff(ffmpeg, ['-f', 'concat', '-safe', '0', '-i', txt, '-c', 'copy', '-movflags', '+faststart', out], { cancelled }); } finally { await fsp.unlink(txt).catch(() => { }); }
    return out;
  }
  return { render, stills, join, framesOf, url, hash };
}
module.exports = { createSimRenderer, videoStart, FPS, W, H, url, hash };
