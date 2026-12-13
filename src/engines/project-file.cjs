'use strict';
// 0.15.5 (P1): one shareable project file (.vcproj). Layout: the line "VCPROJ1\n", the length of the header as
// 8 decimal digits and "\n", the header (JSON: name, the project, and a table of media), then the media files one
// after another, each exactly as it was. Media is streamed in and out, so a project with large videos never sits in
// memory. Every file carries its SHA-256, checked when it is read back.
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto');
const MAGIC = 'VCPROJ1\n', MAX_HEADER = 64 * 1024 * 1024, MAX_MEDIA = 500;

// A file name that is safe on macOS and Windows and cannot leave the folder it is written to.
function safeName(name, fallback = 'media') {
  let n = path.basename(String(name || '')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 120);
  if (!n || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n)) n = fallback;
  return n;
}
function hashFile(file) {
  return new Promise((resolve, reject) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex'))); });
}
// media: [{ id, file, name, kind, bundled }] where bundled is a path inside the app (music library), never copied.
async function write(target, { name, state }, media, includeMedia, progress = () => {}, extra /* 0.19 project files: marks an autosave file */) {
  const table = []; let offset = 0;
  for (const m of media) {
    const entry = { id: m.id, name: safeName(m.name), kind: m.kind };
    if (m.bundled) entry.bundled = m.bundled;
    else if (includeMedia) { const st = await fsp.stat(m.file); entry.size = st.size; entry.offset = offset; entry.sha256 = await hashFile(m.file); offset += st.size; }
    else entry.original = m.file;
    table.push(entry);
  }
  const header = Buffer.from(JSON.stringify({ ...(extra && typeof extra === 'object' ? extra : {}), app: 'Video Catter', version: 1, appVersion: String(require('../../package.json').version), saved: new Date().toISOString(), name: String(name || 'Project').slice(0, 80), state, media: table }));
  if (header.length > MAX_HEADER) throw Error('This project is too large to save as a file.');
  const temp = target + '.part';
  const out = fs.createWriteStream(temp);
  const put = buf => new Promise((resolve, reject) => { out.write(buf, e => e ? reject(e) : resolve()); });
  try {
    await put(Buffer.from(MAGIC + String(header.length).padStart(8, '0') + '\n')); await put(header);
    let done = 0;
    for (const [i, m] of media.entries()) {
      if (table[i].offset == null) continue;
      await new Promise((resolve, reject) => { const r = fs.createReadStream(m.file); r.on('error', reject); out.on('error', reject); r.on('data', d => { done += d.length; progress(offset ? done / offset : 1); }); r.on('end', resolve); r.pipe(out, { end: false }); });
    }
    await new Promise((resolve, reject) => out.end(e => e ? reject(e) : resolve()));
    await fsp.rename(temp, target);
  } catch (e) { out.destroy(); await fsp.unlink(temp).catch(() => {}); throw e; }
  return { media: table.length, included: table.filter(t => t.offset != null).length, bytes: offset + header.length };
}
async function readHeader(file) {
  const fd = await fsp.open(file, 'r');
  try {
    const head = Buffer.alloc(MAGIC.length + 9); await fd.read(head, 0, head.length, 0);
    if (head.subarray(0, MAGIC.length).toString() !== MAGIC) throw Error('This is not a Video Catter project file.');
    const len = Number(head.subarray(MAGIC.length, MAGIC.length + 8).toString());
    if (!Number.isInteger(len) || len < 2 || len > MAX_HEADER) throw Error('This project file is damaged.');
    const buf = Buffer.alloc(len); await fd.read(buf, 0, len, head.length);
    let data; try { data = JSON.parse(buf.toString('utf8')); } catch { throw Error('This project file is damaged.'); }
    if (!data || typeof data !== 'object' || !data.state || typeof data.state !== 'object' || !Array.isArray(data.media) || data.media.length > MAX_MEDIA) throw Error('This project file is damaged.');
    return { data, base: head.length + len };
  } finally { await fd.close(); }
}
// Copies the media inside the file into dir (one new folder), checking each file's SHA-256.
// Returns [{ id, file }] for included media, [{ id, original }] or [{ id, bundled }] for the rest.
async function read(file, dir, progress = () => {}) {
  const { data, base } = await readHeader(file), st = await fsp.stat(file), out = [];
  const total = data.media.reduce((n, m) => n + (Number.isFinite(m.size) ? m.size : 0), 0); let done = 0;
  await fsp.mkdir(dir, { recursive: true });
  const used = new Set();
  for (const m of data.media) {
    if (typeof m.id !== 'string' || m.id.length > 200) throw Error('This project file is damaged.');
    if (m.offset == null) { out.push({ id: m.id, name: safeName(m.name), ...(typeof m.bundled === 'string' ? { bundled: m.bundled } : {}), ...(typeof m.original === 'string' ? { original: m.original } : {}) }); continue; }
    if (!Number.isSafeInteger(m.offset) || !Number.isSafeInteger(m.size) || m.offset < 0 || m.size < 1 || base + m.offset + m.size > st.size) throw Error('This project file is damaged or incomplete.');
    let n = safeName(m.name), k = 2; const ext = path.extname(n), stem = n.slice(0, n.length - ext.length);
    while (used.has(n.toLowerCase())) n = stem + ' ' + (k++) + ext; used.add(n.toLowerCase());
    const target = path.join(dir, n);
    if (path.dirname(target) !== path.resolve(dir)) throw Error('This project file is damaged.');
    const h = crypto.createHash('sha256');
    await new Promise((resolve, reject) => {
      const r = fs.createReadStream(file, { start: base + m.offset, end: base + m.offset + m.size - 1 }), w = fs.createWriteStream(target, { flags: 'wx' });
      r.on('data', d => { h.update(d); done += d.length; progress(total ? done / total : 1); }); r.on('error', reject); w.on('error', reject); w.on('finish', resolve); r.pipe(w);
    });
    if (typeof m.sha256 === 'string' && h.digest('hex') !== m.sha256) { await fsp.unlink(target).catch(() => {}); throw Error('"' + n + '" in this project file is damaged.'); }
    out.push({ id: m.id, name: n, file: target });
  }
  return { name: String(data.name || 'Shared project').slice(0, 80), state: data.state, media: out, appVersion: typeof data.appVersion === 'string' ? data.appVersion.slice(0, 20) : null, /* 0.19 project files */ autosave: data.autosave === true && !data.media.some(m => m.offset != null) };
}
// Every place a media id appears in a project is a string equal to it, so a new id is swapped in everywhere.
function remap(state, ids) {
  if (!ids.size) return state;
  const swap = v => { if (ids.has(v)) return ids.get(v); const m = /^visor:\/\/media\/(.+)$/.exec(v); return m && ids.has(m[1]) ? 'visor://media/' + ids.get(m[1]) : v; };
  return JSON.parse(JSON.stringify(state), (k, v) => typeof v === 'string' ? swap(v) : v);
}
module.exports = { write, read, readHeader, remap, safeName, MAGIC };
