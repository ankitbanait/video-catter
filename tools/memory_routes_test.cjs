'use strict';
// node tools/memory_routes_test.cjs: Chat with AI and Re-edit (with the person's own key) both send the editing memory to the AI
const assert = require('node:assert');
const { createChat } = require('../src/ai/chat.cjs'), { createReEdit } = require('../src/ai/reedit.cjs');
const MEM = 'What this person likes:\n- Natural colour';
const adapter = seen => () => ({ service: { company: 'Test AI' }, model: 'm1', client: { start(o) { seen.start = o; return { async next() { return { text: 'ok', calls: [{ id: 'f', name: 'finish', args: { summary: 'done' } }], stop: 'done' }; } }; } } });
(async () => {
  const a = {}; await createChat({ aiAdapter: adapter(a), memory: () => MEM }).reply({ history: [{ role: 'you', text: 'make a reel' }], plan: {} }).catch(() => {});
  assert.ok(/Natural colour/.test(a.start.tail + a.start.prompt) && /<plan_so_far>/.test(a.start.tail), 'chat sends the memory');
  const b = {}; await createChat({ aiAdapter: adapter(b) }).reply({ history: [{ role: 'you', text: 'hi' }], plan: {} }).catch(() => {});
  assert.ok(!/Natural colour/.test(b.start.tail), 'no memory, no section');
  const c = {}; await createReEdit({ aiAdapter: adapter(c), execute: async () => ({ data: { clips: [] } }), catalog: require('../src/connector/tools.cjs'), memory: () => MEM }).run({ projectId: 'p1', comments: [{ id: 'c1', t: 1, text: 'brighter' }], duration: 10 }).catch(() => {});
  assert.ok(/Natural colour[\s\S]*<open_comments>/.test(c.start.prompt), 're-edit sends the memory, before the comments');
  console.log('memory reaches chat and re-edit: ok');
})().catch(e => { console.error(e); process.exit(1); });
