'use strict';
// 0.20 (prompting review): the rules in src/knowledge/PROMPTING.md that a program can check, on the prompts the app sends.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const L = require('../src/reels/library.cjs').createReelsLibrary(), { createDirector } = require('../src/knowledge/director.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const SHOUT = /\b(MUST|NEVER|ALWAYS|CRITICAL|IMPORTANT|DO NOT|ONE)\b/;
(async () => {
  const d = createDirector({}), film = { title: 'T', language: 'en', width: 1080, height: 1920, duration: 12, fps: 30, captions: true, beats: [{ id: 'a', start: 0, end: 6, line: 'One.', word: 'ONE', headline: '', visual: 'x' }, { id: 'b', start: 6, end: 12, line: 'Two.', word: 'TWO', headline: '', visual: 'y' }] };
  for (const id of ['reel-009', 'motion-19', 'explainer-01', 'art-01', 'music-01']) {
    const p = await L.scenePrompt(id, film, { brief: d.brief({ step: 'scene' }) });
    const order = ['<scene_contract>', '<house_rules>', '<craft>', '<motion_craft>', '<style_guide', '<film>', '<task>'].map(t => p.indexOf(t));
    ok(order.every(i => i >= 0) && order.every((v, i) => !i || v > order[i - 1]), id + ': tagged parts in order, reference first and the task last');
    ok(p.trim().endsWith('</task>') && /Answer with the scene only/.test(p.slice(p.lastIndexOf('<task>'))), id + ': ends with the task and the answer format');
    ok(!/<way_of_working>|<preset>|Reference files|## When to use/.test(p), id + ': no material a scene does not need');
    ok(/14 px|28 px|2\.5 seconds|a third/.test(p.slice(p.lastIndexOf('<task>'))), id + ': the measured checks are stated in the task');
  }
  ok(/caption band/.test((await L.scenePrompt('art-01', film)).slice(-2000)) && !/caption band/.test((await L.scenePrompt('art-01', { ...film, captions: false })).slice(-2000)), 'the caption band is mentioned only when captions are on');
  // no shouting in what the app writes into prompts
  const R = p => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
  for (const f of ['reels/AUTHORING.md', 'knowledge/DIRECTOR.md', 'knowledge/checks.md', ...fs.readdirSync(path.join(__dirname, '..', 'src', 'knowledge', 'craft')).map(x => 'knowledge/craft/' + x)]) ok(!SHOUT.test(R(f).replace(/`[^`]*`/g, '')), f + ': no capitals for emphasis');
  const T = require('../src/connector/tools.cjs');
  ok(!T.tools.some(t => /\b(MUST|CRITICAL|IMPORTANT)\b/.test(t.description)), 'tool descriptions do not shout');
  ok(/^Video Catter is a video editor/.test(T.instructions) && ['<start>', '<make_a_film>', '<editing>', '<before_handing_back>'].every(t => T.instructions.includes(t)) && T.instructions.indexOf('get_director') < T.instructions.indexOf('<make_a_film>'), 'server instructions: tagged sections, one starting point');
  // briefs: tagged, lean for a scene
  const b = d.brief({ step: 'scene' }), pb = d.brief({ step: 'plan', kind: 'reel' });
  ok(b.startsWith('<house_rules>') && !b.includes('<preset>') && pb.startsWith('<way_of_working>') && pb.includes('<preset>'), 'a scene gets the house rules only; a plan gets the way of working and the preset');
  // the storyboard prompt for assistants has steps, no picture step for scene styles, and a stop point
  const host = R('styles/host.cjs');
  ok(/scenic \? '3\. This style draws every picture in code, so add no pictures\.'/.test(host) && /Stop after save_plan/.test(host), 'the assistant storyboard prompt: steps, no contradictory picture step, a stop point');
  ok(/<previous_scene>/.test(host) && /<problem>/.test(host), 'a scene sent back carries the previous attempt and the problem in their own tags');
  ok(/<open_comments>/.test(R('ai/reedit.cjs')) && /<plan_so_far>/.test(R('ai/chat.cjs')), 're-edit and chat put data in tags and the task last');
  console.log('prompting: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
