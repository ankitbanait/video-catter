'use strict';
// 0.19.1: Antigravity writes a style film's storyboard by itself. When a film waits for its assistant, Antigravity is
// running and Video Catter is connected in it (Settings > AI and tools), the app asks the running Antigravity, through
// the local agent API Antigravity documents for its own agents, to start one conversation with the same line the page
// offers to copy. Antigravity calls Video Catter's tools through the connector like any assistant. Only 127.0.0.1 is
// called; the address and token come from Antigravity's own file in ~/.gemini/antigravity/daemon and are never shown.
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const { said } = require('./opencode-writer.cjs');

const MODEL = 'pro', TIERS = ['flash_lite', 'flash', 'pro']; // 0.21: the tier is set per task in routing.cjs
async function findHub(home = os.homedir()) {
  const dir = path.join(home, '.gemini', 'antigravity', 'daemon');
  const names = (await fs.readdir(dir).catch(() => [])).filter(n => /^hub_\d+\.json$/.test(n));
  const hubs = [];
  for (const n of names) {
    try {
      const h = JSON.parse(await fs.readFile(path.join(dir, n), 'utf8')), st = await fs.stat(path.join(dir, n));
      if (!Number.isInteger(h.pid) || !Number.isInteger(h.httpPort) || h.httpPort < 1 || h.httpPort > 65535 || typeof h.csrfToken !== 'string') continue;
      try { process.kill(h.pid, 0); } catch { continue; } // only a running Antigravity
      hubs.push({ port: h.httpPort, token: h.csrfToken, at: st.mtimeMs });
    } catch { }
  }
  return hubs.sort((a, b) => b.at - a.at)[0] || null;
}

// Antigravity hands pictures to helper chats and goes idle while it waits for them, so idle alone does not mean done:
// it is done once idle for `settle` in a row, or idle after `saved()` says the film has what it asked for.
/* Antigravity runs with its own permissions (the other assistants are held to Video Catter's tools by the app), so every job says what is off limits. */
const GUARD = ' Use only the Video Catter tools. Do not run shell commands, download files, or create or change projects or anything else on this computer.';
const guarded = text => /Do not run shell commands|run shell commands, download files/.test(text) ? text : text + GUARD;

/* 0.20: when Antigravity's usage limit is reached it refuses a new conversation at once and goes idle without ever
   running. Waiting the full `settle` for that wasted minutes per film, and a batch kept asking for two hours. Now a
   conversation that is idle for `quick` and never ran fails at once, and new requests are held for `pause`. */
const LIMIT = 'Antigravity stopped without starting. Its usage limit may be reached: check Antigravity, then try again.';
const HELD = 'Antigravity reached its usage limit a few minutes ago, so nothing was sent. Try again later or pick another assistant.';
function createAntigravityWriter({ find = findHub, fetch: get = globalThis.fetch, log = () => {}, minutes = 30, every = 5000, settle = 120000, quick = 20000, pause = 600000, now = () => Date.now(), answersDir = null }) {
  const runs = new Map(); let heldUntil = 0;
  async function call(hub, method, body) {
    const r = await get('http://127.0.0.1:' + hub.port + '/product.v1.ConversationService/' + method, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'x-antigravity-csrf-token': hub.token }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Error('Antigravity: ' + String(j.message || j.code || r.status).slice(0, 160));
    return j;
  }
  async function available() { const hub = await find(); if (!hub) return false; try { await call(hub, 'ListConversations', { pageSize: 1 }); return true; } catch { return false; } }
  async function installed(home = os.homedir()) { for (const d of ['/Applications', path.join(home, 'Applications')]) if (await fs.stat(path.join(d, 'Antigravity.app')).then(s => s.isDirectory(), () => false)) return true; return !!(await find()); }
  async function write(jobId, name, o = {}) {
    if (typeof jobId !== 'string' || !/^[\w-]{4,60}$/.test(jobId)) throw Error('Invalid film');
    if (runs.has(jobId)) throw Error('Antigravity is already writing this storyboard.');
    if (now() < heldUntil) throw Object.assign(Error(HELD), { limit: true });
    const hub = await find(); if (!hub) throw Error('Open Antigravity first.');
    const run = { stopped: false }; runs.set(jobId, run);
    try {
      const made = await call(hub, 'CreateConversation', { title: 'Video Catter storyboard', model: TIERS.includes(o.model) ? o.model : MODEL, tags: ['video-catter'], prompt: [{ text: (o.asked ? x => x : guarded)(typeof o.prompt === 'string' && o.prompt.trim() ? o.prompt.slice(0, o.long ? 200000 : 20000) : said(jobId, name)) }] });
      const id = made.conversation?.id; if (!id) throw Error('Antigravity did not start the conversation.');
      log('antigravity storyboard ' + jobId + ': conversation ' + id);
      const begun = Date.now(), end = begun + (o.minutes || minutes) * 60000; let idleSince = 0, ran = false;
      while (Date.now() < end) {
        await new Promise(r => setTimeout(r, every)); if (run.stopped) throw Object.assign(Error('Stopped.'), { stopped: true });
        const c = await call(hub, 'GetConversation', { conversationId: id }).catch(() => null), s = c?.state?.runState;
        if (s !== 'RUN_STATE_IDLE') { idleSince = 0; if (s) ran = true; continue; }
        if (!idleSince) idleSince = Date.now();
        const done = typeof o.saved === 'function' && await Promise.resolve(o.saved()).catch(() => false);
        if (done) { log('antigravity storyboard ' + jobId + ': done'); return { conversation: id }; }
        if (!ran && Date.now() - begun >= quick) { heldUntil = now() + pause; log('antigravity storyboard ' + jobId + ': refused at once (usage limit?)'); throw Object.assign(Error(LIMIT), { limit: true }); }
        if (Date.now() - idleSince >= settle) { log('antigravity storyboard ' + jobId + ': done'); return { conversation: id }; }
      }
      throw Error('Antigravity took too long. Its conversation is still open in Antigravity.');
    } finally { runs.delete(jobId); }
  }
  /* A plain answer (chat, a podcast storyboard). The local API does not return the reply, so Antigravity writes it as a
     file in a private folder of this app; the file is read once, then removed. */
  /* 0.20: { raw: true } is for an answer that is not JSON (a written scene): it is complete once it ends with its closing tag */
  async function ask({ key, prompt, minutes: m = 15, raw = false, model }) {
    if (!answersDir) throw Error('Antigravity cannot answer here.');
    if (typeof key !== 'string' || !/^[\w-]{4,60}$/.test(key)) throw Error('Invalid request');
    const dir = path.join(answersDir, key); await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, raw ? 'answer.html' : 'answer.json'); await fs.rm(file, { force: true });
    const read = async () => { const t = await fs.readFile(file, 'utf8').catch(() => null); if (!t) return null; if (raw) return /<\/script>\s*(```)?\s*$/.test(t) ? t : null; try { JSON.parse(t); return t; } catch { return null; } };
    /* 0.20: the shared prompts say "return only" / "answer with"; 12 of 85 scenes came back in the chat reply, where
       the app cannot read them. Antigravity is told at the top and at the end that the answer goes in a file. */
    const what = raw ? 'the scene' : 'the JSON object';
    const head = 'Deliver your answer as a file, not in the chat. Save ' + what + ' with your write_file tool to this exact path: ' + file + '\nWherever the instructions below say to return, answer or reply with something, that means the content of that file. Your chat reply stays one short line.\n\n';
    const full = head + String(prompt) + '\n\nHow to answer: call write_file once with your complete answer, ' + (raw ? 'exactly as asked' : 'the JSON object only') + ' (no code fence, no other text), to this file: ' + file + '\nDo not paste the answer in the chat: an answer in the chat is lost. Write nothing else anywhere, run no other commands, call no tools other than write_file, and stop once the file is written.';
    await write(key, '', { prompt: full, model, long: true, asked: true /* a question carries its own limits and must write its answer file */, saved: async () => !!(await read()), minutes: m });
    const text = await read();
    if (!text) { const got = await fs.readFile(file, 'utf8').catch(() => null); log('antigravity answer ' + key + ': ' + (got == null ? 'no file' : got.length + ' chars, ends ' + JSON.stringify(got.slice(-80)))); }
    await fs.rm(file, { force: true }).catch(() => { });
    if (!text) throw Error('Antigravity finished without saving its answer. Try again.');
    return { text };
  }
  return { available, installed, write, ask, stopAll() { for (const r of runs.values()) r.stopped = true; }, stop(jobId) { const r = runs.get(jobId); if (r) r.stopped = true; return !!r; }, busy: jobId => runs.has(jobId), MODEL };
}
module.exports = { createAntigravityWriter, findHub, MODEL };
