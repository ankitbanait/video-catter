'use strict';
// 0.23: "Separate this": a one-piece picture becomes a background with the gap painted over, and one cut-out for each thing in it.
// Finding and cutting run on the Mac (native-bin/separate, Apple's Vision; nothing leaves the computer). The gap is painted
// over from the rest of the picture, or with a picture the person had made in Generate (used only inside the gap, so every
// other pixel stays the original's).
const path = require('node:path'), fsp = require('node:fs/promises'), crypto = require('node:crypto'), { execFile } = require('node:child_process');
const MAX = 2400, f5 = n => Math.round(n * 1e5) / 1e5;

function createSeparate({ dir, sharp, bin, cancelled = () => false, log = () => { } }) {
  const open = new Map(); // what was found in a picture stays until the app closes: asset id -> { folder, parts }
  const go = args => new Promise((res, rej) => execFile(bin, args, { timeout: 180000, maxBuffer: 4e6 }, (e, out, err) => { if (!e) return res(String(out)); log('separate: ' + String(err || e.message).slice(0, 200)); rej(Error(/too much of the picture/.test(String(err)) ? 'That is nearly the whole picture. Choose fewer things.' : 'That picture could not be taken apart.')); }));
  const num = (v, a, b) => { v = Number(v); if (!Number.isFinite(v)) throw Error('That box is not valid.'); return Math.max(a, Math.min(b, v)); };
  async function start(asset) {
    const had = open.get(asset.id); if (had) return had; sharp.cache(false); const folder = path.join(dir, 'separate-' + crypto.randomBytes(5).toString('hex')); await fsp.mkdir(folder, { recursive: true });
    const file = path.join(folder, 'picture.png'); await sharp(asset.path).rotate().resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).toColourspace('srgb').png().toFile(file); const m = await sharp(file).metadata(), s = { folder, file, width: m.width, height: m.height, parts: [], n: 0 }; open.set(asset.id, s); return s;
  }
  async function take(s, box) {
    const d = path.join(s.folder, 'f' + s.n++); await fsp.mkdir(d); const r = JSON.parse(await go(['find', s.file, d, ...(box ? box.map(String) : [])])), made = [];
    for (const p of r.parts) { const file = path.join(d, path.basename(String(p.file))), id = 'p' + s.n + '-' + made.length, part = { id, file, box: p.box.map(f5), share: p.share, own: !!box }; const png = await look(s, part); made.push({ ...part, png }); } return made;
  }
  // a small tinted shape for the window, the size of the thing
  async function look(s, p) { const b = px(s, p.box), k = Math.min(1, 360 / Math.max(b.width, b.height)), g = await sharp(p.file).greyscale().extract(b).resize(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k))).raw().toBuffer({ resolveWithObject: true }), o = Buffer.alloc(g.info.width * g.info.height * 4, 255); for (let i = 0; i < g.info.width * g.info.height; i++) o[i * 4 + 3] = g.data[i * g.info.channels]; return 'data:image/png;base64,' + (await sharp(o, { raw: { width: g.info.width, height: g.info.height, channels: 4 } }).png().toBuffer()).toString('base64'); }
  const px = (s, b) => { const left = Math.max(0, Math.floor(b[0] * s.width)), top = Math.max(0, Math.floor(b[1] * s.height)); return { left, top, width: Math.max(1, Math.min(s.width - left, Math.ceil(b[2] * s.width))), height: Math.max(1, Math.min(s.height - top, Math.ceil(b[3] * s.height))) }; };
  const show = s => ({ width: s.width, height: s.height, parts: s.parts.map(p => ({ id: p.id, box: p.box, png: p.png, own: p.own })) });
  const chosen = (s, ids) => { const l = s.parts.filter(p => Array.isArray(ids) && ids.includes(p.id)); if (!l.length) throw Error('Choose something to take out.'); return l; };
  const grey = (s, f) => sharp(f).greyscale().raw().toBuffer();
  async function union(s, parts, file) { const o = Buffer.alloc(s.width * s.height); for (const p of parts) { const g = await grey(s, p.file); for (let i = 0; i < o.length; i++) if (g[i] > o[i]) o[i] = g[i]; } await sharp(o, { raw: { width: s.width, height: s.height, channels: 1 } }).png().toFile(file); return o; }
  const need = id => { const s = open.get(id); if (!s) throw Error('Open the picture again.'); return s; };
  return {
    available: () => !!bin,
    async look(asset) { const s = await start(asset); if (!s.looked) { s.parts = await take(s); s.looked = true; } return show(s); },
    /* a box drawn by the person: the thing inside it, also when it was found as part of something larger */
    async inside(id, box) { const s = need(id); if (!Array.isArray(box) || box.length !== 4) throw Error('That box is not valid.'); const x = num(box[0], 0, .98), y = num(box[1], 0, .98), b = [x, y, num(box[2], .02, 1 - x), num(box[3], .02, 1 - y)]; if (s.parts.length > 30) throw Error('That is enough for one picture.'); const made = (await take(s, b)).sort((m, n) => n.share - m.share).slice(0, 1); if (!made.length) throw Error('Nothing stands out inside that box.'); s.parts.push(...made); return { ...show(s), added: made.map(p => p.id) }; },
    /* returns the files: the background with the gaps painted over, and each thing with its place in the picture */
    async cut(id, ids, filled) {
      const s = need(id), parts = chosen(s, ids), tag = crypto.randomBytes(3).toString('hex'), mask = path.join(s.folder, 'mask-' + tag + '.png'), avoid = path.join(s.folder, 'avoid-' + tag + '.png'), back = path.join(dir, 'separated-' + tag + '.png'), src = await sharp(s.file).removeAlpha().raw().toBuffer(), out = [];
      const o = await union(s, parts, mask); await union(s, s.parts, avoid); if (cancelled()) throw Error('Stopped.');
      if (filled) { // the new picture is used only where something was taken out, with a soft edge
        const g = await sharp(filled).removeAlpha().toColourspace('srgb').resize(s.width, s.height, { fit: 'cover' }).raw().toBuffer(), r = Math.max(4, Math.max(s.width, s.height) / 130), w = await sharp(Buffer.from(o.map(v => v > 20 ? 255 : 0)), { raw: { width: s.width, height: s.height, channels: 1 } }).blur(r).linear(6, 0).blur(Math.max(.6, r / 3)).greyscale().raw().toBuffer();
        const b = Buffer.from(src); for (let i = 0; i < o.length; i++) { const k = Math.max(w[i], o[i]) / 255; if (k) for (let c = 0; c < 3; c++) b[i * 3 + c] = Math.round(src[i * 3 + c] * (1 - k) + g[i * 3 + c] * k); } await sharp(b, { raw: { width: s.width, height: s.height, channels: 3 } }).png().toFile(back);
      } else await go(['fill', s.file, mask, back, avoid]);
      for (const [i, p] of parts.entries()) {
        if (cancelled()) throw Error('Stopped.'); const g = await grey(s, p.file), b = px(s, p.box), a = Buffer.alloc(b.width * b.height * 4); for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) { const q = (y + b.top) * s.width + x + b.left, t = (y * b.width + x) * 4; a[t] = src[q * 3]; a[t + 1] = src[q * 3 + 1]; a[t + 2] = src[q * 3 + 2]; a[t + 3] = g[q]; }
        const file = path.join(dir, 'cut-' + tag + '-' + i + '.png'); await sharp(a, { raw: { width: b.width, height: b.height, channels: 4 } }).png().toFile(file); out.push({ id: p.id, file, box: [b.left / s.width, b.top / s.height, b.width / s.width, b.height / s.height].map(f5) });
      }
      return { background: back, width: s.width, height: s.height, parts: out };
    },
    /* the picture with the chosen things as one flat colour, for the AI to paint over; returns the file */
    async mark(id, ids) { const s = need(id), tag = crypto.randomBytes(3).toString('hex'), o = await union(s, chosen(s, ids), path.join(s.folder, 'mark-' + tag + '.png')), g = await sharp(Buffer.from(o.map(v => v > 20 ? 255 : 0)), { raw: { width: s.width, height: s.height, channels: 1 } }).blur(Math.max(2, s.width / 160)).greyscale().raw().toBuffer(), b = await sharp(s.file).removeAlpha().raw().toBuffer(); for (let i = 0; i < o.length; i++) if (g[i] > 8) { b[i * 3] = 255; b[i * 3 + 1] = 0; b[i * 3 + 2] = 255; } const file = path.join(dir, 'edit-marked-' + tag + '.png'); await sharp(b, { raw: { width: s.width, height: s.height, channels: 3 } }).png().toFile(file); return file; },
    async close() { for (const s of open.values()) await fsp.rm(s.folder, { recursive: true, force: true }).catch(() => { }); open.clear(); }
  };
}
module.exports = { createSeparate };
