'use strict';
// Google (Gemini) connection for "Draft with AI", through the Gemini API's REST interface (generateContent).
// No SDK is needed: one POST per turn. Nothing is stored on Google's side by this app; the conversation is
// kept here and resent each turn, with the model's own replies passed back unchanged (they can carry
// "thought signatures" that Gemini 3 needs to keep its reasoning between turns).
const providers = require('./providers.cjs');
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
// Text models that can take tools; image, speech, embedding, live and robotics models are left out.
const usable = m => (m.supportedGenerationMethods || []).includes('generateContent') && /^models\/gemini-/.test(m.name || '') && !/image|tts|audio|embedding|live|robotics|computer|banana|veo|imagen/i.test(m.name);

function plainError(status, body) {
  const g = body?.error || {}, reason = (g.details || []).map(d => d.reason).filter(Boolean).join(' '), text = String(g.message || '');
  const e = Object.assign(Error('Gemini API error ' + status + ' ' + (g.status || '')), { status });
  const plain = t => Object.assign(e, { plain: t });
  if (/API_KEY_INVALID|API key not valid|API_KEY/i.test(reason + ' ' + text) || status === 401 || g.status === 'UNAUTHENTICATED') return plain('Google did not accept this API key. Check it in Settings > AI and tools.');
  if (status === 403 || g.status === 'PERMISSION_DENIED') return plain('This Google key is not allowed to use that model, or the Gemini API is not switched on for its project. Choose another model in Settings > AI and tools.');
  if (status === 404 || g.status === 'NOT_FOUND') return plain('Google does not know that model. Press “Check key and load models” in Settings > AI and tools and choose one from the list.');
  if (status === 429 || g.status === 'RESOURCE_EXHAUSTED') return plain(/quota|billing/i.test(text) ? 'This Google key has used up its quota. Check billing in Google AI Studio, then try again.' : 'Google is limiting requests for this key right now. Wait a minute and try again.');
  if (status === 400) return plain('Google refused the request: ' + text.slice(0, 240));
  if (status >= 500) return plain('Google is having problems right now. Try again in a few minutes.');
  return plain('Google answered with an error (' + status + '). Try again.');
}

function create({ apiKey, model, baseURL, maxRetries = 2, fetch: doFetch = globalThis.fetch }) {
  const base = (baseURL || BASE).replace(/\/$/, '');
  // The key goes in a header, never in the address, so it cannot end up in logs that record addresses.
  async function call(method, pathname, body, signal) {
    for (let attempt = 0; ; attempt++) {
      let res;
      try { res = await doFetch(base + pathname, { method, signal, headers: { 'x-goog-api-key': apiKey, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
      catch (e) {
        if (e?.name === 'AbortError' || signal?.aborted) throw Object.assign(Error('Stopped.'), { plain: 'Stopped.' });
        if (attempt < maxRetries) { await new Promise(r => setTimeout(r, 800 * 2 ** attempt)); continue; }
        throw Object.assign(Error('Gemini API unreachable'), { plain: 'Google could not be reached. Check your internet connection and try again.' });
      }
      const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : {}; } catch { }
      if (res.ok && data) return data;
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) { await new Promise(r => setTimeout(r, 1000 * 2 ** attempt)); continue; }
      throw res.ok ? Object.assign(Error('bad answer'), { plain: 'Google sent an answer the app could not read. Try again.' }) : plainError(res.status, data);
    }
  }
  return {
    async models() {
      const out = []; let token = '';
      for (let page = 0; page < 10; page++) {
        const data = await call('GET', '/models?pageSize=1000' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
        for (const m of data.models || []) if (usable(m)) out.push({ id: m.name.replace(/^models\//, ''), name: m.displayName ? m.displayName + ' · ' + m.name.replace(/^models\//, '') : m.name.replace(/^models\//, '') });
        token = data.nextPageToken; if (!token) break;
      }
      return out;
    },
    start({ system, tools, prompt, signal, history = [], tail = '', images = [] }) {
      const contents = [...providers.turns(history).map(h => ({ role: h.role === 'ai' ? 'model' : 'user', parts: [{ text: h.text }] })), { role: 'user', parts: [...images.map(i => ({ inlineData: { mimeType: i.mimeType, data: i.data } })), { text: prompt }, ...(tail ? [{ text: tail }] : [])] }];
      const own = new Set(), declarations = tools.map(t => ({ name: t.name, description: t.description, parametersJsonSchema: t.inputSchema }));
      return {
        async next(results) {
          if (results && results.length) {
            const parts = [];
            for (const r of results) {
              parts.push({ functionResponse: { ...(own.has(r.id) ? { id: r.id } : {}), name: r.name, response: r.isError ? { error: r.text } : { result: r.text } } });
              // A frame the model asked for travels as a picture next to the answers.
              if (r.image) parts.push({ text: 'The frame returned by ' + r.name + ':' }, { inlineData: { mimeType: r.image.mimeType, data: r.image.data } });
            }
            contents.push({ role: 'user', parts });
          }
          const data = await call('POST', '/models/' + encodeURIComponent(model) + ':generateContent', { systemInstruction: { parts: [{ text: system }] }, contents, tools: [{ functionDeclarations: declarations }] }, signal);
          const usage = { input: data.usageMetadata?.promptTokenCount || 0, output: (data.usageMetadata?.candidatesTokenCount || 0) + (data.usageMetadata?.thoughtsTokenCount || 0) };
          if (data.promptFeedback?.blockReason) return { text: '', calls: [], stop: 'refused', usage };
          const cand = (data.candidates || [])[0];
          if (!cand) return { text: '', calls: [], stop: 'refused', usage };
          const content = cand.content || { role: 'model', parts: [] };
          contents.push({ role: 'model', parts: content.parts || [] }); // unchanged, thought signatures and all
          const parts = content.parts || [];
          const calls = parts.filter(p => p.functionCall).map((p, i) => { if (p.functionCall.id) own.add(p.functionCall.id); return { id: p.functionCall.id || 'local-' + contents.length + '-' + i, name: p.functionCall.name, args: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : null }; });
          const text = parts.filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('').trim();
          const reason = cand.finishReason || 'STOP';
          const refused = /SAFETY|BLOCKLIST|PROHIBITED|SPII|RECITATION/.test(reason), cut = reason === 'MAX_TOKENS';
          return { text, calls: refused || cut ? [] : calls, stop: refused ? 'refused' : cut ? 'length' : calls.length ? 'tools' : 'done', usage };
        }
      };
    }
  };
}
providers.register('gemini', options => create(options));
module.exports = { create, usable, plainError };
