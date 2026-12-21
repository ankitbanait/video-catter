'use strict';
// 0.21: which model and how much thinking each kind of work gets, for each background assistant. A short chat answer
// does not need the model or the effort a drawn scene needs; giving every request the assistant's strongest default
// wasted time and the person's plan (a 12 s preview scene took Opus 458 s and 49,000 tokens, of which about 5,000
// were the scene; Sonnet drew a richer one in 115 s).
//
// Tasks:
//   chat        a short answer in the chat panel
//   sticker     a Lottie animation (JSON) from a description
//   scene       one animated scene (HTML, CSS, JS) for a style film; also its one retry with the error
//   podcast     storyboard frames for a talking-head cut (JSON, reads a transcript)
//   storyboard  a style film's storyboard, written through the connector's tools (an agent with tools)
//
// Only options each assistant documents are used:
//   Claude Code   --model (alias) and --effort low|medium|high|xhigh|max (claude --help; effort guide on
//                 platform.claude.com: Haiku at low for chat, Sonnet for speed with intelligence, Opus for long work)
//   Codex         -c model_reasoning_effort=low|medium|high|xhigh (the levels its own model list offers); the model
//                 stays the one the person's ChatGPT plan gives, since model names differ by account
//   Antigravity   CreateConversation model tier flash_lite|flash|pro (its conversations skill)
//   OpenCode      the model the person picked in Settings; it documents no effort levels for its models
const TASKS = ['chat', 'sticker', 'scene', 'podcast', 'storyboard'];
const ROUTES = {
  claude: {
    chat: { model: 'haiku', effort: 'low' },
    sticker: { model: 'sonnet', effort: 'medium' },
    scene: { model: 'sonnet' },
    podcast: { model: 'sonnet' },
    storyboard: null /* Claude Code does not write storyboards here */
  },
  codex: {
    chat: { effort: 'low' },
    sticker: { effort: 'medium' },
    scene: { effort: 'medium' },
    podcast: { effort: 'medium' },
    storyboard: { effort: 'medium' }
  },
  antigravity: {
    chat: { model: 'flash' },
    sticker: { model: 'flash' },
    scene: { model: 'pro' },
    podcast: { model: 'pro' },
    storyboard: { model: 'pro' }
  },
  opencode: { chat: {}, sticker: {}, scene: {}, podcast: {}, storyboard: {} }
};
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// the settings for one task on one assistant; an unknown task gets the assistant's own default
function route(agent, task) {
  const t = TASKS.includes(task) ? task : null, r = t && ROUTES[agent] ? ROUTES[agent][t] : null;
  return r ? { task: t, ...r } : { task: t };
}
module.exports = { route, ROUTES, TASKS, EFFORTS };
