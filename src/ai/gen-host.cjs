'use strict';
// 0.19 Generate: pictures and video from the person's own Magnific or Higgsfield account, run from the editor.
// The window speaks to this file through one IPC channel ("gen"); see the methods at the end.
//
// Ways to connect (the person picks in Settings > AI and tools):
//   Magnific   - API key (v2, Premium or above) or Sign in (Magnific's documented device sign-in for personal tokens).
//                Both use the v2 REST API: POST /v2/{videos|images}/generate/{slug}, GET /v2/creations/{id}.
//   Higgsfield - API key (Developer API, its own prepaid USD balance) or Sign in (the hosted MCP server, OAuth, spends
//                plan credits; tools are found by listing them, see mcpRun).
// Rules kept (SECURITY.md 3, 6, 7, 8, 9):
// - keys and tokens stay in the main process; only "connected / how" reaches the window;
// - only fixed https hosts get a key or token; result links get none;
// - local files sent as inputs come only from media registered in this app (by id), never from a path the window sends;
// - results are saved only inside the app's "generated" folder, then registered like imports.
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const G = require('./gen-models.cjs');
const { mapError, plainError } = require('./media-providers.cjs');

const MG = 'https://api.magnific.com', HF = 'https://api.higgsfield.ai';
const MG_AUTH = 'https://auth.magnific.com/realms/api/protocol/openid-connect';
const MG_CLIENT = 'magnific-api-cli'; // the public client Magnific documents for personal access tokens (no secret)
const NAMES = { magnific: 'Magnific', higgsfield: 'Higgsfield' };
const bad = t => plainError(t, { code: 'invalid_argument' });
const aborted = () => { const e = plainError('Stopped.', { code: 'aborted' }); e.name = 'AbortError'; return e; };
const sleep = (ms, signal) => new Promise((res, rej) => { if (signal?.aborted) return rej(aborted()); const t = setTimeout(res, ms); signal?.addEventListener?.('abort', () => { clearTimeout(t); rej(aborted()); }, { once: true }); });

function createGenHost({ fetch, keys, signIn, safeStorage, openExternal, register, assetFile, frameFile, convert, sharp, dir, stateFile, jobsFile, notify = () => {}, log = () => {} }) {
  // keys: { get(name) } for 'magnific', 'higgsfield.keyId', 'higgsfield.secret' (the 0.17 tool key store), plus save/clear
  const say = m => { try { log(String(m).slice(0, 300)); } catch { } };
  let prefs = { defaults: { ...G.DEFAULTS }, askAbove: 0, magnificToken: null };
  let jobs = [];
  const running = new Map(); // jobId -> AbortController
  const balances = {};

  // ---------- persistence ----------
  async function load() {
    try { const p = JSON.parse(await fs.readFile(stateFile, 'utf8')); prefs = { ...prefs, ...p, defaults: { ...prefs.defaults, ...(p.defaults || {}) } }; } catch { }
    try { const j = JSON.parse(await fs.readFile(jobsFile, 'utf8')); if (Array.isArray(j)) jobs = j.slice(0, 60).map(x => ['done', 'failed', 'stopped'].includes(x.status) ? x : { ...x, status: 'stopped', error: 'Video Catter was closed while this was running. Check your account on the service for the result.' }); } catch { }
    await signIn.load();
  }
  const savePrefs = () => fs.writeFile(stateFile, JSON.stringify(prefs), { mode: 0o600 }).catch(() => {});
  let jobsWrite = Promise.resolve();
  const saveJobs = () => { const text = JSON.stringify(jobs.slice(0, 60)); jobsWrite = jobsWrite.catch(() => {}).then(() => fs.writeFile(jobsFile, text, { mode: 0o600 })).catch(() => {}); };
  const publicJob = j => ({ ...j });
  const emit = j => { saveJobs(); notify({ type: 'job', job: publicJob(j) }); };

  // ---------- who is connected ----------
  // Whether a key is saved is known without reading the keychain (reading it can make macOS ask the person first).
  const has = k => { try { return keys.has ? !!keys.has(k) : !!keyOf(k); } catch { return false; } };
  const keyOf = k => { try { const v = keys.get(k); return typeof v === 'string' && v ? v : null; } catch { return null; } };
  function mgToken() { if (!prefs.magnificToken) return null; try { return JSON.parse(safeStorage.decryptString(Buffer.from(prefs.magnificToken, 'base64'))); } catch { return null; } }
  function how(id) {
    if (id === 'magnific') return prefs.magnificToken ? 'signin' : has('magnific') ? 'key' : null;
    if (id === 'higgsfield') return signIn.signedIn('higgsfield') ? 'signin' : has('higgsfield.keyId') && has('higgsfield.secret') ? 'key' : null;
    return null;
  }
  // Higgsfield via sign-in runs whatever its MCP tools offer; the list is learnt when a run first lists them.
  let hfPlanModels = null; // Set of model ids, or null when not known yet
  function viaOf(m) {
    const out = [];
    if (m.mg && how('magnific')) out.push('magnific');
    const h = how('higgsfield');
    if (h === 'key' && m.hf) out.push('higgsfield');
    if (h === 'signin' && (!hfPlanModels || hfPlanModels.has(m.id))) out.push('higgsfield');
    return out;
  }
  function state() {
    const models = G.forWindow().map(m => { const full = G.byId(m.id); const live = viaOf(full); return { ...m, via: live.length ? live : m.via, available: live.length > 0 }; });
    if (how('higgsfield') === 'signin') for (const m of models) if (!m.via.includes('higgsfield') && (!hfPlanModels || hfPlanModels.has(m.id))) m.via.push('higgsfield');
    return {
      services: ['magnific', 'higgsfield'].map(id => ({ id, name: NAMES[id], connected: !!how(id), how: how(id), canSignIn: true, canKey: true, balance: balances[id] || null, kinds: id === 'magnific' ? ['image', 'video', 'upscale', 'music', 'sound'] : ['image', 'video'], /* offered by the service but not run from Video Catter yet: shown dimmed in Settings */ soon: id === 'higgsfield' ? ['voice', 'music'] : [], topUp: id === 'magnific' ? 'https://www.magnific.com' : how(id) === 'key' ? 'https://console.higgsfield.ai' : 'https://higgsfield.ai' })).concat([{ id: 'elevenlabs', name: 'ElevenLabs', connected: has('elevenlabs'), how: has('elevenlabs') ? 'key' : null, canSignIn: false, canKey: true, balance: null, kinds: ['voice', 'music', 'sound'], generate: false }]),
      // ElevenLabs (voice, music, sound effects) is listed for Settings only; it makes no pictures or video.
      models, defaults: { ...prefs.defaults }, askAbove: prefs.askAbove, keychain: keys.keychain ? !!keys.keychain() : true
    };
  }
  const pushState = () => notify({ type: 'state', state: state() });

  // ---------- HTTP ----------
  async function headersFor(id) {
    if (id === 'magnific') {
      const t = mgToken();
      if (t) return { authorization: 'Bearer ' + await mgAccess(t) };
      const k = keyOf('magnific'); if (!k) throw plainError('Connect Magnific in Settings > AI and tools first.', { code: 'no_key' });
      return { 'x-magnific-api-key': k };
    }
    const a = keyOf('higgsfield.keyId'), b = keyOf('higgsfield.secret');
    if (!a || !b) throw plainError('Connect Higgsfield in Settings > AI and tools first.', { code: 'no_key' });
    return { authorization: `Key ${a}:${b}` };
  }
  const secretsOf = id => id === 'magnific' ? [keyOf('magnific')] : [keyOf('higgsfield.keyId'), keyOf('higgsfield.secret')];
  async function call(id, p, { method = 'GET', json, signal, timeoutMs = 60e3, extra = {} } = {}) {
    const host = id === 'magnific' ? MG : HF, ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    const stop = () => ctl.abort(); signal?.addEventListener?.('abort', stop, { once: true });
    let r;
    try {
      r = await fetch(host + p, { method, redirect: 'error', signal: ctl.signal, headers: { accept: 'application/json', ...(await headersFor(id)), ...(json ? { 'content-type': 'application/json' } : {}), ...extra }, body: json ? JSON.stringify(json) : undefined });
    } catch (e) {
      if (signal?.aborted) throw aborted(); if (e.plain) throw e;
      throw plainError(`${NAMES[id]} could not be reached. Check your internet connection and try again.`, { code: 'offline' });
    } finally { clearTimeout(t); signal?.removeEventListener?.('abort', stop); }
    say(`${id}: ${method} ${p.split('?')[0]} -> ${r.status}`);
    const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : {}; } catch { body = text.slice(0, 300); }
    if (!r.ok) {
      { // why it was refused, for the diagnostics file: the service's own short reason, never a key or what was sent
        const d = body && typeof body === 'object' ? [body.code || body.error?.code || body.detail?.code, body.message || body.error?.message || body.detail?.message || (typeof body.detail === 'string' ? body.detail : '')] : [/<html|<!doctype/i.test(String(body)) ? 'a web page, not the API' : String(body || '')];
        let why = d.filter(Boolean).join(': ').replace(/\s+/g, ' ').slice(0, 200); for (const k of secretsOf(id)) if (k) why = why.split(k).join('...'); why = why.replace(/[\w-]{24,}/g, '...'); if (why) say(`${id}: refused, ${why}`);
      }
      if (r.status === 403 && /<html|<!doctype/i.test(typeof body === 'string' ? body : '')) throw plainError(`${NAMES[id]} blocked this request before it reached the service. Try again later.`, { code: 'blocked' });
      if (id === 'magnific' && r.status === 422 && body?.code === 'unsupported_by_model') { const v = (body.details?.violations || [])[0]; throw plainError(`This model does not take that${v?.field ? ' (' + String(v.field).slice(0, 40) + ')' : ''}. ${String(v?.message || '').slice(0, 120)}`.trim(), { code: 'rejected' }); }
      if (id === 'magnific' && r.status === 402) { const need = body?.details?.required_credits, have = body?.details?.available_credits; const e = plainError(`Not enough Magnific credits${need ? ` (needs ${need}, you have ${have ?? 0})` : ''}.`, { code: 'no_credits' }); throw e; }
      if (id === 'magnific' && r.status === 403 && /subscription_required|upgrade_required/.test(String(body?.code))) throw plainError('This needs a paid Magnific plan (Premium or above) for API use.', { code: 'plan' });
      throw mapError(id, r.status, body, secretsOf(id).filter(Boolean));
    }
    return body;
  }

  // ---------- Magnific sign-in (device flow) ----------
  let mgSignIn = null;
  async function mgForm(url, form, signal) {
    const r = await fetch(url, { method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(form).toString() });
    const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch { } return { ok: r.ok, status: r.status, body: b };
  }
  async function magnificSignIn() {
    mgSignIn?.abort(); const ctl = new AbortController(); mgSignIn = ctl;
    try {
      const d = await mgForm(MG_AUTH + '/auth/device', { client_id: MG_CLIENT, scope: 'openid offline_access api:read api:write' }, ctl.signal);
      say(`magnific: sign-in start -> ${d.status}`);
      const link = d.body.verification_uri_complete || d.body.verification_uri;
      if (!d.ok || typeof d.body.device_code !== 'string' || typeof link !== 'string' || !link.startsWith('https://')) throw plainError('Magnific sign-in could not start. Try again, or use an API key.', { code: 'no_signin' });
      await openExternal(link);
      const until = Date.now() + Math.min(600, Number(d.body.expires_in) || 600) * 1000; let wait = Math.max(5, Number(d.body.interval) || 5) * 1000;
      while (Date.now() < until) {
        await sleep(wait, ctl.signal);
        const t = await mgForm(MG_AUTH + '/token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: MG_CLIENT, device_code: d.body.device_code }, ctl.signal);
        if (t.ok && typeof t.body.access_token === 'string') {
          if (!safeStorage?.isEncryptionAvailable?.()) throw plainError('The system keychain is not available, so the sign-in cannot be kept.', { code: 'keychain' });
          prefs.magnificToken = safeStorage.encryptString(JSON.stringify({ access: t.body.access_token, refresh: t.body.refresh_token || null, expires: Date.now() + (Number(t.body.expires_in) || 3600) * 1000 })).toString('base64');
          await savePrefs(); say('magnific: signed in'); return true;
        }
        const err = t.body.error;
        if (err === 'slow_down') wait += 5000; else if (err !== 'authorization_pending') throw plainError(err === 'access_denied' ? 'Magnific sign-in was cancelled.' : 'Magnific sign-in did not finish. Try again.', { code: 'cancelled' });
      }
      throw plainError('Magnific sign-in timed out. Try again.', { code: 'timeout' });
    } finally { if (mgSignIn === ctl) mgSignIn = null; }
  }
  async function mgAccess(t) {
    if (Date.now() < t.expires - 60e3) return t.access;
    if (!t.refresh) { prefs.magnificToken = null; await savePrefs(); throw plainError('Your Magnific sign-in has ended. Sign in again in Settings > AI and tools.', { code: 'bad_key' }); }
    const r = await mgForm(MG_AUTH + '/token', { grant_type: 'refresh_token', client_id: MG_CLIENT, refresh_token: t.refresh });
    say(`magnific: refresh -> ${r.status}`);
    if (!r.ok || typeof r.body.access_token !== 'string') { prefs.magnificToken = null; await savePrefs(); pushState(); throw plainError('Your Magnific sign-in has ended. Sign in again in Settings > AI and tools.', { code: 'bad_key' }); }
    const next = { access: r.body.access_token, refresh: r.body.refresh_token || t.refresh, expires: Date.now() + (Number(r.body.expires_in) || 3600) * 1000 };
    prefs.magnificToken = safeStorage.encryptString(JSON.stringify(next)).toString('base64'); await savePrefs(); return next.access;
  }

  // ---------- balance ----------
  async function refreshBalance(id) {
    try {
      if (id === 'magnific' && how('magnific')) { const b = await call('magnific', '/v2/account', { timeoutMs: 20e3 }); const n = b?.data?.credits?.available; if (typeof n === 'number') balances.magnific = { amount: n, unit: 'credits' }; }
    } catch (e) { say(`${id}: balance ${e.code || ''}`); }
    return balances[id] || null;
  }

  // ---------- requests ----------
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  function check(req) {
    if (!req || typeof req !== 'object') throw bad('Nothing to make.');
    const m = G.byId(String(req.model || '')); if (!m) throw bad('Choose a model.');
    if (req.kind && req.kind !== m.kind) throw bad('That model makes ' + (m.kind === 'image' ? 'pictures.' : 'video.'));
    const prompt = typeof req.prompt === 'string' ? req.prompt.trim().slice(0, 4000) : '';
    const src = s => { if (!s) return null; if (typeof s.media === 'string' && s.media.length < 200) return { media: s.media }; if (s.frame && typeof s.frame.media === 'string' && isNum(s.frame.time) && s.frame.time >= 0) return { frame: { media: s.frame.media, time: s.frame.time } }; throw bad('That input is not in this project.'); };
    const start = src(req.start), end = src(req.end);
    const refs = (Array.isArray(req.refs) ? req.refs : []).slice(0, 60).map(r => { if (!['image', 'video', 'audio'].includes(r?.type)) throw bad('Unknown reference.'); return { type: r.type, source: src(r.source) }; });
    if (!prompt && !start && !refs.length) throw bad('Describe what to make.');
    if (start && !m.start) throw bad(`${m.name} does not take a start frame.`);
    if (end && !m.end) throw bad(`${m.name} does not take an end frame.`);
    if (end && !start) throw bad('Add a start frame before an end frame.');
    if ((start || end) && refs.length) throw bad('Use either start and end frames or references, not both.');
    for (const k of ['image', 'video', 'audio']) { const n = refs.filter(r => r.type === k).length; if (n > (m.refs?.[k] || 0)) throw bad(`${m.name} takes at most ${m.refs?.[k] || 0} ${k} reference${(m.refs?.[k] || 0) === 1 ? '' : 's'}.`); }
    if (refs.some(r => r.type === 'audio') && !refs.some(r => r.type !== 'audio') && /seedance-2\.0|minimax/.test(m.id)) throw bad('Add a picture or video reference with the sound.');
    const resolution = m.resolutions.includes(req.resolution) ? req.resolution : m.resolutions[0];
    const aspect = m.aspects.includes(req.aspect) ? req.aspect : m.aspects[0];
    const duration = m.durations ? (m.durations.includes(Number(req.duration)) ? Number(req.duration) : m.durations.includes(5) ? 5 : m.durations[0]) : null;
    const count = m.counts.includes(Number(req.count)) ? Number(req.count) : 1;
    const sound = m.sound ? req.sound !== false : false;
    return { m, prompt, start, end, refs, resolution, aspect, duration, count, sound, draft: req.draft === true };
  }
  function pickVia(m, want) {
    const v = viaOf(m); if (!v.length) { const e = plainError(`Connect ${m.via.map(x => NAMES[x]).join(' or ')} in Settings > AI and tools to use ${m.name}.`, { code: 'no-tool' }); throw e; }
    return v.includes(want) ? want : v[0];
  }
  // The Draft button: a cheaper way to try the same idea.
  function draftOf(r, via) {
    if (!r.draft) return r;
    if (via === 'magnific' && r.m.mg?.draftRes) return { ...r, resolution: 'Draft', draftRes: true };
    const d = r.m.draft && G.byId(r.m.draft);
    if (d && viaOf(d).includes(via)) return { ...r, m: d, resolution: d.resolutions.includes(r.resolution) ? r.resolution : d.resolutions[d.resolutions.length > 1 && d.kind === 'video' ? d.resolutions.findIndex(x => /480|512|720|768/.test(x)) >= 0 ? d.resolutions.findIndex(x => /480|512|720|768/.test(x)) : 0 : 0], aspect: d.aspects.includes(r.aspect) ? r.aspect : d.aspects[0], duration: d.durations ? (d.durations.includes(r.duration) ? r.duration : d.durations[0]) : null, count: 1 };
    const low = r.m.resolutions.find(x => /480|512|1k/.test(x)) || r.m.resolutions[0];
    return { ...r, resolution: low, count: 1 };
  }

  // ---------- inputs: from registered media to what the service takes ----------
  async function localFile(source, kind) {
    if (source.frame) return { file: await frameFile(source.frame.media, source.frame.time), temp: true, kind: 'image' };
    const a = assetFile(source.media); // { path, kind } for a registered asset, or throws
    if (kind === 'image' && a.kind === 'video') return { file: await frameFile(source.media, 0), temp: true, kind: 'image' };
    if (kind !== a.kind && !(kind === 'audio' && a.kind === 'video')) throw bad(`That file is not ${kind === 'image' ? 'a picture' : kind === 'video' ? 'a video' : 'sound'}.`);
    return { file: a.path, temp: false, kind };
  }
  async function bytesFor(source, kind) {
    const f = await localFile(source, kind);
    try {
      if (kind === 'image') return { mime: 'image/jpeg', buf: await sharp(f.file).rotate().resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#000' }).jpeg({ quality: 90 }).toBuffer() };
      const out = await convert(f.file, kind); // video -> mp4 (h264, at most 30 s, 1280 px), audio -> wav (at most 60 s)
      try { return { mime: kind === 'video' ? 'video/mp4' : 'audio/wav', buf: await fs.readFile(out) }; } finally { await fs.unlink(out).catch(() => {}); }
    } finally { if (f.temp) await fs.unlink(f.file).catch(() => {}); }
  }
  // Magnific: a small input goes inline (base64). Its gateway refuses any request over about 16 KB with a web page (403,
  // measured 2026-12-16), so everything else is uploaded first and passed by its creation_id. An upload needs a folder.
  const MG_INLINE = 6 * 1024;
  async function mgFolder(signal) {
    const ok = x => typeof x === 'string' && /^[\w-]{1,64}$/.test(x) ? x : null, ask = async p => { try { return (await call('magnific', p, { signal, timeoutMs: 20e3 }))?.data; } catch (e) { if (e.name === 'AbortError') throw e; return null; } };
    // A private project of the person's own (Personal when it is there), never a shared one.
    const l = await ask('/v2/projects?visibility=private'), all = (Array.isArray(l) ? l : []).filter(x => ok(x?.reference));
    if (all.length) return (all.find(x => /^personal\b/i.test(String(x.name))) || all[0]).reference;
    // No list for this account: what it makes without naming a folder lands in Personal, so the last picture made here tells.
    const last = jobs.find(x => x.via === 'magnific' && /^[\w-]{1,128}$/.test(String(x.service?.creations?.[0] || '')));
    return last ? ok((await ask('/v2/creations/' + last.service.creations[0]))?.folder_reference) : null;
  }
  async function mgInput(source, kind, signal, ctx) {
    const { mime, buf } = await bytesFor(source, kind);
    if ((ctx.inline || 0) + buf.length <= MG_INLINE) { ctx.inline = (ctx.inline || 0) + buf.length; return { base64: buf.toString('base64') }; }
    if (buf.length > 10 * 1024 * 1024) throw bad(`That ${kind} is too large to send to Magnific (over 10 MB after shrinking). Use a shorter clip.`);
    ctx.folder = ctx.folder || await mgFolder(signal);
    if (!ctx.folder) throw plainError('Magnific has no project to put the file in yet. Make one picture from words first, then try again.', { code: 'upload' });
    const bad1 = () => plainError('Magnific did not give a place to upload to. Try again.', { code: 'bad_reply' });
    const up = (await call('magnific', '/v2/uploads', { method: 'POST', json: { mime_type: mime, count: 1, folder_reference: ctx.folder }, signal }))?.data?.uploads?.[0];
    if (typeof up?.upload_url !== 'string' || !up.upload_url.startsWith('https://') || typeof up.path !== 'string' || up.path.length > 400) throw bad1();
    // The signed link gets the bytes only, never the key or the sign-in.
    const stop = AbortSignal.timeout(120e3);
    let put; try { put = await fetch(up.upload_url, { method: 'PUT', headers: { 'content-type': mime }, body: buf, signal: signal ? AbortSignal.any([signal, stop]) : stop, redirect: 'error' }); }
    catch { if (signal?.aborted) throw aborted(); throw plainError('The file could not be sent to Magnific. Try again.', { code: 'upload' }); }
    say(`magnific: upload -> ${put.status}`);
    if (!put.ok) throw plainError('The file could not be sent to Magnific. Try again.', { code: 'upload' });
    const done = (await call('magnific', '/v2/uploads/finalize', { method: 'POST', json: { uploads: [{ path: up.path }], folder_reference: ctx.folder }, signal }))?.data?.results?.[0]?.creation_id;
    if (typeof done !== 'string' || !/^[\w-]{1,128}$/.test(done)) throw bad1();
    return { creation_id: done };
  }
  // Higgsfield: a signed upload link, then the public address is passed to the model.
  async function hfInput(source, kind, signal) {
    const { mime, buf } = await bytesFor(source, kind);
    const r = await call('higgsfield', '/files/generate-upload-url', { method: 'POST', json: { content_type: mime }, signal });
    const up = r?.upload_url, pub = r?.public_url, extra = r?.upload_headers || {};
    if (typeof up !== 'string' || !up.startsWith('https://') || typeof pub !== 'string' || !pub.startsWith('https://')) throw plainError('Higgsfield did not give a place to upload to. Try again.', { code: 'bad_reply' });
    const headers = { 'content-type': mime }; for (const [k, v] of Object.entries(extra)) if (typeof v === 'string' && /^[\w-]{1,64}$/.test(k) && !/^(authorization|cookie)$/i.test(k)) headers[k.toLowerCase()] = v;
    const put = await fetch(up, { method: 'PUT', headers, body: buf, signal, redirect: 'error' });
    say(`higgsfield: upload -> ${put.status}`);
    if (!put.ok) throw plainError('The file could not be sent to Higgsfield. Try again.', { code: 'upload' });
    return pub;
  }

  // ---------- Magnific v2 ----------
  async function mgBody(r, { dry, signal } = {}) {
    const ctx = {};
    const m = r.m, video = m.kind === 'video';
    const b = { prompt: r.prompt || undefined };
    if (video) {
      b.duration = r.duration; b.resolution = r.resolution;
      if (!r.start) b.aspect_ratio = r.aspect; // the shape follows the start frame
      if (m.sound) b.with_sound_effects = r.sound;
      if (r.start) b.keyframes = { start: { type: 'image', ...(dry ? { url: 'https://example.invalid/start.jpg' } : await mgInput(r.start, 'image', signal, ctx)) }, ...(r.end ? { end: { type: 'image', ...(dry ? { url: 'https://example.invalid/end.jpg' } : await mgInput(r.end, 'image', signal, ctx)) } } : {}) };
    } else {
      b.count = r.count; b.aspect_ratio = r.aspect; if (!m.mg.noRes) b.resolution = r.resolution;
    }
    if (r.refs.length && !dry) { b.references = []; for (const x of r.refs) b.references.push({ type: x.type, ...await mgInput(x.source, x.type, signal, ctx) }); }
    return b;
  }
  const mgPath = r => `/v2/${r.m.kind === 'video' ? 'videos' : 'images'}/generate/${r.m.mg.slug}`;
  async function mgEstimate(r) {
    const b = await call('magnific', mgPath(r) + '?dry_run=true', { method: 'POST', json: await mgBody(r, { dry: true }), timeoutMs: 20e3 });
    const credits = r.m.kind === 'video' ? b?.meta?.credits : b?.data?.credits;
    return { amount: typeof credits === 'number' ? credits : null, unit: 'credits', exact: typeof credits === 'number' && b?.data?.certainty !== 'estimate' };
  }
  async function mgRun(job, r, signal) {
    job.status = 'uploading'; emit(job);
    const body = await mgBody(r, { signal });
    job.status = 'queued'; emit(job);
    const sub = await call('magnific', mgPath(r), { method: 'POST', json: body, signal, timeoutMs: 120e3 });
    const ids = (Array.isArray(sub?.data) ? sub.data : [sub?.data]).map(x => x?.creation_id).filter(x => typeof x === 'string' && /^[\w-]{1,128}$/.test(x));
    if (!ids.length) throw plainError('Magnific did not start the job. Try again.', { code: 'bad_reply' });
    job.service = { creations: ids }; emit(job);
    const urls = []; const started = Date.now(), limit = (r.m.kind === 'video' ? 40 : 10) * 60e3;
    for (const id of ids) {
      let wait = 3000;
      for (;;) {
        if (Date.now() - started > limit) throw plainError('Magnific is taking longer than expected. The result will be in your Magnific account.', { code: 'timeout' });
        const c = (await call('magnific', `/v2/creations/${id}`, { signal }))?.data || {};
        const s = String(c.status || '').toLowerCase();
        if (s === 'completed') break;
        if (s === 'failed') throw plainError('Magnific could not make this. Try again or change the prompt.', { code: 'failed' });
        job.status = s === 'processing' ? 'working' : 'queued'; job.progress = Math.min(0.95, (Date.now() - started) / ((r.m.kind === 'video' ? 60 * (r.duration || 5) : 30) * 1000)); emit(job);
        await sleep(wait + Math.floor(Math.random() * 500), signal); wait = Math.min(wait * 1.4, 10000);
      }
      const d = (await call('magnific', `/v2/creations/${id}/download`, { signal }))?.data || {};
      const u = [d.download_url, d.url].find(x => typeof x === 'string' && x.startsWith('https://'));
      if (!u) throw plainError('Magnific finished but sent no file. It is in your Magnific account.', { code: 'bad_reply' });
      urls.push(u);
    }
    refreshBalance('magnific').then(pushState);
    return urls;
  }

  // ---------- Higgsfield developer API ----------
  const HF_SEED_RES = { '480p': '480p', '720p': '720p', '1080p': '1080p', '4K': '4k' };
  async function hfBuild(r, { dry, signal } = {}) {
    const m = r.m, R = m.hf.route, url = async (s, k) => dry ? 'https://example.invalid/input.' + (k === 'image' ? 'jpg' : k === 'video' ? 'mp4' : 'wav') : hfInput(s, k, signal);
    const prompt = r.prompt || undefined, refsOf = async k => { const out = []; for (const x of r.refs.filter(x => x.type === k)) out.push(await url(x.source, k)); return out; };
    const tier = { '720p': 'std', '1080p': 'pro', '4K': '4k' }[r.resolution] || 'pro';
    if (R === 'seedance') {
      if (m.hf.v === '2.5' && r.resolution === '4K') throw bad('4K is not offered for Seedance 2.5 on Higgsfield. Choose 1080p or run it on Magnific.');
      const base = `bytedance/seedance-${m.hf.v}/`, common = { duration: r.duration, resolution: HF_SEED_RES[r.resolution] || '720p', generate_audio: r.sound };
      if (r.refs.length) { const image_urls = await refsOf('image'), video_urls = await refsOf('video'), audio_urls = await refsOf('audio'); return { path: base + 'reference-to-video', json: { prompt, ...common, aspect_ratio: r.aspect, ...(image_urls.length ? { image_urls } : {}), ...(video_urls.length ? { video_urls } : {}), ...(audio_urls.length ? { audio_urls } : {}) } }; }
      if (r.start) return { path: base + 'image-to-video', json: { prompt, ...common, image_url: await url(r.start, 'image'), ...(r.end ? { end_image_url: await url(r.end, 'image') } : {}) } };
      return { path: base + 'text-to-video', json: { prompt, ...common, aspect_ratio: r.aspect } };
    }
    const sound = r.sound ? 'on' : 'off';
    if (R === 'kling3') return r.start ? { path: `kling-video/v3.0/${tier}/image-to-video`, json: { prompt, duration: r.duration, sound, image_url: await url(r.start, 'image'), ...(r.end ? { last_image_url: await url(r.end, 'image') } : {}) } } : { path: `kling-video/v3.0/${tier}/text-to-video`, json: { prompt, duration: r.duration, sound, aspect_ratio: r.aspect } };
    if (R === 'klingO3') {
      if (r.refs.some(x => x.type === 'video')) return { path: 'kling-video/o3/video-reference', json: { prompt, video_urls: await refsOf('video'), image_urls: await refsOf('image'), mode: tier === '4k' ? 'pro' : tier, duration: Math.min(10, r.duration), aspect_ratio: r.aspect } };
      if (r.refs.length) return { path: 'kling-video/o3/image-reference', json: { prompt, image_urls: await refsOf('image'), mode: tier, duration: r.duration, sound, aspect_ratio: r.aspect } };
      return { path: 'kling-video/o3/first-last-frame', json: { prompt, mode: tier, duration: r.duration, sound, ...(r.start ? { first_frame_url: await url(r.start, 'image') } : { aspect_ratio: r.aspect }), ...(r.end ? { last_frame_url: await url(r.end, 'image') } : {}) } };
    }
    if (R === 'klingTurbo') return r.start ? { path: 'kling-video/v3.0-turbo/image-to-video', json: { prompt, duration: r.duration, resolution: r.resolution, image_url: await url(r.start, 'image') } } : { path: 'kling-video/v3.0-turbo/text-to-video', json: { prompt, duration: r.duration, resolution: r.resolution, aspect_ratio: r.aspect } };
    if (R === 'kling26') return r.start ? { path: 'kling-video/v2.6/pro/image-to-video', json: { prompt, duration: r.duration, sound, image_url: await url(r.start, 'image') } } : { path: 'kling-video/v2.6/pro/text-to-video', json: { prompt, duration: r.duration, sound, aspect_ratio: r.aspect } };
    if (R === 'kling25') return r.start ? { path: 'kling-video/v2.5-turbo/pro/image-to-video', json: { prompt, duration: r.duration, image_url: await url(r.start, 'image') } } : { path: 'kling-video/v2.5-turbo/pro/text-to-video', json: { prompt, duration: r.duration } };
    if (R === 'h3') {
      if (r.refs.length) { const image_urls = await refsOf('image'), video_urls = await refsOf('video'), audio_urls = await refsOf('audio'); return { path: 'minimax/h3/reference-to-video', json: { prompt, duration: r.duration, ...(image_urls.length ? { image_urls } : {}), ...(video_urls.length ? { video_urls } : {}), ...(audio_urls.length ? { audio_urls } : {}) } }; }
      if (r.start) return { path: 'minimax/h3/image-to-video', json: { prompt, duration: r.duration, image_url: await url(r.start, 'image'), ...(r.end ? { end_image_url: await url(r.end, 'image') } : {}) } };
      return { path: 'minimax/h3/text-to-video', json: { prompt, duration: r.duration, aspect_ratio: r.aspect, ...(r.resolution === '2K' ? { resolution: '2K' } : {}) } };
    }
    if (R === 'hailuo') { if (r.end) throw bad('Higgsfield does not take an end frame for Hailuo 2.3. Run it on Magnific.'); return r.start ? { path: 'minimax/hailuo-2.3/standard/image-to-video', json: { prompt, duration: r.duration, image_url: await url(r.start, 'image') } } : { path: 'minimax/hailuo-2.3/standard/text-to-video', json: { prompt, duration: r.duration } }; }
    throw bad('That model does not run on Higgsfield.');
  }
  const clean = o => JSON.parse(JSON.stringify(o));
  async function hfEstimate(r) {
    const { path: p, json } = await hfBuild(r, { dry: true });
    const b = await call('higgsfield', '/estimate/' + p, { method: 'POST', json: clean(json), timeoutMs: 20e3 });
    const usd = Number(b?.usd);
    return { amount: Number.isFinite(usd) ? usd : null, unit: 'usd', exact: Number.isFinite(usd) && !r.start && !r.refs.length };
  }
  async function hfRun(job, r, signal) {
    job.status = 'uploading'; emit(job);
    const { path: p, json } = await hfBuild(r, { signal });
    job.status = 'queued'; emit(job);
    const sub = await call('higgsfield', '/' + p, { method: 'POST', json: clean(json), signal, extra: { 'idempotency-key': randomUUID() } });
    const id = sub?.request_id; if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) throw plainError('Higgsfield did not start the job. Try again.', { code: 'bad_reply' });
    job.service = { request: id }; emit(job);
    let wait = 2000, b = sub; const started = Date.now();
    for (;;) {
      const s = String(b?.status || '').toLowerCase();
      if (s === 'completed') break;
      if (s === 'failed') throw plainError('Higgsfield could not make this. Nothing was charged. Try again or change the prompt.', { code: 'failed' });
      if (s === 'nsfw') throw plainError('Higgsfield declined this under its content rules. Nothing was charged.', { code: 'declined' });
      if (s === 'canceled' || s === 'cancelled') throw plainError('The Higgsfield job was cancelled.', { code: 'canceled' });
      if (Date.now() - started > 40 * 60e3) throw plainError('Higgsfield is taking longer than expected. Try again later.', { code: 'timeout' });
      job.status = s === 'in_progress' ? 'working' : 'queued'; job.progress = Math.min(0.95, (Date.now() - started) / (60 * (r.duration || 5) * 1000)); emit(job);
      try { await sleep(wait + Math.floor(Math.random() * 500), signal); }
      catch (e) { call('higgsfield', `/requests/${id}/cancel`, { method: 'POST', timeoutMs: 10e3 }).catch(() => {}); throw e; }
      b = await call('higgsfield', `/requests/${id}/status`, { signal }); wait = Math.min(wait * 1.5, 10000);
    }
    const urls = []; const add = v => { const u = typeof v === 'string' ? v : v?.url; if (typeof u === 'string' && u.startsWith('https://') && !urls.includes(u)) urls.push(u); };
    (b.images || []).forEach(add); add(b.image); add(b.video); (b.videos || []).forEach(add);
    if (!urls.length) throw plainError('Higgsfield finished but sent no file. Try again.', { code: 'bad_reply' });
    return urls;
  }

  // ---------- Higgsfield sign-in (hosted MCP) ----------
  // Unverified: Higgsfield does not publish its MCP tool names. The tools are listed and the generation tool is chosen
  // by name and input fields; the model is matched against the tool's own list of model names.
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  async function mcpTools() {
    const tools = await signIn.tools('higgsfield');
    const pick = kind => tools.find(t => new RegExp(kind === 'video' ? '(generate|create).*video|video.*(generate|create)' : '(generate|create).*(image|picture|photo)|(image|picture).*(generate|create)', 'i').test(t.name + ' ' + (t.description || '').slice(0, 80)) && t.inputSchema?.properties?.prompt);
    const modelsOf = t => { const p = t?.inputSchema?.properties || {}; const f = p.model || p.model_id || p.model_name; return Array.isArray(f?.enum) ? f.enum.map(String) : null; };
    const v = pick('video'), i = pick('image'), status = tools.find(t => /(status|result|get).*(job|generation|request)|(job|generation).*(status|result)/i.test(t.name));
    const known = new Set();
    for (const [t, kind] of [[v, 'video'], [i, 'image']]) { const list = modelsOf(t); if (!t) continue; for (const m of G.MODELS.filter(x => x.kind === kind)) if (!list || list.some(x => norm(x).includes(norm(m.name).replace(/^gptimage/, 'gptimage')) || norm(m.name).includes(norm(x)) || norm(x) === norm(m.id))) known.add(m.id); }
    hfPlanModels = known;
    return { video: v, image: i, status, modelsOf };
  }
  const urlsIn = obj => { const out = []; const walk = v => { if (typeof v === 'string') { for (const u of v.match(/https:\/\/[^\s"'<>)\]]+/g) || []) if (/\.(mp4|mov|webm|png|jpe?g|webp)(\?|$)/i.test(u) && !out.includes(u)) out.push(u); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; walk(obj); return out; };
  async function mcpRun(job, r, signal) {
    job.status = 'queued'; emit(job);
    const T = await mcpTools(), tool = T[r.m.kind];
    if (!tool) throw plainError(`Your Higgsfield sign-in does not offer ${r.m.kind === 'video' ? 'video' : 'picture'} generation to apps. Use a Higgsfield API key or Magnific.`, { code: 'unavailable' });
    const props = tool.inputSchema?.properties || {}, list = T.modelsOf(tool), args = { prompt: r.prompt };
    const mf = props.model ? 'model' : props.model_id ? 'model_id' : props.model_name ? 'model_name' : null;
    if (mf) { const v = list ? list.find(x => norm(x).includes(norm(r.m.name)) || norm(r.m.name).includes(norm(x))) : r.m.id; if (!v) throw plainError(`${r.m.name} is not offered through your Higgsfield sign-in.`, { code: 'unavailable' }); args[mf] = v; }
    for (const [k, v] of [['aspect_ratio', r.aspect], ['duration', r.duration], ['resolution', r.resolution]]) if (props[k] && v != null) args[k] = v;
    if (r.start || r.refs.length) throw plainError('Start frames and references need a Higgsfield API key or Magnific for now.', { code: 'unavailable' });
    let res = await signIn.call('higgsfield', tool.name, args, { signal });
    let urls = urlsIn(res?.structuredContent || res?.content); const started = Date.now();
    const jobId = (JSON.stringify(res?.structuredContent || res?.content || '').match(/"(?:job_id|request_id|id|generation_id)"\s*:\s*"([\w-]{4,128})"/) || [])[1];
    while (!urls.length && T.status && jobId) {
      if (Date.now() - started > 40 * 60e3) throw plainError('Higgsfield is taking longer than expected.', { code: 'timeout' });
      job.status = 'working'; emit(job); await sleep(5000, signal);
      const sp = T.status.inputSchema?.properties || {}, key = Object.keys(sp).find(k => /id/.test(k)) || 'id';
      res = await signIn.call('higgsfield', T.status.name, { [key]: jobId }, { signal });
      if (/fail|error|nsfw/i.test(JSON.stringify(res?.structuredContent || '').slice(0, 400)) && !urlsIn(res).length) throw plainError('Higgsfield could not make this.', { code: 'failed' });
      urls = urlsIn(res?.structuredContent || res?.content);
    }
    if (!urls.length) throw plainError('Higgsfield answered without a file. Check your Higgsfield library.', { code: 'bad_reply' });
    return urls;
  }

  // ---------- downloads ----------
  async function save(urls, job) {
    const sub = path.join(dir, job.via); await fs.mkdir(sub, { recursive: true }); const real = await fs.realpath(sub);
    const base = (job.prompt || job.kind).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || job.kind;
    const out = [];
    for (let i = 0; i < urls.length && i < 8; i++) {
      const u = new URL(urls[i]); if (u.protocol !== 'https:') continue;
      const r = await fetch(u, { redirect: 'follow' }); if (!r.ok) throw plainError('The result could not be downloaded. It is in your account on ' + NAMES[job.via] + '.', { code: 'download' });
      const type = String(r.headers.get('content-type') || ''), ext = /video\/quicktime/.test(type) ? '.mov' : /video/.test(type) ? '.mp4' : /png/.test(type) ? '.png' : /webp/.test(type) ? '.webp' : /jpe?g/.test(type) ? '.jpg' : (path.extname(u.pathname).toLowerCase().match(/^\.(mp4|mov|webm|png|jpe?g|webp)$/)?.[0] || (job.kind === 'video' ? '.mp4' : '.png'));
      const file = path.join(real, `${base}-${randomUUID().slice(0, 6)}${ext}`), tmp = file + '.part', h = await fs.open(tmp, 'w'); let n = 0;
      try { for await (const chunk of r.body) { n += chunk.length; if (n > 2e9) throw plainError('The result is too large.', { code: 'download' }); await h.write(chunk); } } finally { await h.close(); }
      await fs.rename(tmp, file);
      out.push({ ...(await register(file)), name: (job.prompt || job.modelName).slice(0, 60), generated: job.via });
    }
    return out;
  }

  // ---------- jobs ----------
  async function estimate(req) {
    const r0 = check(req), via = pickVia(r0.m, req.via), r = draftOf(r0, via);
    let e;
    if (via === 'magnific') e = await mgEstimate(r);
    else if (how('higgsfield') === 'key') e = await hfEstimate(r);
    else e = { amount: null, unit: 'credits', exact: false };
    if (e.amount == null) e = { ...e, amount: r.m.from?.[via] ?? null, exact: false };
    const bal = via === 'magnific' ? (balances.magnific || await refreshBalance('magnific')) : null;
    const enough = bal && e.amount != null && e.unit === bal.unit ? bal.amount >= e.amount : null;
    let cheaper = [];
    if (enough === false) cheaper = G.MODELS.filter(x => x.kind === r.m.kind && x.id !== r.m.id && viaOf(x).includes(via) && x.from?.[via] != null && x.from[via] <= bal.amount).sort((a, b) => a.from[via] - b.from[via]).slice(0, 3).map(x => ({ model: x.id, label: x.name, amount: x.from[via] }));
    return { via, model: r.m.id, amount: e.amount, unit: e.unit, exact: e.exact, balance: bal ? bal.amount : null, enough, cheaper };
  }
  const active = () => jobs.filter(j => !['done', 'failed', 'stopped'].includes(j.status)).length;
  async function start(req) {
    const r0 = check(req), via = pickVia(r0.m, req.via), r = draftOf(r0, via);
    if (active() >= 4) throw bad('Four runs are already going. Wait for one to finish.');
    const place = req.place && typeof req.place === 'object' && ['after', 'gap', 'replace'].includes(req.place.type) ? { type: req.place.type, clipId: String(req.place.clipId || '').slice(0, 100) || undefined, before: req.place.before ? String(req.place.before).slice(0, 100) : undefined, after: req.place.after ? String(req.place.after).slice(0, 100) : undefined } : null;
    const job = { id: 'g' + randomUUID().slice(0, 12), kind: r.m.kind, model: r.m.id, modelName: r.m.name + (r.draftRes ? ' (draft)' : ''), via, how: how(via), prompt: r.prompt, status: 'queued', progress: null, error: null, media: [], amount: null, unit: via === 'higgsfield' && how(via) === 'key' ? 'usd' : 'credits', startedAt: Date.now(), endedAt: null, request: clean({ ...req, place: undefined }), place, /* made for one step (a filled background, a storyboard picture): the window does not add it to the open project */ ...(req.quiet === true ? { quiet: true } : {}), projectId: typeof req.projectId === 'string' ? req.projectId.slice(0, 100) : null };
    jobs.unshift(job); jobs = jobs.slice(0, 60); emit(job);
    const ctl = new AbortController(); running.set(job.id, ctl);
    (async () => {
      try {
        const urls = via === 'magnific' ? await mgRun(job, r, ctl.signal) : how('higgsfield') === 'signin' ? await mcpRun(job, r, ctl.signal) : await hfRun(job, r, ctl.signal);
        job.status = 'saving'; job.progress = 0.97; emit(job);
        job.media = await save(urls, job); job.status = 'done'; job.progress = 1;
      } catch (e) {
        job.status = e.code === 'aborted' ? 'stopped' : 'failed'; job.error = e.code === 'aborted' ? null : (e.plain || 'Something went wrong. Try again.');
        say(`job ${job.model} ${job.status}: ${e.code || ''}`);
      } finally { job.endedAt = Date.now(); running.delete(job.id); emit(job); }
    })();
    return { jobId: job.id };
  }

  const methods = {
    state: async () => { await Promise.all([refreshBalance('magnific')]); return state(); },
    estimate, start,
    jobs: () => jobs.map(publicJob),
    cancel: id => { running.get(String(id))?.abort(); return true; },
    remove: id => { jobs = jobs.filter(j => j.id !== id || running.has(j.id)); saveJobs(); return true; },
    retry: id => { const j = jobs.find(x => x.id === id); if (!j) throw bad('That run is gone.'); return start({ ...j.request, place: j.place, projectId: j.projectId, quiet: j.quiet }); },
    setDefaults: d => { for (const k of ['image', 'video']) { const m = d && G.byId(d[k]); if (m && m.kind === k) prefs.defaults[k] = m.id; } savePrefs(); const s = state(); notify({ type: 'state', state: s }); return s; },
    setAskAbove: n => { prefs.askAbove = n === null ? null : Math.max(0, Math.min(1e9, Number(n) || 0)); savePrefs(); return state(); },
    signIn: async id => { if (id === 'magnific') await magnificSignIn(); else if (id === 'higgsfield') { await signIn.signIn('higgsfield'); signIn.resetTools('higgsfield'); hfPlanModels = null; mcpTools().catch(e => say('higgsfield tools: ' + (e.code || ''))).finally(pushState); } else throw bad('Unknown service.'); await refreshBalance(id); const s = state(); pushState(); return s; },
    cancelSignIn: () => { mgSignIn?.abort(); signIn.cancel(); return true; },
    signOut: async id => { if (id === 'magnific') { prefs.magnificToken = null; await savePrefs(); } else if (id === 'higgsfield') { await signIn.signOut('higgsfield'); hfPlanModels = null; } else throw bad('Unknown service.'); delete balances[id]; const s = state(); pushState(); return s; },
    setKey: async (id, values) => { await keys.connect(id, values); if (id === 'elevenlabs') { const s = state(); pushState(); return s; } if (id === 'magnific') { const ok = await refreshBalance('magnific'); if (!ok) { try { await call('magnific', '/v2/account', { timeoutMs: 20e3 }); } catch (e) { await keys.disconnect(id); throw e; } } } const s = state(); pushState(); return s; },
    removeKey: async id => { await keys.disconnect(id); delete balances[id]; const s = state(); pushState(); return s; },
    frame: async (assetId, seconds) => { const f = await frameFile(String(assetId), Math.max(0, Number(seconds) || 0)); const sub = path.join(dir, 'frames'); await fs.mkdir(sub, { recursive: true }); const out = path.join(await fs.realpath(sub), 'frame-' + randomUUID().slice(0, 8) + '.png'); await fs.rename(f, out).catch(async () => { await fs.copyFile(f, out); await fs.unlink(f).catch(() => {}); }); return register(out); }
  };
  return { load, methods, state };
}
module.exports = { createGenHost };
