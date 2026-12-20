'use strict';
// 0.19.1: the assistant bridge runs from app.asar.unpacked, outside the app archive. In 0.19.0 it needed a file that stayed
// inside (src/engines/simlayers-v26.js) and stopped at start, so no assistant could connect. This test starts the bridge the
// way Claude Code does, with only the files the build keeps out, and asks it for its tools. The app does not need to run.
// Run: node tools/connector_unpack_test.cjs
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { execFileSync, spawn } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };

// the same list tools/build.py keeps out of app.asar
const needs = JSON.parse(execFileSync('python3', ['-I', '-c', [
  'import sys, json, importlib.util as u',
  'sys.argv = ["build.py"]',
  's = u.spec_from_file_location("build", ' + JSON.stringify(path.join(ROOT, 'tools/build.py')) + ')',
  'm = u.module_from_spec(s); s.loader.exec_module(m)',
  'print(json.dumps(sorted(m.connector_files(' + JSON.stringify(ROOT) + '))))'].join('\n')], { encoding: 'utf8', cwd: path.join(ROOT, 'tools') }));
const outside = needs.filter(f => !f.startsWith('src/connector/'));
ok(needs.includes('src/connector/bridge.cjs') && needs.includes('src/connector/tools.cjs'), 'build: the bridge and its tool list are kept out');
ok(outside.includes('src/engines/simlayers-v26.js'), 'build: files the tool list loads from elsewhere are kept out too (' + outside.join(', ') + ')');

// Windows (electron-builder) unpacks by its own list
const yml = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8');
for (const f of outside) ok(yml.includes('  - ' + f + '\n'), 'Windows: ' + f + ' is in asarUnpack');

const ask = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/list' }].map(m => JSON.stringify(m)).join('\n') + '\n';
// like an assistant app: keep the input open until the tool list has come back
function listTools(command, bridge, env) {
  return new Promise(resolve => {
    const p = spawn(command, [bridge, '--connection', path.join(os.tmpdir(), 'vv-no-such-connection.json')], { env: { ...process.env, ...env } });
    let out = '', err = '', done = false; const finish = tools => { if (done) return; done = true; clearTimeout(timer); p.kill(); resolve({ tools, error: err.split('\n').find(l => /Error/.test(l)) || '' }); };
    const timer = setTimeout(() => finish([]), 20000);
    p.stdout.on('data', d => { out += d; for (const l of out.split('\n')) { let m; try { m = JSON.parse(l); } catch { continue; } if (m.id === 2) finish(m.result?.tools || []); } });
    p.stderr.on('data', d => { err += d; }); p.on('exit', () => setTimeout(() => finish([]), 200));
    p.stdin.write(ask);
  });
}
const check = (label, r) => {
  ok(r.tools.length > 50, label + ': the bridge starts and lists ' + r.tools.length + ' tools' + (r.error ? ' (' + r.error + ')' : ''));
  ok(r.tools.some(t => t.name === 'set_film_layer'), label + ': the film layer tools are in the list');
};

// the unpacked folder as the build makes it, run with this machine's node
(async () => {
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-unpacked-'));
try {
  for (const f of needs) { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f)); }
  for (const f of fs.readdirSync(path.join(ROOT, 'src/connector'))) if (!fs.existsSync(path.join(tmp, 'src/connector', f))) fs.copyFileSync(path.join(ROOT, 'src/connector', f), path.join(tmp, 'src/connector', f));
  check('unpacked copy', await listTools(process.execPath, path.join(tmp, 'src/connector/bridge.cjs'), {}));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// the built apps, exactly as Claude Code starts them
for (const name of ['Video Catter Dev', 'Video Catter']) {
  const app = path.join(ROOT, 'dist', name + '.app');
  if (!fs.existsSync(app)) { console.log('skip ' + name + '.app (not built)'); continue; }
  check(name + '.app', await listTools(path.join(app, 'Contents/MacOS/Video Catter'), path.join(app, 'Contents/Resources/app.asar.unpacked/src/connector/bridge.cjs'), { ELECTRON_RUN_AS_NODE: '1' }));
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
})();
