'use strict';
// Tests src/ai/media-providers.cjs with a fake fetch: no network, no keys. Run: node tools/media_providers_test.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { createProviders, PROVIDERS, CAPABILITIES } = require(path.join(__dirname, '..', 'src', 'ai', 'media-providers.cjs'));

const KEYS = { elevenlabs: 'sk_el_FAKEKEY_1234567890abcd', 'higgsfield.keyId': 'hfid_FAKE_11112222', 'higgsfield.secret': 'hfsecret_FAKE_33334444', magnific: 'FPSX_fake_magnific_key_9999' };
const SECRETS = Object.values(KEYS);

function fakeKeyStore(initial = KEYS) {
  const m = new Map(Object.entries(initial));
  return { get: n => m.get(n) ?? null, set: (n, v) => { m.set(n, v); }, remove: n => { m.delete(n); }, map: m };
}
function reply(status, body, type) {
  const isBuf = Buffer.isBuffer(body), text = isBuf ? '' : typeof body === 'string' ? body : JSON.stringify(body ?? {});
  const ct = type || (isBuf ? 'audio/mpeg' : 'application/json');
  return { status, ok: status >= 200 && status < 300, headers: { get: k => k.toLowerCase() === 'content-type' ? ct : null }, text: async () => text, arrayBuffer: async () => { const b = isBuf ? body : Buffer.from(text); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } };
}
// routes: array of [matcher(url, init) -> bool, responder(url, init) -> reply | Promise]; each used in order, once unless `many`.
function setup({ routes = [], keys, now } = {}) {
  const requests = [], logs = [], downloads = [], sleeps = [];
  let clock = 0;
  const fetch = async (url, init = {}) => {
    requests.push({ url, method: init.method || 'GET', headers: { ...(init.headers || {}) }, body: init.body });
    const i = routes.findIndex(r => r[0](url, init));
    if (i < 0) throw Error('unexpected request ' + (init.method || 'GET') + ' ' + url);
    const r = routes[i]; if (!r[2]) routes.splice(i, 1);
    return r[1](url, init);
  };
  const keyStore = fakeKeyStore(keys);
  const p = createProviders({
    keyStore, fetch, log: l => logs.push(l),
    download: async (url, file) => { downloads.push({ url, file }); },
    timing: { sleep: async (ms, signal) => { sleeps.push(ms); clock += ms; if (signal?.aborted) { const e = Error('Stopped.'); e.code = 'aborted'; e.name = 'AbortError'; e.plain = 'Stopped.'; throw e; } }, now: now || (() => clock), random: () => 0 }
  });
  return { p, requests, logs, downloads, sleeps, keyStore };
}
const is = (method, re) => (url, init) => (init.method || 'GET') === method && re.test(url);
const json = r => JSON.parse(r.body);
async function rejects(promise, check) {
  try { await promise; } catch (e) { if (typeof check === 'string') assert.equal(e.message, check); else if (check instanceof RegExp) assert.match(e.message, check); else if (check) check(e); return e; }
  assert.fail('expected a rejection');
}
const allLogs = [], allErrors = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---------- metadata ----------
test('PROVIDERS metadata', async () => {
  assert.deepEqual(PROVIDERS.map(p => p.id), ['elevenlabs', 'higgsfield', 'magnific', 'heygen']);
  for (const p of PROVIDERS) { assert.ok(p.name && p.fields.length && p.capabilities.length && p.host.startsWith('https://')); for (const c of p.capabilities) assert.ok(CAPABILITIES.includes(c)); }
  assert.deepEqual(PROVIDERS[1].fields.map(f => f.key), ['higgsfield.keyId', 'higgsfield.secret']);
  assert.ok(!JSON.stringify(PROVIDERS).match(/sk_|FAKE/));
});
test('which() orders connected providers', async () => {
  let { p } = setup();
  assert.deepEqual(await p.which('image'), ['higgsfield', 'magnific']);
  assert.deepEqual(await p.which('video'), ['higgsfield']);
  assert.deepEqual(await p.which('sound'), ['elevenlabs', 'magnific']);
  assert.deepEqual(await p.which('music'), ['elevenlabs', 'magnific']);
  assert.deepEqual(await p.which('voice'), ['elevenlabs']);
  assert.deepEqual(await p.which('upscale'), ['magnific']);
  ({ p } = setup({ keys: { magnific: KEYS.magnific, 'higgsfield.keyId': 'only_the_id_here' } }));
  assert.deepEqual(await p.which('image'), ['magnific']); // higgsfield needs both values
  assert.deepEqual(await p.which('sound'), ['magnific']);
  await rejects(p.which('teleport'), 'Unknown kind of work.');
});
test('connect, status, disconnect', async () => {
  const { p, keyStore } = setup({ keys: {} });
  await rejects(p.connect('higgsfield', { 'higgsfield.keyId': 'abcdefgh123' }), /Higgsfield key secret/);
  await rejects(p.connect('elevenlabs', { elevenlabs: 'has space inside' }), /your ElevenLabs API key/);
  await p.connect('higgsfield', { 'higgsfield.keyId': ' abcdefgh1234 ', 'higgsfield.secret': 'secretvalue5678' });
  assert.equal(keyStore.map.get('higgsfield.keyId'), 'abcdefgh1234');
  const s = await p.status();
  assert.deepEqual(s.higgsfield, { connected: true, hints: { 'higgsfield.keyId': '1234', 'higgsfield.secret': '5678' } });
  assert.equal(s.elevenlabs.connected, false);
  await p.disconnect('higgsfield');
  assert.equal(keyStore.map.size, 0);
});
test('missing key: plain message, no request', async () => {
  const { p, requests } = setup({ keys: {} });
  await rejects(p.elevenlabs.soundEffect({ text: 'door' }), 'Add your ElevenLabs key in Settings > AI and tools first.');
  await rejects(p.higgsfield.image({ prompt: 'cat' }), 'Add your Higgsfield key in Settings > AI and tools first.');
  assert.equal(requests.length, 0);
});

// ---------- ElevenLabs ----------
test('elevenlabs check', async () => {
  let t = setup({ routes: [[is('GET', /\/v1\/user$/), () => reply(200, { subscription: { tier: 'free' } })]] });
  assert.deepEqual(await t.p.elevenlabs.check(), { ok: true, plan: 'free', freePlan: true });
  assert.equal(t.requests[0].url, 'https://api.elevenlabs.io/v1/user');
  assert.equal(t.requests[0].headers['xi-api-key'], KEYS.elevenlabs);
  assert.ok(!t.requests[0].headers.authorization);
  t = setup({ routes: [[is('GET', /\/v1\/user$/), () => reply(403, { detail: { code: 'insufficient_permissions', message: 'no' } })]] });
  const r = await t.p.elevenlabs.check(); assert.equal(r.ok, true); assert.equal(r.restricted, true);
  t = setup({ routes: [[is('GET', /\/v1\/user$/), () => reply(401, { detail: { status: 'invalid_api_key', message: 'Invalid API key ' + KEYS.elevenlabs } })]] });
  assert.deepEqual(await t.p.elevenlabs.check(), { ok: false, message: 'The ElevenLabs key was refused. Check it in Settings > AI and tools.' });
  allLogs.push(...t.logs);
});
test('elevenlabs soundEffect', async () => {
  const mp3 = Buffer.from('ID3fakeaudio');
  const t = setup({ routes: [[is('POST', /sound-generation/), () => reply(200, mp3)]] });
  const buf = await t.p.elevenlabs.soundEffect({ text: ' Glass breaking ', seconds: 3, loop: true });
  assert.ok(Buffer.isBuffer(buf)); assert.equal(buf.toString(), 'ID3fakeaudio');
  const q = t.requests[0];
  assert.equal(q.url, 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128');
  assert.equal(q.headers['xi-api-key'], KEYS.elevenlabs); assert.equal(q.headers['content-type'], 'application/json');
  assert.deepEqual(json(q), { text: 'Glass breaking', model_id: 'eleven_text_to_sound_v3', duration_seconds: 3, loop: true });
  allLogs.push(...t.logs);
});
test('elevenlabs argument checks make no request', async () => {
  const t = setup();
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x', seconds: 0.4 }), 'The sound length must be between 0.5 and 30 seconds.');
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x', seconds: 31 }), /0.5 and 30/);
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x', seconds: NaN }), /0.5 and 30/);
  await rejects(t.p.elevenlabs.soundEffect({ text: '   ' }), 'Write the sound description first.');
  await rejects(t.p.elevenlabs.soundEffect({ text: 42 }), /as text/);
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x'.repeat(2501) }), /under 2,500/);
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x', loop: 'yes' }), /on or off/);
  await rejects(t.p.elevenlabs.music({ prompt: 'lofi', seconds: 2 }), /3 and 300/);
  await rejects(t.p.elevenlabs.music({ prompt: 'lofi' }), /3 and 300/);
  await rejects(t.p.elevenlabs.speech({ text: 'hi', voiceId: '../v1/user' }), 'Choose a voice first.');
  await rejects(t.p.elevenlabs.speech({ text: 'hi', voiceId: 'abc', language: 'fr' }), /English or Hindi/);
  await rejects(t.p.elevenlabs.speech({ text: 'hi', voiceId: 'abc', model: 'evil' }), /voice models/);
  await rejects(t.p.elevenlabs.speech({ text: 'x'.repeat(10001), voiceId: 'abc' }), /under 10,000/);
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x', timeoutMs: -1 }), /waiting time/);
  await rejects(t.p.elevenlabs.soundEffect({ text: 'x', signal: 'stop' }), /stop signal/);
  assert.equal(t.requests.length, 0);
});
test('elevenlabs music, speech, voices', async () => {
  const t = setup({ routes: [
    [is('POST', /\/v1\/music/), () => reply(200, Buffer.from('m'))],
    [is('POST', /text-to-speech/), () => reply(200, Buffer.from('s'), 'audio/mpeg')],
    [is('POST', /text-to-speech/), () => reply(200, Buffer.from('s2'))],
    [is('GET', /\/v2\/voices/), () => reply(200, { voices: [{ voice_id: 'v1', name: 'Asha', category: 'premade', preview_url: 'https://x/p.mp3' }], has_more: true, next_page_token: 'tok2' })],
    [is('GET', /\/v2\/voices/), () => reply(200, { voices: [{ voice_id: 'v2', name: 'Ravi', preview_url: 'http://insecure' }], has_more: false })]
  ] });
  await t.p.elevenlabs.music({ prompt: 'warm lofi', seconds: 30, instrumental: true });
  assert.equal(t.requests[0].url, 'https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128');
  assert.deepEqual(json(t.requests[0]), { prompt: 'warm lofi', music_length_ms: 30000, force_instrumental: true });
  await t.p.elevenlabs.speech({ text: 'Namaste', voiceId: 'Abc123', language: 'hi' });
  assert.equal(t.requests[1].url, 'https://api.elevenlabs.io/v1/text-to-speech/Abc123?output_format=mp3_44100_128');
  assert.deepEqual(json(t.requests[1]), { text: 'Namaste', model_id: 'eleven_multilingual_v2' });
  await t.p.elevenlabs.speech({ text: 'Namaste', voiceId: 'Abc123', language: 'hi', model: 'eleven_v3' });
  assert.deepEqual(json(t.requests[2]), { text: 'Namaste', model_id: 'eleven_v3', language_code: 'hi' });
  const v = await t.p.elevenlabs.voices();
  assert.deepEqual(v.map(x => [x.id, x.name, x.previewUrl]), [['v1', 'Asha', 'https://x/p.mp3'], ['v2', 'Ravi', undefined]]);
  assert.match(t.requests[3].url, /^https:\/\/api\.elevenlabs\.io\/v2\/voices\?page_size=100$/);
  assert.match(t.requests[4].url, /next_page_token=tok2/);
  allLogs.push(...t.logs);
});
test('elevenlabs error mapping', async () => {
  const cases = [
    [401, { detail: { status: 'invalid_api_key', message: 'bad ' + KEYS.elevenlabs } }, 'The ElevenLabs key was refused. Check it in Settings > AI and tools.'],
    [402, { detail: { code: 'insufficient_credits', message: 'x' } }, 'Your ElevenLabs account is out of credits.'],
    [401, { detail: { status: 'quota_exceeded', message: 'quota' } }, 'Your ElevenLabs account is out of credits.'],
    [429, { detail: { code: 'concurrent_limit_exceeded' } }, 'ElevenLabs is busy right now. Try again shortly.'],
    [403, { detail: { code: 'subscription_required' } }, /plan does not include this/],
    [404, { detail: { code: 'voice_not_found', message: 'voice' } }, /voice was not found/],
    [422, { detail: [{ loc: ['body', 'text'], msg: 'field required' }] }, 'ElevenLabs did not accept the request (field required).'],
    [500, 'oops', /having trouble/],
    [200, { not: 'audio' }, /message instead of sound/]
  ];
  for (const [status, body, want] of cases) {
    const t = setup({ routes: [[is('POST', /sound-generation/), () => reply(status, body)]] });
    const e = await rejects(t.p.elevenlabs.soundEffect({ text: 'boom' }), want);
    assert.equal(e.plain, e.message);
    allErrors.push(e.message); allLogs.push(...t.logs);
  }
});
test('network failure and timeout', async () => {
  let t = setup({ routes: [[() => true, () => { throw TypeError('fetch failed: ' + KEYS.elevenlabs); }]] });
  await rejects(t.p.elevenlabs.soundEffect({ text: 'boom' }), /could not be reached/);
  allLogs.push(...t.logs);
  t = setup({ now: Date.now, routes: [[() => true, (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(Error('aborted'), { name: 'AbortError' }))))]] });
  const e = await rejects(t.p.elevenlabs.soundEffect({ text: 'boom', timeoutMs: 30 }), 'ElevenLabs took too long to answer. Try again.');
  assert.equal(e.code, 'timeout');
});
test('abort a sync call', async () => {
  const ctl = new AbortController();
  const t = setup({ now: Date.now, routes: [[() => true, (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(Error('aborted'), { name: 'AbortError' }))))]] });
  const pr = t.p.elevenlabs.music({ prompt: 'x', seconds: 10, signal: ctl.signal });
  setTimeout(() => ctl.abort(), 10);
  const e = await rejects(pr, 'Stopped.'); assert.equal(e.name, 'AbortError');
  const pre = new AbortController(); pre.abort();
  await rejects(t.p.elevenlabs.music({ prompt: 'x', seconds: 10, signal: pre.signal }), 'Stopped.');
  assert.equal(t.requests.length, 1);
});

// ---------- Higgsfield ----------
test('higgsfield image: auth, idempotency, polling until completed', async () => {
  const t = setup({ routes: [
    [is('POST', /\/higgsfield-ai\/soul\/standard$/), () => reply(200, { status: 'queued', request_id: 'req-1', status_url: 'https://evil.example/status' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'queued' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'in_progress' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'in_progress' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'in_progress' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'in_progress' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'in_progress' })],
    [is('GET', /\/requests\/req-1\/status$/), () => reply(200, { status: 'completed', images: [{ url: 'https://cdn.hf/a.png' }, { url: 'https://cdn.hf/b.png' }] })]
  ] });
  const progress = [];
  const r = await t.p.higgsfield.image({ prompt: 'a cat', aspect: '16:9', onProgress: s => progress.push(s) });
  assert.deepEqual(r, { requestId: 'req-1', urls: ['https://cdn.hf/a.png', 'https://cdn.hf/b.png'] });
  const sub = t.requests[0];
  assert.equal(sub.url, 'https://api.higgsfield.ai/higgsfield-ai/soul/standard');
  assert.equal(sub.headers.authorization, `Key ${KEYS['higgsfield.keyId']}:${KEYS['higgsfield.secret']}`);
  assert.match(sub.headers['idempotency-key'], /^[0-9a-f-]{36}$/);
  assert.deepEqual(json(sub), { prompt: 'a cat', aspect_ratio: '16:9' });
  assert.equal(t.requests.length, 8);
  assert.ok(t.requests.every(q => q.url.startsWith('https://api.higgsfield.ai/')), 'never follows status_url from the reply');
  assert.deepEqual(t.sleeps, [2000, 3000, 4500, 6750, 10000, 10000, 10000]);
  assert.equal(progress[0], 'queued');
  allLogs.push(...t.logs);
});
test('higgsfield video defaults and save', async () => {
  const t = setup({ routes: [
    [is('POST', /kling-video\/v3\.0\/pro\/image-to-video$/), () => reply(200, { status: 'queued', request_id: 'r2' })],
    [is('GET', /\/requests\/r2\/status$/), () => reply(200, { status: 'completed', video: { url: 'https://cdn.hf/v.mp4' } })],
    [is('POST', /bytedance\/seedance-2\.5\/text-to-video$/), () => reply(200, { status: 'completed', request_id: 'r3', video: { url: 'https://cdn.hf/w.mp4' } })]
  ] });
  const r = await t.p.higgsfield.video({ prompt: 'dolly in', imageUrl: 'https://up.hf/i.png', seconds: 5, target: '/tmp/out/v.mp4' });
  assert.deepEqual(json(t.requests[0]), { image_url: 'https://up.hf/i.png', prompt: 'dolly in', duration: 5, sound: 'off' });
  assert.deepEqual(r.files, ['/tmp/out/v.mp4']); assert.deepEqual(t.downloads, [{ url: 'https://cdn.hf/v.mp4', file: '/tmp/out/v.mp4' }]);
  const r2 = await t.p.higgsfield.video({ prompt: 'waves', seconds: 8, aspect: '9:16' });
  assert.deepEqual(json(t.requests[2]), { prompt: 'waves', duration: 8, aspect_ratio: '9:16', generate_audio: false });
  assert.deepEqual(r2.urls, ['https://cdn.hf/w.mp4']);
  await rejects(t.p.higgsfield.video({ prompt: 'x', imageUrl: 'http://plain/i.png' }), /https address/);
  await rejects(t.p.higgsfield.video({ prompt: 'x', imageUrl: 'https://a/i.png', seconds: 20 }), /3 and 15/);
  await rejects(t.p.higgsfield.video({ prompt: 'x', model: '../files/generate-upload-url' }), /model name/);
  await rejects(t.p.higgsfield.image({ prompt: 'x', aspect: '5:7' }), /picture shapes/);
  await rejects(t.p.higgsfield.image({ prompt: 'x', target: 'relative/out.png' }), /where to save/);
  assert.equal(t.requests.length, 3);
});
test('higgsfield polling stops on failed / nsfw', async () => {
  for (const [st, want] of [['failed', /could not make this/], ['nsfw', /content rules/], ['canceled', /cancelled/]]) {
    const t = setup({ routes: [
      [is('POST', /soul/), () => reply(200, { status: 'queued', request_id: 'r' })],
      [is('GET', /status$/), () => reply(200, { status: st })],
      [() => true, () => assert.fail('polled after a final state'), true]
    ] });
    await rejects(t.p.higgsfield.image({ prompt: 'x' }), want);
    assert.equal(t.requests.length, 2);
  }
});
test('higgsfield overall timeout cancels the job', async () => {
  const t = setup({ routes: [
    [is('POST', /soul/), () => reply(200, { status: 'queued', request_id: 'slow' })],
    [is('GET', /status$/), () => reply(200, { status: 'queued' }), true],
    [is('POST', /\/requests\/slow\/cancel$/), () => reply(202, '')]
  ] });
  const e = await rejects(t.p.higgsfield.image({ prompt: 'x', timeoutMs: 20000 }), /taking longer than expected/);
  assert.equal(e.code, 'timeout');
  assert.ok(t.sleeps.reduce((a, b) => a + b, 0) <= 20000);
  const last = t.requests.at(-1); assert.equal(last.url, 'https://api.higgsfield.ai/requests/slow/cancel'); assert.equal(last.method, 'POST');
});
test('higgsfield abort during polling', async () => {
  const ctl = new AbortController();
  let polls = 0;
  const t = setup({ routes: [
    [is('POST', /soul/), () => reply(200, { status: 'queued', request_id: 'ab' })],
    [is('GET', /status$/), () => { if (++polls === 2) ctl.abort(); return reply(200, { status: 'in_progress' }); }, true],
    [is('POST', /\/requests\/ab\/cancel$/), () => reply(202, '')]
  ] });
  const e = await rejects(t.p.higgsfield.image({ prompt: 'x', signal: ctl.signal }), 'Stopped.');
  assert.equal(e.name, 'AbortError');
  assert.equal(polls, 2);
  assert.match(t.requests.at(-1).url, /\/requests\/ab\/cancel$/);
});
test('higgsfield errors', async () => {
  for (const [status, body, want] of [[401, { detail: 'Invalid credentials' }, 'The Higgsfield key was refused. Check it in Settings > AI and tools.'], [403, { detail: 'Not enough balance' }, /^Your Higgsfield account is out of credits\./], [429, { detail: 'account_queue_full' }, 'Higgsfield is busy right now. Try again shortly.'], [423, { detail: 'blocked' }, /not available right now/]]) {
    const t = setup({ routes: [[is('POST', /soul/), () => reply(status, body)]] });
    const e = await rejects(t.p.higgsfield.image({ prompt: 'x' }), want);
    allErrors.push(e.message); allLogs.push(...t.logs);
  }
  let t = setup({ routes: [[is('GET', /soul-styles$/), () => reply(200, [])]] });
  assert.deepEqual(await t.p.higgsfield.check(), { ok: true });
  assert.equal(t.requests[0].url, 'https://api.higgsfield.ai/v1/text2image/soul-styles');
  t = setup({ routes: [[is('GET', /soul-styles$/), () => reply(401, { detail: 'Invalid credentials' })]] });
  assert.equal((await t.p.higgsfield.check()).ok, false);
  t = setup({ routes: [[is('POST', /soul/), () => reply(200, { status: 'queued', request_id: '../../x' })]] });
  await rejects(t.p.higgsfield.image({ prompt: 'x' }), /did not start the job/);
});
test('higgsfield uploadFile', async () => {
  const t = setup({ routes: [
    [is('POST', /\/files\/generate-upload-url$/), () => reply(200, { upload_url: 'https://s3.example/put?sig=SECRETSIG', public_url: 'https://cdn.hf/u.png', upload_headers: { 'Content-Type': 'image/png', 'x-amz-acl': 'public-read', Authorization: 'nope' } })],
    [is('PUT', /^https:\/\/s3\.example\/put/), () => reply(200, '')]
  ] });
  const png = Buffer.from('PNGDATA');
  assert.equal(await t.p.higgsfield.uploadFile(png, 'image/png'), 'https://cdn.hf/u.png');
  assert.deepEqual(json(t.requests[0]), { content_type: 'image/png' });
  assert.ok(t.requests[0].headers.authorization.startsWith('Key '));
  const put = t.requests[1];
  assert.equal(put.body, png); assert.equal(put.headers['x-amz-acl'], 'public-read'); assert.equal(put.headers['content-type'], 'image/png');
  assert.ok(!('authorization' in put.headers) && !JSON.stringify(put.headers).includes(KEYS['higgsfield.secret']));
  assert.ok(!t.logs.join('\n').includes('SECRETSIG'));
  await rejects(t.p.higgsfield.uploadFile('nope', 'image/png'), /no file/);
  await rejects(t.p.higgsfield.uploadFile(png, 'text/html'), /JPEG, PNG/);
  const t2 = setup({ routes: [[is('POST', /generate-upload-url/), () => reply(200, { upload_url: 'http://insecure/put', public_url: 'https://cdn/x' })]] });
  await rejects(t2.p.higgsfield.uploadFile(png, 'image/png'), /place to upload/);
  allLogs.push(...t.logs);
});

// ---------- Magnific ----------
test('magnific check: v2, v1 fallback, bad key', async () => {
  let t = setup({ routes: [[is('GET', /\/v2\/account$/), () => reply(200, { data: { plan: { tier: 'pro' }, credits: { available: 1200 } } })]] });
  assert.deepEqual(await t.p.magnific.check(), { ok: true, api: 'v2', plan: 'pro', credits: 1200 });
  assert.equal(t.requests[0].url, 'https://api.magnific.com/v2/account');
  assert.equal(t.requests[0].headers['x-magnific-api-key'], KEYS.magnific);
  assert.ok(!t.requests[0].headers.authorization && !t.requests[0].headers['x-freepik-api-key']);
  t = setup({ routes: [[is('GET', /\/v2\/account$/), () => reply(403, { code: 'subscription_required' })], [is('GET', /\/v1\/ai\/sound-effects$/), () => reply(200, { data: [] })]] });
  const r = await t.p.magnific.check(); assert.equal(r.ok, true); assert.equal(r.api, 'v1');
  t = setup({ routes: [[is('GET', /\/v2\/account$/), () => reply(401, { code: 'unauthenticated' })], [is('GET', /\/v1\/ai\/sound-effects$/), () => reply(401, { message: 'Invalid API key' })]] });
  assert.deepEqual(await t.p.magnific.check(), { ok: false, message: 'The Magnific key was refused. Check it in Settings > AI and tools.' });
  allLogs.push(...t.logs);
});
test('magnific soundEffect: task polling and immediate download', async () => {
  const t = setup({ routes: [
    [is('POST', /\/v1\/ai\/sound-effects$/), () => reply(200, { data: { task_id: 'task-9', status: 'CREATED', generated: [] } })],
    [is('GET', /\/v1\/ai\/sound-effects\/task-9$/), () => reply(200, { data: { task_id: 'task-9', status: 'IN_PROGRESS', generated: [] } })],
    [is('GET', /\/v1\/ai\/sound-effects\/task-9$/), () => reply(200, { data: { task_id: 'task-9', status: 'COMPLETED', generated: ['https://cdn.magnific/s1.mp3', { url: 'https://cdn.magnific/s2.mp3' }] } })]
  ] });
  const r = await t.p.magnific.soundEffect({ text: 'door creak', seconds: 4, target: '/tmp/a/door.mp3' });
  assert.deepEqual(json(t.requests[0]), { text: 'door creak', duration_seconds: 4 });
  assert.equal(t.requests[0].url, 'https://api.magnific.com/v1/ai/sound-effects');
  assert.deepEqual(r.files, ['/tmp/a/door.mp3', '/tmp/a/door-2.mp3']);
  assert.deepEqual(t.downloads.map(d => d.url), ['https://cdn.magnific/s1.mp3', 'https://cdn.magnific/s2.mp3']);
  assert.deepEqual(t.sleeps, [2000, 3000]);
  allLogs.push(...t.logs);
});
test('magnific FAILED stops polling; argument checks', async () => {
  const t = setup({ routes: [
    [is('POST', /sound-effects$/), () => reply(200, { data: { task_id: 't1', status: 'CREATED' } })],
    [is('GET', /sound-effects\/t1$/), () => reply(200, { data: { status: 'FAILED' } })],
    [() => true, () => assert.fail('polled after FAILED'), true]
  ] });
  await rejects(t.p.magnific.soundEffect({ text: 'x', seconds: 2, target: '/tmp/x.mp3' }), /could not make this/);
  assert.equal(t.requests.length, 2); assert.equal(t.downloads.length, 0);
  const n = t.requests.length;
  await rejects(t.p.magnific.soundEffect({ text: 'x', seconds: 22.5, target: '/tmp/x.mp3' }), /0.5 and 22/);
  await rejects(t.p.magnific.soundEffect({ text: 'x', seconds: 2 }), /where to save/);
  await rejects(t.p.magnific.music({ prompt: 'short', target: '/tmp/m.mp3' }), /at least 10/);
  await rejects(t.p.magnific.image({ prompt: 'x', aspect: '7:3', target: '/tmp/i.png' }), /picture shapes/);
  await rejects(t.p.magnific.upscale({ image: Buffer.from('x'), scale: 3, target: '/tmp/u.png' }), /2, 4, 8 or 16/);
  await rejects(t.p.magnific.upscale({ scale: 2, target: '/tmp/u.png' }), /one picture/);
  await rejects(t.p.magnific.upscale({ image: Buffer.from('x'), imageUrl: 'https://a/b.png', target: '/tmp/u.png' }), /one picture/);
  assert.equal(t.requests.length, n);
});
test('magnific music, image, upscale bodies', async () => {
  const done = id => reply(200, { data: { task_id: id, status: 'COMPLETED', generated: ['https://cdn.magnific/' + id] } });
  const t = setup({ routes: [
    [is('POST', /\/v1\/ai\/music-generation\/lyria-3$/), () => done('m1')],
    [is('POST', /\/v1\/ai\/mystic$/), () => done('i1')],
    [is('POST', /\/v1\/ai\/image-upscaler$/), () => done('u1')]
  ] });
  await t.p.magnific.music({ prompt: 'calm piano at night', seconds: 60, target: '/tmp/m.mp3' });
  assert.deepEqual(json(t.requests[0]), { prompt: 'calm piano at night', model: 'pro' });
  await t.p.magnific.image({ prompt: 'a red fox', aspect: '9:16', target: '/tmp/i.png' });
  assert.deepEqual(json(t.requests[1]), { prompt: 'a red fox', aspect_ratio: 'social_story_9_16' });
  await t.p.magnific.upscale({ image: Buffer.from('PNGBYTES'), scale: 4, target: '/tmp/u.png' });
  assert.deepEqual(json(t.requests[2]), { image: Buffer.from('PNGBYTES').toString('base64'), scale_factor: '4x', optimized_for: 'standard' });
  assert.equal(t.sleeps.length, 0);
  assert.equal(t.downloads.length, 3);
  allLogs.push(...t.logs);
});
test('magnific errors', async () => {
  for (const [status, body, want] of [[401, { message: 'Invalid API key' }, 'The Magnific key was refused. Check it in Settings > AI and tools.'], [402, { code: 'insufficient_credits' }, 'Your Magnific account is out of credits.'], [429, { code: 'rate_limited' }, 'Magnific is busy right now. Try again shortly.'], [400, { message: 'bad', invalid_params: [{ name: 'text', reason: 'too long' }] }, 'Magnific did not accept the request (bad).'], [503, { message: 'down' }, /having trouble/]]) {
    const t = setup({ routes: [[is('POST', /sound-effects$/), () => reply(status, body)]] });
    const e = await rejects(t.p.magnific.soundEffect({ text: 'x', seconds: 2, target: '/tmp/x.mp3' }), want);
    allErrors.push(e.message); allLogs.push(...t.logs);
  }
});
test('magnific abort during polling', async () => {
  const ctl = new AbortController();
  const t = setup({ routes: [
    [is('POST', /sound-effects$/), () => { ctl.abort(); return reply(200, { data: { task_id: 't', status: 'CREATED' } }); }],
    [() => true, () => assert.fail('polled after abort'), true]
  ] });
  await rejects(t.p.magnific.soundEffect({ text: 'x', seconds: 2, target: '/tmp/x.mp3', signal: ctl.signal }), 'Stopped.');
  assert.equal(t.downloads.length, 0);
});

// ---------- no key anywhere ----------
test('no key appears in any log line or error', async () => {
  assert.ok(allLogs.length > 20, 'logs were collected');
  for (const line of [...allLogs, ...allErrors]) for (const k of SECRETS) assert.ok(!line.includes(k), 'secret leaked in: ' + line);
  for (const line of allLogs) assert.ok(!/[?]/.test(line), 'query string logged: ' + line);
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); } catch (e) { console.error('FAIL: ' + name + '\n', e); process.exit(1); } }
  console.log('all passed (providers)');
})();
