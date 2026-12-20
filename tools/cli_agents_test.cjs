'use strict';
// 0.19.1: Codex and Gemini CLI as background assistants. Stand-in programs, no model, no account.
// Run: node tools/cli_agents_test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const CLI = require('../src/ai/cli-agents.cjs');
let failed = 0; const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed++; };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-')), entry = async () => ({ command: '/app/Video Catter', args: ['/app/bridge.cjs', '--connection', '/x/my "c".json'], env: { ELECTRON_RUN_AS_NODE: '1' } });
  // ---- Codex
  const codex = path.join(tmp, 'codex');
  fs.writeFileSync(codex, '#!/bin/sh\nif [ "$1" = login ]; then [ -n "$OUT" ] && echo "Not logged in" || echo "Logged in using ChatGPT"; exit 0; fi\nprintf "%s\\n" "$@" > args.txt\necho "key=$OPENAI_API_KEY" > env.txt\necho \'{"type":"item.started","item":{"type":"mcp_tool_call","server":"video-catter","tool":"save_plan"}}\'\n[ -n "$FAIL" ] && echo \'{"type":"turn.failed","error":{"message":"usage limit reached"}}\' && exit 1\necho \'{"type":"item.completed","item":{"type":"agent_message","text":"Done."}}\'\n', { mode: 0o755 });
  const cx = CLI.createCodex({ workDir: path.join(tmp, 'cx'), entry, find: async () => codex }), steps = [];
  process.env.OPENAI_API_KEY = 'sk-should-not-leak';
  const r = await cx.write('talk-abc123', 'Motels', { onStep: s => steps.push(s) });
  ok(r.text === 'Done.' && r.calls === 1 && steps[0].tools[0] === 'save_plan', 'Codex: the answer and its tool steps are read');
  const dir = path.join(tmp, 'cx', 'talk-abc123'), args = fs.readFileSync(path.join(dir, 'args.txt'), 'utf8').split('\n');
  ok(args.includes('--ignore-user-config') && args.includes('--ephemeral') && args[args.indexOf('-s') + 1] === 'read-only', 'Codex: own settings ignored, read-only sandbox');
  ok(args.includes('mcp_servers.video-catter.command="/app/Video Catter"') && args.some(a => a.startsWith('mcp_servers.video-catter.args=[') && a.includes('"/x/my \\"c\\".json"')), 'Codex: only Video Catter is connected, paths quoted safely');
  ok(fs.readFileSync(path.join(dir, 'env.txt'), 'utf8').trim() === 'key=', 'Codex: an API key in the environment is not passed on');
  delete process.env.OPENAI_API_KEY;
  await cx.run({ key: 'chat', prompt: 'hi', tools: false }); ok(!fs.readFileSync(path.join(tmp, 'cx', 'chat', 'args.txt'), 'utf8').includes('mcp_servers'), 'Codex: a chat answer gets no tools');
  ok(await cx.signedIn(), 'Codex: signed in is seen'); process.env.OUT = '1'; ok(!(await cx.signedIn()), 'Codex: signed out is seen'); delete process.env.OUT;
  process.env.FAIL = '1'; ok(await cx.write('talk-abc123', 'M').then(() => false, e => /limit is reached/.test(e.message)), 'Codex: a plan limit is said plainly'); delete process.env.FAIL;
  ok(await cx.run({ key: '../x', prompt: 'hi' }).then(() => false, () => true), 'Codex: a strange id is refused');
  // ---- Gemini CLI (a script; a "node" beside it runs it)
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin); const gem = path.join(bin, 'gemini');
  fs.writeFileSync(gem, 'const fs=require("fs");fs.writeFileSync("args.json",JSON.stringify({args:process.argv.slice(2),gca:process.env.GOOGLE_GENAI_USE_GCA,key:process.env.GEMINI_API_KEY||""}));if(process.env.NOAUTH){console.log(JSON.stringify({error:{message:"Please set an Auth method",code:41}}));process.exit(41)}console.log(JSON.stringify({response:"{\\"text\\":\\"Hi\\"}"}));');
  fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  const home = path.join(tmp, 'home'); fs.mkdirSync(path.join(home, '.gemini'), { recursive: true });
  const gm = CLI.createGemini({ workDir: path.join(tmp, 'gm'), entry, find: async () => gem, home });
  ok(!(await gm.signedIn()), 'Gemini: not signed in is seen'); fs.writeFileSync(path.join(home, '.gemini', 'oauth_creds.json'), '{}'); ok(await gm.signedIn(), 'Gemini: signed in is seen');
  process.env.GEMINI_API_KEY = 'should-not-leak';
  const g = await gm.write('talk-abc123', 'Motels'), gd = path.join(tmp, 'gm', 'talk-abc123'), ga = JSON.parse(fs.readFileSync(path.join(gd, 'args.json'), 'utf8')), gs = JSON.parse(fs.readFileSync(path.join(gd, '.gemini', 'settings.json'), 'utf8'));
  delete process.env.GEMINI_API_KEY;
  ok(g.text === '{"text":"Hi"}', 'Gemini: the answer is read');
  ok(ga.args[0] === '-p' && /^Make the Video Catter style film talk-abc123/.test(ga.args[1]) && ga.args.includes('--allowed-mcp-server-names') && ga.gca === 'true' && ga.key === '', 'Gemini: headless, Google sign-in, no API key passed on');
  ok(gs.mcpServers['video-catter'].command === '/app/Video Catter' && gs.mcpServers['video-catter'].trust === true && (fs.statSync(path.join(gd, '.gemini', 'settings.json')).mode & 0o777) === 0o600, 'Gemini: private settings connect only Video Catter');
  await gm.run({ key: 'chat', prompt: 'hi', tools: false }); ok(!JSON.parse(fs.readFileSync(path.join(tmp, 'gm', 'chat', '.gemini', 'settings.json'), 'utf8')).mcpServers, 'Gemini: a chat answer gets no tools');
  process.env.NOAUTH = '1'; ok(await gm.write('talk-abc123', 'M').then(() => false, e => e.code === 'signin'), 'Gemini: not signed in is reported as such'); delete process.env.NOAUTH;
  const none = CLI.createGemini({ workDir: tmp, entry, find: async () => null, home });
  ok(!(await none.available()) && await none.write('talk-abc123', 'M').then(() => false, e => e.code === 'missing'), 'Gemini: not installed is reported');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
