'use strict';
// 0.19.1: adding Video Catter to OpenCode (~/.config/opencode/opencode.json), in a throwaway home folder.
// Run: node tools/connector_opencode_test.cjs
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createTargets } = require('../src/connector/targets.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

(async () => {
  delete process.env.XDG_CONFIG_HOME;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-opencode-'));
  const entry = { command: '/Apps/Video Catter.app/Contents/MacOS/Video Catter', args: ['/Apps/Video Catter.app/Contents/Resources/app.asar.unpacked/src/connector/bridge.cjs', '--connection', '/x/connector.json'], env: { ELECTRON_RUN_AS_NODE: '1' } };
  const t = createTargets({ home, platform: 'linux' }), file = path.join(home, '.config', 'opencode', 'opencode.json');
  try {
    ok(t.TARGETS.some(x => x.id === 'opencode'), 'OpenCode is listed');
    ok(t.files.opencode === file, 'settings file is ~/.config/opencode/opencode.json');
    ok((await t.status('opencode', entry)).state === 'not found', 'no OpenCode: not found');

    // a new file gets the 2.6 shape and the permission
    await t.install('opencode', entry);
    let c = read(file);
    ok(c.mcp.servers['video-catter'].type === 'local' && c.mcp.servers['video-catter'].command[0] === entry.command && c.mcp.servers['video-catter'].command.length === 4, 'server written as one command list');
    ok(c.mcp.servers['video-catter'].environment.ELECTRON_RUN_AS_NODE === '1', 'environment written');
    ok(c.permission['video-catter_*'] === 'allow', 'Video Catter tools allowed');
    ok((fs.statSync(file).mode & 0o777) === 0o600, 'new file is private');
    ok((await t.status('opencode', entry)).state === 'connected', 'status connected');

    // an existing 2.6 file: other servers, other settings and other permissions are kept, with a backup
    fs.writeFileSync(file, JSON.stringify({ model: 'opencode/x', mcp: { servers: { other: { type: 'remote', url: 'https://a' }, 'video-visor': { type: 'local', command: ['/old'] } } }, permission: { bash: 'ask' } }));
    const r = await t.install('opencode', entry); c = read(file);
    ok(c.model === 'opencode/x' && c.mcp.servers.other.url === 'https://a' && c.permission.bash === 'ask', 'other settings kept');
    ok(!c.mcp.servers['video-visor'] && c.mcp.servers['video-catter'], 'old name replaced');
    ok(r.backup && fs.existsSync(r.backup), 'backup kept');

    // without the permission it is not fully connected
    delete c.permission['video-catter_*']; fs.writeFileSync(file, JSON.stringify(c));
    ok((await t.status('opencode', entry)).state === 'not allowed', 'missing permission: not allowed');

    // a 1.x file keeps servers straight under mcp; a permission string becomes the default
    fs.writeFileSync(file, JSON.stringify({ mcp: { other: { type: 'local', command: ['/bin/true'] } }, permission: 'ask' }));
    await t.install('opencode', entry); c = read(file);
    ok(c.mcp['video-catter'] && c.mcp.other && !c.mcp.servers, '1.x shape kept');
    ok(c.permission['*'] === 'ask' && c.permission['video-catter_*'] === 'allow', 'permission string kept as the default');
    ok((await t.status('opencode', entry)).state === 'connected', '1.x status connected');

    // another copy
    ok((await t.status('opencode', { ...entry, args: ['/elsewhere/bridge.cjs'] })).state !== 'connected', 'another bridge is not connected');

    // removal takes only ours
    await t.uninstall('opencode'); c = read(file);
    ok(!c.mcp['video-catter'] && c.mcp.other && !('video-catter_*' in c.permission) && c.permission['*'] === 'ask', 'removal takes only our entry and permission');
    ok((await t.uninstall('opencode')).backup === null, 'nothing to remove: nothing written');

    // unreadable files are left alone
    fs.writeFileSync(file, '{ // comment\n}');
    let threw = false; try { await t.install('opencode', entry); } catch { threw = true; }
    ok(threw && fs.readFileSync(file, 'utf8').startsWith('{ //'), 'file with comments left untouched');

    // manual setup text
    const m = t.manual('opencode', entry);
    ok(m.file === file && JSON.parse(m.text).permission['video-catter_*'] === 'allow', 'manual setup shows the file and the permission');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
