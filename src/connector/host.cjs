'use strict';
// Main-process side of the connector: what needs the file system or a render before the request is
// handed to the editor window. Reading files stays here so the rules about which folders an assistant
// may read are enforced in one place.
const fs = require('node:fs/promises'), path = require('node:path'), { randomUUID } = require('node:crypto');
const MEDIA = /\.(mp4|mov|m4v|webm|mkv|avi|mpg|mpeg|wmv|flv|3gp|mts|m2ts|ts|ogv|mp3|wav|m4a|aac|ogg|flac|aif|aiff|opus|wma|png|jpe?g|webp|gif|tiff?|avif|heic)$/i;
const kindOf = name => /\.(png|jpe?g|webp|gif|tiff?|avif|heic)$/i.test(name) ? 'image' : /\.(mp3|wav|m4a|aac|ogg|flac|aif|aiff|opus|wma)$/i.test(name) ? 'audio' : 'video';
const STYLE_TOOLS = new Set(['list_styles', 'get_style', 'get_style_job', 'start_style_job', 'save_plan', 'add_generated_image', 'set_shot', 'get_review_notes', 'reply_to_note', 'render_shot', 'render_film', 'publish_version']);
const SETTINGS = 'Video Catter is now showing the person an "Allow a folder" button; ask them to allow the folder that holds their media, then try again. (It is also in Settings → Connect an AI assistant.)';

function createHost({ window: getWindow, root, register, job, exportProject, styles, memory = null, extras = () => ({}), log = () => {}, importDone = () => {} }) {
  // Asks the editor window to run a command. The window answers {ok, result} or {ok:false, error}.
  async function editor(name, args) {
    const win = getWindow(); if (!win || win.isDestroyed()) throw Error('The Video Catter window is not open.');
    const answer = await win.webContents.executeJavaScript(`window.visorCommands?window.visorCommands.run(${JSON.stringify(name)},${JSON.stringify(args)}):({ok:false,error:'Video Catter is still starting. Try again in a moment.'})`, true);
    if (!answer?.ok) throw Error(answer?.error || 'Video Catter could not do that.');
    return answer.result;
  }
  const real = file => fs.realpath(file).catch(() => null);
  // 0.16.1 (A12): the first time an assistant needs media and no folder is allowed, Video Catter itself offers
  // "Allow a folder" (the person still chooses it in the system folder picker).
  let askedAt = 0;
  const askForFolder = () => { if (Date.now() - askedAt < 60000) return; askedAt = Date.now(); try { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('connector-folder-needed'); } catch {} };
  /* 0.15 (Win-fix 11): a drive root (E:\) is allowed too (base + sep was E:\\), and Windows paths compare without case */
  const inside = (target, base) => { const rel = path.relative(process.platform === 'win32' ? base.toLowerCase() : base, process.platform === 'win32' ? target.toLowerCase() : target); return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel)); };
  async function allowed(file, folders, what = 'file') {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error(`Give the full path of the ${what}, starting with ${process.platform === 'win32' ? 'a drive letter such as "C:\\"' : '"/"'}.`);
    const target = await real(file); if (!target) throw Error(`There is no ${what} at ${file}.`);
    for (const folder of folders) { const base = await real(folder); if (base && inside(target, base)) return target; }
    if (!folders.length) askForFolder();
    throw Error(`"${file}" is outside the folders Video Catter may read. ${folders.length ? 'Allowed: ' + folders.join(', ') + '.' : 'No folder is allowed yet.'} ${SETTINGS}`);
  }
  async function assets(files, folders) {
    const targets = []; for (const file of files) targets.push(await allowed(file, folders)); // every path is checked before anything is read
    const out = [], problems = [];
    // 0.15.5: the "Preparing footage" dialog that HEVC/HDR files open is closed when the batch ends (it stayed at 99%),
    // and files that did import are kept when others fail; the answer lists the ones that were skipped.
    try { for (const [i, target] of targets.entries()) { try { out.push(await register(target)); } catch (e) { problems.push(path.basename(files[i]) + ': ' + e.message); } } }
    finally { try { importDone(); } catch {} }
    if (!out.length && files.length) throw Error('No file could be imported. ' + problems.join(' '));
    out.problems = problems;
    return out;
  }
  async function listMedia(args, folders) {
    if (!folders.length) askForFolder();
    if (!args.folder) return { data: { allowed_folders: folders, note: folders.length ? 'Call list_media with one of these folders to see its files.' : 'No folder is allowed yet. ' + SETTINGS } };
    const folder = await allowed(args.folder, folders, 'folder');
    if (!(await fs.stat(folder)).isDirectory()) throw Error(`${args.folder} is a file, not a folder.`);
    const entries = await fs.readdir(folder, { withFileTypes: true }), files = [], subfolders = [];
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) { subfolders.push(e.name); continue; }
      if (!e.isFile() || !MEDIA.test(e.name)) continue;
      const stat = await fs.stat(path.join(folder, e.name)).catch(() => null); if (!stat) continue;
      files.push({ path: path.join(folder, e.name), name: e.name, kind: kindOf(e.name), size_mb: Math.round(stat.size / 1048576 * 10) / 10, modified: stat.mtime.toISOString() });
    }
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    /* 0.21: a trip folder holds hundreds of files. Rows are short (the path is folder + "/" + name), a kind can be
       asked for alone, and offset reaches the files past the first page (before, files after the 300th could not be listed). */
    const counts = {}; for (const f of files) counts[f.kind] = (counts[f.kind] || 0) + 1;
    const wanted = args.kind ? files.filter(f => f.kind === args.kind) : files, from = Math.max(0, args.offset | 0), max = Math.min(1000, Math.max(1, args.limit | 0 || 300)), page = wanted.slice(from, from + max);
    return { data: { folder, total: counts, columns: 'name, kind, size_mb', path_of_a_file: 'folder + "/" + name', files: page.map(f => [f.name, f.kind, f.size_mb]), ...(from + page.length < wanted.length ? { more: `${wanted.length - from - page.length} more: call again with offset ${from + page.length}.` } : {}), subfolders: subfolders.sort().slice(0, 100) } };
  }
  // 0.15.5: frames are rendered one at a time (parallel get_frame calls used to fail with "busy").
  let frameChain = Promise.resolve();
  const oneAtATime = fn => { const run = frameChain.then(fn, fn); frameChain = run.catch(() => {}); return run; };
  async function still(state, time, speed, width) {
    const file = path.join(root, 'frame-' + randomUUID() + '.png');
    try {
      await job(() => exportProject(state, { format: 'Frame', resolution: '720p', time: time * (speed || 1), captions: 'Burn into video' }, async () => file));
      const sharp = require('sharp'); sharp.cache(false);
      return await sharp(file).resize({ width, height: width, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    } finally { await fs.unlink(file).catch(() => {}); }
  }
  // A contact sheet: several moments in one picture, each labelled with its time. Far fewer tokens than one image each.
  function frames(args) {
    return oneAtATime(async () => {
      // 0.16.1 (M8): at "cuts" takes a frame just after every cut, at "titles" one in the middle of every text layer
      let times = [...new Set((args.times || []).map(t => Math.round(t * 100) / 100))];
      const got = await editor('_state', { project_id: args.project_id, time: times.length ? Math.max(...times) : 0 }), { state, name, speed } = got;
      if (args.at) {
        const sp = speed || 1, real = (state.clips || []).filter(c => c.asset !== 'blank'); let at = 0; const found = [];
        if (args.at === 'cuts') for (const c of real) { const len = c.end - c.start; found.push((at + Math.min(.25, len / 2)) / sp); at += len; }
        else for (const e of state.elements || []) found.push((e.start + e.end) / 2 / sp);
        times = [...new Set([...times, ...found].map(t => Math.round(t * 100) / 100))].sort((a, b) => a - b);
        if (!times.length) throw Object.assign(Error(args.at === 'cuts' ? 'The project has no clips.' : 'The project has no text layers.'), { plain: true });
      }
      if (!times.length) throw Object.assign(Error('Give times, or at "cuts" or "titles".'), { plain: true });
      const all = times.length; times = times.slice(0, 24);
      const sharp = require('sharp'); sharp.cache(false);
      const cell = times.length <= 4 ? 480 : times.length <= 12 ? 360 : 260, cols = times.length <= 4 ? Math.min(2, times.length) : times.length <= 9 ? 3 : times.length <= 16 ? 4 : 6, shots = [];
      for (const t of times) { const buf = await still(state, t, speed, cell); const m = await sharp(buf).metadata(); shots.push({ buf, w: m.width, h: m.height, t }); }
      const w = Math.max(...shots.map(x => x.w)), h = Math.max(...shots.map(x => x.h)), rows = Math.ceil(shots.length / cols), gap = 6;
      const label = t => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="26"><rect width="96" height="26" rx="4" fill="#000" fill-opacity="0.7"/><text x="48" y="18" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#fff" text-anchor="middle">${String(t)} s</text></svg>`);
      const layers = shots.flatMap((x, i) => { const left = (i % cols) * (w + gap), top = Math.floor(i / cols) * (h + gap); return [{ input: x.buf, left, top }, { input: label(x.t), left: left + 6, top: top + 6 }]; });
      const image = await sharp({ create: { width: cols * w + (cols - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#202020' } }).composite(layers).jpeg({ quality: 72 }).toBuffer();
      return { text: `${shots.length} frames of "${name}" at ${times.join(', ')} s, left to right, top to bottom.${all > times.length ? ` ${all - times.length} more were left out (24 at most); ask again with times for the rest.` : ''}`, image: { data: image.toString('base64'), mimeType: 'image/jpeg' } };
    });
  }
  async function frame(args) { return oneAtATime(() => frameNow(args)); }
  async function frameNow(args) {
    const { state, name, speed } = await editor('_state', { project_id: args.project_id, time: args.time });
    const file = path.join(root, 'frame-' + randomUUID() + '.png');
    try {
      await job(() => exportProject(state, { format: 'Frame', resolution: '720p', time: args.time * (speed || 1), captions: 'Burn into video' }, async () => file));
      const sharp = require('sharp'); sharp.cache(false); /* 0.15 (Win-fix 3): no libvips file cache (it held files open) */ const image = await sharp(file).resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      return { text: `Frame at ${args.time} s of "${name}".`, image: { data: image.toString('base64'), mimeType: 'image/jpeg' } };
    } finally { await fs.unlink(file).catch(() => {}); }
  }
  // One entry point for every tool. `context.folders` are the folders the person allowed.
  /* 0.19: the editing memory answers its own tools; an edit made before the memory was read carries one reminder */
  const EDITS = new Set(require('./tools.cjs').tools.filter(t => t.permission === 'edit').map(t => t.name));
  async function execute(name, args, context) {
    if (memory && memory.TOOLS.has(name)) return { data: await memory.execute(name, args, editor, (n, x) => execute(n, x, context)) };
    // 0.20: a dry run only works for edits the page makes on its own; host-side tools would act for real
    if (args && args.preview === true && (extras()[name] || ['insert_clip', 'add_audio_clip', 'add_overlay', 'replace_clip'].includes(name) && args.file)) throw Object.assign(Error('preview is not available for ' + name + (args.file ? ' with file' : '') + '.'), { plain: true });
    const extra = extras()[name]; if (extra) { const r = await extra(args || {}, context, editor, { assets, allowed, next: (a = args) => run(name, a, context), run: (n, a) => run(n, a, context) }); return r && (r.image || r.text) && !r.data ? r : { data: r && r.data !== undefined && Object.keys(r).length === 1 ? r.data : r }; }
    const out = await run(name, args, context);
    if (memory && EDITS.has(name) && out && out.data && typeof out.data === 'object' && !Array.isArray(out.data)) { const n = memory.nudge(); if (n) out.data = { ...out.data, editing_memory: n }; }
    return out;
  }
  async function run(name, args, context) {
    try {
      if (name === 'list_media') return await listMedia(args, context.folders);
      if (STYLE_TOOLS.has(name)) { const s = typeof styles === 'function' ? styles() : styles; if (!s) throw Error('The Styles studio is not ready yet.'); return await s.execute(name, args, context); }
      if (name === 'get_frame') return await frame(args);
      if (name === 'get_frames') return await frames(args);
      // 0.15.5: a file given to insert_clip or add_audio_clip is imported into the project first
      if ((name === 'insert_clip' || name === 'add_audio_clip' || name === 'add_overlay' || name === 'replace_clip') && args.file) {
        const { file, ...rest } = args; const list = await assets([file], context.folders);
        await editor('import_media', { project_id: args.project_id, assets: [...list], add_to_timeline: false });
        return { data: await editor(name, { ...rest, asset_id: list[0].id }) };
      }
      if (name === 'create_draft' || name === 'import_media') { const { files = [], ...rest } = args; const list = await assets(files, context.folders), data = await editor(name, { ...rest, assets: [...list] }); return { data: list.problems?.length && data && typeof data === 'object' ? { ...data, skipped: list.problems } : data }; }
      // 0.16.1 (M12): a LUT (.cube) from an allowed folder; the editor fits it into a look
      if (name === 'set_clip_lut') {
        const { file, ...rest } = args; const target = await allowed(file, context.folders, '.cube file');
        if (!/\.cube$/i.test(target)) throw Error('Give a .cube LUT file.');
        const st = await fs.stat(target); if (st.size > 12e6) throw Error('That LUT file is larger than 12 MB.');
        return { data: await editor(name, { ...rest, cube_text: await fs.readFile(target, 'utf8'), lut_name: path.basename(target).replace(/\.cube$/i, '') }) };
      }
      if (name === 'add_camera') { const { file, ...rest } = args; return { data: await editor(name, { ...rest, asset: (await assets([file], context.folders))[0] }) }; }
      return { data: await editor(name, args) };
    } catch (e) {
      if (/A task is already running/.test(e?.message || '')) { const m = /\(([^)]+)\)/.exec(e.message); throw Error('Video Catter is busy' + (m ? ' with ' + m[1] : ' with another task') + '. Try again in a moment.'); }
      throw e;
    }
  }
  return { execute, editor, allowed, listMedia };
}

// Entry for Claude Desktop's config file: it starts the bridge with the app's own runtime.
function claudeEntry({ execPath, bridge, connectionFile }) { return { command: execPath, args: [bridge, '--connection', connectionFile], env: { ELECTRON_RUN_AS_NODE: '1' } }; }
// Adds (or refreshes) the Video Catter entry in Claude Desktop's config, keeping everything else in the
// file and saving a copy of the previous file first. Refuses to touch a file it cannot read as JSON.
async function installClaude(configFile, entry) {
  let config = {}, previous = null;
  try { previous = await fs.readFile(configFile, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (previous !== null && previous.trim()) {
    try { config = JSON.parse(previous); } catch { throw Error('Claude Desktop\'s settings file could not be read, so it was left untouched. Use "Show manual setup" instead.'); }
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Claude Desktop\'s settings file has an unexpected shape, so it was left untouched. Use "Show manual setup" instead.');
  }
  if (config.mcpServers !== undefined && (typeof config.mcpServers !== 'object' || config.mcpServers === null || Array.isArray(config.mcpServers))) throw Error('Claude Desktop\'s settings file has an unexpected shape, so it was left untouched. Use "Show manual setup" instead.');
  const servers = { ...(config.mcpServers || {}) }; delete servers['video-visor'];
  const next = { ...config, mcpServers: { ...servers, 'video-catter': entry } };
  // same safe write as the other assistants' files: keeps the file's permissions and its symlink, private backup
  const backup = await require('./targets.cjs').writeSafely(configFile, JSON.stringify(next, null, 2) + '\n', previous);
  return { file: configFile, backup };
}
module.exports = { createHost, claudeEntry, installClaude };
