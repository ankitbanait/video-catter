'use strict';
// 0.19.1: the MCP answers in both forms of the protocol. Run: node tools/connector_protocol_test.cjs
const { createProtocol, KEY } = require('../src/connector/protocol.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
(async () => {
  const p = createProtocol({ name: 'video-catter', version: '1', instructions: 'x', listTools: async () => [{ name: 'list_projects', inputSchema: { type: 'object' } }], callTool: async () => ({ content: [{ type: 'text', text: 'hi' }] }) });
  const meta = { [KEY + 'protocolVersion']: '2026-07-28', [KEY + 'clientCapabilities']: {} };
  const modern = (await p.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: meta } })).response.result;
  ok(modern.tools.length === 1 && modern.resultType === 'complete', 'modern tools/list answers');
  ok(typeof modern.ttlMs === 'number' && modern.ttlMs >= 0, 'modern list has ttlMs (OpenCode 2.6 requires it)');
  ok(['public', 'private'].includes(modern.cacheScope), 'modern list has cacheScope');
  const init = (await p.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).response.result;
  ok(init.protocolVersion === '2025-06-18', 'legacy handshake');
  const legacy = (await p.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} })).response.result;
  ok(legacy.tools.length === 1 && !('ttlMs' in legacy) && !('cacheScope' in legacy), 'legacy list unchanged');
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
