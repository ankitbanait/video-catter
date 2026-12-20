'use strict';
// Round 4, Phase J (section 15): Styles packs are downloaded only when the person asks.
// A feed is one JSON file (styles-manifest.json) published with the app's GitHub Release:
//   { "format": 1, "styles": [ { "id", "name", "version", "size", "files": [ { "path", "size", "sha256", "url" } ] } ] }
// `url` is relative to the manifest (GitHub Release assets are flat, so a pack's files are named
// <id>-<version>--<path with "/" as "__">). Every file is checked against its SHA-256 before it is used.
// Downloads resume after an interruption (HTTP Range), report progress and the space needed, and can be
// removed again. Nothing is written inside the app bundle, so its code signature stays valid.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto');
const SAFE = /^[a-z0-9][a-z0-9-]{0,40}$/, VERSION = /^\d+\.\d+\.\d+$/;

// `pins` (package.json "stylesFeedSha256") lists the SHA-256 of every Styles download list this version trusts. The
// file hashes inside a list come from the same GitHub Release as the files, so without the pin they only catch broken
// downloads; with it, a list that was changed on GitHub (for example by someone who took over the account) is refused.
function createPacks({ dir, devDir = null, feed, pins = null, fetch: doFetch = globalThis.fetch, log = () => {} }) {
  const packsDir = path.join(dir, 'packs'), downloads = path.join(dir, 'downloads'), installedFile = path.join(dir, 'installed.json');
  let manifest = null, active = null, manifestAt = 0;
  async function installed() { try { const j = JSON.parse(await fsp.readFile(installedFile, 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }
  async function saveInstalled(j) { await fsp.mkdir(dir, { recursive: true }); const t = installedFile + '.' + process.pid + '.tmp'; await fsp.writeFile(t, JSON.stringify(j, null, 1)); await fsp.rename(t, installedFile); }
  const plain = (e, what) => Object.assign(Error(what), { cause: e });

  function checkManifest(j) {
    if (!j || j.format !== 1 || !Array.isArray(j.styles)) throw Error('The Styles download list is not in a form this version understands.');
    for (const s of j.styles) {
      if (!SAFE.test(s.id || '') || !VERSION.test(s.version || '') || !Array.isArray(s.files) || !s.files.length) throw Error('The Styles download list has an entry this version cannot use.');
      for (const f of s.files) {
        const norm = path.posix.normalize(String(f.path || ''));
        if (!norm || norm.startsWith('..') || norm.startsWith('/') || norm !== f.path || !/^[\w.\-/]+$/.test(norm)) throw Error('The Styles download list names a file in an unsafe place.');
        if (!/^[a-f0-9]{64}$/.test(f.sha256 || '') || !Number.isSafeInteger(f.size) || f.size < 0 || typeof f.url !== 'string') throw Error('The Styles download list is missing a file check.');
      }
    }
    return j;
  }
  async function loadManifest(force) {
    // the list is read again after 10 minutes, so a new version shows without restarting the app
    if (manifest && !force && Date.now() - manifestAt < 600e3) return manifest;
    /* 0.19.1: when the list could not be reached, it is not tried again for a minute, so pages do not wait on the network each time */
    if (failed && !force && Date.now() - failedAt < 60e3) throw failed;
    try { return await loadNow(); } catch (e) { failed = e; failedAt = Date.now(); throw e; }
  }
  let failed = null, failedAt = 0;
  async function loadNow() {
    if (!feed) throw Error('Styles downloads are not published yet. Ask for a build with a Styles download address.');
    let res; try { res = await doFetch(feed, { headers: { Accept: 'application/json' } }); } catch (e) { throw plain(e, 'The Styles download list could not be reached. Check your internet connection and try again.'); }
    if (!res.ok) throw Error('The Styles download list could not be read (' + res.status + ').');
    const raw = Buffer.from(await res.arrayBuffer());
    if (pins) { const got = crypto.createHash('sha256').update(raw).digest('hex'); if (!pins.includes(got)) { log('styles: download list not trusted (' + got + ')'); throw Error('The Styles download list has changed since this version of Video Catter was made, so it was not used. Update Video Catter to get the new styles.'); } }
    manifest = checkManifest(JSON.parse(raw.toString('utf8'))); manifestAt = Date.now(); failed = null;
    return manifest;
  }

  async function freeBytes(where) { try { const s = await fsp.statfs(where); return s.bavail * s.bsize; } catch { return Infinity; } }
  async function status() {
    const inst = await installed(), out = { feed: !!feed, installed: inst, available: [], busy: active ? { id: active.id, done: active.done, total: active.total } : null };
    try { const m = await loadManifest(); out.available = m.styles.map(s => ({ id: s.id, name: s.name, version: s.version, size: s.size || s.files.reduce((a, f) => a + f.size, 0), installed: inst[s.id]?.version || null, update: !!inst[s.id] && inst[s.id].version !== s.version })); }
    catch (e) { out.error = e.message; }
    return out;
  }

  // Downloads one file into `part`, resuming a partial file, and checks its SHA-256.
  async function fetchFile(url, part, f, onBytes, signal) {
    let have = 0; try { have = (await fsp.stat(part)).size; } catch { }
    if (have > f.size) { await fsp.unlink(part); have = 0; }
    if (have < f.size) {
      let res; try { res = await doFetch(url, { headers: have ? { Range: 'bytes=' + have + '-' } : {}, signal }); }
      catch (e) { if (signal?.aborted) throw Error('Stopped.'); throw plain(e, 'The download stopped. Check your internet connection; it continues where it left off when you try again.'); }
      if (res.status === 200 && have) { have = 0; await fsp.unlink(part).catch(() => { }); } // the server sent the whole file again
      else if (!res.ok) throw Error('A Styles file could not be downloaded (' + res.status + ').');
      onBytes(have);
      const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
      try {
        const reader = res.body.getReader ? res.body.getReader() : null;
        if (reader) { for (; ;) { const { done, value } = await reader.read(); if (done) break; if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r)); have += value.length; onBytes(have); if (have > f.size) throw Error('A Styles file was bigger than expected, so it was not used.'); } }
        else { const buf = Buffer.from(await res.arrayBuffer()); out.write(buf); have += buf.length; onBytes(have); }
      } catch (e) { if (signal?.aborted) throw Error('Stopped.'); throw e.message?.startsWith('A Styles') ? e : plain(e, 'The download stopped. Check your internet connection; it continues where it left off when you try again.'); }
      finally { await new Promise(r => out.end(r)); }
    }
    const hash = crypto.createHash('sha256'); await new Promise((resolve, reject) => fs.createReadStream(part).on('data', d => hash.update(d)).on('end', resolve).on('error', reject));
    if (hash.digest('hex') !== f.sha256) { await fsp.unlink(part).catch(() => { }); throw Error('A downloaded Styles file did not match its check, so it was thrown away. Try again.'); }
  }

  async function install(id, onProgress = () => { }) {
    if (active) throw Error('A Styles download is already running.');
    const m = await loadManifest(true), s = m.styles.find(x => x.id === id); if (!s) throw Error('That style is not in the download list.');
    const total = s.files.reduce((a, f) => a + f.size, 0), free = await freeBytes(fs.existsSync(dir) ? dir : path.dirname(dir));
    if (free < total * 2.2 + 50e6) throw Error('Not enough free space: this style needs ' + Math.ceil(total * 2.2 / 1e6) + ' MB while it installs.');
    const controller = new AbortController(); active = { id, done: 0, total, controller };
    const stage = path.join(downloads, id + '-' + s.version), final = path.join(packsDir, id + '-' + s.version);
    try {
      const finished = new Map();
      for (const f of s.files) {
        const part = path.join(stage, f.path); await fsp.mkdir(path.dirname(part), { recursive: true });
        const base = [...finished.values()].reduce((a, b) => a + b, 0);
        await fetchFile(new URL(f.url, feed).href, part, f, n => { active.done = base + n; onProgress({ id, done: active.done, total }); }, controller.signal);
        finished.set(f.path, f.size);
      }
      await fsp.rm(final, { recursive: true, force: true }); await fsp.mkdir(packsDir, { recursive: true }); await fsp.rename(stage, final);
      // nothing in a pack is made runnable: the only program a style used (the subject lift tool) is built into the app
      const inst = await installed(), old = inst[id];
      inst[id] = { version: s.version, dir: final, installedAt: new Date().toISOString(), size: total };
      await saveInstalled(inst);
      if (old && old.dir !== final) await fsp.rm(old.dir, { recursive: true, force: true }).catch(() => { });
      log('styles: installed ' + id + ' ' + s.version);
      return inst[id];
    } finally { active = null; }
  }
  function cancel() { if (!active) return false; active.controller.abort(); return true; }
  async function remove(id) {
    if (active?.id === id) throw Error('Stop the download first.');
    const inst = await installed(); const rec = inst[id]; if (!rec) return false;
    const inside = path.relative(packsDir, rec.dir); if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) throw Error('That style is not where Video Catter keeps styles.');
    delete inst[id]; await saveInstalled(inst); await fsp.rm(rec.dir, { recursive: true, force: true });
    await fsp.rm(path.join(downloads), { recursive: true, force: true }).catch(() => { });
    log('styles: removed ' + id); return true;
  }
  // An installed pack: its folder and its style.json.
  async function get(id) {
    const rec = (await installed())[id]; if (!rec) return null;
    // 0.19, Dev build only: a newer copy of the style under styles/dev-packs is used before it is published
    if (devDir && SAFE.test(id)) try {
      const d = path.join(devDir, id), st = JSON.parse(await fsp.readFile(path.join(d, 'style.json'), 'utf8'));
      const n = v => String(v).split('.').map(Number), a = n(st.version), b = n(rec.version);
      if (VERSION.test(st.version || '') && (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0) return { ...rec, version: st.version, style: st, dir: d };
    } catch { }
    const style = JSON.parse(await fsp.readFile(path.join(rec.dir, 'style.json'), 'utf8'));
    return { ...rec, style, dir: rec.dir };
  }
  return { status, install, cancel, remove, get, installed, loadManifest, checkManifest };
}

// Builds a manifest entry for a folder (used by tools/build_styles.cjs and the tests).
async function describeFolder(folder, prefix) {
  const files = [];
  async function walk(d) { for (const e of (await fsp.readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, e.name); if (e.name.startsWith('.')) continue; if (e.isDirectory()) await walk(p); else if (e.isFile()) { const buf = await fsp.readFile(p), rel = path.relative(folder, p).split(path.sep).join('/'); files.push({ path: rel, size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), url: prefix + rel.replace(/\//g, '__') }); } } }
  await walk(folder); return files;
}
module.exports = { createPacks, describeFolder };
