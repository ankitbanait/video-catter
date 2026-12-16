'use strict';
// 0.15.5 (S3): the working folder (projects, media list, previews, recordings) can live somewhere else, for example
// on a larger drive. A move copies everything, checks that every file arrived with the same size, points the media
// list at the new place, and only then switches. The old folder is left as it was until the person removes it.
const fs = require('fs').promises, path = require('path');
const POINTER = 'storage-location.json';
async function list(dir, base = dir, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await list(p, base, out);
    else if (e.isFile()) out.push({ rel: path.relative(base, p), size: (await fs.stat(p)).size });
  }
  return out;
}
const inside = (child, parent) => { const r = path.relative(parent, child); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
async function move(from, to, progress = () => {}) {
  from = await fs.realpath(from);
  const parent = await fs.realpath(path.dirname(to)).catch(() => null); if (!parent) throw Error('That folder is not available.');
  to = path.join(parent, path.basename(to));
  if (inside(to, from) || inside(from, to)) throw Error('Choose a folder outside the current working folder.');
  if (await fs.readdir(to).then(l => l.length > 0, () => false)) throw Error('That folder is not empty. Choose an empty folder.');
  const files = await list(from), total = files.reduce((n, f) => n + f.size, 0) || 1; let done = 0;
  await fs.mkdir(to, { recursive: true });
  try {
    for (const f of files) { const dst = path.join(to, f.rel); await fs.mkdir(path.dirname(dst), { recursive: true }); await fs.copyFile(path.join(from, f.rel), dst); done += f.size; progress(done / total); }
    const copied = new Map((await list(to)).map(f => [f.rel, f.size]));
    for (const f of files) if (copied.get(f.rel) !== f.size) throw Error('The copy of "' + f.rel + '" is incomplete, so nothing was moved.');
    // media.json keeps full paths: those inside the old folder now point to the new one
    const reg = path.join(to, 'media.json');
    try {
      const data = JSON.parse(await fs.readFile(reg, 'utf8'));
      for (const a of Object.values(data)) for (const k of ['path', 'previewPath']) if (typeof a?.[k] === 'string' && inside(a[k], from)) a[k] = path.join(to, path.relative(from, a[k]));
      await fs.writeFile(reg, JSON.stringify(data));
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  } catch (e) { await fs.rm(to, { recursive: true, force: true }).catch(() => {}); throw e; }
  return { to, files: files.length, bytes: total };
}
async function readPointer(userData) { try { const p = JSON.parse(await fs.readFile(path.join(userData, POINTER), 'utf8')).path; return typeof p === 'string' && path.isAbsolute(p) ? p : null; } catch { return null; } }
async function writePointer(userData, folder) { const f = path.join(userData, POINTER); if (folder) await fs.writeFile(f, JSON.stringify({ path: folder })); else await fs.rm(f, { force: true }); }
/* 0.19: the built-in sounds are used where they lie, inside the app. When the app was moved or renamed, an entry that
   points to the old place is pointed to the same sound (same name and size) in this copy of the app. */
async function rehomeBuiltIn(registry, srcDir) {
  let changed = 0;
  for (const a of Object.values(registry || {})) {
    const m = typeof a?.path === 'string' && a.path.match(/app\.asar\.unpacked[\\/]src[\\/](sfx|music)[\\/](\d+\.m4a)$/); if (!m) continue;
    if (await fs.access(a.path).then(() => true, () => false)) continue;
    const now = path.join(srcDir, m[1], m[2]), st = await fs.stat(now).catch(() => null); if (!st?.isFile() || st.size !== a.size) continue;
    if (a.previewPath === a.path) a.previewPath = now;
    a.path = now; changed++;
  }
  return changed;
}

module.exports = { rehomeBuiltIn, move, list, readPointer, writePointer, inside, POINTER };
