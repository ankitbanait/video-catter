'use strict';
// 0.19.1: the assistant engine. One place that starts a background assistant (OpenCode, Antigravity, later Gemini CLI
// and Codex) for a storyboard or a chat answer, without an API key: each uses the person's own installed app and its
// own sign-in. Video Catter never sees a password or key. The person's choices (which assistant, which model, whether
// storyboards are approved automatically) live in one small file in the app's own folder.
const fs = require('node:fs/promises');
const { route } = require('./routing.cjs');
const pretty = m => String(m || '').split('/').pop().replace(/-free$/, '').replace(/[-_]/g, ' ').replace(/\bv(\d)/g, '$1').replace(/\b\w/g, c => c.toUpperCase()).replace(/^Deepseek/, 'DeepSeek');

/* agents: { id: { name, chat, modelLabel?, available(), blocked?() -> reason or null, write(key,name,{model,onStep}), ask?({key,prompt,model}), stop(key), stopAll?(), sweep?(), models?(), defaultModel? } } */
// 0.21: the model the person picks on Home for an assistant that offers tiers; '' keeps the per-task choice in routing.cjs
const TIERS = { claude: [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus']], antigravity: [['flash_lite', 'Flash Lite'], ['flash', 'Flash'], ['pro', 'Pro']] };
function createAssistants({ file, agents, connectorOn = () => true, log = () => {} }) {
  let saved = null;
  const load = async () => saved ??= await fs.readFile(file, 'utf8').then(JSON.parse).then(v => (v && typeof v === 'object' ? v : {}), () => ({}));
  const save = async patch => { saved = { ...(await load()), ...patch }; await fs.writeFile(file, JSON.stringify(saved, null, 2) + '\n', { mode: 0o600 }); return state(); };
  const modelOf = (s, id) => (s.models && typeof s.models[id] === 'string' && s.models[id]) || agents[id].defaultModel || '';
  async function one(id, s) {
    const a = agents[id], model = modelOf(s, id);
    let st = 'ready', hint = '';
    if (!(await a.available().catch(() => false))) { st = 'missing'; hint = a.missing || a.name + ' is not installed.'; }
    else if (a.signedIn && !(await a.signedIn().catch(() => false))) { st = 'signin'; hint = 'Sign in once with your ' + (a.account || 'account') + '.'; }
    else { const why = a.blocked ? await a.blocked().catch(() => null) : null; if (why) { st = 'blocked'; hint = why; } }
    return { id, name: a.name, state: st, hint, chat: !!a.ask, storyboards: a.storyboards !== false, model, modelLabel: a.modelLabel || pretty(model), picksModel: !!a.models, tier: (TIERS[id] || []).some(t => t[0] === s.tiers?.[id]) ? s.tiers[id] : '', tiers: TIERS[id] || [] };
  }
  async function state() {
    const s = await load(), list = []; for (const id of Object.keys(agents)) list.push(await one(id, s));
    const ready = list.filter(x => x.state === 'ready'), chosen = ready.find(x => x.id === s.agent) || ready[0] || null;
    return { agent: chosen?.id || null, picked: Object.hasOwn(agents, s.agent) ? s.agent : null, autoApprove: s.autoApprove === true, connector: !!connectorOn(), agents: list };
  }
  // ready assistants, the chosen one first; storyboards need the connector, a plain answer does not
  async function ready({ chat = false } = {}) {
    const st = await state(); if (!chat && !st.connector) return [];
    const ok = st.agents.filter(x => x.state === 'ready' && (!chat || x.chat));
    return [...ok.filter(x => x.id === st.agent), ...ok.filter(x => x.id !== st.agent)];
  }
  const routeFor = (a, task) => { const r = route(a.id, task); return { task: r.task, model: a.picksModel ? a.model : (a.tier || r.model || a.model || undefined), effort: r.effort }; };
  const said = r => ' (' + [r.task || 'task', r.model, r.effort].filter(Boolean).join(', ') + ')';
  const pick = async (who, o) => { const list = await ready(o), a = list.find(x => x.id === who || x.name === who) || list[0]; if (!a) throw Object.assign(Error(o?.chat ? 'Set up an assistant in Settings > AI and tools first.' : 'Set up an assistant in Settings > AI and tools first.'), { code: 'none' }); return a; };
  return {
    state, ready,
    choose: async id => { if (!Object.hasOwn(agents, id)) throw Error('Unknown assistant.'); return save({ agent: id }); },
    setModel: async (id, model) => { if (!Object.hasOwn(agents, id) || !agents[id].models) throw Error('Unknown assistant.'); const list = await agents[id].models(); if (!list.includes(model)) throw Error('That model is not available.'); const s = await load(); return save({ models: { ...(s.models || {}), [id]: model } }); },
    setTier: async (id, tier) => { if (!Object.hasOwn(agents, id) || !TIERS[id]) throw Error('Unknown assistant.'); if (tier !== '' && !TIERS[id].some(t => t[0] === tier)) throw Error('That model is not available.'); const s = await load(); return save({ tiers: { ...(s.tiers || {}), [id]: tier } }); },
    setAutoApprove: async on => save({ autoApprove: on === true }),
    autoApprove: async () => (await load()).autoApprove === true,
    models: async id => (Object.hasOwn(agents, id) && agents[id].models ? agents[id].models() : []),
    signInCommand: async id => { if (!Object.hasOwn(agents, id) || !agents[id].signInCommand) throw Error('Unknown assistant.'); const c = await agents[id].signInCommand(); if (!c) throw Error(agents[id].name + ' was not found on this computer.'); return c; },
    // 0.21: each kind of work gets the model and effort set for it in routing.cjs; OpenCode keeps the person's model
    async write(key, name, who, prompt, saved, task = 'storyboard') { const a = await pick(who), r = routeFor(a, task); log('assistant ' + a.id + (prompt ? ' revises ' : ' writes ') + key + said(r)); return { ...(await agents[a.id].write(key, name, { model: r.model, effort: r.effort, prompt: prompt || undefined, saved })), agent: a.id, name: a.name }; },
    async ask({ key, prompt, who, raw = false, task = 'chat' }) { const a = await pick(who, { chat: true }), r = routeFor(a, task); log('assistant ' + a.id + ' answers ' + key + said(r)); const res = await agents[a.id].ask({ key, prompt, model: r.model, effort: r.effort, raw }); return { text: res.text, service: a.name, model: a.modelLabel }; },
    stop: key => Object.values(agents).map(a => a.stop(key)).some(Boolean),
    stopAll: () => { for (const a of Object.values(agents)) a.stopAll?.(); },
    sweep: async () => { for (const a of Object.values(agents)) await a.sweep?.().catch(e => log('assistant sweep: ' + e.message)); }
  };
}
module.exports = { createAssistants, pretty };
