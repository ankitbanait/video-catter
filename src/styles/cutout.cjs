'use strict';
// Pictures for a style job. A picture on a plain background (a studio shot, a scan, a generated image)
// loses its background here: pixels close to the corner colour AND connected to the edge become transparent,
// with a soft edge, cropped to the subject (the method of collage-skill's tools/cutout.mjs, MIT, rewritten
// on sharp). On a Mac the pack's `lift` tool can lift the subject out of any photo with the system's own
// "lift subject" (Vision); it is used only when asked.
const path = require('node:path'), fsp = require('node:fs/promises'), { execFile } = require('node:child_process');

async function plainCutout(sharp, input, output, tol = 22) {
  const { data: px, info } = await sharp(input).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, n = w * h;
  // A picture that already has transparency is kept as it is.
  let clear = 0; for (let p = 0; p < n; p += 7) if (px[p * 4 + 3] < 250) clear++;
  if (clear / (n / 7) > 0.02) { await sharp(input).rotate().png().toFile(output); return { kept: true, removed: 0, width: w, height: h }; }
  let br = 0, bg = 0, bb = 0, c = 0; const k = Math.max(2, Math.min(6, Math.floor(Math.min(w, h) / 20)));
  for (const [cx, cy] of [[0, 0], [w - k, 0], [0, h - k], [w - k, h - k]]) for (let y = cy; y < cy + k; y++) for (let x = cx; x < cx + k; x++) { const i = (y * w + x) * 4; br += px[i]; bg += px[i + 1]; bb += px[i + 2]; c++; }
  br /= c; bg /= c; bb /= c;
  const near = p => { const i = p * 4; return Math.max(Math.abs(px[i] - br), Math.abs(px[i + 1] - bg), Math.abs(px[i + 2] - bb)) < tol; };
  const out = new Uint8Array(n), q = new Int32Array(n); let qh = 0, qt = 0;
  const push = p => { if (!out[p] && near(p)) { out[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) { const p = q[qh++], x = p % w, y = (p / w) | 0; if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (y > 0) push(p - w); if (y < h - 1) push(p + w); }
  const removed = qt / n;
  if (removed < 0.03) return { photo: true, removed }; // nothing plain around it: show it as a photo instead
  // soft 1 px edge (one 3x3 box pass) and the crop box
  const a = new Float32Array(n); for (let p = 0; p < n; p++) a[p] = out[p] ? 0 : 255;
  const b = new Uint8Array(n); let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) { s += a[yy * w + xx]; m++; } }
    const v = Math.round(s / m), p = y * w + x; b[p] = v; if (v > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return { photo: true, removed };
  for (let p = 0; p < n; p++) px[p * 4 + 3] = Math.min(px[p * 4 + 3], b[p]);
  const pad = 4; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  await sharp(px, { raw: { width: w, height: h, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).png().toFile(output);
  return { removed, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

const lift = (bin, input, output) => new Promise((resolve, reject) => execFile(bin, [input, output], { timeout: 60000 }, (e, stdout) => { if (e || !/^ok/.test(String(stdout))) reject(Error(/no subject/.test(String(stdout)) ? 'No subject was found in that picture.' : 'The subject could not be lifted out of that picture.')); else resolve(); }));

// Prepares one picture for the film: at most 1600 px, background removed when asked and possible.
async function preparePicture({ sharp, input, folder, id, mode = 'auto', liftBin }) {
  sharp.cache(false);
  const meta = await sharp(input).metadata().catch(() => null);
  if (!meta || !meta.width) throw Error('That file is not a picture Video Catter can read.');
  const original = path.join(folder, id + '-source' + (path.extname(input).toLowerCase() || '.png'));
  await fsp.copyFile(input, original);
  const small = path.join(folder, id + '-small.png'); await sharp(original).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).png().toFile(small);
  const out = path.join(folder, id + '.png');
  if (mode === 'none' || mode === 'photo') { await fsp.rename(small, out); return { file: out, kind: 'photo', width: meta.width, height: meta.height }; }
  /* 0.15.5: without the macOS subject lift (Windows), 'lift' falls back to the plain-background cutout below */
  if (mode === 'lift' && liftBin) {
    await lift(liftBin, small, out); await fsp.unlink(small).catch(() => { });
    const m = await sharp(out).metadata(); return { file: out, kind: 'cutout', lifted: true, width: m.width, height: m.height };
  }
  const r = await plainCutout(sharp, small, out);
  if (r.photo) { await fsp.rename(small, out); return { file: out, kind: 'photo', width: meta.width, height: meta.height, note: 'No plain background was found, so it is used as a photo.' }; }
  await fsp.unlink(small).catch(() => { });
  return { file: out, kind: 'cutout', width: r.width, height: r.height };
}
module.exports = { plainCutout, preparePicture };
