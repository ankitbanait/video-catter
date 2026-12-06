'use strict';
// Round 4, Phase I: the assistant apps Video Catter can be added to, and how each one stores its MCP servers.
//   Claude Desktop  <appData>/Claude/claude_desktop_config.json      {"mcpServers": {name: {command, args, env}}}
//   Antigravity     ~/.gemini/config/mcp_config.json                   same shape (antigravity.google/docs/mcp)
//   Codex           ~/.codex/config.toml                               [mcp_servers.<name>] + [mcp_servers.<name>.env]
//   Claude Code     its own CLI: claude mcp add --transport stdio --scope user --env K=V <name> -- <command> <args…>
//                   (~/.claude.json is only read, for the status: Claude Code rewrites that file while it runs.)
// Every write keeps a copy of the previous file next to it and refuses a file it cannot read.
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const NAME = 'video-visor';

async function readText(file) { try { return await fs.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
async function exists(p) { return fs.access(p).then(() => true, () => false); }
// Another app's settings file often holds its other connections' keys, so: a symlinked file is written where it
// points (the link stays), the file keeps its own permissions (a new one is private, 0600), the backup is private,
// and only the three newest Video Catter backups are kept.
async function writeSafely(file, text, previous) {
  file = await fs.realpath(file).catch(() => file);
  const mode = await fs.stat(file).then(st => st.mode & 0o777, () => 0o600);
  let backup = null;
  if (previous !== null) { backup = file + '.before-video-visor-' + Date.now(); await fs.writeFile(backup, previous, { flag: 'wx', mode: 0o600 }); }
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  try { await fs.writeFile(temp, text, { mode }); await fs.chmod(temp, mode); await fs.rename(temp, file); } finally { await fs.unlink(temp).catch(() => {}); }
  try {
    const dir = path.dirname(file), base = path.basename(file) + '.before-video-visor-';
    const old = (await fs.readdir(dir)).filter(n => n.startsWith(base) && /^\d+$/.test(n.slice(base.length))).sort((x, y) => Number(y.slice(base.length)) - Number(x.slice(base.length)));
    for (const n of old.slice(3)) await fs.unlink(path.join(dir, n)).catch(() => {});
  } catch { }
  return backup;
}

// ---- JSON files with an mcpServers map (Claude Desktop, Antigravity) ----
function parseJsonConfig(previous, app) {
  if (previous === null || !previous.trim()) return {};
  let config; try { config = JSON.parse(previous); } catch { throw Error(app + '’s settings file could not be read, so it was left untouched. Use “Show manual setup” instead.'); }
  if (!config || typeof config !== 'object' || Array.isArray(config) || (config.mcpServers !== undefined && (typeof config.mcpServers !== 'object' || config.mcpServers === null || Array.isArray(config.mcpServers)))) throw Error(app + '’s settings file has an unexpected shape, so it was left untouched. Use “Show manual setup” instead.');
  return config;
}
async function installJson(file, entry, app) {
  const previous = await readText(file), config = parseJsonConfig(previous, app);
  const next = { ...config, mcpServers: { ...(config.mcpServers || {}), [NAME]: entry } };
  return { file, backup: await writeSafely(file, JSON.stringify(next, null, 2) + '\n', previous) };
}
async function jsonEntry(file) { const t = await readText(file); if (t === null) return null; try { return JSON.parse(t)?.mcpServers?.[NAME] || null; } catch { return null; } }

// ---- Codex: TOML. Only our own tables are touched; the rest of the file is kept byte for byte. ----
const tomlString = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/[\u0000-\u001f\u007f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
const OURS = /^\s*\[\s*mcp_servers\s*\.\s*(?:video-visor|"video-visor"|'video-visor')\s*(?:\.[^\]]*)?\]\s*(?:#.*)?$/;
const HEADER = /^\s*\[/;
function codexBlock(entry) {
  return '[mcp_servers.' + NAME + ']\n'
    + 'command = ' + tomlString(entry.command) + '\n'
    + 'args = [' + entry.args.map(tomlString).join(', ') + ']\n'
    + '\n[mcp_servers.' + NAME + '.env]\n'
    + Object.entries(entry.env || {}).map(([k, v]) => k + ' = ' + tomlString(v)).join('\n') + '\n';
}
function withoutOurs(text) {
  const lines = text.split('\n'), out = []; let skipping = false;
  for (const line of lines) {
    if (HEADER.test(line)) skipping = OURS.test(line);
    if (!skipping) out.push(line);
  }
  return out.join('\n');
}
function codexCheck(text) {
  // An inline table (mcp_servers = { … } or mcp_servers.video-visor = { … }) cannot be edited safely line by line.
  if (/^\s*mcp_servers\s*(=|\.\s*("?video-visor"?)\s*=)/m.test(text)) throw Error('Codex’s settings file lists its MCP servers in a form Video Catter does not edit, so it was left untouched. Use “Show manual setup” instead.');
  if (/^\s*\[\[\s*mcp_servers/m.test(text)) throw Error('Codex’s settings file has an unexpected shape, so it was left untouched. Use “Show manual setup” instead.');
}
async function installCodex(file, entry) {
  const previous = await readText(file), text = previous || '';
  codexCheck(text);
  let rest = withoutOurs(text).replace(/\s+$/, '');
  const next = (rest ? rest + '\n\n' : '') + codexBlock(entry);
  return { file, backup: await writeSafely(file, next, previous) };
}
function parseTomlString(v) { v = v.trim(); if (v.startsWith('"')) { try { return JSON.parse(v.replace(/\\u([0-9a-f]{4})/gi, '\\u$1')); } catch { return null; } } if (v.startsWith("'")) return v.slice(1, v.lastIndexOf("'")); return null; }
async function codexEntry(file) {
  const t = await readText(file); if (t === null) return null;
  const lines = t.split('\n'); let inside = false, found = null;
  for (const line of lines) {
    if (HEADER.test(line)) { inside = /^\s*\[\s*mcp_servers\s*\.\s*"?video-visor"?\s*\]/.test(line); if (inside) found = found || {}; continue; }
    if (!inside) continue;
    const m = /^\s*(command|args|url)\s*=\s*(.+?)\s*$/.exec(line);
    if (m && m[1] === 'url') found.url = parseTomlString(m[2]);
    if (m && m[1] === 'command') found.command = parseTomlString(m[2]);
    if (m && m[1] === 'args') { try { found.args = JSON.parse(m[2]); } catch { found.args = null; } }
  }
  return found;
}

// ---- Claude Code: through its own command line tool ----
const shellQuote = s => /^[\w@%+=:,./-]+$/.test(s) ? s : "'" + String(s).replace(/'/g, "'\\''") + "'";
function claudeCodeArgs(entry) { return ['mcp', 'add', '--transport', 'stdio', '--scope', 'user', ...Object.entries(entry.env || {}).flatMap(([k, v]) => ['--env', k + '=' + v]), NAME, '--', entry.command, ...entry.args]; }
async function findClaudeCli(home) {
  const list = process.platform === 'win32' ? [] : [path.join(home, '.local/bin/claude'), path.join(home, '.claude/local/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude', path.join(home, '.npm-global/bin/claude')];
  for (const p of list) if (await exists(p)) return p;
  return null;
}
const cleanEnv = () => { const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; return env; };
const run = (cmd, args, timeout = 30000) => new Promise((resolve, reject) => execFile(cmd, args, { timeout, env: cleanEnv() }, (e, stdout, stderr) => e ? reject(Object.assign(e, { stderr: String(stderr || '') })) : resolve(String(stdout || ''))));

// ---- all targets ----
function createTargets({ home = os.homedir(), appData, claudeConfigFile, platform = process.platform } = {}) {
  const files = {
    claude: claudeConfigFile || path.join(appData || path.join(home, 'Library/Application Support'), 'Claude', 'claude_desktop_config.json'),
    antigravity: path.join(home, '.gemini', 'config', 'mcp_config.json'),
    codex: path.join(home, '.codex', 'config.toml'),
    'claude-code': path.join(home, '.claude.json')
  };
  const apps = platform === 'darwin' ? { claude: ['/Applications/Claude.app', path.join(home, 'Applications/Claude.app')], antigravity: ['/Applications/Antigravity.app', path.join(home, 'Applications/Antigravity.app')], codex: ['/Applications/Codex.app', path.join(home, 'Applications/Codex.app')] } : {};
  const TARGETS = [
    { id: 'claude', name: 'Claude Desktop', restart: 'Quit Claude completely and open it again, then look for “video-visor” under its connectors.' },
    { id: 'claude-code', name: 'Claude Code', restart: 'Start a new Claude Code session; “video-visor” is listed by /mcp.' },
    { id: 'antigravity', name: 'Antigravity', restart: 'Open Antigravity’s agent panel → … → MCP Servers and press Refresh, or restart Antigravity.' },
    { id: 'codex', name: 'Codex', restart: 'Restart Codex (or start a new session) so it reads the new server.' }
  ];
  async function found(id) {
    if (id === 'claude-code') return !!(await findClaudeCli(home)) || await exists(files['claude-code']);
    if (await exists(path.dirname(files[id]))) return true;
    for (const p of apps[id] || []) if (await exists(p)) return true;
    return false;
  }
  async function current(id) {
    if (id === 'codex') return codexEntry(files.codex);
    return jsonEntry(files[id]);
  }
  // connected: our entry points at this app and this bridge. moved: an entry exists but points elsewhere.
  async function status(id, entry, httpUrl = '') {
    if (id === 'claude-code') {
      // Ask Claude Code itself when its command is there; it knows where it keeps user servers.
      const cli = await findClaudeCli(home);
      if (cli) {
        let out; try { out = await run(cli, ['mcp', 'get', NAME], 15000); } catch { return { state: 'not set up' }; }
        if (out.includes(entry.args[0]) && out.includes(entry.command)) return { state: 'connected' };
        if (/https?:\/\/(127\.0\.0\.1|localhost):\d+\/mcp/.test(out)) return { state: httpUrl && out.includes(httpUrl) ? 'connected' : 'old address' };
        return { state: /bridge\.cjs/.test(out) ? 'app moved' : 'other copy' };
      }
    }
    const e = await current(id).catch(() => null);
    if (!e) return { state: (await found(id)) ? 'not set up' : 'not found' };
    // Phase M: an entry made with the HTTP setup has an address instead of a command
    const address = e.serverUrl || e.url;
    if (address && !e.command) return { state: httpUrl && address === httpUrl ? 'connected' : 'old address' };
    const same = e.command === entry.command && Array.isArray(e.args) && JSON.stringify(e.args) === JSON.stringify(entry.args);
    if (same) return { state: 'connected' };
    const target = e.command && await exists(e.command) && (!Array.isArray(e.args) || !e.args[0] || await exists(e.args[0]));
    return { state: target ? 'other copy' : 'app moved' };
  }
  function manual(id, entry) {
    if (id === 'codex') return { file: files.codex, text: codexBlock(entry) };
    if (id === 'claude-code') return { file: null, text: ['claude', ...claudeCodeArgs(entry)].map(shellQuote).join(' ') };
    return { file: files[id], text: JSON.stringify({ mcpServers: { [NAME]: entry } }, null, 2) };
  }
  async function install(id, entry) {
    if (id === 'claude') return installJson(files.claude, entry, 'Claude Desktop');
    if (id === 'antigravity') return installJson(files.antigravity, entry, 'Antigravity');
    if (id === 'codex') return installCodex(files.codex, entry);
    if (id === 'claude-code') {
      const cli = await findClaudeCli(home);
      if (!cli) throw Object.assign(Error('The claude command was not found on this Mac. Copy the command below and run it in Terminal.'), { manual: true });
      await run(cli, ['mcp', 'remove', '--scope', 'user', NAME]).catch(() => {}); // replace an older entry
      try { await run(cli, claudeCodeArgs(entry)); }
      catch (e) { throw Error('Claude Code could not add the server: ' + (String(e.stderr || e.message).trim().split('\n').pop() || 'unknown error').slice(0, 200)); }
      return { file: files['claude-code'], backup: null };
    }
    throw Error('Unknown app.');
  }
  return { TARGETS, files, status, manual, install, found };
}
// Round 4, Phase M (PM-11): the same apps connected over HTTP instead of starting the bridge. From each app's docs:
//   Claude Code  claude mcp add --transport http <name> <url> --header "Authorization: Bearer …"   (code.claude.com/docs/en/mcp)
//   Codex        [mcp_servers.<name>] url = "…"  http_headers = { … }                              (Codex MCP docs, "Streamable HTTP servers")
//   Antigravity  {"mcpServers": {name: {"serverUrl": "…", "headers": {…}}}}                          (antigravity.google/docs/mcp)
//   Claude Desktop starts local servers itself, so it keeps the bridge (no HTTP entry).
function httpManual(id, url, token, home = os.homedir()) {
  if (!url || !token) return null;
  const auth = 'Bearer ' + token;
  if (id === 'claude-code') return { file: null, text: ['claude', 'mcp', 'add', '--transport', 'http', '--scope', 'user', NAME, url, '--header', 'Authorization: ' + auth].map(shellQuote).join(' ') };
  if (id === 'codex') return { file: path.join(home, '.codex', 'config.toml'), text: '[mcp_servers.' + NAME + ']\nurl = ' + tomlString(url) + '\nhttp_headers = { "Authorization" = ' + tomlString(auth) + ' }\n' };
  if (id === 'antigravity') return { file: path.join(home, '.gemini', 'config', 'mcp_config.json'), text: JSON.stringify({ mcpServers: { [NAME]: { serverUrl: url, headers: { Authorization: auth } } } }, null, 2) };
  return null;
}
module.exports = { writeSafely, httpManual, createTargets, codexBlock, withoutOurs, codexEntry, installCodex, installJson, claudeCodeArgs, tomlString, NAME };
