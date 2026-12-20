'use strict';
// 0.19.1: the assistant engine (which assistant, which model, who is ready) and the chat answer. Stand-ins, no model.
// Run: node tools/assistants_test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createAssistants, pretty } = require('../src/ai/assistants.cjs'), CHAT = require('../src/ai/assistant-chat.cjs'), OC = require('../src/ai/opencode-writer.cjs');
let failed = 0; const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed++; };
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asst-')), file = path.join(tmp, 'assistant.json'), log = [];
  let agOpen = false, on = true;
  const agents = {
    opencode: { name: 'OpenCode', defaultModel: 'opencode/deepseek-v4.1-flash-free', available: async () => true, models: async () => ['opencode/deepseek-v4.1-flash-free', 'opencode/big-pickle'], write: async (k, n, o) => { log.push(['oc', k, o.model, o.prompt]); return { calls: 3 }; }, ask: async o => ({ text: 'Here you go: {"text":"Hello","choices":["Yes","No"],"update_plan":{"nope":1}}' }), stop: () => false },
    antigravity: { name: 'Antigravity', modelLabel: 'Gemini Pro', available: async () => true, blocked: async () => agOpen ? null : 'Open Antigravity and keep it open while it works.', write: async k => { log.push(['ag', k]); return {}; }, stop: () => false },
    codex: { name: 'Codex', available: async () => false, write: async () => ({}), stop: () => false }
  };
  const A = createAssistants({ file, agents, connectorOn: () => on });
  let st = await A.state();
  ok(st.agent === 'opencode' && st.autoApprove === false, 'OpenCode is used first; storyboards are not approved automatically');
  ok(st.agents.find(a => a.id === 'antigravity').state === 'blocked' && /keep it open/.test(st.agents.find(a => a.id === 'antigravity').hint), 'Antigravity says it must be open');
  ok(st.agents.find(a => a.id === 'codex').state === 'missing', 'an assistant that is not installed says so');
  ok(st.agents[0].modelLabel === 'DeepSeek 4.1 Flash' && pretty('x/big-pickle') === 'Big Pickle', 'model names read well');
  ok((await A.ready()).map(a => a.id).join() === 'opencode', 'only ready assistants are offered');
  agOpen = true; await A.choose('antigravity'); st = await A.state();
  ok(st.agent === 'antigravity' && (await A.ready()).map(a => a.id).join() === 'antigravity,opencode', 'the chosen one comes first');
  ok(JSON.parse(fs.readFileSync(file, 'utf8')).agent === 'antigravity' && (fs.statSync(file).mode & 0o777) === 0o600, 'the choice is kept in a private file');
  await A.write('talk-1', 'Film'); ok(log.at(-1)[0] === 'ag', 'the chosen assistant writes');
  await A.write('talk-1', 'Film', 'OpenCode', 'fix it'); ok(log.at(-1)[0] === 'oc' && log.at(-1)[3] === 'fix it', 'a named assistant and a revise request are passed on');
  await A.setModel('opencode', 'opencode/big-pickle'); await A.write('talk-1', 'Film', 'opencode'); ok(log.at(-1)[2] === 'opencode/big-pickle', 'the chosen model is used');
  ok(await A.setModel('opencode', 'evil/model').then(() => false, () => true) && await A.choose('nope').then(() => false, () => true), 'unknown models and assistants are refused');
  const r = await CHAT.reply(A, { history: [{ role: 'user', text: 'Plan a reel' }] });
  ok(r.text === 'Hello' && r.choices.length === 2 && !('nope' in r.patch) && r.service === 'OpenCode', 'chat falls to an assistant that can chat, and its JSON answer is read');
  on = false; ok(!(await A.ready()).length && (await A.ready({ chat: true })).length === 1, 'storyboards need the connector on; chat does not');
  ok(await A.write('talk-1', 'Film').then(() => false, e => /Settings/.test(e.message)), 'with nothing ready it points to Settings');
  ok(CHAT.firstJson('x {"a":"}{"} y').a === '}{' && CHAT.firstJson('none') === null, 'JSON is found inside prose');
  ok(await CHAT.reply(A, { history: [] }).then(() => false, () => true), 'an empty chat is refused');
  const s0 = OC.settings(null); ok(Object.keys(s0.mcp.servers).length === 0 && s0.permission['*'] === 'deny', 'a chat answer gets no tools at all');
  ok(OC.toolsIn({ tool: 'execute', state: { input: { code: 'await tools["video-catter"].save_plan({}); tools["video-catter"].get_style({})' } } }).join() === 'save_plan,get_style' && OC.toolsIn({ tool: 'video-catter_get_style_job' })[0] === 'get_style_job', 'tool names are read from OpenCode steps');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
