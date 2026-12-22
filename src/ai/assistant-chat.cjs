'use strict';
// 0.19.1: Chat with AI answered by the background assistant (src/ai/assistants.cjs) when no API key is saved. The
// assistant gets no tools for this: it reads the chat and the plan so far and answers with one JSON object, the same
// shape the other chat engines return (text, plan changes, tap answers).
const { TOOLS, system } = require('./chat.cjs');
const PLAN = TOOLS.find(t => t.name === 'update_plan').inputSchema;
const HOW = 'You have no tools here and must not try to use any. Answer with exactly one JSON object and nothing else, no code fence: {"text": string (what you say to the person: two to five sentences, or a short list), "update_plan": object (optional; only the plan fields that change this turn), "choices": array of up to four short strings the person can tap (optional)}. The plan fields you may set in update_plan are: ' + Object.keys(PLAN.properties).join(', ') + '.';
// the first complete JSON object in a model's answer, even with prose or a code fence around it
function firstJson(s) {
  s = String(s || ''); for (let i = s.indexOf('{'); i >= 0; i = s.indexOf('{', i + 1)) { let d = 0, str = false, esc = false;
    for (let k = i; k < s.length; k++) { const c = s[k]; if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; } if (c === '"') str = true; else if (c === '{') d++; else if (c === '}' && !--d) { try { const v = JSON.parse(s.slice(i, k + 1)); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { } break; } } }
  return null;
}
function prompt(req = {}, extra = '') {
  const all = (Array.isArray(req.history) ? req.history : []).slice(-60).map(m => ({ role: m?.role === 'ai' ? 'Video Catter AI' : 'Person', text: String(m?.text || '').slice(0, 6000) })).filter(m => m.text.trim());
  if (!all.length || all[all.length - 1].role !== 'Person') throw Error('Write something first.');
  const locked = (Array.isArray(req.locked) ? req.locked : []).map(String).filter(x => /^[a-z_]{1,20}$/.test(x)).slice(0, 12);
  const plan = JSON.stringify(req.plan && typeof req.plan === 'object' ? req.plan : {}).slice(0, 30000);
  return { locked, text: system(locked) + '\n' + HOW + (extra ? '\n\n' + extra : '') + '\n\nThe chat so far:\n\n' + all.map(m => m.role + ': ' + m.text).join('\n\n') + '\n\nThe plan so far (JSON):\n' + plan + '\n\nAnswer the last message from the person.' };
}
function answer(raw, locked = []) {
  const a = firstJson(raw) || { text: String(raw || '') };
  const patch = {}; if (a.update_plan && typeof a.update_plan === 'object') for (const [k, v] of Object.entries(a.update_plan)) if (!locked.includes(k) && k in PLAN.properties) patch[k] = v;
  const choices = Array.isArray(a.choices) ? a.choices.map(x => String(x).slice(0, 120)).filter(Boolean).slice(0, 4) : [];
  const text = String(a.text || '').trim().slice(0, 8000);
  if (!text && !Object.keys(patch).length && !choices.length) throw Error('The assistant sent an empty answer. Try again.');
  return { text, patch: JSON.parse(JSON.stringify(patch)), choices };
}
/* 0.20: extra: the Director's brief and the list of styles (this route has no find_styles tool) */
async function reply(assistants, req, extra = '') { const p = prompt(req, extra), r = await assistants.ask({ key: 'chat', task: 'chat', prompt: p.text, who: typeof req.who === 'string' ? req.who.slice(0, 40) : undefined }); return { ...answer(r.text, p.locked), service: r.service, model: r.model }; }
module.exports = { reply, prompt, answer, firstJson };
