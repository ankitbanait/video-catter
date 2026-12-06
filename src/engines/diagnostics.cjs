// Round 4, Phase F (section 11): the app's diagnostics log and problem reports.
// One JSON line per event, each with a session id; home-folder paths are written as ~; the log rotates at 5 MB
// and keeps two older files. Reports are a .zip the user saves; nothing leaves the Mac unless they send it.
const fs = require('fs/promises');
const fss = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { randomBytes } = require('crypto');

const MAX = 5 * 1024 * 1024;
const home = os.homedir();
const session = randomBytes(4).toString('hex');
let root = null, version = '?', queue = Promise.resolve();

// The home folder becomes "~" however it is written: as is, with "/" (Windows), and escaped inside JSON ("C:\\Users\\Name").
const homeForms = [...new Set([home, home.replace(/\\/g, '/'), JSON.stringify(home).slice(1, -1)])].filter(h => h.length > 1).sort((a, b) => b.length - a.length);
const tidy = s => homeForms.reduce((t, h) => t.split(h).join('~'), String(s ?? ''));
function system() {
  const cpu = os.cpus()[0]?.model || os.arch();
  return { session, version, platform: process.platform, macOS: process.platform === 'darwin' ? process.getSystemVersion?.() : undefined, os: os.release(), osVersion: os.version?.() || '', arch: os.arch(), chip: cpu,
    cores: os.cpus().length, ramGB: Math.round(os.totalmem() / 1073741824), electron: process.versions.electron, chrome: process.versions.chrome };
}
function init(dir, appVersion) { root = dir; version = appVersion; write('session-start', system()); }
const file = (n = 0) => path.join(root, n ? 'diagnostics.' + n + '.log' : 'diagnostics.log');
async function rotate() {
  const st = await fs.stat(file()).catch(() => null);
  if (!st || st.size < MAX) return;
  await fs.rm(file(2), { force: true }).catch(() => {});
  await fs.rename(file(1), file(2)).catch(() => {});
  await fs.rename(file(), file(1)).catch(() => {});
}
// Detail is cleaned of home paths; very long strings are cut so one failure can't flood the log.
function clean(v, depth = 0) {
  if (typeof v === 'string') return tidy(v).slice(0, 4000);
  if (Array.isArray(v)) return depth > 3 ? '[…]' : v.slice(0, 50).map(x => clean(x, depth + 1));
  if (v && typeof v === 'object') { if (depth > 3) return '{…}'; const o = {}; for (const [k, x] of Object.entries(v)) o[k] = clean(x, depth + 1); return o; }
  return v;
}
function write(kind, detail) {
  if (!root) return Promise.resolve();
  const line = JSON.stringify({ time: new Date().toISOString(), session, version, kind, detail: clean(detail) }) + '\n';
  queue = queue.catch(() => {}).then(rotate).then(() => fs.appendFile(file(), line)).catch(() => {});
  return queue;
}
// The last lines of a tool's error output (FFmpeg writes its reasons there).
const tail = (msg, n = 30) => tidy(msg).split(/\r?\n/).filter(Boolean).slice(-n).join('\n');

// Jobs: one line when they start, one when they end, with the result or the error and how long they took.
const JOBS = new Set(['export', 'exportQueued', 'tool', 'importPaths', 'pick', 'transcribe', 'track', 'speedClip', 'silences', 'aiRun', 'prepareAudioPreview', 'relink', 'storageClean', 'workspaceRestore']);
function wrap(name, fn) {
  return async (...args) => {
    const t0 = Date.now(), isJob = JOBS.has(name), what = describe(name, args);
    if (isJob) write('job-start', { job: name, ...what });
    try {
      const r = await fn(...args);
      if (isJob) write('job-end', { job: name, ok: true, ms: Date.now() - t0 });
      return r;
    } catch (e) {
      const msg = String(e?.message || e), cancelled = /cancel/i.test(msg);
      write(cancelled ? 'job-cancelled' : 'job-failed', { job: name, ...what, ms: Date.now() - t0, error: tail(msg),
        frame: +(msg.match(/frame[= ]+(\d+)/)?.[1] || NaN) || undefined, stack: tidy(String(e?.stack || '').split('\n').slice(0, 5).join(' | ')) });
      throw e;
    }
  };
}
// What a job was working on, without file contents: tool id, counts, export settings.
function describe(name, args) {
  const [a, b] = args;
  if (name === 'export' || name === 'exportQueued') return { clips: a?.clips?.length, seconds: a?.clips ? Math.round(a.clips.reduce((n, c) => n + (c.end - c.start), 0)) : undefined, format: b?.format, resolution: b?.resolution, fps: b?.fps };
  if (name === 'tool') return { tool: typeof a === 'string' ? a : a?.tool || a?.id, files: Array.isArray(b) ? b.length : undefined };
  if (name === 'importPaths' || name === 'pick') return { files: Array.isArray(a) ? a.length : undefined };
  return {};
}

// ----- Reports -----
// A small ZIP writer (deflate), so reports need no extra package.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(entries) {
  const parts = [], central = []; let offset = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const { name, data } of entries) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(String(data)), packed = zlib.deflateRawSync(raw), crc = crc32(raw), nm = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8); local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nm.length, 26);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10); cen.writeUInt16LE(time, 12); cen.writeUInt16LE(date, 14); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(packed.length, 20); cen.writeUInt32LE(raw.length, 24); cen.writeUInt16LE(nm.length, 28); cen.writeUInt32LE(offset, 42);
    parts.push(local, nm, packed); central.push(cen, nm); offset += 30 + nm.length + packed.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}
// Report ids a person can read out: VV- and four letters/digits without look-alikes.
const reportId = () => 'VV-' + [...randomBytes(4)].map(b => '23456789ABCDEFGHJKMNPQRSTUVWXYZ'[b % 31]).join('');
// "Hide file names": file names with an extension become file-1.mp4, file-2.mov… consistently across the report.
function hider() {
  const map = new Map(), EXT = 'mp4|mov|m4v|webm|mkv|avi|mpe?g|mts|mp3|wav|m4a|aac|flac|ogg|aiff?|png|jpe?g|webp|gif|heic|tiff?|pdf|srt|vtt|txt|docx?|pptx?|xlsx?';
  const name = new RegExp('(^|["\'/\\\\\\s(\\[])([^"\'/\\\\\\n(,]*?\\.(?:' + EXT + '))(?=["\'\\s),:\\]]|$)', 'gim');
  // Folders go first (home, other drives, Windows paths), then each file name.
  return s => String(s).replace(/~\/[^"\n]*\//g, '~/…/').replace(/\/(?:Users|Volumes|private|tmp|mnt|media|home)\/[^"\n]*\//g, '/…/').replace(/~\\{1,2}(?:[^"\n\\]+\\{1,2})+/g, '~/…/').replace(/[A-Za-z]:\\{1,2}(?:[^"\n\\]+\\{1,2})+/g, '…/').replace(name, (m, pre, f) => {
    const ext = f.split('.').pop().toLowerCase(), key = f.trim(); if (!map.has(key)) map.set(key, 'file-' + (map.size + 1) + '.' + ext); return pre + map.get(key);
  });
}
async function crashDumps(dir) {
  const out = [];
  const walk = async d => { for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) { const p = path.join(d, e.name); if (e.isDirectory()) await walk(p); else if (/\.dmp$/i.test(e.name)) { const st = await fs.stat(p).catch(() => null); if (st) out.push({ p, name: e.name, size: st.size, time: st.mtimeMs }); } } };
  if (dir) await walk(dir);
  return out.sort((a, b) => b.time - a.time).slice(0, 5);
}
async function logs() { const out = []; for (const n of [2, 1, 0]) { const t = await fs.readFile(file(n), 'utf8').catch(() => null); if (t != null) out.push({ name: path.basename(file(n)), text: t }); } return out; }
// Builds the files of a report; `opts` says what the person chose to include.
async function build(opts, extras) {
  const id = opts.id || reportId(), hide = opts.hideNames ? hider() : s => s, files = [];
  const summary = { id, created: new Date().toISOString(), whatHappened: String(opts.message || '').slice(0, 5000), contact: String(opts.contact || '').slice(0, 200), from: opts.from || 'menu', system: system(),
    included: { logs: !!opts.logs, project: !!(opts.project && extras.project), screenshot: !!(opts.screenshot && extras.screenshot), crashes: !!opts.crashes, hiddenNames: !!opts.hideNames } };
  files.push({ name: 'report.json', data: hide(tidy(JSON.stringify(summary, null, 2))) });
  if (opts.logs) for (const l of await logs()) files.push({ name: 'logs/' + l.name, data: hide(tidy(l.text)) });
  if (opts.project && extras.project) files.push({ name: 'project.json', data: hide(tidy(JSON.stringify(extras.project, null, 2))) });
  if (opts.screenshot && extras.screenshot) files.push({ name: 'screenshot.png', data: extras.screenshot });
  if (opts.crashes) for (const c of await crashDumps(extras.crashDir)) files.push({ name: 'crashes/' + c.name, data: await fs.readFile(c.p) });
  return { id, files };
}
module.exports = { init, write, wrap, tidy, tail, system, session, zip, build, crashDumps, reportId, hider };
