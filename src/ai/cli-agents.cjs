'use strict';
// 0.19.1: Codex and Gemini CLI as background assistants (see src/ai/assistants.cjs). Each is the person's own installed
// command-line program with its own one-time sign-in (ChatGPT or Google account); Video Catter never sees that sign-in.
// Each run happens in a private folder and is given only Video Catter's connector (or nothing, for a plain answer):
//  - Codex ignores the person's own Codex settings for the run (--ignore-user-config) and runs in a read-only sandbox.
//  - Gemini CLI reads the settings file written into the private folder; without approval it cannot run commands or edit.
// The person's own settings files of these programs are never read or changed.
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { spawn, execFile } = require('node:child_process');
const { said } = require('./opencode-writer.cjs');

const okKey = k => typeof k === 'string' && /^[\w-]{4,60}$/.test(k);
const first = async list => { for (const p of list) if (await fs.access(p, 1).then(() => true, () => false)) return p; return null; };
const bins = (home, name) => [path.join(home, '.local/node/bin', name), '/opt/homebrew/bin/' + name, '/usr/local/bin/' + name, path.join(home, '.npm-global/bin', name), path.join(home, '.local/bin', name), path.join(home, '.volta/bin', name)];
function cleanEnv(extra = {}) {
  const env = { ...process.env };
  // an API key in the environment would bill that key instead of the person's plan; another session's settings must not leak in
  for (const k of Object.keys(env)) if (k === 'ELECTRON_RUN_AS_NODE' || /^(OPENAI|CODEX|GEMINI|GOOGLE_API|GOOGLE_GENAI|CLAUDE|ANTHROPIC)/.test(k)) delete env[k];
  return { ...env, ...extra };
}
// one child process per key: lines of output go to onLine; resolves with the exit state
function runner(log) {
  const runs = new Map();
  const start = (key, cmd, args, { cwd, env, minutes, onLine, input }) => new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { cwd, env, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); runs.set(key, c);
    let buf = '', out = '', se = ''; const timer = setTimeout(() => c.kill(), minutes * 60000);
    c.stdout.on('data', d => { out = (out + d).slice(-2e6); buf += d; if (buf.length > 4e7) return c.kill(); const parts = buf.split('\n'); buf = parts.pop(); for (const l of parts) try { onLine?.(l); } catch { } });
    c.stderr.on('data', d => { se = (se + d).slice(-4000); });
    c.on('error', e => { clearTimeout(timer); runs.delete(key); reject(e); });
    c.on('close', (code, sig) => { clearTimeout(timer); runs.delete(key); if (buf.trim()) try { onLine?.(buf); } catch { } resolve({ code, sig, out, se }); });
    if (input != null) { c.stdin.on('error', () => { }); c.stdin.end(input); }
  });
  return { start, runs, stop(key) { const c = runs.get(key); c?.kill(); return !!c; }, stopAll() { for (const c of runs.values()) c.kill(); }, busy: key => runs.has(key) };
}
const stoppedBy = o => o.sig || o.code === 143 || o.code === 130;

/* ---------- Codex (OpenAI): the ChatGPT app carries it; also the standalone install ---------- */
const findCodex = (home = os.homedir()) => first(['/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', path.join(home, 'Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'), '/Applications/Codex.app/Contents/Resources/codex', ...bins(home, 'codex')]);
const toml = v => JSON.stringify(String(v)); // a TOML basic string takes the same escapes as JSON
function codexArgs({ dir, entry, prompt, effort }) {
  const a = ['exec', '--ignore-user-config', '--skip-git-repo-check', '--ephemeral', '--json', '-s', 'read-only', '-C', dir];
  if (['low', 'medium', 'high', 'xhigh'].includes(effort)) a.push('-c', 'model_reasoning_effort=' + toml(effort)); /* 0.21: set per task in routing.cjs */
  if (entry) a.push('-c', 'mcp_servers.video-catter.command=' + toml(entry.command), '-c', 'mcp_servers.video-catter.args=[' + (entry.args || []).map(toml).join(',') + ']', '-c', 'mcp_servers.video-catter.env={' + Object.entries(entry.env || {}).filter(([k]) => /^[A-Z_][A-Z0-9_]*$/.test(k)).map(([k, v]) => k + '=' + toml(v)).join(',') + '}');
  return [...a, prompt];
}
function createCodex({ workDir, entry, find = findCodex, log = () => { } }) {
  const R = runner(log);
  const signedIn = async () => { const cli = await find(); if (!cli) return false; return new Promise(r => execFile(cli, ['login', 'status'], { timeout: 15000, env: cleanEnv() }, (e, so, se) => r(!e && /logged in/i.test(String(so) + String(se)) && !/not logged in/i.test(String(so) + String(se))))); };
  async function run({ key, prompt, tools = true, minutes = 25, effort, onStep = () => { } }) {
    if (!okKey(key)) throw Error('Invalid film'); if (R.busy(key)) throw Error('Codex is already working on this.');
    const cli = await find(); if (!cli) throw Object.assign(Error('Codex was not found on this computer.'), { code: 'missing' });
    const dir = path.join(workDir, key); await fs.mkdir(dir, { recursive: true });
    let text = '', calls = 0, failure = null;
    const onLine = l => { const m = JSON.parse(l), it = m.item || {};
      if (m.type === 'item.completed' && it.type === 'agent_message' && typeof it.text === 'string') text = it.text;
      if (m.type === 'item.started' && it.type === 'mcp_tool_call') { calls++; onStep({ tools: [String(it.tool || '')], calls }); }
      if (m.type === 'error' || m.type === 'turn.failed') failure = String(m.message || m.error?.message || 'Codex stopped with an error.').slice(0, 240); };
    const o = await R.start(key, cli, codexArgs({ dir, entry: tools ? await entry() : null, prompt: String(prompt).slice(0, 60000), effort }), { cwd: dir, env: cleanEnv(), minutes, onLine });
    log('codex ' + key + ': exit ' + o.code + ', ' + calls + ' tool calls');
    if (stoppedBy(o)) throw Object.assign(Error('Stopped.'), { stopped: true });
    if (failure || o.code) { const why = failure || o.se.slice(-240); if (/not logged in|login|unauthorized|401/i.test(why)) throw Object.assign(Error('Codex is not signed in. Sign in once in Settings > AI and tools.'), { code: 'signin' }); if (/usage limit|rate limit|quota/i.test(why)) throw Error('Codex: your ChatGPT plan\'s limit is reached for now. Try later or use another assistant.'); log('codex: ' + why); throw Error(failure ? 'Codex: ' + failure : 'Codex stopped early. Try again.'); }
    return { calls, text: text.trim() };
  }
  return { run, write: (k, n, o = {}) => run({ key: k, ...o, prompt: typeof o.prompt === 'string' && o.prompt.trim() ? o.prompt : said(k, n) }), available: async () => !!(await find()), signedIn, signInCommand: async () => { const cli = await find(); return cli ? [cli, 'login'] : null; }, stop: R.stop, stopAll: R.stopAll, busy: R.busy };
}

/* ---------- Gemini CLI (Google): an npm program, run with the node beside it or with this app as node ---------- */
const findGemini = (home = os.homedir()) => first(bins(home, 'gemini'));
function geminiSettings(entry) { return entry ? { mcpServers: { 'video-catter': { command: entry.command, args: entry.args || [], env: { ...(entry.env || {}) }, trust: true } } } : {}; }
function createGemini({ workDir, entry, find = findGemini, home = os.homedir(), log = () => { } }) {
  const R = runner(log);
  const signedIn = () => fs.access(path.join(home, '.gemini', 'oauth_creds.json')).then(() => true, () => false);
  // the program is a script: prefer the node installed beside it; otherwise this app runs it as node
  async function launcher(cli) { const real = await fs.realpath(cli), node = await first([path.join(path.dirname(cli), 'node')]); return node ? { cmd: node, pre: [real], env: {} } : { cmd: process.execPath, pre: [real], env: { ELECTRON_RUN_AS_NODE: '1' } }; }
  async function run({ key, prompt, tools = true, minutes = 25 }) {
    if (!okKey(key)) throw Error('Invalid film'); if (R.busy(key)) throw Error('Gemini is already working on this.');
    const cli = await find(); if (!cli) throw Object.assign(Error('Gemini CLI was not found on this computer.'), { code: 'missing' });
    const dir = path.join(workDir, key); await fs.mkdir(path.join(dir, '.gemini'), { recursive: true });
    await fs.writeFile(path.join(dir, '.gemini', 'settings.json'), JSON.stringify(geminiSettings(tools ? await entry() : null), null, 2) + '\n', { mode: 0o600 });
    const L = await launcher(cli), args = [...L.pre, '-p', String(prompt).slice(0, 60000), '-o', 'json', '--skip-trust', ...(tools ? ['--allowed-mcp-server-names', 'video-catter'] : [])];
    const o = await R.start(key, L.cmd, args, { cwd: dir, env: cleanEnv({ ...L.env, GOOGLE_GENAI_USE_GCA: 'true' }), minutes });
    log('gemini ' + key + ': exit ' + o.code);
    if (stoppedBy(o)) throw Object.assign(Error('Stopped.'), { stopped: true });
    let j = null; const at = o.out.indexOf('{'); if (at >= 0) try { j = JSON.parse(o.out.slice(at)); } catch { }
    const err = j?.error?.message || (o.code ? o.se.slice(-240) : '');
    if (o.code === 41 || /auth method|not authenticated|login required|sign in/i.test(err)) throw Object.assign(Error('Gemini CLI is not signed in. Sign in once in Settings > AI and tools.'), { code: 'signin' });
    if (/quota|rate limit|resource_exhausted|429/i.test(err)) throw Error('Gemini: your free limit is reached for now. Try later or use another assistant.');
    if (o.code || j?.error) { log('gemini: ' + String(err).slice(0, 300)); throw Error(err ? 'Gemini: ' + String(err).slice(0, 200) : 'Gemini stopped early. Try again.'); }
    return { calls: 0, text: String(j?.response ?? o.out).trim() };
  }
  return { run, write: (k, n, o = {}) => run({ key: k, ...o, prompt: typeof o.prompt === 'string' && o.prompt.trim() ? o.prompt : said(k, n) }), available: async () => !!(await find()), signedIn, signInCommand: async () => { const cli = await find(); return cli ? [cli] : null; }, stop: R.stop, stopAll: R.stopAll, busy: R.busy };
}
module.exports = { createCodex, createGemini, findCodex, findGemini, codexArgs, geminiSettings, cleanEnv };
