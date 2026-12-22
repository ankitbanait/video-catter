'use strict';
// 0.19 (Dev build only): Chat with AI answered by the Claude Code already installed on this Mac, signed in by the
// person with their own Claude plan. Video Catter never sees or stores that sign-in: it starts the unmodified
// `claude` program in print mode with no tools, hands it the chat on standard input and reads one JSON answer.
// Anthropic's terms do not cover shipping this in an app for other people, so it stays in the Dev build
// (see docs/chat-without-api-key.md).
const fs = require('node:fs/promises'), path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { TOOLS, system } = require('./chat.cjs');

const PLAN = TOOLS.find(t => t.name === 'update_plan').inputSchema;
const SCHEMA = { type: 'object', additionalProperties: false, required: ['text'], properties: {
  text: { type: 'string', description: 'What you say to the person in the chat: two to five sentences, or a short list.' },
  update_plan: { ...PLAN, description: 'Only the plan fields that change this turn. Leave out when nothing changes.' },
  choices: { type: 'array', maxItems: 4, items: { type: 'string' }, description: 'Up to four short answers the person can tap.' }
} };
const HOW = 'You answer with one JSON object that matches the given schema: "text" is your chat message, "update_plan" holds only the plan fields that change, "choices" holds up to four tap answers. You have no tools.';

function cleanEnv() {
  const env = { ...process.env };
  // ELECTRON_RUN_AS_NODE would leak into Claude Code; an API key in the environment would bill that key instead of the plan
  // 0.21: settings of another Claude session (a different server, a stripped-down mode) must not reach this one either
  for (const k of Object.keys(env)) if (k === 'ELECTRON_RUN_AS_NODE' || /^(CLAUDE|ANTHROPIC)/.test(k)) delete env[k];
  return env;
}
function createLocalClaude({ findCli, workDir, log = () => {}, extra = () => '' }) {
  let child = null;
  const runJson = (cli, args, timeout) => new Promise(resolve => execFile(cli, args, { timeout, env: cleanEnv(), cwd: workDir, maxBuffer: 1 << 20 }, (e, out) => { try { resolve(JSON.parse(String(out || ''))); } catch { resolve(null); } }));
  async function status() {
    const cli = await findCli();
    if (!cli) return { cli: false, signedIn: false };
    await fs.mkdir(workDir, { recursive: true }).catch(() => {});
    const s = await runJson(cli, ['auth', 'status'], 15000);
    return { cli: true, signedIn: !!s?.loggedIn, method: s?.authMethod || null, signIn: [cli, 'auth', 'login'] };
  }
  async function reply(req = {}) {
    const cli = await findCli(); if (!cli) throw Error('Claude Code was not found on this Mac.');
    await fs.mkdir(workDir, { recursive: true });
    const all = (Array.isArray(req.history) ? req.history : []).slice(-60).map(m => ({ role: m?.role === 'ai' ? 'Video Catter AI' : 'Person', text: String(m?.text || '').slice(0, 6000) })).filter(m => m.text.trim());
    if (!all.length || all[all.length - 1].role !== 'Person') throw Error('Write something first.');
    const locked = (Array.isArray(req.locked) ? req.locked : []).map(String).filter(x => /^[a-z_]{1,20}$/.test(x)).slice(0, 12);
    const plan = JSON.stringify(req.plan && typeof req.plan === 'object' ? req.plan : {}).slice(0, 30000);
    const input = 'The chat so far:\n\n' + all.map(m => m.role + ': ' + m.text).join('\n\n') + '\n\nThe plan so far (JSON):\n' + plan + '\n\nAnswer the last message from the person.';
    const args = ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA), '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', '--system-prompt', system(locked) + '\n' + HOW + (() => { try { const x = extra(); return x ? '\n\n' + x : ''; } catch { return ''; } })()];
    child?.kill();
    const out = await new Promise((resolve, reject) => {
      const c = spawn(cli, args, { cwd: workDir, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] }); child = c;
      let so = '', se = ''; const timer = setTimeout(() => c.kill(), 180000);
      c.stdout.on('data', d => { so += d; if (so.length > 4e6) c.kill(); }); c.stderr.on('data', d => { se += d; if (se.length > 1e5) se = se.slice(-1e5); });
      c.on('error', e => { clearTimeout(timer); reject(e); });
      c.on('close', (code, sig) => { clearTimeout(timer); if (child === c) child = null; if (sig) return reject(Object.assign(Error('Stopped.'), { stopped: true })); resolve({ so, se, code }); });
      c.stdin.on('error', () => {}); c.stdin.end(input);
    });
    let r; try { r = JSON.parse(out.so); } catch { log('local claude: ' + out.se.slice(-300)); throw Error('Claude Code did not answer. Try again.'); }
    if (r.is_error) {
      if (r.api_error === 'no_credential') throw Object.assign(Error('Claude Code is not signed in on this Mac.'), { code: 'signin' });
      throw Error('Claude Code: ' + String(r.result || r.api_error || 'it could not answer').slice(0, 200));
    }
    let a = r.structured_output; if (!a || typeof a !== 'object') { try { a = JSON.parse(String(r.result || '')); } catch { a = { text: String(r.result || '') }; } }
    const patch = {}; if (a.update_plan && typeof a.update_plan === 'object') for (const [k, v] of Object.entries(a.update_plan)) if (!locked.includes(k) && k in PLAN.properties) patch[k] = v;
    const choices = Array.isArray(a.choices) ? a.choices.map(x => String(x).slice(0, 120)).filter(Boolean).slice(0, 4) : [];
    const text = String(a.text || '').trim().slice(0, 8000);
    if (!text && !Object.keys(patch).length && !choices.length) throw Error('Claude Code sent an empty answer. Try again.');
    return { text, patch: JSON.parse(JSON.stringify(patch)), choices, service: 'Claude Code', model: Object.keys(r.modelUsage || {})[0] || 'your plan' };
  }
  /* 0.21: Re-edit. Claude Code gets no tools of its own, only this app's connector, and of that only the tools the
     comments need; everything else is refused (dontAsk). The connector's key is not passed: the bridge reads it. */
  let editing = null;
  async function reEdit({ projectId, tools, all, entry, system: rules, memory = '', task = '', minutes = 20 }, onStep = () => {}) {
    if (editing) throw Error('Re-edit is already running.');
    if (typeof projectId !== 'string' || !/^[\w-]{1,80}$/.test(projectId)) throw Error('Invalid project');
    const cli = await findCli(); if (!cli) throw Error('Claude Code was not found on this Mac.');
    await fs.mkdir(workDir, { recursive: true });
    const full = n => 'mcp__video-catter__' + n, use = new Set(tools);
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--mcp-config', JSON.stringify({ mcpServers: { 'video-catter': entry } }), '--strict-mcp-config', '--restricted', '--tools', '', '--permission-mode', 'dontAsk',
      '--allowedTools', [...use].map(full).join(','), '--disallowedTools', all.filter(n => !use.has(n)).map(full).join(','), '--no-session-persistence', '--disable-slash-commands', '--system-prompt', rules.replace(/reply_to_comment/g, 'reply_to_feedback').replace(/call finish with a one-line summary/, 'end with a one-line summary').replace('The project as it is now is in the first message: do not read it again before your first change. Read', 'Start with get_feedback, then get_project. Read')];
    const input = (task ? `Project id: ${projectId}. ${task}` : `Project id: ${projectId}. Read the open comments with get_feedback and apply them.`) + (memory ? `\n\nHow to work in Video Catter and this person's memory, to follow while making these changes:\n${memory}` : '');
    let edits = 0, summary = '', error = null, loaded = true;
    const out = await new Promise((resolve, reject) => {
      const c = spawn(cli, args, { cwd: workDir, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] }); editing = c;
      let buf = '', se = ''; const timer = setTimeout(() => c.kill(), minutes * 60000);
      const line = text => {
        let m; try { m = JSON.parse(text); } catch { return; }
        if (m.type === 'system' && m.subtype === 'init') loaded = (m.mcp_servers || []).some(s => s.name === 'video-catter' && s.status !== 'failed');
        if (m.type === 'assistant') for (const b of m.message?.content || []) if (b.type === 'tool_use') { const name = String(b.name || '').replace(/^mcp__video-catter__/, ''); if (name !== 'reply_to_feedback' && !/^(get|list|find|check|search)_/.test(name)) edits++; onStep({ tool: name }); }
        if (m.type === 'result') { summary = String(m.result || '').trim().slice(0, 2000); /* 0.21: the caller shortens it after reading the hook options at its end */ if (m.is_error) error = m; }
      };
      c.stdout.on('data', d => { buf += d; if (buf.length > 4e7) return c.kill(); const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(line); }); c.stderr.on('data', d => { se = (se + d).slice(-4000); });
      c.on('error', e => { clearTimeout(timer); editing = null; reject(e); });
      c.on('close', (code, sig) => { clearTimeout(timer); editing = null; if (buf.trim()) line(buf); resolve({ code, sig, se }); });
      c.stdin.on('error', () => {}); c.stdin.end(input);
    });
    if (out.sig) throw Object.assign(Error('Stopped. The changes made so far are kept.'), { stopped: true });
    if (error) { if (error.api_error === 'no_credential' || /not logged in|\/login/i.test(error.result || '')) throw Object.assign(Error('Claude Code is not signed in on this Mac.'), { code: 'signin' }); throw Error('Claude Code: ' + String(error.result || error.api_error || 'it could not finish').slice(0, 200)); }
    if (out.code) { log('local re-edit: ' + out.se.slice(-300)); throw Error('Claude Code stopped early. Try again.'); }
    if (!loaded) throw Error('Claude Code could not reach Video Catter. Check that the assistant connection is on in Settings > AI and tools.');
    return { replies: {}, edits, summary, service: 'Claude Code' };
  }
  /* 0.21 (Dev build only): a plain answer for a background job, such as a style film's scene. Claude Code gets the
     prompt on standard input, no tools and no connector, and its reply is the answer. Each job has its own run, so a
     scene and the chat never stop each other. */
  const asks = new Map();
  async function ask({ key, prompt, raw = false, minutes = 15, model, effort }) {
    if (typeof key !== 'string' || !/^[\w-]{4,60}$/.test(key)) throw Error('Invalid request');
    if (asks.has(key)) throw Error('Claude Code is already answering this.');
    const cli = await findCli(); if (!cli) throw Error('Claude Code was not found on this Mac.');
    await fs.mkdir(workDir, { recursive: true });
    const how = raw ? 'Reply with the answer itself, exactly as asked, and nothing else: no code fence, no note before or after it.' : 'Reply with the JSON object only: no code fence, no other text.';
    const args = ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', '--system-prompt', 'You answer one request for the Video Catter app. You have no tools. ' + how];
    /* 0.21: model and effort are set per task in routing.cjs */ if (model && /^[\w.-]{2,60}$/.test(model)) args.push('--model', model);
    if (effort && /^(low|medium|high|xhigh|max)$/.test(effort)) args.push('--effort', effort);
    const t0 = Date.now();
    const out = await new Promise((resolve, reject) => {
      const c = spawn(cli, args, { cwd: workDir, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] }); asks.set(key, c);
      let so = '', se = ''; const timer = setTimeout(() => c.kill(), minutes * 60000);
      c.stdout.on('data', d => { so += d; if (so.length > 8e6) c.kill(); }); c.stderr.on('data', d => { se = (se + d).slice(-4000); });
      c.on('error', e => { clearTimeout(timer); asks.delete(key); reject(e); });
      c.on('close', (code, sig) => { clearTimeout(timer); asks.delete(key); if (sig) return reject(Object.assign(Error('Stopped.'), { stopped: true })); resolve({ so, se, code }); });
      c.stdin.on('error', () => {}); c.stdin.end(String(prompt));
    });
    let r; try { r = JSON.parse(out.so); } catch { log('local claude ask: ' + out.se.slice(-300)); throw Error('Claude Code did not answer. Try again.'); }
    if (r.is_error) {
      if (r.api_error === 'no_credential' || /not logged in|\/login/i.test(r.result || '')) throw Object.assign(Error('Claude Code is not signed in on this Mac.'), { code: 'signin' });
      throw Error('Claude Code: ' + String(r.result || r.api_error || 'it could not answer').slice(0, 200));
    }
    const u = r.usage || {}; log('local claude ask ' + key + ': ' + Math.round((Date.now() - t0) / 1000) + ' s, ' + Object.keys(r.modelUsage || {}).join('+') + ', ' + (u.output_tokens || 0) + ' tokens out, ' + String(r.result || '').length + ' chars');
    const text = String(r.result || '').trim().replace(/^```[a-z]*\n([\s\S]*?)\n```$/, '$1').trim();
    if (!text) throw Error('Claude Code sent an empty answer. Try again.');
    return { text, model: Object.keys(r.modelUsage || {})[0] || 'your plan' };
  }
  return { reEdit, cancelEdit() { const had = !!editing; editing?.kill(); return had; }, status, reply, ask, stopAsk(key) { const c = asks.get(key); c?.kill(); return !!c; }, stopAsks() { for (const c of asks.values()) c.kill(); }, cancel() { const had = !!child; child?.kill(); return had; }, SCHEMA };
}
module.exports = { createLocalClaude, SCHEMA };
