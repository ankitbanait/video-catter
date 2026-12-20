'use strict';
// Clients for the paid media services a person can connect with their own keys: ElevenLabs (sound, music, voice),
// Higgsfield (pictures, video) and Magnific (sound, music, pictures, upscaling).
// (Named media-providers.cjs because providers.cjs is the "Draft with AI" chat-model registry.)
//
// Main process only. Rules this file keeps (SECURITY.md, rule 7 and 8):
// - keys come from the injected keyStore (safeStorage-backed, see keys.cjs) at the moment of a call and are only ever
//   sent, in a header, to that service's own fixed https host. Addresses a service hands back (status links, upload
//   links, result links) never get a key.
// - log lines carry the service, method, path (no query) and HTTP status only: never keys, headers or bodies.
// - every error the person may see is a short plain sentence (`err.plain`, also `err.message`) with no key in it.
//
// createProviders({ keyStore, fetch, download, log, timing }) where
//   keyStore  { get(name), set(name, value), remove(name) }, sync or async; names are listed in PROVIDERS[].fields[].key
//   fetch     WHATWG fetch (injected so tests make no network calls)
//   download  (url, targetFile, { signal }) => Promise; the main process streams the file to disk
//   log       (line) => void
//   timing    optional { sleep(ms, signal), now(), random() } for tests
//
// Research the shapes below follow: docs.elevenlabs.io, docs.higgsfield.ai, docs.magnific.com, read 2026-12-12.
// Places the docs left open are marked "Unverified" and the code accepts several shapes there.
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const SETTINGS = 'Settings > AI and tools';
const PROVIDERS = [
  { id: 'elevenlabs', name: 'ElevenLabs', host: 'https://api.elevenlabs.io', keyPage: 'elevenlabs.io > Developers > API keys',
    fields: [{ key: 'elevenlabs', label: 'API key' }], capabilities: ['sound', 'music', 'voice'],
    note: 'The free plan does not allow commercial use and asks you to credit elevenlabs.io.' },
  { id: 'higgsfield', name: 'Higgsfield', host: 'https://api.higgsfield.ai', keyPage: 'console.higgsfield.ai > API keys',
    fields: [{ key: 'higgsfield.keyId', label: 'Key ID' }, { key: 'higgsfield.secret', label: 'Key secret' }], capabilities: ['image', 'video'],
    note: 'The Higgsfield developer API has its own prepaid balance; plan credits from the Higgsfield app do not apply.' },
  { id: 'magnific', name: 'Magnific', host: 'https://api.magnific.com', keyPage: 'magnific.com > Organization > API keys',
    fields: [{ key: 'magnific', label: 'API key' }], capabilities: ['sound', 'music', 'image', 'upscale'],
    note: 'Magnific (formerly the Freepik API) spends your Magnific credits. Result links expire after 30 minutes, so files are saved right away.' },
  /* 0.20 (phase 6): talking avatars, with the person's own HeyGen key (API v3, developers.heygen.com, read 2026-12-21).
     Only avatars already on the person's HeyGen account are used; the app creates none (HeyGen collects consent for a
     digital twin itself). */
  { id: 'heygen', name: 'HeyGen', host: 'https://api.heygen.com', keyPage: 'app.heygen.com > Settings > API',
    fields: [{ key: 'heygen', label: 'API key' }], capabilities: ['avatar'],
    note: 'Spends your HeyGen API credits. Uses only the avatars on your HeyGen account; use an avatar of a real person only with that person\'s consent.' }
];
const CAPABILITIES = ['sound', 'music', 'voice', 'image', 'video', 'upscale', 'avatar'];
// Who is asked first for each kind of work.
const PRIORITY = { image: ['higgsfield', 'magnific'], video: ['higgsfield', 'magnific'], upscale: ['magnific', 'higgsfield'], sound: ['elevenlabs', 'magnific'], music: ['elevenlabs', 'magnific'], voice: ['elevenlabs', 'magnific'], avatar: ['heygen'] };
const meta = id => PROVIDERS.find(p => p.id === id);

// ---------- errors ----------
function plainError(plain, extra = {}) { const e = Error(plain); e.plain = plain; Object.assign(e, extra); return e; }
const bad = text => plainError(text, { code: 'invalid_argument' });
function aborted() { const e = plainError('Stopped.', { code: 'aborted' }); e.name = 'AbortError'; return e; }

// Pulls a short code and message out of the error shapes these services use:
// ElevenLabs {detail:{type,code,message,status}} or FastAPI {detail:[{msg}]} or {detail:"..."};
// Higgsfield {detail:"..."}; Magnific v1 {message,invalid_params}; Magnific v2 {code,message,details}.
function errorInfo(body) {
  if (!body || typeof body !== 'object') return { code: '', message: typeof body === 'string' ? body : '' };
  const d = body.detail;
  if (d && typeof d === 'object' && !Array.isArray(d)) return { code: String(d.code || d.status || d.type || ''), message: String(d.message || '') };
  if (Array.isArray(d)) return { code: 'validation_error', message: d.map(x => x?.msg || '').filter(Boolean).join('; ') };
  if (typeof d === 'string') return { code: '', message: d };
  const inv = Array.isArray(body.invalid_params) ? body.invalid_params.map(x => x?.reason || x?.name || '').filter(Boolean).join('; ') : '';
  return { code: String(body.code || body.error?.code || ''), message: String(body.message || body.error?.message || inv || '') };
}
function mapError(id, status, body, secrets) {
  const name = meta(id).name, { code, message } = errorInfo(body), c = code.toLowerCase(), m = message.toLowerCase();
  const detail = () => { let s = message.replace(/\s+/g, ' ').trim(); for (const k of secrets) if (k && k.length >= 4) s = s.split(k).join('...'); s = s.slice(0, 140); return s ? ` (${s})` : ''; };
  const credits = /insufficient_credits|quota_exceeded|insufficient.?balance|not enough credits/.test(c + ' ' + m);
  const extra = { status, code: c || 'http_' + status, provider: id };
  if (status === 402 || credits || (id === 'higgsfield' && status === 403)) return plainError(`Your ${name} account is out of credits.` + (id === 'higgsfield' ? ' The developer API has its own balance at console.higgsfield.ai.' : ''), { ...extra, code: 'no_credits' });
  if (status === 401) return plainError(`The ${name} key was refused. Check it in ${SETTINGS}.`, { ...extra, code: 'bad_key' });
  if (status === 403) {
    if (/subscription_required|feature_not_available|upgrade_required|magnific_api_disabled/.test(c)) return plainError(`Your ${name} plan does not include this. It needs a paid plan with API access.`, { ...extra, code: 'plan' });
    return plainError(`The ${name} key is not allowed to do this. Check the key's permissions on ${name}, or use another key in ${SETTINGS}.`, { ...extra, code: 'forbidden' });
  }
  if (status === 429) return plainError(`${name} is busy right now. Try again shortly.`, { ...extra, code: 'busy' });
  if (status === 451) return plainError(`${name} declined this request under its content rules. Try different words.`, { ...extra, code: 'declined' });
  if (status === 458) return plainError(`Your ${name} plan does not include this. It needs a paid plan with API access.`, { ...extra, code: 'plan' });
  if (status === 404) return plainError(/voice/.test(c + m) ? `That ${name} voice was not found. Choose another voice.` : `${name} could not find what was asked for${detail()}.`, extra);
  if (status === 423 || status === 428 || (status === 503 && /disabled|admission/.test(c + m))) return plainError(`That ${name} model is not available right now. Try again later or choose another model.`, { ...extra, code: 'unavailable' });
  if (status === 400 || status === 409 || status === 422) return plainError(`${name} did not accept the request${detail()}.`, { ...extra, code: 'rejected' });
  if (status >= 500) return plainError(`${name} is having trouble right now. Try again in a few minutes.`, { ...extra, code: 'server' });
  return plainError(`${name} returned an error (HTTP ${status}).`, extra);
}

// ---------- argument checks ----------
const isNum = v => typeof v === 'number' && Number.isFinite(v);
function text(v, label, min, max) {
  if (typeof v !== 'string') throw bad(`Write the ${label} as text.`);
  const s = v.trim(); if (s.length < min) throw bad(min > 1 ? `The ${label} needs at least ${min} characters.` : `Write the ${label} first.`);
  if (s.length > max) throw bad(`Keep the ${label} under ${max.toLocaleString('en-US')} characters.`);
  return s;
}
function num(v, label, min, max, unit = 'seconds') { if (!isNum(v) || v < min || v > max) throw bad(`The ${label} must be between ${min} and ${max} ${unit}.`); return v; }
const optNum = (v, ...a) => v === undefined || v === null ? undefined : num(v, ...a);
function bool(v, label) { if (v === undefined) return undefined; if (typeof v !== 'boolean') throw bad(`${label} must be on or off.`); return v; }
function https(v, label) {
  let u; try { u = new URL(v); } catch { throw bad(`The ${label} is not a web address.`); }
  if (u.protocol !== 'https:' || typeof v !== 'string' || v.length > 4096) throw bad(`The ${label} must be an https address.`);
  return v;
}
function target(v) {
  if (typeof v !== 'string' || !path.isAbsolute(v) || v.includes('\0') || v.length > 1024) throw bad('Choose where to save the result.');
  return v;
}
// "a.mp3" -> "a.mp3", "a-2.mp3", ... for services that return several files.
const numbered = (file, i) => i === 0 ? file : file.slice(0, file.length - path.extname(file).length) + '-' + (i + 1) + path.extname(file);
function checkSignal(signal) { if (signal !== undefined && signal !== null && typeof signal.aborted !== 'boolean') throw bad('That is not a stop signal.'); return signal || undefined; }
function checkTimeout(v, def, max = 60 * 60e3) { if (v === undefined) return def; if (!isNum(v) || v < 1 || v > max) throw bad('That waiting time is out of range.'); return v; }
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const MODEL_PATH = /^[a-z0-9][a-z0-9._-]{0,63}(\/[a-z0-9][a-z0-9._-]{0,63}){1,4}$/i;

// ---------- timing ----------
function defaultSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(aborted());
    const t = setTimeout(() => { signal?.removeEventListener?.('abort', stop); resolve(); }, ms);
    const stop = () => { clearTimeout(t); reject(aborted()); };
    signal?.addEventListener?.('abort', stop, { once: true });
  });
}

function createProviders({ keyStore, fetch, download, log = () => {}, timing = {} } = {}) {
  if (!keyStore || typeof keyStore.get !== 'function') throw Error('createProviders needs a keyStore.');
  if (typeof fetch !== 'function') throw Error('createProviders needs fetch.');
  const sleep = timing.sleep || defaultSleep, now = timing.now || Date.now, random = timing.random || Math.random;
  const say = line => { try { log(line); } catch { } };

  async function keysOf(id) {
    const out = {};
    for (const f of meta(id).fields) { let v; try { v = await keyStore.get(f.key); } catch (e) { throw plainError(`The saved ${meta(id).name} key could not be read. Enter it again in ${SETTINGS}.`, { code: 'keychain' }); } if (typeof v !== 'string' || !v) throw plainError(`Add your ${meta(id).name} key in ${SETTINGS} first.`, { code: 'no_key', provider: id }); out[f.key] = v; }
    return out;
  }
  const secretsOf = k => Object.values(k);
  function authHeaders(id, k) {
    if (id === 'elevenlabs') return { 'xi-api-key': k.elevenlabs };
    if (id === 'higgsfield') return { authorization: `Key ${k['higgsfield.keyId']}:${k['higgsfield.secret']}` };
    if (id === 'heygen') return { 'x-api-key': k.heygen };
    return { 'x-magnific-api-key': k.magnific };
  }

  // One request with its own time limit, joined to the caller's stop signal.
  async function send(id, { url, method = 'GET', headers = {}, body, signal, timeoutMs, secrets = [], expect = 'json', logPath }) {
    if (signal?.aborted) throw aborted();
    const ctl = new AbortController(); let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
    const onStop = () => ctl.abort(); signal?.addEventListener?.('abort', onStop, { once: true });
    const started = now(); let res;
    try {
      res = await fetch(url, { method, headers, body, signal: ctl.signal, redirect: 'error' });
    } catch (e) {
      clearTimeout(timer); signal?.removeEventListener?.('abort', onStop);
      if (signal?.aborted) { say(`${id}: ${method} ${logPath} stopped`); throw aborted(); }
      if (timedOut) { say(`${id}: ${method} ${logPath} timed out`); throw plainError(`${meta(id).name} took too long to answer. Try again.`, { code: 'timeout', provider: id }); }
      say(`${id}: ${method} ${logPath} failed to connect`);
      throw plainError(`${meta(id).name} could not be reached. Check your internet connection and try again.`, { code: 'offline', provider: id });
    }
    try {
      say(`${id}: ${method} ${logPath} -> ${res.status} (${Math.max(0, now() - started)} ms)`);
      const type = String(res.headers?.get?.('content-type') || '');
      if (res.status < 200 || res.status > 299) {
        let parsed = null; try { const t = await res.text(); try { parsed = JSON.parse(t); } catch { parsed = t.slice(0, 500); } } catch { }
        throw mapError(id, res.status, parsed, secrets);
      }
      if (expect === 'none') return { status: res.status };
      if (expect === 'audio') {
        if (/json|text\//i.test(type)) throw plainError(`${meta(id).name} sent back a message instead of sound. Try again.`, { code: 'bad_reply', provider: id });
        const buf = Buffer.from(await res.arrayBuffer()); if (!buf.length) throw plainError(`${meta(id).name} sent back an empty file. Try again.`, { code: 'bad_reply', provider: id });
        return { status: res.status, body: buf, headers: res.headers };
      }
      const t = await res.text(); let parsed; try { parsed = t ? JSON.parse(t) : {}; } catch { throw plainError(`${meta(id).name} sent back an answer the app could not read. Try again.`, { code: 'bad_reply', provider: id }); }
      return { status: res.status, body: parsed };
    } catch (e) {
      if (signal?.aborted) throw aborted();
      if (timedOut && !e.plain) throw plainError(`${meta(id).name} took too long to answer. Try again.`, { code: 'timeout', provider: id });
      throw e;
    } finally { clearTimeout(timer); signal?.removeEventListener?.('abort', onStop); }
  }
  // A call to the service's own host, with the key.
  async function api(id, p, opts = {}) {
    const k = await keysOf(id), u = meta(id).host + p, json = opts.json !== undefined;
    return send(id, { ...opts, url: u, logPath: p.split('?')[0], secrets: secretsOf(k), timeoutMs: opts.timeoutMs || 30e3,
      headers: { accept: opts.expect === 'audio' ? 'audio/mpeg' : 'application/json', ...authHeaders(id, k), ...(json ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) },
      body: json ? JSON.stringify(opts.json) : opts.body });
  }

  // Polls a job: 2 s first wait, x1.5 each time, at most 10 s, plus up to 0.5 s of jitter (Higgsfield's documented
  // schedule, used for Magnific too). Stops on a finished or failed state, the overall deadline or the stop signal.
  async function pollJob(id, { first, get, state, signal, timeoutMs, onCancel, onProgress }) {
    const deadline = now() + timeoutMs; let wait = 2000, body = first;
    try {
      for (;;) {
        const s = state(body);
        if (s.done) return body;
        if (s.failed) throw s.failed;
        try { onProgress?.(s.status); } catch { }
        if (now() + wait > deadline) throw plainError(`${meta(id).name} is taking longer than expected. Try again later.`, { code: 'timeout', provider: id });
        await sleep(wait + Math.floor(random() * 500), signal);
        if (signal?.aborted) throw aborted();
        body = (await get()).body;
        wait = Math.min(wait * 1.5, 10000);
      }
    } catch (e) { if (onCancel && (e.code === 'aborted' || e.code === 'timeout')) await onCancel().catch(() => {}); throw e; }
  }
  async function saveAll(id, urls, file, signal) {
    if (typeof download !== 'function') throw Error('createProviders needs download to save results.');
    const files = [];
    for (let i = 0; i < urls.length; i++) {
      if (signal?.aborted) throw aborted();
      const f = numbered(file, i);
      try { await download(urls[i], f, { signal }); } catch (e) { if (signal?.aborted) throw aborted(); say(`${id}: saving a result failed`); throw plainError(`The ${meta(id).name} result could not be saved. Try again.`, { code: 'download', provider: id }); }
      files.push(f);
    }
    return files;
  }

  // ========== ElevenLabs ==========
  const EL_SPEECH_MODELS = { eleven_multilingual_v2: 10000, eleven_v3: 5000, eleven_flash_v2_5: 40000, eleven_turbo_v2_5: 40000 };
  // Unverified: the docs say language_code is enforced only by models that support it and others answer with an error.
  // eleven_multilingual_v2 detects the language from the text, so the code is sent only to the newer models.
  const EL_LANGUAGE_MODELS = new Set(['eleven_v3', 'eleven_flash_v2_5', 'eleven_turbo_v2_5']);
  const elevenlabs = {
    async check({ signal } = {}) {
      try {
        const r = await api('elevenlabs', '/v1/user', { signal: checkSignal(signal), timeoutMs: 20e3 });
        const sub = r.body?.subscription || {};
        return { ok: true, plan: typeof sub.tier === 'string' ? sub.tier : undefined, freePlan: sub.tier === 'free' };
      } catch (e) {
        // A key limited to some endpoints may not read the account: it still works.
        if (e.status === 403) return { ok: true, restricted: true, message: 'The key works, but it cannot read account details.' };
        if (e.code === 'aborted') throw e;
        return { ok: false, message: e.plain || e.message };
      }
    },
    async soundEffect({ text: t, seconds, loop, promptInfluence, signal, timeoutMs } = {}) {
      t = text(t, 'sound description', 1, 2500); // ElevenLabs lists no limit; 2,500 is what Magnific allows for the same model
      seconds = optNum(seconds, 'sound length', 0.5, 30); loop = bool(loop, 'Loop'); promptInfluence = optNum(promptInfluence, 'prompt influence', 0, 1, '');
      const json = { text: t, model_id: 'eleven_text_to_sound_v3', ...(seconds !== undefined ? { duration_seconds: seconds } : {}), ...(loop !== undefined ? { loop } : {}), ...(promptInfluence !== undefined ? { prompt_influence: promptInfluence } : {}) };
      return (await api('elevenlabs', '/v1/sound-generation?output_format=mp3_44100_128', { method: 'POST', json, expect: 'audio', signal: checkSignal(signal), timeoutMs: checkTimeout(timeoutMs, 60e3) })).body;
    },
    async music({ prompt, seconds, instrumental, signal, timeoutMs } = {}) {
      prompt = text(prompt, 'music description', 1, 4000); // limit not documented
      seconds = num(seconds, 'music length', 3, 300); instrumental = bool(instrumental, 'Instrumental');
      const json = { prompt, music_length_ms: Math.round(seconds * 1000), ...(instrumental !== undefined ? { force_instrumental: instrumental } : {}) };
      return (await api('elevenlabs', '/v1/music?output_format=mp3_44100_128', { method: 'POST', json, expect: 'audio', signal: checkSignal(signal), timeoutMs: checkTimeout(timeoutMs, 300e3) })).body;
    },
    async speech({ text: t, voiceId, language = 'en', model = 'eleven_multilingual_v2', signal, timeoutMs } = {}) {
      if (!Object.hasOwn(EL_SPEECH_MODELS, model)) throw bad('Choose one of the listed ElevenLabs voice models.');
      t = text(t, 'text to speak', 1, EL_SPEECH_MODELS[model]);
      if (typeof voiceId !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(voiceId)) throw bad('Choose a voice first.');
      if (language !== 'en' && language !== 'hi') throw bad('The language must be English or Hindi.');
      const json = { text: t, model_id: model, ...(EL_LANGUAGE_MODELS.has(model) ? { language_code: language } : {}) };
      return (await api('elevenlabs', `/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, { method: 'POST', json, expect: 'audio', signal: checkSignal(signal), timeoutMs: checkTimeout(timeoutMs, Math.min(300e3, 60e3 + t.length * 20)) })).body;
    },
    async voices({ search, signal, timeoutMs } = {}) {
      if (search !== undefined) search = text(search, 'search', 1, 100);
      const out = []; let token = '';
      for (let page = 0; page < 10; page++) { // at most 1,000 voices
        const q = new URLSearchParams({ page_size: '100', ...(search ? { search } : {}), ...(token ? { next_page_token: token } : {}) });
        const b = (await api('elevenlabs', '/v2/voices?' + q, { signal: checkSignal(signal), timeoutMs: checkTimeout(timeoutMs, 30e3) })).body;
        for (const v of Array.isArray(b?.voices) ? b.voices : []) if (typeof v?.voice_id === 'string') out.push({ id: v.voice_id, name: String(v.name || v.voice_id).slice(0, 100), category: typeof v.category === 'string' ? v.category : undefined, previewUrl: typeof v.preview_url === 'string' && v.preview_url.startsWith('https://') ? v.preview_url : undefined, labels: v.labels && typeof v.labels === 'object' ? v.labels : {} });
        if (!b?.has_more || typeof b.next_page_token !== 'string' || !b.next_page_token) break; token = b.next_page_token;
      }
      return out;
    }
  };

  // ========== Higgsfield ==========
  const HF_ASPECTS = ['9:16', '16:9', '4:3', '3:4', '1:1', '2:3', '3:2'];
  const HF_VIDEO_ASPECTS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'];
  // Finished-request outputs: images[].url, image.url, video.url, videos[].url, audio.url, audios[].url, possibly
  // wrapped in data/output/result (Unverified: the wrappers are a guess; the bare fields are documented).
  function hfUrls(b) {
    const urls = [], add = v => { const u = typeof v === 'string' ? v : v?.url; if (typeof u === 'string' && u.startsWith('https://') && !urls.includes(u)) urls.push(u); };
    for (const o of [b, b?.data, b?.output, b?.result]) {
      if (!o || typeof o !== 'object') continue;
      for (const k of ['images', 'videos', 'audios']) if (Array.isArray(o[k])) o[k].forEach(add);
      for (const k of ['image', 'video', 'audio']) if (o[k]) add(o[k]);
    }
    return urls;
  }
  const hfStatus = b => String(b?.status || b?.data?.status || '').toLowerCase();
  const hfId = b => b?.request_id || b?.id || b?.data?.request_id || b?.data?.id;
  async function hfRun(model, json, { signal, timeoutMs, onProgress, target: file }) {
    signal = checkSignal(signal);
    const sub = await api('higgsfield', '/' + model, { method: 'POST', json, headers: { 'idempotency-key': randomUUID() }, signal });
    const requestId = hfId(sub.body);
    if (typeof requestId !== 'string' || !ID.test(requestId)) throw plainError('Higgsfield did not start the job. Try again.', { code: 'bad_reply', provider: 'higgsfield' });
    const done = await pollJob('higgsfield', {
      first: sub.body, signal, timeoutMs, onProgress,
      get: () => api('higgsfield', `/requests/${requestId}/status`, { signal }),
      state: b => {
        const s = hfStatus(b);
        if (s === 'completed') return { done: true };
        if (s === 'failed') return { failed: plainError('Higgsfield could not make this. Nothing was charged. Try again or change the prompt.', { code: 'failed', provider: 'higgsfield' }) };
        if (s === 'nsfw') return { failed: plainError('Higgsfield declined this under its content rules. Nothing was charged. Try different words.', { code: 'declined', provider: 'higgsfield' }) };
        if (s === 'canceled' || s === 'cancelled') return { failed: plainError('The Higgsfield job was cancelled.', { code: 'canceled', provider: 'higgsfield' }) };
        return { status: s || 'queued' };
      },
      // Cancelling only works while the job is still queued; best effort, without the caller's (already stopped) signal.
      onCancel: () => api('higgsfield', `/requests/${requestId}/cancel`, { method: 'POST', expect: 'none', timeoutMs: 10e3 })
    });
    const urls = hfUrls(done);
    if (!urls.length) throw plainError('Higgsfield finished but sent no file. Try again.', { code: 'bad_reply', provider: 'higgsfield' });
    // Links last 7 days; the caller may save them now by passing a target.
    return { requestId, urls, ...(file ? { files: await saveAll('higgsfield', urls, file, signal) } : {}) };
  }
  const higgsfield = {
    async check({ signal } = {}) {
      // No key-check endpoint is documented; the Soul style list is free. Unverified with a real key.
      try { await api('higgsfield', '/v1/text2image/soul-styles', { signal: checkSignal(signal), timeoutMs: 20e3 }); return { ok: true }; }
      catch (e) { if (e.code === 'aborted') throw e; if (e.code === 'no_credits') return { ok: true, message: e.plain }; return { ok: false, message: e.plain || e.message }; }
    },
    async image({ prompt, aspect = '1:1', model = 'higgsfield-ai/soul/standard', signal, timeoutMs, onProgress, target: file } = {}) {
      prompt = text(prompt, 'picture description', 1, 2500);
      if (!HF_ASPECTS.includes(aspect)) throw bad('Choose one of the listed picture shapes.');
      if (typeof model !== 'string' || !MODEL_PATH.test(model) || /^(requests|files|v1)\//.test(model)) throw bad('That is not a Higgsfield model name.');
      // Unverified: the Soul page and the OpenAPI file list different optional fields (batch_size/720p vs
      // num_images/2K), so only the two fields both agree on are sent.
      return hfRun(model, { prompt, aspect_ratio: aspect }, { signal, timeoutMs: checkTimeout(timeoutMs, 10 * 60e3), onProgress, target: file === undefined ? undefined : target(file) });
    },
    async video({ prompt, imageUrl, seconds, aspect, model, sound, signal, timeoutMs, onProgress, target: file } = {}) {
      prompt = text(prompt, 'video description', 1, 2500);
      if (imageUrl !== undefined) https(imageUrl, 'picture address');
      sound = bool(sound, 'Sound');
      if (aspect !== undefined && !HF_VIDEO_ASPECTS.includes(aspect)) throw bad('Choose one of the listed video shapes.');
      let json;
      if (model === undefined && imageUrl) { model = 'kling-video/v3.0/pro/image-to-video'; json = { image_url: imageUrl, prompt, duration: Math.round(optNum(seconds, 'video length', 3, 15) ?? 5), sound: sound === true ? 'on' : 'off' }; }
      else if (model === undefined) { model = 'bytedance/seedance-2.5/text-to-video'; json = { prompt, duration: Math.round(optNum(seconds, 'video length', 4, 30) ?? 5), ...(aspect ? { aspect_ratio: aspect } : {}), generate_audio: sound === true }; }
      else {
        if (typeof model !== 'string' || !MODEL_PATH.test(model) || /^(requests|files|v1)\//.test(model)) throw bad('That is not a Higgsfield model name.');
        // Other models: the common fields only. Unverified per model; some reject unknown fields.
        json = { prompt, ...(imageUrl ? { image_url: imageUrl } : {}), ...(seconds !== undefined ? { duration: Math.round(num(seconds, 'video length', 1, 30)) } : {}), ...(aspect ? { aspect_ratio: aspect } : {}) };
      }
      return hfRun(model, json, { signal, timeoutMs: checkTimeout(timeoutMs, 30 * 60e3), onProgress, target: file === undefined ? undefined : target(file) });
    },
    // Puts a local picture, sound or clip where Higgsfield can read it; returns the public address to pass as imageUrl.
    async uploadFile(buffer, mime, { signal, timeoutMs } = {}) {
      const types = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'audio/wav', 'audio/x-wav', 'video/mp4'];
      if (!Buffer.isBuffer(buffer) || !buffer.length) throw bad('There is no file to send.');
      if (buffer.length > 200 * 1024 * 1024) throw bad('The file is too large to send (over 200 MB).'); // Higgsfield's own limit is not documented
      if (!types.includes(mime)) throw bad('Higgsfield takes JPEG, PNG, WebP or GIF pictures, WAV sound or MP4 video.');
      signal = checkSignal(signal);
      const r = (await api('higgsfield', '/files/generate-upload-url', { method: 'POST', json: { content_type: mime }, signal })).body;
      const up = r?.upload_url ?? r?.data?.upload_url, pub = r?.public_url ?? r?.data?.public_url, extra = r?.upload_headers ?? r?.data?.upload_headers ?? {};
      try { https(up, 'upload address'); https(pub, 'file address'); } catch { throw plainError('Higgsfield did not give a place to upload to. Try again.', { code: 'bad_reply', provider: 'higgsfield' }); }
      // The signed upload link gets the bytes and the headers Higgsfield asked for, never the key.
      const headers = { 'content-type': mime };
      for (const [k, v] of Object.entries(extra && typeof extra === 'object' ? extra : {})) if (typeof v === 'string' && /^[\w-]{1,64}$/.test(k) && !/^(authorization|cookie|x-magnific-api-key|xi-api-key)$/i.test(k)) headers[k.toLowerCase()] = v;
      const u = new URL(up);
      await send('higgsfield', { url: up, method: 'PUT', headers, body: buffer, signal, timeoutMs: checkTimeout(timeoutMs, 10 * 60e3), expect: 'none', logPath: `${u.host}${u.pathname.length > 40 ? u.pathname.slice(0, 40) + '...' : u.pathname}` });
      return pub;
    }
  };

  // ========== Magnific (v1 task API, works for every key type) ==========
  const MG_STATUS = b => String(b?.data?.status || b?.status || '').toUpperCase();
  const MG_ID = b => b?.data?.task_id || b?.task_id || b?.data?.id;
  // Unverified: docs show data.generated[] as a list of links; objects with a url are accepted too.
  const mgUrls = b => { const g = b?.data?.generated ?? b?.generated ?? []; return (Array.isArray(g) ? g : []).map(x => typeof x === 'string' ? x : x?.url).filter(u => typeof u === 'string' && u.startsWith('https://')); };
  async function mgRun(base, json, { signal, timeoutMs, onProgress, target: file }) {
    signal = checkSignal(signal); file = target(file);
    const sub = await api('magnific', base, { method: 'POST', json, signal });
    const taskId = MG_ID(sub.body);
    if (typeof taskId !== 'string' || !ID.test(taskId)) throw plainError('Magnific did not start the job. Try again.', { code: 'bad_reply', provider: 'magnific' });
    const done = await pollJob('magnific', {
      first: sub.body, signal, timeoutMs, onProgress,
      get: () => api('magnific', `${base}/${taskId}`, { signal }),
      state: b => {
        const s = MG_STATUS(b);
        if (s === 'COMPLETED') return { done: true };
        if (s === 'FAILED') return { failed: plainError('Magnific could not make this. Try again or change the description.', { code: 'failed', provider: 'magnific' }) };
        return { status: s.toLowerCase() || 'created' };
      }
    });
    const urls = mgUrls(done);
    if (!urls.length) throw plainError('Magnific finished but sent no file. Try again.', { code: 'bad_reply', provider: 'magnific' });
    // Links expire 30 minutes after the job ends, so the files are saved now.
    return { taskId, urls, files: await saveAll('magnific', urls, file, signal) };
  }
  // Unverified: Mystic's aspect names are not in the research notes; these are the names the Freepik API used.
  const MG_ASPECTS = { '1:1': 'square_1_1', '16:9': 'widescreen_16_9', '9:16': 'social_story_9_16', '4:3': 'classic_4_3', '3:4': 'traditional_3_4', '3:2': 'standard_3_2', '2:3': 'portrait_2_3', '21:9': 'film_horizontal_21_9', '4:5': 'social_post_4_5' };
  const magnific = {
    async check({ signal } = {}) {
      signal = checkSignal(signal);
      try {
        const b = (await api('magnific', '/v2/account', { signal, timeoutMs: 20e3 })).body?.data || {};
        return { ok: true, api: 'v2', plan: typeof b.plan?.tier === 'string' ? b.plan.tier : undefined, credits: isNum(b.credits?.available) ? b.credits.available : undefined };
      } catch (e) {
        if (e.code === 'aborted') throw e;
        // Developer pay-as-you-go keys work on v1 only; whether v2 answers 401 or 403 for them is not documented,
        // so any refusal of v2 is checked again with a free v1 call (listing sound-effect tasks).
        if (![401, 403, 428, 458].includes(e.status)) return { ok: false, message: e.plain || e.message };
        try { await api('magnific', '/v1/ai/sound-effects', { signal, timeoutMs: 20e3 }); return { ok: true, api: 'v1', message: 'The key works with the Magnific v1 API only.' }; }
        catch (e2) { if (e2.code === 'aborted') throw e2; return { ok: false, message: e2.plain || e2.message }; }
      }
    },
    async soundEffect({ text: t, seconds, loop, promptInfluence, target: file, signal, timeoutMs, onProgress } = {}) {
      t = text(t, 'sound description', 1, 2500); seconds = num(seconds, 'sound length', 0.5, 22); loop = bool(loop, 'Loop'); promptInfluence = optNum(promptInfluence, 'prompt influence', 0, 1, '');
      // Unverified: the output format (mp3 or wav) is not stated.
      return mgRun('/v1/ai/sound-effects', { text: t, duration_seconds: seconds, ...(loop !== undefined ? { loop } : {}), ...(promptInfluence !== undefined ? { prompt_influence: promptInfluence } : {}) }, { signal, timeoutMs: checkTimeout(timeoutMs, 3 * 60e3), onProgress, target: file });
    },
    // Google Lyria 3 ("clip" up to about 30 s, "pro" for longer). Unverified: the API takes no length, so `seconds` only
    // picks the model and the track may be shorter or longer. The v1 ElevenLabs music page was missing (404).
    async music({ prompt, seconds = 30, target: file, signal, timeoutMs, onProgress } = {}) {
      prompt = text(prompt, 'music description', 10, 2000); seconds = num(seconds, 'music length', 5, 300);
      return mgRun('/v1/ai/music-generation/lyria-3', { prompt, model: seconds <= 30 ? 'clip' : 'pro' }, { signal, timeoutMs: checkTimeout(timeoutMs, 10 * 60e3), onProgress, target: file });
    },
    async image({ prompt, aspect = '1:1', target: file, signal, timeoutMs, onProgress } = {}) {
      prompt = text(prompt, 'picture description', 1, 4000);
      if (!Object.hasOwn(MG_ASPECTS, aspect)) throw bad('Choose one of the listed picture shapes.');
      return mgRun('/v1/ai/mystic', { prompt, aspect_ratio: MG_ASPECTS[aspect] }, { signal, timeoutMs: checkTimeout(timeoutMs, 10 * 60e3), onProgress, target: file });
    },
    // Creative upscaler. `image` is the picture's bytes (sent as base64, original encoding kept). `imageUrl` is passed
    // in the same field; Unverified: the docs only describe base64 for v1, so a Buffer is the safe choice.
    async upscale({ image, imageUrl, scale = 2, optimizedFor = 'standard', target: file, signal, timeoutMs, onProgress } = {}) {
      if ((image === undefined) === (imageUrl === undefined)) throw bad('Give one picture to upscale.');
      let data;
      if (image !== undefined) { if (!Buffer.isBuffer(image) || !image.length) throw bad('There is no picture to upscale.'); if (image.length > 20 * 1024 * 1024) throw bad('The picture is too large to upscale (over 20 MB).'); data = image.toString('base64'); }
      else data = https(imageUrl, 'picture address');
      if (![2, 4, 8, 16].includes(scale)) throw bad('Upscale by 2, 4, 8 or 16 times.');
      const kinds = ['standard', 'soft_portraits', 'hard_portraits', 'art_n_illustration', 'videogame_assets', 'nature_n_landscapes', 'films_n_photography', '3d_renders', 'science_fiction_n_horror'];
      if (!kinds.includes(optimizedFor)) throw bad('Choose one of the listed picture kinds.');
      return mgRun('/v1/ai/image-upscaler', { image: data, scale_factor: scale + 'x', optimized_for: optimizedFor }, { signal, timeoutMs: checkTimeout(timeoutMs, 20 * 60e3), onProgress, target: file });
    }
  };

  // ========== HeyGen (API v3) ==========
  const HG_ASPECTS = ['16:9', '9:16', '4:5', '5:4', '1:1'];
  const list = (b, map) => (Array.isArray(b?.data) ? b.data : []).map(map).filter(Boolean);
  const heygen = {
    async check({ signal } = {}) {
      try { await api('heygen', '/v3/avatars/looks?limit=1', { signal: checkSignal(signal), timeoutMs: 20e3 }); return { ok: true }; }
      catch (e) { throw e; } /* a refused key is not saved */
    },
    // the person's own avatars first, then HeyGen's stock avatars
    async avatars({ ownership = 'private', signal } = {}) {
      if (!['private', 'public'].includes(ownership)) throw bad('Choose your avatars or HeyGen\'s.');
      const r = await api('heygen', '/v3/avatars/looks?limit=50&ownership=' + ownership, { signal: checkSignal(signal) });
      return list(r.body, a => typeof a?.id === 'string' && ID.test(a.id) ? { id: a.id, name: String(a.name || 'Avatar').slice(0, 80), preview: typeof a.preview_image_url === 'string' && /^https:\/\//.test(a.preview_image_url) ? a.preview_image_url : '', kind: String(a.avatar_type || ''), status: a.status ? String(a.status) : '' } : null);
    },
    async voices({ type = 'private', language, signal } = {}) {
      if (!['private', 'public'].includes(type)) throw bad('Choose your voices or HeyGen\'s.');
      const q = '/v3/models/audio/voices?limit=100&type=' + type + (type === 'public' && typeof language === 'string' && /^[A-Za-z -]{2,30}$/.test(language) ? '&language=' + encodeURIComponent(language) : '');
      const r = await api('heygen', q, { signal: checkSignal(signal) });
      return list(r.body, v => typeof v?.voice_id === 'string' && ID.test(v.voice_id) && (!v.status || v.status === 'ACTIVE') ? { id: v.voice_id, name: String(v.name || 'Voice').slice(0, 80) } : null);
    },
    // a talking-avatar video from a script, saved to `target`
    async video({ avatarId, voiceId, script, aspect = '9:16', target: file, signal, timeoutMs, onProgress } = {}) {
      if (typeof avatarId !== 'string' || !ID.test(avatarId)) throw bad('Choose an avatar.');
      if (voiceId !== undefined && (typeof voiceId !== 'string' || !ID.test(voiceId))) throw bad('Choose a voice.');
      script = text(script, 'script', 1, 5000); if (!HG_ASPECTS.includes(aspect)) throw bad('Choose one of the listed shapes.'); file = target(file); signal = checkSignal(signal);
      const json = { type: 'avatar', avatar_id: avatarId, script, ...(voiceId ? { voice_id: voiceId } : {}), aspect_ratio: aspect, title: 'Video Catter ' + randomUUID().slice(0, 8) };
      const first = await api('heygen', '/v3/videos', { method: 'POST', json, signal });
      const id = first.body?.data?.video_id; if (typeof id !== 'string' || !ID.test(id)) throw plainError('HeyGen did not start the video. Try again.', { code: 'bad_reply', provider: 'heygen' });
      const get = () => api('heygen', '/v3/videos/' + id, { signal });
      const done = await pollJob('heygen', { first: (await get()).body, get, signal, timeoutMs: checkTimeout(timeoutMs, 30 * 60e3), onProgress,
        state: b => { const d = b?.data || {}, st = String(d.status || '').toLowerCase(); return st === 'completed' ? { done: true } : st === 'failed' ? { failed: plainError('HeyGen could not make the video' + (d.failure_message ? ' (' + String(d.failure_message).slice(0, 140) + ')' : '') + '.', { code: 'failed', provider: 'heygen' }) } : { status: st || 'waiting' }; } });
      const url = done?.data?.video_url; if (typeof url !== 'string' || !/^https:\/\//.test(url)) throw plainError('HeyGen finished but sent no video. Try again.', { code: 'bad_reply', provider: 'heygen' });
      const [saved] = await saveAll('heygen', [url], file, signal);
      return { file: saved, videoId: id, seconds: Number(done.data.duration) || null };
    }
  };

  const clients = { elevenlabs, higgsfield, magnific, heygen };
  async function connected(id) { try { await keysOf(id); return true; } catch { return false; } }
  return {
    elevenlabs, higgsfield, magnific, heygen,
    get(id) { if (!Object.hasOwn(clients, id)) throw bad('Unknown service.'); return clients[id]; },
    // Connected services that can do this kind of work, best first.
    async which(capability) {
      if (!CAPABILITIES.includes(capability)) throw bad('Unknown kind of work.');
      const out = [];
      for (const id of PRIORITY[capability]) if (meta(id).capabilities.includes(capability) && await connected(id)) out.push(id);
      return out;
    },
    // What Settings may show: connected or not, and the last four characters of each saved value.
    async status() {
      const out = {};
      for (const p of PROVIDERS) { const hints = {}; let all = true; for (const f of p.fields) { let v = null; try { v = await keyStore.get(f.key); } catch { } if (typeof v === 'string' && v) hints[f.key] = v.slice(-4); else all = false; } out[p.id] = { connected: all, hints }; }
      return out;
    },
    // Saves the values for one service: { 'higgsfield.keyId': '...', 'higgsfield.secret': '...' }.
    async connect(id, values) {
      const p = meta(id); if (!p) throw bad('Unknown service.');
      if (!values || typeof values !== 'object') throw bad('Paste the key first.');
      const clean = {};
      for (const f of p.fields) { const v = typeof values[f.key] === 'string' ? values[f.key].trim() : ''; if (v.length < 8 || v.length > 400 || /\s/.test(v)) throw bad(`That does not look like your ${p.name} ${f.label.replace(/^[A-Z][a-z]/, m => m.toLowerCase())}. Paste the whole value, with no spaces.`); clean[f.key] = v; }
      for (const [k, v] of Object.entries(clean)) await keyStore.set(k, v);
      return true;
    },
    async disconnect(id) { const p = meta(id); if (!p) throw bad('Unknown service.'); for (const f of p.fields) await keyStore.remove(f.key); return true; }
  };
}

module.exports = { createProviders, PROVIDERS, CAPABILITIES, PRIORITY, mapError, plainError };
