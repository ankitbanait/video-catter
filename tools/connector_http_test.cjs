'use strict';
// Round 4, Phase M (PM-11): connecting over HTTP. Runs the real connector server on 127.0.0.1 in a throwaway folder
// (no app, no real settings files) and talks MCP to it the way Claude Code, Codex and Antigravity do.
// Also checks the per-app HTTP setups and that an HTTP entry is read back as "connected".
// Run: node tools/connector_http_test.cjs
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createConnector } = require('../src/connector/server.cjs');
const { createTargets, httpManual } = require('../src/connector/targets.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-http-'));
  const connector = createConnector({ file: path.join(dir, 'connector-settings.json'), connectionFile: path.join(dir, 'connector.json'), version: 'test',
    execute: async name => ({ data: { tool: name, projects: [] } }) });
  try {
    await connector.load();
    let st = await connector.update({ enabled: true });
    ok(st.running && /^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(st.url), 'server listens on this Mac only: ' + st.url);
    const post = (body, { token = st.token, headers = {} } = {}) => fetch(st.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: JSON.stringify(body) });

    // The handshake and tool list a Streamable HTTP client sends
    let r = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    let j = await r.json();
    ok(r.status === 200 && j.result?.serverInfo?.name === 'video-catter' && j.result.protocolVersion === '2025-06-18', 'initialize over HTTP');
    r = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    ok(r.status === 202, 'initialized notification is accepted (202)');
    r = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, { headers: { 'MCP-Protocol-Version': '2025-06-18' } }); j = await r.json();
    ok(r.status === 200 && Array.isArray(j.result?.tools) && j.result.tools.length > 10, 'tools/list returns ' + (j.result?.tools?.length || 0) + ' tools');
    r = await post({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_projects', arguments: {} } }); j = await r.json();
    ok(r.status === 200 && j.result?.isError === false && j.result.structuredContent?.tool === 'list_projects', 'tools/call reaches the app');

    // Refusals
    r = await post({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, { token: 'wrong' }); j = await r.json();
    ok(r.status === 401 && /Settings → AI → Connect an AI assistant/.test(j.error?.message) && /Bearer/.test(j.error?.message), 'wrong key: 401 that says where the person finds the key');
    ok(!j.error.message.includes(st.token), 'the refusal does not contain the key');
    r = await post({ jsonrpc: '2.0', id: 5, method: 'tools/list' }, { token: '' });
    ok(r.status === 401, 'no key: 401');
    r = await post({ jsonrpc: '2.0', id: 6, method: 'tools/list' }, { headers: { Origin: 'https://example.com' } });
    ok(r.status === 403, 'a web page (Origin header) is refused');
    r = await fetch(st.url, { headers: { Authorization: 'Bearer ' + st.token } });
    ok(r.status === 405, 'GET (no event stream) answers 405');
    const old = st.token; st = await connector.update({ newToken: true });
    r = await post({ jsonrpc: '2.0', id: 7, method: 'tools/list' }, { token: old });
    ok(r.status === 401 && st.token !== old, 'after "New access key" the old key is refused');

    // Per-app HTTP setups
    const home = path.join(dir, 'home');
    const cc = httpManual('claude-code', st.url, st.token, home), cx = httpManual('codex', st.url, st.token, home), ag = httpManual('antigravity', st.url, st.token, home);
    ok(cc.text === "claude mcp add --transport http --scope user video-catter " + st.url + " --header 'Authorization: Bearer " + st.token + "'", 'Claude Code: claude mcp add --transport http … --header');
    ok(cx.file === path.join(home, '.codex/config.toml') && cx.text.includes('url = "' + st.url + '"') && cx.text.includes('http_headers = { "Authorization" = "Bearer ' + st.token + '" }'), 'Codex: url and http_headers');
    const agj = JSON.parse(ag.text).mcpServers['video-catter'];
    ok(agj.serverUrl === st.url && agj.headers.Authorization === 'Bearer ' + st.token, 'Antigravity: serverUrl and headers');
    ok(httpManual('claude', st.url, st.token) === null, 'Claude Desktop keeps the bridge (no HTTP setup)');

    // Reading an HTTP entry back
    const t = createTargets({ home, platform: 'darwin' }), entry = { command: '/x/Video Catter', args: ['/x/bridge.cjs'], env: {} };
    fs.mkdirSync(path.dirname(ag.file), { recursive: true }); fs.writeFileSync(ag.file, ag.text);
    ok((await t.status('antigravity', entry, st.url)).state === 'connected', 'Antigravity HTTP entry: connected');
    ok((await t.status('antigravity', entry, st.url.replace(/:\d+\//, ':1/'))).state === 'old address', 'Antigravity HTTP entry with another port: old address');
    fs.mkdirSync(path.dirname(cx.file), { recursive: true }); fs.writeFileSync(cx.file, 'model = "x"\n\n' + cx.text);
    ok((await t.status('codex', entry, st.url)).state === 'connected', 'Codex HTTP entry: connected');
  } finally {
    await connector.stop(); fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
