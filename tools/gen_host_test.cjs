'use strict';
// node tools/gen_host_test.cjs : Generate host with a fake network (no real calls).
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createGenHost } = require('../src/ai/gen-host.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-'));
const calls = [];
const reply = (status, body, type = 'application/json') => ({ ok: status < 300, status, headers: { get: k => k === 'content-type' ? type : null }, text: async () => JSON.stringify(body), body: (async function* () { yield Buffer.from('FAKE'); })() });
let polls = 0, picture = Buffer.from('JPEGDATA'), folder = 'prj_1', listed = true, wall = false;
async function fetch(url, opts = {}) {
  const u = String(url); calls.push({ url: u, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : '[bytes]') : null });
  if (u.endsWith('/v2/account')) return reply(200, { data: { credits: { available: 5000 } } });
if (u.includes('/v2/projects?visibility=private')) return listed ? reply(200, { data: [{ reference: 'prj_0', name: 'Client' }, { reference: 'prj_1', name: 'Personal' }] }) : reply(403, { code: 'forbidden', message: 'no' });
  if (u.endsWith('/v2/uploads')) return reply(201, { data: { uploads: [{ upload_url: 'https://mgup.example/put?sig=1', path: 'temp-files/a.jpg' }] } });
  if (u.startsWith('https://mgup.example/')) return reply(200, {});
  if (u.endsWith('/v2/uploads/finalize')) return reply(200, { data: { results: [{ path: 'temp-files/a.jpg', creation_id: 'up1', status: 'completed' }] } });
  if (wall && /\/v2\/images\/generate\//.test(u) && !u.includes('dry_run')) return { ok: false, status: 403, headers: { get: () => 'text/html' }, text: async () => '<!DOCTYPE html><html>no</html>' };
  if (u.includes('dry_run=true')) return reply(200, u.includes('/videos/') ? { data: [{ credits: 2200 }], meta: { credits: 2200 } } : { data: { credits: 150, certainty: 'exact' } });
  if (/\/v2\/(videos|images)\/generate\//.test(u)) return reply(202, { data: [{ creation_id: 'abc123', status: 'queued' }] });
  if (u.endsWith('/v2/creations/abc123')) return reply(200, { data: { status: polls++ ? 'completed' : 'processing', folder_reference: folder } });
  if (u.endsWith('/v2/creations/abc123/download')) return reply(200, { data: { download_url: 'https://cdn.example/x.mp4' } });
  if (u.startsWith('https://cdn.example/')) return reply(200, {}, 'video/mp4');
  if (u.includes('/estimate/')) return reply(200, { usd: '0.094' });
  if (u.endsWith('/files/generate-upload-url')) return reply(200, { upload_url: 'https://up.example/put', public_url: 'https://pub.example/a.jpg', upload_headers: { 'Content-Type': 'image/jpeg' } });
  if (u.startsWith('https://up.example/')) return reply(200, {});
  if (u.includes('api.higgsfield.ai/bytedance')) return reply(200, { status: 'queued', request_id: 'r1' });
  if (u.includes('/requests/r1/status')) return reply(200, { status: 'completed', video: { url: 'https://cdn.example/h.mp4' } });
  return reply(404, { message: 'nope ' + u });
}
const keys = { mg: 'mgkey-12345678', id: 'hfid-12345678', sec: 'hfsec-12345678' };
const host = createGenHost({
  fetch, keys: { get: k => ({ magnific: keys.mg, 'higgsfield.keyId': keys.id, 'higgsfield.secret': keys.sec })[k], connect: async () => true, disconnect: async () => true },
  signIn: { load: async () => {}, signedIn: () => false, tools: async () => [], call: async () => ({}), resetTools() {}, cancel() {}, signOut: async () => {} },
  safeStorage: { isEncryptionAvailable: () => false }, openExternal: async () => {},
  register: async f => ({ id: 'm' + path.basename(f), path: f, kind: 'video' }),
  assetFile: id => ({ path: '/x/' + id + '.png', kind: 'image' }), frameFile: async () => path.join(tmp, 'f.png'), convert: async () => path.join(tmp, 'c.mp4'),
  sharp: () => ({ rotate() { return this; }, resize() { return this; }, flatten() { return this; }, jpeg() { return this; }, toBuffer: async () => picture }),
  dir: tmp, stateFile: path.join(tmp, 's.json'), jobsFile: path.join(tmp, 'j.json')
});
const wait = async (id) => { for (let i = 0; i < 200; i++) { const j = host.methods.jobs().find(x => x.id === id); if (['done', 'failed', 'stopped'].includes(j.status)) return j; await new Promise(r => setTimeout(r, 50)); } throw Error('timeout'); };
(async () => {
  await host.load();
  const st = await host.methods.state();
  assert.equal(st.services.find(s => s.id === 'magnific').how, 'key');
  assert.equal(st.services.find(s => s.id === 'magnific').balance.amount, 5000);
  assert.ok(st.models.find(m => m.id === 'seedance-2.5').via.includes('higgsfield'));
  assert.ok(!('mg' in st.models[0]), 'routing details stay in main');
  // validation
  await assert.rejects(host.methods.estimate({ model: 'kling-2.6', prompt: 'x', start: { media: 'a' }, end: { media: 'b' } }), /does not take an end frame/);
  await assert.rejects(host.methods.estimate({ model: 'seedance-2.5', prompt: 'x', start: { media: 'a' }, refs: [{ type: 'image', source: { media: 'b' } }] }), /either start and end frames or references/);
  await assert.rejects(host.methods.estimate({ model: 'kling-3.0', prompt: 'x', refs: [{ type: 'image', source: { media: 'b' } }] }), /at most 0 image/);
  // Magnific estimate: dry run body
  const e = await host.methods.estimate({ kind: 'video', model: 'seedance-2.5', via: 'magnific', prompt: 'a cat', duration: 5, resolution: '720p', start: { media: 'p1' } });
  assert.equal(e.amount, 2200); assert.equal(e.unit, 'credits'); assert.equal(e.enough, true);
  const dry = calls.find(c => c.url.includes('dry_run=true'));
  assert.equal(dry.headers['x-magnific-api-key'], keys.mg);
  assert.equal(dry.body.duration, 5); assert.equal(dry.body.aspect_ratio, undefined, 'shape follows the start frame'); assert.equal(dry.body.with_sound_effects, true); assert.equal(dry.body.keyframes.start.type, 'image');
  // Draft uses the Draft resolution on Magnific
  calls.length = 0; await host.methods.estimate({ model: 'seedance-2.5', via: 'magnific', prompt: 'a cat', draft: true });
  assert.equal(calls.find(c => c.url.includes('dry_run')).body.resolution, 'Draft');
  // Magnific run end to end
  calls.length = 0;
  const { jobId } = await host.methods.start({ kind: 'video', model: 'seedance-2.5', via: 'magnific', prompt: 'a cat', start: { media: 'p1' }, place: { type: 'after', clipId: 'c1' } });
  const j = await wait(jobId);
  assert.equal(j.status, 'done', j.error); assert.equal(j.media.length, 1); assert.deepEqual(j.place, { type: 'after', clipId: 'c1', before: undefined, after: undefined });
  const gen = calls.find(c => /generate\/bytedance-seedance-pro-2.5$/.test(c.url));
  assert.equal(gen.body.keyframes.start.base64, Buffer.from('JPEGDATA').toString('base64'));
  assert.ok(!calls.some(c => c.url.startsWith('https://cdn.example') && (c.headers['x-magnific-api-key'] || c.headers.authorization)), 'no key on result links');
  // Magnific: a real picture is too big for one request, so it is uploaded first and passed by id; the link gets no key
  picture = Buffer.alloc(300e3, 7); calls.length = 0; polls = 1;
  const pic = { kind: 'image', model: 'nano-banana-pro', via: 'magnific', prompt: 'paint it over', refs: [{ type: 'image', source: { media: 'p1' } }, { type: 'image', source: { media: 'p2' } }] };
  const ju = await wait((await host.methods.start(pic)).jobId); assert.equal(ju.status, 'done', ju.error);
  const g2 = calls.find(c => /images\/generate\//.test(c.url) && !c.url.includes('dry_run'));
  assert.deepEqual(g2.body.references, [{ type: 'image', creation_id: 'up1' }, { type: 'image', creation_id: 'up1' }]);
  assert.equal(calls.filter(c => c.url.includes('/v2/projects')).length, 1, 'the folder is looked up once');
  assert.deepEqual(calls.find(c => c.url.endsWith('/v2/uploads')).body, { mime_type: 'image/jpeg', count: 1, folder_reference: 'prj_1' });
  const put = calls.find(c => c.url.startsWith('https://mgup.example/')); assert.equal(put.method, 'PUT'); assert.deepEqual(Object.keys(put.headers), ['content-type'], 'no key on the upload link');
  assert.ok(!('quiet' in ju)); const jq = await wait((await host.methods.start({ ...pic, quiet: true })).jobId); assert.equal(jq.quiet, true, 'a picture made for one step is marked, so the window leaves the project alone');
  // several small inputs must not add up past the limit
  picture = Buffer.alloc(5000, 7); calls.length = 0;
  await wait((await host.methods.start(pic)).jobId);
  const g3 = calls.find(c => /images\/generate\//.test(c.url) && !c.url.includes('dry_run')); assert.ok(g3.body.references[0].base64 && g3.body.references[1].creation_id === 'up1');
  // no folder yet, and a refusal from the gateway instead of the service
  picture = Buffer.alloc(300e3, 7); listed = false; folder = null; calls.length = 0;
  assert.match((await wait((await host.methods.start(pic)).jobId)).error, /no project to put the file in/);
  assert.ok(!calls.some(c => /images\/generate\//.test(c.url) && !c.url.includes('dry_run')), 'nothing is paid for when the upload cannot be made');
  folder = 'prj_2'; calls.length = 0; assert.equal((await wait((await host.methods.start(pic)).jobId)).status, 'done'); assert.equal(calls.find(c => c.url.endsWith('/v2/uploads')).body.folder_reference, 'prj_2', 'falls back to where the last picture landed');
  listed = true; wall = true; assert.match((await wait((await host.methods.start(pic)).jobId)).error, /blocked this request before it reached/); wall = false; picture = Buffer.from('JPEGDATA');
  // Higgsfield estimate and run (image to video with end frame)
  calls.length = 0;
  const h = await host.methods.estimate({ model: 'seedance-2.5', via: 'higgsfield', prompt: 'a cat' });
  assert.equal(h.unit, 'usd'); assert.equal(h.amount, 0.094);
  assert.ok(calls.some(c => c.url.endsWith('/estimate/bytedance/seedance-2.5/text-to-video')));
  calls.length = 0;
  const r2 = await host.methods.start({ model: 'seedance-2.5', via: 'higgsfield', prompt: 'a cat', start: { media: 'p1' }, end: { media: 'p2' }, duration: 6 });
  const j2 = await wait(r2.jobId); assert.equal(j2.status, 'done', j2.error);
  const sub = calls.find(c => c.url.endsWith('/bytedance/seedance-2.5/image-to-video'));
  assert.equal(sub.headers.authorization, `Key ${keys.id}:${keys.sec}`);
  assert.equal(sub.body.image_url, 'https://pub.example/a.jpg'); assert.equal(sub.body.end_image_url, 'https://pub.example/a.jpg'); assert.equal(sub.body.duration, 6);
  assert.ok(!calls.find(c => c.url.startsWith('https://up.example')).headers.authorization, 'no key on upload link');
  // jobs persisted
  await new Promise(r => setTimeout(r, 100));
  assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, 'j.json'), 'utf8')).length >= 2);
  console.log('gen_host_test: all passed');
})().catch(e => { console.error(e); process.exit(1); });
