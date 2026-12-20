'use strict';
// 0.20 (phase 6): the HeyGen client (src/ai/media-providers.cjs) against a stand-in for api.heygen.com (no network).
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createProviders, CAPABILITIES } = require('../src/ai/media-providers.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  const keys = new Map([['heygen', 'hg-test-key-123456']]), seen = [];
  let polls = 0;
  const fetch = async (url, o) => {
    seen.push({ url, method: o.method, headers: o.headers, body: o.body });
    const json = (status, b) => ({ status, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(b) });
    const u = new URL(url);
    if (u.pathname === '/v3/avatars/looks') return json(200, { data: [{ id: 'look_1', name: 'Asha', preview_image_url: 'https://x/a.jpg', avatar_type: 'digital_twin' }, { id: 'bad id!', name: 'x' }], has_more: false });
    if (u.pathname === '/v3/models/audio/voices') return json(200, { data: [{ voice_id: 'v1', name: 'Warm', status: 'ACTIVE' }, { voice_id: 'v2', name: 'Pending', status: 'PENDING' }] });
    if (u.pathname === '/v3/videos' && o.method === 'POST') return json(200, { data: { video_id: 'vid_9', status: 'waiting' } });
    if (u.pathname === '/v3/videos/vid_9') return json(200, { data: polls++ < 1 ? { id: 'vid_9', status: 'processing' } : { id: 'vid_9', status: 'completed', video_url: 'https://files.heygen.ai/v.mp4', duration: 6.2 } });
    return json(404, { error: { message: 'nope' } });
  };
  const saved = [];
  const P = createProviders({ keyStore: { get: k => keys.get(k), set: (k, v) => keys.set(k, v), remove: k => keys.delete(k) }, fetch, download: async (url, f) => { saved.push([url, f]); fs.writeFileSync(f, 'x'); }, timing: { sleep: async () => { }, random: () => 0 } });
  ok(CAPABILITIES.includes('avatar') && (await P.which('avatar'))[0] === 'heygen', 'HeyGen does avatars once its key is saved');
  const av = await P.heygen.avatars({ ownership: 'private' });
  ok(av.length === 1 && av[0].id === 'look_1' && av[0].preview === 'https://x/a.jpg', 'avatars listed (an unsafe id is dropped)');
  ok(seen[0].headers['x-api-key'] === 'hg-test-key-123456' && seen[0].url.startsWith('https://api.heygen.com/v3/avatars/looks'), 'the key goes only in the x-api-key header to api.heygen.com');
  const vo = await P.heygen.voices({ type: 'private' }); ok(vo.length === 1 && vo[0].id === 'v1', 'only ready voices');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-hg-')), out = path.join(dir, 'a.mp4');
  const r = await P.heygen.video({ avatarId: 'look_1', voiceId: 'v1', script: 'Hello there.', aspect: '9:16', target: out });
  const post = seen.find(x => x.method === 'POST'), body = JSON.parse(post.body);
  ok(body.type === 'avatar' && body.avatar_id === 'look_1' && body.script === 'Hello there.' && body.voice_id === 'v1' && body.aspect_ratio === '9:16', 'the video request has the documented fields');
  ok(r.file === out && saved[0][0] === 'https://files.heygen.ai/v.mp4' && r.seconds === 6.2, 'waits until completed, then saves the video');
  ok(!saved.some(([u]) => /x-api-key|hg-test/.test(u)) && !seen.filter(x => !x.url.startsWith('https://api.heygen.com')).length, 'no request goes elsewhere with the key');
  await assert.rejects(P.heygen.video({ avatarId: 'look_1', script: '', target: out })); n++;
  await assert.rejects(P.heygen.video({ avatarId: '../x', script: 'hi', target: out })); n++;
  await assert.rejects(P.heygen.video({ avatarId: 'look_1', script: 'hi', aspect: '21:9', target: out })); n++;
  // the app side asks for consent before the first video with an avatar
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  ok(/if\(!\(await avatarConsentV20\(\)\)\[id\]\)/.test(main) && /'heygen'\],minLength/.test(main), 'a video needs the person\'s confirmation for that avatar; the key is kept in the key store');
  ok(/api\.heygen\.com/.test(fs.readFileSync(path.join(__dirname, '..', 'docs', 'NETWORK.md'), 'utf8')), 'the network list names HeyGen');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('heygen: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
