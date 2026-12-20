'use strict';
// 0.19.1: OpenCode as a background assistant. The app starts the person's own OpenCode command line (never shipped
// with the app) in a private folder whose settings file is written here: it allows only Video Catter's tools (or no
// tools at all for a plain answer), never a shell, files or the web. The person's own OpenCode settings are not read
// or changed, so nothing in Settings has to be "connected" for this to work. Free models need no sign-in.
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { spawn, execFile } = require('node:child_process');

const MODEL = 'opencode/deepseek-v4.1-flash-free', TITLE = 'Video Catter assistant';
const DENY = ['bash', 'edit', 'write', 'patch', 'read', 'glob', 'grep', 'list', 'webfetch', 'websearch', 'codesearch', 'task', 'todowrite', 'todoread', 'skill', 'lsp', 'external_directory'];
const okModel = m => typeof m === 'string' && /^[\w.-]{1,40}\/[\w.:@-]{1,80}$/.test(m);

async function findCli(home = os.homedir()) {
  const at = process.platform === 'darwin'
    ? ['/Applications/OpenCode.app/Contents/Resources/opencode-cli', path.join(home, 'Applications/OpenCode.app/Contents/Resources/opencode-cli'), path.join(home, '.opencode/bin/opencode')]
    : [path.join(home, '.opencode/bin/opencode' + (process.platform === 'win32' ? '.exe' : ''))];
  for (const p of at) if (await fs.access(p).then(() => true, () => false)) return p;
  return null;
}
// The private folder's settings: our server (the bridge of this copy of the app) and only our tools allowed
function settings(entry) {
  const deny = Object.fromEntries(DENY.map(k => [k, 'deny']));
  if (!entry) return { mcp: { servers: {} }, permission: { ...deny, '*': 'deny' } };
  return { mcp: { servers: { 'video-catter': { type: 'local', command: [entry.command, ...(entry.args || [])], environment: { ...(entry.env || {}) } } } }, permission: { ...deny, 'video-catter_*': 'allow' } };
}
function cleanEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k === 'ELECTRON_RUN_AS_NODE' || /^(OPENCODE|CLAUDE|ANTHROPIC)/.test(k)) delete env[k];
  return env;
}
const said = (jobId, name) => 'Make the Video Catter style film ' + jobId + ' (' + String(name || '').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 80) + '). Read get_style_job and get_style sim-things first.';
// Video Catter tools named in one OpenCode tool call: direct ("video-catter_save_plan") or inside its code tool
const toolsIn = part => { const out = new Set(), d = /^video-catter_(\w+)$/.exec(part?.tool || ''); if (d) out.add(d[1]); const code = String(part?.state?.input?.code || ''); for (const m of code.matchAll(/tools\[["']video-catter["']\]\.(\w+)/g)) out.add(m[1]); return [...out]; };

function createOpenCode({ workDir, entry, findCli: find = findCli, log = () => {} }) {
  const runs = new Map(); let modelList = null;
  const pidFile = dir => path.join(dir, 'run.pid');
  /* run: one background OpenCode turn. tools:true gives it Video Catter's tools; false gives it none (a plain answer). */
  async function run({ key, prompt, tools = true, model = MODEL, minutes = 25, onStep = () => {} }) {
    if (typeof key !== 'string' || !/^[\w-]{4,60}$/.test(key)) throw Error('Invalid film');
    if (typeof prompt !== 'string' || !prompt.trim()) throw Error('Nothing to ask.');
    if (runs.has(key)) throw Error('OpenCode is already working on this.');
    const cli = await find(); if (!cli) throw Object.assign(Error('OpenCode was not found on this computer.'), { code: 'missing' });
    const dir = path.join(workDir, key); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'opencode.json'), JSON.stringify(settings(tools ? await entry() : null), null, 2) + '\n', { mode: 0o600 });
    const args = ['run', '--standalone', '--archived', '--format', 'json', '-m', okModel(model) ? model : MODEL, '--title', TITLE, prompt.slice(0, 60000)];
    let failure = null, calls = 0, text = '';
    const out = await new Promise((resolve, reject) => {
      const c = spawn(cli, args, { cwd: dir, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] }); runs.set(key, c);
      fs.writeFile(pidFile(dir), String(c.pid || '')).catch(() => {});
      let buf = '', se = ''; const timer = setTimeout(() => c.kill(), minutes * 60000);
      const line = t => { let m; try { m = JSON.parse(t); } catch { return; }
        if (m.part?.tool) { calls++; try { onStep({ tools: toolsIn(m.part), calls }); } catch { } }
        if (m.type === 'text' && typeof m.part?.text === 'string') text = (text + m.part.text).slice(-200000);
        if (m.type === 'error' || m.error) failure = String(m.error?.data?.message || m.error?.message || m.error?.name || 'OpenCode stopped with an error.').slice(0, 200); };
      c.stdout.on('data', d => { buf += d; if (buf.length > 4e7) return c.kill(); const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(line); });
      c.stderr.on('data', d => { se = (se + d).slice(-4000); });
      c.on('error', e => { clearTimeout(timer); runs.delete(key); reject(e); });
      c.on('close', (code, sig) => { clearTimeout(timer); runs.delete(key); fs.rm(pidFile(dir), { force: true }).catch(() => {}); if (buf.trim()) line(buf); resolve({ code, sig, se }); });
    });
    log('opencode ' + key + ': exit ' + out.code + (out.sig ? ' ' + out.sig : '') + ', ' + calls + ' tool calls');
    if (out.sig || out.code === 143 || out.code === 130) throw Object.assign(Error('Stopped.'), { stopped: true });
    if (failure) throw Error('OpenCode: ' + failure);
    if (out.code) { log('opencode: ' + out.se.slice(-300)); throw Error('OpenCode stopped early. Try again.'); }
    return { calls, text: text.trim() };
  }
  /* A run left behind by a crash or a forced quit: stop it, but only if that process is still our OpenCode run */
  async function sweep() {
    for (const n of await fs.readdir(workDir).catch(() => [])) {
      const f = pidFile(path.join(workDir, n)), pid = Number(await fs.readFile(f, 'utf8').catch(() => '')); if (!Number.isInteger(pid) || pid < 2) continue;
      const cmd = await new Promise(r => execFile('/bin/ps', ['-o', 'command=', '-p', String(pid)], { timeout: 5000 }, (e, o) => r(String(o || ''))));
      if (/opencode/i.test(cmd) && cmd.includes(TITLE)) { try { process.kill(pid); log('opencode: stopped a run left from before (' + n + ')'); } catch { } }
      await fs.rm(f, { force: true }).catch(() => {});
    }
  }
  async function models() {
    if (modelList) return modelList; const cli = await find(); if (!cli) return [];
    const out = await new Promise(r => execFile(cli, ['models'], { timeout: 20000, env: cleanEnv(), maxBuffer: 1 << 20 }, (e, o) => r(String(o || ''))));
    const list = out.split('\n').map(s => s.trim()).filter(okModel).slice(0, 200); if (list.length) modelList = list; return list;
  }
  return { run, sweep, models, available: async () => !!(await find()),
    write: (jobId, name, o = {}) => run({ key: jobId, ...o, prompt: typeof o.prompt === 'string' && o.prompt.trim() ? o.prompt : said(jobId, name) }),
    stop(key) { const c = runs.get(key); c?.kill(); return !!c; }, stopAll() { for (const c of runs.values()) c.kill(); }, busy: key => runs.has(key), MODEL };
}
module.exports = { createOpenCode, createOpenCodeWriter: createOpenCode, findCli, settings, said, toolsIn, okModel, MODEL, DENY, TITLE };
