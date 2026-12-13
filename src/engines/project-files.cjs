'use strict';
// 0.19 project files: every video project also lives as one .vcproj file in the projects folder, so removing a
// project from the app never loses it. The file uses the shareable format (project-file.cjs) without media inside:
// media is listed by where it is on this computer. The header carries autosave:true and the project's id; only a file
// with that mark (written here) is ever replaced or shown in the file manager. The folder is kept by the main process
// in a small settings file; the window never names a folder to write to.
const fs = require('fs'), fsp = fs.promises, path = require('path');
const PF = require('./project-file.cjs');
const EXT = '.vcproj';

// A project name as a file name: safe on macOS and Windows, one line, never empty, never a way out of the folder.
function safeProjectName(name) {
  let n = String(typeof name === 'string' ? name : '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80).replace(/[\s.]+$/, '');
  if (!n) n = 'Untitled video';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n)) n = '_' + n;
  return n;
}
// The first free "<base>.vcproj", "<base> 2.vcproj", "<base> 3.vcproj"... taken(name) answers whether a name is in use.
async function freeName(base, taken) {
  for (let n = 1; n <= 999; n++) { const name = base + (n > 1 ? ' ' + n : '') + EXT; if (!(await taken(name))) return name; }
  throw Error('Choose another name for the project.');
}
// Small settings files are written beside themselves and renamed into place, so a crash never leaves half a file.
async function writeJsonAtomic(file, data) {
  const temp = file + '.' + process.pid + '.tmp';
  try { await fsp.writeFile(temp, JSON.stringify(data), { mode: 0o600 }); await fsp.rename(temp, file); }
  catch (e) { await fsp.unlink(temp).catch(() => {}); throw e; }
}
const validId = id => typeof id === 'string' && /^[\w.-]{1,80}$/.test(id);

function createProjectFiles({ settingsFile, defaultFolder, log = () => {} }) {
  let chosen, loaded = false, chain = Promise.resolve();
  const known = new Map();      // project id -> its file, checked once in this session
  const adoptable = new Set();  // autosave files the person opened in this session (a deleted project brought back)
  const load = async () => {
    if (loaded) return; loaded = true;
    try { const f = JSON.parse(await fsp.readFile(settingsFile, 'utf8')).folder; if (typeof f === 'string' && path.isAbsolute(f)) chosen = f; } catch {}
  };
  async function folder() { await load(); return { folder: chosen || defaultFolder, isDefault: !chosen }; }
  async function setFolder(dir) {
    if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw Error('That folder is not available.');
    const real = await fsp.realpath(dir).catch(() => null);
    if (!real || !(await fsp.stat(real).then(s => s.isDirectory(), () => false))) throw Error('That folder is not available.');
    await load(); chosen = real; await writeJsonAtomic(settingsFile, { folder: real });
    return folder();
  }
  // The real path of a file this app wrote as a project's own file, or null. Nothing else is replaced or revealed.
  async function written(file, id) {
    if (typeof file !== 'string' || file.length > 2000 || !path.isAbsolute(file) || path.extname(file).toLowerCase() !== EXT) return null;
    const real = await fsp.realpath(file).catch(() => null); if (!real || path.extname(real).toLowerCase() !== EXT) return null;
    if (!(await fsp.stat(real).then(s => s.isFile(), () => false))) return null;
    let data; try { data = (await PF.readHeader(real)).data; } catch { return null; }
    if (data.autosave !== true || data.media.some(m => m && m.offset != null)) return null;
    if (id !== undefined && data.projectId !== id && !adoptable.has(real)) return null;
    return real;
  }
  // media: [{ id, file, name, kind, bundled? }] built by the main process from its own list of imported files.
  function save({ id, name, state, media, file }) {
    const run = chain.then(async () => {
      if (!validId(id)) throw Error('Invalid project');
      if (!state || typeof state !== 'object' || !Array.isArray(state.assets)) throw Error('Invalid project');
      let target = known.get(id) || await written(file, id), fresh = false;
      if (!target) {
        const dir = (await folder()).folder; await fsp.mkdir(dir, { recursive: true });
        const real = await fsp.realpath(dir), base = safeProjectName(name);
        for (let tries = 0; !target; tries++) {
          const n = await freeName(base, x => fsp.access(path.join(real, x)).then(() => true, () => false)), t = path.join(real, n);
          if (path.dirname(t) !== real) throw Error('Invalid project name');
          // The name is taken with an empty file first, so two projects made together never share one.
          try { await (await fsp.open(t, 'wx')).close(); target = t; fresh = true; } catch (e) { if (e.code !== 'EEXIST' || tries > 20) throw e; }
        }
      }
      try { await PF.write(target, { name, state }, media, false, undefined, { autosave: true, projectId: id }); }
      catch (e) { if (fresh) await fsp.unlink(target).catch(() => {}); else known.delete(id); throw e; }
      known.set(id, target); adoptable.delete(target);
      return { file: target, name: path.basename(target) };
    });
    chain = run.catch(e => { log('project-file', { error: String(e && e.message || e) }); });
    return run;
  }
  // Called when the person opens a file through the Open dialog: an autosave file may then become that project's file again.
  function opened(real, autosave) { if (autosave === true && typeof real === 'string') { adoptable.add(real); return true; } return false; }
  return { folder, setFolder, save, written, opened };
}
module.exports = { createProjectFiles, safeProjectName, freeName, writeJsonAtomic, EXT };
