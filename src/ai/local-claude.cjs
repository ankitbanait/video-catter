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
  for (const k of ['ELECTRON_RUN_AS_NODE', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE']) delete env[k];
  return env;
}
function createLocalClaude({ findCli, workDir, log = () => {} }) {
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
    const args = ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA), '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', '--system-prompt', system(locked) + '\n' + HOW];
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
  return { status, reply, cancel() { const had = !!child; child?.kill(); return had; }, SCHEMA };
}
module.exports = { createLocalClaude, SCHEMA };
