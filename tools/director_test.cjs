'use strict';
// 0.20: the Director (src/knowledge): one brief for every AI route, the memory's project layer, and the knowledge files.
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createDirector } = require('../src/knowledge/director.cjs'), { createMemory } = require('../src/engines/editing-memory.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  const K = path.join(__dirname, '..', 'src', 'knowledge'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-director-'));
  const memory = createMemory({ dir }), d = createDirector({ memory });
  memory.update({ action: 'add_preference', text: 'Likes bold yellow captions' });
  memory.addLesson({ rule: 'Keep reels between 30 and 35 seconds.', what_happened: 'Said 19 s felt short.' });
  memory.noteProject({ project_id: 'p1', kind: 'brief', text: 'A 30 s reel for a cafe opening' });
  memory.noteProject({ project_id: 'p1', kind: 'brief', text: 'A 45 s reel for a cafe opening' });
  memory.noteProject({ project_id: 'p2', kind: 'wish', text: 'Green for this client only' });
  const b = d.brief({ step: 'plan', kind: 'reel', project_id: 'p1' });
  ok(/^<way_of_working>\n# The Director/.test(b) && /<craft>\n# Script, hook and beats/.test(b) && /# Storyboard and shot list/.test(b), 'the brief starts with the Director and has the step\'s craft files');
  ok(/bold yellow/.test(b) && /seen once/.test(b), 'this person\'s taste and lessons, with how sure each lesson is');
  ok(/45 s reel/.test(b) && !/30 s reel/.test(b), 'the project\'s current brief only (an older brief is replaced)');
  ok(!/Green for this client/.test(b), 'another project\'s wishes stay out');
  ok(/Preset for this kind of video: faceless-explainer/.test(b), 'the preset for the kind of film');
  ok(!/\nSources?:/.test(b), 'credit lines stay in the files, out of the brief');
  ok(/# Cutting a talking-head recording/.test(d.brief({ step: 'cut', kind: 'podcast' })) && /reel-talking-head|podcast-clip/.test(d.brief({ step: 'cut', kind: 'podcast' })), 'cutting brings the talking-head craft and the podcast preset');
  ok(/# Checks before a film is called done/.test(d.brief({ step: 'review' })), 'review brings the checks');
  ok(d.brief({ step: 'edit', max: 3000 }).length <= 3004, 'the brief keeps to its budget');
  ok(d.presetFor('promo').id === 'ad-30' && d.presetFor('reel-talking-head').id === 'reel-talking-head' && d.presetFor('nonsense') === null, 'kinds map to presets');
  assert.throws(() => d.file('../main.cjs')); assert.throws(() => d.file('/etc/passwd')); n++;
  ok(Object.keys(JSON.parse(d.file('playbooks/presets.json')).presets).length === 70, '70 presets');
  const x = d.execute({ step: 'scene', kind: 'opener' }); ok(x.step === 'scene' && /# Motion and camera/.test(x.brief) && x.presets.length === 70, 'the connector tool answers with the brief');
  ok(d.execute({ file: 'craft/sound.md' }).text.includes('# Sound'), 'the connector tool reads one file');
  // memory: the connector's note_project and the project notes in get_editing_memory
  const r = await memory.execute('note_project', { project_id: 'p3', kind: 'decision', text: 'Paper collage look, 9:16' }, async () => ({ name: 'Demo' }));
  ok(r.saved && memory.read({ project_id: 'p3' }).project_notes[0].text === 'Paper collage look, 9:16', 'note_project is kept and read back for its project');
  assert.throws(() => memory.noteProject({ project_id: 'p3', text: '' })); n++;
  // the knowledge files: every craft file names its sources, the credits list the licences, no copied brands, house style
  const all = ['DIRECTOR.md', 'checks.md', 'CREDITS.md', ...fs.readdirSync(path.join(K, 'craft')).map(f => 'craft/' + f)];
  for (const f of fs.readdirSync(path.join(K, 'craft'))) ok(/\nSources?:/.test(fs.readFileSync(path.join(K, 'craft', f), 'utf8')), 'craft/' + f + ' names its sources');
  const lic = fs.readdirSync(path.join(K, 'licences')); ok(lic.length >= 18 && lic.every(f => /MIT|Apache|Permission is hereby granted/i.test(fs.readFileSync(path.join(K, 'licences', f), 'utf8'))), 'every adapted repository\'s licence ships (MIT or Apache)');
  const text = all.map(f => fs.readFileSync(path.join(K, f), 'utf8')).join('\n') + fs.readFileSync(path.join(K, 'playbooks', 'presets.json'), 'utf8');
  for (const w of ['MrBeast', 'Kurzgesagt', 'Ghibli', 'Pixar', '3Blue1Brown', 'Johnny Harris']) ok(!text.includes(w), 'no style named after ' + w);
  ok(!/\u2014/.test(text.replace(/presets[\s\S]*/, '')), 'no em dashes in the craft files');
  // every route gets the brief
  const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  ok(/directorV20\.brief\(\{step:'edit'/.test(src('main.cjs')) && /director:directorV20,reels:/.test(src('main.cjs')) && /createTalkHost\(\{director:directorV20/.test(src('main.cjs')) && /createAiHost\(\{guide:/.test(src('main.cjs')) && /step:'cut',kind:'podcast'/.test(src('main.cjs')), 'chat, re-edit, styles, Sim Things, Draft with AI and Podcast style all read the brief');
  ok(/guide\('plan', style, job\.id\)/.test(src('styles/host.cjs')) && /director.brief\(\{ step: 'scene'/.test(src('styles/host.cjs')) && /guide\('plan', p\.style\) \+ await styleText/.test(src('styles/host.cjs')), 'style plans, scenes and the assistant\'s get_style start with the brief');
  const T = require('../src/connector/tools.cjs').tools; ok(T.some(t => t.name === 'get_director' && t.permission === 'read') && T.some(t => t.name === 'note_project'), 'the connector offers get_director and note_project');
  ok(/Call get_director first/.test(src('connector/tools.cjs')), 'connected assistants are told to start with the Director');
  console.log('director: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
