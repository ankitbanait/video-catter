'use strict';
// 0.21: each kind of work gets its own model and effort for each assistant (src/ai/routing.cjs). Stand-ins, no model.
// Run: node tools/routing_test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { route, ROUTES, TASKS, EFFORTS } = require('../src/ai/routing.cjs'), { createAssistants } = require('../src/ai/assistants.cjs'), { codexArgs } = require('../src/ai/cli-agents.cjs');
let failed = 0; const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed++; };
(async () => {
  // the table
  for (const [agent, tasks] of Object.entries(ROUTES)) ok(TASKS.every(t => Object.hasOwn(tasks, t)), agent + ' has a setting for every task');
  ok(Object.values(ROUTES).every(t => Object.values(t).every(r => !r || !r.effort || EFFORTS.includes(r.effort))), 'every effort is a documented level');
  ok(Object.values(ROUTES.antigravity).every(r => ['flash_lite', 'flash', 'pro'].includes(r.model)), 'Antigravity uses only its documented tiers');
  ok(Object.values(ROUTES.codex).every(r => !r || !r.model), 'Codex keeps the model the person\'s plan gives');
  ok(route('claude', 'chat').model === 'haiku' && route('claude', 'chat').effort === 'low', 'a chat answer uses a quick model with little thinking');
  ok(route('claude', 'scene').model === 'sonnet', 'a scene uses Sonnet, not the slow default');
  ok(route('claude', 'storyboard').task === 'storyboard' && !route('claude', 'storyboard').model, 'Claude Code has no storyboard setting');
  ok(!route('codex', 'nonsense').task && !route('codex', 'nonsense').effort, 'an unknown task gets the assistant\'s own default');

  // the engine passes the setting to the assistant that does the work
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'route-')), seen = [];
  const agent = (name, extra = {}) => ({ name, available: async () => true, write: async (k, n, o) => (seen.push([name, 'write', o]), {}), ask: async o => (seen.push([name, 'ask', o]), { text: 'x' }), stop: () => false, ...extra });
  const agents = { claude: agent('Claude Code'), codex: agent('Codex'), antigravity: agent('Antigravity'), opencode: agent('OpenCode', { defaultModel: 'opencode/a-free', models: async () => ['opencode/a-free', 'opencode/b-free'] }) };
  const A = createAssistants({ file: path.join(tmp, 'a.json'), agents, connectorOn: () => true });
  await A.choose('claude');
  await A.ask({ key: 'chat', prompt: 'hi' }); ok(seen.at(-1)[2].model === 'haiku' && seen.at(-1)[2].effort === 'low', 'chat goes to Haiku at low effort by default');
  await A.ask({ key: 'scene-abcd', prompt: 'p', raw: true, task: 'scene' }); ok(seen.at(-1)[2].model === 'sonnet' && !seen.at(-1)[2].effort && seen.at(-1)[2].raw === true, 'a scene goes to Sonnet');
  await A.choose('codex');
  await A.ask({ key: 'chat', prompt: 'hi', task: 'chat' }); ok(seen.at(-1)[2].effort === 'low' && !seen.at(-1)[2].model, 'Codex answers a chat at low effort');
  await A.write('job-1', 'Film'); ok(seen.at(-1)[1] === 'write' && seen.at(-1)[2].effort === 'medium', 'Codex writes a storyboard at medium effort');
  await A.choose('antigravity');
  await A.ask({ key: 'sticker-1', prompt: 'p', task: 'sticker' }); ok(seen.at(-1)[2].model === 'flash', 'Antigravity makes a sticker on Flash');
  await A.ask({ key: 'scene-abcd', prompt: 'p', task: 'scene' }); ok(seen.at(-1)[2].model === 'pro', 'Antigravity draws a scene on Pro');
  await A.choose('opencode'); await A.setModel('opencode', 'opencode/b-free');
  await A.ask({ key: 'chat', prompt: 'hi' }); await A.ask({ key: 'scene-abcd', prompt: 'p', task: 'scene' });
  ok(seen.slice(-2).every(s => s[2].model === 'opencode/b-free' && !s[2].effort), 'OpenCode keeps the model the person picked for every task');

  // Codex: the effort reaches the command line as a config override, and nothing else is added
  const a = codexArgs({ dir: '/tmp/x', entry: null, prompt: 'p', effort: 'low' }), i = a.indexOf('model_reasoning_effort="low"');
  ok(i > 0 && a[i - 1] === '-c' && a.at(-1) === 'p', 'Codex gets -c model_reasoning_effort="low"');
  ok(!codexArgs({ dir: '/tmp/x', entry: null, prompt: 'p', effort: 'max; rm' }).some(x => /reasoning/.test(x)), 'an unknown effort is not passed to Codex');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
