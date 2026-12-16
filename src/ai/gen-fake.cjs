'use strict';
// Dev build only (VV_GEN_FAKE=<folder with sample.png and sample.mp4>): a stand-in for Magnific and Higgsfield so the
// Generate screens can be tested end to end with no account, no key and no network. Never loaded by a release build.
const fs = require('node:fs');
const path = require('node:path');
function createFake(dir) {
  const keys = new Map([['magnific', 'fake-magnific-key'], ['higgsfield.keyId', 'fake-id-0000'], ['higgsfield.secret', 'fake-secret-0000']]);
  let n = 0; const polls = {}; let balance = 5000;
  const reply = (status, body, type = 'application/json', bytes) => ({ ok: status < 300, status, headers: { get: k => k.toLowerCase() === 'content-type' ? type : null }, text: async () => JSON.stringify(body), body: (async function* () { if (bytes) yield bytes; })() });
  const price = b => { const d = Number(b?.duration) || 5, r = String(b?.resolution || ''); return Math.round(d * (r === 'Draft' ? 40 : /1080|2k|4k/i.test(r) ? 180 : 110)); };
  async function fetch(url, opts = {}) {
    const u = new URL(String(url)), body = typeof opts.body === 'string' ? JSON.parse(opts.body) : null;
    await new Promise(r => setTimeout(r, 150));
    if (u.host === 'api.magnific.com') {
      if (u.pathname === '/v2/account') return reply(200, { data: { credits: { available: balance } } });
      const g = u.pathname.match(/^\/v2\/(videos|images)\/generate\//);
      if (g && u.searchParams.get('dry_run')) return reply(200, g[1] === 'videos' ? { data: [{ credits: price(body) }], meta: { credits: price(body) } } : { data: { credits: 50 * (body?.count || 1), certainty: 'exact' } });
      if (g) { if (/fail/i.test(body?.prompt || '')) return reply(422, { code: 'validation_failed', message: 'The prompt was refused by the test service.' }); const ids = Array.from({ length: g[1] === 'images' ? (body.count || 1) : 1 }, () => 'c' + (++n) + (g[1] === 'images' ? 'i' : 'v')); for (const id of ids) polls[id] = 0; balance -= g[1] === 'videos' ? price(body) : 50; return reply(202, { data: ids.map(creation_id => ({ creation_id, status: 'queued' })) }); }
      if (u.pathname === '/v2/projects') return reply(200, { data: [{ reference: 'prj_fake', name: 'Personal', type: 'project' }] });
      if (u.pathname === '/v2/uploads') return reply(201, { data: { uploads: [{ upload_url: 'https://up.fake.test/m', path: 'temp-files/fake.jpg' }] } });
      if (u.pathname === '/v2/uploads/finalize') return reply(200, { data: { results: [{ path: 'temp-files/fake.jpg', creation_id: 'fakeup1', status: 'completed' }] } });
      const c = u.pathname.match(/^\/v2\/creations\/([\w-]+)(\/download)?$/);
      if (c && c[2]) return reply(200, { data: { download_url: `https://cdn.fake.test/${c[1]}.${c[1].endsWith('i') ? 'png' : 'mp4'}` } });
      if (c) { polls[c[1]] = (polls[c[1]] || 0) + 1; return reply(200, { data: { status: polls[c[1]] > 3 ? 'completed' : 'processing' } }); }
    }
    if (u.host === 'api.higgsfield.ai') {
      if (u.pathname.startsWith('/estimate/')) return reply(200, { usd: '0.42' });
      if (u.pathname === '/files/generate-upload-url') return reply(200, { upload_url: 'https://up.fake.test/x', public_url: 'https://pub.fake.test/x.jpg', upload_headers: {} });
      const s = u.pathname.match(/^\/requests\/(\w+)\/status$/);
      if (s) { polls[s[1]] = (polls[s[1]] || 0) + 1; return reply(200, polls[s[1]] > 3 ? { status: 'completed', video: { url: 'https://cdn.fake.test/h.mp4' } } : { status: 'in_progress' }); }
      return reply(200, { status: 'queued', request_id: 'r' + (++n) });
    }
    if (u.host === 'up.fake.test') return reply(200, {});
    if (u.host === 'cdn.fake.test') { const png = u.pathname.endsWith('.png'); return reply(200, {}, png ? 'image/png' : 'video/mp4', fs.readFileSync(path.join(dir, png ? 'sample.png' : 'sample.mp4'))); }
    return reply(404, { message: 'not in the fake service' });
  }
  const keyStore = { get: k => keys.get(k) || null, has: k => keys.has(k), keychain: () => true, connect: async (id, v) => { for (const [k, x] of Object.entries(v || {})) keys.set(k, x); return true; }, disconnect: async id => { for (const k of [...keys.keys()]) if (k === id || k.startsWith(id + '.')) keys.delete(k); return true; } };
  return { fetch, keyStore };
}
module.exports = { createFake };
