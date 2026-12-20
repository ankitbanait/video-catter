'use strict';
// 0.20: the Director. One brief that every AI route in Video Catter reads before it works (API models, background
// assistants and assistant apps through the connector): the way of working (DIRECTOR.md), the craft files for the step
// at hand, the preset for this kind of video, and the memory (this person's taste and rules, and this project's notes).
// The files sit next to this one and ship with the app; nothing here goes to the network.
const fs = require('node:fs'), path = require('node:path');

const STEPS = {
  plan: ['craft/script.md', 'craft/storyboard.md'],
  script: ['craft/script.md'],
  storyboard: ['craft/storyboard.md'],
  scene: ['craft/motion.md', 'craft/text-and-captions.md'],
  cut: ['craft/talking-head.md', 'craft/sound.md'],
  edit: ['craft/talking-head.md', 'craft/text-and-captions.md', 'craft/sound.md'],
  sound: ['craft/sound.md'],
  review: ['craft/review.md', 'checks.md'],
  reference: ['craft/reference.md'],
  director: []
};
// kinds of film in the app, to the preset that fits them best
const KIND_PRESET = {
  'reel': 'faceless-explainer', 'explainer': 'faceless-explainer', 'talking-head': 'reel-talking-head', 'podcast': 'podcast-clip',
  'opener': 'teaser', 'promo': 'ad-30', 'product-demo': 'saas-demo', 'kinetic-typography': 'teaser', 'long-explainer': 'youtube-longform',
  'music-video': 'music-video', 'story': 'micro-drama', 'news': 'news-explainer', 'tutorial': 'tutorial-screen', 'product-launch': 'product-launch'
};
const FILES = ['DIRECTOR.md', 'checks.md', ...new Set(Object.values(STEPS).flat())];
/* 0.20: footage and presenter playbooks (adapted from nexu-io/openmotion, Apache-2.0), read whole when a step needs one */
const FOOTAGE = (() => { try { return require('node:fs').readdirSync(require('node:path').join(__dirname, 'playbooks', 'footage')).filter(f => /^[a-z0-9-]+\.md$/.test(f)).map(f => 'playbooks/footage/' + f); } catch { return []; } })();

function createDirector({ dir = __dirname, memory = null, brand = null } = {}) {
  const cache = new Map();
  const read = rel => { if (!cache.has(rel)) cache.set(rel, fs.readFileSync(path.join(dir, rel), 'utf8')); return cache.get(rel); };
  // the credit lines stay in the files; the brief leaves them out to stay short
  const body = rel => read(rel).replace(/\n+Sources?:[\s\S]*$/, '').trim();
  let presetsDoc = null; const presets = () => presetsDoc || (presetsDoc = JSON.parse(read('playbooks/presets.json')));
  function presetFor(kind) {
    const all = presets().presets, k = String(kind || '').toLowerCase().trim().replace(/[\s_]+/g, '-');
    if (all[k]) return { id: k, ...all[k] };
    const id = KIND_PRESET[k]; return id && all[id] ? { id, ...all[id] } : null;
  }
  function presetText(p) {
    if (!p) return '';
    const { id, label, family, aspect, duration_s, autocut, asl_s, interrupt_s, captions, music, sfx, transitions, hook, structure, loudness, safe_zone, max_overlays, qc } = p;
    return '## Preset for this kind of video: ' + id + (label ? ' (' + label + ')' : '') + '\n' + JSON.stringify({ family, aspect, duration_s, autocut, asl_s, interrupt_s, captions, music, sfx, transitions, hook, structure, loudness, safe_zone, max_overlays, checks: qc });
  }
  // the brief for one step. max keeps it inside a model's budget: memory first, then the craft files, then the preset.
  /* 0.20 (prompting review): the brief is built from tagged parts, so a model can tell the house rules, this person's
     memory, the craft and the preset apart (XML-style tags, as Anthropic, OpenAI and Google all recommend). A step that
     only writes one thing (scene) gets the hard rules and its craft, not the whole way of working or a preset. */
  const LEAN = new Set(['scene']);
  const section = (md, title) => { const m = new RegExp('\\n## [0-9.]* *' + title + '[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)').exec(md); return m ? m[1].trim() : ''; };
  function brief({ step = 'edit', kind = '', preset = '', project_id = '', max = 18000, memoryMax = 2400 } = {}) {
    const files = STEPS[step] || STEPS.edit, lean = LEAN.has(step), parts = [];
    parts.push(lean ? '<house_rules>\n' + section(body('DIRECTOR.md'), 'Hard rules') + '\n</house_rules>' : '<way_of_working>\n' + body('DIRECTOR.md') + '\n</way_of_working>');
    let taste = ''; try { taste = memory?.digest ? memory.digest(memoryMax, project_id) : ''; } catch { }
    if (taste) parts.push('<person_memory>\nWhat this person likes, their rules and lessons from earlier videos. They win over every default in the craft and preset.\n' + taste + '\n</person_memory>');
    /* 0.20: the person's Brand Kit, for every step (engines/brand-kit.cjs) */
    let kit = ''; try { kit = brand?.text ? brand.text() : ''; } catch { } if (kit) parts.push(kit);
    if (files.length) parts.push('<craft>\n' + files.map(f => body(f)).join('\n\n') + '\n</craft>');
    const p = lean ? null : presetFor(preset || kind); if (p) parts.push('<preset>\n' + presetText(p) + '\n</preset>');
    let text = parts.join('\n\n'); if (text.length > max) text = text.slice(0, max) + '\n...';
    return text;
  }
  // one file by name, for assistants that load what they need (the connector's get_director with file)
  function file(name) {
    const rel = String(name || '').replace(/^\/+/, '');
    if (rel === 'playbooks/presets.json' || FOOTAGE.includes(rel)) return read(rel);
    if (!FILES.includes(rel)) throw Object.assign(Error('There is no knowledge file "' + rel + '". Files: ' + FILES.join(', ') + ', playbooks/presets.json.'), { plain: true });
    return read(rel);
  }
  // the connector tool: get_director({ step, kind, project_id, file })
  function execute(args = {}) {
    if (args.file) return { file: String(args.file), text: file(args.file) };
    const step = STEPS[args.step] ? args.step : 'edit';
    return { step, brief: brief({ step, kind: args.kind, project_id: args.project_id, max: 30000 }), steps: Object.keys(STEPS), files: FILES, footage_playbooks: FOOTAGE.map(f => ({ file: f, title: (read(f).match(/^# (.+)$/m) || [])[1] || f })), presets: Object.keys(presets().presets) };
  }
  return { brief, file, presetFor, execute, STEPS, FILES };
}
module.exports = { createDirector, STEPS, KIND_PRESET };
