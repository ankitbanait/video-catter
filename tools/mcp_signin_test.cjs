'use strict';
// node tools/mcp_signin_test.cjs : browser sign-in (OAuth with PKCE, loopback redirect) and MCP calls, with a fake service.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { createHash } = require('node:crypto');
const { createSignIn } = require('../src/ai/mcp-signin.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'signin-'));
const realFetch = globalThis.fetch;
let challenge, registered, tokenBody;
const j = (status, body, headers = {}) => ({ ok: status < 300, status, headers: { get: k => ({ 'content-type': 'application/json', ...headers })[k.toLowerCase()] ?? null }, text: async () => JSON.stringify(body) });
async function fetch(url, opts = {}) {
  const u = String(url);
  if (u.startsWith('http://127.0.0.1')) return realFetch(u);
  if (u === 'https://mcp.test/.well-known/oauth-protected-resource/mcp') return j(200, { resource: 'https://mcp.test/mcp', authorization_servers: ['https://auth.test/_clerk'] });
  if (u === 'https://auth.test/.well-known/oauth-authorization-server/_clerk') return j(200, { authorization_endpoint: 'https://auth.test/authorize', token_endpoint: 'https://auth.test/token', registration_endpoint: 'https://auth.test/register' });
  if (u === 'https://auth.test/register') { registered = JSON.parse(opts.body); return j(201, { client_id: 'client-1' }); }
  if (u === 'https://auth.test/token') { tokenBody = new URLSearchParams(opts.body); return j(200, { access_token: 'AT-1', refresh_token: 'RT-1', expires_in: 3600 }); }
  if (u === 'https://mcp.test/mcp') {
    assert.equal(opts.headers.authorization, 'Bearer AT-1');
    const m = JSON.parse(opts.body);
    if (m.method === 'initialize') return j(200, { jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18' } }, { 'mcp-session-id': 'S1' });
    if (m.method === 'notifications/initialized') return { ok: true, status: 202, headers: { get: () => null }, text: async () => '' };
    assert.equal(opts.headers['mcp-session-id'], 'S1');
    if (m.method === 'tools/list') return { ok: true, status: 200, headers: { get: k => ({ 'content-type': 'text/event-stream' })[k] ?? null }, text: async () => `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'generate_video', inputSchema: { properties: { prompt: {} } } }] } })}\n\n` };
  }
  return j(404, {});
}
const safeStorage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from('enc:' + s), decryptString: b => b.toString().slice(4) };
const s = createSignIn({ file: path.join(tmp, 't.json'), safeStorage, fetch, services: { hf: { name: 'Test', mcp: 'https://mcp.test/mcp' } },
  openExternal: async link => {
    const u = new URL(link); assert.equal(u.origin + u.pathname, 'https://auth.test/authorize');
    assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); challenge = u.searchParams.get('code_challenge');
    const redirect = u.searchParams.get('redirect_uri'); assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    // a wrong state is refused, then the right one is accepted
    setTimeout(async () => { await realFetch(redirect + '?code=X&state=wrong'); await realFetch(redirect + '?code=CODE1&state=' + u.searchParams.get('state')); }, 50);
  } });
(async () => {
  await s.load(); assert.equal(s.signedIn('hf'), false);
  await s.signIn('hf');
  assert.equal(s.signedIn('hf'), true);
  assert.equal(registered.token_endpoint_auth_method, 'none');
  assert.equal(tokenBody.get('code'), 'CODE1');
  assert.equal(createHash('sha256').update(tokenBody.get('code_verifier')).digest('base64url'), challenge, 'PKCE verifier matches');
  assert.ok(!fs.readFileSync(path.join(tmp, 't.json'), 'utf8').includes('AT-1'), 'token not stored in plain text');
  const tools = await s.tools('hf'); assert.equal(tools[0].name, 'generate_video');
  await s.signOut('hf'); assert.equal(s.signedIn('hf'), false);
  console.log('mcp_signin_test: all passed');
})().catch(e => { console.error(e); process.exit(1); });
