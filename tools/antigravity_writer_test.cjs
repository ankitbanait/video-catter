'use strict';
// 0.19.1: Antigravity writes a style film's storyboard through its local agent API. A stand-in API, no model.
// Run: node tools/antigravity_writer_test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const AG = require('../src/ai/antigravity-writer.cjs');
let failed = 0; const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed++; };
(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-')), d = path.join(home, '.gemini/antigravity/daemon'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'hub_1.json'), JSON.stringify({ pid: 999999, httpPort: 1111, csrfToken: 'old' }));
  fs.writeFileSync(path.join(d, 'hub_2.json'), JSON.stringify({ pid: process.pid, httpPort: 2222, csrfToken: 'live' }));
  const hub = await AG.findHub(home); ok(hub?.port === 2222 && hub.token === 'live', 'it uses the Antigravity that is running');
  const calls = []; let polls = 0;
  const fetch = async (url, o) => { const body = JSON.parse(o.body), m = url.split('/').pop(); calls.push({ url, m, body, token: o.headers['x-antigravity-csrf-token'] });
    const j = m === 'CreateConversation' ? { conversation: { id: 'c1' } } : m === 'GetConversation' ? { state: { runState: ++polls < 3 ? 'RUN_STATE_RUNNING' : 'RUN_STATE_IDLE' } } : {};
    return { ok: true, json: async () => j }; };
  const w = AG.createAntigravityWriter({ find: () => AG.findHub(home), fetch, every: 5, settle: 40 });
  const r = await w.write('talk-abc123', 'Motels');
  ok(r.conversation === 'c1', 'it waits until the conversation is done');
  const made = calls.find(c => c.m === 'CreateConversation');
  ok(made.url.startsWith('http://127.0.0.1:2222/'), 'only this Mac is called');
  ok(made.token === 'live', 'with the token of the running app');
  ok(/Do not run shell commands, download files, or create or change projects/.test(made.body?.prompt?.[0]?.text ?? JSON.parse(made.o?.body || '{}').prompt?.[0]?.text ?? ''), 'a storyboard job says what is off limits');
  ok(made.body.model === 'pro' && /^Make the Video Catter style film talk-abc123 \(Motels\)/.test(made.body.prompt[0].text), 'Gemini Pro gets the same line the page offers');
  ok(await w.available(), 'available while Antigravity runs');
  { // idle while helper chats draw pictures: not done until the plan is saved
    let n = 0, saved = false; const f2 = async (url, o) => { const m = url.split('/').pop(); const j = m === 'CreateConversation' ? { conversation: { id: 'c2' } } : m === 'GetConversation' ? { state: { runState: ++n === 3 ? 'RUN_STATE_RUNNING' : 'RUN_STATE_IDLE' } } : {}; if (n === 6) saved = true; return { ok: true, json: async () => j }; };
    const w2 = AG.createAntigravityWriter({ find: () => AG.findHub(home), fetch: f2, every: 5, settle: 60000 });
    await w2.write('talk-abc123', 'M', { saved: () => saved }); ok(n >= 6, 'a short idle while it waits for helpers does not end the run'); }
  const gone = AG.createAntigravityWriter({ find: async () => null, fetch });
  ok(!(await gone.available()) && await gone.write('talk-abc123').then(() => false, e => /Open Antigravity/.test(e.message)), 'without Antigravity it says so');
  const bad = AG.createAntigravityWriter({ find: () => AG.findHub(home), fetch: async () => ({ ok: false, status: 403, json: async () => ({ message: 'invalid csrf' }) }) });
  ok(await bad.write('talk-abc123').then(() => false, e => /invalid csrf/.test(e.message)), 'an Antigravity error is reported');
  ok(await w.write('../x').then(() => false, () => true), 'a strange film id is refused');
  { // a plain answer comes back as a file in the app's private folder, then the file is removed
    const answers = path.join(home, 'answers'); let asked = '';
    const f3 = async (url, o) => { const m = url.split('/').pop(), b = JSON.parse(o.body); if (m === 'CreateConversation') { asked = b.prompt[0].text; const file = /to this file: (\S+)/.exec(asked)[1]; setTimeout(() => fs.writeFileSync(file, '{"frames":[1,2]}'), 20); return { ok: true, json: async () => ({ conversation: { id: 'c3' } }) }; } return { ok: true, json: async () => ({ state: { runState: 'RUN_STATE_IDLE' } }) }; };
    const w3 = AG.createAntigravityWriter({ find: () => AG.findHub(home), fetch: f3, every: 5, settle: 60000, answersDir: answers });
    const r3 = await w3.ask({ key: 'podcast', prompt: 'P'.repeat(50000) });
    ok(JSON.parse(r3.text).frames.length === 2 && !fs.existsSync(path.join(answers, 'podcast', 'answer.json')), 'an answer is read from its file, then the file is removed');
    ok(asked.length > 50000 && asked.includes(path.join(answers, 'podcast', 'answer.json')), 'a long prompt is sent whole, with the answer file named');
    ok(!/Use only the Video Catter tools/.test(asked), 'a question keeps its own limits, so its answer file can be written');
    ok(await w3.ask({ key: '../x', prompt: 'p' }).then(() => false, () => true), 'a strange answer key is refused');
  }
  { // a refused conversation (usage limit) never runs: it fails at once, and new requests are held for a while
    let t = 1000, created = 0; const f4 = async (url, o) => { const m = url.split('/').pop(); if (m === 'CreateConversation') { created++; return { ok: true, json: async () => ({ conversation: { id: 'c4' } }) }; } return { ok: true, json: async () => ({ state: { runState: 'RUN_STATE_IDLE' } }) }; };
    const w4 = AG.createAntigravityWriter({ find: () => AG.findHub(home), fetch: f4, every: 5, settle: 60000, quick: 30, pause: 500, now: () => t });
    const t0 = Date.now(), e1 = await w4.write('scene-abc1').then(() => null, e => e);
    ok(e1 && e1.limit && /usage limit/.test(e1.message) && Date.now() - t0 < 2000, 'a conversation that never runs fails at once with the usage limit named');
    const e2 = await w4.write('scene-abc2').then(() => null, e => e);
    ok(e2 && e2.limit && created === 1, 'the next request is held, nothing is sent');
    t += 600;
    const e3 = await w4.write('scene-abc3').then(() => null, e => e);
    ok(e3 && created === 2, 'after the pause requests are sent again'); }
  { // the answer file is named at the top and the end, with the tool to use
    const answers = path.join(home, 'answers5'); let asked = '', p5 = 0, tier5 = null;
    const f5 = async (url, o) => { const m = url.split('/').pop(), b = JSON.parse(o.body); if (m === 'CreateConversation') { asked = b.prompt[0].text; tier5 = b.model; const file = /to this exact path: (\S+)/.exec(asked)[1]; setTimeout(() => fs.writeFileSync(file, '<style></style><div id="root"></div><script>x</script>'), 20); return { ok: true, json: async () => ({ conversation: { id: 'c5' } }) }; } p5++; return { ok: true, json: async () => ({ state: { runState: p5 < 3 ? 'RUN_STATE_RUNNING' : 'RUN_STATE_IDLE' } }) }; };
    const w5 = AG.createAntigravityWriter({ find: () => AG.findHub(home), fetch: f5, every: 5, settle: 60000, answersDir: answers });
    const r5 = await w5.ask({ key: 'scene-abc5', prompt: 'Return only the scene, nothing before or after it.', raw: true, model: 'flash' });
    ok(tier5 === 'flash', 'the tier set for the task reaches Antigravity');
    ok(/^Deliver your answer as a file, not in the chat\. Save the scene with your write_file tool/.test(asked) && /Do not paste the answer in the chat/.test(asked) && /call write_file once/.test(asked), 'the prompt says at the top and the end that the answer goes in a file with write_file');
    ok(/<\/script>$/.test(r5.text), 'a scene saved to its file is read back'); }
  fs.rmSync(home, { recursive: true, force: true });
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
