'use strict';
// 0.19.1: OpenCode writes a style film's storyboard. Uses a stand-in program, no model. Run: node tools/opencode_writer_test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const OC = require('../src/ai/opencode-writer.cjs');
let failed = 0; const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed++; };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocw-')), fake = path.join(tmp, 'opencode');
  fs.writeFileSync(fake, '#!/bin/sh\nprintf "%s\\n" "$@" > args.txt\necho \'{"type":"tool_use","part":{"tool":"execute","state":{"status":"completed"}}}\'\n[ -n "$FAIL" ] && echo \'{"type":"error","error":{"data":{"message":"model busy"}}}\'\nexit 0\n', { mode: 0o755 });
  const entry = async () => ({ command: '/app/Video Catter', args: ['/app/bridge.cjs', '--connection', '/x/connector.json'], env: { ELECTRON_RUN_AS_NODE: '1' } });
  const w = OC.createOpenCodeWriter({ workDir: tmp, entry, findCli: async () => fake });
  const r = await w.write('talk-abc123', 'Motels <b>v1</b>');
  ok(r.calls === 1, 'the run finishes and counts tool calls');
  const dir = path.join(tmp, 'talk-abc123'), cfg = JSON.parse(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8')), args = fs.readFileSync(path.join(dir, 'args.txt'), 'utf8').split('\n');
  ok(cfg.mcp.servers['video-catter'].command[0] === '/app/Video Catter' && cfg.mcp.servers['video-catter'].command[1] === '/app/bridge.cjs', 'its private settings point at this app');
  ok(cfg.permission['video-catter_*'] === 'allow', 'Video Catter tools are allowed');
  ok(['bash', 'edit', 'read', 'webfetch', 'external_directory'].every(k => cfg.permission[k] === 'deny'), 'shell, files and web are denied');
  ok(args.includes('opencode/deepseek-v4.1-flash-free') && args.includes('--standalone'), 'it uses DeepSeek 4.1 Flash');
  ok(args.some(a => a.startsWith('Make the Video Catter style film talk-abc123 (Motels bv1b)')), 'it asks for the same line the page offers, name cleaned');
  ok((fs.statSync(path.join(dir, 'opencode.json')).mode & 0o777) === 0o600, 'its settings are private');
  process.env.FAIL = '1'; let e = null; try { await w.write('talk-abc123'); } catch (x) { e = x; } delete process.env.FAIL;
  ok(/model busy/.test(e?.message || ''), 'an OpenCode error is reported');
  ok(await w.write('../x').then(() => false, () => true), 'a strange film id is refused');
  const none = OC.createOpenCodeWriter({ workDir: tmp, entry, findCli: async () => null });
  ok(await none.write('talk-abc123').then(() => false, x => /not found/.test(x.message)), 'without OpenCode it says so');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
