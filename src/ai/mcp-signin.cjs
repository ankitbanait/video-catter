'use strict';
// 0.19: "Sign in" for media services that offer a hosted MCP server (Higgsfield). The person signs in on the service's
// own page in their browser; Video Catter never sees a password. Follows the MCP authorization spec (OAuth 2.1):
// protected-resource metadata -> authorization-server metadata -> dynamic client registration -> PKCE (S256) with a
// one-time loopback redirect on 127.0.0.1 -> tokens. Then MCP JSON-RPC over streamable HTTP with the bearer token.
//
// Main process only. Rules kept (SECURITY.md 3, 6, 7, 8):
// - every address is https, except the loopback redirect, which listens on 127.0.0.1 only, for one sign-in, at most
//   5 minutes, and accepts only the expected path and state;
// - tokens are encrypted with safeStorage in a 0600 file of their own and never reach the window, logs or errors;
// - the browser is opened with an https address only.
const http = require('node:http');
const fs = require('node:fs/promises');
const { randomBytes, createHash } = require('node:crypto');

const b64url = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function plainError(text, code) { const e = Error(text); e.plain = text; e.code = code; return e; }
const httpsOnly = (u, what) => { let x; try { x = new URL(u); } catch { throw plainError(`The ${what} address is not valid.`, 'bad_reply'); } if (x.protocol !== 'https:') throw plainError(`The ${what} address must be https.`, 'bad_reply'); return x.href; };

function createSignIn({ file, safeStorage, fetch, openExternal, log = () => {}, services }) {
  // services: { id: { name, mcp: 'https://mcp.example.com/mcp', scope?: '...' } }
  let saved = {};
  const say = m => { try { log(m); } catch { } };
  async function load() { try { saved = JSON.parse(await fs.readFile(file, 'utf8')) || {}; } catch { saved = {}; } }
  const write = () => fs.writeFile(file, JSON.stringify(saved), { mode: 0o600 });
  function read(id) {
    const s = saved[id]; if (!s?.data) return null;
    try { return JSON.parse(safeStorage.decryptString(Buffer.from(s.data, 'base64'))); } catch { return null; }
  }
  async function keep(id, value) {
    if (!safeStorage?.isEncryptionAvailable?.()) throw plainError('The system keychain is not available, so the sign-in cannot be kept.', 'keychain');
    saved[id] = { data: safeStorage.encryptString(JSON.stringify(value)).toString('base64'), at: Date.now() }; await write();
  }
  async function forget(id) { delete saved[id]; await write().catch(() => {}); sessions.delete(id); }
  const signedIn = id => !!saved[id]?.data;

  async function getJson(url, opts = {}) {
    const r = await fetch(url, { redirect: 'error', ...opts, headers: { accept: 'application/json', ...(opts.headers || {}) } });
    const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : {}; } catch { }
    return { status: r.status, ok: r.ok, body: b, headers: r.headers };
  }

  async function discover(id) {
    const svc = services[id]; if (!svc) throw plainError('Unknown service.', 'invalid_argument');
    const mcp = new URL(svc.mcp);
    // RFC 9728: the resource's metadata, at the path-aware address first, then the root.
    let pr = null;
    for (const u of [`${mcp.origin}/.well-known/oauth-protected-resource${mcp.pathname === '/' ? '' : mcp.pathname}`, `${mcp.origin}/.well-known/oauth-protected-resource`]) {
      try { const r = await getJson(u); if (r.ok && r.body?.authorization_servers?.length) { pr = r.body; break; } } catch { }
    }
    const issuer = httpsOnly(pr?.authorization_servers?.[0] || mcp.origin, 'sign-in server');
    const iss = new URL(issuer), tail = iss.pathname === '/' ? '' : iss.pathname.replace(/\/$/, '');
    let as = null;
    for (const u of [`${iss.origin}/.well-known/oauth-authorization-server${tail}`, `${iss.origin}/.well-known/openid-configuration${tail}`, `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`]) {
      try { const r = await getJson(u); if (r.ok && r.body?.authorization_endpoint && r.body?.token_endpoint) { as = r.body; break; } } catch { }
    }
    if (!as) throw plainError(`${svc.name} sign-in could not be found. Try again later, or use an API key.`, 'no_signin');
    return { resource: pr?.resource || svc.mcp, as: { authorization_endpoint: httpsOnly(as.authorization_endpoint, 'sign-in'), token_endpoint: httpsOnly(as.token_endpoint, 'token'), registration_endpoint: as.registration_endpoint ? httpsOnly(as.registration_endpoint, 'registration') : null, scopes: Array.isArray(pr?.scopes_supported) ? pr.scopes_supported : Array.isArray(as.scopes_supported) ? as.scopes_supported : [] } };
  }

  let active = null; // one sign-in at a time
  async function signIn(id) {
    const svc = services[id]; if (!svc) throw plainError('Unknown service.', 'invalid_argument');
    if (active) { active.cancel(); active = null; }
    const meta = await discover(id);
    // the loopback listener first, so the registered redirect has its real port
    const state = b64url(randomBytes(24)), verifier = b64url(randomBytes(48)), challenge = b64url(createHash('sha256').update(verifier).digest());
    let server, timer, settle;
    const result = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const page = (title, text) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px -apple-system,system-ui,sans-serif;background:#141415;color:#F3EFE4;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h1 style="font-size:20px">${title}</h1><p style="color:#A8A69E">${text}</p></div>`); };
      if (u.searchParams.get('state') !== state) { page('Sign-in not accepted', 'Start again from Video Catter.'); return; }
      if (u.searchParams.get('error')) { page('Sign-in cancelled', 'You can close this tab.'); settle.reject(plainError(`${svc.name} sign-in was cancelled.`, 'cancelled')); return; }
      const code = u.searchParams.get('code'); if (!code) { page('Sign-in not accepted', 'Start again from Video Catter.'); return; }
      page('Signed in', 'You can close this tab and go back to Video Catter.'); settle.resolve(code);
    });
    await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
    const redirect = `http://127.0.0.1:${server.address().port}/callback`;
    const close = () => { clearTimeout(timer); try { server.close(); } catch { } };
    active = { cancel: () => { settle.reject(plainError('Sign-in stopped.', 'cancelled')); close(); } };
    timer = setTimeout(() => settle.reject(plainError(`${svc.name} sign-in timed out. Try again.`, 'timeout')), 5 * 60e3);
    try {
      let clientId = svc.clientId || null;
      if (!clientId) {
        if (!meta.as.registration_endpoint) throw plainError(`${svc.name} does not allow apps to sign in this way yet. Use an API key.`, 'no_signin');
        const reg = await getJson(meta.as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Video Catter', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) });
        say(`signin ${id}: register -> ${reg.status}`);
        clientId = reg.body?.client_id; if (!reg.ok || typeof clientId !== 'string') throw plainError(`${svc.name} did not accept Video Catter for sign-in. Use an API key instead.`, 'no_signin');
      }
      const scope = svc.scope || meta.as.scopes.filter(s => !/^(openid|profile|email)$/.test(s) || true).join(' ');
      const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirect, state, code_challenge: challenge, code_challenge_method: 'S256', resource: meta.resource, ...(scope ? { scope } : {}) });
      await openExternal(meta.as.authorization_endpoint + (meta.as.authorization_endpoint.includes('?') ? '&' : '?') + q);
      const code = await result;
      const tok = await getJson(meta.as.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: clientId, code_verifier: verifier, resource: meta.resource }).toString() });
      say(`signin ${id}: token -> ${tok.status}`);
      if (!tok.ok || typeof tok.body?.access_token !== 'string') throw plainError(`${svc.name} sign-in did not finish. Try again.`, 'token');
      await keep(id, { access: tok.body.access_token, refresh: tok.body.refresh_token || null, expires: Date.now() + (Number(tok.body.expires_in) || 3600) * 1000, clientId, token: meta.as.token_endpoint, resource: meta.resource });
      return true;
    } finally { close(); active = null; }
  }

  async function token(id) {
    const t = read(id); if (!t) throw plainError(`Sign in to ${services[id]?.name || id} in Settings > AI and tools first.`, 'no_key');
    if (Date.now() < t.expires - 60e3) return t.access;
    if (!t.refresh) { await forget(id); throw plainError(`Your ${services[id].name} sign-in has ended. Sign in again in Settings > AI and tools.`, 'bad_key'); }
    const r = await getJson(t.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: t.clientId, resource: t.resource }).toString() });
    say(`signin ${id}: refresh -> ${r.status}`);
    if (!r.ok || typeof r.body?.access_token !== 'string') { await forget(id); throw plainError(`Your ${services[id].name} sign-in has ended. Sign in again in Settings > AI and tools.`, 'bad_key'); }
    const next = { ...t, access: r.body.access_token, refresh: r.body.refresh_token || t.refresh, expires: Date.now() + (Number(r.body.expires_in) || 3600) * 1000 };
    await keep(id, next); return next.access;
  }

  // ---------- MCP over streamable HTTP ----------
  const sessions = new Map(); let rpcId = 1;
  async function post(id, message, { signal, session } = {}) {
    const url = httpsOnly(services[id].mcp, 'MCP'), bearer = await token(id);
    const r = await fetch(url, { method: 'POST', redirect: 'error', signal, headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', ...(session ? { 'mcp-session-id': session } : {}) }, body: JSON.stringify(message) });
    say(`mcp ${id}: ${message.method} -> ${r.status}`);
    if (r.status === 401) { await forget(id); throw plainError(`Your ${services[id].name} sign-in has ended. Sign in again in Settings > AI and tools.`, 'bad_key'); }
    if (r.status === 402) throw plainError(`Your ${services[id].name} plan is out of credits.`, 'no_credits');
    if (r.status === 404 && session) { sessions.delete(id); throw plainError('session', 'session'); }
    if (!r.ok && r.status !== 202) throw plainError(`${services[id].name} returned an error (HTTP ${r.status}).`, 'server');
    const sid = r.headers.get('mcp-session-id'); if (sid) sessions.set(id, sid);
    if (message.id === undefined) return null;
    const type = String(r.headers.get('content-type') || ''), text = await r.text();
    if (/event-stream/.test(type)) {
      // last JSON-RPC answer carrying our id among the "data:" lines
      let found = null;
      for (const block of text.split(/\r?\n\r?\n/)) { const data = block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n'); if (!data) continue; try { const m = JSON.parse(data); if (m && m.id === message.id) found = m; } catch { } }
      return found;
    }
    try { return JSON.parse(text); } catch { throw plainError(`${services[id].name} sent back an answer the app could not read.`, 'bad_reply'); }
  }
  async function connect(id, signal) {
    if (sessions.has(id)) return sessions.get(id);
    const init = await post(id, { jsonrpc: '2.0', id: rpcId++, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Video Catter', version: '0.19' } } }, { signal });
    if (!init?.result) throw plainError(`${services[id].name} did not start a session.`, 'bad_reply');
    const sid = sessions.get(id) || '';
    sessions.set(id, sid);
    await post(id, { jsonrpc: '2.0', method: 'notifications/initialized' }, { signal, session: sid || undefined }).catch(() => {});
    return sid;
  }
  async function rpc(id, method, params, { signal } = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const sid = await connect(id, signal);
      try {
        const r = await post(id, { jsonrpc: '2.0', id: rpcId++, method, params }, { signal, session: sid || undefined });
        if (r?.error) throw plainError(`${services[id].name}: ${String(r.error.message || 'request refused').slice(0, 160)}`, 'rejected');
        return r?.result;
      } catch (e) { if (e.code === 'session' && attempt === 0) continue; throw e; }
    }
  }
  let toolCache = {};
  async function tools(id, opts) { if (toolCache[id]) return toolCache[id]; const r = await rpc(id, 'tools/list', {}, opts); toolCache[id] = Array.isArray(r?.tools) ? r.tools : []; return toolCache[id]; }
  async function call(id, name, args, opts) {
    const r = await rpc(id, 'tools/call', { name, arguments: args }, opts);
    if (r?.isError) { const t = (r.content || []).map(c => c?.text || '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 200); throw plainError(`${services[id].name}: ${t || 'the request was refused.'}`, 'rejected'); }
    return r;
  }
  return { load, signIn, signOut: forget, signedIn, tools, call, cancel: () => active?.cancel(), resetTools: id => { delete toolCache[id]; } };
}
module.exports = { createSignIn };
