'use strict';
// Round 4, Phase I: the Google (Gemini) adapter for "Draft with AI", against a stand-in for the Gemini API that
// records every request. Runs the real drafting loop (draft.cjs). No key and no network are used.
// Run: node tools/gemini_test.cjs
const gemini = require('../src/ai/gemini.cjs'), draft = require('../src/ai/draft.cjs');
let failed = 0; const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) failed++; };
const KEY = 'AIzaTEST-not-a-real-key-000000000000';

function mock(handler) {
  const calls = [];
  const fetch = async (url, init) => { const body = init.body ? JSON.parse(init.body) : null; calls.push({ url, method: init.method, headers: init.headers, body }); const [status, json] = await handler(url, body, calls.length); return { ok: status < 300, status, text: async () => JSON.stringify(json) }; };
  return { fetch, calls };
}

(async () => {
  // 1. Model list: paging, only text models that take generateContent, key in a header and never in the address
  {
    const m = mock(url => /pageToken=p2/.test(url)
      ? [200, { models: [{ name: 'models/gemini-text-b', displayName: 'Text B', supportedGenerationMethods: ['generateContent', 'countTokens'] }, { name: 'models/text-embedding-x', supportedGenerationMethods: ['embedContent'] }] }]
      : [200, { models: [{ name: 'models/gemini-text-a', displayName: 'Text A', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-x-image', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-x-tts', supportedGenerationMethods: ['generateContent'] }], nextPageToken: 'p2' }]);
    const list = await gemini.create({ apiKey: KEY, model: '', fetch: m.fetch }).models();
    ok(JSON.stringify(list.map(x => x.id)) === '["gemini-text-a","gemini-text-b"]', 'models: both pages read; image, speech and embedding models left out');
    ok(m.calls.every(c => c.headers['x-goog-api-key'] === KEY && !c.url.includes(KEY)), 'models: key sent as x-goog-api-key, never in the address');
    ok(m.calls[0].url === 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', 'models: GET /v1beta/models');
  }

  // 2. A full drafting session: function calls with ids, a thought signature kept, results and a frame sent back
  {
    const m = mock((url, body, n) => {
      if (n === 1) return [200, { candidates: [{ content: { role: 'model', parts: [{ text: 'Looking first.', thought: true }, { functionCall: { id: 'fc-1', name: 'get_project', args: {} }, thoughtSignature: 'SIG-1' }, { functionCall: { id: 'fc-2', name: 'get_frame', args: { time: 2 } } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 } }];
      if (n === 2) return [200, { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'add_title', args: { preset: 't-clean', text: 'Hello', start: 0, end: 2 } } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 10 } }];
      return [200, { candidates: [{ content: { role: 'model', parts: [{ text: 'Added a title.' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 250, candidatesTokenCount: 5 } }];
    });
    const executed = [];
    const execute = async (name, args) => { executed.push([name, args]); if (name === 'get_frame') return { text: 'frame', image: { mimeType: 'image/jpeg', data: 'QUJD' } }; return { data: { ok: true } }; };
    const r = await draft.run({ adapter: gemini.create({ apiKey: KEY, model: 'gemini-text-a', fetch: m.fetch }), execute, projectId: 'p1', prompt: 'Make a short intro', summary: { clips: [] }, transcript: { lines: [] }, allowFrames: true });
    const [first, second, third] = m.calls.map(c => c.body);
    ok(m.calls[0].url === 'https://generativelanguage.googleapis.com/v1beta/models/gemini-text-a:generateContent' && m.calls[0].method === 'POST', 'turn: POST /v1beta/models/{model}:generateContent');
    ok(first.systemInstruction.parts[0].text === draft.SYSTEM && first.contents[0].role === 'user', 'turn: system instruction and the opening message');
    const decl = first.tools[0].functionDeclarations;
    ok(decl.some(d => d.name === 'add_title' && d.parametersJsonSchema && d.parametersJsonSchema.type === 'object') && decl.some(d => d.name === 'get_frame'), 'turn: tools as functionDeclarations with parametersJsonSchema');
    ok(JSON.stringify(second.contents[1]) === JSON.stringify(first && { role: 'model', parts: [{ text: 'Looking first.', thought: true }, { functionCall: { id: 'fc-1', name: 'get_project', args: {} }, thoughtSignature: 'SIG-1' }, { functionCall: { id: 'fc-2', name: 'get_frame', args: { time: 2 } } }] }), 'turn 2: the model reply is sent back unchanged (thought and signature kept)');
    const back = second.contents[2];
    ok(back.role === 'user' && back.parts[0].functionResponse.id === 'fc-1' && back.parts[0].functionResponse.name === 'get_project' && back.parts[0].functionResponse.response.result, 'turn 2: functionResponse carries the call id, name and result');
    ok(back.parts.some(p => p.inlineData && p.inlineData.mimeType === 'image/jpeg' && p.inlineData.data === 'QUJD'), 'turn 2: the frame goes back as inlineData');
    ok(!('id' in third.contents[4].parts[0].functionResponse), 'turn 3: a call that had no id gets a response without one');
    ok(executed.map(e => e[0]).join() === 'get_project,get_frame,add_title' && executed[0][1].project_id === 'p1', 'draft loop: three tools run on the draft project');
    ok(r.stopped === 'done' && r.summary === 'Added a title.' && r.edits === 1, 'draft loop: finishes with the model\'s summary and one edit');
    ok(r.usage.input === 550 && r.usage.output === 40, 'usage: prompt, answer and thinking tokens counted');
  }

  // 3. Stops and errors in plain words, never with the key
  const once = async (status, json) => { const m = mock(() => [status, json]); try { const c = gemini.create({ apiKey: KEY, model: 'gemini-text-a', fetch: m.fetch, maxRetries: 0 }).start({ system: 's', tools: [], prompt: 'p' }); return await c.next(null); } catch (e) { return e; } };
  ok((await once(200, { promptFeedback: { blockReason: 'SAFETY' } })).stop === 'refused', 'blocked prompt: stop = refused');
  ok((await once(200, { candidates: [{ content: { parts: [{ functionCall: { name: 'add_title', args: {} } }] }, finishReason: 'MAX_TOKENS' }] })).calls.length === 0, 'cut off reply: half-written calls are not acted on');
  ok((await once(200, { candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] })).stop === 'refused', 'safety stop: refused');
  const bad = await once(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } });
  ok(/did not accept this API key/.test(bad.plain) && !String(bad.plain + bad.message).includes(KEY), 'wrong key: plain message, key not shown');
  ok(/quota/.test((await once(429, { error: { code: 429, message: 'You exceeded your current quota', status: 'RESOURCE_EXHAUSTED' } })).plain), 'quota: says so');
  ok(/does not know that model/.test((await once(404, { error: { code: 404, message: 'models/x is not found', status: 'NOT_FOUND' } })).plain), 'unknown model: says to pick from the list');
  ok(/having problems/.test((await once(503, { error: { code: 503, status: 'UNAVAILABLE' } })).plain), 'server error: try again later');
  {
    let n = 0; const m = mock(() => (++n < 3 ? [503, {}] : [200, { candidates: [{ content: { parts: [{ text: 'fine' }] }, finishReason: 'STOP' }] }]));
    const t0 = Date.now(); const r = await gemini.create({ apiKey: KEY, model: 'm', fetch: m.fetch }).start({ system: 's', tools: [], prompt: 'p' }).next(null);
    ok(r.text === 'fine' && n === 3, 'retries a busy server twice (' + (Date.now() - t0) + ' ms)');
  }
  {
    const ac = new AbortController(); const fetch = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(Error('aborted'), { name: 'AbortError' }))));
    const p = gemini.create({ apiKey: KEY, model: 'm', fetch }).start({ system: 's', tools: [], prompt: 'p', signal: ac.signal }).next(null).catch(e => e); ac.abort();
    ok((await p).plain === 'Stopped.', 'Stop button: the request is cancelled');
  }
  {
    const fetch = async () => { throw Object.assign(Error('getaddrinfo ENOTFOUND'), { cause: { code: 'ENOTFOUND' } }); };
    const e = await gemini.create({ apiKey: KEY, model: 'm', fetch, maxRetries: 0 }).models().catch(x => x);
    ok(/could not be reached/.test(e.plain), 'offline: says to check the connection');
  }
  console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
