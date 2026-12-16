'use strict';
/* 0.22: the footage library. A folder is indexed once, in the background, on this computer: every clip is split into shots, and each
   shot gets what is seen (Vision), who is in it, what is heard (SoundAnalysis), how steady, sharp and bright it is, and a small
   picture. Assistants add a sentence per shot once (describe_footage) and search it from then on. The rules are in
   src/engines/library-v23.cjs. Nothing is sent anywhere and the footage itself is never changed.
   Kept in <app data>/footage-library: library.json (folders), files/<key>.json, pictures/<key>/. The key is made of a file's name, size
   and change time, not its path, so a drive or folder that moves keeps its index and descriptions. */
const fsp = require('node:fs/promises'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto'), { spawn } = require('node:child_process');
const L = require('../engines/library-v23.cjs'), F = require('../engines/footage.cjs');
const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi|mts|m2ts|mpg|mpeg|3gp)$/i, IMAGE = /\.(jpe?g|png|webp|heic|tiff?)$/i, VERSION = 1, MAX_FILES = 5000, MAX_LENGTH = 4 * 3600;
const r2 = n => Math.round(n * 100) / 100, fail = m => { throw Object.assign(Error(m), { plain: true }); };

module.exports = deps => {
  const { app, ffmpeg } = deps, dir = () => path.join(app.getPath('userData'), 'footage-library'), at = (...p) => path.join(dir(), ...p);
  let folders = null, files = null, job = null, child = null;

  // ---------------------------------------------------------------- what is kept
  async function writeJson(file, value) { await fsp.mkdir(path.dirname(file), { recursive: true }); const t = file + '.' + crypto.randomUUID().slice(0, 8) + '.part'; await fsp.writeFile(t, JSON.stringify(value)); await fsp.rename(t, file); }
  let loading = null;
  const load = () => loading ||= (async () => {
    const saved = await fsp.readFile(at('library.json'), 'utf8').then(JSON.parse, () => ({})); folders = (Array.isArray(saved.folders) ? saved.folders : []).filter(f => f && typeof f.path === 'string');
    files = new Map(); for (const n of await fsp.readdir(at('files')).catch(() => [])) if (/^[a-f0-9]{24}\.json$/.test(n)) try { const f = JSON.parse(await fsp.readFile(at('files', n), 'utf8')); if (f.v === VERSION && Array.isArray(f.shots)) files.set(f.key, f); } catch {}
  })();
  const saveFolders = () => writeJson(at('library.json'), { folders });
  const saveFile = f => writeJson(at('files', f.key + '.json'), f);
  const inFolder = root => [...files.values()].filter(f => f.root === root);

  // ---------------------------------------------------------------- programs
  function exec(bin, args, limit = 600000) {
    return new Promise((resolve, reject) => {
      const p = child = spawn(bin, args, { windowsHide: true }), parts = []; let err = '';
      try { os.setPriority(p.pid, 10); } catch {} // the index never competes with editing or an export
      const timer = setTimeout(() => p.kill('SIGKILL'), limit);
      p.stdout.on('data', d => parts.push(d)); p.stderr.on('data', d => { err = (err + d).slice(-400000); });
      p.on('error', e => { clearTimeout(timer); reject(e); }); p.on('close', code => { clearTimeout(timer); if (child === p) child = null; resolve({ code, out: Buffer.concat(parts), err }); });
    });
  }
  app.on('before-quit', () => { if (job) job.stop = true; try { child?.kill('SIGKILL'); } catch {} });
  async function about(file) {
    const { err } = await exec(ffmpeg, ['-hide_banner', '-i', file], 30000), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
    const size = /Stream #[^\n]*Video:[^\n]*?, (\d{2,5})x(\d{2,5})/.exec(err);
    const own = /com\.apple\.quicktime\.creationdate\s*: (\d{4}-\d\d-\d\d)T(\d\d)/.exec(err), named = /(?:^|\D)(20\d\d)(\d\d)(\d\d)[_-](\d\d)(\d\d)(\d\d)(?:\D|$)/.exec(path.basename(file)), utc = /creation_time\s*: (\S+Z)/.exec(err);
    let date = null, hour = null;
    if (own) { date = own[1]; hour = +own[2]; } else if (named && +named[4] < 24) { date = `${named[1]}-${named[2]}-${named[3]}`; hour = +named[4]; }
    else if (utc) { const t = new Date(utc[1]); if (t.getFullYear() > 2000) { date = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; hour = t.getHours(); } }
    return { duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0, video: /Stream #[^\n]*Video:/.test(err), audio: /Stream #[^\n]*Audio:/.test(err), width: size ? +size[1] : 0, height: size ? +size[2] : 0, date, hour };
  }
  // What each moment looks like. Without the macOS helper (Windows) only the pictures and the light are known.
  async function look(file, times, folder, still) {
    if (process.platform === 'darwin') { const { code, out, err } = await exec(deps.nativeBin('seeing'), ['scenes', file, times.join(','), folder], 900000); if (code !== 0) throw Error(err.trim().slice(-200) || 'The picture could not be read.'); return JSON.parse(out.toString('utf8')); }
    const sharp = require('sharp'); sharp.cache(false); const looks = [];
    for (const [i, t] of times.entries()) { const name = `s${i + 1}.jpg`, { code } = await exec(ffmpeg, ['-v', 'error', '-y', ...(still ? [] : ['-ss', String(t)]), '-i', file, '-frames:v', '1', '-vf', 'scale=320:320:force_original_aspect_ratio=decrease', path.join(folder, name)], 60000); if (code !== 0) continue; const s = await sharp(path.join(folder, name)).greyscale().stats(); looks.push({ t, labels: [], people: 0, faces: 0, light: s.channels[0].mean / 255, thumb: name }); }
    return { width: 0, height: 0, looks };
  }

  // ---------------------------------------------------------------- one file
  async function readFile(file, root, st, key, { speech }) {
    const still = IMAGE.test(file), name = path.basename(file), place = [path.basename(root), path.relative(root, path.dirname(file))].filter(Boolean).join('/');
    const i = await about(file); if (!still && (!i.video || !(i.duration > 0.2))) throw Error('has no picture');
    const seconds = Math.min(i.duration, MAX_LENGTH), pictures = at('pictures', key); await fsp.rm(pictures, { recursive: true, force: true }); await fsp.mkdir(pictures, { recursive: true });
    let report = {}, sounds = [], words = [], notes = [];
    if (!still) try { report = await F.report(ffmpeg, file, { duration: i.duration, video: true, audio: false }, { seconds, detail: true }); } catch { notes.push('steadiness and cuts could not be measured'); }
    const shots = still ? [{ start: 0, end: 5, take: 0 }] : L.split(seconds, report.all_shot_changes || []);
    const want = shots.map(L.looks), seen = await look(file, want.flat(), pictures, still);
    if (!seen.looks.length) throw Error('no picture could be read');
    if (i.audio && !still && process.platform === 'darwin') {
      const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'vv-library-')), wav = path.join(tmp, 'sound.wav');
      try { if ((await exec(ffmpeg, ['-v', 'error', '-y', '-t', String(seconds), '-i', file, '-vn', '-ac', '1', '-ar', '16000', wav])).code === 0) {
        const r = await exec(deps.nativeBin('seeing'), ['sounds', wav, 'all'], 1800000); if (r.code === 0) sounds = JSON.parse(r.out.toString('utf8')).windows;
        if (speech && deps.speechWords && sounds.filter(w => (w.c.speech || 0) > 0.5).length >= 2) words = await deps.speechWords(wav).catch(() => { notes.push('the speech could not be read'); return []; }); } }
      finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
    }
    const old = files.get(key), used = new Set(), rows = shots.map((s, k) => {
      const mine = seen.looks.filter(x => want[k].some(t => Math.abs(t - x.t) < 0.005)), out = L.judge(s, { seen: mine, shake: report.shake?.seconds || [], blur: report.blur_times || [], sounds, words });
      if (mine[0]) { out.picture = mine[0].thumb; used.add(mine[0].thumb); } const was = old?.shots.find(o => Math.abs(o.start - s.start) < 0.05 && Math.abs(o.end - s.end) < 0.05); if (was) for (const p of ['text', 'tags', 'rating']) if (was[p] != null) out[p] = was[p];
      if (was?.speech && !out.speech) out.speech = was.speech; return out; });
    for (const x of seen.looks) if (!used.has(x.thumb)) await fsp.rm(path.join(pictures, x.thumb), { force: true });
    return { v: VERSION, key, path: file, root, name, place, kind: still ? 'image' : 'video', size: st.size, width: Math.round(seen.width || i.width), height: Math.round(seen.height || i.height), duration: still ? null : r2(i.duration), audio: i.audio, date: i.date, hour: i.hour, heard: !!words.length || !!old?.heard || (speech && !still), shots: rows, ...(notes.length ? { notes } : {}) };
  }

  // ---------------------------------------------------------------- a folder
  async function find(root, kinds) {
    const out = [], walk = async (folder, depth) => { for (const e of (await fsp.readdir(folder, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name < b.name ? -1 : 1)) {
      if (e.name.startsWith('.') || out.length >= MAX_FILES) continue; const p = path.join(folder, e.name); // links are not followed, so nothing outside the folder is read
      if (e.isDirectory()) { if (depth < 6 && !/\.(app|photoslibrary|fcpbundle|imovielibrary)$/i.test(e.name)) await walk(p, depth + 1); } else if (e.isFile() && ((kinds !== 'image' && VIDEO.test(e.name)) || (kinds !== 'video' && IMAGE.test(e.name)))) out.push(p); } };
    await walk(root, 0); return out;
  }
  const keyOf = (file, st) => crypto.createHash('sha1').update([path.basename(file), st.size, Math.round(st.mtimeMs)].join('|')).digest('hex').slice(0, 24);
  async function index(root, { kinds, speech }) {
    const mine = job = { root, state: 'running', done: 0, total: 0, added: 0, known: 0, problems: [], started: Date.now(), stop: false };
    mine.finished = (async () => {
      try {
        const list = await find(root, kinds); mine.total = list.length; const here = new Set();
        for (const file of list) {
          if (mine.stop) { mine.state = 'stopped'; return; }
          mine.current = path.basename(file);
          try {
            const st = await fsp.stat(file), key = keyOf(file, st), old = files.get(key); here.add(key);
            if (old && (!speech || old.heard || old.kind === 'image')) { if (old.path !== file || old.root !== root) { Object.assign(old, { path: file, root, place: [path.basename(root), path.relative(root, path.dirname(file))].filter(Boolean).join('/') }); await saveFile(old); } mine.known++; }
            else { const f = await readFile(file, root, st, key, { speech }); if (mine.stop) { mine.state = 'stopped'; return; } files.set(key, f); await saveFile(f); mine.added++; }
          } catch (e) { if (mine.stop) { mine.state = 'stopped'; return; } mine.problems.push(path.basename(file) + ': ' + String(e.message || e).slice(0, 160)); }
          mine.done++;
        }
        // files that were deleted or changed since the last time (only when the folder could be read)
        if (list.length) for (const f of inFolder(root)) if (!here.has(f.key) && (kinds === 'all' || f.kind === kinds) && !await fsp.access(f.path).then(() => true, () => false)) await drop(f);
        mine.state = 'done';
      } catch (e) { mine.state = 'failed'; mine.problems.push(String(e.message || e).slice(0, 200)); }
      finally { mine.ended = Date.now(); delete mine.current; }
    })();
    return mine;
  }
  async function drop(f) { files.delete(f.key); await fsp.rm(at('files', f.key + '.json'), { force: true }); await fsp.rm(at('pictures', f.key), { recursive: true, force: true }); }
  function progressOf() {
    if (!job) return null; const { root, state, done, total, added, known, current, problems } = job, o = { folder: root, state, done, total, new_files: added, already_known: known };
    if (current) o.now = current; if (state === 'running' && added > 2) o.minutes_left = Math.max(1, Math.round((Date.now() - job.started) / added * (total - done) / 60000)); if (problems.length) { o.problems = problems.slice(0, 20); if (problems.length > 20) o.more_problems = problems.length - 20; } return o;
  }
  async function start(root, o) {
    await load(); if (job?.state === 'running') { if (job.root === root) return job; fail('Another folder is being indexed: ' + job.root + '. Wait for it, or call index_footage with stop true.'); }
    let f = folders.find(x => x.path === root); const speech = o.speech ?? f?.speech ?? false, kinds = o.kinds || f?.kinds || 'all';
    if (!f) folders.push(f = { path: root, added: new Date().toISOString() }); Object.assign(f, { speech, kinds }); await saveFolders(); return index(root, { kinds, speech });
  }
  const stopJob = async () => { if (job?.state !== 'running') return false; job.stop = true; try { child?.kill('SIGKILL'); } catch {} await job.finished; return true; };

  // ---------------------------------------------------------------- tools
  const summary = list => { const shots = list.flatMap(f => f.shots); return { files: list.length, shots: shots.length, minutes: Math.round(list.reduce((n, f) => n + (f.duration || 0), 0) / 6) / 10, described: shots.filter(s => s.text).length }; };
  // An assistant only sees folders the person allows it to read now.
  async function readable(context, allowed) { await load(); const out = []; for (const f of folders) if (await allowed(f.path, context.folders || [], 'folder').then(() => true, () => false)) out.push(f.path); return out; }
  async function indexFootage(args, context, editor, { allowed }) {
    if (args.stop) { await load(); return { stopped: await stopJob(), ...(progressOf() || {}) }; }
    if (args.folder) { const root = await allowed(args.folder, context.folders || [], 'folder'); if (!(await fsp.stat(root)).isDirectory()) fail('That is a file. Give its folder.'); await start(root, args); }
    else { await load(); if (!job) fail('Give the folder to index.'); }
    const visible = await readable(context, allowed); if (!visible.includes(job.root)) return { state: job.state, note: 'A folder you may not read is being indexed.' };
    const wait = Math.max(0, Math.min(55, args.wait_seconds ?? 5)); if (job.state === 'running' && wait) await Promise.race([job.finished, new Promise(r => setTimeout(r, wait * 1000))]);
    return { ...progressOf(), ...(job.state === 'done' ? { library: summary(inFolder(job.root)) } : { note: job.state === 'running' ? 'It goes on in the background. Files that are ready can be searched already. Call index_footage again (no folder) for progress.' : undefined }) };
  }
  const row = (x, n) => { const { s, f } = x, o = { n, shot: x.id, file: f.key.slice(0, 8), start: s.start, end: s.end, quality: s.quality };
    if (f.kind === 'image') { delete o.start; delete o.end; o.kind = 'image'; } if (s.best) o.steadiest = s.best; if (s.shake != null && s.shake >= 30) o.shaky = s.shake; if (s.people) o.people = s.people; o.sees = s.text || s.labels.slice(0, 6).map(l => l[0]).join(', '); if (s.tags?.length) o.tags = s.tags; if (s.rating) o.rating = s.rating; if (s.sounds?.length) o.hears = s.sounds.slice(0, 3).join(', '); if (s.speech) o.says = s.speech.slice(0, 160); return o; };
  async function contactSheet(list) {
    const sharp = require('sharp'); sharp.cache(false); const n = list.length, cell = n <= 12 ? 300 : n <= 24 ? 240 : 190, cells = [];
    for (const [i, x] of list.entries()) { const file = at('pictures', x.f.key, String(x.s.picture || '')); if (!/^s\d+\.jpg$/.test(x.s.picture || '')) continue; try { const { data, info } = await sharp(await fsp.readFile(file)).resize(cell, cell, { fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true }); cells.push({ data, w: info.width, h: info.height, n: i + 1 }); } catch {} }
    if (!cells.length) return null; const cols = Math.min(cells.length, cells.length <= 4 ? 2 : cells.length <= 9 ? 3 : cells.length <= 20 ? 5 : 8), w = Math.max(...cells.map(c => c.w)), h = Math.max(...cells.map(c => c.h)), rows = Math.ceil(cells.length / cols), gap = 6;
    const tag = t => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${18 + 10 * t.length}" height="24"><rect width="100%" height="24" rx="4" fill="#000" fill-opacity="0.7"/><text x="50%" y="17" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#fff" text-anchor="middle">${t}</text></svg>`);
    const layers = cells.flatMap((c, i) => { const left = (i % cols) * (w + gap), top = Math.floor(i / cols) * (h + gap); return [{ input: c.data, left: left + Math.round((w - c.w) / 2), top: top + Math.round((h - c.h) / 2) }, { input: tag(String(c.n)), left: left + 5, top: top + 5 }]; });
    return sharp({ create: { width: cols * w + (cols - 1) * gap, height: rows * h + (rows - 1) * gap, channels: 3, background: '#202020' } }).composite(layers).jpeg({ quality: 74 }).toBuffer();
  }
  async function searchFootage(args, context, editor, { allowed }) {
    const roots = await readable(context, allowed); if (!folders.length) fail('No folder is in the footage library yet. Call index_footage with a folder first.'); if (!roots.length) fail('The folders in the library are not ones you may read. The person can allow them in Settings > AI assistants.');
    let pool = [...files.values()].filter(f => roots.includes(f.root)); if (args.folder) { const want = await allowed(args.folder, context.folders || [], 'folder'); pool = pool.filter(f => f.path === want || f.path.startsWith(want + path.sep)); }
    if (args.file) pool = pool.filter(f => f.key.startsWith(String(args.file)) || f.name === args.file);
    const asked = { ...args, in_order: !args.query }, found = L.search(pool, asked), offset = Math.max(0, args.offset || 0), limit = Math.max(1, Math.min(48, args.limit || 12)), list = found.slice(offset, offset + limit);
    const paths = {}, gone = []; for (const x of list) { const k = x.f.key.slice(0, 8); if (paths[k]) continue; paths[k] = x.f.path; if (!await fsp.access(x.f.path).then(() => true, () => false)) gone.push(k); }
    const out = { found: found.length, shots: list.map((x, i) => row(x, offset + i + 1)), files: paths, ...(gone.length ? { not_connected: gone } : {}), ...(found.length > offset + limit ? { more: 'offset ' + (offset + limit) } : {}) };
    if (!list.length) { out.note = 'Nothing fits. Try other words or fewer limits.'; out.words_in_the_library = L.vocabulary(pool); }
    else { const bare = list.filter(x => !x.s.text).length; out.note = 'To use shots: import_media with the paths in files, then build_timeline with the times here.' + (bare ? ' ' + bare + ' of these have only automatic labels: look (sheet true) and write what you see with describe_footage, so it is known from then on.' : ''); }
    if (!args.sheet || !list.length) return out; const picture = await contactSheet(list.map((x, i) => x)); if (!picture) return out;
    out.sheet = 'One picture per shot, numbered 1 to ' + list.length + ' in the order of this list' + (offset ? ' (add ' + offset + ' for n)' : '') + '.'; return { text: JSON.stringify(out), image: { data: picture.toString('base64'), mimeType: 'image/jpeg' } };
  }
  async function describeFootage(args, context, editor, { allowed }) {
    const roots = await readable(context, allowed), changed = new Set(), missing = []; let n = 0;
    for (const d of args.shots) { const m = /^([a-f0-9]{8})-(\d{1,4})$/.exec(String(d.shot || '')), f = m && [...files.values()].find(x => x.key.startsWith(m[1]) && roots.includes(x.root)), s = f?.shots[+m[2] - 1]; if (!s) { missing.push(d.shot); continue; }
      if (d.text !== undefined) { const t = String(d.text || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (t) s.text = t; else delete s.text; } if (d.tags !== undefined) s.tags = (d.tags || []).map(t => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 12); if (d.rating !== undefined) s.rating = d.rating; changed.add(f); n++; }
    for (const f of changed) await saveFile(f); if (!n && missing.length) fail('No shot has that id. Ids come from search_footage, such as "1a2b3c4d-2".');
    return { saved: n, ...(missing.length ? { no_such_shot: missing } : {}), left_to_describe: [...files.values()].filter(f => roots.includes(f.root)).reduce((k, f) => k + f.shots.filter(s => !s.text).length, 0) };
  }
  async function footageLibrary(args, context, editor, { allowed }) {
    const roots = await readable(context, allowed), all = [...files.values()].filter(f => roots.includes(f.root));
    return { folders: await Promise.all(roots.map(async r => ({ folder: r, ...summary(inFolder(r)), ...(await fsp.access(r).then(() => true, () => false) ? {} : { connected: false }) }))), ...(job && roots.includes(job.root) && job.state === 'running' ? { indexing: progressOf() } : {}), most_seen: L.vocabulary(all, 80), ...(roots.length ? {} : { note: 'Nothing is indexed yet. Call index_footage with a folder you may read.' }) };
  }

  // ---------------------------------------------------------------- the window: pictures of the shots in the chapter plan
  const ipc = {
    async pictures(ids) { const list = (Array.isArray(ids) ? ids : []).slice(0, 400).filter(id => typeof id === 'string'), got = await shotsById(list, null), out = {}; for (const [i, g] of got.entries()) if (g && /^s\d+\.jpg$/.test(g.picture || '')) out[list[i]] = 'data:image/jpeg;base64,' + (await fsp.readFile(at('pictures', g.key, g.picture)).catch(() => Buffer.alloc(0))).toString('base64'); return out; },
  };
  // Used by the story plan: shots by id, with their file. Only folders the caller may read.
  async function shotsById(ids, roots) { await load(); return ids.map(id => { const m = /^([a-f0-9]{8})-(\d{1,4})$/.exec(String(id)), f = m && [...files.values()].find(x => x.key.startsWith(m[1]) && (!roots || roots.includes(x.root))), s = f?.shots[+m[2] - 1]; return s ? { id, file: f.path, name: f.name, kind: f.kind, key: f.key, start: s.start, end: s.end, best: s.best, text: s.text || s.labels.slice(0, 5).map(l => l[0]).join(', '), picture: s.picture } : null; }); }
  return { handlers: { index_footage: indexFootage, footage_library: footageLibrary, search_footage: searchFootage, describe_footage: describeFootage }, ipc, shotsById, readable, contactSheet };
};
