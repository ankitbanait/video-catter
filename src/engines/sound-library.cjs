'use strict';
// "My sound library": folders of sound effects and music on the person's own disk, indexed in place. Nothing is copied
// or uploaded. Each file is read once with ffmpeg (argument array, through the app's run()) for its length, loudness,
// loudest moment and a 64-point waveform; music also gets a tempo. The index is one JSON file, written atomically.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const beats = require('./beats.cjs');

const VERSION = 1, RATE = beats.RATE, MAX_FILES = 20000, WORKERS = 4, SFX_SECONDS = 120, MUSIC_SECONDS = 60;
const AUDIO = /\.(wav|mp3|m4a|aiff?|flac|ogg)$/i;
const CATEGORIES = ['Whoosh', 'Riser', 'Impact', 'Hit', 'Click', 'Pop', 'Glitch', 'Transition', 'Paper', 'Camera', 'Interface', 'Ambience', 'Foley', 'Drone', 'Voice', 'Meme', 'Cash', 'Bell', 'Nature', 'Vehicle', 'Weapon', 'Horror', 'Music'];
// Keyword rules. The order breaks ties; '~' marks a weak word that loses to a strong one anywhere in the path.
// A word of 5 letters or more also matches longer words that start with it (riser -> risers, laugh -> laughter).
const RULES = [
  ['Meme', ['meme', 'famous', 'bruh', /^fa{2,}h+$/, 'vine', 'airhorn', 'oof', 'sus']],
  ['Cash', ['cash', 'coin', 'money', 'register', 'cha ching', 'kaching', 'ka ching', '~purchase']],
  ['Camera', ['camera', 'shutter', '~photo']],
  ['Riser', ['riser', 'rise', 'rising', 'build up', 'buildup', 'uplifter', 'uplift', '~build', '~swell']],
  ['Whoosh', ['whoosh', 'woosh', 'swoosh', 'swish', 'whip', 'fly by', 'flyby', 'pass by', 'passby', 'swoop']],
  ['Impact', ['impact', 'boom', 'sub drop', 'subdrop', 'braaam', 'braam', 'thud', '~explosion', '~slam dunk']],
  ['Hit', ['hit', 'punch', 'slam', 'smack', 'kick']],
  ['Click', ['click', 'button', 'beep', 'mouse', 'keyboard', 'typing', '~tap']],
  ['Interface', ['ui', 'hud', 'interface', 'menu', 'notification', 'notify', 'alert']],
  ['Glitch', ['glitch', '~digital', '~static', '~distortion', '~error']],
  ['Pop', ['pop', 'bubble']],
  ['Paper', ['paper', 'crumple', 'pencil', 'pen', '~page', '~book', '~writing']],
  ['Bell', ['bell', 'ding', 'chime']],
  ['Weapon', ['weapon', 'gun', 'gunshot', 'pistol', 'rifle', 'sword', 'reload', 'bullet', 'arrow', 'bow', '~blade']],
  ['Vehicle', ['vehicle', 'car', 'engine', 'truck', 'train', 'plane', 'airplane', 'jet', 'motorcycle', 'motorbike', 'helicopter', '~horn']],
  ['Horror', ['horror', 'creepy', 'scary', 'ghost', 'jumpscare', 'jump scare', 'haunted', '~evil', '~monster', '~creature']],
  ['Voice', ['laugh', 'scream', 'breath', 'voice', 'gasp', 'sigh', 'shout', 'yell', 'vocal', 'cry', '~emotion']],
  ['Drone', ['drone', '~hum']],
  ['Transition', ['transition']],
  ['Ambience', ['ambience', 'ambiance', 'ambient', 'atmosphere', 'atmos', 'athmosphere', 'room tone', 'roomtone', 'city', 'forest', 'rain', 'crowd']],
  ['Nature', ['nature', 'bird', 'wind', 'ocean', 'river', 'thunder', 'storm', 'animal', 'dog', 'cat', 'insect', '~water', '~fire', '~wave']],
  ['Foley', ['foley', 'footstep', 'footsteps', 'clothes', 'cloth', 'door', 'keys', 'kitchen', 'domestic', 'drawer', 'cabinet', 'cupboard', 'shoes', '~glass', '~bottle', '~chair', '~step']],
].map(([cat, kws], order) => ({ cat, order, kws: kws.map(k => k instanceof RegExp ? { re: k, s: 2 } : { w: k.replace(/^~/, ''), s: k[0] === '~' ? 1 : 2 }) }));
// Query-only words (Hindi and Hinglish) for a category.
const ALIASES = { 'धमाका': 'Impact', dhamaka: 'Impact', 'पैसा': 'Cash', paisa: 'Cash', paise: 'Cash', 'हंसी': 'Voice', hasi: 'Voice', 'बारिश': 'Ambience', baarish: 'Ambience', barish: 'Ambience', 'घंटी': 'Bell', ghanti: 'Bell', 'डर': 'Horror', darr: 'Horror', dar: 'Horror', 'गाना': 'Music', gaana: 'Music', gana: 'Music', 'संगीत': 'Music', sangeet: 'Music', song: 'Music', songs: 'Music', bgm: 'Music' };
const MUSIC = new Set(['music', 'musics', 'song', 'songs', 'bgm', 'soundtrack', 'soundtracks']);
const STOP = new Set('the and of for with from in on to by an pack packs part vol volume sound sounds sfx effect effects effcts wav mp3 aif aiff flac ogg m4a files file free royalty bundle collection complete ultimate all one new bonus edition library folder misc mixed various'.split(' '));

const words = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/&/g, ' and ').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const hashId = w => w.length >= 6 && /^[0-9a-f]+$/.test(w) && /\d/.test(w) && /[a-f]/.test(w);
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);

function wordMatches(kw, tokens, joined) {
  if (kw.re) return tokens.some(t => kw.re.test(t));
  const w = kw.w;
  if (w.includes(' ')) return joined.includes(' ' + w + ' ') || joined.includes(' ' + w + 's ');
  return tokens.some(t => t === w || t === w + 's' || t === w + 'es' || (w.length >= 5 && t.startsWith(w)));
}
// Best category for one piece of text: { cat, s (strength), order } or null.
function matchText(tokens) {
  const joined = ' ' + tokens.join(' ') + ' '; let best = null;
  for (const r of RULES) for (const kw of r.kws) if ((!best || kw.s > best.s) && wordMatches(kw, tokens, joined)) best = { cat: r.cat, s: kw.s, order: r.order };
  return best;
}
// The file name first, then the folders from the nearest up; a strong word beats a weak one, then nearer beats farther.
function categorise(levels) {
  let best = null;
  levels.forEach((tokens, level) => { const m = matchText(tokens); if (m && (!best || m.s > best.s)) best = { ...m, level }; });
  return best ? best.cat : 'Foley';
}
// "0440cf95-Epic-Risers" -> "Epic Risers", "DSGNWhsh_Short Whip, Short Whoosh 10_Ocular Sounds_Quick Whips_..." ->
// "Short Whip, Short Whoosh 10", "01 - glitch_02" -> "Glitch 02".
function cleanName(file) {
  let s = path.basename(file).replace(/\.[^.]+$/, '').trim();
  s = s.replace(/^([0-9a-f]{6,})[-_ ]+/i, (m, h) => hashId(h.toLowerCase()) ? '' : m);
  let segs = s.split('_').map(x => x.trim()).filter(Boolean);
  // a UCS category code such as DSGNWhsh, FOLYClth or RAIN, when a description follows it
  if (segs.length > 1 && /^[A-Z]{3,}[A-Za-z]{0,6}$/.test(segs[0]) && /[A-Za-z]{3,}/.test(segs[1]) && (/[a-z]/.test(segs[0]) || /\s/.test(segs[1]))) segs.shift();
  // a description followed by the maker, pack and collection names
  if (segs.filter(x => /\S\s+\S/.test(x)).length >= 3) segs = [segs[0]];
  s = segs.join(' ').replace(/^page\s+\d+\s*-\s*/i, '').replace(/^\d+\s*[.)\-]\s*/, '').replace(/^\d+\s+(?=\D)/, '');
  s = s.replace(/[_]+/g, ' ').replace(/\s*-\s*/g, ' ').replace(/(\D)\.(\d+)$/, '$1 $2').replace(/\s+/g, ' ').replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '');
  if (!s) s = path.basename(file).replace(/\.[^.]+$/, '');
  if (s === s.toLowerCase() || s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  return s;
}
function folderWords(segments) {
  const out = []; for (const seg of segments) for (const w of words(seg)) if (w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w) && !hashId(w) && !out.includes(w)) out.push(w);
  return out;
}
// Name, kind, category and tags from where the file sits. rel: path below the folder; rootName: the folder's own name.
function describe(rel, rootName, kindOption) {
  const parts = rel.split(/[\\/]/), file = parts.pop(), segments = [rootName, ...parts];
  const kind = kindOption === 'music' || kindOption === 'sfx' ? kindOption : segments.some(s => words(s).some(w => MUSIC.has(w))) ? 'music' : 'sfx';
  const name = cleanName(file);
  const category = kind === 'music' ? 'Music' : categorise([[...new Set([...words(name), ...words(file.replace(/\.[^.]+$/, ''))])], ...segments.slice().reverse().map(words)]);
  const tags = [category.toLowerCase(), ...folderWords(segments)].filter((w, i, a) => a.indexOf(w) === i).slice(0, 24);
  return { name, kind, category, tags };
}

// Samples (Float32Array at RATE) -> loudness (gated RMS in dBFS, close to LUFS for most material), the time of the
// loudest 10 ms (at its strongest sample) and a 64-point waveform (peaks, 0-1).
function measure(x) {
  const n = x.length; let peak = 0;
  for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
  const B = Math.round(RATE * 0.4), blocks = [];
  for (let i = 0; i < n; i += B) { const j = Math.min(n, i + B); if (j - i < B / 4 && blocks.length) break; let s = 0; for (let k = i; k < j; k++) s += x[k] * x[k]; blocks.push(s / (j - i)); }
  const loud = blocks.filter(p => p > 1e-7), mean = l => l.reduce((a, b) => a + b, 0) / (l.length || 1), rel = mean(loud) / 10;
  const gated = loud.filter(p => p >= rel), power = mean(gated);
  const loudness = gated.length && power > 0 ? Math.round(10 * Math.log10(power) * 10) / 10 : null;
  const W = Math.round(RATE * 0.01); let top = -1, at = 0;
  for (let i = 0; i + W <= n || (i === 0 && n); i += W) { let s = 0; const j = Math.min(n, i + W); for (let k = i; k < j; k++) s += x[k] * x[k]; if (s > top) { top = s; at = i; } }
  let best = at, m = -1; for (let k = at; k < Math.min(n, at + W); k++) { const a = Math.abs(x[k]); if (a > m) { m = a; best = k; } }
  const waveform = new Array(64).fill(0);
  if (n && peak > 0) for (let b = 0; b < 64; b++) { const i0 = Math.floor(b * n / 64), i1 = Math.max(i0 + 1, Math.floor((b + 1) * n / 64)); let p = 0; for (let k = i0; k < i1 && k < n; k++) { const a = Math.abs(x[k]); if (a > p) p = a; } waveform[b] = Math.round(p / peak * 100) / 100; }
  const sh = n <= RATE * 20 ? shape(x) : null;
  return { loudness, peakAt: Math.round(best / RATE * 1000) / 1000, waveform, ...(sh ? { shape: sh } : {}) };
}
// 0.22: the shape of a short sound, so an assistant that cannot hear can choose and place it. Times in seconds.
// startAt: where it becomes audible (40 dB under its loudest 5 ms). arriveAt: where it first comes within 6 dB of its
// loudest. peakAt: its loudest 5 ms. anchor says which of these should land on the picture: a sound that swells for
// 0.45 s or more (a riser) lands by its peak; a fast sound whose body arrives 0.1 s or more before the peak lands by its
// arrival; anything else by its peak. feel: plain words from attack, decay, brightness and bass share.
function shape(x, rate = RATE) {
  const n = x.length, W = Math.max(1, Math.round(rate * 0.005)), env = [];
  for (let i = 0; i < n; i += W) { let s = 0; const j = Math.min(n, i + W); for (let k = i; k < j; k++) s += x[k] * x[k]; env.push(Math.sqrt(s / (j - i))); }
  let top = 0, pk = 0; for (let i = 0; i < env.length; i++) if (env[i] > top) { top = env[i]; pk = i; }
  if (!(top > 1e-5)) return null;
  let peak = 0; for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > peak) peak = v; }
  const lvl = db => top * Math.pow(10, db / 20), first = db => { const t = lvl(db); for (let i = 0; i <= pk; i++) if (env[i] >= t) return i; return pk; };
  const t = i => Math.round(i * W / rate * 1000) / 1000, i40 = first(-40), i20 = first(-20), i6 = first(-6), i3 = first(-3);
  const rise = (i3 - i20) * W / rate; let end = env.length; { const q = lvl(-30); for (let i = pk; i < env.length; i++) if (env[i] < q) { let ok = true; for (let k = i; k < Math.min(env.length, i + 10); k++) if (env[k] >= q) { ok = false; break; } if (ok) { end = i; break; } } }
  const decay = (end - pk) * W / rate, anchor = rise >= 0.45 ? 'peak' : (pk - i6) * W / rate >= 0.1 ? 'arrival' : 'peak';
  // brightness from zero crossings of the audible part, bass share from a one-pole low-pass at 250 Hz
  const a0 = i40 * W, a1 = Math.min(n, end * W); let zc = 0, low = 0, all = 0, y = 0; const k = 1 - Math.exp(-2 * Math.PI * 250 / rate);
  for (let i = a0 + 1; i < a1; i++) { if ((x[i] >= 0) !== (x[i - 1] >= 0)) zc++; y += k * (x[i] - y); low += y * y; all += x[i] * x[i]; }
  const hz = a1 - a0 > 8 ? Math.round(zc / 2 / ((a1 - a0) / rate)) : null, share = all > 0 ? low / all : 0, feel = [];
  feel.push(rise >= 0.4 ? 'swelling' : rise * 1000 <= 30 ? 'punchy' : 'soft attack');
  if (hz != null) feel.push(hz < 150 ? 'sub' : hz < 600 ? 'dark' : hz < 1500 ? 'warm' : hz < 3000 ? 'mid' : hz < 5000 ? 'bright' : 'airy');
  if (share >= 0.7) feel.push('heavy'); else if (share <= 0.05) feel.push('thin');
  if (decay >= 0.7) feel.push('long tail'); else if (decay <= 0.12) feel.push('short');
  return { startAt: t(i40), arriveAt: t(i6), peakAt: t(pk), anchor, anchorAt: anchor === 'arrival' ? t(i6) : t(pk), attackMs: Math.round(rise * 1000), decayMs: Math.round(decay * 1000), peakDb: Math.round(20 * Math.log10(peak) * 10) / 10, brightnessHz: hz, feel };
}
// Peak level a sound of each kind should have in the mix (dBFS), and the clip volume (percent) that gives it.
const ROLE_PEAK = { Impact: -4, Hit: -4, Weapon: -6, Whoosh: -9, Transition: -9, Glitch: -10, Riser: -12, Bell: -13, Cash: -13, Click: -14, Pop: -14, Interface: -14, Camera: -14, Paper: -16, Foley: -16, Ambience: -24, Nature: -24, Drone: -22 };
function roleVolume(category, peakDb, underVoice) {
  if (!Number.isFinite(peakDb)) return null; const target = (ROLE_PEAK[category] ?? -12) - (underVoice ? 6 : 0);
  return { volume: Math.round(Math.max(5, Math.min(150, 100 * Math.pow(10, (target - peakDb) / 20)))), peak_db: target };
}
const waveOut = w => w.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const waveIn = s => typeof s === 'string' && s.length === 128 ? Array.from({ length: 64 }, (_, i) => Math.round(parseInt(s.slice(2 * i, 2 * i + 2), 16) / 255 * 100) / 100) : new Array(64).fill(0);

// Refuse folders that are not a person's own sound folder: drive roots, the home folder itself and system folders.
function refuse(real) {
  const win = process.platform === 'win32', norm = p => win ? p.toLowerCase().replace(/[\\/]+$/, '') : p.replace(/\/+$/, '') || '/';
  const p = norm(real), inside = (a, b) => p === norm(b) || (a && p.startsWith(norm(b) + (win ? '\\' : '/')));
  if (path.parse(real).root === real || norm(path.parse(real).root) === p) return 'a whole drive';
  let home = os.homedir(); try { home = fs.realpathSync.native(home); } catch {}
  if (p === norm(home)) return 'your whole home folder';
  const exact = win ? ['C:\\Users'] : ['/Library', '/Applications', '/Users', '/Volumes', '/private', '/var', '/home', '/opt'];
  const tree = win ? ['C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)', 'C:\\ProgramData'] : ['/System', '/usr', '/bin', '/sbin', '/etc', '/private/etc', '/dev', '/proc', '/boot', '/Library/Apple'];
  if (exact.some(b => inside(false, b)) || tree.some(b => inside(true, b))) return 'a system folder';
  return null;
}
const isInside = (child, parent) => { const r = path.relative(parent, child); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
const exists = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

// Lists sound files below root (no symlinks, no __MACOSX, no dot files), at most MAX_FILES.
async function list(root, onFound) {
  const out = []; let truncated = false;
  async function walk(dir, rel) {
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    ents.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const e of ents) {
      if (out.length >= MAX_FILES) { truncated = true; return; }
      if (e.name.startsWith('.') || e.name === '__MACOSX' || e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name), r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) await walk(full, r);
      else if (e.isFile() && AUDIO.test(e.name)) { try { const st = await fsp.stat(full); if (st.size > 0) { out.push({ full, rel: r, size: st.size, mtimeMs: Math.round(st.mtimeMs) }); if (out.length % 500 === 0) onFound?.(out.length); } } catch {} }
    }
  }
  await walk(root, '');
  return { files: out, truncated };
}

function createLibrary({ file, ffmpeg, run, register } = {}) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('The sound library needs an absolute index path.');
  if (typeof run !== 'function' || typeof ffmpeg !== 'string') throw Error('The sound library needs ffmpeg and a runner.');
  let state = null, byId = new Map(), searchCache = new Map(), chain = Promise.resolve(), writing = Promise.resolve(), job = null;

  function index() { byId = new Map(); searchCache = new Map(); for (const f of state.folders) for (const it of f.items) byId.set(it.id, it); }
  function load() {
    if (state) return state;
    state = { version: VERSION, folders: [] };
    let text = null; try { text = fs.readFileSync(file, 'utf8'); } catch {}
    if (text != null) {
      try {
        const data = JSON.parse(text);
        if (data?.version !== VERSION || !Array.isArray(data.folders)) throw Error('old');
        state.folders = data.folders.filter(f => f && typeof f.path === 'string' && Array.isArray(f.items)).map(f => ({ ...f, items: f.items.map(it => ({ ...it, waveform: waveIn(it.waveform) })) }));
      } catch { try { fs.renameSync(file, file + '.bad'); } catch {} }
    }
    index(); return state;
  }
  function save() {
    const data = { version: VERSION, savedAt: new Date().toISOString(), folders: state.folders.map(f => ({ ...f, items: f.items.map(it => ({ ...it, waveform: waveOut(it.waveform) })) })) };
    const text = JSON.stringify(data), temp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    writing = writing.catch(() => {}).then(async () => {
      await fsp.mkdir(path.dirname(file), { recursive: true });
      try { await fsp.writeFile(temp, text); await fsp.rename(temp, file); } finally { await fsp.unlink(temp).catch(() => {}); }
    });
    return writing;
  }
  const serial = fn => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };

  // One ffmpeg call per file: mono s16le at RATE on stdout, the input's Duration line on stderr.
  async function analyse(full, kind) {
    const limit = kind === 'music' ? MUSIC_SECONDS : SFX_SECONDS; let err = '';
    const buf = await run(ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-i', full, '-t', String(limit), '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], null, null, d => { if (err.length < 20000) err += d; });
    const n = Math.floor((buf?.length || 0) / 2); if (n < RATE * 0.01) throw Error('No sound could be read.');
    const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(i * 2) / 32768;
    const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err), header = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0;
    const cut = n >= (limit - 0.05) * RATE, duration = Math.round((cut && header > n / RATE ? header : n / RATE) * 1000) / 1000;
    const out = { duration, ...measure(x) };
    if (kind === 'music' && n >= RATE * 4) { const a = beats.analyse(x); if (a.bpm > 0) out.bpm = a.bpm; }
    return out;
  }

  // Indexes root into a folder record, reusing analysis of unchanged files from `cache` (path -> old entry).
  async function build(root, kind, id, cache, failedCache, onProgress) {
    const token = job = { cancelled: false }, rootName = path.basename(root) || root;
    const report = p => { try { onProgress?.(p); } catch {} };
    report({ phase: 'listing', done: 0, total: 0, file: '' });
    const { files, truncated } = await list(root, k => report({ phase: 'listing', done: 0, total: k, file: '' }));
    const items = new Array(files.length), failed = []; let next = 0, done = 0, calls = 0;
    async function worker() {
      while (next < files.length) {
        if (token.cancelled) throw Error('Cancelled');
        const k = next++, f = files[k], meta = describe(f.rel, rootName, kind), itemId = hash(f.full), old = cache.get(f.full);
        if (old && old.size === f.size && old.mtimeMs === f.mtimeMs && (old.kind === meta.kind)) {
          items[k] = { ...old, id: itemId, folderId: id, path: f.full, ...meta };
        } else if (failedCache.get(f.rel)?.size === f.size && failedCache.get(f.rel)?.mtimeMs === f.mtimeMs) {
          failed.push(failedCache.get(f.rel));
        } else {
          try { calls++; const a = await analyse(f.full, meta.kind); items[k] = { id: itemId, folderId: id, path: f.full, ...meta, ...a, size: f.size, mtimeMs: f.mtimeMs }; }
          catch (e) { if (token.cancelled || /^Cancelled/.test(e.message)) throw Error('Cancelled'); failed.push({ rel: f.rel, size: f.size, mtimeMs: f.mtimeMs }); }
        }
        done++; report({ phase: 'reading', done, total: files.length, file: f.rel });
      }
    }
    try { await Promise.all(Array.from({ length: Math.min(WORKERS, files.length || 1) }, worker)); }
    finally { if (job === token) job = null; }
    const list2 = items.filter(Boolean);
    return { id, path: root, name: rootName, kind, indexedAt: new Date().toISOString(), truncated, errors: failed.length, failed: failed.slice(0, 200), analysed: calls, items: list2 };
  }
  const summary = f => {
    const kinds = { sfx: 0, music: 0 }; for (const it of f.items) kinds[it.kind]++;
    return { id: f.id, path: f.path, name: f.name, count: f.items.length, kinds, indexedAt: f.indexedAt, missing: !exists(f.path), errors: f.errors || 0, truncated: !!f.truncated, kind: f.kind, analysed: f.analysed };
  };
  const checkKind = k => { if (k != null && !['auto', 'sfx', 'music'].includes(k)) throw Error('The kind must be auto, sfx or music.'); return k || 'auto'; };

  function addFolder(dir, { kind } = {}, onProgress) {
    return serial(async () => {
      load(); kind = checkKind(kind);
      if (typeof dir !== 'string' || !dir) throw Error('Choose a folder.');
      let real; try { real = await fsp.realpath(dir); } catch { throw Error('That folder cannot be found.'); }
      if (!(await fsp.stat(real)).isDirectory()) throw Error('Choose a folder, not a file.');
      const why = refuse(real); if (why) throw Error('Choose a folder of sounds, not ' + why + '.');
      const same = state.folders.find(f => f.path === real), outer = state.folders.find(f => isInside(real, f.path));
      if (outer) throw Error('This folder is already in your library, inside "' + outer.name + '".');
      const inner = state.folders.filter(f => isInside(f.path, real)), id = same ? same.id : hash('folder:' + real);
      const cache = new Map(), failedCache = new Map();
      for (const f of same ? [same, ...inner] : inner) for (const it of f.items) cache.set(it.path, it);
      if (same) for (const x of same.failed || []) failedCache.set(x.rel, x);
      const rec = await build(real, same && !kind ? same.kind : kind, id, cache, failedCache, onProgress);
      state.folders = state.folders.filter(f => f !== same && !inner.includes(f)); state.folders.push(rec); index();
      await save(); return summary(rec);
    });
  }
  function rescan(id, onProgress) {
    return serial(async () => {
      load(); const f = state.folders.find(x => x.id === id); if (!f) throw Error('That folder is not in your library.');
      if (!exists(f.path)) throw Error('"' + f.name + '" cannot be found. Connect its drive and try again.');
      const cache = new Map(f.items.map(it => [it.path, it])), failedCache = new Map((f.failed || []).map(x => [x.rel, x]));
      const rec = await build(f.path, f.kind, f.id, cache, failedCache, onProgress);
      state.folders[state.folders.indexOf(f)] = rec; index(); await save(); return summary(rec);
    });
  }
  function removeFolder(id) {
    return serial(async () => { load(); const n = state.folders.length; state.folders = state.folders.filter(f => f.id !== id); if (n === state.folders.length) return false; index(); await save(); return true; });
  }
  function cancel() { if (job) job.cancelled = true; }
  function folders() { load(); return state.folders.map(summary); }
  function available() { load(); return state.folders.map(f => ({ id: f.id, path: f.path, missing: !exists(f.path) })); }
  const present = () => new Set(state.folders.filter(f => exists(f.path)).map(f => f.id));
  const copy = it => it && { ...it, tags: [...it.tags], waveform: [...it.waveform] };
  function item(id) { load(); return copy(byId.get(id)) || null; }

  // 0.21: a pack's own catalogue (a CSV at the top of the folder with Filename or RelativePath, Vibes and Keywords columns)
  // is read once per folder; its words are searched with the tags, and the vibes are given with each result. Nothing
  // outside the folder the person added is read.
  const catalogs = new Map();
  function csvRows(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) { const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.length > 1) rows.push(row); row = []; }
      else cell += ch; }
    if (cell || row.length) { row.push(cell); if (row.length > 1) rows.push(row); }
    return rows;
  }
  function catalogOf(folder) {
    if (!folder) return null; let c = catalogs.get(folder.id); if (c !== undefined) return c; c = null;
    try {
      const names = fs.readdirSync(folder.path).filter(n => /catalog.*\.csv$/i.test(n) && !n.startsWith('.')).slice(0, 3);
      for (const n of names) {
        const full = path.join(folder.path, n), st = fs.lstatSync(full); if (!st.isFile() || st.size > 8e6) continue;
        const rows = csvRows(fs.readFileSync(full, 'utf8')), head = (rows.shift() || []).map(h => h.trim().toLowerCase());
        const col = k => head.indexOf(k), fi = col('filename'), ri = col('relativepath'), vi = col('vibes'), ki = col('keywords'); if (vi < 0 && ki < 0) continue;
        c = c || new Map();
        for (const r of rows) { const e = { vibes: vi >= 0 ? words(r[vi] || '') : [], keywords: ki >= 0 ? words(r[ki] || '') : [] };
          if (ri >= 0 && r[ri]) c.set(r[ri].replace(/\\/g, '/').toLowerCase(), e); if (fi >= 0 && r[fi] && !c.has(r[fi].toLowerCase())) c.set(r[fi].toLowerCase(), e); }
      }
    } catch { c = null; }
    catalogs.set(folder.id, c); return c;
  }
  function catalogEntry(it) {
    const folder = state.folders.find(f => f.id === it.folderId), c = catalogOf(folder); if (!c) return null;
    const rel = path.relative(folder.path, it.path).split(path.sep).join('/').toLowerCase();
    return c.get(rel) || c.get(path.basename(it.path).toLowerCase()) || null;
  }
  // Words of an item's name and tags, kept while the index is unchanged.
  function terms(it) {
    let t = searchCache.get(it.id);
    if (!t) { const e = catalogEntry(it); t = { name: [...new Set(words(it.name))], tags: e ? [...new Set([...it.tags, ...e.vibes, ...e.keywords])] : it.tags, vibes: e ? e.vibes : null }; searchCache.set(it.id, t); }
    return t;
  }
  function queryTokens(q) {
    return [...new Set(words(q))].map(w => {
      const exact = CATEGORIES.find(c => { const l = c.toLowerCase(); return w === l || w === l + 's' || w === l + 'es'; });
      const m = ALIASES[w] ? { cat: ALIASES[w] } : matchText([w]);
      return { w, exact, cat: m?.cat };
    });
  }
  function search({ query = '', category, kind, minDuration, maxDuration, limit = 50, excludeIds } = {}) {
    load();
    const lim = Math.max(1, Math.min(500, Math.floor(+limit) || 50)), skip = new Set(Array.isArray(excludeIds) ? excludeIds : []);
    const cat = typeof category === 'string' && category ? CATEGORIES.find(c => c.toLowerCase() === category.toLowerCase()) || '\0' : null;
    const lo = Number.isFinite(+minDuration) && minDuration != null ? +minDuration : -Infinity, hi = Number.isFinite(+maxDuration) && maxDuration != null ? +maxDuration : Infinity;
    const toks = queryTokens(typeof query === 'string' ? query.slice(0, 200) : ''), live = present(), out = [];
    for (const f of state.folders) {
      if (!live.has(f.id)) continue;
      for (const it of f.items) {
        if (skip.has(it.id) || (cat && it.category !== cat) || (kind && kind !== 'auto' && it.kind !== kind) || it.duration < lo || it.duration > hi) continue;
        let score = 0, matched = 0;
        if (toks.length) {
          const t = terms(it);
          for (const q of toks) {
            let s = 0;
            if (q.exact && q.exact === it.category) s = 100;
            else if (q.cat && q.cat === it.category) s = 60;
            if (t.name.includes(q.w)) s = Math.max(s, 40); else if (q.w.length >= 3 && t.name.some(n => n.startsWith(q.w))) s = Math.max(s, 25);
            if (t.tags.includes(q.w)) s = Math.max(s, 20); else if (q.w.length >= 3 && t.tags.some(n => n.startsWith(q.w))) s = Math.max(s, 12);
            if (s) { score += s; matched++; }
          }
          if (!matched) continue;
          if (matched === toks.length) score += 1000;
        }
        if (it.kind === 'sfx') score -= Math.min(it.duration, 60) * 0.5;
        out.push({ it, score });
      }
    }
    out.sort((a, b) => b.score - a.score || a.it.duration - b.it.duration || (a.it.name < b.it.name ? -1 : a.it.name > b.it.name ? 1 : 0) || (a.it.id < b.it.id ? -1 : 1));
    return out.slice(0, lim).map(r => { const v = terms(r.it).vibes; return { ...copy(r.it), score: Math.round(r.score * 10) / 10, ...(v && v.length ? { vibes: v } : {}) }; });
  }
  function similar(itemId, limit = 12) {
    load(); const a = byId.get(itemId); if (!a) return [];
    const lim = Math.max(1, Math.min(100, Math.floor(+limit) || 12)), live = present(), tags = new Set(a.tags), out = [];
    for (const it of byId.values()) {
      if (it.id === a.id || it.category !== a.category || it.kind !== a.kind || !live.has(it.folderId)) continue;
      const shared = it.tags.filter(t => tags.has(t)).length, jac = shared / (new Set([...a.tags, ...it.tags]).size || 1);
      out.push({ it, d: Math.abs(Math.log((it.duration + 0.1) / (a.duration + 0.1))) + 0.3 * (1 - jac) });
    }
    out.sort((p, q) => p.d - q.d || (p.it.id < q.it.id ? -1 : 1));
    return out.slice(0, lim).map(r => copy(r.it));
  }
  // The file of an item, resolved again and checked to sit inside its folder (for playback or import).
  async function resolve(id) {
    load(); const it = byId.get(id); if (!it) throw Error('That sound is not in your library.');
    const f = state.folders.find(x => x.id === it.folderId); if (!f || !exists(f.path)) throw Error('The drive with this sound is not connected.');
    let real; try { real = await fsp.realpath(it.path); } catch { throw Error('This sound has moved or been deleted. Rescan its folder.'); }
    if (!isInside(real, f.path)) throw Error('This sound is outside its folder.');
    return real;
  }
  // 0.22: a sound indexed before shapes were measured gets its shape the first time it is used (one short read)
  async function shapeOf(id) { load(); const it = byId.get(id); if (!it || it.kind === 'music' || (it.duration || 0) > 20) return it?.shape || null; if (it.shape) return it.shape;
    try { const m = await analyse(it.path, it.kind); if (m.shape) { it.shape = m.shape; save(); } } catch {} return it.shape || null; }
  async function use(id) { if (typeof register !== 'function') throw Error('Importing is not available.'); const sh = await shapeOf(id), it = byId.get(id), asset = await register(await resolve(id));
    if (asset && sh) { asset.shape = sh; asset.category = asset.category || it?.category; } return asset; }


  return { folders, addFolder, removeFolder, rescan, search, similar, item, available, resolve, use, shapeOf, cancel, categories: () => [...CATEGORIES], flush: () => writing };
}

module.exports = { createLibrary, CATEGORIES, cleanName, describe, measure, shape, roleVolume, ROLE_PEAK, refuse, MAX_FILES };
