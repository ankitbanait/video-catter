'use strict';
// Round 4, Phase I: the assistant apps Video Catter can be added to, and how each one stores its MCP servers.
//   Claude Desktop  <appData>/Claude/claude_desktop_config.json      {"mcpServers": {name: {command, args, env}}}
//   Antigravity     ~/.gemini/config/mcp_config.json                   same shape (antigravity.google/docs/mcp)
//   Codex           ~/.codex/config.toml                               [mcp_servers.<name>] + [mcp_servers.<name>.env]
//   Claude Code     its own CLI: claude mcp add --transport stdio --scope user --env K=V <name> -- <command> <args…>
//                   (~/.claude.json is only read, for the status: Claude Code rewrites that file while it runs.)
//   OpenCode        ~/.config/opencode/opencode.json                 {"mcp": {"servers": {name: {type: "local", command: [cmd, …args],
//                   environment}}}, "permission": {"video-catter_*": "allow"}} (the shape `opencode mcp add --global` writes, 2.6;
//                   1.x kept the servers straight under "mcp"). The permission lets OpenCode use Video Catter's tools without asking.
// Every write keeps a copy of the previous file next to it and refuses a file it cannot read.
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
// 13 Dec 2026: the connection is named video-catter. Entries made under the old name (video-visor) are still
// recognised (state "old name"), and adding again or switching off removes them.
const NAME = 'video-catter', OLD = 'video-visor';

async function readText(file) { try { return await fs.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
async function exists(p) { return fs.access(p).then(() => true, () => false); }
// Another app's settings file often holds its other connections' keys, so: a symlinked file is written where it
// points (the link stays), the file keeps its own permissions (a new one is private, 0600), the backup is private,
// and only the three newest Video Catter backups are kept.
async function writeSafely(file, text, previous) {
  file = await fs.realpath(file).catch(() => file);
  const mode = await fs.stat(file).then(st => st.mode & 0o777, () => 0o600);
  let backup = null;
  if (previous !== null) { for (let stamp = Date.now(), tries = 0; ; stamp++, tries++) { backup = file + '.before-video-visor-' + stamp; try { await fs.writeFile(backup, previous, { flag: 'wx', mode: 0o600 }); break; } catch (e) { if (e.code !== 'EEXIST' || tries > 20) throw e; } } }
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
  const servers = { ...(config.mcpServers || {}) }; delete servers[OLD];
  const next = { ...config, mcpServers: { ...servers, [NAME]: entry } };
  return { file, backup: await writeSafely(file, JSON.stringify(next, null, 2) + '\n', previous) };
}
// ---- OpenCode: JSON with servers under mcp.servers (2.6) or straight under mcp (1.x), plus a permission for our tools ----
const OC_PERM = NAME + '_*', OC_OLD_PERM = OLD + '_*';
function ocParse(previous) {
  if (previous === null || !previous.trim()) return {};
  let c; try { c = JSON.parse(previous); } catch { throw Error('OpenCode’s settings file could not be read (comments are not supported), so it was left untouched. Use “Show manual setup” instead.'); }
  if (!c || typeof c !== 'object' || Array.isArray(c) || (c.mcp !== undefined && (typeof c.mcp !== 'object' || c.mcp === null || Array.isArray(c.mcp)))) throw Error('OpenCode’s settings file has an unexpected shape, so it was left untouched. Use “Show manual setup” instead.');
  return c;
}
// 1.x files list servers straight under mcp; anything else (empty, or with a servers map) gets the 2.6 shape
const ocFlat = mcp => !!mcp && !mcp.servers && Object.values(mcp).some(v => v && typeof v === 'object' && typeof v.type === 'string');
const ocServer = entry => ({ type: 'local', command: [entry.command, ...(entry.args || [])], environment: { ...(entry.env || {}) } });
function ocWith(c, entry) {
  const mcp = { ...(c.mcp || {}) }, flat = ocFlat(mcp), servers = flat ? mcp : { ...(mcp.servers || {}) };
  delete servers[OLD]; servers[NAME] = ocServer(entry);
  let perm = c.permission;
  perm = typeof perm === 'string' ? { '*': perm } : perm && typeof perm === 'object' && !Array.isArray(perm) ? { ...perm } : {};
  delete perm[OC_OLD_PERM]; perm[OC_PERM] = 'allow';
  return { ...c, mcp: flat ? servers : { ...mcp, servers }, permission: perm };
}
function ocWithout(c) {
  if (!c.mcp) return null;
  const mcp = { ...c.mcp }, flat = ocFlat(mcp), servers = flat ? mcp : { ...(mcp.servers || {}) };
  if (!(NAME in servers) && !(OLD in servers)) return null;
  delete servers[NAME]; delete servers[OLD];
  const next = { ...c, mcp: flat ? servers : { ...mcp, servers } };
  if (c.permission && typeof c.permission === 'object' && !Array.isArray(c.permission)) { const perm = { ...c.permission }; delete perm[OC_PERM]; delete perm[OC_OLD_PERM]; next.permission = perm; if (!Object.keys(perm).length) delete next.permission; }
  return next;
}
async function ocEntry(file) {
  const t = await readText(file); if (t === null) return null;
  let c; try { c = JSON.parse(t); } catch { return null; }
  const mcp = c?.mcp || {}, servers = ocFlat(mcp) ? mcp : mcp.servers || {}, e = servers[NAME] || servers[OLD];
  if (!e) return null;
  const cmd = Array.isArray(e.command) ? e.command : [];
  return { command: cmd[0], args: cmd.slice(1), url: e.url, oldName: !servers[NAME], allowed: c.permission === 'allow' || c.permission?.[OC_PERM] === 'allow' };
}
async function installOpenCode(file, entry) {
  const previous = await readText(file), c = ocParse(previous);
  return { file, backup: await writeSafely(file, JSON.stringify(ocWith(c, entry), null, 2) + '\n', previous) };
}

async function jsonEntry(file) { const t = await readText(file); if (t === null) return null; try { const m = JSON.parse(t)?.mcpServers; return m?.[NAME] || (m?.[OLD] ? { ...m[OLD], oldName: true } : null); } catch { return null; } }

// ---- Codex: TOML. Only our own tables are touched; the rest of the file is kept byte for byte. ----
const tomlString = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/[\u0000-\u001f\u007f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
const OURS = /^\s*\[\s*mcp_servers\s*\.\s*(?:video-catter|"video-catter"|'video-catter'|video-visor|"video-visor"|'video-visor')\s*(?:\.[^\]]*)?\]\s*(?:#.*)?$/;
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
  if (/^\s*mcp_servers\s*(=|\.\s*("?(?:video-catter|video-visor)"?)\s*=)/m.test(text)) throw Error('Codex’s settings file lists its MCP servers in a form Video Catter does not edit, so it was left untouched. Use “Show manual setup” instead.');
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
    if (HEADER.test(line)) { const h = /^\s*\[\s*mcp_servers\s*\.\s*"?(video-catter|video-visor)"?\s*\]/.exec(line); inside = !!h; if (inside && !(found && !found.oldName)) found = h[1] === OLD ? { oldName: true } : {}; continue; }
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
// 13 Dec 2026: the name goes before --env. Claude Code's --env takes several values, so a name placed after it was
// read as one more variable and the command failed ("Invalid environment variable format: video-visor").
function claudeCodeArgs(entry) { return ['mcp', 'add', '--transport', 'stdio', '--scope', 'user', NAME, ...Object.entries(entry.env || {}).flatMap(([k, v]) => ['--env', k + '=' + v]), '--', entry.command, ...entry.args]; }
async function findClaudeCli(home) {
  const list = process.platform === 'win32' ? [] : [path.join(home, '.local/bin/claude'), path.join(home, '.claude/local/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude', path.join(home, '.npm-global/bin/claude')];
  for (const p of list) if (await exists(p)) return p;
  return process.platform === 'darwin' ? desktopClaudeCli(home) : null;
}
// 13 Dec 2026: people who use Claude Code only inside the Claude desktop app have no `claude` command on their PATH.
// Claude keeps that copy at ~/Library/Application Support/Claude/claude-code/<version>/<build>/claude.app (with a
// .verified marker once Claude has checked it). Take the newest such copy, and only when macOS says its code
// signature is intact, since it is a program Video Catter did not install.
const verNum = v => v.split('.').map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; };
async function desktopClaudeCli(home) {
  const root = path.join(home, 'Library/Application Support/Claude/claude-code');
  let versions; try { versions = (await fs.readdir(root)).filter(v => /^\d+(\.\d+)*$/.test(v)).sort(newer); } catch { return null; }
  for (const v of versions) {
    let builds; try { builds = await fs.readdir(path.join(root, v)); } catch { continue; }
    for (const b of builds) {
      const dir = path.join(root, v, b), cli = path.join(dir, 'claude.app/Contents/MacOS/claude');
      if (!(await exists(cli)) || !(await exists(path.join(dir, '.verified')))) continue;
      const ok = await new Promise(r => execFile('/usr/bin/codesign', ['--verify', '--strict', path.join(dir, 'claude.app')], { timeout: 20000 }, e => r(!e)));
      if (ok) return cli;
    }
  }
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
    'claude-code': path.join(home, '.claude.json'),
    opencode: path.join(process.env.XDG_CONFIG_HOME && platform !== 'win32' ? process.env.XDG_CONFIG_HOME : path.join(home, '.config'), 'opencode', 'opencode.json')
  };
  const apps = platform === 'darwin' ? { claude: ['/Applications/Claude.app', path.join(home, 'Applications/Claude.app')], antigravity: ['/Applications/Antigravity.app', path.join(home, 'Applications/Antigravity.app')], codex: ['/Applications/Codex.app', path.join(home, 'Applications/Codex.app')], opencode: ['/Applications/OpenCode.app', path.join(home, 'Applications/OpenCode.app'), path.join(home, '.opencode/bin/opencode')] } : { opencode: [path.join(home, '.opencode/bin/opencode')] };
  const TARGETS = [
    { id: 'claude', name: 'Claude Desktop', restart: 'Quit Claude completely and open it again, then look for “video-catter” under its connectors.' },
    { id: 'claude-code', name: 'Claude Code', restart: 'Start a new Claude Code session; “video-catter” is listed by /mcp.' },
    { id: 'antigravity', name: 'Antigravity', restart: 'Open Antigravity’s agent panel → … → MCP Servers and press Refresh, or restart Antigravity.' },
    { id: 'codex', name: 'Codex', restart: 'Restart Codex (or start a new session) so it reads the new server.' },
    { id: 'opencode', name: 'OpenCode', restart: 'Restart OpenCode (or start a new session) so it reads the new server.' }
  ];
  async function found(id) {
    if (id === 'claude-code') return !!(await findClaudeCli(home)) || await exists(files['claude-code']);
    if (await exists(path.dirname(files[id]))) return true;
    for (const p of apps[id] || []) if (await exists(p)) return true;
    return false;
  }
  async function current(id) {
    if (id === 'codex') return codexEntry(files.codex);
    if (id === 'opencode') return ocEntry(files.opencode);
    return jsonEntry(files[id]);
  }
  // connected: our entry points at this app and this bridge. moved: an entry exists but points elsewhere.
  async function status(id, entry, httpUrl = '') {
    if (id === 'claude-code') {
      // Ask Claude Code itself when its command is there; it knows where it keeps user servers.
      const cli = await findClaudeCli(home);
      if (cli) {
        let out; try { out = await run(cli, ['mcp', 'get', NAME], 15000); } catch { try { await run(cli, ['mcp', 'get', OLD], 15000); return { state: 'old name' }; } catch { return { state: 'not set up' }; } }
        if (out.includes(entry.args[0]) && out.includes(entry.command)) return { state: 'connected' };
        if (/https?:\/\/(127\.0\.0\.1|localhost):\d+\/mcp/.test(out)) return { state: httpUrl && out.includes(httpUrl) ? 'connected' : 'old address' };
        return { state: /bridge\.cjs/.test(out) ? 'app moved' : 'other copy' };
      }
    }
    const e = await current(id).catch(() => null);
    if (!e) return { state: (await found(id)) ? 'not set up' : 'not found' };
    if (e.oldName) return { state: 'old name' };
    // Phase M: an entry made with the HTTP setup has an address instead of a command
    const address = e.serverUrl || e.url;
    if (address && !e.command) return { state: httpUrl && address === httpUrl ? 'connected' : 'old address' };
    const same = e.command === entry.command && Array.isArray(e.args) && JSON.stringify(e.args) === JSON.stringify(entry.args);
    // OpenCode also needs the permission, or it would ask before every Video Catter tool
    if (same) return { state: id === 'opencode' && !e.allowed ? 'not allowed' : 'connected' };
    const target = e.command && await exists(e.command) && (!Array.isArray(e.args) || !e.args[0] || await exists(e.args[0]));
    return { state: target ? 'other copy' : 'app moved' };
  }
  function manual(id, entry) {
    if (id === 'codex') return { file: files.codex, text: codexBlock(entry) };
    if (id === 'claude-code') return { file: null, text: ['claude', ...claudeCodeArgs(entry)].map(shellQuote).join(' ') };
    if (id === 'opencode') return { file: files.opencode, text: JSON.stringify(ocWith({}, entry), null, 2) };
    return { file: files[id], text: JSON.stringify({ mcpServers: { [NAME]: entry } }, null, 2) };
  }
  async function install(id, entry) {
    if (id === 'claude') return installJson(files.claude, entry, 'Claude Desktop');
    if (id === 'antigravity') return installJson(files.antigravity, entry, 'Antigravity');
    if (id === 'codex') return installCodex(files.codex, entry);
    if (id === 'opencode') return installOpenCode(files.opencode, entry);
    if (id === 'claude-code') {
      const cli = await findClaudeCli(home);
      if (!cli) throw Object.assign(Error('The claude command was not found on this Mac. Copy the command below and run it in Terminal.'), { manual: true });
      for (const n of [OLD, NAME]) await run(cli, ['mcp', 'remove', '--scope', 'user', n]).catch(() => {}); // replace an older entry, under either name
      try { await run(cli, claudeCodeArgs(entry)); }
      catch (e) { throw Error('Claude Code could not add the server: ' + (String(e.stderr || e.message).trim().split('\n').pop() || 'unknown error').slice(0, 200)); }
      return { file: files['claude-code'], backup: null };
    }
    throw Error('Unknown app.');
  }
  // 13 Dec 2026: the per-app switch turned off. Only our own entry is taken out; the rest of the file is kept, with
  // the same private backup as install. Nothing is written when there is no entry.
  async function uninstall(id) {
    if (id === 'claude' || id === 'antigravity') {
      const app = id === 'claude' ? 'Claude Desktop' : 'Antigravity', file = files[id];
      const previous = await readText(file); if (previous === null) return { file, backup: null };
      const config = parseJsonConfig(previous, app);
      if (!config.mcpServers || !(NAME in config.mcpServers || OLD in config.mcpServers)) return { file, backup: null };
      const servers = { ...config.mcpServers }; delete servers[NAME]; delete servers[OLD];
      return { file, backup: await writeSafely(file, JSON.stringify({ ...config, mcpServers: servers }, null, 2) + '\n', previous) };
    }
    if (id === 'opencode') {
      const file = files.opencode, previous = await readText(file); if (previous === null) return { file, backup: null };
      const next = ocWithout(ocParse(previous)); if (!next) return { file, backup: null };
      return { file, backup: await writeSafely(file, JSON.stringify(next, null, 2) + '\n', previous) };
    }
    if (id === 'codex') {
      const previous = await readText(files.codex); if (previous === null) return { file: files.codex, backup: null };
      codexCheck(previous);
      const next = withoutOurs(previous).replace(/\s+$/, '') + '\n';
      if (next.trim() === previous.trim()) return { file: files.codex, backup: null };
      return { file: files.codex, backup: await writeSafely(files.codex, next, previous) };
    }
    if (id === 'claude-code') {
      const cli = await findClaudeCli(home);
      if (!cli) throw Error('The claude command was not found on this Mac. Run this in Terminal: claude mcp remove --scope user ' + NAME);
      for (const n of [NAME, OLD]) {
        try { await run(cli, ['mcp', 'remove', '--scope', 'user', n]); }
        catch (e) { if (!/no mcp server|not found|no .*server found/i.test(String(e.stderr || e.message))) throw Error('Claude Code could not remove the server: ' + (String(e.stderr || e.message).trim().split('\n').pop() || 'unknown error').slice(0, 200)); }
      }
      return { file: files['claude-code'], backup: null };
    }
    throw Error('Unknown app.');
  }
  return { TARGETS, files, status, manual, install, uninstall, found };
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
module.exports = { ocWith, ocWithout, ocEntry, installOpenCode, findClaudeCli, OLD, writeSafely, httpManual, createTargets, codexBlock, withoutOurs, codexEntry, installCodex, installJson, claudeCodeArgs, tomlString, NAME };
