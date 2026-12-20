'use strict';
// 0.20: Lottie stickers for the editor. A Lottie animation (a file the person picks, or one their AI writes) is drawn
// frame by frame in a locked, transparent window and encoded as a VP9 WebM with transparency, the same kind of media
// the Cut out tool makes, so the editor's preview, layers and export handle it as they already do.
// Safety: the animation data is checked and cleaned here (size, numbers, no outside files); the page uses lottie_light
// (no expressions, so the data cannot run code), has no Node, no internet and can read only its own folder.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), { spawn } = require('node:child_process'), { randomUUID } = require('node:crypto'), { pathToFileURL, fileURLToPath } = require('node:url');
const MAX_BYTES = 8e6, MAX_SIDE = 720, MAX_SECONDS = 15, MIN_SECONDS = 3, MAX_FPS = 30;

// The animation as Video Catter will draw it, or an error that says what is wrong in plain words.
function checkLottie(input) {
  let d = input;
  if (typeof d === 'string') { if (d.length > MAX_BYTES) throw Error('That animation is too large (over 8 MB).'); const s = d.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''); try { d = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch { throw Error('That is not a Lottie animation (the JSON could not be read).'); } }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw Error('That is not a Lottie animation.');
  const num = (x, a, b) => Number.isFinite(+x) && +x >= a && +x <= b;
  if (!Array.isArray(d.layers) || !d.layers.length) throw Error('That Lottie animation has no layers.');
  if (!num(d.w, 1, 8000) || !num(d.h, 1, 8000)) throw Error('That Lottie animation has no size.');
  if (!num(d.fr, 1, 120)) throw Error('That Lottie animation has no frame rate.');
  if (!num(d.ip, -1e5, 1e5) || !num(d.op, -1e5, 1e5) || +d.op <= +d.ip) throw Error('That Lottie animation has no length.');
  const out = JSON.parse(JSON.stringify(d));
  // pictures may only be inside the file (data: URIs); anything that points elsewhere is dropped
  if (Array.isArray(out.assets)) for (const a of out.assets) if (a && typeof a === 'object' && ('p' in a || 'u' in a) && !a.layers) { if (!(typeof a.p === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(a.p))) { a.p = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; } a.u = ''; a.e = 1; }
  delete out.fonts; delete out.chars; // fonts by URL are not loaded; text falls back to the app's fonts
  return out;
}
// How the sticker is drawn: its size on screen, frame rate and how many times it plays to make at least 3 seconds.
function planOf(d) {
  const k = Math.min(1, MAX_SIDE / Math.max(d.w, d.h)), even = x => Math.max(2, Math.round(x / 2) * 2);
  const W = even(d.w * k), H = even(d.h * k), fps = Math.min(MAX_FPS, Math.round(d.fr)), once = (d.op - d.ip) / d.fr;
  const loops = Math.max(1, Math.min(20, Math.ceil(MIN_SECONDS / once))), seconds = Math.min(MAX_SECONDS, once * loops), frames = Math.max(1, Math.round(seconds * fps));
  return { W, H, fps, once, loops, seconds: frames / fps, frames, frameAt: i => d.ip + (((i / fps) % once) * d.fr) };
}
function createStickers({ BrowserWindow, ffmpeg, root, register, markAlpha, aiWrite, log = () => { } }) {
  const page = path.join(__dirname, 'render.html'), dir = path.join(root, 'stickers');
  async function draw(data, name = 'Sticker', { cancelled = () => false } = {}) {
    const d = checkLottie(data), plan = planOf(d); await fsp.mkdir(dir, { recursive: true });
    const out = path.join(dir, (String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sticker') + '-' + randomUUID().slice(0, 6) + '.webm');
    const win = new BrowserWindow({ width: plan.W, height: plan.H, useContentSize: true, show: false, transparent: true, frame: false, backgroundColor: '#00000000', enableLargerThanScreen: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true, backgroundThrottling: false, partition: 'vc-sticker' } });
    const ses = win.webContents.session, home = path.dirname(page) + path.sep;
    ses.webRequest.onBeforeRequest((x, cb) => { let ok = /^(data|blob|devtools):/.test(x.url); if (!ok && x.url.startsWith('file:')) { try { ok = path.resolve(fileURLToPath(x.url)).startsWith(home); } catch { } } cb({ cancel: !ok }); });
    ses.setPermissionRequestHandler((wc, p, cb) => cb(false)); ses.setPermissionCheckHandler(() => false);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault()); win.webContents.setAudioMuted(true);
    try {
      await win.loadURL(pathToFileURL(page).href); win.webContents.setFrameRate(60);
      await win.webContents.executeJavaScript(`VCSticker.load(${JSON.stringify(d)}, ${plan.W}, ${plan.H})`);
      await new Promise((resolve, reject) => {
        const p = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', plan.W + 'x' + plan.H, '-r', String(plan.fps), '-i', 'pipe:0', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-crf', '24', '-b:v', '0', '-auto-alt-ref', '0', '-an', out], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
        let err = ''; p.stderr.on('data', x => { err = (err + x).slice(-2000); }); p.on('error', reject); p.stdin.on('error', () => { });
        p.on('close', c => c === 0 ? resolve() : reject(Error(cancelled() ? 'Stopped.' : 'The sticker could not be made (' + (err.trim().split('\n').pop() || c) + ').')));
        (async () => {
          try {
            /* the first paint after loading is not always the frame asked for: draw frame 0 once and throw it away */
            await win.webContents.executeJavaScript(`new Promise(r => { VCSticker.seek(${plan.frameAt(0)}); requestAnimationFrame(() => requestAnimationFrame(() => r(1))); })`); win.webContents.invalidate(); await win.webContents.capturePage();
            for (let i = 0; i < plan.frames; i++) {
              if (cancelled()) { p.kill('SIGKILL'); return; }
              await win.webContents.executeJavaScript(`new Promise(r => { VCSticker.seek(${plan.frameAt(i).toFixed(3)}); requestAnimationFrame(() => requestAnimationFrame(() => r(1))); })`); win.webContents.invalidate();
              let img = await win.webContents.capturePage(); const sz = img.getSize(); if (sz.width !== plan.W || sz.height !== plan.H) img = img.resize({ width: plan.W, height: plan.H });
              const px = unpremultiply(img.toBitmap());
              if (!p.stdin.write(px)) await new Promise(r => p.stdin.once('drain', r));
            }
          } catch (e) { log('sticker: ' + e.message); p.kill('SIGKILL'); }
          p.stdin.end();
        })();
      });
    } catch (e) { await fsp.rm(out, { force: true }).catch(() => { }); throw e; }
    finally { try { win.destroy(); } catch { } }
    const item = await register(out); await markAlpha(item.id, String(name).slice(0, 60) || 'Sticker');
    return { ...item, alpha: true, name: String(name).slice(0, 60) || 'Sticker', sticker: { seconds: plan.seconds, loops: plan.loops, width: plan.W, height: plan.H } };
  }
  // A sticker the person describes: their AI or assistant writes the Lottie JSON from the text-to-lottie guide.
  async function describe(text, opts = {}) {
    const ask = String(text || '').trim().slice(0, 500); if (ask.length < 3) throw Error('Describe the sticker in a few words.');
    if (!aiWrite) throw Error('Connect your AI or your assistant in Settings > AI and tools.');
    const g = path.join(__dirname, 'guide'), read = f => fsp.readFile(path.join(g, f), 'utf8').catch(() => '');
    const guide = (await read('SKILL.md')) + '\n\n' + (await Promise.all(['lottie-spec-map.md', 'recipe-loaders-icons.md', 'recipe-ui-microinteractions.md', 'recipe-svg-animation.md', 'motion-taste.md'].map(read))).join('\n\n');
    const prompt = `You make one animated sticker as Lottie (Bodymovin) JSON for the Video Catter video editor. It is laid over video, so the background is transparent: no background layer or solid behind it.
Rules: 512 x 512, 30 fps, 1.5 to 3 seconds (ip 0, op 45 to 90). Shape layers only (ty 4) and text only if asked; no images, no expressions, no fonts by URL. Colours as [r,g,b,a] 0..1. Keep it clean and bold so it reads at small size; ease every move (no linear keys except loops). The last frame should loop back smoothly to the first, or end settled.
The person wants: "${ask}".
Answer with the JSON object only, nothing before or after it.

The guide below was written for another player; use its Lottie knowledge and taste, and ignore its instructions about files, tools and previews.

${guide}`;
    let last = null;
    for (let turn = 0; turn < 2; turn++) {
      const text2 = await aiWrite(prompt + (last ? '\n\nYour last answer could not be used: ' + last + ' Answer with the whole corrected JSON.' : ''), opts);
      try { checkLottie(text2); return draw(text2, ask.split(/\s+/).slice(0, 4).join(' ').replace(/^./, c => c.toUpperCase()), opts); } catch (e) { last = e.message; }
    }
    throw Error('The sticker could not be made: ' + last);
  }
  return { draw, describe, checkLottie, planOf };
}
// Chromium's captures are premultiplied; ffmpeg's bgra input is not.
function unpremultiply(buf) { for (let i = 0; i < buf.length; i += 4) { const a = buf[i + 3]; if (a && a < 255) { const k = 255 / a; buf[i] = Math.min(255, Math.round(buf[i] * k)); buf[i + 1] = Math.min(255, Math.round(buf[i + 1] * k)); buf[i + 2] = Math.min(255, Math.round(buf[i + 2] * k)); } } return buf; }
module.exports = { createStickers, checkLottie, planOf, unpremultiply };
