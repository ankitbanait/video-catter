'use strict';
// Round 4, Phase I: adding Video Catter to Claude Desktop, Claude Code, Antigravity and Codex, in a throwaway home folder.
// Run: node tools/connector_targets_test.cjs
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { execFileSync } = require('node:child_process');
const { createTargets } = require('../src/connector/targets.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
// tomllib needs Python 3.11+; VV_PYTHON can name one (macOS ships 3.9).
const PY = process.env.VV_PYTHON || 'python3';
const toml = file => JSON.parse(execFileSync(PY, ['-I', '-c', 'import tomllib,json,sys;print(json.dumps(tomllib.load(open(sys.argv[1],"rb"))))', file], { encoding: 'utf8' }));

(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-targets-'));
  const entry = { command: '/Applications/Video Catter Test.app/Contents/MacOS/Video Catter', args: ['/Applications/Video Catter Test.app/Contents/Resources/app.asar.unpacked/src/connector/bridge.cjs', '--connection', '/Users/x/Library/Application Support/video-catter/connector.json'], env: { ELECTRON_RUN_AS_NODE: '1' } };
  const t = createTargets({ home, platform: 'darwin' });
  try {
    // Nothing installed
    const installed = { claude: fs.existsSync('/Applications/Claude.app'), antigravity: fs.existsSync('/Applications/Antigravity.app'), codex: fs.existsSync('/Applications/Codex.app'), opencode: fs.existsSync('/Applications/OpenCode.app') || fs.existsSync(path.join(os.homedir(), 'Applications/OpenCode.app')), 'claude-code': false };
    for (const x of t.TARGETS) ok((await t.status(x.id, entry)).state === (installed[x.id] ? 'not set up' : 'not found'), x.name + ': ' + (installed[x.id] ? 'installed in /Applications, not set up' : 'not found') + ' in an empty home');

    // Antigravity: keeps other servers, writes a backup, reads back as connected
    fs.mkdirSync(path.join(home, '.gemini/config'), { recursive: true });
    const ag = path.join(home, '.gemini/config/mcp_config.json');
    fs.writeFileSync(ag, JSON.stringify({ mcpServers: { 'chrome-devtools': { command: 'npx', args: ['x'], env: {} } }, other: 1 }));
    ok((await t.status('antigravity', entry)).state === 'not set up', 'Antigravity: not set up when its folder exists');
    const r1 = await t.install('antigravity', entry), j = JSON.parse(fs.readFileSync(ag, 'utf8'));
    ok(j.mcpServers['chrome-devtools'] && j.other === 1 && j.mcpServers['video-catter'].command === entry.command, 'Antigravity: entry added, other servers and keys kept');
    ok(r1.backup && fs.existsSync(r1.backup), 'Antigravity: previous file backed up');
    ok((await t.status('antigravity', entry)).state === 'connected', 'Antigravity: connected');
    ok((await t.status('antigravity', { ...entry, command: '/Applications/Moved.app/x' })).state === 'app moved', 'Antigravity: "app moved" when the entry points at a missing app');
    fs.writeFileSync(ag, '{ not json');
    await t.install('antigravity', entry).then(() => ok(false, 'Antigravity: refuses unreadable file'), e => ok(/left untouched/.test(e.message) && fs.readFileSync(ag, 'utf8') === '{ not json', 'Antigravity: unreadable file refused and left as it was'));

    // Claude Desktop: same writer, its own file
    const cd = path.join(home, 'Library/Application Support/Claude/claude_desktop_config.json');
    await t.install('claude', entry);
    ok(JSON.parse(fs.readFileSync(cd, 'utf8')).mcpServers['video-catter'].args[1] === '--connection', 'Claude Desktop: file created with the entry');

    // Codex: TOML, other tables byte for byte, replace on reinstall, file still parses
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
    const cx = path.join(home, '.codex/config.toml');
    const original = 'model = "gpt-5"\n\n[mcp_servers.node_repl]\ncommand = "node"\nargs = ["repl.js"]\n\n[mcp_servers.node_repl.env]\nA = "1"\n\n[desktop]\nx = true\n';
    fs.writeFileSync(cx, original);
    await t.install('codex', entry);
    let text = fs.readFileSync(cx, 'utf8'), parsed = toml(cx);
    ok(text.startsWith(original.trimEnd()), 'Codex: everything that was there is kept unchanged');
    ok(parsed.mcp_servers['video-catter'].command === entry.command && JSON.stringify(parsed.mcp_servers['video-catter'].args) === JSON.stringify(entry.args) && parsed.mcp_servers['video-catter'].env.ELECTRON_RUN_AS_NODE === '1', 'Codex: tomllib reads back command, args and env');
    ok(parsed.mcp_servers.node_repl.env.A === '1' && parsed.desktop.x === true, 'Codex: other servers and tables still parse');
    ok((await t.status('codex', entry)).state === 'connected', 'Codex: connected');
    await t.install('codex', { ...entry, args: [...entry.args.slice(0, 2), '/new/connector.json'] });
    text = fs.readFileSync(cx, 'utf8'); parsed = toml(cx);
    ok((text.match(/\[mcp_servers\.video-catter\]/g) || []).length === 1 && parsed.mcp_servers['video-catter'].args[2] === '/new/connector.json', 'Codex: reinstall replaces the old entry (one copy)');
    const tricky = { command: 'C:\\Program Files\\Video "Visor"\\x.exe', args: ['a\tb', 'ü'], env: { ELECTRON_RUN_AS_NODE: '1' } };
    await t.install('codex', tricky); parsed = toml(cx);
    ok(parsed.mcp_servers['video-catter'].command === tricky.command && parsed.mcp_servers['video-catter'].args[0] === 'a\tb' && parsed.mcp_servers['video-catter'].args[1] === 'ü', 'Codex: backslashes, quotes, tabs and accents survive');
    fs.writeFileSync(cx, 'mcp_servers = { a = { command = "x" } }\n');
    await t.install('codex', entry).then(() => ok(false, 'Codex: refuses inline table'), e => ok(/left untouched/.test(e.message), 'Codex: inline mcp_servers table refused'));
    const m = path.join(home, 'manual.toml'); fs.writeFileSync(m, t.manual('codex', entry).text);
    ok(toml(m).mcp_servers['video-catter'].command === entry.command, 'Codex: the manual setup text is valid TOML');

    // Claude Code: through its CLI (a stand-in that records its arguments)
    ok(/^claude mcp add --transport stdio --scope user video-catter --env ELECTRON_RUN_AS_NODE=1 -- '\/Applications\/Video Catter Test\.app/.test(t.manual('claude-code', entry).text), 'Claude Code: manual command has the documented order and quotes paths with spaces');
    await t.install('claude-code', entry).then(() => ok(false, 'Claude Code: no CLI'), e => ok(e.manual === true, 'Claude Code: without the CLI, the app asks you to run the command'));
    const bin = path.join(home, '.local/bin'); fs.mkdirSync(bin, { recursive: true });
    const log = path.join(home, 'claude-args.txt');
    const got = path.join(home, 'get.txt');
    fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nif [ "$2" = get ]; then [ -f "' + got + '" ] && cat "' + got + '" && exit 0; exit 1; fi\nfor a in "$@"; do printf "%s\\n" "$a"; done >> "' + log + '"\necho --- >> "' + log + '"\n', { mode: 0o755 });
    ok((await t.status('claude-code', entry)).state === 'not set up', 'Claude Code: "claude mcp get" fails, so not set up');
    await t.install('claude-code', entry);
    const calls = fs.readFileSync(log, 'utf8').split('---\n').filter(Boolean).map(c => c.trim().split('\n'));
    ok(calls[0].join(' ') === 'mcp remove --scope user video-visor' && calls[1].join(' ') === 'mcp remove --scope user video-catter', 'Claude Code: removes an older entry first, under either name');
    ok(JSON.stringify(calls[2]) === JSON.stringify(['mcp', 'add', '--transport', 'stdio', '--scope', 'user', 'video-catter', '--env', 'ELECTRON_RUN_AS_NODE=1', '--', entry.command, ...entry.args]), 'Claude Code: add called with each argument intact (spaces in paths kept)');
    fs.writeFileSync(got, 'video-catter:\n  Scope: User\n  Type: stdio\n  Command: ' + entry.command + '\n  Args: ' + entry.args.join(' ') + '\n');
    ok((await t.status('claude-code', entry)).state === 'connected', 'Claude Code: connected, from "claude mcp get"');
    ok((await t.status('claude-code', { ...entry, command: '/elsewhere/Video Catter', args: ['/elsewhere/bridge.cjs'] })).state === 'app moved', 'Claude Code: an entry for another path shows as moved');
    fs.rmSync(path.join(bin, 'claude'));
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 'video-catter': { type: 'stdio', ...entry } } }));
    ok((await t.status('claude-code', entry)).state === 'connected', 'Claude Code: without the command, status read from ~/.claude.json');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
